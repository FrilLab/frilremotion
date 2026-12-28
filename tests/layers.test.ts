import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {inspectQuality, layerPosition, layerTransform, MockSpeechProvider, prepareProject, readProjectFile, resolveLayers, SCENE_LAYOUTS, validateProject, withTemporaryWorkspace, type SceneLayer} from '../src/pipeline';

const box: SceneLayer = {id: 'a', kind: 'rect', color: '#ffee00', width: 30, height: 20};
const scene = {id: 's', text: 'test', layout: 'canvas' as const, startFrame: 10, durationInFrames: 30};
const windows = (...layers: SceneLayer[]) => resolveLayers({...scene, layers}, [], 24);

test('relative layer timing accepts forward references and rejects invalid graphs and ranges', () => {
  const b = {...box, id: 'b', startAfter: 'a', delayFrames: 4};
  const layers = windows(b, {...box, durationFrames: 6});
  assert.deepEqual(layers.map(l => [l.id, l.startFrame, l.durationFrames]), [['b',10,20],['a',0,6]]);
  assert.throws(() => windows(b), {code: 'UNKNOWN_LAYER'});
  assert.throws(() => windows(b, {...box, startAfter: 'b'}), {code: 'LAYER_CYCLE'});
  assert.throws(() => windows(b, box), {code: 'LAYER_OUT_OF_BOUNDS'});
  assert.throws(() => windows({...box, keyframes: [{frame: 30}]}), {code: 'KEYFRAME_OUT_OF_BOUNDS'});
  const [synced] = resolveLayers({...scene, layers: [{...box, captionIndex: 0}]}, [{startMs: 500, endMs: 1000, text: 'cue', timestampMs: null, confidence: null}], 24);
  assert.deepEqual([synced.startFrame, synced.durationFrames], [2,12]);
});

test('sparse keyframes and anchor placement are independent of seek order', () => {
  const points = [{frame: 0, opacity: 0}, {frame: 5, scale: 2}, {frame: 10, x: 20, opacity: 1}];
  assert.equal(layerTransform(points, 10).scale, 2);
  assert.deepEqual(layerTransform(points, 5), {x: 10, y: 0, opacity: 0.5, rotation: 0, scale: 2});
  assert.deepEqual(layerPosition({...box, anchor: 'bottom-right', inset: 10}, 400, 300), {left: 360, top: 270});
});

test('schema, composer, validation and measured narration agree', async () => {
  const schema = JSON.parse(await readFile('schemas/video-project.v1.schema.json','utf8'));
  assert.deepEqual(schema.$defs.scene.properties.layout.enum, SCENE_LAYOUTS);
  const file = 'examples/layers/project.json';
  const input = await readProjectFile(file);
  for (const layers of [[box,box], [{...box, bad: 1}], [{...box, startFrame: 0, sync: 'narration'}], [{...box, keyframes: [{frame: 1}, {frame: 1}]}]]) {
    assert.throws(() => validateProject({...input, scenes: [{...scene, durationSeconds: 1, layers}]}), /layers/);
  }
  await withTemporaryWorkspace(async dir => {
    const options = {publicDir: join(dir,'public'), cacheDirectory: dir, speechProvider: new MockSpeechProvider()};
    const {project, speechCache} = await prepareProject(input, file, options);
    assert.equal(speechCache.misses, 2);
    assert.equal(project.scenes[1].layers?.at(-1)?.startFrame, 12);
    assert.deepEqual(inspectQuality(project), []);
    project.scenes[1].layers![2].x = 900;
    assert.equal(inspectQuality(project)[0].frame, 48);
    assert.equal((await prepareProject(input, file, options)).speechCache.hits, 2);
  });
});
