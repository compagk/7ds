// Browser check of the reading window and of who may open the books: a DM who holds the books, their
// player, a DM who doesn't, and a visitor.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node reader-e2e.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
const DB = process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', sql = t => execFileSync('psql', [DB, '-qc', t]);
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const [owner, mara, rival] = await Promise.all(['Owner', 'Mara', 'Rival'].map(account));
sql(`insert into public.platform_admins (user_id) values ('${owner.id}')`);
const browser = await chromium.launch();
const [PNG, PDF] = await (async () => {
  const p = await browser.newPage({ viewport: { width: 400, height: 260 } }); await p.setContent('<body style="background:#c9a25a;font:40px serif;padding:40px">Reef chart'); const a = await p.screenshot();
  await p.setContent(Array.from({ length: 12 }, (_, i) => `<div style="height:900px;break-after:page;font:30px serif"><h1 id="p${i + 1}">Page ${i + 1}</h1><a href="#p${(i + 5) % 12 + 1}">Go on</a></div>`).join('')); const b = await p.pdf({ format: 'A4' }); await p.close(); return [a, b];
})();
for (const [doc, title, audience] of [['player-handbook', 'Player Handbook', 'player'], ['gm-manual', 'GM Reference Manual', 'gm']]) {
  ok(await owner.sb.rpc('admin_library_doc', { p_doc: { doc, title, audience } }));
  ok(await owner.sb.rpc('admin_library_sections', { p_doc: doc, p_rows: [{ id: 'start', ord: 0, title: 'Start here', page: 2, pdf_page: 3, pages: [2], html: '<p>Hello.</p>', body: 'Hello.' }] }));
  ok(await owner.sb.storage.from('library').upload(`${doc}/${doc}.pdf`, PDF, { upsert: true, contentType: 'application/pdf' })); ok(await owner.sb.rpc('admin_set_pdf', { p_doc: doc, p_path: `${doc}/${doc}.pdf` }));
}
const camp = async (u, name) => ok(await u.sb.rpc('create_campaign', { p_name: name, p_description: '' })), cid = await camp(owner, 'Reader test'); await camp(rival, 'Rival test');
ok(await mara.sb.rpc('join_campaign', { p_code: ok(await owner.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()).code }));
const hand = async (title, audience, file, type, extra = {}) => { let file_path = null; if (file) { file_path = `${cid}/gm/${title.replace(/\W/g, '')}.${type.split('/')[1]}`; ok(await owner.sb.storage.from('files').upload(file_path, file, { contentType: type })); } return ok(await owner.sb.from('handouts').insert({ campaign_id: cid, kind: file ? 'image' : 'text', title, audience, file_path, ...extra }).select().single()); };
const map = await hand('Reef chart', 'party', PNG, 'image/png', { rotation: 90 }), letter = await hand('Letter', 'party', null, '', { body: 'Meet me at **dawn**.' }), log = await hand('Ship log', 'party', PDF, 'application/pdf'), secret = await hand('Secret map', 'gm', PNG, 'image/png');

const ctx = async (u, view = { width: 1280, height: 800 }) => {
  const c = await browser.newContext({ viewport: view }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG); c.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  const p = await c.newPage(); if (u) { await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); } return p;
};
const [O, M, R, V] = await Promise.all([ctx(owner), ctx(mara), ctx(rival), ctx(null)]);
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); let i = 0; for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/reader-fail-${i++}.png` }).catch(() => {}); await browser.close(); throw e; } };
const pop = async (p, sel) => { const [w] = await Promise.all([p.waitForEvent('popup'), p.click(sel)]); await w.waitForLoadState(); return w; };
const read = async (p, qs) => { const w = await p.context().newPage(); await w.goto(`${BASE}/reader/?${qs}`); return w; };

await step('a player opens the handbook in its own window, at the right page, with no way to download it', async () => {
  await M.goto(`${BASE}/campaigns/#/c/${cid}/library`); await M.waitForSelector('.ctile'); assert.doesNotMatch(await M.textContent('#main'), /GM Reference/);
  await M.goto(`${BASE}/campaigns/#/c/${cid}/library/player-handbook/start`); const w = await pop(M, '#docbody a[data-read]');
  await w.waitForFunction(() => window.__reader?.current() === 3); await w.waitForSelector('.page[data-n="3"] canvas');
  assert.equal(await w.locator('a[download],#dl').count(), 0); assert.doesNotMatch(await w.content(), /token=/); assert.match(w.url(), /reader\/\?doc=player-handbook/);
  assert.equal(await w.evaluate(() => document.querySelector('#pages').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))), false);
  await w.waitForSelector('.page[data-n="3"] a'); await w.locator('.page[data-n="3"] a').first().click(); await w.waitForFunction(() => window.__reader.current() === 8); await w.goBack(); await w.waitForFunction(() => window.__reader.current() === 3);
  await w.screenshot({ path: `${SHOTS}/reader-book.png` });
  await w.selectOption('#more', { label: 'Reef chart' }); await w.waitForSelector('.pic img'); await w.close();
});
await step('handouts open in windows of their own: a turned map, a letter and a PDF', async () => {
  await M.goto(`${BASE}/campaigns/#/c/${cid}/handouts`); await M.waitForSelector(`#h-${map.id}`); assert.equal(await M.locator('a[data-file]').count(), 0);
  const a = await pop(M, `#h-${map.id} .btn[data-read]`), b = await pop(M, `#h-${letter.id} .btn[data-read]`), c = await pop(M, `#h-${log.id} p .btn[data-read]`);
  await a.waitForSelector('.pic img'); const box = await a.locator('.pic').boundingBox(); assert.ok(box.height > box.width, 'turned on its side'); await a.screenshot({ path: `${SHOTS}/reader-map.png` });
  await a.click('#zin'); assert.ok((await a.locator('.pic').boundingBox()).width > box.width * 1.2);
  await b.waitForSelector('.prose b'); await c.waitForSelector('.page[data-n="1"] canvas'); assert.equal(M.context().pages().length, 4); for (const w of [a, b, c]) await w.close();
});
await step('a player cannot open what is not shared', async () => {
  for (const x of [`handout=${secret.id}`, `file=${encodeURIComponent(secret.file_path)}`, 'doc=gm-manual', 'file=lib:gm-manual/gm-manual.pdf']) { const w = await read(M, x); await w.waitForFunction(() => document.querySelector('#title').textContent === 'Not available'); assert.equal(await w.locator('canvas,.pic').count(), 0); await w.close(); }
});
await step('another DM and a visitor get neither the books nor the handouts', async () => {
  for (const x of ['doc=player-handbook', 'doc=gm-manual', `handout=${map.id}`]) { const w = await read(R, x); await w.waitForFunction(() => document.querySelector('#title').textContent === 'Not available'); await w.close(); const v = await read(V, x); await v.waitForSelector('text=Sign in to open this'); await v.close(); }
  await R.goto(BASE + '/campaigns/#/library'); await R.waitForSelector('text=There are no books here for you'); assert.equal((await V.goto(BASE + '/handbook.pdf')).status(), 404);
});
await step('the owner lets another DM in by name, and closes the books again', async () => {
  await O.goto(BASE + '/campaigns/#/admin'); const box = O.locator(`[data-let="${rival.id}"]`); await box.waitFor(); await box.click(); await O.click('#dlg button[value=yes]'); await O.waitForSelector('.toast:has-text("can open the GM books now")');
  await O.locator('#people').scrollIntoViewIfNeeded(); await O.screenshot({ path: `${SHOTS}/reader-admin.png` });
  let w = await read(R, 'doc=gm-manual'); await w.waitForSelector('canvas'); await w.close();
  await box.click(); await O.waitForSelector('.toast:has-text("are closed for")'); w = await read(R, 'doc=gm-manual'); await w.waitForFunction(() => document.querySelector('#title').textContent === 'Not available');
});
await step('the owner uploads several book PDFs at once, told apart by their names', async () => {
  sql(`update public.library_docs set pdf_path = null where doc in ('player-handbook','gm-manual')`); await O.reload(); await O.waitForSelector('#pdf');
  const f = name => ({ name, mimeType: 'application/pdf', buffer: PDF });
  await O.setInputFiles('#pdf', [f('gm-manual (1).pdf'), f('notes.pdf')]); await O.click('#uppdf'); await O.waitForSelector('.toast.err:has-text("notes.pdf")');
  await O.setInputFiles('#pdf', [f('gm-manual (1).pdf'), f('player-handbook.pdf')]); await O.click('#uppdf'); await O.waitForSelector('.toast:has-text("2 PDFs uploaded")');
  const rows = ok(await owner.sb.from('library_docs').select('doc,pdf_path').in('doc', ['player-handbook', 'gm-manual'])); for (const r of rows) assert.equal(r.pdf_path, `${r.doc}/${r.doc}.pdf`);
});
await step('the character builder opens the handbook in the same way', async () => {
  const B = await M.context().newPage(); await B.goto(BASE + '/builder/'); await B.waitForSelector('#bbook:visible'); const w = await pop(B, '#bbook'); await w.waitForSelector('canvas'); await w.close();
});
await step('it fits a phone', async () => {
  const P = await ctx(mara, { width: 390, height: 780 }); await P.goto(`${BASE}/reader/?doc=player-handbook&c=${cid}`); await P.waitForSelector('canvas'); await P.screenshot({ path: `${SHOTS}/reader-phone.png` }); assert.ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
assert.deepEqual(errors, []); console.log('All reader checks passed.'); await browser.close();
