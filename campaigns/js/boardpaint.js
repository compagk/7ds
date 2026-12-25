// Paints the ground of a board from its design (boardplan.js): the picture seen from above, and how high
// each spot lies. The GM assistant carries an unchanged copy, to show a board before it is made.
import { away, levelOf, slopeOf, BUILT, WATER } from './boardplan.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = t => t * t * (3 - 2 * t);
function makeNoise(word) {
  let s = 2166136261; for (const c of word) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  const r = new Float32Array(65536); for (let i = 0; i < r.length; i++) { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; r[i] = ((t ^ t >>> 14) >>> 0) / 4294967296; }
  const at = (i, j) => r[(i & 255) << 8 | j & 255];
  const one = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  const many = (x, y, n) => { let v = 0, k = 1, sum = 0; for (let o = 0; o < n; o++) { v += one(x + o * 37.3, y + o * 17.7) * k; sum += k; k *= 0.55; x *= 2; y *= 2; } return v / sum; };
  return { at, one, many };
}

// → { w, h, rgb, z }: the picture, w by h with 3 bytes a spot, and the heights in squares above the bottom.
export function paintGround(plan, w) {
  const [W, H] = plan.squares, px = w / W, h = Math.max(1, Math.round(H * px)), n = w * h, N = makeNoise(plan.name + W + H);
  const col = new Float32Array(n * 3), bump = new Float32Array(n), z = new Float32Array(n), wd = new Float32Array(n), natural = new Uint8Array(n);
  const C = [0, 0, 0]; let B = 0;
  const mix = (cols, t) => { t = clamp(t, 0, 0.999) * (cols.length - 1); const i = t | 0, f = t - i, a = cols[i], b = cols[i + 1]; for (let k = 0; k < 3; k++) C[k] = a[k] + (b[k] - a[k]) * f; };
  const times = k => { C[0] *= k; C[1] *= k; C[2] *= k; };
  const rocky = (cols, x, y, size) => { const a = N.many(x / size, y / size, 5), r = 1 - Math.abs(N.many(x / size / 1.3 + 9, y / size / 1.3, 4) * 2 - 1); mix(cols, a * 0.8 + r * 0.25); B = a * 0.9 + r * 0.5; const crack = Math.abs(N.many(x / 3 + 5, y / 3, 4) - 0.5) / 0.02; if (crack < 1) times(0.62 + 0.38 * crack); };
  const laid = (x, y, wide, high, gap, cols, joint) => { // rows of slabs or boards
    const r = Math.floor(y / high), u = x / wide + N.at(r, 7), c = Math.floor(u), fx = (u - c) * wide, fy = y - r * high, e = clamp(Math.min(fx, wide - fx, fy, high - fy) / gap);
    mix(cols, N.at(r + 31, c + 11) * 0.65 + joint); times(0.4 + 0.6 * e); B = e * 0.16; };
  // Each sets C, the colour, and B, how much it sticks out, at a place counted in squares.
  const PAINT = {
    grass(x, y) { const f = N.many(x * 8, y * 8, 2); mix([[72, 92, 44], [102, 122, 56], [140, 148, 78]], N.many(x / 3, y / 3, 4) * 1.1 - 0.05 + (f - 0.5) * 0.5); B = f * 0.22; },
    dirt(x, y) { const a = N.many(x / 1.6, y / 1.6, 5), f = N.one(x * 10, y * 10); mix([[110, 86, 58], [146, 118, 82], [180, 152, 110]], a * 1.2 - 0.1 + (f - 0.5) * 0.25); B = a * 0.55 + (f > 0.86 ? 0.07 : 0); },
    sand(x, y) { const wave = Math.sin((y + x * 0.3) * 11 + N.many(x / 1.2, y / 1.2, 3) * 20) * 0.5 + 0.5; mix([[196, 170, 122], [218, 194, 146], [236, 216, 174]], N.many(x / 2, y / 2, 4) + wave * 0.1); B = wave * 0.05 + N.one(x * 12, y * 12) * 0.04; },
    mud(x, y) { const a = N.many(x / 1.8, y / 1.8, 5); mix([[44, 56, 44], [66, 66, 44], [92, 84, 56], [104, 112, 62]], a * 1.4 - 0.2); if (a < 0.42) { C[2] += (0.42 - a) * 140; C[1] += (0.42 - a) * 70; } B = Math.max(a, 0.42) * 0.7; },
    rock(x, y) { rocky([[78, 74, 68], [116, 108, 96], [156, 146, 128]], x, y, 2); },
    cave(x, y) { rocky([[40, 40, 44], [66, 64, 66], [100, 94, 88]], x, y, 2.2); },
    snow(x, y) { const a = N.many(x / 2.5, y / 2.5, 4); mix([[186, 202, 218], [226, 234, 240], [250, 251, 252]], a * 1.3 - 0.1); B = a * 0.7; },
    ice(x, y) { const a = N.many(x / 3, y / 3, 4), c = Math.abs(N.many(x / 2.4, y / 2.4 + 40, 4) - 0.5) / 0.012; mix([[132, 176, 198], [172, 208, 222], [214, 234, 240]], a); if (c < 1) for (let k = 0; k < 3; k++) C[k] += (246 - C[k]) * (1 - c) * 0.6; B = a * 0.1; },
    cobble(x, y) {
      const s = 0.32, i = Math.floor(x / s), j = Math.floor(y / s); let a = 9, b = 9, who = 0;
      for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) { const d = Math.hypot(p + 0.5 + (N.at(p, q) - 0.5) * 0.6 - x / s, q + 0.5 + (N.at(p + 77, q) - 0.5) * 0.6 - y / s); if (d < a) { b = a; a = d; who = N.at(p, q + 99); } else if (d < b) b = d; }
      const e = clamp((b - a) / 0.32); mix([[118, 111, 102], [150, 140, 125], [178, 167, 148]], who * 0.7 + N.many(x / 4, y / 4, 3) * 0.5 - 0.1); times((0.45 + 0.55 * clamp(e * 3)) * (0.88 + 0.24 * N.many(x / 3 + 60, y / 3, 3))); B = Math.sqrt(e) * 0.1; },
    stone(x, y) { const a = N.many(x * 2, y * 2, 4); laid(x + (a - 0.5) * 0.08, y + (a - 0.5) * 0.08, 1.35, 1, 0.07, [[142, 136, 124], [168, 161, 146], [192, 184, 166]], a * 0.7 - 0.15); B += a * 0.12; },
    planks(x, y) { const g = N.many(x * 0.8, y * 11, 2); laid(x, y, 4.5, 0.34, 0.035, [[112, 79, 50], [146, 107, 69], [178, 134, 88]], g * 0.6 - 0.15); B += g * 0.05; },
    wall(x, y) { const a = N.many(x * 2, y * 2, 4); laid(x, y, 0.8, 0.45, 0.05, [[104, 98, 92], [128, 121, 111], [152, 144, 131]], a * 0.7 - 0.1); },
    lava(x, y) { const a = N.many(x / 1.4, y / 1.4, 4), c = Math.abs(a - 0.5) * 9; mix([[255, 214, 96], [244, 122, 28], [168, 44, 16], [66, 26, 22]], c); B = clamp(c) * 0.2; },
  };
  PAINT.water = PAINT.sand; // the bed: the water itself goes over it at the end

  // The ground everywhere, then each area over what is there already.
  const first = PAINT[plan.ground], sea = plan.ground === 'water';
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) {
    const x = (k + 0.5) / px, y = (j + 0.5) / px; first(x, y); col[i * 3] = C[0]; col[i * 3 + 1] = C[1]; col[i * 3 + 2] = C[2]; bump[i] = B; wd[i] = sea ? -9 : 9; natural[i] = BUILT[plan.ground] ? 0 : 1;
    z[i] = sea ? WATER + (N.many(x / 0.9, y / 0.9, 2) - 0.5) * 0.08 : plan.ground === 'lava' ? -0.3 : natural[i] ? (N.many(x / 1.5, y / 1.5, 3) - 0.5) * 0.12 : 0;
  }
  const walls = new Uint8Array(n);
  for (const a of plan.areas) {
    const built = !!BUILT[a.ground], paint = PAINT[a.ground], wet = a.ground === 'water', pts = a.box ? [[a.box[0], a.box[1]], [a.box[2], a.box[3]]] : a.circle ? [[a.circle[0] - a.circle[2], a.circle[1] - a.circle[2]], [a.circle[0] + a.circle[2], a.circle[1] + a.circle[2]]] : a.path || a.shape;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 3 + (a.path ? a.wide / 2 : 0), small = a.path ? a.wide : a.circle ? a.circle[2] : Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
    const wild = built ? 0 : Math.min(1.5, small * 0.5), soft = built ? 1.2 / px : 0.3, tall = built ? 1.6 / px : 0;
    const k0 = Math.max(0, Math.floor((Math.min(...xs) - pad) * px)), k1 = Math.min(w, Math.ceil((Math.max(...xs) + pad) * px)), j0 = Math.max(0, Math.floor((Math.min(...ys) - pad) * px)), j1 = Math.min(h, Math.ceil((Math.max(...ys) + pad) * px));
    for (let j = j0; j < j1; j++) for (let k = k0, i = j * w + k0; k < k1; k++, i++) {
      const x = (k + 0.5) / px, y = (j + 0.5) / px; let d = away(a, x, y); if (d > 3) continue;
      if (wild) d += (N.many(x / 1.7 + 200, y / 1.7, 3) - 0.5) * wild;
      if (d < 0) {
        const was = z[i], to = levelOf(a, was, wd[i] < 0), rise = to - was; if (rise) z[i] = was + rise * (tall ? clamp(-d / tall) : ease(clamp(-d / slopeOf(a, rise))));
        if (!wet && !built && a.height != null) z[i] += (N.many(x / 1.3, y / 1.3, 3) - 0.5) * 0.25 * clamp(-d / 1.5) * Math.min(1, Math.abs(a.height));
        if (d < -0.05) { natural[i] = built ? 0 : 1; walls[i] = a.ground === 'wall' ? 1 : 0; }
      }
      wd[i] = wet ? Math.min(wd[i], d) : Math.max(wd[i], -d);
      const t = clamp(0.5 - d / soft); if (!t) continue;
      paint(x, y); const v = i * 3; for (let q = 0; q < 3; q++) col[v + q] += (C[q] - col[v + q]) * t; bump[i] += (B - bump[i]) * t;
      if (built && a.ground !== 'wall' && d > -0.14) { const s = 1 - 0.3 * t; col[v] *= s; col[v + 1] *= s; col[v + 2] *= s; }
    }
  }
  // Level ground under whatever is built there, as long as the land there is only a little uneven.
  for (const p of plan.pieces) {
    if ((p.size || 0) < 1.2 || /tree|nature|rocks|palm|^ship|boat|pier|bridge|boardwalk|kelp|coral|buoy|gap/i.test(p.model)) continue;
    const c = Math.min(h - 1, p.y * px | 0) * w + Math.min(w - 1, p.x * px | 0), to = z[c], r = p.size / 2; if (wd[c] < 0) continue;
    for (let j = Math.max(0, (p.y - r - 1) * px | 0); j < Math.min(h, (p.y + r + 1) * px); j++) for (let k = Math.max(0, (p.x - r - 1) * px | 0); k < Math.min(w, (p.x + r + 1) * px); k++) {
      const i = j * w + k, t = clamp(1.1 - (Math.hypot(k / px - p.x, j / px - p.y) - r)); if (t && wd[i] > 0.1 && !walls[i] && Math.abs(z[i] - to) < 1.2) z[i] += (to - z[i]) * ease(t); }
  }
  // Steep natural ground shows its rock, hollows are darker, and light falls from the top left.
  const rgb = new Uint8ClampedArray(n * 3), shade = soften(z, w, h, Math.max(1, Math.round(px * 0.45)));
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) {
    const v = i * 3, x = (k + 0.5) / px, y = (j + 0.5) / px, e = k + 1 < w ? i + 1 : i, s = j + 1 < h ? i + w : i, e0 = k ? i - 1 : i, s0 = j ? i - w : i;
    let r = col[v], g = col[v + 1], b = col[v + 2]; const D = wd[i];
    if (natural[i] && D > 0) { const steep = clamp(Math.hypot(z[e] - z[e0], z[s] - z[s0]) * px / 2 * 1.5 - 1.2, 0, 0.9); if (steep) { PAINT.rock(x, y); r += (C[0] - r) * steep; g += (C[1] - g) * steep; b += (C[2] - b) * steep; } }
    const light = clamp(1 + ((bump[i] - bump[e]) + (bump[i] - bump[s])) * -1.5 * Math.min(1, px / 40) * 2, 0.62, 1.38) * (1 - clamp((shade[i] - z[i]) * 0.5, -0.1, 0.4)); r *= light; g *= light; b *= light;
    if (D < 0.06) {
      const d = -D, deep = clamp(d / 3.2 + (N.many(x / 2.5, y / 2.5, 3) - 0.5) * 0.5), t = clamp(0.5 - D / 0.12), big = 0.8 + 0.4 * N.many(x / 5, y / 5, 3), wave = N.many(x * 1.4, y * 3.2, 3), dance = clamp(1 - Math.min(Math.abs(N.many(x * 1.2, y * 1.2, 2) - 0.5), Math.abs(N.many(x * 1.2 + 50, y * 1.2, 2) - 0.5)) * 24) ** 2 * 26 * (1.15 - deep * 0.75);
      mix([[104, 178, 170], [30, 102, 120], [15, 56, 76]], deep); times(big * (0.9 + wave * 0.2)); C[0] += dance * 0.8; C[1] += dance; C[2] += dance;
      const wob = N.many(x * 1.4 + 80, y * 1.4, 2), foam = Math.max(clamp(1 - Math.abs(d - 0.12 - wob * 0.3) / 0.1) * 0.75, wob > 0.48 ? clamp(1 - Math.abs(d - 0.75 - wob * 0.6) / 0.07) * 0.35 : 0);
      for (let q = 0; q < 3; q++) C[q] += ([232, 240, 232][q] - C[q]) * foam;
      r += (C[0] - r) * t; g += (C[1] - g) * t; b += (C[2] - b) * t;
    }
    rgb[v] = r; rgb[v + 1] = g; rgb[v + 2] = b;
  }
  // The lowest spot is the bottom of the block of land; water never less than a quarter square above it.
  let low = 0; for (let i = 0; i < n; i++) if (z[i] < low) low = z[i];
  const up = Math.max(1, 0.25 - low); for (let i = 0; i < n; i++) z[i] += up;
  return { w, h, rgb, z };
}
// A soft copy: the middle of a box around each spot, twice.
function soften(src, w, h, r) {
  let a = Float32Array.from(src), b = new Float32Array(a.length);
  const pass = (from, to, len, lines, step, jump) => { for (let l = 0; l < lines; l++) { const o = l * jump; let sum = 0; const get = i => from[o + clamp(i, 0, len - 1) * step]; for (let i = -r; i <= r; i++) sum += get(i); for (let i = 0; i < len; i++) { to[o + i * step] = sum / (2 * r + 1); sum += get(i + r + 1) - get(i - r); } } };
  for (let t = 0; t < 2; t++) { pass(a, b, w, h, 1, w); pass(b, a, h, w, w, 1); }
  return a;
}

export function canvasOf({ w, h, rgb }) {
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { d[i] = rgb[j]; d[i + 1] = rgb[j + 1]; d[i + 2] = rgb[j + 2]; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); return cv;
}
// The heights as a small grey picture: black is the bottom, white `top` squares up.
export function heightsOf({ w, h, z }, top, across = 480) {
  const W = Math.min(across, w), H = Math.max(2, Math.round(W * h / w)), cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d'), im = g.createImageData(W, H);
  for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i += 4) {
    const x0 = Math.floor(k * w / W), x1 = Math.max(x0 + 1, Math.floor((k + 1) * w / W)), y0 = Math.floor(j * h / H), y1 = Math.max(y0 + 1, Math.floor((j + 1) * h / H)); let s = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += z[y * w + x];
    im.data[i] = im.data[i + 1] = im.data[i + 2] = s / (x1 - x0) / (y1 - y0) / top * 255 + 0.5; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); return cv;
}

// The whole board from above on one canvas, w dots across: ground, squares, pieces as outlines, people
// as dots and where the party starts. shape(model) gives [across, deep] in squares when it is known.
export function drawPlan(plan, w, shape = () => null) {
  const cv = canvasOf(paintGround(plan, w)), g = cv.getContext('2d'), px = w / plan.squares[0], font = Math.max(9, Math.round(w / 62)), tags = [];
  g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 1; g.beginPath();
  for (let x = 1; x < plan.squares[0]; x++) { g.moveTo(x * px, 0); g.lineTo(x * px, cv.height); } for (let y = 1; y < plan.squares[1]; y++) { g.moveTo(0, y * px); g.lineTo(w, y * px); } g.stroke();
  for (const p of plan.pieces) {
    const s = shape(p.model), k = p.size || Math.max(...s || [2]), [a, b] = s ? s.map(v => v * k / Math.max(...s)) : [k * 0.8, k * 0.8];
    g.save(); g.translate(p.x * px, p.y * px); g.rotate(p.turn * Math.PI / 180); g.fillStyle = 'rgba(248,239,216,.62)'; g.strokeStyle = 'rgba(40,24,10,.9)'; g.lineWidth = 1.5; g.beginPath(); g.rect(-a * px / 2, -b * px / 2, a * px, b * px); g.fill(); g.stroke(); g.restore();
    if (k >= 2.2) tags.push([p.model.replace(/^.{1,40}? - (?=.)/, ''), p.x * px, p.y * px, '#24160a']);
  }
  const dot = (x, y, r, fill) => { g.beginPath(); g.arc(x * px, y * px, Math.max(4, r * px), 0, 7); g.fillStyle = fill; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); };
  for (const p of plan.people) p.at.forEach(([x, y], i) => { dot(x, y, p.size * 0.45, p.kind === 'npc' ? '#2f855a' : '#9b2c2c'); if (!i) tags.push([p.at.length > 1 ? `${p.name} (${p.at.length})` : p.name, x * px, y * px + p.size * 0.45 * px + font * 0.8, p.kind === 'npc' ? '#17512f' : '#7a1717']); });
  if (plan.party) { dot(...plan.party, 0.9, '#2b6cb0'); tags.push(['Party starts', plan.party[0] * px, plan.party[1] * px + px * 0.9 + font * 0.8, '#173f70']); }
  g.font = `600 ${font}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; const put = [];
  for (const [t, x, y, c] of tags) {
    const half = g.measureText(t).width / 2 + 3, X = clamp(x, half, w - half); let Y = clamp(y, font, cv.height - font);
    if (put.some(q => Math.abs(q[0] - X) < q[2] + half && Math.abs(q[1] - Y) < font * 1.3)) continue; // (a name that would cover another is left out)
    put.push([X, Y, half]); g.fillStyle = 'rgba(255,250,238,.86)'; g.fillRect(X - half, Y - font * 0.65, half * 2, font * 1.3); g.fillStyle = c; g.fillText(t, X, Y);
  }
  return cv;
}
