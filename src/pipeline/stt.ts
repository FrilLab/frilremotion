import {execFile as execFileCallback} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {basename, extname, join} from 'node:path';
import {promisify} from 'node:util';
import {importSrt, importVtt} from './captions';
import {withTemporaryWorkspace} from './temp';

const execFile = promisify(execFileCallback);

export type SttWord = {
  word: string;
  startMs: number;
  endMs: number;
  confidence?: number;
};

export type SttSegment = {
  text: string;
  startMs: number;
  endMs: number;
  words?: SttWord[];
  confidence?: number;
};

export type SttRequest = {
  audioPath: string;
  language: string;
  model?: string;
};

export type SttResult = {
  text: string;
  language: string;
  segments: SttSegment[];
  words?: SttWord[];
  timingQuality: 'word' | 'segment';
  providerId: string;
  isMock?: boolean;
};

export interface SttProvider {
  readonly id: string;
  readonly billable: boolean;
  readonly termsUrl: string;
  /** Include provider inputs beyond the audio, language and explicit model. */
  resolveCacheIdentity?(request: SttRequest): string | Promise<string>;
  transcribe(request: SttRequest, signal?: AbortSignal): Promise<SttResult>;
}

export type CachedSttResult = SttResult & {cacheKey: string; cacheHit: boolean};

const hashBytes = (bytes: Uint8Array, extra: string): string =>
  createHash('sha256').update(bytes).update(extra).digest('hex');

/** Cache STT results by audio content SHA-256, provider ID, language, and model. */
export const transcribeCached = async (
  provider: SttProvider,
  request: SttRequest,
  options: {cacheDirectory: string; signal?: AbortSignal},
): Promise<CachedSttResult> => {
  const audioBytes = await readFile(request.audioPath);
  const identity = await provider.resolveCacheIdentity?.(request);
  const cacheKey = hashBytes(audioBytes, JSON.stringify({
    provider: provider.id,
    identity,
    language: request.language,
    model: request.model ?? '',
  }));
  await mkdir(options.cacheDirectory, {recursive: true});
  const cachePath = join(options.cacheDirectory, `${cacheKey}.stt.json`);
  try {
    const cached = JSON.parse(await readFile(cachePath, 'utf8')) as SttResult;
    if (cached && Array.isArray(cached.segments)) {
      return {...cached, cacheKey, cacheHit: true};
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      await rm(cachePath, {force: true});
    }
  }

  const result = await provider.transcribe(request, options.signal);
  if (identity !== undefined && identity !== await provider.resolveCacheIdentity?.(request)) {
    throw new Error('Transcription inputs changed during processing. Retry with a stable transcript.');
  }
  const tmpPath = `${cachePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmpPath, `${JSON.stringify(result, null, 2)}\n`, {flag: 'wx'});
    await rename(tmpPath, cachePath);
  } finally {
    await rm(tmpPath, {force: true});
  }
  return {...result, cacheKey, cacheHit: false};
};

/**
 * Parse a Whisper-compatible JSON, SRT, or VTT transcript file into a normalized SttResult.
 * Useful when users run local Whisper or external STT tools and feed the transcript into FrilRemotion.
 */
export const parseSttTranscriptFile = async (transcriptPath: string, language = 'ko-KR'): Promise<SttResult> => {
  const raw = await readFile(transcriptPath, 'utf8');
  const ext = extname(transcriptPath).toLowerCase();
  if (ext === '.srt') {
    const captions = importSrt(raw);
    const segments: SttSegment[] = captions.map((c) => ({text: c.text.trim(), startMs: c.startMs, endMs: c.endMs}));
    return {
      text: segments.map((s) => s.text).join(' '),
      language,
      segments,
      timingQuality: 'segment',
      providerId: 'transcript-import-srt',
    };
  }
  if (ext === '.vtt') {
    const captions = importVtt(raw);
    const segments: SttSegment[] = captions.map((c) => ({text: c.text.trim(), startMs: c.startMs, endMs: c.endMs}));
    return {
      text: segments.map((s) => s.text).join(' '),
      language,
      segments,
      timingQuality: 'segment',
      providerId: 'transcript-import-vtt',
    };
  }
  const parsed = JSON.parse(raw) as {
    text?: string;
    language?: string;
    segments?: Array<{
      text?: string;
      start?: number;
      end?: number;
      startMs?: number;
      endMs?: number;
      words?: Array<{word?: string; text?: string; start?: number; end?: number; startMs?: number; endMs?: number; probability?: number}>;
    }>;
  };
  if (!parsed || !Array.isArray(parsed.segments) || parsed.segments.length === 0) {
    throw new Error(`Transcript JSON ${basename(transcriptPath)} must include a non-empty segments array`);
  }
  const allWords: SttWord[] = [];
  const segments: SttSegment[] = parsed.segments.map((seg, idx) => {
    const startMs = seg.startMs ?? Math.round((seg.start ?? 0) * 1000);
    const endMs = seg.endMs ?? Math.round((seg.end ?? 0) * 1000);
    const text = (seg.text ?? '').trim();
    if (!text || endMs <= startMs) {
      throw new Error(`Transcript segment ${idx + 1} in ${basename(transcriptPath)} has invalid text or timestamps`);
    }
    const words = seg.words?.map((w) => ({
      word: (w.word ?? w.text ?? '').trim(),
      startMs: w.startMs ?? Math.round((w.start ?? 0) * 1000),
      endMs: w.endMs ?? Math.round((w.end ?? 0) * 1000),
      ...(typeof w.probability === 'number' ? {confidence: w.probability} : {}),
    })).filter((w) => w.word.length > 0);
    if (words && words.length > 0) allWords.push(...words);
    return {text, startMs, endMs, ...(words && words.length > 0 ? {words} : {})};
  });
  return {
    text: parsed.text?.trim() || segments.map((s) => s.text).join(' '),
    language: parsed.language ?? language,
    segments,
    ...(allWords.length > 0 ? {words: allWords} : {}),
    timingQuality: allWords.length > 0 ? 'word' : 'segment',
    providerId: 'transcript-import-json',
  };
};

/** Offline STT provider backed by pre-generated Whisper JSON / SRT / VTT transcript files. */
export class TranscriptFileSttProvider implements SttProvider {
  readonly id = 'transcript-file';
  readonly billable = false;
  readonly termsUrl = 'local:user-provided-transcript';

  constructor(private readonly transcriptMap: ReadonlyMap<string, string>) {}

  private transcript(request: SttRequest) {
    const transcriptPath = this.transcriptMap.get(request.audioPath) ?? this.transcriptMap.get(basename(request.audioPath));
    if (!transcriptPath) {
      throw new Error(`No transcript file mapped for audio ${basename(request.audioPath)}`);
    }
    return transcriptPath;
  }

  async resolveCacheIdentity(request: SttRequest) {
    const path = this.transcript(request);
    return hashBytes(await readFile(path), extname(path).toLowerCase());
  }

  async transcribe(request: SttRequest): Promise<SttResult> {
    return parseSttTranscriptFile(this.transcript(request), request.language);
  }
}

/**
 * Local Whisper CLI adapter (`whisper` Python CLI).
 * Opt-in only; invokes the binary safely via `execFile` without shell interpolation.
 */
export class LocalWhisperCliSttProvider implements SttProvider {
  readonly id = 'local-whisper-cli';
  readonly billable = false;
  readonly termsUrl = 'https://github.com/openai/whisper/blob/main/LICENSE';

  constructor(private readonly binaryPath = 'whisper', private readonly defaultModel = 'base') {}

  resolveCacheIdentity(request: SttRequest) {
    return JSON.stringify([this.binaryPath, request.model ?? this.defaultModel]);
  }

  async transcribe(request: SttRequest, signal?: AbortSignal): Promise<SttResult> {
    return withTemporaryWorkspace(async (outDir) => {
      const args = [
        request.audioPath,
        '--language', request.language.split('-')[0],
        '--model', request.model ?? this.defaultModel,
        '--output_format', 'json',
        '--word_timestamps', 'True',
        '--output_dir', outDir,
      ];
      await execFile(this.binaryPath, args, {signal, maxBuffer: 16 * 1024 * 1024});
      const base = basename(request.audioPath, extname(request.audioPath));
      const result = await parseSttTranscriptFile(join(outDir, `${base}.json`), request.language);
      return {...result, providerId: this.id};
    });
  }
}

/**
 * Opt-in OpenAI Whisper API STT provider.
 * Never selected automatically; requires explicit `OPENAI_API_KEY`.
 */
export class OpenAiWhisperSttProvider implements SttProvider {
  readonly id = 'openai-whisper';
  readonly billable = true;
  readonly termsUrl = 'https://openai.com/policies/terms-of-use';

  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetch = fetch) {
    if (!apiKey.trim()) throw new Error('OPENAI_API_KEY is required for OpenAiWhisperSttProvider');
  }

  async transcribe(request: SttRequest, signal?: AbortSignal): Promise<SttResult> {
    const audioBytes = await readFile(request.audioPath);
    const form = new FormData();
    form.append('file', new Blob([audioBytes]), basename(request.audioPath));
    form.append('model', request.model ?? 'whisper-1');
    form.append('language', request.language.split('-')[0]);
    form.append('response_format', 'verbose_json');
    form.append('timestamp_granularities[]', 'segment');
    form.append('timestamp_granularities[]', 'word');

    const response = await this.fetcher('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {authorization: `Bearer ${this.apiKey}`},
      body: form,
      signal,
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400).replaceAll(this.apiKey, '[redacted]');
      throw new Error(`OpenAI Whisper STT failed (${response.status}): ${detail}`);
    }
    const payload = await response.json() as {
      text?: string;
      segments?: Array<{text: string; start: number; end: number}>;
      words?: Array<{word: string; start: number; end: number}>;
    };
    const segments: SttSegment[] = (payload.segments ?? []).map((s) => ({
      text: s.text.trim(),
      startMs: Math.round(s.start * 1000),
      endMs: Math.round(s.end * 1000),
    })).filter((s) => s.text.length > 0 && s.endMs > s.startMs);
    const words: SttWord[] | undefined = payload.words?.map((w) => ({
      word: w.word.trim(),
      startMs: Math.round(w.start * 1000),
      endMs: Math.round(w.end * 1000),
    })).filter((w) => w.word.length > 0);
    return {
      text: payload.text?.trim() ?? segments.map((s) => s.text).join(' '),
      language: request.language,
      segments,
      ...(words && words.length > 0 ? {words} : {}),
      timingQuality: words && words.length > 0 ? 'word' : 'segment',
      providerId: this.id,
    };
  }
}
