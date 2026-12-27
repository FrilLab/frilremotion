# Motion Presets, Scenes & Responsive Aspect Ratios

## Frame-Deterministic GSAP Motion

All motion runs through GSAP (`3.15.1`) using paused timelines seeked strictly by Remotion's frame clock (`frame / fps`). Remotion's `spring()` is never used.

### Supported Presets

| Category | Presets |
| --- | --- |
| P0 Core | `fade`, `fade-in`, `fade-out`, `fade-up`, `slide-left`, `slide-in`, `slide-out`, `scale-in`, `reveal`, `none` |
| P2 Extended | `stagger`, `text-reveal`, `image-pan`, `image-zoom`, `card-enter`, `progress-reveal`, `counter` |

Common motion parameters (`scene.motion`):
- `durationSeconds`, `delaySeconds`, `easing`, `direction` (`left | right | up | down`), `intensity`, `distance`.
- Pure numeric evaluation for unit tests and charts/counters is available via `evaluateGsapPresetAtFrame()` and `evaluateCounterValue()` in `src/video/motion.ts`.

## Adding a Custom Scene Layout

Register a custom renderer with `registerSceneLayout()` without editing `ProductionVideo.tsx`:

```tsx
import {registerSceneLayout} from './src/video';

registerSceneLayout('custom-callout', ({scene, tokens, accent}) => (
  <div style={{borderLeft: `4px solid ${accent}`, paddingLeft: tokens.gap}}>
    <h2 style={{fontSize: tokens.cardTitleFontSize}}>{scene.text}</h2>
  </div>
));
```

## Responsive Aspect Ratios

`getResponsiveTokens(width, height)` classifies output dimensions into four profiles:
- `portrait` (`9:16`, e.g., `1080×1920`)
- `tall` (`4:5`, e.g., `1080×1350`)
- `square` (`1:1`, e.g., `1080×1080`)
- `landscape` (`16:9`, e.g., `1920×1080`)

Typography scales from `Math.min(width, height)` + profile (never stretching a portrait layout across 16:9). `image-with-text` switches automatically between stacked (`portrait`/`tall`/`square`) and horizontal split (`landscape`). All Korean text uses `word-break: keep-all` and `overflow-wrap: break-word` inside safe padding zones reserved above the subtitle area.

## Scene Templates

`src/templates/index.ts` exports pure data-to-scene builders:
- `createNewsHeadlineScene`
- `createExplanationScene`
- `createComparisonScene`
- `createQuoteScene`
- `createProductIntroScene`
- `createDataVizScene`
- `createOutroScene`
