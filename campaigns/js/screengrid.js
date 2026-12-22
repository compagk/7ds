// Where the cards of a GM screen page go. (No page or database in here: it only works out places.)
// The page is COLS columns wide whatever the monitor, and as long as it needs to be, in rows.
// A card's place is x (first column), c (columns wide), h (rows high; without it, as high as its
// content) and either y (row) or a link l: [other card's id, side], which keeps it on the top row of
// that card's left ('l') or right ('r') side, or right below it ('b'). A linked card follows the
// other one when that grows, and comes along when it is dragged. A link with a third entry, 1, is a
// loose one, made when a card is placed by itself: it follows growth but stays behind on a drag.
// Cards never overlap: whatever is in the way moves down.
export const COLS = 60, MIN = 10;

const across = (a, b) => a.x < b.x + b.c && b.x < a.x + a.c;
const beside = (a, b) => a.y < b.y + b.h && b.y < a.y + a.h;
const by = (cards, id) => cards.find(c => c.id === id);
const clampX = c => { c.c = Math.max(MIN, Math.min(COLS, c.c)); c.x = Math.max(0, Math.min(COLS - c.c, c.x)); };
const setLink = (c, l) => { if (l) c.l = l; else delete c.l; };

// The place of every card: a Map of id → { x, c, y, h }. high(card) is its height in rows.
export function arrange(cards, high) {
  const at = new Map(), wait = cards.filter(c => c.x != null), done = [];
  const want = c => {
    if (!c.l || !wait.concat(done).some(o => o.id === c.l[0])) return c.y || 0;
    const t = at.get(c.l[0]); return t ? (c.l[1] === 'b' ? t.y + t.h : t.y) : null; // null: the other one comes first
  };
  while (wait.length) {
    let best = null;
    for (const c of wait) { const y = want(c); if (y != null && (!best || y < best.y || (y === best.y && c.x < best.c.x))) best = { c, y }; }
    best ||= { c: wait[0], y: wait[0].y || 0 }; // (links in a circle: treat one as loose)
    const { c } = best, p = { x: c.x, c: c.c, y: best.y, h: high(c) };
    for (let hit; (hit = done.find(o => across(p, at.get(o.id)) && beside(p, at.get(o.id))));) p.y = at.get(hit.id).y + at.get(hit.id).h;
    at.set(c.id, p); done.push(c); wait.splice(wait.indexOf(c), 1);
  }
  return at;
}

// Gives cards that have no place yet one: below the shortest column, linked to the card above.
// `per` = how many cards of ordinary width go side by side. (w = 1 to 3 such widths.)
export function settle(cards, high, per) {
  const unit = COLS / per;
  for (const c of cards) {
    if (c.x != null) continue;
    const at = arrange(cards, high), wide = Math.min(per, c.w || 1);
    let best = null;
    for (let s = 0; s + wide <= per; s++) {
      const p = { x: s * unit, c: wide * unit }; let y = 0, above = null;
      for (const [id, o] of at) if (across(p, o) && o.y + o.h > y) { y = o.y + o.h; above = id; }
      if (!best || y < best.y) best = { ...p, y, above };
    }
    Object.assign(c, { x: best.x, c: best.c, y: best.y }); setLink(c, best.above && [best.above, 'b', 1]);
  }
}

// The card and everything firmly linked to it, directly or through others: what a drag moves.
export function group(cards, id) {
  const g = new Set([id]);
  for (let n = 0; n !== g.size;) { n = g.size; for (const c of cards) if (c.l && !c.l[2] && g.has(c.l[0])) g.add(c.id); }
  return g;
}
const follow = (cards, g, id, dx) => { for (const c of cards) if (g.has(c.id) && c.id !== id) { c.x += dx; clampX(c); } };
// The cards in g leave their place, row y: what was linked to them takes it over.
function leave(cards, g, y) {
  for (const o of cards) {
    if (g.has(o.id) || !o.l || !g.has(o.l[0])) continue;
    let l = o.l, loose = l[2];
    while (l && g.has(l[0])) { l = by(cards, l[0])?.l; loose ||= l?.[2]; }
    setLink(o, l && (loose ? [l[0], l[1], 1] : [l[0], l[1]])); o.y = y;
  }
}

// Puts a card on its own at a column and row. What is linked to it comes along.
export function placeAt(cards, high, id, x, y) {
  const c = by(cards, id), from = c.x, g = group(cards, id);
  leave(cards, g, arrange(cards, high).get(id).y);
  c.x = x; c.y = Math.max(0, y); delete c.l; clampX(c); follow(cards, g, id, c.x - from);
}

// Whether card c hangs, through any number of links, on the card `id`.
function leadsTo(cards, c, id) { for (let n = 0; c?.l && n < cards.length; n++) { if (c.l[0] === id) return true; c = by(cards, c.l[0]); } return false; }

// Makes room of new card c's width beside card t. Free room is used first, c getting a bit narrower
// if need be. Otherwise what stands there moves aside, or below card `under` when the row is full.
function clear(cards, at, t, side, under, c) {
  const T = at.get(t.id), right = side === 'r', gap = o => right ? o.x - T.x - T.c : T.x - o.x - o.c, beyond = o => right ? COLS - o.x - o.c : o.x;
  const there = cards.filter(o => o !== t && at.has(o.id) && beside(at.get(o.id), T) && gap(at.get(o.id)) >= 0).map(o => [o, at.get(o.id)]);
  const free = Math.min(COLS, ...there.map(([, p]) => gap(p)));
  if (free >= MIN) { c.c = Math.min(c.c, free); return true; }
  if (there.some(([o]) => leadsTo(cards, t, o.id))) return false;
  const aside = Math.min(...there.map(([, p]) => beyond(p))) >= c.c - free;
  for (const [o, p] of there) {
    if (!aside && gap(p) >= c.c) continue;
    const firm = o.l && !o.l[2], here = firm && o.l[0] === t.id;
    if (aside) { o.x += right ? c.c - free : free - c.c; if (here) o.l = [under, o.l[1]]; } else if (here || !firm) o.l = here ? [under, 'b'] : [under, 'b', 1];
  }
  return true;
}

// Links a card to one side of another: 't', 'b', 'l' or 'r'. Above or below, it takes the other
// card's width. Beside it, it uses the free room there; what is in the way moves aside, or down when
// the row is full. At the edge of the page the
// other card makes room, and when that is as wide as the page the two share its width. Returns false when
// that would make them too narrow.
export function linkTo(cards, high, id, to, side) {
  const c = by(cards, id), t = by(cards, to); if (!c || !t || c === t) return false;
  let g = group(cards, id); if (g.has(to)) g = new Set([id]); // onto one of its own: only this card moves
  const from = c.x; leave(cards, g, arrange(cards, high).get(id).y);
  const at = arrange(cards.filter(o => !g.has(o.id)), high), T = at.get(to); // as it is without the moving cards
  if (side === 'b' || side === 't') {
    if (side === 'b') { for (const o of cards) if (o !== c && !g.has(o.id) && o.l?.[0] === to && o.l[1] === 'b' && across(o, t)) o.l = o.l[2] ? [id, 'b', 1] : [id, 'b']; c.l = [to, 'b']; }
    else { setLink(c, t.l); t.l = [id, 'b']; }
    c.x = t.x; c.c = t.c; c.y = T.y;
  } else {
    const edge = { l: T.x, r: COLS - T.x - T.c }, away = side === 'l' ? 'r' : 'l';
    if (edge[side] >= MIN) { // it goes on that side
      c.c = Math.min(c.c, edge[side]);
      if (!clear(cards, at, t, side, id, c)) return false;
    } else if (edge[away] >= MIN) { // the edge of the page: the other card makes room
      c.c = Math.min(c.c, edge[away]);
      if (!clear(cards, at, t, away, to, c)) return false;
      t.x += side === 'l' ? c.c : -c.c;
    } else if (t.c >= 2 * MIN) { c.c = Math.floor(t.c / 2); t.c -= c.c; if (side === 'l') t.x += c.c; }
    else return false;
    c.x = side === 'r' ? t.x + t.c : t.x - c.c;
    c.l = [to, side]; c.y = T.y;
  }
  follow(cards, g, id, c.x - from);
  return true;
}

// Takes a card off the page; what was linked to it takes over its place.
export function takeOut(cards, high, id) {
  const c = by(cards, id); leave(cards, new Set([id]), arrange(cards, high).get(id).y);
  return cards.filter(o => o !== c);
}

// Changes a card's size. Cards touching its right side share the border: they give or take room. When
// they can't give enough, they keep their size and move down.
export function resizeTo(cards, high, id, wide, h) {
  const c = by(cards, id), at = arrange(cards, high), T = at.get(id), end = T.x + T.c;
  const touch = cards.filter(o => o !== c && at.get(o.id).x === end && beside(at.get(o.id), T));
  const d = Math.min(Math.max(MIN, wide) - c.c, COLS - end);
  c.c += d; if (touch.every(o => o.c - d >= MIN)) for (const o of touch) { o.x += d; o.c -= d; }
  if (h) c.h = h; else delete c.h;
}

// Two cards trade places.
export function swap(cards, a, b) {
  const A = by(cards, a), B = by(cards, b), pa = { x: A.x, c: A.c, y: A.y, l: A.l }, pb = { x: B.x, c: B.c, y: B.y, l: B.l };
  Object.assign(A, pb); Object.assign(B, pa);
  for (const c of cards) if (!c.l) delete c.l; else if (c.l[0] === a) c.l = [b, ...c.l.slice(1)]; else if (c.l[0] === b) c.l = [a, ...c.l.slice(1)];
}
// The nearest card in a direction ('l', 'r', 't' or 'b'), or undefined.
export function nextTo(cards, high, id, dir) {
  const at = arrange(cards, high), T = at.get(id), side = dir === 'l' || dir === 'r';
  const gap = o => ({ l: T.x - o.x - o.c, r: o.x - T.x - T.c, t: T.y - o.y - o.h, b: o.y - T.y - T.h })[dir];
  return cards.filter(c => c.id !== id && gap(at.get(c.id)) >= 0 && (side ? beside : across)(at.get(c.id), T))
    .sort((p, q) => { const P = at.get(p.id), Q = at.get(q.id); return gap(P) - gap(Q) || (side ? P.y - Q.y : P.x - Q.x); })[0]?.id;
}
