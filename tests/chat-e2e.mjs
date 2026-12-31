// Browser check of private chats: adding people as the DM and as a player, what each person sees
// live, and the message box staying one size. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node chat-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', pages = [];
const ok = r => { if (r.error) throw r.error; return r.data; };
const browser = await chromium.launch();
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/chat-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { name, sb, email, id: r.user.id }; };

const [gm, mara, tobin, wren] = await Promise.all(['Keeper', 'Mara', 'Tobin', 'Wren'].map(account));
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Chat test', p_description: '' }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of [mara, tobin, wren]) ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
const dm = ok(await gm.sb.rpc('start_dm', { p_campaign: cid, p_users: [mara.id] }));
ok(await gm.sb.from('dm_messages').insert({ thread_id: dm, campaign_id: cid, body: 'Only for Mara' }));

async function open(who, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p);
  p.on('pageerror', e => errors.push(`[${who.name}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.waitForSelector('#authform');
  if (await p.locator('#authform input[name=name]').count()) await p.click('[data-mode=in]');
  await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]');
  await p.waitForSelector('#authform', { state: 'detached' });
  return p;
}
const [g, m, t, w] = await Promise.all([open(gm), open(mara), open(tobin), open(wren, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })]);
const at = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const win = (p, id) => p.locator(`.cwin[data-w="dm:${id}"]`);
const openDock = async (p, id) => { if (!await p.locator(`[data-dock="open:dm:${id}"]`).isVisible()) await p.click('#cdockbtn'); await p.click(`[data-dock="open:dm:${id}"]`); await win(p, id).locator('#body').waitFor(); };

await step('the DM adds a player from the docked chat', async () => {
  await Promise.all([at(g, 'home'), at(m, 'home'), at(t, 'home'), at(w, 'messages')]);
  await Promise.all([openDock(g, dm), openDock(m, dm), t.waitForSelector('#cdockbtn'), w.waitForSelector('#newdm')]);
  // (a local stack that has just started takes a moment to send live updates)
  for (let i = 0; i < 20 && !await win(m, dm).getByText('ping').count(); i++) { ok(await gm.sb.from('dm_messages').insert({ thread_id: dm, campaign_id: cid, body: 'ping' })); await m.waitForTimeout(1000); }
  await win(m, dm).locator('#body').fill('half-written');
  await win(g, dm).locator('.cwin-people').click(); await g.waitForSelector('#dpf');
  await g.screenshot({ path: `${SHOTS}/chat-add.png` });
  await g.check(`#dpf input[value="${tobin.id}"]`); await g.click('#dpf button.primary');
  await win(g, dm).getByText('Added Tobin to this conversation').waitFor();
  await win(g, dm).locator('.cwin-name', { hasText: 'Tobin' }).waitFor();
});
await step('the others see it live, and a half-written message stays', async () => {
  await win(m, dm).getByText('Added Tobin to this conversation').waitFor();
  await win(m, dm).locator('.cwin-name', { hasText: 'Tobin' }).waitFor();
  assert.equal(await win(m, dm).locator('#body').inputValue(), 'half-written');
});
await step('the player added gets the chat, without the earlier messages', async () => {
  await t.waitForSelector('.cpop'); await openDock(t, dm);
  await win(t, dm).getByText('Added Tobin to this conversation').waitFor();
  assert.equal(await win(t, dm).getByText('Only for Mara').count(), 0);
  await win(t, dm).locator('#body').fill('Thanks, Captain'); await win(t, dm).locator('#send').click();
  await win(m, dm).getByText('Thanks, Captain').waitFor();
});
await step('someone who did not start it can look, not add', async () => {
  await win(m, dm).locator('.cwin-people').click(); await m.waitForSelector('#dpf >> text=Only Keeper');
  assert.equal(await m.locator('#dpf input').count(), 0); await m.click('#dpf button');
});
await step('a player adds people from the Messages page, and it appears on a phone', async () => {
  const own = ok(await mara.sb.rpc('start_dm', { p_campaign: cid, p_users: [tobin.id] }));
  await at(m, 'messages/' + own); await m.click('#dmpeople'); await m.check(`#dpf input[value="${wren.id}"]`); await m.click('#dpf button.primary');
  await m.waitForSelector('.pane .head h3 >> text=Wren'); await m.waitForSelector('#dmlinks a.on >> text=Wren');
  await w.waitForSelector('#dmlinks a >> text=Mara'); await w.click('#dmlinks a'); await w.waitForSelector('.msg >> text=Added Wren');
  await m.screenshot({ path: `${SHOTS}/chat-page.png` });
});
await step('the messages keep their place when menus open', async () => {
  const lines = Array.from({ length: 45 }, (_, i) => ({ thread_id: dm, campaign_id: cid, body: 'Line ' + i }));
  for (const l of lines) ok(await gm.sb.from('dm_messages').insert(l));
  const msgs = win(g, dm).locator('.msgs'), top = () => msgs.evaluate(e => Math.round(e.scrollTop)), left = () => msgs.evaluate(e => Math.round(e.scrollHeight - e.scrollTop - e.clientHeight));
  await msgs.getByText('Line 44', { exact: true }).waitFor(); await g.waitForTimeout(700);
  assert.ok(await left() < 3, 'starts at the newest message');
  const menus = async (check) => {
    await g.click('#cdockbtn'); await g.waitForTimeout(150); await check('opening the Chats menu');
    await g.click('#cdockset'); await check('the chat settings'); await g.click('#cdocksetx');
    await g.click('#cdockbtn'); await g.waitForTimeout(150); await check('closing the Chats menu');
    await win(g, dm).locator('.cwin-people').click(); await g.waitForSelector('#dpf'); await g.click('#dpf button[type=button]'); await check('the people list');
    await win(g, dm).locator('#emobtn').click(); await g.waitForSelector('.cpick-emoji'); await g.keyboard.press('Escape'); await check('the emoji picker');
    await g.click('#cdockbtn'); await g.click('[data-dock^="open:ch:"]'); await g.locator('.cwin[data-w^="ch:"] #body').waitFor(); await g.waitForTimeout(150); await check('opening a second chat');
    await g.locator('.cwin[data-w^="ch:"] [data-dock^=close]').click(); await g.waitForTimeout(150); await check('closing the second chat');
  };
  await menus(async what => assert.ok(await left() < 3, what + ' left the newest message'));
  await msgs.evaluate(e => { e.scrollTop = 500; }); await g.waitForTimeout(200); const was = await top();
  await menus(async what => assert.equal(await top(), was, what + ' moved the messages'));
  // folded and opened again: at the newest message
  const fold = win(g, dm).locator('.cwin-t'); await fold.click(); await fold.click(); await msgs.getByText('Line 44', { exact: true }).waitFor(); await g.waitForTimeout(300);
  assert.ok(await left() < 3, 'reopening shows the newest message');
});
await step('the message box keeps one size', async () => {
  for (const [p, box] of [[g, win(g, dm).locator('.compose')], [w, w.locator('.compose')]]) {
    const ta = box.locator('#body'), size = async () => { const b = await ta.boundingBox(); return [b.width, b.height]; }, before = await size();
    await ta.fill(Array(20).fill('a long line of rope and salt').join('\n')); assert.deepEqual(await size(), before);
    const icons = await box.locator('.icons .btn').evaluateAll(l => l.map(x => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.height]; }));
    assert.ok(icons.length === 3 && icons.every(i => i[0] === icons[0][0]) && icons[0][1] < icons[1][1] && icons[1][1] < icons[2][1]);
    console.log(JSON.stringify({ before, icon: icons[0][2] }));
    await ta.fill('Ahoy, all hands on deck'); 
  }
  await at(w, 'home'); await w.click('#pbar [data-p=chat]'); await w.locator('.cdock-dm .cdock-item').first().click(); await w.waitForSelector('.cwin .msg'); await w.waitForSelector('.cpop', { state: 'detached', timeout: 9000 });
  await g.screenshot({ path: `${SHOTS}/chat-box.png` }); await w.screenshot({ path: `${SHOTS}/chat-phone.png` });
  await win(g, dm).locator('#emobtn').click(); await g.waitForSelector('.cpick-emoji'); 
  const inside = async () => { const pick = await g.locator('.cpick-emoji').boundingBox(), body = await win(g, dm).locator('.cwin-body').boundingBox(); assert.ok(pick.y >= body.y, 'the emoji window is cut off'); };
  await inside(); await g.setViewportSize({ width: 1360, height: 640 }); await inside(); await g.setViewportSize({ width: 1360, height: 860 });
  await g.screenshot({ path: `${SHOTS}/chat-emoji.png` });
});
await step('the DM gives a player a nickname, and only the DM sees it', async () => {
  const char = 'c' + run; ok(await mara.sb.from('characters').insert({ id: char, owner: mara.id, name: 'Captain Brine', data: { name: 'Captain Brine', level: 3, people: 'Human' } }));
  ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: char }));
  const chan = ok(await gm.sb.from('channels').select('id,key').eq('campaign_id', cid)).find(c => c.key !== 'dice' && c.key !== 'announcements').id;
  ok(await mara.sb.from('messages').insert({ campaign_id: cid, channel_id: chan, body: 'Ahoy from Mara' }));
  await g.goto('about:blank'); await at(g, 'chat/' + chan);
  const name = g.locator(`.msg .who-n[data-nick="${mara.id}"]`).last(); await name.getByText('Captain Brine').waitFor(); assert.match(await name.textContent(), /Mara/);
  await name.click(); await g.waitForSelector('#nkf'); assert.equal(await g.evaluate(() => document.activeElement.name), mara.id);
  await g.keyboard.type('Kim <3'); await g.screenshot({ path: `${SHOTS}/nick-dialog.png` }); await g.click('#nkf button.primary');
  await name.locator('.nick', { hasText: 'Kim <3' }).waitFor(); await g.screenshot({ path: `${SHOTS}/nick-channel.png` });
  await at(g, 'messages/' + dm); await g.locator('.pane .head h3 .nick', { hasText: 'Kim <3' }).waitFor(); await g.locator('#dmlinks .nick', { hasText: 'Kim <3' }).first().waitFor();
  await g.screenshot({ path: `${SHOTS}/nick-messages.png` });
  await at(g, 'home'); await win(g, dm).locator('.cwin-name .nick', { hasText: 'Kim <3' }).waitFor();
  if (!await g.locator('.cdock-tools').isVisible()) await g.click('#cdockbtn');
  await g.locator('.cdock-item .nick', { hasText: 'Kim <3' }).first().waitFor();
  ok(await mara.sb.from('messages').insert({ campaign_id: cid, channel_id: chan, body: 'Land ho' }));
  await g.locator('.cpop .nick', { hasText: 'Kim <3' }).waitFor(); await g.screenshot({ path: `${SHOTS}/nick-dock.png` });
  // the players' chats and the database keep it from them
  await at(m, 'chat/' + chan); await m.getByText('Land ho').first().waitFor(); assert.equal(await m.getByText('Kim').count(), 0); assert.equal(await m.locator('.who-n,#nicks').count(), 0);
  assert.equal(ok(await mara.sb.from('gm_notes').select('id').eq('campaign_id', cid)).length, 0);
  // changed from the Chats list, seen at once; then cleared
  await g.click('[data-dock=nicks]'); await g.fill(`#nkf input[name="${mara.id}"]`, 'Kimmy'); await g.fill(`#nkf input[name="${tobin.id}"]`, 'Toby'); await g.click('#nkf button.primary');
  await win(g, dm).locator('.cwin-name .nick', { hasText: /Kimmy, Toby|Toby, Kimmy/ }).waitFor();
  await g.reload(); await win(g, dm).locator('.cwin-name .nick', { hasText: 'Kimmy' }).waitFor();
  if (!await g.locator('.cdock-tools').isVisible()) await g.click('#cdockbtn');
  await g.click('[data-dock=nicks]'); for (const u of [mara, tobin]) await g.fill(`#nkf input[name="${u.id}"]`, ''); await g.click('#nkf button.primary');
  await win(g, dm).locator('.cwin-name .nick').waitFor({ state: 'detached' });
  assert.equal(ok(await gm.sb.from('gm_notes').select('id').eq('campaign_id', cid)).length, 1);
});
await browser.close();
assert.deepEqual(errors, []);
console.log('All good');
