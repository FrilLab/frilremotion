import assert from 'node:assert/strict';
import test from 'node:test';
import {execFile} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {applyOperations} from '../scripts/edit';
import {catalog, schema} from '../scripts/catalog';
import {readProjectFile, withTemporaryWorkspace, MOTION_PRESETS} from '../src/pipeline';

const run = promisify(execFile);
async function cli(...args:string[]) {
  const result = await run(process.execPath,['scripts/cli.mjs',...args,'--result-json']).catch(error => error);
  const data = JSON.parse(result.stdout);
  assert.equal(result.code ?? 0,data.exitCode ?? 0);
  return data;
}

test('discovery returns schema constraints, registered presets and required visual fields', async () => {
  assert.deepEqual(await catalog('motions',['list']), MOTION_PRESETS);
  assert.deepEqual(schema.$defs.motionPreset.enum, MOTION_PRESETS);
  const result = await cli('components','describe','step-flow','--field','layers');
  assert.ok(result.visual.lists.steps.icon);
  assert.deepEqual(Object.keys(result.properties), ['layers']);
  assert.equal(result.properties.layers.items.properties.opacity, undefined);
  assert.equal(result.properties.layers.items.properties.keyframes.items.properties.opacity.maximum,1);
});

test('operations resolve by ID, reject misspellings and leave the input untouched', async () => {
  const input = await readProjectFile('examples/layers/project.json');
  const updated = applyOperations(input,{operations:[
    {op:'duplicateScene',sceneId:'intro',newId:'copy'},
    {op:'moveScene',sceneId:'copy',beforeId:'intro'},
    {op:'removeLayer',sceneId:'copy',layerId:'line'},
    {op:'updateAudio',changes:{masterGain:0.5}},
    {op:'removeScene',sceneId:'end'},
  ]},schema);
  assert.deepEqual(updated.scenes.map(s => s.id),['copy','intro']);
  assert.equal(updated.audio?.masterGain,0.5);
  assert.equal(input.scenes[0].layers?.length,4);
  assert.equal(updated.scenes[0].layers?.length,3);
  assert.throws(() => applyOperations(input,{operations:[{op:'updateScene',sceneId:'intro',changes:{duraton:3}}]},schema),/duraton/);
});

test('public CLI init, dry run, invalid rollback, backup and stale revision handling', {timeout:60000}, async () => {
  await withTemporaryWorkspace(async dir => {
    const path = join(dir,'p.json');
    const patch = join(dir,'patch.json');
    const {revision} = await cli('project','init',path);
    const source = await readFile(path,'utf8');
    const args = ['project','edit',path,patch];
    const operations = [{op:'updateText',sceneId:'intro',value:'수정'}];
    await writeFile(patch, JSON.stringify({operations:[...operations,{op:'updateMotion',sceneId:'intro',value:{preset:'oops'}}]}));
    const error = await cli(...args,'--apply');
    assert.equal(error.errors[0].path,'scenes[0].motion.preset');
    assert.equal(error.exitCode,2);
    await writeFile(patch, JSON.stringify({operations,revision}));
    assert.equal((await cli(...args)).applied,false);
    assert.equal(await readFile(path,'utf8'),source);
    const backup = path + '.bak';
    const result = await cli(...args,'--apply','--backup',backup);
    assert.equal(result.applied,true);
    assert.equal(await readFile(backup,'utf8'),source);
    assert.equal((await cli(...args,'--apply')).errors[0].code,'REVISION_CONFLICT');
    assert.equal((await readProjectFile(path)).scenes[0].text,'수정');
  });
});

