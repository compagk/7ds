// Browser check that mentions of book pages and handouts are links: in the library, in quests, in
// chat, for a DM and a player, in the PDF reader and on the character sheet.
// Needs the local stack and web server; it adds two small books of its own with psql.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node refs-e2e.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
const DB = process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), PASS = 'correct-horse-9', errors = [], ok = r => { if (r.error) throw r.error; return r.data; };
const lit = v => v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`;
// Only fills books that are not installed here already.
const add = (doc, title, aud, rows) => execFileSync('psql', [DB, '-q', '-v', 'ON_ERROR_STOP=1'], { input: `insert into public.library_docs (doc, title, audience, sort) values (${lit(doc)}, ${lit(title)}, ${lit(aud)}, 98) on conflict (doc) do nothing;
  ${rows.map(([id, ord, t, pages, html]) => `insert into public.library_sections (doc, id, ord, level, title, page, pages, html, body) values (${lit(doc)}, ${lit(id)}, ${ord}, 1, ${lit(t)}, ${pages[0]}, '{${pages}}', ${lit(html)}, ${lit(t)}) on conflict do nothing;`).join('\n')}` });
const pg = (n, h) => `<section class="pg" data-page="${n}">${h}</section>`;
add('player-handbook', 'Player Handbook', 'player', [['pears', 0, 'Pears', [6], pg(6, '<p>Sweet.</p>')], ['plums', 1, 'Plums', [7, 8], pg(7, '<p>Early.</p>') + pg(8, '<p>Late.</p>')]]);
add('refs-book', 'Refs Book', 'gm', [
  ['start', 0, 'Start', [1], pg(1, `<p>Read page 3 and 4. Handbook page 6 and PH7 too. A 5 or 6 restores it. No page 900.</p><table><thead><tr><th>Topic</th><th>PAGE</th></tr></thead><tbody><tr><td>Tea</td><td>2</td></tr></tbody></table>`)],
  ['tea', 1, 'Tea', [2], pg(2, '<p>Hot.</p>')], ['cake', 2, 'Cake', [3, 4], pg(3, '<p>Round.</p>' + '<p>More.</p>'.repeat(60)) + pg(4, '<p id="x">Square, see page 2.</p>')]]);
const user = async (name) => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name}-${run}@example.com`; const u = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })).user; return { sb, email, id: u.id }; };
const dm = await user('refdm'), pl = await user('refpl');
execFileSync('psql', [DB, '-qc', `insert into public.library_access (user_id) values ('${dm.id}') on conflict do nothing`]); // (this DM may use the books)
const cid = ok(await dm.sb.rpc('create_campaign', { p_name: 'Refs test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
execFileSync('psql', [DB, '-q', '-v', 'ON_ERROR_STOP=1'], { input: `insert into public.campaign_members (campaign_id, user_id, role, status) values ('${cid}', '${pl.id}', 'player', 'active') on conflict do nothing;` });
const hand = ok(await dm.sb.from('handouts').insert([{ campaign_id: cid, kind: 'text', title: 'Recipe for Quince Jam', body: 'Boil it. Player Handbook, page 8 explains.', audience: 'party' }, { campaign_id: cid, kind: 'text', title: 'Secret Pantry Letter', body: 'Hidden.', audience: 'gm' }]).select());
const quest = 'Give them the Recipe for Quince Jam, not the Secret Pantry Letter. See Player Handbook page 8.';
ok(await dm.sb.from('codex').insert({ campaign_id: cid, kind: 'quest', name: 'Jam', summary: quest, audience: 'party' }));

const browser = await chromium.launch();
const enter = async u => {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
let P = await enter(dm); const D = P;
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await P.screenshot({ path: `${SHOTS}/refs-fail.png` }); await browser.close(); throw e; } };
const lib = `${BASE}/campaigns/#/c/${cid}/library/refs-book/`, texts = (p, s) => p.locator(s).allInnerTexts();
await step('a book page links pages, lists, other books and page columns', async () => {
  await P.goto(lib + 'start'); await P.waitForSelector('#docbody a.xref[href]');
  assert.deepEqual(await texts(P, '#docbody a.xref'), ['page 3', '4', 'Handbook page 6', 'PH7', '2']);
  await P.click('#docbody a.xref >> text="4"'); await P.waitForURL(/refs-book\/cake$/);
  await P.waitForFunction(() => { const r = document.querySelector('#x')?.getBoundingClientRect(); const y = [...document.querySelectorAll('section.pg')].pop()?.getBoundingClientRect().top; return y != null && y < innerHeight; });
});
await step('a quest links its page and its handout, which open over the page', async () => {
  await P.goto(`${BASE}/campaigns/#/c/${cid}/quests`); await P.waitForSelector('#main a.xref[data-hand]');
  assert.deepEqual((await texts(P, '#main a.xref')).sort(), ['Player Handbook page 8', 'Recipe for Quince Jam', 'Secret Pantry Letter']);
  await P.click('a.xref >> text=Recipe for'); await P.waitForSelector('#refdlg >> text=Boil it.'); await P.click('#refdlg a.xref >> text=page 8'); await P.waitForSelector('#refdlg .book');
  await P.screenshot({ path: `${SHOTS}/refs-over.png` });
  await P.click('#refdlg [data-back]'); await P.waitForSelector('#refdlg >> text=Boil it.'); await P.click('#refdlg [data-x]'); assert.match(P.url(), /quests$/); assert.equal(await P.locator('#refdlg[open]').count(), 0);
});
await step('a player gets links only to what they may open, in quests and in chat', async () => {
  P = await enter(pl); await P.goto(`${BASE}/campaigns/#/c/${cid}/quests`); await P.waitForSelector('#main a.xref[data-hand]');
  assert.deepEqual((await texts(P, '#main a.xref')).sort(), ['Player Handbook page 8', 'Recipe for Quince Jam']);
  const ch = ok(await pl.sb.from('channels').select('id').eq('campaign_id', cid).limit(1))[0]; ok(await dm.sb.from('messages').insert({ campaign_id: cid, channel_id: ch.id, author: dm.id, body: 'look at page 7, Refs Book' }));
  await P.goto(`${BASE}/campaigns/#/c/${cid}/chat/${ch.id}`); await P.waitForSelector('.msg a.xref'); assert.equal((await texts(P, '.msg a.xref'))[0], 'page 7');
  await P.click('.msg a.xref'); await P.waitForSelector('#refdlg .book');
});
await step('links in a PDF page work in the reader, and Back returns', async () => {
  const mk = await browser.newPage(); await mk.setContent(Array.from({ length: 12 }, (_, i) => `<div style="height:900px;break-after:page"><h1 id="p${i + 1}">Page ${i + 1}</h1><a href="#p${(i + 4) % 12 + 1}">Go on</a></div>`).join('')); const pdf = await mk.pdf({ format: 'A4' }); await mk.close();
  execFileSync('psql', [DB, '-qc', `insert into public.platform_admins (user_id) values ('${dm.id}') on conflict do nothing`]);
  ok(await dm.sb.storage.from('library').upload('player-handbook/player-handbook.pdf', pdf, { upsert: true, contentType: 'application/pdf' })); ok(await dm.sb.rpc('admin_set_pdf', { p_doc: 'player-handbook', p_path: 'player-handbook/player-handbook.pdf' }));
  execFileSync('psql', [DB, '-qc', `delete from public.platform_admins where user_id = '${dm.id}'`]);
  const R = P = await D.context().newPage(); await R.goto(`${BASE}/reader/?doc=player-handbook#page=6`); await R.waitForSelector('.page[data-n="6"] a', { timeout: 15000 });
  const a = R.locator('.page[data-n="6"] a').first(), to = +(await a.getAttribute('href')).match(/\d+$/)[0]; await a.click(); await R.waitForFunction(n => Math.abs(window.__reader.current() - n) < 1, to);
  await R.goBack(); await R.waitForFunction(() => window.__reader.current() === 6);
});
await step('page numbers on the character sheet open the handbook', async () => {
  const B = P = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); B.on('pageerror', e => errors.push(e.message));
  await B.goto(BASE + '/builder/'); await B.waitForTimeout(800); await B.evaluate(() => { const d = document.createElement('p'); d.id = 't'; d.textContent = 'See page 27, PH55 and page 12-foot.'; document.body.append(d); });
  await B.waitForSelector('#t a'); assert.deepEqual(await texts(B, '#t a'), ['page 27', 'PH55']); assert.match(await B.getAttribute('#t a', 'href'), /reader\/\?doc=player-handbook#page=28$/);
});
assert.deepEqual(errors, []); console.log('All reference checks passed.'); await browser.close();
