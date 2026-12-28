# Asset Resolution, Sound Binding & Audio Mixing

## Asset Resolver (`src/pipeline/assets.ts`)

Every media, font, and audio reference passes through `AssetResolver` during preflight:
- **Relative paths**: Resolved against the project JSON directory.
- **Project assets (`asset:<id>`)**: Resolved from `project.assets`.
- **Manifest assets (`manifest:<id>`)**: Resolved from local manifests declared in `project.assetManifests` (compatible with FrilAssets/FrilAdd manifests).

### Security & Provenance Checks
- Rejects `..` path traversal, absolute paths, URL schemes, and symbolic links (`lstat().isSymbolicLink()`).
- Detects duplicate asset ID conflicts across inline assets and manifests.
- Validates extensions per kind (image/SVG, audio, video, font) and probes audio/video streams with `ffprobe`.
- Preserves `license` and `source` metadata and warns when provenance is absent.
- External URLs are **disabled by default** (`DEFAULT_EXTERNAL_URL_POLICY.allowExternalUrls === false`). If explicitly enabled outside rendering via `validateExternalAssetUrl()`, only allowlisted `https://` public hosts are permitted (private/loopback SSRF ranges are blocked).

## Asset Sound Binding (Issue #32)

Assets can declare semantic sound cues in `soundBinding`:

```json
"soundBinding": {
  "schemaVersion": 1,
  "assetId": "wedding-envelope",
  "cues": {
    "open": {
      "audio": "assets/paper-open.wav",
      "offsetSeconds": 0.15,
      "gain": 0.65,
      "variations": ["assets/paper-open-alt.wav"],
      "license": "MIT"
    }
  }
}
```

Scenes trigger cues declaratively via `soundTriggers` (`atSeconds` or `atFrame`, `playbackRate`, `repeat`, `repeatIntervalSeconds`, `volume`, `overrideAudio`, `enabled`).

- **Frame-pure timing**: Cue frames are compiled during preparation using the shared `secondsToFrames` policy—never GSAP wall-clock callbacks.
- **Deterministic variations**: When `variations` are present, `selectDeterministicVariation()` hashes `projectId:sceneId:assetId:cue:triggerIndex:occurrence` with FNV-1a so re-renders pick the exact same variation.
- **Build-time vs Render-time exclusion**:
  - Passing `--no-sfx` (or setting `audio.sfxEnabled: false`) excludes SFX at **build time**: excluded audio files are never staged or copied into the render bundle's public directory, while rendered visuals remain bit-identical.
  - Setting `audio.sfxMuted: true` omits SFX playback at **render time**.

## Audio Controls & Mixing (`src/pipeline/audio.ts`)

- **Separate categories**: Narration (`narrationVolume`, `narrationMuted`), background music (`backgroundVolume`, `backgroundMuted`, `startOffsetSeconds`, `endTrimSeconds`, `fadeInSeconds`, `fadeOutSeconds`), and sound effects (`sfxVolume`, `sfxMuted`, `sfxEnabled`, per-clip fade-in/out/offset/trim).
- **Narration-driven ducking**: `musicGainAtFrame()` smoothly ramps background music down (`attackSeconds`) before speech onset, holds at `duckGain` during narration, and ramps back up (`releaseSeconds`) afterward.
- **Overlapping tracks & clip guard**: Multiple concurrent SFX/narration/music tracks sum in Remotion's FFmpeg audio mixer. `resolveEffectiveTrackGain()` applies `masterGain` and clamps/scales gain when `clipGuard: true` (default) to avoid digital clipping.
- **Spatial audio note**: Deterministic stereo panning/HRTF is intentionally not enabled in the default `<Audio>` path because headless Remotion rendering mixes clips through FFmpeg without a guaranteed WebAudio spatializer graph. Keep audio assets pre-panned in stereo when spatial placement is required.
