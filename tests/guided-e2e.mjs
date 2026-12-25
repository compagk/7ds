// Browser check of the guided run: steps, counters, pause, detours and return, as a page and beside the
// map, with fights from the adventure sized for the party. Uses a made-up adventure; needs the local
// stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node guided-e2e.mjs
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
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/guided-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

const gm = await account('Keeper'), crew = [await account('Mara'), await account('Tobin'), await account('Isla')];
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Guided test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of crew) {
  ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
  const ch = ok(await p.sb.from('characters').insert({ id: 'g' + p.email.split('@')[0], owner: p.id, name: 'Sailor ' + p.email.split('-')[0], data: { name: 'Sailor ' + p.email.split('-')[0], level: 3 } }).select().single());
  ok(await p.sb.rpc('select_character', { p_campaign: cid, p_char: ch.id }));
}
const map = `${cid}/gm/map-${run}.jpg`;
ok(await gm.sb.storage.from('files').upload(map, new Blob([fs.readFileSync(new URL('../assets/art/map.jpg', import.meta.url))], { type: 'image/jpeg' }), { contentType: 'image/jpeg' }));
ok(await gm.sb.from('handouts').insert({ campaign_id: cid, title: 'A torn letter', body: 'Come at midnight.', audience: 'gm' }));
const node = async (parent_id, sort, kind, title, content = {}) => ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, parent_id, sort, kind, title, content }).select('id').single()).id;
const crop = { x: 0.1, y: 0.1, w: 0.6, h: 0.6 }, pier = { name: 'The pier', path: map, crop, grid: 20, fog: false, start: [0.3, 0.6] };
const root = await node(null, 0, 'adventure', 'Test voyage'), act1 = await node(root, 0, 'chapter', 'Act one');
const one = await node(act1, 0, 'scene', 'The pier', { page: 1, source: 'test', readaloud: ['Salt wind and gulls.'],
  run: { time: '20 minutes', goal: 'Get them aboard.', back: 'The bell rings twice for boarding.', steps: [
    { title: 'Open on the pier', do: 'Ask what each of them carries.', read: true, show: ['A torn letter'] },
    { title: 'Win the crowd', do: 'Every idea counts.', challenge: { name: 'Calm the crowd', need: 3, fail: 2, dc: '13' } },
    { title: 'Thugs step out', do: 'They want the letter.', board: pier, fight: 'Thugs on the pier' }],
  off: [{ if: 'They follow the thief', do: 'The trail leads to the warehouse.', page: 2 }], next: [{ label: 'Board the ship', page: 3 }] },
  encounters: [{ name: 'Thugs on the pier', text: 'They run at half strength.', board: pier, foes: [{ name: 'Thug', count: 3, ac: 12, hp: 20, cr: 1, init: 1, text: 'Club +4', at: [[0.2, 0.2], [0.3, 0.2], [0.4, 0.2]], size: { 3: { hp: 15, count: 2 }, 5: { count: 4 } } }, { name: 'Boss', count: 0, ac: 14, hp: 40, cr: 2, squares: 2, size: { 6: { count: 1 } } }] }] });
const two = await node(act1, 1, 'scene', 'The warehouse', { page: 2, source: 'test', summary: 'Crates and a cat.', prep: 'Decide what is in the crates.' });
const three = await node(act1, 2, 'scene', 'The ship', { page: 3, source: 'test', readaloud: ['The deck rolls.'] });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pages = [];
async function open(who, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 }, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const at = (p, t) => p.waitForSelector(`.gr-step h3:text-is("${t}")`, { timeout: 8000 });
const scene = (p, t) => p.waitForSelector(`.grun header h2:text-is("${t}")`, { timeout: 8000 });
const state = async () => JSON.parse(ok(await gm.sb.from('gm_notes').select('body').eq('campaign_id', cid).eq('subject_id', 'guided-run').single()).body);
const G = await open(gm);

await step('starts at the first scene, with its words to read aloud', async () => { await go(G, 'guided'); await at(G, 'Open on the pier'); assert.match(await G.textContent('.gr-step'), /Salt wind and gulls/); });
await step('Next, and the counters keep their numbers', async () => {
  await G.click('[data-next]'); await at(G, 'Win the crowd');
  for (let i = 0; i < 3; i++) await G.click('[data-mark="s,1"]');
  assert.match(await G.textContent('.gr-end'), /They did it/); await G.waitForTimeout(700); await G.reload(); await at(G, 'Win the crowd'); assert.equal(await G.locator('.gr-dots i.s.on').count(), 3);
});
await step('pause keeps a note and the place', async () => {
  await G.click('[data-pause]'); await G.fill('#grnote', 'Mid-speech'); await G.waitForTimeout(700); await G.reload();
  await G.waitForSelector('.gr-pause'); assert.equal(await G.inputValue('#grnote'), 'Mid-speech'); await G.click('[data-resume]'); await at(G, 'Win the crowd');
});
await step('a detour to another scene and one inside it, then back step by step', async () => {
  await G.click('.gr-foot [data-mode=off]'); assert.match(await G.textContent('.gr-nudge'), /bell rings twice/);
  await G.click('.gr-off summary:has-text("follow the thief")'); await G.click('[data-offgo="0"]'); await scene(G, 'The warehouse');
  assert.equal(ok(await gm.sb.from('campaigns').select('current_node').eq('id', cid).single()).current_node, two);
  await G.click('.gr-foot [data-mode=off]'); await G.fill('#grfree input', 'The cat’s owner'); await G.click('#grfree button'); await G.waitForSelector('h2:has-text("The cat’s owner")');
  await G.fill('#grfreenote', 'Wants the cat back'); await G.waitForTimeout(700); assert.equal((await state()).at.notes, 'Wants the cat back');
  await G.click('.gr-bar [data-return]'); await scene(G, 'The warehouse'); await G.click('.gr-bar [data-return]'); await scene(G, 'The pier'); await at(G, 'Win the crowd');
  assert.equal(await G.locator('.gr-bar').count(), 0);
});
await step('at the table: the same step, beside the map', async () => {
  await G.click('[data-next]'); await at(G, 'Thugs step out'); await G.click('#grtable'); await G.waitForSelector('.vguide .grun'); await at(G, 'Thugs step out');
  assert.match(await G.textContent('.gr-fight'), /2 × Thug/); assert.match(await G.textContent('.gr-fight'), /15 HP/); assert.doesNotMatch(await G.textContent('.gr-fight'), /Boss/);
});
await step('one tap puts the step’s map on the table, another the party on its spot', async () => {
  await G.click('[data-map]'); await G.waitForSelector('[data-map][disabled]'); await G.click('[data-party]'); await G.waitForFunction(() => document.querySelectorAll('.vtok').length === 3);
  const t = ok(await gm.sb.from('vtt_tokens').select('x,y').eq('campaign_id', cid)); assert(t.every(k => k.x > 0.1 && k.x < 0.7 && k.y > 0.5 && k.y < 0.7), JSON.stringify(t));
  assert.equal(await G.locator('[data-party]').count(), 0);
});
await step('the fight starts from the step, sized for three, with foes on their spots', async () => {
  await G.click('.gr-fight [data-fight]'); await G.waitForSelector('#dlg[open]'); await G.screenshot({ path: `${SHOTS}/guided-launch.png` });
  await G.locator('#dlg button.primary, #dlg button[value=ok]').first().click();
  for (let i = 0; i < 40 && ok(await gm.sb.from('vtt_tokens').select('id').eq('campaign_id', cid).neq('kind', 'pc')).length < 2; i++) await G.waitForTimeout(200);
  const foes = ok(await gm.sb.from('vtt_tokens').select('x,y,hidden').eq('campaign_id', cid).neq('kind', 'pc').order('x'));
  assert.deepEqual(foes.map(f => [+(+f.x).toFixed(2), +(+f.y).toFixed(2), f.hidden]), [[0.2, 0.2, true], [0.3, 0.2, true]]);
  await G.screenshot({ path: `${SHOTS}/guided-table.png` });
});
await step('opening another scene elsewhere asks before following', async () => {
  const H = await G.context().newPage(); pages.push(H); await go(H, 'adventure/' + two); await H.waitForSelector('.pagehead, h1');
  if (!await G.locator('.vtt-tabs [data-tab=guide].on').count()) await G.click('[data-tab=guide]');
  await G.waitForSelector('.gr-bar:has-text("You opened")'); await G.click('[data-stay]'); await G.waitForFunction(() => !document.querySelector('.gr-bar')); await at(G, 'Thugs step out');
  // Two windows show the same step.
  await go(H, 'guided'); await at(H, 'Thugs step out'); await H.click('[data-step="0"]'); await at(G, 'Open on the pier'); await H.click('[data-step="2"]'); await at(G, 'Thugs step out'); await H.close();
});
await step('a handout from a step goes to the players', async () => {
  const P = await open(crew[0]); await go(P, 'table'); await P.waitForSelector('#vmap'); await G.click('[data-step="0"]'); await at(G, 'Open on the pier');
  await G.click('[data-show]'); await P.waitForSelector('text=Come at midnight.', { timeout: 8000 });
  await go(P, 'guided'); await P.waitForTimeout(800); assert.equal(await P.locator('.grun').count(), 0); // players have no guided run
  await P.close(); pages.splice(pages.indexOf(P), 1);
});
await step('the last step leads on, and the scene is done', async () => {
  await G.keyboard.press('Escape'); await go(G, 'guided'); await at(G, 'Open on the pier'); await G.click('[data-step="2"]'); await G.click('.gr-ways button:has-text("Board the ship")'); await scene(G, 'The ship');
  assert.equal(ok(await gm.sb.from('scene_progress').select('status').eq('node_id', one).single()).status, 'completed'); await G.waitForTimeout(600); assert.equal((await state()).at.node, three);
});
await step('a scene without steps of its own still has some', async () => { await G.click('.gr-foot [data-mode=off]'); await G.selectOption('#grpick', two); await G.click('[data-pickgo]'); await scene(G, 'The warehouse'); assert.equal(await G.locator('.gr-steps li').count(), 2); });
await step('every fight of the adventure is on the Encounters page', async () => { await go(G, 'encounters'); await G.waitForSelector('#storyf li:has-text("Thugs on the pier")'); assert.match(await G.textContent('#storyf'), /2 × Thug/); });
await step('steps can be edited as text without losing their maps and fights', async () => {
  await go(G, 'adventure/' + one); await G.click('#editn'); await G.waitForSelector('#dlg textarea[name=steps]');
  const t = await G.inputValue('#dlg textarea[name=steps]'); await G.fill('#dlg textarea[name=steps]', t.replace('They want the letter.', 'They want the ring.')); await G.locator('#dlg button.primary').first().click();
  await G.waitForSelector('#dlg[open]', { state: 'detached' }).catch(() => {});
  const c = ok(await gm.sb.from('adventure_nodes').select('content').eq('id', one).single()).content;
  assert.equal(c.run.steps[2].do, 'They want the ring.'); assert.equal(c.run.steps[2].fight, 'Thugs on the pier'); assert.equal(c.run.goal, 'Get them aboard.'); assert.equal(c.encounters[0].foes[1].count, 0); assert(c.encounters[0].foes[0].size);
});
await step('Back goes from a scene to the one before it, all the way to the first page', async () => {
  await go(G, 'guided'); await scene(G, 'The warehouse'); while (await G.locator('.gr-bar [data-return]').count()) { await G.click('.gr-bar [data-return]'); await G.waitForTimeout(300); }
  await scene(G, 'The ship'); await G.click('[data-step="0"]'); await G.waitForSelector('[data-step="0"].on');
  await G.click('[data-prev]'); await scene(G, 'The pier'); await at(G, 'Thugs step out');
  for (const t of ['Win the crowd', 'Open on the pier']) { await G.click('[data-prev]'); await at(G, t); }
  assert.equal(await G.locator('[data-prev]:disabled').count(), 1);
});
await step('any page can be opened, paused or not, without marking anything done', async () => {
  const done = async () => JSON.stringify(ok(await gm.sb.from('scene_progress').select('node_id,status').eq('campaign_id', cid).order('node_id'))), was = await done();
  await G.click('[data-pause]'); await G.waitForSelector('.gr-pause'); await G.waitForFunction(() => document.querySelectorAll('#grpages option').length > 5);
  assert.deepEqual(await G.locator('#grpages optgroup').evaluateAll(a => a.map(x => [x.label, x.children.length])), [['Act one › The pier', 3], ['Act one › The warehouse', 2], ['Act one › The ship', 1]]); assert.equal(await G.locator('#grpages option:has-text("⚓")').count(), 0);
  await G.selectOption('#grpages', one + ':2'); await at(G, 'Thugs step out'); assert.equal(await G.locator('.gr-pause').count(), 1); await G.click('[data-resume]'); await G.waitForSelector('.gr-pause', { state: 'detached' });
  await G.selectOption('#grpages', two + ':0'); await scene(G, 'The warehouse');
  await G.selectOption('#grpages', three + ':0'); await scene(G, 'The ship'); assert.equal(await G.locator('.gr-bar [data-return]').count(), 0);
  await G.click('[data-prev]'); await scene(G, 'The warehouse'); await G.click('[data-prev]'); await at(G, 'Thugs step out'); assert.equal(await done(), was);
});
const shut = async p => { await p.waitForTimeout(500); pages.splice(pages.indexOf(p), 1); await p.close(); };
const fresh = async (page = 'guided') => { const p = await G.context().newPage(); pages.push(p); p.on('pageerror', e => errors.push(e.message)); await go(p, page); return p; };
await step('End session keeps the page; opened anew, the guide goes back to it', async () => {
  await G.click('[data-prev]'); await at(G, 'Win the crowd'); await G.click('[data-end]'); await G.waitForSelector('.gr-kept'); await G.screenshot({ path: `${SHOTS}/guided-ended.png` });
  await G.click('[data-next]'); await at(G, 'Thugs step out'); await G.waitForTimeout(500);
  let H = await fresh(); await at(H, 'Thugs step out'); await shut(H); // a second window is the same sitting,
  await go(G, 'home'); await G.waitForTimeout(300); await go(G, 'guided'); await at(G, 'Thugs step out'); // and so is another page
  H = await fresh(); await at(H, 'Thugs step out'); await G.reload(); await at(G, 'Win the crowd'); await shut(H); // a reload is not, whatever else is open
  await G.goto('about:blank'); H = await fresh(); await at(H, 'Win the crowd'); assert.match(await H.textContent('.gr-bar'), /gone on to The pier, step 3/); await H.screenshot({ path: `${SHOTS}/guided-reopened.png` });
  await H.reload(); await at(H, 'Win the crowd'); await H.click('[data-goon]'); await at(H, 'Thugs step out'); await H.waitForTimeout(500); await H.reload(); await at(H, 'Win the crowd');
  await shut(H); H = await fresh(); await at(H, 'Win the crowd'); await shut(H);
});
await step('left open since the last session, it goes back too', async () => {
  const H = await fresh(); await at(H, 'Win the crowd'); await H.click('[data-next]'); await at(H, 'Thugs step out'); await H.waitForTimeout(500);
  await H.evaluate(() => { const now = Date.now; Date.now = () => now() + 7 * 3600e3; document.dispatchEvent(new Event('visibilitychange')); });
  await at(H, 'Win the crowd'); await shut(H);
});
await step('with a session running, either End session keeps the page and opens the recap', async () => {
  const s = ok(await gm.sb.from('campaign_sessions').insert({ campaign_id: cid, number: 1, title: '', starts_at: new Date().toISOString(), started_at: new Date().toISOString(), status: 'live' }).select().single());
  let H = await fresh('table'); await H.waitForSelector('#vmap'); await H.waitForTimeout(1500); if (!await H.locator('.vguide').count()) await H.click('[data-tab=guide]'); await at(H, 'Win the crowd');
  await H.click('.grun [data-prev]'); await at(H, 'Open on the pier'); await H.click('.grun [data-end]'); await H.waitForSelector('#esf'); assert.equal((await state()).saved.at.step, 0); await H.click('#esf button:has-text("Keep playing")');
  await H.click('.grun [data-next]'); await at(H, 'Win the crowd'); await H.click('.grun [data-next]'); await at(H, 'Thugs step out');
  await H.screenshot({ path: `${SHOTS}/guided-table-end.png` }); await H.click('[data-tab=party]'); await H.click('#vsession'); await H.waitForSelector('#esf'); await H.click('#esf button.primary'); await H.waitForSelector('#esf', { state: 'hidden' });
  assert.equal((await state()).saved.at.step, 2); assert.equal(ok(await gm.sb.from('campaign_sessions').select('status').eq('id', s.id).single()).status, 'ended'); await shut(H);
  // Every page where a session was ended has its anchor in the list, and the newest says that the guide opens there.
  H = await fresh(); await at(H, 'Thugs step out'); await H.waitForFunction(() => document.querySelectorAll('#grpages option').length > 5);
  const names = await H.locator('#grpages option').allTextContents(); assert.deepEqual(names.slice(0, 3), ['⚓ 1. Open on the pier', '⚓ 2. Win the crowd', '⚓ 3. Thugs step out (opens here)']); assert(!names.slice(3).some(n => /⚓|opens here/.test(n)));
  await H.screenshot({ path: `${SHOTS}/guided-list.png` }); await shut(H);
  // A reload at the table goes back there too, and ending from the bar then does not lose the page they had got to.
  ok(await gm.sb.from('campaign_sessions').update({ status: 'live' }).eq('id', s.id));
  const guide = async () => { await H.waitForSelector('#vmap'); await H.waitForTimeout(1500); if (!await H.locator('.vguide').count()) await H.click('[data-tab=guide]'); };
  H = await fresh('table'); await guide(); await at(H, 'Thugs step out'); await H.click('.grun [data-prev]'); await at(H, 'Win the crowd'); await H.waitForTimeout(500); await H.reload(); await guide(); await at(H, 'Thugs step out');
  await H.click('#vsession'); await H.waitForSelector('#esf'); await H.click('#esf button.primary'); await H.waitForSelector('#esf', { state: 'hidden' });
  assert.equal((await state()).at.step, 1); await H.click('[data-goon]'); await at(H, 'Win the crowd'); await shut(H);
});
await step('it fits a phone', async () => {
  const P = await open(gm, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const page of ['guided', 'table']) { await go(P, page); if (page === 'table') { await P.waitForSelector('#vmap'); if (!await P.locator('[data-tab=guide]').isVisible()) await P.click('button:has-text("🧰")'); await P.click('[data-tab=guide]'); } await P.waitForSelector('.grun header'); await P.waitForTimeout(400);
    assert.equal(await P.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false); await P.screenshot({ path: `${SHOTS}/guided-phone-${page}.png` }); }
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good');
