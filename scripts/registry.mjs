import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

// The explicit catalog is the publication allowlist. Do not scan source folders.
const root = fileURLToPath(new URL('../', import.meta.url));
const catalog = [{
  name: 'fade-in',
  description: 'A frame-driven opacity transition for Remotion components.',
  files: [
    {source: 'src/components/FadeIn.tsx', target: 'src/video/components/fade-in/FadeIn.tsx'},
    {source: 'LICENSE', target: 'src/video/components/fade-in/LICENSE'},
  ],
}];
const registry = {
  schemaVersion: 1,
  name: 'frilremotion',
  items: catalog.map(item => ({...item, files: item.files.map(file => ({
    ...file,
    sha256: createHash('sha256').update(readFileSync(resolve(root, file.source))).digest('hex'),
  }))})),
};
const expected = JSON.stringify(registry, null, 2) + '\n';
const path = resolve(root, 'registry.json');
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--write') {
  writeFileSync(path, expected);
  console.log('Updated registry.json');
} else if (args.length === 0) {
  if (readFileSync(path, 'utf8') !== expected) {
    console.error('Registry is stale. Run npm run registry:sync and review the diff.');
    process.exitCode = 1;
  } else {
    console.log('Registry is current.');
  }
} else {
  console.error('Usage: node scripts/registry.mjs [--write]');
  process.exitCode = 2;
}
