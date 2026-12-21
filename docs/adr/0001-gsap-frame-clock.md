# ADR 0001: GSAP timelines follow the Remotion frame clock

- Status: accepted
- Date: 2026-12-21
- Issues: #15, #17

## Decision

Use GSAP as the only motion animation library, through the official `@remotion/gsap` `useGsapTimeline()` hook. Remotion remains the frame clock, composition registry and render engine.

## Context

Remotion frames may be rendered in parallel and may be visited in any order by seeking, a still export or an offline render. A normal GSAP ticker advances by wall-clock time, which is not a stable render clock. A custom animation engine or direct per-frame DOM math would duplicate animation support.

## Consequences

The hook creates paused scoped timelines and seeks from `useCurrentFrame()`. Timeline builder inputs must be deterministic props, and target elements must be DOM/SVG elements. No timeline playback, callback or unseeded random values are allowed. Numeric values that are not DOM attributes use pure frame math.

The `@remotion/gsap` package is MIT licensed and pinned exactly to the Remotion version. GSAP core is pinned to 3.15.1 and follows GSAP's current Standard License. The license permits commercial use subject to its restrictions, including limits on competing visual no-code animation builders. FrilRemotion remains a source library and does not introduce such a builder.

## Verification

`tests/render-determinism.test.ts` renders frame 42, visits other frames, then renders frame 42 again and compares the image hash. The production render path also uses Remotion's random-access frame renderer and does not manage a GSAP clock itself.
