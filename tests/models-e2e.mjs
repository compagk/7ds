// Browser check of light 3D models: the DM makes stored models lighter, new uploads are made lighter on
// the way in, players keep seeing them, and the 3D view spares the graphics card. Needs the local stack
// and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node models-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); const t = Date.now(); try { await fn(); console.log(`ok (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/models-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
// A finely divided ball as a .glb, with a big picture on it.
function ball(jpeg, n = 60) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) { const a = i / n * Math.PI, b = k / n * Math.PI * 2, v = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]; pos.push(...v); nor.push(...v); uv.push(k / n, i / n); if (i < n && k < n) { const q = i * (n + 1) + k; idx.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1); } }
  const pad = b => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]), parts = [new Float32Array(pos), new Float32Array(nor), new Float32Array(uv), new Uint16Array(idx)].map(a => Buffer.from(a.buffer)).concat(jpeg), bin = Buffer.concat(parts.map(pad)), v = pos.length / 3; let at = 0;
  let J = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }], textures: [{ source: 0 }], images: [{ bufferView: 4, mimeType: 'image/jpeg' }], buffers: [{ byteLength: bin.length }],
    bufferViews: parts.map(p => { const o = { buffer: 0, byteOffset: at, byteLength: p.length }; at += pad(p).length; return o; }),
    accessors: [{ bufferView: 0, componentType: 5126, count: v, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] }, { bufferView: 1, componentType: 5126, count: v, type: 'VEC3' }, { bufferView: 2, componentType: 5126, count: v, type: 'VEC2' }, { bufferView: 3, componentType: 5123, count: idx.length, type: 'SCALAR' }] }));
  J = Buffer.concat([J, Buffer.alloc((4 - J.length % 4) % 4, 32)]); const u = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  return Buffer.concat([u(0x46546c67, 2, 28 + J.length + bin.length, J.length, 0x4e4f534a), J, u(bin.length, 0x004e4942), bin]);
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`)); p.on('console', m => { if (/error|warning/.test(m.type()) && !/GL Driver|GPU stall|favicon|fonts\.g|ERR_FAILED|Multiple instances/.test(m.text())) errors.push(`[${who.email}] ${m.text()}`); });
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
}
const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Models test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()); ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const blank = await (await browser.newContext()).newPage();
const jpeg = Buffer.from(await blank.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 2048, height: 2048 }), g = c.getContext('2d'); for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${i * 37 % 360} 60% ${30 + i % 40}%)`; g.fillRect(i * 131 % 2048, i * 197 % 2048, 60, 40); } return c.toDataURL('image/jpeg', 0.92).split(',')[1]; }), 'base64');
const data = ball(jpeg), ids = [];
for (const name of ['Nature - Boulder', 'Nature - Moon']) { const path = `${cid}/gm/${name.replace(/\W+/g, '-')}.glb`; ok(await gm.sb.storage.from('files').upload(path, new Blob([data], { type: 'model/gltf-binary' }), { contentType: 'model/gltf-binary' })); ids.push(ok(await gm.sb.from('vtt_models').insert({ campaign_id: cid, name, path, bytes: data.length }).select().single()).id); }
const board = async name => ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name, grid: 20, fog: false, reveals: [] }).select().single()).id, one = await board('One'), two = await board('Two');
for (const [b, m, x] of [[one, ids[0], 0.3], [one, ids[0], 0.7], [two, ids[1], 0.5]]) ok(await gm.sb.from('vtt_props').insert({ board_id: b, campaign_id: cid, model_id: m, x, y: 0.5, size: 4 }));
const show = async b => ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: b, updated_at: new Date().toISOString() })); await show(one);
const rows = async () => ok(await gm.sb.from('vtt_models').select('*').eq('campaign_id', cid).order('name'));
const stats = p => p.evaluate(() => document.querySelector('#v3dwrap').__t3?.stats()), drawn = (p, n) => p.waitForFunction(n => { const s = document.querySelector('#v3dwrap')?.__t3?.stats(); return s?.models === n && s.triangles > 3000; }, n);
const table = async p => { await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector('#v3d'); await p.waitForTimeout(800); if (await p.locator('#v3dwrap').isHidden()) await p.click('#v3d'); await drawn(p, 1); };

const G = await open(gm), M = await open(mara); await table(G); await table(M);
await step('the DM makes stored models lighter; the old files stay', async () => {
  await G.click('[data-tab=models]'); await G.click('#mlight button'); await G.waitForSelector('text=/Models went from/', { timeout: 60000 });
  for (const r of await rows()) { assert.match(r.path, /\.slim\.glb$/); assert.ok(r.bytes < data.length * 0.6, `${r.bytes} of ${data.length}`); ok(await gm.sb.storage.from('files').download(r.path.replace('.slim', ''))); }
  assert.equal(await G.locator('#mlight').count(), 0);
});
await step('a player whose list is older still gets them, also on the next board', async () => {
  await M.click('#v3d'); await M.click('#v3d'); await drawn(M, 1); await show(two); await M.waitForTimeout(1500); await drawn(M, 1); await M.screenshot({ path: `${SHOTS}/models-player.png` });
  assert.equal((await mara.sb.from('vtt_models').select('id').eq('campaign_id', cid)).data.length, 1);
});
await step('a new upload is made lighter on the way in', async () => {
  await G.locator('#mupbox').evaluate(d => { d.open = true; }); await G.setInputFiles('#mup input[type=file]', { name: 'Nature - Planet.glb', mimeType: 'model/gltf-binary', buffer: data }); await G.click('#mup button'); await G.waitForSelector('text=Model added.', { timeout: 30000 });
  const r = (await rows()).find(x => x.name === 'Planet' || x.name === 'Nature - Planet'); assert.match(r.path, /\.slim\.glb$/); assert.ok(r.bytes < data.length * 0.6);
});
await step('turning the view leaves the shadows as they are; moving a piece draws them again', async () => {
  await show(one); await G.waitForTimeout(1500); await drawn(G, 1); const tri = f => G.evaluate(async f => { const t = document.querySelector('#v3dwrap').__t3; if (f === 'turn') document.querySelector('[data-v3=left]').click(); else await t.update('pieces'); await new Promise(r => setTimeout(r, 90)); return t.stats().triangles; }, f);
  const moved = await tri('piece'), turned = await tri('turn'); assert.ok(turned < moved, `${turned} should be under ${moved}`);
});
await browser.close(); assert.deepEqual(errors, []); console.log('all ok');
