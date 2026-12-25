// Browser check of a campaign's colors: an old campaign keeps the 7 Deadly Seas look, the DM previews and saves
// another, a player sees it (their sheet too), and the pages outside the campaign stay as they are.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node look-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', PASS = 'correct-horse-9';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/look-fail-${i}.png` }); console.error(e); process.exit(1); } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), pl = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Look test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } })); // (no theme, like every campaign made before there were any)
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()); ok(await pl.sb.rpc('join_campaign', { p_code: inv.code }));
ok(await pl.sb.from('characters').insert({ id: 'k' + run, owner: pl.id, name: 'Brine', data: { name: 'Brine', level: 3 } })); ok(await pl.sb.rpc('select_character', { p_campaign: cid, p_char: 'k' + run }));

const browser = await chromium.launch();
async function open(who, opt = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: 'light', ...opt }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const look = p => p.evaluate(() => ({ id: document.documentElement.dataset.look || 'seas', bar: getComputedStyle(document.querySelector('#bar')).backgroundColor, page: getComputedStyle(document.body).backgroundColor }));
const go = async (p, hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel); };
const saved = async () => ok(await gm.sb.from('campaigns').select('settings').eq('id', cid).single()).settings;
const SEA = { bar: 'rgb(15, 51, 71)', page: 'rgb(233, 220, 191)' };
const G = await open(gm), P = await open(pl); let main;

await step('a campaign from before keeps the 7 Deadly Seas look', async () => {
  main = await look(G);
  for (const p of [G, P]) { await go(p, `#/c/${cid}/home`, '#nav a.on'); assert.deepEqual(await look(p), { id: 'seas', ...SEA }); }
});
await step('picking a look previews it for the DM alone; leaving without saving drops it', async () => {
  await go(G, `#/c/${cid}/settings`, '.lk'); assert.equal(await G.locator('[name=look]:checked').getAttribute('value'), 'seas');
  await G.locator('.lk-one:has([value=wilds])').click(); assert.equal((await look(G)).id, 'wilds'); assert.ok(await G.locator('#looknote').isVisible());
  assert.equal((await saved()).theme, undefined); await go(G, `#/c/${cid}/home`, '.banner'); assert.equal((await look(G)).id, 'seas');
});
await step('the DM\'s own colors are saved with everything else in the settings', async () => {
  await go(G, `#/c/${cid}/settings`, '.lk'); await G.fill('[name=house_rules]', 'No whistling.'); await G.locator('.lk-one:has([value=custom])').click();
  await G.locator('[data-part=bar]').fill('#40105a'); await G.locator('[data-part=page]').fill('#8fb8a0'); await G.locator('[data-part=mode]').selectOption('dark');
  assert.equal((await look(G)).bar, 'rgb(64, 16, 90)'); await G.screenshot({ path: `${SHOTS}/look-own.png`, fullPage: true });
  await G.click('button:text-is("Save settings")'); await G.waitForSelector('.toast:has-text("Settings saved")');
  const s = await saved(); assert.equal(s.theme.id, 'custom'); assert.equal(s.theme.bar, '#40105a'); assert.equal(s.theme.mode, 'dark'); assert.equal(s.house_rules, 'No whistling.'); assert.equal(s.starting_level, 3);
});
await step('the player gets it, from the first moment on the next visit, and in the character sheet', async () => {
  await P.reload(); await P.waitForFunction(() => document.documentElement.dataset.look === 'custom'); assert.equal((await look(P)).bar, 'rgb(64, 16, 90)');
  await P.reload({ waitUntil: 'commit' }); await P.waitForFunction(() => window.Looks); assert.equal(await P.evaluate(() => document.documentElement.dataset.look), 'custom');
  await go(P, `#/c/${cid}/character`, 'iframe.sheetframe'); const f = P.frameLocator('iframe.sheetframe'); await f.locator('.vitals').waitFor();
  assert.equal(await f.locator('html').getAttribute('data-look'), 'custom'); await P.screenshot({ path: `${SHOTS}/look-sheet.png` });
});
await step('the main pages keep their own colors', async () => {
  for (const p of [G, P]) { await go(p, '#/', '.ctile'); assert.deepEqual(await look(p), main); }
  assert.match(await G.locator('.ctile .top').getAttribute('style'), /--t1:#40105a/); await G.screenshot({ path: `${SHOTS}/look-list.png` });
});
await step('back to 7 Deadly Seas is exactly as before', async () => {
  await go(G, `#/c/${cid}/settings`, '.lk'); await G.locator('.lk-one:has([value=seas])').click(); await G.click('button:text-is("Save settings")'); await G.waitForSelector('.toast:has-text("Settings saved")');
  assert.deepEqual(await look(G), { id: 'seas', ...SEA }); assert.equal(await G.evaluate(() => document.documentElement.dataset.theme), undefined);
});
await step('a new campaign can start with a look', async () => {
  await go(G, '#/', '.ctile'); await G.click('#newc'); await G.fill('#cf [name=name]', 'Frost run'); await G.locator('#cf .lk-one:has([value=frost])').click(); await G.screenshot({ path: `${SHOTS}/look-new.png` });
  await G.click('#cf .primary'); await G.waitForFunction(() => document.documentElement.dataset.look === 'frost');
});
assert.deepEqual(errors, []);
await browser.close(); console.log('all good');
