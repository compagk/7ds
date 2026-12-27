// Browser check of what the GM assistant saves into a campaign by its link (#/keep/…): handouts and entries
// with their pictures, hidden until shared, found again by a second click, and never doubled by accident.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node keep-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readKeep } from '../campaigns/js/keepplan.js';
import { toLink } from '../campaigns/js/boardplan.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', ok = r => { if (r.error) throw r.error; return r.data; };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Keep test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));

const FLAG = "<svg viewBox='0 0 300 200'><rect width='300' height='200' fill='#234'/><circle cx='150' cy='100' r='60' fill='#c93'/><script>window.pwned=1</script><image href='https://example.com/x.png'/></svg>";
const LETTER = `# Handout: A letter\nLook: letter\nSeal: H\n\nCome at dusk.\n\nGM notes:\nIt is forged.`;
const MANY = `# Quest: The lost bell\nStatus: rumor\n\nThe bell is gone.\n\nGM notes:\nThe cook has it.\n\n# Person: Test Cook\nAttitude: +2\nStatus: friendly\n\nCooks well.\n${FLAG}\n\n# Place: Test Cove\n\nA quiet cove.\n\n# Journal: Day one\n\nWe sailed.\n\n# Note: Remember\n\nThe tide.`;
const link = async text => `${BASE}/campaigns/#/keep/${await toLink({ keep: readKeep(text).list })}`;

const browser = await chromium.launch();
const enter = async u => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const rows = async (t, who = gm) => ok(await who.sb.from(t).select('*').eq('campaign_id', cid));
let G, M;
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); await G?.screenshot({ path: `${SHOTS}/keep-fail.png` }); await browser.close(); throw e; } };
G = await enter(gm); M = await enter(mara);

await step('one handout is saved with its picture and opened', async () => {
  await G.goto(await link(LETTER)); await G.waitForURL(/\/handouts\//);
  await G.waitForFunction(() => document.querySelector('article img[data-file]')?.naturalWidth === 1200); await G.screenshot({ path: `${SHOTS}/keep-letter.png` });
  const [h] = await rows('handouts'); assert.equal(h.audience, 'gm'); assert.equal(h.body, 'Come at dusk.'); assert.ok(h.file_path);
  assert.equal((await rows('handouts', mara)).length, 0); assert.ok((await mara.sb.storage.from('files').download(h.file_path)).error, 'the file is locked for players');
  const n = await rows('gm_notes'); assert.equal(n.length, 1); assert.match(n[0].body, /forged/);
});
await step('the same link opens it again without a second one', async () => {
  await G.goto(BASE + '/campaigns/#/'); await G.waitForSelector('.ctile'); await G.goto(await link(LETTER)); await G.waitForURL(/\/handouts\//); assert.equal((await rows('handouts')).length, 1); assert.equal((await rows('gm_notes')).length, 1);
});
await step('several entries are saved at once, all hidden', async () => {
  await G.goto(await link(MANY)); await G.waitForSelector('h2:has-text("Saved to Keep test")'); await G.screenshot({ path: `${SHOTS}/keep-list.png` });
  const codex = await rows('codex'), cook = codex.find(r => r.kind === 'npc'); assert.equal(codex.length, 3); assert.ok(codex.every(r => r.audience === 'gm')); assert.equal(cook.value, 2); assert.equal(cook.status, 'friendly'); assert.equal(codex.find(r => r.kind === 'quest').status, 'rumor');
  const [j] = await rows('journal_entries'); assert.equal(j.status, 'gm'); assert.ok((await rows('gm_notes')).some(n => n.subject_type === 'codex' && /cook has it/.test(n.body)));
  for (const t of ['codex', 'handouts', 'journal_entries', 'gm_notes']) assert.equal((await rows(t, mara)).length, 0, t);
  for (const [name, wait] of [['The lost bell', '.list >> text=The bell is gone.'], ['Day one', 'text=We sailed.'], ['Remember', 'text=The tide.'], ['Test Cook', '.entrypic']]) { await G.click(`.card a.t:has-text("${name}")`); await G.waitForSelector(wait); if (name !== 'Test Cook') { await G.goBack(); await G.waitForSelector('h2:has-text("Already in")'); } }
  await G.waitForFunction(() => document.querySelector('.entrypic')?.naturalWidth === 1200); await G.screenshot({ path: `${SHOTS}/keep-person.png` });
  assert.equal(await G.evaluate(() => window.pwned), undefined);
});
await step('sharing the entry shares its picture', async () => {
  await G.click('li:has(.entrypic) [data-share]'); await G.waitForSelector('.tag:has-text("Shared with party")');
  await M.goto(`${BASE}/campaigns/#/c/${cid}/quests/npc`); await M.waitForFunction(() => document.querySelector('.entrypic')?.naturalWidth === 1200); assert.equal((await rows('messages', mara)).length, 0);
});
await step('a new version with the same name asks first, and can replace', async () => {
  const next = LETTER.replace('dusk', 'dawn'); await G.goto(await link(next)); await G.waitForSelector('text=with the same name'); assert.equal((await rows('handouts')).filter(h => h.title === 'A letter').length, 1);
  await G.click('#kswap'); await G.waitForURL(/\/handouts\//); const [h, more] = (await rows('handouts')).filter(h => h.title === 'A letter'); assert.equal(more, undefined); assert.match(h.body, /dawn/);
  await G.goto(BASE + '/campaigns/#/'); await G.waitForSelector('.ctile'); await G.goto(await link(next)); await G.waitForURL(/\/handouts\//);
  await G.goto(await link(MANY.replace('Cooks well', 'Cooks badly'))); await G.waitForSelector('text=Players can see Test Cook already'); await G.click('#kboth'); await G.waitForSelector('h2:has-text("Saved to")'); assert.equal((await rows('codex')).filter(r => r.name === 'Test Cook').length, 2);
});
await step('a broken link takes pasted text, and players are turned away', async () => {
  await G.goto(`${BASE}/campaigns/#/keep/broken-broken`); await G.waitForSelector('text=broken or cut short'); await G.fill('#ktext', '# Lore: Tides\n\nThey turn.'); await G.click('#kread'); await G.waitForURL(/\/codex\/lore\//); await G.waitForSelector('text=They turn.');
  await M.goto(await link(LETTER)); await M.waitForSelector('.empty >> text=Only a Dungeon Master');
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good'); process.exit(0);
