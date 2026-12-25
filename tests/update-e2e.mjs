// The site is updated while people have it open: a page that is already open must go on working, take the new
// version when its person moves to another page, and keep what they typed. Has its own web server, whose files
// change in the middle of the test.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node update-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS || '/tmp/shots', PASS = 'correct-horse-9', ROOT = path.resolve(import.meta.dirname, '..');
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY }; fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', jpg: 'image/jpeg', png: 'image/png', webmanifest: 'application/json' };
// Like GitHub Pages: every file carries the time of the last update.
let updates = 0, when = new Date(Date.now() - 3600e3), half = false;
const update = () => { updates++; when = new Date(Math.max(Date.now(), +when + 2000)); };
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f); const ext = path.extname(f).slice(1);
  // Every update adds something to rules.js that the page scripts need, as a real one can.
  if (updates && p.endsWith('campaigns/js/rules.js') && !half) b = `${b}\nexport const added${updates} = ${updates};\n`;
  if (updates && /campaigns\/js\/(tabletop|combat|records)\.js$/.test(p)) b = `import { added${updates} } from './rules.js';\n${b}\nwindow.runs = added${updates};\n`;
  r.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'last-modified': when.toUTCString(), 'cache-control': 'max-age=600' }); r.end(q.method === 'HEAD' ? '' : b);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok)); const BASE = `http://127.0.0.1:${server.address().port}`;
const run = Date.now().toString(36), pages = [], ok = r => { if (r.error) throw r.error; return r.data; }, browser = await chromium.launch();
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED'); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/update-fail-${i}.png` }).catch(() => {}); console.error(String(e.stack || e).slice(0, 1200)); process.exit(1); } };
const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `keeper-${run}@example.com`; ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: 'Keeper' } } }));
const cid = ok(await sb.rpc('create_campaign', { p_name: 'Update test', p_description: '', p_settings: {} }));
// sw: whether the browser takes the files ahead of time (it can't on a slow line or in some browsers)
async function open({ ahead = true } = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  if (!ahead) await c.addInitScript(() => { Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }); });
  const p = await c.newPage(); pages.push(p); p.loads = 0; p.on('load', () => p.loads++);
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  await p.goto(`${BASE}/campaigns/#/c/${cid}/home`); await p.waitForSelector('.banner h1'); await p.waitForTimeout(ahead ? 5000 : 800); p.loads = 0; return p;
}
const to = (p, page, sel) => p.evaluate(h => { location.hash = h; }, `#/c/${cid}/${page}`).then(() => p.waitForSelector(sel, { timeout: 15000 }));

await step('moving to a page whose script changed under an open tab takes the new version', async () => {
  const p = await open({ ahead: false }); update(); await to(p, 'encounters', 'h1:has-text("Encounters")'); assert.equal(await p.evaluate(() => window.runs), updates); assert.ok(p.loads >= 1);
});
await step('the same when the files came ahead of time', async () => { const p = await open(); update(); await to(p, 'encounters', 'h1:has-text("Encounters")'); });
await step('nothing reloads while the person stays on a page, and a half-written message survives the move', async () => {
  const p = await open({ ahead: false }); await p.click('#cdock [data-dock=list]'); await p.locator('#cdock [data-dock^="open:ch:"]').first().click(); await p.fill('#cdock .cwin textarea', 'We meet at the old mi'); update();
  await p.evaluate(async () => { const f = await import('/campaigns/js/fresh.js'); await f.look(0); }); await p.waitForTimeout(1500); assert.equal(p.loads, 0); assert.equal(await p.inputValue('#cdock .cwin textarea'), 'We meet at the old mi');
  await to(p, 'encounters', 'h1:has-text("Encounters")'); assert.equal(p.loads, 1); await p.waitForSelector('#cdock .cwin textarea'); assert.equal(await p.inputValue('#cdock .cwin textarea'), 'We meet at the old mi'); assert.equal(await p.evaluate(() => window.runs), updates);
  await to(p, 'quests', 'h1'); await p.waitForTimeout(500); assert.equal(p.loads, 1, 'once is enough');
});
await step('something held only in the page is not thrown away: the person is asked', async () => {
  const p = await open({ ahead: false }); await p.evaluate(async () => { (await import('/campaigns/js/fresh.js')).holds.add(() => true); }); update();
  await p.evaluate(h => { location.hash = h; }, `#/c/${cid}/encounters`); await p.waitForSelector('#freshen'); assert.equal(p.loads, 0); await p.screenshot({ path: `${SHOTS}/update-ask.png` }); await p.click('#freshen'); await p.waitForSelector('h1:has-text("Encounters")'); assert.equal(p.loads, 1);
});
await step('a note typed just before the move is saved', async () => {
  const p = await open(), { id } = ok(await sb.from('gm_notes').insert({ campaign_id: cid, subject_type: 'campaign', title: 'Plan', body: '' }).select().single()); await to(p, `notes/${id}`, 'textarea[name=body]'); update();
  await p.evaluate(async () => { await (await import('/campaigns/js/fresh.js')).look(0); }); await p.fill('textarea[name=body]', 'The bridge is out'); await to(p, 'encounters', 'h1:has-text("Encounters")'); assert.equal(p.loads, 1);
  assert.equal(ok(await sb.from('gm_notes').select('body').eq('id', id).single()).body, 'The bridge is out');
});
await step('an upload under way is not cut off', async () => {
  const p = await open({ ahead: false }); await p.evaluate(() => { addEventListener('beforeunload', window.stay = e => e.preventDefault()); }); update(); await p.evaluate(async () => { await (await import('/campaigns/js/fresh.js')).look(0); });
  await to(p, 'home', '.banner h1'); await to(p, 'settings', 'h1'); assert.equal(p.loads, 0); await p.evaluate(() => removeEventListener('beforeunload', window.stay)); await to(p, 'encounters', 'h1:has-text("Encounters")'); assert.equal(p.loads, 1);
});
await step('while the update is still arriving the page does not reload for ever', async () => {
  const p = await open({ ahead: false }); half = true; update(); await p.evaluate(h => { location.hash = h; }, `#/c/${cid}/encounters`); await p.waitForSelector('#freshen', { timeout: 30000 }); assert.ok(p.loads <= 2, String(p.loads)); half = false; await p.click('#freshen'); await p.waitForSelector('h1:has-text("Encounters")');
});
await step('the characters page takes an update too and keeps the character', async () => {
  const c = await browser.newContext(); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG); const p = await c.newPage(); pages.push(p); p.loads = 0; await p.goto(BASE + '/characters/#/new/fate'); await p.waitForSelector('.builder'); p.on('load', () => p.loads++);
  await p.evaluate(() => { location.hash = location.hash + '/details'; }); await p.fill('#cname', 'Lantern Joe'); update(); await p.evaluate(async () => { await (await import('/campaigns/js/fresh.js')).look(0); }); await p.click('a:has-text("Open the sheet")'); await p.waitForSelector('.sheethead h1:has-text("Lantern Joe")'); assert.equal(p.loads, 1);
});
await step('a page opened in the middle of an update starts by itself a moment later', async () => {
  const c = await browser.newContext(); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG); const p = await c.newPage(); pages.push(p); let old = true;
  await p.route('**/campaigns/js/core.js', async r => { if (!old) return r.continue(); old = false; const a = await r.fetch(), b = (await a.text()).replace('export const fail =', 'const fail ='); return r.fulfill({ response: a, body: b }); });
  await p.goto(BASE + '/characters/'); await p.waitForSelector('text=Fate', { timeout: 20000 }); assert.equal(old, false);
});
console.log('all good'); await browser.close(); server.close(); process.exit(0);
