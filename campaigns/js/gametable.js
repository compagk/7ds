// The gaming table the board lies on: a wooden rail with a line of light under it, felt around the
// board, and a few things left lying there. table3d.js opens one and tells it the size of the board.
// It is only a picture: nothing here can be clicked or moved.
//
// It is built to cost very little. The light is worked out once and painted into the corners of
// every shape, shapes that share a surface are joined into one, and nothing here casts live shadows.
//
// Lengths are in units of the board, which is 100 wide.
const FLOOR = -44; // where the legs end
const RIM = 19; // table around the board

// Pictures, each with a place [x, y, w, h] on its sheet.
const ART_SIZE = 600, ART = { parch: [0, 0, 300, 220], tablet: [310, 0, 150, 220], mat: [0, 230, 500, 340] };
const GLOW_SIZE = 340, GLOW = { halo: [0, 0, 200, 200], flame: [210, 0, 120, 200] };

function seeded(s) { return () => { s = (s * 16807) % 2147483647; return (s & 0xfffff) / 0x100000; }; }
const sheet = (w, h = w) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); return [c, c.getContext('2d')]; };

function paintArt() {
  const [cv, g] = sheet(ART_SIZE), rnd = seeded(77);
  const on = (n, f) => { const [x, y, w, h] = ART[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const grad = (w, h, ...cs) => { const q = g.createLinearGradient(0, 0, 0, h); cs.forEach((c, i) => q.addColorStop(i / (cs.length - 1), c)); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  const text = (s, x, y, px, c, font = 'Cinzel, Georgia, serif', weight = 700, max) => { g.font = `${weight} ${px}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x, y, max); };
  const die = (x, y, r, line, face, n = '20') => {
    const p = i => [x + r * Math.sin(i * Math.PI / 3), y - r * Math.cos(i * Math.PI / 3)], t = i => [x + r * 0.56 * Math.sin(i * Math.PI * 2 / 3), y - r * 0.56 * Math.cos(i * Math.PI * 2 / 3)];
    if (face) poly(face, ...[0, 1, 2, 3, 4, 5].flatMap(p));
    g.strokeStyle = line; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(...p(i)); for (let i = 0; i <= 3; i++) g[i ? 'lineTo' : 'moveTo'](...t(i));
    for (const [a, b] of [[0, 0], [0, 1], [0, 5], [1, 1], [1, 2], [1, 3], [2, 3], [2, 4], [2, 5]]) { g.moveTo(...t(a)); g.lineTo(...p(b)); } g.stroke();
    if (n) text(n, x, y + r * 0.04, r * 0.42, line);
  };
  on('parch', (w, h) => { fill('#dcc48f', 0, 0, w, h); for (let i = 0; i < 60; i++) dot(rnd() * w, rnd() * h, rnd() * 14, '#b8965218'); g.strokeStyle = '#6b4a24'; g.lineWidth = 3; g.beginPath(); g.ellipse(100, 90, 56, 34, 0.4, 0, 7); g.moveTo(236, 150); g.ellipse(206, 150, 34, 26, 0, 0, 7); g.stroke(); g.setLineDash([8, 6]); g.beginPath(); g.moveTo(110, 110); g.quadraticCurveTo(140, 180, 200, 150); g.stroke(); g.setLineDash([]); text('✕', 204, 150, 30, '#a01c1c'); });
  on('mat', (w, h) => { grad(w, h, '#101a3a', '#311052'); for (let i = 0; i < 90; i++) dot(rnd() * w, rnd() * h, rnd() * 2, '#ffffff90'); g.lineWidth = 4; die(250, 170, 110, '#e8c766', '#1c1240'); g.strokeStyle = '#e8c766'; g.strokeRect(10, 10, w - 20, h - 20); });
  on('tablet', (w, h) => { fill('#03222e', 0, 0, w, h); g.strokeStyle = '#5cf0ff'; g.lineWidth = 3; g.beginPath(); g.arc(75, 74, 46, 0, 7); g.moveTo(75, 20); g.lineTo(75, 128); g.moveTo(20, 74); g.lineTo(130, 74); g.stroke(); for (let i = 0; i < 6; i++) fill('#5cf0ff', 16, 146 + i * 11, 40 + rnd() * 76, 5); });
  return cv;
}
// Light that is added on top.
function paintGlow() {
  const [cv, g] = sheet(GLOW_SIZE); g.fillStyle = '#000'; g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  const on = (n, f) => { const [x, y, w, h] = GLOW[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const soft = (x, y, r, ...cs) => { const q = g.createRadialGradient(x, y, 0, x, y, r); cs.forEach((c, i) => q.addColorStop(i / (cs.length - 1), c)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  on('halo', () => soft(100, 100, 100, '#fff', '#777', '#222', '#000'));
  on('flame', () => { for (const [c, k] of [['#d8410a', 1], ['#ff9a1f', 0.72], ['#fff0a8', 0.42]]) { g.shadowColor = c; g.shadowBlur = 16; g.fillStyle = c; g.beginPath(); g.moveTo(60, 186 - 165 * k); g.bezierCurveTo(60 + 26 * k, 186 - 95 * k, 60 + 50 * k, 186 - 70 * k, 60 + 34 * k, 180); g.quadraticCurveTo(60, 196, 60 - 34 * k, 180); g.bezierCurveTo(60 - 52 * k, 186 - 60 * k, 60 - 16 * k, 186 - 90 * k, 60, 186 - 165 * k); g.fill(); } g.shadowBlur = 0; });
  return cv;
}
// The grain of the wood: grey, so the shape's own colour comes through.
function paintWood() {
  const rnd = seeded(5);
  const [c, g] = sheet(512); for (let r = 0; r < 4; r++) { const v = 185 + rnd() * 55; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, r * 128, 512, 128); for (let i = 0; i < 34; i++) { const y = r * 128 + rnd() * 124; g.strokeStyle = `rgba(0,0,0,${0.05 + rnd() * 0.13})`; g.lineWidth = 0.8 + rnd() * 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + rnd() * 9 - 4, 340, y + rnd() * 9 - 4, 512, y); g.stroke(); } g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(0, r * 128, 512, 3); g.fillRect((r * 197 + 60) % 512, r * 128, 3, 128); } return c;
}

// The light that is painted on: [x, y, z, colour, strength, reach]
const LAMPS = [
  [-126, -26, -138, '#ff7a26', 2.6, 52], [-174, 40, -70, '#ff8a34', 1.25, 44], [-174, 40, 92, '#ff8a34', 1.25, 44], [-70, 40, -148, '#ff8a34', 0.8, 34], [-168, 34, 10, '#7f9cff', 0.8, 60],
  [0, 62, -146, '#ff2fa0', 1.5, 52], [0, 0, -120, '#8a5cff', 1.3, 60], [-44, 8, -124, '#38ff9a', 0.5, 26], [44, 8, -124, '#ff7a3c', 0.5, 26],
  [126, 6, -118, '#22d0ff', 2.0, 54], [172, 40, 0, '#5a8cff', 1.4, 64], [172, 6, 100, '#38ffd0', 1.3, 44], [88, 60, -150, '#22d0ff', 0.8, 40], [172, 20, -100, '#22d0ff', 1, 46],
  [60, 34, 150, '#ff3cac', 1.2, 50], [-60, 50, 150, '#ffb868', 1.4, 64], [130, 30, 150, '#2bd9ff', 0.9, 44], [0, 100, 0, '#ffe3b8', 1.5, 130], [0, -40, 0, '#a03cff', 0.9, 60],
];

export function openTable({ T, scene, redraw, anisotropy = 4 }) {
  const root = new T.Group(); scene.add(root);
  const tex = (cv, wrap) => { const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = Math.min(4, anisotropy); if (wrap) t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
  const basic = o => new T.MeshBasicMaterial({ vertexColors: true, fog: false, ...o });
  const MATS = { flat: basic({}), wood: basic({ map: tex(paintWood(), true) }), art: basic({ map: tex(paintArt()), alphaTest: 0.5 }),
    glow: basic({ map: tex(paintGlow()), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }) };
  const lamps = LAMPS.map(([x, y, z, c, s, r]) => ({ x, y, z, c: new T.Color(c), s, r2: r * r }));
  const SCALE = { wood: 44 }; // how much one tile covers

  // ---- joining shapes
  const rnd = seeded(31), M = new T.Matrix4(), V = new T.Vector3(), N = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(1, 1, 1), col = new T.Color();
  let base = new T.Matrix4(), bins = new Map();
  const spinM = (rx, ry, rz) => { const e = new T.Group(); e.rotation.order = 'YXZ'; e.rotation.set(rx, ry, rz); return Q.copy(e.quaternion); };
  function put(geo, x, y, z, color, { mat = 'flat', emit = 0, rx = 0, ry = 0, rz = 0, uv = null, tile = 1, flipUV = false } = {}) {
    let b = bins.get(mat); if (!b) bins.set(mat, b = { p: [], c: [], u: [], i: [] });
    M.compose(V.set(x, y, z), spinM(rx, ry, rz), S.set(1, 1, 1)); const W = base.clone().multiply(M), P = geo.attributes.position, Nn = geo.attributes.normal, U = geo.attributes.uv, at = b.p.length / 3; col.set(color);
    const sc = SCALE[mat];
    for (let i = 0; i < P.count; i++) {
      V.fromBufferAttribute(P, i); N.fromBufferAttribute(Nn, i); let u = U.getX(i), v = U.getY(i);
      if (sc) { const ax = Math.abs(N.x), ay = Math.abs(N.y), az = Math.abs(N.z), k = 1 / (sc * tile), [a, c] = ay > ax && ay > az ? [V.x + x, V.z + z] : ax > az ? [V.z + z, V.y + y] : [V.x + x, V.y + y]; u = (flipUV ? c : a) * k; v = (flipUV ? a : c) * k; }
      else if (uv) { u = uv[0] + u * uv[2]; v = uv[1] + v * uv[3]; }
      V.applyMatrix4(W); N.transformDirection(W); b.p.push(V.x, V.y, V.z); b.u.push(u, v);
      if (emit) b.c.push(col.r * emit, col.g * emit, col.b * emit); else shine(b.c, V, N);
    }
    const ix = geo.index; if (ix) for (let i = 0; i < ix.count; i++) b.i.push(at + ix.getX(i)); else for (let i = 0; i < P.count; i++) b.i.push(at + i);
    geo.dispose();
  }
  // How bright a spot is: a little light from everywhere, and the lamps.
  function shine(out, p, n) {
    let r = 0.15 + n.y * 0.05, g = 0.14 + n.y * 0.05, b = 0.2 + n.y * 0.05;
    for (const l of lamps) { const x = l.x - p.x, y = l.y - p.y, z = l.z - p.z, d2 = x * x + y * y + z * z, d = Math.sqrt(d2) || 1, f = Math.max(0, (n.x * x + n.y * y + n.z * z) / d * 0.72 + 0.28); if (!f) continue; const k = l.s * f / (1 + d2 / l.r2 * 1.6); r += l.c.r * k; g += l.c.g * k; b += l.c.b * k; }
    const ao = 0.62 + 0.38 * Math.min(1, (p.y - FLOOR) / 22), e = v => { v *= ao; return v < 0.7 ? v : 0.7 + 0.5 * (1 - Math.exp(-(v - 0.7) / 0.5)); };
    out.push(col.r * e(r), col.g * e(g), col.b * e(b));
  }
  const segs = v => Math.max(1, Math.min(18, Math.round(v / 11)));
  const box = (x, y, z, w, h, d, c, o = {}) => put(new T.BoxGeometry(w, h, d, segs(w), segs(h), segs(d)), x, y + h / 2, z, c, o); // y = its foot
  const cyl = (x, y, z, r1, r2, h, c, o = {}) => put(new T.CylinderGeometry(r1, r2, h, o.seg || 14, segs(h), !!o.open), x, y + h / 2, z, c, o); // r1 = top
  const ball = (x, y, z, r, c, o = {}) => { const g = new T.SphereGeometry(r, o.seg || 14, o.rows || 10); if (o.sy) g.scale(1, o.sy, o.sz || 1); put(g, x, y, z, c, o); };
  const rod = (a, b, r, c, o = {}) => { const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = d.length(), g = new T.CylinderGeometry(o.r2 ?? r, r, h, o.seg || 8); Q.setFromUnitVectors(V.set(0, 1, 0), d.normalize()); g.applyQuaternion(Q.clone()); put(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, c, o); };
  const place = (t, n, size) => { const [x, y, w, h] = t[n]; return [x / size + 0.0008, 1 - (y + h) / size + 0.0008, w / size - 0.0016, h / size - 0.0016]; };
  const pic = (x, y, z, w, h, n, o = {}) => put(new T.PlaneGeometry(w, h, o.emit ? 1 : segs(w), o.emit ? 1 : segs(h)), x, y, z, o.c || '#ffffff', { mat: 'art', uv: place(ART, n, ART_SIZE), ...o }); // x, y = its middle, facing +z
  const glow = (x, y, z, w, h, n, c = '#ffffff', emit = 1, o = {}) => put(new T.PlaneGeometry(w, h), x, y, z, c, { mat: 'glow', uv: place(GLOW, n, GLOW_SIZE), emit, ...o });
  // Things are written down standing at 0, 0, 0 and facing +z, then put somewhere.
  function at(x, y, z, turn, f) { const old = base; base = old.clone().multiply(new T.Matrix4().makeTranslation(x, y, z)).multiply(new T.Matrix4().makeRotationY(turn)); f(); base = old; }
  const L = Math.PI / 2, WOOD = '#8a5a34', DARK = '#4a2e1c', STEEL = '#b9c3d1', GOLD = '#e0a93a';

  // ---- what lies on it
  function pad(x, y, z, c, k = 1, turn = 0) { at(x, y, z, turn, () => { box(0, 0.6 * k, 0, 7 * k, 1.7 * k, 4 * k, c); for (const s of [-1, 1]) { ball(s * 3.9 * k, 1.4 * k, 0.4 * k, 2.2 * k, c, { sy: 0.62, seg: 10 }); rod([s * 4.2 * k, 1.2 * k, 0.8 * k], [s * 5 * k, 0.9 * k, 4.4 * k], 1.4 * k, c, { r2: 1 * k }); cyl(s * 1.8 * k, 2.2 * k, 1.1 * k, 0.9 * k, 0.7 * k, 1.1 * k, '#15151b', { seg: 9 }); } ['#ff4766', '#5cf0ff', '#ffd84a', '#7dff9a'].forEach((b, i) => cyl((3.9 + [0, 0.9, 0, -0.9][i]) * k, 2.5 * k, (-0.2 + [-0.9, 0, 0.9, 0][i]) * k, 0.4 * k, 0.4 * k, 0.5 * k, b, { emit: 1, seg: 7 })); }); }
  function d20(x, y, z, r, c, edge, turn = 0.4) {
    const p = (1 + Math.sqrt(5)) / 2, q = r / Math.hypot(1, p), vs = [[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]].map(v => v.map(n => n * q)), f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(f.flatMap(i => vs[i]), 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(120).fill(0), 2)); g.computeVertexNormals();
    at(x, y, z, turn, () => { put(g, 0, 0, 0, c); const seen = new Set(); for (let i = 0; i < 60; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const m = f[i + a], n = f[i + b], k = Math.min(m, n) + '-' + Math.max(m, n); if (seen.has(k)) continue; seen.add(k); rod(vs[m], vs[n], r * 0.035, edge, { seg: 4 }); } });
  }
  const cube = (x, y, z, s, c, turn) => at(x, y, z, turn, () => { box(0, 0, 0, s, s, s, c); const r = s * 0.1, k = s * 0.27; for (const [a, b] of [[-k, -k], [k, k], [0, 0], [-k, k], [k, -k]]) cyl(a, s, b, r, r, 0.08, '#ffffff', { emit: 0.95, seg: 8 }); for (const [a, b] of [[-k, k], [k, -k], [0, 0]]) cyl(a, s / 2 + b - 0.04, s / 2, r, r, 0.1, '#ffffff', { emit: 0.9, rx: L, seg: 8 }); });
  function mini(x, y, z, k, c) { cyl(x, y, z, 2 * k, 2.2 * k, 0.6 * k, '#17171c'); cyl(x, y + 0.6 * k, z, 0.9 * k, 1.5 * k, 3.6 * k, c, { seg: 10 }); ball(x, y + 5 * k, z, 0.95 * k, '#d9b08c', { seg: 9 }); rod([x + 1.4 * k, y + 1.4 * k, z + 0.6 * k], [x + 1.7 * k, y + 7.4 * k, z + 0.6 * k], 0.18 * k, STEEL); ball(x - 1.3 * k, y + 2.8 * k, z + 0.7 * k, 1.1 * k, GOLD, { seg: 8 }); }
  const box3 = (x0, y0, z0, x1, y1, z1, c, o) => box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c, o);

  // One mesh for each surface.
  function join(parent) {
    for (const [mat, b] of bins) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2)); g.setIndex(b.i); const m = new T.Mesh(g, MATS[mat]); m.renderOrder = mat === 'glow' ? -1 : -4; parent.add(m); }
    bins = new Map();
  }

  // ---------------------------------------------------------------- the gaming table, made to fit the board
  const table = new T.Group(); root.add(table);
  const felt = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshStandardMaterial({ color: '#1d2340', roughness: 1 })); felt.rotation.x = -L; felt.position.y = -1.3; felt.receiveShadow = true; scene.add(felt);
  const slab = new T.Mesh(new T.BoxGeometry(1, 1.24, 1), new T.MeshStandardMaterial({ color: '#0d0b10', roughness: 0.8 })); slab.position.y = -0.66; slab.receiveShadow = true; scene.add(slab);
  let size = '', k = 1, W = 100, D = 60, k2 = 1;
  function build() {
    for (const m of [...table.children]) { table.remove(m); m.traverse(o => o.geometry?.dispose()); }
    const hw = W / 2 / k + RIM, hd = D / 2 / k + RIM, bw = W / 2 / k, bd = D / 2 / k, WD = '#9c6238'; // (in the room's own size)
    base = new T.Matrix4();
    for (const s of [-1, 1]) { // rails, with a line of light underneath
      box3(-hw - 5, -4, s * (hd + 2.5) - 2.5, hw + 5, 1.4, s * (hd + 2.5) + 2.5, WD, { mat: 'wood', tile: 0.6 }); at(s * (hw + 2.5), -4, 0, L, () => box(0, 0, 0, hd * 2, 5.4, 5, WD, { mat: 'wood', tile: 0.6 }));
      box3(-hw, -1.2, s * hd - 0.4, hw, 0.2, s * hd + 0.4, '#22c8ff', { emit: 1 }); box3(s * hw - 0.4, -1.2, -hd, s * hw + 0.4, 0.2, hd, '#ff3cac', { emit: 1 });
      box3(-hw - 3, -9, s * (hd + 1) - 1.5, hw + 3, -4, s * (hd + 1) + 1.5, DARK, { mat: 'wood' }); box3(s * (hw + 1) - 1.5, -9, -hd, s * (hw + 1) + 1.5, -4, hd, DARK, { mat: 'wood' });
      for (const q of [-1, 1]) { ball(s * (hw + 2.5), 1.6, q * (hd + 2.5), 3.4, GOLD, { sy: 0.5 }); box(s * (hw - 6), FLOOR, q * (hd - 6), 10, -4 - FLOOR, 10, DARK, { mat: 'wood', flipUV: true }); box(s * (hw - 6), FLOOR, q * (hd - 6), 13, 5, 13, GOLD); }
    }
    // What lies around the board, from three kinds of games night.
    const y = -1.3 / k, lx = -bw - RIM / 2, rx = -lx, bz = -bd - RIM / 2, fz = -bz, kk = Math.max(0.45, Math.min(1, bd / 34));
    at(lx, y, -bd * 0.66, 0.2, () => { cyl(0, 0, 0, 3.6, 3.2, 8, '#a06a3a', { mat: 'wood', tile: 0.3, flipUV: true, seg: 16 }); for (const q of [1, 6]) cyl(0, q, 0, 3.75, 3.75, 0.9, GOLD, { seg: 16 }); ball(0, 7.8, 0, 3.3, '#fff6e0', { sy: 0.35 }); box(-4.8, 1.6, 0, 1.2, 5, 1.4, DARK); box(-4, 1.6, 0, 2, 1.2, 1.4, DARK); box(-4, 5.6, 0, 2, 1.2, 1.4, DARK); });
    at(lx, y, -bd * 0.12, 1.45, () => { pic(0, 0.3, 0, 21 * kk, 15 * kk, 'parch', { rx: -L }); for (const s of [-1, 1]) rod([s * 10.5 * kk, 0.9, -8 * kk], [s * 10.5 * kk, 0.9, 8 * kk], 0.9, '#cdb37c'); }); at(lx, y, bd * 0.52, 0, () => { cyl(0, 0, 0, 4.4, 5, 0.9, GOLD, { seg: 18 }); cyl(0, 0.9, 0, 1.5, 1.7, 6, '#f1e6c9'); for (const a of [0, L]) glow(0, 9.4, 0, 3, 5, 'flame', '#ffffff', 0.7, { ry: a }); glow(0, 1.2, 0, 24, 24, 'halo', '#ff8a2a', 0.35, { rx: -L }); for (const [a, b] of [[3, 4], [-3, 3.6], [4.6, -1.4]]) cyl(a, 0.9, b, 1.1, 1.1, 0.4, '#ffd24a', { seg: 10 }); });
    at(rx, y, -bd * 0.6, -0.35, () => { box(0, 0, 0, 10 * kk, 0.8, 14.6 * kk, '#59667a'); pic(0, 0.95, 0, 9 * kk, 13.4 * kk, 'tablet', { emit: 1.05, rx: -L }); }); at(rx, y, 0, 0.5, () => { box(0, 0, 0, 7, 1, 7, '#39455a'); box(0, 1, 0, 4.6, 4.6, 4.6, '#0c6f8c', { emit: 1 }); for (const a of [-1, 1]) for (const b of [-1, 1]) { rod([a * 2.4, 1, b * 2.4], [a * 2.4, 5.8, b * 2.4], 0.24, '#aef4ff', { emit: 1 }); rod([-2.4, a > 0 ? 5.8 : 1, b * 2.4], [2.4, a > 0 ? 5.8 : 1, b * 2.4], 0.24, '#aef4ff', { emit: 1 }); rod([b * 2.4, a > 0 ? 5.8 : 1, -2.4], [b * 2.4, a > 0 ? 5.8 : 1, 2.4], 0.24, '#aef4ff', { emit: 1 }); } glow(0, 0.4, 0, 22, 22, 'halo', '#22d0ff', 0.6, { rx: -L }); }); at(rx, y, bd * 0.62, 0, () => { cyl(0, 0, 0, 2.6, 2.6, 7.6, '#2a3240', { seg: 16 }); cyl(0, 2, 0, 2.7, 2.7, 3.4, '#38ff9a', { emit: 0.95, seg: 16 }); cyl(0, 7.6, 0, 2.3, 2.6, 0.5, STEEL, { seg: 16 }); });
    at(0, y, bz, 0, () => { pic(0, 0.2, 0, 26, 15, 'mat', { rx: -L }); d20(-3, 3.9, 0, 4.4, '#7a2fd0', '#e8d0ff'); cube(4.6, 0.2, 2.4, 3.2, '#d9283c', 0.5); d20(6.4, 2.4, -3.2, 2.5, '#0f9aa8', '#d0fbff', 1.2); }); pad(hw * 0.45, y, bz + 1, '#f0f0f4', 1.15, -0.35); at(-hw * 0.48, y, bz, 0, () => { cyl(0, 0, 0, 6, 4, 4, '#c2305a', { seg: 20 }); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * 5; ball(Math.cos(a) * r, 4.4 + (1 - r / 5) * 1.4, Math.sin(a) * r, 1.1, i % 4 ? '#ffd98a' : '#fff0c0', { seg: 6, rows: 4 }); } }); for (const [i, c] of [[0, '#7d2430'], [1, '#2c4a7a'], [2, '#5a8c5a']]) mini(hw * 0.64 + i * 5 - 1, y, bz - 2 + (i % 2) * 4, 0.95, c);
    at(-bw * 0.7, y, fz, 0.15, () => { box(0, 0, 0, 16, 1.6, 12, WOOD, { mat: 'wood', tile: 0.3 }); box(0, 1.6, 0, 13.6, 0.1, 9.6, '#6b1626'); d20(-2.6, 3.4, 0.6, 2.2, '#e0a93a', '#fff2c0'); cube(2.6, 1.7, -1, 2.2, '#f0ead8', 0.7); cube(3, 1.7, 2.4, 1.9, '#26262e', 0.2); }); at(bw * 0.7, y, fz, -0.1, () => { ['#1f5fa8', '#e0a52e', '#b3263a', '#2e8a57'].forEach((c, i) => at(-6 + i * 3.6, 0.2 + i * 0.12, i * 0.4, 0.3 - i * 0.2, () => { box(0, 0, 0, 6, 0.15, 8.6, '#f4efe2'); box(0, 0.15, 0, 5.2, 0.06, 7.8, c); })); cyl(10, 0, -1, 0.5, 0.5, 0.1, GOLD); });
    join(table);
    felt.scale.set((hw * 2 + 1) * k, (hd * 2 + 1) * k, 1); slab.scale.set(W + 1.6, 1, D + 1.6);
  }
  return {
    // The board's size, in the units of the 3D table. A tall board gets a bigger table.
    fit(w, d) { const key = w.toFixed(1) + ',' + d.toFixed(1); if (key === size) return; size = key; W = w; D = d; k = Math.max(1, Math.max(w / 100, d / 78)); root.scale.setScalar(k); build(); redraw(); },
    // on = the table is there; board = with a board on it.
    show(on, board) { root.visible = felt.visible = on; slab.visible = on && board; },
    scale: () => k,
  };
}
