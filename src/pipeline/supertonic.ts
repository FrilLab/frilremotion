import {spawn} from 'node:child_process';
import {readdir, readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import type {SpeechProvider, SpeechRequest, SpeechResult} from './speech';
import {withTemporaryWorkspace} from './temp';

/** Written form -> spoken form. Applied to synthesis input only; captions keep the written form. */
export type PronunciationRules = Readonly<Record<string, string>>;

/** Replace longest matches first so overlapping rules behave the same regardless of key order. */
export const applyPronunciationRules = (text: string, rules: PronunciationRules): string => {
  const keys = Object.keys(rules).filter(Boolean).sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  if (keys.length === 0) return text;
  const pattern = new RegExp(keys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  return text.replace(pattern, (match) => rules[match]);
};

export type SupertonicOptions = {
  /** Python interpreter of an environment with the `supertonic` package installed. */
  pythonPath: string;
  /** Directory holding the downloaded model (`onnx/`, `voice_styles/`). */
  modelDirectory: string;
  /**
   * Built-in style, `F1`..`F5` or `M1`..`M5`, for narration without its own `voice`.
   * There is no built-in or machine-wide default: every video chooses its voice.
   */
  voice?: string;
  /** Style that wins over any narration-level `voice`, for example from a CLI flag. */
  forcedVoice?: string;
  /** Denoising steps, 1-100. Higher is slower and cleaner. */
  steps?: number;
  seed?: number;
  pronunciations?: PronunciationRules;
  scriptPath?: string;
};

const VOICE_PATTERN = /^[FM][1-5]$/;

/** Inspect installed built-ins without starting Python or downloading a model. */
export async function listSupertonicVoices(modelDirectory: string): Promise<string[]> {
  const entries = await readdir(join(modelDirectory, 'voice_styles'), {withFileTypes: true});
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name.slice(0, -5))
    .filter((name) => VOICE_PATTERN.test(name))
    .sort();
}

/**
 * Local Supertonic 3 speech: offline, free, no API key.
 * Licenses differ: the `supertonic` package is MIT, the model weights are OpenRAIL-M.
 */
export class SupertonicSpeechProvider implements SpeechProvider {
  readonly id = 'supertonic';
  readonly engineVersion = 'supertonic-3';
  readonly billable = false;
  readonly termsUrl = 'https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE';
  private readonly steps: number;
  private readonly seed: number;

  constructor(private readonly options: SupertonicOptions) {
    this.steps = options.steps ?? 16;
    this.seed = options.seed ?? 0;
    if (!options.pythonPath.trim() || !options.modelDirectory.trim()) {
      throw new Error('Supertonic needs both a Python path and a model directory');
    }
    for (const voice of [options.voice, options.forcedVoice]) {
      if (voice !== undefined && !VOICE_PATTERN.test(voice)) throw new Error(`Unknown Supertonic voice: ${voice}`);
    }
    if (!Number.isInteger(this.steps) || this.steps < 1 || this.steps > 100) {
      throw new Error('Supertonic steps must be an integer from 1 to 100');
    }
    if (!Number.isInteger(this.seed) || this.seed < 0 || this.seed > 0xffffffff) {
      throw new Error('Supertonic seed must be an unsigned 32-bit integer');
    }
  }

  static fromEnvironment(
    env: NodeJS.ProcessEnv = process.env,
    overrides: Partial<SupertonicOptions> = {},
  ): SupertonicSpeechProvider {
    const pythonPath = overrides.pythonPath ?? env.FRILREMOTION_SUPERTONIC_PYTHON;
    const modelDirectory = overrides.modelDirectory ?? env.SUPERTONIC_CACHE_DIR;
    if (!pythonPath || !modelDirectory) {
      throw new Error('Set FRILREMOTION_SUPERTONIC_PYTHON and SUPERTONIC_CACHE_DIR (see scripts/tts/install-supertonic.sh)');
    }
    return new SupertonicSpeechProvider({
      ...overrides,
      pythonPath,
      modelDirectory,
    });
  }

  /** Preflight a saved series profile before staging a batch of local requests. */
  async checkVoice(request: SpeechRequest): Promise<string> {
    const voice = this.resolveVoice(request);
    if (!(await listSupertonicVoices(this.options.modelDirectory)).includes(voice)) {
      throw new Error(`Supertonic voice ${voice} is not installed`);
    }
    return voice;
  }

  private resolveVoice(request: SpeechRequest): string {
    const requested = request.voice && VOICE_PATTERN.test(request.voice) ? request.voice : undefined;
    const voice = this.options.forcedVoice ?? requested ?? this.options.voice;
    if (!voice) throw new Error('Choose a Supertonic voice (F1-F5, M1-M5) with narration.voice or --tts-voice');
    return voice;
  }

  private spokenText(request: SpeechRequest): string {
    return applyPronunciationRules(request.text, this.options.pronunciations ?? {});
  }

  resolveCacheIdentity(request: SpeechRequest): Record<string, string | number | boolean> {
    return {
      resolvedVoice: this.resolveVoice(request),
      steps: this.steps,
      seed: this.seed,
      spokenText: this.spokenText(request),
    };
  }

  async synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
    if (signal?.aborted) throw new Error('TTS request cancelled');
    const script = this.options.scriptPath ?? resolve(process.cwd(), 'scripts/tts/supertonic_synthesize.py');
    return withTemporaryWorkspace(async (dir) => {
      const output = join(dir, 'speech.wav');
      await this.run(script, JSON.stringify({
        model: this.engineVersion,
        text: this.spokenText(request),
        voice: this.resolveVoice(request),
        language: request.language.split('-')[0].toLowerCase(),
        steps: this.steps,
        seed: this.seed,
        speed: request.rate ?? 1,
        output,
      }), signal);
      return {audio: await readFile(output), extension: 'wav'};
    });
  }

  private run(script: string, input: string, signal?: AbortSignal): Promise<void> {
    return new Promise((resolveRun, rejectRun) => {
      const child = spawn(this.options.pythonPath, [script], {
        signal,
        stdio: ['pipe', 'ignore', 'pipe'],
        env: {
          ...process.env,
          SUPERTONIC_CACHE_DIR: this.options.modelDirectory,
          HF_HUB_OFFLINE: '1',
          PYTHONDONTWRITEBYTECODE: '1',
        },
      });
      let stderr = '';
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-2000); });
      child.stdin.on('error', () => {}); // the exit code below reports why the process went away
      child.on('error', (error) => rejectRun(new Error(`Could not run Supertonic: ${error.message}`)));
      child.on('close', (code) => {
        if (code === 0) resolveRun();
        else rejectRun(new Error(`Supertonic failed (exit ${code}): ${stderr.trim().split('\n').at(-1) || 'no error output'}`));
      });
      child.stdin.end(input);
    });
  }
}
