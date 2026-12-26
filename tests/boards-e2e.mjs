// Browser check of boards made for a fight: one tap opens the board for the DM and starts the fight with
// the foes that already stand there; players see it, and the party arrives, when it is put on the table. Uses a made-up adventure; needs the
// local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node boards-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/boards-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

const gm = await account('Keeper'), crew = [await account('Mara'), await account('Tobin'), await account('Isla')];
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Boards test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of crew) {
  ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
  const ch = ok(await p.sb.from('characters').insert({ id: 'b' + p.email.split('@')[0], owner: p.id, name: 'Sailor ' + p.email.split('-')[0], data: { name: 'Sailor ' + p.email.split('-')[0], level: 3 } }).select().single());
  ok(await p.sb.rpc('select_character', { p_campaign: cid, p_char: ch.id }));
}
const map = `${cid}/gm/map-${run}.jpg`;
ok(await gm.sb.storage.from('files').upload(map, new Blob([fs.readFileSync(new URL('../assets/art/map.jpg', import.meta.url))], { type: 'image/jpeg' }), { contentType: 'image/jpeg' }));
const board = async (name, sort) => ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name, map_path: map, grid: 20, fog: false, reveals: [], sort }).select('id').single()).id;
// The fight's board comes first in the list, so finding a map by its picture has to pass over it.
const arena = await board('1.1 Act one - The pier, thugs', 1), second = await board('1.1 Act one - The lookout', 0), town = await board('Islands - Testport', 2);
const token = (board_id, label, x, y, more = {}) => ({ board_id, campaign_id: cid, label, kind: 'monster', color: '#a03030', x, y, size: 1, hidden: true, ...more });
ok(await gm.sb.from('vtt_tokens').insert([1, 2, 3].map(i => token(arena, `Thug ${i}`, 0.2 + i / 20, 0.33))));
ok(await gm.sb.from('vtt_tokens').insert([token(arena, 'Thug captain', 0.6, 0.33), token(arena, 'Bystander', 0.7, 0.4, { kind: 'npc' }), token(second, 'Masked figure 1', 0.31, 0.41, { size: 2 }), token(second, 'Masked figure 2', 0.51, 0.41, { size: 2 })]));
const node = async (parent_id, sort, kind, title, content = {}) => ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, parent_id, sort, kind, title, content }).select('id').single()).id;
const pier = { name: 'The pier', path: map, crop: null, grid: 20, fog: false, start: [0.5, 0.6] };
const root = await node(null, 0, 'adventure', 'Test voyage'), act1 = await node(root, 0, 'chapter', 'Act one');
await node(act1, 0, 'scene', 'The pier', { page: 1, source: 'test',
  run: { steps: [{ title: 'Walk the town', do: 'Look around.', board: pier }, { title: 'They step out', do: 'Blades.', fight: 'Thugs on the pier' }], off: [], next: [] },
  encounters: [
    { name: 'Thugs on the pier', text: '', board: { ...pier, id: arena }, foes: [{ name: 'Thug', count: 3, ac: 12, hp: 20, cr: 1, init: 1, text: 'Club +4', at: [[0.2, 0.2]], size: { 3: { count: 2 } } }] },
    { name: 'The lookout', text: '', board: { ...pier, id: second }, foes: [{ name: 'Spy', public_name: 'Masked figure', count: 2, ac: 12, hp: 20, cr: 1, init: 1, text: 'Knife +4', at: [[0.2, 0.2]], size: { 3: { count: 1 } } }] },
    { name: 'No board of its own', text: '', board: pier, foes: [{ name: 'Rat', count: 1, ac: 10, hp: 4, cr: 0, init: 1, text: 'Bite +2' }] }] });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const live = async () => ok(await gm.sb.from('vtt_state').select('board_id').eq('campaign_id', cid).maybeSingle())?.board_id;
const toks = async id => ok(await gm.sb.from('vtt_tokens').select('id,label,kind,x,y,size,hidden,member_user').eq('board_id', id).order('label'));
const until = async (what, fn) => { for (let i = 0; i < 50; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Never happened: ' + what); };
const G = await open(gm), P = await open(crew[0]);

await step('a map asked for by its picture passes over the fights’ boards', async () => {
  await go(G, 'guided'); await G.click('[data-map]'); await until('the town is on the table', async () => await live() === town);
  await G.waitForSelector('#vtitle:text-is("Islands - Testport")'); assert.equal(await G.locator('#vrun').isVisible(), false);
  ok(await gm.sb.from('vtt_tokens').insert({ board_id: town, campaign_id: cid, label: 'Mara the Bold', kind: 'pc', member_user: crew[0].id, color: '#2060c0', x: 0.1, y: 0.1, size: 1, hidden: false }));
  await go(P, 'table'); await P.waitForSelector('#vtitle:text-is("Testport")');
});
await step('the boards list marks a fight’s board, and opening it shows only the DM', async () => {
  if (!await G.locator('[data-b]').count()) await G.click('[data-tab=boards]');
  await G.waitForSelector(`[data-b="${arena}"]`, { state: 'attached' }); await G.waitForFunction(id => document.querySelector(`[data-b="${id}"]`).textContent.includes('⚔️'), arena);
  await G.evaluate(id => document.querySelector(`[data-b="${id}"]`).click(), arena); await G.waitForSelector('#brun'); await G.waitForSelector('#vrun:visible');
  assert.equal(await live(), town); await G.screenshot({ path: `${SHOTS}/boards-panel.png` });
  // In the order of the adventure, whatever order they were made in, with the scene and page.
  assert.deepEqual(await G.locator('li [data-b]').evaluateAll(l => l.map(x => x.textContent.trim()).filter(t => t.includes('⚔️'))), ['⚔️ 1. The pier, thugsThe pier, page 1', '⚔️ 2. The lookoutThe pier, page 1']);
});
await step('the guided run opens the scene’s encounter from any step, for the DM only', async () => {
  await go(G, 'guided'); await G.waitForSelector('.gr-enc'); await G.screenshot({ path: `${SHOTS}/boards-guide-page.png` });
  await G.locator('.gr-enc .row:has-text("The lookout") [data-openb]').click(); await G.waitForSelector('#vtitle:text-is("1.1 Act one - The lookout")'); assert.equal(await live(), town);
  await G.waitForSelector('.vguide .gr-enc .row:has-text("The lookout") [data-showb]'); // the guide is beside it, ready to put it on the table
  await G.click('.vguide [data-next]'); await G.click('.vguide .gr-fight [data-openb]'); await G.waitForSelector('#vtitle:text-is("1.1 Act one - The pier, thugs")');
  await G.waitForSelector('.vguide .gr-fight [data-showb]'); assert.equal(await live(), town); assert.equal(await P.textContent('#vtitle'), 'Testport'); await G.screenshot({ path: `${SHOTS}/boards-guide-table.png` });
  await G.click('[data-tab=boards]'); await G.waitForSelector('#brun');
});
await step('running it opens the board for the DM only', async () => {
  await G.click('#brun'); await G.waitForSelector('#lff'); await G.waitForTimeout(500); assert.equal(await live(), town);
  assert.equal((await toks(arena)).filter(x => x.kind === 'pc').length, 0); assert.equal(await P.textContent('#vtitle'), 'Testport');
});
await step('the foes that stand there are used, and spare ones go', async () => {
  await G.click('#lff button[value=go]'); await until('one thug left the board', async () => (await toks(arena)).filter(x => x.kind === 'monster' && /^Thug \d/.test(x.label)).length === 2);
  const t = await toks(arena); assert.deepEqual(t.filter(x => x.kind !== 'pc').map(x => x.label), ['Bystander', 'Thug 1', 'Thug 2', 'Thug captain']);
  assert(t.filter(x => /^Thug \d/.test(x.label)).every(x => x.hidden && Math.abs(x.y - 0.33) < 0.001)); assert.equal(await G.locator('#vrun').isVisible(), false);
  assert.equal(await live(), town);
});
await step('the button puts it on the table, with the party in place', async () => {
  await G.click('#vput:has-text("Put on the table")'); await until('the board is on the table', async () => await live() === arena); await until('the party is there', async () => (await toks(arena)).filter(x => x.kind === 'pc').length === 3);
  const t = (await toks(arena)).filter(x => x.kind === 'pc'); assert(t.every(x => Math.abs(x.x - 0.5) < 0.08 && Math.abs(x.y - 0.6) < 0.08), JSON.stringify(t));
  assert(t.some(x => x.label === 'Mara the Bold'), 'her own token came along'); assert.equal((await toks(town)).length, 0);
  await P.waitForSelector('#vmap'); await P.waitForFunction(() => document.querySelector('#vtitle').textContent === 'The table'); assert.doesNotMatch(await P.textContent('.vtt'), /thugs|Act one/i);
  await G.waitForSelector('#vput:has-text("Take off the table")'); await G.screenshot({ path: `${SHOTS}/boards-fight.png` });
});
await step('and takes it off again: players see an empty table, the DM keeps the board', async () => {
  await G.click('#vput'); await until('nothing is on the table', async () => !await live()); await P.waitForSelector('text=Waiting for the Dungeon Master'); assert.equal(await P.locator('#vmap').count(), 0);
  await G.waitForSelector('#vput:has-text("Put on the table")'); assert.equal(await G.textContent('#vtitle'), '1.1 Act one - The pier, thugs'); await G.waitForSelector('text=Only you can see this board');
  await G.click('#vput'); await until('it is back', async () => await live() === arena); await P.waitForSelector('#vmap'); assert.equal((await toks(arena)).filter(x => x.kind === 'pc').length, 3);
});
await step('names: folders, what players may read, and boards the guide makes', async () => {
  const r = await G.evaluate(async () => { const n = await import('/campaigns/js/boardnames.js'), b = [{ name: 'DS01 Sunken gold - The wreck, an eel' }];
    return [n.playerTitle('1.10 Act ten - The pier, thugs'), n.playerTitle('DS01 Sunken gold - The wreck'), n.playerTitle('Encounters - Old name'), n.playerTitle('Islands - Testport'), n.playerTitle('Harbor - North side'), n.playerTitle(''),
      n.boardFolder(b[0]), n.boardShort(b[0].name), n.boardFolder({ name: 'T02 · Harbor' }), n.questBoard('Sunken gold', 'The beach', b), n.questBoard('Act two', 'The beach', b), n.questBoard('', 'The beach', b), n.questBoard('x'.repeat(60), 'The beach', b)]; });
  assert.deepEqual(r, ['The table', 'The table', 'The table', 'Testport', 'Harbor - North side', 'The table', 'DS01 Sunken gold', 'The wreck, an eel', 'T maps', 'DS01 Sunken gold - The beach', 'Act two - The beach', 'The beach', 'The beach']);
});
await step('a board is found by its quest, its fight or its landscape', async () => {
  const more = [];
  for (let i = 0; i < 7; i++) more.push(await board(i ? `My boards - Spare ${i}` : '1.1 Act one - The glade', 10 + i));
  ok(await gm.sb.from('vtt_boards').update({ map_path: 'site:grounds/18.jpg', grid: 8 }).eq('id', more[0]));
  await go(G, 'home'); await go(G, 'table'); await G.click('[data-tab=boards]'); await G.waitForSelector('#bfind');
  const found = async t => { await G.fill('#bfind', t); await G.waitForTimeout(100); return G.locator('.vfolds[data-fkind=boards] li:visible').evaluateAll(l => l.map(x => x.querySelector('[data-b]').title)); };
  assert.deepEqual(await found('forest clearing'), ['1.1 Act one - The glade']); assert.deepEqual(await found('thugs on the pier'), ['1.1 Act one - The pier, thugs']); assert.equal((await found('act one')).length, 3);
  await G.screenshot({ path: `${SHOTS}/boards-find.png` }); ok(await gm.sb.from('vtt_boards').delete().in('id', more));
});
await step('a second fight waits until the first has ended', async () => {
  await go(G, 'encounters'); await G.waitForSelector('#storyf li:has-text("No board of its own")'); assert.equal(await G.locator('#storyf [data-onboard]').count(), 2);
  await G.locator('#storyf li:has-text("The lookout") [data-onboard]').click(); await G.waitForSelector('text=A fight is already running'); assert.equal(await live(), arena);
  ok(await gm.sb.from('encounters').update({ status: 'ended' }).eq('campaign_id', cid).eq('status', 'active'));
});
await step('from the Encounters page, with fewer foes than stand ready', async () => {
  await go(G, 'encounters'); await G.locator('#storyf li:has-text("The lookout") [data-onboard]').click(); await G.waitForSelector('#lff'); assert.equal(await live(), arena);
  await G.click('#lff button[value=go]'); await until('one masked figure', async () => (await toks(second)).filter(x => x.kind === 'monster').length === 1);
  const [f] = (await toks(second)).filter(x => x.kind === 'monster'); assert.equal(f.label, 'Masked figure'); assert.equal(f.size, 2); assert(Math.abs(f.y - 0.41) < 0.001);
  await G.click('#vput'); await until('the party moved on', async () => (await toks(second)).filter(x => x.kind === 'pc').length === 3); assert.equal((await toks(arena)).filter(x => x.kind === 'pc').length, 0);
});
await step('a painted ground has real heights: pieces on the quay stand above those on the water', async () => {
  ok(await gm.sb.from('vtt_boards').update({ map_path: 'site:grounds/01.jpg', grid: 11 }).eq('id', second));
  const [dry, wet] = ok(await gm.sb.from('vtt_tokens').insert([token(second, 'On the quay', 0.06, 0.12), token(second, 'In the water', 0.6, 0.12)]).select('id')).map(x => x.id);
  await G.click('#v3d'); await G.waitForSelector('canvas.v3d-canvas');
  const y = id => G.evaluate(i => document.querySelector('#v3dwrap')?.__t3?.tokenY(i) ?? null, id);
  await until('the land', async () => await y(dry) > 1 && await y(wet) > 0 && await y(dry) - await y(wet) > 3); await G.screenshot({ path: `${SHOTS}/boards-land.png` });
  assert.equal(await G.locator('#vmap').evaluate(i => new URL(i.src).protocol), 'blob:');
});
await step('a landscape alone starts a new board, and the one it came from stays as it was', async () => {
  const rows = async () => ok(await gm.sb.from('vtt_boards').select('*').eq('campaign_id', cid)), pieces = async () => JSON.stringify(await toks(second));
  const before = (await rows()).find(b => b.id === second), stood = await pieces(), shown = await live();
  if (!await G.locator('#nland').isVisible().catch(() => false)) await G.click('[data-tab=boards]');
  await G.click('#nland'); await G.waitForSelector('#lform'); assert.equal(await G.locator('.vland').count(), 42);
  await G.fill('#lfind', 'lookout'); assert.equal(await G.locator('.vland:visible').count(), 1); await G.screenshot({ path: `${SHOTS}/boards-land-find.png` });
  await G.fill('#lfind', ''); await G.locator('.vland:has(input[value="26"])').click(); await G.screenshot({ path: `${SHOTS}/boards-land-pick.png` }); await G.click('#lcancel');
  await G.click('#bland'); await G.waitForSelector('#lform input[value="01"]:checked', { state: 'attached' }); await G.click('#lform button.primary');
  await until('the new board', async () => (await rows()).length === 4); const made = (await rows()).find(b => ![arena, second, town].includes(b.id));
  assert.deepEqual([made.map_path, made.grid, made.fog], ['site:grounds/01.jpg', 11, false]); assert.match(made.name, /^My boards - /); assert.equal((await toks(made.id)).length, 0);
  assert.equal(ok(await gm.sb.from('vtt_props').select('id').eq('board_id', made.id)).length, 0);
  assert.deepEqual((await rows()).find(b => b.id === second), before); assert.equal(await pieces(), stood); assert.equal(await live(), shown);
  await G.waitForSelector(`#vtitle:text-is("${made.name}")`); await G.waitForSelector('text=Only you can see this board'); await G.waitForTimeout(3000); await G.screenshot({ path: `${SHOTS}/boards-land-new.png` });
  assert.equal((await crew[0].sb.from('vtt_boards').select('id').eq('id', made.id)).data.length, 0);
});
await step('the picker groups landscapes by the kind of place', async () => {
  await G.click('#nland'); await G.waitForSelector('#lform'); const heads = () => G.locator('.vlands h3:visible').allInnerTexts();
  assert.equal((await heads()).length, 7); await G.screenshot({ path: `${SHOTS}/boards-kinds.png` });
  await G.click('.vkinds >> text=Caves'); assert.equal((await heads()).length, 1); assert.equal(await G.locator('.vland:visible').count(), 3);
  await G.fill('#lfind', 'harbor quay'); assert.equal(await G.locator('.vland:visible').count(), 0); await G.waitForSelector('#lnone:visible');
  await G.click('.vkinds >> text=All'); assert.equal(await G.locator('.vland:visible').count(), 1); await G.fill('#lfind', ''); assert.equal(await G.locator('.vland:visible').count(), 42); await G.click('#lcancel');
});
await step('a copy has the ground, scenery and creatures, but not the party, the fight or a telling name', async () => {
  const model = ok(await gm.sb.from('vtt_models').insert({ campaign_id: cid, name: 'Building - Shed', path: `${cid}/gm/none-${run}.glb`, bytes: 10 }).select('id').single()).id;
  ok(await gm.sb.from('vtt_props').insert({ board_id: arena, campaign_id: cid, model_id: model, x: 0.3, y: 0.4, size: 3, turn: 45, locked: true, link_board: town }));
  const plain = l => l.map(({ id, board_id, created_at, updated_at, ...r }) => r).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1), all = async (t, id) => ok(await gm.sb.from(t).select('*').eq('board_id', id));
  const shown = await live(), before = JSON.stringify([await all('vtt_tokens', arena), await all('vtt_props', arena)]);
  await go(G, 'home'); await go(G, 'table'); if (!await G.locator('#nland').isVisible().catch(() => false)) await G.click('[data-tab=boards]');
  await G.waitForSelector(`[data-b="${arena}"]`, { state: 'attached' }); await G.evaluate(id => document.querySelector(`[data-b="${id}"]`).click(), arena); await G.waitForSelector(`li.sel [data-b="${arena}"]`, { state: 'attached' });
  await G.click('#bcopy'); await G.waitForSelector('#cpform'); assert.equal(await G.inputValue('#cpform [name=name]'), 'My boards - Copy of a board'); await G.screenshot({ path: `${SHOTS}/boards-copy.png` });
  await G.fill('#cpform [name=name]', 'My boards - Night market'); await G.click('#cpform button.primary'); await G.waitForSelector('#vtitle:text-is("My boards - Night market")');
  const made = ok(await gm.sb.from('vtt_boards').select('*').eq('campaign_id', cid).eq('name', 'My boards - Night market').single()); assert.equal(made.map_path, map); assert.equal(made.grid, 20);
  assert.deepEqual(plain(await all('vtt_props', made.id)), plain(await all('vtt_props', arena)));
  const crewless = l => l.filter(t => t.kind !== 'pc' && !t.member_user); assert.ok(crewless(await all('vtt_tokens', arena)).length); assert.deepEqual(plain(await all('vtt_tokens', made.id)), plain(crewless(await all('vtt_tokens', arena))));
  assert.equal(JSON.stringify([await all('vtt_tokens', arena), await all('vtt_props', arena)]), before); assert.equal(await live(), shown); assert.equal(await G.locator('#vrun').isVisible(), false);
  await G.click('#bcopy'); await G.waitForSelector('#cpform'); assert.equal(await G.inputValue('#cpform [name=name]'), 'My boards - Night market'); await G.fill('#cpform [name=name]', 'My boards - Bare'); await G.uncheck('#cpform [name=people]'); await G.click('#cpform button.primary'); await G.waitForSelector('#vtitle:text-is("My boards - Bare")');
  const bare = ok(await gm.sb.from('vtt_boards').select('id').eq('campaign_id', cid).eq('name', 'My boards - Bare').single()).id; assert.equal((await all('vtt_tokens', bare)).length, 0); assert.equal((await all('vtt_props', bare)).length, 1);
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good');
