import gsap from 'gsap';
import type {MotionConfig, MotionDirection, MotionPreset} from '../pipeline/project';

export type ResolvedMotionOptions = {
  preset: MotionPreset;
  durationInFrames: number;
  delayFrames: number;
  easing: string;
  direction: MotionDirection;
  intensity: number;
  distance: number;
  fps: number;
  sceneDurationInFrames?: number;
};

export type MotionEvalState = {
  opacity: number;
  x: number;
  y: number;
  scale: number;
  clipProgress: number;
  progress: number;
};

export const DEFAULT_MOTION_EASING: Record<MotionPreset, string> = {
  fade: 'power2.out',
  'fade-in': 'power2.out',
  'fade-out': 'power2.in',
  'fade-up': 'power3.out',
  'slide-left': 'power3.out',
  'slide-in': 'power3.out',
  'slide-out': 'power3.in',
  'scale-in': 'back.out(1.2)',
  reveal: 'power3.out',
  stagger: 'power3.out',
  'text-reveal': 'power3.out',
  'image-pan': 'none',
  'image-zoom': 'none',
  'card-enter': 'power3.out',
  'progress-reveal': 'power2.out',
  counter: 'power2.out',
  none: 'none',
};

export const resolveMotionOptions = (
  input: {
    preset?: MotionPreset;
    motion?: MotionConfig;
    durationInFrames?: number;
    delayFrames?: number;
    fps: number;
    sceneDurationInFrames?: number;
  },
): ResolvedMotionOptions => {
  const preset = input.motion?.preset ?? input.preset ?? 'fade-up';
  const durationInFrames = input.motion?.durationSeconds !== undefined
    ? Math.max(1, Math.ceil(input.motion.durationSeconds * input.fps - 1e-9))
    : Math.max(1, input.durationInFrames ?? 24);
  const delayFrames = input.motion?.delaySeconds !== undefined
    ? Math.max(0, Math.round(input.motion.delaySeconds * input.fps))
    : Math.max(0, input.delayFrames ?? 0);
  const intensity = input.motion?.intensity ?? 1;
  const distance = input.motion?.distance ?? Math.round(56 * intensity);
  const direction: MotionDirection = input.motion?.direction ?? (preset === 'slide-left' ? 'left' : 'up');
  const easing = input.motion?.easing ?? DEFAULT_MOTION_EASING[preset];
  return {
    preset,
    durationInFrames,
    delayFrames,
    easing,
    direction,
    intensity,
    distance,
    fps: input.fps,
    sceneDurationInFrames: input.sceneDurationInFrames,
  };
};

const directionOffset = (direction: MotionDirection, distance: number): {x: number; y: number} => {
  switch (direction) {
    case 'left': return {x: distance, y: 0};
    case 'right': return {x: -distance, y: 0};
    case 'down': return {x: 0, y: -distance};
    case 'up':
    default:
      return {x: 0, y: distance};
  }
};

/**
 * Populate a paused GSAP timeline with a deterministic preset targeting DOM/SVG nodes.
 * Uses only frame-converted durations and delays; never wall-clock playback.
 */
export const populateGsapTimeline = (
  timeline: gsap.core.Timeline,
  target: gsap.TweenTarget,
  options: ResolvedMotionOptions,
  staggerTargets?: gsap.TweenTarget,
): void => {
  const duration = Math.max(1, options.durationInFrames) / options.fps;
  const delay = options.delayFrames / options.fps;
  const {preset, easing, direction, distance, intensity} = options;
  const offset = directionOffset(direction, distance);

  switch (preset) {
    case 'none':
      break;
    case 'fade':
    case 'fade-in':
      timeline.fromTo(target, {opacity: 0}, {opacity: 1, duration, ease: easing}, delay);
      break;
    case 'fade-out': {
      const startTime = options.sceneDurationInFrames !== undefined
        ? Math.max(0, (options.sceneDurationInFrames - options.durationInFrames) / options.fps)
        : delay;
      timeline.fromTo(target, {opacity: 1}, {opacity: 0, duration, ease: easing}, startTime);
      break;
    }
    case 'fade-up':
      timeline.fromTo(target, {opacity: 0, y: distance}, {opacity: 1, y: 0, duration, ease: easing}, delay);
      break;
    case 'slide-left':
      timeline.fromTo(target, {opacity: 0, x: Math.max(distance, 72 * intensity)}, {opacity: 1, x: 0, duration, ease: easing}, delay);
      break;
    case 'slide-in':
      timeline.fromTo(target, {opacity: 0, x: offset.x, y: offset.y}, {opacity: 1, x: 0, y: 0, duration, ease: easing}, delay);
      break;
    case 'slide-out': {
      const startTime = options.sceneDurationInFrames !== undefined
        ? Math.max(0, (options.sceneDurationInFrames - options.durationInFrames) / options.fps)
        : delay;
      timeline.fromTo(target, {opacity: 1, x: 0, y: 0}, {opacity: 0, x: -offset.x, y: -offset.y, duration, ease: easing}, startTime);
      break;
    }
    case 'scale-in':
      timeline.fromTo(
        target,
        {opacity: 0, scale: Math.max(0.5, 1 - 0.12 * intensity)},
        {opacity: 1, scale: 1, duration, ease: easing},
        delay,
      );
      break;
    case 'reveal':
      timeline.fromTo(
        target,
        {opacity: 0.01, clipPath: 'inset(0% 100% 0% 0%)'},
        {opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration, ease: easing},
        delay,
      );
      break;
    case 'text-reveal':
      timeline.fromTo(
        target,
        {opacity: 0, y: Math.round(distance * 0.55), clipPath: 'inset(0% 0% 100% 0%)'},
        {opacity: 1, y: 0, clipPath: 'inset(0% 0% 0% 0%)', duration, ease: easing},
        delay,
      );
      break;
    case 'card-enter':
      timeline.fromTo(
        target,
        {opacity: 0, y: Math.round(distance * 0.7), scale: Math.max(0.8, 1 - 0.06 * intensity)},
        {opacity: 1, y: 0, scale: 1, duration, ease: easing},
        delay,
      );
      break;
    case 'stagger': {
      const items = staggerTargets ?? target;
      timeline.fromTo(
        items,
        {opacity: 0, y: Math.round(distance * 0.5)},
        {opacity: 1, y: 0, duration: Math.max(0.15, duration * 0.65), stagger: Math.max(0.04, duration * 0.15), ease: easing},
        delay,
      );
      break;
    }
    case 'image-pan': {
      const panDuration = options.sceneDurationInFrames !== undefined
        ? Math.max(1, options.sceneDurationInFrames) / options.fps
        : duration;
      const panDist = Math.round(28 * intensity);
      timeline.fromTo(
        target,
        {x: panDist, scale: 1.06},
        {x: -panDist, scale: 1.06, duration: panDuration, ease: 'none'},
        delay,
      );
      break;
    }
    case 'image-zoom': {
      const zoomDuration = options.sceneDurationInFrames !== undefined
        ? Math.max(1, options.sceneDurationInFrames) / options.fps
        : duration;
      timeline.fromTo(
        target,
        {scale: 1},
        {scale: 1 + 0.1 * intensity, duration: zoomDuration, ease: 'none'},
        delay,
      );
      break;
    }
    case 'progress-reveal':
      timeline.fromTo(
        target,
        {scaleX: 0, transformOrigin: 'left center', opacity: 0.4},
        {scaleX: 1, transformOrigin: 'left center', opacity: 1, duration, ease: easing},
        delay,
      );
      break;
    case 'counter':
      timeline.fromTo(target, {opacity: 0, scale: 0.94}, {opacity: 1, scale: 1, duration, ease: easing}, delay);
      break;
  }
};

/**
 * Pure deterministic GSAP preset evaluator operating on a plain numeric state object.
 * Uses a paused GSAP timeline seeked directly to `frame / fps` so unit tests and
 * non-DOM numeric animations (counters, charts, progress) share the exact GSAP easing curves.
 */
export const evaluateGsapPresetAtFrame = (
  preset: MotionPreset,
  frame: number,
  options: {
    fps?: number;
    durationInFrames?: number;
    delayFrames?: number;
    easing?: string;
    direction?: MotionDirection;
    intensity?: number;
    distance?: number;
    sceneDurationInFrames?: number;
  } = {},
): MotionEvalState => {
  const fps = options.fps ?? 30;
  const resolved = resolveMotionOptions({
    preset,
    durationInFrames: options.durationInFrames ?? 24,
    delayFrames: options.delayFrames ?? 0,
    fps,
    sceneDurationInFrames: options.sceneDurationInFrames,
    motion: {
      preset,
      ...(options.easing ? {easing: options.easing} : {}),
      ...(options.direction ? {direction: options.direction} : {}),
      ...(options.intensity !== undefined ? {intensity: options.intensity} : {}),
      ...(options.distance !== undefined ? {distance: options.distance} : {}),
    },
  });

  const state: MotionEvalState = {
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    clipProgress: 1,
    progress: 1,
  };

  if (preset === 'none') return state;

  const duration = Math.max(1, resolved.durationInFrames) / fps;
  const delay = resolved.delayFrames / fps;
  const offset = directionOffset(resolved.direction, resolved.distance);
  const tl = gsap.timeline({paused: true});

  switch (preset) {
    case 'fade':
    case 'fade-in':
      tl.fromTo(state, {opacity: 0, progress: 0}, {opacity: 1, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'fade-out': {
      const startTime = resolved.sceneDurationInFrames !== undefined
        ? Math.max(0, (resolved.sceneDurationInFrames - resolved.durationInFrames) / fps)
        : delay;
      tl.fromTo(state, {opacity: 1, progress: 0}, {opacity: 0, progress: 1, duration, ease: resolved.easing}, startTime);
      break;
    }
    case 'fade-up':
      tl.fromTo(state, {opacity: 0, y: resolved.distance, progress: 0}, {opacity: 1, y: 0, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'slide-left':
      tl.fromTo(state, {opacity: 0, x: Math.max(resolved.distance, 72 * resolved.intensity), progress: 0}, {opacity: 1, x: 0, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'slide-in':
      tl.fromTo(state, {opacity: 0, x: offset.x, y: offset.y, progress: 0}, {opacity: 1, x: 0, y: 0, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'slide-out': {
      const startTime = resolved.sceneDurationInFrames !== undefined
        ? Math.max(0, (resolved.sceneDurationInFrames - resolved.durationInFrames) / fps)
        : delay;
      tl.fromTo(state, {opacity: 1, x: 0, y: 0, progress: 0}, {opacity: 0, x: -offset.x, y: -offset.y, progress: 1, duration, ease: resolved.easing}, startTime);
      break;
    }
    case 'scale-in':
      tl.fromTo(state, {opacity: 0, scale: Math.max(0.5, 1 - 0.12 * resolved.intensity), progress: 0}, {opacity: 1, scale: 1, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'reveal':
    case 'text-reveal':
      tl.fromTo(state, {opacity: 0, y: preset === 'text-reveal' ? resolved.distance * 0.55 : 0, clipProgress: 0, progress: 0}, {opacity: 1, y: 0, clipProgress: 1, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'card-enter':
      tl.fromTo(state, {opacity: 0, y: resolved.distance * 0.7, scale: Math.max(0.8, 1 - 0.06 * resolved.intensity), progress: 0}, {opacity: 1, y: 0, scale: 1, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'stagger':
      tl.fromTo(state, {opacity: 0, y: resolved.distance * 0.5, progress: 0}, {opacity: 1, y: 0, progress: 1, duration, ease: resolved.easing}, delay);
      break;
    case 'image-pan': {
      const panDist = Math.round(28 * resolved.intensity);
      const panDur = resolved.sceneDurationInFrames !== undefined ? resolved.sceneDurationInFrames / fps : duration;
      tl.fromTo(state, {x: panDist, scale: 1.06, progress: 0}, {x: -panDist, scale: 1.06, progress: 1, duration: panDur, ease: 'none'}, delay);
      break;
    }
    case 'image-zoom': {
      const zoomDur = resolved.sceneDurationInFrames !== undefined ? resolved.sceneDurationInFrames / fps : duration;
      tl.fromTo(state, {scale: 1, progress: 0}, {scale: 1 + 0.1 * resolved.intensity, progress: 1, duration: zoomDur, ease: 'none'}, delay);
      break;
    }
    case 'progress-reveal':
    case 'counter':
      tl.fromTo(state, {opacity: 0, progress: 0, clipProgress: 0}, {opacity: 1, progress: 1, clipProgress: 1, duration, ease: resolved.easing}, delay);
      break;
  }

  const time = Math.max(0, frame) / fps;
  tl.seek(time, false);
  tl.kill();
  return {
    opacity: state.opacity,
    x: state.x,
    y: state.y,
    scale: state.scale,
    clipProgress: state.clipProgress,
    progress: state.progress,
  };
};

/** Evaluate a GSAP-eased counter value deterministically for a given frame. */
export const evaluateCounterValue = (
  frame: number,
  options: {from: number; to: number; durationInFrames: number; delayFrames?: number; fps?: number; easing?: string},
): number => {
  const evaluated = evaluateGsapPresetAtFrame('counter', frame, {
    fps: options.fps ?? 30,
    durationInFrames: options.durationInFrames,
    delayFrames: options.delayFrames ?? 0,
    easing: options.easing ?? 'power2.out',
  });
  return options.from + (options.to - options.from) * evaluated.progress;
};
