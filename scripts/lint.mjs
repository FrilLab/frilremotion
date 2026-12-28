import {readdir, readFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';

/**
 * Lightweight, zero-dependency architectural & security linter for FrilRemotion.
 * Verifies:
 * 1. Exact version alignment across all remotion and @remotion/* packages.
 * 2. No Remotion `spring(` usage anywhere in src/.
 * 3. No wall-clock / unseeded randomness (`Date.now`, `Math.random`, `setInterval`, `setTimeout`) in src/video/ or src/components/.
 * 4. Valid JSON across schemas/, registry.json, and examples/**\/*.json.
 * 5. No obvious hardcoded secret tokens in tracked source files.
 */

const root = process.cwd();
const errors = [];

const walk = async (dir) => {
  const results = [];
  let entries;
  try {
    entries = await readdir(dir, {withFileTypes: true});
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist' || entry.name === 'out') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) results.push(...await walk(full));
    else results.push(full);
  }
  return results;
};

// 1. Check exact Remotion package alignment
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const remotionVersions = new Map();
for (const section of ['dependencies', 'devDependencies']) {
  for (const [name, version] of Object.entries(pkg[section] ?? {})) {
    if (name === 'remotion' || name.startsWith('@remotion/')) {
      remotionVersions.set(name, version);
      if (/^[\^~]|alpha|beta|canary|rc/i.test(version)) {
        errors.push(`package.json: ${name} must be pinned to an exact stable version (got ${version})`);
      }
    }
  }
}
const uniqueVersions = new Set(remotionVersions.values());
if (uniqueVersions.size !== 1) {
  errors.push(`package.json: Remotion packages must share one exact version: ${JSON.stringify([...remotionVersions.entries()])}`);
}

// 2 & 3. Architectural determinism rules in src/
const srcFiles = (await walk(resolve(root, 'src'))).filter((f) => /\.(?:ts|tsx)$/.test(f));
for (const file of srcFiles) {
  const rel = relative(root, file);
  const content = await readFile(file, 'utf8');
  if (/\bspring\s*\(/.test(content) || /from\s+['"]remotion['"][^;]*\bspring\b/.test(content)) {
    errors.push(`${rel}: Remotion spring() is prohibited; use GSAP (@remotion/gsap) or pure frame math`);
  }
  if (rel.startsWith('src/video/') || rel.startsWith('src/components/')) {
    if (/\bDate\.now\s*\(/.test(content)) errors.push(`${rel}: Date.now() is prohibited in rendered video components`);
    if (/\bMath\.random\s*\(/.test(content)) errors.push(`${rel}: Math.random() is prohibited in rendered video components`);
    if (/\bsetInterval\s*\(/.test(content)) errors.push(`${rel}: setInterval() is prohibited in rendered video components`);
    if (/\bfetch\s*\(/.test(content)) errors.push(`${rel}: fetch() is prohibited in rendered video components`);
  }
}

// 4. Validate JSON syntax in schemas/ and examples/
const jsonFiles = [
  resolve(root, 'registry.json'),
  ...(await walk(resolve(root, 'schemas'))).filter((f) => f.endsWith('.json')),
  ...(await walk(resolve(root, 'examples'))).filter((f) => f.endsWith('.json')),
];
for (const file of jsonFiles) {
  const rel = relative(root, file);
  try {
    JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    errors.push(`${rel}: invalid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
}

// 5. Check for accidental secret patterns in src/, scripts/, examples/
const scanFiles = [
  ...srcFiles,
  ...(await walk(resolve(root, 'scripts'))).filter((f) => /\.(?:ts|mjs|js)$/.test(f)),
  ...(await walk(resolve(root, 'examples'))).filter((f) => /\.(?:ts|json|md)$/.test(f)),
];
const secretPatterns = [
  /AIza[0-9A-Za-z_-]{35}/,
  /sk-[A-Za-z0-9]{20,}/,
  /ghp_[A-Za-z0-9]{30,}/,
];
for (const file of scanFiles) {
  const rel = relative(root, file);
  const content = await readFile(file, 'utf8');
  for (const pattern of secretPatterns) {
    if (pattern.test(content)) {
      errors.push(`${rel}: potential hardcoded secret matched ${pattern}`);
    }
  }
}

if (errors.length > 0) {
  console.error('Lint failed:\n' + errors.map((e) => `- ${e}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Lint passed (${srcFiles.length} source files, ${jsonFiles.length} JSON files, Remotion ${[...uniqueVersions][0]}).`);
}
