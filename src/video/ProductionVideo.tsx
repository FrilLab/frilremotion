import React, {useEffect, useState} from 'react';
import {Audio, AbsoluteFill, Sequence, delayRender, continueRender, cancelRender, staticFile, useVideoConfig} from 'remotion';
import {secondsToFrames} from '../pipeline/project';
import {musicGainAtFrame} from '../pipeline/audio';
import type {PreparedProject, PreparedScene} from '../pipeline/project';
import {CameraMove, CodeBlock, ComparisonLayout, GsapMotion, HighlightText, ImageReveal, InformationCard, KineticHeadline, ProgressIndicator, SubtitleLayout} from './components';

export type ProductionVideoProps = {project: PreparedProject};

const ProjectFont: React.FC<{family: string; src: string; format: string}> = ({family, src, format}) => {
  const [handle] = useState(() => delayRender(`Loading project font: ${family}`));
  useEffect(() => {
    let complete = false;
    document.fonts.load(`32px "${family}"`).then(() => {
      complete = true;
      continueRender(handle);
    }).catch((error: unknown) => {
      complete = true;
      cancelRender(error instanceof Error ? error : new Error(String(error)));
    });
    return () => {
      if (!complete) cancelRender(new Error(`Project font loading was interrupted: ${family}`));
    };
  }, [family, handle]);

  return <style>{`@font-face{font-family:"${family}";src:url("${src}") format("${format}");font-display:block}`}</style>;
};

const SceneContent: React.FC<{scene: PreparedScene; sceneIndex: number; project: PreparedProject}> = ({scene, sceneIndex, project}) => {
  const {width, height} = useVideoConfig();
  const background = project.theme?.background ?? '#0a1020';
  const foreground = project.theme?.foreground ?? '#f5f7ff';
  const accent = project.theme?.accent ?? '#62e6c5';
  const preset = scene.animation ?? 'fade-up';
  const headlineAlign = scene.layout === 'headline' ? 'center' : 'left';
  const contentWidth = scene.layout === 'comparison' ? width * 0.86 : width * 0.82;

  return (
    <AbsoluteFill style={{background, color: foreground, overflow: 'hidden', fontFamily: project.theme?.font?.family ?? project.theme?.fontFamily ?? 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'}}>
      {scene.media ? (
        <AbsoluteFill style={{opacity: 0.52}}>
          <CameraMove fromScale={1.02} fromX={12} toScale={1.09} toX={-18} durationInFrames={scene.durationInFrames}>
            <ImageReveal
              src={staticFile(scene.media.src)}
              type={scene.media.type}
              alt={scene.media.alt}
              fit={scene.media.fit}
              preset={scene.media.type === 'image' ? 'scale-in' : 'fade'}
              durationInFrames={32}
              loopDurationInFrames={scene.durationInFrames}
            />
          </CameraMove>
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{
          background: `radial-gradient(circle at ${sceneIndex % 2 === 0 ? '86% 20%' : '15% 85%'}, ${accent}23, transparent 36%), linear-gradient(150deg, #17243d 0%, ${background} 60%)`,
        }} />
      )}
      <AbsoluteFill style={{background: 'linear-gradient(90deg, rgba(5,9,18,.8), rgba(5,9,18,.42) 66%, rgba(5,9,18,.36))'}} />
      <AbsoluteFill style={{padding: `${height * 0.075}px ${width * 0.075}px ${height * 0.16}px`, boxSizing: 'border-box', justifyContent: 'space-between'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: width * 0.025, color: '#c3cee2', fontSize: width * 0.022, fontWeight: 750, letterSpacing: '.14em', textTransform: 'uppercase'}}>
          <span style={{width: width * 0.04, height: 3, background: accent}} />
          {project.title}
          <span style={{marginLeft: 'auto', color: '#8491a9'}}>{String(sceneIndex + 1).padStart(2, '0')} / {String(project.scenes.length).padStart(2, '0')}</span>
        </div>

        <GsapMotion preset={preset} durationInFrames={24} style={{width: contentWidth, alignSelf: scene.layout === 'headline' ? 'center' : 'flex-start'}}>
          <div style={{width: '100%'}}>
            {scene.layout === 'headline' ? (
              <KineticHeadline align={headlineAlign}>{scene.text}</KineticHeadline>
            ) : scene.layout === 'highlight' ? (
              <div style={{color: '#f5f7ff', fontSize: width * 0.065, fontWeight: 800, lineHeight: 1.1, whiteSpace: 'pre-wrap'}}>
                <HighlightText accent={accent}>{scene.text}</HighlightText>
              </div>
            ) : scene.layout === 'warning' ? null : (
              <div style={{marginBottom: height * 0.024, color: '#dce5f6', fontSize: width * 0.023, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase'}}>
                {scene.label ?? `Idea ${String(sceneIndex + 1).padStart(2, '0')}`}
              </div>
            )}

            {scene.layout === 'warning' ? (
              <InformationCard title={scene.text} body={scene.body} label={scene.label ?? 'Keep in mind'} accent={accent} tone="warning" />
            ) : scene.layout === 'code' ? (
              <>
                {scene.text ? <div style={{color: '#f5f7ff', fontSize: width * 0.048, fontWeight: 750, lineHeight: 1.12, marginBottom: width * 0.04}}>{scene.text}</div> : null}
                <CodeBlock code={scene.code ?? scene.body ?? ''} accent={accent} label={scene.label ?? 'EXAMPLE'} />
              </>
            ) : scene.layout === 'comparison' ? (
              <>
                <div style={{color: '#f5f7ff', fontSize: width * 0.05, fontWeight: 780, lineHeight: 1.08, marginBottom: width * 0.05}}>{scene.text}</div>
                <ComparisonLayout left={scene.left ?? ''} right={scene.right ?? ''} accent={accent} />
              </>
            ) : scene.layout === 'card' ? (
              <InformationCard title={scene.text} body={scene.body} label={scene.label} accent={accent} />
            ) : scene.layout === 'image' ? (
              <div style={{color: '#f5f7ff', fontSize: width * 0.061, fontWeight: 800, lineHeight: 1.08, textShadow: '0 3px 18px #000'}}>{scene.text}</div>
            ) : scene.layout === 'plain' ? (
              <div style={{color: '#f5f7ff', fontSize: width * 0.052, fontWeight: 750, lineHeight: 1.2, whiteSpace: 'pre-wrap'}}>{scene.text}</div>
            ) : null}

            {scene.body && scene.layout !== 'card' && scene.layout !== 'warning' && scene.layout !== 'code' ? (
              <div style={{maxWidth: width * 0.8, marginTop: height * 0.025, color: '#c2cde0', fontSize: width * 0.032, lineHeight: 1.42, whiteSpace: 'pre-wrap'}}>{scene.body}</div>
            ) : null}
          </div>
        </GsapMotion>

        <div style={{width: '100%'}}>
          <ProgressIndicator startFrame={scene.startFrame} durationInFrames={project.durationInFrames} color={accent} height={Math.max(5, width * 0.006)} />
          <div style={{marginTop: height * 0.018, color: '#8693ab', fontSize: width * 0.02, letterSpacing: '.06em'}}>
            {project.language.toUpperCase()} · {project.projectId}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const ProjectAudio: React.FC<{project: PreparedProject}> = ({project}) => {
  const music = project.music;
  if (!music) return null;
  const {fps} = useVideoConfig();
  const speech = project.scenes.flatMap((scene) => scene.narration ? [{
    startFrame: scene.startFrame,
    durationInFrames: scene.narration.durationInFrames,
  }] : []);
  const totalFrames = project.durationInFrames;
  const volume = (frame: number) => musicGainAtFrame(frame, speech, {
    gain: music.gain ?? 0.14,
    duckGain: music.duckGain ?? 0.22,
    attackFrames: secondsToFrames(music.attackSeconds ?? 0.16, fps),
    releaseFrames: secondsToFrames(music.releaseSeconds ?? 0.4, fps),
    fadeInFrames: secondsToFrames(music.fadeInSeconds ?? 0.6, fps),
    fadeOutFrames: secondsToFrames(music.fadeOutSeconds ?? 0.8, fps),
    totalFrames,
  });
  return (
    <Audio
      src={staticFile(music.audio)}
      loop={music.loop ?? true}
      loopVolumeCurveBehavior="extend"
      volume={volume}
    />
  );
};

export const ProductionVideo: React.FC<ProductionVideoProps> = ({project}) => {
  return (
    <AbsoluteFill style={{background: project.theme?.background ?? '#0a1020'}}>
      {project.theme?.font ? (
        <ProjectFont
          family={project.theme.font.family}
          src={staticFile(project.theme.font.src)}
          format={project.theme.font.src.endsWith('.woff2') ? 'woff2' : project.theme.font.src.endsWith('.woff') ? 'woff' : project.theme.font.src.endsWith('.otf') ? 'opentype' : 'truetype'}
        />
      ) : null}
      {project.scenes.map((scene, sceneIndex) => (
        <Sequence key={scene.id} from={scene.startFrame} durationInFrames={scene.durationInFrames} name={scene.id}>
          <SceneContent scene={scene} sceneIndex={sceneIndex} project={project} />
          {scene.narration ? <Audio src={staticFile(scene.narration.audio)} /> : null}
          {scene.sounds?.map((sound) => (
            <Sequence key={`${scene.id}-${sound.id}`} from={secondsToFrames(sound.offsetSeconds ?? 0, project.output.fps)} name={sound.id}>
              <Audio src={staticFile(sound.audio)} volume={sound.gain ?? 1} />
            </Sequence>
          ))}
        </Sequence>
      ))}
      <ProjectAudio project={project} />
      <SubtitleLayout
        captions={project.captions}
        color={project.theme?.foreground ?? '#ffffff'}
        fontFamily={project.theme?.font?.family ?? project.theme?.fontFamily ?? 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'}
      />
    </AbsoluteFill>
  );
};

export const prepareVideoMetadata = (project: PreparedProject) => ({
  width: project.output.width,
  height: project.output.height,
  fps: project.output.fps,
  durationInFrames: project.durationInFrames,
});
