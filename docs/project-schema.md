# Video project JSON, schema version 1

`VideoProject` is the shared input contract for validation, local media preparation, caption export and the Remotion composition. Runtime types and validation are exported from `src/pipeline/index.ts`. The CLI rejects unsupported schema versions instead of guessing how to migrate them.

## Top-level fields

| Field | Required | Meaning |
| --- | --- | --- |
| `schemaVersion` | yes | Must be `1`. |
| `projectId` | yes | Stable 1–80 character ID using letters, numbers, `.`, `_` or `-`. It is used for output names. |
| `title` | yes | Project title shown in the composition. |
| `language` | yes | BCP 47 tag such as `en`, `ko` or `ko-KR`. |
| `output` | yes | Integer `width`, `height` and `fps`. Dimensions are 320–4096 pixels per side, at most 8,294,400 pixels total; FPS is 1–60. |
| `scenes` | yes | 1–200 ordered scenes. Their order defines the timeline. |
| `theme` | no | Background, foreground, accent and optional installed font stack or local font. |
| `captions` | no | Explicit dialogue captions with `text`, `startSeconds`, `endSeconds`, and optional `sceneId`. |
| `music` | no | Local background track, gain/fades/loop, ducking and required license string. |
| `sources`, `attribution` | no | Project-level provenance and credit metadata. |

## Scene fields

Each scene has a unique `id`, a supported `layout`, and non-empty `text`. Layouts are `headline`, `highlight`, `card`, `warning`, `code`, `comparison`, `image`, or `plain`. Optional `body`, `label`, `left`, `right`, and `code` fields supply the corresponding reusable layout content.

`durationSeconds` is the minimum scene duration. A scene with no narration audio must set it. A narrated scene may omit it; its scene duration is the measured audio duration. If both are present, the longer of the audio and requested hold duration is used. Every duration is rounded up to a whole frame with `ceil(seconds × fps)`, so audio is not clipped by rounding.

`narration` contains `text` plus either a relative local `audio` file or, when explicitly requested, TTS settings such as `voice`, `language` and `rate`. A provider is never inferred from JSON. `license` and `source` record rights and provenance. Narration generation and caching happen before the Remotion bundle is rendered.

`media` contains a local `src`, `type` (`image` or `video`), required `alt` text, optional `fit`, and optional source/license. Supported formats are PNG/JPEG/AVIF/SVG/WebP for images and MP4/MOV/WebM for video. Video media is muted and looped over its scene; audio belongs in narration, music or sound references.

`sounds` is an optional array of local audio references. Each sound has a semantic `id`, `audio` path, optional scene-relative `offsetSeconds`, gain and source/license. Offsets are converted to frames at the project's FPS. Disabled or absent sounds do not create tracks.

`animation` chooses one of `fade-up`, `scale-in`, `slide-left`, `fade` or `none`. GSAP remains the only motion authoring engine.

All asset paths are local and relative to the JSON file. URLs in `sources` are metadata citations only; the renderer does not fetch them. Symlinked assets and unsupported extensions fail preflight. The CLI verifies local files and their container metadata before rendering.

## Caption timing

Explicit project captions use seconds and are rounded to frame boundaries. They must remain inside the project timeline; if a `sceneId` is present, the cue must fit that scene. When the project has no `captions` field, one dialogue-level cue is generated per prepared narration scene. Its start is the scene start frame and its end is the measured narration end frame. This does not claim word-level alignment.

`@remotion/captions` supplies SRT parse and serialize utilities. `importSrt()` and `exportSrt()` are exported from `src/pipeline/index.ts`. An optional `CaptionAlignmentProvider` can receive a prepared local audio path, transcript and language during preparation and return phrase or word cues relative to that scene. Pass it explicitly to `prepareProject`; the renderer does not call it. SRT output can therefore be reviewed or replaced with timestamps from a separately licensed/aligned transcript provider.

## License metadata

The preflight emits warnings when media, narration or sound has neither an explicit `license` nor `source.license`. It requires a license string for background music and local fonts. These checks confirm metadata is present; they cannot confirm that a license covers a particular use. Store creator, source URL and attribution requirements alongside the project where applicable.

## Versioning and migration

Schema version 1 has no migration from a prior project format. A future incompatible shape must use a new `schemaVersion` and an explicit converter that preserves source references, timing, attribution and license fields. Do not silently rewrite existing JSON or infer a provider from a text-only narration scene.
