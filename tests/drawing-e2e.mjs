// Browser check of drawing on the map with a DM and three players (one on a phone), in 2D and 3D: everyone
// sees a line once it is let go, it costs one live message, and it fades. Moving the mouse sends nothing.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node drawing-e2e.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', URL0 = process.env.SB_URL || 'http://127.0.0.1:54321', KEY = process.env.SB_KEY, PASS = 'correct-horse-9', SHOTS = process.env.SHOTS || '/tmp/shots';
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], ok = r => { if (r.error) throw r.error; return r.data; }, wait = ms => new Promise(r => setTimeout(r, ms));
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/draw-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(URL0, KEY, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-draw-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, name, id: r.user.id }; };
const gm = await account('Keeper'), crew = [await account('Mara'), await account('Finn'), await account('Tess')];
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Draw test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const [i, c] of crew.entries()) { ok(await c.sb.rpc('join_campaign', { p_code: inv.code })); const id = `p${i}${run}`; ok(await c.sb.from('characters').insert({ id, owner: c.id, name: c.name, data: { name: c.name, level: 3 } })); ok(await c.sb.rpc('select_character', { p_campaign: cid, p_char: id })); }
const board = ok(await gm.sb.from('vtt_boards').insert({ name: 'Harbor', campaign_id: cid, map_path: 'site:grounds/43.jpg', grid: 20, fog: false, reveals: [] }).select().single());
ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board.id }));
ok(await gm.sb.from('vtt_tokens').insert(crew.map((c, i) => ({ board_id: board.id, campaign_id: cid, label: c.name, kind: 'pc', member_user: c.id, x: 0.3 + i * 0.1, y: 0.5, size: 1, color: ['#2b6cb0', '#2f855a', '#b83280'][i] }))));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who, opts = { viewport: { width: 1360, height: 860 } }) {
  const c = await browser.newContext(opts); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, { url: URL0, key: KEY });
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.name}] ${e.message}`));
  p.out = {}; await p.addInitScript(() => localStorage.setItem('7ds-vtt-3d', '0')); p.on('websocket', w => w.on('framesent', f => { const s = String(f.payload); for (const k of ['draw', 'drag', 'cursor']) if (s.includes(`"event":"${k}"`) || s.includes(`${k}{`)) p.out[k] = (p.out[k] || 0) + 1; }));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector('#vtokens .vtok >> nth=2', { state: 'attached' }); return p;
}
const G = await open(gm), M = await open(crew[0]), F = await open(crew[1]);
const T = await open(crew[2], { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await wait(4000);
const sent = p => p.out.draw || 0, all = [G, M, F, T];
const mid = async (p, sel = '#vscroll') => { const b = await p.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const ring = async (p, [x, y], r = 60) => { for (let i = 0; i <= 40; i++) { await p.mouse.move(x + r * Math.cos(i / 6.4), y + r * Math.sin(i / 6.4)); await wait(15); } };
const draw = async (p, at, r = 60) => { await p.mouse.move(at[0] + r, at[1]); await p.mouse.down(); await ring(p, at, r); await p.mouse.up(); };
const lines = async (p, n) => { await p.waitForFunction(n => document.querySelectorAll('#vink g').length === n, n, { timeout: 5000 }); };
const wipe = async (p, at, what) => { await p.mouse.click(at[0], at[1], { button: 'right' }); await p.click(`#vctx [role=menuitem]:has-text("${what}")`); };

await step('moving the mouse sends nothing', async () => { await Promise.all([G, M, F].map(async p => ring(p, await mid(p)))); assert.deepEqual(all.map(p => sent(p) + (p.out.cursor || 0)), [0, 0, 0, 0]); });
await step('a player drags on the map: everyone sees the line with their name, for one message', async () => {
  const at = await mid(M, '#vin'); await draw(M, [at[0] + 200, at[1] + 40]); for (const p of all) await lines(p, 1); assert.equal(sent(M), 1);
  assert.equal(await G.textContent('#vink span'), 'Mara'); assert.equal(await M.locator('#vink span').count(), 0);
  const box = async p => { const b = await p.locator('#vink g polyline').last().boundingBox(), m = await p.locator('#vin').boundingBox(); return [(b.x - m.x) / m.width, (b.y - m.y) / m.height, b.width / m.width]; };
  const a = await box(M), b = await box(G), c = await box(T); for (let i = 0; i < 3; i++) { assert.ok(Math.abs(a[i] - b[i]) < 0.01, a + ' ' + b); assert.ok(Math.abs(a[i] - c[i]) < 0.02, a + ' ' + c); }
  await draw(F, [at[0] + 340, at[1] - 80], 40); await draw(G, [at[0] - 60, at[1] + 130], 40); for (const p of all) await lines(p, 3); await G.screenshot({ path: `${SHOTS}/draw-2d.png` });
});
await step('wiping: a player their own, the DM all of them', async () => {
  const at = await mid(M, '#vin'); await wipe(M, [at[0], at[1] + 150], 'Wipe my drawing'); for (const p of all) await lines(p, 2);
  await wipe(G, [at[0], at[1] + 150], 'Wipe all drawings'); for (const p of all) await lines(p, 0);
});
await step('dragging a token still moves it, and draws nothing', async () => {
  const n = sent(M), k = M.out.drag || 0, t = await M.locator('.vtok:has-text("Mara")').boundingBox(), x = t.x + t.width / 2, y = t.y + t.height / 2;
  await M.mouse.move(x, y); await M.mouse.down(); for (let i = 0; i < 40; i++) { await M.mouse.move(x, y - i * 2); await wait(20); } await M.mouse.up(); await wait(800);
  assert.equal(sent(M), n); assert.ok((M.out.drag || 0) > k); assert.ok((await M.locator('.vtok:has-text("Mara")').boundingBox()).y < t.y - 30); await lines(M, 0);
});
await step('with ✏️ Draw on, a line can start on a token without moving it', async () => {
  await M.click('[data-tool=draw]'); const t = await M.locator('.vtok:has-text("Mara")').boundingBox(); await draw(M, [t.x + t.width / 2 - 60, t.y + t.height / 2]); await lines(G, 1);
  assert.ok(Math.abs((await M.locator('.vtok:has-text("Mara")').boundingBox()).x - t.x) < 1); await M.click('[data-tool=draw]'); assert.equal(await M.locator('[data-tool=draw].on').count(), 0);
});
const touch = async p => { const c = await p.context().newCDPSession(p); return (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); };
await step('on a phone: a finger moves the map, and draws once ✏️ is on; two fingers still zoom', async () => {
  const send = await touch(T), [x, y] = await mid(T), left = () => T.evaluate(() => document.querySelector('#vscroll').scrollLeft), n = sent(T);
  const swipe = async () => { await send('touchStart', [[x, y]]); for (let i = 0; i < 15; i++) { await send('touchMove', [[x + i * 5, y + (i % 5) * 8]]); await wait(30); } await send('touchEnd', []); await wait(300); };
  let s0 = await left(); await swipe(); assert.notEqual(await left(), s0); assert.equal(sent(T), n);
  const had = await G.locator('#vink g').count(); await T.tap('[data-tool=draw]'); s0 = await left(); await swipe(); assert.equal(await left(), s0); assert.equal(sent(T), n + 1); await lines(G, had + 1); await T.screenshot({ path: `${SHOTS}/draw-phone.png` });
  const w0 = (await T.locator('#vin').boundingBox()).width; await send('touchStart', [[x - 20, y]]); await send('touchStart', [[x - 20, y], [x + 20, y]]); for (let i = 1; i < 8; i++) { await send('touchMove', [[x - 20 - i * 8, y], [x + 20 + i * 8, y]]); await wait(40); } await send('touchEnd', []); await wait(300);
  assert.ok((await T.locator('#vin').boundingBox()).width > w0 * 1.2, 'zoomed'); assert.equal(sent(T), n + 1); await T.tap('[data-tool=draw]');
});
await step('in 3D: dragging turns the view, and draws once ✏️ is on', async () => {
  for (const p of [G, M]) { await p.click('#v3d'); await p.waitForFunction(() => document.querySelector('#v3dwrap')?.__t3, null, { timeout: 60000 }); } await wait(2500);
  const n = sent(M), at = await mid(M, '#v3dwrap'), ink = (p, k) => p.waitForFunction(k => document.querySelector('#v3dwrap').__t3.inkCount() === k, k, { timeout: 15000 });
  await wipe(G, await mid(G, '#v3dwrap'), 'Wipe all drawings'); await ink(G, 0); await M.mouse.move(...at); await M.mouse.down(); await M.mouse.move(at[0] + 40, at[1], { steps: 5 }); await M.mouse.up(); assert.equal(sent(M), n);
  await M.click('[data-tool=draw]'); await draw(M, [at[0], at[1] + 60]); await ink(G, 1); await ink(M, 1); assert.equal(sent(M), n + 1); await wait(700); await G.screenshot({ path: `${SHOTS}/draw-3d.png` }); await lines(F, 1);
});
await step('it fades by itself', async () => { await wait(21000); await lines(F, 0); await G.waitForFunction(() => document.querySelector('#v3dwrap').__t3.inkCount() === 0, null, { timeout: 8000 }); });
assert.deepEqual(errors, []); await browser.close(); console.log('all good');
