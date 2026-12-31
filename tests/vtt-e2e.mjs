// Browser check of book handouts and the virtual tabletop with a DM and two players.
//   SB_KEY=<local key> LIB=/path/with/adventure-bundles IMGS=/path/to/images-folder NODE_PATH=$(npm root -g) node vtt-e2e.mjs
// LIB holds the adventure bundles to install (with their handouts); IMGS is an images folder (images/<doc>/img/...).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
const DB = process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const SHOTS = process.env.SHOTS || '/tmp/shots';
const run = Date.now().toString(36);
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); // WebGL for the 3D dice
const pages = [];
async function ctx(name) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p);
  p.on('console', m => { if (m.type() === 'error' && !/favicon|fonts\.g/.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  p.on('pageerror', e => errors.push(`[${name}] ${e.message}`));
  p.on('dialog', d => { errors.push(`[${name}] native dialog: ${d.message()}`); d.dismiss(); });
  return p;
}
const q1 = p => p.evaluate(() => document.querySelector('.dice3d-total b')?.textContent);
// A small .glb (a coloured box, h tall) built in memory for the 3D tests.
function glbBox(h = 2, rgba = [0.55, 0.35, 0.2, 1]) {
  const F = [[[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]], [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
    [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]], [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
    [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]];
  const pos = [], nor = [], idx = [];
  F.forEach(([n, q], f) => { q.forEach(v => { pos.push(v[0], (v[1] + 1) / 2 * h, v[2]); nor.push(...n); }); idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3); });
  const P = Buffer.from(new Float32Array(pos).buffer), N = Buffer.from(new Float32Array(nor).buffer), I = Buffer.from(new Uint16Array(idx).buffer);
  const bin = Buffer.concat([P, N, I, Buffer.alloc((4 - (P.length + N.length + I.length) % 4) % 4)]);
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: rgba, metallicFactor: 0, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: P.length }, { buffer: 0, byteOffset: P.length, byteLength: N.length }, { buffer: 0, byteOffset: P.length + N.length, byteLength: I.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-1, 0, -1], max: [1, h, 1] }, { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' }] };
  let J = Buffer.from(JSON.stringify(json)); J = Buffer.concat([J, Buffer.alloc((4 - J.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + J.length + 8 + bin.length, 8);
  const ch = (b, t) => { const x = Buffer.alloc(8); x.writeUInt32LE(b.length, 0); x.writeUInt32LE(t, 4); return Buffer.concat([x, b]); };
  return Buffer.concat([head, ch(J, 0x4E4F534A), ch(bin, 0x004E4942)]);
}
const psql = sql => execFileSync('psql', [DB, '-Atc', sql]).toString().trim();
async function asPlayer(p) {
  const token = await p.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token')));
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }); await sb.auth.setSession({ access_token: token.access_token, refresh_token: token.refresh_token });
  return sb;
}
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED'); console.log(errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/vttfail-${i}.png` }).catch(() => {}); throw e; } };
async function signUp(p, name, url = BASE + '/campaigns/') {
  await p.goto(url);
  if (!(await p.locator('#authform input[name=name]').count())) await p.click('[data-mode=up]');
  await p.fill('#authform input[name=name]', name);
  await p.fill('#authform input[name=email]', `${name.toLowerCase()}-${run}@example.com`);
  await p.fill('#authform input[name=password]', 'correct-horse-9');
  await p.click('#authform button[type=submit]');
}
// Opens one of the DM's lists beside the map; pressing its button again would close it.
const tab = async (p, name) => { if (!await p.locator(`.vtt-tabs [data-tab=${name}].on`).count()) await p.click(`[data-tab=${name}]`); };
const tokPos = (p, label) => p.evaluate(l => { const b = document.querySelector(`.vtok[aria-label="${l}"]`); if (!b) return null; const r = b.getBoundingClientRect(), v = document.querySelector('#vboard').getBoundingClientRect(); return { x: (r.left + r.width / 2 - v.left) / v.width, y: (r.top + r.height / 2 - v.top) / v.height }; }, label);

const gm = await ctx('gm');
let cid;
await step('the DM (an administrator) installs the adventures and the handout images', async () => {
  await signUp(gm, 'Keeper'); await gm.waitForSelector('text=Create a campaign');
  execFileSync('psql', [DB, '-qc', `delete from public.platform_admins; insert into public.platform_admins (user_id) select id from auth.users where email = 'keeper-${run}@example.com' on conflict do nothing`]);
  // (an administrator left by an earlier run would lend their models to this campaign)
  await gm.goto(BASE + '/campaigns/#/admin'); await gm.waitForSelector('#bundles');
  const files = fs.readdirSync(process.env.LIB).filter(f => f.endsWith('.json')).map(f => `${process.env.LIB}/${f}`);
  await gm.setInputFiles('#bundles', files); await gm.click('#install');
  await gm.waitForFunction(n => (document.querySelector('#log')?.textContent.match(/: done/g) || []).length >= n, files.length, { timeout: 180000 });
  if (process.env.IMGS) {
    await gm.setInputFiles('#imgs', process.env.IMGS); await gm.click('#upimgs');
    await gm.waitForFunction(() => /Uploaded (\d+) of \1(?!\d)/.test(document.querySelector('#imglog')?.textContent || ''), null, { timeout: 600000 });
  }
});
await step('the DM creates a campaign and two players join', async () => {
  await gm.goto(BASE + '/campaigns/#/'); await gm.click('#newc'); await gm.fill('#cf input[name=name]', 'Table voyage'); await gm.selectOption('#cf [name=game]', '7ds'); await gm.click('#cf button.primary');
  await gm.waitForURL(/#\/c\/[^/]+\/home/); cid = gm.url().split('/c/')[1].split('/')[0];
});
const players = [];
for (const name of ['Mara', 'Nico']) {
  await step(`${name} joins`, async () => {
    await gm.goto(`${BASE}/campaigns/#/c/${cid}/crew`); await gm.click('#newinv'); await gm.click('#inf button.primary');
    await gm.waitForSelector('#invurl'); const link = await gm.inputValue('#invurl'); await gm.click('#dlg button.primary');
    const p = await ctx(name); players.push(p);
    await signUp(p, name, link); await p.waitForSelector('#dojoin'); await p.click('#dojoin'); await p.waitForURL(/\/character$/);
  });
}
const [mara, nico] = players;
await step('the DM loads the book handouts, GM only', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/handouts`); await gm.click('#hbook'); await gm.click('[data-hx=dawning-sea]');
  await gm.waitForSelector('text=They are GM only'); await gm.waitForSelector('[data-hs]');
  const n = await gm.locator('[data-hs]').count(); if (n < 100) throw new Error('only ' + n + ' handouts');
  await gm.waitForTimeout(2500); await shot(gm, 'vtt-01-handouts');
  await gm.click('#hbook'); await gm.click('[data-hx=dawning-sea]'); await gm.waitForSelector('text=already here');
  const pages = await gm.$$eval('.card .prose', els => els.map(e => +((/page (\d+)/.exec(e.textContent) || [])[1] || 0)).filter(Boolean));
  if (pages.some((p, i) => i && p < pages[i - 1])) throw new Error('handouts not in book order: ' + pages.join(','));
  await mara.goto(`${BASE}/campaigns/#/c/${cid}/handouts`); await mara.waitForTimeout(1500);
  if (await mara.locator('[data-file]').count()) throw new Error('player sees GM-only handouts');
});
await step('the DM makes a board from a book player map and puts it on the table', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/table`); await gm.waitForSelector('#nb');
  await gm.click('#nb'); await gm.fill('#bf input[name=name]', 'Harbor'); await gm.fill('#bf input[name=grid]', '20'); await gm.click('#bf button.primary');
  await gm.waitForSelector('#vmap'); await gm.waitForFunction(() => document.querySelector('#vmap').naturalWidth > 0, null, { timeout: 15000 });
  await gm.click('#bedit'); await gm.waitForSelector('#bf select[name=book]');
  const opts = await gm.$$eval('#bf select[name=book] option', o => o.map(x => +x.value.match(/(\d{4})\.jpg$/)[1]));
  if (opts.some((p, i) => i && p < opts[i - 1])) throw new Error('book maps not in book order: ' + opts.join(','));
  await gm.click('#bcancel');
  await gm.click('#ont'); await gm.waitForSelector('text=On the table: players see this');
  await tab(gm, 'tokens'); await gm.click('#tparty'); await gm.waitForSelector('.vtok[aria-label="Mara"]');
  await gm.click('#tnew'); await gm.fill('#tf input[name=label]', 'Sea wolf'); await gm.click('#tf button.primary'); await gm.waitForSelector('.vtok.hid[aria-label="Sea wolf"]');
});
await step('players see the board under fog, their tokens, and not the hidden one', async () => {
  for (const p of players) {
    await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector('#vmap');
    await p.waitForFunction(() => document.querySelector('#vmap').naturalWidth > 0, null, { timeout: 15000 });
    if (await p.locator('.vtok[aria-label="Sea wolf"]').count()) throw new Error('hidden token visible to a player');
  }
  if (!(await mara.locator('.vtok.mine[aria-label="Mara"]').count())) throw new Error('Mara does not own her token');
  await shot(mara, 'vtt-02-player-fog');
});
await step('leaving the table and coming straight back keeps live updates working', async () => {
  const table = await mara.evaluate(() => location.hash);
  await mara.evaluate(t => { location.hash = t.replace(/\/table$/, '/live'); setTimeout(() => { location.hash = t; }, 1); }, table);
  await mara.waitForSelector('.vtok[aria-label="Mara"]', { timeout: 60000 }); await mara.waitForTimeout(2500);
  const bad = errors.filter(e => /postgres_changes|after `subscribe\(\)`/.test(e));
  if (bad.length) throw new Error(bad.join('\n'));
  if (await mara.locator('.toast.err, .toast:has-text("subscribe")').count()) throw new Error('error shown: ' + await mara.locator('.toast').first().textContent());
});
await step('full screen hides the site header so the table fills the screen', async () => {
  for (const p of [gm, mara]) {
    await p.click('#vfs');
    await p.waitForFunction(() => document.body.classList.contains('vtt-app'));
    const r = await p.evaluate(() => ({ bar: getComputedStyle(document.querySelector('#bar')).display, h: document.querySelector('.vtt').getBoundingClientRect().height, ih: innerHeight, label: document.querySelector('#vfs').textContent }));
    if (r.bar !== 'none' || Math.abs(r.h - r.ih) > 2 || !/Exit/.test(r.label)) throw new Error('not full screen: ' + JSON.stringify(r));
  }
  await shot(mara, 'vtt-02b-player-full-screen');
  for (const p of [gm, mara]) { await p.click('#vfs'); await p.waitForFunction(() => !document.body.classList.contains('vtt-app') && getComputedStyle(document.querySelector('#bar')).display !== 'none'); }
});
await step('the DM reveals part of the map and players see it live', async () => {
  const fogDark = p => p.evaluate(() => { const c = document.querySelector('#vfog'); const g = c.getContext('2d'); return g.getImageData(Math.floor(c.width * .3), Math.floor(c.height * .3), 1, 1).data[3]; });
  if ((await fogDark(mara)) < 200) throw new Error('fog not drawn for player');
  await gm.click('[data-tool=reveal]');
  const b = await gm.locator('#vboard').boundingBox();
  await gm.mouse.move(b.x + b.width * .1, b.y + b.height * .1); await gm.mouse.down(); await gm.mouse.move(b.x + b.width * .6, b.y + b.height * .6, { steps: 5 }); await gm.mouse.up();
  await mara.waitForFunction(() => { const c = document.querySelector('#vfog'); return c.getContext('2d').getImageData(Math.floor(c.width * .3), Math.floor(c.height * .3), 1, 1).data[3] === 0; }, null, { timeout: 8000 });
  await gm.click('[data-tool=move]'); await mara.waitForTimeout(300); await shot(mara, 'vtt-03-player-revealed');
});
await step('a player moves their own token and the others see it move', async () => {
  const before = await tokPos(nico, 'Mara');
  const t = await mara.locator('.vtok[aria-label="Mara"]').boundingBox(); const b = await mara.locator('#vboard').boundingBox();
  await mara.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await mara.mouse.down();
  await mara.mouse.move(b.x + b.width * .413, b.y + b.height * .4, { steps: 8 });
  // While it is still held, the token sits in the middle of a square (the board is 20 squares across).
  const mid = await tokPos(mara, 'Mara'), off = Math.abs((mid.x * 20) % 1 - 0.5);
  if (off > 0.06) throw new Error('a dragged token should hop from square to square, but sits at ' + (mid.x * 20).toFixed(2) + ' squares');
  await mara.mouse.move(b.x + b.width * .4, b.y + b.height * .4, { steps: 2 }); await mara.mouse.up();
  await nico.waitForFunction(([x0]) => { const e = document.querySelector('.vtok[aria-label="Mara"]'); const v = document.querySelector('#vboard').getBoundingClientRect(); const r = e.getBoundingClientRect(); return Math.abs((r.left + r.width / 2 - v.left) / v.width - x0) > 0.1; }, [before.x], { timeout: 8000 });
  await gm.waitForTimeout(800); const g = await tokPos(gm, 'Mara'); if (Math.abs(g.x - 0.4) > 0.05) throw new Error('DM did not see the move: ' + JSON.stringify(g));
});
await step("a player can't move someone else's token", async () => {
  const before = await tokPos(gm, 'Nico');
  const t = await mara.locator('.vtok[aria-label="Nico"]').boundingBox(); const b = await mara.locator('#vboard').boundingBox();
  await mara.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await mara.mouse.down(); await mara.mouse.move(b.x + b.width * .3, b.y + b.height * .2, { steps: 5 }); await mara.mouse.up();
  await gm.waitForTimeout(1200); const after = await tokPos(gm, 'Nico');
  if (Math.abs(after.x - before.x) > 0.01 || Math.abs(after.y - before.y) > 0.01) throw new Error('token moved');
});
await step('the DM shows the hidden token, then hides it again', async () => {
  await tab(gm, 'tokens'); await gm.locator('[data-vis]').last().click();
  await mara.waitForSelector('.vtok[aria-label="Sea wolf"]', { timeout: 8000 });
  await gm.locator('[data-vis]').last().click();
  await mara.waitForSelector('.vtok[aria-label="Sea wolf"]', { state: 'detached', timeout: 8000 });
});
await step('the DM previews the map as players see it', async () => {
  await gm.click('#vprev'); await gm.waitForSelector('text=Preview: exactly what players see');
  if (await gm.locator('.vtok[aria-label="Sea wolf"]').count()) throw new Error('hidden token shown in preview');
  const a = await gm.evaluate(() => { const c = document.querySelector('#vfog'); return c.getContext('2d').getImageData(Math.floor(c.width * .9), Math.floor(c.height * .9), 1, 1).data[3]; });
  if (a !== 255) throw new Error('fog not opaque in preview: ' + a);
  await shot(gm, 'vtt-06-gm-preview');
  await gm.click('#vprev'); await gm.waitForSelector('.vtok.hid[aria-label="Sea wolf"]');
});
await step('a ping shows on everyone\'s map', async () => {
  await nico.click('[data-tool=ping]'); const b = await nico.locator('#vboard').boundingBox(); await nico.mouse.click(b.x + b.width * .5, b.y + b.height * .5);
  await gm.waitForSelector('.vping', { state: 'attached', timeout: 5000 });
});
await step('a roll shows 3D dice for the roller and the rest of the table', async () => {
  await mara.fill('.vtt-chat #dexpr', '2d6+1d20'); await mara.click('#droll');
  await mara.waitForSelector('canvas.dice3d.show', { timeout: 10000 });
  // Nothing tells the result while the dice are still rolling; it is there once they lie still.
  const told = p => p.evaluate(() => { const c = document.querySelector('.tool-feed .rollcard'); return { still: document.querySelector('.dice3d-total').classList.contains('show'), seen: !!c && /2d6\+1d20/.test(c.textContent) && getComputedStyle(c.querySelector('.total')).visibility === 'visible' }; });
  const early = await told(mara); if (!early.still && early.seen) throw new Error('the result showed before the dice lay still');
  await mara.waitForSelector('.dice3d-total.show', { timeout: 8000 });
  const total = await q1(mara);
  if (!(await told(mara)).seen) throw new Error('the result is still hidden');
  await gm.waitForSelector('.dice3d-total.show', { timeout: 10000 });
  if (await q1(gm) !== total) throw new Error('DM saw a different total');
  await shot(mara, 'vtt-17-dice3d'); await shot(gm, 'vtt-18-gm-dice3d');
  await mara.waitForSelector('canvas.dice3d', { state: 'hidden', timeout: 8000 });
  // turned off, no dice
  await mara.evaluate(() => { document.querySelector('.dopts').open = true; }); await mara.uncheck('#d3d'); await mara.fill('#dexpr', '1d4'); await mara.click('#droll'); await mara.waitForTimeout(1200);
  if (await mara.locator('canvas.dice3d.show').count()) throw new Error('3D dice showed while turned off');
  await mara.check('#d3d');
  // The dice column lists the table's recent rolls, live.
  await mara.waitForSelector('.vtt-chat .tool-feed >> text=2d6+1d20');
  await gm.click('[data-dmore]'); await gm.waitForSelector('.vdice .tool-feed >> text=2d6+1d20'); await gm.click('[data-dmore]');
});
await step('the DM shows a handout and it pops up for players', async () => {
  await tab(gm, 'handouts'); await gm.fill('#hfind', '');
  if (await gm.locator('.vfold').count()) { const f = gm.locator('.vfold:not([open])').first(); if (await f.count()) await f.locator('summary').click(); }
  const btn = gm.locator('[data-show]:visible').first(); await btn.click(); await gm.waitForSelector('text=Showing');
  for (const p of players) { await p.waitForSelector('#vview img', { timeout: 8000 }); await p.waitForFunction(() => { const i = document.querySelector('#vview img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 }); }
  await shot(mara, 'vtt-04-spotlight'); await mara.click('#vvclose');
  if (!(await mara.locator('#vview').isHidden())) throw new Error('viewer did not close');
});
await step('the DM crops a handout and players see only that part', async () => {
  await gm.waitForSelector('#vview .vcrop img'); await gm.waitForFunction(() => document.querySelector('#vview .vcrop img').naturalWidth > 0);
  await gm.click('#vvcrop');
  const b = await gm.locator('#vview .vcrop').boundingBox();
  await gm.mouse.move(b.x + b.width * .25, b.y + b.height * .3); await gm.mouse.down(); await gm.mouse.move(b.x + b.width * .75, b.y + b.height * .6, { steps: 5 }); await gm.mouse.up();
  await gm.click('#vvshow'); await gm.waitForSelector('#vvwhole');
  await mara.waitForFunction(() => { const i = document.querySelector('#vview .vcrop .vrot'); return i && parseFloat(i.style.left) < -10 && parseFloat(i.style.top) < -10; }, null, { timeout: 8000 });
  const r = await mara.evaluate(() => { const c = document.querySelector('#vview .vcrop').getBoundingClientRect(); return c.width / c.height; });
  if (Math.abs(r - (0.5 * 980) / (0.3 * 1268)) > 0.25 && Math.abs(r - (0.5 * 1163) / (0.3 * 1505)) > 0.25 && Math.abs(r - (0.5 * 1800) / (0.3 * 1391)) > 0.25) throw new Error('crop shape off: ' + r);
  await shot(mara, 'vtt-07-crop'); await shot(gm, 'vtt-08-gm-crop');
  // a player can't crop or show anything
  const token = await mara.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token')));
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }); await sb.auth.setSession({ access_token: token.access_token, refresh_token: token.refresh_token });
  const st = await sb.from('vtt_state').select('spotlight,spotlight_crop').single(); if (st.error) throw st.error;
  const r2 = await sb.rpc('vtt_spotlight_crop', { p_campaign: cid, p_handout: st.data.spotlight, p_crop: { x: 0, y: 0, w: 1, h: 1 } });
  if (!r2.error) throw new Error('player could crop');
  await gm.click('#vvwhole'); await mara.waitForFunction(() => { const i = document.querySelector('#vview .vcrop .vrot'); return i && Math.abs(parseFloat(i.style.left)) < 1; }, null, { timeout: 8000 });
});
await step('the DM rotates the handout and players see it turned', async () => {
  const shape = p => p.evaluate(() => { const r = document.querySelector('#vview .vcrop').getBoundingClientRect(); return r.width / r.height; });
  const before = await shape(mara);
  await gm.click('#vvrot');
  await mara.waitForFunction(() => /rotate\(90deg\)/.test(document.querySelector('#vview .vcrop img')?.style.transform || ''), null, { timeout: 8000 });
  await mara.waitForTimeout(300);
  const after = await shape(mara);
  if (Math.abs(after * before - 1) > 0.2) throw new Error(`handout did not turn: ${before} -> ${after}`);
  await shot(mara, 'vtt-11-handout-rotated');
  for (let i = 0; i < 3; i++) { await gm.click('#vvrot'); await gm.waitForTimeout(400); }
  await mara.waitForFunction(() => !document.querySelector('#vview .vcrop img')?.style.transform, null, { timeout: 8000 });
  await mara.click('#vvclose');
});
await step('players stay on the table: chat links, handouts and sheet open inside it', async () => {
  const url = mara.url();
  // Chat is in the docked bar along the bottom: open General there.
  await mara.click('#cdockbtn'); await mara.click(`#cdock [data-dock="open:ch:${psql(`select id from channels where campaign_id = '${cid}' and key = 'general'`)}"]`);
  await mara.locator('#cdock a:has-text("Open handout")').first().click();
  await mara.waitForSelector('#vview img'); if (mara.url() !== url) throw new Error('left the table: ' + mara.url());
  await mara.click('#vvclose');
  await mara.click('[data-rt=hand]'); await mara.click('[data-pane=hand] [data-open]'); await mara.waitForSelector('#vview img');
  if (mara.url() !== url) throw new Error('left the table'); await mara.click('#vvclose');
  await mara.click('[data-rt=sheet]'); await mara.waitForSelector('[data-pane=sheet]:not([hidden])');
  await mara.click('[data-rt=dice]'); await mara.click('#cdock .cwin:not(.cwin-list) .cwin-x');
  await gm.waitForTimeout(500); await shot(gm, 'vtt-05-gm-table');
});
await step('the DM paints fog away with the brush, then paints it back on', async () => {
  if (await gm.locator('#vview:not([hidden])').count()) await gm.click('#vview #vvclose');
  const alpha = (p, x, y) => p.evaluate(([x, y]) => { const c = document.querySelector('#vfog'); return c.getContext('2d').getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data[3]; }, [x, y]);
  if ((await alpha(mara, .8, .8)) < 200) throw new Error('spot not fogged to start with');
  await gm.click('[data-tool=reveal]'); await gm.click('[data-shape=brush]');
  if (!(await gm.locator('#vbsize').isVisible())) throw new Error('no brush size');
  await gm.waitForTimeout(300); // the brush controls add a row to the bar, and the map shrinks to fit on the next frame
  const b = await gm.locator('#vin').boundingBox();
  await gm.mouse.move(b.x + b.width * .7, b.y + b.height * .8); await gm.mouse.down(); await gm.mouse.move(b.x + b.width * .9, b.y + b.height * .8, { steps: 12 }); await gm.mouse.up();
  await mara.waitForFunction(() => { const c = document.querySelector('#vfog'); return c.getContext('2d').getImageData(Math.floor(c.width * .8), Math.floor(c.height * .8), 1, 1).data[3] === 0; }, null, { timeout: 8000 });
  if ((await alpha(mara, .8, .95)) < 200) throw new Error('brush revealed too much');
  await mara.waitForTimeout(300); await shot(mara, 'vtt-14-brush-reveal');
  await gm.click('[data-tool=cover]'); const b2 = await gm.locator('#vin').boundingBox(); Object.assign(b, b2);
  await gm.mouse.move(b.x + b.width * .75, b.y + b.height * .8); await gm.mouse.down(); await gm.mouse.move(b.x + b.width * .85, b.y + b.height * .8, { steps: 8 }); await gm.mouse.up();
  await mara.waitForFunction(() => { const c = document.querySelector('#vfog'); return c.getContext('2d').getImageData(Math.floor(c.width * .8), Math.floor(c.height * .8), 1, 1).data[3] > 200; }, null, { timeout: 8000 });
  if ((await alpha(mara, .71, .8)) !== 0) throw new Error('painting fog back covered too much');
  await mara.waitForTimeout(300); await shot(mara, 'vtt-15-brush-cover'); await shot(gm, 'vtt-16-gm-brush');
  await gm.click('[data-shape=box]'); await gm.click('[data-tool=move]');
  if (await gm.locator('#vfogshape').isVisible()) throw new Error('fog shape bar still showing');
});
await step('the DM crops the board and players see only that part of the map', async () => {
  const before = await mara.evaluate(() => { const r = document.querySelector('#vboard').getBoundingClientRect(); return r.width / r.height; });
  if (await gm.locator('#vview:not([hidden])').count()) await gm.click('#vview #vvclose');
  await gm.click('[data-tool=crop]');
  const b = await gm.locator('#vin').boundingBox();
  await gm.mouse.move(b.x + b.width * .2, b.y + b.height * .2); await gm.mouse.down(); await gm.mouse.move(b.x + b.width * .8, b.y + b.height * .45, { steps: 5 }); await gm.mouse.up();
  await gm.waitForFunction(() => parseFloat(document.querySelector('#vin').style.left) < -10, null, { timeout: 8000 });
  await mara.waitForFunction(() => parseFloat(document.querySelector('#vin').style.left) < -10, null, { timeout: 8000 });
  const after = await mara.evaluate(() => { const r = document.querySelector('#vboard').getBoundingClientRect(); return r.width / r.height; });
  if (!(after > before * 1.5)) throw new Error(`crop not applied: ${before} -> ${after}`);
  await mara.waitForTimeout(300); await shot(mara, 'vtt-09-board-crop'); await shot(gm, 'vtt-10-gm-board-crop');
  await gm.click('#vwhole'); await gm.waitForSelector('#vcropline:not([hidden])');
  if (parseFloat(await mara.evaluate(() => document.querySelector('#vin').style.left)) > -10) throw new Error("DM's whole-map switch changed the players' view");
  await gm.click('#vwhole'); await gm.waitForSelector('#vcropline', { state: 'hidden' });
  await tab(gm, 'boards'); await gm.click('#cropclear');
  await mara.waitForFunction(() => Math.abs(parseFloat(document.querySelector('#vin').style.left)) < 1, null, { timeout: 8000 });
});
await step('the DM rotates the board and fog, tokens and players turn with it', async () => {
  const shape = () => mara.evaluate(() => { const r = document.querySelector('#vboard').getBoundingClientRect(); return r.width / r.height; });
  const before = await shape(), t0 = await tokPos(mara, 'Mara');
  const fog0 = JSON.parse(execFileSync('psql', [DB, '-Atc', `select reveals from vtt_boards b join vtt_state s on s.board_id = b.id where s.campaign_id = '${cid}'`]).toString());
  await gm.click('#vrot');
  await mara.waitForFunction(() => /rotate\(90deg\)/.test(document.querySelector('#vmap')?.style.transform || ''), null, { timeout: 8000 });
  await mara.waitForTimeout(500);
  const after = await shape(), t1 = await tokPos(mara, 'Mara');
  if (Math.abs(after * before - 1) > 0.15) throw new Error(`board did not turn: ${before} -> ${after}`);
  if (Math.abs(t1.x - (1 - t0.y)) > 0.04 || Math.abs(t1.y - t0.x) > 0.04) throw new Error(`token did not turn with the map: ${JSON.stringify([t0, t1])}`);
  const fog1 = JSON.parse(execFileSync('psql', [DB, '-Atc', `select reveals from vtt_boards b join vtt_state s on s.board_id = b.id where s.campaign_id = '${cid}'`]).toString());
  const turnOk = (r, t) => !!r.c === !!t.c && (r.p ? t.r === r.r && t.p.length === r.p.length && r.p.every((v, j) => Math.abs(t.p[j % 2 ? j : j] - (j % 2 ? r.p[j - 1] : 1 - r.p[j + 1])) < 2e-4)
    : Math.abs(t.x - (1 - r.y - r.h)) < 1e-4 && Math.abs(t.y - r.x) < 1e-4);
  if (!fog0.some(r => r.p)) throw new Error('no brush strokes to turn');
  if (fog0.length !== fog1.length || fog0.some((r, i) => !turnOk(r, fog1[i]))) throw new Error('fog did not turn: ' + JSON.stringify([fog0, fog1]).slice(0, 400));
  await shot(mara, 'vtt-12-board-rotated'); await shot(gm, 'vtt-13-gm-board-rotated');
  // a player can't rotate
  const token = await mara.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token')));
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }); await sb.auth.setSession({ access_token: token.access_token, refresh_token: token.refresh_token });
  const r = await sb.rpc('vtt_rotate_board', { p_board: (await sb.from('vtt_state').select('board_id').single()).data.board_id, p_grid: 0 });
  if (!r.error) throw new Error('player could rotate the board');
  for (let i = 0; i < 3; i++) { await gm.click('#vrot'); await gm.waitForTimeout(600); }
  await mara.waitForFunction(() => !document.querySelector('#vmap')?.style.transform, null, { timeout: 8000 });
  await mara.waitForTimeout(500);
  const t2 = await tokPos(mara, 'Mara');
  if (Math.abs(t2.x - t0.x) > 0.04 || Math.abs(t2.y - t0.y) > 0.04) throw new Error('four turns did not bring the token back');
});
await step('the DM uploads a 3D model; players can only load it once it is in play', async () => {
  await tab(gm, 'models');
  if (!await gm.$eval('#mupbox', d => d.open)) await gm.click('#mupbox > summary'); await gm.setInputFiles('#mup input[type=file]', { name: 'tower.glb', mimeType: 'application/octet-stream', buffer: glbBox(3) });
  await gm.fill('#mup input[name=name]', 'Tower'); await gm.click('#mup button');
  await gm.waitForSelector('[data-mren]', { state: 'attached' }); if (!await gm.isVisible('[data-mren]')) await gm.click('.vfolds .vfold:has([data-mren]) > summary');
  const path = psql(`select path from vtt_models where campaign_id = '${cid}'`);
  const sb = await asPlayer(mara);
  const check = async () => ({ rows: (await sb.from('vtt_models').select('id').eq('campaign_id', cid)).data.length, file: !(await sb.storage.from('files').createSignedUrl(path, 60)).error });
  let c = await check(); if (c.rows || c.file) throw new Error('player could read a model not in play: ' + JSON.stringify(c));
  await gm.click('li:has([data-mren]) [data-place]'); await gm.waitForSelector('#psize');
  const placed = await gm.inputValue('#psize'); if (placed !== '1.3') throw new Error('a 2 m wide model should start 1.3 squares across, got ' + placed);
  c = await check(); if (c.rows !== 1 || !c.file) throw new Error('player could not read a model in play: ' + JSON.stringify(c));
  await gm.check('#phid'); await gm.waitForSelector('[data-psel] + .tag');
  c = await check(); if (c.rows || c.file) throw new Error('player could read a hidden model: ' + JSON.stringify(c));
  const hid = await sb.from('vtt_props').select('id').eq('campaign_id', cid); if (hid.data.length) throw new Error('player saw hidden scenery');
  await gm.uncheck('#phid'); await gm.waitForFunction(() => !document.querySelector('[data-psel] + .tag'));
  await gm.fill('#psize', '3'); await gm.press('#psize', 'Tab');
  // a player can't add or move scenery
  const ins = await sb.from('vtt_props').insert({ board_id: psql(`select board_id from vtt_state where campaign_id = '${cid}'`), campaign_id: cid, model_id: psql(`select id from vtt_models where campaign_id = '${cid}'`) });
  if (!ins.error) throw new Error('player could place scenery');
  // give Mara's token the model too
  await tab(gm, 'tokens'); await gm.click('[data-t]:text("Mara")');
  await gm.selectOption('#tf select[name=model]', { label: 'Tower' }); await gm.click('#tf button.primary');
  await gm.waitForFunction(() => !document.querySelector('#dlg[open]'));
});
await step('the DM uploads several models at once; bad files are listed and the rest go in', async () => {
  const count = () => +psql(`select count(*) from vtt_models where campaign_id = '${cid}'`);
  const glb = (name, h) => ({ name, mimeType: 'application/octet-stream', buffer: glbBox(h) });
  const before = count(), batch = [glb('Pier.glb', 1), glb('Crab.GLB', 2), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }, { name: 'Broken.glb', mimeType: '', buffer: Buffer.from('not a model') }, glb('Rock.glb', 4)];
  await tab(gm, 'models'); if (!await gm.$eval('#mupbox', d => d.open)) await gm.click('#mupbox > summary'); await gm.setInputFiles('#mup input[type=file]', batch);
  if (await gm.isVisible('#mup input[name=name]')) throw new Error('name box should be hidden for several files');
  await gm.click('#mup button:text("Upload 5 models")');
  // Switching tabs while it runs must not stop the upload or paint over the other tab.
  await tab(gm, 'tokens'); await gm.waitForSelector('.toast:has-text("3 models added")'); await gm.waitForTimeout(500);
  if (await gm.locator('#mup').count()) throw new Error('the upload painted over another tab');
  await tab(gm, 'models');
  const skipped = await gm.textContent('#mskips');
  if (!/notes\.txt: Only \.glb/.test(skipped) || !/Broken\.glb: That file is not a \.glb/.test(skipped)) throw new Error('skipped files not explained: ' + skipped);
  if (count() !== before + 3) throw new Error('expected 3 new models');
  const types = psql(`select distinct o.metadata->>'mimetype' from storage.objects o join vtt_models m on m.path = o.name where m.campaign_id = '${cid}'`);
  if (types !== 'model/gltf-binary') throw new Error('wrong file type in storage: ' + types);
  await shot(gm, 'vtt-18-gm-many-models'); await gm.click('#mskipsx');
  // The same files again add nothing twice.
  await gm.setInputFiles('#mup input[type=file]', [batch[0], batch[1], glb('Buoy.glb', 5)]); await gm.click('#mup button');
  await gm.waitForSelector('#mskips'); if (count() !== before + 4) throw new Error('a model was added twice');
  await gm.click('#mskipsx');
});
await step('models sort into folders by name, and the DM can move one by renaming it', async () => {
  // Tower, Pier, Crab, Rock, Buoy: all in Scenery. The site's own models are listed beside them, without rename or delete.
  if (await gm.locator('[data-fold="models:Scenery"] [data-mren]').count() !== 5 || await gm.locator('[data-fold="models:Door"] [data-place]').count() !== 6 || await gm.locator('[data-fold="models:Door"] [data-mren]').count()) throw new Error('wrong lists of models');
  for (const [from, to] of [['Crab', 'Creature - Crab'], ['Rock', 'Nature - Rock'], ['Buoy', 'Harbor - Buoy']]) {
    await gm.click(`[data-mren][aria-label="Rename ${from}"]`); await gm.fill('#mrf input[name=name]', to); await gm.click('#mrf button.primary');
    await gm.waitForFunction(() => !document.querySelector('#dlg[open]'));
  }
  await gm.waitForSelector('.vfold[data-fold="models:Harbor"]');
  const folders = await gm.$$eval('[data-fkind=models] > .vfold > summary', s => s.map(x => x.textContent.trim()));
  if (folders.join('|') !== '📁 Creature 1|📁 Door 6|📁 Harbor 1|📁 Nature 1|📁 Ruins 1|📁 Scenery 2') throw new Error('wrong folders: ' + folders.join('|'));
  if (await gm.textContent('[data-fold="models:Creature"] .main') !== 'Crab 0.0 MB') throw new Error('the folder name should not repeat in the row');
  // Close one; it stays closed after the panel redraws.
  await gm.click('[data-fold="models:Scenery"] > summary'); await tab(gm, 'tokens'); await tab(gm, 'models');
  if (await gm.$eval('[data-fold="models:Scenery"]', d => d.open)) throw new Error('a closed folder opened again');
  if (!await gm.isVisible('#mfind')) throw new Error('no search box for a long list');
  // "Your models" folds away like "Add 3D models", and stays folded.
  await gm.click('[data-fold="sec:models"] > summary'); await tab(gm, 'tokens'); await tab(gm, 'models');
  if (await gm.isVisible('[data-mren]')) throw new Error('the models list did not fold away');
  await shot(gm, 'vtt-19a-gm-models-folded');
  await gm.click('[data-fold="sec:models"] > summary'); await gm.waitForSelector('[data-mren]');
  await shot(gm, 'vtt-19-gm-model-folders');
  // The DM's tabs all show at once, with no sideways scrolling.
  const tabs = await gm.$eval('.vtt-tabs', n => ({ sw: n.scrollWidth, cw: n.clientWidth, all: [...n.children].every(a => { const r = a.getBoundingClientRect(), p = n.getBoundingClientRect(); return r.right <= p.right + 1 && r.left >= p.left - 1; }) }));
  if (tabs.sw > tabs.cw + 1 || !tabs.all) throw new Error('tabs overflow: ' + JSON.stringify(tabs));
});
await step('right-click menus: the DM gets every action, players only ping and their own token', async () => {
  const items = p => p.$$eval('#vctx [role=menuitem]', b => b.map(x => x.textContent.trim()));
  const spot = async (p, x, y) => { const r = await p.locator('#vin').boundingBox(); return { x: r.x + r.width * x, y: r.y + r.height * y }; };
  const rclick = async (p, at) => { await p.mouse.click(at.x, at.y, { button: 'right' }); await p.waitForSelector('#vctx'); };
  // DM on an empty spot: place a model there.
  let at = await spot(gm, 0.3, 0.7); await rclick(gm, at);
  let got = await items(gm);
  for (const want of ['📍 Ping here', '♟ Add a token here…', '🧊 Place a model here…', '☀ Reveal around here', '☁ Hide around here']) if (!got.includes(want)) throw new Error('DM spot menu is missing ' + want + ': ' + got.join(', '));
  const before = +psql(`select count(*) from vtt_props where campaign_id = '${cid}'`);
  await gm.click('#vctx [role=menuitem]:text("Place a model here")');
  await gm.waitForSelector('#vctx.vctx-pick'); await gm.fill('#vctx input[type=search]', 'tower'); await gm.click('#vctx [data-pm]:visible');
  await gm.waitForFunction(() => !document.querySelector('#vctx'));
  for (let i = 0; i < 40 && +psql(`select count(*) from vtt_props where campaign_id = '${cid}'`) === before; i++) await gm.waitForTimeout(150);
  const [px, py] = psql(`select x || ',' || y from vtt_props where campaign_id = '${cid}' order by created_at desc limit 1`).split(',').map(Number);
  if (Math.abs(px - 0.3) > 0.02 || Math.abs(py - 0.7) > 0.02) throw new Error(`model placed at ${px},${py}, not where the DM clicked`);
  // DM on a token: hide it, then show it again.
  const mt = await gm.locator('.vtok[aria-label="Mara"]').boundingBox();
  await rclick(gm, { x: mt.x + mt.width / 2, y: mt.y + mt.height / 2 });
  got = await items(gm);
  for (const want of ['✏️ Edit token…', '🙈 Hide from players', '⧉ Copy token', '🗑 Remove token']) if (!got.includes(want)) throw new Error('DM token menu is missing ' + want);
  await gm.click('#vctx [role=menuitem]:text("Hide from players")');
  for (let i = 0; i < 40 && psql(`select hidden from vtt_tokens where campaign_id = '${cid}' and label = 'Mara'`) !== 't'; i++) await gm.waitForTimeout(150);
  if (psql(`select hidden from vtt_tokens where campaign_id = '${cid}' and label = 'Mara'`) !== 't') throw new Error('hide from the menu did not save');
  await rclick(gm, { x: mt.x + mt.width / 2, y: mt.y + mt.height / 2 }); await gm.click('#vctx [role=menuitem]:text("Show to players")');
  for (let i = 0; i < 40 && psql(`select hidden from vtt_tokens where campaign_id = '${cid}' and label = 'Mara'`) !== 'f'; i++) await gm.waitForTimeout(150);
  // Escape closes the menu.
  await rclick(gm, at); await gm.keyboard.press('Escape'); if (await gm.locator('#vctx').count()) throw new Error('Escape did not close the menu');
  // A player on an empty spot: only ping and move their own token.
  await mara.waitForSelector('.vtok[aria-label="Mara"]');
  at = await spot(mara, 0.5, 0.5); await rclick(mara, at);
  got = await items(mara);
  if (got.join('|') !== '📍 Ping here|🎯 Move my token here') throw new Error('player spot menu: ' + got.join(', '));
  await mara.click('#vctx [role=menuitem]:text("Move my token here")');
  await gm.waitForTimeout(800); const g = await tokPos(gm, 'Mara'); if (Math.abs(g.x - 0.5) > 0.05 || Math.abs(g.y - 0.5) > 0.05) throw new Error('move from the menu did not reach the DM: ' + JSON.stringify(g));
  // On someone else's token a player can only ping; the ping reaches the DM.
  const nt = await mara.locator('.vtok[aria-label="Nico"]').boundingBox();
  await rclick(mara, { x: nt.x + nt.width / 2, y: nt.y + nt.height / 2 });
  got = await items(mara); if (got.join('|') !== '📍 Ping here') throw new Error('player menu on another token: ' + got.join(', '));
  await mara.click('#vctx [role=menuitem]'); await gm.waitForSelector('.vping', { state: 'attached', timeout: 5000 });
  await shot(gm, 'vtt-21-gm-menu-done');
});
await step('the 3D view shows the board, fog, tokens and scenery for the DM and players', async () => {
  for (const p of [gm, mara]) {
    await p.click('#v3d'); await p.waitForSelector('canvas.v3d-canvas');
    await p.waitForFunction(() => document.querySelector('#v3dwrap').__t3?.screenOf('token', [...document.querySelectorAll('.vtok')].find(b => b.getAttribute('aria-label') === 'Mara')?.dataset.tok), null, { timeout: 15000 });
  }
  await gm.waitForTimeout(1500); await shot(gm, 'vtt-19-gm-3d'); await shot(mara, 'vtt-20-player-3d');
  // Fog covers the same parts of the map in 3D as in 2D.
  await mara.click('[data-v3=top]'); await mara.waitForTimeout(400);
  const fogCheck = await mara.evaluate(() => {
    const c = document.querySelector('#vfog'), g = c.getContext('2d'), t3 = document.querySelector('#v3dwrap').__t3, out = { dark: null, open: null };
    for (let i = 1; i < 20 && !(out.dark && out.open); i++) for (let j = 1; j < 20; j++) {
      const x = i / 20, y = j / 20, a = g.getImageData(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1).data[3];
      if (a === 255 && !out.dark) out.dark = t3.sample(x, y); if (a === 0 && !out.open) out.open = t3.sample(x, y);
    }
    return out;
  });
  if (!fogCheck.dark || fogCheck.dark[0] + fogCheck.dark[1] + fogCheck.dark[2] > 90) throw new Error('fog missing in 3D: ' + JSON.stringify(fogCheck));
  if (!fogCheck.open || fogCheck.open[0] + fogCheck.open[1] + fogCheck.open[2] < 200) throw new Error('revealed map not drawn in 3D: ' + JSON.stringify(fogCheck));
  await mara.click('[data-v3=reset]'); await mara.waitForTimeout(300); await shot(mara, 'vtt-20-player-3d');
  if (await mara.locator('[data-tool=ping]').isEnabled()) throw new Error('ping should be off in 3D');
  const rows = psql(`select id from vtt_props where campaign_id = '${cid}' order by created_at limit 1`);
  if (!(await mara.evaluate(id => !!document.querySelector('#v3dwrap').__t3.screenOf('prop', id), rows))) throw new Error('player does not see the scenery');
});
await step('each person turns their own 3D view without moving anyone else\'s', async () => {
  const cam = p => p.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos().join(','));
  const g0 = await cam(gm), m0 = await cam(mara);
  // the DM orbits by dragging an empty corner, then turns with ↷
  const b = await gm.locator('canvas.v3d-canvas').boundingBox();
  await gm.mouse.move(b.x + b.width - 30, b.y + b.height - 30); await gm.mouse.down(); await gm.mouse.move(b.x + b.width - 230, b.y + b.height - 60, { steps: 8 }); await gm.mouse.up();
  await gm.click('[data-v3=right]');
  const g1 = await cam(gm); await mara.waitForTimeout(800);
  if (g1 === g0) throw new Error("the DM's view did not turn");
  if (await cam(mara) !== m0) throw new Error("the DM's turn moved the player's view");
  await mara.click('[data-v3=left]'); await gm.waitForTimeout(800);
  if (await cam(mara) === m0) throw new Error("the player's view did not turn");
  if (await cam(gm) !== g1) throw new Error("the player's turn moved the DM's view");
  await mara.click('[data-v3=reset]'); await gm.click('[data-v3=reset]');
});
await step('WASD and the arrow keys slide your own view, in 3D and on the flat map', async () => {
  const gm0 = await gm.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos()), m0 = await mara.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos());
  await mara.locator('canvas.v3d-canvas').click({ position: { x: 5, y: 300 } }).catch(() => {});
  await mara.keyboard.down('d'); await mara.waitForTimeout(400); await mara.keyboard.up('d');
  await mara.keyboard.down('ArrowUp'); await mara.waitForTimeout(300); await mara.keyboard.up('ArrowUp');
  await mara.waitForTimeout(200);
  const m1 = await mara.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos()), gm1 = await gm.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos());
  if (m1.join() === m0.join()) throw new Error('keys did not move the 3D view');
  if (Math.abs(m1[1] - m0[1]) > 0.5) throw new Error('panning should not change the camera height');
  if (gm1.join() !== gm0.join()) throw new Error('a player panning moved the DM view');
  // Typing in chat does not pan.
  await mara.click('[data-v3=reset]'); await mara.waitForTimeout(600);
  const m2 = await mara.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos());
  await mara.locator('.vtt-chat #dexpr').focus(); await mara.keyboard.type('wasd'); await mara.waitForTimeout(300);
  if ((await mara.evaluate(() => document.querySelector('#v3dwrap').__t3.camPos())).join() !== m2.join()) throw new Error('typing in chat panned the view');
  await mara.locator('.vtt-chat #dexpr').fill('');
  // Flat map: zoom in, then the arrow keys scroll it.
  await gm.click('#v3d'); await gm.waitForSelector('#v3dwrap', { state: 'hidden' });
  for (let i = 0; i < 6; i++) await gm.click('#zin');
  await gm.locator('#vtitle').click();
  const sx0 = await gm.$eval('#vscroll', e => e.scrollLeft);
  await gm.keyboard.down('ArrowRight'); await gm.waitForTimeout(300); await gm.keyboard.up('ArrowRight');
  const sx1 = await gm.$eval('#vscroll', e => e.scrollLeft);
  if (!(sx1 > sx0 + 20)) throw new Error(`arrow key did not scroll the map: ${sx0} -> ${sx1}`);
  for (let i = 0; i < 6; i++) await gm.click('#zout');
  await gm.click('#v3d'); await gm.waitForSelector('canvas.v3d-canvas');
  await gm.waitForFunction(() => document.querySelector('#v3dwrap').__t3?.screenOf);
});
await step('right-click in 3D: the DM turns a scenery piece, a player gets only ping', async () => {
  const id = psql(`select id from vtt_props where campaign_id = '${cid}' order by created_at desc limit 1`), t0 = +psql(`select turn from vtt_props where id = '${id}'`);
  const s = await gm.evaluate(i => document.querySelector('#v3dwrap').__t3.screenOf('prop', i), id);
  await gm.mouse.click(s.x, s.y, { button: 'right' }); await gm.waitForSelector('#vctx');
  await gm.click('#vctx [role=menuitem]:text("Turn 45°")');
  for (let i = 0; i < 40 && +psql(`select turn from vtt_props where id = '${id}'`) === t0; i++) await gm.waitForTimeout(150);
  if (+psql(`select turn from vtt_props where id = '${id}'`) !== (t0 + 45) % 360) throw new Error('turn from the 3D menu did not save');
  if (!await gm.locator('#vctx').count()) throw new Error('the menu should stay open for repeated turns');
  await gm.keyboard.press('Escape');
  const r = await mara.locator('canvas.v3d-canvas').boundingBox();
  await mara.mouse.click(r.x + r.width * 0.5, r.y + r.height * 0.55, { button: 'right' }); await mara.waitForSelector('#vctx');
  const got = await mara.$$eval('#vctx [role=menuitem]', b => b.map(x => x.textContent.trim()));
  if (got.some(x => /^↻ Turn (?!45° \(R)|Remove|Hide|Place|Add|Reveal/.test(x))) throw new Error('player got DM actions in 3D: ' + got.join(', '));
  await mara.click('#vctx [role=menuitem]:text("Ping here")');
});
await step('tokens turn and change size on the board: right-click, R, and a player with their own token only', async () => {
  const id = psql(`select id from vtt_tokens where campaign_id = '${cid}' and label = 'Mara'`), col = c => psql(`select ${c} from vtt_tokens where id = '${id}'`);
  const until = async (c, v, what) => { for (let i = 0; i < 40 && col(c) !== v; i++) await gm.waitForTimeout(150); if (col(c) !== v) throw new Error(`${what}: ${c} is ${col(c)}, not ${v}`); };
  const at = p => p.evaluate(i => document.querySelector('#v3dwrap').__t3.screenOf('token', i), id);
  const [x0, y0] = col("x || ',' || y").split(','); // (away from the scenery meanwhile)
  psql(`update vtt_tokens set turn = 0, size = 1, x = 0.7, y = 0.8 where id = '${id}'`); await gm.waitForTimeout(1500);
  let s = await at(gm); await gm.mouse.click(s.x, s.y, { button: 'right' }); await gm.waitForSelector('#vctx');
  await gm.click('#vctx [role=menuitem]:text("Turn 45°")'); await until('turn', '45', 'turn from the menu');
  await gm.keyboard.press('r'); await until('turn', '90', 'R with the menu open');
  await gm.click('#vctx [role=menuitem]:text("Bigger")'); await until('size', '1.25', 'bigger');
  await gm.click('#vctx [role=menuitem]:text("Smaller")'); await until('size', '1', 'smaller');
  await gm.keyboard.press('Escape');
  s = await at(gm); await gm.mouse.move(s.x + 2, s.y); await gm.mouse.move(s.x, s.y);
  await gm.keyboard.press('r'); await gm.keyboard.press('r'); await until('turn', '180', 'two quick R');
  await gm.keyboard.press('Shift+R'); await until('turn', '135', 'Shift+R'); await shot(gm, 'token-turned');
  await gm.keyboard.press('Control+Shift+KeyX'); if (col('turn') !== '135') throw new Error('another key turned it');
  await mara.waitForFunction(i => document.querySelector('#v3dwrap').__t3.tokenTurn(i) === 135, id, { timeout: 8000 });
  // The player turns their own token, and no one else's.
  s = await at(mara); await mara.mouse.click(s.x, s.y, { button: 'right' }); await mara.waitForSelector('#vctx');
  const got = await mara.$$eval('#vctx [role=menuitem]', b => b.map(x => x.textContent.trim())); if (!got.some(x => /Turn 45/.test(x)) || got.some(x => /Bigger|Edit|Remove/.test(x))) throw new Error('player token menu: ' + got.join(', '));
  await mara.keyboard.press('Escape'); await mara.keyboard.press('r'); await until('turn', '180', 'a player presses R');
  const other = psql(`select id from vtt_tokens where campaign_id = '${cid}' and member_user is null limit 1`), { error } = await (await asPlayer(mara)).rpc('vtt_turn', { p_token: other, p_turn: 90 });
  if (!error) throw new Error("a player turned someone else's token");
  await gm.waitForFunction(i => document.querySelector('#v3dwrap').__t3.tokenTurn(i) === 180, id, { timeout: 8000 });
  psql(`update vtt_tokens set x = ${x0}, y = ${y0} where id = '${id}'`); await gm.waitForTimeout(1500);
});
await step('R turns unlocked scenery and leaves locked scenery alone', async () => {
  const id = psql(`select id from vtt_props where campaign_id = '${cid}' order by created_at desc limit 1`), turn = () => +psql(`select turn from vtt_props where id = '${id}'`), t0 = turn();
  // (the tokens step aside: one just behind locked scenery would be turned instead)
  const was = psql(`select id || ',' || x || ',' || y from vtt_tokens where campaign_id = '${cid}'`).split('\n').map(l => l.split(','));
  psql(`update vtt_tokens set x = 0.7, y = 0.8 where campaign_id = '${cid}'`); await gm.waitForTimeout(1500);
  const s = await gm.evaluate(i => document.querySelector('#v3dwrap').__t3.screenOf('prop', i), id); await gm.mouse.move(s.x + 2, s.y); await gm.mouse.move(s.x, s.y);
  await gm.keyboard.press('r'); for (let i = 0; i < 40 && turn() === t0; i++) await gm.waitForTimeout(150); if (turn() !== (t0 + 45) % 360) throw new Error('R did not turn the scenery');
  psql(`update vtt_props set locked = true where id = '${id}'`); await gm.waitForTimeout(1200);
  await gm.keyboard.press('r'); await gm.waitForSelector('text=That piece is locked'); await gm.waitForTimeout(600); if (turn() !== (t0 + 45) % 360) throw new Error('locked scenery turned');
  psql(`update vtt_props set locked = false, turn = ${t0} where id = '${id}'`); for (const [i, x, y] of was) psql(`update vtt_tokens set x = ${x}, y = ${y} where id = '${i}'`); await gm.waitForTimeout(1500);
});
await step('a player drags their token in 3D and it moves for everyone', async () => {
  const id = psql(`select id from vtt_tokens where campaign_id = '${cid}' and label = 'Mara'`);
  const before = psql(`select x || ',' || y from vtt_tokens where id = '${id}'`);
  await mara.click('[data-v3=top]'); await mara.waitForTimeout(400);
  const a = await mara.evaluate(id => document.querySelector('#v3dwrap').__t3.screenOf('token', id), id);
  const box = await mara.locator('canvas.v3d-canvas').boundingBox();
  const to = { x: Math.max(box.x + 20, Math.min(box.x + box.width - 20, a.x + 90)), y: Math.max(box.y + 20, Math.min(box.y + box.height - 20, a.y + 40)) };
  await mara.mouse.move(a.x, a.y); await mara.mouse.down(); await mara.mouse.move(to.x, to.y, { steps: 10 }); await mara.mouse.up();
  await gm.waitForFunction(id => true, id);
  for (let i = 0; i < 40 && psql(`select x || ',' || y from vtt_tokens where id = '${id}'`) === before; i++) await mara.waitForTimeout(200);
  const after = psql(`select x || ',' || y from vtt_tokens where id = '${id}'`);
  if (after === before) throw new Error('token did not move');
  await gm.waitForTimeout(800); await shot(mara, 'vtt-21-player-3d-moved'); await shot(gm, 'vtt-22-gm-3d-moved');
  for (const p of [gm, mara]) { await p.click('#v3d'); await p.waitForSelector('#v3dwrap', { state: 'hidden' }); }
});
await step('the DM makes scenery solid so tokens stand on it, and locks it in place', async () => {
  const pid = psql(`select id from vtt_props where campaign_id = '${cid}' order by created_at limit 1`);
  const tid = psql(`select id from vtt_tokens where campaign_id = '${cid}' and label = 'Mara'`);
  const [px, py] = psql(`select x || ',' || y from vtt_props where id = '${pid}'`).split(',').map(Number);
  const away = psql(`select x || ',' || y from vtt_tokens where id = '${tid}'`);
  // Clear the spot so right-clicks land on the scenery, not a token standing there.
  psql(`update vtt_tokens set x = 0.85, y = 0.85 where campaign_id = '${cid}' and abs(x - ${px}) < 0.15 and abs(y - ${py}) < 0.15`); await gm.waitForTimeout(800);
  for (const p of [gm, mara]) { await p.click('#v3d'); await p.waitForFunction(id => document.querySelector('#v3dwrap').__t3?.screenOf('prop', id), pid, { timeout: 15000 }); }
  const menu = async () => { const s = await (await gm.waitForFunction(i => document.querySelector('#v3dwrap').__t3?.screenOf('prop', i), pid, { timeout: 10000 })).jsonValue(); await gm.mouse.click(s.x, s.y + 6, { button: 'right' }); await gm.waitForSelector('#vctx', { timeout: 5000 }); return gm.$$eval('#vctx [role=menuitem]', b => b.map(x => x.textContent.trim())); };
  let got = await menu();
  if (!got.includes('⛰ Make solid (tokens stand on it)')) throw new Error('scenery menu: ' + got.join(', '));
  await gm.click('#vctx [role=menuitem]:text("Make solid")');
  for (let i = 0; i < 40 && psql(`select solid from vtt_props where id = '${pid}'`) !== 't'; i++) await gm.waitForTimeout(150);
  // Lock it: the quick actions go away and dragging it does nothing.
  await menu(); await gm.click('#vctx [role=menuitem]:text("Lock in place")');
  for (let i = 0; i < 40 && psql(`select locked from vtt_props where id = '${pid}'`) !== 't'; i++) await gm.waitForTimeout(150);
  await gm.waitForTimeout(300);
  got = await menu();
  if (got.some(x => /Turn|Bigger|Smaller|Remove/.test(x)) || !got.includes('🔓 Unlock')) throw new Error('locked menu: ' + got.join(', '));
  await gm.keyboard.press('Escape');
  const before = psql(`select x || ',' || y from vtt_props where id = '${pid}'`);
  const s = await (await gm.waitForFunction(i => document.querySelector('#v3dwrap').__t3?.screenOf('prop', i), pid)).jsonValue();
  await gm.mouse.move(s.x, s.y + 6); await gm.mouse.down(); await gm.mouse.move(s.x + 140, s.y + 60, { steps: 8 }); await gm.mouse.up(); await gm.waitForTimeout(800);
  if (psql(`select x || ',' || y from vtt_props where id = '${pid}'`) !== before) throw new Error('a locked piece moved');
  await gm.click('[data-v3=reset]'); await gm.waitForTimeout(1500); // let the camera settle
  await menu(); await gm.click('#vctx [role=menuitem]:text("Unlock")');
  for (let i = 0; i < 40 && psql(`select locked from vtt_props where id = '${pid}'`) !== 'f'; i++) await gm.waitForTimeout(150);
  // Mara on the solid piece stands on top of it, for the DM and the player.
  const y = p => p.evaluate(id => document.querySelector('#v3dwrap').__t3.tokenY(id), tid);
  if (await y(mara) !== 0) throw new Error('token off the scenery should stand on the ground');
  psql(`update vtt_tokens set x = ${px}, y = ${py} where id = '${tid}'`);
  for (const p of [gm, mara]) await p.waitForFunction(id => document.querySelector('#v3dwrap').__t3.tokenY(id) > 1, tid, { timeout: 10000 });
  await mara.waitForTimeout(300); await shot(mara, 'vtt-23-player-on-solid');
  const [ax, ay] = away.split(','); psql(`update vtt_tokens set x = ${ax}, y = ${ay} where id = '${tid}'`);
  for (const p of [gm, mara]) { await p.click('#v3d'); await p.waitForSelector('#v3dwrap', { state: 'hidden' }); }
});
await step('the DM snaps scenery to the grid from its right-click menu', async () => {
  const pid = psql(`select id from vtt_props where campaign_id = '${cid}' order by created_at limit 1`);
  const grid = +psql(`select b.grid from vtt_boards b join vtt_props p on p.board_id = b.id where p.id = '${pid}'`);
  const was = psql(`select x || ',' || y from vtt_props where id = '${pid}'`);
  psql(`update vtt_props set x = 0.513, y = 0.47 where id = '${pid}'`);
  await gm.click('#v3d'); await gm.waitForFunction(id => document.querySelector('#v3dwrap').__t3?.screenOf('prop', id), pid, { timeout: 15000 }); await gm.waitForTimeout(1200);
  const at = async () => (await (await gm.waitForFunction(i => document.querySelector('#v3dwrap').__t3?.screenOf('prop', i), pid, { timeout: 10000 })).jsonValue());
  let s = await at(); await gm.mouse.click(s.x, s.y + 6, { button: 'right' }); await gm.waitForSelector('#vctx');
  await gm.click('#vctx [role=menuitem]:text("Snap to grid")');
  for (let i = 0; i < 40 && psql(`select snap from vtt_props where id = '${pid}'`) !== 't'; i++) await gm.waitForTimeout(150);
  const onGrid = () => { const [x, size] = psql(`select x || ',' || size from vtt_props where id = '${pid}'`).split(',').map(Number);
    const want = Math.max(1, Math.round(size)) % 2 ? 0.5 : 0, f = ((x * grid) % 1 + 1) % 1; return Math.min(Math.abs(f - want), 1 - Math.abs(f - want)) < 0.02; };
  if (!onGrid()) throw new Error('snapping did not line the piece up with the squares: ' + psql(`select x || ',' || size from vtt_props where id = '${pid}'`));
  // Dragged, it still lands on the grid.
  const before = psql(`select x from vtt_props where id = '${pid}'`);
  await gm.waitForTimeout(500); s = await at();
  await gm.mouse.move(s.x, s.y + 6); await gm.mouse.down(); await gm.mouse.move(s.x + 97, s.y + 43, { steps: 8 }); await gm.mouse.up();
  for (let i = 0; i < 40 && psql(`select x from vtt_props where id = '${pid}'`) === before; i++) await gm.waitForTimeout(150);
  if (psql(`select x from vtt_props where id = '${pid}'`) === before) throw new Error('the snapped piece did not move');
  if (!onGrid()) throw new Error('a dragged snapped piece left the grid');
  const [x0, y0] = was.split(','); psql(`update vtt_props set x = ${x0}, y = ${y0}, snap = false where id = '${pid}'`);
  await gm.click('#v3d'); await gm.waitForSelector('#v3dwrap', { state: 'hidden' });
});
await step('changing the grid keeps scenery the same size on the map', async () => {
  const pid = psql(`select id from vtt_props where campaign_id = '${cid}' order by created_at limit 1`);
  const bid = psql(`select board_id from vtt_props where id = '${pid}'`);
  const g0 = +psql(`select grid from vtt_boards where id = '${bid}'`), s0 = +psql(`select size from vtt_props where id = '${pid}'`);
  await gm.click('#v3d'); await gm.waitForFunction(id => document.querySelector('#v3dwrap').__t3?.screenOf('prop', id), pid, { timeout: 15000 });
  await tab(gm, 'boards');
  const g1 = (g0 || 25) * 2;
  await gm.fill('#bgrid', String(g1)); await gm.press('#bgrid', 'Tab');
  for (let i = 0; i < 40 && +psql(`select size from vtt_props where id = '${pid}'`) === s0; i++) await gm.waitForTimeout(150);
  const s1 = +psql(`select size from vtt_props where id = '${pid}'`);
  if (Math.abs(s1 - Math.min(200, s0 * 2)) > 0.02) throw new Error(`size ${s0} became ${s1} after doubling the grid`);
  await gm.waitForTimeout(600); await shot(gm, 'vtt-24-gm-grid-on-top');
  // The DM turns the grid off and on for one piece from the right-click menu.
  for (const [item, want] of [['Hide the grid on top', 'f'], ['Show the grid on top', 't']]) {
    const at = await (await gm.waitForFunction(i => document.querySelector('#v3dwrap').__t3?.screenOf('prop', i), pid)).jsonValue();
    await gm.mouse.click(at.x, at.y + 6, { button: 'right' }); await gm.waitForSelector('#vctx');
    await gm.click(`#vctx [role=menuitem]:text("${item}")`);
    for (let i = 0; i < 40 && psql(`select grid from vtt_props where id = '${pid}'`) !== want; i++) await gm.waitForTimeout(150);
    if (psql(`select grid from vtt_props where id = '${pid}'`) !== want) throw new Error(item + ' did not save');
    await gm.waitForTimeout(400);
  }
  await gm.fill('#bgrid', String(g0)); await gm.press('#bgrid', 'Tab');
  for (let i = 0; i < 40 && +psql(`select size from vtt_props where id = '${pid}'`) === s1; i++) await gm.waitForTimeout(150);
  if (Math.abs(+psql(`select size from vtt_props where id = '${pid}'`) - s0) > 0.02) throw new Error('size did not come back');
  await gm.click('#v3d'); await gm.waitForSelector('#v3dwrap', { state: 'hidden' });
});
await step('the DM links scenery to a blank board and follows the link; players go along', async () => {
  // A blank board with no picture, for a room built from 3D models.
  await tab(gm, 'boards'); await gm.click('#nb'); await gm.waitForSelector('#bf');
  await gm.fill('#bf input[name=name]', 'Below deck'); await gm.check('#bf input[name=src][value=blank]'); await gm.click('#bf button.primary');
  await gm.waitForFunction(() => !document.querySelector('#dlg[open]'));
  const below = psql(`select id from vtt_boards where campaign_id = '${cid}' and name = 'Below deck'`);
  if (!below || psql(`select coalesce(map_path, 'none') from vtt_boards where id = '${below}'`) !== 'none') throw new Error('blank board not made');
  const harbor = psql(`select board_id from vtt_state where campaign_id = '${cid}'`);
  await gm.click(`[data-b="${harbor}"]`); await gm.waitForTimeout(500);
  await gm.click('#v3d'); const pid = psql(`select id from vtt_props where campaign_id = '${cid}' and board_id = '${harbor}' order by created_at limit 1`);
  await gm.waitForFunction(id => document.querySelector('#v3dwrap').__t3?.screenOf('prop', id), pid, { timeout: 15000 });
  const at = async () => (await gm.waitForFunction(id => document.querySelector('#v3dwrap').__t3?.screenOf('prop', id), pid)).jsonValue();
  let s = await at(); await gm.mouse.click(s.x, s.y + 6, { button: 'right' }); await gm.waitForSelector('#vctx');
  await gm.click('#vctx [role=menuitem]:text("Link to a board")'); await gm.waitForSelector('#vctx [data-lb]');
  await gm.click(`#vctx [data-lb="${below}"]`);
  for (let i = 0; i < 40 && psql(`select coalesce(link_board::text, '') from vtt_props where id = '${pid}'`) !== below; i++) await gm.waitForTimeout(150);
  if (psql(`select coalesce(link_board::text, '') from vtt_props where id = '${pid}'`) !== below) throw new Error('link not saved');
  // A player can't link scenery, and links can't point into another campaign.
  const sbp = await asPlayer(mara);
  const up = await sbp.from('vtt_props').update({ link_board: null }).eq('id', pid).select();
  if (!up.error && up.data?.length) throw new Error('player changed a link');
  let cross = ''; try { psql(`update vtt_props set link_board = (select id from vtt_boards where campaign_id <> '${cid}' limit 1) where id = '${pid}' and exists (select 1 from vtt_boards where campaign_id <> '${cid}')`); } catch (e) { cross = String(e.message || e); }
  if (psql(`select coalesce(link_board::text, '') from vtt_props where id = '${pid}'`) !== below) throw new Error('a link pointed into another campaign');
  // Double-click opens it for the DM alone; players stay where they are until it is put on the table.
  s = await at(); await gm.mouse.dblclick(s.x, s.y + 6);
  await gm.waitForFunction(() => document.querySelector('#vtitle')?.textContent === 'Below deck'); await gm.waitForTimeout(400);
  if (psql(`select board_id from vtt_state where campaign_id = '${cid}'`) !== harbor) throw new Error('a double-click showed players another board');
  await gm.click('#vput');
  // First the DM picks who comes along: the party is ticked, others are not.
  await gm.waitForSelector('#cf');
  const ticks = await gm.$$eval('#cf [data-carry=token]', c => c.map(x => [x.parentElement.textContent.trim().split(/\s+/)[0], x.checked]));
  if (!ticks.some(([n, on]) => n === 'Mara' && on) || !ticks.some(([n, on]) => n === 'Nico' && on) || ticks.some(([n, on]) => n !== 'Mara' && n !== 'Nico' && on)) throw new Error('wrong defaults: ' + JSON.stringify(ticks));
  await gm.click('#cf button.primary');
  for (let i = 0; i < 40 && psql(`select board_id from vtt_state where campaign_id = '${cid}'`) !== below; i++) await gm.waitForTimeout(150);
  if (psql(`select board_id from vtt_state where campaign_id = '${cid}'`) !== below) throw new Error('the button did not move the table');
  await mara.waitForFunction(() => document.querySelector('#vtitle')?.textContent === 'Below deck', null, { timeout: 10000 });
  await gm.waitForFunction(() => document.querySelector('#vtitle')?.textContent === 'Below deck');
  const moved = psql(`select count(*) from vtt_tokens where board_id = '${below}' and label in ('Mara', 'Nico')`);
  if (moved !== '2') throw new Error('the party did not come along: ' + moved);
  if (psql(`select count(*) from vtt_tokens where board_id = '${harbor}' and label in ('Mara', 'Nico')`) !== '0') throw new Error('the party is still on the old board');
  await mara.waitForSelector('.vtok[aria-label="Mara"]', { state: 'attached', timeout: 10000 });
  await mara.waitForTimeout(500); await shot(mara, 'vtt-25-player-followed-link');
  // Back to the harbor for the rest of the tests.
  await gm.click('#v3d'); await gm.waitForSelector('#v3dwrap', { state: 'hidden' });
  psql(`update vtt_tokens set board_id = '${harbor}' where board_id = '${below}'`);
  psql(`update vtt_state set board_id = '${harbor}' where campaign_id = '${cid}'`);
  await tab(gm, 'boards'); await gm.click(`[data-b="${harbor}"]`); await gm.waitForTimeout(300);
  await gm.evaluate(() => {}); await mara.waitForTimeout(300);
});
await step('docked chat: messenger bar along the bottom, pop-ups, unread counts, windows fold and follow you; private stays private', async () => {
  const table = await mara.evaluate(() => location.hash);
  await mara.evaluate(t => { location.hash = t.replace(/\/table$/, ''); }, table);
  await mara.waitForSelector('#cdockbtn'); if (await mara.isVisible('#cdocklist')) throw new Error('chat list should start folded');
  const g = await asPlayer(gm), n = await asPlayer(nico);
  const general = psql(`select id from channels where campaign_id = '${cid}' and key = 'general'`);
  const maraId = await mara.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token')).user.id);
  const say = async body => { const r = await g.from('messages').insert({ campaign_id: cid, channel_id: general, body, mentions: [] }); if (r.error) throw r.error; };
  const gw = `#cdock .cwin[data-w="ch:${general}"]`;
  await say('Ahoy from the bridge');
  await mara.waitForSelector('.cpop:has-text("Ahoy from the bridge")', { timeout: 10000 });
  await mara.waitForFunction(() => document.querySelector('#cdockbtn .cdock-n')?.textContent === '1');
  await shot(mara, 'vtt-26-player-chat-popup');
  await mara.click('.cpop:has-text("Ahoy from the bridge")');
  await mara.waitForSelector(`${gw} [data-chview] .msg:has-text("Ahoy from the bridge")`, { timeout: 10000 });
  await mara.waitForFunction(() => getComputedStyle(document.querySelector('#cdockbtn .cdock-n')).display === 'none');
  const bar = await mara.locator(gw).boundingBox(), vh = mara.viewportSize().height;
  if (Math.abs(bar.y + bar.height - vh) > 2) throw new Error('chat window is not docked to the bottom');
  // A message to the open window shows there, with no pop-up and no unread count.
  await say('Second bell');
  await mara.waitForSelector(`${gw} .msg:has-text("Second bell")`, { timeout: 10000 });
  if (await mara.locator('.cpop:has-text("Second bell")').count()) throw new Error('pop-up for a message already on screen');
  // Folded down to its title bar, a new message pops up and counts on the bar.
  await mara.click(`${gw} .cwin-t`); await mara.waitForSelector(`${gw}.min`);
  await say('Third bell');
  await mara.waitForSelector('.cpop:has-text("Third bell")', { timeout: 10000 });
  await mara.waitForFunction(s => document.querySelector(s + ' .cwin-head .cdock-n')?.textContent === '1', gw);
  await mara.click(`${gw} .cwin-t`); await mara.waitForSelector(`${gw}:not(.min) .msg:has-text("Third bell")`, { timeout: 10000 });
  // The window stays open on the next page, still live.
  await mara.evaluate(t => { location.hash = t.replace(/\/table$/, '/party'); }, table);
  await mara.waitForTimeout(1200);
  if (!await mara.isVisible(`${gw} [data-chview]`)) throw new Error('chat window closed when changing pages');
  await say('Fourth bell');
  await mara.waitForSelector(`${gw} .msg:has-text("Fourth bell")`, { timeout: 10000 });
  // A private message from the DM to Mara pops up for her only, and opens in its own window beside General.
  const th = await g.rpc('start_dm', { p_campaign: cid, p_users: [maraId], p_title: '' }); if (th.error) throw th.error;
  const r = await g.from('dm_messages').insert({ thread_id: th.data, campaign_id: cid, body: 'Psst, a secret' }); if (r.error) throw r.error;
  await mara.waitForSelector('.cpop:has-text("Psst, a secret")', { timeout: 10000 });
  await mara.click('.cpop:has-text("Psst, a secret")');
  const dw = `#cdock .cwin[data-w="dm:${th.data}"]`;
  await mara.waitForSelector(`${dw} [data-dmview="${th.data}"] .msg:has-text("Psst, a secret")`, { timeout: 10000 });
  const a = await mara.locator(gw).boundingBox(), b = await mara.locator(dw).boundingBox();
  if (!(b.x + b.width <= a.x + 1)) throw new Error('windows are not side by side');
  await shot(mara, 'vtt-27-player-chat-window');
  if ((await n.from('dm_messages').select('id').eq('thread_id', th.data)).data?.length) throw new Error('Nico read a private message');
  await nico.waitForTimeout(500);
  if (await nico.locator('.cpop:has-text("Psst")').count()) throw new Error('Nico got a pop-up for a private message');
  // In a background browser tab, a new message makes the tab blink until Mara comes back.
  const title0 = await mara.title();
  await mara.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await say('Fifth bell');
  await mara.waitForFunction(() => /^\(1\) 💬 Keeper wrote/.test(document.title), null, { timeout: 10000 });
  await mara.waitForFunction(() => document.querySelector('link[rel~=icon]').href.startsWith('data:image/png'), null, { timeout: 4000 });
  await mara.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  if (await mara.title() !== title0) throw new Error('tab title did not go back: ' + await mara.title());
  // The chime is off until each person turns it on; it lives in the Chats list's settings window.
  await mara.click('#cdockbtn'); if (await mara.isVisible('#cdocksound')) throw new Error('settings window should start closed');
  await mara.click('#cdockset'); if (await mara.isChecked('#cdocksound')) throw new Error('sound should start off');
  await mara.check('#cdocksound'); if (await mara.evaluate(() => localStorage.getItem('7ds-chat-sound')) !== 'on') throw new Error('sound setting not kept');
  await mara.uncheck('#cdocksound'); await mara.click('#cdocksetx'); await mara.click('#cdockbtn');
  await mara.click(`${dw} [data-dock^=close]`); await mara.click(`${gw} .cwin-x`);
  if (await mara.locator('#cdock .cwin:not(.cwin-list)').count()) throw new Error('windows did not close');
  await mara.evaluate(t => { location.hash = t; }, table); await mara.waitForSelector('.vtok[aria-label="Mara"]', { state: 'attached' });
});
await step('live pointers: the table sees where a player points, and their character lights up', async () => {
  // Fresh windows for the DM and Mara (signed in again), so this checks the pointers on their own.
  const signIn = async name => { const p = await ctx(name + '2'); await p.goto(BASE + '/campaigns/'); await p.waitForSelector('#authform');
    if (await p.locator('#authform input[name=name]').count()) await p.click('[data-mode=in]');
    await p.fill('#authform input[name=email]', `${name.toLowerCase()}-${run}@example.com`); await p.fill('#authform input[name=password]', 'correct-horse-9'); await p.click('#authform button[type=submit]');
    await p.waitForTimeout(2500); await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector('.vtok', { state: 'attached' }); await p.waitForTimeout(2500); return p; };
  const g2 = await signIn('Keeper'), m2 = await signIn('Mara');
  await g2.evaluate(() => localStorage.setItem('7ds-vtt-3d', '0')); await m2.evaluate(() => localStorage.setItem('7ds-vtt-3d', '0'));
  if (await g2.locator('#v3d[aria-pressed=true]').count()) await g2.click('#v3d');
  if (await m2.locator('#v3d[aria-pressed=true]').count()) await m2.click('#v3d');
  const b = await m2.locator('#vtokens').boundingBox();
  const sx = b.x + b.width * 0.2, sy = b.y + b.height * 0.35;
  await m2.keyboard.down('f'); // (pointers show only while F is held)
  for (let i = 0; i < 60 && !await g2.locator('#vcursors .vcur:has-text("Mara")').count(); i++) { await m2.mouse.move(sx + (i % 6) * 6, sy); await m2.waitForTimeout(100); }
  await g2.waitForSelector('#vcursors .vcur:has-text("Mara")', { state: 'attached', timeout: 3000 });
  await nico.waitForSelector('#vcursors .vcur:has-text("Mara")', { state: 'attached', timeout: 8000 }); // (a pointer is a zero-size spot with its arrow and name hanging off it)
  await g2.waitForSelector('.vtok.lit[aria-label="Mara"]', { state: 'attached', timeout: 5000 });
  await m2.waitForSelector('.vtok.lit[aria-label="Mara"]', { state: 'attached', timeout: 5000 });
  if (await m2.locator('#vcursors .vcur').count()) throw new Error('Mara sees her own pointer drawn');
  await shot(g2, 'vtt-28-live-pointer');
  // In 3D the DM sees the pointer too.
  await g2.click('#v3d'); await g2.waitForSelector('#v3dwrap canvas'); await g2.waitForTimeout(1500);
  for (let i = 0; i < 30 && !await g2.evaluate(() => document.querySelector('#v3dwrap').__t3?.cursorCount() === 1); i++) { await m2.mouse.move(sx + (i % 4) * 5, sy + 4); await m2.waitForTimeout(120); }
  if (!await g2.evaluate(() => document.querySelector('#v3dwrap').__t3?.cursorCount() === 1)) throw new Error('no pointer in 3D');
  await g2.click('#v3d'); await g2.waitForSelector('#v3dwrap', { state: 'hidden' });
  // Pointer off the map: it goes away for everyone, and the glow with it.
  await m2.mouse.move(1, 1);
  await g2.waitForFunction(() => !document.querySelector('#vcursors .vcur'), null, { timeout: 8000 });
  await g2.waitForSelector('.vtok.lit[aria-label="Mara"]', { state: 'detached', timeout: 5000 });
  await g2.context().close(); await m2.context().close();
  pages.splice(pages.indexOf(g2), 1); pages.splice(pages.indexOf(m2), 1);
});
await step('taking the board off the table clears it for players', async () => {
  await tab(gm, 'boards'); await gm.click('#offt');
  await mara.waitForSelector('text=Waiting for the Dungeon Master', { timeout: 8000 });
});
await browser.close();
console.log(errors.length ? 'Console errors:\n' + errors.join('\n') : 'No console errors');
if (errors.length) process.exitCode = 1;
