import {resolve} from 'node:path';

/**
 * Cloud rendering execution boundary (Azure Container Apps Jobs / Cloudflare Workflows).
 * Resolves runtime settings from environment variables without provisioning cloud resources
 * or triggering paid services automatically.
 */
export type CloudRenderEnvConfig = {
  inputDir: string;
  outputDir: string;
  tempDir?: string;
  cacheDir: string;
  concurrency: number;
  maxTempMb: number;
  maxInputMb: number;
  logFormat: 'text' | 'json';
  headless: boolean;
};

const parseBoundedInt = (raw: string | undefined, fallback: number, min: number, max: number): number => {
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) return fallback;
  return value;
};

export const resolveCloudRenderEnv = (
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): CloudRenderEnvConfig => ({
  inputDir: resolve(cwd, env.FRILREMOTION_INPUT_DIR ?? '.'),
  outputDir: resolve(cwd, env.FRILREMOTION_OUTPUT_DIR ?? 'out'),
  ...(env.FRILREMOTION_TEMP_DIR ? {tempDir: resolve(cwd, env.FRILREMOTION_TEMP_DIR)} : {}),
  cacheDir: resolve(cwd, env.FRILREMOTION_CACHE_DIR ?? '.cache/frilremotion/tts'),
  concurrency: parseBoundedInt(env.FRILREMOTION_CONCURRENCY, 2, 1, 8),
  maxTempMb: parseBoundedInt(env.FRILREMOTION_MAX_TEMP_MB, 1024, 64, 16_384),
  maxInputMb: parseBoundedInt(env.FRILREMOTION_MAX_INPUT_MB, 1024, 1, 8_192),
  logFormat: env.FRILREMOTION_LOG_FORMAT === 'json' ? 'json' : 'text',
  headless: env.FRILREMOTION_HEADLESS !== 'false',
});

/** External workflow job request/status contract (e.g., Cloudflare Workflows -> ACA Job). */
export type CloudRenderJobRequest = {
  schemaVersion: 1;
  jobId: string;
  projectFile: string;
  outputFile: string;
  thumbnailFile?: string;
  gifFile?: string;
  includeSfx?: boolean;
  scale?: number;
  timeoutSeconds?: number;
};

export type CloudRenderJobStatus = {
  schemaVersion: 1;
  jobId: string;
  state: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress?: number;
  exitCode?: number;
  outputFile?: string;
  error?: string;
  updatedAt: string;
};

export const validateCloudRenderJobRequest = (value: unknown): CloudRenderJobRequest => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('CloudRenderJobRequest must be an object');
  }
  const obj = value as Record<string, unknown>;
  if (obj.schemaVersion !== 1) throw new Error('CloudRenderJobRequest.schemaVersion must be 1');
  if (typeof obj.jobId !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(obj.jobId)) {
    throw new Error('CloudRenderJobRequest.jobId is invalid');
  }
  if (typeof obj.projectFile !== 'string' || !obj.projectFile.trim()) {
    throw new Error('CloudRenderJobRequest.projectFile is required');
  }
  if (typeof obj.outputFile !== 'string' || !obj.outputFile.trim()) {
    throw new Error('CloudRenderJobRequest.outputFile is required');
  }
  return obj as unknown as CloudRenderJobRequest;
};
