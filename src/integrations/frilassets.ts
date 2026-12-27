import {readFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {assertPathWithinRoot, validateAssetManifest, type AssetManifest, type AssetManifestEntry} from '../pipeline/assets';

/**
 * FrilAdd v1 registry format (confirmed in this repository's `registry.json`).
 */
export type FrilAddRegistryItem = {
  name: string;
  description: string;
  files: Array<{
    source: string;
    target: string;
    sha256: string;
  }>;
};

export type FrilAddRegistry = {
  schemaVersion: 1;
  name: string;
  items: FrilAddRegistryItem[];
};

/**
 * Proposed adapter contract for FrilAssets manifests.
 * FrilRemotion works standalone without FrilAssets; when a FrilAssets manifest is provided,
 * this adapter reads assets while preserving license, attribution, and optional sound bindings.
 */
export type LoadedFrilAsset = AssetManifestEntry & {
  absolutePath: string;
  manifestPath: string;
};

export const loadFrilAssetsManifest = async (manifestPath: string): Promise<{
  manifest: AssetManifest;
  entries: LoadedFrilAsset[];
}> => {
  const absManifest = resolve(manifestPath);
  const raw = JSON.parse(await readFile(absManifest, 'utf8')) as unknown;
  const manifest = validateAssetManifest(raw, manifestPath);
  const rootDir = dirname(absManifest);
  const entries: LoadedFrilAsset[] = manifest.assets.map((asset) => ({
    ...asset,
    absolutePath: assertPathWithinRoot(rootDir, asset.path, asset.id),
    manifestPath: absManifest,
  }));
  return {manifest, entries};
};

/** Read a FrilAdd v1 registry JSON file without altering the v1 registry contract. */
export const readFrilAddRegistry = async (registryPath: string): Promise<FrilAddRegistry> => {
  const raw = JSON.parse(await readFile(resolve(registryPath), 'utf8')) as Record<string, unknown>;
  if (raw.schemaVersion !== 1 || typeof raw.name !== 'string' || !Array.isArray(raw.items)) {
    throw new Error(`Invalid FrilAdd v1 registry file: ${registryPath}`);
  }
  return raw as unknown as FrilAddRegistry;
};
