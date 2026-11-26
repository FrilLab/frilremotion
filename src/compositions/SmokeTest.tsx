import {AbsoluteFill} from 'remotion';
import {FadeIn} from '../components/FadeIn';

export type SmokeTestProps = {title: string};

/** A minimal preview/render fixture, not a production video template. */
export const SmokeTest = ({title}: SmokeTestProps) => (
  <AbsoluteFill style={{
    backgroundColor: '#111827',
    color: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
    fontFamily: 'sans-serif',
    fontSize: 72,
    fontWeight: 600,
  }}>
    <FadeIn durationInFrames={24}>{title}</FadeIn>
  </AbsoluteFill>
);
