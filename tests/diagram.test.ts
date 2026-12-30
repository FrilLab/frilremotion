import test from 'node:test';
import assert from 'node:assert/strict';
import {diagram} from '../src/video/diagram';
test('calendar stays independent of locale and receipts reveal totals last', () => {
  const result: string[] = [];
  const ctx = new Proxy(
    {
      measureText: () => ({width: 60}),
      fillText: (text: string) => result.push(text),
    },
    {
      get: (target, key) => Reflect.get(target, key) ?? (() => {}),
    },
  ) as unknown as CanvasRenderingContext2D;
  const paint = diagram(ctx, 'sans-serif', 'black', 'white', 'red');
  const banner = {sender: 'A', time: 'Now', lines: ['Hello']};
  assert.equal(paint.notification(0, 0, 280, banner, 0), 80);
  assert.deepEqual(result, []);
  paint.notification(0, 0, 280, banner);
  assert.deepEqual(result.splice(0), ['A', 'Now', 'Hello']);
  paint.calendar(100, 100, '2030-02-05', 'Date');
  assert.deepEqual(result, ['Date', '2030', '02.05']);
  assert.throws(() => paint.calendar(0, 0, '12/31', 'Date'));
  paint.receipt(0, 0, 300, [['a', '1']], ['total', '1'], 0);
  assert.equal(result.at(-1), '…');
  paint.receipt(0, 0, 300, [['a', '1']], ['total', '1'], 1);
  assert.equal(result.at(-1), '1');
});

test('highway accepts caller-owned vehicles and optional localized signs', () => {
  const signs: string[] = [];
  const ctx = new Proxy({
    measureText: () => ({width: 48}),
    createLinearGradient: () => ({addColorStop: () => {}}),
    fillText: (s: string) => signs.push(s),
  }, {get: (target, key) => Reflect.get(target, key) ?? (() => {})}) as unknown as CanvasRenderingContext2D;
  const paint = diagram(ctx, 'sans-serif', 'black', 'white', 'blue');
  const car = {} as CanvasImageSource;
  paint.highway(1, car);
  paint.highway(0, car, 'Exit');
  assert.deepEqual(signs, ['Exit']);
  assert.throws(() => paint.highway(NaN, car));
});
