import React from 'react';
import {useGsapTimeline} from '@remotion/gsap';
import {Img, Loop, OffthreadVideo, useCurrentFrame, useVideoConfig} from 'remotion';
import type {Caption} from '@remotion/captions';
import type {MotionPreset} from '../pipeline/project';

export const GsapMotion: React.FC<{
  children: React.ReactNode;
  preset?: MotionPreset;
  durationInFrames?: number;
  className?: string;
  style?: React.CSSProperties;
  targetStyle?: React.CSSProperties;
}> = ({children, preset = 'fade-up', durationInFrames = 24, className, style, targetStyle}) => {
  const {fps} = useVideoConfig();
  const scope = useGsapTimeline<HTMLDivElement>(({timeline, selector}) => {
    const target = selector('[data-motion-target]');
    const duration = Math.max(1, durationInFrames) / fps;
    switch (preset) {
      case 'fade-up':
        timeline.fromTo(target, {opacity: 0, y: 54}, {opacity: 1, y: 0, duration, ease: 'power3.out'});
        break;
      case 'scale-in':
        timeline.fromTo(target, {opacity: 0, scale: 0.88}, {opacity: 1, scale: 1, duration, ease: 'back.out(1.2)'});
        break;
      case 'slide-left':
        timeline.fromTo(target, {opacity: 0, x: 72}, {opacity: 1, x: 0, duration, ease: 'power3.out'});
        break;
      case 'fade':
        timeline.fromTo(target, {opacity: 0}, {opacity: 1, duration, ease: 'power2.out'});
        break;
      case 'none':
        break;
    }
  }, {dependencies: [preset, durationInFrames, fps]});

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
}> = ({children, preset = 'fade-up', durationInFrames = 22, align = 'left'}) => {
  const {width, height} = useVideoConfig();
  return (
    <GsapMotion preset={preset} durationInFrames={durationInFrames}>
      <h1 style={{
        color: '#f5f7ff',
        fontSize: Math.min(width * 0.105, height * 0.075),
        fontWeight: 800,
        lineHeight: 1.08,
        letterSpacing: '-0.045em',
        margin: 0,
        maxWidth: width * 0.88,
        textAlign: align,
        textWrap: 'balance',
        textShadow: '0 8px 38px rgba(0,0,0,.35)',
        whiteSpace: 'pre-wrap',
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
      whiteSpace: 'pre-wrap',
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
  accent: string;
  tone?: 'info' | 'warning';
}> = ({title, body, label, accent, tone = 'info'}) => {
  const {width} = useVideoConfig();
  const toneColor = tone === 'warning' ? '#ffb35c' : accent;
  return (
    <div style={{
      width: '100%',
      boxSizing: 'border-box',
      padding: width * 0.065,
      borderRadius: width * 0.045,
      border: `2px solid ${toneColor}66`,
      background: 'linear-gradient(145deg, rgba(22,31,53,.94), rgba(10,16,31,.94))',
      boxShadow: `0 28px 80px ${toneColor}1a`,
    }}>
      {label ? <div style={{color: toneColor, fontSize: width * 0.025, fontWeight: 800, letterSpacing: '.16em', textTransform: 'uppercase', marginBottom: width * 0.025}}>{label}</div> : null}
      <div style={{color: '#f5f7ff', fontSize: width * 0.052, fontWeight: 750, lineHeight: 1.12, whiteSpace: 'pre-wrap'}}>{title}</div>
      {body ? <div style={{color: '#b8c2d8', fontSize: width * 0.032, lineHeight: 1.42, marginTop: width * 0.028, whiteSpace: 'pre-wrap'}}>{body}</div> : null}
    </div>
  );
};

export const CodeBlock: React.FC<{code: string; accent: string; label?: string}> = ({code, accent, label = 'CODE'}) => {
  const {width} = useVideoConfig();
  return (
    <div style={{width: '100%', overflow: 'hidden', borderRadius: width * 0.035, background: '#0c1220', border: '1px solid #52627b'}}>
      <div style={{padding: `${width * 0.025}px ${width * 0.035}px`, color: accent, fontSize: width * 0.021, fontWeight: 800, letterSpacing: '.16em', borderBottom: '1px solid #52627b55'}}>{label}</div>
      <pre style={{margin: 0, padding: width * 0.04, color: '#e6eefc', fontSize: width * 0.028, lineHeight: 1.42, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}><code>{code}</code></pre>
    </div>
  );
};

export const ComparisonLayout: React.FC<{left: string; right: string; accent: string}> = ({left, right, accent}) => {
  const {width} = useVideoConfig();
  const columnStyle: React.CSSProperties = {
    flex: 1,
    minHeight: width * 0.38,
    boxSizing: 'border-box',
    padding: width * 0.045,
    borderRadius: width * 0.035,
    background: '#151e33',
    border: '1px solid #53627b',
    color: '#f5f7ff',
    fontSize: width * 0.034,
    lineHeight: 1.35,
    whiteSpace: 'pre-wrap',
  };
  return (
    <div style={{display: 'flex', gap: width * 0.035, alignItems: 'stretch', width: '100%'}}>
      <div style={columnStyle}>{left}</div>
      <div style={{alignSelf: 'center', color: accent, fontSize: width * 0.048, fontWeight: 800}}>vs</div>
      <div style={columnStyle}>{right}</div>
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

export const SubtitleLayout: React.FC<{captions: readonly Caption[]; color?: string; fontFamily?: string}> = ({captions, color = '#ffffff', fontFamily}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const timeMs = (frame * 1000) / fps;
  const active = captions.find((caption) => caption.startMs <= timeMs && timeMs < caption.endMs);
  if (!active) return null;

  return (
    <div style={{
      position: 'absolute',
      zIndex: 20,
      left: width * 0.075,
      right: width * 0.075,
      bottom: height * 0.075,
      display: 'flex',
      justifyContent: 'center',
      pointerEvents: 'none',
    }}>
      <div style={{
        maxWidth: '100%',
        padding: `${height * 0.012}px ${width * 0.035}px`,
        borderRadius: width * 0.022,
        background: 'rgba(4,8,16,.82)',
        color,
        fontFamily,
        fontSize: Math.min(width * 0.043, height * 0.032),
        fontWeight: 750,
        lineHeight: 1.24,
        textAlign: 'center',
        textShadow: '0 1px 2px rgba(0,0,0,.8)',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      }}>{active.text}</div>
    </div>
  );
};
