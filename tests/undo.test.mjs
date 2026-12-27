// The list behind Ctrl+Z on the tabletop (no server needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { changeList, difference, same, wordFor } from '../campaigns/js/undo.js';

test('values from the database compare equal despite rounding and key order', () => {
  assert.ok(same(0.525, 0.52500004)); assert.ok(!same(0.525, 0.53)); assert.ok(same(null, undefined)); assert.ok(!same(false, null));
  assert.ok(same([{ x: 0, y: 1, w: 2 }], [{ w: 2, y: 1, x: 0 }])); assert.ok(!same([{ x: 0 }], [])); assert.ok(!same([], {}.x));
});
test('only what really changed is kept', () => {
  assert.deepEqual(difference({ x: 0.1, y: 0.2, size: 1 }, { x: 0.3, y: 0.2 }), { before: { x: 0.1, y: 0.2 }, after: { x: 0.3, y: 0.2 } });
  assert.equal(difference({ x: 0.1 }, { x: 0.1 }), null);
  assert.equal(wordFor({ x: 1, size: 2 }), 'resizing'); assert.equal(wordFor({ label: 'a' }), 'changing');
});
test('each board has its own newest change, and changes that never got saved are skipped', () => {
  const l = changeList(), c = (board, name, steps = [1]) => l.add({ board, name, steps });
  c('a', 1); c('b', 2); c('a', 3, []); const four = c('a', 4); l.drop(four);
  assert.equal(l.take('a').name, 1); assert.equal(l.take('a'), null); assert.equal(l.take('b').name, 2);
});
