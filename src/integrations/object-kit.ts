import {createHash} from 'node:crypto';
import {readFile, realpath} from 'node:fs/promises';
import {dirname, isAbsolute} from 'node:path';
import {assertPathWithinRoot} from '../pipeline/assets';
import {compileFrilCraftCueFrames, frameToProgress, type FrilCraftMotionContract} from './frilcraft';
import type {SceneSoundTrigger} from '../pipeline/project';

type Pick = {assetId: string; motionId: string};
export type ObjectProfile = {
  defaults: Pick;
  intensity: number;
  voiceProfileId: string;
  voiceRevision: string;
  motionRevision: string;
};
type Context = {
  voiceProfileId: string;
  voiceRevision: string;
  motionRevision: string;
  startFrame: number;
  durationInFrames: number;
  allowDrafts?: boolean;
};
export type ObjectLock = Pick & {
  version: string;
  sha256: string;
  license: string;
  status: 'draft' | 'released';
  intensity: number;
  startFrame: number;
  durationInFrames: number;
  voiceProfileId: string;
  voiceRevision: string;
  motionRevision: string;
};
type Entry = {id: string; manifest: string; type: string; version: string; status: string; tags?: string[]; collections?: string[]};
type Pack = {
  schemaVersion: number; id: string; type: string; version: string; status: string;
  assetLicense: string; assetLicenseFiles: string[];
  files: {deliverables: string[]};
  integrity: Record<string, {sha256: string; size: number}>;
  validation?: {rightsReview?: boolean};
};

const contained = async (root: string, path: string) => {
  if (isAbsolute(path)) throw new Error('Expected a relative package path');
  const file = await realpath(assertPathWithinRoot(root, path, path));
  return assertPathWithinRoot(root, file, path);
};

/** Node preflight for a trusted, repository-local FrilAssets single-SVG index. */
export async function openObjectKit(
  repository: string,
  motions: ReadonlyMap<string, FrilCraftMotionContract>,
  collection?: string,
  type: 'icon' | 'image' = 'icon',
) {
  const root = await realpath(repository);
  if (type !== 'image' && type !== 'icon') throw new Error('Invalid asset type');
  const path = await contained(root, `registry/assets-${type}s.json`);
  const index = JSON.parse(await readFile(path, 'utf8'));
  if (index?.schemaVersion !== 1 || !Array.isArray(index.assets)) throw new Error('Invalid asset catalog');
  const assets = new Map<string, Entry>();
  for (const item of index.assets as Entry[]) {
    if (collection && !item.collections?.includes(collection)) continue;
    if (!item.id || item.type !== type || assets.has(item.id) || !item.version || !item.manifest)
      throw new Error('Invalid or duplicate asset ' + item.id);
    assets.set(item.id, item);
  }
  if (!assets.size) throw new Error('No matching assets in catalog');

  async function bind(
    profile: ObjectProfile,
    context: Context,
    override: Partial<Pick & {intensity: number}> = {},
    expected?: ObjectLock,
  ) {
    const {assetId, motionId} = {...profile.defaults, ...override};
    const {voiceProfileId, voiceRevision, motionRevision, startFrame, durationInFrames} = context;
    const intensity = override.intensity ?? profile.intensity;
    if (![voiceProfileId, voiceRevision, motionRevision].every(v => typeof v === 'string' && v.length > 0) ||
        profile.voiceProfileId !== voiceProfileId || profile.voiceRevision !== voiceRevision ||
        profile.motionRevision !== motionRevision) throw new Error('Series profile revision mismatch');
    if (!Number.isFinite(intensity) || intensity < 0 || intensity > 1 ||
        !Number.isSafeInteger(startFrame) || startFrame < 0 ||
        !Number.isSafeInteger(durationInFrames) || durationInFrames < 1 ||
        !Number.isSafeInteger(startFrame + durationInFrames)) throw new RangeError('Invalid motion window or intensity');
    const entry = assets.get(assetId);
    const motion = motions.get(motionId);
    if (!entry || !motion || motion.componentId !== motionId) throw new Error('Unknown binding ' + assetId + ' / ' + motionId);
    const manifestPath = await contained(root, entry.manifest);
    const pack: Pack = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (pack.schemaVersion !== 1 || pack.id !== assetId || pack.type !== type ||
        pack.status !== entry.status || pack.version !== entry.version ||
        !Array.isArray(pack.files?.deliverables) || pack.files.deliverables.length !== 1 ||
        !Array.isArray(pack.assetLicenseFiles)) throw new Error('Asset catalog mismatch: ' + assetId);
    const file = pack.files.deliverables[0];
    if (!file?.endsWith('.svg') || !pack.assetLicenseFiles.includes(file))
      throw new Error('Undeclared SVG: ' + assetId);
    const status = pack.status;
    if (status !== 'released' && status !== 'draft') throw new Error('Invalid release status');
    if (status === 'draft' ? context.allowDrafts !== true : pack.validation?.rightsReview !== true)
      throw new Error('Asset requires review: ' + assetId);
    const license = pack.assetLicense;
    if (typeof license !== 'string' || !license.trim()) throw new Error('Missing license for ' + assetId);
    const bytes = await readFile(await contained(dirname(manifestPath), file));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const integrity = pack.integrity?.[file];
    if (sha256 !== integrity?.sha256 || bytes.length !== integrity?.size) throw new Error('Integrity mismatch: ' + assetId);
    const lock: ObjectLock = {assetId, motionId, status, version: pack.version, sha256, license,
      intensity, voiceProfileId, voiceRevision, motionRevision, startFrame, durationInFrames};
    if (expected) {
      for (const field of Object.keys(lock) as (keyof ObjectLock)[]) {
        if (lock[field] !== expected[field]) throw new Error('Object lock changed: ' + field);
      }
    }
    const cues = compileFrilCraftCueFrames(motion, durationInFrames);
    return {
      bytes, lock,
      sample(frame: number) {
        const progress = frameToProgress(frame, startFrame, durationInFrames);
        return motion.render({progress, props: {intensity}});
      },
      trigger(marker: string, sound: Omit<SceneSoundTrigger, 'atFrame' | 'atSeconds'>): SceneSoundTrigger {
        if (!Object.hasOwn(cues, marker)) throw new Error('Missing marker: ' + marker);
        return {...sound, atFrame: startFrame + cues[marker]};
      },
    };
  }

  return {
    bind,
    list(tag?: string) {
      return {
        assets: [...assets.values()].filter(item => !tag || item.tags?.includes(tag)).map(item => item.id).sort(),
        motions: [...motions.keys()].sort(),
      };
    },
  };
}
