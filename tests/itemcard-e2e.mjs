// Browser check of the item card and its picture: added in the form, on the card and many at once; on a player's
// sheet once it is given and closed to them again when it is taken back; in Award rewards; in an adventure file.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node itemcard-e2e.mjs      (local stack and web server)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { writeZip } from '../campaigns/js/zipfile.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/itemcard-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), mara = await account('Mara'), finn = await account('Finn');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Card test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const [who, name] of [[mara, 'Mara Tideward'], [finn, 'Finn Gale']]) {
  ok(await who.sb.rpc('join_campaign', { p_code: inv.code })); const id = 'c' + run + name[0];
  ok(await who.sb.from('characters').insert({ owner: who.id, id, name, data: { id, name, people: 'Human', level: 3, abilities: { STR: 16, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 8 }, armor: 'none', resolve: 4, saves: ['STR', 'WIS'], disciplines: [], known: [] } }));
  ok(await who.sb.rpc('select_character', { p_campaign: cid, p_char: id }));
}
const item = async (name, data) => ok(await gm.sb.from('homebrew').insert({ campaign_id: cid, kind: 'item', name, data }).select().single());
const bell = await item('Ringer’s Blade', { category: 'Weapon', rarity: 'Rare', die: '1d8', dtype: 'slashing', bonus: 1, uses: 1, recharge: 'long', attune: true, value: '400 Crowns', text: 'A blade with a cracked bell for a guard.\nIt rings before danger comes.\nVery rare, later: It rings twice.', secret: 'The bell belongs to someone.' });
await item('Plain Rope', { category: 'Gear', text: 'Fifty feet of it.' }); await item('Salt Cup', { category: 'Relic', rarity: 'Common', text: 'A cup.\nIt never spills.' });
const rowOf = async name => ok(await gm.sb.from('homebrew').select('*').eq('campaign_id', cid).eq('name', name).single());
const opens = async (who, path) => !(await who.sb.storage.from('files').download(path)).error;

const browser = await chromium.launch();
const paint = async (color, w = 1200, h = 900) => { const p = await browser.newPage({ viewport: { width: w, height: h } }); await p.setContent(`<body style="margin:0;background:radial-gradient(${color},#111)">`); const b = await p.screenshot({ type: 'jpeg' }); await p.close(); return b; };
const red = await paint('red'), blue = await paint('blue', 700, 1400), gold = await paint('gold');
async function open(who, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`), [G, M] = await Promise.all([open(gm), open(mara, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })]);
const card = name => G.locator(`.hb [data-id]:has(h3:text-is("${name}"))`), shown = l => l.locator('.ic-torn > img').first().evaluate(i => new Promise(r => { i.scrollIntoView({ block: 'center' }); const f = () => i.complete && i.naturalWidth ? r([i.naturalWidth, i.naturalHeight]) : setTimeout(f, 60); f(); }));
let first;

await step('items stand by kind and from low rank to high, with a button for each kind', async () => {
  for (const [n, category, rarity] of [['Zed Oar', 'Weapon', 'Common'], ['Aft Pike', 'Weapon', 'Legendary'], ['Bow Hook', 'Weapon', 'Uncommon'], ['Net', 'Tool', 'Common'], ['Hat', 'Worn item', 'Common'], ['Broth', 'Consumable', 'Common']]) await item(n, { category, rarity, text: 'x' });
  await go(G, 'homebrew/item'); await card('Net').waitFor(); const jump = t => G.locator(`.hb-jump button:has-text("${t}")`);
  assert.deepEqual((await G.locator('.hb-jump button').allTextContents()).map(t => t.trim()), ['Weapons 4', 'Worn items 1', 'Consumables 1', 'Relics 1', 'Tools 1', 'Gear 1']);
  assert.deepEqual(await G.locator('.hb-shelf').first().locator('.ic-name').allInnerTexts(), ['Zed Oar', 'Bow Hook', 'Ringer’s Blade', 'Aft Pike']);
  await G.evaluate(() => document.fonts.ready); await jump('Tools').click(); await G.waitForFunction(() => document.querySelector('.hb-jump [aria-current]')?.textContent.startsWith('Tools'));
  const [bar, head] = await Promise.all(['.hb-jump', '.hb-shelf:nth-child(5) h2'].map(x => G.locator(x).boundingBox())); assert.ok(head.y >= bar.y + bar.height && head.y < bar.y + bar.height + 60, `the heading at ${head.y} is just under the buttons, ${bar.y} + ${bar.height}`);
  const rank = G.locator('.hb-rank').first(); await rank.locator('summary').click(); assert.ok(!await card('Zed Oar').isVisible()); await rank.locator('summary').click(); assert.ok(await card('Zed Oar').isVisible());
  await G.fill('#hbfind', 'bow hook'); assert.equal(await G.locator('.hb-shelf:visible').count(), 1); assert.ok(await jump('Tools').isDisabled()); await G.fill('#hbfind', 'zzz'); await G.waitForSelector('#hbnone:visible'); await G.fill('#hbfind', ''); assert.equal(await G.locator('.hb-shelf:visible').count(), 6);
});

await step('a picture dropped into the form is cut, made light and shown on the card', async () => {
  await go(G, 'homebrew/item'); await card('Ringer’s Blade').locator('[data-edit]').click(); await G.setInputFiles('#hbpf', { name: 'bell.jpg', mimeType: 'image/jpeg', buffer: red }); await G.waitForSelector('#hbpb img'); await G.click('#hbf button.primary');
  await card('Ringer’s Blade').locator('img[data-itempic]').waitFor(); assert.deepEqual(await shown(card('Ringer’s Blade')), [880, 704]);
  first = (await rowOf('Ringer’s Blade')).data; assert.match(first.pic, new RegExp(`^${cid}/gm/.+\\.webp$`)); assert.equal(first.secret, 'The bell belongs to someone.'); assert.equal(await card('Ringer’s Blade').locator('.ic-secret').count(), 1);
});
await step('a tall picture from the card’s own button', async () => {
  const [c] = await Promise.all([G.waitForEvent('filechooser'), card('Plain Rope').locator('[data-pic]').click()]); await c.setFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: blue });
  await card('Plain Rope').locator('img[data-itempic]').waitFor(); assert.deepEqual(await shown(card('Plain Rope')), [700, 560]); await G.screenshot({ path: `${SHOTS}/itemcard-gm.png`, fullPage: true });
});
await step('nobody else can open it until the item is theirs', async () => { assert.ok(await opens(gm, first.pic)); assert.ok(!await opens(mara, first.pic)); assert.ok(!await opens(finn, first.pic)); });
await step('given in Award rewards, which shows the card', async () => {
  await go(G, 'party'); await G.locator('button:has-text("Award")').first().click(); await G.waitForSelector('#rwf'); await G.locator('.check:has-text("Finn Gale") input').uncheck();
  await G.fill('#rwq', 'ringer'); const o = G.locator('#rwlist [role=option]:has-text("Ringer’s Blade")'); await o.locator('.ic-thumb[src]').waitFor(); await G.screenshot({ path: `${SHOTS}/itemcard-rewards-list.png` }); await o.click();
  await G.locator('#rwgot summary').click(); await shown(G.locator('#rwgot')); assert.equal(await G.locator('#rwgot .ic-secret').count(), 0); await G.screenshot({ path: `${SHOTS}/itemcard-rewards.png` }); await G.click('#rwf button.primary'); await G.waitForSelector('.toast:has-text("Rewards given")');
});
let F;
await step('the player is shown it once, then finds it on the sheet without the GM’s notes', async () => {
  await go(M, 'character'); F = M.frameLocator('iframe.sheetframe'); await F.locator('#dlg[open] .icard').waitFor(); await shown(F.locator('#dlg')); await M.waitForTimeout(500); await M.screenshot({ path: `${SHOTS}/itemcard-new.png` });
  await F.locator('#dlg button[value=see]').click(); const it = F.locator('.brew:has-text("Ringer’s Blade")').first(); await it.locator('.icard').waitFor(); await shown(it); await M.screenshot({ path: `${SHOTS}/itemcard-sheet.png` });
  assert.doesNotMatch(await it.textContent(), /belongs to someone/); assert.ok(await opens(mara, first.pic)); assert.ok(!await opens(finn, first.pic));
  await M.waitForTimeout(1800); await M.reload(); F = M.frameLocator('iframe.sheetframe'); const th = F.locator('.brew:has-text("Ringer’s Blade") .ic-thumb').first(); await th.waitFor(); await th.scrollIntoViewIfNeeded(); await F.locator('.ic-thumb[src]').first().waitFor(); await M.waitForTimeout(900); assert.equal(await F.locator('#dlg[open]').count(), 0);
});
await step('a sheet that names another picture opens nothing', async () => {
  const other = (await rowOf('Plain Rope')).data.pic, me = ok(await mara.sb.from('characters').select('id,data').single()); me.data.homebrew.push({ id: crypto.randomUUID(), kind: 'item', name: 'x', pic: other });
  await mara.sb.from('characters').update({ data: me.data }).eq('id', me.id); assert.ok(!await opens(mara, other));
});
await step('a changed picture replaces the old file, and reaches the sheet', async () => {
  await go(G, 'homebrew/item'); await card('Ringer’s Blade').locator('[data-edit]').click(); await G.setInputFiles('#hbpf', { name: 'b.jpg', mimeType: 'image/jpeg', buffer: gold }); await G.waitForSelector('#hbpb img[src^=blob]'); await G.click('#hbf button.primary'); await G.waitForSelector('#dlg', { state: 'hidden' }); await G.waitForTimeout(800);
  const now = (await rowOf('Ringer’s Blade')).data.pic; assert.notEqual(now, first.pic); assert.ok(!await opens(gm, first.pic)); assert.ok(await opens(mara, now)); first.pic = now;
});
await step('a copy shares the picture, and deleting the copy leaves it', async () => {
  await card('Ringer’s Blade').locator('[data-copy]').click(); await card('Ringer’s Blade (copy)').waitFor(); await card('Ringer’s Blade (copy)').locator('[data-del]').click(); await G.click('#dlg button[value=yes]'); await card('Ringer’s Blade (copy)').waitFor({ state: 'detached' }); assert.ok(await opens(gm, first.pic));
});
await step('many at once from a .zip, by name; ones with a picture stay unless ticked', async () => {
  const zip = Buffer.from(await (await writeZip([{ name: 'all/salt-cup.jpg', data: new Blob([gold]) }, { name: 'all/ringers-blade.jpg', data: new Blob([red]) }, { name: 'all/no-such-thing.jpg', data: new Blob([red]) }])).arrayBuffer());
  await G.click('#hbpics'); await G.setInputFiles('#hbmf', { name: 'p.zip', mimeType: 'application/zip', buffer: zip }); await G.waitForSelector('#hbms:has-text("2 of 3 pictures match an item")'); await G.waitForSelector('#hbms:has-text("1 without an item")');
  await G.screenshot({ path: `${SHOTS}/itemcard-many.png` }); await G.click('#hbm button.primary'); await G.waitForSelector('.toast:has-text("1 picture added")'); await shown(card('Salt Cup')); assert.equal((await rowOf('Ringer’s Blade')).data.pic, first.pic);
});
await step('taken back, the picture closes to the player', async () => { ok(await gm.sb.rpc('homebrew_give', { p_id: bell.id, p_users: [] })); assert.ok(!await opens(mara, first.pic)); });
await step('a picture can be removed, and its file goes too', async () => {
  await card('Salt Cup').locator('[data-edit]').click(); const p = (await rowOf('Salt Cup')).data.pic; await G.waitForSelector('#hbpb img'); await G.click('#hbpx'); await G.click('#hbf button.primary'); await card('Salt Cup').locator('[data-pic]').waitFor(); await G.waitForTimeout(500); assert.ok(!(await rowOf('Salt Cup')).data.pic); assert.ok(!await opens(gm, p));
});
await step('an adventure file carries items with their pictures', async () => {
  const pack = { format: 'adventure-pack-1', id: 'x', title: 'Box', parts: [], homebrew: [{ kind: 'item', name: 'Boxed Lamp', data: { category: 'Relic', rarity: 'Legendary', text: 'A lamp.\nIt burns.', pic: 'files/lamp.jpg' } }, { kind: 'item', name: 'Lost Lamp', data: { text: 'x', pic: `${cid}/gm/steal.webp` } }] };
  const zip = Buffer.from(await (await writeZip([{ name: 'adventure.json', data: JSON.stringify(pack) }, { name: 'files/lamp.jpg', data: new Blob([gold]) }])).arrayBuffer());
  await go(G, 'adventure/upload'); await G.setInputFiles('#apfile', { name: 'box.zip', mimeType: 'application/zip', buffer: zip }); await G.waitForSelector('#apadd'); await G.click('#apadd'); await G.waitForSelector('#apundo');
  assert.ok(await opens(gm, (await rowOf('Boxed Lamp')).data.pic)); assert.equal((await rowOf('Lost Lamp')).data.pic, undefined); await go(G, 'homebrew/item'); await shown(card('Boxed Lamp'));
});
let beast;
await step('a creature is a card of its own: numbers, scores, where it lives, how to befriend it', async () => {
  await go(G, 'homebrew/creature'); await G.click('#hbnew'); const f = { name: 'Tide Hound', ac: '13', hp: '32', cr: '1', speed: '0 ft., swim 50 ft.', type: 'Medium beast', s_STR: '16', tale: 'It howls between the waves.', home: 'Cold sandbars.', trust: 'Share a catch.', body: 'Pack Hunter. It has advantage near its pack.\nBite. +5 to hit. Hit: 2d6+3 piercing damage.', secret: 'It fears bells.' };
  for (const [k, v] of Object.entries(f)) await G.fill(`#hbf [name=${k}]`, v); await G.setInputFiles('#hbpf', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: blue }); await G.waitForSelector('#hbpb img'); await G.click('#hbf button.primary'); await card('Tide Hound').waitFor(); await shown(card('Tide Hound'));
  assert.match((await card('Tide Hound').textContent()).replace(/\s+/g, ' '), /Medium beast.*13armor class.*32hit points.*1challenge.*50feet, swimming.*STR16 \+3.*howls between.*Where it livesCold.*Pack Hunter\..*Making a friend of itShare.*Only you see this.*bells/); await G.screenshot({ path: `${SHOTS}/creature-gm.png`, fullPage: true });
  beast = ok(await gm.sb.from('monsters').select('*').eq('campaign_id', cid).eq('name', 'Tide Hound').single()); assert.match(beast.data.text, /Medium beast/); assert.ok(await opens(gm, beast.data.pic)); assert.ok(!await opens(mara, beast.data.pic));
});
await step('many creature pictures at once', async () => {
  ok(await gm.sb.from('monsters').insert({ campaign_id: cid, name: 'Old Rat', data: { ac: 11, hp: 4, cr: '0', text: 'Bite +2.' } })); await go(G, 'homebrew/item'); await go(G, 'homebrew/creature'); await card('Old Rat').waitFor(); await G.click('#hbpics'); await G.setInputFiles('#hbmf', { name: 'old-rat.jpg', mimeType: 'image/jpeg', buffer: gold }); await G.waitForSelector('#hbms:has-text("1 of 1 picture matches a creature")'); await G.click('#hbm button.primary'); await G.waitForSelector('.toast:has-text("1 picture added")'); await shown(card('Old Rat')); assert.match(await card('Old Rat').textContent(), /Bite \+2/);
});
await step('given to a player, its picture opens for them, and closes when it is taken back', async () => {
  const me = ok(await mara.sb.from('characters').select('id,data').single()); me.data.homebrew = []; ok(await mara.sb.from('characters').update({ data: me.data }).eq('id', me.id)); // (the made-up entry from above)
  ok(await gm.sb.rpc('homebrew_give', { p_id: beast.id, p_users: [mara.id] })); assert.ok(await opens(mara, beast.data.pic)); assert.ok(!await opens(finn, beast.data.pic));
  await M.reload(); F = M.frameLocator('iframe.sheetframe'); await F.locator('#dlg[open] .ic-beast').waitFor(); await shown(F.locator('#dlg')); await M.screenshot({ path: `${SHOTS}/creature-sheet.png` }); assert.doesNotMatch(await F.locator('#dlg').textContent(), /bells/); await F.locator('#dlg button[value=see]').click(); await F.locator('.brew:has-text("Tide Hound") .icard').waitFor();
  ok(await gm.sb.rpc('homebrew_give', { p_id: beast.id, p_users: [] })); assert.ok(!await opens(mara, beast.data.pic));
});
await step('an adventure file carries a creature with its picture', async () => {
  const pack = { format: 'adventure-pack-1', id: 'y', title: 'Box two', parts: [], creatures: [{ name: 'Boxed Crab', data: { type: 'Small beast', ac: 12, body: 'Pinch. +2 to hit.', pic: 'files/crab.jpg' } }, { name: 'Lost Crab', data: { type: 'Small beast', body: 'x', pic: `${cid}/gm/steal.webp` } }] };
  const zip = Buffer.from(await (await writeZip([{ name: 'adventure.json', data: JSON.stringify(pack) }, { name: 'files/crab.jpg', data: new Blob([gold]) }])).arrayBuffer());
  await go(G, 'adventure/upload'); if (await G.locator('#apfile').count() === 0) await G.reload(); await G.setInputFiles('#apfile', { name: 'box2.zip', mimeType: 'application/zip', buffer: zip }); await G.waitForSelector('#apadd'); await G.click('#apadd'); await G.waitForSelector('#apundo');
  const row = async n => ok(await gm.sb.from('monsters').select('data').eq('campaign_id', cid).eq('name', n).single()).data; assert.ok(await opens(gm, (await row('Boxed Crab')).pic)); assert.equal((await row('Lost Crab')).pic, undefined);
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good'); process.exit(0);
