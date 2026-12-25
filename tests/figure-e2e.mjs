// Browser check of players' own figures: a picture on either character sheet becomes a cardboard figure, a
// .glb becomes a model, both stand on the player's token for everyone at the table, and the DM can say no.
// Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node figure-e2e.mjs     (PIC=<picture> GLB=<model> to look at real ones)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', PASS = 'correct-horse-9';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [];
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/figure-fail-${i}.png` }).catch(() => {}); console.error(e); process.exit(1); } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who, url = '/campaigns/') {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('#authform', { state: 'detached' }); if (url !== '/campaigns/') await p.goto(BASE + url); return p;
}
// A person on a plain grey wall, reaching the bottom edge, with a grey belt much like the wall.
const blank = await (await browser.newContext()).newPage();
const pic = process.env.PIC ? fs.readFileSync(process.env.PIC) : Buffer.from(await blank.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 600, height: 900 }), g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 600, 900); l.addColorStop(0, '#c8ccd0'); l.addColorStop(1, '#b4b8bd'); g.fillStyle = l; g.fillRect(0, 0, 600, 900);
  g.fillStyle = '#7a2a22'; g.beginPath(); g.roundRect(190, 260, 220, 400, 40); g.fill(); g.fillStyle = '#e0b08c'; g.beginPath(); g.arc(300, 180, 80, 0, 7); g.fill(); g.fillStyle = '#2b2d42'; g.fillRect(200, 640, 80, 260); g.fillRect(320, 640, 80, 260); g.fillStyle = '#bcc0c5'; g.fillRect(200, 500, 200, 30); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
const PNG = { name: 'hero.png', mimeType: 'image/png', buffer: pic };
function pillar(uri) { // a tall box, 0.4 wide and 1.8 high, as a .glb
  const f = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], pos = [], nor = [], idx = [];
  for (const n of f) { const a = n[0] ? [0, 1, 0] : [1, 0, 0], b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]], at = pos.length / 3; for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = [0, 1, 2].map(i => n[i] + a[i] * s + b[i] * t); pos.push(v[0] * 0.2, v[1] * 0.9, v[2] * 0.2); nor.push(...n); } idx.push(at, at + 1, at + 2, at, at + 2, at + 3); }
  const parts = [new Float32Array(pos), new Float32Array(nor), new Uint16Array(idx)].map(a => Buffer.from(a.buffer)), bin = Buffer.concat(parts); let at = 0;
  const j = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.3, 0.1, 1], metallicFactor: 0 } }], buffers: [{ byteLength: bin.length }],
    bufferViews: parts.map(p => { const v = { buffer: 0, byteOffset: at, byteLength: p.length }; at += p.length; return v; }), accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.2, -0.9, -0.2], max: [0.2, 0.9, 0.2] }, { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' }], ...(uri ? { images: [{ uri }] } : {}) };
  let J = Buffer.from(JSON.stringify(j)); J = Buffer.concat([J, Buffer.alloc((4 - J.length % 4) % 4, 32)]); const u = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  return Buffer.concat([u(0x46546c67, 2, 28 + J.length + bin.length, J.length, 0x4e4f534a), J, u(bin.length, 0x004e4942), bin]);
}
const GLB = { name: 'mine.glb', mimeType: 'model/gltf-binary', buffer: process.env.GLB ? fs.readFileSync(process.env.GLB) : pillar() };

const gm = await account('Keeper'), mara = await account('Mara'), ivo = await account('Ivo'), eve = await account('Eve');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Figures', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const w of [mara, ivo]) ok(await w.sb.rpc('join_campaign', { p_code: inv.code }));
let P, seas;
await step('the 7 Deadly Seas sheet turns a picture into a cardboard figure', async () => {
  P = await open(mara, '/builder/'); await P.click('[data-ready="0"]'); await P.click('[data-figure]'); await P.waitForFunction(() => /No figure yet/.test(document.querySelector('#figs')?.textContent));
  await P.setInputFiles('#figp', PNG); await P.waitForSelector('#figok:not([disabled])'); await P.waitForTimeout(400); assert.equal(await P.textContent('#figerr'), ''); await P.screenshot({ path: `${SHOTS}/figure-sheet.png` });
  await P.click('#figok'); await P.waitForFunction(() => /Saved/.test(document.querySelector('#figtip').textContent)); assert.equal(await P.textContent('#figerr'), '');
  const [r] = ok(await mara.sb.from('figures').select('*')); assert.match(r.path, /\.webp$/); seas = r.char_id;
  if (!process.env.PIC) { const f = ok(await mara.sb.storage.from('figures').download(r.path)), seen = await blank.evaluate(async b => { const i = await createImageBitmap(await (await fetch(b)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); const at = (x, y) => g.getImageData(Math.round(x * i.width), Math.round(y * i.height), 1, 1).data; return { corner: at(0.02, 0.02)[3], belt: [...at(0.5, 0.52)], legs: at(0.5, 0.95)[3] }; }, `data:image/webp;base64,${Buffer.from(await f.arrayBuffer()).toString('base64')}`); assert.equal(seen.corner, 0, 'the wall is gone'); assert.equal(seen.belt[3], 255, 'the belt stays'); assert.equal(seen.legs, 0, 'and between the legs'); }
  await P.click('#figx');
});
ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: seas }));
const board = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Dock', grid: 12, fog: false, reveals: [] }).select().single()).id;
const tok = ok(await gm.sb.from('vtt_tokens').insert({ board_id: board, campaign_id: cid, label: 'Mara', kind: 'pc', member_user: mara.id, color: '#2b6cb0', size: 1, x: 0.5, y: 0.5, hidden: false }).select().single()).id;
ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board, updated_at: new Date().toISOString() }));
const models = (p, n) => p.waitForFunction(n => document.querySelector('#v3dwrap')?.__t3?.stats().models === n, n);
const table = async p => { await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector('#v3d'); await p.waitForTimeout(800); if (await p.locator('#v3dwrap').isHidden()) await p.click('#v3d'); await p.waitForFunction(() => document.querySelector('#v3dwrap')?.__t3); };
let G, I;
await step('it stands on the token for the DM and for another player', async () => { G = await open(gm); I = await open(ivo); await table(G); await table(I); await models(G, 1); await models(I, 1); await G.waitForTimeout(800); await G.screenshot({ path: `${SHOTS}/figure-table.png` }); });
await step('a model replaces it everywhere while the table is open', async () => {
  await P.click('[data-figure]'); await P.waitForFunction(() => document.querySelector('#figs')?.hidden);
  await P.setInputFiles('#figg', { ...GLB, buffer: pillar('https://example.com/spy.png') }); await P.waitForFunction(() => /other files/.test(document.querySelector('#figerr').textContent));
  await P.setInputFiles('#figg', GLB); await P.waitForSelector('#figturn:not([hidden])'); await P.waitForSelector('#figok:not([disabled])'); await P.click('[data-t="45"]'); await P.click('#figok'); await P.waitForFunction(() => /Saved/.test(document.querySelector('#figtip').textContent));
  const [r] = ok(await mara.sb.from('figures').select('*')); assert.match(r.path, /\.glb$/); assert.equal(r.turn, 45);
  const path = 'fig:' + r.path; for (const p of [G, I]) await p.waitForFunction(x => caches.keys().then(async ks => { for (const k of ks) for (const q of await (await caches.open(k)).keys()) if (decodeURIComponent(q.url).endsWith(x)) return true; return false; }), path);
  await G.waitForTimeout(800); await G.screenshot({ path: `${SHOTS}/figure-model.png` }); await P.screenshot({ path: `${SHOTS}/figure-sheet-model.png` }); await P.click('#figx');
});
await step('the DM can stand the token without it', async () => { ok(await gm.sb.from('vtt_tokens').update({ own_figure: false }).eq('id', tok)); await models(G, 0); await models(I, 0); ok(await gm.sb.from('vtt_tokens').update({ own_figure: true }).eq('id', tok)); await models(G, 1); await models(I, 1); });
await step('nobody outside the campaign can read it, and nobody can change someone else’s', async () => {
  const [r] = ok(await mara.sb.from('figures').select('*')); assert.equal(ok(await eve.sb.from('figures').select('*')).length, 0); assert.ok((await eve.sb.storage.from('figures').download(r.path)).error); ok(await ivo.sb.storage.from('figures').download(r.path));
  await ivo.sb.from('figures').update({ turn: 90 }).eq('owner', mara.id); assert.equal(ok(await mara.sb.from('figures').select('turn'))[0].turn, 45);
  assert.ok((await ivo.sb.storage.from('figures').upload(`${mara.id}/x.webp`, new Blob([pic], { type: 'image/webp' }), { contentType: 'image/webp' })).error);
});
await step('the DM changes it from the party page and from the map', async () => {
  const mine = async () => ok(await mara.sb.from('figures').select('*').eq('owner', mara.id))[0], was = await mine(), files = async () => ok(await mara.sb.storage.from('figures').list(mara.id)).map(f => f.name);
  const D = await open(gm, `/campaigns/#/c/${cid}/party`); await D.click('[data-fig]'); await D.waitForFunction(() => document.querySelector('#figs')?.hidden); await D.setInputFiles('#figp', PNG); await D.waitForSelector('#figcut:not([hidden])'); await D.waitForSelector('#figok:not([disabled])'); await D.screenshot({ path: `${SHOTS}/figure-gm.png` }); await D.click('#figok'); await D.waitForFunction(() => /Saved/.test(document.querySelector('#figtip').textContent));
  const now = await mine(); assert.match(now.path, /\.webp$/); assert.deepEqual(await files(), [now.path.split('/')[1]], 'the old file is cleared away'); assert.notEqual(now.path, was.path); await models(G, 1); await models(I, 1);
  await G.evaluate(() => document.querySelector('#v3d').click()); await G.click(`[data-tok="${tok}"]`, { button: 'right' }); await G.click('text=Player’s figure…'); await G.waitForFunction(() => document.querySelector('#figs')?.hidden); await G.setInputFiles('#figg', GLB); await G.waitForSelector('#figturn:not([hidden])'); await G.waitForSelector('#figok:not([disabled])'); await G.click('#figok'); await G.waitForFunction(() => /Saved/.test(document.querySelector('#figtip').textContent)); await G.click('#figx'); assert.match((await mine()).path, /\.glb$/);
  await G.evaluate(() => document.querySelector('#v3d').click()); await models(G, 1);
});
await step('a DM reaches only characters in their own campaign', async () => {
  const put = (w, who) => w.sb.from('figures').upsert({ owner: who.id, char_id: seas, path: `${who.id}/x.webp` }); assert.ok((await put(eve, mara)).error); assert.ok((await put(ivo, mara)).error, 'nor may another player');
  const up = w => w.sb.storage.from('figures').upload(`${mara.id}/${crypto.randomUUID()}.png`, new Blob([pic], { type: 'image/png' }), { contentType: 'image/png' }); assert.ok((await up(eve)).error); assert.ok((await up(ivo)).error);
  ok(await eve.sb.rpc('create_campaign', { p_name: 'Other', p_description: '', p_settings: {} })); assert.ok((await put(eve, mara)).error); assert.ok((await up(eve)).error);
  // Another sailor of Mara's, in no campaign: the DM can't see, change or delete its figure.
  ok(await mara.sb.from('characters').insert({ id: 'solo', name: 'Solo', data: { id: 'solo', name: 'Solo' } })); const path = `${mara.id}/solo.png`; ok(await mara.sb.storage.from('figures').upload(path, new Blob([pic], { type: 'image/png' }), { contentType: 'image/png' })); ok(await mara.sb.from('figures').insert({ owner: mara.id, char_id: 'solo', path }));
  assert.equal(ok(await gm.sb.from('figures').select('*').eq('char_id', 'solo')).length, 0); assert.ok((await gm.sb.storage.from('figures').download(path)).error); await gm.sb.storage.from('figures').remove([path]); ok(await mara.sb.storage.from('figures').download(path)); ok(await mara.sb.from('characters').delete().eq('id', 'solo')); assert.equal(ok(await mara.sb.from('figures').select('*').eq('char_id', 'solo')).length, 0);
});
await step('taking it away clears the table', async () => { await P.click('[data-figure]'); await P.waitForSelector('#figoff:not([hidden])'); await P.waitForFunction(() => !document.querySelector('#figoff').disabled); await P.click('#figoff'); await P.waitForFunction(() => /No figure yet/.test(document.querySelector('#figs').textContent)); await models(G, 0); await models(I, 0); assert.equal(ok(await mara.sb.from('figures').select('*')).length, 0); });
await step('the sheet for other games has it too', async () => {
  const Q = await open(ivo, '/characters/#/new/dnd5e-2024'); await Q.waitForFunction(() => /#\/build\//.test(location.hash)); await Q.evaluate(() => { location.hash = location.hash.replace(/#\/build\/([^/]+).*/, '#/sheet/$1/play'); });
  await Q.click('#myfig'); await Q.waitForFunction(() => /No figure yet/.test(document.querySelector('#figs')?.textContent)); await Q.setInputFiles('#figp', PNG); await Q.waitForSelector('#figok:not([disabled])'); await Q.click('#figok'); await Q.waitForFunction(() => /Saved/.test(document.querySelector('#figtip').textContent)); assert.equal(ok(await ivo.sb.from('figures').select('*')).filter(r => r.owner === ivo.id).length, 1);
  await Q.setViewportSize({ width: 390, height: 780 }); await Q.waitForTimeout(400); await Q.screenshot({ path: `${SHOTS}/figure-phone.png` });
});
assert.deepEqual(errors, []); console.log('all good'); await browser.close();
