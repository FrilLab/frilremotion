import React from 'react';
import {clamp01} from './easing';

export type VisualIconKind = 'message' | 'package' | 'browser' | 'warning' | 'lock' | 'shield' | 'app' | 'phone';

export const VisualIcon: React.FC<{
  kind: VisualIconKind;
  size?: number;
  color?: string;
}> = ({kind, size = 32, color = '#f8fafc'}) => {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (kind) {
    case 'message':
      return (
        <svg {...common}>
          <path d="M21 12a8 8 0 0 1-8 8H6l-3 2 1.2-3.6A8 8 0 1 1 21 12Z" />
          <line x1="8.5" y1="10.5" x2="15.5" y2="10.5" />
          <line x1="8.5" y1="14" x2="13" y2="14" />
        </svg>
      );
    case 'package':
      return (
        <svg {...common}>
          <path d="M12 2 20 6.5v11L12 22l-8-4.5v-11L12 2Z" />
          <path d="M12 22V11" />
          <path d="M20 6.5 12 11 4 6.5" />
          <path d="m16 4.25-8 4.5" />
        </svg>
      );
    case 'browser':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <line x1="3" y1="9" x2="21" y2="9" />
          <circle cx="6.5" cy="6.5" r="0.8" fill={color} stroke="none" />
          <circle cx="9.2" cy="6.5" r="0.8" fill={color} stroke="none" />
          <line x1="7" y1="13" x2="17" y2="13" />
          <line x1="7" y1="16.5" x2="13" y2="16.5" />
        </svg>
      );
    case 'warning':
      return (
        <svg {...common}>
          <path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          <line x1="12" y1="9.5" x2="12" y2="13.8" />
          <circle cx="12" cy="17.2" r="0.9" fill={color} stroke="none" />
        </svg>
      );
    case 'lock':
      return (
        <svg {...common}>
          <rect x="4" y="11" width="16" height="10" rx="2.5" />
          <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
          <circle cx="12" cy="16" r="1.3" fill={color} stroke="none" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 2.5 19.5 5.5v6c0 5-3.2 8.7-7.5 10-4.3-1.3-7.5-5-7.5-10v-6L12 2.5Z" />
          <path d="m8.8 12.2 2.2 2.2 4.4-4.6" />
        </svg>
      );
    case 'app':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="m8.5 12.2 2.4 2.4 4.8-5" />
        </svg>
      );
    case 'phone':
      return (
        <svg {...common}>
          <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
          <line x1="10.5" y1="5.5" x2="13.5" y2="5.5" />
          <circle cx="12" cy="18.2" r="0.9" fill={color} stroke="none" />
        </svg>
      );
  }
};

export const AnimatedCheckIcon: React.FC<{
  progress: number;
  size?: number;
  color?: string;
}> = ({progress, size = 32, color = '#34d399'}) => {
  const p = clamp01(progress);
  const circleLen = 63;
  const checkLen = 20;
  const circleProgress = clamp01(p * 1.4);
  const checkProgress = clamp01((p - 0.35) / 0.65);

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke={color}
        strokeWidth="2.2"
        strokeDasharray={circleLen}
        strokeDashoffset={circleLen * (1 - circleProgress)}
        transform="rotate(-90 12 12)"
      />
      <path
        d="M7.8 12.4 10.7 15.3 16.4 9.2"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={checkLen}
        strokeDashoffset={checkLen * (1 - checkProgress)}
      />
    </svg>
  );
};

export const AnimatedCrossIcon: React.FC<{
  progress: number;
  size?: number;
  color?: string;
}> = ({progress, size = 32, color = '#fb7185'}) => {
  const p = clamp01(progress);
  const lineLen = 14;
  const line1 = clamp01(p * 1.8);
  const line2 = clamp01((p - 0.35) / 0.65);

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke={color} strokeWidth="2.2" opacity={0.9 * p} />
      <line
        x1="8.2"
        y1="8.2"
        x2="15.8"
        y2="15.8"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={lineLen}
        strokeDashoffset={lineLen * (1 - line1)}
      />
      <line
        x1="15.8"
        y1="8.2"
        x2="8.2"
        y2="15.8"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={lineLen}
        strokeDashoffset={lineLen * (1 - line2)}
      />
    </svg>
  );
};
