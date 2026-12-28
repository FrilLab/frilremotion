/**
 * Pure frame-deterministic easing utilities for FrilRemotion visual components.
 * Zero wall-clock timers and zero unseeded randomness.
 */

export const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

export const progressBetween = (frame: number, startFrame: number, durationFrames: number): number => {
  if (durationFrames <= 0) return frame >= startFrame ? 1 : 0;
  return clamp01((frame - startFrame) / durationFrames);
};

export const easeOutCubic = (t: number): number => {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
};

export const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

export const easeOutBack = (t: number, overshoot = 1.35): number => {
  const x = clamp01(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
};

export const easeOutQuint = (t: number): number => {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 5);
};

/** Smooth 0 -> 1 -> 0 bell pulse centered inside [startFrame, startFrame + durationFrames]. */
export const pulseBell = (frame: number, startFrame: number, durationFrames: number): number => {
  if (durationFrames <= 0 || frame < startFrame || frame > startFrame + durationFrames) return 0;
  const u = (frame - startFrame) / durationFrames;
  return Math.sin(Math.PI * u);
};

/** Deterministic continuous subtle breath oscillation in [0, 1] derived purely from frame & fps. */
export const frameWave = (frame: number, fps: number, periodSeconds: number, phaseOffset = 0): number => {
  const periodFrames = Math.max(1, periodSeconds * fps);
  return 0.5 + 0.5 * Math.sin((2 * Math.PI * frame) / periodFrames + phaseOffset);
};
