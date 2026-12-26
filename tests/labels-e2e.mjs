// Browser check of floating labels: a token that only names a place shows as its name above the spot, flat
// and in 3D, for the DM and the players; the DM chooses it per token. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node labels-e2e.mjs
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
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/labels-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

const gm = await account('Keeper'), crew = [await account('Mara')];
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Boards test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()), mara = crew[0]; ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const map = `${cid}/gm/map-${run}.jpg`; ok(await gm.sb.storage.from('files').upload(map, new Blob([fs.readFileSync(new URL('../assets/art/map.jpg', import.meta.url))], { type: 'image/jpeg' }), { contentType: 'image/jpeg' }));
const board = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Cities - Testport', map_path: map, grid: 20, fog: false, reveals: [], sort: 1 }).select('id').single()).id;
const add = async (label, kind, x, y, more = {}) => ok(await gm.sb.from('vtt_tokens').insert({ board_id: board, campaign_id: cid, label, kind, color: '#b7791f', x, y, size: 1.4, hidden: false, ...more }).select('id').single()).id;
const hall = await add('Harbor hall', 'marker', 0.325, 0.4), secret = await add('Smuggler cave', 'marker', 0.7, 0.3, { hidden: true }), smith = await add('Smith', 'npc', 0.525, 0.6, { size: 1 }), me = await add('Mara', 'pc', 0.825, 0.6, { size: 1, member_user: mara.id });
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
const isName = (p, id) => p.locator(`.vtok.vname[data-tok="${id}"]`).count(), tag = (p, id) => p.evaluate(i => document.querySelector('#v3dwrap').__t3?.labelOf(i), id);
const drag = async (p, a, dx, dy) => { await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + dx / 2, a.y + dy / 2, { steps: 4 }); await p.mouse.move(a.x + dx, a.y + dy, { steps: 4 }); await p.waitForTimeout(300); await p.mouse.up(); };
const mid = async l => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

await step('flat: a place shows its name above the spot, a person keeps their token', async () => {
  for (const p of [G, P]) { await flat(p, true); assert.equal(await isName(p, hall), 1); assert.equal(await isName(p, smith), 0);
    const spot = await mid(p.locator(`[data-tok="${hall}"]`)), n = await p.locator(`[data-tok="${hall}"] span`).boundingBox(); assert.ok(n.y + n.height <= spot.y, 'the label is above its spot'); }
  assert.equal(await isName(G, secret), 1); assert.equal(await P.locator(`[data-tok="${secret}"]`).count(), 0); // what is hidden stays hidden
  await G.screenshot({ path: `${SHOTS}/labels-flat.png` });
});
await step('flat: the DM drags a label by its name, and a tap opens it', async () => {
  const was = await row(hall); await drag(G, await mid(G.locator(`[data-tok="${hall}"] span`)), 0, 160);
  await until('the label moved', async () => (await row(hall)).y > was.y + 0.05); assert.ok(Math.abs((await row(hall)).x - was.x) < 0.03, 'it only went down');
  await G.click(`[data-tok="${hall}"] span`); await G.waitForSelector('#tf h2:text-is("Edit label")'); assert.equal(await G.inputValue('#tf [name=as]'), 'label'); await G.click('#tcancel');
  ok(await gm.sb.from('vtt_tokens').update({ x: was.x, y: was.y }).eq('id', hall));
});
await step('right-click switches a token to its label and back, for everyone', async () => {
  await G.click(`[data-tok="${smith}"]`, { button: 'right' }); await G.click('#vctx button:has-text("Show only its label")');
  await until('the player sees a label', () => isName(P, smith)); assert.equal((await row(smith)).label_only, true);
  await G.click(`[data-tok="${smith}"] span`, { button: 'right' }); await G.click('#vctx button:has-text("Show it as a token")');
  await until('the player sees a token', async () => !await isName(P, smith)); assert.equal((await row(smith)).label_only, false);
});
await step('the DM adds a label of their own', async () => {
  if (!await G.locator('#tlabel').count()) await G.click('[data-tab=tokens]'); await G.click('#tlabel'); await G.waitForSelector('#tf h2:text-is("New floating label")');
  await G.selectOption('#tf [name=kind]', 'npc'); assert.equal(await G.inputValue('#tf [name=as]'), ''); await G.selectOption('#tf [name=kind]', 'marker'); assert.equal(await G.inputValue('#tf [name=as]'), 'label');
  await G.fill('#tf [name=label]', 'The Gilded Anchor boarding house'); await G.uncheck('#tf [name=hidden]'); await G.click('#tf button.primary');
  await P.waitForSelector('.vname[aria-label="The Gilded Anchor boarding house"]');
});
await step('3D: only the label is drawn, and the DM can move it', async () => {
  for (const p of [G, P]) { await flat(p, false); await until('the label is drawn', () => tag(p, hall)); assert.equal((await tag(p, hall)).parts, 1); assert.equal(await tag(p, smith), null); }
  assert.ok(await tag(G, secret)); assert.equal(await tag(P, secret), null);
  await G.waitForTimeout(1500); await G.screenshot({ path: `${SHOTS}/labels-3d.png` }); await P.screenshot({ path: `${SHOTS}/labels-3d-player.png` });
  const was = await row(hall), a = await tag(G, hall); await drag(G, a, 130, 0); await until('the label moved', async () => (await row(hall)).x > was.x + 0.04);
  const b = await tag(G, hall); await G.mouse.click(b.x, b.y, { button: 'right' }); await G.waitForSelector('#vctx button:has-text("Show it as a token")'); await G.keyboard.press('Escape');
});
await step('3D: a label is never in the way of a player', async () => {
  const c = await tag(P, hall), k = await P.evaluate(a => document.querySelector('#v3dwrap').__t3.pick(a.x, a.y)?.kind, c); assert.equal(k, 'map');
});
assert.deepEqual(errors, []); await browser.close(); console.log('All good.');
