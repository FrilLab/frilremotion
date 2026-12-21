import {parseSrt, serializeSrt, type Caption} from '@remotion/captions';

export type CaptionAlignmentRequest = {
  audioPath: string;
  transcript: string;
  language: string;
};

/** Optional prep-time adapter. Implementations may call a chosen service; rendering never calls it. */
export interface CaptionAlignmentProvider {
  readonly id: string;
  readonly termsUrl: string;
  align(request: CaptionAlignmentRequest, signal?: AbortSignal): Promise<Caption[]>;
}

export const importSrt = (input: string): Caption[] => parseSrt({input}).captions;

export const exportSrt = (captions: readonly Caption[]): string => serializeSrt({lines: captions.map((caption) => [caption])});

export const assertCaptionBounds = (captions: readonly Caption[], durationMs: number): void => {
  for (const [index, caption] of captions.entries()) {
    if (!caption.text.trim()) throw new Error(`Caption ${index + 1} has no text`);
    if (caption.startMs < 0 || caption.endMs <= caption.startMs || caption.endMs > durationMs + 1) {
      throw new Error(`Caption ${index + 1} falls outside the project duration`);
    }
  }
};
