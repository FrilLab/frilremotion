#!/usr/bin/env node
import {spawn} from 'node:child_process';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tsxBin = resolve(root, 'node_modules/.bin/tsx');
const entry = resolve(root, 'scripts/video.ts');
const child = spawn(tsxBin, [entry, ...process.argv.slice(2)], {stdio: 'inherit'});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
