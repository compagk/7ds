// "Your figure on the table": a player adds a picture or model of their character, and it stands on their
// token in the 3D view. Their DM can do it for them. Opened from both character sheets and by the DM, so it brings its own look and uses nothing of either.
import { readPicture, makeCard, cardFile } from './cutout.js';
import { readFigure, standFigure, glbTrouble } from './figure3d.js';

const CSS = `.figdlg{border:1px solid #7a5a3a;border-radius:14px;background:#1d1611;color:#f3e9da;max-width:min(720px,94vw);width:720px;padding:20px;font:16px/1.45 "Alegreya Sans",system-ui,sans-serif}
.figdlg::backdrop{background:#000a}.figdlg h2{margin:0 0 4px;font-size:24px;color:#fff}.figdlg p{margin:4px 0 12px;color:#e3d5c1}.figdlg .fgrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px}
.figdlg .fview{position:relative;border-radius:12px;background:#0f1a22;aspect-ratio:1;overflow:hidden;display:grid;place-items:center;text-align:center;color:#c9d3da}.figdlg .fview canvas{position:absolute;inset:0;width:100%!important;height:100%!important;touch-action:none;cursor:grab}.figdlg .fview.over{outline:3px dashed #f0a04b}
.figdlg .fview img{max-width:90%;max-height:90%}.figdlg .fview span{padding:16px}.figdlg .fbtn,.figdlg button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;padding:8px 14px;border-radius:10px;border:1px solid #8a6a48;background:#33261b;color:#f8eedf;font:inherit;font-weight:600;cursor:pointer;text-align:center;box-sizing:border-box}
.figdlg button.main{background:#e07b1f;border-color:#e07b1f;color:#1a0f05}.figdlg button:disabled{opacity:.5;cursor:default}.figdlg .fcol{display:flex;flex-direction:column;gap:10px}.figdlg .fcol>.fbtn,.figdlg .fcol>button{width:100%}
.figdlg label.fsl{display:block}.figdlg input[type=range]{width:100%;accent-color:#e07b1f}.figdlg .fnote{font-size:14.5px;color:#d3c3ad;margin:0}.figdlg .ferr{color:#ffb4a0;font-weight:600;margin:0}.figdlg .fend{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}.figdlg .frow{display:flex;gap:8px}.figdlg .frow button{flex:1}
.figdlg :is(button,input,.fbtn):focus-visible,.figdlg .fbtn:focus-within{outline:3px solid #ffd08a;outline-offset:2px}.figdlg input[type=file]{position:absolute;opacity:0;width:1px;height:1px}.figdlg [hidden]{display:none!important}
@media(max-width:640px){.figdlg{padding:14px}.figdlg .fgrid{grid-template-columns:1fr}.figdlg .fview{aspect-ratio:4/3}}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const good = r => { if (r.error) throw new Error(/relation|schema cache|bucket not found/i.test(r.error.message) ? 'Figures are not switched on for this site yet.' : r.error.message); return r.data; };
const MAX_UP = 20 * 1024 * 1024, MAX_KEPT = 12 * 1024 * 1024;

// sb: the page's Supabase client. uid: whose character. ready(): resolves once the character itself is saved.
// gm: the DM is doing this for a player.
export async function openFigure({ sb, uid, id, name, gm = false, ready = async () => {} }) {
  if (!document.getElementById('figcss')) document.head.append(Object.assign(document.createElement('style'), { id: 'figcss', textContent: CSS }));
  const d = Object.assign(document.createElement('dialog'), { className: 'figdlg' }); d.setAttribute('aria-labelledby', 'figh');
  d.innerHTML = `<h2 id="figh">${esc(name || 'Your character')} on the table</h2><p>${gm ? 'Add a picture or a 3D model of this character. The figure stands on the player’s token when the table is shown in 3D, and everyone in the campaign sees it. It takes the place of the player’s own.' : 'Add a picture or a 3D model of your character. The figure stands on your token when the table is shown in 3D, and everyone in your campaign sees it.'}</p>
   <div class="fgrid"><div class="fview" id="figv"><span id="figs">Loading…</span></div>
   <div class="fcol"><label class="fbtn">🖼 Choose a picture<input type="file" id="figp" accept="image/*"></label>
    <p class="fnote" id="figtip">One person, head to foot, on a plain background works best. You can also drop the picture on the left.</p>
    <label class="fsl" id="figcut" hidden>Background removed<input type="range" id="figamt" min="0" max="100" step="5"><span class="fnote">Slide left if parts of the character go missing, all the way to keep the whole picture.</span></label>
    <div class="frow" id="figturn" hidden><button type="button" data-t="-45">↶ Turn left</button><button type="button" data-t="45">↷ Turn right</button></div>
    <label class="fbtn">🧊 Use a 3D model I have (.glb)<input type="file" id="figg" accept=".glb,model/gltf-binary"></label>
    <button type="button" id="figoff" hidden>${gm ? 'Remove this figure' : 'Remove my figure'}</button></div></div>
   <p class="ferr" id="figerr" role="alert"></p>
   <div class="fend"><button type="button" id="figx">Close</button><button type="button" class="main" id="figok" disabled>Put it on the table</button></div>`;
  document.body.append(d); d.showModal();
  const $ = q => d.querySelector(q), view = await stage($('#figv')), err = m => { $('#figerr').textContent = m || ''; };
  let row = null, next = null, pic = null, busy = false, turn = 0, step = 0; // next: { blob, ext, card } not saved yet
  const buttons = () => {
    $('#figok').disabled = busy || !(next || (row && turn !== row.turn)); $('#figoff').hidden = !row; $('#figoff').disabled = busy;
    $('#figcut').hidden = !(next?.card && pic && !pic.clear); $('#figturn').hidden = !(next ? !next.card : row && /\.glb$/.test(row.path));
    for (const i of d.querySelectorAll('input,[data-t]')) i.disabled = busy;
  };
  // One thing at a time; a problem is told under the picture and leaves the old figure alone.
  const work = async (label, fn) => { if (busy) return; busy = true; err(''); const b = $('#figok'), was = b.textContent; b.textContent = label; buttons(); try { await fn(); } catch (e) { console.warn(e); err(e.message); } finally { busy = false; b.textContent = was; if (d.isConnected) buttons(); } };
  const say = t => { $('#figs').textContent = t; $('#figs').hidden = !t; };
  async function show(path, blob) { const u = URL.createObjectURL(blob); try { await view.show(path, u, turn); say(''); } finally { URL.revokeObjectURL(u); } }
  async function cut() { const my = ++step, { canvas } = makeCard(pic, +$('#figamt').value), blob = await cardFile(canvas); if (my !== step) return; next = { blob, card: true, ext: blob.type === 'image/webp' ? 'webp' : 'png' }; turn = 0; await show('x.' + next.ext, blob); }
  const picture = f => f && work('Cutting it out…', async () => { const p = await readPicture(f); pic = p; $('#figamt').value = 20; await cut(); });
  const model = f => f && work('Reading the model…', async () => {
    if (f.size > MAX_UP) throw new Error('Models can be up to 20 MB.');
    const buf = await f.arrayBuffer(), bad = glbTrouble(buf); if (bad) throw new Error(bad);
    const light = await (await import('./glb.js')).lighter(buf), out = light || buf; if (out.byteLength > MAX_KEPT) throw new Error('That model stays over 12 MB even when packed. Export one with smaller pictures or fewer details.');
    const blob = new Blob([out], { type: 'model/gltf-binary' }); turn = 0; await show('x.glb', blob); next = { blob, ext: light ? 'slim.glb' : 'glb' }; pic = null;
  });
  const drop = f => /\.glb$/i.test(f?.name || '') ? model(f) : picture(f);
  $('#figp').onchange = e => { picture(e.target.files[0]); e.target.value = ''; }; $('#figg').onchange = e => { model(e.target.files[0]); e.target.value = ''; };
  $('#figamt').oninput = () => { clearTimeout(cut.t); cut.t = setTimeout(() => cut().then(buttons, e => err(e.message)), 120); };
  const v = $('#figv'); v.ondragover = e => { e.preventDefault(); v.classList.add('over'); }; v.ondragleave = () => v.classList.remove('over'); v.ondrop = e => { e.preventDefault(); v.classList.remove('over'); drop(e.dataTransfer.files[0]); };
  for (const b of d.querySelectorAll('[data-t]')) b.onclick = () => { turn = (turn + +b.dataset.t + 360) % 360; view.turn(turn); buttons(); };
  $('#figok').onclick = () => work('Saving…', async () => {
    clearTimeout(cut.t); if (next?.card) await cut();
    await ready(); let path = row?.path;
    if (next) { path = `${uid}/${crypto.randomUUID()}.${next.ext}`; await tidy(); good(await sb.storage.from('figures').upload(path, next.blob, { contentType: next.blob.type })); }
    const old = row?.path; row = good(await sb.from('figures').upsert({ owner: uid, char_id: id, path, turn, updated_at: new Date().toISOString() }).select().single()); next = null; await tidy(old).catch(console.warn);
    $('#figerr').textContent = ''; $('#figtip').textContent = gm ? '✓ Saved. The figure stands on the player’s token in the 3D view.' : '✓ Saved. Your figure stands on your token in the 3D view.';
  });
  $('#figoff').onclick = () => work('Removing…', async () => { good(await sb.from('figures').delete().eq('owner', uid).eq('char_id', id)); const old = row.path; row = next = pic = null; turn = 0; view.clear(); say('No figure yet.'); await tidy(old).catch(console.warn); });
  // Files of this player that none of their characters uses any more: `now` at once, others when they are old.
  async function tidy(now) {
    const used = new Set(good(await sb.from('figures').select('path').eq('owner', uid)).map(r => r.path)), all = good(await sb.storage.from('figures').list(uid, { limit: 100 })), old = Date.now() - 6e5;
    const gone = all.map(f => ({ p: uid + '/' + f.name, at: Date.parse(f.created_at) })).filter(f => !used.has(f.p) && (f.p === now || f.at < old || all.length >= 25)).map(f => f.p); if (gone.length) good(await sb.storage.from('figures').remove(gone));
  }
  const end = () => { d.remove(); view.close(); }; $('#figx').onclick = () => d.close(); d.onclose = end;
  await work('Loading…', async () => {
    row = good(await sb.from('figures').select('owner,char_id,path,turn').eq('owner', uid).eq('char_id', id).maybeSingle()); if (!row) return say('No figure yet.');
    turn = row.turn; const { data, error } = await sb.storage.from('figures').download(row.path); if (error) throw new Error('The figure could not be loaded.'); await show(row.path, data);
  });
  if (!row && !next) say('No figure yet.');
}

// The preview: the figure on its base, which can be dragged round. Without 3D graphics it is left out.
async function stage(el) {
  let T, r; const none = { show: async () => {}, turn() {}, clear() {}, close() {} };
  try { T = await import('../../vendor/three-3d.js'); r = new T.WebGLRenderer({ antialias: true }); } catch (e) { console.warn(e); return { ...none, async show(path, url) { el.querySelector('img')?.remove(); if (/\.glb$/.test(path)) return; const i = new Image(); i.src = url; await i.decode(); i.alt = 'Your figure'; el.append(i); }, clear() { el.querySelector('img')?.remove(); } }; }
  r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.domElement.setAttribute('aria-label', 'Preview of your figure. Drag to look around it.'); el.prepend(r.domElement);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(34, 1, 0.05, 50), c = new T.OrbitControls(cam, r.domElement); scene.background = new T.Color('#0f1a22');
  scene.add(new T.HemisphereLight(0xfff3dc, 0x1c2b38, 1.9)); const sun = new T.DirectionalLight(0xffffff, 2); sun.position.set(-2, 4, 4); scene.add(sun);
  const base = new T.Mesh(new T.CylinderGeometry(0.46, 0.5, 0.06, 40), new T.MeshStandardMaterial({ color: '#2b6cb0' })); base.position.y = 0.03; scene.add(base);
  cam.position.set(1.1, 1.25, 2.9); c.target.set(0, 0.66, 0); c.enablePan = false; c.minDistance = 1.5; c.maxDistance = 6; c.maxPolarAngle = Math.PI / 2;
  let src = null, on = null; const draw = () => r.render(scene, cam); c.addEventListener('change', draw);
  const fit = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(); }, ro = new ResizeObserver(fit); ro.observe(el); c.update(); fit();
  const free = o => o?.traverse(m => { m.geometry?.dispose(); [m.material].flat().forEach(x => { if (x) { x.map?.dispose(); x.dispose(); } }); });
  const place = turn => { if (on) scene.remove(on); on = src && standFigure(T, src, 1, turn); if (on) { on.position.y = 0.06; scene.add(on); } draw(); };
  return { async show(path, url, turn) { const o = await readFigure(T, path, url); free(src); src = o; place(turn); }, turn: place, clear() { free(src); src = null; place(0); }, close() { ro.disconnect(); c.dispose(); free(src); r.dispose(); r.forceContextLoss?.(); } };
}
