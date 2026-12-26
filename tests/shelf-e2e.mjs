// Browser check of "Your own rulebooks": a visitor keeps a PDF on the device and reads it, nothing is uploaded; a GM shares
// one with the table and the player opens it, while someone outside the campaign can't.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node shelf-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const step = async (t, fn) => { await fn(); console.log('ok', t); };
const browser = await chromium.launch(), page = async who => {
  const c = await browser.newContext({ viewport: { width: 1200, height: 900 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  c.on('page', p => p.on('pageerror', e => errors.push(e.message))); const p = await c.newPage();
  if (who) { await p.goto(BASE + '/campaigns/'); await p.fill('input[type=email]', who.email); await p.fill('input[type=password]', PASS); await p.locator('form button.primary').first().click(); await p.waitForFunction(() => !document.querySelector('input[type=password]')); }
  return p;
};
const maker = await browser.newPage(); await maker.setContent(Array.from({ length: 9 }, (_, i) => `<div style="height:900px;break-after:page;font:30px serif">Page ${i + 1}</div>`).join('')); const PDF = await maker.pdf({ format: 'A4' }); await maker.close();
const file = (name, buffer = PDF) => ({ name, mimeType: 'application/pdf', buffer });
const read = async (p, link) => { const [w] = await Promise.all([p.context().waitForEvent('page'), p.click(link)]); await w.waitForFunction(() => window.__reader?.pages >= 9 && document.querySelector('.page canvas')); return w; };

await step('a visitor keeps a PDF on this device and reads it in the reading window', async () => {
  const p = await page(); const sent = []; p.context().on('request', r => { if (r.method() !== 'GET' && /storage/.test(r.url())) sent.push(r.url()); });
  await p.goto(BASE + '/characters/#/play/kids-bikes'); await p.waitForSelector('.shelf'); await p.setInputFiles('.shelf input', [file('My_Kids Book.pdf'), file('fake.pdf', Buffer.from('hello'))]);
  await p.waitForSelector('.shelf a >> text=My Kids Book'); assert.equal(await p.locator('.shelf li').count(), 1);
  await p.screenshot({ path: SHOTS + '/shelf-1.png', fullPage: true }); const w = await read(p, '.shelf li a'); assert.equal(await w.textContent('#title'), 'My Kids Book'); await w.screenshot({ path: SHOTS + '/shelf-2.png' }); const url = w.url(); await w.close();
  await p.reload(); await p.waitForSelector('.shelf a >> text=My Kids Book'); await p.goto(BASE + '/characters/#/play/fate'); await p.waitForSelector('h1:has-text("Fate")'); await p.waitForSelector('.shelf'); assert.equal(await p.locator('.shelf li').count(), 0); // another game, another shelf
  assert.deepEqual(sent, []); const other = await page(); await other.goto(url); await other.waitForSelector('text=This book is not on this device'); await other.context().close();
  await p.goto(BASE + '/characters/#/play/kids-bikes'); await p.waitForSelector('h1:has-text("Kids")'); await p.click('[data-drop]'); await p.click('dialog button.danger'); await p.waitForFunction(() => !document.querySelector('.shelf li')); await p.context().close();
});
const [gm, pia, rex] = await Promise.all(['Gwen', 'Pia', 'Rex'].map(account)), cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Shelf test', p_description: '' }));
ok(await pia.sb.rpc('join_campaign', { p_code: ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()).code }));
await step('a GM shares one with the table: the player reads it, an outsider does not', async () => {
  const g = await page(gm); await g.goto(`${BASE}/campaigns/#/c/${cid}/handouts`); await g.waitForSelector('.shelf'); await g.setInputFiles('.shelf input', [file('Table rules.pdf'), file('Huge.pdf', Buffer.concat([PDF, Buffer.alloc(26 * 1024 * 1024)]))]);
  await g.waitForSelector('.shelf a >> text=Table rules'); assert.ok(await g.locator('li:has-text("Huge") [data-share]').isDisabled());
  await g.click('li:has-text("Table rules") [data-share]'); await g.click('dialog button.primary'); await g.waitForSelector('article.card >> text=Table rules'); await g.waitForSelector('.shelf li'); await g.screenshot({ path: SHOTS + '/shelf-3.png', fullPage: true });
  const p = await page(pia); await p.goto(`${BASE}/campaigns/#/c/${cid}/handouts`); await p.waitForSelector('article.card >> text=Table rules'); await p.waitForSelector('.shelf'); assert.equal(await p.locator('.shelf li, [data-share]').count(), 0); await (await read(p, 'article.card a.btn[data-read]:has-text("Open PDF")')).close();
  const h = ok(await pia.sb.from('handouts').select('file_path').eq('campaign_id', cid))[0].file_path; assert.ok(!(await pia.sb.storage.from('files').download(h)).error); assert.ok((await rex.sb.storage.from('files').download(h)).error); assert.equal(ok(await rex.sb.from('handouts').select('id').eq('campaign_id', cid)).length, 0);
});
assert.deepEqual(errors, []); await browser.close(); console.log('own rulebooks work');
