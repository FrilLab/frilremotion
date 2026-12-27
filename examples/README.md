# FrilRemotion Examples

Every example below uses the exact same FrilRemotion core composition (`ProductionVideo`) and runs locally without external API keys.

| Example | Aspect Ratio | Highlights | Command |
| --- | --- | --- | --- |
| [`security-news/`](security-news/project.json) | `9:16` (1080×1920) | Korean educational security short (fictional case), captions, SVG art, Sound Binding, ambient BGM | `npm run example:render` |
| [`educational/`](educational/project.json) | `16:9` (1920×1080) | Data visualization (`bar`, `line`, `demoData` badge), built-in vector `CharacterLayer`, `quote`, `outro` | `npm run video:render -- examples/educational/project.json --output out/educational-16x9.mp4 --concurrency 2 --overwrite` |
| [`product-introduction/`](product-introduction/project.json) | `1:1` (1080×1080) | Local `AssetManifest` (`manifest:<id>`), Sound Binding with deterministic variations, `comparison`, `code` | `npm run video:render -- examples/product-introduction/project.json --output out/product-1x1.mp4 --concurrency 2 --overwrite` |
| [`invitation/`](invitation/project.json) | `4:5` (1080×1350) | Standalone invitation preview (no FrilStudio), envelope SVG + `seal`/`open` Sound Binding, `--no-sfx` parity | `npm run video:render -- examples/invitation/project.json --output out/invitation-4x5.mp4 --overwrite` |
| [`orbit/`](orbit/project.json) | `9:16` (1080×1920) | Korean lunar-orbit explainer demonstrating TTS opt-in (`--tts-provider macos-say` or `google-cloud`) | `npm run video:validate -- examples/orbit/project.json --tts-provider macos-say` |
| [`automation/`](automation/windmill-render.ts) | Configurable | Windmill-compatible article JSON -> project JSON -> validate/render pipeline | `npx tsx examples/automation/windmill-render.ts examples/automation/sample-article.json --dry-run` |

## Thumbnail, GIF & Sound-Off Examples

```sh
# PNG thumbnail at timestamp 15s
npm run video:thumbnail -- examples/security-news/project.json --timestamp 15 --output out/security-thumb.png --overwrite

# Animated GIF preview (frames 0..75 at 10fps, 480px wide)
npm run video:gif -- examples/security-news/project.json --start-frame 0 --end-frame 75 --fps 10 --width 480 --concurrency 1 --output out/security-preview.gif --overwrite

# Build-time SFX exclusion (skips copying SFX audio files; visuals remain bit-identical)
npm run video:render -- examples/invitation/project.json --no-sfx --output out/invitation-silent.mp4 --overwrite
```

## Asset Provenance

All SVG illustrations and synthesized WAV fixtures under `examples/*/assets/` are original MIT-licensed demo assets created specifically for FrilRemotion. No copyrighted third-party media is bundled.
