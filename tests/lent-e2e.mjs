// Browser and permission check of the lent 3D models: every GM may use those of the administrator's campaign,
// their players see them only while they are in play, and nothing else of that campaign opens up.
//   SB_KEY=<local key> ADMIN_SQL="psql -q <local db url>" NODE_PATH=$(npm root -g) node lent-e2e.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', PASS = 'correct-horse-9';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [];
const ok = r => { if (r.error) throw r.error; return r.data; };
const sql = t => execSync(process.env.ADMIN_SQL, { input: t }).toString();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/lent-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const campaign = async (gm, name) => ok(await gm.sb.rpc('create_campaign', { p_name: name, p_description: '', p_settings: { require_approval: false } }));
const join = async (gm, cid, who) => ok(await who.sb.rpc('join_campaign', { p_code: ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()).code }));
const data = fs.readFileSync(new URL('../campaigns/models/door-wooden.slim.glb', import.meta.url)), GLB = { contentType: 'model/gltf-binary' };
const upload = async (gm, cid, name, file = `${cid}/gm/${run}-${name.replace(/\W+/g, '-')}.slim.glb`) => { ok(await gm.sb.storage.from('files').upload(file, new Blob([data], { type: GLB.contentType }), GLB)); return ok(await gm.sb.from('vtt_models').insert({ campaign_id: cid, name, path: file, bytes: data.length }).select().single()); };
const opens = async (who, path) => !(await who.sb.storage.from('files').download(path)).error;

const owner = await account('Owner'), gm = await account('Keeper'), mara = await account('Mara'), other = await account('Other');
sql(`insert into public.platform_admins (user_id) values ('${owner.id}') on conflict do nothing;`);
const A = await campaign(owner, 'The lending one'), B = await campaign(gm, 'Another table'), C = await campaign(other, 'A third'); await join(gm, B, mara);
const barrel = await upload(owner, A, `Harbor - Barrel ${run}`), crab = await upload(owner, A, `Creature - Crab ${run}`), ship = await upload(owner, A, `Ship - Sloop ${run}`), private_ = await upload(other, C, `Nature - Private ${run}`);
const secret = `${A}/gm/${run}-secret.png`; ok(await owner.sb.storage.from('files').upload(secret, new Blob([data], { type: 'image/png' }), { contentType: 'image/png' }));
const board = ok(await gm.sb.from('vtt_boards').insert({ campaign_id: B, name: 'One', grid: 20, fog: false, reveals: [] }).select().single()).id;
const mine = async (gmOf = gm, c = B) => ok(await gmOf.sb.from('vtt_models').select('*').eq('campaign_id', c).order('name'));
const prop = (who, c, b, m) => who.sb.from('vtt_props').insert({ board_id: b, campaign_id: c, model_id: m, x: 0.5, y: 0.5, size: 4 }).select().single();

await step('a GM gets the list and the files of the lent models; players and strangers do not', async () => {
  const names = ok(await gm.sb.rpc('shared_models', { p_campaign: B })).map(x => x.name).filter(n => n.endsWith(run));
  assert.deepEqual(names, [crab.name, barrel.name, ship.name]);
  for (const [who, c] of [[mara, B], [gm, A], [mara, A]]) assert.deepEqual(ok(await who.sb.rpc('shared_models', { p_campaign: c })), []);
  assert.equal(await opens(gm, barrel.path), true); assert.equal(await opens(mara, barrel.path), false);
  assert.equal(await opens(gm, secret), false, 'other files stay closed'); assert.equal(await opens(gm, private_.path), false, 'another GM\'s models stay theirs');
  assert.deepEqual(ok(await gm.sb.from('vtt_models').select('id').eq('campaign_id', A)), []);
});
await step('the server gives the campaign its own row, once, and refuses what is not lent', async () => {
  const rows = ok(await gm.sb.from('vtt_props').insert([0.2, 0.4].map(x => ({ board_id: board, campaign_id: B, model_id: barrel.id, x, y: 0.5, size: 4 }))).select()), own = await mine();
  assert.deepEqual(own.map(x => [x.name, x.path]), [[barrel.name, barrel.path]]); assert.ok(rows.every(p => p.model_id === own[0].id));
  assert.match((await prop(gm, B, board, private_.id)).error.message, /another campaign/); assert.ok((await prop(mara, B, board, crab.id)).error);
  assert.match((await gm.sb.from('vtt_models').insert({ campaign_id: B, name: 'x', path: private_.path, bytes: 1 })).error.message, /DM folder/);
  assert.match((await gm.sb.from('vtt_models').insert({ campaign_id: B, name: 'x', path: secret, bytes: 1 })).error.message, /DM folder/);
  assert.equal((await mine()).length, 1); ok(await gm.sb.from('vtt_props').delete().eq('board_id', board));
});
await step('a player opens a lent model only while it is in play, and nothing else then', async () => {
  const p = ok(await prop(gm, B, board, barrel.id)); assert.equal(await opens(mara, barrel.path), false);
  ok(await gm.sb.from('vtt_state').upsert({ campaign_id: B, board_id: board })); assert.equal(await opens(mara, barrel.path), true);
  for (const path of [crab.path, secret, private_.path]) assert.equal(await opens(mara, path), false, path);
  ok(await gm.sb.from('vtt_props').update({ hidden: true }).eq('id', p.id)); assert.equal(await opens(mara, barrel.path), false);
  ok(await gm.sb.from('vtt_props').delete().eq('id', p.id));
});
const open = async who => {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.setDefaultTimeout(12000); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`)); p.on('console', m => { if (/error|warning/.test(m.type()) && !/GL Driver|GPU stall|favicon|fonts\.g|ERR_FAILED|Multiple instances/.test(m.text())) errors.push(`[${who.email}] ${m.text()}`); });
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const table = async (p, c) => { await p.goto(`${BASE}/campaigns/#/c/${c}/table`); await p.waitForSelector('#v3d'); await p.waitForTimeout(800); if (await p.locator('#v3dwrap').isHidden()) await p.click('#v3d'); };
const unfold = p => p.locator('details[data-fold="sec:models"]').evaluate(d => { d.open = true; });
const drawn = (p, n) => p.waitForFunction(n => document.querySelector('#v3dwrap')?.__t3?.stats()?.models === n, n);
await step('on the table: the other GM finds one, places it, and the player sees it', async () => {
  const G = await open(gm), M = await open(mara); await table(G, B); await table(M, B);
  await G.click('[data-tab=models]'); const row = n => G.locator(`li:has([data-place])`).filter({ hasText: n }); await row(`Crab ${run}`).first().waitFor({ state: 'attached' }); await unfold(G);
  await G.fill('#mfind', `Crab ${run}`); await row(`Crab ${run}`).screenshot({ path: `${SHOTS}/lent-row.png` }); assert.equal(await row(`Crab ${run}`).locator('[data-mdel],[data-mren]').count(), 0); await G.screenshot({ path: `${SHOTS}/lent-gm.png` });
  await row(`Crab ${run}`).locator('[data-place]').click(); await drawn(G, 1); await drawn(M, 1);
  assert.deepEqual((await mine()).map(x => x.name), [crab.name, barrel.name]); await G.fill('#mfind', `Crab ${run}`); assert.equal(await row(`Crab ${run}`).count(), 1, 'listed once');
  // On a token, from its dialog, and Ctrl+Z.
  const t = ok(await gm.sb.from('vtt_tokens').insert({ board_id: board, campaign_id: B, label: 'Sloop', kind: 'npc', x: 0.2, y: 0.2, size: 1 }).select().single()); await G.waitForTimeout(1200);
  const model = async () => ok(await gm.sb.from('vtt_tokens').select('model_id').eq('id', t.id).single()).model_id;
  if (!await G.locator('.vtt-tabs [data-tab=tokens].on').count()) await G.click('[data-tab=tokens]'); await G.locator(`[data-tedit="${t.id}"], [data-t="${t.id}"]`).first().click(); await G.locator('#tf select[name=model]').selectOption({ label: ship.name }); await G.click('#tf button.primary'); await G.waitForSelector('#tf', { state: 'hidden' });
  const got = (await mine()).find(x => x.path === ship.path); assert.ok(got); assert.equal(await model(), got.id); await drawn(M, 2);
  await G.locator('#v3dwrap').focus().catch(() => {}); await G.keyboard.press('Control+z'); await G.waitForSelector('text=/Undone/'); assert.equal(await model(), null);
});
await step('the owner sees that others can use the models; a lighter file and a deletion do no harm', async () => {
  const O = await open(owner); ok(await owner.sb.from('vtt_boards').insert({ campaign_id: A, name: 'Dock', grid: 20, fog: false, reveals: [] })); await table(O, A); await O.click('[data-tab=models]'); await O.waitForSelector('text=Every GM on the site can use the models', { state: 'attached' });
  const light = barrel.path.replace('.slim', '-2.slim'); ok(await owner.sb.storage.from('files').upload(light, new Blob([data], { type: GLB.contentType }), GLB)); ok(await owner.sb.from('vtt_models').update({ path: light, bytes: 5 }).eq('id', barrel.id));
  assert.equal((await mine()).find(x => x.name === barrel.name).path, light);
  await O.reload(); await O.waitForSelector('#v3d'); if (!await O.locator('.vtt-tabs [data-tab=models].on').count()) await O.click('[data-tab=models]'); await O.waitForSelector(`[data-mdel="${crab.id}"]`, { state: 'attached' }); await unfold(O); await O.fill('#mfind', `Crab ${run}`); await O.locator(`[data-mdel="${crab.id}"]`).click(); await O.locator('dialog button.danger, #dlg button.danger').last().click(); await O.waitForSelector(`[data-mdel="${crab.id}"]`, { state: 'detached' });
  assert.equal((await mine(owner, A)).some(x => x.id === crab.id), false); assert.equal(ok(await gm.sb.rpc('shared_models', { p_campaign: B })).some(x => x.id === crab.id), false);
  assert.equal(await opens(gm, crab.path), true, 'still there for the table that uses it'); assert.equal(await opens(mara, crab.path), true); assert.equal(await opens(other, crab.path), false);
  const own = (await mine()).find(x => x.path === crab.path); ok(await gm.sb.from('vtt_models').update({ name: 'Creature - My crab' }).eq('id', own.id)); assert.equal(ok(await gm.sb.from('vtt_props').select('id').eq('model_id', own.id)).length, 1);
  await gm.sb.storage.from('files').remove([crab.path, light]); assert.equal(await opens(gm, light), true, 'a borrower cannot delete the file');
});
await browser.close(); assert.deepEqual(errors, []); console.log('all ok');
