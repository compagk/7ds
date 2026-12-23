// Browser check of bug reports: a player sends one from a campaign page, the administrator answers
// it, the player reads the answer. ADMIN_SQL is a command that runs SQL from its input on the local
// database; it makes the test's administrator.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), PASS = 'correct-horse-9', errors = [], ok = r => { if (r.error) throw r.error; return r.data; };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), pl = await account('Mara');
execSync(process.env.ADMIN_SQL, { input: `insert into public.platform_admins (user_id) values ('${gm.id}');` });
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Bug test', p_description: '' }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid }).select().single());
ok(await pl.sb.rpc('join_campaign', { p_code: inv.code }));

const browser = await chromium.launch();
const enter = async (u, opts = {}) => {
  const c = await browser.newContext({ viewport: { width: 1360, height: 800 }, deviceScaleFactor: 2, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(15000);
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
};
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/bugs-${n}.png` });
const P = await enter(pl), text = 'The <b>dice</b> stop rolling after I switch pages.';
await P.goto(`${BASE}/campaigns/#/c/${cid}/dice`); await P.waitForSelector('#navbug');
await P.evaluate(() => console.warn(new Error('Could not load https://x.test/file?token=SECRET')));
await P.click('#bug'); assert.equal(await P.inputValue('#bugf [name=place]'), 'Dice roller');
await P.click('#bugf [type=submit]'); await P.waitForSelector('#bugerr >> text=Describe what went wrong');
await P.fill('#bugf [name=body]', text); await shot(P, 'form'); await P.click('#bugf [type=submit]'); await P.waitForSelector('text=Report sent');
const [r] = ok(await pl.sb.from('bug_reports').select('*'));
assert.equal(r.page, `#/c/${cid}/dice`); assert.equal(r.campaign_id, cid); assert.match(r.errors, /Could not load/); assert.doesNotMatch(r.errors, /SECRET/);

const G = await enter(gm);
await G.goto(BASE + '/campaigns/#/profile'); await G.click('text=Open bug reports');
const card = G.locator(`[data-bug="${r.id}"]`); await card.waitFor(); assert.match(await card.innerText(), /Mara · Dice roller/); assert.ok((await card.innerText()).includes(text)); await shot(G, 'admin');
await card.locator('[name=reply]').fill('Fixed today, thank you.'); await card.locator('select').selectOption('fixed'); await card.locator('form button').click(); await G.waitForSelector('text=saved');

const M = await enter(pl, { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
await M.goto(`${BASE}/campaigns/#/c/${cid}/home`); await M.waitForSelector('#navbug', { state: 'attached' }); assert.equal(await M.isVisible('#bug'), false);
await M.click('#menu'); await M.click('#navbug'); await M.waitForSelector('#bugf'); await shot(M, 'phone-form');
await M.click('#bugf >> text=Your reports'); const mine = M.locator(`[data-bug="${r.id}"]`); await mine.waitFor(); assert.match(await mine.innerText(), /Fixed[\s\S]*Reply: Fixed today/); assert.equal(await mine.locator('form').count(), 0);
assert.equal(await M.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); await shot(M, 'phone-list');
assert.deepEqual(errors, []); await browser.close(); console.log('bugs-e2e ok');
