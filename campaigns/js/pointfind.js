// Quick answers to "what does this line hit?" for detailed 3D models. three.js tries every triangle of
// a model, which takes far too long when it is asked for each step of a drag. Here a model's triangles
// are sorted once into a tree of boxes, so a line only meets the few it passes close to.
const LEAF = 8;
const trees = new WeakMap(); // geometry -> its tree

function grow(geo) {
  const at = geo.attributes.position, ix = geo.index, n = (ix ? ix.count : at.count) / 3 | 0, pos = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) { pos[i * 3] = at.getX(i); pos[i * 3 + 1] = at.getY(i); pos[i * 3 + 2] = at.getZ(i); }
  const tri = new Uint32Array(n * 3); for (let i = 0; i < n * 3; i++) tri[i] = ix ? ix.getX(i) : i;
  const mid = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) mid[i * 3 + a] = pos[tri[i * 3] * 3 + a] + pos[tri[i * 3 + 1] * 3 + a] + pos[tri[i * 3 + 2] * 3 + a];
  const order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i;
  const node = (from, to) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], ml = [Infinity, Infinity, Infinity], mh = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) for (let a = 0, t = order[i] * 3; a < 3; a++) {
      for (let c = 0; c < 3; c++) { const v = pos[tri[t + c] * 3 + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
      const m = mid[t + a]; if (m < ml[a]) ml[a] = m; if (m > mh[a]) mh[a] = m;
    }
    const me = { lo, hi, from, to, a: null, b: null }; if (to - from <= LEAF) return me;
    // Halved across the middle of its longest side.
    let ax = 0; for (let a = 1; a < 3; a++) if (mh[a] - ml[a] > mh[ax] - ml[ax]) ax = a;
    const half = (ml[ax] + mh[ax]) / 2; let i = from, k = to - 1;
    while (i <= k) { if (mid[order[i] * 3 + ax] < half) i++; else { const s = order[i]; order[i] = order[k]; order[k--] = s; } }
    if (i === from || i === to) i = (from + to) >> 1; // (all in one spot)
    me.a = node(from, i); me.b = node(i, to); return me;
  };
  return { pos, tri, order, top: n ? node(0, n) : null };
}
const treeOf = geo => { let t = trees.get(geo); if (!t) trees.set(geo, t = grow(geo)); return t; };

// Trees are grown while the browser has nothing better to do, or else the first time one is needed.
const queue = []; let waiting = false;
const idle = f => globalThis.requestIdleCallback ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 60);
function next() { const g = queue.shift(); if (g) treeOf(g); waiting = !!queue.length; if (waiting) idle(next); }

// Makes a placed model quick to point at.
export function quicken(T, model) {
  model.traverse(o => {
    const geo = o.geometry, at = geo?.attributes?.position; if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !at || Object.keys(geo.morphAttributes || {}).length || (geo.index || at).count < 900) return;
    if (geo.drawRange.start || geo.drawRange.count !== Infinity) return;
    if (!trees.has(geo) && !queue.includes(geo)) { queue.push(geo); if (!waiting) { waiting = true; idle(next); } }
    o.raycast = (caster, out) => find(T, o, treeOf(geo), caster, out);
  });
}

function find(T, mesh, tree, caster, out) {
  const mt = [mesh.material].flat()[0]; if (!tree.top || !mt) return;
  const inv = mesh.matrixWorld.clone().invert(), o = caster.ray.origin.clone().applyMatrix4(inv), e = inv.elements, w = caster.ray.direction;
  // The direction keeps its stretched length, so distances along the line stay those of the world.
  const O = [o.x, o.y, o.z], V = [e[0] * w.x + e[4] * w.y + e[8] * w.z, e[1] * w.x + e[5] * w.y + e[9] * w.z, e[2] * w.x + e[6] * w.y + e[10] * w.z];
  const { pos, tri, order } = tree, flip = mt.side === T.BackSide ? -1 : 1, both = mt.side === T.DoubleSide, stack = [tree.top];
  while (stack.length) {
    const n = stack.pop(); let t0 = caster.near, t1 = caster.far;
    for (let a = 0; a < 3 && t0 <= t1; a++) {
      if (V[a] === 0) { if (O[a] < n.lo[a] || O[a] > n.hi[a]) t0 = Infinity; continue; }
      const p = (n.lo[a] - O[a]) / V[a], q = (n.hi[a] - O[a]) / V[a]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    }
    if (!(t0 <= t1 + 1e-6)) continue; if (n.a) { stack.push(n.a, n.b); continue; }
    for (let i = n.from; i < n.to; i++) {
      const k = order[i] * 3, a = tri[k] * 3, b = tri[k + 1] * 3, c = tri[k + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const px = V[1] * vz - V[2] * vy, py = V[2] * vx - V[0] * vz, pz = V[0] * vy - V[1] * vx, det = ux * px + uy * py + uz * pz;
      if (det === 0 || (!both && det * flip < 0)) continue;
      const sx = O[0] - pos[a], sy = O[1] - pos[a + 1], sz = O[2] - pos[a + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (V[0] * qx + V[1] * qy + V[2] * qz) / det; if (v < 0 || u + v > 1) continue;
      const t = (vx * qx + vy * qy + vz * qz) / det; if (t < caster.near || t > caster.far) continue;
      out.push({ distance: t, point: caster.ray.at(t, new T.Vector3()), object: mesh, faceIndex: order[i], face: { a: tri[k], b: tri[k + 1], c: tri[k + 2], normal: new T.Vector3(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx).normalize(), materialIndex: 0 } });
    }
  }
}
