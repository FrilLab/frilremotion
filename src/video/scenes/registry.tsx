import {SCENE_LAYOUTS} from "../../pipeline/project";
import React from 'react';
import {staticFile} from 'remotion';
import {DataVizScene} from '../charts/DataVizScene';
import {CodeBlock, ComparisonLayout, HighlightText, ImageReveal, InformationCard, KineticHeadline} from '../components';
import {
  NotificationSpotlightScene,
  RouteComparisonScene,
  ShieldSummaryScene,
  StepFlowScene,
  TriggerSequenceScene,
} from '../visuals/ExplainerScenes';
import {KOREAN_TEXT_STYLE, type ResponsiveTokens} from '../tokens';
import {getSceneRenderer, listSceneLayouts, registerSceneLayout, type SceneRenderer, type SceneRendererContext} from './store';

export {getSceneRenderer, listSceneLayouts, registerSceneLayout};
export type {SceneRenderer, SceneRendererContext};

const SectionLabel: React.FC<{text?: string; fallback: string; tokens: ResponsiveTokens; accent: string}> = ({text, fallback, tokens, accent}) => (
  <div style={{
    marginBottom: Math.round(tokens.base * 0.02),
    color: accent,
    fontSize: tokens.labelFontSize,
    fontWeight: 780,
    letterSpacing: '.1em',
    textTransform: 'uppercase',
  }}>
    {text ?? fallback}
  </div>
);

const OptionalBody: React.FC<{body?: string; tokens: ResponsiveTokens; foreground: string}> = ({body, tokens, foreground}) =>
  body ? (
    <div style={{
      maxWidth: tokens.contentMaxWidth,
      marginTop: Math.round(tokens.base * 0.024),
      color: foreground === '#000000' ? foreground : '#c2cde0',
      fontSize: tokens.bodyFontSize,
      lineHeight: 1.48,
      ...KOREAN_TEXT_STYLE,
    }}>
      {body}
    </div>
  ) : null;

const BulletList: React.FC<{bullets?: string[]; tokens: ResponsiveTokens; accent: string}> = ({bullets, tokens, accent}) =>
  bullets && bullets.length > 0 ? (
    <ul style={{
      margin: `${Math.round(tokens.base * 0.024)}px 0 0`,
      paddingLeft: 0,
      listStyle: 'none',
      display: 'flex',
      flexDirection: 'column',
      gap: Math.round(tokens.base * 0.015),
    }}>
      {bullets.map((item, idx) => (
        <li key={idx} data-stagger-item="true" style={{display: 'flex', alignItems: 'flex-start', gap: 12, color: '#e2e8f0', fontSize: tokens.bodyFontSize, lineHeight: 1.42, ...KOREAN_TEXT_STYLE}}>
          <span style={{width: 10, height: 10, borderRadius: 999, background: accent, flexShrink: 0, marginTop: Math.round(tokens.bodyFontSize * 0.45)}} />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  ) : null;

// Register built-in layouts cleanly.
registerSceneLayout('canvas', () => null);

registerSceneLayout('title', ({scene, tokens, accent, foreground}) => (
  <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', width: '100%'}}>
    {scene.label ? (
      <div style={{
        padding: `${Math.round(tokens.base * 0.008)}px ${Math.round(tokens.base * 0.025)}px`,
        borderRadius: 999,
        background: `${accent}22`,
        border: `1px solid ${accent}88`,
        color: accent,
        fontSize: tokens.labelFontSize,
        fontWeight: 780,
        letterSpacing: '.12em',
        marginBottom: Math.round(tokens.base * 0.028),
      }}>
        {scene.label}
      </div>
    ) : null}
    <h1 style={{
      margin: 0,
      color: foreground,
      fontSize: tokens.titleFontSize,
      fontWeight: 850,
      lineHeight: 1.15,
      letterSpacing: '-0.035em',
      textShadow: '0 8px 36px rgba(0,0,0,.38)',
      ...KOREAN_TEXT_STYLE,
    }}>
      {scene.text}
    </h1>
    {scene.subtitle ?? scene.body ? (
      <div style={{
        marginTop: Math.round(tokens.base * 0.028),
        color: '#cbd5e1',
        fontSize: tokens.bodyFontSize * 1.05,
        lineHeight: 1.45,
        maxWidth: Math.round(tokens.contentMaxWidth * 0.9),
        ...KOREAN_TEXT_STYLE,
      }}>
        {scene.subtitle ?? scene.body}
      </div>
    ) : null}
    <div style={{width: Math.round(tokens.base * 0.14), height: 5, borderRadius: 999, background: accent, marginTop: Math.round(tokens.base * 0.036)}} />
  </div>
));

registerSceneLayout('headline', ({scene, tokens, foreground}) => (
  <div style={{width: '100%'}}>
    <KineticHeadline align="center" color={foreground}>{scene.text}</KineticHeadline>
    {scene.body ? (
      <div style={{
        marginTop: Math.round(tokens.base * 0.026),
        color: '#c2cde0',
        fontSize: tokens.bodyFontSize,
        lineHeight: 1.46,
        textAlign: 'center',
        ...KOREAN_TEXT_STYLE,
      }}>
        {scene.body}
      </div>
    ) : null}
  </div>
));

registerSceneLayout('highlight', ({scene, tokens, accent, foreground}) => (
  <div style={{width: '100%'}}>
    {scene.label ? <SectionLabel text={scene.label} fallback="" tokens={tokens} accent={accent} /> : null}
    <div style={{color: foreground, fontSize: tokens.headlineFontSize * 0.8, fontWeight: 800, lineHeight: 1.16, ...KOREAN_TEXT_STYLE}}>
      <HighlightText accent={accent}>{scene.text}</HighlightText>
    </div>
    <OptionalBody body={scene.body} tokens={tokens} foreground={foreground} />
  </div>
));

registerSceneLayout('text', ({scene, sceneIndex, tokens, accent, foreground}) => (
  <div style={{width: '100%'}}>
    {scene.label ? <SectionLabel text={scene.label} fallback={`Point ${String(sceneIndex + 1).padStart(2, '0')}`} tokens={tokens} accent={accent} /> : null}
    <div style={{color: foreground, fontSize: tokens.cardTitleFontSize * 1.05, fontWeight: 780, lineHeight: 1.24, ...KOREAN_TEXT_STYLE}}>
      {scene.text}
    </div>
    <OptionalBody body={scene.body} tokens={tokens} foreground={foreground} />
    <BulletList bullets={scene.bullets} tokens={tokens} accent={accent} />
  </div>
));

registerSceneLayout('plain', ({scene, tokens, foreground}) => (
  <div style={{width: '100%'}}>
    <div style={{color: foreground, fontSize: tokens.cardTitleFontSize, fontWeight: 750, lineHeight: 1.24, ...KOREAN_TEXT_STYLE}}>
      {scene.text}
    </div>
    <OptionalBody body={scene.body} tokens={tokens} foreground={foreground} />
  </div>
));

registerSceneLayout('card', ({scene, tokens, accent}) => (
  <InformationCard
    title={scene.text}
    body={scene.body}
    label={scene.label}
    bullets={scene.bullets}
    accent={accent}
    tone="info"
  />
));

registerSceneLayout('warning', ({scene, accent}) => (
  <InformationCard
    title={scene.text}
    body={scene.body}
    label={scene.label ?? '주의 · 확인 사항'}
    bullets={scene.bullets}
    accent={accent}
    tone="warning"
  />
));

registerSceneLayout('code', ({scene, tokens, accent, foreground}) => (
  <div style={{width: '100%'}}>
    {scene.text ? (
      <div style={{color: foreground, fontSize: tokens.cardTitleFontSize * 0.9, fontWeight: 750, lineHeight: 1.18, marginBottom: Math.round(tokens.base * 0.03), ...KOREAN_TEXT_STYLE}}>
        {scene.text}
      </div>
    ) : null}
    <CodeBlock code={scene.code ?? scene.body ?? ''} accent={accent} label={scene.label ?? 'EXAMPLE'} />
  </div>
));

registerSceneLayout('comparison', ({scene, sceneIndex, tokens, accent, foreground}) => (
  <div style={{width: '100%'}}>
    <SectionLabel text={scene.label} fallback={`비교 ${String(sceneIndex + 1).padStart(2, '0')}`} tokens={tokens} accent={accent} />
    <div style={{color: foreground, fontSize: tokens.cardTitleFontSize * 0.94, fontWeight: 780, lineHeight: 1.16, marginBottom: Math.round(tokens.base * 0.032), ...KOREAN_TEXT_STYLE}}>
      {scene.text}
    </div>
    <ComparisonLayout
      left={scene.left ?? ''}
      right={scene.right ?? ''}
      leftLabel={scene.leftLabel}
      rightLabel={scene.rightLabel}
      accent={accent}
    />
  </div>
));

registerSceneLayout('image', ({scene, tokens, foreground}) => (
  <div style={{width: '100%'}}>
    <div style={{
      color: foreground,
      fontSize: tokens.headlineFontSize * 0.82,
      fontWeight: 800,
      lineHeight: 1.16,
      textShadow: '0 3px 20px rgba(0,0,0,0.85)',
      ...KOREAN_TEXT_STYLE,
    }}>
      {scene.text}
    </div>
    <OptionalBody body={scene.body} tokens={tokens} foreground={foreground} />
  </div>
));

registerSceneLayout('image-with-text', ({scene, tokens, accent, foreground}) => {
  const mediaBoxHeight = tokens.splitHorizontal
    ? Math.round(tokens.height * 0.56)
    : Math.round(tokens.height * (tokens.profile === 'portrait' ? 0.34 : 0.36));

  return (
    <div style={{
      width: '100%',
      display: 'flex',
      flexDirection: tokens.splitHorizontal ? 'row' : 'column',
      alignItems: 'center',
      gap: Math.round(tokens.base * 0.04),
    }}>
      {scene.media ? (
        <div style={{
          flex: tokens.splitHorizontal ? '0 0 46%' : '0 0 auto',
          width: tokens.splitHorizontal ? undefined : '100%',
          height: mediaBoxHeight,
          borderRadius: tokens.borderRadius,
          overflow: 'hidden',
          border: `1.5px solid ${accent}44`,
          background: 'rgba(15, 23, 42, 0.72)',
        }}>
          <ImageReveal
            src={staticFile(scene.media.src)}
            type={scene.media.type}
            alt={scene.media.alt}
            fit={scene.media.fit ?? 'contain'}
            preset="scale-in"
            durationInFrames={24}
            loopDurationInFrames={scene.durationInFrames}
          />
        </div>
      ) : null}
      <div style={{flex: 1, width: '100%'}}>
        {scene.label ? <SectionLabel text={scene.label} fallback="" tokens={tokens} accent={accent} /> : null}
        <div style={{color: foreground, fontSize: tokens.cardTitleFontSize, fontWeight: 780, lineHeight: 1.2, ...KOREAN_TEXT_STYLE}}>
          {scene.text}
        </div>
        <OptionalBody body={scene.body} tokens={tokens} foreground={foreground} />
        <BulletList bullets={scene.bullets} tokens={tokens} accent={accent} />
      </div>
    </div>
  );
});

registerSceneLayout('quote', ({scene, tokens, accent, foreground}) => (
  <div style={{
    width: '100%',
    boxSizing: 'border-box',
    padding: Math.round(tokens.base * 0.055),
    borderRadius: tokens.borderRadius,
    borderLeft: `6px solid ${accent}`,
    background: 'rgba(15, 23, 42, 0.84)',
  }}>
    <div style={{color: accent, fontSize: tokens.titleFontSize * 0.9, lineHeight: 0.75, fontWeight: 900, marginBottom: 12}}>“</div>
    <div style={{color: foreground, fontSize: tokens.cardTitleFontSize * 0.96, fontWeight: 720, lineHeight: 1.32, ...KOREAN_TEXT_STYLE}}>
      {scene.text}
    </div>
    {scene.body ? (
      <div style={{marginTop: Math.round(tokens.base * 0.02), color: '#cbd5e1', fontSize: tokens.bodyFontSize * 0.94, lineHeight: 1.45, ...KOREAN_TEXT_STYLE}}>
        {scene.body}
      </div>
    ) : null}
    {(scene.quoteAuthor || scene.quoteRole) ? (
      <div style={{marginTop: Math.round(tokens.base * 0.03), display: 'flex', alignItems: 'center', gap: 10, color: accent, fontSize: tokens.bodyFontSize * 0.88, fontWeight: 700}}>
        <span>— {scene.quoteAuthor ?? ''}</span>
        {scene.quoteRole ? <span style={{color: '#94a3b8', fontWeight: 500}}>· {scene.quoteRole}</span> : null}
      </div>
    ) : null}
  </div>
));

registerSceneLayout('outro', ({scene, tokens, accent, foreground}) => (
  <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', width: '100%'}}>
    {scene.label ? <SectionLabel text={scene.label} fallback="마무리" tokens={tokens} accent={accent} /> : null}
    <div style={{color: foreground, fontSize: tokens.headlineFontSize * 0.9, fontWeight: 820, lineHeight: 1.18, ...KOREAN_TEXT_STYLE}}>
      {scene.text}
    </div>
    {scene.body ? (
      <div style={{marginTop: Math.round(tokens.base * 0.024), color: '#cbd5e1', fontSize: tokens.bodyFontSize, lineHeight: 1.46, maxWidth: Math.round(tokens.contentMaxWidth * 0.88), ...KOREAN_TEXT_STYLE}}>
        {scene.body}
      </div>
    ) : null}
    {scene.cta ? (
      <div style={{
        marginTop: Math.round(tokens.base * 0.038),
        padding: `${Math.round(tokens.base * 0.018)}px ${Math.round(tokens.base * 0.044)}px`,
        borderRadius: 999,
        background: accent,
        color: '#06101f',
        fontSize: tokens.bodyFontSize,
        fontWeight: 820,
        letterSpacing: '0.02em',
      }}>
        {scene.cta}
      </div>
    ) : null}
  </div>
));

registerSceneLayout('chart', ({scene, tokens, accent, secondaryAccent, foreground}) => (
  <div style={{width: '100%'}}>
    {scene.label ? <SectionLabel text={scene.label} fallback="데이터" tokens={tokens} accent={accent} /> : null}
    <div style={{color: foreground, fontSize: tokens.cardTitleFontSize * 0.88, fontWeight: 780, lineHeight: 1.18, marginBottom: Math.round(tokens.base * 0.024), ...KOREAN_TEXT_STYLE}}>
      {scene.text}
    </div>
    {scene.chart ? (
      <DataVizScene
        chart={scene.chart}
        accent={accent}
        secondaryAccent={secondaryAccent}
        durationInFrames={scene.durationInFrames}
      />
    ) : null}
  </div>
));

registerSceneLayout('notification-spotlight', ({scene, tokens, accent, secondaryAccent, foreground}) =>
  scene.visual?.kind === 'notification-spotlight' ? (
    <NotificationSpotlightScene
      scene={scene}
      visual={scene.visual}
      tokens={tokens}
      accent={accent}
      secondaryAccent={secondaryAccent}
      foreground={foreground}
    />
  ) : null,
);

registerSceneLayout('step-flow', ({scene, tokens, accent, secondaryAccent, foreground}) =>
  scene.visual?.kind === 'step-flow' ? (
    <StepFlowScene
      scene={scene}
      visual={scene.visual}
      tokens={tokens}
      accent={accent}
      secondaryAccent={secondaryAccent}
      foreground={foreground}
    />
  ) : null,
);

registerSceneLayout('trigger-sequence', ({scene, tokens, accent, secondaryAccent, foreground}) =>
  scene.visual?.kind === 'trigger-sequence' ? (
    <TriggerSequenceScene
      scene={scene}
      visual={scene.visual}
      tokens={tokens}
      accent={accent}
      secondaryAccent={secondaryAccent}
      foreground={foreground}
    />
  ) : null,
);

registerSceneLayout('route-comparison', ({scene, tokens, accent, secondaryAccent, foreground}) =>
  scene.visual?.kind === 'route-comparison' ? (
    <RouteComparisonScene
      scene={scene}
      visual={scene.visual}
      tokens={tokens}
      accent={accent}
      secondaryAccent={secondaryAccent}
      foreground={foreground}
    />
  ) : null,
);

registerSceneLayout('shield-summary', ({scene, tokens, accent, secondaryAccent, foreground}) =>
  scene.visual?.kind === 'shield-summary' ? (
    <ShieldSummaryScene
      scene={scene}
      visual={scene.visual}
      tokens={tokens}
      accent={accent}
      secondaryAccent={secondaryAccent}
      foreground={foreground}
    />
  ) : null,
);

for (const layout of SCENE_LAYOUTS) {
  if (!getSceneRenderer(layout)) throw new Error(`Missing built-in scene renderer: ${layout}`);
}
