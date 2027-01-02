import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraAtFrame, type CameraKey} from '../src/video/camera-path';
const start: CameraKey = {frame: 0, position: [0,1,8], target: [0,1,0], fov: 60};
const end: CameraKey = {frame: 10, position: [2,1,4], target: [2,1,0], fov: 40};
const keys = [start, end];
test('random access, subframes and boundary holds', () => {
  assert.deepEqual(cameraAtFrame(keys, 10), cameraAtFrame(keys, 99));
  assert.equal(cameraAtFrame(keys, 2.5).fov, 56.875);
  assert.deepEqual(cameraAtFrame(keys, -1), cameraAtFrame(keys, 0));
  assert.equal(cameraAtFrame([{...start, easing: 'hold'}, end], 9).fov, 60);
  assert.equal(cameraAtFrame([{...start, easing: 'linear'}, end], 2.5).fov, 55);
  assert.deepEqual(cameraAtFrame(keys, 5), {position:[1,1,6], target:[1,1,0], fov:50});
});
test('rejects ambiguous keys, invalid optics and eye-target crossings', () => {
  for (const path of [[], [end,start], [start,start], [{...end, fov:180}], [{...start, frame:0.1}]]) {
    assert.throws(() => cameraAtFrame(path, 0), RangeError);
  }
  assert.throws(() => cameraAtFrame(keys, NaN), RangeError);
  assert.throws(() => cameraAtFrame([start, {...end, position: [2,1,-8]}], 5), RangeError);
});
