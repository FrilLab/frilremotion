import {storyboard, type StoryOptions} from './storyboard';
import {catalog, catalogCommands, doctor, root, schema, speechNames} from './catalog';
import {editFile, revision} from './edit';
import {CliUsageError, failure} from './diagnostics';
import {inspectQuality} from '../src/pipeline/quality';
import {validateProject, type VideoProject} from '../src/pipeline/project';
export {CliUsageError} from './diagnostics';
import {randomUUID} from 'node:crypto';
import {execFile as execFileCallback} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir, readdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {makeCancelSignal, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import {resolveCloudRenderEnv} from '../src/integrations/cloud';
import {runBatch} from '../src/pipeline/batch';
import {createEditableCaptionDocument, exportSrt, exportVtt} from '../src/pipeline/captions';
import {prepareProject, readProjectFile} from '../src/pipeline/prepare';
import {ProjectValidationError, secondsToFrames} from '../src/pipeline/project';
import type {PreparedProject} from '../src/pipeline/project';
import {GoogleCloudTtsProvider, MacOsSaySpeechProvider, MockSpeechProvider} from '../src/pipeline/speech';
import type {SpeechProvider} from '../src/pipeline/speech';
import {SupertonicSpeechProvider} from '../src/pipeline/supertonic';
import {withTemporaryWorkspace} from '../src/pipeline/temp';

const execFile = promisify(execFileCallback);
const projectEntryPoint = resolve(root, 'src/index.ts');

type RenderOptions = {
  output: string;
  stillOnly?: boolean;
  story?: StoryOptions;
  preview?: {scene?: string};
  gifOnly?: boolean;
  gifStartFrame?: number;
  gifEndFrame?: number;
  gifFps?: number;
  gifLoop?: number;
  thumbnail?: string;
  thumbnailFrame?: number;
  thumbnailTimestamp?: number;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  srt?: string;
  vtt?: string;
  captionsJson?: string;
  includeSfx?: boolean;
  estimateSubtitleChunks: boolean;
  concurrency: number;
  scale: number;
  mediaCacheBytes: number;
  maxInputBytes: number;
  maxTempBytes: number;
  maxTtsCharacters?: number;
  cacheDirectory: string;
  tempParentDirectory?: string;
  speechProvider?: SpeechProvider;
  overwrite: boolean;
  crf: number;
  x264Preset: 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow';
  logFormat: 'text' | 'json';
};

type RenderReport = {
  projectId: string;
  storyboard?: Awaited<ReturnType<typeof storyboard>>;
  frameRange?: [number,number];
  title: string;
  output?: string;
  gif?: string;
  outputBytes?: number;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  durationSeconds: number;
  hasAudio?: boolean;
  audioDurationSeconds?: number;
  frameCount?: number;
  thumbnail?: string;
  srt?: string;
  vtt?: string;
  captionsJson?: string;
  captionTimingSource?: string;
  renderSeconds: number;
  peakProcessTreeRssBytes: number;
  peakTemporaryBytes: number;
  stagedAssetBytes: number;
  speechCache: {hits:number;misses:number};
  quality: ReturnType<typeof inspectQuality>;
  concurrency: number;
  warnings: string[];
};

const parseNumber = (value: string | undefined, name: string, min: number, max: number, integer = false): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max || (integer && !Number.isInteger(parsed))) {
    throw new CliUsageError(`${name} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}`);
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
    if (!rawKey) throw new CliUsageError(`Invalid option: ${arg}`);
    if (['json','compact','result-json','dry-run','apply','overwrite','no-sfx','no-srt','estimate-captions','resume','prepared','cache-frames','draft'].includes(rawKey)) {
      if (inlineValue !== undefined) throw new CliUsageError(`--${rawKey} takes no value`);
      flags.set(rawKey, true);
    } else if (inlineValue !== undefined) flags.set(rawKey, inlineValue);
    else if (index + 1 < args.length && !args[index + 1].startsWith('--')) flags.set(rawKey, args[++index]);
    else flags.set(rawKey, true);
  }
  return {positionals, flags};
};

const flagValue = (flags: Map<string, string | true>, name: string): string | undefined => {
  const value = flags.get(name);
  if (value === true) throw new CliUsageError(`--${name} needs a value`);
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

const parseFfprobe = async (path: string): Promise<{
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  hasAudio: boolean;
  frameCount?: number;
  audioDurationSeconds?: number;
}> => {
  const {stdout} = await execFile('ffprobe', [
    '-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', path,
  ], {maxBuffer: 8 * 1024 * 1024});
  const data = JSON.parse(stdout) as {streams?: Array<Record<string, unknown>>; format?: Record<string, unknown>};
  const video = data.streams?.find((stream) => stream.codec_type === 'video');
  const audio = data.streams?.find((stream) => stream.codec_type === 'audio');
  if (!video) throw new Error(`Rendered media ${basename(path)} has no video stream`);
  const width = Number(video.width);
  const height = Number(video.height);
  const durationSeconds = Number(data.format?.duration ?? video.duration);
  const [fpsNumerator, fpsDenominator] = String(video.avg_frame_rate ?? '0/1').split('/').map(Number);
  const fps = fpsDenominator ? fpsNumerator / fpsDenominator : 0;
  const frameCount = Number(video.nb_read_frames ?? video.nb_frames);
  const audioDurationSeconds = audio ? Number(audio.duration ?? data.format?.duration) : undefined;
  if (!Number.isFinite(durationSeconds) || !Number.isFinite(fps) || width <= 0 || height <= 0) {
    throw new Error(`Rendered media ${basename(path)} metadata is incomplete`);
  }
  return {
    width,
    height,
    fps,
    durationSeconds,
    hasAudio: Boolean(audio),
    ...(Number.isFinite(frameCount) ? {frameCount} : {}),
    ...(Number.isFinite(audioDurationSeconds) ? {audioDurationSeconds} : {}),
  };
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
  if (selected === 'macos-say') {
    const voice = flagValue(flags, 'tts-voice');
    return new MacOsSaySpeechProvider('Yuna', 'Samantha', voice);
  }
  if (selected === 'supertonic') {
    const voice = flagValue(flags, 'tts-voice');
    try {
      return SupertonicSpeechProvider.fromEnvironment(process.env, voice ? {forcedVoice: voice} : {});
    } catch (error) {
      throw new CliUsageError(error instanceof Error ? error.message : String(error));
    }
  }
  if (selected === 'mock') return new MockSpeechProvider();
  if (selected !== 'google-cloud') {
    throw new CliUsageError(`Unsupported TTS provider: ${selected}. Supported: ${speechNames.join(', ')}.`);
  }
  const apiKey = process.env.GOOGLE_TTS_API_KEY;
  if (!apiKey) throw new CliUsageError('Set GOOGLE_TTS_API_KEY in the local environment before explicitly selecting Google Cloud TTS.');
  if (maxTtsCharacters === undefined) throw new CliUsageError('--max-tts-characters is required for the billable Google Cloud TTS provider.');
  return new GoogleCloudTtsProvider(apiKey);
};

const defaultOptions = (flags: Map<string, string | true>): Omit<RenderOptions, 'output'> => {
  const envCfg = resolveCloudRenderEnv();
  const maxTtsCharacters = flags.has('max-tts-characters')
    ? parseNumber(flagValue(flags, 'max-tts-characters'), '--max-tts-characters', 1, 100_000, true)
    : undefined;
  const x264Preset = flagValue(flags, 'preset') ?? 'veryfast';
  if (!['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow'].includes(x264Preset)) {
    throw new CliUsageError('--preset must be ultrafast, superfast, veryfast, faster, fast, medium or slow');
  }
  const logFormatRaw = flagValue(flags, 'log-format') ?? (flags.has('json') ? 'json' : envCfg.logFormat);
  const logFormat = logFormatRaw === 'json' ? 'json' : 'text';
  return {
    thumbnailFrame: flags.has('thumbnail-frame') ? parseNumber(flagValue(flags, 'thumbnail-frame'), '--thumbnail-frame', 0, 999_999, true) : undefined,
    thumbnailTimestamp: flags.has('timestamp') ? parseNumber(flagValue(flags, 'timestamp'), '--timestamp', 0, 600) : undefined,
    thumbnailWidth: flags.has('width') ? parseNumber(flagValue(flags, 'width'), '--width', 64, 4096, true) : undefined,
    thumbnailHeight: flags.has('height') ? parseNumber(flagValue(flags, 'height'), '--height', 64, 4096, true) : undefined,
    gifStartFrame: flags.has('start-frame') ? parseNumber(flagValue(flags, 'start-frame'), '--start-frame', 0, 999_999, true) : undefined,
    gifEndFrame: flags.has('end-frame') ? parseNumber(flagValue(flags, 'end-frame'), '--end-frame', 0, 999_999, true) : undefined,
    gifFps: flags.has('fps') ? parseNumber(flagValue(flags, 'fps'), '--fps', 1, 60, true) : undefined,
    gifLoop: flags.has('loop') ? parseNumber(flagValue(flags, 'loop'), '--loop', 0, 100, true) : 0,
    includeSfx: flags.has('no-sfx') ? false : undefined,
    estimateSubtitleChunks: flags.has('estimate-captions'),
    concurrency: flags.has('concurrency') ? parseNumber(flagValue(flags, 'concurrency'), '--concurrency', 1, 8, true) : envCfg.concurrency,
    scale: flags.has('scale') ? parseNumber(flagValue(flags, 'scale'), '--scale', 0.1, 1) : 1,
    mediaCacheBytes: flags.has('media-cache-mb') ? parseNumber(flagValue(flags, 'media-cache-mb'), '--media-cache-mb', 16, 2048) * 1024 * 1024 : 256 * 1024 * 1024,
    maxInputBytes: flags.has('max-input-mb') ? parseNumber(flagValue(flags, 'max-input-mb'), '--max-input-mb', 1, 8192) * 1024 * 1024 : envCfg.maxInputMb * 1024 * 1024,
    maxTempBytes: flags.has('max-temp-mb') ? parseNumber(flagValue(flags, 'max-temp-mb'), '--max-temp-mb', 64, 16384) * 1024 * 1024 : envCfg.maxTempMb * 1024 * 1024,
    maxTtsCharacters,
    cacheDirectory: resolve(flagValue(flags, 'cache-dir') ?? envCfg.cacheDir),
    tempParentDirectory: envCfg.tempDir,
    speechProvider: makeSpeechProvider(flags, maxTtsCharacters),
    overwrite: flags.has('overwrite'),
    crf: flags.has('crf') ? parseNumber(flagValue(flags, 'crf'), '--crf', 0, 51, true) : 18,
    x264Preset: x264Preset as RenderOptions['x264Preset'],
    thumbnail: flagValue(flags, 'thumbnail') ? resolve(flagValue(flags, 'thumbnail') as string) : undefined,
    srt: flags.has('no-srt') ? undefined : flagValue(flags, 'srt') ? resolve(flagValue(flags, 'srt') as string) : undefined,
    vtt: flagValue(flags, 'vtt') ? resolve(flagValue(flags, 'vtt') as string) : undefined,
    captionsJson: flagValue(flags, 'captions-json') ? resolve(flagValue(flags, 'captions-json') as string) : undefined,
    logFormat,
  };
};

const restoreEnvVar = (key: 'TMPDIR' | 'TEMP' | 'TMP', value: string | undefined): void => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

const logProgress = (logFormat: 'text' | 'json', payload: {percent: number; renderedFrames: number; encodedFrames: number; stitchStage: string}) => {
  if (logFormat === 'json') {
    process.stderr.write(`${JSON.stringify({event: 'progress', ...payload})}\n`);
  } else {
    process.stderr.write(`\rRender ${String(payload.percent).padStart(3, ' ')}% · ${payload.renderedFrames} frames · ${payload.encodedFrames} encoded · ${payload.stitchStage}   `);
  }
};

export const renderProjectFile = async (projectPathInput: string, options: RenderOptions): Promise<RenderReport> => {
  const projectPath = resolve(projectPathInput);
  const project = await readProjectFile(projectPath);
  const output = resolve(options.output);
  const thumbnail = options.thumbnail ? resolve(options.thumbnail) : undefined;
  const srt = options.srt ? resolve(options.srt) : undefined;
  const vtt = options.vtt ? resolve(options.vtt) : undefined;
  const captionsJson = options.captionsJson ? resolve(options.captionsJson) : undefined;
  const outputs = [options.stillOnly ? undefined : output, thumbnail, srt, vtt, captionsJson].filter((path): path is string => Boolean(path));
  if (new Set(outputs).size !== outputs.length) throw new CliUsageError('Output paths (MP4/GIF, thumbnail, SRT, VTT, captions JSON) must be distinct');
  for (const path of outputs) await ensureOutputAvailable(path, options.overwrite);

  const startedAt = process.hrtime.bigint();
  let renderedProject: PreparedProject | undefined;
  if (options.tempParentDirectory) await mkdir(options.tempParentDirectory, {recursive: true});

  const report = await withTemporaryWorkspace(async (workspace) => {
    const previousTmp = process.env.TMPDIR;
    const previousTemp = process.env.TEMP;
    const previousTemp2 = process.env.TMP;
    process.env.TMPDIR = workspace;
    process.env.TEMP = workspace;
    process.env.TMP = workspace;

    const partialId = `${process.pid}-${randomUUID()}`;
    const mediaExt = options.gifOnly ? '.gif' : '.mp4';
    const outputPartial = options.stillOnly ? undefined : join(dirname(output), `.${basename(output)}.frilremotion-${partialId}.partial${mediaExt}`);
    const thumbnailPartial = thumbnail ? join(dirname(thumbnail), `.${basename(thumbnail)}.frilremotion-${partialId}.partial${extname(thumbnail) || '.png'}`) : undefined;
    const srtPartial = srt ? join(dirname(srt), `.${basename(srt)}.frilremotion-${partialId}.partial.srt`) : undefined;
    const vttPartial = vtt ? join(dirname(vtt), `.${basename(vtt)}.frilremotion-${partialId}.partial.vtt`) : undefined;
    const captionsJsonPartial = captionsJson ? join(dirname(captionsJson), `.${basename(captionsJson)}.frilremotion-${partialId}.partial.json`) : undefined;

    const cancelHandle = makeCancelSignal();
    const abortController = new AbortController();
    let cancelledByUser = false;
    const cancelForLimit = () => cancelHandle.cancel();
    const monitor = createResourceMonitor(
      workspace,
      options.maxTempBytes,
      () => [outputPartial, thumbnailPartial, srtPartial, vttPartial, captionsJsonPartial].filter((path): path is string => Boolean(path)),
      cancelForLimit,
    );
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
        includeSfx: options.includeSfx,
        estimateSubtitleChunks: options.estimateSubtitleChunks,
        signal: abortController.signal,
      });
      renderedProject = prepared.project;
      if (abortController.signal.aborted) throw new Error('Render interrupted during asset preparation');

      const bundleOnce = () => bundle({
        entryPoint: projectEntryPoint,
        outDir: join(workspace, 'bundle'),
        publicDir,
        enableCaching: false,
        symlinkPublicDir: true,
      });
      let metadata: Awaited<ReturnType<typeof parseFfprobe>> | undefined;
      let outputBytes: number | undefined;
      let sheet: Awaited<ReturnType<typeof storyboard>> | undefined;
      let durationInFrames = prepared.project.durationInFrames;
      let frameRange: [number,number] | undefined;
      if (options.preview) {
        const scene = prepared.project.scenes.find(s => s.id === options.preview?.scene);
        if (options.preview.scene !== undefined && !scene) throw new CliUsageError(`Unknown scene ${options.preview.scene}`);
        const start = scene?.startFrame ?? options.gifStartFrame ?? 0;
        const end = scene ? start + scene.durationInFrames - 1 : options.gifEndFrame ?? durationInFrames - 1;
        if (end < start || end >= durationInFrames) throw new CliUsageError(`Invalid preview range ${start}..${end} for ${durationInFrames} frames`);
        frameRange = [start,end];
        durationInFrames = end - start + 1;
      }
      if (options.story && thumbnailPartial) {
        sheet = await storyboard(prepared.project,options.story,workspace,thumbnailPartial,bundleOnce,cancelHandle,abortController.signal);
        const png = await readFile(thumbnailPartial);
        metadata = {width:png.readUInt32BE(16),height:png.readUInt32BE(20),fps:project.output.fps,durationSeconds:durationInFrames/project.output.fps,hasAudio:false};
        outputBytes = (await stat(thumbnailPartial)).size;
      } else {
        const serveUrl = await bundleOnce();
        if (abortController.signal.aborted) throw new Error('Render interrupted while bundling the composition');

        const inputProps = {project: prepared.project};
        const composition = await selectComposition({
          serveUrl,
          id: 'ProductionVideo',
          inputProps,
          cancelSignal: cancelHandle.cancelSignal,
        });

        if (outputPartial && options.gifOnly) {
          const startFrame = options.gifStartFrame ?? 0;
          const endFrame = options.gifEndFrame ?? Math.min(prepared.project.durationInFrames - 1, startFrame + project.output.fps * 5 - 1);
          if (startFrame < 0 || endFrame < startFrame || endFrame >= prepared.project.durationInFrames) {
            throw new CliUsageError(`GIF frame range ${startFrame}..${endFrame} is outside 0..${prepared.project.durationInFrames - 1}`);
          }
          const targetFps = options.gifFps ?? Math.min(15, project.output.fps);
          const everyNthFrame = Math.max(1, Math.round(project.output.fps / targetFps));
          let gifScale = options.scale;
          if (options.thumbnailWidth) {
            gifScale = Math.min(1, options.thumbnailWidth / project.output.width);
          } else if (options.thumbnailHeight) {
            gifScale = Math.min(1, options.thumbnailHeight / project.output.height);
          }
          let lastLoggedPercent = -10;
          await renderMedia({
            composition,
            serveUrl,
            inputProps,
            codec: 'gif',
            outputLocation: outputPartial,
            frameRange: [startFrame, endFrame],
            everyNthFrame,
            numberOfGifLoops: options.gifLoop ?? 0,
            concurrency: options.concurrency,
            scale: gifScale,
            mediaCacheSizeInBytes: options.mediaCacheBytes,
            overwrite: true,
            cancelSignal: cancelHandle.cancelSignal,
            onProgress: ({progress, renderedFrames, encodedFrames, stitchStage}) => {
              const percent = Math.floor(progress * 100);
              const bucket = Math.floor(percent / 10) * 10;
              if (bucket !== lastLoggedPercent) {
                lastLoggedPercent = bucket;
                logProgress(options.logFormat, {percent: bucket, renderedFrames, encodedFrames, stitchStage});
              }
            },
          });
          if (options.logFormat === 'text') process.stderr.write('\n');
        } else if (outputPartial) {
          let lastLoggedPercent = -10;
          await renderMedia({
            composition,
            serveUrl,
            inputProps,
            codec: 'h264',
            frameRange,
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
                logProgress(options.logFormat, {percent: bucket, renderedFrames, encodedFrames, stitchStage});
              }
            },
          });
          if (options.logFormat === 'text') process.stderr.write('\n');
        }
        if (cancelledByUser) throw new Error('Render cancelled by signal');

        if (outputPartial) {
          outputBytes = (await stat(outputPartial)).size;
          if (outputBytes <= 0) throw new Error('Rendered output file is empty (0 bytes)');
          if (!options.gifOnly) {
            metadata = await parseFfprobe(outputPartial);
            const expectedWidth = Math.round(project.output.width * options.scale);
            const expectedHeight = Math.round(project.output.height * options.scale);
            const expectedDuration = durationInFrames / project.output.fps;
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
          } else {
            metadata = await parseFfprobe(outputPartial);
          }
        }

        if (thumbnailPartial && thumbnail) {
          const imageFormat = extname(thumbnail).toLowerCase() === '.jpg' || extname(thumbnail).toLowerCase() === '.jpeg' ? 'jpeg' : 'png';
          const frame = options.thumbnailFrame !== undefined
            ? options.thumbnailFrame
            : options.thumbnailTimestamp !== undefined
              ? Math.min(prepared.project.durationInFrames - 1, secondsToFrames(options.thumbnailTimestamp, project.output.fps, 'round'))
              : Math.min(prepared.project.durationInFrames - 1, Math.floor(prepared.project.durationInFrames * 0.35));
          if (!Number.isInteger(frame) || frame < 0 || frame >= prepared.project.durationInFrames) {
            throw new CliUsageError(`Thumbnail frame ${frame} is outside 0–${prepared.project.durationInFrames - 1}`);
          }
          let stillScale = options.scale;
          if (options.thumbnailWidth) {
            stillScale = options.thumbnailWidth / project.output.width;
          } else if (options.thumbnailHeight) {
            stillScale = options.thumbnailHeight / project.output.height;
          }
          await renderStill({
            composition,
            serveUrl,
            inputProps,
            output: thumbnailPartial,
            imageFormat,
            frame,
            scale: stillScale,
            cancelSignal: cancelHandle.cancelSignal,
            overwrite: true,
            mediaCacheSizeInBytes: options.mediaCacheBytes,
          });
          if ((await stat(thumbnailPartial)).size <= 0) throw new Error('Rendered thumbnail file is empty');
        }

      }
      if (srtPartial) await writeFile(srtPartial, exportSrt(prepared.project.captions), 'utf8');
      if (vttPartial) await writeFile(vttPartial, exportVtt(prepared.project.captions), 'utf8');
      if (captionsJsonPartial) {
        const editable = createEditableCaptionDocument(
          prepared.project.projectId,
          prepared.project.captions,
          prepared.project.captionTimingSource ?? 'measured-scene',
        );
        await writeFile(captionsJsonPartial, `${JSON.stringify(editable, null, 2)}\n`, 'utf8');
      }

      const resourceUsage = await monitor.stop();
      if (resourceUsage.limitExceeded) {
        throw new Error(`Temporary files exceeded the ${Math.round(options.maxTempBytes / (1024 * 1024))} MB limit; render cancelled`);
      }
      if (cancelledByUser) throw new Error('Render cancelled by signal');

      if (outputPartial) await publish(outputPartial, output, options.overwrite);
      if (thumbnailPartial && thumbnail) await publish(thumbnailPartial, thumbnail, options.overwrite);
      if (srtPartial && srt) await publish(srtPartial, srt, options.overwrite);
      if (vttPartial && vtt) await publish(vttPartial, vtt, options.overwrite);
      if (captionsJsonPartial && captionsJson) await publish(captionsJsonPartial, captionsJson, options.overwrite);

      return {
        projectId: prepared.project.projectId,
        title: prepared.project.title,
        ...(outputPartial && !options.gifOnly ? {output} : {}),
        ...(outputPartial && options.gifOnly ? {gif: output} : {}),
        ...(outputBytes !== undefined ? {outputBytes} : {}),
        width: metadata?.width ?? Math.round(project.output.width * options.scale),
        height: metadata?.height ?? Math.round(project.output.height * options.scale),
        fps: metadata?.fps ?? project.output.fps,
        durationInFrames,
        frameRange,
        storyboard:sheet,
        durationSeconds: metadata?.durationSeconds ?? prepared.project.durationInFrames / project.output.fps,
        ...(metadata ? {hasAudio: metadata.hasAudio} : {}),
        ...(metadata?.audioDurationSeconds === undefined ? {} : {audioDurationSeconds: metadata.audioDurationSeconds}),
        ...(metadata?.frameCount === undefined ? {} : {frameCount: metadata.frameCount}),
        ...(thumbnail ? {thumbnail} : {}),
        ...(srt ? {srt} : {}),
        ...(vtt ? {vtt} : {}),
        ...(captionsJson ? {captionsJson} : {}),
        ...(prepared.project.captionTimingSource ? {captionTimingSource: prepared.project.captionTimingSource} : {}),
        renderSeconds: Number(process.hrtime.bigint() - startedAt) / 1e9,
        peakProcessTreeRssBytes: resourceUsage.peakProcessTreeRssBytes,
        peakTemporaryBytes: resourceUsage.peakTemporaryBytes,
        stagedAssetBytes: prepared.copiedBytes,
        speechCache: prepared.speechCache,
        quality: inspectQuality(prepared.project),
        concurrency: options.concurrency,
        warnings: prepared.warnings,
      } satisfies RenderReport;
    } catch (error) {
      const resourceUsage = await monitor.stop().catch(() => undefined);
      if (resourceUsage?.limitExceeded) {
        throw new Error(`Temporary files exceeded the ${Math.round(options.maxTempBytes / (1024 * 1024))} MB limit; render cancelled`);
      }
      if (cancelledByUser) throw new Error('Render cancelled; temporary files were cleaned up');
      throw error;
    } finally {
      process.off('SIGINT', handleInterrupt);
      process.off('SIGTERM', handleInterrupt);
      restoreEnvVar('TMPDIR', previousTmp);
      restoreEnvVar('TEMP', previousTemp);
      restoreEnvVar('TMP', previousTemp2);
      await Promise.all(
        [outputPartial, thumbnailPartial, srtPartial, vttPartial, captionsJsonPartial]
          .filter((path): path is string => Boolean(path))
          .map((path) => rm(path, {force: true})),
      );
    }
  }, options.tempParentDirectory);
  if (!renderedProject) throw new Error('Project preparation did not complete');
  return report;
};

const renderOptionsFor = async (projectPath: string, flags: Map<string, string | true>, outputOverride?: string): Promise<RenderOptions> => {
  const defaults = defaultOptions(flags);
  const envCfg = resolveCloudRenderEnv();
  const project = await readProjectFile(projectPath);
  const output = outputOverride
    ? resolve(outputOverride)
    : resolve(envCfg.outputDir, `${project.projectId}.mp4`);
  const srt = flags.has('no-srt')
    ? undefined
    : defaults.srt ?? output.replace(/\.(?:mp4|gif)$/i, '.srt');
  return {...defaults, output, srt};
};

const printHelp = () => {
  process.stdout.write(`FrilRemotion AI-first local video production CLI

Commands:
  capabilities | doctor                    Machine catalog or local environment checks
  components | motions | transitions | providers   list or describe <id> [--field NAME]
  project init <file> [--id ID]           Create a minimal local project
  project inspect <file>                  [--scene ID] [--fields id,text] [--prepared]
  project edit <file> <patch>             Dry run by default. --apply [--backup PATH]
  validate  <project.json>                 Validate schema, assets, timeline, and audio metadata
  render    <project.json> [options]       Render MP4 video (plus optional thumbnail/SRT/VTT)
  storyboard <project.json>               PNG sheet [--scene ID | --frames 0,12,24] [--columns N] [--cache-frames]
  preview   <project.json>                MP4 [--scene ID | --start-frame N --end-frame N] [--draft]
  still     <project.json> [options]       Render a PNG or JPEG thumbnail still (alias: thumbnail)
  gif       <project.json> [options]       Render an animated GIF from a frame range
  batch     <project.json>... [options]    Render multiple projects with isolated per-item reporting
  schema                                   Print the VideoProject v1 JSON Schema

Common options:
  --output PATH              Output file path (default: out/<projectId>.mp4 or .gif)
  --thumbnail PATH           Export PNG or JPEG thumbnail alongside render or via still/thumbnail
  --frame N                  Zero-based frame for still/thumbnail
  --thumbnail-frame N        Zero-based frame for thumbnail during MP4 render
  --timestamp SECONDS        Timestamp in seconds for still/thumbnail (converted to frame)
  --width N / --height N     Target output dimension for still/thumbnail/gif
  --start-frame N            GIF start frame (default: 0)
  --end-frame N              GIF end frame (default: start + 5s)
  --fps N                    GIF target FPS (default: min(15, project fps))
  --loop N                   GIF loop count (0 = infinite, default: 0)
  --srt PATH                 Export SRT captions (default alongside MP4)
  --vtt PATH                 Export WebVTT captions
  --captions-json PATH       Export editable captions JSON with timing provenance
  --no-srt                   Skip SRT export
  --estimate-captions        Split narration into estimated subtitle chunks
  --no-sfx                   Exclude sound effects and asset sound bindings at build time
  --scale 0.1..1             Scale output, default 1
  --concurrency 1..8         Remotion per-render concurrency, default 2
  --batch-concurrency 1..4   Concurrent projects in batch mode, default 1 (sequential)
  --resume                   Skip projects whose output file already exists in batch mode
  --report PATH              Write JSON summary report to a file
  --result-json              Compact result or structured error on stdout, progress on stderr\n  --log-format text|json     Progress log format (or pass --json)
  --tts-provider NAME        Explicit TTS provider: google-cloud | macos-say | supertonic | mock
  --tts-voice NAME           Voice override: macos-say (Yuna/Samantha by language) or supertonic (F1-F5, M1-M5)
  --max-tts-characters N     Hard cumulative character budget (required for billable TTS)
  --cache-dir PATH           Speech audio cache directory
  --crf 0..51                H.264 quality, default 18
  --preset PRESET            H.264 encoder preset, default veryfast
  --overwrite                Replace existing output files
`);
};

const forwardBatchRenderFlags = (flags: Map<string, string | true>): string[] => {
  const excluded = new Set(['output', 'output-dir', 'batch-concurrency', 'resume', 'report']);
  const forwarded: string[] = [];
  for (const [key, value] of flags) {
    if (excluded.has(key)) continue;
    if (value === true) forwarded.push(`--${key}`);
    else forwarded.push(`--${key}`, value);
  }
  return forwarded;
};

const renderProjectInChildProcess = async (
  projectPath: string,
  outputPath: string,
  flags: Map<string, string | true>,
  signal?: AbortSignal,
): Promise<RenderReport> => {
  const tsxBin = resolve(root, 'node_modules/.bin/tsx');
  const scriptPath = fileURLToPath(import.meta.url);
  const childArgs = [
    scriptPath,
    'render',
    projectPath,
    '--output',
    outputPath,
    ...forwardBatchRenderFlags(flags),
  ];
  const {stdout} = await execFile(tsxBin, childArgs, {
    signal,
    maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(stdout) as RenderReport;
};

const main = async () => {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h' || command === 'help') return printHelp();
  const {positionals, flags} = parseFlags(args);
  const emit = (value: unknown) => process.stdout.write(JSON.stringify(value,null,flags.has('result-json') || flags.has('compact') ? undefined : 2) + '\n');
  if (catalogCommands.includes(command)) {
    emit(await catalog(command,positionals,flagValue(flags,'field')));
    return;
  }
  if (command === 'doctor') {
    const env = resolveCloudRenderEnv();
    const cache = resolve(flagValue(flags,'cache-dir') ?? env.cacheDir);
    emit(await doctor(cache,resolve(flagValue(flags,'output-dir') ?? env.outputDir),await directoryBytes(cache).catch(() => -1)));
    return;
  }
  if (command === 'project') {
    const [action,file,patch] = positionals;
    if (!file || positionals.length !== (action === 'edit' ? 3 : 2)) throw new CliUsageError('Usage: project init|inspect <file> or project edit <file> <patch>');
    const path = resolve(file);
    if (action === 'init') {
      const id = flagValue(flags,'id') ?? basename(path,extname(path));
      const project = validateProject({schemaVersion:1,projectId:id,title:flagValue(flags,'title') ?? id,language:flagValue(flags,'language') ?? 'en',
        output:{width:960,height:540,fps:24}, scenes:[{id:'intro',layout:'title',text:flagValue(flags,'title') ?? id,durationSeconds:2}]});
      const source = JSON.stringify(project,null,2) + '\n';
      await mkdir(dirname(path),{recursive:true});
      await writeFile(path,source,{flag:'wx'});
      emit({path,revision:revision(source)});
      return;
    }
    const prepare = async (project: VideoProject) => {
      const options = defaultOptions(flags);
      if (options.tempParentDirectory) await mkdir(options.tempParentDirectory,{recursive:true});
      return withTemporaryWorkspace(dir => prepareProject(project,path,{...options,publicDir:join(dir,'public')}),options.tempParentDirectory);
    };
    if (action === 'edit') {
      if (flags.has('dry-run') && flags.has('apply')) throw new CliUsageError('Choose --apply or --dry-run');
      emit(await editFile(path,resolve(patch),schema,prepare,flags.has('apply'),flagValue(flags,'backup')));
      return;
    }
    if (action !== 'inspect') throw new CliUsageError('Expected project init, inspect or edit');
    const source = await readFile(path,'utf8');
    const raw = validateProject(JSON.parse(source));
    const prepared = flags.has('prepared') ? await prepare(raw) : undefined;
    const project = prepared?.project ?? raw;
    const id = flagValue(flags,'scene');
    const selected = project.scenes.filter(s => id === undefined || s.id === id);
    if (!selected.length) throw new CliUsageError(`Unknown scene ${id}`);
    const fields = flagValue(flags,'fields')?.split(',');
    const scenes = selected.map(s => {
      if (fields) {
        for (const key of fields) if (!Object.hasOwn(schema.$defs.scene.properties,key) && !(prepared && ['startFrame','durationInFrames','transitionOverlapFrames'].includes(key))) throw new CliUsageError(`Unknown field ${key}`);
        return Object.fromEntries(Object.entries(s).filter(([k]) => fields.includes(k)));
      }
      if (id) return s;
      return {id:s.id,layout:s.layout,durationSeconds:s.durationSeconds,layers:s.layers?.map(l => l.id),
        ...('startFrame' in s && 'durationInFrames' in s ? {startFrame:s.startFrame,durationInFrames:s.durationInFrames} : {})};
    });
    emit({projectId:raw.projectId,revision:revision(source),output:raw.output,scenes,
      durationInFrames:prepared?.project.durationInFrames,speechCache:prepared?.speechCache,quality:prepared && inspectQuality(prepared.project)});
    return;
  }

  if (command === 'schema') {
    emit(schema);
    return;
  }

  if (command === 'validate') {
    if (positionals.length !== 1) throw new CliUsageError('Usage: validate <project.json>');
    const path = resolve(positionals[0]);
    const project = await readProjectFile(path);
    const defaults = defaultOptions(flags);
    if (defaults.tempParentDirectory) await mkdir(defaults.tempParentDirectory,{recursive:true});
    const result = await withTemporaryWorkspace(async (workspace) => prepareProject(project, path, {
      publicDir: join(workspace, 'public'),
      cacheDirectory: defaults.cacheDirectory,
      speechProvider: defaults.speechProvider,
      maxTtsCharacters: defaults.maxTtsCharacters,
      maxInputBytes: defaults.maxInputBytes,
      includeSfx: defaults.includeSfx,
      estimateSubtitleChunks: defaults.estimateSubtitleChunks,
    }), defaults.tempParentDirectory);
    const summary = {
      valid: true,
      quality: inspectQuality(result.project),
      speechCache: result.speechCache,
      projectId: result.project.projectId,
      title: result.project.title,
      output: result.project.output,
      durationSeconds: result.project.durationInFrames / result.project.output.fps,
      durationInFrames: result.project.durationInFrames,
      scenes: result.project.scenes.length,
      captions: result.project.captions.length,
      captionTimingSource: result.project.captionTimingSource,
      stagedAssetBytes: result.copiedBytes,
      warnings: result.warnings,
    };
    emit(summary);
    return;
  }

  if (command === 'storyboard' || command === 'preview' || command === 'render' || command === 'still' || command === 'thumbnail' || command === 'gif') {
    if (positionals.length !== 1) throw new CliUsageError(`Usage: ${command} <project.json>`);
    const outputFlag = flagValue(flags, 'output');
    const options = await renderOptionsFor(positionals[0], flags, outputFlag);

    if (command === 'storyboard' || command === 'preview') {
      const scene = flagValue(flags,'scene');
      if (flags.has('srt') || options.vtt || options.captionsJson || options.thumbnail) throw new CliUsageError('Use render for sidecar exports');
      options.srt = undefined;
      if (command === 'storyboard') {
        const raw = flagValue(flags,'frames');
        if (raw !== undefined && !/^\d+(,\d+)*$/.test(raw)) throw new CliUsageError('Use --frames 0,12,24');
        options.story = {scene,frames:raw?.split(',').map(Number),width:options.thumbnailWidth ?? 320,
          columns:flags.has('columns') ? parseNumber(flagValue(flags,'columns'),'--columns',1,12,true) : 4,
          cache:flags.has('cache-frames') ? join(options.cacheDirectory,'storyboards') : undefined};
        options.stillOnly = true;
        options.thumbnail = resolve(outputFlag ?? options.output.replace(/\.mp4$/i,'.storyboard.png'));
        if (!/\.png$/i.test(options.thumbnail)) throw new CliUsageError('Storyboard output must be a PNG');
      } else {
        if (scene && (flags.has('start-frame') || flags.has('end-frame'))) throw new CliUsageError('Choose --scene or a frame range');
        options.output = resolve(outputFlag ?? options.output.replace(/\.mp4$/i,'.preview.mp4'));
        if (!/\.mp4$/i.test(options.output)) throw new CliUsageError('Preview output must be an MP4');
        options.preview = {scene};
        if (flags.has('draft')) {
          options.scale = flags.has('scale') ? options.scale : 0.5;
          options.x264Preset = 'ultrafast';
          options.crf = 28;
        }
      }
    } else if (command === 'still' || command === 'thumbnail') {
      const explicitTarget = flagValue(flags, 'thumbnail') ?? outputFlag;
      options.thumbnail = resolve(explicitTarget ?? `${options.output.replace(/\.mp4$/i, '')}.png`);
      options.thumbnailFrame = flags.has('frame')
        ? parseNumber(flagValue(flags, 'frame'), '--frame', 0, 999_999, true)
        : options.thumbnailFrame;
      options.srt = undefined;
      options.vtt = undefined;
      options.stillOnly = true;
    } else if (command === 'gif') {
      options.output = resolve(outputFlag ?? options.output.replace(/\.mp4$/i, '.gif'));
      options.srt = undefined;
      options.vtt = undefined;
      options.gifOnly = true;
    }

    const report = await renderProjectFile(positionals[0], options);
    const reportPath = flagValue(flags, 'report');
    if (reportPath) {
      await mkdir(dirname(resolve(reportPath)), {recursive: true});
      await writeFile(resolve(reportPath), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    }
    emit(report);
    return;
  }

  if (command === 'batch') {
    if (positionals.length === 0) throw new CliUsageError('Usage: batch <project.json>... --output-dir PATH');
    const envCfg = resolveCloudRenderEnv();
    const outputDirectory = resolve(flagValue(flags, 'output-dir') ?? join(envCfg.outputDir, 'batch'));
    await mkdir(outputDirectory, {recursive: true});
    const batchConcurrency = flags.has('batch-concurrency')
      ? parseNumber(flagValue(flags, 'batch-concurrency'), '--batch-concurrency', 1, 4, true)
      : 1;
    const resume = flags.has('resume');
    const abortController = new AbortController();
    const onSignal = () => abortController.abort(new Error('Batch cancelled'));
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);

    try {
      const summary = await runBatch<RenderReport>({
        projectPaths: positionals,
        concurrency: batchConcurrency,
        signal: abortController.signal,
        worker: async (projectPath, signal) => {
          const project = await readProjectFile(resolve(projectPath));
          const outputPath = join(outputDirectory, `${project.projectId}.mp4`);
          if (resume && await pathExists(outputPath)) {
            return {projectId: project.projectId, outputPath, skipped: true};
          }
          // Isolate concurrent renders into dedicated OS child processes so per-render
          // TMPDIR/TEMP/TMP mutations never collide across workers.
          const report = batchConcurrency > 1
            ? await renderProjectInChildProcess(resolve(projectPath), outputPath, flags, signal)
            : await renderProjectFile(
                projectPath,
                await renderOptionsFor(projectPath, flags, outputPath),
              );
          return {projectId: project.projectId, outputPath, report};
        },
      });
      const payload = {
        rendered: summary.succeeded,
        ...summary,
        reports: summary.items.filter((i) => i.report).map((i) => i.report),
      };
      const reportPath = flagValue(flags, 'report');
      if (reportPath) {
        await mkdir(dirname(resolve(reportPath)), {recursive: true});
        await writeFile(resolve(reportPath), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
      }
      emit(payload);
      if (summary.failed > 0) process.exitCode = 1;
      else if (summary.cancelled > 0) process.exitCode = 130;
    } finally {
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
    }
    return;
  }

  throw new CliUsageError(`Unknown command: ${command}. Run with --help to see available commands.`);
};

main().catch((error: unknown) => {
  const result = failure(error,process.argv[2]);
  process.exitCode = result.exitCode;
  if (process.argv.includes('--result-json')) process.stdout.write(JSON.stringify(result) + '\n');
  else process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
});
