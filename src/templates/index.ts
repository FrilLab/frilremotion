import type {MotionPreset, ProjectMedia, ProjectScene, SceneChartData, SceneCharacter} from '../pipeline/project';

/** Reusable, content-agnostic scene templates transforming structured data into VideoProject scenes. */

export const createNewsHeadlineScene = (input: {
  id: string;
  headline: string;
  subheadline?: string;
  category?: string;
  durationSeconds?: number;
  narrationText?: string;
  narrationAudio?: string;
  media?: ProjectMedia;
  animation?: MotionPreset;
}): ProjectScene => ({
  id: input.id,
  layout: 'title',
  label: input.category ?? 'BRIEFING',
  text: input.headline,
  ...(input.subheadline ? {subtitle: input.subheadline} : {}),
  ...(input.durationSeconds !== undefined ? {durationSeconds: input.durationSeconds} : {}),
  ...(input.narrationText ? {narration: {text: input.narrationText, ...(input.narrationAudio ? {audio: input.narrationAudio} : {})}} : {}),
  ...(input.media ? {media: input.media} : {}),
  animation: input.animation ?? 'fade-up',
});

export const createExplanationScene = (input: {
  id: string;
  heading: string;
  explanation: string;
  label?: string;
  bullets?: string[];
  durationSeconds?: number;
  narrationText?: string;
  narrationAudio?: string;
  media?: ProjectMedia;
  character?: SceneCharacter;
  animation?: MotionPreset;
}): ProjectScene => ({
  id: input.id,
  layout: input.media ? 'image-with-text' : 'card',
  ...(input.label ? {label: input.label} : {}),
  text: input.heading,
  body: input.explanation,
  ...(input.bullets ? {bullets: input.bullets} : {}),
  ...(input.durationSeconds !== undefined ? {durationSeconds: input.durationSeconds} : {}),
  ...(input.narrationText ? {narration: {text: input.narrationText, ...(input.narrationAudio ? {audio: input.narrationAudio} : {})}} : {}),
  ...(input.media ? {media: input.media} : {}),
  ...(input.character ? {character: input.character} : {}),
  animation: input.animation ?? 'card-enter',
});

export const createComparisonScene = (input: {
  id: string;
  heading: string;
  left: string;
  right: string;
  leftLabel?: string;
  rightLabel?: string;
  label?: string;
  durationSeconds?: number;
  narrationText?: string;
  narrationAudio?: string;
}): ProjectScene => ({
  id: input.id,
  layout: 'comparison',
  ...(input.label ? {label: input.label} : {}),
  text: input.heading,
  left: input.left,
  right: input.right,
  ...(input.leftLabel ? {leftLabel: input.leftLabel} : {}),
  ...(input.rightLabel ? {rightLabel: input.rightLabel} : {}),
  ...(input.durationSeconds !== undefined ? {durationSeconds: input.durationSeconds} : {}),
  ...(input.narrationText ? {narration: {text: input.narrationText, ...(input.narrationAudio ? {audio: input.narrationAudio} : {})}} : {}),
  animation: 'scale-in',
});

export const createQuoteScene = (input: {
  id: string;
  quote: string;
  author?: string;
  role?: string;
  context?: string;
  durationSeconds?: number;
  narrationText?: string;
  narrationAudio?: string;
}): ProjectScene => ({
  id: input.id,
  layout: 'quote',
  text: input.quote,
  ...(input.context ? {body: input.context} : {}),
  ...(input.author ? {quoteAuthor: input.author} : {}),
  ...(input.role ? {quoteRole: input.role} : {}),
  ...(input.durationSeconds !== undefined ? {durationSeconds: input.durationSeconds} : {}),
  ...(input.narrationText ? {narration: {text: input.narrationText, ...(input.narrationAudio ? {audio: input.narrationAudio} : {})}} : {}),
  animation: 'fade-in',
});

export const createProductIntroScene = (input: {
  id: string;
  productName: string;
  tagline: string;
  features?: string[];
  label?: string;
  media?: ProjectMedia;
  durationSeconds?: number;
  narrationText?: string;
  narrationAudio?: string;
}): ProjectScene => ({
  id: input.id,
  layout: input.media ? 'image-with-text' : 'card',
  label: input.label ?? 'PRODUCT',
  text: input.productName,
  body: input.tagline,
  ...(input.features ? {bullets: input.features} : {}),
  ...(input.media ? {media: input.media} : {}),
  ...(input.durationSeconds !== undefined ? {durationSeconds: input.durationSeconds} : {}),
  ...(input.narrationText ? {narration: {text: input.narrationText, ...(input.narrationAudio ? {audio: input.narrationAudio} : {})}} : {}),
  animation: 'slide-in',
});

export const createOutroScene = (input: {
  id: string;
  heading: string;
  message?: string;
  cta?: string;
  label?: string;
  durationSeconds?: number;
  narrationText?: string;
  narrationAudio?: string;
}): ProjectScene => ({
  id: input.id,
  layout: 'outro',
  ...(input.label ? {label: input.label} : {}),
  text: input.heading,
  ...(input.message ? {body: input.message} : {}),
  ...(input.cta ? {cta: input.cta} : {}),
  ...(input.durationSeconds !== undefined ? {durationSeconds: input.durationSeconds} : {}),
  ...(input.narrationText ? {narration: {text: input.narrationText, ...(input.narrationAudio ? {audio: input.narrationAudio} : {})}} : {}),
  animation: 'fade-up',
});

export const createDataVizScene = (input: {
  id: string;
  heading: string;
  chart: SceneChartData;
  label?: string;
  durationSeconds?: number;
  narrationText?: string;
  narrationAudio?: string;
}): ProjectScene => ({
  id: input.id,
  layout: 'chart',
  ...(input.label ? {label: input.label} : {}),
  text: input.heading,
  chart: input.chart,
  ...(input.durationSeconds !== undefined ? {durationSeconds: input.durationSeconds} : {}),
  ...(input.narrationText ? {narration: {text: input.narrationText, ...(input.narrationAudio ? {audio: input.narrationAudio} : {})}} : {}),
  animation: 'card-enter',
});
