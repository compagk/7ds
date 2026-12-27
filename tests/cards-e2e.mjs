// Browser check of the cards: the DM finds one, hands it to a player, it pops up there, is read and added to
// the sheet; the cards of a scene, random loot, Godshards, taking a card back; and what the server refuses.
//   SB_KEY=<local key> ADMIN_SQL="psql -q <local db>" NODE_PATH=$(npm root -g) node cards-e2e.mjs
// Needs the local stack and web server, and a database without the real books: it puts in small made-up ones.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { CREATURES, SHARD } from './cardmodel.test.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); assert.deepEqual(errors, []); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/cards-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), mara = await account('Mara'), finn = await account('Finn');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Card hand test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const [who, name, level] of [[mara, 'Mara Tideward', 3], [finn, 'Finn Gale', 2]]) {
  ok(await who.sb.rpc('join_campaign', { p_code: inv.code })); const id = 'c' + run + name[0]; who.char = id;
  ok(await who.sb.from('characters').insert({ owner: who.id, id, name, data: { id, name, people: 'Human', level, abilities: { STR: 16, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 8 }, armor: 'none', resolve: 4, saves: ['STR', 'WIS'], disciplines: [], known: [], gear: [] } }));
  ok(await who.sb.rpc('select_character', { p_campaign: cid, p_char: id }));
}
const sql = t => execSync(process.env.ADMIN_SQL, { input: t }), lit = t => `$x$${t}$x$`;
sql(`insert into public.library_docs (doc, title, audience) values ('gm-manual', 'Made-up manual', 'gm'), ('godshard-reference', 'Made-up reference', 'gm') on conflict do nothing;
  insert into public.library_sections (doc, id, ord, title, page, html) values ('gm-manual', 'e2e', 1, 'Encounter support', 12, ${lit(CREATURES)}), ('godshard-reference', 'e2e', 1, 'The Test Spoon / Soup', 30, ${lit(SHARD)}) on conflict (doc, id) do update set html = excluded.html, title = excluded.title;
  insert into public.library_access (user_id) values ('${gm.id}') on conflict do nothing;`);
const item = async (name, data, kind = 'item') => ok(await gm.sb.from('homebrew').insert({ campaign_id: cid, kind, name, data }).select().single());
await item('Tin Cup', { category: 'Relic', rarity: 'Rare', text: 'A cup.\nIt never spills.', secret: 'It is cursed.' }); await item('Bent Fork', { category: 'Tool', rarity: 'Common', text: 'Bent.' });
ok(await gm.sb.from('codex').insert({ campaign_id: cid, kind: 'npc', name: 'Pip Marl', summary: 'Ferry by day.\n\nQuick · “Mind the gap.”\n\nGreen hat, wet boots. Ferryman; sells secrets. Goal — Get rich.', audience: 'gm' }));
const node = ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, kind: 'scene', title: 'The Ferry', sort: 1, content: { summary: 'Pip Marl waits. The Test Spoon shines.', treasure: [{ item: 'Tin Cup', qty: 1 }], encounters: [{ name: 'Ditch', foes: [{ name: 'Mud Eel', ac: 13, hp: 38 }] }] } }).select().single());
const sheet = async who => ok(await who.sb.from('characters').select('data').eq('id', who.char).single()).data, hands = async who => ok(await who.sb.from('card_hands').select('*').order('created_at'));

const browser = await chromium.launch();
async function open(who, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`), [G, M] = await Promise.all([open(gm), open(mara, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })]);
const tile = name => G.locator(`:is(#cl,#lootl) .ct:has(b:text-is("${name}"))`), to = name => G.locator(`#cdto button:has-text("${name}")`), said = t => G.locator('#cdsay', { hasText: t }).waitFor(), shut = () => G.click('#carddlg [data-x]');
await go(M, 'home'); await M.waitForSelector('#ovcrew'); await M.waitForTimeout(1500); // (listening for changes)

let artPath = '';
await step('pictures for creatures out of a book: added by name, shown, and copied to the row when the card is given', async () => {
  await go(G, 'cards/creature'); await G.click('#cpics'); const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAICAIAAABPmPnhAAAAFElEQVR4nGP8z8DAwMDAxMDAgBcAAEEMAQ9/tNQ1AAAAAElFTkSuQmCC', 'base64');
  const shot = await G.evaluate(async () => { const c = document.createElement('canvas'); c.width = 500; c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#285'; x.fillRect(0, 0, 500, 400); return c.toDataURL('image/png').split(',')[1]; });
  await G.setInputFiles('#hbmf', [{ name: 'Mud Eel.png', mimeType: 'image/png', buffer: Buffer.from(shot, 'base64') }, { name: 'Nobody.png', mimeType: 'image/png', buffer: png }]);
  await G.locator('#hbms', { hasText: '1 of 2 pictures matches' }).waitFor(); await G.click('#hbm button.primary'); await G.locator('#cl .ct:has(b:text-is("Mud Eel")) img.ic-thumb').waitFor();
  const notes = async who => ok(await who.sb.from('gm_notes').select('body').eq('campaign_id', cid).eq('subject_id', 'cardart')); const path = JSON.parse((await notes(gm))[0].body)['creature|eel-mud']; assert.match(path, /\/gm\//); assert.deepEqual(await notes(mara), []);
  assert.equal(ok(await gm.sb.from('monsters').select('id').eq('campaign_id', cid)).length, 0); // (no row was made for it)
  assert.ok((await mara.sb.storage.from('files').createSignedUrl(path, 60)).error); artPath = path;
});
await step('creatures stand by sea and land and by challenge rating, and can be narrowed to one of them', async () => {
  for (const [name, data] of [['Hill Ox', { type: 'Large beast', speed: '40 ft.', cr: '2' }], ['Old Whale', { type: 'Huge beast', speed: 'swim 50 ft.' }], ['Odd Toad', { type: 'Tiny beast', speed: 'swim 5 ft.', cr: '2', realm: 'land' }]]) ok(await gm.sb.from('monsters').insert({ campaign_id: cid, name, data: { kind: 'monster', ...data } }));
  await go(G, 'cards/item'); await G.waitForSelector('#csrc'); await G.reload(); await go(G, 'cards/creature'); await tile('Hill Ox').waitFor();
  const seen = () => G.$$eval('#cl .cr-shelf', s => s.map(x => [x.dataset.realm, ...[...x.querySelectorAll('.hb-rank')].map(r => r.querySelector('h3').firstChild.data.trim() + ': ' + [...r.querySelectorAll('.ct b')].map(b => b.textContent).join(', '))]));
  assert.deepEqual(await seen(), [['sea', 'CR 1: Mud Eel', 'No challenge rating: Old Whale'], ['land', 'CR 2: Hill Ox, Odd Toad']]); await G.screenshot({ path: `${SHOTS}/cards-realms.png` });
  await G.selectOption('#crealm', 'land'); assert.deepEqual(await seen(), [['land', 'CR 2: Hill Ox, Odd Toad']]); await G.selectOption('#crealm', 'all'); await G.selectOption('#ccr', '1'); assert.deepEqual(await seen(), [['sea', 'CR 1: Mud Eel']]); await G.selectOption('#ccr', 'all');
  await G.click('.cr-shelf[data-realm=land] summary'); await G.fill('#cq', 'ox'); assert.ok(await tile('Hill Ox').isVisible()); await G.fill('#cq', ''); assert.equal(await G.locator('.cr-shelf[data-realm=land] .hb-rank').getAttribute('open'), null); await G.click('.cr-shelf[data-realm=land] summary');
  await tile('Odd Toad').click(); assert.equal(await G.getAttribute('#carddlg', 'aria-label'), 'Odd Toad'); await G.locator('#cdto button').first().waitFor(); await shut();
  ok(await gm.sb.from('monsters').delete().eq('campaign_id', cid).select()); await G.reload(); await G.waitForSelector('#cl');
});
await step('each kind has its tab, and a scene shows its own cards', async () => {
  await go(G, `adventure/${node.id}`); await G.locator('.cardstrip .ct').first().waitFor(); assert.deepEqual((await G.locator('.cardstrip .ct b').allInnerTexts()).sort(), ['Mud Eel', 'Pip Marl', 'The Test Spoon', 'Tin Cup']);
  await G.click('#nav a:has-text("Cards")'); await G.locator('#cl .ct').first().waitFor(); assert.equal(await G.locator('#cl .ct').count(), 4); await G.screenshot({ path: `${SHOTS}/cards-scene.png` });
  for (const [t, name] of [['Creatures', 'Mud Eel'], ['NPCs', 'Pip Marl'], ['Items', 'Tin Cup'], ['Unbound', ''], ['Godshards', 'The Test Spoon']]) { await G.click(`#cards .tabs a:has-text("${t}")`); await G.locator(`#cards .tabs a.on:has-text("${t}")`).waitFor(); await (name ? tile(name) : G.locator('#cl .ct').first()).waitFor(); }
  await G.click('#cards .tabs a:has-text("Unbound")'); await G.locator('#cards .tabs a.on:has-text("Unbound")').waitFor(); await G.waitForSelector('#ckind'); assert.equal(await G.locator('#cl .ct').count(), 144); await G.fill('#cq', 'blade mastery'); assert.equal(await G.locator('#cl .ct').count(), 12); await G.screenshot({ path: `${SHOTS}/cards-unbound.png` });
});
await step('one press hands a creature out of a book to a player, who reads it and adds it', async () => {
  await go(G, 'cards/creature'); await tile('Mud Eel').click(); await to('Mara').waitFor(); assert.match(await G.locator('#cdcard .ic-secret').innerText(), /bread/); await G.screenshot({ path: `${SHOTS}/cards-give.png` });
  await to('Mara').click(); await said('Mara Tideward has the card now.'); await M.waitForSelector('#handdlg[open]'); await M.waitForTimeout(500); await M.screenshot({ path: `${SHOTS}/cards-popup.png` });
  assert.equal(await M.locator('#handdlg .ic-name').innerText().then(t => t.toLowerCase()), 'mud eel'); assert.ok(!/bread/i.test(JSON.stringify(await hands(mara))), 'nothing of the GM’s notes is sent'); assert.equal((await hands(finn)).length, 0);
  await M.click('#hdadd'); await M.waitForSelector('#handdlg[open]', { state: 'detached' }).catch(() => {}); await M.waitForFunction(() => !document.querySelector('#handdlg')?.open);
  const s = await sheet(mara); assert.deepEqual(s.homebrew.map(b => [b.name, b.kind, b.ac]), [['Mud Eel', 'companion', 13]]); const pic = ok(await gm.sb.from('monsters').select('data').eq('campaign_id', cid).eq('name', 'Mud Eel').single()).data.pic; assert.ok(pic && pic !== artPath); assert.ok(ok(await mara.sb.storage.from('files').createSignedUrl(pic, 60)).signedUrl); await to('on their sheet').waitFor(); await shut();
  await G.locator('#cl .ct').first().waitFor(); assert.equal(ok(await gm.sb.from('monsters').select('id').eq('campaign_id', cid)).length, 1);
});
await step('a person goes out without numbers, with the words the DM chose, and only to read', async () => {
  await go(G, 'cards/npc'); await tile('Pip Marl').click(); await to('Everyone').waitFor(); await G.fill('#cdtext', 'A green hat.'); await G.uncheck('#cdadd'); await to('Everyone').click(); await said('Everyone has the card now.');
  await M.waitForSelector('#handdlg[open]'); assert.equal(await M.locator('#hdadd').count(), 0); assert.match(await M.locator('#handdlg').innerText(), /A green hat\./); await M.click('#hdlater'); const k = (await hands(finn))[0]; assert.ok(!/rich|secrets/i.test(JSON.stringify(k)));
  assert.match((await finn.sb.rpc('take_card', { p_id: k.id })).error.message, /only for reading/); await shut();
});
await step('an item: later, then from My cards, onto the sheet', async () => {
  await go(G, 'cards/item'); await G.fill('#cq', 'tin cup'); await tile('Tin Cup').click(); await to('Mara').click(); await said('has the card'); await M.waitForSelector('#hdadd'); await M.click('#hdlater'); await go(M, 'cards'); await M.locator('[data-add]').waitFor(); await M.screenshot({ path: `${SHOTS}/cards-mine.png` });
  await M.click('[data-add]'); await M.locator('[data-add]').waitFor({ state: 'detached' }); assert.ok((await sheet(mara)).homebrew.some(b => b.name === 'Tin Cup' && !b.secret)); await shut();
  await go(M, 'inventory'); const f = M.frameLocator('iframe.sheetframe'); await f.locator('text=Tin Cup').first().waitFor();
});
await step('a Godshard binds at level 3, once; a single technique goes alone', async () => {
  await go(G, 'cards/godshard'); await tile('The Test Spoon').click(); await to('Everyone').waitFor(); assert.match(await G.locator('#cdcard').innerText(), /Ladle Step/); await G.fill('#cdtext', 'A plain spoon.'); await G.screenshot({ path: `${SHOTS}/cards-shard.png` }); await to('Everyone').click(); await said('the card now');
  const k = (await hands(finn)).at(-1); assert.ok(!/kitchen|Boil/i.test(JSON.stringify(k))); assert.match((await finn.sb.rpc('take_card', { p_id: k.id })).error.message, /level 3/);
  await go(M, 'home'); await M.waitForSelector('#hdadd'); await M.click('#hdadd'); await M.waitForFunction(() => !document.querySelector('#handdlg')?.open); const g = (await sheet(mara)).godshard; assert.ok(g.bound && g.relic === 'The Test Spoon' && g.domain === 'Soup' && g.techs.length === 2);
  await G.click('.cd-side summary'); await G.click('[data-tech="2"]'); await G.locator('#cdcard .ic-name:text-is("Boil Over")').waitFor(); await to('Mara').click(); await said('has the card'); await M.waitForSelector('#hdadd'); await M.click('#hdadd'); await M.waitForFunction(() => !document.querySelector('#handdlg')?.open); assert.ok((await sheet(mara)).homebrew.some(b => b.name === 'Boil Over' && b.kind === 'godshard' && b.rank === 2)); await shut();
});
await step('random loot leaves out what they own, and is given card by card', async () => {
  await go(G, 'cards/loot'); await G.selectOption('#lootf [name=size]', 'hoard'); await G.click('#lootf button.primary'); await G.locator('#lootl .ct').first().waitFor(); assert.equal(await G.locator('#lootl .ct').count(), 4); assert.equal(await tile('Tin Cup').count(), 0); await G.screenshot({ path: `${SHOTS}/cards-loot.png` });
  const was = await G.locator('#lootl .ct b').allInnerTexts(); await G.click('[data-re="0"]'); await G.waitForFunction(t => document.querySelector('#lootl .ct b').textContent !== t, was[0]); assert.equal(await G.locator('#lootl .ct b').nth(1).innerText(), was[1]);
  await G.locator('#lootl .ct').first().click(); await to('Mara').waitFor(); const name = await G.locator('#cdcard .ic-name').textContent(); await to('Mara').click(); await said('has the card'); await shut(); await G.locator('#lootl .tag.ok').waitFor(); await M.waitForSelector('#hdadd'); await M.click('#hdadd'); await M.waitForFunction(() => !document.querySelector('#handdlg')?.open); const s = await sheet(mara); assert.ok(s.homebrew.some(b => b.name === name) || s.gear.some(x => x.item === name), name);
});
await step('taking one back takes it off the sheet', async () => {
  await go(G, 'cards/hands'); const row = G.locator('.chands li:has-text("Mud Eel")'); await row.locator('.tag.ok').waitFor(); await G.screenshot({ path: `${SHOTS}/cards-hands.png` }); await row.locator('[data-back]').click(); await row.waitFor({ state: 'detached' }); assert.ok(!(await sheet(mara)).homebrew.some(b => b.name === 'Mud Eel'));
});
await step('at the tabletop the same cards open in a window, and Find knows them', async () => {
  await go(G, 'table'); await G.click('#vcards'); await G.locator('#cardsdlg .ct').first().waitFor(); await G.click('#cardsdlg .tabs button:has-text("Creatures")'); await G.locator('#cardsdlg .ct:has-text("Mud Eel")').click(); await to('Mara').waitFor(); await G.screenshot({ path: `${SHOTS}/cards-table.png` }); await shut(); await G.click('#cardsdlg [data-x]');
  await go(G, 'home'); await G.waitForSelector('#ovcrew'); await G.keyboard.press('Control+k'); await G.fill('#findq', 'test spoon'); await G.locator('#findl a:has-text("The Test Spoon")').click(); await to('Mara').waitFor(); await shut();
});
await step('players cannot hand, take back or read what is not theirs', async () => {
  const [k] = await hands(finn), row = ok(await gm.sb.from('homebrew').select('id').eq('campaign_id', cid).eq('name', 'Bent Fork').single());
  assert.ok((await mara.sb.rpc('hand_card', { p_campaign: cid, p_users: [mara.id], p_kind: 'piece', p_ref: row.id })).error); assert.ok((await mara.sb.rpc('take_card', { p_id: k.id })).error); assert.ok((await finn.sb.rpc('take_back_card', { p_id: k.id })).error);
  assert.ok((await mara.sb.from('card_hands').insert({ campaign_id: cid, user_id: mara.id, kind: 'gear', name: 'Gold', card: {} })).error); assert.ok((await mara.sb.from('card_hands').update({ status: 'new' }).eq('user_id', mara.id)).error); assert.ok((await hands(mara)).every(x => x.user_id === mara.id));
  await mara.sb.rpc('see_card', { p_id: k.id }); assert.equal((await hands(finn))[0].status, k.status);
});
await browser.close(); sql(`delete from public.library_docs where title in ('Made-up manual', 'Made-up reference');`); console.log('cards: all steps passed'); process.exit(0);
