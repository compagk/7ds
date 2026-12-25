// 3D landscapes. A painted ground ('site:grounds/<name>.jpg') comes with a second small picture,
// '<name>h.png', that says how high each spot is: black is the bottom of the board and white is
// TOP squares up. The board becomes a block of land standing on y = 0, with hills, quays, walls and
// sunken water, and pieces stand at the height of the land under them.
//
// A ground painted for one board ('…-land.jpg', boardmake.js) carries its heights inside the same file,
// after the end of the picture, where nothing that shows pictures looks. So whoever may see the map gets
// both, and players get neither until the board is on the table.
export const TOP = 6; const ACROSS = 300; // (points across the land; more makes sharper edges and more work)

export const landPath = path => /^site:grounds\/[\w-]+\.jpg$/.test(path || '') ? path.replace(/\.jpg$/, 'h.png') : '';

const MARK = '7DSLAND1';
export const ownLand = path => /-land\.jpg$/.test(path || '') && !/^(site|lib):/.test(path);
export const packLand = (picture, heights) => { const n = new DataView(new ArrayBuffer(4)); n.setUint32(0, heights.size); return new Blob([picture, heights, n, MARK], { type: 'image/jpeg' }); };
let last = { url: '', high: '' }; // the heights of the map looked at last, as an address of their own
export async function unpackLand(url) {
  if (last.url === url) return last.high;
  const b = await (await fetch(url)).arrayBuffer(), n = b.byteLength; let high = '';
  if (n > 12 && new TextDecoder().decode(new Uint8Array(b, n - 8)) === MARK) { const size = new DataView(b).getUint32(n - 12); if (size < n - 12) high = URL.createObjectURL(new Blob([new Uint8Array(b, n - 12 - size, size)], { type: 'image/png' })); }
  if (last.high) URL.revokeObjectURL(last.high); last = { url, high }; return high;
}

// The heights in squares, w across and h down.
export function readHeights(img) {
  const w = img.naturalWidth, h = img.naturalHeight, cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0); const px = g.getImageData(0, 0, w, h).data, z = new Float32Array(w * h);
  for (let i = 0; i < z.length; i++) z[i] = px[i * 4] / 255 * TOP;
  return { w, h, z };
}

// The part of the map in view (crop), W by D world units, with squares of `cell`.
export function makeLand(T, src, { W, D, cell, crop }) {
  const nx = Math.min(ACROSS, src.w - 1), ny = Math.max(1, Math.round(nx * D / W)), z = new Float32Array((nx + 1) * (ny + 1)); let top = 0;
  const read = (u, v) => {
    const x = Math.max(0, Math.min(1, u)) * (src.w - 1), y = Math.max(0, Math.min(1, v)) * (src.h - 1), x0 = Math.min(src.w - 2, x | 0), y0 = Math.min(src.h - 2, y | 0), fx = x - x0, fy = y - y0, i = y0 * src.w + x0;
    return (src.z[i] * (1 - fx) + src.z[i + 1] * fx) * (1 - fy) + (src.z[i + src.w] * (1 - fx) + src.z[i + src.w + 1] * fx) * fy;
  };
  for (let j = 0, i = 0; j <= ny; j++) for (let k = 0; k <= nx; k++, i++) { z[i] = read(crop.x + k / nx * crop.w, crop.y + j / ny * crop.h) * cell; top = Math.max(top, z[i]); }
  function at(x, zz) {
    const a = Math.max(0, Math.min(1, x / W + 0.5)) * nx, b = Math.max(0, Math.min(1, zz / D + 0.5)) * ny, x0 = Math.min(nx - 1, a | 0), y0 = Math.min(ny - 1, b | 0), fx = a - x0, fy = b - y0, i = y0 * (nx + 1) + x0;
    return (z[i] * (1 - fx) + z[i + 1] * fx) * (1 - fy) + (z[i + nx + 1] * (1 - fx) + z[i + nx + 2] * fx) * fy;
  }
  return {
    at,
    // The height a piece with a base of radius r stands at: the middle one of nine spots.
    stand(x, zz, r) { const ys = [at(x, zz)]; for (let i = 0; i < 8; i++) ys.push(at(x + Math.cos(i * Math.PI / 4) * r, zz + Math.sin(i * Math.PI / 4) * r)); return ys.sort((a, b) => a - b)[4]; },
    // Where a line of sight first meets the land, or null.
    hit(ray, out) {
      const o = ray.origin, d = ray.direction; if (d.y > -1e-4) return null;
      const t0 = Math.max(0, (top + 0.01 - o.y) / d.y), t1 = -o.y / d.y, n = Math.max(24, Math.min(600, Math.ceil((t1 - t0) * Math.hypot(d.x, d.z) / (W / nx)))); let a = t0;
      const over = t => { const x = o.x + d.x * t, y = o.z + d.z * t; return Math.abs(x) > W / 2 || Math.abs(y) > D / 2 ? 1 : o.y + d.y * t - at(x, y); };
      for (let i = 1; i <= n; i++) {
        let b = t0 + (t1 - t0) * i / n; if (over(b) > 0) { a = b; continue; }
        for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (over(m) > 0) a = m; else b = m; }
        return out.copy(d).multiplyScalar(b).add(o);
      }
      return null;
    },
    // The surface, for a mesh lying flat (turned -90° about x) and scaled W by D.
    // simp (vendor/meshopt/simplifier.js) leaves out points on level ground: the shape stays within a
    // hundredth of a square, with about a quarter of the triangles.
    surface(simp) { const g = new T.PlaneGeometry(1, 1, nx, ny), p = g.attributes.position; for (let i = 0; i < z.length; i++) p.setZ(i, z[i]); g.computeVertexNormals();
      if (simp) { const at = new Float32Array(z.length * 3); for (let i = 0; i < z.length; i++) { at[i * 3] = p.getX(i) * W; at[i * 3 + 1] = p.getY(i) * D; at[i * 3 + 2] = z[i]; }
        g.setIndex(new T.BufferAttribute(simp.simplify(new Uint32Array(g.index.array), at, 3, 3, cell * 0.01, ['LockBorder', 'ErrorAbsolute'])[0], 1)); }
      return g; },
    // The four sides of the block, coloured like the edge above them.
    sides() {
      return [[1, 0], [1, 1], [0, 0], [0, 1]].map(([across, far]) => {
        const n = across ? nx : ny, g = new T.PlaneGeometry(1, 1, n, 1), p = g.attributes.position, uv = g.attributes.uv, e = far ? 0.997 : 0.003;
        for (let r = 0, i = 0; r < 2; r++) for (let k = 0; k <= n; k++, i++) {
          const f = k / n, x = across ? (f - 0.5) * W : (far - 0.5) * W, y = across ? (far - 0.5) * D : (f - 0.5) * D, up = z[across ? far * ny * (nx + 1) + k : k * (nx + 1) + far * nx];
          p.setXYZ(i, x, r ? 0 : up, y); uv.setXY(i, across ? f : e, 1 - (across ? e : f));
        }
        g.computeVertexNormals(); return g;
      });
    },
  };
}
