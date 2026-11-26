import type {ReactNode} from 'react';
import {interpolate, useCurrentFrame} from 'remotion';

export type FadeInProps = {
  children: ReactNode;
  /** Frame at which the fade starts, relative to the current Sequence. */
  startFrame?: number;
  /** Number of frames until fully visible. */
  durationInFrames?: number;
};

export const FadeIn = ({
  children,
  startFrame = 0,
  durationInFrames = 15,
}: FadeInProps) => {
  const frame = useCurrentFrame();
  if (!Number.isFinite(startFrame) || !Number.isFinite(durationInFrames) || durationInFrames <= 0) {
    throw new Error('FadeIn requires a finite startFrame and a positive finite durationInFrames.');
  }
  const opacity = interpolate(frame - startFrame, [0, durationInFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return <div style={{opacity}}>{children}</div>;
};
