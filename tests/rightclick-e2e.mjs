// Browser check that the browser's own right-click menu stays away from the tabletop, the Mac and the Windows way. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node rightclick-e2e.mjs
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
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/rightclick-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

const gm = await account('Keeper'), crew = [await account('Mara')];
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Boards test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()), mara = crew[0]; ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const map = `${cid}/gm/map-${run}.jpg`; ok(await gm.sb.storage.from('files').upload(map, new Blob([fs.readFileSync(new URL('../assets/art/map.jpg', import.meta.url))], { type: 'image/jpeg' }), { contentType: 'image/jpeg' }));
const board = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Cities - Testport', map_path: map, grid: 20, fog: false, reveals: [], sort: 1 }).select('id').single()).id;
const add = async (label, kind, x, y, more = {}) => ok(await gm.sb.from('vtt_tokens').insert({ board_id: board, campaign_id: cid, label, kind, color: '#b7791f', x, y, size: 1.4, hidden: false, ...more }).select('id').single()).id;
const hall = await add('Harbor hall', 'npc', 0.325, 0.4, { size: 1 }), smith = await add('Smith', 'npc', 0.525, 0.6, { size: 1 }), me = await add('Mara', 'pc', 0.825, 0.6, { size: 1, member_user: mara.id });
ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board }));
const row = async id => ok(await gm.sb.from('vtt_tokens').select('*').eq('id', id).single());

// Windows opens the browser's menu when the button is let go, a Mac when it goes down.
for (const windows of [false, true]) {
const on = windows ? 'Windows' : 'Mac', browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(windows ? ['--blink-settings=showContextMenuOnMouseUp=true'] : [])] });
async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; window.__cm = []; addEventListener('contextmenu', e => { const t = e.target; setTimeout(() => window.__cm.push({ own: !e.defaultPrevented, at: t.id || t.className || t.tagName })); }, true); }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  await p.goto(`${BASE}/campaigns/#/c/${cid}/table`); await p.waitForSelector(`.vtok[data-tok="${hall}"]`, { state: 'attached' }); return p;
}
// The browser's menus that came up since the last look, by what was clicked.
const leaks = async (p, some = true) => { await p.waitForTimeout(150); const l = await p.evaluate(() => window.__cm.splice(0)); if (some) assert.ok(l.length, 'a right-click was seen'); return l.filter(x => x.own).map(x => x.at); };
const flat = async (p, yes) => { if (await p.locator('canvas.v3d-canvas').count() ? yes : !yes) await p.click('#v3d'); await p.waitForSelector('canvas.v3d-canvas', { state: yes ? 'detached' : 'attached' }); };
for (const [who, name] of [[gm, 'DM'], [mara, 'player']]) {
  const p = await open(who), rc = (x, y) => p.mouse.click(x, y, { button: 'right' });
  for (const is3d of [false, true]) await step(`${on}, ${name}, ${is3d ? '3D' : 'flat'}: only our menu`, async () => {
    await flat(p, !is3d); await p.waitForTimeout(is3d ? 1500 : 300);
    const b = await p.locator(is3d ? 'canvas.v3d-canvas' : '#vboard').boundingBox(), low = Math.min(b.y + b.height, 860) - 6, right = Math.min(b.x + b.width, 1360) - 6;
    const bad = [];
    for (const [x, y] of [[b.x + b.width / 2, b.y + 200], [b.x + b.width / 2, low], [right, b.y + 200], [b.x + b.width / 2, b.y + 260]]) { await rc(x, y); bad.push(...await leaks(p)); }
    if (await p.locator('#vctx').count()) { const m = await p.locator('#vctx').boundingBox(); await rc(m.x + 40, m.y + 30); bad.push(...await leaks(p)); await p.keyboard.press('Escape'); }
    if (is3d) { await rc(...Object.values(await p.locator('.v3d-hint').boundingBox()).slice(0, 2).map(v => v + 5)); bad.push(...await leaks(p));
      await p.keyboard.press('Escape'); await p.mouse.move(b.x + b.width / 2, b.y + 200); await p.mouse.down({ button: 'right' }); await p.mouse.move(b.x + 200, 10, { steps: 5 }); await p.mouse.up({ button: 'right' }); bad.push(...await leaks(p)); assert.equal(await p.locator('#vctx').count(), 0, 'a drag opens no menu'); }
    assert.deepEqual(bad, []);
  });
  await step(`${on}, ${name}: a box to type in and Shift still give the browser's menu`, async () => {
    await p.evaluate(() => document.querySelector('.vtt').insertAdjacentHTML('beforeend', '<input id="tbox" style="position:fixed;left:400px;top:300px;z-index:99"><b id="plain" style="position:fixed;left:400px;top:360px;z-index:99">words</b>'));
    await p.click('#tbox', { button: 'right' }); await p.click('#plain', { button: 'right', modifiers: ['Shift'] }); assert.deepEqual(await leaks(p), ['tbox', 'plain']);
  });
}
await browser.close();
}
assert.deepEqual(errors, []);
console.log('All good.');
