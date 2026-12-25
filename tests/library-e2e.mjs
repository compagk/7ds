// Browser check of the reference library and adventure import, using the converted book bundles.
//   SB_KEY=<local key> LIB=/path/to/library-out PDFS=/path/to/small-pdfs SECTION=<adventure-book section id with stat blocks>
//   SCENE=<scene title with maps> NODE_PATH=$(npm root -g) node library-e2e.mjs
// The administrator account is promoted with psql against the local database.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
const DB = process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const LIB = process.env.LIB, PDFS = process.env.PDFS, SHOTS = process.env.SHOTS || '/tmp/shots';
const run = Date.now().toString(36);
const errors = [];
const browser = await chromium.launch();
const pages = [];
async function ctx(name) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p);
  p.on('console', m => { if (m.type() === 'error' && !/favicon|fonts\.g/.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  p.on('pageerror', e => errors.push(`[${name}] ${e.message}`));
  return p;
}
const shot = (p, n, full = false) => p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: full });
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED'); console.log(errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/libfail-${i}.png` }).catch(() => {}); throw e; } };
async function signUp(p, name) {
  await p.goto(BASE + '/campaigns/');
  if (!(await p.locator('#authform input[name=name]').count())) await p.click('[data-mode=up]');
  await p.fill('#authform input[name=name]', name);
  await p.fill('#authform input[name=email]', `${name.toLowerCase()}-${run}@example.com`);
  await p.fill('#authform input[name=password]', 'correct-horse-9');
  await p.click('#authform button[type=submit]');
  await p.waitForSelector('text=Create a campaign');
}

const SKIP = !!process.env.SKIP_INSTALL;
const admin = await ctx('admin');
if (!SKIP) await step('admin signs up and is promoted', async () => {
  await signUp(admin, 'Keeper');
  execFileSync('psql', [DB, '-qc', `insert into public.platform_admins (user_id) select id from auth.users where email = 'keeper-${run}@example.com' on conflict do nothing`]);
});
if (!SKIP) await step('admin installs the bundles', async () => {
  await admin.goto(BASE + '/campaigns/#/admin'); await admin.waitForSelector('#bundles');
  const files = fs.readdirSync(LIB).filter(f => f.endsWith('.json')).map(f => `${LIB}/${f}`);
  await admin.setInputFiles('#bundles', files);
  await admin.click('#install');
  await admin.waitForFunction(n => (document.querySelector('#log')?.textContent.match(/: done/g) || []).length >= n, files.length, { timeout: 180000 });
});
if (!SKIP && !process.env.SKIP_IMAGES) await step('admin uploads the images', async () => {
  await admin.waitForSelector('#imgs');
  await admin.setInputFiles('#imgs', `${LIB}/images`);
  await admin.click('#upimgs');
  await admin.waitForFunction(() => /Uploaded (\d+) of \1(?!\d)/.test(document.querySelector('#imglog')?.textContent || ''), null, { timeout: 600000 });
});
if (PDFS && !SKIP) await step('admin uploads the web-sized PDFs', async () => {
  for (const f of fs.readdirSync(PDFS).filter(f => f.endsWith('.pdf'))) {
    await admin.selectOption('#pdfdoc', f.replace('.pdf', ''));
    await admin.setInputFiles('#pdf', `${PDFS}/${f}`);
    await admin.click('#uppdf'); await admin.waitForFunction(() => document.querySelector('#pdflog')?.textContent === 'Uploaded.', null, { timeout: 300000 });
    await admin.evaluate(() => { document.querySelector('#pdflog').textContent = ''; });
  }
  await admin.reload(); await admin.waitForSelector('#bundles'); await shot(admin, 'lib-01-admin');
});

const player = await ctx('player');
await step('a player sees only the Player Handbook', async () => {
  await signUp(player, 'Deckhand');
  await player.goto(BASE + '/campaigns/#/library'); await player.waitForSelector('text=Player Handbook');
  const txt = await player.textContent('#main');
  if (/GM Reference|Godshard|Adventure Book/.test(txt)) throw new Error('GM books listed for a player');
  await player.goto(BASE + '/campaigns/#/library/gm-manual'); await player.waitForTimeout(1500);
  if (/Encounters and rulings/.test(await player.textContent('#main'))) throw new Error('GM manual opened for a player');
});
await step('player reads a chapter, follows a link and searches', async () => {
  await player.goto(BASE + '/campaigns/#/library/player-handbook/choose-three-disciplines'); await player.waitForSelector('#docbody h2');
  await player.waitForTimeout(800); await shot(player, 'lib-02-player-section');
  const x = player.locator('#docbody a.xref[href]').first();
  if (await x.count()) { await x.click(); await player.waitForTimeout(800); }
  await player.goto(BASE + '/campaigns/#/library/search/Overchannel'); await player.waitForSelector('.results li, .muted');
  if (!(await player.locator('.results li').count())) throw new Error('no search results');
  await shot(player, 'lib-03-search');
  await player.goto(BASE + '/campaigns/#/library/player-handbook/actions-conditions'); await player.waitForSelector('#docbody table.it, #docbody h2');
  await player.waitForTimeout(800); await shot(player, 'lib-04-table', true);
});

const gm = await ctx('gm');
let cid;
await step('a DM reads the GM books', async () => {
  await signUp(gm, 'Captain');
  await gm.click('#newc'); await gm.fill('#cf input[name=name]', 'Library voyage'); await gm.selectOption('#cf [name=game]', '7ds'); await gm.click('#cf button.primary');
  await gm.waitForURL(/#\/c\/[^/]+\/home/); cid = gm.url().split('/c/')[1].split('/')[0];
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/library/adventure-book/${process.env.SECTION}`); await gm.waitForSelector('#docbody details.stat');
  await gm.waitForFunction(() => [...document.querySelectorAll('#docbody img[data-lib]')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
  await shot(gm, 'lib-05-gm-adventure', true);
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/library/godshard-reference`); await gm.waitForSelector('#docbody h2');
});
await step('the DM loads The Dawning Sea into the guide', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/adventure`); await gm.click('#importb');
  await gm.click('[data-imp=dawning-sea]'); await gm.waitForSelector('text=Loaded');
  // SCENE names a scene with maps (left out of the repository to avoid spoilers).
  const href = await gm.locator(`a.k-scene:has-text(${JSON.stringify(process.env.SCENE)})`).first().getAttribute('href');
  await gm.goto(BASE + '/campaigns/' + href); await gm.waitForSelector(`h2:has-text(${JSON.stringify(process.env.SCENE)})`);
  await gm.waitForFunction(() => [...document.querySelectorAll('#main figure img')].length > 0 && [...document.querySelectorAll('#main figure img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
  await gm.click('#booktext summary'); await gm.waitForTimeout(1500);
  await shot(gm, 'lib-06-guide-scene', true);
});
await step('the adventure filled the quests, NPCs and places, GM only', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/quests`); await gm.waitForSelector('.list li');
  if ((await gm.locator('.list li').count()) < 10) throw new Error('quests missing');
  await shot(gm, 'lib-07-quests');
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/codex/npc`); await gm.waitForSelector('.list li');
  if ((await gm.locator('.list li').count()) < 20) throw new Error('NPCs missing');
  await gm.click('#frombook'); await gm.click('[data-cx=dawning-sea]'); await gm.waitForSelector('text=already here');
});
await step('the DM reveals a player map', async () => {
  const b = gm.locator('[data-reveal]').first();
  if (await b.count()) { await b.click(); await gm.waitForTimeout(1500); }
});
console.log(errors.length ? 'Console errors:\n' + errors.join('\n') : 'No console errors');
await browser.close();
