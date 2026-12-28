import {resolveLayers} from './layers';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {copyFile, lstat, mkdir, readFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {basename, join, resolve} from 'node:path';
import type {Caption} from '@remotion/captions';
import {createProjectAssetResolver, type AssetKind} from './assets';
import {assertCaptionBounds, estimateSceneCaptions, type CaptionAlignmentProvider} from './captions';
import {
  framesToMilliseconds,
  ProjectValidationError,
  secondsToFrames,
  validateProject,
} from './project';
import type {
  CaptionTimingSource,
  PreparedProject,
  PreparedScene,
  PreparedSound,
  ProjectMedia,
  SceneCharacter,
  SourceAttribution,
  VideoProject,
} from './project';
import {compileSceneSoundTriggers} from './sound-binding';
import {synthesizeCached, type SpeechProvider} from './speech';
import {compileTimeline} from './timeline';

export type PrepareOptions = {
  publicDir: string;
  cacheDirectory: string;
  speechProvider?: SpeechProvider;
  alignmentProvider?: CaptionAlignmentProvider;
  maxTtsCharacters?: number;
  maxInputBytes?: number;
  /** Build-time SFX inclusion flag; false skips staging/copying sound effect files. */
  includeSfx?: boolean;
  /** When true, splits long narration captions into estimated chunks instead of single scene cues. */
  estimateSubtitleChunks?: boolean;
  signal?: AbortSignal;
};

export type PreparedResult = {
  project: PreparedProject;
  warnings: string[];
  copiedBytes: number;
  stagedFiles: string[];
  speechCache: {hits: number; misses: number};
};

const isErrno = (error: unknown, code: string): boolean => (error as NodeJS.ErrnoException).code === code;

const hashFile = (path: string): Promise<string> => new Promise((resolveHash, reject) => {
  const hash = createHash('sha256');
  const stream = createReadStream(path);
  stream.on('data', (chunk) => hash.update(chunk));
  stream.on('error', reject);
  stream.on('end', () => resolveHash(hash.digest('hex')));
});

export const runFfprobe = async (path: string, streamType: 'audio' | 'video'): Promise<Record<string, unknown>> => {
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
  const resolver = await createProjectAssetResolver(project, projectDirectory);
  const warnings: string[] = [];
  const speechCache = {hits: 0, misses: 0};
  const staged = new Map<string, {src: string; sourcePath: string; byteLength: number}>();
  const probedDurations = new Map<string, number>();
  let copiedBytes = 0;
  const maxInputBytes = options.maxInputBytes ?? 1024 * 1024 * 1024;
  const sfxEnabled = options.includeSfx === false ? false : (project.audio?.sfxEnabled !== false);
  await mkdir(join(options.publicDir, 'assets'), {recursive: true});

  const stageAbsolute = async (sourcePath: string, label: string): Promise<string> => {
    const existing = staged.get(sourcePath);
    if (existing) return existing.src;
    const stat = await lstat(sourcePath).catch((error: unknown) => {
      if (isErrno(error, 'ENOENT')) throw new Error(`Missing local asset: ${label}`);
      throw error;
    });
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`Asset must be a regular local file (symbolic links are rejected): ${label}`);
    }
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

  const stageLocal = async (
    reference: string,
    expected: AssetKind,
    label: string,
  ): Promise<{src: string; license?: string; source?: SourceAttribution}> => {
    const resolvedAsset = await resolver.resolve(reference, expected, label);
    const relative = await stageAbsolute(resolvedAsset.absolutePath, label);
    if ((expected === 'audio' || expected === 'video') && !probedDurations.has(relative)) {
      const metadata = await runFfprobe(resolvedAsset.absolutePath, expected);
      probedDurations.set(relative, Number(metadata.durationSeconds));
    }
    return {src: relative, license: resolvedAsset.license, source: resolvedAsset.source};
  };

  // First pass: stage visual/narration assets and probe narration durations.
  const intermediateScenes: Array<{
    scene: VideoProject['scenes'][number];
    media?: ProjectMedia;
    character?: SceneCharacter;
    narration?: NonNullable<VideoProject['scenes'][number]['narration']> & {audio: string};
    narrationDurationSeconds?: number;
  }> = [];

  for (const scene of project.scenes) {
    if (options.signal?.aborted) throw new Error('Project preparation cancelled');

    let media: ProjectMedia | undefined;
    if (scene.media) {
      const stagedMedia = await stageLocal(scene.media.src, scene.media.type, `scene ${scene.id} media`);
      const license = scene.media.license ?? stagedMedia.license;
      const source = scene.media.source ?? stagedMedia.source;
      media = {
        ...scene.media,
        src: stagedMedia.src,
        ...(license ? {license} : {}),
        ...(source ? {source} : {}),
      };
      if (!license && !source?.license) {
        warnings.push(`Scene ${scene.id}: media has no license metadata`);
      }
    }

    let character: SceneCharacter | undefined;
    if (scene.character) {
      if (scene.character.asset) {
        const stagedChar = await stageLocal(scene.character.asset, 'image', `scene ${scene.id} character`);
        const license = scene.character.license ?? stagedChar.license;
        const source = scene.character.source ?? stagedChar.source;
        character = {
          ...scene.character,
          asset: stagedChar.src,
          ...(license ? {license} : {}),
          ...(source ? {source} : {}),
        };
        if (!license && !source?.license) warnings.push(`Scene ${scene.id}: character asset has no license metadata`);
      } else {
        character = {...scene.character};
      }
    }

    let narration: (NonNullable<VideoProject['scenes'][number]['narration']> & {audio: string}) | undefined;
    let narrationDurationSeconds: number | undefined;
    if (scene.narration) {
      if (scene.narration.audio) {
        const stagedAudio = await stageLocal(scene.narration.audio, 'audio', `scene ${scene.id} narration`);
        narrationDurationSeconds = probedDurations.get(stagedAudio.src);
        const license = scene.narration.license ?? stagedAudio.license;
        const source = scene.narration.source ?? stagedAudio.source;
        narration = {
          ...scene.narration,
          audio: stagedAudio.src,
          ...(license ? {license} : {}),
          ...(source ? {source} : {}),
        };
      } else if (options.speechProvider) {
        const cached = await synthesizeCached(options.speechProvider, {
          text: scene.narration.text,
          language: scene.narration.language ?? project.language,
          voice: scene.narration.voice,
          rate: scene.narration.rate,
        }, {
          cacheDirectory: options.cacheDirectory,
          maxCharacters: options.maxTtsCharacters,
          signal: options.signal,
        });
        speechCache[cached.cacheHit ? 'hits' : 'misses']++;
        if (cached.isMock) {
          warnings.push(`Scene ${scene.id}: narration generated by mock TTS provider (synthetic audio, not real speech)`);
        }
        const audio = await stageAbsolute(cached.path, `cached narration for ${scene.id}`);
        const probed = probedDurations.get(audio) ?? Number((await runFfprobe(cached.path, 'audio')).durationSeconds);
        narrationDurationSeconds = cached.durationSeconds ?? probed;
        probedDurations.set(audio, probed);
        narration = {
          ...scene.narration,
          audio,
          license: scene.narration.license ?? `Provider terms apply: ${options.speechProvider.termsUrl}`,
          source: scene.narration.source ?? {
            title: `Speech generated by ${options.speechProvider.id}`,
            ...(options.speechProvider.termsUrl.startsWith('http') ? {url: options.speechProvider.termsUrl} : {}),
            license: options.speechProvider.termsUrl,
          },
        };
      } else {
        throw new Error(`Scene ${scene.id} has narration text but no prepared audio. Add narration.audio or explicitly select a TTS provider.`);
      }
      if (!narration.license && !narration.source?.license) {
        warnings.push(`Scene ${scene.id} narration has no license metadata`);
      }
    }

    intermediateScenes.push({
      scene,
      media,
      character,
      narration,
      narrationDurationSeconds,
    });
  }

  // Compile deterministic frame timeline via Timeline Core.
  const timeline = compileTimeline({
    fps: project.output.fps,
    scenes: intermediateScenes.map((entry) => ({
      id: entry.scene.id,
      durationSeconds: entry.scene.durationSeconds,
      narrationDurationSeconds: entry.narrationDurationSeconds,
      transition: entry.scene.transition,
      motion: entry.scene.motion,
      sounds: sfxEnabled ? entry.scene.sounds : undefined,
    })),
    // Explicit caption starts have always rounded up during project preparation.
    captions: project.captions?.map(cue => ({
      ...cue, startSeconds: secondsToFrames(cue.startSeconds, project.output.fps) / project.output.fps,
    })),
    maxDurationSeconds: 600,
  });

  // Second pass: stage enabled SFX and sound-binding cues (build-time exclusion skips disabled SFX files).
  const preparedScenes: PreparedScene[] = [];
  for (let i = 0; i < intermediateScenes.length; i++) {
    const entry = intermediateScenes[i];
    const compiledScene = timeline.scenes[i];
    const scene = entry.scene;
    const preparedSounds: PreparedSound[] = [];

    if (sfxEnabled) {
      if (scene.transition?.sound) {
        const stagedTransitionSound = await stageLocal(
          scene.transition.sound,
          'audio',
          `scene ${scene.id} transition sound`,
        );
        const license = scene.transition.soundLicense ?? stagedTransitionSound.license;
        const source = stagedTransitionSound.source;
        if (!license && !source?.license) warnings.push(`Scene ${scene.id} transition sound: no license metadata`);
        const probedDur = probedDurations.get(stagedTransitionSound.src);
        preparedSounds.push({
          id: `${scene.id}-transition`,
          audio: stagedTransitionSound.src,
          offsetSeconds: 0,
          startFrame: 0,
          gain: scene.transition.soundGain ?? 0.6,
          enabled: true,
          ...(probedDur ? {durationInFrames: secondsToFrames(probedDur, project.output.fps)} : {}),
          ...(license ? {license} : {}),
          ...(source ? {source} : {}),
        });
      }

      for (const sound of scene.sounds ?? []) {
        if (sound.enabled === false) continue;
        const stagedSound = await stageLocal(sound.audio, 'audio', `scene ${scene.id} sound ${sound.id}`);
        const license = sound.license ?? stagedSound.license;
        const source = sound.source ?? stagedSound.source;
        if (!license && !source?.license) warnings.push(`Scene ${scene.id} sound ${sound.id}: no license metadata`);
        const startFrame = secondsToFrames(sound.offsetSeconds ?? 0, project.output.fps, 'round');
        const probedDur = probedDurations.get(stagedSound.src);
        preparedSounds.push({
          ...sound,
          audio: stagedSound.src,
          startFrame,
          ...(probedDur ? {durationInFrames: secondsToFrames(probedDur, project.output.fps)} : {}),
          ...(license ? {license} : {}),
          ...(source ? {source} : {}),
        });
      }

      const boundSounds = compileSceneSoundTriggers({
        projectId: project.projectId,
        scene,
        fps: project.output.fps,
        sceneDurationInFrames: compiledScene.durationInFrames,
        resolver,
        sfxEnabled,
      });
      for (const bound of boundSounds) {
        const stagedBound = await stageLocal(bound.audio, 'audio', `scene ${scene.id} cue ${bound.cueId}`);
        const license = bound.license ?? stagedBound.license;
        const source = bound.source ?? stagedBound.source;
        if (!license && !source?.license) warnings.push(`Scene ${scene.id} sound cue ${bound.cueId}: no license metadata`);
        const probedDur = probedDurations.get(stagedBound.src);
        preparedSounds.push({
          ...bound,
          audio: stagedBound.src,
          ...(probedDur ? {durationInFrames: secondsToFrames(probedDur, project.output.fps)} : {}),
          ...(bound.selectedVariation ? {resolvedVariation: bound.selectedVariation} : {}),
          ...(license ? {license} : {}),
          ...(source ? {source} : {}),
        });
      }
    }

    const audioFrames = entry.narration && entry.narrationDurationSeconds !== undefined
      ? secondsToFrames(entry.narrationDurationSeconds, project.output.fps)
      : 0;
    const narrationOffsetFrames = entry.narration ? compiledScene.transitionOverlapFrames : 0;
    const preparedNarration = entry.narration
      ? {
          ...entry.narration,
          ...(narrationOffsetFrames > 0 ? {startOffsetFrames: narrationOffsetFrames} : {}),
          durationInFrames: audioFrames,
        }
      : undefined;
    const {layers: _sourceLayers, narration: _sourceNarration, sounds: _sourceSounds, character: _sourceChar, ...sceneRest} = scene;

    preparedScenes.push({
      ...sceneRest,
      ...(entry.media ? {media: entry.media} : {}),
      ...(entry.character ? {character: entry.character} : {}),
      ...(preparedSounds.length > 0 ? {sounds: preparedSounds} : {}),
      ...(preparedNarration ? {narration: preparedNarration} : {}),
      startFrame: compiledScene.startFrame,
      durationInFrames: compiledScene.durationInFrames,
      ...(compiledScene.transitionOverlapFrames > 0 ? {transitionOverlapFrames: compiledScene.transitionOverlapFrames} : {}),
    });
  }

  const timelineFrames = timeline.totalDurationInFrames;
  const music = project.music && !project.music.muted && !project.audio?.backgroundMuted
    ? {
        ...project.music,
        audio: (await stageLocal(project.music.audio, 'audio', 'background music')).src,
      }
    : undefined;
  const font = project.theme?.font
    ? {
        ...project.theme.font,
        src: (await stageLocal(project.theme.font.src, 'font', 'project font')).src,
      }
    : undefined;

  let captions: Caption[];
  let captionTimingSource: CaptionTimingSource;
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
      return {
        text: caption.text,
        startMs: framesToMilliseconds(startFrame, project.output.fps),
        endMs: framesToMilliseconds(endFrame, project.output.fps),
        timestampMs: null,
        confidence: null,
      };
    });
    captionTimingSource = 'explicit';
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
      const narrationStartFrame = scene.startFrame + (scene.narration.startOffsetFrames ?? 0);
      captions.push(...aligned.map((caption) => ({
        ...caption,
        startMs: caption.startMs + framesToMilliseconds(narrationStartFrame, project.output.fps),
        endMs: caption.endMs + framesToMilliseconds(narrationStartFrame, project.output.fps),
      })));
    }
    captionTimingSource = 'provider';
  } else if (options.estimateSubtitleChunks) {
    captions = preparedScenes.flatMap((scene) => {
      if (!scene.narration) return [];
      const narrationStartFrame = scene.startFrame + (scene.narration.startOffsetFrames ?? 0);
      const startMs = framesToMilliseconds(narrationStartFrame, project.output.fps);
      const endMs = framesToMilliseconds(Math.min(timelineFrames, narrationStartFrame + scene.narration.durationInFrames), project.output.fps);
      return estimateSceneCaptions(scene.narration.text, startMs, endMs, project.captionsConfig?.maxCharsPerLine ?? 28).captions;
    });
    captionTimingSource = 'estimated';
  } else {
    captions = preparedScenes.flatMap((scene) => {
      if (!scene.narration) return [];
      const narrationStartFrame = scene.startFrame + (scene.narration.startOffsetFrames ?? 0);
      return [{
        text: scene.narration.text,
        startMs: framesToMilliseconds(narrationStartFrame, project.output.fps),
        endMs: framesToMilliseconds(Math.min(timelineFrames, narrationStartFrame + scene.narration.durationInFrames), project.output.fps),
        timestampMs: null,
        confidence: null,
      }];
    });
    captionTimingSource = 'measured-scene';
  }
  assertCaptionBounds(captions, framesToMilliseconds(timelineFrames, project.output.fps));

  for (const [index, scene] of preparedScenes.entries()) {
    const layers = project.scenes[index].layers;
    if (!layers) continue;
    scene.layers = resolveLayers({...scene, layers}, captions, project.output.fps, index);
    for (const layer of scene.layers) {
      if (layer.kind !== 'image') continue;
      const image = await stageLocal(layer.src, 'image', `scene ${scene.id} layer ${layer.id}`);
      layer.src = image.src;
      layer.license ??= image.license ?? image.source?.license;
      if (!layer.license) warnings.push(`Scene ${scene.id} layer ${layer.id}: image has no license metadata`);
    }
  }
  const preparedProject: PreparedProject = {
    ...project,
    ...(project.theme ? {theme: {...project.theme, ...(font ? {font} : {})}} : {}),
    scenes: preparedScenes,
    durationInFrames: timelineFrames,
    captions,
    captionTimingSource,
    ...(music ? {music} : {}),
  };
  return {
    project: preparedProject,
    warnings,
    copiedBytes,
    speechCache,
    stagedFiles: [...staged.values()].map((entry) => entry.src),
  };
};
