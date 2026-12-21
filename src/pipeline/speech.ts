import {createHash, randomUUID} from 'node:crypto';
import {mkdir, open, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export type SpeechRequest = {
  text: string;
  language: string;
  voice?: string;
  rate?: number;
  providerOptions?: Record<string, string | number | boolean>;
};

export type SpeechResult = {
  audio: Uint8Array;
  extension: 'mp3' | 'wav';
  durationSeconds?: number;
};

/**
 * Implement this interface outside rendering. Providers must return local audio bytes;
 * React components and render workers never call the provider.
 */
export interface SpeechProvider {
  readonly id: string;
  readonly billable: boolean;
  readonly termsUrl: string;
  synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult>;
}

export type CachedSpeech = SpeechResult & {path: string; cacheKey: string; cacheHit: boolean};

const canonicalRequest = (provider: SpeechProvider, request: SpeechRequest): string => JSON.stringify({
  provider: provider.id,
  text: request.text,
  language: request.language,
  voice: request.voice ?? '',
  rate: request.rate ?? 1,
  providerOptions: request.providerOptions ?? {},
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

/** Generate once and atomically cache the result, keyed by text and every synthesis setting. */
export const synthesizeCached = async (
  provider: SpeechProvider,
  request: SpeechRequest,
  options: {cacheDirectory: string; maxCharacters?: number; signal?: AbortSignal},
): Promise<CachedSpeech> => {
  if (!request.text.trim()) throw new Error('TTS text must not be empty');
  if (!request.language.trim()) throw new Error('TTS language must not be empty');
  if (provider.billable && options.maxCharacters === undefined) {
    throw new Error(`Provider ${provider.id} is billable and requires an explicit maxCharacters budget`);
  }
  if (options.maxCharacters !== undefined && (!Number.isInteger(options.maxCharacters) || options.maxCharacters < 0)) {
    throw new Error('maxCharacters must be a non-negative integer');
  }

  await mkdir(options.cacheDirectory, {recursive: true});
  const serializedRequest = canonicalRequest(provider, request);
  const cacheKey = hash(serializedRequest);
  const metadataPath = join(options.cacheDirectory, `${cacheKey}.json`);
  let metadata: {audioFile?: unknown; extension?: unknown; durationSeconds?: unknown} | undefined;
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
        cacheKey,
        cacheHit: true,
      };
    }
  }

  if (provider.billable) {
    await reserveCharacterBudget(options.cacheDirectory, provider.id, [...request.text].length, options.maxCharacters as number);
  }

  const generated = await provider.synthesize(request, options.signal);
  if (!(generated.audio instanceof Uint8Array) || generated.audio.byteLength === 0) {
    throw new Error(`TTS provider ${provider.id} returned empty audio`);
  }
  if (generated.durationSeconds !== undefined && (!Number.isFinite(generated.durationSeconds) || generated.durationSeconds <= 0)) {
    throw new Error(`TTS provider ${provider.id} returned invalid audio duration`);
  }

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
    }, null, 2)}\n`, {flag: 'wx'});
    await rename(temporaryMetadataPath, metadataPath);
  } finally {
    await rm(temporaryAudioPath, {force: true});
    await rm(temporaryMetadataPath, {force: true});
  }

  return {...generated, path: audioPath, cacheKey, cacheHit: false};
};

/** Google Cloud TTS adapter. It is never selected unless the caller names it explicitly. */
export class GoogleCloudTtsProvider implements SpeechProvider {
  readonly id = 'google-cloud-tts';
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
