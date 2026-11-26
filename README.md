# FrilRemotion

**Build reusable motion and video components.**

FrilRemotion is an independent TypeScript source library built on React and Remotion. It provides frame-driven motion primitives, video components and, over time, reusable compositions. It is not an editor, render service, or content-production business.

## Status

Early development (0.1.0 scaffold). The included FadeIn primitive and SmokeTest composition are bootstrap examples; no public release or production integration is claimed. The npm package is private to prevent accidental publication; source distribution uses FrilAdd. Initial setup must generate and commit `package-lock.json` before enabling reproducible CI.

## Requirements and development

Node.js 22+ and npm. Keep all Remotion packages at exactly the same version. On the first checkout of this scaffold:

```sh
npm install
npm run registry:check
npm run typecheck
npm run dev
npm run render:smoke
```

Commit the generated lockfile after reviewing it. Subsequent checkouts should use `npm ci`. The `dev` command opens Remotion Studio, and the smoke render writes a two-second 1280×720 MP4 to `out/smoke.mp4`. Rendering requires a supported browser and Remotion runtime prerequisites.

## Structure

```text
src/
  index.ts              # Remotion entry point
  Root.tsx              # composition registration
  components/           # independent, reusable video components
  compositions/         # preview and reusable composition assemblies
scripts/registry.mjs    # explicit registry allowlist and hash generation
registry.json           # FrilAdd v1 source manifest
docs/architecture.md    # project boundaries and distribution contract
AGENTS.md               # contributor and coding-agent rules
```

Create `src/motion/` for reusable mathematical animation helpers and `src/transitions/` for reusable transitions only when actual implementations justify those directories.

## Source distribution

After the repository is published and the preview is verified, a pinned commit URL can be used with FrilAdd:

```sh
npx friladd registry add frilremotion https://raw.githubusercontent.com/FrilLab/frilremotion/<commit-sha>/registry.json
npx friladd add frilremotion/fade-in --dry-run
npx friladd add frilremotion/fade-in
```

Replace `<commit-sha>` with the actual published revision. These are planned consumer commands, not a claim that a remote registry exists today. FrilAdd v1 copies exact files; it does not install npm dependencies. Consumers must already have a compatible React and Remotion setup. Import the installed primitive from its declared target, `src/video/components/fade-in/FadeIn.tsx`.

```tsx
import {FadeIn} from './video/components/fade-in/FadeIn';

export const Title = () => <FadeIn durationInFrames={15}>Hello</FadeIn>;
```

Run `npm run registry:sync` after changing published files, then `npm run registry:check`. The latter is read-only. The registry only includes explicitly selected files and their license notice. Do not publish unreviewed source or third-party assets. FrilAdd v2 integration is deferred until its contract is shipped.

## Ecosystem

- [FrilAdd](https://github.com/FrilLab/friladd): independent source and asset distribution CLI, used at development time only.
- [FrilAssets](https://github.com/FrilLab/frilassets): reviewed reusable media assets.
- [FrilCraft](https://github.com/FrilLab/frilcraft): interactive web components; use compatible pieces only through explicit, render-safe adapters.
- [FrilStudio](https://github.com/FrilLab/frilstudio): independent product and potential consumer.
- People Unfold: separate content-production consumer; no channel-specific logic belongs here.

## License

FrilRemotion's original code and documentation are MIT-licensed (see LICENSE). Remotion and other dependencies retain their own licenses and terms. Review [Remotion's licensing terms](https://www.remotion.dev/license) before commercial use. External media, fonts and assets require their own rights/provenance review.
