/**
 * Generic, content-agnostic request/response contract for non-interactive
 * automation runners (e.g., Windmill or shell orchestrators invoking the CLI).
 *
 * Editorial/article-to-project assembly belongs in the consumer application
 * or example scripts, never inside the reusable component core.
 */

export type AutomationRenderRequest = {
  projectPath: string;
  outputPath?: string;
  thumbnailPath?: string;
  vttPath?: string;
  dryRun?: boolean;
  includeSfx?: boolean;
  overwrite?: boolean;
};

export type AutomationRenderResponse = {
  ok: boolean;
  exitCode: number;
  projectId?: string;
  outputPath?: string;
  thumbnailPath?: string;
  srtPath?: string;
  vttPath?: string;
  durationSeconds?: number;
  warnings: string[];
  error?: string;
};

export const validateAutomationRenderRequest = (value: unknown): AutomationRenderRequest => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('AutomationRenderRequest must be an object');
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj.projectPath !== 'string' || !obj.projectPath.trim()) {
    throw new Error('AutomationRenderRequest.projectPath must be a non-empty string');
  }
  for (const field of ['outputPath', 'thumbnailPath', 'vttPath'] as const) {
    if (obj[field] !== undefined && (typeof obj[field] !== 'string' || !obj[field].trim())) {
      throw new Error(`AutomationRenderRequest.${field} must be a non-empty string when provided`);
    }
  }
  for (const field of ['dryRun', 'includeSfx', 'overwrite'] as const) {
    if (obj[field] !== undefined && typeof obj[field] !== 'boolean') {
      throw new Error(`AutomationRenderRequest.${field} must be a boolean when provided`);
    }
  }
  return obj as unknown as AutomationRenderRequest;
};
