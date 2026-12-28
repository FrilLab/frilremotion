import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import type {PreparedScene, SceneVisual} from '../../pipeline/project';
import {KOREAN_TEXT_STYLE, type ResponsiveTokens} from '../tokens';
import {clamp01, easeInOutCubic, easeOutBack, easeOutCubic, frameWave, progressBetween, pulseBell} from './easing';
import {mixHex, withAlpha} from './color';
import {AnimatedCheckIcon, AnimatedCrossIcon, VisualIcon, type VisualIconKind} from './icons';

type VisualSceneProps<T extends SceneVisual['kind']> = {
  scene: PreparedScene;
  visual: Extract<SceneVisual, {kind: T}>;
  tokens: ResponsiveTokens;
  accent: string;
  secondaryAccent: string;
  foreground: string;
};

const DEFAULT_DANGER = '#f43f5e';
const DEFAULT_SAFE = '#34d399';
const LIGHT = '#ffffff';
const DARK = '#0b101e';

const SceneEyebrow: React.FC<{label?: string; accent: string; tokens: ResponsiveTokens}> = ({label, accent, tokens}) =>
  label ? (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 10,
      padding: `${Math.round(tokens.base * 0.008)}px ${Math.round(tokens.base * 0.022)}px`,
      borderRadius: 999,
      background: `${accent}1c`,
      border: `1.5px solid ${accent}66`,
      color: accent,
      fontSize: Math.max(13, Math.round(tokens.labelFontSize * 0.96)),
      fontWeight: 800,
      letterSpacing: '.08em',
      marginBottom: Math.round(tokens.base * 0.02),
    }}>
      <span style={{width: 8, height: 8, borderRadius: 999, background: accent}} />
      <span>{label}</span>
    </div>
  ) : null;

/**
 * 1. NotificationSpotlightScene
 * Smartphone frame with an incoming notification card rising smoothly from below,
 * followed by a timed glowing emphasis sweep on the key phrase and optional link warning.
 */
export const NotificationSpotlightScene: React.FC<VisualSceneProps<'notification-spotlight'>> = ({
  scene,
  visual,
  tokens,
  accent,
  secondaryAccent,
  foreground,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = tokens.base;

  const phoneEnter = easeOutCubic(progressBetween(frame, 0, Math.round(fps * 0.45)));
  const cardEnter = easeOutBack(progressBetween(frame, Math.round(fps * 0.22), Math.round(fps * 0.55)), 1.15);
  const sonar = progressBetween(frame, Math.round(fps * 0.35), Math.round(fps * 0.9));

  const emphasisFrame = Math.round((visual.emphasisAtSeconds ?? 3.2) * fps);
  const emphasisP = easeOutCubic(progressBetween(frame, emphasisFrame, Math.round(fps * 0.45)));
  const emphasisPulse = pulseBell(frame, emphasisFrame, Math.round(fps * 0.65));
  const subtleGlow = frameWave(frame, fps, 2.4);

  const danger = visual.colors?.danger ?? DEFAULT_DANGER;
  const warnColor = secondaryAccent;
  const linkTag = emphasisP > 0.2 ? visual.linkAlertTag ?? visual.linkTag : visual.linkTag;
  const activeColor = emphasisP > 0.05 ? warnColor : accent;

  return (
    <div style={{width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
      <div style={{width: '100%', textAlign: 'center', marginBottom: Math.round(s * 0.032)}}>
        <SceneEyebrow label={scene.label} accent={emphasisP > 0.3 ? danger : accent} tokens={tokens} />
        <h1 style={{
          margin: 0,
          color: foreground,
          fontSize: Math.round(tokens.headlineFontSize * 0.72),
          fontWeight: 850,
          lineHeight: 1.2,
          letterSpacing: '-0.03em',
          textShadow: '0 8px 30px rgba(0,0,0,0.45)',
          ...KOREAN_TEXT_STYLE,
        }}>
          {scene.text}
        </h1>
      </div>

      {/* Smartphone Mockup */}
      <div style={{
        position: 'relative',
        width: Math.min(tokens.contentMaxWidth, Math.round(s * 0.80)),
        borderRadius: Math.round(s * 0.068),
        padding: Math.round(s * 0.022),
        background: 'linear-gradient(160deg, #27344d 0%, #11192c 55%, #0c1322 100%)',
        border: `2px solid ${emphasisP > 0.25 ? `${danger}88` : `${accent}55`}`,
        boxShadow: `0 34px 90px rgba(0,0,0,0.62), 0 0 ${Math.round(38 + 26 * emphasisP + 12 * subtleGlow)}px ${emphasisP > 0.25 ? `${danger}35` : `${accent}24`}`,
        transform: `translateY(${((1 - phoneEnter) * 44).toFixed(1)}px) scale(${(0.95 + 0.05 * phoneEnter).toFixed(3)})`,
        opacity: phoneEnter,
        boxSizing: 'border-box',
      }}>
        {/* Inner screen */}
        <div style={{
          position: 'relative',
          borderRadius: Math.round(s * 0.05),
          background: `radial-gradient(circle at 50% 15%, ${withAlpha(accent, 0.12)}, rgba(7,12,24,0.97) 68%)`,
          padding: `${Math.round(s * 0.032)}px ${Math.round(s * 0.036)}px ${Math.round(s * 0.044)}px`,
          overflow: 'hidden',
          border: '1px solid rgba(148,163,184,0.18)',
        }}>
          {/* Top phone status bar + notch */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: Math.round(s * 0.038),
            color: '#94a3b8',
            fontSize: Math.round(s * 0.022),
            fontWeight: 700,
          }}>
            <span>{visual.deviceTime}</span>
            <div style={{
              width: Math.round(s * 0.16),
              height: Math.round(s * 0.024),
              borderRadius: 999,
              background: '#050811',
              border: '1px solid rgba(148,163,184,0.2)',
            }} />
            <span style={{letterSpacing: '.06em'}}>{visual.statusText}</span>
          </div>

          {/* Lockscreen date/context */}
          {visual.lockLabel ? <div style={{textAlign: 'center', marginBottom: Math.round(s * 0.034)}}>
            <div style={{color: '#64748b', fontSize: Math.round(s * 0.022), fontWeight: 650, letterSpacing: '.06em'}}>
              {visual.lockLabel}
            </div>
          </div> : null}

          {/* Incoming Notification Card sliding up */}
          <div style={{
            position: 'relative',
            borderRadius: Math.round(s * 0.034),
            padding: Math.round(s * 0.034),
            background: 'linear-gradient(155deg, rgba(30,41,66,0.96), rgba(15,23,42,0.96))',
            border: `2px solid ${emphasisP > 0.25 ? `${warnColor}cc` : `${accent}66`}`,
            boxShadow: `0 18px 44px rgba(0,0,0,0.45), 0 0 ${Math.round(28 * emphasisPulse)}px ${warnColor}55`,
            transform: `translateY(${((1 - cardEnter) * 115).toFixed(1)}px) scale(${(1 + 0.022 * emphasisPulse).toFixed(3)})`,
            opacity: clamp01(cardEnter),
          }}>
            {/* Card header */}
            <div style={{display: 'flex', alignItems: 'center', gap: 14, marginBottom: Math.round(s * 0.02)}}>
              <div style={{
                position: 'relative',
                width: Math.round(s * 0.068),
                height: Math.round(s * 0.068),
                borderRadius: Math.round(s * 0.018),
                background: `${activeColor}22`,
                border: `1.5px solid ${activeColor}99`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                {/* Sonar ring on card entry */}
                {sonar > 0 && sonar < 1 ? (
                  <div style={{
                    position: 'absolute',
                    inset: -Math.round(sonar * 24),
                    borderRadius: Math.round(s * 0.024 + sonar * 14),
                    border: `2px solid ${accent}`,
                    opacity: (1 - sonar) * 0.7,
                  }} />
                ) : null}
                <VisualIcon kind={visual.icon ?? 'message'} size={Math.round(s * 0.038)} color={activeColor} />
              </div>
              <div style={{flex: 1, minWidth: 0}}>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                  <span style={{color: '#e2e8f0', fontSize: Math.round(s * 0.027), fontWeight: 800}}>
                    {visual.sender}
                  </span>
                  <span style={{color: '#94a3b8', fontSize: Math.round(s * 0.021), fontWeight: 600}}>
                    {visual.timestamp}
                  </span>
                </div>
                <div style={{color: '#94a3b8', fontSize: Math.round(s * 0.021), marginTop: 2}}>
                  {visual.appName}
                </div>
              </div>
            </div>

            {/* Notification body */}
            <div style={{
              color: '#cbd5e1',
              fontSize: Math.round(s * 0.029),
              lineHeight: 1.45,
              marginBottom: Math.round(s * 0.022),
              ...KOREAN_TEXT_STYLE,
            }}>
              {visual.messageBody}
            </div>

            {/* Highlighted Key Phrase Box */}
            <div style={{
              position: 'relative',
              borderRadius: Math.round(s * 0.02),
              padding: `${Math.round(s * 0.02)}px ${Math.round(s * 0.026)}px`,
              background: emphasisP > 0.05
                ? `linear-gradient(90deg, ${withAlpha(secondaryAccent, 0.14 + 0.16 * emphasisP)}, ${withAlpha(danger, 0.08 + 0.14 * emphasisP)})`
                : withAlpha(accent, 0.12),
              border: `2px solid ${emphasisP > 0.05 ? `${withAlpha(secondaryAccent, 0.45 + 0.5 * emphasisP)}` : `${accent}55`}`,
              overflow: 'hidden',
            }}>
              {/* Animated bottom highlight sweep bar */}
              <div style={{
                position: 'absolute',
                left: 0,
                bottom: 0,
                height: 5,
                width: `${(clamp01(cardEnter) * 100).toFixed(1)}%`,
                background: emphasisP > 0.1 ? `linear-gradient(90deg, ${warnColor}, ${danger})` : accent,
              }} />
              <div style={{
                color: '#ffffff',
                fontSize: Math.round(s * 0.036),
                fontWeight: 850,
                letterSpacing: '-0.02em',
                lineHeight: 1.28,
                ...KOREAN_TEXT_STYLE,
              }}>
                {visual.highlightText}
              </div>
            </div>

            {/* Fictional link preview */}
            {visual.linkPreview ? (
              <div style={{
                marginTop: Math.round(s * 0.02),
                padding: `${Math.round(s * 0.015)}px ${Math.round(s * 0.022)}px`,
                borderRadius: Math.round(s * 0.016),
                background: emphasisP > 0.2 ? withAlpha(danger, 0.14) : 'rgba(15,23,42,0.85)',
                border: `1.5px dashed ${emphasisP > 0.2 ? `${danger}bb` : '#475569'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}>
                <span style={{
                  color: emphasisP > 0.2 ? mixHex(danger, LIGHT, 0.5) : mixHex(accent, LIGHT, 0.4),
                  fontSize: Math.round(s * 0.024),
                  fontWeight: 700,
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}>
                  {visual.linkPreview}
                </span>
                {linkTag ? <span style={{
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: emphasisP > 0.2 ? danger : '#334155',
                  color: '#ffffff',
                  fontSize: Math.round(s * 0.019),
                  fontWeight: 800,
                  flexShrink: 0,
                  transform: `scale(${(0.92 + 0.08 * emphasisP + 0.08 * emphasisPulse).toFixed(3)})`,
                }}>
                  {linkTag}
                </span> : null}
              </div>
            ) : null}
          </div>

          {/* Timed warning callout banner inside phone */}
          {visual.warningLabel ? (
            <div style={{
              marginTop: Math.round(s * 0.028),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              padding: `${Math.round(s * 0.016)}px ${Math.round(s * 0.028)}px`,
              borderRadius: Math.round(s * 0.02),
              background: withAlpha(danger, 0.16),
              border: `1.5px solid ${danger}99`,
              opacity: emphasisP,
              transform: `translateY(${((1 - emphasisP) * 20).toFixed(1)}px)`,
            }}>
              <VisualIcon kind="warning" size={Math.round(s * 0.03)} color={mixHex(danger, LIGHT, 0.25)} />
              <span style={{
                color: mixHex(danger, LIGHT, 0.86),
                fontSize: Math.round(s * 0.027),
                fontWeight: 800,
                ...KOREAN_TEXT_STYLE,
              }}>
                {visual.warningLabel}
              </span>
            </div>
          ) : null}

          {/* Modern smartphone home indicator bar */}
          <div style={{
            marginTop: Math.round(s * 0.034),
            display: 'flex',
            justifyContent: 'center',
          }}>
            <div style={{
              width: Math.round(s * 0.24),
              height: 6,
              borderRadius: 999,
              background: 'rgba(148,163,184,0.34)',
            }} />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * 2. StepFlowScene
 * Multi-stage connected attack/process flow with animated SVG path connectors,
 * traveling data pulse, optional masked form preview, and synchronized breadcrumb pills.
 */
export const StepFlowScene: React.FC<VisualSceneProps<'step-flow'>> = ({
  scene,
  visual,
  tokens,
  accent,
  secondaryAccent,
  foreground,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = tokens.base;

  const danger = visual.colors?.danger ?? DEFAULT_DANGER;
  const safe = visual.colors?.safe ?? DEFAULT_SAFE;

  const tonePalette = (tone?: 'neutral' | 'warning' | 'danger' | 'safe') => {
    switch (tone) {
      case 'danger': return {border: danger, bg: withAlpha(danger, 0.14), text: mixHex(danger, LIGHT, 0.5)};
      case 'warning': return {border: secondaryAccent, bg: withAlpha(secondaryAccent, 0.14), text: mixHex(secondaryAccent, LIGHT, 0.3)};
      case 'safe': return {border: safe, bg: withAlpha(safe, 0.14), text: mixHex(safe, LIGHT, 0.3)};
      default: return {border: accent, bg: withAlpha(accent, 0.12), text: mixHex(accent, LIGHT, 0.4)};
    }
  };

  return (
    <div style={{width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch'}}>
      <div style={{textAlign: 'center', marginBottom: Math.round(s * 0.022)}}>
        <SceneEyebrow label={scene.label} accent={secondaryAccent} tokens={tokens} />
        <h2 style={{
          margin: 0,
          color: foreground,
          fontSize: Math.round(tokens.cardTitleFontSize * 1.05),
          fontWeight: 840,
          lineHeight: 1.2,
          ...KOREAN_TEXT_STYLE,
        }}>
          {scene.text}
        </h2>
      </div>

      {/* Synchronized arrow breadcrumb bar */}
      {visual.summarySteps && visual.summarySteps.length > 0 ? (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexWrap: 'wrap',
          gap: Math.round(s * 0.012),
          marginBottom: Math.round(s * 0.026),
        }}>
          {visual.summarySteps.map((label, idx) => {
            const stepDef = visual.steps[idx];
            const startF = Math.round((stepDef?.activateAtSeconds ?? idx * 1.4) * fps);
            const active = easeOutCubic(progressBetween(frame, startF, Math.round(fps * 0.35)));
            const pal = tonePalette(stepDef?.tone);
            return (
              <React.Fragment key={label}>
                <div style={{
                  padding: `${Math.round(s * 0.01)}px ${Math.round(s * 0.022)}px`,
                  borderRadius: 999,
                  background: active > 0.2 ? pal.bg : 'rgba(15,23,42,0.75)',
                  border: `1.5px solid ${active > 0.2 ? pal.border : '#334155'}`,
                  color: active > 0.2 ? '#ffffff' : '#64748b',
                  fontSize: Math.round(s * 0.024),
                  fontWeight: 800,
                  transform: `scale(${(0.96 + 0.04 * active).toFixed(3)})`,
                }}>
                  {label}
                </div>
                {idx < visual.summarySteps!.length - 1 ? (
                  <span style={{
                    color: active > 0.5 ? pal.border : '#475569',
                    fontSize: Math.round(s * 0.026),
                    fontWeight: 900,
                  }}>→</span>
                ) : null}
              </React.Fragment>
            );
          })}
        </div>
      ) : null}

      {/* Connected Flow Cards */}
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'stretch'}}>
        {visual.steps.map((step, idx) => {
          const startF = Math.round((step.activateAtSeconds ?? idx * 1.4) * fps);
          const enter = easeOutCubic(progressBetween(frame, startF, Math.round(fps * 0.45)));
          const pulse = pulseBell(frame, startF + Math.round(fps * 0.15), Math.round(fps * 0.6));
          const pal = tonePalette(step.tone);

          // Connector to NEXT step
          const nextStep = visual.steps[idx + 1];
          const connStartF = nextStep
            ? Math.max(startF + Math.round(fps * 0.35), Math.round((nextStep.activateAtSeconds ?? (idx + 1) * 1.4) * fps) - Math.round(fps * 0.45))
            : 0;
          const connDraw = nextStep ? easeInOutCubic(progressBetween(frame, connStartF, Math.round(fps * 0.45))) : 0;
          const connPacket = nextStep ? ((frame - connStartF) >= 0 ? (((frame - connStartF) % Math.round(fps * 1.1)) / (fps * 1.1)) : 0) : 0;

          // Deterministic masked typing dots for form preview
          const typedChars = step.maskedFields
            ? Math.min(8, Math.max(0, Math.floor(((frame - startF - Math.round(fps * 0.35)) / Math.max(1, fps * 0.18)))))
            : 0;

          return (
            <React.Fragment key={step.id}>
              <div style={{
                borderRadius: Math.round(s * 0.028),
                padding: `${Math.round(s * 0.026)}px ${Math.round(s * 0.032)}px`,
                background: `linear-gradient(145deg, rgba(22,31,53,0.96), rgba(10,16,31,0.96))`,
                border: `2px solid ${enter > 0.1 ? pal.border : '#334155'}`,
                boxShadow: `0 18px 46px rgba(0,0,0,0.42), 0 0 ${Math.round(24 * pulse)}px ${pal.border}55`,
                opacity: 0.22 + 0.78 * enter,
                transform: `translateY(${((1 - enter) * 26).toFixed(1)}px) scale(${(0.97 + 0.03 * enter + 0.015 * pulse).toFixed(3)})`,
              }}>
                <div style={{display: 'flex', alignItems: 'center', gap: Math.round(s * 0.024)}}>
                  <div style={{
                    width: Math.round(s * 0.072),
                    height: Math.round(s * 0.072),
                    borderRadius: Math.round(s * 0.02),
                    background: pal.bg,
                    border: `1.5px solid ${pal.border}99`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    <VisualIcon kind={step.icon as VisualIconKind} size={Math.round(s * 0.038)} color={pal.text} />
                  </div>
                  <div style={{flex: 1, minWidth: 0}}>
                    <div style={{
                      color: pal.text,
                      fontSize: Math.round(s * 0.021),
                      fontWeight: 800,
                      letterSpacing: '.08em',
                      marginBottom: 4,
                    }}>
                      {step.tag}
                    </div>
                    <div style={{
                      color: '#ffffff',
                      fontSize: Math.round(s * 0.036),
                      fontWeight: 820,
                      lineHeight: 1.22,
                      ...KOREAN_TEXT_STYLE,
                    }}>
                      {step.title}
                    </div>
                    {step.subtitle ? (
                      <div style={{
                        color: '#cbd5e1',
                        fontSize: Math.round(s * 0.025),
                        lineHeight: 1.38,
                        marginTop: 5,
                        ...KOREAN_TEXT_STYLE,
                      }}>
                        {step.subtitle}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Optional miniature browser URL bar */}
                {step.urlBar ? (
                  <div style={{
                    marginTop: Math.round(s * 0.016),
                    padding: `${Math.round(s * 0.01)}px ${Math.round(s * 0.018)}px`,
                    borderRadius: Math.round(s * 0.012),
                    background: 'rgba(7,12,24,0.9)',
                    border: `1px dashed ${pal.border}88`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}>
                    <span style={{
                      color: pal.text,
                      fontSize: Math.round(s * 0.021),
                      fontWeight: 700,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    }}>
                      {step.urlBar}
                    </span>
                    {step.urlTag ? <span style={{
                      color: '#94a3b8',
                      fontSize: Math.round(s * 0.017),
                      fontWeight: 700,
                    }}>
                      {step.urlTag}
                    </span> : null}
                  </div>
                ) : null}

                {/* Optional miniature web form / masked credential preview */}
                {step.maskedFields && step.maskedFields.length > 0 ? (
                  <div style={{
                    marginTop: Math.round(s * 0.012),
                    padding: `${Math.round(s * 0.014)}px ${Math.round(s * 0.02)}px`,
                    borderRadius: Math.round(s * 0.016),
                    background: 'rgba(7,12,24,0.86)',
                    border: '1px solid rgba(148,163,184,0.22)',
                    display: 'flex',
                    gap: Math.round(s * 0.016),
                  }}>
                    {step.maskedFields.map((fieldLabel, fieldIdx) => {
                      const dotsCount = Math.max(0, Math.min(6, typedChars - fieldIdx * 2));
                      return (
                        <div key={fieldLabel} style={{
                          flex: 1,
                          padding: `${Math.round(s * 0.01)}px ${Math.round(s * 0.014)}px`,
                          borderRadius: Math.round(s * 0.012),
                          background: 'rgba(30,41,59,0.75)',
                          border: `1px solid ${dotsCount > 0 ? `${pal.border}88` : '#334155'}`,
                        }}>
                          <div style={{color: '#94a3b8', fontSize: Math.round(s * 0.018), fontWeight: 700}}>
                            {fieldLabel}
                          </div>
                          <div style={{
                            color: '#f8fafc',
                            fontSize: Math.round(s * 0.024),
                            fontWeight: 800,
                            letterSpacing: '0.18em',
                            marginTop: 2,
                            minHeight: Math.round(s * 0.028),
                          }}>
                            {'•'.repeat(dotsCount) || '—'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {/* Animated SVG connector wire between steps */}
              {nextStep ? (
                <div style={{display: 'flex', justifyContent: 'center', height: Math.round(s * 0.056)}}>
                  <svg width="48" height={Math.round(s * 0.056)} viewBox="0 0 48 60" fill="none">
                    <line x1="24" y1="2" x2="24" y2="54" stroke="#334155" strokeWidth="3" strokeDasharray="5 5" />
                    <line
                      x1="24"
                      y1="2"
                      x2="24"
                      y2="54"
                      stroke={tonePalette(nextStep.tone).border}
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeDasharray="54"
                      strokeDashoffset={54 * (1 - connDraw)}
                    />
                    <path
                      d="M16 45 L24 55 L32 45"
                      stroke={tonePalette(nextStep.tone).border}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={connDraw}
                    />
                    {connDraw > 0.85 ? (
                      <circle
                        cx="24"
                        cy={6 + connPacket * 44}
                        r="5"
                        fill={tonePalette(nextStep.tone).text}
                        opacity={0.95}
                      />
                    ) : null}
                  </svg>
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

/**
 * 3. TriggerSequenceScene
 * Sequential psychological / cause-effect card breakdown with calm vs urgent tones
 * and a crisp, brief timed emphasis pulse + animated urgency bar.
 */
export const TriggerSequenceScene: React.FC<VisualSceneProps<'trigger-sequence'>> = ({
  scene,
  visual,
  tokens,
  accent,
  secondaryAccent,
  foreground,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = tokens.base;
  const danger = visual.colors?.danger ?? DEFAULT_DANGER;
  const safe = visual.colors?.safe ?? DEFAULT_SAFE;

  return (
    <div style={{width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch'}}>
      <div style={{textAlign: 'center', marginBottom: Math.round(s * 0.03)}}>
        <SceneEyebrow label={scene.label} accent={accent} tokens={tokens} />
        <h2 style={{
          margin: 0,
          color: foreground,
          fontSize: Math.round(tokens.headlineFontSize * 0.68),
          fontWeight: 850,
          lineHeight: 1.2,
          ...KOREAN_TEXT_STYLE,
        }}>
          {scene.text}
        </h2>
      </div>

      <div style={{display: 'flex', flexDirection: 'column', gap: Math.round(s * 0.026)}}>
        {visual.cards.map((card, idx) => {
          const appearF = Math.round(card.appearAtSeconds * fps);
          const enter = easeOutCubic(progressBetween(frame, appearF, Math.round(fps * 0.45)));
          const emphF = Math.round((card.emphasizeAtSeconds ?? card.appearAtSeconds + 0.35) * fps);
          const pulse = card.tone === 'urgent' ? pulseBell(frame, emphF, Math.round(fps * 0.55)) : 0;
          const barDrain = card.tone === 'urgent'
            ? 1 - 0.68 * easeInOutCubic(progressBetween(frame, emphF, Math.round(fps * 2.4)))
            : 1;

          const isUrgent = card.tone === 'urgent';
          const borderColor = isUrgent ? danger : card.tone === 'safe' ? safe : accent;
          const badgeBg = isUrgent ? withAlpha(danger, 0.22) : withAlpha(accent, 0.18);
          const badgeColor = isUrgent ? mixHex(danger, LIGHT, 0.5) : mixHex(accent, LIGHT, 0.4);

          return (
            <React.Fragment key={card.title}>
              {idx > 0 ? (
                <div style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  opacity: enter,
                  transform: `scale(${(0.75 + 0.25 * enter).toFixed(3)})`,
                }}>
                  <div style={{
                    width: Math.round(s * 0.052),
                    height: Math.round(s * 0.052),
                    borderRadius: 999,
                    background: withAlpha(secondaryAccent, 0.18),
                    border: `1.5px solid ${secondaryAccent}99`,
                    color: mixHex(secondaryAccent, LIGHT, 0.3),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: Math.round(s * 0.032),
                    fontWeight: 900,
                  }}>
                    +
                  </div>
                </div>
              ) : null}

              <div style={{
                position: 'relative',
                borderRadius: Math.round(s * 0.032),
                padding: `${Math.round(s * 0.034)}px ${Math.round(s * 0.038)}px`,
                background: isUrgent
                  ? `linear-gradient(150deg, ${withAlpha(mixHex(danger, DARK, 0.8), 0.94)}, ${withAlpha(mixHex(danger, DARK, 0.96), 0.96)})`
                  : 'linear-gradient(150deg, rgba(22,35,58,0.94), rgba(12,19,34,0.96))',
                border: `2.5px solid ${isUrgent ? `${withAlpha(danger, 0.28 + 0.34 * enter + 0.38 * pulse)}` : `${borderColor}66`}`,
                boxShadow: isUrgent
                  ? `0 22px 56px rgba(0,0,0,0.5), 0 0 ${Math.round(18 + 34 * pulse)}px ${withAlpha(danger, 0.22 + 0.35 * pulse)}`
                  : '0 20px 50px rgba(0,0,0,0.42)',
                opacity: idx === 0 ? enter : 0.16 + 0.84 * enter,
                transform: `translateY(${((1 - enter) * (idx === 0 ? 34 : 20)).toFixed(1)}px) scale(${(1 + 0.032 * pulse).toFixed(3)})`,
              }}>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: Math.round(s * 0.016)}}>
                  <div style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 14px',
                    borderRadius: 999,
                    background: badgeBg,
                    color: badgeColor,
                    fontSize: Math.round(s * 0.022),
                    fontWeight: 800,
                    letterSpacing: '.06em',
                  }}>
                    <VisualIcon kind={card.icon ?? (isUrgent ? 'warning' : 'message')} size={Math.round(s * 0.025)} color={badgeColor} />
                    <span>{card.tag}</span>
                  </div>
                  {card.badge ? (
                    <span style={{
                      color: isUrgent ? mixHex(secondaryAccent, LIGHT, 0.12) : '#94a3b8',
                      fontSize: Math.round(s * 0.022),
                      fontWeight: 750,
                    }}>
                      {card.badge}
                    </span>
                  ) : null}
                </div>

                <div style={{
                  color: '#ffffff',
                  fontSize: Math.round(s * 0.048),
                  fontWeight: 860,
                  lineHeight: 1.18,
                  letterSpacing: '-0.025em',
                  ...KOREAN_TEXT_STYLE,
                }}>
                  {card.title}
                </div>

                {card.subtitle ? (
                  <div style={{
                    marginTop: Math.round(s * 0.014),
                    color: isUrgent ? mixHex(danger, LIGHT, 0.72) : '#cbd5e1',
                    fontSize: Math.round(s * 0.028),
                    lineHeight: 1.42,
                    ...KOREAN_TEXT_STYLE,
                  }}>
                    {card.subtitle}
                  </div>
                ) : null}

                {card.examplePill ? (
                  <div style={{
                    marginTop: Math.round(s * 0.02),
                    padding: `${Math.round(s * 0.012)}px ${Math.round(s * 0.02)}px`,
                    borderRadius: Math.round(s * 0.014),
                    background: 'rgba(7,12,24,0.72)',
                    border: `1px solid ${borderColor}44`,
                    color: mixHex(accent, LIGHT, 0.7),
                    fontSize: Math.round(s * 0.022),
                    fontWeight: 700,
                    ...KOREAN_TEXT_STYLE,
                  }}>
                    {card.examplePill}
                  </div>
                ) : null}

                {/* Animated urgency timer bar for urgent card */}
                {isUrgent && card.progressLabel ? (
                  <div style={{marginTop: Math.round(s * 0.024)}}>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      color: mixHex(danger, LIGHT, 0.5),
                      fontSize: Math.round(s * 0.021),
                      fontWeight: 750,
                      marginBottom: 8,
                    }}>
                      <span>{card.progressLabel}</span>
                      <span>{card.progressTag}</span>
                    </div>
                    <div style={{height: 10, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden'}}>
                      <div style={{
                        width: `${(barDrain * 100).toFixed(1)}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: `linear-gradient(90deg, ${secondaryAccent}, ${danger})`,
                      }} />
                    </div>
                  </div>
                ) : null}
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {visual.takeaway ? (
        <div style={{
          marginTop: Math.round(s * 0.028),
          textAlign: 'center',
          color: mixHex(secondaryAccent, LIGHT, 0.12),
          fontSize: Math.round(s * 0.028),
          fontWeight: 780,
          opacity: easeOutCubic(progressBetween(frame, Math.round((visual.cards[visual.cards.length - 1]?.appearAtSeconds ?? 2) * fps + fps * 0.9), Math.round(fps * 0.45))),
          ...KOREAN_TEXT_STYLE,
        }}>
          {visual.takeaway}
        </div>
      ) : null}
    </div>
  );
};

/**
 * 4. RouteComparisonScene
 * Compares an unsafe/blocked route (animated warning strike + subtle dim)
 * against a verified official route (animated checkmark + luminous border) + optional secondary tip.
 */
export const RouteComparisonScene: React.FC<VisualSceneProps<'route-comparison'>> = ({
  scene,
  visual,
  tokens,
  accent,
  foreground,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = tokens.base;

  const unsafeEnter = easeOutCubic(progressBetween(frame, 0, Math.round(fps * 0.4)));
  const strikeFrame = Math.round((visual.unsafeRoute.strikeAtSeconds ?? 1.2) * fps);
  const strikeP = easeOutCubic(progressBetween(frame, strikeFrame, Math.round(fps * 0.45)));

  const safeFrame = Math.round((visual.safeRoute.activateAtSeconds ?? 3.1) * fps);
  const safeEnter = easeOutBack(progressBetween(frame, safeFrame, Math.round(fps * 0.55)), 1.05);
  const safeCheckP = easeOutCubic(progressBetween(frame, safeFrame + Math.round(fps * 0.2), Math.round(fps * 0.55)));
  const safePulse = pulseBell(frame, safeFrame + Math.round(fps * 0.15), Math.round(fps * 0.65));

  const tipFrame = Math.round((visual.extraTip?.appearAtSeconds ?? 7.4) * fps);
  const tipEnter = easeOutCubic(progressBetween(frame, tipFrame, Math.round(fps * 0.45)));

  const danger = visual.colors?.danger ?? DEFAULT_DANGER;
  const safe = visual.colors?.safe ?? DEFAULT_SAFE;

  return (
    <div style={{width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch'}}>
      <div style={{textAlign: 'center', marginBottom: Math.round(s * 0.026)}}>
        <SceneEyebrow label={scene.label} accent={safeEnter > 0.3 ? safe : accent} tokens={tokens} />
        <h2 style={{
          margin: 0,
          color: foreground,
          fontSize: Math.round(tokens.cardTitleFontSize * 1.05),
          fontWeight: 850,
          lineHeight: 1.22,
          ...KOREAN_TEXT_STYLE,
        }}>
          {scene.text}
        </h2>
      </div>

      {/* Path A: Unsafe / Blocked Route */}
      <div style={{
        position: 'relative',
        borderRadius: Math.round(s * 0.03),
        padding: `${Math.round(s * 0.028)}px ${Math.round(s * 0.032)}px`,
        background: `linear-gradient(150deg, ${withAlpha(mixHex(danger, DARK, 0.86), 0.92)}, ${withAlpha(mixHex(danger, DARK, 0.97), 0.92)})`,
        border: `2px solid ${withAlpha(danger, 0.35 + 0.55 * strikeP)}`,
        opacity: unsafeEnter * (1 - 0.32 * clamp01(safeEnter)),
        transform: `translateY(${((1 - unsafeEnter) * 24).toFixed(1)}px) scale(${(1 - 0.025 * clamp01(safeEnter)).toFixed(3)})`,
      }}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0}}>
            <div style={{
              width: Math.round(s * 0.066),
              height: Math.round(s * 0.066),
              borderRadius: Math.round(s * 0.018),
              background: withAlpha(danger, 0.18),
              border: `1.5px solid ${danger}88`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <VisualIcon kind={visual.unsafeRoute.icon ?? 'message'} size={Math.round(s * 0.034)} color={mixHex(danger, LIGHT, 0.5)} />
            </div>
            <div style={{flex: 1, minWidth: 0}}>
              <div style={{color: mixHex(danger, LIGHT, 0.5), fontSize: Math.round(s * 0.021), fontWeight: 800, letterSpacing: '.06em'}}>
                {visual.unsafeRoute.tag}
              </div>
              <div style={{
                position: 'relative',
                display: 'inline-block',
                color: strikeP > 0.5 ? '#e2e8f0' : '#f8fafc',
                fontSize: Math.round(s * 0.035),
                fontWeight: 820,
                marginTop: 3,
                ...KOREAN_TEXT_STYLE,
              }}>
                {visual.unsafeRoute.title}
                {/* Animated strike-through line */}
                <span style={{
                  position: 'absolute',
                  left: -4,
                  right: -4,
                  top: '48%',
                  height: 3.5,
                  borderRadius: 4,
                  background: danger,
                  boxShadow: `0 0 10px ${withAlpha(danger, 0.65)}`,
                  transformOrigin: 'left center',
                  transform: `scaleX(${strikeP.toFixed(3)})`,
                }} />
              </div>
            </div>
          </div>
          <div style={{flexShrink: 0, opacity: strikeP, transform: `scale(${(0.75 + 0.25 * strikeP).toFixed(3)})`}}>
            <AnimatedCrossIcon progress={strikeP} size={Math.round(s * 0.056)} color={danger} />
          </div>
        </div>
        {visual.unsafeRoute.subtitle ? (
          <div style={{
            marginTop: Math.round(s * 0.014),
            color: '#cbd5e1',
            fontSize: Math.round(s * 0.024),
            ...KOREAN_TEXT_STYLE,
          }}>
            {visual.unsafeRoute.subtitle}
          </div>
        ) : null}
      </div>

      {/* VS / Switch indicator */}
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        margin: `${Math.round(s * 0.016)}px 0`,
      }}>
        {visual.switchLabel ? <div style={{
          padding: `${Math.round(s * 0.008)}px ${Math.round(s * 0.024)}px`,
          borderRadius: 999,
          background: safeEnter > 0.2 ? withAlpha(safe, 0.16) : 'rgba(30,41,59,0.85)',
          border: `1.5px solid ${safeEnter > 0.2 ? `${safe}99` : '#475569'}`,
          color: safeEnter > 0.2 ? mixHex(safe, LIGHT, 0.3) : '#94a3b8',
          fontSize: Math.round(s * 0.022),
          fontWeight: 850,
          letterSpacing: '.08em',
        }}>
          {visual.switchLabel}
        </div> : null}
      </div>

      {/* Path B: Safe / Official App Route */}
      <div style={{
        borderRadius: Math.round(s * 0.032),
        padding: `${Math.round(s * 0.032)}px ${Math.round(s * 0.034)}px`,
        background: `linear-gradient(150deg, ${withAlpha(mixHex(safe, DARK, 0.82), 0.95)}, ${withAlpha(mixHex(safe, DARK, 0.94), 0.97)})`,
        border: `2.5px solid ${safeEnter > 0.1 ? safe : '#334155'}`,
        boxShadow: `0 24px 64px rgba(0,0,0,0.52), 0 0 ${Math.round(24 + 34 * safePulse)}px ${withAlpha(safe, 0.24 + 0.3 * safePulse)}`,
        opacity: 0.2 + 0.8 * clamp01(safeEnter),
        transform: `translateY(${((1 - clamp01(safeEnter)) * 30).toFixed(1)}px) scale(${(0.96 + 0.04 * clamp01(safeEnter) + 0.018 * safePulse).toFixed(3)})`,
      }}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0}}>
            <div style={{
              width: Math.round(s * 0.072),
              height: Math.round(s * 0.072),
              borderRadius: Math.round(s * 0.02),
              background: withAlpha(safe, 0.18),
              border: `1.5px solid ${safe}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <VisualIcon kind={visual.safeRoute.icon ?? 'app'} size={Math.round(s * 0.038)} color={mixHex(safe, LIGHT, 0.3)} />
            </div>
            <div style={{flex: 1, minWidth: 0}}>
              <div style={{color: mixHex(safe, LIGHT, 0.3), fontSize: Math.round(s * 0.022), fontWeight: 850, letterSpacing: '.06em'}}>
                {visual.safeRoute.tag}
              </div>
              <div style={{
                color: '#ffffff',
                fontSize: Math.round(s * 0.038),
                fontWeight: 850,
                lineHeight: 1.2,
                marginTop: 3,
                ...KOREAN_TEXT_STYLE,
              }}>
                {visual.safeRoute.title}
              </div>
            </div>
          </div>
          <div style={{flexShrink: 0}}>
            <AnimatedCheckIcon progress={safeCheckP} size={Math.round(s * 0.06)} color={safe} />
          </div>
        </div>

        {visual.safeRoute.items && visual.safeRoute.items.length > 0 ? (
          <div style={{
            marginTop: Math.round(s * 0.022),
            display: 'flex',
            flexDirection: 'column',
            gap: Math.round(s * 0.012),
          }}>
            {visual.safeRoute.items.map((item, idx) => (
              <div key={item} style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: `${Math.round(s * 0.014)}px ${Math.round(s * 0.02)}px`,
                borderRadius: Math.round(s * 0.016),
                background: 'rgba(6,20,32,0.72)',
                border: `1px solid ${withAlpha(safe, 0.32)}`,
                color: mixHex(safe, LIGHT, 0.9),
                fontSize: Math.round(s * 0.026),
                fontWeight: 700,
                opacity: easeOutCubic(progressBetween(frame, safeFrame + Math.round(fps * (0.2 + idx * 0.25)), Math.round(fps * 0.35))),
                ...KOREAN_TEXT_STYLE,
              }}>
                <span style={{
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  background: withAlpha(safe, 0.3),
                  border: `1.5px solid ${safe}`,
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                  fontWeight: 900,
                  flexShrink: 0,
                }}>✓</span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Beat 3 Secondary Tip Banner (Official Contact Verification) */}
      {visual.extraTip ? (
        <div style={{
          marginTop: Math.round(s * 0.022),
          padding: `${Math.round(s * 0.02)}px ${Math.round(s * 0.028)}px`,
          borderRadius: Math.round(s * 0.024),
          background: 'rgba(15,28,48,0.92)',
          border: `1.5px solid ${accent}88`,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          opacity: tipEnter,
          transform: `translateY(${((1 - tipEnter) * 22).toFixed(1)}px)`,
        }}>
          <div style={{
            width: Math.round(s * 0.052),
            height: Math.round(s * 0.052),
            borderRadius: Math.round(s * 0.014),
            background: `${accent}20`,
            border: `1px solid ${accent}77`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}>
            <VisualIcon kind={visual.extraTip.icon ?? 'phone'} size={Math.round(s * 0.028)} color={accent} />
          </div>
          <div style={{flex: 1, minWidth: 0}}>
            <div style={{color: accent, fontSize: Math.round(s * 0.02), fontWeight: 800, letterSpacing: '.06em'}}>
              {visual.extraTip.label}
            </div>
            <div style={{
              color: '#f1f5f9',
              fontSize: Math.round(s * 0.026),
              fontWeight: 760,
              marginTop: 2,
              ...KOREAN_TEXT_STYLE,
            }}>
              {visual.extraTip.text}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

/**
 * 5. ShieldSummaryScene
 * Animated protected-smartphone + shield contour stroke-draw emblem with protective ripple rings,
 * followed by sequential kinetic takeaway lines and compact checklist chips.
 */
export const ShieldSummaryScene: React.FC<VisualSceneProps<'shield-summary'>> = ({
  scene,
  visual,
  tokens,
  accent,
  foreground,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = tokens.base;

  const emblemEnter = easeOutBack(progressBetween(frame, 0, Math.round(fps * 0.55)), 1.15);
  const shieldDraw = easeInOutCubic(progressBetween(frame, Math.round(fps * 0.15), Math.round(fps * 0.75)));
  const checkDraw = easeOutCubic(progressBetween(frame, Math.round(fps * 0.65), Math.round(fps * 0.5)));
  const ripple1 = ((frame % Math.round(fps * 2.2)) / (fps * 2.2));
  const ripple2 = (((frame + Math.round(fps * 1.1)) % Math.round(fps * 2.2)) / (fps * 2.2));

  const safe = visual.colors?.safe ?? DEFAULT_SAFE;
  const emblemSize = Math.round(s * 0.34);

  return (
    <div style={{width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center'}}>
      <SceneEyebrow label={scene.label ?? visual.badge} accent={safe} tokens={tokens} />

      {/* Centerpiece Protected Smartphone + Animated Shield SVG */}
      <div style={{
        position: 'relative',
        width: emblemSize,
        height: emblemSize,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: Math.round(s * 0.042),
        transform: `scale(${(0.84 + 0.16 * clamp01(emblemEnter)).toFixed(3)})`,
        opacity: clamp01(emblemEnter),
      }}>
        {/* Subtle protective concentric rings */}
        {[ripple1, ripple2].map((r, i) => (
          <div key={i} style={{
            position: 'absolute',
            width: Math.round(emblemSize * (0.62 + r * 0.56)),
            height: Math.round(emblemSize * (0.62 + r * 0.56)),
            borderRadius: 999,
            border: `2px solid ${safe}`,
            opacity: (1 - r) * 0.34,
          }} />
        ))}

        {/* Soft radial glow */}
        <div style={{
          position: 'absolute',
          inset: Math.round(emblemSize * 0.12),
          borderRadius: 999,
          background: `radial-gradient(circle, ${safe}30 0%, ${accent}14 55%, transparent 75%)`,
        }} />

        <svg width={Math.round(emblemSize * 0.88)} height={Math.round(emblemSize * 0.88)} viewBox="0 0 180 180" fill="none">
          {/* Smartphone silhouette behind shield */}
          <rect
            x="48"
            y="18"
            width="84"
            height="144"
            rx="18"
            fill="rgba(15,23,42,0.92)"
            stroke="#64748b"
            strokeWidth="3.5"
          />
          <rect x="57" y="34" width="66" height="106" rx="8" fill="rgba(30,41,59,0.75)" />
          <line x1="78" y1="26" x2="102" y2="26" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
          <circle cx="90" cy="151" r="3.5" fill="#64748b" />

          {/* Protective Shield Overlay */}
          <path
            d="M90 36 L138 54 V92 C138 122 117 142 90 152 C63 142 42 122 42 92 V54 L90 36 Z"
            fill={withAlpha(mixHex(safe, DARK, 0.88), 0.92)}
            opacity={shieldDraw}
          />
          <path
            d="M90 36 L138 54 V92 C138 122 117 142 90 152 C63 142 42 122 42 92 V54 L90 36 Z"
            stroke={safe}
            strokeWidth="5"
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - shieldDraw}
          />
          {/* Inner Checkmark */}
          <path
            d="M71 94 L85 108 L112 78"
            stroke={mixHex(safe, LIGHT, 0.3)}
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - checkDraw}
          />
        </svg>
      </div>

      {/* Sequential Kinetic Core Takeaway Lines */}
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: Math.round(s * 0.016), width: '100%'}}>
        {visual.lines.map((line) => {
          const lineStart = Math.round(line.appearAtSeconds * fps);
          const p = easeOutCubic(progressBetween(frame, lineStart, Math.round(fps * 0.5)));
          return (
            <div key={line.text} style={{
              color: line.accent ? safe : foreground,
              fontSize: Math.round(tokens.headlineFontSize * (line.accent ? 0.80 : 0.72)),
              fontWeight: 860,
              lineHeight: 1.18,
              letterSpacing: '-0.03em',
              textShadow: line.accent ? `0 0 36px ${safe}44` : '0 8px 30px rgba(0,0,0,0.45)',
              opacity: p,
              transform: `translateY(${((1 - p) * 28).toFixed(1)}px)`,
              ...KOREAN_TEXT_STYLE,
            }}>
              {line.text}
            </div>
          );
        })}
      </div>

      {/* Compact Checklist Chips */}
      {visual.checklist && visual.checklist.length > 0 ? (
        <div style={{
          marginTop: Math.round(s * 0.046),
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: Math.round(s * 0.016),
        }}>
          {visual.checklist.map((chip, idx) => {
            const chipStart = Math.round((visual.checklistStartSeconds ?? 2.8) * fps + idx * Math.round(fps * 0.22));
            const p = easeOutCubic(progressBetween(frame, chipStart, Math.round(fps * 0.4)));
            return (
              <div key={chip} style={{
                padding: `${Math.round(s * 0.013)}px ${Math.round(s * 0.026)}px`,
                borderRadius: 999,
                background: 'rgba(15,28,46,0.88)',
                border: `1.5px solid ${accent}66`,
                color: '#e2e8f0',
                fontSize: Math.round(s * 0.024),
                fontWeight: 760,
                opacity: p,
                transform: `translateY(${((1 - p) * 16).toFixed(1)}px)`,
              }}>
                ✓ {chip}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
