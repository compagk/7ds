// Browser check of Award rewards: the item list, what lands on the sheets, and asking the GM assistant for an
// item that comes back by its link. The assistant (claude.ai) is replaced by a blank page, or by a copy of it from
// ASSISTANT=<folder of its site files>, with a stand-in answer.
// Needs the local stack, psql and the web server.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node rewards-e2e.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { toLink } from '../campaigns/js/boardplan.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', SITE = process.env.ASSISTANT;
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY }, DB = process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const psql = s => execFileSync('psql', [DB, '-qtAc', s]).toString().trim();
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), gm2 = await account('Second'), mara = await account('Mara'), finn = await account('Finn');
psql(`insert into public.platform_admins(user_id) values ('${gm.id}')`);
const camp = async (u, name, extra = {}) => ok(await u.sb.rpc('create_campaign', { p_name: name, p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, ...extra } }));
const cid = await camp(gm, 'Rewards test'), cid2 = await camp(gm2, 'Other test', { game: 'dnd5e-2024' });
const join = async (owner, c, u, id, data) => {
  const inv = ok(await owner.sb.from('campaign_invites').insert({ campaign_id: c, label: '' }).select().single()); ok(await u.sb.rpc('join_campaign', { p_code: inv.code }));
  ok(await u.sb.from('characters').insert({ owner: u.id, id, name: data.name, data: { id, setup: true, people: 'Human', level: 3, abilities: { STR: 12, DEX: 12, CON: 12, INT: 10, WIS: 10, CHA: 10 }, conditions: [], disciplines: [], weapons: [], coins: {}, gear: [], ...data } })); ok(await u.sb.rpc('select_character', { p_campaign: c, p_char: id }));
};
await join(gm, cid, mara, 'r1' + run, { name: 'Brine' }); await join(gm, cid, finn, 'r2' + run, { name: 'Cask' }); await join(gm2, cid2, mara, 'r3' + run, { name: 'Ember', system: 'dnd5e-2024', sum: { coins: [['gp', 'Gold']] } });
const sheet = async (u, id) => ok(await u.sb.from('characters').select('data').eq('id', id + run).single()).data;
ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, kind: 'scene', title: 'The Pantry', content: { treasure: [{ item: 'Silver jam spoon', value: '4 Sails' }, { item: '30 Crowns' }] }, sort: 0 }));
// A made-up GM book, to see that its gear is offered to those who may open it.
const priced = (n, c, t) => `<h4>${n}</h4><p><b>${c} Crowns</b> ${t}</p>`, bdoc = 'test-book-' + run;
psql(`insert into public.library_docs(doc,title,kind,audience) values ('${bdoc}','Test book','book','gm'); insert into public.library_sections(doc,id,ord,level,title,page,html,body) values ('${bdoc}','s1',1,1,'Shop',1,'<section class="pg"><h2>Jam Shop</h2>${priced('Lid Opener', 12, 'Opens any lid.')}${priced('Bee Whistle', 9, 'Calls one bee.')}${priced('Crumb Map', 7, 'Shows crumbs.')}</section>','x')`);

const browser = await chromium.launch(); let P;
const ANSWER = 'Here it is.\n\n```homebrew\n# Items\n\n## Honey Compass\nType: Wondrous item\nRarity: Uncommon\nValue: 80 Crowns\n\nIts needle points to the nearest jar. You have a +1 bonus to saving throws.\n\nGM notes:\nIt was stolen from the bees.\n```\n';
const FAKE = `const ANSWER=${JSON.stringify(ANSWER)};window.sent=[];const sample=async(input,o)=>{sent.push(input);o.onText({text:ANSWER});return{text:ANSWER}};sample.limits=async()=>({});const D=JSON.parse(localStorage.fakedb||'{}'),L=[],snap=(id,v)=>({id,exists:!!v,data:()=>v,metadata:{fromCache:false}}),put=()=>{localStorage.fakedb=JSON.stringify(D);L.forEach(f=>f())},db={doc:p=>({set:async v=>{D[p]=v;put()},delete:async()=>{delete D[p];put()},onSnapshot:f=>f(snap(p,D[p]))}),collection:c=>{const o={orderBy:()=>o,limit:()=>o,onSnapshot:f=>{const g=()=>f({docs:Object.entries(D).filter(([k])=>k.startsWith(c+'/')).map(([k,v])=>snap(k.slice(c.length+1),v)),metadata:{fromCache:false}});L.push(g);setTimeout(g,300)}};return o}};window.claude={use:async n=>n==='sample'?sample:n==='db'?db:null};`;
const enter = async u => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  await c.route('https://claude.ai/**', r => {
    const f = new URL(r.request().url()).pathname.split('/').pop(), file = SITE && path.join(SITE, /\./.test(f) ? f : 'index.html');
    if (!file) return r.fulfill({ contentType: 'text/html', body: '<title>assistant</title>' });
    const body = fs.readFileSync(file); r.fulfill({ contentType: { js: 'text/javascript', css: 'text/css', json: 'application/json', jpg: 'image/jpeg' }[file.split('.').pop()] || 'text/html', body: file.endsWith('.html') ? String(body).replace('</head>', `<script>${FAKE}</script></head>`) : body });
  });
  await c.route('https://compagk.github.io/7ds/**', r => r.fulfill({ status: 302, headers: { location: BASE + new URL(r.request().url()).pathname.replace('/7ds', '') } })); // the assistant's links, to this copy
  const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await P.screenshot({ path: `${SHOTS}/rewards-fail.png` }); await browser.close(); throw e; } };
const open = async c => { await P.goto(`${BASE}/campaigns/#/c/${c}/party`); await P.click('#reward'); await P.waitForFunction(() => document.querySelectorAll('#rwsrc option').length > 5); };
const opts = () => P.$$eval('#rwlist [data-o] b', l => l.map(x => x.textContent));
const pick = async (text, name) => { await P.fill('#rwq', text); await P.locator(`#rwlist [data-o]:has(b:text-is("${name}"))`).first().click(); await P.locator('#rwdrop').waitFor({ state: 'hidden' }); };
const row = n => P.locator('#rwgot li').nth(n), give = async () => { await P.click('#rwf button.primary'); await P.locator('#rwf').waitFor({ state: 'hidden' }); await P.waitForSelector('.toast:has-text("Rewards given")'); };

P = await enter(gm);
await step('looking through the list, by source and kind', async () => {
  await open(cid); await P.click('#rwopen'); await P.waitForSelector('#rwlist .rw-head'); await P.screenshot({ path: `${SHOTS}/rewards-list.png` });
  const src = await P.$$eval('#rwsrc option', l => l.map(o => o.textContent)); for (const s of [/^All items \(6\d\d\)/, /^7 Deadly Seas gear \(277\)/, /^Treasure in this adventure \(1\)/, /^Named gear in your GM books \(\d+\)/, /^Fifth Edition magic items \(3\d\d\)/, /^Ring \(\d+\)/]) assert.ok(src.some(x => s.test(x)), String(s) + src);
  await P.selectOption('#rwsrc', 'magic|Ring'); await P.waitForFunction(() => /^Ring of/.test(document.querySelector('#rwlist [data-o] b').textContent)); assert.ok((await opts()).every(x => /^Ring of/.test(x)));
  await P.selectOption('#rwsrc', ''); const before = (await opts()).length; await P.click('#rwmore'); assert.ok((await opts()).length > before);
  await P.keyboard.press('Escape'); await P.click('#rwq'); await P.keyboard.press('Escape'); assert.ok(await P.locator('#rwf').isVisible(), 'Escape closes only the list');
});
await step('searching, with the mouse and with the keys', async () => {
  await pick('bee whis', 'Bee Whistle'); await pick('jam spoon', 'Silver jam spoon'); await pick('bag hold', 'Bag of Holding'); await pick('longsword +1', 'Weapon +1');
  await P.fill('#rwq', '3 x potion of flying'); await P.keyboard.press('ArrowDown'); await P.keyboard.press('Enter'); await P.fill('#rwq', '2 x Odd button'); await P.click('#rwown');
  assert.equal(await P.locator('#rwgot li').count(), 6); assert.equal(await row(4).locator('[data-qty]').inputValue(), '3'); assert.equal(await row(5).locator('[data-qty]').inputValue(), '2');
  await P.click('#rwf button.primary'); await P.waitForSelector('.toast.err:has-text("Choose which kind of weapon")');
  await row(3).locator('[data-base]').selectOption('Longsword'); assert.equal(await row(3).locator('[data-name]').inputValue(), 'Longsword +1');
  await row(0).locator('summary').click(); assert.equal(await row(0).locator('[data-text]').inputValue(), 'Calls one bee.'); await row(0).locator('[data-text]').fill('Calls one very large bee.'); await P.screenshot({ path: `${SHOTS}/rewards-picked.png` });
});
await step('giving it all, to one of them', async () => {
  await P.locator('#rwf .check:has-text("Cask") input').uncheck(); await P.fill('#rwf [name=xp]', '50'); await P.fill('#rwf [name=crown]', '5'); await give();
  const d = await sheet(mara, 'r1'), brew = Object.fromEntries(d.homebrew.map(b => [b.name, b])); assert.deepEqual(d.gear.map(g => [g.item, g.qty]), [['Silver jam spoon', 1], ['Potion of Flying', 3], ['Odd button', 2]]); assert.match(d.gear[1].note, /flying speed/i);
  assert.equal(d.xp, 50); assert.equal(d.coins.crown, 5); assert.deepEqual(Object.keys(brew).sort(), ['Bag of Holding', 'Bee Whistle', 'Longsword +1']); assert.equal(brew['Bee Whistle'].text, 'Calls one very large bee.');
  assert.deepEqual([brew['Longsword +1'].die, brew['Longsword +1'].bonus, brew['Longsword +1'].dtype], ['1d8', 1, 'slashing']); assert.ok(!(await sheet(finn, 'r2')).homebrew?.length);
});
await step('the same item for someone else leaves the first one hers, and is not made twice', async () => {
  await open(cid); await P.locator('#rwf .check:has-text("Brine") input').uncheck(); await P.selectOption('#rwsrc', 'home'); await pick('bag', 'Bag of Holding'); await give();
  for (const [u, c] of [[mara, 'r1'], [finn, 'r2']]) assert.equal((await sheet(u, c)).homebrew.filter(b => b.name === 'Bag of Holding').length, 1);
  await open(cid); await P.selectOption('#rwsrc', 'magic'); await pick('bag', 'Bag of Holding'); await give(); assert.equal(ok(await gm.sb.from('homebrew').select('id').eq('campaign_id', cid).eq('name', 'Bag of Holding')).length, 1);
});
await step('asking the assistant, and its item comes back into the open rewards', async () => {
  await open(cid); await P.fill('#rwask', 'Something for Brine\nthat finds jam.'); await P.fill('#rwf [name=why]', 'Saving the bees'); await P.locator('.rw-ask').screenshot({ path: `${SHOTS}/rewards-ask.png` });
  const popup = P.context().waitForEvent('page'); await P.click('#rwsend'); const win = await popup, t = await P.evaluate(() => navigator.clipboard.readText()); assert.match(win.url(), /#ask$/);
  assert.match(t, /^From the campaign site\nCampaign: Rewards test\nAbout: New item: something for brine that finds jam\nAsk: Make a homebrew document .*What I want: Something for Brine that finds jam\.\n/); assert.match(t, /They earned it by: Saving the bees\./); assert.match(t, /## The crew\n[^]*- Brine \(Human/);
  let tab;
  if (SITE) {
    await win.setViewportSize({ width: 420, height: 760 }); await win.waitForSelector('#pasteHint.now'); await win.bringToFront(); await win.locator('#q').focus(); await win.keyboard.press('Control+v'); await win.waitForSelector('#brought >> text=New item'); assert.match(await win.inputValue('#q'), /What I want: Something for Brine that finds jam\.$/); await win.screenshot({ path: `${SHOTS}/rewards-assistant-asked.png` });
    await win.click('#send'); const link = win.locator('a.go:text-is("Add to my campaign")[href]'); await link.waitFor(); await win.screenshot({ path: `${SHOTS}/rewards-assistant.png` });
    const next = P.context().waitForEvent('page'); await link.click(); tab = await next;
  } else { tab = await P.context().newPage(); await tab.goto(`${BASE}/campaigns/#/makebrew/${await toLink({ homebrew: /```homebrew\n([^]*?)```/.exec(ANSWER)[1] })}`); }
  await tab.waitForSelector('h2:text-is("Added to your rewards")'); assert.match(await tab.textContent('#main'), /Honey Compass is in the rewards you have open for Rewards test/); await tab.close(); await win.close(); await P.bringToFront();
  await P.waitForSelector('#rwgot >> text=Honey Compass'); await P.screenshot({ path: `${SHOTS}/rewards-back.png` }); await give();
  const b = (await sheet(finn, 'r2')).homebrew.find(x => x.name === 'Honey Compass'); assert.equal(b.save, 1); assert.ok(!JSON.stringify(b).includes('stolen'));
});
await step('the link without open rewards goes to the homebrew check', async () => {
  const tab = await P.context().newPage(); await tab.goto(`${BASE}/campaigns/#/makebrew/${await toLink({ homebrew: '# Items\n\n## Wax Seal\nType: Gear\n\nSeals a jar.' })}`); await tab.waitForSelector('#hbadd:has-text("Add 1 ")'); await tab.click('#hbadd'); await tab.waitForSelector('.hb h3:text-is("Wax Seal")');
  await tab.goto(`${BASE}/campaigns/#/makebrew/broken-link-here`); await tab.waitForSelector('#main >> text=This link is broken'); await tab.close();
});
await step('a fifth edition campaign of a DM without the assistant: its own items, a prompt to copy, the answer pasted', async () => {
  P = await enter(gm2); await open(cid2); const src = (await P.$$eval('#rwsrc option', l => l.map(o => o.textContent))).join('|'); assert.match(src, /5e \(2024\) gear \(182\)/); assert.doesNotMatch(src, /7 Deadly Seas|GM books/);
  await P.fill('#rwask', 'A warm hat'); await P.click('#rwsend'); await P.waitForSelector('#rwsay:has-text("Copied")'); assert.match(await P.evaluate(() => navigator.clipboard.readText()), /What I want: A warm hat/);
  await P.evaluate(t => navigator.clipboard.writeText(t), '# Items\n## Warm Hat\nType: Wondrous item\nRarity: Common\n\nKeeps your ears warm.'); await P.locator('#rwask').focus(); await P.keyboard.press('Control+v'); await P.waitForSelector('#rwgot >> text=Warm Hat'); await pick('longsword', 'Longsword');
  await P.fill('#rwf [name=c_gp]', '7'); await give(); const d = await sheet(mara, 'r3'); assert.equal(d.homebrew[0].name, 'Warm Hat'); assert.deepEqual(d.gear.map(g => g.item), ['Longsword']); assert.equal(d.coins.gp, 7);
});
await step('on a phone', async () => { await P.setViewportSize({ width: 390, height: 800 }); await open(cid2); await P.click('#rwopen'); await P.screenshot({ path: `${SHOTS}/rewards-phone.png` }); assert.ok(await P.evaluate(() => document.querySelector('#dlg').scrollWidth <= document.querySelector('#dlg').clientWidth + 1)); });
psql(`delete from public.library_docs where doc='${bdoc}'`);
assert.deepEqual(errors, []); console.log('All rewards checks passed.'); await browser.close(); process.exit(0);
