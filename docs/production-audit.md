# Production workflow audit

Baseline for this stack was main at `cb34189`. The remote had only main and no open PRs at audit time. #38 and #39 added frame primitives and the local renderer. #42 introduced the versioned production core, #43 added examples and automation boundaries, #46 integrated Supertonic and #45 added five illustrated layouts.

## Priorities observed while producing a short video

| Existing facility | Friction and decision |
| --- | --- |
| v1 JSON Schema, handwritten validator, React renderer store and scene factories | Finding layouts, required illustrated payloads and valid motion options required separate reads. Expose the built-in allowlist, schema subsets and visual field checks. Check renderer registration at bundle load. |
| 19 layouts, character layer, charts, GSAP typography, masks and camera presets | A title, moving disc and rule needed independent positioning and timing. Add optional layers and a canvas layout. Keep existing presets and frame functions. Sparse transform channels cover coordinated paths, opacity, rotation and parallax without another animation engine. |
| Timeline compiler and preparation | Hold time is a minimum. Overlaps shift narration and captions. Resolve layer references after measurement, reject invalid windows, and check explicit sound and caption intervals through the compiler. |
| Project validation, local asset resolver and audio mixing | Replacing whole JSON for each edit risked losing licensing, cue bindings and unrelated scenes. Apply narrow patches to a clone and stage assets before committing. Retain the resolver, hash-based staging, SFX exclusion, gain controls and ducking. Avoid repeated probes of staged media within one preparation. |
| TTS, Supertonic, STT, aligners and SRT/VTT | Preserve explicit provider choice, offline models and budgets. Report speech hits. Invalidate transcript imports when their source changes. Include local Whisper binary and resolved model selection. Keep provider-specific integration outside rendering. |
| CLI, batch, still, GIF, MP4 and ffprobe | One still per invocation rebuilt the bundle. Share a bundle and browser across a sheet, cache individual frames, use full timeline positions for previews and emit parseable results. Batch resume still checks for existing outputs. Use a fresh path or explicit overwrite after modifying inputs. |
| FrilAdd registry and external integrations | Keep the installable fade-in allowlist independent of scene discovery. Retain FrilCraft normalized progress, FrilAssets manifests and Windmill request contracts. Local image and video assets can carry Blender output. Future Three.js components can use a frame-driven renderer and locally staged resources. No new service or renderer dependency. |

## Local verification

Apple Silicon macOS, Node 26.15.1, FFmpeg 9.0.2, Remotion 4.0.551. Measurements are individual CLI reports with other tests running. Times include project preparation inside the render function and exclude process startup. Use these results as examples only.

- Ran `project init`, added a two-scene composition via edit operations, then changed only the intro headline, x offset, motion and minimum hold. The edited JSON was 3,143 bytes. A compact selected-field inspection was 189 bytes. The edit request was 252 bytes. The second scene stayed deeply equal while its first frame shifted from 36 to 48.
- A 20-frame hold failed on the sun layer's frame 44. The file was byte-identical after failure and dry run. One corrected apply using 60 frames succeeded and produced an exact backup. Stale revision handling also has a CLI regression test.
- Validated all six prior example projects plus the new layers project with explicit mock synthesis where needed. The mock emits a tone. Rendered the edited example separately with macOS Yuna and measured narration captions. The first preparation had two misses. Rendering had two hits.
- The Yuna MP4 took 17.16 seconds with concurrency 1. ffprobe counted 96 H.264 frames at 960×540, 24 fps, video duration 4.000 seconds and 48 kHz AAC duration 4.011 seconds. Cues covered 0–958 ms and 2500–3500 ms.
- The eight-tile Yuna storyboard used frames 0, 6, 12, 48, 54, 59, 70 and 95. The frame cache had 0/8 hits on the first run (21.63 seconds) and 8/8 on repeat (0.23 seconds). PNG files compared byte-for-byte equal. Peak temporary usage reported by the monitor was 48,594,012 and 166,543 bytes respectively. Both runs reused speech.
- After changing only the intro title, the sheet reused frames 70 and 95, rerendered all six intro and overlapping transition frames, and reused both speech tracks. An inclusive draft of global frames 48–71 yielded 24 frames of 480×270 video and AAC audio.
- Compared a separately encoded mock-audio scene preview (48–95 inclusive) with the corresponding 48 decoded full-video frames. FFmpeg SSIM was 0.999862. An initial PNG parity test found that the shared browser needed the same device scale factor as still. After correction the decoded RGB buffers for frame 42 of the unedited example matched exactly.
- Inspected Korean text, captions, the moving shapes and incoming crossfade in the sheet. Static warnings approximate text size and base boxes. They do not measure actual DOM clipping, glyph availability, contrast, unexpected blank frames, audio peaks or silence.

## Remaining boundaries

Keep frame caching opt-in. Cached stills cannot replace audio or encoded-segment verification. A future batch manifest should bind outputs to full input and encoding settings before skipping jobs. Next useful checks are browser-measured text bounds, font fallback and a waveform pass for silence and clipping. More complex grouping and nested compositions can follow production examples that need them. This run did not invoke paid providers, download Supertonic models, run Whisper inference, test physical external storage or publish packages.
