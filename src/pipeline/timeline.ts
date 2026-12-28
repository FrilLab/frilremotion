/**
 * Independent, frame-deterministic Timeline Core.
 *
 * Frame rounding policy:
 * - Positive durations round UP via `ceil(seconds * fps - 1e-9)` so audio is never clipped.
 * - Offsets and timestamps use the same deterministic frame conversion unless `mode` is explicitly specified.
 * - All internal timeline positions are integer frames to avoid floating-point drift.
 */

export type RoundingMode = 'ceil' | 'round' | 'floor';

export type TimelineTransitionType = 'cut' | 'fade' | 'slide-left' | 'slide-up';

export type TimelineSceneInput = {
  id: string;
  durationSeconds?: number;
  narrationDurationSeconds?: number;
  transition?: {
    type: TimelineTransitionType;
    durationSeconds?: number;
  };
  motion?: {
    delaySeconds?: number;
    durationSeconds?: number;
  };
  sounds?: Array<{
    id: string;
    offsetSeconds?: number;
    durationSeconds?: number;
    enabled?: boolean;
    gain?: number;
  }>;
};

export type CompiledMotionWindow = {
  delayFrames: number;
  durationInFrames: number;
  startFrame: number;
  endFrame: number;
};

export type CompiledAudioPlacement = {
  id: string;
  track: 'narration' | 'music' | 'sfx';
  sceneId?: string;
  startFrame: number;
  endFrame: number;
  durationInFrames: number;
  gain: number;
};

export type CompiledTimelineScene = {
  id: string;
  index: number;
  startFrame: number;
  endFrame: number;
  durationInFrames: number;
  transitionType: TimelineTransitionType;
  transitionOverlapFrames: number;
  motionWindow: CompiledMotionWindow;
  narrationInterval?: {
    startFrame: number;
    endFrame: number;
    durationInFrames: number;
  };
};

export type CompiledCaptionWindow = {
  index: number;
  text: string;
  sceneId?: string;
  startFrame: number;
  endFrame: number;
  startMs: number;
  endMs: number;
};

export type CompiledTimeline = {
  fps: number;
  totalDurationInFrames: number;
  totalDurationSeconds: number;
  scenes: CompiledTimelineScene[];
  audioTracks: CompiledAudioPlacement[];
  captions: CompiledCaptionWindow[];
};

export type TimelineCaptionInput = {
  text: string;
  startSeconds: number;
  endSeconds: number;
  sceneId?: string;
};

export type CompileTimelineInput = {
  fps: number;
  scenes: readonly TimelineSceneInput[];
  captions?: readonly TimelineCaptionInput[];
  maxDurationSeconds?: number;
  music?: {
    id?: string;
    gain?: number;
    startOffsetSeconds?: number;
    endTrimSeconds?: number;
    enabled?: boolean;
  };
};

export class TimelineError extends Error {
  readonly code: string;

  constructor(code: string, message: string, readonly context?: {sceneId: string; layerId: string; path?: string; actual?: number; expected?: {max: number}}) {
    super(message);
    this.name = 'TimelineError';
    this.code = code;
  }
}

const EPSILON = 1e-9;

/** Round positive durations up so audio never loses its final partial frame. */
export const secondsToFrames = (seconds: number, fps: number, mode: RoundingMode = 'ceil'): number => {
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isInteger(fps) || fps <= 0) {
    throw new RangeError('seconds must be non-negative and fps must be a positive integer');
  }
  if (seconds === 0) return 0;
  const exact = seconds * fps;
  if (mode === 'floor') return Math.floor(exact + EPSILON) || 0;
  if (mode === 'round') return Math.round(exact) || 0;
  return Math.ceil(exact - EPSILON) || 0;
};

export const framesToSeconds = (frames: number, fps: number): number => {
  if (!Number.isFinite(frames) || !Number.isInteger(fps) || fps <= 0) {
    throw new RangeError('frames must be finite and fps must be a positive integer');
  }
  return frames / fps;
};

export const framesToMilliseconds = (frames: number, fps: number): number => {
  if (!Number.isFinite(frames) || !Number.isInteger(fps) || fps <= 0) {
    throw new RangeError('frames must be finite and fps must be a positive integer');
  }
  return Math.round((frames * 1000) / fps);
};

export const millisecondsToFrames = (milliseconds: number, fps: number, mode: RoundingMode = 'ceil'): number => {
  if (!Number.isFinite(milliseconds) || milliseconds < 0 || !Number.isInteger(fps) || fps <= 0) {
    throw new RangeError('milliseconds must be non-negative and fps must be a positive integer');
  }
  return secondsToFrames(milliseconds / 1000, fps, mode);
};

/**
 * Compile ordered scenes, transitions, audio tracks, motion intervals and captions
 * into integer frame coordinates.
 */
export const compileTimeline = (input: CompileTimelineInput): CompiledTimeline => {
  const {fps, scenes} = input;
  if (!Number.isInteger(fps) || fps < 1 || fps > 120) {
    throw new TimelineError('INVALID_FPS', `fps must be an integer from 1 to 120 (got ${String(fps)})`);
  }
  if (!Array.isArray(scenes) || scenes.length === 0) {
    throw new TimelineError('EMPTY_PROJECT', 'Timeline requires at least one scene');
  }

  const maxDurationSeconds = input.maxDurationSeconds ?? 600;
  const maxFrames = fps * maxDurationSeconds;
  const seenIds = new Set<string>();
  const compiledScenes: CompiledTimelineScene[] = [];
  const audioTracks: CompiledAudioPlacement[] = [];
  let cursorFrame = 0;

  for (let index = 0; index < scenes.length; index++) {
    const scene = scenes[index];
    if (!scene.id || !scene.id.trim()) {
      throw new TimelineError('INVALID_SCENE_ID', `Scene at index ${index} must have a non-empty id`);
    }
    if (seenIds.has(scene.id)) {
      throw new TimelineError('DUPLICATE_SCENE_ID', `Duplicate scene id: ${scene.id}`);
    }
    seenIds.add(scene.id);

    if (scene.durationSeconds !== undefined && (!Number.isFinite(scene.durationSeconds) || scene.durationSeconds <= 0)) {
      throw new TimelineError('INVALID_DURATION', `Scene ${scene.id} durationSeconds must be a positive finite number`);
    }
    if (
      scene.narrationDurationSeconds !== undefined
      && (!Number.isFinite(scene.narrationDurationSeconds) || scene.narrationDurationSeconds <= 0)
    ) {
      throw new TimelineError('INVALID_NARRATION_DURATION', `Scene ${scene.id} narrationDurationSeconds must be positive`);
    }

    const holdFrames = scene.durationSeconds !== undefined ? secondsToFrames(scene.durationSeconds, fps) : 0;
    const narrationFrames = scene.narrationDurationSeconds !== undefined
      ? secondsToFrames(scene.narrationDurationSeconds, fps)
      : 0;
    const baseDurationFrames = Math.max(holdFrames, narrationFrames);
    if (baseDurationFrames <= 0) {
      throw new TimelineError('ZERO_DURATION', `Scene ${scene.id} resolved to 0 frames; provide durationSeconds or narration audio`);
    }

    const transitionType: TimelineTransitionType = scene.transition?.type ?? 'cut';
    let transitionOverlapFrames = 0;
    if (index > 0 && transitionType !== 'cut') {
      const requestedSeconds = scene.transition?.durationSeconds ?? 0.35;
      if (!Number.isFinite(requestedSeconds) || requestedSeconds < 0) {
        throw new TimelineError('INVALID_TRANSITION', `Scene ${scene.id} transition duration must be non-negative`);
      }
      const requestedFrames = secondsToFrames(requestedSeconds, fps);
      const previousScene = compiledScenes[index - 1];
      const maxOverlap = Math.floor(Math.min(previousScene.durationInFrames, baseDurationFrames) / 2);
      transitionOverlapFrames = Math.min(requestedFrames, maxOverlap);
    }

    // When a scene has both a transition overlap and narration, offset narration past the overlap
    // so adjacent voices and auto-captions never collide during the visual transition.
    const narrationOffsetFrames = narrationFrames > 0 ? transitionOverlapFrames : 0;
    const durationInFrames = Math.max(holdFrames, narrationOffsetFrames + narrationFrames);

    const startFrame = Math.max(0, cursorFrame - transitionOverlapFrames);
    const endFrame = startFrame + durationInFrames;

    const delaySeconds = scene.motion?.delaySeconds ?? 0;
    const motionDurationSeconds = scene.motion?.durationSeconds ?? Math.min(0.8, durationInFrames / fps);
    if (!Number.isFinite(delaySeconds) || delaySeconds < 0) {
      throw new TimelineError('INVALID_MOTION_DELAY', `Scene ${scene.id} motion delay must be non-negative`);
    }
    if (!Number.isFinite(motionDurationSeconds) || motionDurationSeconds < 0) {
      throw new TimelineError('INVALID_MOTION_DURATION', `Scene ${scene.id} motion duration must be non-negative`);
    }
    const delayFrames = Math.min(durationInFrames - 1, secondsToFrames(delaySeconds, fps, 'round'));
    const motionDurationFrames = Math.max(1, Math.min(durationInFrames - delayFrames, secondsToFrames(motionDurationSeconds, fps)));
    const motionWindow: CompiledMotionWindow = {
      delayFrames,
      durationInFrames: motionDurationFrames,
      startFrame: startFrame + delayFrames,
      endFrame: startFrame + delayFrames + motionDurationFrames,
    };

    const narrationInterval = narrationFrames > 0
      ? {
          startFrame: startFrame + narrationOffsetFrames,
          endFrame: startFrame + narrationOffsetFrames + narrationFrames,
          durationInFrames: narrationFrames,
        }
      : undefined;

    if (narrationInterval) {
      audioTracks.push({
        id: `${scene.id}:narration`,
        track: 'narration',
        sceneId: scene.id,
        startFrame: narrationInterval.startFrame,
        endFrame: narrationInterval.endFrame,
        durationInFrames: narrationInterval.durationInFrames,
        gain: 1,
      });
    }

    for (const sound of scene.sounds ?? []) {
      if (sound.enabled === false) continue;
      const offsetSeconds = sound.offsetSeconds ?? 0;
      if (!Number.isFinite(offsetSeconds) || offsetSeconds < 0) {
        throw new TimelineError('INVALID_SOUND_OFFSET', `Sound ${sound.id} in scene ${scene.id} has negative offset`);
      }
      const offsetFrames = secondsToFrames(offsetSeconds, fps, 'round');
      const sfxStart = startFrame + offsetFrames;
      if (sfxStart >= endFrame) {
        throw new TimelineError('SOUND_OUT_OF_BOUNDS', `Sound ${sound.id} starts at frame ${sfxStart}, past scene ${scene.id} end (${endFrame})`);
      }
      const sfxDuration = sound.durationSeconds !== undefined
        ? Math.max(1, secondsToFrames(sound.durationSeconds, fps))
        : Math.max(1, endFrame - sfxStart);
      audioTracks.push({
        id: sound.id,
        track: 'sfx',
        sceneId: scene.id,
        startFrame: sfxStart,
        endFrame: sfxStart + sfxDuration,
        durationInFrames: sfxDuration,
        gain: sound.gain ?? 1,
      });
    }

    compiledScenes.push({
      id: scene.id,
      index,
      startFrame,
      endFrame,
      durationInFrames,
      transitionType,
      transitionOverlapFrames,
      motionWindow,
      ...(narrationInterval ? {narrationInterval} : {}),
    });

    cursorFrame = endFrame;
    if (cursorFrame > maxFrames) {
      throw new TimelineError(
        'MAX_DURATION_EXCEEDED',
        `Project duration (${(cursorFrame / fps).toFixed(2)}s) exceeds maximum allowed ${maxDurationSeconds}s`,
      );
    }
  }

  if (input.music && input.music.enabled !== false) {
    const startOffsetFrames = secondsToFrames(input.music.startOffsetSeconds ?? 0, fps, 'round');
    const endTrimFrames = secondsToFrames(input.music.endTrimSeconds ?? 0, fps, 'round');
    const musicDuration = Math.max(0, cursorFrame - endTrimFrames);
    if (musicDuration > 0) {
      audioTracks.push({
        id: input.music.id ?? 'background-music',
        track: 'music',
        startFrame: 0,
        endFrame: musicDuration,
        durationInFrames: musicDuration,
        gain: input.music.gain ?? 0.14,
      });
    }
    if (startOffsetFrames < 0) {
      throw new TimelineError('INVALID_MUSIC_OFFSET', 'music startOffsetSeconds must be non-negative');
    }
  }

  const sceneById = new Map(compiledScenes.map((scene) => [scene.id, scene]));
  const compiledCaptions: CompiledCaptionWindow[] = [];
  let previousEndFrame = 0;

  for (let index = 0; index < (input.captions?.length ?? 0); index++) {
    const caption = input.captions![index];
    if (!caption.text.trim()) {
      throw new TimelineError('EMPTY_CAPTION', `Caption ${index + 1} must have non-empty text`);
    }
    if (!Number.isFinite(caption.startSeconds) || !Number.isFinite(caption.endSeconds) || caption.startSeconds < 0 || caption.endSeconds <= caption.startSeconds) {
      throw new TimelineError('INVALID_CAPTION_RANGE', `Caption ${index + 1} has invalid start/end timestamps`);
    }
    const startFrame = secondsToFrames(caption.startSeconds, fps, 'round');
    const endFrame = secondsToFrames(caption.endSeconds, fps, 'ceil');
    if (endFrame <= startFrame) {
      throw new TimelineError('INVALID_CAPTION_RANGE', `Caption ${index + 1} must span at least 1 frame`);
    }
    if (endFrame > cursorFrame) {
      throw new TimelineError('CAPTION_OUT_OF_BOUNDS', `Caption ${index + 1} ends at frame ${endFrame}, outside timeline (${cursorFrame})`);
    }
    if (startFrame < previousEndFrame) {
      throw new TimelineError('CAPTION_OVERLAP', `Caption ${index + 1} overlaps the previous caption (frame ${startFrame} < ${previousEndFrame})`);
    }
    if (caption.sceneId) {
      const scene = sceneById.get(caption.sceneId);
      if (!scene) {
        throw new TimelineError('UNKNOWN_CAPTION_SCENE', `Caption ${index + 1} references unknown scene ${caption.sceneId}`);
      }
      if (startFrame < scene.startFrame || endFrame > scene.endFrame) {
        throw new TimelineError('CAPTION_OUT_OF_SCENE', `Caption ${index + 1} falls outside scene ${caption.sceneId}`);
      }
    }
    previousEndFrame = endFrame;
    compiledCaptions.push({
      index,
      text: caption.text,
      ...(caption.sceneId ? {sceneId: caption.sceneId} : {}),
      startFrame,
      endFrame,
      startMs: framesToMilliseconds(startFrame, fps),
      endMs: framesToMilliseconds(endFrame, fps),
    });
  }

  return {
    fps,
    totalDurationInFrames: cursorFrame,
    totalDurationSeconds: framesToSeconds(cursorFrame, fps),
    scenes: compiledScenes,
    audioTracks,
    captions: compiledCaptions,
  };
};
