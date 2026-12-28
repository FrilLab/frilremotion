# Changelog

## Unreleased

- Extended VideoProject schema v1 with machine-readable JSON Schema (`schemas/video-project.v1.schema.json`), project `assets`, `assetManifests`, `audio` controls, `captionsConfig`, `motion` config, `transition`, `soundTriggers`, `chart`, `character`, and `metadata`.
- Added independent Timeline Core (`src/pipeline/timeline.ts`) with explicit frame-rounding policy, transitions, audio track placements, and boundary validation.
- Added `AssetResolver` (`src/pipeline/assets.ts`) with strict path-traversal and symlink defenses, manifest resolution, conflict detection, and disabled-by-default external URL policy.
- Implemented Asset Sound Binding (#32) (`src/pipeline/sound-binding.ts`) with semantic cue triggers, playback-rate scaling, repeated/overlapping cues, deterministic variation selection, and build-time SFX exclusion (`--no-sfx`).
- Expanded GSAP motion presets (`src/video/motion.ts`) to 17 frame-deterministic presets plus pure numeric evaluation for counters and charts.
- Added responsive design tokens (`src/video/tokens.ts`) for `9:16`, `16:9`, `1:1`, and `4:5`, pluggable Scene Registry (`src/video/scenes/`), reusable templates (`src/templates/`), `CharacterLayer`, and `DataVizScene`.
- Added STT providers & cache (`src/pipeline/stt.ts`), WebVTT export/import, Korean-aware caption wrapping, 3-tier caption alignment, `MacOsSaySpeechProvider`, `MockSpeechProvider`, and TTS retry/timeout/normalization.
- Extended CLI (`scripts/video.ts`) with `gif`, `thumbnail`, `schema`, `--timestamp`, `--vtt`, `--captions-json`, `--no-sfx`, resilient `batch` with `--resume` and `--report`, JSON progress logs, and cloud env configuration (`Dockerfile`).
- Added optional ecosystem adapters (`src/integrations/` for FrilAssets, FrilAdd, FrilCraft, Windmill, cloud jobs) and 4 new multi-content examples (`security-news`, `educational`, `product-introduction`, `invitation`, plus `automation`).
- Added architectural linter (`scripts/lint.mjs`), library build (`tsconfig.build.json`), expanded unit/rendering tests, and updated CI workflow.
- Added five opt-in illustrated scene layouts (`notification-spotlight`, `step-flow`, `trigger-sequence`, `route-comparison`, `shield-summary`).
- Added a local Supertonic 3 TTS provider (`--tts-provider supertonic`), a locked install script, and pronunciation rules.

<!-- Record user-facing changes and migration or security notes here. -->
