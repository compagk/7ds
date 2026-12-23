// Browser check of "Ask GM assist": right-click for the DM who is the administrator, nothing for
// anyone else. The assistant itself (claude.ai) is replaced by a blank page, or by a copy of it from
// ASSISTANT=<folder of its site files>, which then also checks the paste and what Claude is sent.
// Needs the local stack, psql and the web server.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node ask-e2e.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', SITE = process.env.ASSISTANT;
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY }, DB = process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), pl = await account('Mara'), gm2 = await account('Second');
execFileSync('psql', [DB, '-qc', `insert into public.platform_admins(user_id) values ('${gm.id}'), ('${pl.id}')`]);
const camp = async (u, name) => ok(await u.sb.rpc('create_campaign', { p_name: name, p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const cid = await camp(gm, 'Ask test'), cid2 = await camp(gm2, 'Other test');
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await pl.sb.rpc('join_campaign', { p_code: inv.code }));
ok(await pl.sb.from('characters').insert({ owner: pl.id, id: 'ask1', name: 'Brine', data: { id: 'ask1', setup: true, name: 'Brine', people: 'Human', level: 3, abilities: { STR: 12, DEX: 12, CON: 12, INT: 10, WIS: 10, CHA: 10 }, conditions: [], disciplines: [], weapons: [], coins: {}, gear: [], godshards: [] } }));
ok(await pl.sb.rpc('select_character', { p_campaign: cid, p_char: 'ask1' }));
const node = async (kind, title, parent = null, content = {}) => ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, kind, title, parent_id: parent, content, sort: 0 }).select().single()).id;
const scene = await node('scene', 'A Sticky Trail', await node('adventure', 'Jam'), { summary: 'Old Quill waits by the door.' });
ok(await gm.sb.from('campaigns').update({ current_node: scene }).eq('id', cid));
const add = (c, u, r) => u.sb.from('codex').insert({ campaign_id: c, audience: 'party', ...r }).select().single().then(ok);
const npc = await add(cid, gm, { kind: 'npc', name: 'Old Quill', summary: 'Keeps bees on Plum Isle.\nMy question: is this a trick?' });
await add(cid, gm, { kind: 'quest', name: 'The Empty Pantry', status: 'active', summary: 'Old Quill lost his jam.' }); await add(cid2, gm2, { kind: 'npc', name: 'Old Quill', summary: 'Keeps bees.' });
ok(await gm.sb.from('gm_notes').insert({ campaign_id: cid, subject_type: 'codex', subject_id: npc.id, title: '', body: 'He ate the jam himself.' }));
ok(await gm.sb.from('gm_notes').insert({ campaign_id: cid, subject_type: 'campaign', title: 'Plans', body: 'Old Quill returns. The bees are not bees.' }));
ok(await gm.sb.from('scene_progress').insert({ campaign_id: cid, node_id: scene, decisions: [{ text: 'They followed the crumbs', at: new Date().toISOString() }] }));
ok(await gm.sb.from('campaign_sessions').insert({ campaign_id: cid, number: 1, title: 'First bite', status: 'ended', starts_at: new Date(Date.now() - 864e5).toISOString(), recap: 'They found an empty jar.' }));
const enc = ok(await gm.sb.from('encounters').insert({ campaign_id: cid, name: 'Wasps', status: 'active', round: 2, started_at: new Date().toISOString() }).select().single());
ok(await gm.sb.from('combatants').insert({ encounter_id: enc.id, campaign_id: cid, name: 'Wasp Queen', hp: 9, hp_max: 20, conditions: ['Prone'] }));
const board = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Bee yard' }).select().single());
ok(await gm.sb.from('vtt_tokens').insert({ board_id: board.id, campaign_id: cid, label: 'Old Quill', kind: 'npc', x: 0.5, y: 0.5 })); ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board.id }));

const browser = await chromium.launch(); let P;
const FAKE = `window.sent=[];const sample=async(input,o)=>{sent.push(input);o.onText({text:'A **bee** answer.'});return{text:'A **bee** answer.'}};sample.limits=async()=>({});const D=JSON.parse(localStorage.fakedb||'{}'),L=[],snap=(id,v)=>({id,exists:!!v,data:()=>v,metadata:{fromCache:false}}),put=()=>{localStorage.fakedb=JSON.stringify(D);L.forEach(f=>f())},db={doc:p=>({set:async v=>{D[p]=v;put()},delete:async()=>{delete D[p];put()},onSnapshot:f=>f(snap(p,D[p]))}),collection:c=>{const o={orderBy:()=>o,limit:()=>o,onSnapshot:f=>{const g=()=>f({docs:Object.entries(D).filter(([k])=>k.startsWith(c+'/')).map(([k,v])=>snap(k.slice(c.length+1),v)),metadata:{fromCache:false}});L.push(g);setTimeout(g,300)}};return o}};window.claude={use:async n=>n==='sample'?sample:n==='db'?db:null};`;
const enter = async u => {
  const c = await browser.newContext({ viewport: { width: 1360, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  await c.route('https://claude.ai/**', r => {
    const f = new URL(r.request().url()).pathname.split('/').pop(), file = SITE && path.join(SITE, /\./.test(f) ? f : 'index.html');
    if (!file) return r.fulfill({ contentType: 'text/html', body: '<title>assistant</title>' });
    const body = fs.readFileSync(file); r.fulfill({ contentType: { js: 'text/javascript', css: 'text/css', json: 'application/json', jpg: 'image/jpeg' }[file.split('.').pop()] || 'text/html', body: file.endsWith('.html') ? String(body).replace('</head>', `<script>${FAKE}</script></head>`) : body });
  });
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const go = (...p) => P.goto(`${BASE}/campaigns/#/c/${p.join('/')}`);
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await P.screenshot({ path: `${SHOTS}/ask-fail.png` }); await browser.close(); throw e; } };
const items = () => P.$$eval('#vctx [role=menuitem]', b => b.map(x => x.textContent.trim()));
const clip = () => P.evaluate(() => navigator.clipboard.readText());
const rclick = async (s, o = {}) => { await P.locator(s).first().click({ button: 'right', ...o }); await P.waitForSelector('#vctx'); };
const ask = async () => { await P.waitForTimeout(400); await P.click('#vctx [role=menuitem]:text("Ask GM assist")'); await P.waitForSelector('#toasts .toast >> text=Copied'); return clip(); };
let win;

P = await enter(gm);
await step('an entry of the codex, with its secret note and how the campaign stands', async () => {
  await go(cid, 'codex/npc'); await rclick('#x-' + npc.id + ' .prose'); assert.deepEqual(await items(), ['🧙 Ask GM assist']); await P.screenshot({ path: `${SHOTS}/ask-menu.png` });
  const popup = P.waitForEvent('popup'), t = await ask(); win = await popup; assert.match(win.url(), /^https:\/\/claude\.ai\/artifact\/\w+#ask$/);
  assert.equal(t.split('\n')[0], 'From the campaign site');
  for (const s of ['Campaign: Ask test', 'Brine (Human, level 3', '## Current scene: A Sticky Trail\nOld Quill waits', '## Fight under way: Wasps, round 2\n- Wasp Queen 9/20 HP Prone', '## Connected to it\n- The Empty Pantry (quest, active)', 'The bees are not bees', '## Last recap: session 1 First bite\nThey found', 'A Sticky Trail: They followed the crumbs', '\nAbout: Old Quill\n', 'Keeps bees on Plum Isle.', 'He ate the jam himself.']) assert.ok(t.includes(s), s + '\n' + t);
  assert.ok(!/Edit|Mara|Keeper/.test(t), t);
});
if (SITE) await step('pasting it into the assistant and asking', async () => {
  await win.waitForSelector('#pasteHint.now >> text=Command + V'); await win.setViewportSize({ width: 420, height: 640 }); await win.screenshot({ path: `${SHOTS}/ask-hint.png` }); await win.bringToFront(); await win.locator('#q').focus();
  await win.keyboard.press('Control+v'); await win.waitForSelector('#brought >> text=Old Quill'); assert.ok(await win.locator('#pasteHint').isHidden()); assert.equal(await win.inputValue('#q'), ''); await win.screenshot({ path: `${SHOTS}/ask-pasted.png` });
  await win.click('#send'); await win.waitForSelector('#status >> text=What do you want to know');
  await win.fill('#q', 'What does he hide?'); await win.keyboard.press('Enter'); await win.waitForSelector('.answer >> text=bee answer');
  const sent = await win.evaluate(() => window.sent[0].at(-1).content); assert.ok(sent.includes('He ate the jam himself.') && sent.endsWith('My question: What does he hide?'));
  assert.ok((await win.locator('.you').innerText()).startsWith('What does he hide?')); assert.ok(await win.locator('#brought').isHidden()); assert.equal(await win.locator('#list li button').first().innerText(), 'Old Quill: What does he hide?'); await win.screenshot({ path: `${SHOTS}/ask-answer.png` });
  // Remembered in a new chat, also after closing the page, until told to forget it.
  await win.reload(); await win.waitForFunction(() => document.querySelector('#learned summary')); await win.fill('#q', 'Who has a sweet tooth?'); await win.click('#send'); await win.waitForSelector('.answer >> text=bee answer');
  const first = await win.evaluate(() => window.sent[0][0].content); for (const s of ['<learned>', 'He ate the jam himself.', 'Asked ', 'What does he hide?', 'A **bee** answer.', 'They found an empty jar.']) assert.ok(first.includes(s), s);
  await win.click('#openNotes'); await win.screenshot({ path: `${SHOTS}/ask-learned.png` }); await win.click('#learned .copy'); await win.waitForSelector('#learned >> text=Nothing yet'); await win.click('#closeSide');
  await win.fill('#q', 'And now?'); await win.click('#send'); await win.waitForFunction(() => window.sent.length === 2); assert.ok(!(await win.evaluate(() => window.sent[1][0].content)).includes('He ate the jam'));
});
await step('a link brings what the campaign knows about it; picked text; typing boxes keep their menu', async () => {
  await win.close(); await go(cid, 'quests'); await rclick('.chip:has-text("Old Quill")'); assert.deepEqual(await items(), ['🧙 Ask GM assist', 'Open in a new tab', 'Copy link']);
  assert.match(await ask(), /About: 🧑 Old Quill[^]*GM notes: He ate the jam himself\./);
  await P.locator('.prose >> text=lost his jam').first().selectText(); await rclick('.prose >> text=lost his jam'); assert.deepEqual(await items(), ['🧙 Ask GM assist', 'Copy']);
  assert.match(await ask(), /About: Old Quill lost his jam\.[^]*part of “The Empty Pantry”/);
  await P.keyboard.press('Control+k'); await P.locator('#findq').click({ button: 'right' }); await P.waitForTimeout(200); assert.equal(await P.locator('#vctx').count(), 0); await P.keyboard.press('Escape');
  await P.locator('.prose').first().click({ button: 'right', modifiers: ['Shift'] }); await P.waitForTimeout(200); assert.equal(await P.locator('#vctx').count(), 0);
});
await step('inside a dialog', async () => {
  await go(cid, 'codex/npc'); await P.click(`[data-edit="${npc.id}"]`); await rclick('#dlg h2'); const b = await P.locator('#vctx [role=menuitem]').first().boundingBox();
  assert.ok(await P.evaluate(({ x, y }) => !!document.elementFromPoint(x + 5, y + 5).closest('#vctx'), b)); await P.keyboard.press('Escape'); assert.ok(await P.locator('#dlg').isVisible());
});
await step('every page of the DM', async () => {
  for (const p of ['home', 'party', 'adventure', 'encounters', 'homebrew', 'notes', 'journal', 'handouts', 'sessions', 'dice', 'crew', 'settings', 'library', 'screen', 'encounters/' + enc.id]) {
    await go(cid, p); await P.waitForSelector(p === 'screen' ? '.gs-card h2,.gs-card h3,.gs-card' : '#main h1,#main h2'); await P.waitForTimeout(500);
    await rclick(p === 'screen' ? '.gs-card' : '#main h1,#main h2', { position: { x: 5, y: 5 } }); assert.equal((await items())[0], '🧙 Ask GM assist', p); await P.keyboard.press('Escape');
  }
});
await step('a token on the tabletop', async () => {
  await go(cid, 'table'); await rclick('[data-tok]'); assert.ok((await items()).includes('🧙 Ask GM assist')); assert.match(await ask(), /About: Old Quill\n[^]*Bee yard[^]*He ate the jam himself/);
});
await step('not for a player, or a DM without an assistant', async () => {
  for (const [u, c, s] of [[pl, cid, '.prose'], [gm2, cid2, '.prose']]) { P = await enter(u); await go(c, u === pl ? 'quests/npc' : 'codex/npc'); await P.locator(s).first().click({ button: 'right' }); await P.waitForTimeout(300); assert.equal(await P.locator('#vctx').count(), 0); }
  P = await enter(pl); await go(cid, 'table'); await rclick('[data-tok]'); assert.ok(!(await items()).some(t => /Ask/.test(t)));
});
assert.deepEqual(errors, []); console.log('All Ask GM assist checks passed.'); await browser.close();
