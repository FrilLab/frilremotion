import type {AudioControls} from './project';

export type SpeechInterval = {startFrame: number; durationInFrames: number};

export type MusicEnvelope = {
  gain: number;
  duckGain: number;
  attackFrames: number;
  releaseFrames: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  totalFrames: number;
  muted?: boolean;
};

export type TrackEnvelope = {
  gain: number;
  muted?: boolean;
  fadeInFrames?: number;
  fadeOutFrames?: number;
  totalFrames: number;
};

/**
 * Pure per-frame volume envelope for background music and narration ducking.
 * Safe in both Node and Remotion browser render contexts.
 */
export const musicGainAtFrame = (
  frame: number,
  speech: readonly SpeechInterval[],
  envelope: MusicEnvelope,
): number => {
  if (envelope.muted) return 0;
  const boundedFrame = Math.max(0, Math.min(envelope.totalFrames, frame));
  let fade = 1;
  if (envelope.fadeInFrames > 0) fade = Math.min(fade, boundedFrame / envelope.fadeInFrames);
  if (envelope.fadeOutFrames > 0) {
    fade = Math.min(fade, Math.max(0, (envelope.totalFrames - boundedFrame) / envelope.fadeOutFrames));
  }

  let duck = 1;
  for (const interval of speech) {
    if (interval.durationInFrames <= 0) continue;
    const speechStart = interval.startFrame;
    const speechEnd = interval.startFrame + interval.durationInFrames;
    let localDuck = 1;
    if (boundedFrame >= speechStart && boundedFrame < speechEnd) {
      localDuck = envelope.duckGain;
    } else if (envelope.releaseFrames > 0 && boundedFrame >= speechEnd && boundedFrame < speechEnd + envelope.releaseFrames) {
      const releaseProgress = (boundedFrame - speechEnd) / envelope.releaseFrames;
      localDuck = envelope.duckGain + (1 - envelope.duckGain) * releaseProgress;
    } else if (boundedFrame < speechStart && envelope.attackFrames > 0 && boundedFrame >= speechStart - envelope.attackFrames) {
      const approachProgress = (boundedFrame - (speechStart - envelope.attackFrames)) / envelope.attackFrames;
      localDuck = 1 - (1 - envelope.duckGain) * approachProgress;
    }
    duck = Math.min(duck, localDuck);
  }

  return Math.max(0, Math.min(1, envelope.gain * fade * duck));
};

/** Pure per-frame volume envelope for narration or sound effect clips. */
export const trackGainAtFrame = (frame: number, envelope: TrackEnvelope): number => {
  if (envelope.muted || envelope.gain <= 0) return 0;
  const totalFrames = Math.max(1, envelope.totalFrames);
  const boundedFrame = Math.max(0, Math.min(totalFrames, frame));
  let fade = 1;
  const fadeIn = envelope.fadeInFrames ?? 0;
  const fadeOut = envelope.fadeOutFrames ?? 0;
  if (fadeIn > 0) fade = Math.min(fade, boundedFrame / fadeIn);
  if (fadeOut > 0) fade = Math.min(fade, Math.max(0, (totalFrames - boundedFrame) / fadeOut));
  return Math.max(0, Math.min(2, envelope.gain * fade));
};

export type TrackCategory = 'narration' | 'background' | 'sfx';

/**
 * Compute effective track gain from project AudioControls with optional clip-guard headroom.
 * When `clipGuard` is enabled and multiple simultaneous tracks sum above 1.0,
 * gains are scaled down smoothly to prevent digital clipping.
 */
export const resolveEffectiveTrackGain = (
  category: TrackCategory,
  baseGain: number,
  controls?: AudioControls,
  simultaneousGainSum?: number,
): number => {
  const master = controls?.masterGain ?? 1;
  if (master <= 0 || baseGain <= 0) return 0;
  if (category === 'narration') {
    if (controls?.narrationMuted) return 0;
    baseGain *= controls?.narrationVolume ?? 1;
  } else if (category === 'background') {
    if (controls?.backgroundMuted) return 0;
    baseGain *= controls?.backgroundVolume ?? 1;
  } else {
    if (controls?.sfxEnabled === false || controls?.sfxMuted) return 0;
    baseGain *= controls?.sfxVolume ?? 1;
  }
  let effective = baseGain * master;
  const clipGuard = controls?.clipGuard ?? true;
  if (clipGuard && simultaneousGainSum !== undefined && simultaneousGainSum > 1) {
    effective = effective / simultaneousGainSum;
  }
  return Math.max(0, Math.min(clipGuard ? 1 : 2, effective));
};

/**
 * Deterministic 32-bit FNV-1a hash used for reproducible sound variation selection.
 * Pure JS so identical inputs always select the identical variation across platforms and renders.
 */
export const deterministicHash32 = (seed: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/** Select a deterministic audio variation for a given seed. */
export const selectDeterministicVariation = <T>(candidates: readonly T[], seed: string): T => {
  if (candidates.length === 0) {
    throw new RangeError('selectDeterministicVariation requires at least one candidate');
  }
  if (candidates.length === 1) return candidates[0];
  const index = deterministicHash32(seed) % candidates.length;
  return candidates[index];
};
