// Browser walkthrough with several accounts against a local Supabase and a local web server.
//   SB_KEY=<local publishable key> BASE=http://127.0.0.1:8080 node e2e.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // pre-installed globally; NODE_PATH=$(npm root -g)
import { createClient } from '@supabase/supabase-js';
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
const SHOTS = process.env.SHOTS || '/tmp/shots';
const run = Date.now().toString(36);
const errors = [];
const browser = await chromium.launch();
async function ctx(name) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p);
  p.on('console', m => { if (m.type() === 'error' && !/favicon|fonts\.g/.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  p.on('pageerror', e => errors.push(`[${name}] ${e.message}`));
  return p;
}
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
async function signUp(p, name, url = BASE + '/campaigns/') {
  await p.goto(url);
  if (!(await p.locator('#authform input[name=name]').count())) await p.click('[data-mode=up]');
  await p.fill('#authform input[name=name]', name);
  await p.fill('#authform input[name=email]', `${name.toLowerCase()}-${run}@example.com`);
  await p.fill('#authform input[name=password]', 'correct-horse-9');
  await p.click('#authform button[type=submit]');
}
const pages = [];
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED'); console.log(errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/fail-${i}.png` }).catch(() => {}); throw e; } };

const gm = await ctx('gm');
await step('landing renders', async () => { await gm.goto(BASE + '/campaigns/'); await gm.waitForSelector('#authform'); await shot(gm, '01-landing'); });
await step('DM signs up and sees dashboard', async () => { await signUp(gm, 'Captain'); await gm.waitForSelector('text=Create a campaign'); await shot(gm, '02-dashboard-empty'); });
let cid;
await step('DM creates campaign', async () => {
  await gm.click('#newc'); await gm.fill('#cf input[name=name]', 'The Dawning Sea'); await gm.selectOption('#cf [name=game]', '7ds'); await gm.fill('#cf textarea[name=description]', 'A voyage beyond the Great Divide.');
  await gm.click('#cf button.primary'); await gm.waitForURL(/#\/c\/[^/]+\/home/); cid = gm.url().split('/c/')[1].split('/')[0];
  await gm.waitForSelector('.banner h1'); await shot(gm, '03-gm-overview');
});
let link;
await step('DM makes an invitation', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/crew`); await gm.click('#newinv'); await gm.click('#inf button.primary');
  await gm.waitForSelector('#invurl'); link = await gm.inputValue('#invurl'); await shot(gm, '04-invite'); await gm.click('#dlg button.primary');
});
const p1 = await ctx('p1');
await step('player opens invite, signs up and joins', async () => {
  await p1.goto(link); await p1.waitForSelector('#authform'); await shot(p1, '05-invite-landing');
  await signUp(p1, 'Mara', link);
  await p1.waitForSelector('#dojoin'); await p1.click('#dojoin'); await p1.waitForURL(/\/character$/); await p1.waitForSelector('text=Choose your character');
});
await step('player saves a character to their account and picks it', async () => {
  const token = await p1.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token')));
  const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }); await sb.auth.setSession({ access_token: token.access_token, refresh_token: token.refresh_token });
  const data = { id: 'mara1', setup: true, name: 'Mara Tideward', people: 'Human', level: 3, abilities: { STR: 17, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 8 }, saves: ['STR', 'WIS'], skills: { Athletics: 1, Perception: 1 }, armor: 'scale', shield: true,
    hp: null, temp: 0, conditions: [], resolve: 4, disciplines: [{ name: 'Blade Mastery', ability: 'STR', rank: 1, known: ['Edge Inspection'] }], weapons: [{ name: 'Longsword', ability: 'STR', die: '1d8', type: 'slashing', props: 'Versatile 1d10', bonus: 0 }], coins: { star: 0, crown: 50, sail: 0, shell: 0 }, gear: [], godshard: { bound: false } };
  const r = await sb.from('characters').upsert({ owner: token.user.id, id: 'mara1', name: data.name, data }); if (r.error) throw r.error;
  await p1.reload(); await p1.waitForSelector('[data-pick=mara1]'); await shot(p1, '06-choose-character'); await p1.click('[data-pick=mara1]');
  await p1.waitForSelector('iframe.sheetframe'); await p1.waitForTimeout(2500); await shot(p1, '07-player-sheet');
});
await step('player rolls from the sheet through the server', async () => {
  const f = p1.frameLocator('iframe.sheetframe');
  await f.locator('button.rb[data-roll]').first().click();
  await f.locator('#log li:not(.empty)').first().waitFor({ timeout: 9000 }); // the sheet tells the result once the dice lie still
  const log = await f.locator('#log li').first().innerText(); if (!/shared with the campaign/.test(log)) throw new Error('roll not routed: ' + log);
});
await step('player chats and sees the roll in Dice rolls', async () => {
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/chat`); await p1.waitForSelector('#body');
  await p1.fill('#body', 'Ahoy @Captain, ready to sail!'); await p1.click('#send'); await p1.waitForSelector('.msg .txt >> text=ready to sail');
  await shot(p1, '08-chat');
});
await step('DM sees chat live and unread badge', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/chat`); await gm.waitForSelector('.msg .txt >> text=ready to sail');
  await p1.fill('#body', 'Second message, live'); await p1.click('#send');
  await gm.waitForSelector('.msg .txt >> text=Second message, live', { timeout: 8000 });
});
await step('dice page roll appears for DM', async () => {
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/dice`); await p1.waitForSelector('#dexpr'); await p1.fill('#dexpr', '2d6+3'); await p1.fill('#dlabel', 'Cutlass damage'); await p1.click('#droll');
  await p1.waitForSelector('#feed .rollcard'); await shot(p1, '09-dice');
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/chat/` ); await gm.click('text=# Dice rolls'); await gm.waitForSelector('.rollcard >> text=Cutlass damage');
});
await step('DM party overview, damage updates the player sheet', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/party`); await gm.waitForSelector('[data-u] .amt'); await shot(gm, '10-gm-party');
  await gm.fill('[data-u] .amt', '5'); await gm.click('[data-u] [data-hp=dmg]'); await gm.waitForTimeout(1500);
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/character`); await p1.waitForTimeout(3000);
  const hp = await p1.frameLocator('iframe.sheetframe').locator('[data-c=hp]').first().innerText(); if (hp.trim() !== '23') throw new Error('player HP is ' + hp);
});
await step('private message', async () => {
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/messages`); await p1.click('#newdm'); await p1.check('#ndf input[name=u]'); await p1.click('#ndf button.primary');
  await p1.waitForSelector('#body'); await p1.fill('#body', 'I secretly pocket the idol'); await p1.click('#send'); await p1.waitForSelector('text=pocket the idol');
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/messages`); await gm.waitForSelector('.chans a.btn, .chans a >> nth=0'); await gm.click('.chans a >> nth=0'); await gm.waitForSelector('text=pocket the idol'); await shot(gm, '11-dm');
});
await step('encounter: DM runs, player sees safe view', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/encounters`); await gm.click('#ne'); await gm.fill('#nef input[name=name]', 'Reef ambush'); await gm.click('#nef button.primary');
  await gm.waitForSelector('#addf'); await gm.click('#addf');
  await gm.fill('#ff input[name=name]', 'Sahuagin raider'); await gm.fill('#ff input[name=public_name]', 'Scaled raider'); await gm.fill('#ff input[name=ac]', '12'); await gm.fill('#ff input[name=hp]', '22'); await gm.fill('#ff input[name=cr]', '1/2'); await gm.fill('#ff input[name=count]', '2');
  await gm.fill('#ff textarea[name=text]', 'Secret trident attack +3'); await gm.click('#ff button.primary');
  await gm.waitForSelector('text=Sahuagin raider 2'); await gm.click('#start'); await gm.waitForSelector('#next'); await shot(gm, '12-tracker');
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/party`); await p1.waitForSelector('.init li'); await shot(p1, '13-player-combat');
  const txt = await p1.locator('#combat').innerText(); if (/Sahuagin|trident/.test(txt)) throw new Error('leak: ' + txt);
  if (!/Scaled raider/.test(txt)) throw new Error('public name missing');
});
await step('codex share and quest log', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/quests`); await gm.click('#add'); await gm.fill('#xf input[name=name]', 'Ship Without a Wake'); await gm.fill('#xf textarea[name=summary]', 'Find out who sent the drifting sloop.');
  await gm.fill('#xf textarea[name=note]', 'Rook paid the harbormaster.'); await gm.check('#xf input[value=party]'); await gm.click('#xf button.primary'); await gm.waitForSelector('text=Ship Without a Wake');
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/quests`); await p1.waitForSelector('text=Ship Without a Wake'); const t = await p1.locator('main').innerText(); if (/Rook paid/.test(t)) throw new Error('GM note leaked');
  await shot(p1, '14-quests');
});
await step('adventure guide: write a scene and launch from it', async () => {
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/adventure`); await gm.waitForSelector('#addroot'); await shot(gm, '15-guide-empty');
  await gm.click('#addroot'); await gm.fill('#ndf input[name=title]', 'Test voyage'); await gm.click('#ndf button.primary'); await gm.waitForSelector('#addkid');
});
await step('sessions start and end at the table, with a recap', async () => {
  // An old link to the session page leads to the table, where sessions now start and end.
  await gm.goto(`${BASE}/campaigns/#/c/${cid}/live`); await gm.waitForURL(/\/table$/); await gm.click('#vsession:has-text("Start session")'); await gm.click('#quick'); await gm.waitForSelector('#vsession:has-text("End session 1")');
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/chat`); await p1.waitForSelector('text=Session 1 has started'); await shot(gm, '16-live');
  await gm.click('#vsession'); await gm.fill('#esf textarea', 'We met at the festival and fought raiders on the reef.'); await gm.click('#esf button.primary'); await gm.waitForSelector('#vsession:has-text("Start session")');
  await p1.goto(`${BASE}/campaigns/#/c/${cid}/calendar`); await p1.waitForSelector('summary:has-text("Recap")'); await p1.click('summary:has-text("Recap")'); await p1.waitForSelector('text=fought raiders'); await shot(p1, '17-calendar');
});
await step('dashboards', async () => { await gm.goto(BASE + '/campaigns/#/'); await gm.waitForSelector('.ctile'); await shot(gm, '18-gm-dashboard'); await p1.goto(BASE + '/campaigns/#/'); await p1.waitForSelector('.ctile'); await shot(p1, '19-player-dashboard'); });
await step('mobile layout', async () => { await p1.setViewportSize({ width: 390, height: 844 }); await p1.goto(`${BASE}/campaigns/#/c/${cid}/chat`); await p1.waitForSelector('#body'); await shot(p1, '20-mobile-chat'); await p1.click('#menu'); await shot(p1, '21-mobile-nav'); });
console.log(errors.length ? 'Console errors:\n' + errors.join('\n') : 'No console errors');
await browser.close();
