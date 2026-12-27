import type {VideoProject} from '../pipeline/project';
import {validateProject} from '../pipeline/project';
import {createExplanationScene, createNewsHeadlineScene, createOutroScene} from '../templates';

/**
 * Automation input contract suitable for Windmill or other workflow orchestrators.
 * Transforms structured article/script JSON into a validated VideoProject without
 * embedding any channel branding, YouTube upload, or cloud storage side effects.
 */
export type ArticleAutomationInput = {
  projectId: string;
  title: string;
  category?: string;
  language?: string;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '4:5';
  fps?: number;
  headline: string;
  subheadline?: string;
  sections: Array<{
    id?: string;
    label?: string;
    heading: string;
    body: string;
    bullets?: string[];
    durationSeconds?: number;
    narrationText?: string;
    narrationAudio?: string;
  }>;
  outro?: {
    heading: string;
    message?: string;
    cta?: string;
    durationSeconds?: number;
    narrationText?: string;
    narrationAudio?: string;
  };
  sources?: Array<{title?: string; url?: string; creator?: string; license?: string}>;
  attribution?: string[];
};

const dimensionsForAspect = (aspectRatio: ArticleAutomationInput['aspectRatio']): {width: number; height: number} => {
  switch (aspectRatio) {
    case '16:9': return {width: 1920, height: 1080};
    case '1:1': return {width: 1080, height: 1080};
    case '4:5': return {width: 1080, height: 1350};
    case '9:16':
    default:
      return {width: 1080, height: 1920};
  }
};

export const articleToVideoProject = (input: ArticleAutomationInput): VideoProject => {
  const {width, height} = dimensionsForAspect(input.aspectRatio ?? '9:16');
  const fps = input.fps ?? 30;
  const scenes = [
    createNewsHeadlineScene({
      id: 'opening',
      category: input.category ?? 'BRIEFING',
      headline: input.headline,
      subheadline: input.subheadline,
      durationSeconds: 4,
    }),
    ...input.sections.map((section, idx) => createExplanationScene({
      id: section.id ?? `section-${idx + 1}`,
      label: section.label ?? `POINT ${String(idx + 1).padStart(2, '0')}`,
      heading: section.heading,
      explanation: section.body,
      bullets: section.bullets,
      durationSeconds: section.durationSeconds ?? 6,
      narrationText: section.narrationText,
      narrationAudio: section.narrationAudio,
    })),
    createOutroScene({
      id: 'outro',
      heading: input.outro?.heading ?? input.title,
      message: input.outro?.message,
      cta: input.outro?.cta,
      durationSeconds: input.outro?.durationSeconds ?? 4,
      narrationText: input.outro?.narrationText,
      narrationAudio: input.outro?.narrationAudio,
    }),
  ];

  return validateProject({
    schemaVersion: 1,
    projectId: input.projectId,
    title: input.title,
    language: input.language ?? 'ko-KR',
    output: {width, height, fps},
    scenes,
    metadata: {
      aspectRatio: input.aspectRatio ?? '9:16',
    },
    ...(input.sources ? {sources: input.sources} : {}),
    ...(input.attribution ? {attribution: input.attribution} : {}),
  });
};

export type AutomationRenderResponse = {
  ok: boolean;
  exitCode: number;
  projectId?: string;
  outputPath?: string;
  thumbnailPath?: string;
  srtPath?: string;
  vttPath?: string;
  durationSeconds?: number;
  warnings: string[];
  error?: string;
};
