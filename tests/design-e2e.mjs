// Browser check of boards made from a design by the GM assistant: its link makes the board and opens it
// for the DM alone, the same link later opens the same board, a pasted design is shown first, and an
// encounter runs on its board. Needs the local stack, psql and the web server.
// MODELS=<folder of .glb files> uses real scenery instead of plain boxes; DESIGN=<file> tries another design.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node design-e2e.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { toLink } from '../campaigns/js/boardplan.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY }, DB = process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/design-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), pl = await account('Mara');
execFileSync('psql', [DB, '-qc', `insert into public.platform_admins(user_id) values ('${gm.id}')`]);
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Design test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()); ok(await pl.sb.rpc('join_campaign', { p_code: inv.code }));
ok(await pl.sb.from('characters').insert({ id: 'd' + run, owner: pl.id, name: 'Brine', data: { name: 'Brine', level: 3 } })); ok(await pl.sb.rpc('select_character', { p_campaign: cid, p_char: 'd' + run }));

// A box as a .glb: w x h x l metres.
function glb(w, h, l) {
  const v = [], n = [], x = w / 2, z = l / 2;
  for (const [a, b, c, d, e] of [[[0, 1, 0], [-x, h, -z], [-x, h, z], [x, h, z], [x, h, -z]], [[1, 0, 0], [x, 0, -z], [x, h, -z], [x, h, z], [x, 0, z]], [[-1, 0, 0], [-x, 0, z], [-x, h, z], [-x, h, -z], [-x, 0, -z]], [[0, 0, 1], [x, 0, z], [x, h, z], [-x, h, z], [-x, 0, z]]]) for (const p of [b, c, d, b, d, e]) { v.push(...p); n.push(...a); }
  const bin = Buffer.concat([Buffer.from(new Float32Array(v).buffer), Buffer.from(new Float32Array(n).buffer)]), k = v.length / 3;
  let j = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.5, 0.4, 0.3, 1], metallicFactor: 0 } }], accessors: [{ bufferView: 0, componentType: 5126, count: k, type: 'VEC3', min: [-x, 0, -z], max: [x, h, z] }, { bufferView: 1, componentType: 5126, count: k, type: 'VEC3' }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length / 2 }, { buffer: 0, byteOffset: bin.length / 2, byteLength: bin.length / 2 }], buffers: [{ byteLength: bin.length }] });
  j += ' '.repeat((4 - j.length % 4) % 4); const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + j.length + bin.length, j.length, 0x4e4f534a].forEach((q, i) => head.writeUInt32LE(q, i * 4)); mid.writeUInt32LE(bin.length, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, Buffer.from(j), mid, bin]);
}
const cove = process.env.DESIGN ? JSON.parse(fs.readFileSync(process.env.DESIGN)) : { name: 'Quiet cove', squares: [24, 16], ground: 'sand',
  areas: [{ ground: 'water', box: [-2, -2, 26, 5] }, { ground: 'rock', circle: [20, 12, 3], height: 2 }, { ground: 'planks', box: [10, 2, 12, 8] }],
  pieces: [['Building - Hut', 5, 10, 90], ['Boat - Dinghy', 14, 3, 20], ['Space ship', 4, 4]],
  people: [{ name: 'Raider', seen_as: 'Stranger', model: 'Pirate - Hand', at: [[8, 9], [9, 11]], stats: { ac: 13, hp: 11, init: 2, cr: '1/2', text: 'Cutlass +4' } }, { name: 'Lookout', kind: 'friend', at: [20, 12] }], party: [3, 14] };
const real = process.env.MODELS && fs.readdirSync(process.env.MODELS).filter(f => /\.glb$/.test(f)).map(f => [f.slice(0, -4), fs.readFileSync(`${process.env.MODELS}/${f}`)]);
for (const [i, [name, data]] of (real || [['Building - Hut', glb(5, 3, 4)], ['Boat - Dinghy', glb(2, 1, 4)], ['Pirate - Hand', glb(1, 2, 1)]]).entries()) {
  const path = `${cid}/gm/m${i}.glb`; ok(await gm.sb.storage.from('files').upload(path, new Blob([data], { type: 'model/gltf-binary' }), { contentType: 'model/gltf-binary' })); ok(await gm.sb.from('vtt_models').insert({ campaign_id: cid, name, path, bytes: data.length }));
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const boards = async () => ok(await gm.sb.from('vtt_boards').select('*').eq('campaign_id', cid)), of = async (t, id) => ok(await gm.sb.from(t).select('*').eq('board_id', id));
const until = async (what, fn) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Never happened: ' + what); };
const G = await open(gm), P = await open(pl), link = `${BASE}/campaigns/#/makeboard/${await toLink(cove)}`; let b;
// A link opens in a tab of its own, as it does from the assistant.
const click = async who => { const p = await who.context().newPage(); pages.push(p); p.on('pageerror', e => errors.push('[link] ' + e.message)); await p.goto(link); return p; };

let T;
await step('one click on the link makes the board and opens it for the DM alone', async () => {
  T = await click(G); await T.waitForSelector(`#vtitle:text-is("On the fly - ${cove.name}")`, { timeout: 60000 }); [b] = await boards();
  assert.equal(b.grid, cove.squares[0]); assert.match(b.map_path, /-land\.jpg$/); assert.equal(ok(await gm.sb.from('vtt_state').select('board_id').eq('campaign_id', cid).maybeSingle())?.board_id || null, null);
  const props = await of('vtt_props', b.id), toks = await of('vtt_tokens', b.id); assert.ok(props.length && props.every(p => p.locked && p.size > 0)); assert.ok(toks.length && toks.every(t => t.hidden));
  if (process.env.DESIGN) return;
  assert.equal(props.length, 2); assert.deepEqual(toks.map(t => t.label).sort(), ['Lookout', 'Party start', 'Stranger 1', 'Stranger 2']); await T.waitForSelector('.toast:has-text("Space ship")');
});
await step('it is a 3D landscape', async () => {
  await T.waitForSelector('#v3dwrap canvas'); await T.waitForTimeout(6000); await T.screenshot({ path: `${SHOTS}/design-3d.png` });
  const high = await T.evaluate(async path => { const { keptFile } = await import('./js/core.js'), { unpackLand, readHeights } = await import('./js/land3d.js'); const im = new Image(); im.src = await unpackLand(await keptFile(path)); await im.decode(); const { w, h, z } = readHeights(im); return [z[Math.floor(h * 0.08) * w + 5], z[Math.floor(h * 0.75) * w + Math.floor(w * 20 / 24)]]; }, b.map_path);
  if (!process.env.DESIGN) { assert.ok(high[0] < 0.4, 'sea ' + high[0]); assert.ok(high[1] > 2.4, 'rock ' + high[1]); }
});
await step('the same link opens the same board again', async () => {
  const T2 = await click(G); await T2.waitForSelector(`#vtitle:text-is("On the fly - ${cove.name}")`); await T2.waitForTimeout(1500); assert.equal((await boards()).length, 1); await T2.close();
});
await step('players see nothing of it, and their click makes nothing', async () => {
  assert.equal(ok(await pl.sb.from('vtt_boards').select('id').eq('campaign_id', cid)).length, 0); assert.ok((await pl.sb.storage.from('files').download(b.map_path)).error); assert.equal(ok(await pl.sb.from('gm_notes').select('id')).length, 0);
  const p = await click(P); await p.waitForSelector('text=Only a Dungeon Master can make boards'); assert.equal((await boards()).length, 1); await p.close();
});
if (!process.env.DESIGN) await step('the encounter runs on its board', async () => {
  await T.waitForSelector('#vrun:visible'); await T.click('#vrun'); await T.waitForSelector('#lff'); assert.match(await T.textContent('#lff'), /Raider.*×2.*AC 13.*HP 11/s); await T.screenshot({ path: `${SHOTS}/design-run.png` });
  await T.click('#lff button[value=go]'); await until('the fight is on', async () => ok(await gm.sb.from('encounters').select('status').eq('campaign_id', cid))[0]?.status === 'active');
  await T.waitForTimeout(1500); assert.equal((await of('vtt_tokens', b.id)).filter(t => t.kind === 'monster').length, 2);
});
await step('on the table, the party arrives where it starts and the player sees the land', async () => {
  await T.click('#vput'); await until('the sailor is there', async () => (await of('vtt_tokens', b.id)).some(t => t.member_user === pl.id));
  const t = (await of('vtt_tokens', b.id)).find(x => x.member_user === pl.id); if (cove.party) { assert.ok(Math.abs(t.x - cove.party[0] / cove.squares[0]) < 0.06); assert.ok(Math.abs(t.y - cove.party[1] / cove.squares[1]) < 0.06); }
  await P.goto(`${BASE}/campaigns/#/c/${cid}/table`); await P.waitForSelector(`.vtt-board:has-text("Brine")`); assert.equal(await P.textContent("#vtitle"), "The table"); await P.waitForTimeout(1500); await P.screenshot({ path: `${SHOTS}/design-player.png` });
  assert.ok(!(await pl.sb.storage.from('files').download(b.map_path)).error);
});
await step('a pasted board is shown first, and one without a fight brings the party too', async () => {
  const { people, ...calm } = cove; calm.name = 'Calm cove'; if (!await T.locator('#nbdesign').count()) await T.click('[data-tab=boards]');
  await T.click('#nbdesign'); await T.fill('#dtext', 'Here you go:\n```board\n' + JSON.stringify(calm) + '\n```'); await T.waitForSelector('#dpic canvas'); await T.screenshot({ path: `${SHOTS}/design-paste.png` });
  await T.click('#dmake'); await T.waitForSelector('#vtitle:text-is("On the fly - Calm cove")', { timeout: 60000 }); const c = (await boards()).find(x => x.name.endsWith('Calm cove'));
  await T.waitForFunction(() => !document.querySelector('#dlg[open]')); await T.click('#vput'); await until('the sailor came along', async () => (await of('vtt_tokens', c.id)).some(t => t.member_user === pl.id));
});
await step('deleting the board forgets its encounter', async () => {
  if (process.env.DESIGN) return;
  if (!await T.locator(`[data-b="${b.id}"]`).count()) await T.click('[data-tab=boards]');
  await T.evaluate(id => document.querySelector(`[data-b="${id}"]`).click(), b.id); await T.waitForSelector('#vtitle:text-is("On the fly - Quiet cove")'); await T.click('#bdel'); await T.click('dialog[open] .danger'); await until('it is gone', async () => !(await boards()).some(x => x.id === b.id));
  await until('and its notes', async () => !ok(await gm.sb.from('gm_notes').select('id').eq('subject_type', 'encounter')).length);
});
await browser.close(); assert.deepEqual(errors, []); console.log('All good.');
