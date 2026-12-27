/**
 * Optional FrilCraft progress-based motion adapter.
 *
 * Confirmed design goal: FrilCraft components can express deterministic motion via normalized
 * `progress` in `[0, 1]`. Because FrilCraft's upstream repository API is external to this repo,
 * this adapter defines an explicit, versioned contract (`contractVersion: 1`) and rejects
 * incompatible versions with clear diagnostics. FrilRemotion runs standalone without FrilCraft.
 */

export const FRILCRAFT_CONTRACT_VERSION = 1 as const;

export type FrilCraftMotionContract<TProps extends Record<string, unknown> = Record<string, unknown>> = {
  contractVersion: typeof FRILCRAFT_CONTRACT_VERSION;
  componentId: string;
  defaultDurationSeconds?: number;
  cues?: Record<string, number>; // cueId -> normalized progress [0..1]
  render: (input: {progress: number; props: TProps}) => unknown;
};

export class FrilCraftContractError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'FrilCraftContractError';
    this.code = code;
  }
}

/** Deterministically convert a Remotion frame to normalized progress in [0, 1]. */
export const frameToProgress = (frame: number, startFrame: number, durationInFrames: number): number => {
  if (!Number.isFinite(frame) || !Number.isFinite(startFrame) || !Number.isFinite(durationInFrames) || durationInFrames <= 0) {
    throw new RangeError('frameToProgress requires finite frame/startFrame and positive durationInFrames');
  }
  if (durationInFrames === 1) return frame >= startFrame ? 1 : 0;
  const raw = (frame - startFrame) / (durationInFrames - 1);
  return Math.max(0, Math.min(1, raw));
};

/** Deterministically convert normalized progress [0, 1] back to an integer frame offset. */
export const progressToFrame = (progress: number, durationInFrames: number): number => {
  if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
    throw new RangeError('progress must be a finite number between 0 and 1');
  }
  if (!Number.isInteger(durationInFrames) || durationInFrames <= 0) {
    throw new RangeError('durationInFrames must be a positive integer');
  }
  if (durationInFrames === 1) return 0;
  return Math.round(progress * (durationInFrames - 1));
};

/** Validate an external FrilCraft component contract before mounting or compiling cues. */
export const validateFrilCraftContract = <TProps extends Record<string, unknown>>(
  candidate: unknown,
): FrilCraftMotionContract<TProps> => {
  if (typeof candidate !== 'object' || candidate === null) {
    throw new FrilCraftContractError('INVALID_CONTRACT', 'FrilCraft component contract must be an object');
  }
  const obj = candidate as Record<string, unknown>;
  if (obj.contractVersion !== FRILCRAFT_CONTRACT_VERSION) {
    throw new FrilCraftContractError(
      'UNSUPPORTED_CONTRACT_VERSION',
      `Unsupported FrilCraft contractVersion "${String(obj.contractVersion)}". Expected ${FRILCRAFT_CONTRACT_VERSION}.`,
    );
  }
  if (typeof obj.componentId !== 'string' || !obj.componentId.trim()) {
    throw new FrilCraftContractError('INVALID_COMPONENT_ID', 'FrilCraft contract requires a non-empty componentId');
  }
  if (typeof obj.render !== 'function') {
    throw new FrilCraftContractError('MISSING_RENDER', `FrilCraft contract "${obj.componentId}" must provide a render function`);
  }
  if (obj.cues !== undefined) {
    if (typeof obj.cues !== 'object' || obj.cues === null || Array.isArray(obj.cues)) {
      throw new FrilCraftContractError('INVALID_CUES', `FrilCraft contract "${obj.componentId}" cues must be an object map`);
    }
    for (const [cueId, progress] of Object.entries(obj.cues as Record<string, unknown>)) {
      if (typeof progress !== 'number' || !Number.isFinite(progress) || progress < 0 || progress > 1) {
        throw new FrilCraftContractError('INVALID_CUE_PROGRESS', `FrilCraft cue "${cueId}" progress must be within [0, 1]`);
      }
    }
  }
  return obj as unknown as FrilCraftMotionContract<TProps>;
};

/** Compile FrilCraft cue progress markers into deterministic scene-relative frame offsets. */
export const compileFrilCraftCueFrames = (
  contract: FrilCraftMotionContract,
  sceneDurationInFrames: number,
): Record<string, number> => {
  const validated = validateFrilCraftContract(contract);
  const result: Record<string, number> = {};
  for (const [cueId, progress] of Object.entries(validated.cues ?? {})) {
    result[cueId] = progressToFrame(progress, sceneDurationInFrames);
  }
  return result;
};
