// Browser check of "is typing", the DM's "just arrived" note, "last here", the dots away from the chat
// and searching the chats. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node chatplus-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36) + process.pid, errors = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const browser = await chromium.launch();
let g, m, t;
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [n, p] of Object.entries({ g, m, t })) await p?.screenshot({ path: `${SHOTS}/plus-fail-${n}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { name, sb, email, id: r.user.id }; };
const [gm, mara, tobin, out] = await Promise.all(['Keeper', 'Mara', 'Tobin', 'Outsider'].map(account));
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Chat plus', p_description: '' }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of [mara, tobin]) ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
const dm = ok(await gm.sb.rpc('start_dm', { p_campaign: cid, p_users: [mara.id] })), secret = ok(await mara.sb.rpc('start_dm', { p_campaign: cid, p_users: [tobin.id] }));
const chan = ok(await gm.sb.from('channels').select('id,key').eq('campaign_id', cid)).find(c => c.key === 'general').id;
const say = async (who, body) => ok(await who.sb.from('messages').insert({ campaign_id: cid, channel_id: chan, body }));
await say(mara, 'The lighthouse keeper hid a 100% silver key');
for (let i = 0; i < 130; i++) await say(i % 2 ? gm : mara, 'Filler ' + i);
ok(await gm.sb.from('dm_messages').insert({ thread_id: dm, campaign_id: cid, body: 'Mara, the lighthouse is yours' }));
ok(await mara.sb.from('dm_messages').insert({ thread_id: secret, campaign_id: cid, body: 'Do not tell the DM about the lighthouse' }));

async function open(who, page, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(`[${who.name}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.waitForSelector('#authform');
  if (await p.locator('#authform input[name=name]').count()) await p.click('[data-mode=in]');
  await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]');
  await p.waitForSelector('#authform', { state: 'detached' }); await p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`); return p;
}
const at = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);

g = await open(gm, 'party');
await step('a player arriving: the DM gets a note, and the Party page dot turns green', async () => {
  await g.locator(`.card [data-on="${mara.id}"][data-s=off]`).waitFor(); await g.waitForTimeout(1500);
  m = await open(mara, 'chat/' + chan);
  await g.locator('.cpop-came', { hasText: 'Mara just arrived' }).waitFor(); await g.locator(`.card [data-on="${mara.id}"][data-s=on]`).waitFor();
  await g.screenshot({ path: `${SHOTS}/plus-arrived.png` });
  t = await open(tobin, 'party'); await g.locator('.cpop-came', { hasText: 'Tobin just arrived' }).waitFor();
  await t.locator(`.card [data-on="${gm.id}"][data-s=on]`).waitFor(); assert.equal(await m.locator('.cpop-came').count(), 0, 'players get no such note');
});
await step('at the table: how many are here, and who', async () => {
  await Promise.all([at(g, 'table'), at(t, 'table')]);
  for (const p of [g, t]) { await p.locator('.onhere', { hasText: '2 of 2 here' }).waitFor(); }
  await g.screenshot({ path: `${SHOTS}/plus-table.png` });
  await t.click('.onhere'); await t.locator('#dlg .oncrew li', { hasText: 'Mara' }).waitFor(); await t.click('#dlg button');
});
await step('typing in a channel shows to the others, and ends with the message', async () => {
  await Promise.all([at(g, 'chat/' + chan), at(t, 'chat/' + chan)]); await g.locator('.msg').first().waitFor(); await t.locator('.msg').first().waitFor();
  await m.locator('#main #body').pressSequentially('Ahoy');
  for (const p of [g, t]) await p.locator('#main .typing', { hasText: 'Mara is typing…' }).waitFor();
  assert.equal(await m.locator('#main .typing').textContent(), '');
  await t.locator('#main #body').pressSequentially('Me too'); await g.locator('#main .typing', { hasText: 'Mara and Tobin are typing…' }).or(g.locator('#main .typing', { hasText: 'Tobin' })).first().waitFor();
  await g.screenshot({ path: `${SHOTS}/plus-typing.png` });
  await m.locator('#main #send').click(); await g.getByText('Ahoy', { exact: true }).first().waitFor(); assert.doesNotMatch(await g.locator('#main .typing').textContent(), /Mara/);
  await t.locator('#main #body').fill(''); await g.waitForFunction(() => document.querySelector('#main .typing').textContent === '', null, { timeout: 2500 });
});
await step('someone who stops halfway is forgotten after a few seconds', async () => {
  await m.locator('#main #body').pressSequentially('Hm'); await g.locator('#main .typing', { hasText: 'Mara' }).waitFor(); await g.waitForFunction(() => document.querySelector('#main .typing').textContent === '', null, { timeout: 7000 });
  await m.locator('#main #body').fill('');
});
await step('typing in a private chat reaches only the people in it', async () => {
  const heard = []; t.on('websocket', () => {}); await t.exposeFunction('noted', x => heard.push(x));
  await at(m, 'messages/' + dm); await at(g, 'messages/' + dm); await m.locator('#main .msg').first().waitFor(); await g.locator('#main .msg').first().waitFor(); await g.waitForTimeout(1500);
  await t.evaluate(async () => { const c = await import('./js/core.js'); c.on('typing', p => window.noted(p)); });
  await m.locator('#main #body').pressSequentially('Psst'); await g.locator('#main .typing', { hasText: 'Mara is typing…' }).waitFor();
  await t.waitForTimeout(1000); assert.deepEqual(heard, []);
});
await step('search: channels and own private chats, and never someone else’s', async () => {
  await at(g, 'home'); if (!await g.locator('[data-dock=find]').isVisible()) await g.click('#cdockbtn');
  await g.click('[data-dock=find]'); await g.fill('#fcf [name=s]', 'LIGHTHOUSE'); await g.locator('.fclist li').nth(1).waitFor();
  assert.equal(await g.locator('.fclist li').count(), 2); assert.equal(await g.getByText('Do not tell the DM').count(), 0); assert.equal(await g.locator('.fclist mark').count(), 2);
  await g.screenshot({ path: `${SHOTS}/plus-search.png` });
  await g.fill('#fcf [name=s]', '100%'); await g.waitForFunction(() => document.querySelectorAll('.fclist li').length === 1);
  await g.fill('#fcf [name=s]', 'key silver'); await g.waitForTimeout(700); assert.equal(await g.locator('.fclist li').count(), 1);
});
await step('picking a result opens that chat at the message, though it is far back', async () => {
  await g.click('.fclist button'); const hit = g.locator(`.cwin[data-w="ch:${chan}"] .msg.found`, { hasText: 'silver key' }); await hit.waitFor(); await g.waitForTimeout(600);
  const seen = await hit.evaluate(e => { const a = e.getBoundingClientRect(), b = e.closest('.msgs').getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; }); assert.ok(seen, 'the message is on screen');
  await g.screenshot({ path: `${SHOTS}/plus-found.png` });
  // and again from the chat page, where the chat is already open
  await at(t, 'chat/' + chan); await t.locator('#main .msg').first().waitFor(); await t.click('#findchat'); await t.fill('#fcf [name=s]', 'lighthouse'); await t.locator('.fclist button', { hasText: 'silver' }).click();
  await t.locator('#main .msg.found', { hasText: 'silver key' }).waitFor(); await t.locator('#main .jumpnow').waitFor();
});
await step('someone offline shows when they were last here; outsiders learn nothing', async () => {
  await m.context().close(); if (!await g.locator('.cdock-tools').isVisible()) await g.click('#cdockbtn');
  await g.locator('.oncrew li', { hasText: 'Mara' }).filter({ hasText: 'last here just now' }).waitFor({ timeout: 15000 });
  const sql = `update public.campaign_seen set seen_at = now() - interval '2 hours' where campaign_id = '${cid}' and user_id = '${mara.id}'`;
  if (process.env.ADMIN_SQL) { const { execSync } = await import('node:child_process'); execSync(process.env.ADMIN_SQL, { input: sql }); await g.reload(); await g.waitForSelector('#cdockbtn'); await g.waitForTimeout(500); if (await g.getAttribute('#cdockbtn', 'aria-expanded') !== 'true') await g.click('#cdockbtn');
    await g.locator('.oncrew li', { hasText: 'last here 2 hours ago' }).waitFor(); await g.screenshot({ path: `${SHOTS}/plus-last.png` }); }
  assert.ok((await out.sb.rpc('seen', { p_campaign: cid })).error); assert.ok((await gm.sb.from('campaign_seen').select('*')).error);
});
await step('the DM can switch the arrival note off', async () => {
  await g.click('#cdockset'); await g.uncheck('#cdockcame'); assert.equal(await g.evaluate(() => localStorage.getItem('7ds-chat-arrivals')), 'off');
});
await browser.close();
assert.deepEqual(errors, []);
console.log('All good');
