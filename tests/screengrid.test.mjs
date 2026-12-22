// Where cards go on the GM screen (campaigns/js/screengrid.js). Needs nothing but node:
//   node --test screengrid.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { COLS, MIN, arrange, settle, group, placeAt, linkTo, takeOut, resizeTo, swap, nextTo } from '../campaigns/js/screengrid.js';

const high = c => c.h || 5;
const card = (id, x, c, y, h, l) => ({ id, x, c, y, h, ...l && { l } });
const at = (cards, id) => { const p = arrange(cards, high).get(id); return [p.x, p.c, p.y, p.h]; };

test('a card links to each side of another', () => {
  const page = () => [card('a', 20, 20, 0, 6), card('b', 0, 20, 30, 4)];
  const link = side => { const p = page(); assert.notEqual(linkTo(p, high, 'b', 'a', side), false); return p; };
  assert.deepEqual(at(link('r'), 'b'), [40, 20, 0, 4]);
  assert.deepEqual(at(link('l'), 'b'), [0, 20, 0, 4]);
  assert.deepEqual(at(link('b'), 'b'), [20, 20, 6, 4]);
  const top = link('t'); assert.deepEqual(at(top, 'b'), [20, 20, 0, 4]); assert.deepEqual(at(top, 'a'), [20, 20, 4, 6]);
});
test('without room beside it the two share the width, or the other one makes room', () => {
  const p = [card('a', 0, 60, 0, 6), card('b', 0, 60, 6, 4)]; linkTo(p, high, 'b', 'a', 'l');
  assert.deepEqual(at(p, 'b'), [0, 30, 0, 4]); assert.deepEqual(at(p, 'a'), [30, 30, 0, 6]);
  const q = [card('a', 0, 12, 0, 6), card('c', 12, 12, 0, 6), card('b', 0, 12, 6, 4)]; linkTo(q, high, 'b', 'a', 'l'); // at the edge of the page
  assert.deepEqual([at(q, 'b'), at(q, 'a'), at(q, 'c')], [[0, 12, 0, 4], [12, 12, 0, 6], [24, 12, 0, 6]]);
});
test('between two cards, the other one moves aside, or down when the row is full', () => {
  const p = [card('a', 0, 12, 0, 6), card('c', 12, 12, 0, 6), card('b', 0, 12, 9, 4)]; linkTo(p, high, 'b', 'a', 'r'); assert.deepEqual([at(p, 'a'), at(p, 'b'), at(p, 'c')], [[0, 12, 0, 6], [12, 12, 0, 4], [24, 12, 0, 6]]);
  const q = [card('a', 0, 20, 0, 6), card('c', 20, 40, 0, 6), card('b', 0, 20, 9, 4)]; linkTo(q, high, 'b', 'a', 'r'); assert.deepEqual([at(q, 'a'), at(q, 'b'), at(q, 'c')], [[0, 20, 0, 6], [20, 20, 0, 4], [20, 40, 4, 6]]);
  const r = [card('c', 0, 20, 0, 6), card('a', 20, 20, 0, 6), card('d', 40, 20, 0, 6), card('b', 0, 20, 9, 4)]; linkTo(r, high, 'b', 'a', 'l'); assert.deepEqual([at(r, 'b'), at(r, 'c')], [[0, 20, 0, 4], [0, 20, 4, 6]]);
});
test('linked cards follow growth, come along on a move, and close up when one is taken out', () => {
  const p = [card('a', 0, 20, 0, 6), card('b', 0, 20, 6, 4, ['a', 'b']), card('c', 0, 20, 10, 4, ['b', 'b'])];
  p[0].h = 9; assert.equal(at(p, 'c')[2], 13);
  placeAt(p, high, 'a', 40, 2); assert.deepEqual([at(p, 'a')[0], at(p, 'b')[0], at(p, 'c')[0], at(p, 'b')[2]], [40, 40, 40, 11]);
  const q = takeOut(p, high, 'b'); assert.equal(at(q, 'c')[2], 11); assert.deepEqual(q[1].l, ['a', 'b']);
  assert.deepEqual(at(takeOut(q, high, 'a'), 'c'), [40, 20, 2, 4]);
});
test('a card can be moved to another side of a card that is linked to it', () => {
  const p = [card('a', 0, 20, 0, 6), card('b', 0, 20, 6, 4, ['a', 'b'])]; linkTo(p, high, 'a', 'b', 'r'); assert.deepEqual([at(p, 'b'), at(p, 'a')], [[0, 20, 0, 4], [20, 20, 0, 6]]);
});
test('cards that were placed by themselves stay behind on a move', () => {
  const p = [card('a', 0, 20, 0, 6), card('b', 0, 20, 6, 4, ['a', 'b', 1])]; assert.equal(group(p, 'a').size, 1);
  placeAt(p, high, 'a', 30, 0); assert.deepEqual(at(p, 'b'), [0, 20, 0, 4]);
});
test('layouts saved before cards had places are filled in, with the same widths', () => {
  const p = [{ id: 'a' }, { id: 'b', w: 2 }, { id: 'c', h: 9 }, { id: 'd' }]; settle(p, high, 4);
  assert.deepEqual(p.map(c => c.c), [15, 30, 15, 15]); assert.deepEqual(at(p, 'd').slice(0, 3), [0, 15, 5]);
});
test('resizing moves a shared border while there is room', () => {
  const p = [card('a', 0, 30, 0, 6), card('b', 30, 30, 0, 6)]; resizeTo(p, high, 'a', 40, 8); assert.deepEqual([at(p, 'a'), at(p, 'b')], [[0, 40, 0, 8], [40, 20, 0, 6]]);
  resizeTo(p, high, 'a', 55, 8); assert.deepEqual([at(p, 'a')[1], at(p, 'b')[1], at(p, 'b')[2]], [55, 20, 8]);
});
test('whatever is done, no two cards overlap and none leaves the page', () => {
  let seed = 7, links = 0, stuck = 0; const R = n => { seed = seed * 16807 % 2147483647; return Math.floor(seed / 2147483647 * n); };
  for (let t = 0; t < 1500; t++) {
    let p = Array.from({ length: 2 + R(9) }, (_, i) => ({ id: 'c' + i, w: R(3), ...R(2) && { h: 3 + R(8) } })); settle(p, high, 1 + R(6));
    for (let k = 0; k < 12; k++) {
      const a = p[R(p.length)].id, b = p[R(p.length)].id, op = R(6);
      if (op === 0) placeAt(p, high, a, R(60), R(30));
      else if (op === 1 && a !== b) { const s = 'tblr'[R(4)]; if (linkTo(p, high, a, b, s)) { links++; const m = arrange(p, high), A = m.get(a), B = m.get(b); if (s === 'b' ? A.y === B.y + B.h && A.x === B.x : s === 't' ? B.y === A.y + A.h && A.x === B.x : A.y === B.y && (s === 'r' ? A.x === B.x + B.c : B.x === A.x + A.c)) stuck++; } }
      else if (op === 2 && p.length > 2) p = takeOut(p, high, a);
      else if (op === 3) resizeTo(p, high, a, 5 + R(50), 3 + R(10));
      else if (op === 4 && a !== b) swap(p, a, b);
      else nextTo(p, high, a, 'lrtb'[R(4)]);
      const v = [...arrange(p, high).values()]; assert.equal(v.length, p.length);
      v.forEach((s, i) => {
        assert.ok(Number.isInteger(s.x) && s.x >= 0 && s.c >= MIN && s.x + s.c <= COLS && s.y >= 0);
        for (const o of v.slice(i + 1)) assert.ok(s.x >= o.x + o.c || o.x >= s.x + s.c || s.y >= o.y + o.h || o.y >= s.y + s.h, 'overlap');
      });
    }
  }
  assert.ok(stuck / links > 0.9, `${stuck} of ${links} links put the card on the side that was asked for`);
});
