import {execFile as execFileCallback} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, open, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {withTemporaryWorkspace} from './temp';

const execFile = promisify(execFileCallback);

export type SpeechRequest = {
  text: string;
  language: string;
  voice?: string;
  model?: string;
  rate?: number;
  providerOptions?: Record<string, string | number | boolean>;
};

export type SpeechResult = {
  audio: Uint8Array;
  extension: 'mp3' | 'wav';
  durationSeconds?: number;
  /** Explicitly true only for synthetic test fixtures; never set on real TTS providers. */
  isMock?: boolean;
};

/**
 * Implement this interface outside rendering. Providers must return local audio bytes;
 * React components and render workers never call the provider.
 */
export interface SpeechProvider {
  readonly id: string;
  readonly engineVersion?: string;
  readonly billable: boolean;
  readonly isMock?: boolean;
  readonly termsUrl: string;
  /** Optional provider-specific settings (e.g. resolved default/forced voice) included in the cache key. */
  resolveCacheIdentity?(request: SpeechRequest): Record<string, string | number | boolean>;
  synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult>;
}

export type CachedSpeech = SpeechResult & {path: string; cacheKey: string; cacheHit: boolean};

export type SynthesizeCachedOptions = {
  cacheDirectory: string;
  maxCharacters?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
};

/** Normalize narration text for stable cache keys without altering pronunciation meaning. */
export const normalizeSpeechText = (text: string): string =>
  text.normalize('NFC').replace(/\s+/g, ' ').trim();

const canonicalRequest = (provider: SpeechProvider, request: SpeechRequest): string => JSON.stringify({
  provider: provider.id,
  engineVersion: provider.engineVersion ?? '1',
  text: normalizeSpeechText(request.text),
  language: request.language.trim(),
  voice: request.voice ?? '',
  model: request.model ?? '',
  rate: request.rate ?? 1,
  providerOptions: request.providerOptions ?? {},
  ...(provider.resolveCacheIdentity ? {providerIdentity: provider.resolveCacheIdentity(request)} : {}),
});

const hash = (value: string): string => createHash('sha256').update(value).digest('hex');

const isRetryableError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  if (error.name === 'AbortError' || /cancelled|aborted|budget exceeded/i.test(error.message)) return false;
  return /\b(429|500|502|503|504)\b|ETIMEDOUT|ECONNRESET|ENOTFOUND|fetch failed/i.test(error.message);
};

const delayWithAbort = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolveDelay, rejectDelay) => {
    if (signal?.aborted) {
      rejectDelay(new Error('TTS request cancelled'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolveDelay();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      rejectDelay(new Error('TTS request cancelled'));
    };
    signal?.addEventListener('abort', onAbort, {once: true});
  });

const withTimeoutSignal = (
  parentSignal: AbortSignal | undefined,
  timeoutMs: number | undefined,
): {signal?: AbortSignal; cleanup: () => void} => {
  if (!timeoutMs && !parentSignal) return {signal: undefined, cleanup: () => {}};
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parentSignal?.reason ?? new Error('TTS request cancelled'));
  if (parentSignal?.aborted) {
    controller.abort(parentSignal.reason ?? new Error('TTS request cancelled'));
  } else {
    parentSignal?.addEventListener('abort', onParentAbort, {once: true});
  }
  const timer = timeoutMs !== undefined
    ? setTimeout(() => controller.abort(new Error(`TTS request timed out after ${timeoutMs}ms`)), timeoutMs)
    : undefined;
  return {
    signal: controller.signal,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
};

const reserveCharacterBudget = async (
  cacheDirectory: string,
  providerId: string,
  characters: number,
  maximum: number,
): Promise<void> => {
  const usageDirectory = join(cacheDirectory, 'usage');
  await mkdir(usageDirectory, {recursive: true});
  const usagePath = join(usageDirectory, `${providerId}.json`);
  const lockPath = join(usageDirectory, `${providerId}.lock`);
  let lock;
  try {
    lock = await open(lockPath, 'wx');
  } catch {
    throw new Error(`TTS usage budget is locked for ${providerId}; retry after the other preparation finishes`);
  }

  try {
    let used = 0;
    try {
      const saved = JSON.parse(await readFile(usagePath, 'utf8')) as {usedCharacters?: unknown};
      if (typeof saved.usedCharacters === 'number' && Number.isFinite(saved.usedCharacters)) used = saved.usedCharacters;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (used + characters > maximum) {
      throw new Error(`TTS character budget exceeded: ${used} used + ${characters} requested > ${maximum} allowed`);
    }
    const tempUsagePath = `${usagePath}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(tempUsagePath, `${JSON.stringify({usedCharacters: used + characters}, null, 2)}\n`, {flag: 'wx'});
    await rename(tempUsagePath, usagePath);
  } finally {
    await lock.close();
    await rm(lockPath, {force: true});
  }
};

/** Generate once and atomically cache the result, keyed by normalized text and every synthesis setting. */
export const synthesizeCached = async (
  provider: SpeechProvider,
  request: SpeechRequest,
  options: SynthesizeCachedOptions,
): Promise<CachedSpeech> => {
  const normalizedText = normalizeSpeechText(request.text);
  if (!normalizedText) throw new Error('TTS text must not be empty');
  if (!request.language.trim()) throw new Error('TTS language must not be empty');
  if (provider.billable && options.maxCharacters === undefined) {
    throw new Error(`Provider ${provider.id} is billable and requires an explicit maxCharacters budget`);
  }
  if (options.maxCharacters !== undefined && (!Number.isInteger(options.maxCharacters) || options.maxCharacters < 0)) {
    throw new Error('maxCharacters must be a non-negative integer');
  }

  await mkdir(options.cacheDirectory, {recursive: true});
  const normalizedRequest: SpeechRequest = {...request, text: normalizedText};
  const serializedRequest = canonicalRequest(provider, normalizedRequest);
  const cacheKey = hash(serializedRequest);
  const metadataPath = join(options.cacheDirectory, `${cacheKey}.json`);
  let metadata: {audioFile?: unknown; extension?: unknown; durationSeconds?: unknown; isMock?: unknown} | undefined;
  try {
    metadata = JSON.parse(await readFile(metadataPath, 'utf8')) as typeof metadata;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      await rm(metadataPath, {force: true});
    }
  }
  if (metadata && typeof metadata.audioFile === 'string' && (metadata.extension === 'mp3' || metadata.extension === 'wav')) {
    const audioPath = join(options.cacheDirectory, `${cacheKey}.${metadata.extension}`);
    const audio = metadata.audioFile === `${cacheKey}.${metadata.extension}`
      ? await readFile(audioPath).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
          return undefined;
        })
      : undefined;
    if (audio?.length) {
      return {
        path: audioPath,
        audio,
        extension: metadata.extension,
        durationSeconds: typeof metadata.durationSeconds === 'number' ? metadata.durationSeconds : undefined,
        ...(metadata.isMock === true || provider.isMock ? {isMock: true} : {}),
        cacheKey,
        cacheHit: true,
      };
    }
  }

  if (provider.billable) {
    await reserveCharacterBudget(options.cacheDirectory, provider.id, [...normalizedText].length, options.maxCharacters as number);
  }

  const maxRetries = Math.max(0, options.maxRetries ?? 0);
  const retryDelayMs = Math.max(10, options.retryDelayMs ?? 300);
  let generated: SpeechResult | undefined;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const {signal, cleanup} = withTimeoutSignal(options.signal, options.timeoutMs);
    try {
      generated = await provider.synthesize(normalizedRequest, signal);
      break;
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries && isRetryableError(error)) {
        await delayWithAbort(retryDelayMs * (attempt + 1), options.signal);
        continue;
      }
      throw error;
    } finally {
      cleanup();
    }
  }

  if (!generated) throw lastError instanceof Error ? lastError : new Error('TTS synthesis failed');
  if (!(generated.audio instanceof Uint8Array) || generated.audio.byteLength === 0) {
    throw new Error(`TTS provider ${provider.id} returned empty audio`);
  }
  if (generated.durationSeconds !== undefined && (!Number.isFinite(generated.durationSeconds) || generated.durationSeconds <= 0)) {
    throw new Error(`TTS provider ${provider.id} returned invalid audio duration`);
  }

  const isMock = generated.isMock === true || provider.isMock === true;
  const audioFile = `${cacheKey}.${generated.extension}`;
  const audioPath = join(options.cacheDirectory, audioFile);
  const temporaryAudioPath = `${audioPath}.${process.pid}.${randomUUID()}.tmp`;
  const temporaryMetadataPath = `${metadataPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryAudioPath, generated.audio, {flag: 'wx'});
    await rename(temporaryAudioPath, audioPath);
    await writeFile(temporaryMetadataPath, `${JSON.stringify({
      request: JSON.parse(serializedRequest),
      audioFile,
      extension: generated.extension,
      durationSeconds: generated.durationSeconds ?? null,
      isMock,
    }, null, 2)}\n`, {flag: 'wx'});
    await rename(temporaryMetadataPath, metadataPath);
  } finally {
    await rm(temporaryAudioPath, {force: true});
    await rm(temporaryMetadataPath, {force: true});
  }

  return {...generated, ...(isMock ? {isMock: true} : {}), path: audioPath, cacheKey, cacheHit: false};
};

/** Google Cloud TTS adapter. Never selected unless the caller names it explicitly. */
export class GoogleCloudTtsProvider implements SpeechProvider {
  readonly id = 'google-cloud-tts';
  readonly engineVersion = 'v1';
  readonly billable = true;
  readonly termsUrl = 'https://cloud.google.com/text-to-speech/terms';

  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetch = fetch) {
    if (!apiKey.trim()) throw new Error('Google Cloud TTS API key is missing');
  }

  async synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
    const endpoint = new URL('https://texttospeech.googleapis.com/v1/text:synthesize');
    endpoint.searchParams.set('key', this.apiKey);
    const response = await this.fetcher(endpoint, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        input: {text: request.text},
        voice: {languageCode: request.language, ...(request.voice ? {name: request.voice} : {})},
        audioConfig: {audioEncoding: 'MP3', speakingRate: request.rate ?? 1},
      }),
      signal,
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500).replaceAll(this.apiKey, '[redacted]');
      throw new Error(`Google Cloud TTS failed (${response.status}): ${detail}`);
    }
    const result = await response.json() as {audioContent?: unknown};
    if (typeof result.audioContent !== 'string' || result.audioContent.length === 0) {
      throw new Error('Google Cloud TTS returned no audioContent');
    }
    return {audio: Buffer.from(result.audioContent, 'base64'), extension: 'mp3'};
  }
}

/**
 * Local macOS system speech provider using `/usr/bin/say` + `ffmpeg`.
 * Free, offline, zero API key; suitable for local Korean/English draft voiceovers on macOS.
 */
export class MacOsSaySpeechProvider implements SpeechProvider {
  readonly id = 'macos-say';
  readonly engineVersion = 'macos-say-1';
  readonly billable = false;
  readonly termsUrl = 'local:macos-system-voices';

  constructor(
    private readonly defaultKoreanVoice = 'Yuna',
    private readonly defaultEnglishVoice = 'Samantha',
    private readonly forcedVoice?: string,
  ) {}

  resolveVoice(request: SpeechRequest): string {
    const isKorean = request.language.toLowerCase().startsWith('ko');
    return this.forcedVoice
      ?? (request.voice && !request.voice.includes('-')
        ? request.voice
        : isKorean ? this.defaultKoreanVoice : this.defaultEnglishVoice);
  }

  resolveCacheIdentity(request: SpeechRequest): Record<string, string | number | boolean> {
    return {resolvedVoice: this.resolveVoice(request)};
  }

  async synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
    if (process.platform !== 'darwin') {
      throw new Error('MacOsSaySpeechProvider is only available on macOS');
    }
    if (signal?.aborted) throw new Error('TTS request cancelled');
    const voice = this.resolveVoice(request);
    const rateArgs = request.rate !== undefined && Math.abs(request.rate - 1) > 0.01
      ? ['-r', String(Math.round(190 * request.rate))]
      : [];

    return withTemporaryWorkspace(async (dir) => {
      const aiffPath = join(dir, 'speech.aiff');
      const wavPath = join(dir, 'speech.wav');
      await execFile('/usr/bin/say', ['-v', voice, ...rateArgs, '-o', aiffPath, '--', request.text], {signal});
      await execFile('ffmpeg', ['-v', 'error', '-i', aiffPath, '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', '-y', wavPath], {signal});
      const audio = await readFile(wavPath);
      return {audio, extension: 'wav'};
    });
  }
}

/** Build a valid deterministic mono 16-bit PCM WAV buffer in pure JS (for tests/synthetic demos only). */
export const createDeterministicSineWav = (durationSeconds: number, frequencyHz = 440, sampleRate = 24000, amplitude = 0.2): Uint8Array => {
  const numSamples = Math.max(1, Math.round(durationSeconds * sampleRate));
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const fade = Math.min(1, i / (sampleRate * 0.01), (numSamples - i) / (sampleRate * 0.01));
    const sample = Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate) * amplitude * fade;
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return new Uint8Array(buffer);
};

/**
 * Deterministic mock TTS provider for automated testing and offline dry-runs.
 * Explicitly marked `isMock = true` so callers never present synthetic audio as real TTS output.
 */
export class MockSpeechProvider implements SpeechProvider {
  readonly id = 'mock-tts';
  readonly engineVersion = 'mock-1';
  readonly billable = false;
  readonly isMock = true;
  readonly termsUrl = 'internal:mock-test-fixture';

  async synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
    if (signal?.aborted) throw new Error('Mock TTS cancelled');
    const charCount = Math.max(1, [...normalizeSpeechText(request.text)].length);
    const rate = request.rate ?? 1;
    const durationSeconds = Math.max(0.6, Math.min(30, Number((charCount / (12 * rate)).toFixed(2))));
    return {
      audio: createDeterministicSineWav(durationSeconds, 330, 16000, 0.08),
      extension: 'wav',
      durationSeconds,
      isMock: true,
    };
  }
}
