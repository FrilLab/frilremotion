# Automation, Ecosystem Integrations & Cloud Readiness

## Non-Interactive CLI & Exit Codes

All CLI commands (`scripts/video.ts` / `frilremotion`) are non-interactive, print JSON reports to `stdout`, and stream progress to `stderr` (`--log-format json` emits NDJSON events).

| Exit Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Runtime, FFmpeg, or render error (or one or more failed items in `batch`) |
| `2` | CLI usage error or `ProjectValidationError` |
| `130` | Cancelled via `SIGINT` / `SIGTERM` (temp directories cleaned up) |

## Batch Rendering

`npm run video:batch -- projectA.json projectB.json --output-dir out/batch --concurrency 1 --resume --report out/batch.json`
- Runs sequentially by default (`--batch-concurrency 1`, max `4`) to bound Chromium/FFmpeg memory.
- Captures per-project status (`succeeded`, `failed`, `skipped`, `cancelled`) so one failing project never hides other results.

## Windmill Automation Example

[`examples/automation/windmill-render.ts`](../examples/automation/windmill-render.ts) demonstrates the full non-interactive pipeline:

`Article JSON -> articleToVideoProject() -> validate -> render MP4/PNG/VTT -> AutomationRenderResponse JSON`

YouTube uploading and R2/S3 object storage are intentionally excluded from FrilRemotion; outer workflows receive the local output paths and decide how/where to publish.

## Ecosystem Integrations (`src/integrations/`)

FrilRemotion runs 100% standalone without FrilAssets, FrilCraft, or FrilAdd.

| Integration | Status | Contract |
| --- | --- | --- |
| **FrilAdd** | Confirmed (`registry.json` v1) | `readFrilAddRegistry()` reads the v1 allowlist without modifying the FrilAdd contract. |
| **FrilAssets** | Proposed adapter (`src/integrations/frilassets.ts`) | `loadFrilAssetsManifest()` reads local `schemaVersion: 1` asset manifests preserving license, source, and `soundBinding`. |
| **FrilCraft** | Proposed adapter (`src/integrations/frilcraft.ts`) | `FrilCraftMotionContract` (`contractVersion: 1`) converts Remotion frames <-> normalized `[0, 1]` progress (`frameToProgress`, `progressToFrame`, `compileFrilCraftCueFrames`) and rejects incompatible contract versions clearly. |

## Cloud Rendering Readiness (`Dockerfile` & `src/integrations/cloud.ts`)

FrilRemotion exposes environment-variable configuration (`resolveCloudRenderEnv()`):
- `FRILREMOTION_INPUT_DIR`, `FRILREMOTION_OUTPUT_DIR`, `FRILREMOTION_TEMP_DIR`, `FRILREMOTION_CACHE_DIR`
- `FRILREMOTION_CONCURRENCY`, `FRILREMOTION_MAX_TEMP_MB`, `FRILREMOTION_MAX_INPUT_MB`
- `FRILREMOTION_LOG_FORMAT=json`, `FRILREMOTION_HEADLESS=true`

### Container Execution
A ready-to-build [`Dockerfile`](../Dockerfile) installs Node 22, FFmpeg, Noto CJK Korean fonts, Chromium libraries, and pre-installs Remotion's headless browser via `npx remotion browser ensure` so containers can render offline without runtime downloads. Build and run locally (no cloud resources provisioned automatically):

```sh
docker build -t frilremotion:local .
docker run --rm -v "$PWD/examples:/data/in:ro" -v "$PWD/out:/data/out" \
  frilremotion:local render /data/in/security-news/project.json --output /data/out/security-news.mp4 --concurrency 1 --overwrite
```

### Azure Container Apps Jobs & Cloudflare Workflows
- **Azure Container Apps Jobs**: Run the container image as an event-driven job with mounted input/output volumes, memory/CPU limits matching `--concurrency 1`, and `--max-temp-mb` aligned with ephemeral storage.
- **Cloudflare Workflows**: Dispatch a validated `CloudRenderJobRequest` (`validateCloudRenderJobRequest()`) to the container job runner and poll/receive `CloudRenderJobStatus` (`queued | running | succeeded | failed | cancelled`) with exit codes and output keys.
- Provisioning cloud accounts, registries, and billable compute remains an explicit operator decision.
