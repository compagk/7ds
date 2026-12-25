// Makes a .glb model lighter for the tabletop, in the DM's browser: pictures at most MAX pixels
// across, details too small to see on a table left out, and the shape packed tightly (meshopt).
// Everything a model shows (materials, colours, parts and their names) stays as it is.
import { MeshoptEncoder as Enc } from '../../vendor/meshopt/encoder.js';
import { MeshoptSimplifier as Simp } from '../../vendor/meshopt/simplifier.js';

const MAX = 1024, KEEP = 0.4, OFF = 0.002; // (triangles to aim for, and how far the shape may move, as a share of the part's size)
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const KNOWN = ['POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0', 'COLOR_0'];

// → an ArrayBuffer, or null when the file can't be made much smaller.
export async function slim(buf) {
  await Promise.all([Enc.ready, Simp.ready]);
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546c67) return null;
  const n = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  if (j.extensionsRequired?.length || j.buffers?.length !== 1 || j.buffers[0].uri || buf.byteLength < 28 + n) return null; // (packed some other way already)
  const bin = 28 + n, views = j.bufferViews || [], chunks = []; let size = 0;
  const add = (bytes, extra = {}) => { while (size % 4) { chunks.push(new Uint8Array(1)); size++; } const v = { buffer: 0, byteOffset: size, byteLength: bytes.byteLength, ...extra }; chunks.push(bytes); size += bytes.byteLength; return v; };
  const viewBytes = i => new Uint8Array(buf, bin + (views[i].byteOffset || 0), views[i].byteLength);
  const out = []; let unpacked = 0; // the new bufferViews, and how big they are once unpacked

  const light = shapes(j) ? packShapes() : null;
  if (!light) for (const i of views.keys()) if (!(j.images || []).some(im => im.bufferView === i)) { const { buffer, byteOffset, byteLength, ...rest } = views[i]; out[i] = add(viewBytes(i), rest); }
  await packPictures();
  // Without lighter shapes the old bufferViews keep their numbers; an unused one must still be there.
  for (let i = 0; i < out.length; i++) out[i] ||= { buffer: 0, byteOffset: 0, byteLength: 4 };
  j.bufferViews = out; j.buffers = [{ byteLength: size }];
  if (light) {
    j.buffers.push({ byteLength: unpacked, extensions: { EXT_meshopt_compression: { fallback: true } } });
    j.extensionsRequired = ['EXT_meshopt_compression', 'KHR_mesh_quantization'];
    j.extensionsUsed = [...new Set([...(j.extensionsUsed || []), ...j.extensionsRequired])];
  }
  const text = new TextEncoder().encode(JSON.stringify(j)), tl = Math.ceil(text.length / 4) * 4, bl = Math.ceil(size / 4) * 4;
  const res = new Uint8Array(28 + tl + bl), w = new DataView(res.buffer);
  [0x46546c67, 2, res.length, tl, 0x4e4f534a].forEach((v, i) => w.setUint32(i * 4, v, true));
  res.fill(32, 20, 20 + tl); res.set(text, 20); w.setUint32(20 + tl, bl, true); w.setUint32(24 + tl, 0x004e4942, true);
  let at = 28 + tl; for (const c of chunks) { res.set(c, at); at += c.byteLength; }
  return res.length < buf.byteLength * 0.85 ? res.buffer : null;

  // Every part must be plain triangles that don't move by themselves.
  function shapes() {
    const second = JSON.stringify(j.materials || []).match(/"texCoord":[1-9]/); // (a second set of picture coordinates that something uses)
    return j.meshes?.length && !second && !j.skins?.length && !j.animations?.length && !(j.accessors || []).some(a => a.sparse) && j.meshes.every(m => m.primitives.every(p =>
      (p.mode ?? 4) === 4 && !p.targets && !p.extensions && p.indices != null && p.attributes.POSITION != null && Object.keys(p.attributes).every(k => KNOWN.includes(k) || /^TEXCOORD_[1-9]$/.test(k))));
  }
  function read(i) { // an accessor as plain numbers, one after another
    const a = j.accessors[i], v = views[a.bufferView], A = ARRAYS[a.componentType], c = PARTS[a.type], step = (v.byteStride || c * A.BYTES_PER_ELEMENT) / A.BYTES_PER_ELEMENT;
    const src = new A(buf.slice(bin + (v.byteOffset || 0) + (a.byteOffset || 0), bin + (v.byteOffset || 0) + (a.byteOffset || 0) + ((a.count - 1) * step + c) * A.BYTES_PER_ELEMENT));
    const k = a.normalized ? 1 / FULL[a.componentType] : 1, r = new (A === Float32Array || a.normalized ? Float32Array : Uint32Array)(a.count * c);
    for (let e = 0; e < a.count; e++) for (let q = 0; q < c; q++) r[e * c + q] = src[e * step + q] * k;
    return { data: r, c };
  }
  function packShapes() {
    const accessors = [], done = new Map();
    const pack = (bytes, count, stride, mode, acc, filter) => {
      const enc = Enc.encodeGltfBuffer(bytes, count, stride, mode, 0), { buffer, ...where } = add(enc);
      const byteOffset = Math.ceil(unpacked / 4) * 4; unpacked = byteOffset + count * stride;
      out.push({ buffer: 1, byteOffset, byteLength: count * stride, ...(mode === 'ATTRIBUTES' ? { byteStride: stride, target: 34962 } : { target: 34963 }), extensions: { EXT_meshopt_compression: { buffer: 0, ...where, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } } });
      return accessors.push({ bufferView: out.length - 1, count, ...acc }) - 1;
    };
    for (const m of j.meshes) for (const p of m.primitives) {
      const key = JSON.stringify([p.indices, p.attributes]); if (done.has(key)) { Object.assign(p, done.get(key)); continue; }
      const pos = read(p.attributes.POSITION).data, nor = p.attributes.NORMAL != null ? read(p.attributes.NORMAL).data : null, uv = p.attributes.TEXCOORD_0 != null ? read(p.attributes.TEXCOORD_0).data : null, col = p.attributes.COLOR_0 != null ? read(p.attributes.COLOR_0) : null;
      let idx = Uint32Array.from(read(p.indices).data); const verts = pos.length / 3;
      const parts = [[nor, 3, 0.4], [uv, 2, 0.6], [col?.data, col?.c, 0.6]].filter(x => x[0]), wide = parts.reduce((s, x) => s + x[1], 0);
      if (idx.length > 900) {
        const want = Math.floor(idx.length * KEEP / 3) * 3, at = new Float32Array(verts * wide);
        for (let v = 0; v < verts; v++) { let o = v * wide; for (const [d, c] of parts) for (let q = 0; q < c; q++) at[o++] = d[v * c + q]; }
        idx = (wide ? Simp.simplifyWithAttributes(idx, pos, 3, at, wide, parts.flatMap(x => Array(x[1]).fill(x[2])), null, want, OFF) : Simp.simplify(idx, pos, 3, want, OFF))[0];
      }
      const [remap, count] = Enc.reorderMesh(idx, true, true), attributes = {}; // (also drops corners nobody uses any more)
      const sorted = (d, c, wide, fill = 0) => { const r = new Float32Array(count * wide).fill(fill); for (let v = 0; v < verts; v++) if (remap[v] !== 0xffffffff) for (let q = 0; q < c; q++) r[remap[v] * wide + q] = d[v * c + q]; return r; };
      const P = sorted(pos, 3, 3), min = [Infinity, Infinity, Infinity], max = min.map(x => -x);
      for (let i = 0; i < P.length; i++) { min[i % 3] = Math.min(min[i % 3], P[i]); max[i % 3] = Math.max(max[i % 3], P[i]); }
      attributes.POSITION = pack(Enc.encodeFilterExp(P, count, 12, 14, 'SharedComponent'), count, 12, 'ATTRIBUTES', { componentType: 5126, type: 'VEC3', min, max }, 'EXPONENTIAL');
      if (nor) attributes.NORMAL = pack(Enc.encodeFilterOct(sorted(nor, 3, 4), count, 4, 8), count, 4, 'ATTRIBUTES', { componentType: 5120, normalized: true, type: 'VEC3' }, 'OCTAHEDRAL');
      if (uv) attributes.TEXCOORD_0 = pack(Enc.encodeFilterExp(sorted(uv, 2, 2), count, 8, 13, 'SharedComponent'), count, 8, 'ATTRIBUTES', { componentType: 5126, type: 'VEC2' }, 'EXPONENTIAL');
      if (col) attributes.COLOR_0 = pack(Uint8Array.from(sorted(col.data, col.c, 4, 1), x => Math.round(Math.max(0, Math.min(1, x)) * 255)), count, 4, 'ATTRIBUTES', { componentType: 5121, normalized: true, type: 'VEC4' });
      const short = count < 65536, I = short ? Uint16Array.from(idx) : idx;
      const fresh = { attributes, indices: pack(new Uint8Array(I.buffer, I.byteOffset, I.byteLength), I.length, short ? 2 : 4, 'TRIANGLES', { componentType: short ? 5123 : 5125, type: 'SCALAR' }) };
      done.set(key, fresh); Object.assign(p, fresh);
    }
    j.accessors = accessors; return true;
  }
  async function packPictures() {
    for (const im of j.images || []) {
      if (im.bufferView == null) continue;
      const old = viewBytes(im.bufferView); let bytes = old, type = im.mimeType;
      try {
        const pic = await createImageBitmap(new Blob([old], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), k = Math.min(1, MAX / Math.max(pic.width, pic.height));
        const cv = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(pic.width * k)), height: Math.max(1, Math.round(pic.height * k)) }), g = cv.getContext('2d');
        g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, cv.width, cv.height); pic.close();
        // (Safari can't write WebP; a JPEG has no see-through parts, so a PNG stays a PNG there.)
        const blob = ['image/webp', type].map(t => () => new Promise(ok => cv.toBlob(ok, t, 0.84))); let b = await blob[0](); if (b?.type !== 'image/webp') b = await blob[1]();
        if (b && (b.size < old.length || k < 1)) { bytes = new Uint8Array(await b.arrayBuffer()); type = b.type; }
      } catch (e) { console.warn('A picture in the model was left as it is:', e.message); }
      const v = add(bytes); if (light) { out.push(v); im.bufferView = out.length - 1; } else out[im.bufferView] = v;
      im.mimeType = type;
    }
    // WebP pictures are named through their own extension.
    let webp = false;
    for (const t of j.textures || []) if (j.images[t.source]?.mimeType === 'image/webp') { t.extensions = { ...t.extensions, EXT_texture_webp: { source: t.source } }; webp = true; }
    if (webp) j.extensionsUsed = [...new Set([...(j.extensionsUsed || []), 'EXT_texture_webp'])];
  }
}
