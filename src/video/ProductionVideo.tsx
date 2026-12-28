import React, {useEffect, useState} from 'react';
import {Audio, AbsoluteFill, Sequence, delayRender, continueRender, cancelRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {musicGainAtFrame, resolveEffectiveTrackGain, trackGainAtFrame} from '../pipeline/audio';
import {secondsToFrames} from '../pipeline/project';
import type {PreparedProject, PreparedScene} from '../pipeline/project';
import {CharacterLayer} from './character/CharacterLayer';
import {CameraMove, GsapMotion, ImageReveal, ProgressIndicator, SubtitleLayout} from './components';
import {getSceneRenderer} from './scenes/registry';
import {getResponsiveTokens} from './tokens';
import {easeInOutCubic} from './visuals/easing';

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

const SceneTransitionWrapper: React.FC<{
  scene: PreparedScene;
  outgoingOverlapFrames?: number;
  outgoingType?: 'cut' | 'fade' | 'slide-left' | 'slide-up';
  children: React.ReactNode;
}> = ({scene, outgoingOverlapFrames = 0, outgoingType = 'cut', children}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const overlap = scene.transitionOverlapFrames ?? 0;
  const type = scene.transition?.type ?? 'cut';

  let opacity = 1;
  let translateX = 0;
  let translateY = 0;

  // Incoming transition
  if (overlap > 0 && type !== 'cut' && frame < overlap) {
    const raw = Math.max(0, Math.min(1, frame / overlap));
    const eased = easeInOutCubic(raw);
    if (type === 'fade') {
      // Smooth cross-dissolve starting after 25% of overlap so energy stays continuous without harsh ghosting
      const inProgress = Math.max(0, Math.min(1, (raw - 0.25) / 0.75));
      opacity *= easeInOutCubic(inProgress);
      translateY += (1 - easeInOutCubic(inProgress)) * 18;
    } else if (type === 'slide-left') {
      translateX += (1 - eased) * width;
    } else if (type === 'slide-up') {
      translateY += (1 - eased) * height;
    }
  }

  // Outgoing transition when next scene overlaps this scene's end
  const exitStart = scene.durationInFrames - outgoingOverlapFrames;
  if (outgoingOverlapFrames > 0 && outgoingType !== 'cut' && frame >= exitStart) {
    const raw = Math.max(0, Math.min(1, (frame - exitStart) / outgoingOverlapFrames));
    const eased = easeInOutCubic(raw);
    if (outgoingType === 'fade') {
      const outProgress = Math.max(0, Math.min(1, raw / 0.50));
      opacity *= 1 - easeInOutCubic(outProgress);
      translateY -= easeInOutCubic(outProgress) * 12;
    } else if (outgoingType === 'slide-left') {
      translateX -= eased * width;
    } else if (outgoingType === 'slide-up') {
      translateY -= eased * height;
    }
  }

  if (opacity === 1 && translateX === 0 && translateY === 0) {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }
  const transform = translateX !== 0 || translateY !== 0
    ? `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0)`
    : undefined;
  return <AbsoluteFill style={{opacity, ...(transform ? {transform} : {})}}>{children}</AbsoluteFill>;
};

const PersistentBroadcastChrome: React.FC<{project: PreparedProject}> = ({project}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  const accent = project.theme?.accent ?? '#62e6c5';
  const hideFooterMeta = project.metadata?.custom?.hideFooterMeta === true;

  // Determine active scene index cleanly at the transition midpoint
  let activeIndex = 0;
  for (let i = 0; i < project.scenes.length; i++) {
    const sc = project.scenes[i];
    const switchFrame = sc.startFrame + Math.floor((sc.transitionOverlapFrames ?? 0) * 0.45);
    if (frame >= switchFrame) activeIndex = i;
  }

  return (
    <AbsoluteFill style={{
      pointerEvents: 'none',
      padding: `${tokens.padTop}px ${tokens.padX}px ${tokens.padBottom}px`,
      boxSizing: 'border-box',
      justifyContent: 'space-between',
      zIndex: 18,
      fontFamily: project.theme?.font?.family ?? project.theme?.fontFamily ?? 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: Math.round(tokens.base * 0.02),
        color: '#c3cee2',
        fontSize: tokens.headerFontSize,
        fontWeight: 750,
        letterSpacing: '.12em',
        textTransform: 'uppercase',
      }}>
        <span style={{width: Math.round(tokens.base * 0.036), height: 3, background: accent, flexShrink: 0}} />
        <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{project.title}</span>
        <span style={{marginLeft: 'auto', color: '#8491a9', flexShrink: 0}}>
          {String(activeIndex + 1).padStart(2, '0')} / {String(project.scenes.length).padStart(2, '0')}
        </span>
      </div>

      <div style={{width: '100%'}}>
        <ProgressIndicator
          startFrame={0}
          durationInFrames={project.durationInFrames}
          color={accent}
          height={Math.max(4, Math.round(tokens.base * 0.006))}
        />
        {!hideFooterMeta ? (
          <div style={{marginTop: Math.round(tokens.base * 0.014), color: '#8693ab', fontSize: Math.max(11, Math.round(tokens.headerFontSize * 0.85)), letterSpacing: '.06em'}}>
            {project.language.toUpperCase()} · {project.projectId}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

const SceneContent: React.FC<{scene: PreparedScene; sceneIndex: number; project: PreparedProject}> = ({scene, sceneIndex, project}) => {
  const {width, height} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  const background = project.theme?.background ?? '#0a1020';
  const foreground = project.theme?.foreground ?? '#f5f7ff';
  const accent = project.theme?.accent ?? '#62e6c5';
  const secondaryAccent = project.theme?.secondaryAccent ?? '#f59e0b';
  const preset = scene.motion?.preset ?? scene.animation ?? 'fade-up';
  const renderer = getSceneRenderer(scene.layout) ?? getSceneRenderer('plain')!;

  const useBackgroundMedia = Boolean(scene.media && scene.layout !== 'image-with-text');
  const alignCenter = scene.layout === 'headline' || scene.layout === 'title' || scene.layout === 'outro' || scene.layout === 'shield-summary';
  const hideFooterMeta = project.metadata?.custom?.hideFooterMeta === true;
  const newsGridBackdrop = project.metadata?.custom?.backdropStyle === 'news-grid';
  const persistentHud = project.metadata?.custom?.persistentHud === true;

  return (
    <AbsoluteFill style={{
      background: persistentHud ? 'transparent' : background,
      color: foreground,
      overflow: 'hidden',
      fontFamily: project.theme?.font?.family ?? project.theme?.fontFamily ?? 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
    }}>
      {!persistentHud ? (
        <>
          {useBackgroundMedia && scene.media ? (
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
          {newsGridBackdrop ? (
            <AbsoluteFill style={{
              backgroundImage: `linear-gradient(rgba(148,163,184,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.055) 1px, transparent 1px)`,
              backgroundSize: '64px 64px',
              opacity: 0.9,
            }} />
          ) : null}
          <AbsoluteFill style={{background: 'linear-gradient(90deg, rgba(5,9,18,.8), rgba(5,9,18,.42) 66%, rgba(5,9,18,.36))'}} />
        </>
      ) : null}
      <AbsoluteFill style={{
        padding: `${tokens.padTop}px ${tokens.padX}px ${tokens.padBottom}px`,
        boxSizing: 'border-box',
        justifyContent: persistentHud ? 'center' : 'space-between',
      }}>
        {!persistentHud ? (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: Math.round(tokens.base * 0.02),
            color: '#c3cee2',
            fontSize: tokens.headerFontSize,
            fontWeight: 750,
            letterSpacing: '.12em',
            textTransform: 'uppercase',
          }}>
            <span style={{width: Math.round(tokens.base * 0.036), height: 3, background: accent, flexShrink: 0}} />
            <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{project.title}</span>
            <span style={{marginLeft: 'auto', color: '#8491a9', flexShrink: 0}}>
              {String(sceneIndex + 1).padStart(2, '0')} / {String(project.scenes.length).padStart(2, '0')}
            </span>
          </div>
        ) : null}

        <GsapMotion
          preset={preset}
          motion={scene.motion}
          durationInFrames={24}
          sceneDurationInFrames={scene.durationInFrames}
          style={{
            width: tokens.contentMaxWidth,
            maxWidth: '100%',
            alignSelf: alignCenter ? 'center' : 'flex-start',
          }}
        >
          <div style={{width: '100%'}}>
            {renderer({
              scene,
              sceneIndex,
              project,
              tokens,
              accent,
              secondaryAccent,
              foreground,
            })}
          </div>
        </GsapMotion>

        {!persistentHud ? (
          <div style={{width: '100%'}}>
            <ProgressIndicator
              startFrame={scene.startFrame}
              durationInFrames={project.durationInFrames}
              color={accent}
              height={Math.max(4, Math.round(tokens.base * 0.006))}
            />
            {!hideFooterMeta ? (
              <div style={{marginTop: Math.round(tokens.base * 0.014), color: '#8693ab', fontSize: Math.max(11, Math.round(tokens.headerFontSize * 0.85)), letterSpacing: '.06em'}}>
                {project.language.toUpperCase()} · {project.projectId}
              </div>
            ) : null}
          </div>
        ) : null}
      </AbsoluteFill>
      {scene.character ? (
        <CharacterLayer
          character={scene.character}
          accent={accent}
          sceneDurationInFrames={scene.durationInFrames}
        />
      ) : null}
    </AbsoluteFill>
  );
};

const ProjectAudio: React.FC<{project: PreparedProject}> = ({project}) => {
  const music = project.music;
  if (!music || music.muted || project.audio?.backgroundMuted) return null;
  const {fps} = useVideoConfig();
  const speech = project.scenes.flatMap((scene) => scene.narration ? [{
    startFrame: scene.startFrame + (scene.narration.startOffsetFrames ?? 0),
    durationInFrames: scene.narration.durationInFrames,
  }] : []);
  const startOffsetFrames = secondsToFrames(music.startOffsetSeconds ?? 0, fps, 'round');
  const endTrimFrames = secondsToFrames(music.endTrimSeconds ?? 0, fps, 'round');
  const totalFrames = Math.max(1, project.durationInFrames - endTrimFrames);
  const effectiveGain = resolveEffectiveTrackGain('background', music.gain ?? 0.14, project.audio);
  if (effectiveGain <= 0) return null;

  const volume = (frame: number) => musicGainAtFrame(frame, speech, {
    gain: effectiveGain,
    duckGain: music.duckGain ?? 0.22,
    attackFrames: secondsToFrames(music.attackSeconds ?? 0.16, fps),
    releaseFrames: secondsToFrames(music.releaseSeconds ?? 0.4, fps),
    fadeInFrames: secondsToFrames(music.fadeInSeconds ?? 0.6, fps),
    fadeOutFrames: secondsToFrames(music.fadeOutSeconds ?? 0.8, fps),
    totalFrames,
    muted: music.muted || project.audio?.backgroundMuted,
  });

  return (
    <Sequence from={0} durationInFrames={totalFrames} name="background-music">
      <Audio
        src={staticFile(music.audio)}
        startFrom={startOffsetFrames}
        loop={music.loop ?? true}
        loopVolumeCurveBehavior="extend"
        volume={volume}
      />
    </Sequence>
  );
};

export const ProductionVideo: React.FC<ProductionVideoProps> = ({project}) => {
  const fps = project.output.fps;
  const narrationMuted = project.audio?.narrationMuted === true;
  const sfxDisabled = project.audio?.sfxEnabled === false || project.audio?.sfxMuted === true;
  const persistentHud = project.metadata?.custom?.persistentHud === true;
  const newsGridBackdrop = project.metadata?.custom?.backdropStyle === 'news-grid';
  const background = project.theme?.background ?? '#0a1020';
  const accent = project.theme?.accent ?? '#62e6c5';

  return (
    <AbsoluteFill style={{background}}>
      {persistentHud ? (
        <>
          <AbsoluteFill style={{
            background: `radial-gradient(circle at 82% 18%, ${accent}22, transparent 38%), radial-gradient(circle at 18% 82%, rgba(245,158,11,0.10), transparent 34%), linear-gradient(155deg, #132038 0%, ${background} 62%)`,
          }} />
          {newsGridBackdrop ? (
            <AbsoluteFill style={{
              backgroundImage: `linear-gradient(rgba(148,163,184,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.055) 1px, transparent 1px)`,
              backgroundSize: '64px 64px',
              opacity: 0.9,
            }} />
          ) : null}
          <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(5,9,18,0.52) 0%, rgba(5,9,18,0.28) 50%, rgba(5,9,18,0.68) 100%)'}} />
        </>
      ) : null}
      {project.theme?.font ? (
        <ProjectFont
          family={project.theme.font.family}
          src={staticFile(project.theme.font.src)}
          format={project.theme.font.src.endsWith('.woff2') ? 'woff2' : project.theme.font.src.endsWith('.woff') ? 'woff' : project.theme.font.src.endsWith('.otf') ? 'opentype' : 'truetype'}
        />
      ) : null}
      {project.scenes.map((scene, sceneIndex) => {
        const narrationGain = resolveEffectiveTrackGain('narration', scene.narration?.gain ?? 1, project.audio);
        const nextScene = project.scenes[sceneIndex + 1];
        const outgoingOverlapFrames = nextScene?.transitionOverlapFrames ?? 0;
        const outgoingType = nextScene?.transition?.type ?? 'cut';
        return (
          <Sequence key={scene.id} from={scene.startFrame} durationInFrames={scene.durationInFrames} name={scene.id}>
            <SceneTransitionWrapper scene={scene} outgoingOverlapFrames={outgoingOverlapFrames} outgoingType={outgoingType}>
              <SceneContent scene={scene} sceneIndex={sceneIndex} project={project} />
            </SceneTransitionWrapper>
            {scene.narration && !narrationMuted && narrationGain > 0 ? (
              scene.narration.startOffsetFrames && scene.narration.startOffsetFrames > 0 ? (
                <Sequence from={scene.narration.startOffsetFrames} durationInFrames={scene.narration.durationInFrames} name={`${scene.id}-narration`}>
                  <Audio src={staticFile(scene.narration.audio)} volume={narrationGain} />
                </Sequence>
              ) : (
                <Audio src={staticFile(scene.narration.audio)} volume={narrationGain} />
              )
            ) : null}
            {!sfxDisabled && scene.sounds?.map((sound) => {
              if (sound.enabled === false) return null;
              const startFrame = sound.startFrame ?? secondsToFrames(sound.offsetSeconds ?? 0, fps, 'round');
              const startFrom = secondsToFrames(sound.startOffsetSeconds ?? 0, fps, 'round');
              const clipDuration = sound.durationInFrames
                ? Math.max(1, sound.durationInFrames - secondsToFrames(sound.endTrimSeconds ?? 0, fps, 'round'))
                : Math.max(1, scene.durationInFrames - startFrame);
              const sfxGain = resolveEffectiveTrackGain('sfx', sound.gain ?? 1, project.audio);
              if (sfxGain <= 0) return null;
              const fadeInFrames = secondsToFrames(sound.fadeInSeconds ?? 0, fps, 'round');
              const fadeOutFrames = secondsToFrames(sound.fadeOutSeconds ?? 0, fps, 'round');
              return (
                <Sequence key={`${scene.id}-${sound.id}`} from={startFrame} durationInFrames={clipDuration} name={sound.id}>
                  <Audio
                    src={staticFile(sound.audio)}
                    startFrom={startFrom}
                    volume={(frame) => trackGainAtFrame(frame, {
                      gain: sfxGain,
                      fadeInFrames,
                      fadeOutFrames,
                      totalFrames: clipDuration,
                    })}
                  />
                </Sequence>
              );
            })}
          </Sequence>
        );
      })}
      {persistentHud ? <PersistentBroadcastChrome project={project} /> : null}
      <ProjectAudio project={project} />
      <SubtitleLayout
        captions={project.captions}
        color={project.theme?.foreground ?? '#ffffff'}
        fontFamily={project.theme?.font?.family ?? project.theme?.fontFamily ?? 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'}
        config={project.captionsConfig}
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
