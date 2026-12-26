// Browser check of getting around: the overview's rows, connected entries, the header trail, Back
// and Find, for a DM and a player. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node nav-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), pl = await account('Mara'), other = await account('Tobin');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Way test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of [pl, other]) ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
ok(await pl.sb.from('characters').insert({ owner: pl.id, id: 'way1', name: 'Brine', data: { id: 'way1', setup: true, name: 'Brine', people: 'Human', level: 3, abilities: { STR: 12, DEX: 12, CON: 12, INT: 10, WIS: 10, CHA: 10 }, conditions: [], disciplines: [], weapons: [], coins: {}, gear: [], godshard: { bound: false } } }));
ok(await pl.sb.rpc('select_character', { p_campaign: cid, p_char: 'way1' }));
const node = async (kind, title, parent = null, content = {}) => ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, kind, title, parent_id: parent, content, sort: 0 }).select().single()).id;
const adv = await node('adventure', 'Jam'), ch = await node('chapter', 'One', adv), loc = await node('location', 'The Empty Pantry', ch), scene = await node('scene', 'A Sticky Trail', loc, { summary: 'Old Quill waits by the door.' });
const add = r => gm.sb.from('codex').insert({ campaign_id: cid, audience: 'party', ...r }).select().single().then(ok);
const quest = await add({ kind: 'quest', name: '1.1 The Empty Pantry', status: 'active', summary: 'Old Quill lost his jam on Plum Isle.' });
for (let i = 0; i < 14; i++) await add({ kind: 'quest', name: `Errand ${i}`, status: 'rumor', summary: 'Long.\n'.repeat(8), sort: i + 1 });
const npc = await add({ kind: 'npc', name: 'Old Quill', summary: 'Keeps bees.' }), hid = await add({ kind: 'location', name: 'Plum Isle', summary: '', audience: 'gm' });
const sess = ok(await gm.sb.from('campaign_sessions').insert({ campaign_id: cid, number: 1, title: 'First bite', starts_at: new Date(Date.now() + 864e5).toISOString() }).select().single());

const browser = await chromium.launch(); let P;
const enter = async (u, opts = {}) => {
  const c = await browser.newContext({ viewport: { width: 1360, height: 800 }, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const at = (...p) => new RegExp('#/c/' + [cid, ...p].join('/') + '$'), go = (...p) => P.goto(`${BASE}/campaigns/#/c/${[cid, ...p].join('/')}`);
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await P.screenshot({ path: `${SHOTS}/nav-fail.png` }); await browser.close(); throw e; } };
const inView = s => P.waitForFunction(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && r.top >= 0 && r.top < innerHeight; }, s);

P = await enter(gm);
await step('the DM opens a quest from the overview, then its scene, a person, and comes back', async () => {
  await go('home'); await P.click('#ovquests .golink >> text=The Empty Pantry'); await P.waitForURL(at('quests', quest.id)); await inView('.here');
  await P.click('.here .chip >> text=Old Quill'); await P.waitForURL(at('codex/npc', npc.id)); await P.waitForSelector('.here >> text=Keeps bees.');
  await P.click('.here .chip >> text=The Empty Pantry'); await P.waitForURL(at('quests', quest.id));
  await P.click('.here >> text=Open its scenes'); await P.waitForURL(at('adventure', loc)); await P.click('#node .list a >> text=A Sticky Trail'); await P.waitForURL(at('adventure', scene)); await P.waitForSelector('#node h2 >> text=A Sticky Trail');
  assert.deepEqual((await P.locator('.ways a').allInnerTexts()).map(t => t.replace(/^\S+ /, '')), ['1.1 The Empty Pantry', 'Old Quill']);
  await P.click('#campname a >> text=Way test'); await P.waitForURL(at('home')); await P.waitForSelector('#nextup >> text=A Sticky Trail');
});
await step('crew, session and activity rows lead to what they name', async () => {
  await P.click('#ovcrew .golink >> text=Brine'); await P.waitForURL(at('party', pl.id)); await inView('.card.here >> text=Brine'.split(' >>')[0]);
  await P.click('#goback'); await P.waitForURL(at('home')); await P.click('#ovcrew .golink >> text=Tobin'); await P.waitForSelector('.card.here >> text=Tobin');
  await P.click('.card.here [data-msg]'); await P.waitForURL(/\/messages\/[\w-]+$/); await P.waitForSelector('.chat h3 >> text=Tobin');
  await go('home'); await P.click('.golink >> text=First bite'); await P.waitForURL(at('sessions', sess.id));
  await go('home'); await P.click('#ovactivity a >> text=Brine joined'); await P.waitForURL(at('party', pl.id));
});
await step('Back returns to where the page was scrolled to', async () => {
  await go('quests'); await P.waitForSelector('text=Errand 13'); await P.evaluate(() => scrollTo(0, 700)); await P.click('#nav a >> text=Encounters'); await P.waitForSelector('h1 >> text=Encounters');
  assert.equal(await P.evaluate(() => scrollY), 0); await P.click('#goback'); await P.waitForFunction(() => Math.abs(scrollY - 700) < 3);
});
await step('Find opens entries and pages from the keyboard', async () => {
  await P.keyboard.press('Control+k'); await P.waitForSelector('#finddlg >> text=Current scene'); await P.screenshot({ path: `${SHOTS}/nav-find.png` });
  await P.fill('#findq', 'plum'); await P.waitForSelector('#findl a >> text=Plum Isle'); await P.keyboard.press('Enter'); await P.waitForURL(at('codex/location', hid.id)); assert.equal(await P.locator('#finddlg[open]').count(), 0);
  await P.keyboard.press('/'); await P.fill('#findq', 'handouts'); await P.keyboard.press('Enter'); await P.waitForURL(at('handouts'));
});
await step('a quest lists its boards: those in its folder and those its steps use', async () => {
  const mk = async (name, sort) => ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name, map_path: 'site:grounds/18.jpg', grid: 8, fog: false, reveals: [], sort }).select('id').single()).id;
  const town = await mk('Islands - Plum Isle', 1), own = await mk('1.1 The Empty Pantry - Cellar, the thief', 2), else_ = await mk('1.2 Another - Attic', 3);
  ok(await gm.sb.from('adventure_nodes').update({ content: { summary: 'Old Quill waits by the door.', run: { steps: [{ title: 'Look', board: { id: town, name: 'Plum Isle', path: 'site:grounds/18.jpg', grid: 8 } }] } } }).eq('id', scene));
  await go('quests', quest.id); await P.click('.here [data-qboards]'); await P.waitForSelector('#qbnew'); assert.deepEqual(await P.locator('#dlg [data-qopen]').evaluateAll(l => l.map(x => x.dataset.qopen)), [own, town]);
  assert.match(await P.textContent('#dlg .list'), /Cellar, the thief.*Forest clearing.*Plum Isle.*Islands/s); await P.screenshot({ path: `${SHOTS}/nav-quest-boards.png` });
  await P.click(`[data-qopen="${own}"]`); await P.waitForURL(at('table')); await P.waitForSelector('#vtitle:text-is("1.1 The Empty Pantry - Cellar, the thief")');
  await go('adventure', scene); await P.click('text=Open this quest’s boards'); await P.click('#qbnew'); await P.waitForURL(at('table')); await P.waitForSelector('#lform'); await P.click('.vland:has(input[value="14"])');
  assert.equal(await P.inputValue('#lform [name=name]'), '1.1 The Empty Pantry - Cavern with three pools'); await P.click('#lcancel');
  ok(await gm.sb.from('vtt_boards').delete().in('id', [town, own, else_]));
});
await step('a player: tabs, own sheet, crewmates, and nothing hidden in Find or links', async () => {
  P = await enter(pl); await go('home'); await P.waitForSelector('#nextup >> text=Say if you can come'); assert.equal(await P.locator('#ovquests >> text=Scenes').count(), 0);
  await P.click('#ovquests .golink >> text=The Empty Pantry'); await P.waitForSelector('.here .chip'); assert.deepEqual(await P.locator('.here .chip').allInnerTexts(), ['🧑 Old Quill']);
  await P.click('.here .chip'); await P.waitForURL(at('quests/npc', npc.id)); await P.waitForSelector('.here >> text=Keeps bees.');
  await P.click('.tabs a >> text=Locations'); await P.waitForSelector('text=Nothing has been shared');
  await P.click('#find'); await P.fill('#findq', 'plum'); await P.waitForFunction(() => !document.querySelector('#findl')?.textContent.includes('Loading')); assert.equal(await P.locator('#findl a').count(), 1); await P.keyboard.press('Escape');
  await go('home'); await P.click('#ovcrew .golink >> text=Tobin'); await P.waitForSelector('.card.here >> text=Tobin'); await go('home'); await P.click('#ovcrew .golink >> text=Brine'); await P.waitForURL(at('character')); await P.waitForSelector('iframe.sheetframe');
});
await step('on a phone nothing runs off the side', async () => {
  P = await enter(gm, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  for (const p of [['home'], ['quests', quest.id], ['adventure', scene], ['party']]) { await go(...p); await P.waitForSelector('#main .card'); await P.waitForTimeout(300); assert.ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth), p[0]); await P.screenshot({ path: `${SHOTS}/nav-phone-${p[0]}.png` }); }
  assert.ok(await P.locator('#find').isVisible());
});
assert.deepEqual(errors, []); console.log('All navigation checks passed.'); await browser.close();
