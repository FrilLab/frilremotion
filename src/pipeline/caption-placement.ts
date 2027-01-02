/** All coordinates use the caller's layout units. End frames are exclusive. */
export type CaptionBox = {x: number; y: number; width: number; height: number};
export type CaptionInterval = {startFrame: number; endFrame: number};
export type ReservedArea = CaptionBox & CaptionInterval;

function checkInterval(span: CaptionInterval) {
  if (!Number.isSafeInteger(span.startFrame) || span.startFrame < 0 ||
      !Number.isSafeInteger(span.endFrame) || span.endFrame <= span.startFrame) {
    throw new RangeError('Expected a nonempty frame interval');
  }
}

function checkBox(box: CaptionBox) {
  const {x, y, width, height} = box;
  if (![x, y, width, height, x + width, y + height].every(Number.isFinite) ||
      width <= 0 || height <= 0) {
    throw new RangeError('Expected finite coordinates and positive dimensions');
  }
}

/**
 * Pick one slot for the entire cue, so moving graphics never push it mid-sentence.
 * Pass the swept bounds of each graphic during its active interval.
 * A null result means reflow is needed. Do not drop the caption.
 */
export function placeCaption(
  cue: CaptionInterval,
  safe: CaptionBox,
  slots: readonly CaptionBox[],
  reserved: readonly ReservedArea[],
  gap = 0,
): CaptionBox | null {
  checkInterval(cue);
  checkBox(safe);
  slots.forEach(checkBox);
  if (!Number.isFinite(gap) || gap < 0) throw new RangeError('Expected a nonnegative gap');
  const active = reserved.filter((area) => {
    checkBox(area);
    checkInterval(area);
    return area.startFrame < cue.endFrame && cue.startFrame < area.endFrame;
  });
  return slots.find((slot) =>
    slot.x >= safe.x && slot.y >= safe.y &&
    slot.x + slot.width <= safe.x + safe.width &&
    slot.y + slot.height <= safe.y + safe.height &&
    active.every((area) =>
      slot.x + slot.width + gap <= area.x || area.x + area.width + gap <= slot.x ||
      slot.y + slot.height + gap <= area.y || area.y + area.height + gap <= slot.y
    )
  ) ?? null;
}
