// Browser check of Ctrl+Z on the tabletop, for the DM and a player. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node undo-e2e.mjs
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
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/undo-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

const gm = await account('Keeper'), crew = [await account('Mara')];
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Boards test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()), mara = crew[0]; ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const map = `${cid}/gm/map-${run}.jpg`; ok(await gm.sb.storage.from('files').upload(map, new Blob([fs.readFileSync(new URL('../assets/art/map.jpg', import.meta.url))], { type: 'image/jpeg' }), { contentType: 'image/jpeg' }));
const board = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Cities - Testport', map_path: map, grid: 20, fog: false, reveals: [], sort: 1 }).select('id').single()).id;
const add = async (label, kind, x, y, more = {}) => ok(await gm.sb.from('vtt_tokens').insert({ board_id: board, campaign_id: cid, label, kind, color: '#b7791f', x, y, size: 1.4, hidden: false, ...more }).select('id').single()).id;
const hall = await add('Harbor hall', 'npc', 0.325, 0.4, { size: 1 }), smith = await add('Smith', 'npc', 0.525, 0.6, { size: 1 }), me = await add('Mara', 'pc', 0.825, 0.6, { size: 1, member_user: mara.id });
ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board }));
const row = async id => ok(await gm.sb.from('vtt_tokens').select('*').eq('id', id).single());

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector(`.vtok[data-tok="${hall}"]`, { state: 'attached' }); return p;
}
const until = async (what, fn) => { for (let i = 0; i < 50; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Never happened: ' + what); };
const G = await open(gm), P = await open(mara);
const flat = async (p, on) => { if (await p.locator('canvas.v3d-canvas').count() ? on : !on) await p.click('#v3d'); await p.waitForSelector('canvas.v3d-canvas', { state: on ? 'detached' : 'attached' }); };
const drag = async (p, a, dx, dy) => { await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + dx / 2, a.y + dy / 2, { steps: 4 }); await p.mouse.move(a.x + dx, a.y + dy, { steps: 4 }); await p.waitForTimeout(300); await p.mouse.up(); };
const mid = async l => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };


const undo = p => p.keyboard.press('Control+z');
const said = async (p, text) => { await p.waitForSelector(`#toasts .toast:has-text("${text}")`); await p.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(t => t.remove())); };
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-3;
const tokAt = (p, id) => mid(p.locator(`[data-tok="${id}"]`));
const boardRow = async () => ok(await gm.sb.from('vtt_boards').select('*').eq('id', board).single());
const props = async () => ok(await gm.sb.from('vtt_props').select('*').eq('board_id', board));
const menu = async (p, id, what) => { await p.click(`[data-tok="${id}"]`, { button: 'right' }); await p.click(`#vctx button:has-text("${what}")`); };
await flat(G, true); await flat(P, true);

await step('nothing done yet: it says so', async () => { await undo(G); await said(G, 'Nothing to undo'); });
await step('two moves come back one at a time, for the player too', async () => {
  const a = await row(smith); await drag(G, await tokAt(G, smith), 90, 0); await until('moved', async () => !near(await row(smith), a)); const b = await row(smith);
  await drag(G, await tokAt(G, smith), 0, -90); await until('moved again', async () => !near(await row(smith), b));
  await undo(G); await said(G, 'Undone: moving Smith'); assert.ok(near(await row(smith), b)); await undo(G); await said(G, 'Undone: moving Smith'); assert.ok(near(await row(smith), a));
  const g = await tokAt(G, smith); await until('the player sees it back', async () => { const w = await P.evaluate(i => { const e = document.querySelector(`[data-tok="${i}"]`); return parseFloat(e.style.left) / e.parentElement.clientWidth; }, smith), m = await G.evaluate(i => { const e = document.querySelector(`[data-tok="${i}"]`); return parseFloat(e.style.left) / e.parentElement.clientWidth; }, smith); return g && Math.abs(w - m) < 0.02; });
});
await step('pressed twice at once, and right after a turn that is not saved yet', async () => {
  const a = await row(smith); await drag(G, await tokAt(G, smith), 90, 0); await G.keyboard.press('r'); await undo(G); await undo(G);
  await said(G, 'Undone: turning Smith'); await until('all back', async () => { const n = await row(smith); return near(n, a) && n.turn === a.turn; });
  await G.waitForTimeout(1200); assert.ok(near(await row(smith), a)); await undo(G); await said(G, 'Nothing to undo');
});
await step('size, hiding, a copy and a removed token', async () => {
  const a = await row(smith);
  await menu(G, smith, 'Bigger'); await until('bigger', async () => (await row(smith)).size > a.size); await undo(G); await said(G, 'Undone: resizing'); assert.equal((await row(smith)).size, a.size);
  await menu(G, smith, 'Hide from players'); await until('gone for the player', async () => !await P.locator(`[data-tok="${smith}"]`).count()); await undo(G); await P.waitForSelector(`[data-tok="${smith}"]`); await said(G, 'Undone: hiding or showing Smith');
  const n = () => G.locator('.vtok').count(), was = await n(); await menu(G, smith, 'Copy token'); await until('a copy', async () => await n() === was + 1); await undo(G); await said(G, 'Undone: adding Smith'); assert.equal(await n(), was);
  await menu(G, smith, 'Remove token'); await G.click('#dlg button[value=yes]'); await P.waitForSelector(`[data-tok="${smith}"]`, { state: 'detached' });
  await undo(G); await said(G, 'Undone: removing Smith'); await P.waitForSelector(`[data-tok="${smith}"]`); const b = await row(smith); for (const k in a) if (k !== 'updated_at') assert.deepEqual(b[k], a[k], k);
});
await step('fog: a revealed box, then Hide all', async () => {
  if (!await G.locator('#bfog').count()) await G.click('[data-tab=boards]'); await G.check('#bfog'); await until('fog on', async () => (await boardRow()).fog); await G.waitForTimeout(400);
  await G.click('[data-tool=reveal]'); const v = await G.locator('#vin').boundingBox(); await drag(G, { x: v.x + v.width * 0.6, y: v.y + v.height * 0.5 }, 90, 90); await until('one box', async () => (await boardRow()).reveals.length === 1); const one = (await boardRow()).reveals;
  await G.click('#fognone'); await until('covered', async () => !(await boardRow()).reveals.length); await G.waitForTimeout(400);
  await undo(G); await said(G, 'Undone: the fog'); assert.deepEqual((await boardRow()).reveals, one); await undo(G); await said(G, 'Undone: the fog'); assert.equal((await boardRow()).reveals.length, 0);
  await undo(G); await said(G, 'Undone: the fog'); assert.equal((await boardRow()).fog, false); await G.click('[data-tool=move]');
});
await step('a model: placed, a new grid, removed', async () => {
  await G.click('[data-tab=models]'); await G.waitForSelector('[data-place]', { state: 'attached' }); await G.evaluate(() => document.querySelector('[data-place]').click()); await until('placed', async () => (await props()).length === 1); const a = (await props())[0];
  await G.waitForTimeout(500); if (!await G.locator('#bgrid').count()) await G.click('[data-tab=boards]'); await G.fill('#bgrid', '33'); await G.press('#bgrid', 'Tab'); await until('rescaled', async () => (await props())[0].size !== a.size); await G.waitForTimeout(500);
  await G.evaluate(() => document.activeElement?.blur()); await undo(G); await said(G, 'Undone: the grid'); assert.equal((await boardRow()).grid, 20); assert.equal((await props())[0].size, a.size); assert.equal((await props())[0].lift, a.lift);
  if (!await G.locator('#pdel').count()) await G.click('[data-tab=models]'); if (!await G.locator('#pdel').count()) await G.click('[data-psel]'); await G.click('#pdel'); await until('removed', async () => !(await props()).length); await G.waitForTimeout(300);
  await undo(G); await said(G, 'Undone: removing'); assert.equal((await props())[0].id, a.id); await undo(G); await said(G, 'Undone: adding'); assert.equal((await props()).length, 0);
});
await step('the map turned a quarter comes back', async () => {
  const a = await boardRow(), t = await row(smith); await G.click('#vrot'); await until('turned', async () => (await boardRow()).rotation === 90); await G.waitForTimeout(500);
  await undo(G); await said(G, 'Undone: turning the map'); const b = await boardRow(), u = await row(smith); assert.equal(b.rotation, 0); assert.equal(b.grid, a.grid); assert.ok(near(t, u)); assert.equal(u.turn, t.turn);
});
await step('what somebody else has changed since is left alone', async () => {
  const a = await row(me); await drag(G, await tokAt(G, me), -90, 0); await until('moved', async () => !near(await row(me), a)); await P.waitForTimeout(1000);
  const b = await row(me); await drag(P, await tokAt(P, me), 0, -90); await until('moved by the player', async () => !near(await row(me), b)); const c = await row(me); await G.waitForTimeout(1000);
  await undo(G); await said(G, 'Not undone: moving Mara'); assert.ok(near(await row(me), c));
  await undo(P); await said(P, 'Undone: moving Mara'); assert.ok(near(await row(me), b)); await undo(P); await said(P, 'Nothing to undo'); // a player's own list
});
await step('while typing, Ctrl+Z undoes the typing', async () => {
  const a = await row(hall); await drag(G, await tokAt(G, hall), 90, 0); await until('moved', async () => !near(await row(hall), a)); const b = await row(hall);
  await G.click('[data-tab=handouts]'); await G.click('#hfind'); await G.keyboard.type('abc'); await undo(G); await G.waitForTimeout(600); assert.notEqual(await G.inputValue('#hfind'), 'abc'); assert.ok(near(await row(hall), b));
  await G.evaluate(() => document.activeElement.blur()); await undo(G); await said(G, 'Undone: moving Harbor hall'); assert.ok(near(await row(hall), a));
});
await step('in 3D too', async () => {
  await flat(G, false); await G.waitForTimeout(2500); const a = await row(smith); await G.evaluate(() => {});
  await G.keyboard.press('Escape'); const at = await G.evaluate(() => { const t = document.querySelector('#v3dwrap').__t3, r = document.querySelector('#v3dwrap').getBoundingClientRect(); for (let y = r.top + 40; y < r.bottom - 40; y += 8) for (let x = r.left + 380; x < r.right - 40; x += 8) { const k = t.pick(x, y); if (k?.kind === 'token') return { x, y, id: k.id }; } });
  assert.ok(at, 'a token in view'); const w = await row(at.id); await drag(G, { x: at.x, y: at.y + 6 }, 130, 0); await until('moved', async () => !near(await row(at.id), w)); await undo(G); await said(G, 'Undone: moving'); assert.ok(near(await row(at.id), w)); assert.ok(a);
  await G.screenshot({ path: `${SHOTS}/undo-3d.png` });
});
assert.deepEqual(errors, []); await browser.close(); console.log('All good.');
