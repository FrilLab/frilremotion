# Agent and contributor instructions

## Scope
- Build independent reusable video components and frame-based motion helpers, not a general editor, SaaS platform, rendering service or content automation pipeline.
- No People Unfold scripts, research, narration, channel branding, credentials or business logic. No FrilStudio-specific business logic.
- Do not introduce new frameworks, monorepo tooling, backend services, or dependencies without a concrete need.

## Implementation
- Use React, TypeScript and Remotion. Keep `remotion` and `@remotion/*` packages aligned at the exact same version; commit the lockfile.
- Derive animation from `useCurrentFrame()`, `useVideoConfig()` and explicit props. Avoid wall-clock time, unseeded randomness, CSS transitions driven by time, animation timers and state/effects controlling frame progression. Avoid assumptions that frames are rendered sequentially.
- Keep components independent of Studio registration, channel content, browser interaction and remote network access during rendering. Use deterministic local assets and explicitly handle asynchronous readiness when necessary.
- Keep reusable primitives small, typed, documented, and independently composable. Expose meaningful parameters. Register a minimal preview composition for each new feature when useful.
- Keep provider source files self-contained or declare their entire dependency closure. Preserve relative imports in installed files and test in isolated consumers before publishing. Never add a runtime dependency on FrilAdd.
- Never copy proprietary media or third-party code without permission. Keep license notices and record provenance of external assets.

## Verification
- First checkout: `npm install`, review and commit `package-lock.json`. After that use `npm ci`.
- Run `npm run typecheck`, `npm run registry:check` and `npm run render:smoke` on changes to runtime or registry code. Check actual preview/render for changes to animation.
- `npm run registry:sync` is explicit; do not hide stale hashes by regenerating in the read-only check.
- Maintain the registry allowlist and include relevant license files; do not automatically publish everything under src/.
- Report commands actually executed, failures and untested paths. Do not claim a successful render or package release without evidence.
- Do not publish npm packages or merge release PRs without maintainer approval.
