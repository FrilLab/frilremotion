import {parseSrt, serializeSrt, type Caption} from '@remotion/captions';
import type {CaptionTimingSource} from './project';
import type {SttProvider} from './stt';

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

export type AlignedCaptionResult = {
  captions: Caption[];
  timingSource: CaptionTimingSource;
  estimated: boolean;
};

export type EditableCaptionDocument = {
  schemaVersion: 1;
  projectId: string;
  timingSource: CaptionTimingSource;
  estimated: boolean;
  captions: Array<{
    index: number;
    text: string;
    startSeconds: number;
    endSeconds: number;
  }>;
};

export const importSrt = (input: string): Caption[] => parseSrt({input}).captions;

export const exportSrt = (captions: readonly Caption[]): string =>
  serializeSrt({lines: captions.map((caption) => [caption])});

const formatVttTime = (ms: number): string => {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3_600_000);
  const minutes = Math.floor((safe % 3_600_000) / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  const millis = safe % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
};

const parseVttTime = (timestamp: string): number => {
  const parts = timestamp.trim().split(':');
  if (parts.length < 2 || parts.length > 3) throw new Error(`Invalid VTT timestamp: ${timestamp}`);
  const [secPart, msPart = '0'] = parts[parts.length - 1].split('.');
  const seconds = Number(secPart);
  const millis = Number(msPart.padEnd(3, '0').slice(0, 3));
  const minutes = Number(parts[parts.length - 2]);
  const hours = parts.length === 3 ? Number(parts[0]) : 0;
  if (![hours, minutes, seconds, millis].every(Number.isFinite)) {
    throw new Error(`Invalid VTT timestamp: ${timestamp}`);
  }
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
};

/** Serialize captions to WebVTT format. */
export const exportVtt = (captions: readonly Caption[]): string => {
  const blocks = captions.map((caption, index) =>
    `${index + 1}\n${formatVttTime(caption.startMs)} --> ${formatVttTime(caption.endMs)}\n${caption.text.trim()}`,
  );
  return `WEBVTT\n\n${blocks.join('\n\n')}${blocks.length > 0 ? '\n' : ''}`;
};

/** Parse a WebVTT subtitle file into Remotion Caption entries. */
export const importVtt = (input: string): Caption[] => {
  const normalized = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!normalized.startsWith('WEBVTT')) {
    throw new Error('Invalid WebVTT file: missing WEBVTT header');
  }
  const blocks = normalized.split(/\n{2,}/).slice(1);
  const captions: Caption[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    const timingLineIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingLineIndex < 0) continue;
    const [startRaw, endRaw] = lines[timingLineIndex].split('-->').map((s) => s.trim().split(/\s+/)[0]);
    const text = lines.slice(timingLineIndex + 1).join('\n').trim();
    if (!text) continue;
    captions.push({
      text,
      startMs: parseVttTime(startRaw),
      endMs: parseVttTime(endRaw),
      timestampMs: null,
      confidence: null,
    });
  }
  return captions;
};

// Treat a spaced Korean calendar date as one token when it fits the budget.
// Keep suffixes such as "일부터" attached and preserve explicit paragraph breaks.
const captionWords = (text: string, limit: number): string[] => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const first = words[i];
    const monthIndex = /^\d{4}년$/.test(first) ? i + 1 : i;
    if (/^\d{1,2}월$/.test(words[monthIndex] ?? '') && /^\d{1,2}일/.test(words[monthIndex + 1] ?? '')) {
      const date = words.slice(i, monthIndex + 2).join(' ');
      if ([...date].length <= limit) {
        tokens.push(date);
        i = monthIndex + 1;
        continue;
      }
    }
    tokens.push(first);
  }
  return tokens;
};

/**
 * Korean-aware caption line wrapper that respects word spacing and punctuation
 * so subtitles remain readable on mobile and desktop viewports.
 */
export const wrapCaptionText = (text: string, maxCharsPerLine = 22): string => {
  const clean = text.trim();
  if (!clean) return '';
  const limit = Math.max(8, maxCharsPerLine);
  return clean.split('\n').map((paragraph) => {
    const words = captionWords(paragraph, limit);
    if (words.length <= 1) return paragraph.trim();
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if ([...candidate].length <= limit || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    // Avoid a tiny orphan last line when a balanced two-line split exists.
    if (lines.length === 2 && [...lines[1]].length <= 3 && [...paragraph].length <= limit * 1.45) {
      const mid = Math.ceil(words.length / 2);
      const balanced = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
      if (balanced.every((line) => [...line].length <= limit)) return balanced.join('\n');
    }
    return lines.join('\n');
  }).join('\n');
};

/** Validate non-empty text, ordered non-inverted intervals, non-overlapping cues, and duration bounds. */
export const assertCaptionBounds = (
  captions: readonly Caption[],
  durationMs: number,
  options: {allowOverlaps?: boolean} = {},
): void => {
  let previousEndMs = -1;
  for (const [index, caption] of captions.entries()) {
    if (!caption.text.trim()) throw new Error(`Caption ${index + 1} has no text`);
    if (caption.startMs < 0 || caption.endMs <= caption.startMs || caption.endMs > durationMs + 1) {
      throw new Error(`Caption ${index + 1} falls outside the project duration`);
    }
    if (!options.allowOverlaps && caption.startMs < previousEndMs - 1) {
      throw new Error(`Caption ${index + 1} overlaps the previous caption (${caption.startMs}ms < ${previousEndMs}ms)`);
    }
    previousEndMs = caption.endMs;
  }
};

/**
 * Split Korean or multilingual narration text into readable subtitle chunks
 * using sentence punctuation and natural spacing, then distribute time proportionally.
 *
 * IMPORTANT: This is an explicit heuristic estimate (`estimated: true`), never exact alignment.
 */
export const estimateSceneCaptions = (
  text: string,
  startMs: number,
  endMs: number,
  maxCharsPerCue = 34,
): AlignedCaptionResult => {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || endMs <= startMs) {
    return {captions: [], timingSource: 'estimated', estimated: true};
  }
  // Split first on sentence-ending punctuation, keeping punctuation attached.
  const sentences = clean
    .split(/(?<=[.?!。？！])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of sentences) {
    if ([...sentence].length <= maxCharsPerCue) {
      chunks.push(sentence);
      continue;
    }
    // Split long sentences on commas or spacing into balanced segments.
    const words = captionWords(sentence, maxCharsPerCue);
    let buf = '';
    for (const word of words) {
      const next = buf ? `${buf} ${word}` : word;
      if ([...next].length > maxCharsPerCue && buf) {
        chunks.push(buf);
        buf = word;
      } else {
        buf = next;
      }
    }
    if (buf) chunks.push(buf);
  }

  const weights = chunks.map((chunk) => Math.max(1, [...chunk.replace(/\s+/g, '')].length));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const totalMs = endMs - startMs;
  let cursor = startMs;
  const captions: Caption[] = chunks.map((chunk, index) => {
    const isLast = index === chunks.length - 1;
    const sliceMs = isLast ? endMs - cursor : Math.max(100, Math.round((totalMs * weights[index]) / totalWeight));
    const cueEnd = isLast ? endMs : Math.min(endMs - (chunks.length - 1 - index) * 50, cursor + sliceMs);
    const caption: Caption = {
      text: wrapCaptionText(chunk),
      startMs: cursor,
      endMs: Math.max(cursor + 1, cueEnd),
      timestampMs: null,
      confidence: null,
    };
    cursor = caption.endMs;
    return caption;
  });

  return {captions, timingSource: 'estimated', estimated: true};
};

/** Adapt any SttProvider to the CaptionAlignmentProvider interface. */
export const createSttAlignmentProvider = (sttProvider: SttProvider): CaptionAlignmentProvider => ({
  id: `stt:${sttProvider.id}`,
  termsUrl: sttProvider.termsUrl,
  async align(request, signal) {
    const result = await sttProvider.transcribe({
      audioPath: request.audioPath,
      language: request.language,
    }, signal);
    return result.segments.map((segment) => ({
      text: wrapCaptionText(segment.text),
      startMs: segment.startMs,
      endMs: segment.endMs,
      timestampMs: null,
      confidence: segment.confidence ?? null,
    }));
  },
});

/** Export captions into a human-editable JSON sidecar preserving timing provenance. */
export const createEditableCaptionDocument = (
  projectId: string,
  captions: readonly Caption[],
  timingSource: CaptionTimingSource,
): EditableCaptionDocument => ({
  schemaVersion: 1,
  projectId,
  timingSource,
  estimated: timingSource === 'estimated',
  captions: captions.map((caption, index) => ({
    index: index + 1,
    text: caption.text,
    startSeconds: Number((caption.startMs / 1000).toFixed(3)),
    endSeconds: Number((caption.endMs / 1000).toFixed(3)),
  })),
});
