import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import type {SceneChartData} from '../../pipeline/project';
import {evaluateCounterValue, evaluateGsapPresetAtFrame} from '../motion';
import {getResponsiveTokens, KOREAN_TEXT_STYLE} from '../tokens';

const formatNumber = (value: number, decimals = 0): string =>
  value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

/**
 * Deterministic, frame-driven data visualization component supporting
 * bar charts, line charts, numeric counters, and side-by-side comparison charts.
 */
export const DataVizScene: React.FC<{
  chart: SceneChartData;
  accent: string;
  secondaryAccent?: string;
  durationInFrames: number;
}> = ({chart, accent, secondaryAccent = '#f59e0b', durationInFrames}) => {
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const tokens = getResponsiveTokens(width, height);
  const animDuration = Math.min(Math.max(18, Math.round(fps * 1.1)), Math.max(1, durationInFrames - 4));
  const reveal = evaluateGsapPresetAtFrame('progress-reveal', frame, {fps, durationInFrames: animDuration}).progress;

  const cardStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: Math.round(tokens.base * 0.045),
    borderRadius: tokens.borderRadius,
    background: 'linear-gradient(155deg, rgba(18,28,48,0.94), rgba(9,14,28,0.95))',
    border: `1.5px solid ${accent}55`,
  };

  const renderFooter = () => (
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      marginTop: Math.round(tokens.base * 0.025),
      color: '#94a3b8',
      fontSize: Math.max(12, Math.round(tokens.labelFontSize * 0.82)),
    }}>
      <span>{chart.sourceLabel ?? (chart.demoData ? '데모 데이터 (예시용)' : '')}</span>
      {chart.demoData ? (
        <span style={{
          padding: '2px 10px',
          borderRadius: 999,
          background: 'rgba(245, 158, 11, 0.16)',
          border: '1px solid rgba(245, 158, 11, 0.55)',
          color: '#fbbf24',
          fontWeight: 700,
          letterSpacing: '0.06em',
        }}>
          DEMO DATA
        </span>
      ) : null}
    </div>
  );

  if (chart.kind === 'counter') {
    const targetValue = Number.isFinite(chart.value) ? (chart.value as number) : 0;
    const fromValue = Number.isFinite(chart.fromValue) ? (chart.fromValue as number) : 0;
    const current = evaluateCounterValue(frame, {
      from: fromValue,
      to: targetValue,
      durationInFrames: animDuration,
      fps,
    });
    return (
      <div style={cardStyle}>
        {chart.title ? (
          <div style={{color: '#cbd5e1', fontSize: tokens.bodyFontSize, fontWeight: 700, marginBottom: 12, ...KOREAN_TEXT_STYLE}}>
            {chart.title}
          </div>
        ) : null}
        <div style={{
          color: accent,
          fontSize: Math.round(tokens.titleFontSize * 1.35),
          fontWeight: 850,
          letterSpacing: '-0.03em',
          lineHeight: 1.05,
        }}>
          {chart.prefix ?? ''}{formatNumber(current, chart.decimals ?? 0)}{chart.suffix ?? (chart.unit ? ` ${chart.unit}` : '')}
        </div>
        {renderFooter()}
      </div>
    );
  }

  const items = (chart.items ?? []).filter((item) => Number.isFinite(item.value));
  if (items.length === 0) {
    return (
      <div style={cardStyle}>
        <div style={{color: '#f8fafc', fontSize: tokens.bodyFontSize}}>표시할 숫자 데이터가 없습니다.</div>
        {renderFooter()}
      </div>
    );
  }

  if (chart.kind === 'bar' || chart.kind === 'comparison') {
    const allValues = items.flatMap((i) => i.secondaryValue !== undefined ? [i.value, i.secondaryValue] : [i.value]);
    const maxVal = Math.max(1e-6, ...allValues.map((v) => Math.abs(v)));
    const barHeight = Math.max(14, Math.round(tokens.base * (chart.kind === 'comparison' ? 0.022 : 0.032)));

    return (
      <div style={cardStyle}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: Math.round(tokens.base * 0.024)}}>
          {chart.title ? (
            <div style={{color: '#f8fafc', fontSize: tokens.cardTitleFontSize * 0.72, fontWeight: 750, ...KOREAN_TEXT_STYLE}}>
              {chart.title}
            </div>
          ) : <div />}
          {chart.unit ? <div style={{color: '#94a3b8', fontSize: tokens.labelFontSize * 0.9}}>단위: {chart.unit}</div> : null}
        </div>

        {chart.kind === 'comparison' && chart.legend ? (
          <div style={{display: 'flex', gap: 18, marginBottom: 14, fontSize: tokens.labelFontSize * 0.88, color: '#cbd5e1'}}>
            <span style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
              <span style={{width: 12, height: 12, borderRadius: 3, background: accent, display: 'inline-block'}} />
              {chart.legend[0]}
            </span>
            <span style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
              <span style={{width: 12, height: 12, borderRadius: 3, background: secondaryAccent, display: 'inline-block'}} />
              {chart.legend[1]}
            </span>
          </div>
        ) : null}

        <div style={{display: 'flex', flexDirection: 'column', gap: Math.round(tokens.base * 0.022)}}>
          {items.map((item, idx) => {
            const pct1 = Math.max(0, Math.min(100, (Math.max(0, item.value) / maxVal) * 100 * reveal));
            const pct2 = item.secondaryValue !== undefined
              ? Math.max(0, Math.min(100, (Math.max(0, item.secondaryValue) / maxVal) * 100 * reveal))
              : undefined;
            return (
              <div key={`${item.label}-${idx}`}>
                <div style={{display: 'flex', justifyContent: 'space-between', color: '#e2e8f0', fontSize: tokens.bodyFontSize * 0.82, marginBottom: 6}}>
                  <span style={{fontWeight: 650, ...KOREAN_TEXT_STYLE}}>{item.label}</span>
                  <span style={{fontVariantNumeric: 'tabular-nums', color: '#cbd5e1'}}>
                    {formatNumber(item.value * reveal, chart.decimals ?? 0)}
                    {item.secondaryValue !== undefined ? ` / ${formatNumber(item.secondaryValue * reveal, chart.decimals ?? 0)}` : ''}
                    {chart.unit ? ` ${chart.unit}` : ''}
                  </span>
                </div>
                <div style={{width: '100%', height: barHeight, borderRadius: barHeight, background: 'rgba(255,255,255,0.1)', overflow: 'hidden'}}>
                  <div style={{width: `${pct1}%`, height: '100%', borderRadius: barHeight, background: item.color ?? accent}} />
                </div>
                {pct2 !== undefined ? (
                  <div style={{width: '100%', height: barHeight, borderRadius: barHeight, background: 'rgba(255,255,255,0.08)', overflow: 'hidden', marginTop: 6}}>
                    <div style={{width: `${pct2}%`, height: '100%', borderRadius: barHeight, background: secondaryAccent}} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        {renderFooter()}
      </div>
    );
  }

  // Line chart
  const svgW = tokens.profile === 'landscape' ? 760 : 640;
  const svgH = tokens.profile === 'landscape' ? 210 : 250;
  const padL = 46;
  const padR = 28;
  const padT = 20;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const vals = items.map((i) => i.value);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(minVal + 1, ...vals);

  const points = items.map((item, idx) => {
    const x = padL + (items.length === 1 ? plotW / 2 : (idx / (items.length - 1)) * plotW);
    const y = padT + plotH - ((item.value - minVal) / (maxVal - minVal)) * plotH;
    return {x, y, item};
  });
  const pathD = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  return (
    <div style={cardStyle}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8}}>
        {chart.title ? <div style={{color: '#f8fafc', fontSize: tokens.cardTitleFontSize * 0.72, fontWeight: 750}}>{chart.title}</div> : <div />}
        {chart.unit ? <div style={{color: '#94a3b8', fontSize: tokens.labelFontSize * 0.85}}>{chart.yLabel ?? ''} ({chart.unit})</div> : null}
      </div>
      <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{width: '100%', maxHeight: Math.round(tokens.height * 0.34), height: 'auto', display: 'block', overflow: 'visible'}}>
        <defs>
          <clipPath id="line-reveal-clip">
            <rect x={0} y={0} width={padL + plotW * reveal + 12} height={svgH} />
          </clipPath>
        </defs>
        {[0, 0.5, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          const v = minVal + (maxVal - minVal) * t;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="rgba(148,163,184,0.22)" strokeDasharray="4 4" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="13">{formatNumber(v, 0)}</text>
            </g>
          );
        })}
        <path d={pathD} fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" clipPath="url(#line-reveal-clip)" />
        {points.map((p, idx) => (
          <g key={`${p.item.label}-${idx}`}>
            <circle cx={p.x} cy={p.y} r="6" fill={accent} stroke="#0f172a" strokeWidth="2.5" opacity={reveal >= idx / Math.max(1, points.length - 1) ? 1 : 0} />
            <text x={p.x} y={svgH - 10} textAnchor="middle" fill="#cbd5e1" fontSize="13">{p.item.label}</text>
          </g>
        ))}
      </svg>
      {chart.xLabel ? <div style={{textAlign: 'center', color: '#94a3b8', fontSize: tokens.labelFontSize * 0.8, marginTop: 4}}>{chart.xLabel}</div> : null}
      {renderFooter()}
    </div>
  );
};
