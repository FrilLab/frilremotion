# Architecture

## Responsibility boundaries

FrilRemotion owns video components, motion primitives, transitions and reusable compositions. Remotion Studio is the preview environment; no custom UI or backend is needed initially. FrilAssets owns media production and licensing, FrilCraft owns web interactions, FrilAdd owns verified developer-time distribution, and products own their business/content logic.

## Source and preview separation

`src/components/` contains reusable React components. `src/compositions/` assembles previews and compositions. `src/Root.tsx` is a development-time composition catalog; reusable code must not import it or register a root. `src/index.ts` registers the root once. Future pure math helpers may live in `src/motion/`, and transitions in `src/transitions/` when needed.

Render behavior must be a deterministic function of the frame, FPS, props, and explicit asset inputs. Use frame-based motion, not live DOM event timing. Consumers decide aspect ratio, duration, branding and content. FrilCraft interactions may be reused only if they provide a render-safe, frame-controlled adapter; do not assume interactive React or Three.js scenes are automatically Remotion-compatible.

## Distribution

The source allowlist in `scripts/registry.mjs` generates the v1 manifest with SHA-256 of exact bytes. License notices travel with installed files. Provider commits should be pinned for reproducibility. The initial FadeIn item requires only React and Remotion; the smoke composition is not published as a registry item. Future cross-registry dependencies, version metadata, asset routing and large-file support will follow FrilAdd's actual released contract, not speculative fields. FrilAdd executes only in developer workflows, never inside video frames. No npm library publishing at this stage.

## Next milestones (not implemented)

1. Verify bootstrap in Studio and a real rendered clip, generate lockfile and confirm CI.
2. Add a small reviewed motion primitive and transition collection based on real consumer needs; test copied-source consumers.
3. Integrate real FrilAssets media and FrilCraft frame-controlled adapters when needed; add a real reusable composition.
4. Adopt stable FrilAdd lifecycle and dependency support after release, then validate with People Unfold and other isolated consumers.
