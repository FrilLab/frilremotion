# Video Project Contract — Schema Version 1

`VideoProject` is the single versioned data contract shared by validation, local media preparation, caption alignment, CLI rendering, and AI generation workflows.

- Runtime types & validator: `src/pipeline/project.ts` (`validateProject`, `ProjectValidationError`)
- Machine-readable JSON Schema (Draft 2020-12): [`schemas/video-project.v1.schema.json`](../schemas/video-project.v1.schema.json) (printable via `npm run video:schema`)

## Top-Level Fields

| Field | Required | Description |
| --- | --- | --- |
| `schemaVersion` | yes | Must be `1`. Unsupported versions fail fast with validation error (exit code 2). |
| `projectId` | yes | 1–80 chars matching `^[a-zA-Z0-9._-]+$`. Used for deterministic output naming and seeds. |
| `title` | yes | Non-empty project title displayed in the header bar. |
| `language` | yes | BCP 47 tag (e.g., `ko-KR`, `en`). |
| `output` | yes | `{ width, height, fps }`: dimensions `320..4096` (max `8,294,400` px total), integer `fps` `1..60`. |
| `scenes` | yes | 1–200 ordered scenes with unique IDs. |
| `theme` | no | `background`, `foreground`, `accent`, `secondaryAccent`, `fontFamily`, or local `font` (`woff`/`woff2`/`ttf`/`otf` + required `license`). |
| `assets` | no | Named local asset map (`asset:<id>`) with optional provenance and `soundBinding`. |
| `assetManifests` | no | Relative paths to local FrilAssets-compatible manifest JSON files (`manifest:<id>`). |
| `captions` | no | Explicit chronological captions `{ text, startSeconds, endSeconds, sceneId? }`. |
| `captionsConfig` | no | `{ enabled, position, maxCharsPerLine, fontSizeScale, backgroundColor, textColor, safeMarginRatio }`. |
| `audio` | no | Track mixing controls (`narrationVolume`, `backgroundVolume`, `sfxVolume`, mute flags, `sfxEnabled`, `masterGain`, `clipGuard`). |
| `music` | no | Background music file, `gain`, `duckGain`, attack/release/fade seconds, `startOffsetSeconds`, `endTrimSeconds`, `loop`, `muted`, required `license`. |
| `metadata` | no | `{ description, author, tags, createdAt, aspectRatio, custom }`. |
| `sources`, `attribution` | no | Project-level citation URLs (metadata only; never fetched) and attribution strings. |

## Scene Layouts

Supported `layout` values:
- Core text/narrative: `title`, `headline`, `text`, `plain`, `highlight`, `card`, `warning`, `code`, `comparison`, `quote`, `outro`
- Media: `image`, `image-with-text`
- Data visualization: `chart` (requires `chart` payload with `kind: 'bar' | 'line' | 'counter' | 'comparison'`)
- Illustrated, opt-in (each requires a `visual` payload whose `kind` matches the layout): `notification-spotlight`, `step-flow`, `trigger-sequence`, `route-comparison`, `shield-summary`. All wording comes from the project, colours follow the theme, and `visual.colors` (`danger`, `safe`) changes the status colours per scene. Projects that do not use these layouts are unaffected.

Optional per-scene attachments:
- `character`: Custom local image/SVG asset or `{ "builtin": "vector-presenter", "pose": "...", "expression": "..." }`.
- `transition`: `{ "type": "cut" | "fade" | "slide-left" | "slide-up", "durationSeconds": 0.35 }`.
- `motion`: `{ "preset": "...", "durationSeconds": 0.8, "delaySeconds": 0, "easing": "power3.out", "direction": "up", "intensity": 1, "distance": 56 }`.
- `sounds`: Explicit scene-relative audio clips with `offsetSeconds`, `gain`, `enabled`, `fadeInSeconds`, `fadeOutSeconds`, `startOffsetSeconds`, `endTrimSeconds`.
- `soundTriggers`: Semantic Asset Sound Binding triggers (`assetId` or inline `binding`, `cue`, `atSeconds` or `atFrame`, `playbackRate`, `repeat`, `volume`, `overrideAudio`, `enabled`).

## Path & Timing Rules

- All file references must be relative local paths (or `asset:<id>` / `manifest:<id>`). Absolute paths, URLs, `..` traversal segments, and symbolic links are rejected.
- Positive durations round **up** via `ceil(seconds * fps - 1e-9)` so audio is never clipped by a partial frame.
- Scene duration is `max(narrationDurationFrames, holdDurationFrames)`.

## Schema Versioning Policy

- Backward-compatible additions (new optional fields, new scene layouts, new motion presets) remain in `schemaVersion: 1`.
- Breaking structural or semantic changes MUST increment `schemaVersion` and provide an explicit migration function that preserves timing, assets, and license metadata without silently mutating user files.
