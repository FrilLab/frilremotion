import {execFile as execFileCallback} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, open, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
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

const exists = async (path: string): Promise<boolean> => {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
};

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
    const audioPath = join(options.cacheDirectory, metadata.audioFile);
    if (await exists(audioPath)) {
      return {
        path: audioPath,
        audio: await readFile(audioPath),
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

export type SupertonicSpeechProviderOptions = {
  /** Python executable path containing the `supertonic` package (defaults to `SUPERTONIC_PYTHON_BIN` or `python3`). */
  pythonBin?: string;
  /** Local Supertonic model directory (defaults to `SUPERTONIC_CACHE_DIR`). */
  modelDir?: string;
  /** Supertonic model identifier (defaults to `SUPERTONIC_MODEL` or `supertonic-3`). */
  model?: string;
  /** Default voice style name such as `M1`..`M5` or `F1`..`F5` (defaults to `SUPERTONIC_VOICE` or `M1`). */
  defaultVoice?: string;
  /** Optional voice override taking precedence over request.voice. */
  forcedVoice?: string;
  /** Diffusion denoising steps (defaults to `SUPERTONIC_STEPS` or 10). */
  steps?: number;
  /** Default speech speed when request.rate is omitted (defaults to `SUPERTONIC_SPEED` or 1.05). */
  defaultSpeed?: number;
  /** Allow downloading model files if missing from modelDir (default false when modelDir is set). */
  autoDownload?: boolean;
  /** Path to the Python bridge script (defaults to `scripts/supertonic_tts.py`). */
  scriptPath?: string;
  /** Optional parent directory for transient bridge files (defaults to `FRILREMOTION_TEMP_DIR` or OS temp). */
  tempParentDirectory?: string;
};

const defaultSupertonicScriptPath = (): string => {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return resolve(currentDir, '../../scripts/supertonic_tts.py');
};

const parseBoundedNumber = (raw: string | undefined, fallback: number, min: number, max: number, integer = false): number => {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max || (integer && !Number.isInteger(parsed))) return fallback;
  return parsed;
};

/**
 * Local ONNX Supertonic TTS provider invoking the configured Python runtime.
 * Free, offline once model weights are cached locally, zero paid API calls.
 *
 * Licenses:
 * - Supertonic Python SDK & FrilRemotion bridge: MIT
 * - Supertonic 3 model weights: BigScience Open RAIL-M License
 */
export class SupertonicSpeechProvider implements SpeechProvider {
  readonly id = 'supertonic';
  readonly engineVersion = 'supertonic-3-local-1';
  readonly billable = false;
  readonly termsUrl = 'https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE';

  private readonly pythonBin: string;
  private readonly modelDir?: string;
  private readonly model: string;
  private readonly defaultVoice: string;
  private readonly forcedVoice?: string;
  private readonly steps: number;
  private readonly defaultSpeed: number;
  private readonly autoDownload: boolean;
  private readonly scriptPath: string;
  private readonly tempParentDirectory?: string;

  constructor(options: SupertonicSpeechProviderOptions = {}) {
    this.pythonBin = (options.pythonBin ?? process.env.SUPERTONIC_PYTHON_BIN ?? 'python3').trim();
    const rawModelDir = (options.modelDir ?? process.env.SUPERTONIC_CACHE_DIR ?? '').trim();
    this.modelDir = rawModelDir || undefined;
    this.model = (options.model ?? process.env.SUPERTONIC_MODEL ?? 'supertonic-3').trim();
    this.defaultVoice = (options.defaultVoice ?? process.env.SUPERTONIC_VOICE ?? 'M1').trim();
    this.forcedVoice = options.forcedVoice?.trim() || undefined;
    this.steps = options.steps ?? parseBoundedNumber(process.env.SUPERTONIC_STEPS, 10, 1, 50, true);
    this.defaultSpeed = options.defaultSpeed ?? parseBoundedNumber(process.env.SUPERTONIC_SPEED, 1.05, 0.5, 2.0);
    this.autoDownload = options.autoDownload ?? /^(1|true|yes)$/i.test(process.env.SUPERTONIC_AUTO_DOWNLOAD ?? '');
    this.scriptPath = resolve(options.scriptPath ?? process.env.SUPERTONIC_SCRIPT_PATH ?? defaultSupertonicScriptPath());
    this.tempParentDirectory = options.tempParentDirectory ?? (process.env.FRILREMOTION_TEMP_DIR?.trim() || undefined);
  }

  resolveVoice(request: SpeechRequest): string {
    return this.forcedVoice ?? (request.voice?.trim() || this.defaultVoice);
  }

  resolveModel(request: SpeechRequest): string {
    return request.model?.trim() || this.model;
  }

  resolveSpeed(request: SpeechRequest): number {
    return request.rate ?? this.defaultSpeed;
  }

  resolveSteps(request: SpeechRequest): number {
    const optSteps = request.providerOptions?.steps;
    if (typeof optSteps === 'number' && Number.isInteger(optSteps) && optSteps >= 1 && optSteps <= 50) {
      return optSteps;
    }
    return this.steps;
  }

  resolveCacheIdentity(request: SpeechRequest): Record<string, string | number | boolean> {
    return {
      model: this.resolveModel(request),
      resolvedVoice: this.resolveVoice(request),
      speed: Number(this.resolveSpeed(request).toFixed(3)),
      steps: this.resolveSteps(request),
    };
  }

  async synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
    if (signal?.aborted) throw new Error('TTS request cancelled');
    const voice = this.resolveVoice(request);
    const model = this.resolveModel(request);
    const speed = this.resolveSpeed(request);
    const steps = this.resolveSteps(request);

    if (this.tempParentDirectory) {
      await mkdir(this.tempParentDirectory, {recursive: true});
    }

    return withTemporaryWorkspace(async (dir) => {
      const textPath = join(dir, 'input.txt');
      const wavPath = join(dir, 'speech.wav');
      await writeFile(textPath, request.text, 'utf8');

      const args = [
        this.scriptPath,
        '--text-file', textPath,
        '--output', wavPath,
        '--lang', request.language,
        '--voice', voice,
        '--model', model,
        '--speed', String(speed),
        '--steps', String(steps),
      ];
      if (this.modelDir) args.push('--model-dir', this.modelDir);
      if (this.autoDownload) args.push('--auto-download');

      let stdout = '';
      try {
        const result = await execFile(this.pythonBin, args, {
          signal,
          maxBuffer: 4 * 1024 * 1024,
          env: {
            ...process.env,
            ...(this.modelDir ? {SUPERTONIC_CACHE_DIR: this.modelDir} : {}),
          },
        });
        stdout = result.stdout;
      } catch (error) {
        const err = error as Error & {stderr?: string};
        const detail = err.stderr?.trim() || err.message;
        throw new Error(`Supertonic local TTS failed: ${detail.slice(0, 600)}`);
      }

      const audio = await readFile(wavPath);
      let durationSeconds: number | undefined;
      const lines = stdout.trim().split('\n').filter(Boolean);
      const lastLine = lines[lines.length - 1];
      if (lastLine) {
        try {
          const parsed = JSON.parse(lastLine) as {durationSeconds?: unknown};
          if (typeof parsed.durationSeconds === 'number' && Number.isFinite(parsed.durationSeconds) && parsed.durationSeconds > 0) {
            durationSeconds = parsed.durationSeconds;
          }
        } catch {
          // Caller falls back to ffprobe duration measurement when stdout metadata is absent.
        }
      }
      return {audio, extension: 'wav', ...(durationSeconds ? {durationSeconds} : {})};
    }, this.tempParentDirectory);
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
