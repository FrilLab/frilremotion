import assert from 'node:assert/strict';
import test from 'node:test';
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {frameKey, frameList} from '../scripts/storyboard';
import {withTemporaryWorkspace, type PreparedProject} from '../src/pipeline';

const project: PreparedProject = {
  schemaVersion:1, title:'demo', language:'en',projectId:'demo',output:{width:960,height:540,fps:24},
  durationInFrames:84,captions:[],scenes:[
    {id:'intro',layout:'title',text:'A',startFrame:0,durationInFrames:48},
    {id:'end',layout:'title',text:'B',startFrame:36,durationInFrames:48,transition:{type:'fade'},transitionOverlapFrames:12},
  ],
};

test('storyboard selects global frames and invalidates both sides of overlaps', () => {
  assert.deepEqual(frameList(project,{scene:'end'}),[36,42,48,60,83]);
  assert.throws(() => frameList(project,{scene:'end',frames:[35]}),/outside/);
  assert.throws(() => frameList(project,{frames:[84]}),/outside/);
  assert.deepEqual(frameList(project,{frames:[42,37,42]}),[37,42]);
  const changed = structuredClone(project);
  changed.scenes[0].text = 'changed';
  assert.notEqual(frameKey(project,42,320,'a'),frameKey(changed,42,320,'a'));
  assert.equal(frameKey(project,48,320,'a'),frameKey(changed,48,320,'a'));
  assert.notEqual(frameKey(project,48,320,'a'),frameKey(changed,48,640,'a'));
  assert.notEqual(frameKey(project,48,320,'a'),frameKey(changed,48,320,'b'));
  changed.durationInFrames++;
  assert.notEqual(frameKey(project,48,320,'a'),frameKey(changed,48,320,'a'));
});

test('CLI scene storyboard preserves global transition pixels and frame cache output', {timeout:180000}, async () => {
  const run = promisify(execFile);
  await withTemporaryWorkspace(async dir => {
    const board = join(dir,'sheet.png');
    const still = join(dir,'still.png');
    const shared = ['examples/layers/project.json','--cache-dir',dir,'--tts-provider','mock','--width','320','--result-json'];
    const args = ['scripts/cli.mjs','storyboard',...shared,'--scene','end','--frames','42','--cache-frames','--output',board];
    const cold = JSON.parse((await run(process.execPath,args)).stdout);
    assert.deepEqual(cold.storyboard.misses,[42]);
    const bytes = await readFile(board);
    const warm = JSON.parse((await run(process.execPath,[...args,'--overwrite'])).stdout);
    if (warm.storyboard.cacheEnabled) assert.deepEqual(warm.storyboard.hits,[42]);
    assert.deepEqual(bytes,await readFile(board));
    await run(process.execPath,['scripts/cli.mjs','still',...shared,'--frame','42','--output',still]);
    const pixels = async (file:string) => (await run('ffmpeg',['-v','error','-i',file,'-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'})).stdout;
    assert.ok((await pixels(board)).equals(await pixels(still)));
  });
});
