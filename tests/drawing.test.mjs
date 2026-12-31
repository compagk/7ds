// Drawing on the map: what is sent and what is kept.  node --test drawing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
const ears = {}; globalThis.addEventListener = (k, f) => (ears[k] = f); globalThis.removeEventListener = k => { delete ears[k]; };
const { drawings, tidy, readLines } = await import('../campaigns/js/drawing.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const make = () => { const out = []; const d = drawings({ spot: (x, y) => x > 1000 ? null : { x: x / 1000, y: y / 1000, b: 'b' }, send: m => out.push(m), who: () => ({ u: 'me', name: 'Me', color: '#112233' }), gap: () => 300, changed: () => {} }); return { d, out }; };
let clock = 0; const ev = (x, y) => ({ pointerId: 1, clientX: x, clientY: y, timeStamp: clock += 20 });
const line = (d, y, n = 20) => { d.down(ev(100, y)); for (let i = 1; i <= n; i++) ears.pointermove(ev(100 + i * 10, y + (i % 2) * 30)); ears.pointerup(ev(100 + n * 10, y)); };

test('one message for a whole line, sent when it is let go', () => {
  const { d, out } = make(); d.down(ev(100, 100)); for (let i = 1; i < 30; i++) ears.pointermove(ev(100 + i * 10, 100)); assert.equal(out.length, 0); assert.equal(d.on('b').length, 1);
  ears.pointerup(ev(400, 100)); assert.equal(out.length, 1); assert.equal(out[0].s[0].length, 2, 'a straight line needs two spots'); assert.equal(d.on('b').length, 1); d.close();
});
test('a click draws nothing', () => { const { d, out } = make(); d.down(ev(5, 5)); ears.pointermove(ev(7, 6)); ears.pointerup(ev(7, 6)); assert.equal(out.length, 0); assert.equal(d.on('b').length, 0); assert.ok(!ears.pointermove); d.close(); });
test('quick scribbles go together', async () => { const { d, out } = make(); for (let i = 0; i < 6; i++) line(d, 100 + i * 50); assert.equal(out.length, 1); await wait(400); assert.equal(out.length, 2); assert.equal(out[1].s.length, 5); d.close(); });
test('tidying keeps the shape and the limit', () => {
  const c = Array.from({ length: 2000 }, (_, i) => [0.5 + 0.3 * Math.cos(i / 318), 0.5 + 0.3 * Math.sin(i / 318)]), t = tidy(c); assert.ok(t.length <= 100 && t.length > 12, String(t.length));
  for (const [x, y] of t) assert.ok(Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.3) < 1e-3); assert.ok(JSON.stringify(tidy(Array.from({ length: 3000 }, () => [Math.random(), Math.random()]))).length < 2000);
});
test('others: kept, wiped, and nonsense left out', () => {
  const { d } = make(); d.heard({ u: 'x', b: 'b', name: 'X', color: 'red;}', s: [[[0, 0], [1, 1]], [[2, 0], ['a', 1]], null, [[0.1, 0.1]]] }); assert.equal(d.on('b').length, 1); assert.equal(d.on('b')[0].color, '#2b6cb0'); assert.equal(d.on('c').length, 0);
  d.heard({ u: 'y', b: 'b', s: [[[0, 0], [1, 1]]] }); d.heard({ u: 'x', b: 'b', clear: 'mine' }); assert.deepEqual(d.on('b').map(l => l.u), ['y']); d.heard({ u: 'g', b: 'b', clear: 'all' }); assert.equal(d.on('b').length, 0);
  assert.deepEqual(readLines('no'), []); d.heard(null); d.heard({}); d.close();
});
