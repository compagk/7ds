// Browser check of whole adventures in one upload: a Word document with pictures, what lands where, the
// guided run and its board, a changed document again, saving as one file, and that file in another
// campaign. Uses the made-up example adventure; needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node adventure-e2e.mjs        (GLB=<a small .glb> also tries a model)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { exampleDocx, exampleText } from '../campaigns/js/advdoc.js';
import { writeZip, readZip } from '../campaigns/js/zipfile.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), other = await account('Warden'), mara = await account('Mara');
const camp = async (u, name) => ok(await u.sb.rpc('create_campaign', { p_name: name, p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const A = await camp(gm, 'Upload test'), B = await camp(other, 'Second table');
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: A, label: '' }).select().single()); ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pages = [];
const picture = async (t, bg) => { const p = await browser.newPage({ viewport: { width: 480, height: 360 } }); await p.setContent(`<body style="background:${bg};font:40px serif;padding:40px">${t}`); const b = await p.screenshot(); await p.close(); return b; };
const MAP = await picture('Lamp room', '#7aa'), LETTER = await picture('Come at midnight', '#ec9'), blobOf = b => new Blob([b]), buf = async b => Buffer.from(await b.arrayBuffer());
// The example as a Word file, with a picture inside its first scene.
const word = async (change = x => x) => { const parts = exampleDocx(); for (const p of parts) if (p.name === 'word/document.xml') p.data = change(p.data).replace(/(<w:t [^>]*>The Empty Pier<\/w:t><\/w:r><\/w:p>)/, '$1<w:p><w:r><w:drawing><a:blip xmlns:a="x" xmlns:r="y" r:embed="rId9"/></w:drawing></w:r></w:p>'); else if (p.name.endsWith('document.xml.rels')) p.data = p.data.replace('</Rel', '<Relationship Id="rId9" Type="image" Target="media/image1.png"/></Rel'); return buf(await writeZip([...parts, { name: 'word/media/image1.png', data: blobOf(LETTER) }])); };
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function open(who) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.setDefaultTimeout(9000); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
}
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) { console.log(await p.textContent('#toasts').catch(() => '')); await p.screenshot({ path: `${SHOTS}/adventure-fail-${i}.png` }).catch(() => {}); } await browser.close(); throw e; } };
const count = async (u, t, cid) => (await u.sb.from(t).select('*', { count: 'exact', head: true }).eq('campaign_id', cid)).count;
const nodes = async (u, cid) => ok(await u.sb.from('adventure_nodes').select('*').eq('campaign_id', cid).order('sort')), files = async (u, cid) => ok(await u.sb.storage.from('files').list(cid + '/gm')).length;
const G = await open(gm), go = (p, cid, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`), check = p => p.waitForSelector('h1:has-text("Check what was found")');
const lamp = { name: 'The Lamp Room map 24x18.png', mimeType: 'image/png', buffer: MAP }, glb = process.env.GLB ? [{ name: 'Creature - Wrecker.glb', mimeType: 'model/gltf-binary', buffer: fs.readFileSync(process.env.GLB) }] : [];

await step('an empty guide offers the upload, and the example can be downloaded', async () => {
  await go(G, A, 'adventure'); await G.click('a:has-text("Upload an adventure")'); await G.waitForSelector('#apfile', { state: 'attached' }); await G.screenshot({ path: `${SHOTS}/adventure-upload.png`, fullPage: true });
  const [d] = await Promise.all([G.waitForEvent('download'), G.click('#apword')]); assert.match(d.suggestedFilename(), /\.docx$/); assert.ok(fs.statSync(await d.path()).size > 2000);
});
await step('files it can’t use are refused with a reason', async () => {
  await G.setInputFiles('#apfile', { name: 'broken.zip', mimeType: 'application/zip', buffer: Buffer.from('nope') }); await G.waitForSelector('.toast >> text=damaged');
  await G.setInputFiles('#apfile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('just a line') }); await G.waitForSelector('.tip >> text=No headings were found'); await G.click('#apcancel'); await G.click('#dlg button[value=yes]'); await G.waitForSelector('#apfile', { state: 'attached' }); assert.equal(await count(gm, 'adventure_nodes', A), 0);
});
await step('a Word document, a map and a letter show what will be added', async () => {
  await G.setInputFiles('#apfile', [{ name: 'Gull Rock.docx', mimeType: DOCX, buffer: await word() }, lamp, ...glb]); await check(G);
  assert.match(await G.textContent('.pagehead'), /The Lighthouse at Gull Rock: 2 scenes, 1 fight/); assert.match(await G.textContent('[data-g=parts]'), /3 × Wrecker, Wrecker Captain/); await G.click('[data-g=handouts] summary'); await G.screenshot({ path: `${SHOTS}/adventure-check.png`, fullPage: true });
});
await step('one press puts it all in place, for the DM only', async () => {
  await G.click('#apadd'); await G.waitForSelector('h1:has-text("is in your campaign")'); await G.screenshot({ path: `${SHOTS}/adventure-done.png` });
  assert.deepEqual([await count(gm, 'adventure_nodes', A), await count(gm, 'codex', A), await count(gm, 'monsters', A), await count(gm, 'handouts', A), await count(gm, 'vtt_boards', A), await count(gm, 'vtt_models', A)], [4, 3, 1, 2, 1, glb.length]);
  assert.equal(await count(mara, 'handouts', A) + await count(mara, 'codex', A) + await count(mara, 'adventure_nodes', A) + await count(mara, 'vtt_boards', A), 0);
  const e = (await nodes(gm, A)).find(n => n.title === 'The Lamp Room').content.encounters[0], b = ok(await gm.sb.from('vtt_boards').select('*').eq('campaign_id', A).single()); assert.equal(e.board.id, b.id); assert.equal(e.board.path, b.map_path); assert.equal(b.grid, 24); assert.equal(e.foes[0].ac, 12);
});
await step('the guide and the guided run show it', async () => {
  await G.click('a:has-text("Open it in the guide")'); await G.waitForSelector('.tree >> text=The Dark Lamp'); await G.click('.list a:has-text("The Dark Lamp")'); await G.click('.list a:has-text("The Empty Pier")'); await G.waitForSelector('.readaloud:has-text("Fog lies on the water")');
  await G.waitForFunction(() => [...document.querySelectorAll('figure img')].some(i => i.naturalWidth === 480)); await go(G, A, 'guided'); await G.waitForSelector('.gr-step .readaloud'); assert.equal(await G.locator('[data-show]:not([disabled])').count(), 1);
});
await step('the fight opens on its board from the guided run', async () => {
  await G.waitForSelector('#grpages optgroup[label$="The Lamp Room"] option', { state: 'attached' }); await G.selectOption('#grpages', await G.locator('#grpages optgroup[label$="The Lamp Room"] option').first().getAttribute('value')); await G.waitForSelector('.grun header h2:has-text("The Lamp Room")');
  await G.click('[data-openb]'); await G.waitForSelector('.vguide .grun'); await G.waitForSelector('#vput'); await G.waitForTimeout(1500); await G.screenshot({ path: `${SHOTS}/adventure-table.png` });
  await G.click('.vguide [data-next]'); await G.click('.vguide [data-fight]'); await G.waitForSelector('#dlg[open]'); await G.locator('#dlg button.primary').first().click(); for (let i = 0; i < 40 && await count(gm, 'combatants', A) < 4; i++) await G.waitForTimeout(200); assert.equal(await count(gm, 'combatants', A), 4);
});
await step('a changed document updates its scenes, keeps progress and what the DM edited', async () => {
  const l = await nodes(gm, A), pier = l.find(n => n.title === 'The Empty Pier'), room = l.find(n => n.title === 'The Lamp Room'); ok(await gm.sb.from('scene_progress').upsert({ campaign_id: A, node_id: room.id, status: 'completed' })); ok(await gm.sb.from('adventure_nodes').update({ content: { ...pier.content, secrets: 'My own secret.' } }).eq('id', pier.id));
  const was = await files(gm, A); await go(G, A, 'adventure/upload'); await G.setInputFiles('#apfile', [{ name: 'Gull Rock.docx', mimeType: DOCX, buffer: await word(x => x.replace('oil store', 'cellar').replace('Broken glass', 'Fresh ash and broken glass')) }, lamp, ...glb]); await check(G);
  assert.equal(await G.isChecked('[name=apw][value=update]'), true); assert.match(await G.textContent('[data-g=parts]'), /The Empty Pier edited here/); assert.match(await G.textContent('[data-g=parts]'), /The Lamp Room changed/); assert.match(await G.textContent('[data-g=parts]'), /The Dark Lamp no change/); await G.screenshot({ path: `${SHOTS}/adventure-update.png`, fullPage: true });
  await G.click('#apadd'); await G.waitForSelector('h1:has-text("is up to date")'); const now = await nodes(gm, A); assert.equal(now.length, 4); assert.match(now.find(n => n.id === room.id).content.readaloud[0], /Fresh ash/); assert.equal(now.find(n => n.id === pier.id).content.secrets, 'My own secret.');
  assert.equal(now.find(n => n.id === room.id).content.encounters[0].board.id, room.content.encounters[0].board.id); assert.equal(await files(gm, A), was); assert.equal(ok(await gm.sb.from('scene_progress').select('status').eq('node_id', room.id).single()).status, 'completed'); assert.equal(await count(gm, 'handouts', A), 2);
  await G.click('#apundo'); await G.click('#dlg button[value=yes]'); await G.waitForSelector('.toast >> text=undone'); assert.match((await nodes(gm, A)).find(n => n.id === room.id).content.readaloud[0], /^Broken glass/);
});
await step('more story goes into the adventure that is there', async () => {
  await go(G, A, 'adventure'); await go(G, A, 'adventure/upload'); await G.fill('#appaste', '# More of Gull Rock\n## Chapter 2: The Wreck\n### Low tide\nThe hull shows.\n### The hold\nDC 13 Athletics opens the hatch.'); await G.click('#apsort'); await check(G);
  const root = (await nodes(gm, A)).find(n => !n.parent_id); await G.check(`[name=apw][value="${root.id}"]`); await G.click('#apadd'); await G.waitForSelector('h1:has-text("is in your campaign")');
  const l = await nodes(gm, A), two = l.find(n => n.title === 'Chapter 2: The Wreck'); assert.equal(two.parent_id, root.id); assert.equal(l.filter(n => n.parent_id === root.id).sort((a, b) => a.sort - b.sort).at(-1).id, two.id); assert.equal(l.filter(n => n.parent_id === two.id).length, 2);
});
let zip;
await step('the adventure is saved as one file, without the players', async () => {
  const b = ok(await gm.sb.from('vtt_boards').select('id').eq('campaign_id', A).single()); ok(await gm.sb.from('vtt_tokens').insert([{ campaign_id: A, board_id: b.id, label: 'Mara', kind: 'pc', member_user: mara.id, x: 0.5, hidden: false }, { campaign_id: A, board_id: b.id, label: 'Gull', kind: 'marker', hidden: true, x: 0.25 }]));
  ok(await gm.sb.from('gm_notes').insert({ campaign_id: A, subject_type: 'campaign', title: 'Private', body: 'Mara is moving away' }));
  await go(G, A, 'adventure'); await G.click('a:has-text("Save as a file")'); await G.waitForSelector('#asgo'); await G.screenshot({ path: `${SHOTS}/adventure-save.png`, fullPage: true }); const [d] = await Promise.all([G.waitForEvent('download'), G.click('#asgo')]); assert.equal(d.suggestedFilename(), 'The Lighthouse at Gull Rock.zip'); zip = fs.readFileSync(await d.path());
  const l = await readZip(new Blob([zip])), text = await (await l.find(e => e.name === 'adventure.json').blob()).text(), p = JSON.parse(text); assert.equal(p.parts.length, 7); assert.equal(l.length, 3 + glb.length); assert.doesNotMatch(text, /Mara|moving away/); assert.ok(!text.includes(A), 'no trace of the campaign'); assert.equal(p.boards[0].tokens.filter(t => t.label === 'Gull').length, 1);
});
await step('the same file again changes nothing', async () => { await go(G, A, 'adventure/upload'); await G.setInputFiles('#apfile', { name: 'g.zip', mimeType: 'application/zip', buffer: zip }); await check(G); assert.equal(await G.isDisabled('#apadd'), true, await G.textContent('main')); await G.click('#apcancel'); await G.click('#dlg button[value=yes]'); });
const W = await open(other);
await step('another GM uploads the file and has all of it', async () => {
  await go(W, B, 'adventure/upload'); await W.setInputFiles('#apfile', { name: 'Gull Rock.zip', mimeType: 'application/zip', buffer: zip }); await check(W); await W.click('#apadd'); await W.waitForSelector('h1:has-text("is in your campaign")');
  for (const t of ['adventure_nodes', 'codex', 'monsters', 'handouts', 'vtt_boards', 'vtt_models']) assert.equal(await count(other, t, B), await count(gm, t, A), t); const l = await nodes(other, B), e = l.find(n => n.title === 'The Lamp Room').content.encounters[0], b = ok(await other.sb.from('vtt_boards').select('*').eq('campaign_id', B).single()); assert.equal(e.board.id, b.id); assert.ok(b.map_path.startsWith(B)); assert.equal(e.board.path, b.map_path);
  await W.click('a:has-text("Open it in the guide")'); await W.click('.list a:has-text("The Dark Lamp")'); await W.click('.list a:has-text("The Lamp Room")'); await W.waitForFunction(() => [...document.querySelectorAll('figure img')].some(i => i.naturalWidth === 480));
});
await step('a picture stays while the guide or a board still shows it', async () => {
  const h = ok(await other.sb.from('handouts').select('*').eq('campaign_id', B).eq('kind', 'map').single()), was = await files(other, B); await go(W, B, 'handouts'); await W.locator('article.card', { hasText: h.title }).locator('[data-he]').click(); await W.click('#hdel'); await W.click('#dlg button[value=yes]');
  for (let i = 0; i < 30 && await count(other, 'handouts', B) > 1; i++) await W.waitForTimeout(100); await W.waitForTimeout(600); assert.equal(await files(other, B), was);
});
await step('an upload that fails half way leaves nothing behind', async () => {
  const had = [await count(other, 'adventure_nodes', B), await count(other, 'handouts', B), await count(other, 'vtt_boards', B), await files(other, B)]; await W.route('**/rest/v1/adventure_nodes*', r => r.request().method() === 'POST' ? r.abort() : r.continue());
  await go(W, B, 'adventure/upload'); await W.setInputFiles('#apfile', { name: 'g.zip', mimeType: 'application/zip', buffer: zip }); await check(W); await W.check('[name=apw][value=new]'); await W.click('#apadd'); await W.waitForSelector('.toast >> text=Nothing was added', { timeout: 15000 });
  assert.deepEqual([await count(other, 'adventure_nodes', B), await count(other, 'handouts', B), await count(other, 'vtt_boards', B), await files(other, B)], had); assert.equal(await W.isDisabled('#apadd'), false);
});
await step('on a phone the check page fits', async () => { await W.setViewportSize({ width: 390, height: 800 }); await W.waitForTimeout(200); await W.screenshot({ path: `${SHOTS}/adventure-phone.png` }); assert.ok(await W.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); });
await step('a player can’t open it', async () => { const M = await open(mara); await go(M, A, 'adventure/upload'); await M.waitForSelector('text=That page is for the Dungeon Master'); });
assert.deepEqual(errors, []); await browser.close(); console.log('All adventure upload checks passed.');
