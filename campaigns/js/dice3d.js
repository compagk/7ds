// 3D dice: after the server makes a roll, the dice tumble across the screen and land on the
// numbers the server rolled. The animation never decides anything: it only shows a finished roll.
// three.js is loaded the first time dice are shown. Turn off with set3d(false) (saved per browser).

const KEY = '7ds-dice3d';
export const on3d = () => localStorage.getItem(KEY) !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
export const set3d = v => localStorage.setItem(KEY, v ? 'on' : 'off');

let T = null, R = null; // three.js module, renderer state
const PHI = (1 + Math.sqrt(5)) / 2;

// ------------------------------------------------------------------ die shapes
function faces(verts, normals, up = 'vertex') {
  const { Vector3 } = T;
  const V = verts.map(v => new Vector3(...v).normalize());
  return normals.map(nv => {
    const n = new Vector3(...nv).normalize();
    const dots = V.map(v => v.dot(n)), m = Math.max(...dots);
    const ids = V.map((v, i) => i).filter(i => dots[i] > m - 1e-4);
    const c = ids.reduce((a, i) => a.add(V[i]), new Vector3()).divideScalar(ids.length);
    const t0 = V[ids[0]].clone().sub(c).normalize(), b0 = new Vector3().crossVectors(n, t0);
    ids.sort((i, j) => { const a = V[i].clone().sub(c), b = V[j].clone().sub(c); return Math.atan2(a.dot(b0), a.dot(t0)) - Math.atan2(b.dot(b0), b.dot(t0)); });
    const pts = ids.map(i => V[i]);
    return face(pts, n, up === 'edge' ? pts[0].clone().add(pts[1]).multiplyScalar(0.5) : pts[0]);
  });
}
// A face: its corners (counter-clockwise seen from outside), normal, and which way its number's top points.
function face(pts, n, upPoint) {
  const { Vector3 } = T;
  const c = pts.reduce((a, p) => a.add(p), new Vector3()).divideScalar(pts.length);
  const b = upPoint.clone().sub(c); b.sub(n.clone().multiplyScalar(b.dot(n))).normalize();
  const t = new Vector3().crossVectors(b, n).normalize();
  return { pts, n, b, t, c };
}
function shape(sides) {
  const { Vector3 } = T;
  if (sides === 4) { const v = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]]; return faces(v, v.map(p => p.map(x => -x))); }
  if (sides === 6) { const v = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
    return faces(v, [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], 'edge'); }
  if (sides === 8) { const n = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) n.push([x, y, z]);
    return faces([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], n); }
  const ico = [], dod = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) { ico.push([0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) dod.push([x, y, z]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) dod.push([0, a * PHI, b / PHI], [a / PHI, 0, b * PHI], [a * PHI, b / PHI, 0]); // the dodecahedron dual to ico
  if (sides === 12) return faces(dod, ico);
  if (sides === 20) return faces(ico, dod);
  // d10: a pentagonal trapezohedron (kite faces), built directly.
  const e = 0.12, H = e * (1 + Math.cos(Math.PI / 5)) / (1 - Math.cos(Math.PI / 5));
  const U = k => new Vector3(Math.cos(k * 2 * Math.PI / 5), Math.sin(k * 2 * Math.PI / 5), e);
  const L = k => new Vector3(Math.cos((k + 0.5) * 2 * Math.PI / 5), Math.sin((k + 0.5) * 2 * Math.PI / 5), -e);
  const top = new Vector3(0, 0, H), bot = new Vector3(0, 0, -H), out = [];
  const kite = pts => { const n = new Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[3].clone().sub(pts[0])).normalize(); if (n.dot(pts[2]) < 0) { pts = [pts[0], pts[3], pts[2], pts[1]]; n.negate(); } return face(pts, n, pts[0]); };
  for (let k = 0; k < 5; k++) { out.push(kite([top, U(k), L(k), U(k + 1)])); out.push(kite([bot, L(k), U(k + 1), L(k + 1)])); }
  return out;
}

// Labels per die (index = face). d10 shows 0 for ten; the percentile die shows 00..90.
const LABELS = { 4: [1, 2, 3, 4], 6: [1, 2, 3, 4, 5, 6], 8: [1, 2, 3, 4, 5, 6, 7, 8], 10: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0], 12: [...Array(12)].map((_, i) => i + 1), 20: [...Array(20)].map((_, i) => i + 1), '%': ['00', '10', '20', '30', '40', '50', '60', '70', '80', '90'] };
const FONT = { 4: .42, 6: .5, 8: .4, 10: .4, 12: .4, 20: .36, '%': .32 };

const cache = new Map();
function dieGeometry(kind, color, ink) {
  const key = kind + color + ink; if (cache.has(key)) return cache.get(key);
  const sides = kind === '%' ? 10 : kind, fs = shape(sides), labels = LABELS[kind];
  const cols = Math.ceil(Math.sqrt(fs.length)), rows = Math.ceil(fs.length / cols), cell = 128;
  const cv = Object.assign(document.createElement('canvas'), { width: cols * cell, height: rows * cell }), g = cv.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(cell * FONT[kind])}px Cinzel, Georgia, serif`;
  const pos = [], nor = [], uv = [];
  fs.forEach((f, i) => {
    const cx = (i % cols) * cell, cy = Math.floor(i / cols) * cell, lab = String(labels[i]);
    g.fillText(lab, cx + cell / 2, cy + cell / 2 + (sides === 4 ? cell * .08 : 0));
    if (lab === '6' || lab === '9') g.fillRect(cx + cell * .38, cy + cell * .76, cell * .24, cell * .05);
    const R = Math.max(...f.pts.map(p => p.distanceTo(f.c)));
    const uvOf = p => { const d = p.clone().sub(f.c); return [(cx + cell / 2 + d.dot(f.t) / R * cell * .49) / cv.width, 1 - (cy + cell / 2 - d.dot(f.b) / R * cell * .49) / cv.height]; };
    for (let k = 1; k + 1 < f.pts.length; k++) for (const p of [f.pts[0], f.pts[k], f.pts[k + 1]]) { pos.push(p.x, p.y, p.z); nor.push(f.n.x, f.n.y, f.n.z); uv.push(...uvOf(p)); }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const out = { geo, tex, faces: fs, labels };
  cache.set(key, out); return out;
}

// The rotation that turns face f toward the viewer with its number upright.
function faceUp(f) {
  const m = new T.Matrix4().makeBasis(f.t, f.b, f.n).transpose();
  return new T.Quaternion().setFromRotationMatrix(m);
}

// ------------------------------------------------------------------ the roll
// Dice from a roll's detail: [{kind, value, dropped}] where value is the face label to show.
function diceOf(r) {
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
const colorFor = (id, mine) => mine ? COLORS[0] : COLORS[1 + [...String(id || '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % (COLORS.length - 1)];

function setup() {
  if (R) return R;
  const canvas = Object.assign(document.createElement('canvas'), { className: 'dice3d', ariaHidden: 'true' });
  document.body.append(canvas);
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const scene = new T.Scene();
  scene.add(new T.AmbientLight(0xffffff, 1.4));
  const sun = new T.DirectionalLight(0xffffff, 2.2); sun.position.set(-0.4, 0.7, 1); scene.add(sun);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000); camera.position.set(0, 0, 2000);
  const total = Object.assign(document.createElement('div'), { className: 'dice3d-total', role: 'presentation' });
  document.body.append(total);
  return (R = { canvas, renderer, scene, camera, total, meshes: [], raf: 0, timer: 0 });
}

/** Shows a finished roll as 3D dice. opts: { name, mine } */
export async function showDice(roll, { name = '', mine = true } = {}) {
  if (!roll || !on3d()) return;
  const dice = diceOf(roll); if (!dice.length) return;
  try {
    T = T || await import('../../vendor/three-dice.js');
    const s = setup();
    cancelAnimationFrame(s.raf); clearTimeout(s.timer);
    for (const m of s.meshes) { s.scene.remove(m); m.material.dispose(); }
    const W = innerWidth, H = innerHeight;
    s.renderer.setSize(W, H, false); Object.assign(s.camera, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 }); s.camera.updateProjectionMatrix();
    const [color, ink] = colorFor(roll.roller, mine);
    const size = Math.max(26, Math.min(54, W / (dice.length + 1) / 2.6));
    const gap = size * 2.6, rowLen = Math.min(dice.length, Math.max(1, Math.floor((W - 40) / gap))), rowsN = Math.ceil(dice.length / rowLen);
    s.meshes = dice.map((d, i) => {
      const g = dieGeometry(d.kind, color, ink);
      const mat = new T.MeshStandardMaterial({ map: g.tex, roughness: .45, metalness: .08, transparent: true, opacity: 1 });
      const mesh = new T.Mesh(g.geo, mat); mesh.scale.setScalar(size * (d.kind === 4 ? 1.15 : d.kind === 6 ? 1.05 : 1));
      const fi = Math.max(0, g.labels.findIndex(l => String(l) === d.value));
      const roll = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), (Math.random() - .5) * .5);
      const row = Math.floor(i / rowLen), inRow = Math.min(rowLen, dice.length - row * rowLen), col = i % rowLen;
      mesh.userData = {
        end: new T.Vector3((col - (inRow - 1) / 2) * gap, ((rowsN - 1) / 2 - row) * gap + H * .04, 0),
        start: new T.Vector3((Math.random() - .5) * W * .6 + W * .15, -H / 2 - size * 2 - Math.random() * 60, 0),
        q: roll.multiply(faceUp(g.faces[fi])), axis: new T.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(),
        spin: 10 + Math.random() * 8, delay: i * 45, dropped: d.dropped,
      };
      s.scene.add(mesh); return mesh;
    });
    const label = `${name ? name + ' · ' : ''}${roll.label || roll.expression}`;
    s.total.innerHTML = ''; s.total.append(Object.assign(document.createElement('b'), { textContent: roll.total }), Object.assign(document.createElement('span'), { textContent: label }));
    s.total.style.top = H / 2 + ((rowsN - 1) / 2) * gap + size * 1.6 + H * -.04 + 'px';
    s.total.classList.remove('show'); s.total.style.opacity = ''; s.canvas.classList.add('show'); s.canvas.style.opacity = 1;
    const t0 = performance.now(), DUR = 1250, HOLD = 2200, FADE = 450;
    const ease = x => 1 - Math.pow(1 - x, 3);
    const frame = now => {
      const el = now - t0;
      for (const m of s.meshes) {
        const u = m.userData, k = Math.max(0, Math.min(1, (el - u.delay) / DUR)), e = ease(k);
        m.position.lerpVectors(u.start, u.end, e);
        const hop = Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) * .45;
        m.position.y += hop * size * 2.2;
        m.quaternion.copy(u.q).multiply(new T.Quaternion().setFromAxisAngle(u.axis, u.spin * (1 - e)));
        if (k >= 1 && u.dropped) m.material.opacity = Math.max(.35, m.material.opacity - .04);
      }
      if (el > DUR + 45 * s.meshes.length) s.total.classList.add('show');
      const fade = el - DUR - HOLD; s.canvas.style.opacity = fade > 0 ? Math.max(0, 1 - fade / FADE) : 1; if (fade > 0) s.total.style.opacity = s.canvas.style.opacity;
      s.renderer.render(s.scene, s.camera);
      if (fade < FADE) s.raf = requestAnimationFrame(frame);
      else { s.canvas.classList.remove('show'); s.total.classList.remove('show'); }
    };
    s.raf = requestAnimationFrame(frame);
  } catch (e) { console.warn('3D dice unavailable:', e.message); }
}
