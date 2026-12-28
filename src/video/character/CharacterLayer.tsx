import React from 'react';
import {useGsapTimeline} from '@remotion/gsap';
import {Img, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {CharacterExpression, CharacterPose, SceneCharacter} from '../../pipeline/project';
import {populateGsapTimeline, resolveMotionOptions} from '../motion';
import {getResponsiveTokens} from '../tokens';

export type CharacterRendererProps = {
  character: SceneCharacter;
  accent: string;
  sceneDurationInFrames: number;
};

/** Small extension contract for plugging external character renderers into FrilRemotion. */
export type CharacterRenderer = React.FC<CharacterRendererProps>;

const BuiltinVectorPresenter: React.FC<{
  pose: CharacterPose;
  expression: CharacterExpression;
  accent: string;
  size: number;
}> = ({pose, expression, accent, size}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // Deterministic gentle breathing cycle derived purely from frame / fps.
  const breathY = Math.sin((frame / fps) * Math.PI * 1.1) * 3;
  const mouthPath = expression === 'happy'
    ? 'M 44 64 Q 60 76 76 64'
    : expression === 'alert'
      ? 'M 49 67 Q 60 61 71 67'
      : expression === 'thinking'
        ? 'M 48 66 Q 60 66 72 63'
        : 'M 46 66 Q 60 70 74 66';

  const armTransform = pose === 'pointing'
    ? 'rotate(-24 88 94)'
    : pose === 'celebrating'
      ? 'rotate(-45 88 94)'
      : pose === 'explaining'
        ? 'rotate(-10 88 94)'
        : 'rotate(0 88 94)';

  return (
    <svg width={size} height={size} viewBox="0 0 120 140" role="img" aria-label={`Presenter (${pose}, ${expression})`}>
      <g transform={`translate(0 ${breathY.toFixed(2)})`}>
        <ellipse cx="60" cy="130" rx="34" ry="7" fill="rgba(0,0,0,0.28)" />
        {/* Torso */}
        <rect x="30" y="84" width="60" height="44" rx="18" fill="#1e293b" stroke={accent} strokeWidth="2.5" />
        {/* Accent badge */}
        <circle cx="60" cy="104" r="6" fill={accent} opacity="0.85" />
        {/* Left arm */}
        <path d="M 32 94 Q 16 104 20 120" stroke="#334155" strokeWidth="10" strokeLinecap="round" fill="none" />
        {/* Right arm with pose */}
        <g transform={armTransform}>
          <path d="M 88 94 Q 106 98 106 82" stroke={accent} strokeWidth="10" strokeLinecap="round" fill="none" />
        </g>
        {/* Head */}
        <circle cx="60" cy="52" r="28" fill="#f8fafc" stroke={accent} strokeWidth="2.5" />
        {/* Eyes */}
        <circle cx="50" cy="48" r={expression === 'alert' ? 4.2 : 3.4} fill="#0f172a" />
        <circle cx="70" cy="48" r={expression === 'alert' ? 4.2 : 3.4} fill="#0f172a" />
        {/* Mouth */}
        <path d={mouthPath} stroke="#0f172a" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
};

export const CharacterLayer: CharacterRenderer = ({character, accent, sceneDurationInFrames}) => {
  const {width, height, fps} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  const scale = character.scale ?? 1;
  const baseSize = Math.round(tokens.base * (tokens.profile === 'landscape' ? 0.24 : 0.22) * scale);

  const scope = useGsapTimeline<HTMLDivElement>(({timeline, selector}) => {
    const target = selector('[data-character-target]');
    const enterOptions = resolveMotionOptions({
      preset: character.enter ?? 'fade-up',
      durationInFrames: Math.min(20, sceneDurationInFrames),
      fps,
      sceneDurationInFrames,
    });
    populateGsapTimeline(timeline, target, enterOptions);
    if (character.exit && character.exit !== 'none' && sceneDurationInFrames > 24) {
      const exitOptions = resolveMotionOptions({
        preset: character.exit,
        durationInFrames: 16,
        fps,
        sceneDurationInFrames,
      });
      populateGsapTimeline(timeline, target, exitOptions);
    }
  }, {dependencies: [character.enter, character.exit, fps, sceneDurationInFrames]});

  const posStyle: React.CSSProperties = {
    position: 'absolute',
    zIndex: 12,
    pointerEvents: 'none',
    bottom: tokens.padBottom + Math.round(tokens.base * 0.055),
  };

  if (typeof character.position === 'object') {
    posStyle.left = character.position.x <= 1 ? `${character.position.x * 100}%` : character.position.x;
    posStyle.top = character.position.y <= 1 ? `${character.position.y * 100}%` : character.position.y;
    delete posStyle.bottom;
  } else if (character.position === 'left') {
    posStyle.left = tokens.padX;
  } else if (character.position === 'center') {
    posStyle.left = '50%';
    posStyle.transform = 'translateX(-50%)';
  } else {
    posStyle.right = tokens.padX;
  }

  return (
    <div ref={scope} style={posStyle}>
      <div data-character-target="true" style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        {character.asset ? (
          <Img
            src={staticFile(character.asset)}
            alt={character.alt ?? character.name ?? 'Character'}
            style={{width: baseSize, height: baseSize, objectFit: 'contain', display: 'block'}}
          />
        ) : (
          <BuiltinVectorPresenter
            pose={character.pose ?? 'neutral'}
            expression={character.expression ?? 'neutral'}
            accent={accent}
            size={baseSize}
          />
        )}
        {character.name ? (
          <div style={{
            marginTop: 6,
            padding: '4px 12px',
            borderRadius: 999,
            background: 'rgba(15, 23, 42, 0.85)',
            border: `1px solid ${accent}88`,
            color: '#f8fafc',
            fontSize: Math.max(12, Math.round(tokens.labelFontSize * 0.85)),
            fontWeight: 700,
          }}>
            {character.name}
          </div>
        ) : null}
      </div>
    </div>
  );
};
