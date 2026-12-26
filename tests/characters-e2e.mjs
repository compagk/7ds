// Browser check of characters for other games: a GM uploads rules and starts a campaign with them, a player builds
// a character for it and plays, the GM's pages work with it, and 7 Deadly Seas characters stay in their own builder.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node characters-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { EXAMPLE } from '../characters/js/rulesdoc.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', PASS = 'correct-horse-9';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], ok = r => { if (r.error) throw r.error; return r.data; };
const browser = await chromium.launch();
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n').slice(0, 2000)); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/chars-fail-${i}.png` }).catch(() => {}); console.error(String(e.stack || e).slice(0, 1500)); await browser.close(); process.exit(1); } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, name, id: r.user.id }; };
async function open(who, opt = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, ...opt }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who?.name || 'guest'}] ${e.message}`));
  if (!who) return p;
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('#newc'); return p;
}
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/chars-${n}.png` });
const until = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Waited for: ' + what); };
const gm = await account('Rowan'), pl = await account('Iris'), other = await account('Stranger');
const G = await open(gm), P = await open(pl); let cid, rid, chid;

await step('a guest builds a character on their device, signs in and keeps it', async () => {
  const p = await open(null); await p.goto(BASE + '/characters/'); await p.click('a[href="#/new/fate"]'); await p.waitForSelector('.builder'); await p.goto(p.url().replace(/#.*/, '') + p.url().match(/#.*/)[0] + '/details'); await p.fill('#cname', 'Lantern Joe'); await p.waitForTimeout(1000);
  await p.goto(BASE + '/characters/#/'); await p.waitForSelector('.charcard:has-text("Lantern Joe")'); await p.click('#sin'); await p.fill('#sif [name=email]', other.email); await p.fill('#sif [name=password]', PASS); await p.click('#sif .primary');
  await p.click('#adopt'); await p.waitForSelector('.charcard:has-text("Lantern Joe")'); assert.equal(ok(await other.sb.from('characters').select('data')).at(0).data.system, 'fate');
});
await step('the GM uploads a rules document and sees what was found', async () => {
  fs.writeFileSync(`${SHOTS}/sky-harbor.txt`, EXAMPLE); await G.goto(BASE + '/characters/#/rules'); await G.setInputFiles('#file', `${SHOTS}/sky-harbor.txt`); await G.waitForSelector('#keep'); assert.match(await G.textContent('#look'), /Sorcerer, Orc/); await shot(G, '1-upload'); await G.click('#keep'); await G.waitForSelector('[data-dl]');
  rid = ok(await gm.sb.from('rulesets').select('id')).at(0).id;
});
await step('the GM starts a campaign that plays them', async () => {
  await G.goto(BASE + '/campaigns/#/'); await G.waitForSelector('#newc'); await G.click('#newc'); assert.equal(await G.inputValue('#cf [name=game]'), 'dnd5e-2024'); assert.ok(!await G.isVisible('#cf [name=godshards]'));
  await G.fill('#cf [name=name]', 'Harbor nights'); await G.waitForSelector(`#cf option[value="own:${rid}"]`, { state: 'attached' }); await G.selectOption('#cf [name=game]', 'own:' + rid); await shot(G, '2-create'); await G.click('#cf button.primary'); await G.waitForURL(/\/home/); cid = G.url().split('/c/')[1].split('/')[0];
  assert.equal(ok(await gm.sb.from('campaigns').select('settings').eq('id', cid).single()).settings.game, 'own:' + rid);
});
await step('only members of that campaign can read the rules', async () => {
  assert.equal(ok(await pl.sb.from('rulesets').select('id')).length, 0); assert.ok((await pl.sb.from('rulesets').update({ name: 'x' }).eq('id', rid).select()).data.length === 0);
  const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()); ok(await pl.sb.rpc('join_campaign', { p_code: inv.code }));
  assert.equal(ok(await pl.sb.from('rulesets').select('id')).length, 1); assert.equal(ok(await other.sb.from('rulesets').select('id')).length, 0); assert.equal((await pl.sb.from('rulesets').update({ name: 'x' }).eq('id', rid).select()).data.length, 0);
  assert.ok((await other.sb.from('rulesets').insert({ owner: gm.id, name: 'x', data: {} })).error);
});
await step('the player builds a character for it, and other games’ characters stay out', async () => {
  ok(await pl.sb.from('characters').insert({ id: 'sea' + run, owner: pl.id, name: 'Old Salt', data: { id: 'sea' + run, setup: true, name: 'Old Salt', people: 'Human', level: 3, abilities: { STR: 14, DEX: 14, CON: 14, INT: 10, WIS: 10, CHA: 10 } } }));
  await G.goto(`${BASE}/campaigns/#/c/${cid}/party`); await G.waitForSelector('#pcs >> text=Has not chosen a character yet'); // (the GM stays here while the player picks)
  await P.goto(`${BASE}/campaigns/#/c/${cid}/character`); await P.waitForSelector('text=Choose your character'); assert.match(await P.textContent('#main'), /Sky Harbor/); assert.ok(!await P.locator('[data-pick]').count()); assert.match(await P.textContent('#main'), /made for other games/); await shot(P, '3-choose');
  await P.click('.pagehead a.primary'); await P.waitForSelector('.builder'); assert.match(await P.textContent('.pagehead'), /Level 3/); chid = P.url().match(/build\/([^/?]+)/)[1];
  await P.click('button.opt:has-text("Skyhand")'); await P.waitForSelector('button.opt:has-text("Storm Rider")'); await P.click('button.opt:has-text("Storm Rider")'); await P.click('.nextrow .primary'); await P.click('button.opt:has-text("Dock Runner")'); await P.click('.nextrow .primary'); await P.click('button.opt:has-text("Cloudborn")'); await P.waitForTimeout(200);
  await P.goto(P.url().replace(/#.*/, '') + `#/build/${chid}/details`); await P.fill('#cname', 'Pip Highwind'); await P.waitForTimeout(1200); await shot(P, '4-build');
  await P.click('#tocamp'); await P.waitForSelector(`[data-pick="${chid}"]`); await P.click(`[data-pick="${chid}"]`); await P.waitForSelector('iframe.sheetframe');
});
await step('the sheet opens inside the campaign, and its dice are everyone’s dice', async () => {
  const f = P.frameLocator('iframe.sheetframe'); await f.locator('.sheethead h1:has-text("Pip Highwind")').waitFor(); assert.ok(!await f.locator('#bar').isVisible()); await f.locator('.tile[data-roll]').first().click(); await f.locator('.toast .big').waitFor(); await shot(P, '5-sheet');
  await until(async () => ok(await gm.sb.from('dice_rolls').select('label,as_name').eq('campaign_id', cid)).length === 1, 'the roll in the campaign');
});
await step('the GM sees and changes it: party, conditions, rewards, a rest', async () => {
  await G.waitForSelector('#pcs .card:has-text("Pip Highwind")'); const card = await G.textContent('#pcs'); assert.match(card, /Armor Class/); assert.doesNotMatch(card + await G.textContent('.pagehead'), /Resolve|Godshard|sailor/i); await shot(G, '6-party');
  await G.fill('#pcs .amt', '5'); await G.click('#pcs [data-hp=dmg]'); const mine = async () => ok(await pl.sb.from('characters').select('data').eq('id', chid).single()).data; await until(async () => (await mine()).hp != null, 'damage'); const d = await mine(); assert.equal(d.hp, d.sum.hpMax - 5);
  await P.frameLocator('iframe.sheetframe').locator('.hpline b', { hasText: new RegExp(`^${d.hp}$`) }).waitFor({ timeout: 8000 });
  await G.waitForTimeout(700); await G.click('#pcs [data-cond]'); await G.waitForSelector('#cdf >> text=Windblown'); await G.check('#cdf [value=Windblown]'); await G.click('#cdf .primary'); await until(async () => (await mine()).conditions.includes('Windblown'), 'condition');
  await G.waitForTimeout(700); await G.click('#reward'); await G.waitForSelector('#rwf [name=c_gp]'); await G.fill('#rwf [name=c_gp]', '12'); await G.fill('#rwq', '2 x Rope'); await G.locator('#rwlist [data-o]:has(b:text-is("Rope"))').first().click(); await G.click('#rwf .primary'); await until(async () => (await mine()).coins.gp === 12 && (await mine()).gear.some(g => g.item === 'Rope'), 'reward');
  await G.waitForTimeout(700); await G.click('#restall'); await until(async () => (await mine()).hp == null, 'rest'); assert.equal((await mine()).coins.gp, 12);
});
await step('typing goes on while the GM changes the character', async () => {
  const f = P.frameLocator('iframe.sheetframe'), row = async d => ok(await pl.sb.from('characters').select('data').eq('id', chid).single()).data; await f.locator('[data-tab=notes]').click(); await f.locator('#notes').fill('The  tower'); await P.waitForTimeout(1500);
  await f.locator('#notes').evaluate(n => { n.focus(); n.setSelectionRange(4, 4); }); await P.keyboard.type('old'); await G.fill('#pcs .amt', '3'); await G.click('#pcs [data-hp=dmg]'); await until(async () => (await row()).hp != null, 'damage'); await P.waitForTimeout(1500);
  await P.keyboard.type(' bell'); assert.equal(await f.locator('#notes').inputValue(), 'The old bell tower'); await until(async () => (await row()).notes === 'The old bell tower', 'the note saved'); assert.ok((await row()).hp != null, 'the damage stays');
  await f.locator('#xp').focus(); await P.keyboard.press('Control+A'); await P.keyboard.type('12'); await G.click('#restall'); await until(async () => (await row()).hp == null, 'rest'); await P.waitForTimeout(1500); await P.keyboard.type('5'); const had = await f.locator('#xp').inputValue(); assert.ok(/^(125|512)$/.test(had), had); await P.keyboard.press('Tab'); await until(async () => (await row()).xp === +had, 'the number saved');
  await f.locator('[data-tab=play]').click();
});
await step('dice page, GM screen numbers and a fight work with it', async () => {
  await P.goto(`${BASE}/campaigns/#/c/${cid}/dice`); await P.waitForSelector('[data-l="Initiative"]'); await P.click('[data-l="Initiative"]'); await until(async () => ok(await gm.sb.from('dice_rolls').select('id').eq('campaign_id', cid)).length === 2, 'the second roll'); await shot(P, '7-dice');
  assert.match(await P.textContent('#nav'), /Spells & powers/); assert.doesNotMatch(await P.textContent('#nav'), /Godshard/);
});
await step('a fight, the GM screen and the sheet beside the map take it too', async () => {
  const enc = ok(await gm.sb.from('encounters').insert({ campaign_id: cid, name: 'Dock brawl' }).select().single()); await G.goto(`${BASE}/campaigns/#/c/${cid}/encounters/${enc.id}`); await G.waitForSelector('#addpc'); await G.click('#addpc');
  await until(async () => ok(await gm.sb.from('combatants').select('name').eq('encounter_id', enc.id)).length === 1, 'the character in the fight'); const c = ok(await gm.sb.from('combatants').select('*').eq('encounter_id', enc.id)).at(0), d = ok(await pl.sb.from('characters').select('data').eq('id', chid).single()).data;
  assert.deepEqual([c.name, c.hp, c.hp_max, c.ac, c.init_bonus], ['Pip Highwind', d.sum.hpMax, d.sum.hpMax, d.sum.ac, d.sum.init]); await G.waitForTimeout(400); await shot(G, '7b-fight');
  await G.goto(`${BASE}/campaigns/#/c/${cid}/screen`); await G.waitForSelector('[data-add]'); await G.waitForSelector('.gs-pc:has-text("Pip Highwind")', { timeout: 5000 }).catch(() => {}); if (!await G.locator('.gs-pc:has-text("Pip Highwind")').count()) { await G.click('[data-add]'); await G.locator('.gs-drawer >> text=Party').first().click(); } await G.waitForSelector('.gs-pc:has-text("Pip Highwind")'); await shot(G, '7c-screen');
});
await step('7 Deadly Seas: its builder lists only its own characters, and the character page sends them there', async () => {
  await P.goto(BASE + '/builder/'); await P.waitForFunction(() => /Old Salt/.test(document.body.textContent)); await P.waitForTimeout(1200); assert.ok(!/Pip Highwind/.test(await P.evaluate(() => JSON.stringify({ ...localStorage })))); assert.equal(ok(await pl.sb.from('characters').select('data').eq('id', chid).single()).data.system, 'own:' + rid);
  await P.goto(BASE + '/characters/'); await P.waitForSelector('.charcard:has-text("Old Salt")'); assert.match(await P.getAttribute('.charcard:has-text("Old Salt")', 'href'), /\.\.\/builder\/\?char=/); await shot(P, '8-home');
});
await step('the campaign can change its game in the settings', async () => {
  await G.goto(`${BASE}/campaigns/#/c/${cid}/settings`); await G.waitForSelector('#sf [name=game]'); assert.equal(await G.inputValue('#sf [name=game]'), 'own:' + rid); await G.selectOption('#sf [name=game]', 'pf2e'); assert.match(await G.textContent('#gamenote'), /already chose/); await shot(G, '9-settings'); await G.click('#sf .row > .primary'); await until(async () => ok(await gm.sb.from('campaigns').select('settings').eq('id', cid).single()).settings.game === 'pf2e', 'saved');
  assert.equal(ok(await pl.sb.from('rulesets').select('id')).length, 0, 'the rules are private again');
});
assert.deepEqual(errors, []); console.log('no page errors'); await browser.close();
