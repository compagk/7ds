// A player's own figure in 3D: a cardboard cutout made from a picture, or a .glb model. Used by the
// tabletop and by the preview on the character sheets, so both show the same thing.
import { modelLoader } from './glb.js';

export const MOST_TRIANGLES = 300000;
const THICK = 0.035; // of the card's height

// What is wrong with a player's .glb, or '' when it can be used. Players' files are shown on everyone's
// screen, so one that would fetch something from elsewhere or is far too detailed is turned down, both when
// it is uploaded and when it is shown.
export function glbTrouble(buf) {
  const no = 'That file is not a .glb model.'; if (buf.byteLength < 28) return no;
  const v = new DataView(buf); if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(16, true) !== 0x4e4f534a) return no;
  let j; try { j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, v.getUint32(12, true)))); } catch { return no; }
  if ([...(j.buffers || []), ...(j.images || [])].some(x => x?.uri && !/^data:/i.test(x.uri))) return 'That model needs other files beside it. Export it as one .glb with everything inside.';
  let n = 0; for (const m of j.meshes || []) for (const p of m.primitives || []) n += (j.accessors?.[p.indices ?? p.attributes?.POSITION]?.count || 0) / 3;
  if (!n) return 'That file has no 3D shape in it.';
  return n > MOST_TRIANGLES ? `That model is too detailed for the table (${Math.round(n / 1000)},000 triangles, and ${MOST_TRIANGLES / 1000},000 is the most). Export a simpler version.` : '';
}

// Reads a figure's file. path tells what it is (.glb, or a picture for a cardboard figure).
export async function readFigure(T, path, url) {
  if (!url) throw new Error('No access to the figure');
  const r = await fetch(url); if (!r.ok) throw new Error('The figure did not load');
  let o;
  if (/\.glb$/i.test(path)) {
    const buf = await r.arrayBuffer(), bad = glbTrouble(buf); if (bad) throw new Error(bad);
    o = (await (await modelLoader(T)).parseAsync(buf, '')).scene;
  } else o = card(T, await createImageBitmap(await r.blob()));
  o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}

// The picture on both sides of a thick card: thin layers in the card's colour between them make its edge.
function card(T, im) {
  const cv = (paint) => { const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }), g = c.getContext('2d'); paint(g); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  const face = cv(g => g.drawImage(im, 0, 0)), edge = cv(g => { g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#d9cdb4'; g.fillRect(0, 0, im.width, im.height); });
  const w = im.width / im.height, shape = new T.PlaneGeometry(w, 1), o = new T.Group(), N = 6;
  const mat = map => new T.MeshLambertMaterial({ map, alphaTest: 0.5, side: T.DoubleSide }), front = mat(face), side = mat(edge);
  for (let i = 0; i <= N; i++) { const m = new T.Mesh(shape, i === 0 || i === N ? front : side); m.position.set(0, 0.5, (i / N - 0.5) * THICK); o.add(m); }
  return o;
}

// A copy of a figure for a token `across` wide: sized by its height, turned to the front, standing on y = 0.
export function standFigure(T, src, across, turn = 0) {
  const obj = src.clone(true), spin = new T.Group(), holder = new T.Group(); spin.add(obj); spin.rotation.y = -turn * Math.PI / 180; holder.add(spin);
  const box = new T.Box3().setFromObject(spin), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
  const k = Math.min(across * 1.35 / Math.max(size.y, 1e-6), across * 1.3 / Math.max(size.x, size.z, 1e-6));
  spin.position.set(-mid.x, -box.min.y, -mid.z); holder.scale.setScalar(k);
  holder.userData.model = true; holder.userData.foot = [Math.min(size.x * k, across), Math.min(size.z * k, across)];
  return holder;
}
