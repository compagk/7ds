// Browser check of ships at sea on the tabletop: the DM makes the scene and lays ships round the players'
// ship, a player directs their own sailor, and a battle is played to its end. Needs the local stack and
// web server only. MODELS=<folder of .glb files> uses real ships and figures instead of plain boxes.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node sea-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import * as X from '../campaigns/js/seamodel.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); const t = Date.now(); try { await fn(); console.log(`ok (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/sea-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
// A box as a .glb: w x h x l metres.
function glb(w, h, l, rgba) {
  const F = [[[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]], [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]], [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]], [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]], [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]];
  const pos = [], nor = [], idx = []; F.forEach(([n, q], f) => { q.forEach(v => { pos.push(v[0] * w / 2, (v[1] + 1) / 2 * h, v[2] * l / 2); nor.push(...n); }); idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3); });
  const P = Buffer.from(new Float32Array(pos).buffer), N = Buffer.from(new Float32Array(nor).buffer), I = Buffer.from(new Uint16Array(idx).buffer), bin = Buffer.concat([P, N, I]);
  let J = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: rgba, metallicFactor: 0 } }], buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: P.length }, { buffer: 0, byteOffset: P.length, byteLength: N.length }, { buffer: 0, byteOffset: P.length + N.length, byteLength: I.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-w / 2, 0, -l / 2], max: [w / 2, h, l / 2] }, { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' }] }));
  J = Buffer.concat([J, Buffer.alloc((4 - J.length % 4) % 4, 32)]); const u = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  return Buffer.concat([u(0x46546c67, 2, 28 + J.length + bin.length, J.length, 0x4e4f534a), J, u(bin.length, 0x004e4942), bin]);
}

const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Sea test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const sheet = { id: 'sea1', setup: true, name: 'Mara', people: 'Human', level: 3, abilities: { STR: 14, DEX: 16, CON: 12, INT: 10, WIS: 12, CHA: 10 }, tools: 'Water vehicles', conditions: [], disciplines: [], weapons: [{ name: 'Cutlass', die: '1d8', ability: 'STR', prof: true, props: '' }], coins: {}, gear: [], godshard: { bound: false }, death: { s: 0, f: 0 } };
ok(await mara.sb.from('characters').insert({ owner: mara.id, id: 'sea1', name: 'Mara', data: sheet })); ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: 'sea1' }));
const real = process.env.MODELS && fs.readdirSync(process.env.MODELS).filter(f => /\.glb$/.test(f)).map(f => [f.slice(0, -4), fs.readFileSync(`${process.env.MODELS}/${f}`)]);
const beastModel = ['Creature - Test beast', glb(3, 3, 7, [0.3, 0.6, 0.5, 1])];
for (const [name, data] of real ? [...real, beastModel] : [['Ship - Test sloop', glb(5.5, 2, 18, [0.6, 0.4, 0.2, 1])], ['Ship - Test pirate cutter', glb(4, 1.6, 13, [0.2, 0.15, 0.15, 1])], ['Sailor - Blade', glb(0.6, 1.8, 0.6, [0.2, 0.4, 0.8, 1])], ['Pirate - Deckhand', glb(0.6, 1.8, 0.6, [0.8, 0.2, 0.2, 1])], beastModel]) {
  const path = `${cid}/gm/${name.replace(/\W+/g, '-')}-${run}.glb`; ok(await gm.sb.storage.from('files').upload(path, new Blob([data], { type: 'model/gltf-binary' }), { contentType: 'model/gltf-binary' })); ok(await gm.sb.from('vtt_models').insert({ campaign_id: cid, name, path, bytes: data.length }));
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: +process.env.SHARP || 1, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; const raf = requestAnimationFrame; window.requestAnimationFrame = f => setTimeout(() => raf(f), cfg.pause); }, { ...CFG, pause: +process.env.PAUSE || 300 }); // (few frames: the water is drawn without a graphics card here)
  const p = await c.newPage(); pages.push(p); p.setDefaultTimeout(12000); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`)); p.on('console', m => { if (/error|warning/.test(m.type()) && !/GL Driver|GPU stall|favicon|fonts\.g|ERR_FAILED|Multiple instances/.test(m.text())) errors.push(`[${who.email}] ${m.text()}`); });
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const table = p => p.goto(`${BASE}/campaigns/#/c/${cid}/table`), shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
const until = async (what, fn, ms = 20000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) { if (process.env.SLOW && Date.now() - t > 800) console.log('  ', what, Date.now() - t); return v; } if (errors.length || Date.now() - t > ms) throw new Error('Waited in vain: ' + what); await new Promise(r => setTimeout(r, 200)); } };
const sea = async () => ok(await gm.sb.from('sea_boards').select('*').eq('campaign_id', cid).single()), secret = async () => ok(await gm.sb.from('sea_secrets').select('*').eq('campaign_id', cid).single()).state;
const toks = async () => ok(await gm.sb.from('vtt_tokens').select('*').eq('campaign_id', cid)), props = async () => ok(await gm.sb.from('vtt_props').select('*').eq('campaign_id', cid));
const foeId = s => Object.keys(s.ships).find(id => id !== s.home);
const onDecks = async () => { const s = (await sea()).state, ps = await props(), out = {}; for (const t of await toks()) out[t.label] = Object.keys(s.ships).find(id => X.onShip(t, ps.find(p => p.id === id), s.ships[id], 200)) || null; return { s, out }; };
// Gives somebody the turn, with nothing in the way.
const turnTo = async (k, more = '') => { await until('the DM browser to be idle', async () => !Object.keys((await sea()).orders).length); const r = await sea(), s = r.state; s.battle.turn = s.battle.order.findIndex(o => o.k === k || o.n === k); s.battle.acted = false; s.battle.hits = {}; more && more(s); assert.ok(ok(await gm.sb.rpc('sea_save', { p_board: r.board_id, p_rev: r.rev, p_state: s, p_done: 'all' })) > 0); };

const G = await open(gm), M = await open(mara);
await step('the DM makes a scene: two ships, the party and pirates, on moving water', async () => {
  await table(G); await G.click('[data-tab=sea]'); await G.click('#seanew'); await G.waitForSelector('#seaf');
  await G.click('#seaf button.primary'); await G.waitForSelector('.seapad', { timeout: 60000 }); await until('the water', () => G.evaluate(() => !!document.querySelector('#v3dwrap').__t3?.sea()?.ready()), 60000);
  const { s, out } = await onDecks(); assert.equal(Object.keys(s.ships).length, 2); assert.equal(s.ships[foeId(s)].gap, 140); assert.equal(out.Mara, s.home); assert.equal(out.Captain, foeId(s)); assert.equal(Object.values(out).filter(x => !x).length, 0);
  assert.equal(Object.keys(s.ships[foeId(s)]).includes('num'), false, 'the pirate ship keeps its numbers from the players');
});
await step('Ctrl+Z takes back a ship turned by hand, crew and all', async () => {
  const s = (await sea()).state, id = foeId(s), snapAll = async () => ({ p: await props(), t: await toks() }), a = await snapAll();
  await G.waitForTimeout(2500);
  const at = await G.evaluate(id => { const t = document.querySelector('#v3dwrap').__t3, r = document.querySelector('#v3dwrap').getBoundingClientRect(); for (let y = r.top + 40; y < r.bottom - 40; y += 6) for (let x = r.left + 60; x < r.right - 40; x += 6) { const k = t.pick(x, y); if (k?.kind === 'prop' && k.id === id && document.elementFromPoint(x, y)?.tagName === 'CANVAS' && [[-5, 0], [5, 0], [0, -5], [0, 5]].every(([a, b]) => t.pick(x + a, y + b)?.id === id)) return { x, y }; } }, id); // well inside her, because she rocks
  assert.ok(at, 'ship in view');
  for (let i = 0; ; i++) { await G.mouse.click(at.x, at.y, { button: 'right' }); await G.waitForSelector('#vctx'); if (await G.locator('#vctx button:has-text("Hide her")').count()) break; assert.ok(i < 8, 'the menu of the ship, not of a pirate on her'); await G.keyboard.press('Escape'); await G.waitForTimeout(400); }
  await G.click('#vctx button:has-text("Turn 45")');
  const cap = l => l.t.find(t => t.label === 'Captain');
  await until('ship and crew turned', async () => { const b = await snapAll(); return b.p.find(p => p.id === id).turn !== a.p.find(p => p.id === id).turn && Math.hypot(cap(b).x - cap(a).x, cap(b).y - cap(a).y) > 1e-4; });
  await G.waitForTimeout(500); await G.keyboard.press('Control+z'); await G.waitForSelector('#toasts .toast:has-text("Undone: turning")');
  await until('all back', async () => { const b = await snapAll(); return a.p.every(p => { const q = b.p.find(o => o.id === p.id); return q.turn === p.turn && Math.abs(q.x - p.x) < 1e-3; }) && a.t.every(t => { const q = b.t.find(o => o.id === t.id); return Math.hypot(q.x - t.x, q.y - t.y) < 1e-3; }); });
  await G.waitForTimeout(1500); assert.equal((await onDecks()).out.Captain, id);
  await G.keyboard.press('Control+z'); await G.waitForSelector('#toasts .toast:has-text("Nothing to undo")');
});
await step('a player sees nothing until it is on the table, then the sea in 3D', async () => {
  await table(M); await M.waitForSelector('text=Waiting for the Dungeon Master'); assert.equal(ok(await mara.sb.from('sea_boards').select('*')).length, 0);
  await G.click('#sealive'); await until('the player to see the sea', () => M.evaluate(() => !!document.querySelector('#v3dwrap').__t3?.sea()?.ready()), 60000);
  assert.equal(ok(await mara.sb.from('sea_secrets').select('*')).length, 0); assert.equal(await M.evaluate(() => localStorage.getItem('7ds-vtt-3d')), null);
});
await step('the DM lays the pirate ship around ours: side, distance and heading, crew aboard', async () => {
  for (const [b, name] of [[90, 'starboard'], [0, 'ahead'], [315, 'port bow']]) { await G.click(`[data-lay="${b}"]`); await until('the ship ' + name, async () => { const s = (await sea()).state, ps = await props(); return Math.round(X.bearingOf(ps.find(p => p.id === s.home), ps.find(p => p.id === foeId(s)), 200) / 45) * 45 % 360 === b; }); }
  await G.waitForTimeout(400); await G.$eval('#seagap', e => { e.value = 60; e.dispatchEvent(new Event('change')); }); await until('60 feet', async () => Math.abs((await sea()).state.ships[foeId((await sea()).state)].gap - 60) <= 2);
  await G.waitForTimeout(400); await G.click('[data-turn=against]'); await until('the opposite course', async () => { const s = (await sea()).state; return (await props()).find(p => p.id === foeId(s)).turn === 90; });
  await G.waitForTimeout(500); const { s, out } = await onDecks(); assert.equal(out.Captain, foeId(s)); assert.equal(out['Deckhand 2'], foeId(s));
  await G.click('[data-turn=same]'); await G.waitForTimeout(800); await G.click('[data-lay="225"]');
  const at = p => p.evaluate(() => { const s = document.querySelector('#v3dwrap').__t3.sea(); return JSON.stringify(window.__ids.map(i => { const m = s.shipAt(i); return m && [m.x, m.z, m.r].map(v => +v.toFixed(1)); })); });
  const ids = (await props()).map(p => p.id); for (const p of [G, M]) await p.evaluate(i => { window.__ids = i; }, ids); await until('the player to see the ships in the same places', async () => (await at(G)) === (await at(M)));
});
await step('a ship steers into another lane: the bow swings over and back, and she sails round, not through', async () => {
  const s = (await sea()).state, fid = foeId(s); await until('the ship to lie still', () => G.evaluate(i => !document.querySelector('#v3dwrap').__t3.sea().shipAt(i).moving, fid), 40000);
  await G.evaluate(([f, h]) => { const o = document.querySelector('#v3dwrap').__t3.sea(); window.__path = []; const t = setInterval(() => { const a = o.shipAt(f), b = o.shipAt(h); window.__path.push({ x: a.x - b.x, z: a.z - b.z, r: a.r - b.r, moving: a.moving }); if (window.__path.length > 5 && !a.moving && window.__path.some(p => p.moving)) { clearInterval(t); window.__there = true; } }, 60); }, [fid, s.home]);
  await G.click('[data-lay="135"]'); await until('the ship to arrive', () => G.evaluate(() => window.__there), 40000); const path = await G.evaluate(() => window.__path), off = path.map(p => Math.abs(Math.atan2(Math.sin(p.r), Math.cos(p.r))));
  assert.ok(Math.max(...off) > 0.3, 'the bow turns: ' + Math.max(...off)); assert.ok(off.at(-1) < 0.02, 'and comes back on course'); assert.ok(path.at(0).x * path.at(-1).x < 0 || path.at(0).z * path.at(-1).z < 0, 'she changed sides'); assert.ok(Math.min(...path.map(p => Math.hypot(p.x, p.z))) > 1.2, 'never through the other ship');
  const { out } = await onDecks(); assert.equal(out.Captain, fid); await G.click('[data-lay="225"]'); await G.waitForTimeout(500);
});
await step('right-clicking the water sends a ship there', async () => {
  const before = new Map((await props()).map(p => [p.id, p])); await G.mouse.click(700, 330, { button: 'right' }); await G.waitForSelector('.vctx'); const items = await G.$$eval('.vctx [role=menuitem]', e => e.map(x => x.textContent)); assert.ok(items.some(i => /^⛵ /.test(i)), items.join());
  await G.locator('.vctx [role=menuitem]', { hasText: /^⛵/ }).last().click(); await until('a move', async () => (await props()).some(p => Math.hypot(p.x - before.get(p.id).x, p.y - before.get(p.id).y) > 0.001)); await G.waitForTimeout(600);
  const { out } = await onDecks(); assert.equal(Object.values(out).filter(x => !x).length, 0);
  await G.click('[data-lay="225"]'); await G.waitForTimeout(500); await G.$eval('#seagap', e => { e.value = 110; e.dispatchEvent(new Event('change')); }); await G.waitForTimeout(700);
});
await step('ships at the very edge of the board come back to the middle by themselves, unseen, before the next move', async () => {
  const s = (await sea()).state, id = foeId(s), ps = await props(), ts = await toks(), h = ps.find(p => p.id === s.home), f = ps.find(p => p.id === id), put = (p, y) => ({ x: 0.4, y, turn: p.turn });
  for (const [p, sh, to] of [[h, s.ships[s.home], put(h, 0)], [f, s.ships[id], put(f, 0.03)]]) { for (const t of ts.filter(t => X.onShip(t, p, sh, 200))) ok(await gm.sb.from('vtt_tokens').update(X.carry(t, p, to, 200)).eq('id', t.id)); ok(await gm.sb.from('vtt_props').update(to).eq('id', p.id)); }
  for (const p of [G, M]) { await p.reload(); await until('the sea again', () => p.evaluate(i => document.querySelector('#v3dwrap')?.__t3?.sea()?.shipAt(i) && !document.querySelector('#v3dwrap').__t3.sea().shipAt(i).moving, s.home).catch(() => false), 40000); }
  if (!await G.$('#seagap')) await G.click('[data-tab=sea]'); await G.click('[data-lay="225"]'); await until('the middle', async () => { const p = (await props()).find(p => p.id === s.home); return Math.abs(p.x - 0.5) < 0.01 && Math.abs(p.y - 0.5) < 0.01; });
  const sails = p => p.evaluate(i => document.querySelector('#v3dwrap').__t3.sea().shipAt(i).moving, s.home); assert.equal(await sails(G), false, 'our ship must not be seen sailing back'); await until('her to lie still at the player\'s', async () => !await sails(M)); await G.waitForTimeout(600); await G.$eval('#seagap', e => { e.value = 110; e.dispatchEvent(new Event('change')); });
  await until('110 feet', async () => Math.abs((await sea()).state.ships[id].gap - 110) <= 5); const { out } = await onDecks(); assert.equal(out.Mara, s.home); assert.equal(out.Captain, id); assert.equal(Object.values(out).filter(x => !x).length, 0);
});
await step('another sky reaches the player', async () => { await G.click('[data-sky=dusk]'); await until('dusk', async () => (await sea()).state.sky === 'dusk'); await shot(G, 'sea-01-dm'); await shot(M, 'sea-02-player'); await G.click('[data-sky=day]'); });
const peek = async () => { const g = async (t, c = '*') => ok(await mara.sb.from(t).select(c)); return { state: (await g('sea_boards'))[0].state, props: (await g('vtt_props')).map(p => p.id), tokens: (await g('vtt_tokens')).map(t => t.label), models: (await g('vtt_models')).length, all: JSON.stringify([await g('sea_boards'), await g('sea_secrets'), await g('vtt_boards'), await g('vtt_props'), await g('vtt_tokens')]) }; }; // all that a player may read
const drawn = (p, id) => p.evaluate(i => !!document.querySelector('#v3dwrap').__t3.sea().shipAt(i), id);
await step('the DM hides the pirate ship: nothing a player can read or see tells of her', async () => {
  const s = (await sea()).state, id = foeId(s), name = s.ships[id].name, before = await peek(); assert.ok(before.props.includes(id) && before.tokens.includes('Captain') && await drawn(M, id));
  if (await G.$(`[data-pick="${id}"]`)) await G.click(`[data-pick="${id}"]`); await G.click('[data-hide]'); await G.waitForSelector('.seahid'); await until('her to leave the player\'s sea', async () => !await drawn(M, id)); assert.equal(await drawn(G, id), true);
  const p = await peek(); assert.deepEqual(Object.keys(p.state.ships), [s.home]); assert.ok(!p.props.includes(id)); assert.ok(!p.tokens.includes('Captain') && p.tokens.includes('Mara')); assert.ok(p.models < before.models); assert.ok(!p.all.includes(id) && !p.all.replace(JSON.stringify(p.state.log || []), '').includes(name), 'her name is still there to read');
  assert.ok(!(await M.textContent('body')).includes('Captain')); await shot(G, 'sea-20-hidden-dm'); await shot(M, 'sea-21-hidden-player');
  await G.fill('#seanear', '80'); await G.dispatchEvent('#seanear', 'change'); await until('the distance to be kept', async () => (await secret()).hid[id].near === 80);
  await G.reload(); await G.waitForSelector('#v3dwrap canvas'); await until('the DM to still have her after a reload', () => drawn(G, id).catch(() => false), 40000);
});
await step('she stays hidden while she moves far off, and shows herself once she is close', async () => {
  const s = (await sea()).state, id = Object.keys((await secret()).hid)[0]; if (!await G.$('#seagap')) await G.click('[data-tab="sea"]'); if (await G.$(`[data-pick="${id}"]`)) await G.click(`[data-pick="${id}"]`); const gap = async v => { await G.$eval('#seagap', (e, x) => { e.value = x; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, v); };
  await gap(120); await until('her to be moved', async () => Math.abs(((await secret()).hid[id]?.gap ?? 0) - 120) <= 5); assert.ok(!(await peek()).all.includes(id)); assert.equal(await drawn(M, id), false);
  await gap(60); await until('her to come into sight', async () => (await sea()).state.ships[id]); await until('the player to see her', () => drawn(M, id)); const p = await peek(); assert.ok(p.props.includes(id) && p.tokens.includes('Captain')); assert.match(JSON.stringify(p.state.log), /into sight|a sail|dark shape/); assert.deepEqual((await secret()).hid, {}); assert.equal((await toks()).filter(t => t.hidden).length, 0);
});
await step('rough water reaches the player, and the ships lie on it', async () => {
  const lie = p => p.evaluate(() => new Promise(done => { const s = document.querySelector('#v3dwrap').__t3.sea(); let lo = 9, hi = -9, n = 0; const t = setInterval(() => { const h = s.height(0, 0); lo = Math.min(lo, h); hi = Math.max(hi, h); if (++n > 40) { clearInterval(t); done(hi - lo); } }, 200); }));
  const was = await lie(M); await G.click('label:has-text("Rough water")'); await until('rough water', async () => (await sea()).state.wx === 'severe'); await M.waitForTimeout(3000); const now = await lie(M); assert.ok(now > was * 1.8, `waves ${was} then ${now}`); await shot(M, 'sea-22-rough');
  await G.click('label:has-text("Rough water")'); await until('calm again', async () => (await sea()).state.wx !== 'severe');
});
await step('a creature from the Models list swims with the ship, circles her, dives, hides, and nobody rides it', async () => {
  const before = await props(), s0 = (await sea()).state, beast = async () => Object.entries({ ...(await sea()).state.ships, ...(await secret()).hid }).find(([, x]) => x.side === 'beast'); await G.selectOption('#seabeast', { label: 'Test beast' }); await until('the creature', beast); const [id] = await beast();
  assert.equal((await props()).length, before.length + 1); await until('the player to see it', () => M.evaluate(i => document.querySelector('#v3dwrap').__t3.sea().shipAt(i)?.seen, id)); await G.waitForSelector('[data-deep]'); const press = async (sel, what, fn) => { await G.click(sel); await until(what, async () => fn((await beast())[1])); };
  await G.click('[data-lay="90"]'); await G.waitForTimeout(500); await G.$eval('#seagap', e => { e.value = 0; e.dispatchEvent(new Event('change')); }); await until('it to be right beside us', async () => (await beast())[1].gap <= 1); const { out } = await onDecks(); assert.equal(out.Mara, s0.home); assert.equal(out.Captain, foeId(s0));
  await press('[data-deep="2"]', 'it to dive', x => x.deep === 2); await until('only a shadow at the player\'s', () => M.evaluate(i => !document.querySelector('#v3dwrap').__t3.sea().shipAt(i).seen, id));
  await press('[data-under]', 'it to be under the keel', x => x.gap === 0); await press('[data-deep="1"]', 'half up', x => x.deep === 1); await G.click('[data-lay="90"]'); await G.waitForTimeout(400); await press('[data-swim=round]', 'it to circle', x => x.swim === 'round');
  const at = () => M.evaluate(i => { const m = document.querySelector('#v3dwrap').__t3.sea().shipAt(i); return [m.x, m.z]; }, id), a = await at(); await until('it to go round at the player\'s', async () => { const b = await at(); return Math.hypot(a[0] - b[0], a[1] - b[1]) > 5; }); await shot(M, 'sea-23-beast');
  await G.fill('#sealong', '60'); await G.dispatchEvent('#sealong', 'change'); await until('it to be 60 feet long', async () => Math.abs((await props()).find(p => p.id === id).size - 12) < 0.01 && (await beast())[1].L > 3);
  await G.click('[data-hide]'); await until('it to be gone from the player\'s', async () => !await drawn(M, id)); assert.ok(!(await peek()).all.includes(id)); await G.click('.seahid [data-show]'); await until('it to be back', () => drawn(M, id)); assert.ok(!JSON.stringify((await peek()).state.log).includes('Test beast'), 'its name is not told');
  assert.equal((await sea()).state.ships[foeId(s0)].side, 'foe'); await shot(G, 'sea-24-beast-dm'); await G.click('[data-shipdel]'); await G.click('dialog button[value=yes]'); await until('it to be removed', async () => !await beast()); await until('one piece less', async () => (await props()).length === before.length);
});
await step('the great eye opens under the ship on every screen, looks, and closes when the DM says so', async () => {
  const eye = p => p.evaluate(() => document.querySelector('#v3dwrap').__t3.sea().eye()); await G.click('#seaeye'); await until('the eye at the player\'s', async () => (await eye(M)).open > 0.95, 60000); await until('the eye at the DM\'s', async () => (await eye(G)).open > 0.95, 60000); await M.waitForTimeout(1500); await shot(M, 'sea-25-eye'); await shot(G, 'sea-26-eye-dm');
  await G.click('#seaeye'); await until('it to close', async () => (await eye(M)).dark === 0 && (await eye(G)).dark === 0, 60000); await M.waitForTimeout(2500);
});
await step('before any battle the DM can already fire, and everyone sees it', async () => {
  await G.click('.sd-guns [data-fire]'); await M.waitForSelector('.sd-shot .sd-res', { timeout: 30000 }); await until('the end of it', async () => (await sea()).state.shot?.step === 'done', 40000); assert.equal((await sea()).state.ships[foeId((await sea()).state)].mounts[0].used, false); await G.waitForTimeout(1500); await shot(G, 'sea-13-sea-list');
});
await step('battle stations: the player rolls initiative on their own screen', async () => {
  await G.click('#seafight'); await M.click('[data-minit]'); await M.waitForSelector('text=Waiting for the others'); await until('the roll at the DM', () => G.$eval('[data-init]', e => +e.value > 0)); await shot(G, 'sea-03-muster');
  await G.click('[data-begin]'); await M.waitForSelector('.sd-order'); const s = (await sea()).state; assert.equal(s.battle.order.length, 4); assert.equal(s.battle.foes.length, 4); assert.equal((await secret()).foes.length, 4); assert.equal(JSON.stringify(s).includes('"thr"') && !!s.ships[foeId(s)].num, false);
});
let maraKey;
await step('a player chooses how to steer, rolls, and the gap changes', async () => {
  maraKey = (await toks()).find(t => t.label === 'Mara').id; await turnTo(maraKey); await M.waitForSelector('text=Your turn. What do you do?'); await M.waitForTimeout(800); await shot(M, 'sea-04-choices');
  assert.equal(await M.locator('[data-next]').count(), 0); await M.click('.sd-cards button:has-text("Bring us closer")'); await M.waitForSelector('[data-ab=DEX]'); assert.match(await M.textContent('[data-ab=DEX]'), /d20 \+/); await shot(M, 'sea-05-how'); await M.click('[data-ab=DEX]');
  await M.waitForSelector('[data-roll]'); const before = (await sea()).state.log.at(-1).i; await M.click('[data-roll]'); await until('the outcome', async () => { const r = await sea(); return r.state.battle.acted && r.state.log.at(-1).i > before; }); await M.waitForSelector('text=Your turn is done.');
});
await step('a shot that hits asks for damage, and the pirate hull drops', async () => {
  await turnTo(maraKey, s => { s.ships[s.home].aimed = true; }); await M.click('.sd-cards button:has-text("Fire the")'); await G.waitForSelector('[data-typed] input'); await G.fill('[data-typed] input', '20'); await G.click('[data-typed] button'); // the DM types what the real die showed
  await M.waitForSelector('[data-roll]:has-text("damage")'); const was = (await secret()).ships[foeId((await sea()).state)].hull; await M.click('[data-roll]'); const dmg = await until('damage', async () => was - (await secret()).ships[foeId((await sea()).state)].hull); assert.ok(dmg >= 5, 'hull lost ' + dmg);
  await M.waitForTimeout(1500); await shot(M, 'sea-06-fire');
});
const fired = n => until('the shot to be told', async () => { const x = (await sea()).state.shot; return x?.n > n && x.step === 'done' && x; }, 60000), shotNo = async () => (await sea()).state.shot?.n || 0;
await step('the DM fires on the players\' ship: everyone sees the roll, the hit and the hull go down', async () => {
  await turnTo(maraKey, s => { s.ships[foeId(s)].q = 40; s.ships[foeId(s)].mounts = [{ id: 'm1', k: 'cannon', used: false }, { id: 'm2', k: 'harpoon', used: false }]; }); const s = (await sea()).state, was = s.ships[s.home].num.hull, n = await shotNo(); await until('the button', () => G.locator('[data-fire]:has-text("Light cannon")').count());
  await G.click('.seadir [data-fire]'); await M.waitForSelector('.sd-shot .sd-res', { timeout: 30000 }); await shot(M, 'sea-09-under-fire'); const x = await fired(n); assert.equal(x.k, 'cannon'); assert.equal((await sea()).state.log.flatMap(l => l.fx || []).findLast(f => f.f === 'shot').arc, 'sides');
  const h = (await sea()).state.ships[s.home].num.hull; if (x.nat !== 1) { assert.ok(x.hit && x.dmg >= 4); assert.equal(h, was - x.got); await M.waitForSelector('.sd-shot.done .sd-hull'); assert.match(await M.textContent('.sd-shot'), new RegExp(`${h}/`)); } else assert.equal(h, was);
  assert.equal(await M.locator('[data-fire],[data-askfire],[data-helm],[data-steer]').count(), 0, 'only the DM has these buttons'); await shot(G, 'sea-10-hit');
});
await step('the DM asks the players to fire: Mara rolls, the rest happens by itself', async () => {
  const s = (await sea()).state, id = foeId(s), was = (await secret()).ships[id].hull, n = await shotNo(); await G.click('.seadir [data-askfire]'); await M.waitForSelector('[data-shotroll]'); await shot(M, 'sea-11-asked'); await M.click('[data-shotroll]'); const x = await fired(n);
  assert.equal(x.by, 'Mara'); assert.equal(x.ac, undefined, 'the pirates\' armor stays with the DM'); assert.equal((await secret()).ships[id].hull, x.hit ? Math.max(0, was - x.got) : was); assert.equal(Object.keys((await sea()).orders).length, 0);
  await G.click('.seadir [data-askfire]'); await G.fill('[data-shottyped] input', '20'); await G.click('[data-shottyped] button'); const y = await fired(x.n); assert.ok(y.hit); assert.match(y.dice, /^(6|8|4)d10$/);
  await G.click('.seadir [data-askfire]'); await M.waitForSelector('[data-shotroll]'); await G.click('[data-shotoff]'); await until('it to be called off', async () => !(await sea()).state.shot); await M.waitForSelector('.sd-shot', { state: 'detached' });
});
await step('weapons are chosen one by one, with where each fires from', async () => {
  if (await G.locator('.seapad').count() === 0) await G.click('[data-tab=sea]'); const id = foeId((await sea()).state), d = `[data-num="${id}"]`, list = async () => (await sea()).state.ships[id].mounts.map(m => m.k + ':' + X.arcOf(m)).join(); await G.click(`${d} summary`);
  assert.equal(await list(), 'cannon:sides,harpoon:deck'); await G.selectOption(`${d} [data-ma="0"]`, 'bow'); await until('a bow gun', async () => (await list()).startsWith('cannon:bow')); await G.click(`${d} [data-madd]`); await until('a third weapon', async () => await list() === 'cannon:bow,harpoon:deck,cannon:sides'); await G.click(`${d} [data-mx="2"]`); await until('two again', async () => await list() === 'cannon:bow,harpoon:deck');
  const r = await sea(), s = r.state, c = await secret(); c.ships[id].hull = 60; Object.assign(s.ships[id], { cond: 'sound', flood: null }); ok(await gm.sb.rpc('sea_save', { p_board: r.board_id, p_rev: r.rev, p_state: s, p_secret: c, p_done: 'all' }));
});
await step('the DM sails the players\' ship: helm, sails and crew orders, everyone stays aboard', async () => {
  const s = (await sea()).state, at = async () => (await props()).find(p => p.id === s.home), a = await at(); await G.click('[data-helm]'); const waits = () => G.locator('.toast:has-text("One moment")').count(), tell = async k => { for (let i = 0; i < 40; i++) { if (await waits()) { await G.waitForTimeout(500); continue; } await G.click(`.seadir [data-steer="${k}"]`); await G.waitForTimeout(150); if (!await waits()) return; } }; // an order given while the last one plays out is refused with a word
  await tell('star'); await until('the turn', async () => (await at()).turn === (a.turn + 45) % 360); await G.waitForTimeout(400); await tell('port'); await until('the turn back', async () => (await at()).turn === a.turn);
  await G.waitForTimeout(400); const gap = async () => (await sea()).state.ships[foeId(s)].gap, g = await gap(); await tell('off'); await until('more water', async () => Math.abs(await gap() - g - 30) <= 2); await G.waitForTimeout(400); await tell('side'); await until('alongside', async () => await gap() <= 12); await G.waitForTimeout(400); await tell('tail'); await until('astern', async () => await gap() > 12);
  await G.click('.seadir .sd-steer [data-speed="3"]'); await until('full sail', async () => (await sea()).state.speed === 3); await G.waitForTimeout(300); await G.click('.seadir [data-order=brace]'); await until('braced', async () => (await sea()).state.ships[s.home].brace); await shot(G, 'sea-12-helm');
  const { out } = await onDecks(); assert.equal(out.Mara, s.home); assert.equal(out.Captain, foeId(s)); await G.click('[data-helm]');
});
await step('hidden in the middle of a battle she leaves the order of turns; shown, she and her crew are back in it', async () => {
  const s = (await sea()).state, id = foeId(s), n = s.battle.foes.length; if (await G.$(`[data-pick="${id}"]`)) await G.click(`[data-pick="${id}"]`); await G.click('[data-hide]'); await until('her to be gone', async () => !(await sea()).state.ships[id]);
  const p = await peek(); assert.ok(!p.all.includes(id)); assert.ok(!p.state.battle.order.some(o => o.k === id || o.t === 'foes')); assert.equal(p.state.battle.foes.length, 0); assert.ok(p.state.battle.order[p.state.battle.turn]);
  await G.click('.seadir [data-show]'); await until('her to be back', async () => (await sea()).state.ships[id]); await until('her crew to be back', async () => { const q = (await sea()).state.battle; return q.foes.length === n && q.order.some(o => o.k === id) && q.order.some(o => o.t === 'foes'); }); await until('the player to see her', () => drawn(M, id));
});
await step('a player may swing across and fight there; ending the turn moves on', async () => {
  const fid = foeId((await sea()).state); await turnTo(maraKey, s => { s.ships[fid].gap = 10; }); await M.click('.sd-cards button:has-text("Board them!")');
  await until('Mara on the pirate deck', async () => { const t = (await toks()).find(x => x.id === maraKey), s = (await sea()).state; return X.onShip(t, (await props()).find(p => p.id === fid), s.ships[fid], 200); });
  await M.click('.sd-cards button:has-text("Fight the boarders")'); await M.waitForSelector('[data-foeid]'); await M.click('[data-w="0"]'); await G.fill('[data-typed] input', '19'); await G.click('[data-typed] button'); await M.click('[data-roll]:has-text("damage")');
  await until('a wounded pirate', async () => (await secret()).foes.some(f => f.hp < f.max)); await M.click('[data-done]'); await until('the next turn', async () => X.current((await sea()).state)?.k !== maraKey);
});
await step('an idea of their own: the DM names the roll and says what comes of it', async () => {
  await turnTo(maraKey); await M.click('.sd-cards button:has-text("Something else")'); await M.fill('[data-own] textarea', 'I cut their mainsail loose'); await M.click('[data-own] button.primary'); await G.waitForSelector('[data-call]'); await shot(G, 'sea-07-call');
  await G.selectOption('[data-call] [name=stat]', 'Acrobatics'); await G.click('[data-call] button.primary'); await M.click('[data-roll]'); await G.waitForSelector('[data-judge]'); await G.fill('[data-judge] [name=say]', 'The sail comes crashing down!'); await G.selectOption('[data-judge] [name=fx]', 'hull'); await G.click('[data-judge] button.primary'); await M.waitForSelector('text=The sail comes crashing down!');
});
await step('on a phone the same choices fit under the ships', async () => {
  await turnTo(maraKey); const P = await open(mara, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await table(P); await P.waitForSelector('text=Your turn. What do you do?'); await until('the ships', () => P.evaluate(() => { const t3 = document.querySelector('#v3dwrap').__t3; return t3?.sea()?.ready(); })); await P.waitForTimeout(3500); await shot(P, 'sea-09-phone');
  const box = await P.$eval('.seadir', e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom, innerWidth, innerHeight]; }); assert.ok(box[0] >= 0 && box[1] <= box[4] && box[2] > 150, box.join()); assert.ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await P.context().close(); pages.pop();
});
await step('the players\' ship and the pirate ship take their turns', async () => {
  const s = (await sea()).state; await turnTo(s.home); await M.click('[data-play="0"]'); await until('our ship to act', async () => (await sea()).state.battle.acted); await turnTo(foeId(s)); await M.waitForSelector('text=is on the move'); await G.click('[data-play="0"]'); await until('the pirate ship to act', async () => (await sea()).state.battle.acted);
});
await step('the pirates attack by the plan and a wound reaches the sheet', async () => {
  for (let i = 0; i < 6; i++) { await turnTo('foes'); await G.click('[data-pirates]'); await until('their turn', async () => (await sea()).state.battle.acted, 40000); await G.waitForTimeout(400); const c = ok(await gm.sb.from('characters').select('data').eq('owner', mara.id).single()).data; if (c.hp != null) { assert.ok(c.hp < 30); return; } }
  throw new Error('no pirate ever hit');
});
await step('at zero a player rolls death saves', async () => { ok(await gm.sb.rpc('gm_update_character', { p_campaign: cid, p_user: mara.id, p_patch: { hp: 0 }, p_reason: '' })); await turnTo(maraKey); await M.click('.sd-cards button:has-text("Death save")'); await G.fill('[data-typed] input', '12'); await G.click('[data-typed] button'); await until('a save on the sheet', async () => ok(await gm.sb.from('characters').select('data').eq('owner', mara.id).single()).data.death.s === 1); });
await step('a sinking pirate ship goes down and the DM calls the victory', async () => {
  const r = await sea(), s = r.state, c = await secret(), f = foeId(s); c.ships[f].hull = 0; s.ships[f].cond = 'disabled'; s.ships[f].stable = false; s.ships[f].flood = 2; s.battle.turn = s.battle.order.findIndex(o => o.k === f); s.battle.acted = true; ok(await gm.sb.rpc('sea_save', { p_board: r.board_id, p_rev: r.rev, p_state: s, p_secret: c, p_done: 'all' }));
  await G.waitForTimeout(600); await G.click('[data-next]'); await G.waitForSelector('text=The pirate ship is gone'); await G.waitForTimeout(2500); await shot(M, 'sea-08-sinks'); await G.click('[data-end="0"]'); await until('the end', async () => (await sea()).state.battle === null);
});
let b0;
await step('reset: our ship whole and alone in the middle, everyone else gone, the party on deck', async () => {
  const s = (await sea()).state; b0 = (await sea()).board_id; await G.click('[data-sky=storm]'); await until('the storm', async () => (await sea()).state.sky === 'storm'); await G.click('#seareset'); await G.click('dialog button[value=yes]'); await until('one ship', async () => (await props()).length === 1);
  await until('the crew aboard', async () => { const { out } = await onDecks(); return out.Mara === s.home && Object.values(out).every(Boolean); }); const n = (await sea()).state, h = n.ships[s.home], p = (await props())[0], c = await secret();
  assert.deepEqual([Object.keys(n.ships).length, n.battle, n.sky, n.wx, n.speed, h.num.hull, h.cond, p.x, p.y, p.turn], [1, null, 'day', 'fair', 2, h.num.max, 'sound', 0.5, 0.5, 270]); assert.deepEqual([c.foes, c.ships, c.hid], [[], {}, {}]); assert.equal((await toks()).filter(t => t.kind === 'monster').length, 0);
  await until('the player to see one ship', async () => !await drawn(M, foeId(s) || 'x') && await drawn(M, s.home)); await until('Mara to stand on our deck in the picture', () => M.evaluate(([t, h]) => document.querySelector('#v3dwrap').__t3.sea().rides(t) === h, [maraKey, s.home])); await shot(M, 'sea-27-reset');
});
await step('the flat map shows the ships, and leaving the sea restores the usual view', async () => {
  await M.click('#v3d'); assert.ok(await M.locator('.vship').count() >= 1); const b = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: cid, name: 'Dry land', grid: 20, fog: false, reveals: [] }).select().single()); await M.click('#v3d'); ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: b.id })); await until('the flat board', () => M.evaluate(() => document.querySelector('#v3dwrap').hidden)); assert.equal(await M.locator('.seadir:visible').count(), 0);
});
await step('a scene may begin with the pirates hidden: the players see open sea, and not even a name', async () => {
  await G.reload(); await until('the DM to see the flat board', () => G.evaluate(() => document.querySelector('#v3dwrap')?.hidden).catch(() => false)); if (!await G.$('#seanew')) await G.click('[data-tab=sea]'); await G.click('#seanew'); await G.waitForSelector('#seaf'); await G.check('#seaf [name=hid]'); await G.click('#seaf button.primary'); await G.waitForSelector('.seahid', { timeout: 60000 });
  const old = b0, r = ok(await gm.sb.from('sea_boards').select('*').eq('campaign_id', cid)).find(x => x.board_id !== old), hid = Object.keys(ok(await gm.sb.from('sea_secrets').select('*').eq('board_id', r.board_id).single()).state.hid); assert.equal(hid.length, 1);
  ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: r.board_id })); await until('the sea at the player\'s', () => M.evaluate(i => !!document.querySelector('#v3dwrap').__t3?.sea()?.shipAt(i), r.state.home).catch(() => false), 40000);
  const here = async t => ok(await mara.sb.from(t).select('*')).filter(x => (x.board_id || x.id) === r.board_id); assert.equal((await here('vtt_props')).length, 1); assert.ok((await here('vtt_tokens')).every(t => t.label === 'Mara')); assert.match((await here('vtt_boards'))[0].name, /^At sea - [^&]*$/); assert.ok(!/ and /.test((await here('vtt_boards'))[0].name));
  await G.click('.seahid [data-show]'); await until('the player to see her', () => drawn(M, hid[0])); assert.ok((await here('vtt_tokens')).some(t => t.label === 'Captain'));
});
await step('no errors in either browser', async () => { assert.deepEqual(errors, []); });
await browser.close();
