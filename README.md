# FrilRemotion

FrilRemotion is an **AI-first, frame-deterministic media production core** built with React, TypeScript, Remotion (`4.0.551`), and GSAP (`3.15.1`). Feed it a validated JSON project and produce MP4 videos, animated GIFs, PNG/JPEG thumbnails, and SRT/VTT captions locally—with zero channel lock-in and zero mandatory cloud services.

## Supported Core Features

- **Versioned Video Project Contract (v1)**: Strict TypeScript types, runtime validator (`validateProject`), and machine-readable JSON Schema ([schemas/video-project.v1.schema.json](schemas/video-project.v1.schema.json)).
- **Independent Timeline Core**: Frame-accurate scene start/end calculation, transitions (`cut`, `fade`, `slide-left`, `slide-up`) with optional transition sounds, audio track placement, caption bounds, and audio-preserving frame rounding.
- **Extensible Scene Composer & Registry**: 14 built-in layouts (`title`, `headline`, `text`, `plain`, `highlight`, `card`, `warning`, `code`, `comparison`, `image`, `image-with-text`, `quote`, `outro`, `chart`) plus `registerSceneLayout()` and content-agnostic templates.
- **Responsive Aspect Ratios**: Design tokens for `9:16`, `16:9`, `1:1`, and `4:5` with Korean-aware wrapping (`word-break: keep-all`).
- **Frame-Deterministic GSAP Motion**: 17 presets driven strictly by Remotion's frame clock via `@remotion/gsap`. Remotion `spring()` is not used.
- **Asset Resolver & Provenance**: Local relative paths, `asset:<id>`, and manifest references (`manifest:<id>`), strict path-traversal and symlink blocking, extension verification, and license/source metadata tracking.
- **Asset Sound Binding (#32) & Audio Mixing**: Semantic cue triggers, transition sounds (`transition.sound`), deterministic variation selection, per-track volume/mute/fade/trim controls, clip-guard headroom, narration-driven music ducking, and build-time SFX exclusion (`--no-sfx`).
- **TTS, STT & Captions**: `SpeechProvider` + hash-keyed atomic cache + budget/retry/timeout handling (`GoogleCloudTtsProvider` opt-in, `MacOsSaySpeechProvider` local macOS, `MockSpeechProvider` explicitly marked synthetic); `SttProvider` (`TranscriptFileSttProvider`, `LocalWhisperCliSttProvider`, opt-in `OpenAiWhisperSttProvider`); SRT/VTT import/export, 3-tier caption alignment, and editable JSON sidecars.
- **Rendering CLI & Automation**: `validate`, `render` (MP4), `still`/`thumbnail` (PNG/JPEG by frame or timestamp), `gif`, `batch` (isolated per-item JSON summary + `--resume`), `schema`, JSON progress logs, and optional ecosystem adapters (`src/integrations/`).
- **Platform Primitives**: Frame-driven `CharacterLayer` (custom asset or built-in vector presenter) and `DataVizScene` (`bar`, `line`, `counter`, `comparison`).

## Prerequisites & Installation

- Node.js `>=22` and `npm`
- Local `ffmpeg` and `ffprobe` on `PATH`

```sh
npm ci
```

## CLI Usage

```sh
# Print VideoProject v1 JSON Schema
npm run video:schema

# Validate any project JSON
npm run video:validate -- path/to/project.json

# Render MP4 + PNG thumbnail + SRT + VTT
npm run video:render -- path/to/project.json \
  --output out/video.mp4 --thumbnail out/video.png --vtt out/video.vtt --concurrency 1

# Render a PNG or JPEG thumbnail by frame or timestamp
npm run video:thumbnail -- path/to/project.json --timestamp 5 --output out/thumb.png --overwrite

# Render an animated GIF preview
npm run video:gif -- path/to/project.json \
  --start-frame 0 --end-frame 75 --fps 10 --width 480 --concurrency 1 --output out/preview.gif --overwrite

# Batch render multiple projects with isolated per-item JSON reporting
npm run video:batch -- project-a.json project-b.json --output-dir out/batch --concurrency 1 --resume --report out/batch.json
```

## Voice & TTS Connection

1. **Prepared local audio (recommended for production quality)**: Set `narration.audio` to a relative local WAV/MP3 path (from recording or an external TTS service). Measured audio duration automatically sets scene duration and caption bounds.
2. **Local macOS speech (draft/offline testing on macOS)**: Pass `--tts-provider macos-say` (optional `--tts-voice Yuna`).
3. **Google Cloud TTS (paid, explicit opt-in)**: Set `GOOGLE_TTS_API_KEY` and pass both `--tts-provider google-cloud` and `--max-tts-characters <N>`.

## Environment Variables

Copy [.env.example](.env.example) to `.env` only when configuring optional providers or runtime paths. Never commit `.env` or real API keys.

## Verification & Development

```sh
npm run lint           # Remotion version alignment, determinism rules, JSON syntax, secret patterns
npm run typecheck      # TypeScript strict check
npm run build          # Emit library declarations and JS to dist/
npm run registry:check # Verify FrilAdd v1 registry allowlist hashes
npm run test:unit      # Fast offline unit tests (no browser required)
npm test               # Full suite including browser determinism, GIF, thumbnail, batch tests
npm run render:smoke   # Minimal SmokeTest MP4 render
```

## Documentation

- [Architecture](docs/architecture.md)
- [Video Project Schema v1](docs/project-schema.md) & [JSON Schema](schemas/video-project.v1.schema.json)
- [Motion Presets, Scenes & Aspect Ratios](docs/motion-and-scenes.md)
- [Asset Resolution, Sound Binding & Audio](docs/assets-and-audio.md)
- [Speech (TTS/STT) & Captions](docs/speech-and-captions.md)
- [Automation, Integrations & Cloud Readiness](docs/automation-and-cloud.md)
- [Examples Index](examples/README.md)
- [ADR 0001: GSAP Frame Clock](docs/adr/0001-gsap-frame-clock.md)

## Licensing

- Repository code: **MIT** ([LICENSE](LICENSE)).
- `@remotion/captions` and `@remotion/gsap`: **MIT**.
- **Remotion**: Subject to the [Remotion License](https://www.remotion.dev/docs/terms).
- **GSAP**: Subject to the [GSAP Standard License](https://gsap.com/licensing).
- **FFmpeg / H.264 / AAC**: Subject to [FFmpeg legal terms](https://ffmpeg.org/legal.html).

See [Local production CLI](docs/production-cli.md) for capability discovery, ID-based edits and validation, and [Independent layers](docs/motion-and-scenes.md#independent-layers) for composition.

### Keep captions clear of moving graphics

`placeCaption` from `src/pipeline` selects the first safe rectangle for a whole
cue. Use the same layout units for all rectangles. Reserve the full area a
moving graphic can cover in its half-open frame interval. Size each candidate
for the wrapped text and padding. The renderer must handle a null result by
reflowing the design or reporting a conflict.

```ts
import {placeCaption} from './src/pipeline';

const slot = placeCaption(
  {startFrame: 30, endFrame: 90},
  {x: 30, y: 60, width: 450, height: 740},
  [{x: 30, y: 700, width: 450, height: 100}, {x: 30, y: 60, width: 450, height: 100}],
  [{x: 80, y: 680, width: 300, height: 60, startFrame: 75, endFrame: 120}],
  8,
);
// The second slot stays clear from frame 30 through 89.
```

### Reproducible 3D camera paths

Use `cameraAtFrame` from `src/video` with a composition's current frame.
Positions and look targets share world units. FOV is vertical in degrees.

```ts
const pose = cameraAtFrame([
  {frame: 0, position: [0, 2, 8], target: [0, 3, -6], fov: 62},
  {frame: 96, position: [1, 1.6, 2], target: [0, 2, -6], fov: 48},
], frame);
```

Apply the position, look at the target, set FOV and refresh the camera projection.
Each outgoing segment uses smoothstep by default. Use `easing: 'linear'` for a constant
rate or `'hold'` for a cut. Outside the path the endpoint pose holds. Keep the eye
and target distinct throughout each segment. The sampler needs no 3D dependency.

### Pin local object choices before rendering

Use the Node-only `openObjectKit` with a trusted local FrilAssets icon index.
It returns verified SVG bytes for a renderer and a frame sampler for a
previously imported motion. No source files are executed by the loader.

```ts
const kit = await openObjectKit(repositoryRoot, motionCatalog(objectMotions), collectionId);
const choices = kit.list('security');
const object = await kit.bind(seriesProfile, {
  voiceProfileId, voiceRevision, motionRevision, startFrame: 15, durationInFrames: 31,
}, {motionId: 'stamp'}, previousLock);
const pose = object.sample(24);
const trigger = object.trigger('contact', {cue: 'click', binding: soundBinding});
```

Supply profile defaults for assetId and motionId, a 0–1 intensity, voiceProfileId,
voiceRevision and motionRevision. Compute revisions from the installed motion
and resolved voice configuration in your build. Store `object.lock` on first
use and pass it on replay. Missing assets or motions, changes to pinned bytes,
versions, license or timing, and unreviewed releases fail preflight. Local
drafts require explicit `allowDrafts: true`. Trusted input is required. Only single-SVG packages are supported. A hash
comparison with a local manifest does not authenticate the publisher.
Pass returned triggers to compileSceneSoundTriggers in the same scene clock.
Use scene-relative frames throughout. A disabled sound mix remains independent.

### Selecting scene resources

Use `planSceneOptions` on the Node side to rank locally curated options by distinct
normalized substring matches. Recently used IDs get a one-point penalty. Ties
retain input order. Only matched options or an explicit selection are considered.
Inspect `blocked` for missing resources. A missing explicit selection throws.
This is deterministic keyword matching. It does not verify facts or predict clicks.

```ts
const kit = await openObjectKit(root, motionCatalog(provider), undefined, 'image');
const options = [{id: 'aisle', terms: ['rack', 'server'],
  assets: ['image/compute-aisle'], motions: ['press']}];
const plan = planSceneOptions(brief, options, kit.list(), {fps: 30, seconds: 3});
```

The default kit still indexes icons. Image mode indexes catalog IDs including
other formats. Bind each required file before rendering to verify that it is
a single SVG and passes the same integrity and license checks. Only use trusted
repositories and modules. Render candidate windows in your own composition,
saving the selected ID and returned locks for replay.

For speech-driven visual timing use `sceneBeats(scene, intervals)` from
`src/pipeline/scene-beats`. Supply ordered, non-overlapping absolute frame
ranges with an exclusive end. Inspect `beats` for clipped local offsets.
Call `sample(absoluteFrame)` inside the scene to read its speech index,
ordinal, progress and speaking flag. It returns null before the first beat
and holds the previous beat during pauses. No word alignment is inferred.
