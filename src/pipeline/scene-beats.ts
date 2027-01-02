type Range = {startFrame: number; endFrame: number};

/** Map measured speech intervals to a scene without stretching the recording.
 * All ranges are half-open. Silence is held by the preceding beat.
 */
export function sceneBeats(scene: Range, speech: readonly Range[]) {
  function validate(range: Range) {
    if (!Number.isSafeInteger(range.startFrame) || !Number.isSafeInteger(range.endFrame)
        || range.startFrame < 0 || range.startFrame >= range.endFrame) {
      throw new RangeError('Expected a nonempty frame interval');
    }
  }
  validate(scene);
  const beats: Array<Range & {index: number; localStart: number; localEnd: number}> = [];
  speech.forEach((range, index) => {
    validate(range);
    if (index && range.startFrame < speech[index - 1].endFrame) throw new RangeError('Overlapping speech');
    const startFrame = Math.max(scene.startFrame, range.startFrame);
    const endFrame = Math.min(scene.endFrame, range.endFrame);
    if (endFrame > startFrame) beats.push({index, startFrame, endFrame,
      localStart: startFrame - scene.startFrame, localEnd: endFrame - scene.startFrame});
  });
  return {
    beats,
    sample(frame: number) {
      if (!Number.isSafeInteger(frame) || frame < scene.startFrame || frame >= scene.endFrame)
        throw new RangeError('Frame outside scene');
      let ordinal = beats.length - 1;
      while (ordinal >= 0 && frame < beats[ordinal].startFrame) ordinal--;
      if (ordinal < 0) return null;
      const beat = beats[ordinal];
      const duration = beat.endFrame - beat.startFrame;
      const progress = duration === 1 ? 1 : Math.min(1, (frame - beat.startFrame) / (duration - 1));
      return {ordinal, index: beat.index, speaking: frame < beat.endFrame, progress};
    },
  };
}
