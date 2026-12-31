// Browser check of the site on a phone: the bar along the bottom, the player's tools over the map, and the shorter menus.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node phone-e2e.mjs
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
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/phone-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-ph${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); ok(await sb.auth.signInWithPassword({ email, password: PASS })); return { sb, email, id: r.user.id }; };

const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Phone test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const map = `${cid}/gm/map-${run}.jpg`;
ok(await gm.sb.storage.from('files').upload(map, new Blob([fs.readFileSync(new URL('../assets/art/map.jpg', import.meta.url))], { type: 'image/jpeg' }), { contentType: 'image/jpeg' }));
const board = ok(await gm.sb.from('vtt_boards').insert({ name: 'Harbor', campaign_id: cid, map_path: map, grid: 20, fog: false, reveals: [] }).select().single());
ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board.id }));
ok(await gm.sb.from('vtt_tokens').insert({ board_id: board.id, campaign_id: cid, label: 'Mara', member_user: mara.id, x: 0.7, y: 0.5, size: 1, color: '#2b6cb0', hidden: false }));
const id = 'ph' + run;
ok(await mara.sb.from('characters').insert({ owner: mara.id, id, name: 'Brine', data: { id, setup: true, name: 'Brine', people: 'Human', level: 3, abilities: { STR: 16, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 8 }, conditions: [], disciplines: [], known: [], weapons: [], coins: {}, gear: [], godshards: [], saves: ['STR', 'WIS'], resolve: 4 } }));
ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: id }));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
async function open(who, opts = PHONE) {
  const c = await browser.newContext(opts); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`), bar = (p, k) => p.click(`#pbar [data-p=${k}]`);
const lit = (p, k) => p.waitForFunction(k => { const on = [...document.querySelectorAll('#pbar a.on')]; return on.length === 1 && on[0].dataset.p === k; }, k, { timeout: 8000 });
const M = await open(mara), G = await open(gm), D = await open(gm, { viewport: { width: 1360, height: 860 } });

await step('the bar goes from page to page and covers nothing', async () => {
  await go(M, 'home'); await lit(M, 'home'); await bar(M, 'dice'); await M.waitForSelector('main h1:has-text("Dice")'); await lit(M, 'dice');
  await bar(M, 'character'); await M.waitForSelector('.sheetframe'); await lit(M, 'character'); await go(M, 'inventory'); await lit(M, 'character');
  const f = await M.locator('.sheetframe').boundingBox(), b = await M.locator('#pbar').boundingBox(); assert.ok(f.y + f.height <= b.y + 1, 'the sheet ends above the bar'); assert.equal(b.y + b.height, 844);
  for (const x of ['home', 'party', 'quests', 'journal', 'handouts', 'calendar', 'cards', 'dice', 'chat', 'messages', 'table']) { await go(M, x); await M.waitForTimeout(700); assert.equal(await M.evaluate(() => document.documentElement.scrollWidth), 390, x + ' is not wider than the phone'); }
});
await step('the player\'s map fills the screen, close to their own token', async () => {
  await go(M, 'table'); await M.waitForSelector('#vmap'); await M.waitForSelector('.vtok.mine'); await M.waitForTimeout(800); await lit(M, 'table');
  const m = await M.locator('#vboard').boundingBox(), t = await M.locator('.vtok.mine').boundingBox(); assert.ok(m.width > 700, 'larger than the screen: ' + m.width); assert.ok(t.x > 100 && t.x < 290, 'own token in the middle: ' + t.x);
  assert.ok(await M.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'the page itself does not scroll');
  const fs = await M.locator('#vfs').boundingBox(); assert.ok(fs.x + fs.width <= 390, 'every button is in view'); await M.screenshot({ path: `${SHOTS}/phone-map.png` });
});
await step('dice and the sheet open over the map, and Table puts them away', async () => {
  const pane = M.locator('.vtt-chat'), url = M.url(); assert.equal(await pane.isVisible(), false);
  await bar(M, 'dice'); await pane.waitFor(); await lit(M, 'dice'); await M.waitForTimeout(300); const p = await pane.boundingBox(); assert.ok(p.y > 200 && Math.abs(p.y + p.height - 788) < 3, JSON.stringify(p)); await M.screenshot({ path: `${SHOTS}/phone-dice.png` });
  await bar(M, 'character'); await M.waitForSelector('.vtt-sheet'); await lit(M, 'character'); await M.click('[data-rt=hand]'); await lit(M, 'table');
  await bar(M, 'dice'); await lit(M, 'dice'); await bar(M, 'dice'); await pane.waitFor({ state: 'hidden' }); await lit(M, 'table');
  await bar(M, 'dice'); await bar(M, 'table'); await pane.waitFor({ state: 'hidden' }); assert.equal(M.url(), url);
});
await step('chat opens over any page, counts what is new, and closes again', async () => {
  const ch = ok(await gm.sb.from('channels').select('id').eq('campaign_id', cid).eq('key', 'general').single()).id;
  ok(await gm.sb.from('messages').insert({ campaign_id: cid, channel_id: ch, body: 'To the pier!' })); await M.waitForSelector('#pbar [data-p=chat] .badge:has-text("1")');
  await bar(M, 'chat'); await lit(M, 'chat'); await M.click(`[data-dock="open:ch:${ch}"]`); await M.waitForSelector('.cwin .msg:has-text("To the pier!")'); await M.waitForSelector('#pbar .badge', { state: 'detached' });
  const box = await M.locator('.cwin #body').boundingBox(); assert.ok(box.y + box.height < 788, 'the message box is above the bar'); await M.fill('.cwin #body', 'Coming'); await M.screenshot({ path: `${SHOTS}/phone-chat.png` });
  await bar(M, 'dice'); await M.waitForSelector('.cwin #body', { state: 'detached' }); await lit(M, 'dice'); await bar(M, 'chat'); await M.click(`[data-dock="open:ch:${ch}"]`); await M.waitForFunction(() => document.querySelector('.cwin #body')?.value === 'Coming'); // (a half-written message stays)
  await bar(M, 'chat'); await lit(M, 'dice'); await bar(M, 'table'); await lit(M, 'table');
});
await step('the GM has a bar too, but not over their own table', async () => {
  await go(G, 'home'); await lit(G, 'home'); await bar(G, 'adventure'); await lit(G, 'adventure'); await bar(G, 'party'); await lit(G, 'party');
  await bar(G, 'table'); await G.waitForSelector('.vtt.gm'); assert.equal(await G.locator('#pbar').count(), 0); assert.ok(await G.isVisible('#cdockbtn')); await go(G, 'home'); await lit(G, 'home');
  await G.goto(BASE + '/campaigns/#/'); await G.waitForSelector('.ctile'); await G.waitForSelector('#pbar', { state: 'detached' });
});
await step('the menus are shorter, and their groups fold and stay folded', async () => {
  const names = p => p.$$eval('#nav .navg a', l => l.map(a => a.textContent)); await go(M, 'home'); await M.waitForSelector('#nav .navg', { state: 'attached' }); assert.equal((await names(M)).length, 12);
  await go(D, 'home'); await D.waitForSelector('#nav .navg'); assert.equal(await D.locator('#pbar').isVisible(), false);
  await D.click('#nav summary:has-text("Prepare")'); assert.equal(await D.isVisible('#nav a:has-text("Homebrew")'), false); await go(D, 'chat'); await D.waitForSelector('#nav a.on:has-text("Chat")'); assert.equal(await D.isVisible('#nav a:has-text("Homebrew")'), false);
  await go(D, 'homebrew'); await D.waitForSelector('#nav a.on:has-text("Homebrew")'); assert.ok(await D.isVisible('#nav a:has-text("Encounters")')); await go(D, 'home'); await D.waitForSelector('#nav a.on:has-text("Overview")'); assert.equal(await D.isVisible('#nav a:has-text("Homebrew")'), false);
  await D.click('#nav summary:has-text("Prepare")'); assert.ok(await D.isVisible('#nav a:has-text("Homebrew")'));
  await go(D, 'chat'); await D.click('.chswap'); await D.waitForSelector('#newdm'); await D.waitForSelector('#nav a.on:has-text("Chat")'); await D.click('.chswap'); await D.waitForSelector('[data-chview]');
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good');
