// Browser check of the action sheet (Never Stop Blowing Up): building a hero, the roll tray, tokens, injury levels, and
// the same sheet inside a campaign, where everyone sees the rolls and the GM can change the injury.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node action-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', PASS = 'correct-horse-9';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], ok = r => { if (r.error) throw r.error; return r.data; };
const browser = await chromium.launch();
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n').slice(0, 2000)); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/action-fail-${i}.png` }).catch(() => {}); console.error(String(e.stack || e).slice(0, 1500)); await browser.close(); process.exit(1); } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, name, id: r.user.id }; };
async function open(who, opt = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, ...opt }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who?.name || 'guest'}] ${e.message}`));
  if (!who) return p;
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('#newc'); return p;
}
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/action-${n}.png` });
const until = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Waited for: ' + what); };
const gm = await account('Rowan'), pl = await account('Iris');
const G = await open(gm), P = await open(pl); let cid, chid;

await step('a campaign of this game, and a hero for it', async () => {
  cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Reel two' })); cid = cid.id || cid;
  ok(await gm.sb.from('campaigns').update({ settings: { game: 'blowing-up' } }).eq('id', cid)); const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single()); ok(await pl.sb.rpc('join_campaign', { p_code: inv.code }));
  await P.goto(`${BASE}/campaigns/#/c/${cid}/character`); await P.click('.pagehead a.primary'); await P.waitForSelector('#cname'); chid = P.url().match(/build\/([^/?]+)/)[1];
  await P.fill('#cname', 'Dirk Thunder'); await P.fill('[data-text="who/line"]', 'Parking is my middle name.'); await P.click('.steps >> text=Three abilities'); const r = P.locator('.moverow'); await r.first().waitFor(); assert.equal(await r.count(), 3);
  for (const i of [0, 1, 2]) await r.nth(i).locator('[data-mk=name]').fill('Trick ' + i); await r.nth(1).locator('[data-mk=once]').check(); await P.waitForTimeout(1200);
  await P.click('#tocamp'); await P.click(`[data-pick="${chid}"]`); await P.waitForSelector('iframe.sheetframe');
});
const f = P.frameLocator('iframe.sheetframe'), num = async s => +(await f.locator(s).textContent()), tok = () => num('.fuel .big');
await step('a roll reaches everyone, and a failed one earns a token', async () => {
  await f.locator('.nine').waitFor(); assert.match(await f.locator('.catch').textContent(), /middle name/); assert.equal(await f.locator('.ninth').count(), 9); await f.locator('#dc').fill('90'); await f.locator('[data-act=STU]').click(); await f.locator('.tray .tag:has-text("Short by")').waitFor();
  const rolls = ok(await gm.sb.from('dice_rolls').select('label,total').eq('campaign_id', cid).order('created_at')); assert.match(rolls[0].label, /Stunts/); assert.equal(rolls.at(-1).total, await num('.chain .big')); await f.locator('[data-fail]').click(); assert.equal(await tok(), 1); await shot(P, '1-tray');
});
await step('tokens blow a die up, and the skill keeps the bigger one', async () => {
  for (let i = 0; i < 9; i++) await f.locator('[data-tok="1"]').click();
  for (let i = 0; i < 30; i++) { await f.locator('[data-act=HOT]').click(); await f.locator('.tray h3:has-text("Hot")').waitFor(); await P.waitForTimeout(500); const up = f.locator('.tray .primary[data-raise]'); if (!await up.count() || !await up.isEnabled()) continue;
    const was = await num('[data-act=HOT] text'), had = await tok(), n = +(await up.getAttribute('data-raise')); await up.click(); await until(async () => await num('[data-act=HOT] text') > was, 'a bigger die'); assert.equal(await tok(), had - n); return; }
  throw new Error('Never short of the top');
});
await step('a missed Tough check hurts; the GM sees it and can change it', async () => {
  await f.locator('[data-act=TOU]').click(); await f.locator('[data-fail]:has-text("Take the hit")').click(); assert.equal(await f.locator('.hurts .now').textContent(), 'Superficial'); await P.waitForTimeout(1500);
  await G.goto(`${BASE}/campaigns/#/c/${cid}/party`); await G.waitForSelector('#pcs >> text=Superficial'); await shot(G, '2-party'); await G.click('#pcs [data-cond]'); await G.waitForSelector('#cdf'); await G.uncheck('#cdf [value=Superficial]'); await G.check('#cdf [value=Severe]'); await G.click('#cdf .primary');
  await f.locator('.hurts .now:has-text("Severe")').waitFor(); assert.match(await f.locator('#friend').textContent(), /4 tokens/); const had = await tok(); await f.locator('[data-hurt="1"]').click(); assert.equal(await tok(), had + 10);
});
await step('the end of a session: tokens buy an ability', async () => {
  const had = await tok(); await f.locator('#shop').click(); await f.locator('#shopf [name=name]').fill('Bought one'); await f.locator('#shopf .primary').click(); assert.equal(await tok(), had - 2); assert.equal(await f.locator('.moves li').count(), 4); await P.waitForTimeout(1500);
  const d = ok(await gm.sb.from('characters').select('data').eq('id', chid)).at(0)?.data; assert.match(d.fields.abilities, /Bought one/); await shot(P, '3-end');
});
assert.deepEqual(errors, []); await browser.close(); console.log('All good.');
