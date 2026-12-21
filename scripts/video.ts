import {randomUUID} from 'node:crypto';
import {execFile as execFileCallback} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir, readdir, rename, rm, stat, writeFile} from 'node:fs/promises';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {bundle} from '@remotion/bundler';
import {makeCancelSignal, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import {exportSrt} from '../src/pipeline/captions';
import {prepareProject, readProjectFile} from '../src/pipeline/prepare';
import {GoogleCloudTtsProvider} from '../src/pipeline/speech';
import {withTemporaryWorkspace} from '../src/pipeline/temp';
import type {SpeechProvider} from '../src/pipeline/speech';
import type {PreparedProject} from '../src/pipeline/project';

const execFile = promisify(execFileCallback);
const projectEntryPoint = resolve(process.cwd(), 'src/index.ts');
const ttsCacheDefault = resolve(process.cwd(), '.cache/frilremotion/tts');

type RenderOptions = {
  output: string;
  stillOnly?: boolean;
  thumbnail?: string;
  thumbnailFrame?: number;
  srt?: string;
  concurrency: number;
  scale: number;
  mediaCacheBytes: number;
  maxInputBytes: number;
  maxTempBytes: number;
  maxTtsCharacters?: number;
  cacheDirectory: string;
  speechProvider?: SpeechProvider;
  overwrite: boolean;
  crf: number;
  x264Preset: 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow';
};

type RenderReport = {
  projectId: string;
  title: string;
  output?: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  durationSeconds: number;
  audioDurationSeconds?: number;
  frameCount?: number;
  thumbnail?: string;
  srt?: string;
  renderSeconds: number;
  peakProcessTreeRssBytes: number;
  peakTemporaryBytes: number;
  stagedAssetBytes: number;
  concurrency: number;
  warnings: string[];
};

const parseNumber = (value: string | undefined, name: string, min: number, max: number, integer = false): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max || (integer && !Number.isInteger(parsed))) {
    throw new Error(`${name} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}`);
  }
  return parsed;
};

const parseFlags = (args: string[]): {positionals: string[]; flags: Map<string, string | true>} => {
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const [rawKey, inlineValue] = arg.slice(2).split('=', 2);
    if (!rawKey) throw new Error(`Invalid option: ${arg}`);
    if (inlineValue !== undefined) flags.set(rawKey, inlineValue);
    else if (index + 1 < args.length && !args[index + 1].startsWith('--')) flags.set(rawKey, args[++index]);
    else flags.set(rawKey, true);
  }
  return {positionals, flags};
};

const flagValue = (flags: Map<string, string | true>, name: string): string | undefined => {
  const value = flags.get(name);
  if (value === true) throw new Error(`--${name} needs a value`);
  return value;
};

const pathExists = async (path: string): Promise<boolean> => {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
};

const processTreeRssBytes = async (): Promise<number> => {
  try {
    const {stdout} = await execFile('ps', ['-axo', 'pid=,ppid=,rss='], {maxBuffer: 8 * 1024 * 1024});
    const processes = new Map<number, {parent: number; rss: number}>();
    for (const row of stdout.trim().split('\n')) {
      const [pidValue, parentValue, rssValue] = row.trim().split(/\s+/);
      const pid = Number(pidValue);
      const parent = Number(parentValue);
      const rss = Number(rssValue);
      if (Number.isInteger(pid) && Number.isInteger(parent) && Number.isFinite(rss)) processes.set(pid, {parent, rss});
    }
    const pids = new Set<number>([process.pid]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const [pid, processInfo] of processes) {
        if (!pids.has(pid) && pids.has(processInfo.parent)) {
          pids.add(pid);
          changed = true;
        }
      }
    }
    let totalKb = 0;
    for (const pid of pids) totalKb += processes.get(pid)?.rss ?? 0;
    if (totalKb > 0) return totalKb * 1024;
  } catch {
    // Fall back to Node's own resource counter on systems without a compatible ps.
  }
  return process.resourceUsage().maxRSS * 1024;
};

const directoryBytes = async (path: string): Promise<number> => {
  let total = 0;
  let entries;
  try {
    entries = await readdir(path, {withFileTypes: true});
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw error;
  }
  for (const entry of entries) {
    const entryPath = join(path, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) total += await directoryBytes(entryPath);
    else if (entry.isFile()) {
      try {
        total += (await stat(entryPath)).size;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
  }
  return total;
};

const createResourceMonitor = (root: string, maxBytes: number, additionalTemporaryFiles: () => string[], onLimit: () => void) => {
  let peakProcessTreeRssBytes = 0;
  let peakTemporaryBytes = 0;
  let limitExceeded = false;
  let sampling: Promise<void> | undefined;
  const sample = async () => {
    if (sampling) return sampling;
    sampling = (async () => {
      const rss = await processTreeRssBytes();
      let bytes = await directoryBytes(root);
      for (const path of additionalTemporaryFiles()) {
        try {
          bytes += (await stat(path)).size;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      }
      peakProcessTreeRssBytes = Math.max(peakProcessTreeRssBytes, rss);
      peakTemporaryBytes = Math.max(peakTemporaryBytes, bytes);
      if (bytes > maxBytes && !limitExceeded) {
        limitExceeded = true;
        onLimit();
      }
    })().finally(() => { sampling = undefined; });
    return sampling;
  };
  const interval = setInterval(() => { void sample(); }, 500);
  return {
    sample,
    async stop() {
      clearInterval(interval);
      await sample();
      return {peakProcessTreeRssBytes, peakTemporaryBytes, limitExceeded};
    },
  };
};

const parseFfprobe = async (path: string): Promise<{width: number; height: number; fps: number; durationSeconds: number; frameCount?: number; audioDurationSeconds?: number}> => {
  const {stdout} = await execFile('ffprobe', [
    '-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', path,
  ], {maxBuffer: 8 * 1024 * 1024});
  const data = JSON.parse(stdout) as {streams?: Array<Record<string, unknown>>; format?: Record<string, unknown>};
  const video = data.streams?.find((stream) => stream.codec_type === 'video');
  const audio = data.streams?.find((stream) => stream.codec_type === 'audio');
  if (!video) throw new Error('Rendered MP4 has no video stream');
  const width = Number(video.width);
  const height = Number(video.height);
  const durationSeconds = Number(data.format?.duration ?? video.duration);
  const [fpsNumerator, fpsDenominator] = String(video.avg_frame_rate ?? '0/1').split('/').map(Number);
  const fps = fpsDenominator ? fpsNumerator / fpsDenominator : 0;
  const frameCount = Number(video.nb_read_frames ?? video.nb_frames);
  const audioDurationSeconds = audio ? Number(audio.duration ?? data.format?.duration) : undefined;
  if (!Number.isFinite(durationSeconds) || !Number.isFinite(fps) || width <= 0 || height <= 0) {
    throw new Error('Rendered MP4 metadata is incomplete');
  }
  return {width, height, fps, durationSeconds, ...(Number.isFinite(frameCount) ? {frameCount} : {}), ...(Number.isFinite(audioDurationSeconds) ? {audioDurationSeconds} : {})};
};

const ensureOutputAvailable = async (path: string, overwrite: boolean): Promise<void> => {
  if (!overwrite && await pathExists(path)) throw new Error(`Output exists: ${path}. Use --overwrite to replace it.`);
  await mkdir(dirname(path), {recursive: true});
};

const publish = async (temporaryPath: string, outputPath: string, overwrite: boolean): Promise<void> => {
  await ensureOutputAvailable(outputPath, overwrite);
  await rename(temporaryPath, outputPath);
};

const makeSpeechProvider = (flags: Map<string, string | true>, maxTtsCharacters?: number): SpeechProvider | undefined => {
  const selected = flagValue(flags, 'tts-provider');
  if (!selected) return undefined;
  if (selected !== 'google-cloud') throw new Error(`Unsupported TTS provider: ${selected}. No provider is selected implicitly.`);
  const apiKey = process.env.GOOGLE_TTS_API_KEY;
  if (!apiKey) throw new Error('Set GOOGLE_TTS_API_KEY in the local environment before explicitly selecting Google Cloud TTS.');
  if (maxTtsCharacters === undefined) throw new Error('--max-tts-characters is required for the billable Google Cloud TTS provider.');
  return new GoogleCloudTtsProvider(apiKey);
};

const defaultOptions = (flags: Map<string, string | true>): Omit<RenderOptions, 'output'> => {
  const maxTtsCharacters = flags.has('max-tts-characters')
    ? parseNumber(flagValue(flags, 'max-tts-characters'), '--max-tts-characters', 1, 100_000, true)
    : undefined;
  const x264Preset = flagValue(flags, 'preset') ?? 'veryfast';
  if (!['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow'].includes(x264Preset)) {
    throw new Error('--preset must be ultrafast, superfast, veryfast, faster, fast, medium or slow');
  }
  return {
    thumbnailFrame: flags.has('thumbnail-frame') ? parseNumber(flagValue(flags, 'thumbnail-frame'), '--thumbnail-frame', 0, 999_999, true) : undefined,
    concurrency: flags.has('concurrency') ? parseNumber(flagValue(flags, 'concurrency'), '--concurrency', 1, 8, true) : 2,
    scale: flags.has('scale') ? parseNumber(flagValue(flags, 'scale'), '--scale', 0.25, 1) : 1,
    mediaCacheBytes: flags.has('media-cache-mb') ? parseNumber(flagValue(flags, 'media-cache-mb'), '--media-cache-mb', 16, 2048) * 1024 * 1024 : 256 * 1024 * 1024,
    maxInputBytes: flags.has('max-input-mb') ? parseNumber(flagValue(flags, 'max-input-mb'), '--max-input-mb', 1, 2048) * 1024 * 1024 : 1024 * 1024 * 1024,
    maxTempBytes: flags.has('max-temp-mb') ? parseNumber(flagValue(flags, 'max-temp-mb'), '--max-temp-mb', 64, 4096) * 1024 * 1024 : 1024 * 1024 * 1024,
    maxTtsCharacters,
    cacheDirectory: resolve(flagValue(flags, 'cache-dir') ?? ttsCacheDefault),
    speechProvider: makeSpeechProvider(flags, maxTtsCharacters),
    overwrite: flags.has('overwrite'),
    crf: flags.has('crf') ? parseNumber(flagValue(flags, 'crf'), '--crf', 0, 51, true) : 18,
    x264Preset: x264Preset as RenderOptions['x264Preset'],
    thumbnail: flagValue(flags, 'thumbnail') ? resolve(flagValue(flags, 'thumbnail') as string) : undefined,
    srt: flags.has('no-srt') ? undefined : flagValue(flags, 'srt') ? resolve(flagValue(flags, 'srt') as string) : undefined,
  };
};

const restoreEnvVar = (key: 'TMPDIR' | 'TEMP' | 'TMP', value: string | undefined): void => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

export const renderProjectFile = async (projectPathInput: string, options: RenderOptions): Promise<RenderReport> => {
  const projectPath = resolve(projectPathInput);
  const project = await readProjectFile(projectPath);
  const output = resolve(options.output);
  const thumbnail = options.thumbnail ? resolve(options.thumbnail) : undefined;
  const srt = options.srt ? resolve(options.srt) : undefined;
  const outputs = [options.stillOnly ? undefined : output, thumbnail, srt].filter((path): path is string => Boolean(path));
  if (new Set(outputs).size !== outputs.length) throw new Error('MP4, thumbnail and SRT output paths must be different');
  for (const path of outputs) await ensureOutputAvailable(path, options.overwrite);

  const startedAt = process.hrtime.bigint();
  let renderedProject: PreparedProject | undefined;
  const report = await withTemporaryWorkspace(async (workspace) => {
    const previousTmp = process.env.TMPDIR;
    const previousTemp = process.env.TEMP;
    const previousTemp2 = process.env.TMP;
    process.env.TMPDIR = workspace;
    process.env.TEMP = workspace;
    process.env.TMP = workspace;

    const partialId = `${process.pid}-${randomUUID()}`;
    const outputPartial = options.stillOnly ? undefined : join(dirname(output), `.${basename(output)}.frilremotion-${partialId}.partial.mp4`);
    const thumbnailPartial = thumbnail ? join(dirname(thumbnail), `.${basename(thumbnail)}.frilremotion-${partialId}.partial${extname(thumbnail) || '.png'}`) : undefined;
    const srtPartial = srt ? join(dirname(srt), `.${basename(srt)}.frilremotion-${partialId}.partial.srt`) : undefined;
    const cancelHandle = makeCancelSignal();
    const abortController = new AbortController();
    let cancelledByUser = false;
    const cancelForLimit = () => cancelHandle.cancel();
    const monitor = createResourceMonitor(workspace, options.maxTempBytes, () => [outputPartial, thumbnailPartial, srtPartial].filter((path): path is string => Boolean(path)), cancelForLimit);
    const handleInterrupt = () => {
      cancelledByUser = true;
      abortController.abort(new Error('Render interrupted'));
      cancelHandle.cancel();
    };
    process.on('SIGINT', handleInterrupt);
    process.on('SIGTERM', handleInterrupt);

    try {
      const publicDir = join(workspace, 'public');
      const prepared = await prepareProject(project, projectPath, {
        publicDir,
        cacheDirectory: options.cacheDirectory,
        speechProvider: options.speechProvider,
        maxTtsCharacters: options.maxTtsCharacters,
        maxInputBytes: options.maxInputBytes,
        signal: abortController.signal,
      });
      renderedProject = prepared.project;
      if (abortController.signal.aborted) throw new Error('Render interrupted during asset preparation');

      const serveUrl = await bundle({
        entryPoint: projectEntryPoint,
        outDir: join(workspace, 'bundle'),
        publicDir,
        enableCaching: false,
        symlinkPublicDir: true,
      });
      if (abortController.signal.aborted) throw new Error('Render interrupted while bundling the composition');
      const inputProps = {project: prepared.project};
      const composition = await selectComposition({
        serveUrl,
        id: 'ProductionVideo',
        inputProps,
        cancelSignal: cancelHandle.cancelSignal,
      });
      if (outputPartial) {
        let lastLoggedPercent = -10;
        await renderMedia({
          composition,
          serveUrl,
          inputProps,
          codec: 'h264',
          outputLocation: outputPartial,
          concurrency: options.concurrency,
          scale: options.scale,
          crf: options.crf,
          x264Preset: options.x264Preset,
          audioBitrate: '192k',
          mediaCacheSizeInBytes: options.mediaCacheBytes,
          overwrite: true,
          cancelSignal: cancelHandle.cancelSignal,
          onProgress: ({progress, renderedFrames, encodedFrames, stitchStage}) => {
            const percent = Math.floor(progress * 100);
            const bucket = Math.floor(percent / 10) * 10;
            if (bucket !== lastLoggedPercent) {
              lastLoggedPercent = bucket;
              process.stdout.write(`\rRender ${String(bucket).padStart(3, ' ')}% · ${renderedFrames} frames · ${encodedFrames} encoded · ${stitchStage}   `);
            }
          },
        });
        process.stdout.write('\n');
      }
      if (cancelledByUser) throw new Error('Render cancelled by signal');

      const metadata = outputPartial ? await parseFfprobe(outputPartial) : undefined;
      if (metadata) {
        const expectedWidth = Math.round(project.output.width * options.scale);
        const expectedHeight = Math.round(project.output.height * options.scale);
        const expectedDuration = prepared.project.durationInFrames / project.output.fps;
        const oneFrameSeconds = 1 / project.output.fps;
        if (metadata.width !== expectedWidth || metadata.height !== expectedHeight) {
          throw new Error(`Rendered dimensions ${metadata.width}×${metadata.height} do not match ${expectedWidth}×${expectedHeight}`);
        }
        if (Math.abs(metadata.durationSeconds - expectedDuration) > oneFrameSeconds + 0.05) {
          throw new Error(`Rendered duration ${metadata.durationSeconds.toFixed(3)}s differs from the ${expectedDuration.toFixed(3)}s project timeline`);
        }
        if (metadata.audioDurationSeconds !== undefined && Math.abs(metadata.audioDurationSeconds - metadata.durationSeconds) > oneFrameSeconds + 0.05) {
          throw new Error(`Audio/video duration differs by more than one frame (${metadata.audioDurationSeconds.toFixed(3)}s vs ${metadata.durationSeconds.toFixed(3)}s)`);
        }
      }
      if (thumbnailPartial && thumbnail) {
        const imageFormat = extname(thumbnail).toLowerCase() === '.jpg' || extname(thumbnail).toLowerCase() === '.jpeg' ? 'jpeg' : 'png';
        const frame = options.thumbnailFrame ?? Math.min(prepared.project.durationInFrames - 1, Math.floor(prepared.project.durationInFrames * 0.35));
        if (!Number.isInteger(frame) || frame < 0 || frame >= prepared.project.durationInFrames) {
          throw new Error(`Thumbnail frame ${frame} is outside 0–${prepared.project.durationInFrames - 1}`);
        }
        await renderStill({
          composition,
          serveUrl,
          inputProps,
          output: thumbnailPartial,
          imageFormat,
          frame,
          scale: options.scale,
          cancelSignal: cancelHandle.cancelSignal,
          overwrite: true,
          mediaCacheSizeInBytes: options.mediaCacheBytes,
        });
      }
      if (srtPartial) await writeFile(srtPartial, exportSrt(prepared.project.captions), 'utf8');
      if (monitor.stop === undefined) throw new Error('Resource monitor failed');
      const resourceUsage = await monitor.stop();
      if (resourceUsage.limitExceeded) throw new Error(`Temporary files exceeded the ${Math.round(options.maxTempBytes / (1024 * 1024))} MB limit; render cancelled`);
      if (cancelledByUser) throw new Error('Render cancelled by signal');

      if (outputPartial) await publish(outputPartial, output, options.overwrite);
      if (thumbnailPartial && thumbnail) await publish(thumbnailPartial, thumbnail, options.overwrite);
      if (srtPartial && srt) await publish(srtPartial, srt, options.overwrite);
      return {
        projectId: prepared.project.projectId,
        title: prepared.project.title,
        ...(outputPartial ? {output} : {}),
        width: metadata?.width ?? Math.round(project.output.width * options.scale),
        height: metadata?.height ?? Math.round(project.output.height * options.scale),
        fps: metadata?.fps ?? project.output.fps,
        durationInFrames: prepared.project.durationInFrames,
        durationSeconds: metadata?.durationSeconds ?? prepared.project.durationInFrames / project.output.fps,
        ...(metadata?.audioDurationSeconds === undefined ? {} : {audioDurationSeconds: metadata.audioDurationSeconds}),
        ...(metadata?.frameCount === undefined ? {} : {frameCount: metadata.frameCount}),
        ...(thumbnail ? {thumbnail} : {}),
        ...(srt ? {srt} : {}),
        renderSeconds: Number(process.hrtime.bigint() - startedAt) / 1e9,
        peakProcessTreeRssBytes: resourceUsage.peakProcessTreeRssBytes,
        peakTemporaryBytes: resourceUsage.peakTemporaryBytes,
        stagedAssetBytes: prepared.copiedBytes,
        concurrency: options.concurrency,
        warnings: prepared.warnings,
      } satisfies RenderReport;
    } catch (error) {
      if (monitor.stop !== undefined) {
        const resourceUsage = await monitor.stop().catch(() => undefined);
        if (resourceUsage?.limitExceeded) throw new Error(`Temporary files exceeded the ${Math.round(options.maxTempBytes / (1024 * 1024))} MB limit; render cancelled`);
      }
      if (cancelledByUser) throw new Error('Render cancelled; temporary files were cleaned up');
      throw error;
    } finally {
      process.off('SIGINT', handleInterrupt);
      process.off('SIGTERM', handleInterrupt);
      restoreEnvVar('TMPDIR', previousTmp);
      restoreEnvVar('TEMP', previousTemp);
      restoreEnvVar('TMP', previousTemp2);
      await Promise.all([outputPartial, thumbnailPartial, srtPartial].filter((path): path is string => Boolean(path)).map((path) => rm(path, {force: true})));
    }
  });
  if (!renderedProject) throw new Error('Project preparation did not complete');
  return report;
};

const renderOptionsFor = async (projectPath: string, flags: Map<string, string | true>, outputOverride?: string): Promise<RenderOptions> => {
  const defaults = defaultOptions(flags);
  const project = await readProjectFile(projectPath);
  const output = outputOverride
    ? resolve(outputOverride)
    : resolve(process.cwd(), 'out', `${project.projectId}.mp4`);
  const srt = flags.has('no-srt')
    ? undefined
    : defaults.srt ?? output.replace(/\.mp4$/i, '.srt');
  return {...defaults, output, srt};
};

const printHelp = () => {
  process.stdout.write(`FrilRemotion local video pipeline\n\nCommands:\n  video.ts validate <project.json>\n  video.ts render <project.json> [options]\n  video.ts still <project.json> [options]\n  video.ts batch <project.json>... --output-dir out/daily [options]\n\nOptions:\n  --output PATH          MP4 path for render (default: out/<projectId>.mp4)\n  --thumbnail PATH       Export a PNG or JPEG still alongside the video\n  --thumbnail-frame N    Select the zero-based frame for the still\n  --srt PATH             Export SRT (default: alongside MP4)\n  --no-srt               Skip SRT export\n  --scale 0.25..1        Scale output, default 1 (1080×1920 remains full size)\n  --concurrency 1..8     Remotion render concurrency, default 2\n  --max-input-mb N       Cap staged project assets, default 1024\n  --max-temp-mb N        Cap measured render temporary disk, default 1024\n  --tts-provider google-cloud  Explicitly opt into Google Cloud TTS\n  --max-tts-characters N Hard cumulative character budget; required for billable TTS\n  --cache-dir PATH      Speech audio cache directory\n  --crf 0..51            H.264 quality, default 18\n  --preset PRESET        H.264 encoder preset, default veryfast\n  --overwrite            Replace existing output files\n`);
};

const main = async () => {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === 'help') return printHelp();
  const {positionals, flags} = parseFlags(args);
  if (command === 'validate') {
    if (positionals.length !== 1) throw new Error('Usage: validate <project.json>');
    const path = resolve(positionals[0]);
    const project = await readProjectFile(path);
    const defaults = defaultOptions(flags);
    const result = await withTemporaryWorkspace(async (workspace) => prepareProject(project, path, {
      publicDir: join(workspace, 'public'),
      cacheDirectory: defaults.cacheDirectory,
      speechProvider: defaults.speechProvider,
      maxTtsCharacters: defaults.maxTtsCharacters,
      maxInputBytes: defaults.maxInputBytes,
    }));
    process.stdout.write(`${JSON.stringify({projectId: result.project.projectId, durationSeconds: result.project.durationInFrames / result.project.output.fps, durationInFrames: result.project.durationInFrames, scenes: result.project.scenes.length, captions: result.project.captions.length, warnings: result.warnings}, null, 2)}\n`);
    return;
  }
  if (command === 'render' || command === 'still') {
    if (positionals.length !== 1) throw new Error(`Usage: ${command} <project.json>`);
    const options = await renderOptionsFor(positionals[0], flags, flagValue(flags, 'output'));
    if (command === 'still') {
      options.thumbnail = resolve(flagValue(flags, 'thumbnail') ?? `${options.output.replace(/\.mp4$/i, '')}.png`);
      options.thumbnailFrame = flags.has('frame') ? parseNumber(flagValue(flags, 'frame'), '--frame', 0, 999_999, true) : undefined;
      options.srt = undefined;
      options.stillOnly = true;
    }
    const report = await renderProjectFile(positionals[0], options);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }
  if (command === 'batch') {
    if (positionals.length === 0) throw new Error('Usage: batch <project.json>... --output-dir PATH');
    const outputDirectory = resolve(flagValue(flags, 'output-dir') ?? 'out/batch');
    await mkdir(outputDirectory, {recursive: true});
    const reports: RenderReport[] = [];
    for (const projectPath of positionals) {
      const project = await readProjectFile(projectPath);
      const report = await renderProjectFile(projectPath, await renderOptionsFor(projectPath, flags, join(outputDirectory, `${project.projectId}.mp4`)));
      reports.push(report);
    }
    process.stdout.write(`${JSON.stringify({rendered: reports.length, reports}, null, 2)}\n`);
    return;
  }
  throw new Error(`Unknown command: ${command}`);
};

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
