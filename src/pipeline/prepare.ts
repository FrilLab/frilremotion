import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {copyFile, lstat, mkdir, readFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {basename, extname, join, resolve} from 'node:path';
import type {Caption} from '@remotion/captions';
import {assertCaptionBounds, type CaptionAlignmentProvider} from './captions';
import {framesToMilliseconds, ProjectValidationError, secondsToFrames, validateProject} from './project';
import type {PreparedProject, PreparedScene, ProjectMedia, VideoProject} from './project';
import {synthesizeCached, type SpeechProvider} from './speech';

export type PrepareOptions = {
  publicDir: string;
  cacheDirectory: string;
  speechProvider?: SpeechProvider;
  alignmentProvider?: CaptionAlignmentProvider;
  maxTtsCharacters?: number;
  maxInputBytes?: number;
  signal?: AbortSignal;
};

export type PreparedResult = {project: PreparedProject; warnings: string[]; copiedBytes: number};

const audioExtensions = new Set(['.aac', '.flac', '.m4a', '.mp3', '.ogg', '.wav']);
const imageExtensions = new Set(['.avif', '.jpeg', '.jpg', '.png', '.svg', '.webp']);
const videoExtensions = new Set(['.mp4', '.mov', '.webm']);
const isErrno = (error: unknown, code: string): boolean => (error as NodeJS.ErrnoException).code === code;

const hashFile = (path: string): Promise<string> => new Promise((resolveHash, reject) => {
  const hash = createHash('sha256');
  const stream = createReadStream(path);
  stream.on('data', (chunk) => hash.update(chunk));
  stream.on('error', reject);
  stream.on('end', () => resolveHash(hash.digest('hex')));
});

const runFfprobe = async (path: string, streamType: 'audio' | 'video'): Promise<Record<string, unknown>> => {
  const args = [
    '-v', 'error',
    '-select_streams', streamType === 'audio' ? 'a:0' : 'v:0',
    '-show_entries', 'stream=codec_type,duration,width,height,sample_rate,channels:format=duration',
    '-of', 'json',
    path,
  ];
  const result = await new Promise<{code: number | null; stdout: string; stderr: string}>((resolveProbe, rejectProbe) => {
    const child = spawn('ffprobe', args, {stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '';
    let stderr = '';
    const timeout = setTimeout(() => child.kill('SIGTERM'), 20_000);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', (error) => {
      clearTimeout(timeout);
      rejectProbe(new Error(`Could not start ffprobe. Install FFmpeg with ffprobe available on PATH. ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timeout);
      resolveProbe({code, stdout, stderr});
    });
  });
  if (result.code !== 0) throw new Error(`ffprobe could not read ${basename(path)}: ${result.stderr.trim() || `exit ${result.code}`}`);
  let metadata: {streams?: Array<Record<string, unknown>>; format?: Record<string, unknown>};
  try {
    metadata = JSON.parse(result.stdout) as typeof metadata;
  } catch {
    throw new Error(`ffprobe returned invalid metadata for ${basename(path)}`);
  }
  const stream = metadata.streams?.[0];
  if (!stream || stream.codec_type !== streamType) throw new Error(`${basename(path)} has no ${streamType} stream`);
  const duration = Number(stream.duration ?? metadata.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`${basename(path)} has no valid ${streamType} duration`);
  return {...stream, durationSeconds: duration};
};

export const readProjectFile = async (projectPath: string): Promise<VideoProject> => {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(projectPath, 'utf8')) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) throw new ProjectValidationError([`JSON parse error: ${error.message}`]);
    throw error;
  }
  return validateProject(json);
};

/** Resolve and copy local media into an isolated public directory before the browser bundle is built. */
export const prepareProject = async (
  inputProject: VideoProject,
  projectPath: string,
  options: PrepareOptions,
): Promise<PreparedResult> => {
  const project = validateProject(inputProject);
  const projectDirectory = resolve(projectPath, '..');
  const warnings: string[] = [];
  const staged = new Map<string, {src: string; sourcePath: string; byteLength: number}>();
  const probedDurations = new Map<string, number>();
  let copiedBytes = 0;
  const maxInputBytes = options.maxInputBytes ?? 1024 * 1024 * 1024;
  await mkdir(join(options.publicDir, 'assets'), {recursive: true});

  const stageAbsolute = async (sourcePath: string, label: string): Promise<string> => {
    const existing = staged.get(sourcePath);
    if (existing) return existing.src;
    const stat = await lstat(sourcePath).catch((error: unknown) => {
      if (isErrno(error, 'ENOENT')) throw new Error(`Missing local asset: ${label}`);
      throw error;
    });
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`Asset must be a regular local file (symbolic links are rejected): ${label}`);
    if (copiedBytes + stat.size > maxInputBytes) {
      throw new Error(`Project assets exceed the ${Math.round(maxInputBytes / (1024 * 1024))} MB input limit`);
    }
    const digest = await hashFile(sourcePath);
    const safeName = basename(sourcePath).replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90) || 'asset';
    const relative = `assets/${digest.slice(0, 20)}-${safeName}`;
    const target = join(options.publicDir, relative);
    await copyFile(sourcePath, target);
    copiedBytes += stat.size;
    staged.set(sourcePath, {src: relative, sourcePath, byteLength: stat.size});
    return relative;
  };

  const stageLocal = async (reference: string, expected: 'audio' | 'image' | 'video' | 'font', label: string): Promise<string> => {
    const sourcePath = resolve(projectDirectory, reference);
    const extension = extname(sourcePath).toLowerCase();
    const allowed = expected === 'audio' ? audioExtensions : expected === 'image' ? imageExtensions : expected === 'video' ? videoExtensions : new Set(['.woff', '.woff2', '.ttf', '.otf']);
    if (!allowed.has(extension)) throw new Error(`${label} uses unsupported ${expected} extension ${extension || '(none)'}`);
    const relative = await stageAbsolute(sourcePath, label);
    if (expected === 'audio' || expected === 'video') {
      const metadata = await runFfprobe(sourcePath, expected);
      if (expected === 'audio') probedDurations.set(relative, Number(metadata.durationSeconds));
    }
    return relative;
  };

  const preparedScenes: PreparedScene[] = [];
  let timelineFrames = 0;
  for (const scene of project.scenes) {
    if (options.signal?.aborted) throw new Error('Project preparation cancelled');
    const media: ProjectMedia | undefined = scene.media ? {
      ...scene.media,
      src: await stageLocal(scene.media.src, scene.media.type, `scene ${scene.id} media`),
    } : undefined;
    if (scene.media && !scene.media.license && !scene.media.source?.license) {
      warnings.push(`Scene ${scene.id}: media has no license metadata`);
    }

    const sounds = await Promise.all((scene.sounds ?? []).map(async (sound) => {
      if (!sound.license && !sound.source?.license) warnings.push(`Scene ${scene.id} sound ${sound.id}: no license metadata`);
      return {...sound, audio: await stageLocal(sound.audio, 'audio', `scene ${scene.id} sound ${sound.id}`)};
    }));

    let narration = scene.narration;
    let audioDurationSeconds: number | undefined;
    if (narration) {
      if (narration.audio) {
        const audio = await stageLocal(narration.audio, 'audio', `scene ${scene.id} narration`);
        audioDurationSeconds = probedDurations.get(audio);
        narration = {...narration, audio};
      } else if (options.speechProvider) {
        const cached = await synthesizeCached(options.speechProvider, {
          text: narration.text,
          language: narration.language ?? project.language,
          voice: narration.voice,
          rate: narration.rate,
        }, {
          cacheDirectory: options.cacheDirectory,
          maxCharacters: options.maxTtsCharacters,
          signal: options.signal,
        });
        const audio = await stageAbsolute(cached.path, `cached narration for ${scene.id}`);
        const probed = probedDurations.get(audio) ?? Number((await runFfprobe(cached.path, 'audio')).durationSeconds);
        audioDurationSeconds = cached.durationSeconds ?? probed;
        narration = {
          ...narration,
          audio,
          license: narration.license ?? `Provider terms apply: ${options.speechProvider.termsUrl}`,
          source: narration.source ?? {title: `Speech generated by ${options.speechProvider.id}`, url: options.speechProvider.termsUrl, license: options.speechProvider.termsUrl},
        };
      } else {
        throw new Error(`Scene ${scene.id} has narration text but no prepared audio. Add narration.audio or explicitly select a TTS provider.`);
      }
      if (!narration.license && !narration.source?.license) warnings.push(`Scene ${scene.id} narration has no license metadata`);
    }
    const audioFrames = narration && audioDurationSeconds !== undefined
      ? secondsToFrames(audioDurationSeconds, project.output.fps)
      : 0;
    if (narration && !narration.audio) throw new Error(`Scene ${scene.id} narration audio was not prepared`);
    const holdFrames = scene.durationSeconds === undefined ? 0 : secondsToFrames(scene.durationSeconds, project.output.fps);
    const durationInFrames = Math.max(audioFrames, holdFrames);
    if (durationInFrames <= 0) throw new Error(`Scene ${scene.id} has neither a positive duration nor prepared narration audio`);
    const preparedNarration = narration ? {
      ...narration,
      audio: narration.audio as string,
      durationInFrames: audioFrames,
    } : undefined;
    const {narration: _sourceNarration, ...sceneWithoutNarration} = scene;

    preparedScenes.push({
      ...sceneWithoutNarration,
      ...(media ? {media} : {}),
      ...(sounds.length > 0 ? {sounds} : {}),
      ...(preparedNarration ? {narration: preparedNarration} : {}),
      startFrame: timelineFrames,
      durationInFrames,
    });
    timelineFrames += durationInFrames;
    if (timelineFrames > project.output.fps * 600) throw new Error('Project duration exceeds the 10 minute safety limit');
  }

  const music = project.music ? {
    ...project.music,
    audio: await stageLocal(project.music.audio, 'audio', 'background music'),
  } : undefined;
  const font = project.theme?.font ? {
    ...project.theme.font,
    src: await stageLocal(project.theme.font.src, 'font', 'project font'),
  } : undefined;

  let captions: Caption[];
  if (project.captions) {
    const sceneById = new Map(preparedScenes.map((scene) => [scene.id, scene]));
    captions = project.captions.map((caption, index) => {
      const startFrame = secondsToFrames(caption.startSeconds, project.output.fps);
      const endFrame = secondsToFrames(caption.endSeconds, project.output.fps);
      if (caption.sceneId) {
        const scene = sceneById.get(caption.sceneId);
        if (!scene) throw new Error(`Caption ${index + 1} refers to unknown scene ${caption.sceneId}`);
        if (startFrame < scene.startFrame || endFrame > scene.startFrame + scene.durationInFrames) {
          throw new Error(`Caption ${index + 1} falls outside scene ${caption.sceneId}`);
        }
      }
      return {text: caption.text, startMs: framesToMilliseconds(startFrame, project.output.fps), endMs: framesToMilliseconds(endFrame, project.output.fps), timestampMs: null, confidence: null};
    });
  } else if (options.alignmentProvider) {
    captions = [];
    for (const scene of preparedScenes) {
      if (!scene.narration) continue;
      if (options.signal?.aborted) throw new Error('Caption alignment cancelled');
      const sceneDurationMs = framesToMilliseconds(scene.narration.durationInFrames, project.output.fps);
      const aligned = await options.alignmentProvider.align({
        audioPath: resolve(options.publicDir, scene.narration.audio),
        transcript: scene.narration.text,
        language: scene.narration.language ?? project.language,
      }, options.signal);
      assertCaptionBounds(aligned, sceneDurationMs);
      captions.push(...aligned.map((caption) => ({
        ...caption,
        startMs: caption.startMs + framesToMilliseconds(scene.startFrame, project.output.fps),
        endMs: caption.endMs + framesToMilliseconds(scene.startFrame, project.output.fps),
      })));
    }
  } else {
    captions = preparedScenes.flatMap((scene) => scene.narration ? [{
      text: scene.narration.text,
      startMs: framesToMilliseconds(scene.startFrame, project.output.fps),
      endMs: framesToMilliseconds(Math.min(timelineFrames, scene.startFrame + scene.narration.durationInFrames), project.output.fps),
      timestampMs: null,
      confidence: null,
    }] : []);
  }
  assertCaptionBounds(captions, framesToMilliseconds(timelineFrames, project.output.fps));

  const preparedProject: PreparedProject = {
    ...project,
    ...(project.theme ? {theme: {...project.theme, ...(font ? {font} : {})}} : {}),
    scenes: preparedScenes,
    durationInFrames: timelineFrames,
    captions,
    ...(music ? {music} : {}),
  };
  return {project: preparedProject, warnings, copiedBytes};
};
