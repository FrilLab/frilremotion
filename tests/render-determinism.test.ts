import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, stat, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {promisify} from 'node:util';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import type {PreparedProject} from '../src/pipeline/project';
import {withTemporaryWorkspace} from '../src/pipeline/temp';

const execFileAsync = promisify(execFile);
const digest = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');

test('production composition renders deterministically and preserves cover media height', {timeout: 120_000}, async () => {
  await withTemporaryWorkspace(async (workspace) => {
    const publicDir = join(workspace, 'public');
    await mkdir(publicDir, {recursive: true});
    await copyFile(join(process.cwd(), 'examples/orbit/assets/earth-moon.svg'), join(publicDir, 'earth-moon.svg'));
    const wideImage = join(publicDir, 'wide.png');
    await execFileAsync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x00ff00:s=200x40:d=1', '-frames:v', '1', '-y', wideImage]);

    const serveUrl = await bundle({
      entryPoint: join(process.cwd(), 'src/index.ts'),
      outDir: join(workspace, 'bundle'),
      publicDir,
      enableCaching: false,
      symlinkPublicDir: true,
    });
    const project: PreparedProject = {
      schemaVersion: 1,
      projectId: 'determinism-test',
      title: 'Frame seeking test',
      language: 'en',
      output: {width: 320, height: 320, fps: 30},
      durationInFrames: 60,
      theme: {background: '#0a1020', accent: '#62e6c5', foreground: '#f5f7ff'},
      scenes: [{
        id: 'motion',
        layout: 'highlight',
        text: 'Frame 42',
        startFrame: 0,
        durationInFrames: 60,
        animation: 'slide-left',
        media: {src: 'earth-moon.svg', type: 'image', alt: 'Frame-seeking test image', fit: 'contain'},
      }],
      captions: [],
    };
    const inputProps = {project};
    const composition = await selectComposition({serveUrl, id: 'ProductionVideo', inputProps});
    const first = join(workspace, 'first.png');
    const intervening = join(workspace, 'intervening.png');
    const second = join(workspace, 'second.png');
    for (const [frame, output] of [[42, first], [0, intervening], [17, join(workspace, 'other.png')], [42, second]] as const) {
      await renderStill({composition, serveUrl, inputProps, frame, output, imageFormat: 'png'});
    }
    assert.equal(await digest(first), await digest(second));

    // Verify a wide landscape image with fit="cover" fills the full height of a portrait scene.
    const portraitProject: PreparedProject = {
      schemaVersion: 1,
      projectId: 'cover-height-test',
      title: 'Cover height test',
      language: 'en',
      output: {width: 120, height: 240, fps: 30},
      durationInFrames: 45,
      theme: {background: '#000000', accent: '#000000', foreground: '#000000'},
      scenes: [{
        id: 'cover',
        layout: 'plain',
        text: ' ',
        startFrame: 0,
        durationInFrames: 45,
        animation: 'none',
        media: {src: 'wide.png', type: 'image', alt: 'Green landscape', fit: 'cover'},
      }],
      captions: [],
    };
    const portraitProps = {project: portraitProject};
    const portraitComposition = await selectComposition({serveUrl, id: 'ProductionVideo', inputProps: portraitProps});
    const portraitStill = join(workspace, 'portrait.png');
    await renderStill({composition: portraitComposition, serveUrl, inputProps: portraitProps, frame: 40, output: portraitStill, imageFormat: 'png'});
    const rawRgb = join(workspace, 'portrait.rgb');
    await execFileAsync('ffmpeg', ['-v', 'error', '-i', portraitStill, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-y', rawRgb]);
    const pixels = await readFile(rawRgb);
    const sampleY = 230;
    const sampleX = 60;
    const offset = (sampleY * 120 + sampleX) * 3;
    const green = pixels[offset + 1];
    assert.ok(green > 40, `Expected covered landscape image to fill bottom of portrait frame, got green=${green}`);
  }, process.env.TMPDIR ?? '/tmp');
});

test('batch rendering succeeds when TMPDIR, TEMP and TMP are unset', {timeout: 180_000}, async () => {
  await withTemporaryWorkspace(async (workspace) => {
    const projectA = join(workspace, 'project-a.json');
    const projectB = join(workspace, 'project-b.json');
    const outputDir = join(workspace, 'out');
    const makeProject = (projectId: string) => JSON.stringify({
      schemaVersion: 1,
      projectId,
      title: projectId,
      language: 'en',
      output: {width: 320, height: 320, fps: 30},
      scenes: [{id: 'scene', layout: 'plain', text: projectId, durationSeconds: 0.2, animation: 'none'}],
    });
    await writeFile(projectA, makeProject('batch-a'), 'utf8');
    await writeFile(projectB, makeProject('batch-b'), 'utf8');

    const env = {...process.env};
    delete env.TMPDIR;
    delete env.TEMP;
    delete env.TMP;

    const tsxBin = join(process.cwd(), 'node_modules/.bin/tsx');
    await execFileAsync(tsxBin, [
      join(process.cwd(), 'scripts/video.ts'),
      'batch',
      projectA,
      projectB,
      '--output-dir',
      outputDir,
      '--no-srt',
      '--concurrency',
      '1',
    ], {env});

    assert.ok((await stat(join(outputDir, 'batch-a.mp4'))).size > 0);
    assert.ok((await stat(join(outputDir, 'batch-b.mp4'))).size > 0);

    // Concurrent batch workers run in isolated child processes so TMPDIR/TEMP/TMP never collide.
    const concurrentOut = join(workspace, 'out-concurrent');
    await execFileAsync(tsxBin, [
      join(process.cwd(), 'scripts/video.ts'),
      'batch',
      projectA,
      projectB,
      '--output-dir',
      concurrentOut,
      '--batch-concurrency',
      '2',
      '--no-srt',
      '--concurrency',
      '1',
    ], {env});
    assert.ok((await stat(join(concurrentOut, 'batch-a.mp4'))).size > 0);
    assert.ok((await stat(join(concurrentOut, 'batch-b.mp4'))).size > 0);
  }, process.env.TMPDIR ?? '/tmp');
});

test('CLI generates PNG/JPEG thumbnails by timestamp and animated GIFs, and --no-sfx preserves visual parity', {timeout: 180_000}, async () => {
  await withTemporaryWorkspace(async (workspace) => {
    const tsxBin = join(process.cwd(), 'node_modules/.bin/tsx');
    const cli = join(process.cwd(), 'scripts/video.ts');
    const projectPath = join(workspace, 'project.json');
    const svgPath = join(workspace, 'card.svg');
    const wavPath = join(workspace, 'cue.wav');
    await writeFile(svgPath, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#38bdf8"/></svg>', 'utf8');
    await execFileAsync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=520:duration=0.2', '-c:a', 'pcm_s16le', '-y', wavPath]);
    await writeFile(projectPath, JSON.stringify({
      schemaVersion: 1,
      projectId: 'cli-render-fixture',
      title: 'CLI Fixture',
      language: 'en',
      output: {width: 360, height: 450, fps: 30},
      assets: {
        card: {
          src: 'card.svg',
          type: 'svg',
          license: 'MIT',
          soundBinding: {
            schemaVersion: 1,
            assetId: 'card',
            cues: {open: {audio: 'cue.wav', offsetSeconds: 0.1, gain: 0.5, license: 'MIT'}},
          },
        },
      },
      scenes: [{
        id: 'scene-1',
        layout: 'image-with-text',
        text: 'Thumbnail and GIF test',
        durationSeconds: 2,
        media: {src: 'asset:card', type: 'image', alt: 'Fixture card', fit: 'contain'},
        soundTriggers: [{assetId: 'card', cue: 'open', atSeconds: 0.1}],
        animation: 'scale-in',
      }],
    }), 'utf8');

    const pngOn = join(workspace, 'thumb-on.png');
    const pngOff = join(workspace, 'thumb-off.png');
    const jpgOut = join(workspace, 'thumb.jpg');
    const gifOut = join(workspace, 'preview.gif');

    await execFileAsync(tsxBin, [cli, 'thumbnail', projectPath, '--timestamp', '1.0', '--width', '360', '--output', pngOn, '--overwrite']);
    await execFileAsync(tsxBin, [cli, 'thumbnail', projectPath, '--timestamp', '1.0', '--width', '360', '--no-sfx', '--output', pngOff, '--overwrite']);
    await execFileAsync(tsxBin, [cli, 'thumbnail', projectPath, '--frame', '20', '--width', '360', '--output', jpgOut, '--overwrite']);
    await execFileAsync(tsxBin, [cli, 'gif', projectPath, '--start-frame', '0', '--end-frame', '24', '--fps', '8', '--width', '320', '--concurrency', '1', '--output', gifOut, '--overwrite']);

    assert.ok((await stat(pngOn)).size > 0);
    assert.equal(await digest(pngOn), await digest(pngOff), '--no-sfx must not alter rendered visual frames');
    assert.ok((await stat(jpgOut)).size > 0);
    assert.ok((await stat(gifOut)).size > 0);
    // Verify GIF magic header (GIF89a / GIF87a)
    const gifHeader = (await readFile(gifOut)).subarray(0, 6).toString('ascii');
    assert.match(gifHeader, /^GIF8[79]a$/);
  }, process.env.TMPDIR ?? '/tmp');
});
