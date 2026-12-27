// Browser check of the DM's clean-up: erasing channel messages and clearing the recent rolls, what
// players see live, and that players can do neither. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node erase-e2e.mjs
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
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/erase-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { name, sb, email, id: r.user.id }; };

const [gm, mara] = await Promise.all(['Keeper', 'Mara'].map(account));
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Erase test', p_description: '' }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const chans = ok(await gm.sb.from('channels').select('*').eq('campaign_id', cid)), ch = k => chans.find(c => c.key === k).id;
const say = (who, k, ...bodies) => who.sb.from('messages').insert(bodies.map(body => ({ campaign_id: cid, channel_id: ch(k), body }))).then(ok);
const roll = (who, label, vis = 'public') => who.sb.rpc('roll_dice', { p_campaign: cid, p_expression: '1d20', p_label: label, p_visibility: vis, p_whisper_to: [], p_as_name: '', p_mode: 'normal' }).then(ok);
const left = async (k, who = gm) => (await who.sb.from('messages').select('id', { count: 'exact', head: true }).eq('channel_id', ch(k))).count;
await say(gm, 'general', ...Array.from({ length: 700 }, (_, i) => 'Old line ' + i)); // (more than one portion)
await say(mara, 'general', 'Keep me', 'Just a line'); await say(mara, 'out-of-character', 'Table talk'); await say(gm, 'recaps', 'Last time');
ok(await gm.sb.from('messages').update({ pinned: true }).eq('campaign_id', cid).eq('body', 'Keep me'));
ok(await gm.sb.from('campaigns').update({ settings: { starting_level: 7 } }).eq('id', cid));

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
const [g, m] = await Promise.all([open(gm), open(mara)]);
const at = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const text = (p, s) => p.locator('.msgs .txt', { hasText: s });

await step('a player has no erase buttons, and the server refuses them', async () => {
  await Promise.all([at(g, 'chat/' + ch('general')), at(m, 'chat/' + ch('general'))]);
  await Promise.all([g.waitForSelector('#erase'), text(m, 'Just a line').waitFor()]);
  assert.equal(await m.locator('#erase').count(), 0);
  await mara.sb.from('messages').delete().eq('campaign_id', cid).neq('author', mara.id); assert.equal(await left('general'), 702);
  // (a local stack that has just started takes a moment to send live updates)
  for (let i = 0; i < 20 && !await text(m, 'ping').count(); i++) { await say(gm, 'general', 'ping'); await m.waitForTimeout(1000); }
});
await step('one message erased goes from the player\'s screen too', async () => {
  const row = g.locator('.msg', { hasText: 'Just a line' }); await row.hover(); await row.locator('[data-del]').click(); await g.click('dialog button[value=yes]');
  await text(m, 'Just a line').waitFor({ state: 'detached' });
});
await step('nothing is older than today; everything in a channel goes, pinned messages stay', async () => {
  await g.click('#erase'); await g.waitForSelector('#ercount b'); await g.screenshot({ path: `${SHOTS}/erase-dialog.png` });
  await g.selectOption('#erf [name=when]', 'today'); await g.waitForSelector('#ercount >> text=nothing to erase'); assert.ok(await g.locator('#erf .danger').isDisabled());
  await g.selectOption('#erf [name=when]', 'all'); await g.waitForSelector('#ercount b'); await g.click('#erf .danger');
  await g.waitForSelector('#erf', { state: 'hidden' });
  for (const p of [g, m]) { await text(p, 'Old line').first().waitFor({ state: 'detached' }); await text(p, 'Keep me').waitFor(); }
  assert.equal(await left('general'), 1); assert.equal(await left('recaps'), 1);
});
await step('chat goes on afterwards', async () => { await m.fill('#body', 'Still here'); await m.click('#send'); await text(g, 'Still here').waitFor(); });
await step('every channel, pinned ones too', async () => {
  await g.click('#erase'); await g.selectOption('#erf [name=where]', 'all'); await g.uncheck('#erf [name=pins]'); await g.waitForSelector('#ercount b'); await g.click('#erf .danger');
  await text(m, 'Keep me').waitFor({ state: 'detached' }); await m.waitForSelector('.msgs >> text=No messages yet');
  for (const k of ['general', 'recaps', 'out-of-character']) assert.equal(await left(k), 0);
});
await step('recent rolls are cleared for everyone, and stay cleared', async () => {
  await roll(mara, 'Climb'); await roll(mara, 'Secret', 'private'); await roll(gm, 'Behind the screen', 'gm');
  await Promise.all([at(g, 'dice'), at(m, 'dice')]);
  await Promise.all([g.waitForSelector('#feed >> text=Climb'), m.waitForSelector('#feed >> text=Secret')]);
  assert.equal(await m.locator('[data-clear-rolls]').count(), 0);
  await g.screenshot({ path: `${SHOTS}/erase-rolls.png` });
  await g.click('[data-clear-rolls]'); await g.click('#clf .danger');
  for (const p of [g, m]) await p.waitForSelector('#feed >> text=No rolls yet');
  assert.equal(await left('dice'), 1); // (the chat keeps its rolls unless asked)
  await roll(mara, 'Swim'); for (const p of [g, m]) await p.waitForSelector('#feed >> text=Swim');
  await m.reload(); await m.waitForSelector('#feed >> text=Swim'); assert.equal(await m.locator('#feed .rollcard').count(), 1);
  assert.equal(ok(await gm.sb.from('campaigns').select('settings').eq('id', cid).single()).settings.starting_level, 7);
});
await step('saving the campaign settings does not bring old rolls back', async () => {
  await at(g, 'settings'); await g.click('button:has-text("Save settings")'); await g.waitForSelector('text=Settings saved');
  await at(g, 'dice'); await g.waitForSelector('#feed >> text=Swim'); assert.equal(await g.locator('#feed .rollcard').count(), 1);
});
await step('beside the map: clearing takes the rolls out of the chat too', async () => {
  await Promise.all([at(g, 'table'), at(m, 'table')]);
  const more = g.locator('[data-dmore]'); await more.waitFor(); if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  await g.waitForSelector('.tool-feed >> text=Swim'); await g.waitForTimeout(800); await g.screenshot({ path: `${SHOTS}/erase-table.png` });
  await g.click('[data-clear-rolls]'); await g.check('#clf [name=chat]'); await g.click('#clf .danger');
  await g.waitForSelector('.tool-feed >> text=No rolls yet'); assert.equal(await left('dice'), 0);
});
await step('the docked chat has the button; private messages offer nothing the server refuses', async () => {
  const dm = ok(await gm.sb.rpc('start_dm', { p_campaign: cid, p_users: [mara.id] })); ok(await gm.sb.from('dm_messages').insert({ thread_id: dm, campaign_id: cid, body: 'Private line' }));
  await at(g, 'home'); await g.click('#cdockbtn'); await g.click(`[data-dock="open:ch:${ch('general')}"]`); await say(mara, 'general', 'In the corner'); await text(g, 'In the corner').waitFor(); await g.screenshot({ path: `${SHOTS}/erase-dock.png` });
  await g.click('.cwin [data-dock^="erase:"]'); await g.waitForSelector('#ercount b'); await g.click('#erf .danger'); await text(g, 'In the corner').waitFor({ state: 'detached' });
  await at(g, 'messages/' + dm); await text(g, 'Private line').waitFor(); assert.equal(await g.locator('[data-del],[data-edit],#erase').count(), 0);
});
assert.deepEqual(errors, []);
await browser.close(); console.log('All good.');
