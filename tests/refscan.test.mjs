// What counts as a mention of a page or a handout, and what does not. Needs nothing else running.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageRefs, codeRefs, titleRefs, namedAround, PH, AB, GM, GC } from '../campaigns/js/refscan.js';
const L = { doc: AB, letters: true };
const got = (t, o) => pageRefs(t, o).map(r => [t.slice(r.i, r.j), r.doc, r.page]);

test('pages with and without the name of a book', () => {
  assert.deepEqual(got('See page 12.', { doc: PH }), [['page 12', PH, 12]]);
  assert.deepEqual(got('See page 12.'), []);
  assert.deepEqual(got('Player maps · Adventure Book, page 203'), [['Adventure Book, page 203', AB, 203]]);
  assert.deepEqual(got('From GM Reference Manual p.16. Water'), [['GM Reference Manual p.16', GM, 16]]);
  assert.deepEqual(got('check page 99 of the Player Handbook first', L), [['page 99', PH, 99]]);
  assert.deepEqual(got('Pages 20–25 give details', { doc: PH }), [['Pages 20–25', PH, 20]]);
});
test('short forms', () => {
  assert.deepEqual(got('on PH11 and 88–89. Ask'), [['PH11', PH, 11], ['88–89', PH, 88]]);
  assert.deepEqual(got('beneath lighthouse; GM23–26. E', L), [['GM23–26', GM, 23]]);
  assert.deepEqual(got('Follow A 12 and A 19–25.', L), [['A 12', AB, 12], ['A 19–25', AB, 19]]);
  assert.deepEqual(got('turn to C 148.', L), [['C 148', GC, 148]]);
  assert.deepEqual(got('A 375 A 377', L), [['A 375', AB, 375], ['A 377', AB, 377]]);
  assert.deepEqual(got('Map 199', { ...L, cell: true }), [['Map 199', AB, 199]]);
});
test('lists of pages, but not things being counted', () => {
  assert.deepEqual(got('Handbook pages 64–69 and 95 for the crew'), [['Handbook pages 64–69', PH, 64], ['95', PH, 95]]);
  assert.deepEqual(got(' and 93. Named', { tail: PH }), [['93', PH, 93]]);
  assert.deepEqual(got('page 12 and 3 guards', { doc: PH }), [['page 12', PH, 12]]);
});
test('dice, distances and prices are left alone', () => {
  for (const t of ['A 5 or 6 restores it.', 'with a death save. A 10–19 succeeds', 'A 200-Crown deposit', 'needs a 12', 'PH-004 is the journal', 'page 12-foot', 'C2', 'grade A 5 ft', 'Sails 60']) assert.deepEqual(got(t, L), [], t);
  assert.deepEqual(got('ask the GM 3 times'), []);
});
test('codes, titles and names around a link', () => {
  assert.deepEqual(codeRefs('T03B, MAP-DS-04 • Kit 7 and NPC-DS-016, GS-DS-001, PH-004').map(r => r.code), ['T03B', 'MAP-DS-04', 'Kit 7', 'PH-004']);
  assert.equal(titleRefs('Share The Price of Binding now', ['The Price of Binding']).length, 1);
  assert.equal(titleRefs('Ship Ledgers', ['Ship Ledger']).length, 0);
  assert.equal(namedAround('see Adventure Book ', ''), AB); assert.equal(namedAround('check ', ' of the Player Handbook first'), PH); assert.equal(namedAround('see ', ' for'), null);
});
