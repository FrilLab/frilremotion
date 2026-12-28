import React from 'react';
import {useGsapTimeline} from '@remotion/gsap';
import {Img, Loop, OffthreadVideo, useCurrentFrame, useVideoConfig} from 'remotion';
import type {Caption} from '@remotion/captions';
import {wrapCaptionText} from '../pipeline/captions';
import type {CaptionsConfig, MotionConfig, MotionPreset} from '../pipeline/project';
import {populateGsapTimeline, resolveMotionOptions} from './motion';
import {getResponsiveTokens, KOREAN_TEXT_STYLE} from './tokens';

export const GsapMotion: React.FC<{
  children: React.ReactNode;
  preset?: MotionPreset;
  motion?: MotionConfig;
  durationInFrames?: number;
  delayFrames?: number;
  sceneDurationInFrames?: number;
  className?: string;
  style?: React.CSSProperties;
  targetStyle?: React.CSSProperties;
}> = ({
  children,
  preset = 'fade-up',
  motion,
  durationInFrames = 24,
  delayFrames = 0,
  sceneDurationInFrames,
  className,
  style,
  targetStyle,
}) => {
  const {fps} = useVideoConfig();
  const resolved = resolveMotionOptions({
    preset,
    motion,
    durationInFrames,
    delayFrames,
    fps,
    sceneDurationInFrames,
  });

  const scope = useGsapTimeline<HTMLDivElement>(({timeline, selector}) => {
    const target = selector('[data-motion-target]');
    const staggerItems = resolved.preset === 'stagger' ? selector('[data-stagger-item]') : undefined;
    populateGsapTimeline(timeline, target, resolved, staggerItems && staggerItems.length > 0 ? staggerItems : undefined);
  }, {
    dependencies: [
      resolved.preset,
      resolved.durationInFrames,
      resolved.delayFrames,
      resolved.easing,
      resolved.direction,
      resolved.intensity,
      resolved.distance,
      resolved.sceneDurationInFrames,
      fps,
    ],
  });

  const resolvedTargetStyle: React.CSSProperties | undefined =
    targetStyle || style?.width !== undefined || style?.height !== undefined
      ? {
          ...(style?.width !== undefined ? {width: '100%'} : {}),
          ...(style?.height !== undefined ? {height: '100%'} : {}),
          ...targetStyle,
        }
      : undefined;

  return (
    <div ref={scope} className={className} style={style}>
      <div data-motion-target="true" style={resolvedTargetStyle}>{children}</div>
    </div>
  );
};

export const KineticHeadline: React.FC<{
  children: React.ReactNode;
  preset?: MotionPreset;
  durationInFrames?: number;
  align?: 'left' | 'center';
  color?: string;
}> = ({children, preset = 'fade-up', durationInFrames = 22, align = 'left', color = '#f5f7ff'}) => {
  const {width, height} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  return (
    <GsapMotion preset={preset} durationInFrames={durationInFrames}>
      <h1 style={{
        color,
        fontSize: tokens.headlineFontSize,
        fontWeight: 800,
        lineHeight: 1.14,
        letterSpacing: '-0.035em',
        margin: 0,
        maxWidth: '100%',
        textAlign: align,
        textWrap: 'balance',
        textShadow: '0 8px 38px rgba(0,0,0,.35)',
        ...KOREAN_TEXT_STYLE,
      }}>
        {children}
      </h1>
    </GsapMotion>
  );
};

export const HighlightText: React.FC<{children: React.ReactNode; accent: string; durationInFrames?: number}> = ({children, accent, durationInFrames = 18}) => (
  <GsapMotion preset="scale-in" durationInFrames={durationInFrames} style={{display: 'inline-block', maxWidth: '100%'}}>
    <span style={{
      display: 'inline-block',
      padding: '0.08em 0.22em 0.12em',
      borderRadius: '0.16em',
      background: `${accent}24`,
      boxShadow: `inset 0 -0.08em ${accent}`,
      ...KOREAN_TEXT_STYLE,
    }}>{children}</span>
  </GsapMotion>
);

export const CameraMove: React.FC<{
  children: React.ReactNode;
  fromX?: number;
  fromY?: number;
  fromScale?: number;
  toX?: number;
  toY?: number;
  toScale?: number;
  durationInFrames?: number;
}> = ({children, fromX = 0, fromY = 0, fromScale = 1, toX = 0, toY = 0, toScale = 1.08, durationInFrames = 120}) => {
  const {fps} = useVideoConfig();
  const scope = useGsapTimeline<HTMLDivElement>(({timeline, selector}) => {
    timeline.fromTo(selector('[data-camera-target]'),
      {x: fromX, y: fromY, scale: fromScale},
      {x: toX, y: toY, scale: toScale, duration: Math.max(1, durationInFrames) / fps, ease: 'none'},
    );
  }, {dependencies: [fromX, fromY, fromScale, toX, toY, toScale, durationInFrames, fps]});

  return (
    <div ref={scope} style={{width: '100%', height: '100%', overflow: 'hidden'}}>
      <div data-camera-target="true" style={{width: '100%', height: '100%'}}>{children}</div>
    </div>
  );
};

export const InformationCard: React.FC<{
  title: string;
  body?: string;
  label?: string;
  bullets?: string[];
  accent: string;
  tone?: 'info' | 'warning';
}> = ({title, body, label, bullets, accent, tone = 'info'}) => {
  const {width, height} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  const toneColor = tone === 'warning' ? '#ffb35c' : accent;
  return (
    <div style={{
      width: '100%',
      boxSizing: 'border-box',
      padding: Math.round(tokens.base * 0.055),
      borderRadius: tokens.borderRadius,
      border: `2px solid ${toneColor}66`,
      background: 'linear-gradient(145deg, rgba(22,31,53,.94), rgba(10,16,31,.94))',
      boxShadow: `0 28px 80px ${toneColor}1a`,
    }}>
      {label ? (
        <div style={{color: toneColor, fontSize: tokens.labelFontSize, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase', marginBottom: Math.round(tokens.base * 0.02)}}>
          {label}
        </div>
      ) : null}
      <div style={{color: '#f5f7ff', fontSize: tokens.cardTitleFontSize, fontWeight: 760, lineHeight: 1.18, ...KOREAN_TEXT_STYLE}}>{title}</div>
      {body ? <div style={{color: '#b8c2d8', fontSize: tokens.bodyFontSize, lineHeight: 1.48, marginTop: Math.round(tokens.base * 0.024), ...KOREAN_TEXT_STYLE}}>{body}</div> : null}
      {bullets && bullets.length > 0 ? (
        <ul style={{margin: `${Math.round(tokens.base * 0.024)}px 0 0`, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: Math.round(tokens.base * 0.014)}}>
          {bullets.map((item, idx) => (
            <li key={idx} data-stagger-item="true" style={{display: 'flex', alignItems: 'flex-start', gap: 12, color: '#dbe4f5', fontSize: tokens.bodyFontSize * 0.94, lineHeight: 1.4, ...KOREAN_TEXT_STYLE}}>
              <span style={{width: 9, height: 9, borderRadius: 999, background: toneColor, flexShrink: 0, marginTop: Math.round(tokens.bodyFontSize * 0.45)}} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

export const CodeBlock: React.FC<{code: string; accent: string; label?: string}> = ({code, accent, label = 'CODE'}) => {
  const {width, height} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  return (
    <div style={{width: '100%', overflow: 'hidden', borderRadius: tokens.borderRadius, background: '#0c1220', border: '1px solid #52627b'}}>
      <div style={{padding: `${Math.round(tokens.base * 0.02)}px ${Math.round(tokens.base * 0.03)}px`, color: accent, fontSize: tokens.labelFontSize * 0.9, fontWeight: 800, letterSpacing: '.14em', borderBottom: '1px solid #52627b55'}}>{label}</div>
      <pre style={{margin: 0, padding: Math.round(tokens.base * 0.035), color: '#e6eefc', fontSize: tokens.codeFontSize, lineHeight: 1.42, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}><code>{code}</code></pre>
    </div>
  );
};

export const ComparisonLayout: React.FC<{
  left: string;
  right: string;
  leftLabel?: string;
  rightLabel?: string;
  accent: string;
}> = ({left, right, leftLabel, rightLabel, accent}) => {
  const {width, height} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  const stackVertical = tokens.profile === 'portrait' && (left.length + right.length > 90);
  const columnStyle: React.CSSProperties = {
    flex: 1,
    minHeight: Math.round(tokens.base * (stackVertical ? 0.18 : 0.28)),
    boxSizing: 'border-box',
    padding: Math.round(tokens.base * 0.038),
    borderRadius: tokens.borderRadius,
    background: '#151e33',
    border: '1px solid #53627b',
    color: '#f5f7ff',
    fontSize: tokens.bodyFontSize,
    lineHeight: 1.4,
    ...KOREAN_TEXT_STYLE,
  };
  return (
    <div style={{display: 'flex', flexDirection: stackVertical ? 'column' : 'row', gap: Math.round(tokens.base * 0.026), alignItems: 'stretch', width: '100%'}}>
      <div style={columnStyle}>
        {leftLabel ? <div style={{color: '#94a3b8', fontSize: tokens.labelFontSize * 0.88, fontWeight: 750, marginBottom: 8}}>{leftLabel}</div> : null}
        {left}
      </div>
      <div style={{alignSelf: 'center', color: accent, fontSize: tokens.cardTitleFontSize * 0.78, fontWeight: 800}}>vs</div>
      <div style={columnStyle}>
        {rightLabel ? <div style={{color: accent, fontSize: tokens.labelFontSize * 0.88, fontWeight: 750, marginBottom: 8}}>{rightLabel}</div> : null}
        {right}
      </div>
    </div>
  );
};

export const ImageReveal: React.FC<{
  src: string;
  type: 'image' | 'video';
  alt: string;
  fit?: 'cover' | 'contain';
  preset?: MotionPreset;
  durationInFrames?: number;
  loopDurationInFrames?: number;
}> = ({src, type, alt, fit = 'cover', preset = 'scale-in', durationInFrames = 32, loopDurationInFrames = 300}) => {
  const mediaStyle: React.CSSProperties = {width: '100%', height: '100%', objectFit: fit, display: 'block'};
  return (
    <GsapMotion preset={preset} durationInFrames={durationInFrames} style={{width: '100%', height: '100%'}}>
      {type === 'image'
        ? <Img src={src} alt={alt} style={mediaStyle} />
        : <Loop durationInFrames={loopDurationInFrames}>
            <OffthreadVideo src={src} muted style={mediaStyle} />
          </Loop>}
    </GsapMotion>
  );
};

export const ProgressIndicator: React.FC<{startFrame?: number; durationInFrames: number; color?: string; height?: number}> = ({startFrame = 0, durationInFrames, color = '#62e6c5', height = 10}) => {
  const frame = useCurrentFrame();
  const progress = Math.max(0, Math.min(1, (startFrame + frame) / Math.max(1, durationInFrames)));
  return (
    <div style={{width: '100%', height, borderRadius: height, overflow: 'hidden', background: '#ffffff26'}}>
      <div style={{width: `${progress * 100}%`, height: '100%', borderRadius: height, background: color}} />
    </div>
  );
};

export const SubtitleLayout: React.FC<{
  captions: readonly Caption[];
  color?: string;
  fontFamily?: string;
  config?: CaptionsConfig;
}> = ({captions, color = '#ffffff', fontFamily, config}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  if (config?.enabled === false) return null;
  const timeMs = (frame * 1000) / fps;
  const active = captions.find((caption) => caption.startMs <= timeMs && timeMs < caption.endMs);
  if (!active) return null;

  const tokens = getResponsiveTokens(width, height);
  const verticalOffset = config?.safeMarginRatio !== undefined
    ? Math.round(height * config.safeMarginRatio)
    : tokens.captionBottom;
  const position = config?.position ?? 'bottom';
  const positionStyle: React.CSSProperties = position === 'top'
    ? {top: verticalOffset}
    : position === 'center'
      ? {top: '50%', transform: 'translateY(-50%)'}
      : {bottom: verticalOffset};

  const formattedText = active.text.includes('\n')
    ? active.text
    : wrapCaptionText(active.text, config?.maxCharsPerLine ?? tokens.captionMaxChars);

  return (
    <div style={{
      position: 'absolute',
      zIndex: 25,
      left: tokens.captionSideMargin,
      right: tokens.captionSideMargin,
      ...positionStyle,
      display: 'flex',
      justifyContent: 'center',
      pointerEvents: 'none',
    }}>
      <div style={{
        maxWidth: '100%',
        padding: `${Math.round(tokens.base * 0.017)}px ${Math.round(tokens.base * 0.036)}px`,
        borderRadius: Math.round(tokens.base * 0.022),
        background: config?.backgroundColor ?? 'rgba(4,8,16,.84)',
        border: '1px solid rgba(148,163,184,0.22)',
        boxShadow: '0 12px 32px rgba(0,0,0,0.48)',
        color: config?.textColor ?? color,
        fontFamily,
        fontSize: Math.round(tokens.captionFontSize * (config?.fontSizeScale ?? 1)),
        fontWeight: 750,
        lineHeight: 1.36,
        textAlign: 'center',
        textShadow: '0 1px 2px rgba(0,0,0,.85)',
        ...KOREAN_TEXT_STYLE,
      }}>{formattedText}</div>
    </div>
  );
};
