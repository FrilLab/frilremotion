import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, rm, writeFile, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openObjectKit} from '../src/integrations/object-kit';
import {motionCatalog} from '../src/integrations/motion-catalog';

test('binds pinned icon bytes, a motion and its frame marker without implicit substitutions', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'objects-'));
  t.after(() => rm(root, {force:true,recursive:true}));
  const dir = join(root, 'pack');
  await mkdir(dir);
  const manifest = join(dir, 'manifest.json');
  const svg = join(dir, 'a.svg');
  const file = 'a.svg';
  const data = '<svg/>';
  const spec = {schemaVersion:1, version:'1.0.0', id:'icon/a', status:'draft', type:'icon',
    files:{deliverables:[file]}, assetLicense:'local',
    assetLicenseFiles:[file], integrity:{[file]:{sha256:createHash('sha256').update(data).digest('hex'),size:data.length}}};
  await writeFile(manifest, JSON.stringify(spec));
  await writeFile(svg,data);
  const motions = motionCatalog({one:{componentId:'one',contractVersion:1,cues:{hit:0.5},
    render:({progress}:{progress:number})=>progress}});
  await mkdir(join(root,'registry'));
  const entry = {id:'icon/a', type:'icon', status:'draft', version:'1.0.0', manifest:'pack/manifest.json', tags:['a'], collections:['demo']};
  await writeFile(join(root,'registry/assets-icons.json'),JSON.stringify({schemaVersion:1,assets:[entry]}));
  await assert.rejects(openObjectKit(root,motions,'missing'),/No matching/);
  const kit = await openObjectKit(root,motions,'demo');
  assert.deepEqual(kit.list('a'),{assets:['icon/a'],motions:['one']});
  assert.deepEqual(kit.list('b').assets,[]);
  const versions = {voiceProfileId:'demo', voiceRevision:'v1', motionRevision:'r1'};
  const profile = {defaults:{assetId:'icon/a',motionId:'one'},intensity:0.8,...versions};
  const frame = {...versions,startFrame:12,durationInFrames:11,allowDrafts:true};
  await assert.rejects(kit.bind(profile,{...frame,allowDrafts:false}), /review/);
  const item = await kit.bind(profile,frame);
  assert.equal(item.sample(17),0.5);
  assert.equal(item.trigger('hit',{cue:'click'}).atFrame,17);
  assert.throws(()=>item.trigger('bad',{cue:'click'}),/marker/);
  assert.equal((await kit.bind(profile,frame,{},item.lock)).bytes.toString(),data);
  await assert.rejects(kit.bind(profile,frame,{intensity:0},item.lock),/intensity/);
  await assert.rejects(kit.bind(profile,frame,{motionId:'missing'}),/Unknown/);
  await assert.rejects(kit.bind(profile,{...frame,voiceRevision:'v2'}),/revision/);
  await writeFile(svg,'changed');
  await assert.rejects(kit.bind(profile,frame),/Integrity/);
  await rm(svg);
  await symlink(join(root,'manifest.json'),svg);
  await writeFile(join(root,'manifest.json'),data);
  await assert.rejects(kit.bind(profile,frame),/outside/);
});
