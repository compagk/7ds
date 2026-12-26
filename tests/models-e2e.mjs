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
  await show(one); await G.waitForTimeout(1500); await drawn(G, 1); const tri = f => G.evaluate(async f => { const t = document.querySelector('#v3dwrap').__t3; if (f === 'turn') document.querySelector('[data-v3=left]').click(); else await t.update(); await new Promise(r => setTimeout(r, 90)); return t.stats().triangles; }, f);
  const moved = await tri('piece'), turned = await tri('turn'); assert.ok(turned < moved, `${turned} should be under ${moved}`);
});
// Holds a piece a little off its middle and moves it about.
const hold = async (p, kind, id, dx, dy, held) => {
  const at = () => p.evaluate(([k, i]) => document.querySelector('#v3dwrap').__t3.screenOf(k, i), [kind, id]), a = await at(), x = a.x + 6, y = a.y - 10;
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await held?.(); const s0 = (await stats(p)).shades; await p.mouse.move(x + dx, y + dy, { steps: 4 }); await p.waitForTimeout(700);
  const b = await at(), s1 = (await stats(p)).shades; await p.mouse.up(); await p.waitForTimeout(700); return { off: Math.hypot(b.x - a.x - dx, b.y - a.y - dy), way: s1 - s0, down: (await stats(p)).shades - s1, x: b.x - a.x };
};
await step('a dragged piece stays under the pointer, spares the shadows, and is not lost when the lists are fetched again', async () => {
  await G.click('[data-v3=reset]'); if (await G.locator('.vtt-tabs [data-tab=models].on').count()) await G.click('[data-tab=models]'); await G.waitForTimeout(500); const piece = ok(await gm.sb.from('vtt_props').select('*').eq('board_id', one)).find(p => p.x < 0.5), mine = ok(await gm.sb.from('vtt_props').update({ locked: false, lift: 0 }).eq('id', piece.id).select().single()); await G.waitForTimeout(900);
  const r = await hold(G, 'prop', mine.id, 60, 30, async () => { ok(await gm.sb.from('vtt_props').update({ size: 4.01 }).eq('id', mine.id)); await G.waitForTimeout(900); });
  assert.ok(r.off < 12, `${r.off} pixels away from the pointer`); assert.equal(r.way, 0, 'no shadows drawn on the way'); assert.ok(r.down > 0, 'they are drawn again once it is down');
  assert.equal(await G.locator('.vtt-tabs [data-tab=models].on').count(), 0, 'no list opens over the board after a move');
  await G.waitForTimeout(600); const now = ok(await gm.sb.from('vtt_props').select('*').eq('id', mine.id).single()); assert.ok(Math.hypot(now.x - mine.x, now.y - mine.y) > 0.05, `saved at ${now.x}, ${now.y}`);
});
await step('a token dragged onto solid scenery climbs it, and another person sees it arrive', async () => {
  const p = ok(await gm.sb.from('vtt_props').select('*').eq('board_id', one)).find(p => p.x > 0.6); ok(await gm.sb.from('vtt_props').update({ solid: true }).eq('id', p.id));
  const t = ok(await gm.sb.from('vtt_tokens').insert({ board_id: one, campaign_id: cid, label: 'Pim', x: 0.525, y: 0.525, size: 1, color: '#2b6cb0' }).select().single()), high = (q, i) => q.evaluate(i => document.querySelector('#v3dwrap').__t3.tokenY(i), i);
  await show(one); await drawn(M, 1); await G.waitForTimeout(1200); assert.ok(await high(G, t.id) < 0.5);
  const s = k => G.evaluate(([k, i]) => document.querySelector('#v3dwrap').__t3.screenOf(k, i), [k, k === 'token' ? t.id : p.id]), a = await s('token'), b = await s('prop');
  await G.mouse.move(a.x, a.y - 8); await G.mouse.down(); await G.mouse.move(b.x, b.y - 60, { steps: 8 }); await G.waitForTimeout(500); const up = await high(G, t.id); await G.mouse.up(); await G.waitForTimeout(1500);
  assert.ok(up > 3, `stands at ${up}`); assert.ok(Math.abs(await high(G, t.id) - await high(M, t.id)) < 0.01, 'both see it at the same height'); assert.ok(await high(M, t.id) > 3);
});
await step('the graphics box: a speed test, and choices that stay on this device', async () => {
  await show(two); await M.waitForTimeout(1500); await drawn(M, 1); const shot = async () => { await M.evaluate(() => document.querySelector('#v3dwrap').__t3.update()); await M.waitForTimeout(500); return stats(M); }, cam = () => M.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos()), before = await shot(), at = await cam();
  await M.click('[data-v3=gfx]'); await M.click('[data-g=test]'); await M.waitForSelector('[data-g=out] table', { timeout: 60000 }); assert.equal(await M.locator('[data-g=out] tr').count(), 3); assert.deepEqual(await cam(), at, 'the view is back where it was');
  assert.equal(await M.locator('[data-v3=room], [data-g=room]').count(), 0, 'the game room is gone'); assert.ok(before.triangles > 8000, 'the table is there');
  await M.check('[name=v3dq][value=light]'); const light = await shot(); assert.ok(light.triangles < before.triangles, 'no shadows');
  await M.reload(); await M.waitForFunction(() => document.querySelector('#v3dwrap')?.__t3?.stats().models === 1); await M.click('[data-v3=gfx]'); assert.ok(await M.isChecked('[name=v3dq][value=light]')); assert.ok((await shot()).triangles <= light.triangles);
  await M.check('[name=v3dq][value=auto]'); await M.waitForTimeout(1500); assert.ok((await shot()).triangles > light.triangles);
  await M.check('[data-g=show]'); await M.click('[data-v3=gfx]'); await M.keyboard.down('e'); await M.waitForTimeout(2500); await M.keyboard.up('e'); assert.match(await M.innerText('.v3d-meter'), /pictures a second/);
});
await step('keys: W moves, Q and E turn, Z and X go up and down, and the view comes to rest', async () => {
  const cam = () => M.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos()), press = async k => { await M.keyboard.down(k); await M.waitForTimeout(500); await M.keyboard.up(k); await M.waitForTimeout(900); return cam(); };
  await M.click('[data-v3=reset]'); await M.waitForTimeout(300); const a = await cam(), w = await press('w'); assert.ok(w[2] < a[2] - 5 && Math.abs(w[1] - a[1]) < 0.1, `${a} ${w}`); await M.waitForTimeout(300); assert.deepEqual(await cam(), w, 'at rest');
  await M.click('[data-v3=reset]'); await M.waitForTimeout(300); const e = await press('e'), q = await press('q'); assert.ok(Math.abs(e[0]) > 10, String(e)); assert.ok(Math.abs(q[0]) < Math.abs(e[0]), String(q)); await M.click('[data-v3=right]'); assert.ok(Math.sign((await cam())[0]) === Math.sign(e[0]), 'E turns like the ↷ button');
  await M.click('[data-v3=reset]'); await M.waitForTimeout(300); const up = await press('z'), down = await press('x'); assert.ok(up[1] > a[1] + 5, String(up)); assert.ok(down[1] < up[1] - 5, String(down)); for (let i = 0; i < 6; i++) await press('x'); assert.ok((await cam())[1] > 0, 'never under the table');
});
await step('a model that comes with the site: the DM and the players see it, and no other odd path is taken', async () => {
  const add = path => gm.sb.from('vtt_models').insert({ campaign_id: cid, name: 'Ruins - Stone rings', path, bytes: 603072 }).select().single();
  for (const bad of ['site:grounds/01.jpg', 'site:models/../x.slim.glb', `${crypto.randomUUID()}/gm/x.glb`]) assert.match((await add(bad)).error?.message || '', /DM folder/, bad);
  const m = ok(await add('site:models/stone-rings.slim.glb')), b = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Rings', map_path: 'site:grounds/42.jpg', grid: 8, fog: false, reveals: [] }).select().single()).id;
  ok(await gm.sb.from('vtt_props').insert({ board_id: b, campaign_id: cid, model_id: m.id, x: 0.5, y: 0.43, size: 3.4, lift: 0.1, locked: true })); await show(b); const turnTo = async id => { if (!await G.locator(`[data-b="${id}"]`).count()) await G.click('[data-tab=boards]'); await G.locator(`[data-b="${id}"]`).first().click(); await G.waitForTimeout(700); await drawn(G, 1); }; await G.waitForTimeout(600); await turnTo(b); // (the DM's own window stays on the board it had open)
  await M.click('[data-v3=reset]');
  for (const [p, who] of [[G, 'dm'], [M, 'player']]) { await p.waitForFunction(() => document.querySelector('#v3dwrap')?.__t3?.stats()?.triangles > 20000, null, { timeout: 30000 }); await drawn(p, 1); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/models-rings-${who}.png` }); }
  // The rings turn: a player clicks one, the DM turns another, and both see the same.
  const prop = ok(await gm.sb.from('vtt_props').select('id').eq('board_id', b).single()).id, at = p => p.evaluate(id => document.querySelector('#v3dwrap').__t3.dialsOf(id).join(), prop), both = async want => { for (const p of [G, M]) await p.waitForFunction(([id, w]) => document.querySelector('#v3dwrap').__t3.dialsOf(id).join() === w, [prop, want], { timeout: 6000 }).catch(async () => assert.equal(await at(p), want)); };
  const spot = (p, n) => p.evaluate(([id, n]) => document.querySelector('#v3dwrap').__t3.dialSpot(id, n), [prop, n]), hit = async (p, n, shift) => { const s = await spot(p, n); assert.ok(s, `ring ${n} is in sight`); if (shift) await p.keyboard.down('Shift'); await p.mouse.click(s.x, s.y); if (shift) await p.keyboard.up('Shift'); };
  await both('0,0,0'); assert.match(await M.locator('.v3d-hint').textContent(), /Click a ring/);
  await hit(M, 1); await both('60,0,0'); await hit(G, 2, true); await both('60,-60,0'); await Promise.all([hit(M, 3), hit(G, 3)]); await both('60,-60,120');
  const s = await spot(M, 1); await M.mouse.click(s.x, s.y, { button: 'right' }); await M.click('text=↺ Turn the outer ring back'); await both('0,-60,120'); await M.keyboard.press('Escape'); await M.waitForTimeout(400); await M.screenshot({ path: `${SHOTS}/models-rings-turned.png` });
  // A player turns rings and nothing else, and only on the board that is on the table.
  const turn = (who, dial, step) => who.sb.rpc('vtt_turn_dial', { p_prop: prop, p_dial: dial, p_step: step }); await mara.sb.from('vtt_props').update({ dials: [9], x: 0.1 }).eq('id', prop); assert.deepEqual(ok(await gm.sb.from('vtt_props').select('x,dials').eq('id', prop).single()), { x: 0.5, dials: [0, -1, 2] });
  for (const [d, n] of [[0, 1], [9, 1], [1, 5], [1, null]]) assert.ok((await turn(mara, d, n)).error); ok(await gm.sb.from('vtt_props').update({ hidden: true }).eq('id', prop)); assert.match((await turn(mara, 1, 1)).error.message, /not on the table/); ok(await gm.sb.from('vtt_props').update({ hidden: false }).eq('id', prop));
  await show(two); assert.match((await turn(mara, 1, 1)).error.message, /not on the table/); ok(await turn(gm, 1, 1)); assert.ok((await turn(await account('Stranger'), 1, 1)).error);
  await show(one); await turnTo(one); if (!await G.locator('.vtt-tabs [data-tab=models].on').count()) await G.click('[data-tab=models]'); ok(await gm.sb.from('vtt_boards').delete().eq('id', b)); ok(await gm.sb.from('vtt_models').delete().eq('id', m.id));
});
await step('doors: the DM places one from the site, opens and closes it with a right-click, and nobody else can', async () => {
  const b = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Doors', map_path: 'site:grounds/42.jpg', grid: 10, fog: false, reveals: [] }).select().single()).id; await show(b); await G.waitForTimeout(600);
  const panel = async t => { if (!await G.locator(`.vtt-tabs [data-tab=${t}].on`).count()) await G.click(`[data-tab=${t}]`); }; await panel('boards'); await G.locator(`[data-b="${b}"]`).first().click(); await G.waitForTimeout(700); await panel('models');
  for (let i = 0; i < 2; i++) { await G.fill('#mfind', 'wooden door'); const n = await G.locator('[data-psel]').count(); await G.locator('li:has-text("Wooden door") [data-place]').click(); await G.waitForFunction(n => document.querySelectorAll('[data-psel]').length > n, n); }
  const mine = ok(await gm.sb.from('vtt_models').select('*').eq('campaign_id', cid).like('path', 'site:%')); assert.deepEqual(mine.map(x => x.path), ['site:models/door-wooden.slim.glb'], 'one model for both doors');
  const two = ok(await gm.sb.from('vtt_props').select('*').eq('board_id', b).order('created_at')), id = two[0].id; assert.equal(two.length, 2); assert.equal(two[0].size, 1.5); ok(await gm.sb.from('vtt_props').update({ x: 0.2 }).eq('id', two[1].id));
  const at = (p, i = id) => p.evaluate(i => document.querySelector('#v3dwrap').__t3.doorsOf(i).join(), i), both = async want => { for (const p of [G, M]) await p.waitForFunction(([i, w]) => document.querySelector('#v3dwrap').__t3.doorsOf(i).join() === w, [id, want], { timeout: 8000 }).catch(async () => assert.equal(await at(p), want)); };
  await M.click('[data-v3=reset]'); await both('0'); const menu = async p => { await p.click('[data-v3=reset]'); await p.waitForTimeout(400); const s = await p.evaluate(i => document.querySelector('#v3dwrap').__t3.screenOf('prop', i), id); await p.mouse.click(s.x, s.y, { button: 'right' }); await p.waitForSelector('.vctx'); };
  await menu(G); await G.click('text=🚪 Open the door'); await both('1'); assert.equal(await at(M, two[1].id), '0', 'the other door stays shut'); await M.screenshot({ path: `${SHOTS}/models-doors-player.png` }); await menu(G); await G.screenshot({ path: `${SHOTS}/models-doors-dm.png` }); await G.click('text=🚪 Close the door'); await both('0');
  await G.locator(`[data-psel="${id}"]`).click(); await G.check('#popen'); await both('1');
  // Someone who comes later finds it open; a player can't move it, whichever way they ask.
  await M.reload(); await M.waitForSelector('#v3dwrap canvas'); await both('1'); await menu(M); assert.equal(await M.locator('.vctx >> text=/the door/').count(), 0); await M.keyboard.press('Escape');
  await mara.sb.from('vtt_props').update({ is_open: false }).eq('id', id); assert.equal(ok(await gm.sb.from('vtt_props').select('is_open').eq('id', id).single()).is_open, true);
});
await browser.close(); assert.deepEqual(errors, []); console.log('all ok');
