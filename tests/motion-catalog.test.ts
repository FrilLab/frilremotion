import test from 'node:test';
import assert from 'node:assert/strict';
import {motionCatalog} from '../src/integrations/motion-catalog';
test('discovers new trusted motion exports without engine registration', () => {
  const move = {
    contractVersion: 1,
    componentId: 'seek',
    render: ({progress}: {progress: number}) => progress,
  };
  const catalog = motionCatalog({move, version: 'v1'});
  assert.equal(catalog.get('seek')?.render({progress: 0.4, props: {}}), 0.4);
  assert.throws(() => motionCatalog({move, alias: move}));
  assert.throws(() => motionCatalog({bad: {...move, contractVersion: 0}}));
});
