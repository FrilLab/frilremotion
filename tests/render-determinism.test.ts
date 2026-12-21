import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import type {PreparedProject} from '../src/pipeline/project';
import {withTemporaryWorkspace} from '../src/pipeline/temp';

const digest = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');

test('production composition renders the same GSAP frame after arbitrary seeking', {timeout: 120_000}, async () => {
  await withTemporaryWorkspace(async (workspace) => {
    const publicDir = join(workspace, 'public');
    await mkdir(publicDir, {recursive: true});
    const project: PreparedProject = {
      schemaVersion: 1,
      projectId: 'determinism-test',
      title: 'Frame seeking test',
      language: 'en',
      output: {width: 320, height: 320, fps: 30},
      durationInFrames: 60,
      theme: {background: '#0a1020', accent: '#62e6c5', foreground: '#f5f7ff'},
      scenes: [{id: 'motion', layout: 'headline', text: 'Frame 42', startFrame: 0, durationInFrames: 60, animation: 'slide-left'}],
      captions: [],
    };
    const serveUrl = await bundle({
      entryPoint: join(process.cwd(), 'src/index.ts'),
      outDir: join(workspace, 'bundle'),
      publicDir,
      enableCaching: false,
      symlinkPublicDir: true,
    });
    const inputProps = {project};
    const composition = await selectComposition({serveUrl, id: 'ProductionVideo', inputProps});
    const first = join(workspace, 'first.png');
    const intervening = join(workspace, 'intervening.png');
    const second = join(workspace, 'second.png');
    for (const [frame, output] of [[42, first], [0, intervening], [17, join(workspace, 'other.png')], [42, second]] as const) {
      await renderStill({composition, serveUrl, inputProps, frame, output, imageFormat: 'png'});
    }
    assert.equal(await digest(first), await digest(second));
  }, process.env.TMPDIR ?? '/tmp');
});
