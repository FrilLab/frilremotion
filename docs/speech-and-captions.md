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
| `SupertonicSpeechProvider` | `--tts-provider supertonic` | No | Free offline ONNX TTS via local Python runtime (`SUPERTONIC_PYTHON_BIN`, `SUPERTONIC_CACHE_DIR`). Code/SDK: MIT; Supertonic 3 model weights: BigScience Open RAIL-M License. |
| `MacOsSaySpeechProvider` | `--tts-provider macos-say` | No | Free offline macOS `/usr/bin/say` + FFmpeg WAV conversion. |
| `GoogleCloudTtsProvider` | `--tts-provider google-cloud` | **Yes** | Requires `GOOGLE_TTS_API_KEY` and `--max-tts-characters <N>`. API keys are redacted from errors. |
| `MockSpeechProvider` | `--tts-provider mock` | No | Synthetic sine WAV for automated tests/dry-runs. Explicitly marked `isMock: true` and logged as a warning so it is never confused with real speech. |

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
