// Browser check of a book page shown as a path of steps, in the library and on the GM screen.
// Needs the local stack and web server; it adds a small book of its own with psql.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node walk-e2e.mjs
//   With BOOK=/path/book.json SECTION=<id> it only takes pictures of a real page, into SHOTS.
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
const sql = s => execFileSync('psql', [DB, '-q', '-v', 'ON_ERROR_STOP=1'], { input: s });
const lit = v => v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`;
const add = (doc, title, rows) => sql(`insert into public.library_docs (doc, title, audience, sort) values (${lit(doc)}, ${lit(title)}, 'gm', 98) on conflict (doc) do nothing; delete from public.library_sections where doc = ${lit(doc)};
  ${rows.map(s => `insert into public.library_sections (doc, id, ord, level, title, page, pages, html, body) values (${lit(doc)}, ${lit(s.id)}, ${s.ord}, ${s.level || 1}, ${lit(s.title)}, ${s.page}, '{${s.pages}}', ${lit(s.html)}, ${lit(s.body)});`).join('\n')}`);
const ref = (t, p) => `<a class="xref" data-doc="walk-book" data-page="${p}">${t}, page ${p}</a>`;
const page = (id, ord, title, html) => ({ id, ord, title, page: ord + 1, pages: [ord + 1], html: `<section class="pg" data-page="${ord + 1}">${html}</section>`, body: title });
add('walk-book', 'Walk Book', [
  page('path', 0, 'The path', `<p>How to use it.</p><h4>Before You Start</h4><p>Sharpen pencils.</p><h4>Step 1: Tea</h4><p>Boil water.</p><p class="refs">${ref('Kettle', 2)} ${ref('Cups', 3)}</p><h4>Step 2: Cake</h4><p>Cut zeppelin slices.</p><p class="refs">${ref('Knife', 4)}</p><h4>Step 3: Home</h4><p>Wash up.</p>`),
  page('kettle', 1, 'Kettle', '<p>Hot.</p>'), page('cups', 2, 'Cups', '<p>Round.</p>'), page('knife', 3, 'Knife', '<p>Sharp.</p>')]);
const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `walker-${run}@example.com`;
ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: 'Walker' } } }));
sql(`insert into public.library_access (user_id) select id from auth.users where email = '${email}'`); // (this DM may use the books)
const cid = ok(await sb.rpc('create_campaign', { p_name: 'Walk test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));

const browser = await chromium.launch();
const ctx = async o => {
  const c = await browser.newContext(o); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await P?.screenshot({ path: `${SHOTS}/walk-fail.png` }); await browser.close(); throw e; } };
let P = await ctx({ viewport: { width: 1360, height: 900 } });
const at = r => r.locator('.walk-nav [aria-current]').innerText(), bar = r => r.locator('.walk-bar');

if (process.env.BOOK) {
  const b = JSON.parse(fs.readFileSync(process.env.BOOK, 'utf8')); add('adventure-book', b.doc.title, b.sections);
  const url = `${BASE}/campaigns/#/c/${cid}/library/adventure-book/${process.env.SECTION}`, Q = await ctx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const [p, n] of [[P, 'wide'], [Q, 'phone']]) {
    await p.goto(url); await p.waitForSelector('.walk'); await p.click('.walk-nav button:nth-child(3)'); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/walk-${n}.png` });
    if (n === 'phone') { await p.locator('.walk').scrollIntoViewIfNeeded(); await p.evaluate(() => document.querySelector('.walk').scrollIntoView()); await p.screenshot({ path: `${SHOTS}/walk-${n}-steps.png` }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scrolling'); }
    await p.click('.walk-step:not([hidden]) .refs a >> nth=1'); await p.waitForSelector('.walk-bar'); await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/walk-${n}-stop.png` });
  }
  await browser.close(); process.exit(errors.length ? (console.log(errors), 1) : 0);
}

const lib = `${BASE}/campaigns/#/c/${cid}/library/walk-book/`;
await step('the library shows one step at a time and remembers it', async () => {
  await P.goto(lib + 'path'); await P.waitForSelector('.walk');
  assert.equal(await P.locator('.walk-step:visible').count(), 1); assert.match(await at(P), /Before You Start/);
  await P.click('.walk-foot [data-go="1"]'); assert.match(await at(P), /Tea/); assert.ok(await P.isVisible('text=Boil water.'));
  await P.reload(); await P.waitForSelector('.walk'); assert.match(await at(P), /Tea/);
});
await step('the bar leads through the pages of a step, then to the next step', async () => {
  await P.click('.walk-step:visible .refs a >> nth=0'); await bar(P).waitFor(); assert.match(await bar(P).innerText(), /Step 1: Tea \(1 of 2\)/);
  await bar(P).locator('[data-next]').click(); await P.waitForSelector('text=Round.'); assert.match(await bar(P).innerText(), /2 of 2[^]*Next: Step 2: Cake/);
  await bar(P).locator('[data-next]').click(); await P.waitForSelector('.walk'); assert.match(await at(P), /Cake/);
  await P.click('.walk-step:visible .refs a'); await bar(P).waitFor(); await bar(P).locator('[data-back]').click(); await P.waitForSelector('.walk'); assert.match(await at(P), /Cake/);
});
await step('pages opened another way have no bar', async () => { await P.goto(lib + 'cups'); await P.waitForSelector('text=Round.'); assert.equal(await bar(P).count(), 0); });
await step('the same path works on the GM screen without leaving it', async () => {
  await P.goto(`${BASE}/campaigns/#/c/${cid}/screen`); await P.reload(); await P.waitForSelector('.gs-card');
  await P.goto(lib + 'path'); await P.waitForSelector('#pin'); const [W] = await Promise.all([P.context().waitForEvent('page', { timeout: 6000 }).catch(() => null), P.click('#pin')]);
  const G = W || P; if (!W) await P.goto(`${BASE}/campaigns/#/c/${cid}/screen`);
  const c = G.locator('.gs-card.k-book'); await c.locator('.walk').waitFor(); await c.locator('.walk-nav button >> nth=1').click();
  await c.locator('.walk-step:visible .refs a >> nth=0').click(); const d = G.locator('#dlg'); await bar(d).waitFor();
  await bar(d).locator('[data-next]').click(); await d.locator('text=Round.').waitFor(); await bar(d).locator('[data-next]').click();
  await d.locator('.walk').waitFor(); assert.match(await at(d), /Cake/); assert.match(G.url(), /\/screen$/);
});
assert.deepEqual(errors, []); console.log('All path checks passed.'); await browser.close();
