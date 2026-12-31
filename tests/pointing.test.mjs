// Live pointers: what is sent while pointing, and how the others draw it.  node --test pointing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { pointing, heard, step } from '../campaigns/js/pointing.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
const sender = () => { const out = [], lit = []; return { out, lit, p: pointing({ spot: (x, y) => x > 1 ? null : { x, y, b: 'b' }, send: m => out.push(m), gap: () => 1000, shown: v => lit.push(!!v) }) }; };

test('nothing is sent until someone points', async () => {
  const { out, p } = sender(); for (let i = 0; i < 5; i++) { p.at(i / 10, 0.5); await wait(50); } assert.equal(out.length, 0);
});
test('about one message a second, holding the whole way, and one at the end', async () => {
  const { out, lit, p } = sender(); p.at(0, 0); p.start('key');
  for (let i = 1; i <= 45; i++) { p.at(i / 50, 0.5); await wait(50); } p.stop('key');
  assert.ok(out.length >= 3 && out.length <= 5, String(out.length)); assert.ok(out.at(-1).gone); assert.deepEqual(lit, [true, false]);
  assert.ok(out.flatMap(m => m.path).length > 15); assert.equal(out.at(-1).x, 0.9);
  await wait(200); assert.ok(!p.on());
});
test('leaving the map ends it, coming back starts it again', async () => {
  const { out, p } = sender(); p.at(0.2, 0.2); p.start('key'); p.at(5, 5); await wait(120); assert.ok(out.at(-1).gone); p.at(0.4, 0.4); await wait(120); assert.ok(!out.at(-1).gone); p.stop(); assert.ok(out.at(-1).gone);
});
test('the pointer follows the way instead of cutting across', () => {
  let c = heard(null, { x: 0, y: 0, path: [] }, 0); c = heard(c, { x: 0, y: 0, path: [[1, 0, 400], [1, 1, 400], [0, 1, 200]] }, 1000);
  assert.ok(step(c, 200, 1200)); assert.ok(Math.abs(c.x - 0.5) < 1e-9 && c.y === 0); step(c, 400, 1600); assert.ok(c.x === 1 && Math.abs(c.y - 0.5) < 1e-9); step(c, 400, 2000); assert.deepEqual([c.x, c.y], [0, 1]);
});
test('it goes to the end of its way before it disappears', () => {
  let c = heard(null, { x: 0, y: 0 }, 0); c = heard(c, { gone: true, x: 1, y: 0, path: [[1, 0, 500]] }, 100);
  assert.ok(step(c, 300, 400)); assert.ok(step(c, 300, 700)); assert.equal(c.x, 1); assert.ok(step(c, 100, 800)); assert.equal(step(c, 300, 1100), false);
});
test('nonsense from outside is left out', () => {
  assert.equal(heard(null, { gone: true }, 0), null); assert.equal(heard(null, { x: 'a', y: 2 }, 0), null);
  const c = heard(null, { x: 0.5, y: 0.5, path: [['x', 1, 1], [2, 0, 1], null, [0.6, 0.6, 1e9]] }, 0); assert.deepEqual([c.x, c.y], [0.6, 0.6]);
});
