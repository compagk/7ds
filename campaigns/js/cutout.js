// Turns a picture into a cardboard figure: the plain background is taken away, starting from the picture's
// edges, and what is left gets a pale border like a printed standee. Runs in the browser; nothing is sent.
const TALL = 768, WIDE = 640;

export async function readPicture(file) {
  if (file.size > 30 * 1024 * 1024) throw new Error('That picture is too big. Choose one under 30 MB.');
  let b; try { b = await createImageBitmap(file); } catch { throw new Error('This browser can’t open that file as a picture. Try a JPG or PNG.'); }
  const k = Math.min(1, TALL / b.height, WIDE / b.width), w = Math.max(1, Math.round(b.width * k)), h = Math.max(1, Math.round(b.height * k));
  const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, w, h); b.close?.();
  const d = g.getImageData(0, 0, w, h); let clear = 0; for (let i = 3; i < d.data.length; i += 4) if (d.data[i] < 40) clear++;
  return { w, h, d, clear: clear > w * h * 0.02 }; // clear: the picture already has a see-through background
}
const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

// keep[i] = 1 where the figure is. amount 0..100 = how different from the background a dot must be to stay.
export function findFigure({ w, h, d, clear }, amount) {
  const px = d.data, n = w * h, keep = new Uint8Array(n).fill(1);
  if (clear) for (let i = 0; i < n; i++) keep[i] = px[i * 4 + 3] >= 128 ? 1 : 0;
  else if (amount > 0) {
    const tol = 8 + amount * 1.5, step = 5 + amount * 0.35, from = new Int32Array(n).fill(-1), todo = new Int32Array(n); let end = 0;
    const far = (a, b) => { const r = px[a * 4] - px[b * 4], g = px[a * 4 + 1] - px[b * 4 + 1], u = px[a * 4 + 2] - px[b * 4 + 2]; return Math.sqrt(r * r * 0.9 + g * g * 1.4 + u * u * 0.7); };
    // The background is what most of the top and the sides look like; a figure often reaches the bottom edge.
    const edge = []; for (let x = 0; x < w; x++) edge.push(x); for (let y = 1; y < h; y++) edge.push(y * w, y * w + w - 1);
    const kinds = []; for (const i of edge) { const k = kinds.find(k => far(k.i, i) < tol * 0.6); if (k) k.n++; else if (kinds.length < 40) kinds.push({ i, n: 1 }); }
    const back = kinds.filter(k => k.n > edge.length * 0.08);
    for (let x = 0; x < w; x++) edge.push((h - 1) * w + x); // (between the legs, say)
    for (const i of edge) if (from[i] < 0) { const k = back.find(k => far(k.i, i) < tol * 0.6); if (k) { from[i] = i; todo[end++] = i; } }
    for (let at = 0; at < end; at++) {
      const i = todo[at], x = i % w; keep[i] = 0;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && from[j] < 0 && far(i, j) < step && far(from[i], j) < tol) { from[j] = from[i]; todo[end++] = j; }
    }
  }
  return biggest(keep, w, h);
}
// Only the biggest piece, and others at least a twelfth of its size, are part of the figure.
function biggest(keep, w, h) {
  const n = w * h, piece = new Int32Array(n), sizes = [0], todo = new Int32Array(n);
  for (let s = 0; s < n; s++) if (keep[s] && !piece[s]) {
    const id = sizes.length; let at = 0, end = 1; todo[0] = s; piece[s] = id;
    while (at < end) { const i = todo[at++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && keep[j] && !piece[j]) { piece[j] = id; todo[end++] = j; } }
    sizes.push(end);
  }
  const most = Math.max(...sizes.slice(1).concat(0)); let left = 0;
  for (let i = 0; i < n; i++) { keep[i] = keep[i] && sizes[piece[i]] >= most / 12 ? 1 : 0; left += keep[i]; }
  return { keep, share: left / n };
}

// The finished card as a canvas. When hardly anything (or nearly everything) was background, the whole
// picture becomes a card with rounded corners. → { canvas, whole }
export function makeCard(pic, amount) {
  const { w, h, d } = pic, { keep, share } = findFigure(pic, amount), whole = share > 0.94 || share < 0.03, rim = Math.max(4, Math.round(Math.max(w, h) * 0.014));
  const cut = canvas(w, h), g = cut.getContext('2d'); let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
  if (whole) { const t = canvas(w, h); t.getContext('2d').putImageData(d, 0, 0); g.beginPath(); g.roundRect(0, 0, w, h, Math.min(w, h) * 0.06); g.clip(); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(t, 0, 0); }
  else {
    const out = new ImageData(new Uint8ClampedArray(d.data), w, h); x0 = w; y0 = h; x1 = y1 = 0;
    for (let i = 0; i < w * h; i++) { if (!keep[i]) { out.data[i * 4 + 3] = 0; continue; } const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    g.putImageData(out, 0, 0);
  }
  const W = x1 - x0 + 1, H = y1 - y0 + 1, shape = canvas(w, h), s = shape.getContext('2d'); s.drawImage(cut, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#fbf6ea'; s.fillRect(0, 0, w, h);
  const c = canvas(W + rim * 2, H + rim), o = c.getContext('2d'); // (no border below: the figure stands on its base)
  for (let a = 0; a < 24; a++) o.drawImage(shape, rim - x0 + Math.cos(a * Math.PI / 12) * rim, rim - y0 + Math.sin(a * Math.PI / 12) * rim);
  o.drawImage(cut, rim - x0, rim - y0);
  return { canvas: c, whole };
}
// WebP where the browser can write it (Safari can't), PNG otherwise.
export async function cardFile(c) {
  const b = await new Promise(ok => c.toBlob(ok, 'image/webp', 0.88)); if (b?.type === 'image/webp') return b;
  return new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(new Error('The picture could not be saved.')), 'image/png'));
}
