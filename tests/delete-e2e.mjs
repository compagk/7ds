// Browser check of deleting: characters in both builders and on the campaign's page, bringing them back, who may delete
// what, and a campaign deleted by its owner while the players keep their characters.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node delete-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', PASS = 'correct-horse-9';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], ok = r => { if (r.error) throw r.error; return r.data; };
const browser = await chromium.launch();
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n').slice(0, 2000)); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/del-fail-${i}.png` }).catch(() => {}); console.error(String(e.stack || e).slice(0, 1500)); await browser.close(); process.exit(1); } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, name, id: r.user.id }; };
async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 850 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.setDefaultTimeout(15000); pages.push(p); p.on('pageerror', e => errors.push(`[${who?.name || 'guest'}] ${e.message}`));
  if (who) { await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('#newc'); }
  return p;
}
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/del-${n}.png` });
const until = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Waited for: ' + what); };
const sailor = (who, id, name) => who.sb.from('characters').insert({ id: id + run, owner: who.id, name, data: { id: id + run, setup: true, name, people: 'Human', level: 3, abilities: { STR: 14, DEX: 14, CON: 14, INT: 10, WIS: 10, CHA: 10 } } }).then(ok);
const names = async who => ok(await who.sb.from('characters').select('name').eq('owner', who.id)).map(r => r.name).sort().join();
const gm = await account('Rowan'), pl = await account('Iris');
for (const [i, n] of ['Anna', 'Bram', 'Cora', 'Dov'].entries()) await sailor(pl, 'p' + i, n);
await sailor(gm, 'g', 'Gull');
const settings = { starting_level: 3, max_level: 20, allow_import: true, godshards: true };
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Harbor  nights', p_description: '', p_settings: settings })), inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await pl.sb.rpc('join_campaign', { p_code: inv.code })); ok(await pl.sb.rpc('select_character', { p_campaign: cid, p_char: 'p0' + run }));
const G = await open(gm), P = await open(pl), card = (p, n) => p.locator(`.charbox:has-text("${n}")`);

await step('a GM’s builder lists only the GM’s own sailors, and nobody can delete another person’s', async () => {
  assert.equal(ok(await gm.sb.from('characters').select('id')).length, 2); // the GM may read the one in the campaign
  await G.goto(BASE + '/builder/'); await until(async () => /Saved/.test(await G.textContent('#bacct')), 'the sheet to load'); await G.click('#bhome'); assert.deepEqual(await G.locator('.rcard[data-open] b').allTextContents(), ['Gull']);
  assert.equal(ok(await gm.sb.from('characters').delete().eq('id', 'p0' + run).select('id')).length, 0); assert.equal(await names(pl), 'Anna,Bram,Cora,Dov');
});
await step('the Characters page deletes after asking, and Esc or Cancel keeps the character', async () => {
  await P.goto(BASE + '/characters/'); await card(P, 'Anna').waitFor(); await shot(P, '1-list'); await card(P, 'Anna').locator('[data-del]').click(); await P.waitForSelector('#dlg[open]'); assert.match(await P.textContent('#dlg'), /leaves Harbor\s+nights/); await shot(P, '2-ask'); await P.click('#dlg [value=no]');
  await card(P, 'Bram').locator('[data-del]').click(); await P.waitForSelector('#dlg[open]'); await P.click('#dlg [value=yes]'); await card(P, 'Bram').waitFor({ state: 'detached' }); assert.equal(await names(pl), 'Anna,Cora,Dov');
  await card(P, 'Cora').locator('[data-del]').click(); await P.waitForSelector('#dlg[open]'); await P.keyboard.press('Escape'); await P.waitForTimeout(500); assert.equal(await names(pl), 'Anna,Cora,Dov');
});
await step('a deleted character can be brought back', async () => {
  await P.click('#gone summary'); await shot(P, '3-gone'); await P.click('#gone li:has-text("Bram") [data-back]'); await card(P, 'Bram').waitFor(); assert.equal(await names(pl), 'Anna,Bram,Cora,Dov'); assert.equal(await P.locator('#gone').count(), 0);
});
await step('the 7 Deadly Seas builder deletes from its list, also when the connection is away', async () => {
  await P.goto(BASE + '/builder/'); await until(async () => /Saved/.test(await P.textContent('#bacct')), 'the sheet to load'); await P.click('#bhome'); assert.equal(await P.locator('.rcard[data-open]').count(), 4); await shot(P, '4-sailors');
  await P.click('.rbox:has-text("Cora") .rdel'); await P.waitForSelector('#dlg[open]'); await P.click('#dlg [value=yes]'); await until(async () => await names(pl) === 'Anna,Bram,Dov', 'Cora to leave the account');
  await P.context().setOffline(true); await P.click('.rbox:has-text("Dov") .rdel'); await P.waitForSelector('#dlg[open]'); await P.click('#dlg [value=yes]'); await until(async () => /Offline/.test(await P.textContent('#bacct')), 'offline');
  await P.context().setOffline(false); await until(async () => await names(pl) === 'Anna,Bram', 'Dov to leave the account'); await P.reload(); await until(async () => /Saved/.test(await P.textContent('#bacct')), 'the sheet to load'); await P.click('#bhome'); assert.equal(await P.locator('.rcard[data-open]').count(), 2);
});
await step('a sheet still open elsewhere does not bring a deleted character back', async () => {
  await P.click('.rcard:has-text("Bram")'); ok(await pl.sb.from('characters').delete().eq('owner', pl.id).eq('id', 'p1' + run)); await P.evaluate(() => { location.hash = 'story'; }); await P.fill('[data-k="story.leaving"]', 'still here'); await P.waitForTimeout(3000); assert.equal(await names(pl), 'Anna');
  assert.ok(!/Bram/.test(await P.textContent('#picker')));
  await P.goto(BASE + '/characters/#/new/fate'); await P.waitForSelector('.builder'); const id = P.url().match(/build\/([^/?]+)/)[1]; await P.waitForTimeout(1200); ok(await pl.sb.from('characters').delete().eq('owner', pl.id).eq('id', id));
  await P.goto(P.url().replace(/#.*/, '') + `#/build/${id}/details`); await P.fill('#cname', 'Ghost').catch(() => {}); await P.waitForTimeout(1500); assert.equal(await names(pl), 'Anna');
});
await step('deleting the character a player has in a campaign frees their place there', async () => {
  await sailor(pl, 'p5', 'Edda'); await P.goto(BASE + '/characters/#/'); await P.reload(); await card(P, 'Anna').locator('[data-del]').click(); await P.waitForSelector('#dlg[open]'); await P.click('#dlg [value=yes]'); await card(P, 'Anna').waitFor({ state: 'detached' });
  await P.goto(`${BASE}/campaigns/#/c/${cid}/character`); await P.waitForSelector('[data-pick]'); await shot(P, '5-choose'); await sailor(pl, 'p6', 'Finn'); await P.click('[data-delchar]'); await P.waitForSelector('#dlg[open]'); await P.click('#dlg [value=yes]'); await P.waitForSelector('.card:has-text("Finn")'); assert.equal(await names(pl), 'Finn');
  ok(await pl.sb.rpc('select_character', { p_campaign: cid, p_char: 'p6' + run }));
});
await step('only the owner sees a way to delete the campaign, and the database refuses others', async () => {
  await P.goto(BASE + '/campaigns/#/'); await P.waitForSelector('.ctile'); assert.equal(await P.locator('[data-delcamp]').count(), 0); assert.equal(ok(await pl.sb.from('campaigns').delete().eq('id', cid).select('id')).length, 0);
  ok(await gm.sb.rpc('set_member', { p_campaign: cid, p_user: pl.id, p_action: 'make_gm' }).then(r => r.error ? { data: 0 } : r)); assert.equal(ok(await pl.sb.from('campaigns').delete().eq('id', cid).select('id')).length, 0);
});
await step('the owner has to type the name; the players keep their characters', async () => {
  const other = ok(await gm.sb.rpc('create_campaign', { p_name: 'Quiet cove', p_description: '', p_settings: settings }));
  await G.goto(BASE + '/campaigns/#/'); await G.waitForSelector('.ctile'); await shot(G, '6-campaigns'); await G.click(`[data-delcamp="${cid}"]`); await G.waitForSelector('#df'); assert.ok(await G.isDisabled('#dyes')); await G.fill('#df [name=n]', 'Quiet cove'); assert.ok(await G.isDisabled('#dyes'));
  const [file] = await Promise.all([G.waitForEvent('download'), G.click('#dbk')]); assert.match(file.suggestedFilename(), /^Harbor-nights.*json$/);
  await G.fill('#df [name=n]', 'Harbor nights'); await shot(G, '7-name'); await G.click('#dyes'); await G.waitForSelector(`[data-delcamp="${cid}"]`, { state: 'detached' }); assert.deepEqual(ok(await gm.sb.from('campaigns').select('id')).map(c => c.id), [other]); assert.equal(await names(pl), 'Finn');
  await G.goto(`${BASE}/campaigns/#/c/${other}/settings`); await G.click('#del'); await G.fill('#df [name=n]', 'Quiet cove'); await G.click('#dyes'); await G.waitForSelector('#newc'); assert.equal(ok(await gm.sb.from('campaigns').select('id')).length, 0);
});
await step('a guest’s character goes from the device', async () => {
  const p = await open(null); await p.goto(BASE + '/characters/#/new/fate'); await p.waitForSelector('.builder'); await p.waitForTimeout(1000); await p.goto(BASE + '/characters/#/'); await p.click('[data-del]'); await p.waitForSelector('#dlg[open]'); assert.match(await p.textContent('#dlg'), /can’t be undone/); await p.click('#dlg [value=yes]'); await p.waitForSelector('.charbox', { state: 'detached' });
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good');
