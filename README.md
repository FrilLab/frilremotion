# FrilRemotion

FrilRemotion is an independent React, TypeScript, Remotion and GSAP source library for reusable video components and local short-form production. It is not an editor, hosted rendering service, news product, or channel-specific pipeline. Projects, narration, provider adapters and media remain outside the reusable composition code.

## Local production workflow

Node.js 22+ and npm are required. Rendering also needs a Remotion-compatible local browser and FFmpeg/ffprobe. The renderer runs only when a command is invoked.

The current example is a Korean-language explainer about lunar orbit. It uses original local SVG artwork, has seven structured scenes and narration text, and selects a Korean Google Cloud voice only when that provider is explicitly enabled. No narration audio or credentials are checked into this repository.

To render using a cleared prepared narration file, add audio paths to the `narration.audio` fields in [the example project](examples/orbit/project.json), then run:

```sh
npm ci
npm run video:validate -- examples/orbit/project.json
npm run video:render -- examples/orbit/project.json --output out/moon-orbit.mp4 --thumbnail out/moon-orbit.jpg --concurrency 1
```

Each referenced file is resolved relative to the project JSON. Narration duration sets the minimum scene duration, and captions are generated from narration text over the measured audio interval when explicit project captions are absent. SRT and a still image are exported next to the MP4 unless disabled.

To opt into Google Cloud TTS, set `GOOGLE_TTS_API_KEY` in the local environment, then pass both the provider and a cumulative character limit explicitly:

```sh
npm run video:render -- examples/orbit/project.json \
  --tts-provider google-cloud --max-tts-characters 600 \
  --output out/moon-orbit.mp4 --thumbnail out/moon-orbit.jpg --concurrency 1
```

Google TTS requires an enabled Google Cloud billing account. The local character budget prevents this project from exceeding the configured character count; it does not read account-wide usage or prevent charges from other clients. Generated files are cached under `.cache/frilremotion/tts`. No provider is selected automatically, and rendering itself makes no speech or asset network request. Review the [Google Cloud TTS pricing](https://cloud.google.com/text-to-speech/pricing) and [generated-audio terms](https://cloud.google.com/text-to-speech/docs/basics) before use.

Other commands:

```sh
npm run video:still -- examples/orbit/project.json --frame 120 --thumbnail out/orbit-frame.png
npm run video:batch -- examples/orbit/project.json examples/another/project.json --output-dir out/batch --concurrency 1
npm run video:render -- examples/orbit/project.json --scale 0.5 --crf 21 --max-temp-mb 512
npm test
npm run typecheck
npm run registry:check
npm run render:smoke
```

`video:batch` renders projects sequentially by default, with per-render concurrency configurable for memory-limited machines. `video:still` uses Remotion's still renderer without encoding an MP4. Existing outputs are protected unless `--overwrite` is passed. Render reports include duration, frame count when FFmpeg reports it, runtime, sampled process-tree RSS and temporary-disk peak.

## Project format

The version 1 project contract is defined in [docs/project-schema.md](docs/project-schema.md). It includes project identity, output dimensions, scenes, on-screen layouts, local narration/media/sounds, captions, themes, motion presets, source links and attribution. Unknown schema versions fail validation. Changing an episode means changing JSON and supplying local prepared audio; a channel does not need its own composition or package.

`@remotion/captions` parses and serializes SRT. Dialogue-level captions use measured narration duration; word timing is never guessed. Import an externally timed SRT with the exported `importSrt()` helper, or provide timestamped `captions` in project JSON.

The Node-side preflight and cache APIs are exported from `src/pipeline/index.ts`. Rendering components and GSAP presets are exported from `src/video/index.ts`. TTS/STT SDKs are not required by the Remotion renderer. A provider implements the small `SpeechProvider` interface and runs during preparation, before the local composition bundle is rendered.

## Motion and reusable components

`@remotion/gsap` builds paused GSAP timelines and seeks them from Remotion's current frame. The composition does not advance timelines from wall-clock time. It uses reusable headline, highlight, card, warning, code, comparison, image/video reveal with gentle camera movement, progress and timed-subtitle components. Local scene sounds are positioned by frame-converted offsets; background music can fade and duck under narration.

See [the GSAP frame-clock decision](docs/adr/0001-gsap-frame-clock.md). Do not add Remotion spring, Framer Motion, timers, external media fetches in rendered components, or a second renderer.

## Assets and licensing

Use local, deterministic assets. Project inputs may record a license and source for each font, narration, image, video and sound. Preflight warns when media provenance is missing; metadata presence is not a legal determination. The example SVG is original MIT-licensed project artwork, and its NASA URL is a factual source citation only; no NASA media is included.

The repository code is MIT licensed. `@remotion/captions` and `@remotion/gsap` are MIT licensed. GSAP's current Standard License permits commercial use subject to its restrictions, including the restriction on competing no-code visual animation builders. Remotion uses its own license; eligibility and fees depend on the user and use case. H.264/AAC patent rules may also depend on jurisdiction. Review [Remotion terms](https://www.remotion.dev/docs/terms), [GSAP's standard license](https://gsap.com/licensing), [FFmpeg licensing](https://ffmpeg.org/legal.html), and each project's asset and voice terms before commercial production or redistribution.

No font files are bundled. The example uses installed system fonts with Korean fallbacks. A project may specify a local WOFF, WOFF2, TTF or OTF and its license; font readiness is awaited before frames render.

## Registry and source distribution

FrilAdd v1 copies exact allowlisted files and does not install dependencies. The existing `fade-in` registry contract remains unchanged. The production composition, CLI and provider/cache code are not added to that allowlist until their dependency and consumer-copy contracts can be distributed safely.

Run `npm run registry:sync` only when intentionally changing an allowlisted item. Then review the generated diff and run `npm run registry:check`; the check itself never writes the registry. No npm package is published by this project.

## Development

```sh
npm ci
npm test
npm run typecheck
npm run registry:check
npm run render:smoke
npm run dev
```

The deterministic-render test uses Remotion's local headless browser. A first run may download the browser to Remotion's user cache. `npm test` renders stills and can use several hundred megabytes while the browser is active.
