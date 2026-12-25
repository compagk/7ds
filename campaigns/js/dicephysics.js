// How dice behave: their shapes, and a small physics engine that throws them. Gravity, spin, friction,
// bounces off the table, off the edges of the screen and off each other are all worked out before
// anything is drawn; dice3d.js then plays the throw back. No three.js in here, so it can be tested alone.
//
// The throw never decides a roll. It says which face a die came to rest on, and `turnTo` gives the turn
// that puts the wanted number on that face: dice are regular, so the throw looks and behaves the same.
//
// Sizes are in die sizes (1 = centre to corner of a d20); the table is z = 0 and up is +z.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const mean = l => l.reduce((a, p) => add(a, p, 1 / l.length), [0, 0, 0]);

// ------------------------------------------------------------------ die shapes
// A face: its corners (counter-clockwise seen from outside), centre c, normal n, which way its number's
// top points (b) and which way the number reads (t).
function face(pts, n, top) {
  const c = mean(pts), d = sub(top, c), b = unit(add(d, n, -dot(d, n)));
  return { pts, n, c, b, t: cross(b, n), d: dot(c, n) };
}
function faces(verts, normals, up = 'corner') {
  const V = verts.map(unit);
  return normals.map(nv => {
    const n = unit(nv), far = Math.max(...V.map(v => dot(v, n))), on = V.filter(v => dot(v, n) > far - 1e-4), c = mean(on);
    const t0 = unit(sub(on[0], c)), b0 = cross(n, t0), at = p => { const d = sub(p, c); return Math.atan2(dot(d, b0), dot(d, t0)); };
    on.sort((p, q) => at(p) - at(q));
    return face(on, n, up === 'edge' ? mean([on[0], on[1]]) : on[0]);
  });
}
function facesOf(sides) {
  const cube = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) cube.push([x, y, z]);
  const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  if (sides === 4) { const v = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]]; return faces(v, v.map(p => p.map(x => -x))); } // face i lies opposite corner i
  if (sides === 6) return faces(cube, axes, 'edge');
  if (sides === 8) return faces(axes, cube);
  if (sides === 10) { // kite faces around a ring that zigzags
    const e = 0.12, H = e * (1 + Math.cos(Math.PI / 5)) / (1 - Math.cos(Math.PI / 5)), ring = (k, z) => [Math.cos(k * 2 * Math.PI / 5), Math.sin(k * 2 * Math.PI / 5), z];
    const out = [], kite = (tip, a, m, b) => { let p = [tip, a, m, b], n = unit(cross(sub(a, tip), sub(b, tip))); if (dot(n, m) < 0) { p = [tip, b, m, a]; n = n.map(x => -x); } out.push(face(p, n, tip)); };
    for (let k = 0; k < 5; k++) { kite([0, 0, H], ring(k, e), ring(k + .5, -e), ring(k + 1, e)); kite([0, 0, -H], ring(k + .5, -e), ring(k + 1, e), ring(k + 1.5, -e)); }
    return out;
  }
  const g = (1 + Math.sqrt(5)) / 2, ico = [], dod = [...cube];
  for (const a of [-1, 1]) for (const b of [-1, 1]) { ico.push([0, a, b * g], [a, b * g, 0], [b * g, 0, a]); dod.push([0, a * g, b / g], [a / g, 0, b * g], [a * g, b / g, 0]); }
  return sides === 12 ? faces(dod, ico) : faces(ico, dod);
}
const WEIGHT = { 4: .134, 6: .222, 8: .2, 10: .22, 12: .3, 20: .3 }; // how hard each shape is to spin (moment of inertia)
const kept = new Map();
/** The shape of a die: faces, corners, points to test for touching, and how far its corners reach. */
export function shape(sides) {
  if (kept.has(sides)) return kept.get(sides);
  const fs = facesOf(sides), near = (l, p) => l.findIndex(q => Math.hypot(...sub(p, q)) < 1e-4), verts = [], mids = [];
  for (const f of fs) f.pts.forEach((p, i) => { if (near(verts, p) < 0) verts.push(p); const m = mean([p, f.pts[(i + 1) % f.pts.length]]); if (near(mids, m) < 0) mids.push(m); });
  const s = { sides, faces: fs, verts, touch: [...verts, ...mids], inner: Math.min(...fs.map(f => f.d)), reach: Math.max(...verts.map(v => Math.hypot(...v))), weight: WEIGHT[sides] };
  kept.set(sides, s); return s;
}

// The number on each face. As on real dice, opposite faces add up to the same (21 on a d20) and high
// and low are spread around. A d10 shows 0 for ten; the percentile die 00 to 90; a d4 has its numbers
// at the corners, and the corner on top counts (here: the number of the face it lies on).
export const LABELS = { 4: [1, 2, 3, 4], 6: [3, 4, 1, 6, 2, 5], 8: [7, 4, 3, 8, 1, 6, 5, 2], 10: [5, 0, 6, 7, 1, 4, 9, 3, 2, 8], 12: [7, 1, 11, 9, 3, 5, 4, 10, 8, 6, 12, 2],
  20: [1, 19, 16, 9, 12, 5, 2, 20, 7, 18, 8, 17, 6, 10, 4, 15, 11, 14, 3, 13] };
LABELS['%'] = LABELS[10].map(n => n + '0');
export const SIZE = { 4: 1.2, 6: 1.08, 8: 1.02 }; // the others are 1

// Turns are [x, y, z, w].
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qunit = q => { const l = Math.hypot(...q); return q.map(x => x / l); };
function matrix(q, m = new Float64Array(9)) {
  const [x, y, z, w] = q;
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w);
  m[3] = 2 * (x * y + z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - x * w);
  m[6] = 2 * (x * z - y * w); m[7] = 2 * (y * z + x * w); m[8] = 1 - 2 * (x * x + y * y); return m;
}
const spun = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
function qOf(m) { // from a turning matrix (row by row)
  const tr = m[0] + m[4] + m[8];
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
  if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
  if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
  const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s];
}
/** The turn that lays face `from` where face `to` is. It lays the whole die onto itself. */
export function turnTo(sides, from, to) {
  const a = shape(sides).faces[from], b = shape(sides).faces[to], m = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(b.t[i] * a.t[j] + b.b[i] * a.b[j] + b.n[i] * a.n[j]);
  return qunit(qOf(m));
}
/** Which face a die shows: the one on top, or for a d4 the one it lies on (its number is the corner on top). */
export function shows(sides, q) {
  const m = matrix(q), way = sides === 4 ? -1 : 1; let best = 0, up = -2;
  shape(sides).faces.forEach((f, i) => { const z = way * (m[6] * f.n[0] + m[7] * f.n[1] + m[8] * f.n[2]); if (z > up) { up = z; best = i; } });
  return { face: best, flat: up };
}

/** Where dice that lie still are gathered to be read: rows around the middle, in the order rolled, each turned
 *  so that its number stands upright. dice: [{ sides, size, face: the one that counts, q: its turn now }]; wide: room for a row. */
export function gather(dice, wide) {
  const gap = 2.55, n = dice.length, most = Math.max(1, Math.floor(wide / gap)), rows = Math.ceil(n / most), long = Math.ceil(n / rows);
  return dice.map((d, i) => {
    const row = Math.floor(i / long), here = Math.min(long, n - row * long), s = shape(d.sides), m = matrix(d.q);
    // (a d4 has no face on top: the side that reads best from the front is turned to the front)
    let top = spun(m, s.faces[d.face].b);
    if (d.sides === 4) { const side = s.faces.filter((_, j) => j !== d.face).map(f => spun(m, f.n)).sort((a, b) => a[1] - b[1])[0]; top = [-side[0], -side[1], 0]; }
    const a = Math.atan2(top[0], top[1]) / 2; // the turn about the upright axis that brings it to face up the screen
    return { p: [(i % long - (here - 1) / 2) * gap, ((rows - 1) / 2 - row) * gap, s.inner * d.size], q: qmul([0, 0, Math.sin(a), Math.cos(a)], d.q) };
  });
}

// ------------------------------------------------------------------ the throw
const STEP = 1 / 240, KEEP = 2, G = 105;                      // one step; every 2nd is kept for drawing; gravity
const FLOOR = { bounce: .46, grip: .34 }, WALL = { bounce: .55, grip: .08 }, DIE = { bounce: .5, grip: .12 };
export const FRAME = STEP * KEEP;

// One throw. dice: [{ sides, size }]; box: { x0, x1, y0, y1 } the part of the table in sight.
function once(dice, box, from, rnd, longest) {
  const N = dice.length, mid = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], span = Math.hypot(box.x1 - box.x0, box.y1 - box.y0);
  const start = [mid[0] + from[0] * ((box.x1 - box.x0) / 2 + 2.5), mid[1] + from[1] * ((box.y1 - box.y0) / 2 + 2.5)];
  const aim = [mid[0] + (rnd() - .5) * span * .12, mid[1] + (rnd() - .5) * span * .1], way = Math.atan2(aim[1] - start[1], aim[0] - start[0]), far = Math.hypot(aim[0] - start[0], aim[1] - start[1]);
  const speed = Math.min(62, 13 + far * 1.75);
  // They leave the hand together: a loose clump, each with its own spin, mostly tumbling forward.
  const across = Math.ceil(Math.sqrt(N)), B = dice.map((d, i) => {
    const s = shape(d.sides), k = d.size, u = (i % across - (across - 1) / 2) * 2.5, back = Math.floor(i / across) * 2.7, a = way + (rnd() - .5) * .22, v = speed * (.88 + rnd() * .24);
    const p = [start[0] - Math.cos(way) * back - Math.sin(way) * u, start[1] - Math.sin(way) * back + Math.cos(way) * u, 4 + rnd() * 2];
    const spin = v * (.45 + rnd() * .35), wild = 11;
    return { s, k, p, v: [Math.cos(a) * v, Math.sin(a) * v, 3 + rnd() * 7], w: [-Math.sin(a) * spin + (rnd() - .5) * wild, Math.cos(a) * spin + (rnd() - .5) * wild, (rnd() - .5) * wild],
      q: qunit([rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5]), m: new Float64Array(9), ii: 1 / (s.weight * k * k), pts: s.touch.map(() => [0, 0, 0]), in: 0, last: -1 };
  });
  const walls = [[1, 0, box.x0], [-1, 0, -box.x1], [0, 1, box.y0], [0, -1, -box.y1]];
  const track = [], hits = []; let still = 0, t = 0, touched = false;
  const place = b => { matrix(b.q, b.m); b.s.touch.forEach((v, i) => { const w = spun(b.m, v), o = b.pts[i]; o[0] = w[0] * b.k; o[1] = w[1] * b.k; o[2] = w[2] * b.k; }); };
  const keep = () => { const f = new Float32Array(N * 7); B.forEach((b, i) => { f.set(b.p, i * 7); f.set(b.q, i * 7 + 3); }); track.push(f); };
  B.forEach(place); keep();

  const at = (b, r) => [b.v[0] + b.w[1] * r[2] - b.w[2] * r[1], b.v[1] + b.w[2] * r[0] - b.w[0] * r[2], b.v[2] + b.w[0] * r[1] - b.w[1] * r[0]];
  const push = (b, r, n, j) => { b.v = add(b.v, n, j); b.w = add(b.w, cross(r, n), j * b.ii); };
  const heft = (c, n) => { const x = cross(c.ra, n); let m = 1 + c.a.ii * dot(x, x); if (c.b) { const y = cross(c.rb, n); m += 1 + c.b.ii * dot(y, y); } return 1 / m; };
  const touch = (list, a, b, ra, rb, n, deep, how, kind) => {
    const c = { a, b, ra, rb, n, how, jn: 0, j1: 0, j2: 0 }, v = b ? sub(at(a, ra), at(b, rb)) : at(a, ra), vn = dot(v, n);
    c.t1 = unit(Math.abs(n[2]) > .7 ? cross(n, [1, 0, 0]) : cross(n, [0, 0, 1])); c.t2 = cross(n, c.t1);
    c.mn = heft(c, n); c.m1 = heft(c, c.t1); c.m2 = heft(c, c.t2);
    c.want = (vn < -2.5 ? -vn * how.bounce : 0) + Math.min(6, Math.max(0, deep - .01) * 24);
    if (vn < -3 && t - a.last > .035) { a.last = t; if (b) b.last = t; hits.push({ t, hard: -vn, kind, x: a.p[0] }); }
    list.push(c);
  };
  for (let n = 0; t < longest; n++) {
    const list = [];
    for (const b of B) {
      b.v[2] -= G * STEP;
      const low = b.s.reach * b.k; let down = false;
      if (b.p[2] < low + .05) for (const [i, r] of b.pts.entries()) if (i < b.s.verts.length && b.p[2] + r[2] < .004) { touch(list, b, null, r, null, [0, 0, 1], -(b.p[2] + r[2]), FLOOR, 'table'); down = touched = true; }
      if (down) { const k = 1 - 1.7 * STEP; b.w = b.w.map(x => x * k); } // rolling wears off on felt
      walls.forEach(([x, y, d], w) => {
        const gap = b.p[0] * x + b.p[1] * y - d; if (gap > low) { b.in |= 1 << w; return; } if (!(b.in >> w & 1)) return; // a die may come in from outside, but not leave
        let far = 0, r = null; for (const p of b.pts) { const g = gap + p[0] * x + p[1] * y; if (g < far) { far = g; r = p; } } if (r) touch(list, b, null, r, null, [x, y, 0], -far, WALL, 'wall');
      });
    }
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const d = sub(B[i].p, B[j].p), r = B[i].s.reach * B[i].k + B[j].s.reach * B[j].k; if (dot(d, d) > r * r) continue;
      for (const [a, b] of [[B[i], B[j]], [B[j], B[i]]]) for (const ra of a.pts) { // a's corners and edges inside b
        const rb = sub(add(a.p, ra), b.p), m = b.m, l = [m[0] * rb[0] + m[3] * rb[1] + m[6] * rb[2], m[1] * rb[0] + m[4] * rb[1] + m[7] * rb[2], m[2] * rb[0] + m[5] * rb[1] + m[8] * rb[2]];
        let out = -9, f = null; for (const g of b.s.faces) { const o = dot(l, g.n) - g.d * b.k; if (o > out) { out = o; f = g; if (o > 0) break; } }
        if (out < 0) touch(list, a, b, ra, rb, spun(m, f.n), -out, DIE, 'dice');
      }
    }
    for (let k = 0; k < 9; k++) for (const c of list) {
      const { a, b, ra, rb } = c, v = () => b ? sub(at(a, ra), at(b, rb)) : at(a, ra);
      const go = (n, j) => { push(a, ra, n, j); if (b) push(b, rb, n, -j); };
      let j = Math.max(0, c.jn + (c.want - dot(v(), c.n)) * c.mn); go(c.n, j - c.jn); c.jn = j;
      const most = c.how.grip * c.jn, hold = x => Math.max(-most, Math.min(most, x));
      j = hold(c.j1 - dot(v(), c.t1) * c.m1); go(c.t1, j - c.j1); c.j1 = j;
      j = hold(c.j2 - dot(v(), c.t2) * c.m2); go(c.t2, j - c.j2); c.j2 = j;
    }
    let calm = touched;
    for (const b of B) {
      b.p = add(b.p, b.v, STEP); const w = b.w, h = STEP / 2; b.q = qunit(add4(b.q, qmul([w[0] * h, w[1] * h, w[2] * h, 0], b.q))); place(b);
      if (dot(b.v, b.v) > .09 || dot(b.w, b.w) > .12) calm = false;
    }
    t += STEP; if (n % KEEP) keep(); still = calm ? still + 1 : 0; if (still > 14) break;
  }
  keep();
  // A fair throw: every die lies flat on the table, in sight, not leaning on or standing on another.
  const rest = B.map(b => { const r = shows(b.s.sides, b.q); return { ...r, p: b.p, off: Math.abs(b.p[2] - b.s.inner * b.k) }; });
  const bad = rest.filter((r, i) => r.flat < .9994 || r.off > .06 || B[i].in !== 15).length;
  const c = mean(rest.map(r => r.p)), wide = Math.max(...rest.map(r => Math.hypot(r.p[0] - c[0], r.p[1] - c[1])));
  return { track, hits, rest, bad, time: t, off: Math.hypot(c[0] - mid[0], (c[1] - mid[1]) * 1.4) + wide * .3 };
}
const add4 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];

/** Throws the dice until a throw is fair, and gives it: { track: frames of [x y z, turn] per die, hits, rest, time, bad }.
 *  from: the side they come from, as [x, y] with -1..1. ms: how long it may go on looking for a nicer throw. */
export function throwDice(dice, box, { from = [.5, -1], rnd = Math.random, ms = 20, tries = 14 } = {}) {
  let best = null; const t0 = performance.now(), cost = r => r.bad * 100 + Math.max(0, r.time - 2.1) * 12 + r.off, good = Math.min(box.x1 - box.x0, box.y1 - box.y0) * .22;
  for (let i = 0; i < tries; i++) {
    const r = once(dice, box, from, rnd, 3.4); if (!best || cost(r) < cost(best)) best = r;
    const spent = performance.now() - t0; if (best.bad ? spent > ms * 5 : cost(best) < good || spent > ms) break;
  }
  if (best.bad) settle(dice, best);
  return best;
}
// Too crowded for a fair throw: the dice that lean are laid flat as the throw ends.
function settle(dice, r) {
  const end = r.track.at(-1), more = 30; r.rest.forEach((x, i) => { x.q0 = [...end.subarray(i * 7 + 3, i * 7 + 7)]; x.p0 = [...x.p];
    const s = shape(dice[i].sides), n = spun(matrix(x.q0), s.faces[x.face].n), up = [0, 0, dice[i].sides === 4 ? -1 : 1], c = cross(n, up); x.q1 = qmul(qunit([...c, 1 + dot(n, up)]), x.q0); x.p[2] = s.inner * dice[i].size; });
  for (let k = 1; k <= more; k++) { const e = k / more, u = e * e * (3 - 2 * e), f = new Float32Array(end.length);
    r.rest.forEach((x, i) => { f.set(x.p0.map((v, j) => v + (x.p[j] - v) * u), i * 7); f.set(qunit(x.q0.map((v, j) => v + (x.q1[j] - v) * u)), i * 7 + 3); }); r.track.push(f); }
  r.time += more * FRAME;
}
