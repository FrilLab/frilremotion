export type SpeechInterval = {startFrame: number; durationInFrames: number};

export type MusicEnvelope = {
  gain: number;
  duckGain: number;
  attackFrames: number;
  releaseFrames: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  totalFrames: number;
};

/** A pure per-frame volume envelope for background music and narration ducking. */
export const musicGainAtFrame = (
  frame: number,
  speech: readonly SpeechInterval[],
  envelope: MusicEnvelope,
): number => {
  const boundedFrame = Math.max(0, Math.min(envelope.totalFrames, frame));
  let fade = 1;
  if (envelope.fadeInFrames > 0) fade = Math.min(fade, boundedFrame / envelope.fadeInFrames);
  if (envelope.fadeOutFrames > 0) {
    fade = Math.min(fade, Math.max(0, (envelope.totalFrames - boundedFrame) / envelope.fadeOutFrames));
  }

  let duck = 1;
  for (const interval of speech) {
    const speechStart = interval.startFrame;
    const speechEnd = interval.startFrame + interval.durationInFrames;
    let localDuck = 1;
    if (boundedFrame >= speechStart && boundedFrame < speechEnd) {
      const attackProgress = envelope.attackFrames === 0
        ? 1
        : Math.min(1, (boundedFrame - speechStart + 1) / envelope.attackFrames);
      localDuck = 1 - (1 - envelope.duckGain) * attackProgress;
    } else if (envelope.releaseFrames > 0 && boundedFrame >= speechEnd && boundedFrame < speechEnd + envelope.releaseFrames) {
      const releaseProgress = (boundedFrame - speechEnd) / envelope.releaseFrames;
      localDuck = envelope.duckGain + (1 - envelope.duckGain) * releaseProgress;
    } else if (boundedFrame >= speechEnd && envelope.releaseFrames === 0) {
      localDuck = 1;
    } else if (boundedFrame < speechStart && envelope.attackFrames > 0 && boundedFrame >= speechStart - envelope.attackFrames) {
      const approachProgress = (boundedFrame - (speechStart - envelope.attackFrames)) / envelope.attackFrames;
      localDuck = 1 - (1 - envelope.duckGain) * approachProgress;
    }
    duck = Math.min(duck, localDuck);
  }

  return Math.max(0, Math.min(1, envelope.gain * fade * duck));
};
