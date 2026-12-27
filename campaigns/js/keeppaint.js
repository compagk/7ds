// Turns what the GM assistant wrote (keepplan.js) into pictures: a handwritten letter with a wax seal, a
// poster, a printed page, or a drawing on old paper. Shared with the assistant's own page, which carries a
// copy of this file and of the fonts: keep both the same.
const W = 1200, TALLEST = 4200;
const FONTS = { 'Keep Hand': 'caveat', 'Keep Print': 'im-fell-english', 'Keep Black': 'pirata-one' };
const INK = '#2b1d10', SERIF = ', Georgia, serif';
let fonts = null;
const fontsReady = base => fonts ||= Promise.all(Object.entries(FONTS).map(([name, file]) => new FontFace(name, `url(${new URL(file + '.woff2', base)})`).load().then(f => document.fonts.add(f)).catch(() => {}))); // a plain serif will do without them
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });

// ---------------------------------------------------------------- the drawing
// Claude's drawing is only ever shown as a picture, where a browser runs no scripts and loads nothing from
// elsewhere. What could still get in the way of that is taken out first.
export async function readArt(svg) {
  let root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg' || root.querySelector('parsererror')) root = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg'); // small slips in the markup are mended this way
  if (!root) throw new Error('The drawing could not be read.');
  root.querySelectorAll('script,foreignObject,image,iframe,audio,video,a,animate,animateTransform,animateMotion,set').forEach(e => e.localName === 'a' ? e.replaceWith(...e.childNodes) : e.remove());
  for (const e of [root, ...root.querySelectorAll('*')]) for (const a of [...e.attributes]) if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !a.value.startsWith('#')) || /url\(\s*['"]?(?!['"]?#)/i.test(a.value)) e.removeAttribute(a.name);
  const box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number), size = n => parseFloat(root.getAttribute(n));
  let [w, h] = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0 ? box.slice(2) : [size('width') || 600, size('height') || 400];
  if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  h = Math.max(w / 4, Math.min(w * 2.5, h)); const k = 1600 / Math.max(w, h); w *= k; h *= k;
  root.setAttribute('width', Math.round(w)); root.setAttribute('height', Math.round(h)); root.removeAttribute('style');
  let text = new XMLSerializer().serializeToString(root); if (!/^<svg[^>]*\sxmlns=/.test(text)) text = text.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
  try { await img.decode(); } catch { throw new Error('The drawing could not be read.'); }
  return { img, w, h };
}

// ---------------------------------------------------------------- paper
const seeded = text => { let a = 2166136261; for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619); return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
// Old paper: soft blotches, a little grain, and edges that have browned.
function paper(w, h, rnd, [r, g, b]) {
  const k = 4, pw = Math.ceil(w / k), ph = Math.ceil(h / k), small = canvas(pw, ph), c = small.getContext('2d'), d = c.createImageData(pw, ph);
  const layers = [[90, 1], [34, .55], [11, .3]].map(([size, much]) => { const n = Math.ceil(pw / size) + 2, m = Math.ceil(ph / size) + 2; return { size, much, n, v: Float32Array.from({ length: n * m }, rnd) }; });
  const ease = t => t * t * (3 - 2 * t);
  for (let y = 0, i = 0; y < ph; y++) for (let x = 0; x < pw; x++, i += 4) {
    let v = 0; for (const l of layers) { const X = x / l.size, Y = y / l.size, x0 = X | 0, y0 = Y | 0, fx = ease(X - x0), fy = ease(Y - y0), at = y0 * l.n + x0; v += l.much * ((l.v[at] * (1 - fx) + l.v[at + 1] * fx) * (1 - fy) + (l.v[at + l.n] * (1 - fx) + l.v[at + l.n + 1] * fx) * fy); }
    const edge = Math.min(x, y, pw - x, ph - y) + (v - .9) * 22, dark = 1 - Math.max(0, 1 - edge / 26) * .34 - (v - .9) * .13 + (rnd() - .5) * .03;
    d.data[i] = r * dark; d.data[i + 1] = g * (dark - (1 - dark) * .12); d.data[i + 2] = b * (dark - (1 - dark) * .35); d.data[i + 3] = 255;
  }
  c.putImageData(d, 0, 0);
  const out = canvas(w, h), o = out.getContext('2d'); o.imageSmoothingQuality = 'high'; o.drawImage(small, 0, 0, w, h); return out;
}
function seal(c, x, y, r, { mark, color }, rnd) {
  c.save(); c.translate(x, y); c.rotate(-.12);
  const rim = Array.from({ length: 14 }, () => r * (1 + (rnd() - .35) * .16)), blob = () => { c.beginPath(); rim.forEach((a, i) => { const t = i / 14 * Math.PI * 2, u = (i + 1) / 14 * Math.PI * 2, n = rim[(i + 1) % 14], mx = (Math.cos(t) * a + Math.cos(u) * n) / 2, my = (Math.sin(t) * a + Math.sin(u) * n) / 2; i ? c.quadraticCurveTo(Math.cos(t) * a, Math.sin(t) * a, mx, my) : c.moveTo(mx, my); }); c.quadraticCurveTo(rim[0], 0, (rim[0] + Math.cos(Math.PI / 7) * rim[1]) / 2, Math.sin(Math.PI / 7) * rim[1] / 2); c.closePath(); };
  blob(); c.shadowColor = 'rgba(40,20,5,.55)'; c.shadowBlur = 14; c.shadowOffsetY = 6; c.fillStyle = color; c.fill(); c.shadowColor = 'transparent';
  const g = c.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r * 1.1); g.addColorStop(0, 'rgba(255,255,255,.38)'); g.addColorStop(.45, 'rgba(255,255,255,.04)'); g.addColorStop(1, 'rgba(0,0,0,.38)'); c.fillStyle = g; c.fill();
  c.lineWidth = r * .07; c.strokeStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.arc(0, 0, r * .72, 0, 7); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(0, r * .03, r * .72, 0, 7); c.stroke();
  c.font = `${r * (mark.length > 1 ? .8 : 1.05)}px "Keep Black"${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.25)'; c.fillText(mark, 1, r * .07 + 2); c.fillStyle = 'rgba(0,0,0,.45)'; c.fillText(mark, 0, r * .05); c.restore();
}

// ---------------------------------------------------------------- words
const bare = t => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*([^*\s][^*]*?)\*/g, '$1').replace(/^\s*>\s?/, '');
function wrap(c, text, width) {
  const out = []; let line = '';
  for (const word of text.split(/\s+/)) { const next = line ? line + ' ' + word : word; if (line && c.measureText(next).width > width) { out.push(line); line = word; } else line = next; }
  out.push(line); return out;
}
// Lines of text with their places, for one size of writing.
function setText(c, text, font, size, width, { gap = 1.35, sign, center } = {}) {
  const lines = []; let y = 0; const parts = text.split(/\n{2,}/);
  parts.forEach((part, n) => {
    const rows = part.split('\n'), signs = sign && n && n === parts.length - 1 && rows.length < 4 && rows.every(r => r.length < 48);
    for (const row of rows) {
      const head = /^\s*#{1,6}\s+(.*)/.exec(row), item = /^\s*[-*•]\s+(.*)/.exec(row), s = head ? size * 1.3 : size; c.font = `${s}px ${font}`;
      for (const [i, t] of wrap(c, bare(head?.[1] ?? item?.[1] ?? row), width - (item ? size : 0)).entries()) { y += s * gap; lines.push({ t: item && !i ? '•  ' + t : t, y, font: c.font, x: signs ? 1 : center || head ? .5 : 0, inset: item && i ? size * .8 : 0 }); }
    }
    y += size * .6;
  });
  return { lines, height: y };
}
function write(c, set, x, y, width, color) {
  c.fillStyle = color; c.textBaseline = 'alphabetic';
  for (const l of set.lines) { c.font = l.font; c.textAlign = l.x === 1 ? 'right' : l.x ? 'center' : 'left'; c.fillText(l.t, x + width * l.x + l.inset, y + l.y); }
}
// The biggest writing that keeps the whole on one sheet of a sensible height, or the smallest there is.
function best(c, text, font, sizes, width, room, how) { let s; for (const size of sizes) { s = setText(c, text, font, size, width, how); if (s.height <= room) break; } return s; }

const PAPER = { letter: [236, 219, 184], poster: [224, 199, 150], page: [240, 228, 200], picture: [236, 222, 190], map: [229, 208, 165] };
// The picture for one entry, or null when it has none: only handouts are made into one without a drawing.
export async function paintKeep(e, fontBase) {
  if (e.kind !== 'handout' && !e.art) return null;
  const [art] = await Promise.all([e.art ? readArt(e.art) : null, fontsReady(fontBase)]);
  const look = e.kind === 'handout' ? e.look || 'page' : 'picture', rnd = seeded(e.name + e.text), c = canvas(1, 1).getContext('2d'), blank = PAPER[look];
  if (look === 'picture' || look === 'map') {
    if (!art) return look === e.look ? paintKeep({ ...e, look: 'page' }, fontBase) : null;
    const pad = 60, w = art.w >= art.h ? W : Math.round(W * Math.max(.5, art.w / art.h)), ah = (w - pad * 2) * art.h / art.w, out = paper(w, ah + pad * 2, rnd, blank), o = out.getContext('2d'), grain = canvas(w - pad * 2, ah);
    grain.getContext('2d').drawImage(out, pad, pad, w - pad * 2, ah, 0, 0, w - pad * 2, ah);
    o.drawImage(art.img, pad, pad, w - pad * 2, ah); o.globalCompositeOperation = 'multiply'; o.globalAlpha = .4; o.drawImage(grain, pad, pad); o.globalAlpha = 1; // the paper shows through the ink
    o.strokeStyle = 'rgba(60,38,16,.75)'; o.lineWidth = 5; o.strokeRect(pad - 12, pad - 12, w - pad * 2 + 24, ah + 24); o.lineWidth = 1.5; o.strokeRect(pad - 22, pad - 22, w - pad * 2 + 44, ah + 44); return out;
  }
  const pad = look === 'letter' ? 130 : 110, width = W - pad * 2, hand = look === 'letter', center = look === 'poster';
  const title = hand ? null : best(c, e.name, center ? `"Keep Black"${SERIF}` : `"Keep Print"${SERIF}`, center ? [170, 140, 115, 92, 76] : [76, 62, 52], width, center ? 340 : 200, { gap: 1.05, center: true });
  const aw = art && Math.min(width * (hand ? .55 : .86), (center ? 760 : 620) * art.w / art.h), ah = art ? aw * art.h / art.w : 0;
  const words = e.text && best(c, e.text, hand ? `"Keep Hand"${SERIF}` : `"Keep Print"${SERIF}`, hand ? [56, 50, 44, 38, 34] : center ? [52, 46, 40, 34, 30] : [40, 36, 32, 28], width, hand ? 1300 : 1500, { sign: hand, center, gap: hand ? 1.18 : 1.36 });
  const gap = 44, sealed = hand && e.seal ? 150 : 0, all = pad + (title ? title.height + gap : 0) + (art ? ah + gap : 0) + (words ? words.height : 0) + sealed + pad;
  if (all > TALLEST) return art ? paintKeep({ ...e, look: 'picture' }, fontBase) : null; // too long for a picture: the site shows the words themselves
  const H = Math.max(all, hand ? 760 : 900), out = paper(W, H, rnd, blank), o = out.getContext('2d'); let y = pad + (H - all) / 2.6;
  if (hand) for (const f of [1 / 3, 2 / 3]) { const g = o.createLinearGradient(0, H * f - 16, 0, H * f + 16); g.addColorStop(0, 'rgba(90,60,25,0)'); g.addColorStop(.48, 'rgba(90,60,25,.16)'); g.addColorStop(.52, 'rgba(255,250,230,.35)'); g.addColorStop(1, 'rgba(255,250,230,0)'); o.fillStyle = g; o.fillRect(0, H * f - 16, W, 32); } // where it was folded
  else { o.strokeStyle = 'rgba(60,38,16,.7)'; o.lineWidth = center ? 7 : 2.5; o.strokeRect(46, 46, W - 92, H - 92); o.lineWidth = 1.5; o.strokeRect(60, 60, W - 120, H - 120); }
  if (title) {
    write(o, title, pad, y - 24, width, INK); y += title.height - 6; o.fillStyle = 'rgba(60,38,16,.7)'; o.fillRect(W / 2 - 170, y, 340, 2.5);
    o.save(); o.translate(W / 2, y + 1); o.rotate(Math.PI / 4); o.fillRect(-8, -8, 16, 16); o.restore(); y += gap + 6;
  }
  if (art) { o.save(); o.globalCompositeOperation = 'multiply'; o.drawImage(art.img, (W - aw) / 2, y, aw, ah); o.restore(); y += ah + gap; }
  if (words) { write(o, words, pad, y - 14, width, hand ? '#2a2347' : INK); y += words.height; }
  if (sealed) seal(o, W * .5, Math.min(H - pad * .6 - 66, y + 74), 66, e.seal, rnd);
  return out;
}
