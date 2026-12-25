// Reading .glb models, packed (slim.js) or not, and making a lighter copy of one. Uses nothing else of the
// site, so the character sheets can use it too.
let glb = null;
export async function modelLoader(T) {
  if (glb) return glb;
  const { MeshoptDecoder } = await import('../../vendor/meshopt/decoder.js'); await MeshoptDecoder.ready;
  return (glb = new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
}
// A lighter copy of a model (slim.js), or null when there is none or it doesn't come out the same size.
export async function lighter(buf) {
  try {
    const { slim } = await import('./slim.js'), out = await slim(buf); if (!out) return null;
    const T = await import('../../vendor/three-3d.js'), L = await modelLoader(T);
    const size = async b => { const g = (await L.parseAsync(b, '')).scene, s = new T.Box3().setFromObject(g).getSize(new T.Vector3()); g.traverse(o => { o.geometry?.dispose(); [o.material].flat().forEach(mt => mt && Object.values(mt).forEach(v => v?.isTexture && v.image?.close?.())); }); return s; };
    const a = await size(buf), b = await size(out), big = Math.max(a.x, a.y, a.z);
    return ['x', 'y', 'z'].every(k => Math.abs(a[k] - b[k]) <= big * 0.01) ? out : null;
  } catch (e) { console.warn('No lighter copy of this model:', e.message); return null; }
}
