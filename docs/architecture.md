# Architecture

## Responsibility boundaries

FrilRemotion owns small reusable video components, motion primitives, timeline helpers and local rendering commands. Remotion provides composition metadata, media elements, browser rendering, still export and MP4 encoding. FrilAssets, FrilCraft, FrilAdd and other FrilLab products remain optional. Domain research, channel branding and episode content live in project JSON or the consumer repository.

This repository does not include an editor UI, hosted rendering, a job service, an LLM, a TTS/STT service account, or an external media provider requirement. All network-backed preparation is opt-in and happens before rendering. Frame components consume validated props and staged local assets.

## Project preparation and rendering

`src/pipeline/project.ts` contains schema version 1 and runtime validation. `src/pipeline/prepare.ts` checks local files, probes audio/video metadata with `ffprobe`, stages assets under a unique temporary public directory, compiles integer frame positions, and creates dialogue-level caption cues. Audio duration is a minimum scene length; explicit scene duration can add a hold. Timestamp conversion rounds up to frames to preserve the end of audio.

`src/pipeline/speech.ts` defines the provider contract, a hash-keyed atomic audio cache and an explicit Google Cloud TTS adapter. The adapter is selected only with `--tts-provider google-cloud`; it requires a local API key and cumulative character budget. There is no paid fallback. Prepared/manual recordings bypass TTS. A failing provider cannot create a partial cache entry.

`scripts/video.ts` bundles the existing Remotion entry and calls `selectComposition`, `renderMedia` and `renderStill`. It uses Remotion's H.264 encoding path instead of a second video encoder. Assets must be local; source URLs are not consumed by React. It stages files and temporary render output in a new, bounded directory, publishes validated outputs atomically, and removes its own temporary paths on completion, error or handled cancellation. Batch mode is serial by default to fit laptop memory.

The composition accepts `PreparedProject` props and calculates width, height, FPS and duration from the project. The registered Studio composition only supplies a small preview. Consumers can use the JSON/CLI workflow or compose the exported React primitives directly.

## Frame and motion rules

Remotion owns the frame clock and composition timeline. `@remotion/gsap` owns paused scoped GSAP timelines and seeks them from the current Remotion frame. A frame can be requested out of order. Builders use stable props and DOM/SVG targets only; no ticker-driven progression, animation timers, callbacks, random values or rendering side effects.

Ordinary frame math is used for progress, audio envelopes and timestamp conversion. This keeps audio level functions and timeline compilation pure. See [ADR 0001](adr/0001-gsap-frame-clock.md).

## Audio, captions and assets

Remotion `<Audio>` handles narration, scene sounds and music. Narration begins at its scene start and determines scene length. A frame-pure music gain function applies gain, fade-in/out and narration ducking. Scene sounds use local cue IDs and frame-converted offsets. They do not use wall-clock GSAP callbacks.

`@remotion/captions` supplies the caption type and SRT parser/serializer. The first provider-independent caption path uses dialogue-level timing measured from audio; explicit timestamps can be provided in project JSON or imported with `importSrt()`. An optional `CaptionAlignmentProvider` may return phrase or word cues during preparation. It is passed explicitly, and neither the provider nor network work is required by rendering.

The project file stores source links, attribution and license text. Preflight checks local paths, file metadata and presence of some license fields, but cannot establish rights. No remote file is loaded from a source link. System fonts are not redistributed; an optional local font must include license metadata and finishes loading before frame rendering starts.

## Distribution

The v1 registry remains an explicit allowlist of standalone copied source plus license. New pipeline and composition files depend on aligned Remotion packages and should not be added to the FrilAdd v1 catalog until their complete dependency closure can be installed by that contract. No npm package publishing is configured.

## Verification

`npm test` checks project validation, audio-driven timing, SRT round trips, cache failure/budget behavior, audio envelopes, cleanup and repeated out-of-order still frames. `npm run typecheck`, `npm run registry:check`, `npm run render:smoke` and a full 30–60 second sample render cover the remaining runtime contract. Render cost reports are measurements from the current machine, not guarantees for other laptops.
