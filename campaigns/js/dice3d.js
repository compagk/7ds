// 3D dice: after the server makes a roll, the dice are thrown across the screen and come to rest on the
// numbers the server rolled. dicephysics.js works the throw out (weight, spin, bounces, dice knocking
// into each other), this file draws it, and then brings the dice together in the middle to be read. It never decides anything: it only shows a finished roll.
// three.js is loaded the first time dice are shown. Pages call it through throw.js.
import { shape, throwDice, turnTo, gather, LABELS, SIZE, FRAME } from './dicephysics.js';
import { clatter } from './dicesound.js';
import { howToDraw } from './gfx3d.js';
import { on3d } from './throw.js';

let T = null, R = null; // three.js module, renderer state

const sizeOf = kind => SIZE[kind] || 1, faceOf = d => Math.max(0, LABELS[d.kind].findIndex(l => String(l) === d.value));
const FONT = { 4: .26, 6: .56, 8: .42, 10: .4, 12: .44, 20: .36, '%': .32 };
const BEVEL = .075;

const cache = new Map();
function dieGeometry(kind, color, ink) {
  const key = kind + color + ink; if (cache.has(key)) return cache.get(key);
  const s = shape(kind === '%' ? 10 : kind), fs = s.faces, labels = LABELS[kind];
  const cols = Math.ceil(Math.sqrt(fs.length)), rows = Math.ceil(fs.length / cols), cell = 176;
  const cv = Object.assign(document.createElement('canvas'), { width: cols * cell, height: rows * cell }), g = cv.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, cv.width, cv.height);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(cell * FONT[kind])}px Cinzel, Georgia, serif`;
  const pos = [], nor = [], uv = [], plain = [1 / cv.width, 1 - 1 / cv.height];
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const put = (p, n, at) => { pos.push(...p); nor.push(...n); uv.push(...at); };
  const inset = f => f.pts.map(p => p.map((x, i) => x + (f.c[i] - x) * BEVEL / far(p, f.c) * s.reach));
  const flat = fs.map(inset);
  fs.forEach((f, i) => {
    const cx = (i % cols + .5) * cell, cy = (Math.floor(i / cols) + .5) * cell, wide = Math.max(...f.pts.map(p => far(p, f.c)));
    const spot = p => { const d = [p[0] - f.c[0], p[1] - f.c[1], p[2] - f.c[2]]; return [cx + dot(d, f.t) / wide * cell * .49, cy - dot(d, f.b) / wide * cell * .49]; };
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, cell * .42); glow.addColorStop(0, 'rgba(255,255,255,.13)'); glow.addColorStop(1, 'rgba(255,255,255,0)'); // a little depth, like cast resin
    g.fillStyle = glow; g.fillRect(cx - cell / 2, cy - cell / 2, cell, cell); g.fillStyle = ink;
    if (kind === 4) for (const p of f.pts) { // each corner's own number, standing upright toward it
      const j = fs.findIndex(o => dot(o.n, p) < -.9), [x, y] = spot(p), a = Math.atan2(x - cx, cy - y);
      g.save(); g.translate(cx + (x - cx) * .5, cy + (y - cy) * .5); g.rotate(a); g.fillText(labels[j], 0, 0); g.restore();
    } else {
      const lab = String(labels[i]); g.fillText(lab, cx, cy + cell * .02);
      if (lab === '6' || lab === '9') g.fillRect(cx - cell * .11, cy + cell * FONT[kind] * .44, cell * .22, cell * .035);
    }
    const q = flat[i]; for (let k = 1; k + 1 < q.length; k++) for (const p of [q[0], q[k], q[k + 1]]) { const [x, y] = spot(p); put(p, f.n, [x / cv.width, 1 - y / cv.height]); }
  });
  // Rounded edges and corners between the faces: they catch the light as the die turns.
  const tri = l => { const [a, b, c] = l.map(x => x[0]), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const [p, m] of dot(n, a) < 0 ? [l[0], l[2], l[1]] : l) put(p, m, plain); };
  const corner = (i, p) => { const k = fs[i].pts.findIndex(q => far(p, q) < 1e-4); return k < 0 ? null : [flat[i][k], fs[i].n]; };
  for (let i = 0; i < fs.length; i++) fs[i].pts.forEach((p, k) => { const p2 = fs[i].pts[(k + 1) % fs[i].pts.length];
    for (let j = i + 1; j < fs.length; j++) { const a = corner(j, p), b = corner(j, p2); if (a && b) { tri([corner(i, p), corner(i, p2), b]); tri([corner(i, p), b, a]); } } });
  for (const v of s.verts) {
    const round = fs.map((_, i) => corner(i, v)).filter(Boolean), n = v.map(x => x / Math.hypot(...v)), x0 = round[0][0].map((x, i) => x - v[i]), d0 = dot(x0, n), x = x0.map((c, i) => c - n[i] * d0), y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    const at = r => { const d = r[0].map((c, i) => c - v[i]); return Math.atan2(dot(d, y), dot(d, x)); }; round.sort((a, b) => at(a) - at(b));
    for (let k = 1; k + 1 < round.length; k++) tri([round[0], round[k], round[k + 1]]);
  }
  const geo = new T.BufferGeometry();
  for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) geo.setAttribute(name, new T.Float32BufferAttribute(list, n));
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const die = { geo, tex }; cache.set(key, die); return die;
}

// Dice from a roll's detail: [{kind, value, dropped}] where value is the face label to show.
export function diceOf(r) {
  const out = [];
  for (const t of r.detail?.terms || []) {
    if (!t.rolls) continue;
    const kept = [...(t.kept || t.rolls)];
    for (const v of t.rolls) {
      const i = kept.indexOf(v), dropped = i < 0; if (!dropped) kept.splice(i, 1);
      if (t.sides === 100) { out.push({ kind: '%', value: String(Math.floor((v % 100) / 10) * 10).padStart(2, '0'), dropped }, { kind: 10, value: String(v % 10), dropped }); }
      else if (LABELS[t.sides]) out.push({ kind: t.sides, value: String(t.sides === 10 && v === 10 ? 0 : v), dropped });
    }
  }
  return out.slice(0, 14);
}

const COLORS = [['#0f3347', '#e0b24f'], ['#7a1f1f', '#f6ecd3'], ['#2f6b4f', '#f6ecd3'], ['#5a3e8e', '#f6ecd3'], ['#8a5a1c', '#f6ecd3'], ['#1f5f7a', '#f6ecd3']];
const hash = id => [...String(id || '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
const colorFor = (id, mine) => mine ? COLORS[0] : COLORS[1 + hash(id) % (COLORS.length - 1)];

const REST = .3, GLIDE = .6; // seconds the dice lie where they fell, and take to come to the middle
const FOV = 30, TILT = 17 * Math.PI / 180; // looking down at the table, a little from the front
function setup() {
  if (R) return R;
  const lean = howToDraw().lean, canvas = Object.assign(document.createElement('canvas'), { className: 'dice3d', ariaHidden: 'true' });
  document.body.append(canvas);
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(lean ? 1.25 : 2, devicePixelRatio || 1)); renderer.shadowMap.enabled = true;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(FOV, 1, 1, 200);
  scene.add(new T.HemisphereLight(0xffffff, 0x8a7a66, 1.7));
  const sun = new T.DirectionalLight(0xfff4e2, 2.5); sun.position.set(-12, -9, 22); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 3; sun.shadow.normalBias = .03; scene.add(sun);
  const table = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ opacity: .42 })); table.receiveShadow = true; scene.add(table); // only the shadows on it are seen
  const total = Object.assign(document.createElement('div'), { className: 'dice3d-total', role: 'presentation' });
  document.body.append(total);
  return (R = { canvas, renderer, scene, camera, sun, table, total, meshes: [], raf: 0, timers: [], stop: null });
}
/** Gets everything ready while the server is rolling, so that the first throw starts without a hitch. */
export async function warm() { T = T || await import('../../vendor/three-dice.js'); setup(); }

// The camera for a window of W by H where a die (centre to corner) is `px` wide, and the part of the table it sees.
function look(s, W, H, px) {
  const far = H / px / 2 / Math.tan(FOV * Math.PI / 360), c = s.camera;
  c.aspect = W / H; c.near = far * .2; c.far = far * 3; c.position.set(0, -Math.sin(TILT) * far, Math.cos(TILT) * far); c.up.set(0, 1, 0); c.lookAt(0, 0, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
  const floor = (x, y) => { const p = new T.Vector3(x, y, .5).unproject(c).sub(c.position); return p.multiplyScalar(-c.position.z / p.z).add(c.position); };
  const low = floor(1, -1), high = floor(1, 1), m = .35, box = { x0: m - low.x, x1: low.x - m, y0: low.y + m, y1: high.y - m };
  const r = Math.max(high.x, -low.y, high.y) + 3; s.table.scale.set(r * 2, r * 2, 1);
  Object.assign(s.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 70 }); s.sun.shadow.camera.updateProjectionMatrix();
  return box;
}

/** Shows a finished roll as 3D dice, and resolves when they have come to rest and lie together. opts: { name, mine } */
export async function showDice(roll, { name = '', mine = true } = {}) {
  if (!roll || !on3d() || document.hidden) return;
  const dice = diceOf(roll); if (!dice.length) return;
  await warm();
  const s = R; s.stop?.();
  for (const m of s.meshes) { s.scene.remove(m); m.material.dispose(); }
  const W = innerWidth, H = innerHeight, px = Math.max(24, Math.min(60, W / 9, Math.sqrt(W * H / dice.length) / 5));
  s.renderer.setSize(W, H, false); const box = look(s, W, H, px);
  const from = mine ? [.45, -1] : hash(roll.roller) % 2 ? [.6, 1] : [-.6, 1]; // your own dice come from you, other people's from across the table
  const thrown = throwDice(dice.map(d => ({ sides: d.kind === '%' ? 10 : d.kind, size: sizeOf(d.kind) })), box, { from }), { track } = thrown;
  const [color, ink] = colorFor(roll.roller, mine);
  s.meshes = dice.map((d, i) => {
    const g = dieGeometry(d.kind, color, ink), sides = d.kind === '%' ? 10 : d.kind;
    const mesh = new T.Mesh(g.geo, new T.MeshStandardMaterial({ map: g.tex, roughness: .5, metalness: 0 }));
    mesh.scale.setScalar(sizeOf(d.kind)); mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.turn = mesh.quaternion.clone().fromArray(turnTo(sides, faceOf(d), thrown.rest[i].face));
    s.scene.add(mesh); return mesh;
  });
  const a = s.meshes[0].quaternion.clone(), b = a.clone(), last = track.at(-1);
  const lie = s.meshes.map((m, i) => ({ p0: [...last.subarray(i * 7, i * 7 + 3)], q0: a.fromArray(last, i * 7 + 3).multiply(m.userData.turn).toArray() }));
  const ends = gather(dice.map((d, i) => ({ sides: d.kind === '%' ? 10 : d.kind, size: sizeOf(d.kind), face: faceOf(d), q: lie[i].q0 })), box.x1 - box.x0).map((x, i) => ({ ...lie[i], ...x }));
  const pose = el => {
    const over = el - thrown.time - REST;
    if (over > 0) {
      const x = Math.min(1, over / GLIDE), e = x * x * (3 - 2 * x);
      s.meshes.forEach((m, n) => { const { p0, q0, p, q } = ends[n]; m.position.set(p0[0] + (p[0] - p0[0]) * e, p0[1] + (p[1] - p0[1]) * e, p0[2] + (p[2] - p0[2]) * e + Math.sin(Math.PI * x) * (.5 + n % 3 * .9)); m.quaternion.copy(a.fromArray(q0).slerp(b.fromArray(q), e)); });
      s.renderer.render(s.scene, s.camera); return;
    }
    const f = Math.min(track.length - 1, el / FRAME), i = Math.floor(f), k = f - i, p = track[i], q = track[Math.min(track.length - 1, i + 1)];
    s.meshes.forEach((m, n) => { const o = n * 7; m.position.set(p[o] + (q[o] - p[o]) * k, p[o + 1] + (q[o + 1] - p[o + 1]) * k, p[o + 2] + (q[o + 2] - p[o + 2]) * k);
      m.quaternion.copy(a.fromArray(p, o + 3).slerp(b.fromArray(q, o + 3), k)).multiply(m.userData.turn); });
    s.renderer.render(s.scene, s.camera);
  };
  // The total appears just below the dice, as they come together.
  const label = `${name ? name + ' · ' : ''}${roll.label || roll.expression}`;
  s.total.replaceChildren(Object.assign(document.createElement('b'), { textContent: roll.total }), Object.assign(document.createElement('span'), { textContent: label }));
  const seen = ends.map(r => new T.Vector3(...r.p).project(s.camera)), xs = seen.map(p => (p.x + 1) / 2 * W), ys = seen.map(p => (1 - p.y) / 2 * H);
  s.total.classList.remove('show'); s.total.style.opacity = ''; s.total.style.top = Math.min(H - 64, Math.max(...ys) + px * 1.45) + 'px';
  const half = Math.min(W * .45, s.total.offsetWidth / 2) + 8; s.total.style.left = Math.max(half, Math.min(W - half, (Math.min(...xs) + Math.max(...xs)) / 2)) + 'px';
  s.canvas.style.transition = 'none'; s.canvas.style.opacity = 1; s.canvas.classList.add('show');
  pose(0); // (the first picture takes longest, so it is made before the clock starts)

  return new Promise(done => {
    const HOLD = 2300, FADE = 450, later = (ms, f) => s.timers.push(setTimeout(f, ms)); let hush = () => {}, t0 = 0;
    s.stop = () => { cancelAnimationFrame(s.raf); s.timers.forEach(clearTimeout); s.timers = []; s.total.classList.remove('show'); s.stop = null; hush(); done(); };
    const start = () => { hush = clatter(thrown.hits, { loud: mine ? 1 : .55, wide: box.x1 }); };
    const drop = s.meshes.filter((_, i) => dice[i].dropped);
    const own = s.stop, frame = now => {
      if (s.stop !== own) return; // another throw has taken over
      if (!t0) { t0 = now; start(); }
      const el = (now - t0) / 1000, gone = el - thrown.time;
      if (gone > 0 && drop.length) for (const m of drop) { m.material.transparent = true; m.material.opacity = Math.max(.3, 1 - gone * 3); }
      pose(el);
      if (gone < REST + GLIDE) s.raf = requestAnimationFrame(frame); // nothing moves any more: no more drawing
    };
    s.raf = requestAnimationFrame(frame);
    // By the clock and not by the pictures, which stop in a tab that is out of sight.
    later((thrown.time + REST + GLIDE * .8) * 1000, () => { s.total.classList.add('show'); done();
      later(HOLD, () => { s.canvas.style.transition = `opacity ${FADE}ms`; s.canvas.style.opacity = 0; s.total.classList.remove('show'); later(FADE, () => s.canvas.classList.remove('show')); }); });
  });
}
