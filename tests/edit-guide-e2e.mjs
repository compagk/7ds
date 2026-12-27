// Browser check of changing the adventure where it is read: every part of a scene, adding things to it, fights,
// the pages of the guided run, the order of the guide, undo, and two windows at once. Made-up adventure.
//   SB_KEY=<local key> ADMIN_SQL="psql -q <local db>" NODE_PATH=$(npm root -g) node edit-guide-e2e.mjs
// Needs the local stack and web server, and a database without the real books: it puts in small made-up ones.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { CREATURES, SHARD } from './cardmodel.test.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); assert.deepEqual(errors, []); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/edit-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `keeper-${run}@example.com`, gm = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: 'Keeper' } } })).user.id;
const cid = ok(await sb.rpc('create_campaign', { p_name: 'Edit test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const lit = t => `$x$${t}$x$`;
execSync(process.env.ADMIN_SQL, { input: `insert into public.library_docs (doc, title, audience) values ('gm-manual', 'Made-up manual', 'gm'), ('godshard-reference', 'Made-up reference', 'gm') on conflict do nothing;
  insert into public.library_sections (doc, id, ord, title, page, html) values ('gm-manual', 'e2e', 1, 'Encounter support', 12, ${lit(CREATURES)}), ('godshard-reference', 'e2e', 1, 'The Test Spoon / Soup', 30, ${lit(SHARD)}) on conflict (doc, id) do update set html = excluded.html, title = excluded.title;
  insert into public.library_access (user_id) values ('${gm}') on conflict do nothing;` });
ok(await sb.from('homebrew').insert({ campaign_id: cid, kind: 'item', name: 'Tin Cup', data: { category: 'Relic', rarity: 'Rare', text: 'A cup.', value: '5 Crowns' } }));
ok(await sb.from('monsters').insert({ campaign_id: cid, name: 'Dock Rat', data: { kind: 'monster', ac: 12, hp: 7, cr: '1/8', type: 'Small beast', body: 'Bite. +4', text: 'Small beast\n\nBite. +4', abilities: [] } }));
ok(await sb.from('codex').insert({ campaign_id: cid, kind: 'npc', name: 'Pip Marl', summary: 'Ferry by day.\n\nQuick · “Mind the gap.”\n\nGreen hat, wet boots. Ferryman; sells secrets.', audience: 'gm' }));
ok(await sb.from('handouts').insert({ campaign_id: cid, title: 'A torn letter', body: 'Come at midnight.', audience: 'gm' }));
const node = async (parent_id, sort, kind, title, content = {}) => ok(await sb.from('adventure_nodes').insert({ campaign_id: cid, parent_id, sort, kind, title, content }).select('id').single()).id;
const root = await node(null, 0, 'adventure', 'Test voyage'), act1 = await node(root, 0, 'chapter', 'Act one'), town = await node(act1, 0, 'location', 'The town'), sea = await node(act1, 1, 'location', 'The sea');
const RUN = { time: '20 minutes', goal: 'Get them aboard.', back: 'The bell rings.', steps: [{ title: 'Open on the pier', do: 'Ask around.', read: true }, { title: 'Thugs step out', do: 'They want the letter.', fight: 'Thugs' }], next: [{ label: 'On to the ship', page: 2 }] };
const one = await node(town, 0, 'scene', 'The pier', { page: 1, source: 'test', summary: 'Gulls.', readaloud: ['Salt wind.'], npcs: [{ name: 'Old Bess', tag: 'cook', text: 'Line one.\nLine two.' }], checks: [{ dc: null, skill: 'Luck', text: 'A coin.' }], html: '<p>Page text.</p><p>More.</p>', run: RUN,
  encounters: [{ name: 'Thugs', text: 'Half strength.', foes: [{ name: 'Thug', count: 3, ac: 12, hp: 20, cr: 1, text: 'Club +4', model: 'Thug model', size: { 5: { count: 4 }, 3: { hp: 15 } } }] }] });
const two = await node(town, 1, 'scene', 'The warehouse', { page: 2, source: 'test', summary: 'Crates and a cat.' });
const content = async (id = one) => ok(await sb.from('adventure_nodes').select('content').eq('id', id).single()).content;

const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }); await ctx.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
const tab = async () => { const p = await ctx.newPage(); pages.push(p); p.on('pageerror', e => errors.push(e.message)); return p; }, G = await tab();
await G.goto(BASE + '/campaigns/'); await G.fill('#authform input[name=email]', email); await G.fill('#authform input[name=password]', PASS); await G.click('#authform button[type=submit]'); await G.waitForSelector('.ctile');
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`), shut = (p = G) => p.waitForFunction(() => !document.querySelector('#dlg').open), saveIt = async (p = G) => { await p.click('#gef button.primary'); await shut(p); }, add = async k => { await G.click('#node [data-addmenu]'); await G.click(`.ge-menu [data-k=${k}]`); await G.waitForSelector('#gef'); };
const choose = async (find, name) => { await G.fill('.ge-q', find); await G.click(`.ge-found button:has(b:text-is("${name}"))`); };

await step('one part is changed, the page shows it at once, and Undo takes it back', async () => {
  await go(G, 'adventure/' + one); await G.click('[data-part=summary]'); await G.fill('#gef textarea', 'Gulls and gossip.'); await saveIt(); await G.waitForSelector('#node .prose:has-text("Gulls and gossip.")');
  await G.click('.toast button:has-text("Undo")'); await G.waitForSelector('#node .prose:text-is("Gulls.")'); assert.equal((await content()).summary, 'Gulls.');
});
await step('people: one changed, one added, line breaks stay', async () => {
  await G.click('[data-part=npcs]'); await G.fill('[name="tag:0"]', 'ship’s cook'); await G.click('#gemore'); await G.fill('[name="name:1"]', 'Tam'); await G.fill('[name="text:1"]', 'Knows the tide.'); await saveIt(); await G.waitForSelector('summary:has-text("Tam")');
  assert.deepEqual((await content()).npcs, [{ name: 'Old Bess', tag: 'ship’s cook', text: 'Line one.\nLine two.' }, { name: 'Tam', text: 'Knows the tide.', mine: true }]);
});
await step('➕ an item of the campaign and one typed in', async () => {
  await add('item'); await choose('tin', 'Tin Cup'); await G.fill('[name="note:0"]', 'Under the bed'); await G.fill('.ge-q', 'Wet rope'); await G.click('[data-own]'); await G.fill('[name="qty:1"]', '3'); await G.screenshot({ path: `${SHOTS}/edit-items.png` }); await saveIt();
  await G.waitForSelector('#node li:has-text("Tin Cup")'); assert.deepEqual((await content()).treasure, [{ qty: 1, item: 'Tin Cup', value: '5 Crowns', note: 'Under the bed', mine: true }, { qty: 3, item: 'Wet rope', mine: true }]); await G.waitForSelector('.cardstrip .ct:has-text("Tin Cup")', { state: 'attached' });
});
await step('➕ a Godshard from the reference, a creature, a person of the campaign; their cards open', async () => {
  await add('godshard'); await choose('spoon', 'The Test Spoon'); await G.fill('[name="note:0"]', 'Bess stirs with it'); await saveIt(); await G.waitForSelector('.ge-card:has-text("Bess stirs with it")');
  await add('creature'); await choose('dock', 'Dock Rat'); await saveIt(); await G.waitForSelector('.ge-card:has-text("Dock Rat")');
  await add('npc'); await choose('pip', 'Pip Marl'); assert.match(await G.inputValue('[name="text:0"]'), /sells secrets/); await saveIt(); await G.waitForSelector('#node summary:has-text("Pip Marl")');
  const c = (await content()).cards; assert.deepEqual(c.map(x => [x.group, x.name, !!x.id]), [['relic', 'The Test Spoon', false], ['creature', 'Dock Rat', true]]);
  await G.click('.ge-card:has-text("Dock Rat") button'); await G.waitForSelector('#carddlg[open] #cdcard:has-text("Dock Rat")'); await G.click('#carddlg [data-x]');
  await G.click('.ge-card:has-text("Test Spoon") button'); await G.waitForSelector('#carddlg[open] #cdcard:has-text("Test Spoon")'); await G.click('#carddlg [data-x]');
});
await step('➕ a new item is made on the way and lands in the scene', async () => {
  await add('item'); await G.fill('.ge-q', 'Glass Eel'); await G.click('#genew'); await G.waitForSelector('#hbf'); assert.equal(await G.inputValue('#hbf [name=name]'), 'Glass Eel'); await G.fill('#hbf [name=text]', 'It hums.'); await G.click('#hbf button.primary');
  await G.waitForSelector('#gegot:has-text("Glass Eel")'); await G.waitForSelector('.ge-q'); await saveIt(); await G.waitForSelector('#node li:has-text("Glass Eel")'); assert.equal(ok(await sb.from('homebrew').select('id').eq('campaign_id', cid).eq('name', 'Glass Eel')).length, 1);
});
await step('➕ a handout and a section of the DM’s own', async () => {
  await add('notes').catch(() => {}); await G.fill('[name="title:0"]', 'Weather'); await G.fill('[name="text:0"]', 'Rain by dusk.'); await saveIt(); await G.waitForSelector('#node h3:has-text("Weather")');
  await G.click('#node [data-addmenu]'); await G.click('.ge-menu [data-k=handout]'); await G.click('.ge-found button:has-text("A torn letter")'); await shut(); await G.waitForSelector('figcaption:has-text("A torn letter")');
  await G.click('figure:has-text("A torn letter") [data-reveal]'); await G.waitForSelector('.toast:has-text("revealed to the party")'); assert.equal(ok(await sb.from('handouts').select('id').eq('campaign_id', cid)).length, 1);
});
await step('a fight: a number changed counts for every party size, another creature joins, a new name reaches the guided run', async () => {
  await G.click('[data-editfight=Thugs]'); assert.equal(await G.inputValue('[name="count:0"]'), '3'); await G.fill('[name="count:0"]', '2'); await G.fill('#gef [name=name]', 'Thugs and rats'); await G.click('#gef summary:has-text("Add a creature")'); await choose('dock', 'Dock Rat'); await G.screenshot({ path: `${SHOTS}/edit-fight.png` }); await saveIt();
  await G.waitForSelector('#node summary:has-text("Thugs and rats")'); const c = await content(), [t, r] = c.encounters[0].foes; assert.deepEqual(t, { name: 'Thug', count: 2, ac: 12, hp: 20, cr: 1, text: 'Club +4', model: 'Thug model', size: { 3: { hp: 15 } } }); assert.deepEqual([r.name, r.count, r.ac, r.hp, r.cr], ['Dock Rat', 1, 12, 7, '1/8']); assert.equal(c.run.steps[1].fight, 'Thugs and rats');
});
await step('the book’s text can be changed, and only clean text is kept', async () => {
  await G.click('#booktext summary'); await G.click('[data-editbook]'); await G.click('.ge-book p'); await G.keyboard.press('End'); await G.keyboard.type(' Mine too.'); await saveIt(); await G.waitForFunction(() => document.querySelector('#booktext').textContent.includes('Mine too.')); assert.equal((await content()).html, '<p>Page text. Mine too.</p><p>More.</p>');
});
await step('“Edit it all” leaves what was not touched exactly as it was', async () => {
  const was = await content(); await G.click('#editn'); await G.fill('#ndf [name=objectives]', 'Find the letter.'); await G.click('#ndf button.primary'); await shut(); await G.waitForSelector('#node h3:has-text("Objectives")'); const now = await content(); delete was.objectives; delete now.objectives; for (const k of ['npcs', 'checks', 'treasure', 'encounters', 'cards', 'notes', 'run', 'readaloud']) assert.deepEqual(now[k], was[k], k);
});
await step('guided run: what was added stands there; a page is changed, added and deleted', async () => {
  await G.screenshot({ path: `${SHOTS}/edit-scene.png`, fullPage: true }); await go(G, 'guided'); await G.waitForSelector('.gr-mine li:has-text("Tin Cup")'); assert.equal(await G.locator('.gr-mine li:has-text("Test Spoon")').count(), 1); assert.equal(await G.locator('.gr-mine li:has-text("Old Bess")').count(), 0); await G.locator('.grun').screenshot({ path: `${SHOTS}/edit-guided.png` });
  await G.click('.gr-edit [data-editstep]'); await G.fill('#gef [name=do]', 'Ask everyone.'); await saveIt(); await G.waitForSelector('.gr-do:has-text("Ask everyone.")');
  await G.click('.gr-edit [data-addmenu]'); await G.click('.ge-menu [data-k=step]'); await G.fill('#gef [name=title]', 'A cat appears'); await G.selectOption('#gef [name=how]', 'own'); await G.fill('#gef [name=read]', 'Meow.'); await G.selectOption('#gehand', 'A torn letter'); await saveIt();
  await G.waitForSelector('.gr-step h3:text-is("A cat appears")'); await G.waitForSelector('.readaloud:has-text("Meow.")'); assert.deepEqual((await content()).run.steps.map(s => s.title), ['Open on the pier', 'A cat appears', 'Thugs step out']);
  await G.click('.gr-edit [data-editstep]'); await G.screenshot({ path: `${SHOTS}/edit-step.png` }); await G.click('#gedel'); await G.click('#dlg button[value=yes]'); await G.waitForFunction(() => document.querySelectorAll('.gr-steps li').length === 2);
  await G.click('[data-edithead]'); await G.fill('#gef [name=title]', 'The long pier'); await G.fill('#gef [name=goal]', 'Get them moving.'); await saveIt(); await G.waitForSelector('.grun h2:text-is("The long pier")'); assert.match(await G.textContent('.gr-goal'), /Get them moving/);
  await G.click('[data-step="1"]'); await G.waitForSelector('.gr-next'); await G.click('[data-part="run.next"]'); assert.equal(await G.inputValue('[name="id:0"]'), 'page'); await G.fill('[name="label:0"]', 'Aboard'); await saveIt(); await G.waitForSelector('.gr-ways button:has-text("Aboard")'); assert.deepEqual((await content()).run.next, [{ label: 'Aboard', page: 2 }]);
});
await step('a scene without pages of its own gets them when one is changed', async () => {
  await G.click('.gr-ways button:has-text("Aboard")'); await G.waitForSelector('.grun h2:text-is("The warehouse")'); await G.click('.gr-edit [data-editstep]'); await G.fill('#gef [name=do]', 'Count the crates.'); await saveIt(); await G.waitForSelector('.gr-do:has-text("Count the crates.")'); assert.equal((await content(two)).run.steps[0].do, 'Count the crates.');
});
await step('two windows: the other one follows, and an editor that is out of date overwrites nothing', async () => {
  const H = await tab(); await go(H, 'adventure/' + two); await H.waitForSelector('#node'); await go(G, 'adventure/' + two); await G.waitForSelector('[data-part=summary]');
  await H.click('[data-part=summary]'); await H.waitForSelector('#gef'); await G.click('[data-part=summary]'); await G.fill('#gef textarea', 'Crates and two cats.'); await saveIt(); await H.fill('#gef textarea', 'Lost.'); await H.click('#gef button.primary'); await H.waitForSelector('.toast.err:has-text("another window")'); assert.equal((await content(two)).summary, 'Crates and two cats.');
  await H.keyboard.press('Escape'); await H.waitForSelector('#node .prose:has-text("two cats")'); await H.close(); pages.pop();
});
await step('order: a scene after this one, moved up, and to another place', async () => {
  await go(G, 'adventure/' + one); await G.waitForSelector('#node h2:has-text("The long pier")'); await G.click('#addnext'); await G.fill('#ndf [name=title]', 'An alley'); await G.click('#ndf button.primary'); await G.waitForSelector('#node h2:has-text("An alley")');
  const row = async p => ok(await sb.from('adventure_nodes').select('title').eq('parent_id', p).order('sort')).map(x => x.title); assert.deepEqual(await row(town), ['The long pier', 'An alley', 'The warehouse']);
  await G.click('[data-move]'); await G.selectOption('#gef [name=at]', '0'); await saveIt(); await G.waitForFunction(() => [...document.querySelectorAll('.tree .k-scene')][0].textContent.includes('An alley')); assert.deepEqual(await row(town), ['An alley', 'The long pier', 'The warehouse']);
  await G.click('[data-move]'); await G.selectOption('#gef [name=up]', sea); await saveIt(); await G.waitForFunction(() => document.querySelector('.pagehead p').textContent.includes('The sea')); assert.deepEqual([await row(town), await row(sea)], [['The long pier', 'The warehouse'], ['An alley']]);
});
await step('the scene beside the map can be changed too, and the guide next to it follows', async () => {
  await go(G, 'table'); await G.waitForSelector('[data-tab=scene]'); if (!await G.locator('.vscene').count()) await G.click('[data-tab=scene]'); await G.waitForSelector('.vscene #scenepick'); await G.selectOption('.vscene #scenepick', two); await G.waitForSelector('.vscene h2:has-text("The warehouse")'); await G.click('.vscene [data-part=summary]'); await G.fill('#gef textarea', 'Empty now.'); await saveIt(); await G.waitForSelector('.vscene .prose:has-text("Empty now.")');
});
await step('on a phone nothing sticks out', async () => {
  const P = await tab(); await P.setViewportSize({ width: 390, height: 844 }); await go(P, 'adventure/' + one); await P.waitForSelector('.ge-card'); assert.ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await P.click('#node [data-addmenu]'); await P.click('.ge-menu [data-k=item]'); await P.waitForSelector('.ge-q'); assert.ok(await P.$eval('#dlg', d => d.scrollWidth <= d.clientWidth + 1)); await P.screenshot({ path: `${SHOTS}/edit-phone.png` });
});
await browser.close(); console.log('all good');
