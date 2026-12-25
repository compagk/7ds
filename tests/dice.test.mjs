// The dice on their own: shapes, numbering, and throws that end the way the server rolled.  node --test dice.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { shape, throwDice, turnTo, shows, gather, LABELS, SIZE, FRAME } from '../campaigns/js/dicephysics.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const spun = (q, v) => qmul(qmul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]).slice(0, 3);
const chance = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const KINDS = [4, 6, 8, 10, 12, 20];

test('every die has each number once, and opposite faces add up to the same', () => {
  for (const n of KINDS) {
    const f = shape(n).faces, l = LABELS[n], low = n === 10 ? 0 : 1; assert.equal(f.length, n);
    assert.deepEqual([...l].sort((a, b) => a - b), [...Array(n)].map((_, i) => i + low));
    if (n === 4) continue;
    f.forEach((a, i) => { const j = f.findIndex(b => dot(a.n, b.n) < -.9999); assert.ok(j >= 0); assert.equal(l[i] + l[j], n === 10 ? 9 : n + 1, `d${n}`); });
  }
});
test('turning one face to where another is lays the die onto itself', () => {
  for (const n of KINDS) { const s = shape(n);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const q = turnTo(n, a, b);
      for (const v of s.verts) { const w = spun(q, v); assert.ok(s.verts.some(u => Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2]) < 1e-4), `d${n} ${a} to ${b}`); }
      assert.ok(dot(spun(q, s.faces[a].n), s.faces[b].n) > .9999); } }
});
test('a throw ends with the wanted number up, flat on the table, in sight and not inside another die', () => {
  const rnd = chance(11), wide = { x0: -11, x1: 11, y0: -6.5, y1: 6.5 }, phone = { x0: -4.2, x1: 4.2, y0: -9, y1: 9 };
  for (const [box, list] of [[wide, [20]], [wide, [4, 6, 8, 10, 12, 20]], [wide, [6, 6, 6, 6, 6, 6, 6, 6]], [phone, [20, 20]], [phone, [10, 10]]]) for (let i = 0; i < 12; i++) {
    const dice = list.map(sides => ({ sides, size: SIZE[sides] || 1 })), r = throwDice(dice, box, { rnd, ms: 1e4 }), end = r.track.at(-1);
    assert.equal(r.bad, 0); assert.ok(r.time > .3 && r.time < 3.4, 'takes ' + r.time); assert.ok(Math.abs(r.track.length * FRAME - r.time) < .03); assert.ok(r.hits.length);
    dice.forEach((d, k) => {
      const s = shape(d.sides), p = end.subarray(k * 7, k * 7 + 3), want = Math.floor(rnd() * d.sides), q = qmul([...end.subarray(k * 7 + 3, k * 7 + 7)], turnTo(d.sides, want, r.rest[k].face)), up = shows(d.sides, q);
      assert.equal(up.face, want); assert.ok(up.flat > .999);
      assert.ok(Math.abs(p[2] - s.inner * d.size) < .07, 'on the table'); assert.ok(p[0] > box.x0 && p[0] < box.x1 && p[1] > box.y0 && p[1] < box.y1, 'in sight');
      dice.forEach((e, m) => { if (m <= k) return; const o = end.subarray(m * 7, m * 7 + 3); assert.ok(Math.hypot(p[0] - o[0], p[1] - o[1]) > (s.inner * d.size + shape(e.sides).inner * e.size) * .93, 'apart'); });
    });
  }
});
test('too many dice for the table still end flat', () => {
  const dice = Array(14).fill({ sides: 6, size: 1.08 }), r = throwDice(dice, { x0: -4, x1: 4, y0: -5, y1: 5 }, { rnd: chance(5) }), end = r.track.at(-1);
  dice.forEach((_, k) => assert.ok(shows(6, [...end.subarray(k * 7 + 3, k * 7 + 7)]).flat > .999));
});
test('dice gathered in the middle keep their number, stand upright, in order, apart and within the width', () => {
  const rnd = chance(3);
  for (const wide of [22, 8]) for (let n = 1; n <= 14; n++) {
    const dice = Array.from({ length: n }, () => { const sides = KINDS[Math.floor(rnd() * 6)], size = SIZE[sides] || 1, face = Math.floor(rnd() * sides), r = throwDice([{ sides, size }], { x0: -9, x1: 9, y0: -6, y1: 6 }, { rnd, ms: 0 }); return { sides, size, face, q: qmul([...r.track.at(-1).subarray(3, 7)], turnTo(sides, face, r.rest[0].face)) }; });
    const out = gather(dice, wide); assert.ok(Math.abs(out.reduce((a, x) => a + x.p[1], 0)) < 2.6 * n);
    out.forEach((x, i) => { const d = dice[i], up = shows(d.sides, x.q); assert.equal(up.face, d.face); assert.ok(up.flat > .999); assert.ok(Math.abs(x.p[0]) < wide / 2);
      if (d.sides !== 4) { const b = spun(x.q, shape(d.sides).faces[d.face].b); assert.ok(Math.abs(b[0]) < .03 && b[1] > .5, 'upright'); }
      if (i) assert.ok(out[i - 1].p[1] > x.p[1] + 1 || out[i - 1].p[0] < x.p[0] - 2); });
  }
});
