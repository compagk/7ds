// Browser check of play at the table: players' turn bar, the turn marker, files kept on the device,
// the Overview's table button and the phone layout. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node play-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/play-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

const gm = await account('Keeper'), mara = await account('Mara'), tobin = await account('Tobin');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Play test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of [mara, tobin]) ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
const map = `${cid}/gm/map-${run}.jpg`;
ok(await gm.sb.storage.from('files').upload(map, new Blob([fs.readFileSync(new URL('../assets/art/map.jpg', import.meta.url))], { type: 'image/jpeg' }), { contentType: 'image/jpeg' }));
const board = ok(await gm.sb.from('vtt_boards').insert({ name: 'Harbor', campaign_id: cid, map_path: map, grid: 20, fog: false, reveals: [] }).select().single());
const enc = ok(await gm.sb.from('encounters').insert({ campaign_id: cid, name: 'Dock fight', status: 'prepared' }).select().single());
const fighter = (name, initiative, more = {}) => ({ encounter_id: enc.id, campaign_id: cid, name, kind: 'monster', init_bonus: 0, hp: 10, hp_max: 10, ac: 12, initiative, hidden: false, ...more });
const cs = ok(await gm.sb.from('combatants').insert([fighter('Mara', 15, { kind: 'pc', member_user: mara.id }), fighter('Thug', 12), fighter('Tobin', 8, { kind: 'pc', member_user: tobin.id }), fighter('Lurker', 20, { hidden: true })]).select());

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pages = [];
async function open(who, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 }, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p);
  p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  p.lists = []; p.on('request', r => { const t = /\/rest\/v1\/(vtt_\w+)/.exec(r.url()); if (t && r.method() === 'GET') p.lists.push(t[1]); });
  p.downloads = []; p.on('request', r => { if (/\/object\/sign\/files\/.*token=/.test(r.url())) p.downloads.push(r.url()); });
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
// Opens one of the DM's lists beside the map; pressing its button again would close it.
const tab = async (p, name) => { if (!await p.locator(`.vtt-tabs [data-tab=${name}].on`).count()) await p.click(`[data-tab=${name}]`); };
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const bar = (p, text) => p.waitForFunction(t => { const b = document.querySelector('#vturn'); return b && !b.hidden && b.offsetParent && b.textContent.includes(t); }, text, { timeout: 8000 });
const tokGone = (p, label) => p.waitForFunction(l => !document.querySelector(`.vtok[aria-label="${l}"]`), label, { timeout: 8000 });
const M = await open(mara), G = await open(gm), T = await open(tobin, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

await step('the Overview has no table button until a board is on the table', async () => {
  await go(M, 'home'); await M.waitForSelector('.banner h1'); assert.equal(await M.locator('#gotable').count(), 0);
  ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board.id }));
  await M.reload(); await M.click('#gotable'); await M.waitForSelector('#vmap');
});
await step('no turn bar without a fight', async () => { await M.waitForTimeout(500); assert.equal(await M.locator('#vturn').isVisible(), false); });
await step('the bar appears when the fight starts and tells Mara it is their turn', async () => {
  await go(T, 'table'); await T.waitForSelector('#vmap');
  await go(G, 'encounters/' + enc.id); await G.click('#start');
  await bar(M, 'Your turn!'); await bar(M, 'Next: Thug'); await bar(T, "Mara's turn"); await M.waitForSelector('.toast:has-text("Your turn!")');
  await T.screenshot({ path: `${SHOTS}/play-phone.png` });
});
await step('the bar opens to the full order without foes\' hit points', async () => {
  await M.click('.turnbar-b'); await M.waitForSelector('.turnbar-l li.cur:has-text("Mara")'); await M.screenshot({ path: `${SHOTS}/play-bar.png` });
  assert.match(await M.textContent('.turnbar-l li:has-text("Thug")'), /Unhurt/); assert.equal(await M.locator('.turnbar-l li:has-text("Lurker")').count(), 0);
});
await step('Next turn moves the bar', async () => { await G.click('#next'); await bar(M, "Thug's turn"); await bar(T, 'Next: you'); });
await step('a revealed foe with a higher initiative does not take the turn', async () => {
  await G.locator('li.hidden-c:has-text("Lurker") [data-hide]').click(); await G.waitForSelector('li.cur:has-text("Thug")');
  await M.waitForSelector('.turnbar-l li:has-text("Lurker")'); await bar(M, "Thug's turn");
  assert.equal(ok(await gm.sb.from('encounters').select('turn').eq('id', enc.id).single()).turn, 2);
});
await step('Next turn pressed elsewhere is followed by the open tracker', async () => {
  ok(await gm.sb.from('encounters').update({ turn: 3 }).eq('id', enc.id)); await G.waitForSelector('li.cur:has-text("Tobin")'); await bar(T, 'Your turn!');
});
await step('removing whoever is acting at the end starts the next round', async () => {
  await G.locator('li.cur [data-rm]').click(); await G.click('#dlg button[value=yes]'); await bar(M, 'Round 2'); await bar(M, "Lurker's turn");
});
await step('the bar goes away when the fight ends', async () => { await G.click('#end'); await G.click('#dlg button[value=yes]'); await M.waitForFunction(() => document.querySelector('#vturn').hidden); });
await step('the map comes from this device on the next visit, and a sign-out removes it', async () => {
  assert.equal(M.downloads.length, 1); await M.reload(); await M.waitForFunction(() => document.querySelector('#vmap')?.naturalWidth > 0);
  assert.equal(M.downloads.length, 1); assert.match(await M.getAttribute('#vmap', 'src'), /^blob:/);
  const kept = () => M.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('7ds-files-')).length);
  assert.equal(await kept(), 1); await M.goto(BASE + '/campaigns/#/profile'); await M.click('#out'); await M.waitForSelector('#authform'); await M.waitForTimeout(500); assert.equal(await kept(), 0);
});
await step('a kept file is not shown once the server refuses it', async () => {
  await T.reload(); await T.waitForFunction(() => document.querySelector('#vmap')?.naturalWidth > 0);
  ok(await gm.sb.storage.from('files').remove([map])); await T.reload(); await T.waitForSelector('#vtitle:has-text("Harbor")'); await T.waitForTimeout(800);
  assert.equal(await T.locator('img#vmap').count(), 0);
});
await step('dice options fold away and whisper boxes show only for whispers', async () => {
  await go(G, 'table'); await G.waitForSelector('#droll'); assert.equal(await G.locator('#dvis').isVisible(), false);
  await G.click('[data-dmore]'); await G.click('.dopts summary'); assert.equal(await G.locator('#dwho').isVisible(), false);
  await G.selectOption('#dvis', 'whisper'); assert.equal(await G.locator('#dwho').isVisible(), true); assert.equal(await G.textContent('#dvisnow'), 'Whisper');
  await G.selectOption('#dvis', 'public'); assert.equal(await G.textContent('[data-dvis]'), 'Public'); await G.click('[data-dmore]');
});
await step('the DM starts a fight from the table; whoever is acting is lit, foes wait hidden on the map', async () => {
  const e2 = ok(await gm.sb.from('encounters').insert({ campaign_id: cid, name: 'Pier fight', status: 'prepared' }).select().single()), inn = (name, initiative, more) => ({ statblock: {}, public_name: null, member_user: null, ...fighter(name, initiative, more), encounter_id: e2.id });
  ok(await gm.sb.from('combatants').insert([inn('Mara', 15, { kind: 'pc', member_user: mara.id }), inn('Cutthroat', 12, { public_name: 'Sailor', statblock: { text: 'Knife. Stealth +4, hit for 1d4+2.', abilities: [{ name: 'Smoke', max: 1 }] } }), inn('Spy', 9, { hidden: true, statblock: { text: 'Dagger +5', abilities: [] } })]));
  ok(await gm.sb.from('vtt_tokens').insert({ board_id: board.id, campaign_id: cid, label: 'Mara', kind: 'pc', member_user: mara.id, x: 0.5, y: 0.7 }));
  assert.equal(await G.locator('#vfight').isVisible(), false); assert.equal(await G.locator('#vcard').isVisible(), false);
  await tab(G, 'enc'); await G.click('li:has-text("Pier fight") [data-start]');
  await G.waitForSelector('.fs-c.cur:has-text("Mara")'); await G.waitForSelector('.vtok.lit[aria-label="Mara"]'); await bar(T, "Mara's turn");
  await G.waitForSelector('.vtok.hid[aria-label="Sailor"]'); await G.waitForSelector('.vtok.hid[aria-label="Spy"]'); assert.equal(await T.locator('.vtok[aria-label="Sailor"]').count(), 0);
  await G.click('[data-foes]'); await T.waitForSelector('.vtok[aria-label="Sailor"]', { state: 'attached' }); assert.equal(await T.locator('.vtok[aria-label="Spy"]').count(), 0);
});
const foe = name => gm.sb.from('combatants').select('*').eq('name', name).single().then(ok), card2 = (p, text) => p.waitForSelector(`#vcard .fc-head:has-text("${text}")`), card = text => card2(G, text);
await step('Next turn, damage, conditions and limited abilities work from the card beside the map', async () => {
  await G.click('#vfight [data-next]'); await card('Cutthroat'); await bar(T, "Sailor's turn"); await G.waitForSelector('.vtok.lit[aria-label="Sailor"]');
  await G.fill('#vcard [data-amt]', '4'); await G.click('#vcard [data-hit]'); await G.waitForSelector('#vcard .fc-hp:has-text("6/10")'); assert.equal((await foe('Cutthroat')).hp, 6);
  await G.fill('#vcard [data-amt]', '1'); await G.click('#vcard [data-heal]'); await G.waitForSelector('#vcard .fc-hp:has-text("7/10")');
  await G.selectOption('#vcard [data-cond]', 'Prone'); await G.waitForSelector('#vcard [data-rmcond=Prone]'); assert.deepEqual((await foe('Cutthroat')).conditions, ['Prone']);
  await G.click('.fc-d summary'); await G.click('#vcard [data-use="0"]'); await G.waitForSelector('#vcard .fc-abil:has-text("1/1 used")'); assert.deepEqual((await foe('Cutthroat')).uses, { 0: 1 });
  // Two quick hits: the echo of the first does not bring its hit points back.
  for (const n of ['2', '1']) { await G.fill('#vcard [data-amt]', n); await G.click('#vcard [data-hit]'); await G.waitForFunction(() => document.querySelector('#vcard [data-amt]').value === ''); }
  await G.waitForTimeout(1500); assert.match(await G.textContent('#vcard .fc-hp'), /^4\/10/);
  // A half-typed amount survives a change made elsewhere.
  await G.fill('#vcard [data-amt]', '12'); await G.waitForTimeout(700); ok(await gm.sb.from('combatants').update({ hp: 9 }).eq('id', (await foe('Cutthroat')).id)); await G.waitForSelector('#vcard .fc-hp:has-text("9/10")');
  assert.equal(await G.inputValue('#vcard [data-amt]'), '12'); await G.fill('#vcard [data-amt]', '');
});
await step('dice in a stat block roll, and never give a hidden creature or its real name away', async () => {
  const lastRoll = async () => ok(await gm.sb.from('dice_rolls').select('*').eq('campaign_id', cid).order('created_at', { ascending: false }).limit(1))[0];
  await G.click('#vcard [data-roll="1d20+4"]'); await G.waitForSelector('#vcard [data-last] b'); let r = await lastRoll();
  assert.deepEqual([r.expression, r.visibility, r.as_name, r.label], ['1d20+4', 'public', 'Sailor', '']);
  await G.click('.vtok[aria-label="Spy"]'); await card('Spy'); assert.equal(await G.locator('#tf').count(), 0);
  await G.click('#vcard [data-roll="1d20+5"]'); await G.waitForSelector('#vcard [data-last] b'); r = await lastRoll(); assert.deepEqual([r.expression, r.visibility, r.label], ['1d20+5', 'gm', 'Dagger']);
});
await step('revealing a creature shows its token and keeps the turn; hiding does the opposite', async () => {
  await G.click('#vcard [data-hide]'); await T.waitForSelector('.vtok[aria-label="Spy"]', { state: 'attached' }); await G.waitForSelector('.fs-c.cur:has-text("Cutthroat")'); await G.waitForSelector('.fs-c:has-text("Spy")');
  await G.click('#vcard [data-hide]'); await tokGone(T, 'Spy'); await G.waitForSelector('.fs-hid:has-text("1 hidden")'); await bar(T, "Sailor's turn");
  await G.click('#vcard [data-back]'); await card('Cutthroat'); await G.screenshot({ path: `${SHOTS}/play-fight.png` });
});
await step('a token outside the fight still opens its settings', async () => {
  const o = ok(await gm.sb.from('vtt_tokens').insert({ board_id: board.id, campaign_id: cid, label: 'Barrel', kind: 'marker', x: 0.3, y: 0.7 }).select().single());
  await G.click('.vtok[aria-label="Barrel"] span'); await G.waitForSelector('#tf'); await G.click('#tcancel'); ok(await gm.sb.from('vtt_tokens').delete().eq('id', o.id));
});
await step('on a tablet and a phone the DM taps through a turn: nothing is covered or off the screen', async () => {
  for (const [w, h, rows] of [[1180, 820, 70], [820, 1180, 70], [390, 844, 70]]) {
    const P = await open(gm, { viewport: { width: w, height: h }, isMobile: true, hasTouch: true }); await go(P, 'table'); await card2(P, 'Cutthroat');
    if (await P.locator('#vcard.folded').count()) await P.tap('#vcard [data-fold]');
    await P.waitForTimeout(400); const bad = await P.evaluate(() => {
      const hit = s => { const e = document.querySelector(s), b = e.getBoundingClientRect(), t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return e.contains(t) && b.height >= 43 ? [] : [s + ' ' + Math.round(b.height)]; };
      return [...['#vfight [data-next]', '#vcard [data-hit]', '#vcard [data-heal]', '#vcard [data-cond]', '#vcard [data-hide]', '#vdice [data-dmini]', '[data-tab=scene]', '[data-tab=enc]'].flatMap(hit), ...(document.documentElement.scrollWidth > innerWidth ? ['page too wide'] : [])]; });
    assert.deepEqual(bad, [], w + ' wide'); assert.ok((await P.locator('.vtt-bar').boundingBox()).height <= rows, 'the bar stays on one line at ' + w);
    await P.fill('#vcard [data-amt]', '1'); const hp = (await foe('Cutthroat')).hp; await P.tap('#vcard [data-hit]'); await P.waitForSelector(`#vcard .fc-hp:has-text("${hp - 1}/10")`);
    await P.tap('[data-tab=enc]'); await P.waitForSelector('.fd-list li:has-text("Cutthroat")'); await P.waitForTimeout(300);
    if (w > 900) assert.ok((await P.locator('.vtt-bar').boundingBox()).height <= rows, 'and with a list open');
    await P.tap('.vtt-side [data-x]'); await P.waitForFunction(() => !document.querySelector('.panel-open')); await P.screenshot({ path: `${SHOTS}/play-gm-${w}.png` });
    pages.splice(pages.indexOf(P), 1); await P.context().close();
  }
});
await step('lists open over the map without moving it, nothing ends up behind the message bar, and an open chat lies over them', async () => {
  const box = sel => G.locator(sel).boundingBox(), under = () => G.evaluate(() => {
    const r = s => [...document.querySelectorAll(s)].filter(e => e.offsetParent || s === '.cwin').map(e => e.getBoundingClientRect()).filter(b => b.width);
    return ['#vdice', '#vcard', '.vtt-side'].filter(s => r(s).some(a => r('.cwin.min').some(b => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1))); });
  if (await G.locator('.panel-open').count()) await G.click('.vtt-side [data-x]');
  await G.waitForTimeout(300); const before = await box('#vboard'); await tab(G, 'party'); await G.waitForTimeout(400); assert.deepEqual(await box('#vboard'), before);
  const list = await box('.vtt-side'), map = await box('.vtt-map'); assert.ok(list.x > map.x && list.x + list.width < map.x + map.width, 'the list is on the map');
  await G.click('[data-dmore]'); await G.waitForTimeout(400); assert.deepEqual(await under(), []);
  const still = await box('#vdice'); await G.click('#cdockbtn'); await G.waitForTimeout(400); assert.deepEqual(await box('#vdice'), still);
  await G.click('.cdock-item'); await G.waitForSelector('.cwin:not(.cwin-list) textarea'); await G.waitForTimeout(400); assert.deepEqual(await box('#vdice'), still); /* (chats move nothing) */ await G.screenshot({ path: `${SHOTS}/play-room.png` });
  await G.click('.cwin:not(.cwin-list) [data-dock^=close]'); await G.click('[data-dmore]'); await G.click('.vtt-side [data-x]');
});
await step('the DM drags the lists, dice and creature card where they like; they open upward when low, and stay put', async () => {
  const box = sel => G.locator(sel).boundingBox(), near = (a, b, d = 6) => assert.ok(Math.abs(a - b) <= d, `${a} is not near ${b}`);
  const drag = async (sel, x, y) => { const b = await box(sel); await G.mouse.move(b.x + 40, b.y + b.height / 2); await G.mouse.down(); await G.mouse.move(b.x + 60, b.y + 30, { steps: 3 }); await G.mouse.move(x + 40, y + b.height / 2, { steps: 6 }); await G.waitForTimeout(80); await G.mouse.up(); await G.waitForTimeout(250); };
  const map = await box('.vtt-map'); await tab(G, 'enc'); await G.waitForSelector('.vtt-body .fd-list li'); await G.waitForTimeout(300); const usual = await box('.vtt-side');
  // Near the top: opens down from its title.
  await drag('.vtt-sidehead', map.x + 500, map.y + 40); let h = await box('.vtt-sidehead'), l = await box('.vtt-side'); near(h.x, map.x + 500); near(h.y, map.y + 40); near(l.y, h.y, 14);
  // At the bottom: the title stays under the pointer and the list opens upward.
  await drag('.vtt-sidehead', map.x + 500, map.y + map.height - 70); h = await box('.vtt-sidehead'); l = await box('.vtt-side'); near(h.y, map.y + map.height - 70, 45); assert.ok(l.y + l.height <= (await box('.cwin-list')).y, 'above the message bar'); assert.ok(l.y < h.y - 150, 'opened upward'); assert.ok(l.y >= map.y && l.y + l.height <= map.y + map.height);
  await G.screenshot({ path: `${SHOTS}/play-moved.png` });
  // Undocked, it stays open while docked lists come and go beside the buttons.
  const W = n => `.vtt-side[data-list=${n}]`, open = () => G.$$eval('.vtt-side', a => a.map(e => e.dataset.list).sort().join());
  await tab(G, 'boards'); await G.waitForTimeout(250); assert.equal(await open(), 'boards,enc'); near((await box(W('boards'))).x, usual.x); near((await box(W('enc') + ' .vtt-sidehead')).y, h.y);
  await tab(G, 'party'); await G.waitForTimeout(250); assert.equal(await open(), 'enc,party'); near((await box(W('party'))).x, usual.x);
  // The button undocks and docks; docking takes the place of the one that was there.
  await G.click(W('party') + ' [data-dock]'); await G.waitForTimeout(200); assert.ok((await box(W('party'))).x > usual.x + 200); await tab(G, 'boards'); await G.waitForTimeout(200); assert.equal(await open(), 'boards,enc,party');
  await G.screenshot({ path: `${SHOTS}/play-windows.png` });
  await G.click(W('party') + ' [data-dock]'); await G.waitForTimeout(200); assert.equal(await open(), 'enc,party'); near((await box(W('party'))).x, usual.x);
  // So does dropping it by the side buttons.
  await drag(W('party') + ' .vtt-sidehead', map.x + 700, map.y + 60); await tab(G, 'boards'); assert.equal(await open(), 'boards,enc,party'); await drag(W('party') + ' .vtt-sidehead', map.x + 80, map.y + 60); assert.equal(await open(), 'enc,party'); near((await box(W('party'))).x, usual.x); near((await box(W('party'))).y, usual.y);
  await G.click(W('party') + ' [data-x]'); assert.equal(await open(), 'enc');
  // The card and the dice move by their titles, without the title's buttons going off.
  const folded = await G.locator('#vcard.folded').count(); await drag('.fc-head', map.x + 90, map.y + 30); near((await box('.fc-head')).x, map.x + 90, 12); assert.equal(await G.locator('#vcard.folded').count(), folded);
  await drag('.vd-head', map.x + 90, map.y + map.height - 60); near((await box('#vdice')).x, map.x + 90, 12); const bar = (await box('.cwin-list')).y; let d0 = await box('#vdice'); assert.ok(d0.y + d0.height <= bar, 'the dice stay above the bar'); await G.click('[data-dmore]'); await G.waitForTimeout(250); const d = await box('#vdice'); assert.ok(d.y >= map.y && d.y + d.height <= bar && d.y < (await box('.vd-head')).y - 100, 'the dice open upward'); await G.click('[data-dmore]');
  await G.reload(); await G.waitForSelector('.fs-c'); await G.waitForSelector('.vtt-body .fd-list li'); /* (still open) */ await G.waitForTimeout(300); await G.waitForTimeout(400); near((await box('.vtt-sidehead')).y, h.y); near((await box('#vdice')).x, map.x + 90, 12);
  // One button puts everything back.
  await G.click('#vhome'); await G.waitForTimeout(250); const back = await box('.vtt-side'); near(back.x, usual.x); near(back.y, usual.y); assert.equal(await G.locator('#vhome').count(), 0); await G.click('.vtt-side [data-x]');
});
await step('initiative and removal in the Fight list, and the end of the fight, reach everyone', async () => {
  await tab(G, 'enc'); await G.fill('.fd-list li:has-text("Cutthroat") [data-ini]', '18'); await G.keyboard.press('Enter'); await G.waitForSelector('.fs-c:first-child:has-text("Cutthroat")'); await bar(T, "Sailor's turn");
  await G.click('.fd-list li:has-text("Spy") [data-rm]'); await G.click('#dlg button[value=yes]'); await G.waitForFunction(() => !document.querySelector('.fs-hid'));
  await G.click('[data-end]'); await G.click('#dlg button[value=yes]'); await G.waitForFunction(() => document.querySelector('#vfight').hidden && document.querySelector('#vcard').hidden); await T.waitForFunction(() => document.querySelector('#vturn').hidden);
  assert.equal(await G.locator('.vtok.lit').count(), 0); ok(await gm.sb.from('vtt_tokens').delete().eq('board_id', board.id)); await go(G, 'home'); await go(G, 'table'); await G.waitForSelector('#vtitle:has-text("Harbor")');
});
await step('the scene sits beside the map: decisions, outcome and a fight started from it without leaving', async () => {
  const node = (kind, title, parent_id, sort, content = {}) => gm.sb.from('adventure_nodes').insert({ campaign_id: cid, kind, title, parent_id, sort, content }).select().single().then(ok);
  const root = await node('adventure', 'Test tale', null, 0), next = await node('scene', 'The far shore', root.id, 1);
  const scene = await node('scene', 'Trouble on the pier', root.id, 0, { readaloud: ['The pier groans.'], checks: [{ dc: 13, skill: 'Perception', text: 'Spot the rope.' }], decisions: [{ option: 'Row away', next: next.id }], encounters: [{ name: 'Pier brawl', foes: [{ name: 'Masked captain', count: 1, ac: 14, hp: 20, init: 2, text: 'Saber +5, 1d8+3' }, { name: 'Deckhand', count: 2, ac: 11, hp: 8 }] }] });
  await tab(G, 'scene'); await G.waitForSelector('.vscene .readaloud:has-text("The pier groans.")'); await G.waitForSelector('.vscene:has-text("DC 13 Perception")');
  await G.fill('.vscene #outcome', 'The rope was cut.'); await G.waitForSelector('.vscene #psave:has-text("Saved")');
  await G.click('.vscene [data-launch]'); await G.fill('#lff [name=pub0]', 'Masked sailor'); await G.check('#lff [name=hid1]'); await G.click('#lff [value=go]');
  await G.waitForSelector('.fs-c.cur:has-text("Masked captain")'); await G.waitForSelector('.fs-hid:has-text("2 hidden")'); await bar(T, "Masked sailor's turn"); assert.match(G.url(), /\/table$/);
  await G.waitForSelector('.vtok.hid[aria-label="Masked sailor"]'); await G.waitForSelector('.vtok.hid[aria-label="Deckhand 2"]'); assert.equal(await T.locator('.vtok[aria-label^="Masked"], .vtok[aria-label^="Deckhand"]').count(), 0);
  assert.equal(await G.inputValue('.vscene #outcome'), 'The rope was cut.'); await G.screenshot({ path: `${SHOTS}/play-scene.png` });
  await G.click('.vscene [data-launch]'); await G.waitForSelector('.toast:has-text("already running")'); assert.equal(await G.locator('#lff').isVisible(), false);
  await tab(G, 'enc'); await G.click('[data-end]'); await G.click('#dlg button[value=yes]'); await G.waitForFunction(() => document.querySelector('#vfight').hidden);
  // Prepared for later, it waits in the Fight list.
  await tab(G, 'scene'); await G.click('.vscene [data-launch]'); await G.click('#lff [value=keep]'); await tab(G, 'enc'); await G.waitForSelector('.vtt-body li:has-text("Pier brawl") [data-start]'); assert.equal(await G.locator('#vfight').isVisible(), false);
  await tab(G, 'scene'); await G.click('.vscene [data-choose="0"]'); await G.waitForSelector('.vscene article h2:has-text("The far shore")');
  const p = ok(await gm.sb.from('scene_progress').select('*').eq('node_id', scene.id).single()); assert.deepEqual([p.status, p.outcome, p.decisions[0].text], ['in_progress', 'The rope was cut.', 'Row away']);
  assert.equal(ok(await gm.sb.from('campaigns').select('current_node').eq('id', cid).single()).current_node, next.id);
  ok(await gm.sb.from('vtt_tokens').delete().eq('board_id', board.id)); await go(G, 'home'); await go(G, 'table'); await G.waitForSelector('#vtitle:has-text("Harbor")');
});
await step('a live update does not swallow a click or forget a chosen file in the DM\'s panel', async () => {
  await tab(G, 'tokens'); await G.waitForSelector('#tparty');
  const b = await G.locator('#tparty').boundingBox(); await G.mouse.move(b.x + 20, b.y + 10); await G.mouse.down();
  ok(await gm.sb.from('vtt_boards').update({ name: 'Harbor by night' }).eq('id', board.id)); await G.waitForSelector('#vtitle:has-text("Harbor by night")'); await G.waitForTimeout(500);
  await G.mouse.up(); await G.waitForSelector('[data-t]:has-text("Mara")');
  await tab(G, 'models'); await G.waitForSelector('#mup', { state: 'attached' }); await G.setInputFiles('#mup input[type=file]', { name: 'Pier.glb', mimeType: '', buffer: Buffer.from('x') });
  ok(await gm.sb.from('vtt_boards').update({ name: 'Harbor' }).eq('id', board.id)); await G.waitForFunction(() => /^Harbor$/.test(document.querySelector('#vtitle').textContent.trim())); await G.waitForTimeout(600);
  assert.equal(await G.$eval('#mup input[type=file]', i => i.files.length), 1);
});
await step('each change at the table reaches players and a second DM window without loading everything again', async () => {
  const G2 = await open(gm), all = [T, G, G2], glb = `${cid}/gm/pier-${run}.glb`;
  const model = ok(await gm.sb.from('vtt_models').insert({ campaign_id: cid, name: 'Building - Pier', path: glb, bytes: 10 }).select().single());
  for (const p of [G, G2, T]) { await go(p, 'home'); await go(p, 'table'); await p.waitForSelector('#vtitle:has-text("Harbor")'); }
  await tab(G2, 'tokens'); await G.waitForTimeout(3500); // connected, and the after-connection check is done
  const quiet = async (label, fn, seen, may = []) => {
    for (const p of all) p.lists.length = 0;
    await fn(); for (const p of all) await seen(p); await G.waitForTimeout(500);
    for (const p of all) assert.deepEqual(p.lists.filter(x => !may.includes(x)), [], label);
  };
  const tok = (p, label, n = 1) => p.waitForFunction(([l, n]) => document.querySelectorAll(`.vtok[aria-label="${l}"]`).length === n, [label, n], { timeout: 8000 });
  let t, prop;
  await quiet('add a token', async () => { t = ok(await gm.sb.from('vtt_tokens').insert({ board_id: board.id, campaign_id: cid, label: 'Gull', kind: 'npc', x: 0.2, y: 0.2 }).select().single()); }, p => tok(p, 'Gull'));
  await G2.waitForSelector('.vtt-body [data-t]:has-text("Gull")');
  await quiet('move a token', async () => { ok(await gm.sb.from('vtt_tokens').update({ x: 0.8 }).eq('id', t.id)); }, p => p.waitForFunction(() => { const b = document.querySelector('.vtok[aria-label="Gull"]').getBoundingClientRect(), v = document.querySelector('#vin').getBoundingClientRect(); return Math.abs((b.left + b.width / 2 - v.left) / v.width - 0.8) < 0.02; }));
  await quiet('rename a board', async () => { ok(await gm.sb.from('vtt_boards').update({ name: 'Old harbor' }).eq('id', board.id)); }, p => p.waitForSelector('#vtitle:has-text("Old harbor")'), ['vtt_boards']);
  await quiet('fog', async () => { ok(await gm.sb.from('vtt_boards').update({ fog: true, reveals: [{ x: 0, y: 0, w: 0.5, h: 1 }] }).eq('id', board.id)); },
    p => p.waitForFunction(() => { const c = document.querySelector('#vfog'), a = x => c.getContext('2d').getImageData(c.width * x, c.height / 2, 1, 1).data[3]; return a(0.25) === 0 && a(0.75) > 0; }), ['vtt_boards']);
  // Scenery brings its model only to a browser that doesn't know it yet, once.
  for (const p of all) p.lists.length = 0;
  prop = ok(await gm.sb.from('vtt_props').insert({ board_id: board.id, campaign_id: cid, model_id: model.id }).select().single()); await G.waitForTimeout(1200);
  assert.deepEqual([T.lists, G.lists, G2.lists], [['vtt_models'], [], []]);
  await quiet('move scenery', async () => { ok(await gm.sb.from('vtt_props').update({ x: 0.3 }).eq('id', prop.id)); }, async () => {});
  // Hiding and removing in one DM window reaches everyone, the other DM window too.
  await tab(G, 'tokens'); await G.click(`[data-vis="${t.id}"]`); await tok(T, 'Gull', 0); await G2.waitForSelector('.vtok.hid[aria-label="Gull"]');
  await G.click(`[data-vis="${t.id}"]`); await tok(T, 'Gull');
  await G.click('.vtok[aria-label="Gull"]', { button: 'right' }); await G.click('#vctx button:has-text("Remove token")'); await G.click('#dlg button[value=yes]'); for (const p of all) await tok(p, 'Gull', 0);
  // Two quick fog strokes: neither is lost to the echo of the first.
  await G.evaluate(() => { document.querySelector('[data-tool=reveal]').click(); document.querySelector('[data-shape=box]').click(); });
  const v = await G.locator('#vin').boundingBox(), drag = async (a, b) => { await G.mouse.move(v.x + v.width * a, v.y + v.height * 0.2); await G.mouse.down(); await G.mouse.move(v.x + v.width * b, v.y + v.height * 0.4, { steps: 4 }); await G.mouse.up(); };
  await drag(0.6, 0.65); await drag(0.7, 0.75); await drag(0.8, 0.85); await G.waitForTimeout(1200);
  assert.equal(ok(await gm.sb.from('vtt_boards').select('reveals').eq('id', board.id).single()).reveals.length, 4);
});
await step('changes made while a player was offline show up when they are back', async () => {
  await T.context().setOffline(true); await T.waitForTimeout(500);
  ok(await gm.sb.from('vtt_tokens').insert({ board_id: board.id, campaign_id: cid, label: 'Storm crow', kind: 'npc' }));
  await T.context().setOffline(false); await T.waitForSelector('.vtok[aria-label="Storm crow"]', { timeout: 60000, state: 'attached' });
});
await step('on a phone the chat is in the bar at the bottom', async () => { const b = await T.locator('#pbar [data-p=chat]').boundingBox(); assert.ok(b.width < 120, 'width ' + b.width); });
assert.deepEqual(errors, []); await browser.close(); console.log('all ok');
