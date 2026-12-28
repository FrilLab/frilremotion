# Architecture

## Responsibility Boundaries

FrilRemotion is an independent, AI-first media production core built on React, TypeScript, Remotion (`4.0.551`), and GSAP (`3.15.1`). It is intentionally **not** a visual editor, SaaS platform, hosted rendering service, or channel-specific content pipeline. Content topics, scripts, channel branding, credentials, and external publishing (YouTube, R2/S3) stay outside the core.

All network-backed preparation (optional TTS/STT) is opt-in and completes **before** bundling and rendering. Rendered React components consume only validated `PreparedProject` props and staged local assets—never remote URLs or runtime callbacks.

## Module Layout

| Area | Path | Responsibility |
| --- | --- | --- |
| Project Contract | `src/pipeline/project.ts`, `schemas/video-project.v1.schema.json` | Schema v1 types, runtime validation, path-reference safety |
| Timeline Core | `src/pipeline/timeline.ts` | Pure integer-frame timeline compiler, transitions, rounding policy, bounds |
| Asset Resolver | `src/pipeline/assets.ts` | Relative/project/manifest resolution, path-traversal & symlink defense, provenance |
| Sound Binding | `src/pipeline/sound-binding.ts` | Versioned semantic cue bindings (#32), build-time SFX exclusion, deterministic variations |
| Audio Mixing | `src/pipeline/audio.ts` | Frame-pure narration ducking, per-track fades/mute, clip-guard headroom |
| Speech (TTS/STT) | `src/pipeline/speech.ts`, `src/pipeline/stt.ts` | Provider interfaces, atomic hash caches, retry/timeout/budget guards |
| Captions | `src/pipeline/captions.ts` | SRT/VTT import/export, Korean wrapping, 3-tier alignment, editable JSON |
| Preparation & Batch | `src/pipeline/prepare.ts`, `src/pipeline/batch.ts`, `src/pipeline/temp.ts` | Asset staging, `ffprobe` inspection, isolated temp workspaces, resilient batch orchestration |
| GSAP Motion & Tokens | `src/video/motion.ts`, `src/video/tokens.ts` | 17 deterministic GSAP presets, responsive 9:16/16:9/1:1/4:5 tokens |
| Scene Composer & Registry | `src/video/scenes/store.ts`, `src/video/scenes/registry.tsx`, `src/video/ProductionVideo.tsx` | Pluggable scene layout registry, transitions, audio tracks, subtitles |
| Platform Primitives | `src/video/character/CharacterLayer.tsx`, `src/video/charts/DataVizScene.tsx`, `src/templates/index.ts` | Character layer, data visualization scenes, reusable content-to-scene templates |
| Integrations | `src/integrations/` | Optional adapters for FrilAssets, FrilAdd, FrilCraft, Windmill, and cloud jobs |
| CLI | `scripts/video.ts`, `scripts/cli.mjs` | `validate`, `render`, `still`/`thumbnail`, `gif`, `batch`, `schema` |

## Frame Determinism

Remotion owns the frame clock and composition metadata. `@remotion/gsap` builds paused, scoped GSAP timelines and seeks them directly from `useCurrentFrame()` / `fps`. `src/video/motion.ts` also exposes `evaluateGsapPresetAtFrame()` for pure numeric evaluation (counters, charts, unit tests).

Forbidden in rendered components (enforced by `npm run lint`):
- Remotion `spring()`
- Wall-clock timers (`Date.now()`, `setInterval()`)
- Unseeded randomness (`Math.random()`)
- Runtime `fetch()` network requests

See [ADR 0001](adr/0001-gsap-frame-clock.md).

## Distribution & FrilAdd Registry

The FrilAdd v1 allowlist (`registry.json`, checked by `npm run registry:check`) remains explicitly curated and unchanged for `fade-in`. Core pipeline modules are not automatically scraped into `registry.json`.
