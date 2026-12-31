// Browser check of live pointers with a DM and three players: moving the mouse sends nothing, holding F
// (or 👉 Point on a phone) shows the pointer to everyone, in 2D and 3D, with few live messages.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node pointing-e2e.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', URL0 = process.env.SB_URL || 'http://127.0.0.1:54321', KEY = process.env.SB_KEY, PASS = 'correct-horse-9', SHOTS = process.env.SHOTS || '/tmp/shots';
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], ok = r => { if (r.error) throw r.error; return r.data; }, wait = ms => new Promise(r => setTimeout(r, ms));
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/point-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(URL0, KEY, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-point-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, name, id: r.user.id }; };
const gm = await account('Keeper'), crew = [await account('Mara'), await account('Finn'), await account('Tess')];
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Point test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const [i, c] of crew.entries()) { ok(await c.sb.rpc('join_campaign', { p_code: inv.code })); const id = `p${i}${run}`; ok(await c.sb.from('characters').insert({ id, owner: c.id, name: c.name, data: { name: c.name, level: 3 } })); ok(await c.sb.rpc('select_character', { p_campaign: cid, p_char: id })); }
const board = ok(await gm.sb.from('vtt_boards').insert({ name: 'Harbor', campaign_id: cid, map_path: 'site:grounds/43.jpg', grid: 20, fog: false, reveals: [] }).select().single());
ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board.id }));
ok(await gm.sb.from('vtt_tokens').insert(crew.map((c, i) => ({ board_id: board.id, campaign_id: cid, label: c.name, kind: 'pc', member_user: c.id, x: 0.3 + i * 0.1, y: 0.5, size: 1, color: ['#2b6cb0', '#2f855a', '#b83280'][i] }))));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who, opts = { viewport: { width: 1360, height: 860 } }) {
  const c = await browser.newContext(opts); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, { url: URL0, key: KEY });
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.name}] ${e.message}`));
  p.out = {}; p.on('websocket', w => w.on('framesent', f => { const s = String(f.payload); for (const k of ['cursor', 'drag']) if (s.includes(`"event":"${k}"`) || s.includes(`${k}{`)) p.out[k] = (p.out[k] || 0) + 1; }));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector('#vtokens .vtok >> nth=2', { state: 'attached' }); return p;
}
const G = await open(gm), M = await open(crew[0]), F = await open(crew[1]);
const T = await open(crew[2], { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await wait(4000);
const sent = p => p.out.cursor || 0, all = [G, M, F, T];
const mid = async (p, sel = '#vscroll') => { const b = await p.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const circle = async (p, [x, y], ms, r = 60) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const a = (Date.now() - t0) / 400; await p.mouse.move(x + r * Math.cos(a), y + r * Math.sin(a)); await wait(25); } };
const cur = (p, n) => p.locator(`#vcursors .vcur:has-text("${n}")`);

await step('moving the mouse sends nothing and shows nobody', async () => {
  await Promise.all([G, M, F].map(async p => circle(p, await mid(p), 3000)));
  assert.deepEqual(all.map(sent), [0, 0, 0, 0]); assert.equal(await G.locator('.vcur').count(), 0); assert.equal(await M.locator('.vtok.lit').count(), 0);
});
await step('holding F shows the pointer and the lit character to everyone, and it glides', async () => {
  await M.keyboard.down('f'); const go = circle(M, await mid(M), 5000);
  for (const p of [G, F, T]) { await cur(p, 'Mara').waitFor({ state: 'attached', timeout: 3000 }); await p.waitForSelector('.vtok.lit:has-text("Mara")', { state: 'attached', timeout: 2000 }); }
  assert.ok(await M.locator('.vtok.lit:has-text("Mara")').count(), 'lit for Mara too'); await wait(1200);
  const spots = await G.evaluate(async () => { const s = new Set(), t = performance.now(); let far = 0, was; while (performance.now() - t < 2000) { await new Promise(requestAnimationFrame); const c = document.querySelector('.vcur'); if (!c) return { n: -1 }; const at = [parseFloat(c.style.left), parseFloat(c.style.top)]; s.add(at.join()); if (was) far = Math.max(far, Math.hypot(at[0] - was[0], at[1] - was[1])); was = at; } return { n: s.size, far }; });
  assert.ok(spots.n > 20, 'many small steps: ' + JSON.stringify(spots)); await G.screenshot({ path: `${SHOTS}/point-2d.png` }); await go;
  assert.ok(sent(M) >= 4 && sent(M) <= 7, 'messages in five seconds: ' + sent(M)); console.log(`(${sent(M)} messages in 5 s)`);
});
await step('held still it stays; let go, it disappears for everyone', async () => {
  await wait(8000); assert.equal(await cur(G, 'Mara').count(), 1); await M.keyboard.up('f');
  for (const p of [G, F, T]) await cur(p, 'Mara').waitFor({ state: 'detached', timeout: 4000 });
  assert.equal(await G.locator('.vtok.lit').count(), 0); assert.equal(await M.locator('.vtok.lit').count(), 0);
});
await step('an f typed in the chat is only a letter', async () => {
  const n = sent(F); await F.click('#cdockbtn'); await F.locator('[data-dock^="open:ch:"]').first().click(); const box = F.locator('#cdock textarea').first(); await box.click(); await F.keyboard.down('f'); await wait(300); await F.keyboard.up('f'); assert.equal(await box.inputValue(), 'f'); assert.equal(sent(F), n);
});
await step('👉 Point with the mouse: shown only while the button is down, and the token stays put', async () => {
  const [x, y] = await mid(M); await M.click('.vpoint'); const n = sent(M); await circle(M, [x, y], 600); assert.equal(sent(M), n);
  const t = await M.locator('.vtok:has-text("Mara")').boundingBox(); await M.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await M.mouse.down(); await circle(M, [x, y], 1500);
  await cur(G, 'Mara').waitFor({ state: 'attached', timeout: 2000 }); await M.mouse.up(); await cur(G, 'Mara').waitFor({ state: 'detached', timeout: 4000 });
  const t2 = await M.locator('.vtok:has-text("Mara")').boundingBox(); assert.ok(Math.abs(t2.x - t.x) < 1); await M.click('.vpoint'); assert.ok(!await M.locator('.vpoint.on').count());
});
const touch = async p => { const c = await p.context().newCDPSession(p); return (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); };
await step('on a phone: tap 👉, then a finger points instead of moving the map', async () => {
  const send = await touch(T), [x, y] = await mid(T); await T.locator('.vpoint').scrollIntoViewIfNeeded(); await T.tap('.vpoint'); assert.ok(await T.locator('.vpoint.on').count());
  const s0 = await T.evaluate(() => document.querySelector('#vscroll').scrollLeft); await send('touchStart', [[x, y]]);
  for (let i = 0; i < 15; i++) { await send('touchMove', [[x + i * 5, y]]); await wait(60); } await cur(G, 'Tess').waitFor({ state: 'attached', timeout: 2000 }); await T.screenshot({ path: `${SHOTS}/point-phone.png` });
  await send('touchEnd', []); await cur(G, 'Tess').waitFor({ state: 'detached', timeout: 4000 });
  assert.equal(await T.evaluate(() => document.querySelector('#vscroll').scrollLeft), s0); await T.tap('.vpoint'); assert.ok(!await T.locator('.vpoint.on').count());
});
await step('on a phone: hold 👉 with one finger and point with another', async () => {
  const send = await touch(T), [x, y] = await mid(T), b = await T.locator('.vpoint').boundingBox(), hold = [b.x + b.width / 2, b.y + b.height / 2];
  await send('touchStart', [hold]); await wait(100); await send('touchStart', [hold, [x, y]]); for (let i = 0; i < 12; i++) { await send('touchMove', [hold, [x - i * 5, y]]); await wait(60); }
  await cur(G, 'Tess').waitFor({ state: 'attached', timeout: 2000 }); await send('touchEnd', [hold]); await send('touchEnd', []); await cur(G, 'Tess').waitFor({ state: 'detached', timeout: 4000 }); assert.ok(!await T.locator('.vpoint.on').count(), 'off again');
});
await step('in 3D: F and 👉 both show in the other 3D view', async () => {
  for (const p of [G, M]) { await p.click('#v3d'); await p.waitForFunction(() => document.querySelector('#v3dwrap')?.__t3, null, { timeout: 60000 }); } await wait(3000);
  const n3 = (p, n) => p.waitForFunction(n => document.querySelector('#v3dwrap').__t3.cursorCount() === n, n, { timeout: 15000 }), at = await mid(M, '#v3dwrap');
  await M.mouse.move(...at); await M.keyboard.down('f'); await n3(G, 1); await circle(M, at, 1500, 40); await G.screenshot({ path: `${SHOTS}/point-3d.png` }); await M.keyboard.up('f'); await n3(G, 0);
  await M.click('.vpoint'); await M.mouse.move(...at); await M.mouse.down(); await n3(G, 1); await circle(M, at, 800, 40); await M.mouse.up(); await n3(G, 0); await M.click('.vpoint');
  for (const p of [G, M]) await p.click('#v3d');
});
await step('dragging a token is told once a square, and lands', async () => {
  const [x0] = [M.out.drag || 0], t = await M.locator('.vtok:has-text("Mara")').boundingBox(), x = t.x + t.width / 2, y = t.y + t.height / 2;
  await M.mouse.move(x, y); await M.mouse.down(); for (let i = 0; i < 60; i++) { await M.mouse.move(x + i, y); await wait(25); } await M.mouse.up(); const n = (M.out.drag || 0) - x0; console.log(`(${n} messages for ${(60 / t.width).toFixed(1)} squares)`);
  assert.ok(n >= 1 && n <= Math.ceil(60 / t.width) + 1, 'messages: ' + n); await wait(1500); const a = await M.locator('.vtok:has-text("Mara")').evaluate(e => parseFloat(e.style.left) / e.parentNode.clientWidth), b = await F.locator('.vtok:has-text("Mara")').evaluate(e => parseFloat(e.style.left) / e.parentNode.clientWidth); assert.ok(Math.abs(a - b) < 0.02);
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good');
