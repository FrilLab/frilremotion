import {lstat, readFile} from 'node:fs/promises';
import {extname, isAbsolute, relative, resolve} from 'node:path';
import type {AssetSoundBinding, ProjectAssetEntry, SourceAttribution, VideoProject} from './project';
import {isSafeAssetReference} from './project';

export type AssetKind = 'image' | 'audio' | 'video' | 'font';

export type ResolvedAsset = {
  id?: string;
  absolutePath: string;
  reference: string;
  extension: string;
  kind: AssetKind;
  license?: string;
  source?: SourceAttribution;
  soundBinding?: AssetSoundBinding;
  origin: 'project-relative' | 'project-assets' | 'manifest';
};

export type AssetManifestEntry = {
  id: string;
  path: string;
  type: 'image' | 'svg' | 'audio' | 'video' | 'font';
  license?: string;
  source?: SourceAttribution;
  soundBinding?: AssetSoundBinding;
};

export type AssetManifest = {
  schemaVersion: 1;
  name?: string;
  assets: AssetManifestEntry[];
};

export type ExternalUrlPolicy = {
  allowExternalUrls: boolean;
  allowedHosts?: readonly string[];
  maxBytes?: number;
  timeoutMs?: number;
};

export const DEFAULT_EXTERNAL_URL_POLICY: ExternalUrlPolicy = {
  allowExternalUrls: false,
  allowedHosts: [],
  maxBytes: 25 * 1024 * 1024,
  timeoutMs: 15_000,
};

export const ALLOWED_EXTENSIONS: Record<AssetKind, ReadonlySet<string>> = {
  audio: new Set(['.aac', '.flac', '.m4a', '.mp3', '.ogg', '.wav']),
  image: new Set(['.avif', '.jpeg', '.jpg', '.png', '.svg', '.webp']),
  video: new Set(['.mp4', '.mov', '.webm']),
  font: new Set(['.woff', '.woff2', '.ttf', '.otf']),
};

export class AssetResolutionError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AssetResolutionError';
    this.code = code;
  }
}

const isErrno = (error: unknown, code: string): boolean => (error as NodeJS.ErrnoException).code === code;

/** Ensure a resolved path stays strictly inside `rootDir` (blocks path traversal). */
export const assertPathWithinRoot = (rootDir: string, candidatePath: string, label: string): string => {
  const normalizedRoot = resolve(rootDir);
  const resolved = resolve(normalizedRoot, candidatePath);
  const rel = relative(normalizedRoot, resolved);
  if (rel === '' || rel === '..' || rel.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || rel.startsWith('../') || isAbsolute(rel)) {
    throw new AssetResolutionError(
      'PATH_TRAVERSAL',
      `Asset "${label}" resolves outside its allowed root directory (${candidatePath})`,
    );
  }
  return resolved;
};

const isPrivateOrLoopbackHost = (hostname: string): boolean => {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '::1' || lower === '[::1]' || lower.endsWith('.local')) return true;
  if (/^127\./.test(lower) || /^10\./.test(lower) || /^192\.168\./.test(lower) || /^169\.254\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(lower)) return true;
  if (/^0\./.test(lower) || /^fc00:|^fd|^fe80:/i.test(lower)) return true;
  return false;
};

/** Validate an external URL against an explicit opt-in policy. Disabled by default. */
export const validateExternalAssetUrl = (urlString: string, policy: ExternalUrlPolicy = DEFAULT_EXTERNAL_URL_POLICY): URL => {
  if (!policy.allowExternalUrls) {
    throw new AssetResolutionError('EXTERNAL_URL_DISABLED', 'Automatic external asset URL fetching is disabled by default');
  }
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new AssetResolutionError('INVALID_URL', `Invalid external asset URL: ${urlString}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new AssetResolutionError('INSECURE_URL', 'Only https:// URLs are permitted when external URL fetching is enabled');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new AssetResolutionError('BLOCKED_HOST', `Access to private or loopback host "${parsed.hostname}" is blocked`);
  }
  const allowedHosts = policy.allowedHosts ?? [];
  if (allowedHosts.length === 0 || !allowedHosts.includes(parsed.hostname)) {
    throw new AssetResolutionError('HOST_NOT_ALLOWLISTED', `Host "${parsed.hostname}" is not in allowedHosts`);
  }
  return parsed;
};

const mapEntryTypeToKind = (type: ProjectAssetEntry['type'] | AssetManifestEntry['type']): AssetKind =>
  type === 'svg' ? 'image' : type;

export type AssetIndexEntry = {
  id: string;
  absolutePath: string;
  rootDir: string;
  kind: AssetKind;
  license?: string;
  source?: SourceAttribution;
  soundBinding?: AssetSoundBinding;
  origin: 'project-assets' | 'manifest';
};

/**
 * Resolves relative paths, project `assets` map entries (`asset:<id>`),
 * and FrilAssets/FrilAdd manifests with strict path safety and provenance preservation.
 */
export class AssetResolver {
  private readonly projectDir: string;
  private readonly index = new Map<string, AssetIndexEntry>();

  constructor(projectDir: string) {
    this.projectDir = resolve(projectDir);
  }

  /** Register inline project.assets entries. Throws on duplicate IDs. */
  registerProjectAssets(assets?: Record<string, ProjectAssetEntry>): void {
    if (!assets) return;
    for (const [id, entry] of Object.entries(assets)) {
      if (this.index.has(id)) {
        throw new AssetResolutionError('ASSET_CONFLICT', `Duplicate asset ID "${id}" in project assets`);
      }
      if (!isSafeAssetReference(entry.src) || entry.src.startsWith('asset:') || entry.src.startsWith('manifest:')) {
        throw new AssetResolutionError('INVALID_REFERENCE', `assets.${id}.src must be a safe relative local path`);
      }
      const absolutePath = assertPathWithinRoot(this.projectDir, entry.src, `asset:${id}`);
      this.index.set(id, {
        id,
        absolutePath,
        rootDir: this.projectDir,
        kind: mapEntryTypeToKind(entry.type),
        license: entry.license,
        source: entry.source,
        soundBinding: entry.soundBinding,
        origin: 'project-assets',
      });
    }
  }

  /** Load and register a local FrilAssets or FrilAdd asset manifest file. */
  async registerManifestFile(manifestRelativePath: string): Promise<AssetManifest> {
    if (!isSafeAssetReference(manifestRelativePath)) {
      throw new AssetResolutionError('INVALID_MANIFEST_PATH', `Unsafe asset manifest path: ${manifestRelativePath}`);
    }
    const manifestPath = assertPathWithinRoot(this.projectDir, manifestRelativePath, manifestRelativePath);
    const manifestStat = await lstat(manifestPath).catch((error: unknown) => {
      if (isErrno(error, 'ENOENT')) {
        throw new AssetResolutionError('MISSING_MANIFEST', `Asset manifest not found: ${manifestRelativePath}`);
      }
      throw error;
    });
    if (manifestStat.isSymbolicLink() || !manifestStat.isFile()) {
      throw new AssetResolutionError('INVALID_MANIFEST', `Asset manifest must be a regular local file: ${manifestRelativePath}`);
    }
    const raw = JSON.parse(await readFile(manifestPath, 'utf8')) as unknown;
    const manifest = validateAssetManifest(raw, manifestRelativePath);
    const manifestDir = resolve(manifestPath, '..');
    for (const entry of manifest.assets) {
      if (this.index.has(entry.id)) {
        throw new AssetResolutionError(
          'ASSET_CONFLICT',
          `Asset ID conflict for "${entry.id}" while loading manifest ${manifestRelativePath}`,
        );
      }
      const absolutePath = assertPathWithinRoot(manifestDir, entry.path, `manifest:${entry.id}`);
      this.index.set(entry.id, {
        id: entry.id,
        absolutePath,
        rootDir: manifestDir,
        kind: mapEntryTypeToKind(entry.type),
        license: entry.license,
        source: entry.source,
        soundBinding: entry.soundBinding,
        origin: 'manifest',
      });
    }
    return manifest;
  }

  getAssetEntry(id: string): AssetIndexEntry | undefined {
    return this.index.get(id);
  }

  listAssetIds(): string[] {
    return [...this.index.keys()].sort();
  }

  /** Resolve a reference (relative path, `asset:<id>`, or `manifest:<id>`) and verify file existence, type, and extension. */
  async resolve(reference: string, expectedKind: AssetKind, label: string): Promise<ResolvedAsset> {
    if (!isSafeAssetReference(reference)) {
      throw new AssetResolutionError('INVALID_REFERENCE', `${label} has an unsafe or unsupported asset reference: ${reference}`);
    }

    let absolutePath: string;
    let origin: ResolvedAsset['origin'] = 'project-relative';
    let id: string | undefined;
    let license: string | undefined;
    let source: SourceAttribution | undefined;
    let soundBinding: AssetSoundBinding | undefined;

    if (reference.startsWith('asset:') || reference.startsWith('manifest:')) {
      id = reference.slice(reference.indexOf(':') + 1);
      const entry = this.index.get(id);
      if (!entry) {
        const available = this.listAssetIds();
        const hint = available.length > 0 ? ` Available asset IDs: ${available.join(', ')}` : ' Declare it under project.assets or assetManifests.';
        throw new AssetResolutionError('MISSING_ASSET_ID', `${label} references missing asset "${id}".${hint}`);
      }
      if (entry.kind !== expectedKind) {
        throw new AssetResolutionError(
          'ASSET_KIND_MISMATCH',
          `${label} expected ${expectedKind} asset, but "${id}" is declared as ${entry.kind}`,
        );
      }
      absolutePath = entry.absolutePath;
      origin = entry.origin;
      license = entry.license;
      source = entry.source;
      soundBinding = entry.soundBinding;
    } else {
      absolutePath = assertPathWithinRoot(this.projectDir, reference, label);
    }

    const extension = extname(absolutePath).toLowerCase();
    if (!ALLOWED_EXTENSIONS[expectedKind].has(extension)) {
      throw new AssetResolutionError(
        'UNSUPPORTED_FORMAT',
        `${label} uses unsupported ${expectedKind} extension ${extension || '(none)'}. Allowed: ${[...ALLOWED_EXTENSIONS[expectedKind]].join(', ')}`,
      );
    }

    const fileStat = await lstat(absolutePath).catch((error: unknown) => {
      if (isErrno(error, 'ENOENT')) {
        throw new AssetResolutionError(
          'MISSING_ASSET',
          `Missing local asset: ${label} (${reference}). Place the file relative to the project JSON or update the asset reference.`,
        );
      }
      throw error;
    });
    if (fileStat.isSymbolicLink() || !fileStat.isFile()) {
      throw new AssetResolutionError(
        'INVALID_ASSET_FILE',
        `Asset must be a regular local file (symbolic links are rejected): ${label}`,
      );
    }

    return {
      ...(id ? {id} : {}),
      absolutePath,
      reference,
      extension,
      kind: expectedKind,
      ...(license ? {license} : {}),
      ...(source ? {source} : {}),
      ...(soundBinding ? {soundBinding} : {}),
      origin,
    };
  }
}

export const validateAssetManifest = (value: unknown, label = 'manifest'): AssetManifest => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AssetResolutionError('INVALID_MANIFEST', `${label} must be a JSON object`);
  }
  const record = value as Record<string, unknown>;
  if (record.schemaVersion !== 1) {
    throw new AssetResolutionError('UNSUPPORTED_MANIFEST_VERSION', `${label}.schemaVersion must be 1`);
  }
  if (!Array.isArray(record.assets)) {
    throw new AssetResolutionError('INVALID_MANIFEST', `${label}.assets must be an array`);
  }
  const seen = new Set<string>();
  for (const [index, entry] of record.assets.entries()) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new AssetResolutionError('INVALID_MANIFEST', `${label}.assets[${index}] must be an object`);
    }
    const item = entry as Record<string, unknown>;
    if (typeof item.id !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(item.id)) {
      throw new AssetResolutionError('INVALID_MANIFEST', `${label}.assets[${index}].id is invalid`);
    }
    if (seen.has(item.id)) {
      throw new AssetResolutionError('ASSET_CONFLICT', `${label} contains duplicate asset ID "${item.id}"`);
    }
    seen.add(item.id);
    if (!isSafeAssetReference(item.path) || item.path.startsWith('asset:') || item.path.startsWith('manifest:')) {
      throw new AssetResolutionError('INVALID_MANIFEST', `${label}.assets[${index}].path must be a safe relative path`);
    }
    if (!['image', 'svg', 'audio', 'video', 'font'].includes(String(item.type))) {
      throw new AssetResolutionError('INVALID_MANIFEST', `${label}.assets[${index}].type is unsupported`);
    }
  }
  return record as unknown as AssetManifest;
};

/** Helper to initialize an AssetResolver for a VideoProject. */
export const createProjectAssetResolver = async (
  project: VideoProject,
  projectDir: string,
): Promise<AssetResolver> => {
  const resolver = new AssetResolver(projectDir);
  resolver.registerProjectAssets(project.assets);
  for (const manifestPath of project.assetManifests ?? []) {
    await resolver.registerManifestFile(manifestPath);
  }
  return resolver;
};
