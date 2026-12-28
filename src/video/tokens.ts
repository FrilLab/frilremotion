export type AspectProfile = 'portrait' | 'tall' | 'square' | 'landscape';

export type ResponsiveTokens = {
  profile: AspectProfile;
  width: number;
  height: number;
  base: number;
  padX: number;
  padTop: number;
  padBottom: number;
  headerFontSize: number;
  labelFontSize: number;
  headlineFontSize: number;
  titleFontSize: number;
  cardTitleFontSize: number;
  bodyFontSize: number;
  codeFontSize: number;
  captionFontSize: number;
  captionBottom: number;
  captionSideMargin: number;
  captionMaxChars: number;
  contentMaxWidth: number;
  splitHorizontal: boolean;
  borderRadius: number;
  gap: number;
};

export const detectAspectProfile = (width: number, height: number): AspectProfile => {
  const ratio = width / Math.max(1, height);
  if (ratio <= 0.65) return 'portrait'; // 9:16
  if (ratio <= 0.88) return 'tall';     // 4:5
  if (ratio <= 1.15) return 'square';   // 1:1
  return 'landscape';                   // 16:9
};

/**
 * Compute responsive layout and typography tokens for 9:16, 4:5, 1:1, and 16:9.
 * Scales typography from `Math.min(width, height)` + aspect profile so landscape
 * and portrait frames never clip text or stretch layouts.
 */
export const getResponsiveTokens = (width: number, height: number): ResponsiveTokens => {
  const profile = detectAspectProfile(width, height);
  const base = Math.min(width, height);
  const isLandscape = profile === 'landscape';
  const isPortrait = profile === 'portrait';

  const padX = Math.round(width * (isLandscape ? 0.065 : 0.072));
  const padTop = Math.round(height * (isLandscape ? 0.055 : 0.052));
  const padBottom = Math.round(height * (isLandscape ? 0.175 : isPortrait ? 0.215 : 0.165));

  return {
    profile,
    width,
    height,
    base,
    padX,
    padTop,
    padBottom,
    headerFontSize: Math.max(12, Math.round(base * (isLandscape ? 0.022 : 0.023))),
    labelFontSize: Math.max(12, Math.round(base * (isLandscape ? 0.023 : 0.025))),
    headlineFontSize: Math.max(24, Math.round(base * (isLandscape ? 0.074 : isPortrait ? 0.088 : 0.078))),
    titleFontSize: Math.max(26, Math.round(base * (isLandscape ? 0.082 : isPortrait ? 0.095 : 0.084))),
    cardTitleFontSize: Math.max(20, Math.round(base * (isLandscape ? 0.048 : 0.052))),
    bodyFontSize: Math.max(15, Math.round(base * (isLandscape ? 0.030 : 0.033))),
    codeFontSize: Math.max(13, Math.round(base * (isLandscape ? 0.024 : 0.026))),
    captionFontSize: Math.max(15, Math.round(base * (isLandscape ? 0.030 : isPortrait ? 0.036 : 0.033))),
    captionBottom: Math.round(height * (isLandscape ? 0.032 : isPortrait ? 0.042 : 0.038)),
    captionSideMargin: Math.round(width * (isLandscape ? 0.09 : 0.065)),
    captionMaxChars: isLandscape ? 38 : isPortrait ? 22 : 26,
    contentMaxWidth: width - padX * 2,
    splitHorizontal: isLandscape,
    borderRadius: Math.round(base * 0.032),
    gap: Math.round(base * 0.03),
  };
};

/** Shared Korean-friendly typography styles preventing awkward mid-syllable breaks or overflow. */
export const KOREAN_TEXT_STYLE = {
  wordBreak: 'keep-all' as const,
  overflowWrap: 'break-word' as const,
  whiteSpace: 'pre-wrap' as const,
};
