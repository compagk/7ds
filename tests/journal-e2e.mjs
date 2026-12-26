// Browser check of the campaign journal: private entries, asking to publish, approve and deny,
// each player's drop-down, session recaps, search. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node journal-e2e.mjs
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
const gm = await account('Keeper'), mara = await account('Mara'), tobin = await account('Tobin');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Journal test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of [mara, tobin]) ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
ok(await mara.sb.from('characters').insert({ owner: mara.id, id: 'jr1', name: 'Brine', data: { id: 'jr1', setup: true, name: 'Brine', people: 'Human', level: 3, abilities: { STR: 12, DEX: 12, CON: 12, INT: 10, WIS: 10, CHA: 10 }, conditions: [], disciplines: [], weapons: [], coins: {}, gear: [], godshard: { bound: false } } }));
ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: 'jr1' }));
const session = r => gm.sb.from('campaign_sessions').insert({ campaign_id: cid, status: 'ended', ...r }).select().single().then(ok);
const told = await session({ number: 1, title: 'First bite', recap: 'The crew found the jam.', recap_published: true });
await session({ number: 2, title: 'Untold', recap: 'Not for players yet.' });

const browser = await chromium.launch();
const enter = async (u, opts = {}) => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const open = async (p, sub = 'all') => { await p.goto(`${BASE}/campaigns/#/c/${cid}/journal/${sub}`); await p.waitForSelector('#jtabs a'); };
const tabs = async p => (await p.locator('#jtabs a').allInnerTexts()).map(t => t.trim());
const card = (p, title) => p.locator('#jlist .card', { hasText: title });
const folder = (p, name) => p.locator('#jlist details', { has: p.locator('summary', { hasText: name }) });
const write = async (p, title, body, choice) => { await p.click('#nj'); await p.fill('#jf [name=title]', title); await p.fill('#jf [name=body]', body); if (choice) await p.check(`#jf [value=${choice}]`); await p.click('#jf button.primary'); await card(p, title).waitFor(); };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [n, p] of [['gm', G], ['mara', M], ['tobin', T]]) await p?.screenshot({ path: `${SHOTS}/journal-fail-${n}.png` }); await browser.close(); throw e; } };
let G, M, T;
G = await enter(gm); M = await enter(mara); T = await enter(tobin); for (const p of [G, M, T]) await open(p);

await step('two titles, published recaps only', async () => {
  for (const p of [G, M]) { assert.deepEqual(await tabs(p), ['Everything', 'Mine']); await card(p, 'Session 1: First bite').waitFor(); assert.equal(await card(p, 'Untold').count(), 0); }
  assert.equal(await M.locator('#jlist .card a.btn').getAttribute('href'), `#/c/${cid}/calendar/${told.id}`);
});
await step('a new entry is private to its writer and the DM', async () => {
  await write(M, 'Strange tattoo', 'On the harbormaster');
  assert.ok(await folder(M, 'Brine').evaluate(d => d.open)); // your own opens when you write
  await folder(G, 'Brine').waitFor(); assert.match(await folder(G, 'Brine').locator('summary').innerText(), /Mara[\s\S]*1 entry/); assert.equal(await card(G, 'Strange tattoo').isVisible(), false);
  await folder(G, 'Brine').locator('summary').click(); await card(G, 'Strange tattoo').locator('text=Private (writer and DM)').waitFor();
  assert.equal(await card(G, 'Strange tattoo').locator('text=Approve').count(), 0);
  await open(T, 'mine'); await open(T); assert.equal(await card(T, 'Strange tattoo').count(), 0);
});
await step('publishing waits for approval; denying sends it back with a message', async () => {
  await card(M, 'Strange tattoo').locator('text=Publish to the campaign').click(); await card(M, 'Strange tattoo').locator('text=Waiting for DM approval').waitFor();
  await G.waitForSelector('#jtabs >> text=To approve'); await folder(G, 'Brine').locator('summary >> text=1 to approve').waitFor(); assert.ok(await card(G, 'Strange tattoo').isVisible()); /* stays open while others write */ await G.screenshot({ path: `${SHOTS}/journal-gm.png` });
  await open(T, 'mine'); await open(T); assert.equal(await card(T, 'Strange tattoo').count(), 0);
  await card(G, 'Strange tattoo').locator('text=Deny').click(); await G.fill('#jdf textarea', 'Wait until the trial.'); await G.click('#jdf button.primary');
  await card(M, 'Strange tattoo').locator('text=Private (writer and DM)').waitFor();
  await G.waitForFunction(() => !document.querySelector('#jtabs').textContent.includes('To approve'));
  await G.waitForSelector('.toast >> text=Denied'); const dm = ok(await mara.sb.from('dm_messages').select('body')); assert.equal(dm.length, 1); assert.match(dm[0].body, /Strange tattoo.*still private\.\nWait until the trial\./s);
  assert.equal(ok(await tobin.sb.from('dm_messages').select('id')).length, 0);
});
await step('the DM edits a waiting entry without publishing it, then approves: every player sees it', async () => {
  await card(M, 'Strange tattoo').locator('text=Publish to the campaign').click(); await G.click('#jtabs >> text=To approve'); await card(G, 'Strange tattoo').locator('text=Edit').click();
  assert.equal(await G.locator('#jf [name=status]').count(), 0); await G.fill('#jf [name=body]', 'On the harbormaster, left arm'); await G.click('#jf button.primary');
  await card(G, 'left arm').waitFor(); assert.equal(ok(await tobin.sb.from('journal_entries').select('id')).length, 0);
  await card(G, 'Strange tattoo').getByRole('button', { name: 'Approve' }).click(); await folder(T, 'Brine').locator('summary').click(); await card(T, 'left arm').waitFor(); await G.waitForSelector('text=Nothing is waiting for you.');
  assert.equal(await card(T, 'Strange tattoo').locator('button').count(), 0);
});
await step('editing a published entry asks again; the DM can hide one', async () => {
  await card(M, 'Strange tattoo').locator('text=Edit').click(); await M.fill('#jf [name=body]', 'An anchor'); await M.click('#jf button.primary'); await card(M, 'Strange tattoo').locator('text=Waiting for DM approval').waitFor();
  await open(G); await card(G, 'Strange tattoo').getByRole('button', { name: 'Approve' }).click(); await card(T, 'An anchor').waitFor();
  await card(G, 'Strange tattoo').locator('text=Make private').click(); await card(M, 'Strange tattoo').locator('text=Private (writer and DM)').waitFor();
  await open(T, 'mine'); await open(T); assert.equal(await card(T, 'Strange tattoo').count(), 0); // an open page is not told about rows it may no longer read
});
await step('a DM entry starts with DMs only and goes out when published', async () => {
  await write(G, 'Tide tables', 'High at noon'); await card(G, 'Tide tables').locator('text=DM only').waitFor(); assert.equal(ok(await tobin.sb.from('journal_entries').select('id').eq('title', 'Tide tables')).length, 0);
  await card(G, 'Tide tables').getByRole('button', { name: 'Publish' }).click(); await card(T, 'Tide tables').waitFor();
  await write(G, 'True name', 'Secret'); await card(G, 'True name').locator('text=DM only').waitFor(); assert.equal(ok(await mara.sb.from('journal_entries').select('id').eq('title', 'True name')).length, 0);
});
await step('search finds words in entries and recaps, and keeps its place while others write', async () => {
  await M.fill('#jfind', 'jam'); await M.waitForFunction(() => document.querySelectorAll('#jlist .card').length === 1); await card(M, 'First bite').waitFor();
  await write(G, 'Jam recipe', 'Plums', 'published'); await card(M, 'Jam recipe').waitFor(); assert.equal(await M.inputValue('#jfind'), 'jam'); assert.equal(await M.evaluate(() => document.activeElement.id), 'jfind');
  await M.fill('#jfind', 'zzz'); await M.waitForSelector('text=Nothing in the journal matches');
});
await step('a player without a character is listed by name; search and an entry address open the drop-down', async () => {
  await write(T, 'Knots', 'Bowline'); await card(T, 'Knots').locator('text=Publish to the campaign').click(); await G.click('#jtabs >> text=To approve'); await card(G, 'Knots').getByRole('button', { name: 'Approve' }).click(); await G.waitForSelector('text=Nothing is waiting for you.');
  await M.fill('#jfind', ''); await folder(M, 'Tobin').waitFor(); assert.equal(await card(M, 'Knots').isVisible(), false);
  await M.fill('#jfind', 'tobin'); await card(M, 'Bowline').waitFor(); await M.fill('#jfind', ''); assert.equal(await card(M, 'Knots').isVisible(), false);
  assert.deepEqual((await M.locator('#jlist > *').evaluateAll(l => l.map(e => e.tagName))).slice(0, 3), ['DETAILS', 'DETAILS', 'ARTICLE']);
  await open(M, ok(await tobin.sb.from('journal_entries').select('id').eq('title', 'Knots').single()).id); await M.waitForSelector('.here >> text=Knots'); await open(G); await G.screenshot({ path: `${SHOTS}/journal-folders.png` });
});
await step('sheet notes show to their writer and the DM, follow the sheet, and are published once', async () => {
  const chars = () => mara.sb.from('characters'), data = ok(await chars().select('data').eq('owner', mara.id).eq('id', 'jr1').single()).data, NOTES = 'Notes from the character sheet';
  const jot = (notes, more = {}) => chars().update({ data: { ...data, notes, ...more } }).eq('owner', mara.id).eq('id', 'jr1').then(ok);
  await open(G); await open(M); await open(T); await M.fill('#jfind', '');
  await jot('Owe the cook 3 Shells'); for (const p of [G, M]) { await card(p, 'Owe the cook 3').waitFor({ state: 'attached' }); assert.equal(await card(p, NOTES).count(), 1); }
  await jot('Owe the cook 5 Shells', { ship: { notes: 'Black flag' } }); await card(G, 'Owe the cook 5').waitFor({ state: 'attached' }); assert.equal(await card(G, NOTES).count(), 1); assert.match(await card(G, NOTES).textContent(), /Ship notes\s*Black flag/); assert.equal(await card(G, NOTES).locator('button').count(), 0);
  await open(T, 'mine'); await open(T); assert.equal(await card(T, 'Owe the cook').count(), 0);
  await card(M, NOTES).locator('text=Publish to the campaign').click(); await M.screenshot({ path: `${SHOTS}/journal-notes-publish.png` }); await M.click('#jf button.primary');
  await card(M, 'Session notes').locator('text=Waiting for DM approval').waitFor(); assert.equal(await card(M, NOTES).count(), 0); // the entry says the same, so it is not shown twice
  await G.click('#jtabs >> text=To approve'); await card(G, 'Session notes').getByRole('button', { name: 'Approve' }).click(); await card(T, 'Owe the cook 5').waitFor();
  await jot('Paid the cook'); await card(M, NOTES).waitFor(); await M.screenshot({ path: `${SHOTS}/journal-notes.png` }); assert.equal(await card(T, 'Paid the cook').count(), 0); assert.ok(await card(T, 'Owe the cook 5').isVisible());
  await card(M, NOTES).locator('text=Publish the latest version').click(); await M.click('#jf button.primary'); await card(M, 'Session notes').locator('text=Waiting for DM approval').waitFor();
  assert.equal(ok(await mara.sb.from('journal_entries').select('id').eq('title', 'Session notes')).length, 1);
  await jot(''); await open(M, 'mine'); await open(M); assert.equal(await card(M, NOTES).count(), 0);
});
await step('the address of one entry, an old kind address, and a phone', async () => {
  const id = ok(await gm.sb.from('journal_entries').select('id').eq('title', 'Tide tables').single()).id;
  await open(T, id); await T.waitForSelector('.here >> text=Tide tables'); await open(T, 'npc'); await card(T, 'Tide tables').waitFor();
  const p = await enter(mara, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }); await open(p); await card(p, 'Tide tables').waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.screenshot({ path: `${SHOTS}/journal-phone.png` }); await M.fill('#jfind', ''); await card(M, 'Tide tables').waitFor(); await M.screenshot({ path: `${SHOTS}/journal-player.png` });
  await M.click('#nj'); await M.screenshot({ path: `${SHOTS}/journal-new.png` });
});
assert.deepEqual(errors, []); console.log('All journal checks passed.'); await browser.close();
