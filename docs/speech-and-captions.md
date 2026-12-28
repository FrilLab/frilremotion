# Speech (TTS / STT) & Captions

## Text-to-Speech (`src/pipeline/speech.ts`)

### Provider Contract
Implement `SpeechProvider` to connect any custom TTS engine:

```ts
export interface SpeechProvider {
  readonly id: string;
  readonly engineVersion?: string;
  readonly billable: boolean;
  readonly isMock?: boolean;
  readonly termsUrl: string;
  synthesize(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult>;
}
```

### Built-in Providers
| Provider | CLI Flag | Billable | Notes |
| --- | --- | --- | --- |
| Prepared local audio | *(none)* | No | Set `narration.audio` in project JSON. Recommended for deterministic CI/local builds. |
| `MacOsSaySpeechProvider` | `--tts-provider macos-say` | No | Free offline macOS `/usr/bin/say` + FFmpeg WAV conversion. |
| `SupertonicSpeechProvider` | `--tts-provider supertonic` | No | Local Supertonic 3 (31 languages including Korean). Needs `FRILREMOTION_SUPERTONIC_PYTHON` and `SUPERTONIC_CACHE_DIR`. |
| `GoogleCloudTtsProvider` | `--tts-provider google-cloud` | **Yes** | Requires `GOOGLE_TTS_API_KEY` and `--max-tts-characters <N>`. API keys are redacted from errors. |
| `MockSpeechProvider` | `--tts-provider mock` | No | Synthetic sine WAV for automated tests/dry-runs. Explicitly marked `isMock: true` and logged as a warning so it is never confused with real speech. |

### Supertonic 3 (local)

```bash
# Reuses a working install; otherwise installs once under a lock.
TTS_ROOT=/path/to/tts/supertonic scripts/tts/install-supertonic.sh
export FRILREMOTION_SUPERTONIC_PYTHON=/path/to/tts/supertonic/venv-py312/bin/python
export SUPERTONIC_CACHE_DIR=/path/to/tts/supertonic/models/supertonic-3
npm run video:render -- project.json --tts-provider supertonic --tts-voice F5
```

- Rendering never downloads anything: a missing model or interpreter fails with the underlying reason, and cached audio is left alone.
- The model weights, Python environment and generated audio stay outside Git.
- Every video picks its own voice with `narration.voice` or `--tts-voice`; there is no default, so a missing voice is an error.
- Voice, steps, seed and the spoken text are part of the cache key.
- `pronunciations` maps written forms to spoken forms for synthesis only (`{'3D': '쓰리디'}`); captions keep the written form.
- Licenses differ: the `supertonic` package is MIT, the model weights are OpenRAIL-M with use-based restrictions. Review the model license before publishing generated speech.

### Caching, Retries & Budgets
- Cache key hashes `{ provider, engineVersion, normalizedText (NFC + collapsed spaces), language, voice, model, rate, providerOptions }`.
- Atomic write-and-rename prevents corrupted/partial cache files on provider failure.
- Billable providers require an explicit integer `maxCharacters` budget enforced via a lockfile-protected cumulative usage counter.
- `synthesizeCached` supports optional `timeoutMs`, `signal` (`AbortSignal`), and `maxRetries` for transient 429/5xx failures.

## Speech-to-Text (`src/pipeline/stt.ts`)

`SttProvider` supports audio-hash caching via `transcribeCached()`:
- `TranscriptFileSttProvider` / `parseSttTranscriptFile()`: Offline import of Whisper JSON (segment & word timestamps), SRT, or VTT transcripts.
- `LocalWhisperCliSttProvider`: Opt-in wrapper invoking local `whisper` safely via `execFile` (no shell interpolation).
- `OpenAiWhisperSttProvider`: Opt-in billable provider requiring `OPENAI_API_KEY`.

## Captions & Alignment (`src/pipeline/captions.ts`)

- **Formats**: `importSrt`, `exportSrt`, `importVtt`, `exportVtt`, and `createEditableCaptionDocument` (JSON sidecar for manual post-editing).
- **3-tier timing priority**:
  1. **Provider alignment** (`captionTimingSource: 'provider'`): Exact word/segment timestamps from a `CaptionAlignmentProvider` or `createSttAlignmentProvider(sttProvider)`.
  2. **Explicit captions** (`captionTimingSource: 'explicit'`): Timestamps supplied in `project.captions` or imported from SRT/VTT.
  3. **Fallback**: Whole-scene measured narration (`measured-scene`), or explicit heuristic chunking (`--estimate-captions`, `captionTimingSource: 'estimated'`, `estimated: true`) splitting Korean/multilingual sentences by punctuation and character weights.
- **Validation**: `assertCaptionBounds()` rejects empty cues, inverted intervals, out-of-bounds timestamps, and overlapping cues.
