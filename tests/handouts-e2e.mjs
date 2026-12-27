// Browser check of the Handouts page: New handout works while the pictures are still loading, a
// picture or PDF can be uploaded, and players see it only once it is shared.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node handouts-e2e.mjs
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
const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Handout test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));

const browser = await chromium.launch();
const PNG = Buffer.from(await (async () => { const p = await browser.newPage({ viewport: { width: 400, height: 260 } }); await p.setContent('<body style="background:#c9a25a;font:40px serif;padding:40px">Reef chart'); const b = await p.screenshot(); await p.close(); return b; })());
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
// A campaign that already has many pictures, like one with the book's handouts loaded.
const many = 40;
for (let i = 0; i < many; i++) { const path = `${cid}/gm/old-${i}.png`; ok(await gm.sb.storage.from('files').upload(path, PNG, { contentType: 'image/png' })); ok(await gm.sb.from('handouts').insert({ campaign_id: cid, kind: 'image', title: `Old picture ${i}`, file_path: path })); }

const enter = async u => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const url = `${BASE}/campaigns/#/c/${cid}/handouts`;
const card = (p, title) => p.locator('article.card', { has: p.locator('h3', { hasText: title }) });
let G, M;
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await G?.screenshot({ path: `${SHOTS}/handouts-fail.png` }); await browser.close(); throw e; } };
G = await enter(gm); M = await enter(mara);
let signs = 0;

await step('New handout opens while the pictures are still loading', async () => {
  await G.route('**/storage/v1/object/sign/**', async r => { if (r.request().method() === 'POST') { signs++; await new Promise(f => setTimeout(f, 3000)); } await r.continue(); });
  await G.goto(url); await G.click('#nh'); await G.waitForSelector('#hf', { timeout: 1500 });
  const filled = () => G.evaluate(() => [...document.querySelectorAll('article img[data-file]')].map(i => !!i.src));
  await G.waitForFunction(() => document.querySelector('article img[data-file]').src, null, { timeout: 8000 });
  assert.equal((await filled()).at(-1), false, 'a picture far down the page waits until it is needed');
  for (let i = 0; i < many; i++) await G.$$eval('article img[data-file]', (l, i) => l[i]?.scrollIntoView(), i);
  await G.waitForFunction(n => [...document.querySelectorAll('article img[data-file]')].filter(i => i.src).length === n, many, { timeout: 8000 });
  await G.evaluate(() => scrollTo(0, 0));
  assert.ok(signs <= 3, `${signs} requests for links`); await G.unroute('**/storage/v1/object/sign/**');
});
await step('a picture fills in the title and kind, shows a preview and saves', async () => {
  await G.setInputFiles('#hf [name=file]', { name: 'reef_chart.png', mimeType: 'image/png', buffer: PNG });
  assert.equal(await G.inputValue('#hf [name=title]'), 'reef chart'); assert.equal(await G.inputValue('#hf [name=kind]'), 'image');
  await G.waitForFunction(() => document.querySelector('#hprev').naturalWidth === 400); await G.screenshot({ path: `${SHOTS}/handouts-new.png` });
  await G.click('#hf button.primary'); await card(G, 'reef chart').waitFor();
  await G.waitForFunction(() => [...document.querySelectorAll('article')].find(a => a.textContent.includes('reef chart'))?.querySelector('img')?.naturalWidth === 400);
});
await step('other kinds of file are refused with a reason', async () => {
  await G.click('#nh'); await G.setInputFiles('#hf [name=file]', { name: 'notes.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') });
  await G.waitForSelector('.toast >> text=or a PDF'); assert.equal(await G.evaluate(() => document.querySelector('#hf').file.files.length), 0);
});
await step('a dropped PDF is uploaded and shared with the party', async () => {
  const dt = await G.evaluateHandle(b => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(b)], 'Harbor notice.pdf', { type: 'application/pdf' })); return d; }, [...PDF]);
  await G.dispatchEvent('#hdrop', 'drop', { dataTransfer: dt }); assert.equal(await G.inputValue('#hf [name=title]'), 'Harbor notice');
  await G.check('#hf [name=aud][value=party]'); await G.click('#hf button.primary'); await card(G, 'Harbor notice').locator('p a.btn[href*="reader/?handout="]').waitFor();
});
await step('text only still works, and editing keeps the file', async () => {
  await G.click('#nh'); await G.fill('#hf [name=title]', 'Torn letter'); await G.fill('#hf [name=body]', 'Come at midnight.'); await G.click('#hf button.primary'); await card(G, 'Torn letter').waitFor();
  await card(G, 'reef chart').locator('[data-he]').click(); await G.fill('#hf [name=title]', 'reef chart, east'); await G.click('#hf button.primary'); await card(G, 'reef chart, east').locator('img[src]').waitFor();
});
await step('the player sees only what was shared, and can open it', async () => {
  await M.goto(url); await card(M, 'Harbor notice').locator('p a.btn[href*="reader/?handout="]').waitFor(); assert.equal(await M.locator('article.card').count(), 1); assert.equal(await M.locator('#nh').count(), 0);
  const [w] = await Promise.all([M.waitForEvent('popup'), card(M, 'Harbor notice').locator('p a.btn').click()]); await w.waitForSelector('.page canvas'); await w.close();
  await card(G, 'reef chart, east').locator('[data-hr]').click(); await card(M, 'reef chart, east').locator('img[src]').waitFor();
});
// What people share in the chats: the DM keeps it as a handout with the button or a right-click.
const share = async (name, buf, type, body) => { const path = `${cid}/shared/${mara.id}/${run}-${name}`; ok(await mara.sb.storage.from('files').upload(path, buf, { contentType: type })); return { campaign_id: cid, body, attachment_path: path }; };
const general = ok(await gm.sb.from('channels').select('id').eq('campaign_id', cid).eq('key', 'general').single()).id;
const inChat = (p, text) => p.locator('.msg', { hasText: text });
const chatUrl = `${BASE}/campaigns/#/c/${cid}/chat/${general}`;
const shared = ok(await mara.sb.from('messages').insert({ ...await share('a.png', PNG, 'image/png', 'Our crew flag'), channel_id: general }).select().single());
await step('the DM right-clicks a picture in a channel and saves it to handouts', async () => {
  await G.goto(chatUrl); const img = inChat(G, 'Our crew flag').locator('img.att[src]'); await img.waitFor();
  await img.click({ button: 'right' }); await G.screenshot({ path: `${SHOTS}/chat-save-menu.png` });
  await G.click('#vctx >> text=Save to handouts'); await G.waitForSelector('#hf');
  assert.equal(await G.inputValue('#hf [name=title]'), 'Our crew flag'); assert.equal(await G.inputValue('#hf [name=kind]'), 'image');
  await G.waitForFunction(() => document.querySelector('#hprev').naturalWidth === 400); await G.screenshot({ path: `${SHOTS}/chat-save-dialog.png` });
  await G.click('#hf button.primary'); await G.waitForSelector('.toast >> text=Saved to handouts');
});
await step('the handout has its own copy, private until revealed, and outlives the message', async () => {
  const h = ok(await gm.sb.from('handouts').select('*').eq('campaign_id', cid).eq('title', 'Our crew flag').single());
  assert.equal(h.audience, 'gm'); assert.ok(h.file_path.startsWith(`${cid}/gm/`));
  assert.equal(ok(await mara.sb.from('handouts').select('id').eq('id', h.id)).length, 0);
  ok(await mara.sb.from('messages').delete().eq('id', shared.id)); ok(await mara.sb.storage.from('files').remove([shared.attachment_path]));
  await G.click('.toast a'); await card(G, 'Our crew flag').locator('img[src]').waitFor();
  await G.waitForFunction(id => document.querySelector(`#h-${id} img`).naturalWidth === 400, h.id);
});
await step('the button in a docked private chat saves a PDF, and an open Handouts page shows it', async () => {
  const dm = ok(await mara.sb.rpc('start_dm', { p_campaign: cid, p_users: [gm.id] }));
  ok(await mara.sb.from('dm_messages').insert({ ...await share('b.pdf', PDF, 'application/pdf', ''), thread_id: dm }));
  await G.goto(url); await G.reload(); await G.click('#cdockbtn'); await G.click(`[data-dock="open:dm:${dm}"]`);
  const win = G.locator(`.cwin[data-w="dm:${dm}"]`); await win.locator('[data-keep]').waitFor(); await G.screenshot({ path: `${SHOTS}/chat-save-dock.png` });
  await win.locator('[data-keep]').click(); await G.waitForSelector('#hf'); assert.equal(await G.inputValue('#hf [name=title]'), 'PDF from Mara');
  await G.click('#hf button.primary'); await card(G, 'PDF from Mara').locator('p a.btn').waitFor();
});
await step('players have no save button or menu, and GIFs from GIPHY offer none', async () => {
  ok(await mara.sb.from('messages').insert({ ...await share('c.png', PNG, 'image/png', 'Another flag'), channel_id: general }));
  ok(await mara.sb.from('messages').insert({ campaign_id: cid, channel_id: general, body: 'A gif', attachment_path: 'giphy:abc123' }));
  await M.goto(chatUrl); const img = inChat(M, 'Another flag').locator('img.att[src]'); await img.waitFor(); assert.equal(await M.locator('[data-keep]').count(), 0);
  await img.click({ button: 'right' }); assert.equal(await M.locator('#vctx').count(), 0);
  await G.goto(chatUrl); await inChat(G, 'Another flag').locator('[data-keep]').waitFor(); assert.equal(await inChat(G, 'A gif').locator('[data-keep],[data-share]').count(), 0);
});
assert.deepEqual(errors, []);
await browser.close(); console.log('All handout checks passed.');
