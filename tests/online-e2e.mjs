// Browser check of who is online in the chats: people coming, going, away, a page loading again, and
// two windows of one person. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node online-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY, away: 1500 };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const browser = await chromium.launch();
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await g?.screenshot({ path: `${SHOTS}/online-fail.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { name, sb, email, id: r.user.id }; };
let g;
const [gm, mara, tobin] = await Promise.all(['Keeper', 'Mara', 'Tobin'].map(account));
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Online test', p_description: '' }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of [mara, tobin]) ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
const one = ok(await gm.sb.rpc('start_dm', { p_campaign: cid, p_users: [mara.id] })), both = ok(await gm.sb.rpc('start_dm', { p_campaign: cid, p_users: [mara.id, tobin.id] }));
const chan = ok(await gm.sb.from('channels').select('id,key').eq('campaign_id', cid)).find(c => c.key !== 'dice' && c.key !== 'announcements').id;
for (const p of [mara, tobin]) ok(await p.sb.from('messages').insert({ campaign_id: cid, channel_id: chan, body: 'Ahoy from ' + p.name }));

async function open(who, page, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(`[${who.name}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.waitForSelector('#authform');
  if (await p.locator('#authform input[name=name]').count()) await p.click('[data-mode=in]');
  await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]');
  await p.waitForSelector('#authform', { state: 'detached' });
  await p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
  return p;
}
const dot = (p, id, s, where = '') => p.locator(`${where} [data-on="${id}"][data-s=${s}]`).first();
// (headless pages are always "visible", so the test says when a window is out of sight)
const sight = (p, hidden) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);

g = await open(gm, 'home');
await step('nobody else is here yet', async () => {
  await g.click('#cdockbtn'); await g.getByText("Who's here · nobody else online").waitFor();
  await dot(g, mara.id, 'off', '.oncrew').waitFor(); assert.equal(await g.locator(`.oncrew [data-on="${gm.id}"]`).count(), 0);
});
let m, t;
await step('a player opens the campaign: the dots turn green by themselves', async () => {
  m = await open(mara, 'home');
  await g.getByText("Who's here · 1 online").waitFor(); await dot(g, mara.id, 'on', '.oncrew').waitFor(); await dot(g, tobin.id, 'off', '.oncrew').waitFor();
  await dot(g, mara.id, 'on', '.cdock-dm').waitFor(); assert.equal(await g.locator('.cdock-dm .ondot').count(), 2);
  const group = g.locator('.cdock-dm .ondot[data-on*=" "]'); assert.equal(await group.getAttribute('data-s'), 'on'); assert.match(await group.getAttribute('title'), /Mara: online/); assert.match(await group.getAttribute('title'), /Tobin: offline/);
  await g.screenshot({ path: `${SHOTS}/online-list.png` });
  await m.click('#cdockbtn'); await dot(m, gm.id, 'on', '.oncrew').waitFor();
});
await step('in an open private chat and on the messages of a channel', async () => {
  await g.click(`[data-dock="open:dm:${one}"]`); await dot(g, mara.id, 'on', `.cwin[data-w="dm:${one}"] .cwin-head`).waitFor();
  await g.click('#cdockbtn'); await g.click(`[data-dock="open:ch:${chan}"]`); await dot(g, mara.id, 'on', '.msg').waitFor();
  assert.equal(await dot(g, tobin.id, 'off', '.msg').isVisible(), false);
  await g.locator(`.cwin[data-w="ch:${chan}"] #body`).fill('half-written');
  await g.screenshot({ path: `${SHOTS}/online-chats.png` });
});
await step('away when out of sight for a while, online again on return', async () => {
  await sight(m, true); await dot(g, mara.id, 'away', '.cwin-head').waitFor(); await dot(g, mara.id, 'away', '.msg').waitFor();
  await sight(m, false); await dot(g, mara.id, 'on', '.cwin-head').waitFor();
});
await step('one of two windows out of sight or closed is still online', async () => {
  const m2 = await m.context().newPage(); await m2.goto(`${BASE}/campaigns/#/c/${cid}/chat`); await m2.locator('.oncrew li').first().waitFor(); await m2.waitForTimeout(1500);
  await sight(m, true); await g.waitForTimeout(3000); assert.equal(await dot(g, mara.id, 'on', '.cwin-head').count(), 1);
  await sight(m, false); await m2.close(); await g.waitForTimeout(8000); assert.equal(await dot(g, mara.id, 'on', '.cwin-head').count(), 1);
});
await step('loading the page again does not show as leaving', async () => {
  await g.evaluate(id => { window.log = []; new MutationObserver(l => l.forEach(x => window.log.push(x.target.dataset.s))).observe(document.querySelector(`.cwin-head [data-on="${id}"]`), { attributes: true, attributeFilter: ['data-s'] }); }, mara.id);
  await m.reload(); await m.waitForSelector('#cdockbtn'); await g.waitForTimeout(8000);
  assert.deepEqual((await g.evaluate(() => window.log)).filter(s => s !== 'on'), []);
});
await step('the Chat and Private messages pages, and a phone', async () => {
  t = await open(tobin, 'chat/' + chan, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await dot(t, mara.id, 'on', '.oncrew').waitFor(); await t.screenshot({ path: `${SHOTS}/online-phone.png` });
  await m.goto(`${BASE}/campaigns/#/c/${cid}/messages/${both}`); await m.locator('#main .oncrew').getByText("Who's here · 2 online").waitFor();
  await m.locator('.pane .head h3 .ondot[data-s=on]').waitFor(); await m.click('#dmpeople'); await m.locator('#dpf .ondot[data-s=on]').first().waitFor();
  await m.screenshot({ path: `${SHOTS}/online-page.png` });
});
await step('leaving the campaign or closing the site turns the dot off', async () => {
  await m.click('#dpf button'); await m.goto(`${BASE}/campaigns/#/`); await dot(g, mara.id, 'off', '.cwin-head').waitFor({ timeout: 15000 });
  await m.goto(`${BASE}/campaigns/#/c/${cid}/home`); await dot(g, mara.id, 'on', '.cwin-head').waitFor();
  await m.context().close(); await dot(g, mara.id, 'off', '.cwin-head').waitFor({ timeout: 15000 });
  assert.equal(await g.locator(`.cwin[data-w="ch:${chan}"] #body`).inputValue(), 'half-written');
});
await browser.close();
assert.deepEqual(errors, []);
console.log('All good');
