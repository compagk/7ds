// Browser check of the GM screen: its own window, adding, removing, moving and resizing cards, pages,
// notes and pictures of the DM's own, and following the table. Needs the local stack and web server only;
// it adds a small book of its own to the library with psql.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node screen-e2e.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
const DB = process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', pages = [];
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/screen-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

execFileSync('psql', [DB, '-qc', `insert into public.library_docs (doc, title, audience, sort) values ('test-book', 'Test Book', 'player', 99) on conflict (doc) do nothing;
  insert into public.library_sections (doc, id, ord, title, page, pages, html, body) values
  ('test-book', 'knots', 0, 'Knots', 4, '{4}', '<section class="pg" data-page="4"><h2>Knots</h2><p>All about zanzibar knots.</p><h4>Bowline</h4><p>The rabbit and the hole. See <a class="xref" data-page="5">page 5</a>.</p><h4>Sheet bend</h4><p>Two ropes.</p></section>', 'All about zanzibar knots. Bowline Sheet bend'),
  ('test-book', 'tides', 1, 'Tides', 5, '{5}', '<section class="pg" data-page="5"><p>High and low.</p></section>', 'High and low.') on conflict do nothing;
  insert into public.library_docs (doc, title, audience, sort) values ('adventure-book', 'Adventure Book', 'gm', 98) on conflict (doc) do nothing;
  insert into public.library_sections (doc, id, ord, title, page, pages, html, body) values
  ('adventure-book', 't-reef', 9001, 'Reef', 901, '{901}', '<h2>Reef</h2><h4>Read on arrival</h4><p class="note"><i>Coral, everywhere.</i></p>', ''),
  ('adventure-book', 't-shoal', 9002, 'Shoal', 903, '{903}', '<h2>Shoal</h2><h4>Read the chart</h4><p>Nothing to say.</p>', ''),
  ('adventure-book', 't-lagoon', 9003, 'Lagoon', 902, '{902}', '<h2>Lagoon</h2><blockquote class="readaloud">The lagoon glows.</blockquote><p>Wait.</p><blockquote class="readaloud">Something hums.</blockquote>', '') on conflict do nothing;`]);
const gm = await account('Keeper'), mara = await account('Mara');
execFileSync('psql', [DB, '-qc', `insert into public.library_access (user_id) values ('${gm.id}') on conflict do nothing`]); // (this DM may use the books)
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Screen test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const sheet = { id: 'c1', name: 'Mara Quill', people: 'Human', level: 3, abilities: { STR: 10, DEX: 16, CON: 14, INT: 10, WIS: 12, CHA: 8 }, saves: ['DEX'], skills: { Perception: 1, Insight: 1 }, armor: 'leather', hp: 20, temp: 0, resolve: 2, conditions: [], disciplines: [{ name: 'Blade Mastery', ability: 'DEX', rank: 1, known: ['Edge Inspection'] }], weapons: [{ name: 'Dagger', ability: 'DEX', die: '1d4', type: 'piercing', bonus: 0 }], gear: [], coins: {} };
ok(await mara.sb.from('characters').upsert({ owner: mara.id, id: 'c1', name: sheet.name, data: sheet }));
ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: 'c1' }));
const npc = ok(await gm.sb.from('codex').insert({ campaign_id: cid, kind: 'npc', name: 'Old Pike', summary: 'Mends nets.' }).select().single());
ok(await gm.sb.from('monsters').insert({ campaign_id: cid, name: 'Dock rat', data: { ac: 11, hp: 4, cr: '0', text: 'Bite +2.' } }));
const node = async (kind, title, parent_id, content = {}) => ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, kind, title, parent_id, sort: 0, content }).select().single());
const adv = await node('adventure', 'Trial', null), s1 = await node('scene', 'The quay', adv.id, { summary: 'Fog on the water.', readaloud: ['Fog rolls over the quay and swallows the lamps.', 'A bell rings twice.'], encounters: [{ name: 'Brawl', foes: [{ name: 'Bruiser', ac: 12, hp: 20, text: 'Fists +4.' }] }] }), s2 = await node('scene', 'The hold', adv.id, { summary: 'Dark below.' }), s3 = await node('scene', 'The bilge', adv.id, { summary: 'Wet.', html: '<h2>The bilge</h2><h4>Read aloud</h4><p class="note"><i>Water laps at your boots.</i></p><h4>What changes</h4><p>Tell them <i>nothing</i>.</p><p><i>Not this either.</i></p>' });
ok(await gm.sb.from('campaigns').update({ current_node: s1.id }).eq('id', cid));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const watch = (p, who) => { pages.push(p); p.on('pageerror', e => errors.push(`[${who}] ${e.message}`)); return p; };
async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = watch(await c.newPage(), who.email);
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const layout = async () => { const r = ok(await gm.sb.from('gm_notes').select('body').eq('campaign_id', cid).eq('subject_type', 'member')); assert.ok(r.length <= 1, 'one saved layout'); return r[0] ? JSON.parse(r[0].body) : null; };
const until = async (what, f) => { for (let i = 0; i < 40; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Never happened: ' + what); };
const names = p => p.$$eval('.gs-card', els => els.map(e => [e, e.getBoundingClientRect()]).sort(([, a], [, b]) => a.top - b.top || a.left - b.left).map(([e]) => e).map(e => e.querySelector('.gs-t').textContent));
const card = (p, title) => p.locator('.gs-card', { has: p.locator('.gs-t', { hasText: title }) });
const G = await open(gm), M = await open(mara); let W;

await step('the GM screen opens from the table in its own window, and only once', async () => {
  await go(G, 'table'); await G.waitForSelector('#vscreen');
  [W] = await Promise.all([G.waitForEvent('popup'), G.click('#vscreen')]); watch(W, 'screen'); await W.setViewportSize({ width: 1840, height: 1300 });
  await W.waitForSelector('.gs-card.k-party .gs-pc'); await W.waitForSelector('.gs-card.k-scene .gs-scene');
  assert.equal(await W.locator('#bar').isVisible(), false); assert.equal(await W.locator('#cdock').count(), 0);
  await W.evaluate(() => { window.stillHere = 1; }); const n = G.context().pages().length;
  await G.click('#vscreen'); await G.waitForTimeout(800); assert.equal(G.context().pages().length, n); assert.equal(await W.evaluate(() => window.stillHere), 1);
});
await step('players have no GM screen', async () => {
  await go(M, 'home'); await M.waitForSelector('.banner h1'); assert.equal(await M.locator('#nav a[href$="/screen"]').count(), 0);
  await go(M, 'screen'); await M.waitForSelector('text=That page is for the Dungeon Master'); await go(M, 'home');
});
await step('cards are added from the drawer: campaign entries, creatures, one part of a book page', async () => {
  await W.click('[data-add]'); await W.waitForSelector('.gs-items');
  await W.fill('.gs-drawer input[type=search]', 'pike'); await W.click('[aria-label="Add Old Pike"]'); await card(W, 'Old Pike').locator('text=Mends nets.').waitFor();
  await W.fill('.gs-drawer input[type=search]', 'dock rat'); await W.click('[aria-label="Add Dock rat"]'); await card(W, 'Dock rat').locator('text=Bite +2.').waitFor();
  await W.fill('.gs-drawer input[type=search]', 'bruiser'); await W.click('[aria-label="Add Bruiser"]'); await card(W, 'Bruiser').locator('text=Fists +4.').waitFor();
  await W.fill('.gs-drawer input[type=search]', 'zanzibar'); await W.click('.gs-item:has-text("Knots")'); await W.waitForSelector('#dlg .gs-hit');
  await W.click('#dlg [data-part="Bowline"]'); await W.keyboard.press('Escape');
  await card(W, 'Bowline').locator('text=The rabbit').waitFor(); assert.doesNotMatch(await card(W, 'Bowline').textContent(), /Two ropes|zanzibar/);
  await card(W, 'Bowline').locator('a.xref').click(); await W.waitForSelector('#dlg:has-text("High and low.")'); await W.keyboard.press('Escape');
  assert.match(W.url(), /\/screen$/);
  await until('saved', async () => (await layout())?.pages[0].cards.some(c => c.part === 'Bowline'));
});
await step('party and character cards show the sheet\'s numbers, and follow damage given at the table', async () => {
  await W.waitForSelector('.k-party:has-text("AC 14"):has-text("20/28"):has-text("Perception 13")');
  await W.fill('.gs-drawer input[type=search]', 'quill'); await W.click('[aria-label="Add Mara Quill"]'); await card(W, 'Mara Quill').locator('text=Dagger +5, 1d4+3 piercing').waitFor();
  ok(await gm.sb.rpc('gm_update_character', { p_campaign: cid, p_user: mara.id, p_patch: { hp: 9 }, p_reason: '' }));
  await W.waitForSelector('.k-party:has-text("9/28")'); await W.waitForSelector('.k-char:has-text("9/28")'); await card(W, 'Mara Quill').locator('.gs-x').click();
});
await step('a card is removed, and Undo brings it back to the same place', async () => {
  const before = await names(W); await card(W, 'Dock rat').locator('.gs-x').click(); assert.ok(!(await names(W)).includes('Dock rat'));
  await W.locator('[data-undo]').last().click(); await card(W, 'Dock rat').locator('text=Bite +2.').waitFor(); assert.deepEqual(await names(W), before);
  await W.click('[data-close]');
});
// Drags a card by its title to a point given as fractions of another card (or to a point on the page).
const drag = async (title, to, fx, fy, shot) => {
  const from = await card(W, title).locator('.gs-head h3').boundingBox(), r = Array.isArray(to) ? null : await card(W, to).boundingBox();
  await W.mouse.move(from.x + 40, from.y + 8); await W.mouse.down(); await W.mouse.move(from.x + 52, from.y + 20);
  await W.mouse.move(...(r ? [r.x + r.width * fx, r.y + r.height * fy] : to), { steps: 6 });
  const ghost = await W.locator('.gs-ghost').boundingBox(); if (shot) await W.screenshot({ path: `${SHOTS}/${shot}.png` });
  await W.mouse.up(); assert.equal(await W.locator('.gs-ghost').count(), 0); return ghost;
};
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 3, `${what}: ${a} and ${b}`);
const at = title => card(W, title).boundingBox();
const top = () => W.locator('.gs-scroll').evaluate(e => { e.scrollTop = 0; });
await step('a card links to the right, left, bottom and top of another, where the outline showed it', async () => {
  await W.click('[data-newpage]'); await W.fill('#gspf input', 'Links'); await W.click('#gspf .primary'); await W.waitForSelector('.gs-pages .on:has-text("Links")');
  await W.fill('.gs-drawer input[type=search]', 'pike'); await W.click('[aria-label="Add Old Pike"]'); await W.fill('.gs-drawer input[type=search]', 'dock rat'); await W.click('[aria-label="Add Dock rat"]');
  await W.fill('.gs-drawer input[type=search]', 'bruiser'); await W.click('[aria-label="Add Bruiser"]'); await card(W, 'Bruiser').locator('text=Fists +4.').waitFor(); await W.click('[data-close]'); await W.waitForTimeout(200);
  const g = await drag('Bruiser', 'Old Pike', .5, .95, 'screen-link-bottom'); let p = await at('Old Pike'), b = await at('Bruiser');
  near(b.x, p.x, 'below'); near(b.y, p.y + p.height + 8, 'below'); near(b.width, p.width, 'width'); near(g.x, b.x, 'outline'); near(g.y, b.y, 'outline');
  await drag('Bruiser', 'Old Pike', .5, .04); p = await at('Old Pike'); b = await at('Bruiser'); near(p.y, b.y + b.height + 8, 'above'); near(b.x, p.x, 'above');
  await drag('Bruiser', 'Old Pike', .97, .5, 'screen-link-right'); p = await at('Old Pike'); b = await at('Bruiser'); near(b.x, p.x + p.width + 8, 'right'); near(b.y, p.y, 'right');
  await drag('Bruiser', 'Old Pike', .03, .5); p = await at('Old Pike'); b = await at('Bruiser'); near(p.x, b.x + b.width + 8, 'left'); near(b.y, p.y, 'left');
  await until('saved', async () => { const c = (await layout()).pages.find(x => x.name === 'Links').cards; return c.find(x => x.t === 'Bruiser').l?.join() === c.find(x => x.t === 'Old Pike').id + ',l'; });
  await W.reload(); await card(W, 'Bruiser').locator('text=Fists +4.').waitFor(); await W.waitForTimeout(300); const b2 = await at('Bruiser'); near(b2.x, b.x, 'after a reload'); near(b2.width, b.width, 'after a reload');
});
await step('linked cards move together, follow growth, close up when one goes, and can be unlinked', async () => {
  await drag('Bruiser', 'Old Pike', .5, .95);
  await drag('Old Pike', [1500, 700]); let p = await at('Old Pike'), b = await at('Bruiser'); assert.ok(p.x > 900 && p.y > 400, 'placed on its own'); near(b.x, p.x, 'came along'); near(b.y, p.y + p.height + 8, 'came along');
  await W.mouse.move(p.x + p.width - 6, p.y + p.height - 6); await W.mouse.down(); await W.mouse.move(p.x + p.width - 6, p.y + p.height + 100, { steps: 5 }); await W.mouse.up();
  const q = await at('Old Pike'); assert.ok(q.height > p.height + 70, 'taller'); near((await at('Bruiser')).y, q.y + q.height + 8, 'pushed down');
  await card(W, 'Old Pike').locator('.gs-x').click(); near((await at('Bruiser')).y, q.y, 'took over the place');
  await W.locator('[data-undo]').last().click(); await card(W, 'Old Pike').locator('text=Mends nets.').waitFor(); await W.waitForTimeout(200); near((await at('Bruiser')).y, q.y + q.height + 8, 'back');
  assert.equal(await card(W, 'Old Pike').locator('.gs-link').isVisible(), false); await card(W, 'Bruiser').locator('.gs-link').click(); assert.equal(await card(W, 'Bruiser').locator('.gs-link').isVisible(), false);
  await drag('Old Pike', [1000, 300]); assert.ok((await at('Bruiser')).x > (await at('Old Pike')).x + 100, 'stayed behind');
  await W.click('.gs-pages .on'); await W.click('#gspdel'); await W.click('dialog[open] button:has-text("Delete page") >> nth=-1'); await W.waitForSelector('.gs-pages .on:has-text("Main")'); await card(W, 'Bowline').waitFor();
});
await step('cards are resized, and stay that way after a reload', async () => {
  await drag('Old Pike', 'Party', .5, .02); await top(); assert.equal((await names(W))[0], 'Old Pike');
  const box = await at('Old Pike'); await W.mouse.move(box.x + box.width - 6, box.y + box.height - 6); await W.mouse.down(); await W.mouse.move(box.x + box.width * 1.9, box.y + box.height + 120, { steps: 6 }); await W.mouse.up();
  const now = await at('Old Pike'); assert.ok(now.width > box.width * 1.8 && now.height > box.height + 70, 'larger');
  await until('saved', async () => (await layout()).pages[0].cards.some(c => c.ref === npc.id && c.c > 20 && c.h));
  await W.reload(); await card(W, 'Old Pike').locator('text=Mends nets.').waitFor(); await W.waitForSelector('.gs-card.k-party .gs-pc'); await W.waitForTimeout(300);
  const again = await at('Old Pike'); near(again.width, now.width, 'width'); near(again.height, now.height, 'height');
});
await step('the arrow keys move and resize a card too', async () => {
  const was = await at('Old Pike'); await card(W, 'Old Pike').locator('.gs-grip').focus(); await W.keyboard.press('ArrowDown'); assert.ok((await at('Old Pike')).y > was.y, 'traded places');
  const c = async () => (await layout()).pages[0].cards.find(x => x.ref === npc.id).c; await until('saved', async () => !!await c()); const w = (await at('Old Pike')).width;
  await card(W, 'Old Pike').locator('.gs-size').focus(); await W.keyboard.press('ArrowLeft'); assert.ok((await at('Old Pike')).width < w, 'narrower'); assert.ok(await c());
});
await step('a layout saved before cards had places opens with every card, none on top of another', async () => {
  const D = watch(await open(mara), 'old layout'), sbx = ok(await mara.sb.rpc('create_campaign', { p_name: 'Old layout', p_description: '', p_settings: {} }));
  const old = { pages: [{ id: 'p', name: 'Main', cards: [{ id: 'a', k: 'party' }, { id: 'b', k: 'conditions', w: 2 }, { id: 'c', k: 'fight', h: 9 }, { id: 'd', k: 'scene' }] }], at: 'p' };
  ok(await mara.sb.from('gm_notes').insert({ campaign_id: sbx, subject_type: 'member', subject_id: 'screen:' + mara.id, title: 'GM screen', body: JSON.stringify(old) }));
  await D.goto(`${BASE}/campaigns/#/c/${sbx}/screen`); await D.waitForSelector('.k-conditions dl'); await D.waitForTimeout(300);
  const clash = () => D.$$eval('.gs-card', els => { const r = els.map(e => e.getBoundingClientRect()); return r.length !== 4 || r.some((a, i) => r.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); });
  assert.equal(await clash(), false); const w = await D.$$eval('.k-party,.k-conditions', e => e.map(x => x.offsetWidth)); assert.ok(Math.abs(w[1] - 2 * w[0] - 8) < 4, 'twice as wide');
  await D.setViewportSize({ width: 390, height: 800 }); await D.waitForTimeout(300); assert.equal(await clash(), false); assert.ok(await D.$$eval('.gs-card', e => e.every(x => x.offsetWidth > 330)), 'one below the other on a phone');
  await D.context().close();
});
await step('pages: a new one, a card dragged onto its tab, renaming and deleting', async () => {
  await W.click('[data-newpage]'); await W.fill('#gspf input', 'Town'); await W.click('#gspf .primary'); await W.waitForSelector('.gs-pages .on:has-text("Town")'); await W.waitForSelector('.gs-empty:visible'); await W.click('[data-close]');
  await W.click('.gs-pages button:has-text("Main")'); await card(W, 'Old Pike').locator('text=Mends nets.').waitFor();
  await card(W, 'Old Pike').locator('.gs-grip').scrollIntoViewIfNeeded();
  const a = await card(W, 'Old Pike').locator('.gs-grip').boundingBox(), t = await W.locator('.gs-pages button:has-text("Town")').boundingBox();
  await W.mouse.move(a.x + 8, a.y + 8); await W.mouse.down(); await W.mouse.move(a.x + 30, a.y + 30); await W.mouse.move(t.x + 15, t.y + 10, { steps: 5 }); await W.mouse.up();
  assert.ok(!(await names(W)).includes('Old Pike')); await W.click('.gs-pages button:has-text("Town")'); await card(W, 'Old Pike').locator('text=Mends nets.').waitFor();
  await W.click('.gs-pages .on'); await W.fill('#gspf input', 'Bellhaven'); await W.click('#gspf .primary'); await W.waitForSelector('.gs-pages .on:has-text("Bellhaven")');
});
await step('the DM\'s own note and picture; the note stays in step with the one at the table', async () => {
  await W.click('[data-add]'); await W.click('[data-write]'); await W.fill('#gsnf input', 'Prices'); await W.click('#gsnf .primary');
  await W.fill('.gs-note', 'Rope 1 Crown'); await card(W, 'Prices').locator('text=Saved').waitFor();
  await G.click('[data-tab=notes]'); await G.waitForSelector('.vtt-side[data-list=notes] textarea'); assert.equal(await G.inputValue('.vtt-side[data-list=notes] textarea'), 'Rope 1 Crown');
  await G.fill('.vtt-side[data-list=notes] textarea', 'Rope 2 Crowns'); await W.waitForFunction(() => document.querySelector('.gs-note').value === 'Rope 2 Crowns');
  await W.fill('.gs-note', 'Rope 3 Crowns'); await G.waitForFunction(() => document.querySelector('.vtt-side[data-list=notes] textarea').value === 'Rope 3 Crowns');
  await W.setInputFiles('.gs-drawer input[type=file]', new URL('../assets/art/map.jpg', import.meta.url).pathname); await W.waitForFunction(() => document.querySelector('.gs-img')?.naturalWidth > 0);
  const h = ok(await mara.sb.from('handouts').select('id').eq('campaign_id', cid)); assert.equal(h.length, 0, 'players do not see it'); await W.click('[data-close]');
});
await step('"Add to GM screen" on the library page puts the page on the open screen at once', async () => {
  const L = watch(await G.context().newPage(), 'library'); await go(L, 'library/test-book/tides'); await L.click('#pin'); await L.waitForSelector('.toast:has-text("on your GM screen")');
  await card(W, 'Tides').locator('text=High and low.').waitFor(); await L.close();
});
await step('two devices changing the screen at the same time both keep their change', async () => {
  const D2 = watch(await open(gm), 'second device'); await go(D2, 'screen'); await card(D2, 'Tides').waitFor();
  await card(W, 'Tides').locator('.gs-x').click(); await until('saved', async () => !JSON.stringify(await layout()).includes('tides'));
  await card(D2, 'Prices').locator('.gs-size').focus(); await D2.keyboard.press('ArrowDown');
  await until('merged', async () => { const p = (await layout()).pages.find(x => x.name === 'Bellhaven'); return p.cards.find(c => c.t === 'Prices').h && !p.cards.some(c => c.sec === 'tides'); });
  await D2.context().close();
});
await step('the scene card follows the scene chosen at the table', async () => {
  await W.click('.gs-pages button:has-text("Main")'); await W.waitForSelector('.k-scene:has-text("Fog on the water.")'); assert.equal(await W.locator('.k-scene button.primary').count(), 0);
  await G.click('[data-tab=scene]'); await G.selectOption('#scenepick', s2.id); await W.waitForSelector('.k-scene:has-text("Dark below.")');
});
await step('the teleprompter follows the scene, scrolls at a reading pace and stops after each passage', async () => {
  await W.click('[data-add]'); await W.fill('.gs-drawer input[type=search]', 'teleprompter'); await W.click('[aria-label="Add Teleprompter"]'); await W.click('[data-close]');
  await W.waitForSelector('.tp:has-text("“The hold” has no read-aloud text")'); assert.equal(await W.isDisabled('.tp [data-play]'), true);
  await G.selectOption('#scenepick', s1.id); await W.waitForSelector('.tp-at:has-text("1 of 2")'); assert.equal(await W.locator('.tp-p').count(), 2);
  const y = () => W.$eval('.tp-stage', e => e.scrollTop), secs = async () => { const t = Date.now(); await W.click('.tp [data-play]'); await W.waitForSelector('.tp [data-play]:has-text("Pause")'); await W.waitForFunction(() => !document.querySelector('.tp.on')); return (Date.now() - t) / 1000; };
  const t = await secs(); assert.ok(t > 3.5 && t < 6.5, `9 words at 130 a minute take about 4 seconds: ${t}`); // the next passage is ready at the reading line
  await W.waitForSelector('.tp-at:has-text("2 of 2")'); const line = await W.$eval('.tp-stage', e => { const b = e.getBoundingClientRect(); return (e.querySelectorAll('.tp-p')[1].getBoundingClientRect().top - b.top) / b.height; }); assert.ok(Math.abs(line - .24) < .02, 'at the line: ' + line);
  await secs(); await W.click('.tp [data-play]:has-text("Again")'); await W.waitForFunction(() => document.querySelector('.tp-stage').scrollTop < 40); await W.focus('.tp-stage'); await W.keyboard.press(' '); await W.waitForSelector('.tp [data-play]:has-text("Play")');
  const was = await y(); await W.waitForTimeout(300); assert.equal(await y(), was, 'paused'); await W.keyboard.press('PageDown'); await W.waitForSelector('.tp-at:has-text("2 of 2")'); await W.keyboard.press('Home'); assert.equal(await y(), 0);
});
await step('the DM types straight into the teleprompter; it is saved, and can be kept under a name', async () => {
  await W.selectOption('.tp select', 'text'); await W.waitForSelector('.tp-type:focus'); assert.equal(await W.isDisabled('.tp [data-play]'), true);
  await W.keyboard.type('Welcome <b>back</b>, sailors.\n---\nLast time you ran.'); await W.click('.tp [data-play]');
  await W.waitForSelector('.tp.on .tp-p:has-text("Welcome <b>back</b>, sailors.")'); assert.equal(await W.locator('.tp-p').count(), 2); await W.click('.tp [data-play]');
  await until('saved', async () => (await layout()).pages.some(p => p.cards.some(c => c.k === 'prompter' && c.src === 'text' && c.text?.startsWith('Welcome'))));
  await W.reload(); await W.waitForSelector('.tp-p:has-text("Last time")');
  await W.focus('.tp-stage'); await W.keyboard.press('ArrowUp'); await W.waitForSelector('.tp-wpm:has-text("140 wpm")'); const px = () => W.$eval('.tp-text', e => parseFloat(getComputedStyle(e).fontSize)), small = await px(); await W.click('.tp [data-size="1"]'); assert.ok(await px() > small);
  await W.click('.tp [data-keep]'); await W.fill('#tpf input', 'Opening'); await W.click('#tpf .primary'); await W.waitForFunction(() => document.querySelector('.tp select').selectedOptions[0].text === 'Opening'); assert.equal(await W.locator('.k-prompter .gs-t').textContent(), 'Opening');
  await until('moved to a note', async () => (await layout()).pages.some(p => p.cards.some(c => c.k === 'prompter' && c.src?.startsWith('note:') && !c.text)));
});
await step('a kept script stays in step with a note card beside it, and fills the monitor', async () => {
  await W.reload(); await W.waitForSelector('.tp-p:has-text("Last time")'); await W.waitForSelector('.tp-wpm:has-text("140 wpm")');
  await W.click('[data-add]'); await W.fill('.gs-drawer input[type=search]', 'opening'); await W.click('[aria-label="Add Opening"]'); await W.click('[data-close]');
  await W.locator('.k-note .gs-note').fill('Welcome aboard.'); await W.waitForSelector('.tp-p:has-text("Welcome aboard.")'); await W.click('.tp [data-type]'); assert.equal(await W.inputValue('.tp-type'), 'Welcome aboard.');
  await W.fill('.tp-type', 'Welcome home.'); await W.click('.tp [data-type]'); await W.waitForSelector('.tp-p:has-text("Welcome home.")'); await W.waitForFunction(() => document.querySelector('.k-note .gs-note').value === 'Welcome home.'); await W.locator('.k-note .gs-x').click();
  await go(G, 'screen'); await G.waitForSelector('.tp-p:has-text("Welcome home.")'); await G.click('.tp [data-full]'); await G.waitForFunction(() => document.fullscreenElement?.matches('.tp') && parseFloat(getComputedStyle(document.querySelector('.tp-text')).fontSize) > 60);
  await G.click('.tp [data-full]'); await G.waitForFunction(() => !document.fullscreenElement); await go(G, 'table'); await G.waitForSelector('#vscreen');
});
await step('the list offers the Adventure Book\'s pages, and typing starts from a copy of what is shown', async () => {
  const book = W.locator('.tp optgroup[label="From the Adventure Book"] option'); assert.deepEqual(await book.allTextContents(), ['Reef, page 901', 'Lagoon, page 902']);
  await W.selectOption('.tp select', 'book:t-lagoon'); await W.waitForSelector('.tp-p:has-text("The lagoon glows.")'); assert.deepEqual(await W.locator('.tp-p').allTextContents(), ['The lagoon glows.', 'Something hums.']);
  await W.click('.tp [data-type]'); await W.waitForSelector('.tp-type:focus'); assert.equal(await W.inputValue('.tp-type'), 'The lagoon glows.\n---\nSomething hums.'); await W.fill('.tp-type', 'The lagoon sleeps.'); await W.click('.tp [data-type]'); await W.waitForSelector('.tp-p:has-text("The lagoon sleeps.")');
  await W.selectOption('.tp select', 'book:t-lagoon'); await W.waitForSelector('.tp-p:has-text("The lagoon glows.")'); await W.click('.tp [data-type]'); await W.click('dialog[open] button:has-text("Cancel")');
  await W.selectOption('.tp select', 'text'); await W.waitForSelector('.tp-p:has-text("The lagoon sleeps.")');
  await W.selectOption('.tp select', 'scene:' + s1.id); await W.waitForSelector('.tp-p:has-text("A bell rings twice.")'); await W.locator('.k-prompter').screenshot({ path: `${SHOTS}/screen-prompter.png` });
});
await step('read-aloud text that the book marks only with a heading shows too, until the DM writes their own', async () => {
  await W.selectOption('.tp select', 'scene:' + s3.id); await W.waitForSelector('.tp-p:has-text("Water laps at your boots.")'); assert.equal(await W.locator('.tp-p').count(), 1);
  const E = watch(await G.context().newPage(), 'guide'); await go(E, 'adventure/' + s3.id); await E.waitForSelector('.readaloud:has-text("Water laps")'); await E.click('#editn');
  assert.equal(await E.inputValue('#ndf [name=readaloud]'), 'Water laps at your boots.'); await E.fill('#ndf [name=readaloud]', 'It stinks down here.'); await E.click('#ndf .primary');
  await E.waitForSelector('.readaloud:has-text("It stinks")'); assert.equal(await E.locator('.readaloud').count(), 1); await E.close();
  await W.selectOption('.tp select', 'scene:' + s1.id); await W.waitForSelector('.tp-p:has-text("A bell rings twice.")'); await W.selectOption('.tp select', 'scene:' + s3.id); await W.waitForSelector('.tp-p:has-text("It stinks")'); assert.equal(await W.locator('.tp-p').count(), 1);
});
await step('the fight card follows the fight, with the stat block of whoever is acting', async () => {
  const e = ok(await gm.sb.from('encounters').insert({ campaign_id: cid, name: 'Dock fight', status: 'prepared' }).select().single());
  const f = (name, initiative, text) => ({ encounter_id: e.id, campaign_id: cid, name, kind: 'monster', init_bonus: 0, hp: 10, hp_max: 10, ac: 12, initiative, hidden: false, statblock: { text } });
  ok(await gm.sb.from('combatants').insert([f('Thug', 12, 'Club +3.'), f('Archer', 8, 'Bow +5.')])); ok(await gm.sb.from('encounters').update({ status: 'active', round: 1, turn: 0, started_at: new Date().toISOString() }).eq('id', e.id));
  await W.waitForSelector('.k-fight .cur:has-text("Thug")'); await W.waitForSelector('.k-fight .prose:has-text("Club +3.")');
  ok(await gm.sb.from('encounters').update({ turn: 1 }).eq('id', e.id)); await W.waitForSelector('.k-fight .prose:has-text("Bow +5.")');
  await W.click('.k-fight [data-c]:has-text("Thug")'); await W.waitForSelector('.k-fight .prose:has-text("Club +3.")');
  ok(await gm.sb.from('encounters').update({ status: 'ended' }).eq('id', e.id)); await W.waitForSelector('.k-fight:has-text("No fight right now")');
});
await step('the GM assistant button is there for an administrator only, and opens a small chat window', async () => {
  assert.equal(await W.locator('[data-assist]').count(), 0);
  execFileSync('psql', [DB, '-qc', `insert into public.platform_admins (user_id) values ('${gm.id}') on conflict do nothing`]);
  await W.context().route('https://claude.ai/**', r => r.fulfill({ contentType: 'text/html', body: '<title>Assistant</title>' }));
  await W.reload(); const [A] = await Promise.all([W.waitForEvent('popup'), W.click('[data-assist]')]); await A.waitForURL(/^https:\/\/claude\.ai\/artifact\//);
  const size = await A.evaluate(() => [innerWidth, innerHeight]); assert.ok(size[0] <= 520 && size[1] <= 700, 'small: ' + size);
  const n = W.context().pages().length; await W.click('[data-assist]'); await W.waitForTimeout(400); assert.equal(W.context().pages().length, n, 'the open one is used again'); await A.close();
  await G.reload(); await go(G, 'home'); await G.waitForSelector('#gmassist', { state: 'attached' });
  const [B] = await Promise.all([G.waitForEvent('popup'), G.locator('#gmassist').evaluate(e => e.click())]); assert.ok(await B.evaluate(() => innerWidth) <= 520, 'small from the menu too'); await B.close();
  await go(G, 'screen'); // (a window of its own can't go full screen in a headless browser)
  await G.click('[data-fs]'); await G.waitForFunction(() => document.fullscreenElement);
  const [F] = await Promise.all([G.waitForEvent('popup'), G.click('[data-assist]')]); assert.equal(await G.evaluate(() => !!document.fullscreenElement), false, 'leaves full screen for it'); assert.ok(await F.evaluate(() => innerWidth) <= 520); await F.close();
  // A Mac browser in full screen can't make a small window: say how, and leave the choice.
  await W.evaluate(() => { Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }); Object.defineProperty(window, 'outerHeight', { value: screen.height }); });
  const m = W.context().pages().length; await W.click('[data-assist]'); await W.waitForSelector('.toast:has-text("leave full screen")'); assert.equal(W.context().pages().length, m);
  const [C] = await Promise.all([W.waitForEvent('popup'), W.click('[data-chat]')]); await C.close();
});
await step('a player cannot read the saved screen', async () => { assert.equal(ok(await mara.sb.from('gm_notes').select('id').eq('campaign_id', cid)).length, 0); });
await W.setViewportSize({ width: 390, height: 800 }).catch(() => {});
await step('no page errors', async () => { assert.deepEqual(errors, []); });
await browser.close();
