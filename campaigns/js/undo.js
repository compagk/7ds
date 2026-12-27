// Ctrl+Z on the tabletop: what this person changed at the table, newest last, and how to take it back.
// This file only keeps the list and compares; tabletop.js records the changes and saves the way back.
// It lasts as long as the table is open.
//
// A change is { board, name, steps }. A step is one of
//   { part, id, before, after }   fields of a token ('tokens'), a scenery piece ('props') or the board ('boards')
//   { part, added: [id] }         pieces that were put down
//   { part, removed: [row] }      pieces that were taken off, as they were
//   { dial: [id, n, step] }       a ring somebody turned
//   { turned: row }               the board was turned a quarter; row = how the board was before
const MOST = 100;

// The same value, give or take the rounding of the database (which also hands back keys in its own order).
export function same(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-4;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return (a ?? null) === (b ?? null);
  const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => same(a[x], b[x]));
}

// The part of a change that is really different from how the piece was: { before, after }, or null.
export function difference(was, row) {
  const before = {}, after = {};
  const moved = ['x', 'y'].some(k => k in row && !same(was[k], row[k])); // a place is always both numbers
  for (const k in row) if (!same(was[k], row[k]) || (moved && (k === 'x' || k === 'y'))) { before[k] = was[k] ?? null; after[k] = row[k]; }
  return Object.keys(after).length ? { before, after } : null;
}

// What a change to these fields is called.
const WORDS = [['size', 'resizing'], ['x', 'moving'], ['y', 'moving'], ['turn', 'turning'], ['lift', 'raising or lowering'], ['hidden', 'hiding or showing'], ['locked', 'locking or unlocking'], ['is_open', 'opening or closing'], ['dials', 'turning the rings of'], ['link_board', 'linking']];
export const wordFor = row => WORDS.find(([k]) => k in row)?.[1] || 'changing';

export function changeList() {
  const all = [];
  return {
    add(c) { all.push(c); if (all.length > MOST) all.shift(); return c; },
    drop(c) { const i = all.indexOf(c); if (i >= 0) all.splice(i, 1); }, // it was never saved
    // The newest change on this board, taken off the list.
    take(board) { const i = all.findLastIndex(c => c.board === board && c.steps.length); return i < 0 ? null : all.splice(i, 1)[0]; },
  };
}
