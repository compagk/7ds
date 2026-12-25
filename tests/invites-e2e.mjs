// Session invites in the browser, against a local Supabase and a local web server:
//   SB_KEY=<local publishable key> BASE=http://127.0.0.1:8080 node invites-e2e.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright'); // pre-installed globally; NODE_PATH=$(npm root -g)
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
const run = Date.now().toString(36), pass = 'correct-horse-9';
const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; };
async function user(name) {
  const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`;
  ok(await sb.auth.signUp({ email, password: pass, options: { data: { display_name: name } } }));
  return { sb, email };
}
const dm = await user('Captain'), mara = await user('Mara'), finn = await user('Finn');
const cid = ok(await dm.sb.rpc('create_campaign', { p_name: 'Dawning Sea', p_description: '' }));
const inv = ok(await dm.sb.from('campaign_invites').insert({ campaign_id: cid }).select().single());
for (const u of [mara, finn]) ok(await u.sb.rpc('join_campaign', { p_code: inv.code }));
const sess = ok(await dm.sb.from('campaign_sessions').insert({ campaign_id: cid, number: 3, title: 'Fog & fire', starts_at: '2030-01-05T23:00:00Z', duration_min: 240, place: "Kay's table", objectives: 'Bring dice, "snacks" & maps.' }).select().single());

const browser = await chromium.launch(), errors = [];
async function open(u, page, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, timezoneId: 'America/New_York', ...opts });
  await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  await c.route(/calendar\.google\.com/, r => r.fulfill({ body: 'google' }));
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', u.email); await p.fill('#authform input[name=password]', pass);
  await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile:has-text("Dawning Sea")');
  await p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`); await p.waitForSelector('#s-' + sess.id);
  return p;
}
const p = await open(dm, 'sessions');
await p.click('[data-inv]'); await p.waitForSelector('#invf');
assert.equal(await p.locator('[name=to]:checked').count(), 2);
await p.screenshot({ path: SHOTS + '/invite-dialog.png' });
await p.fill('[name=more]', 'not-an-email'); await p.click('#invf button.primary');
await p.waitForSelector('text=is not an email address'); assert.equal(p.context().pages().length, 1);
await p.fill('[name=more]', 'Friend@Example.com'); await p.locator('[name=to]', { has: p.locator(`xpath=self::*[@value="${finn.email}"]`) }).uncheck();
const [g] = await Promise.all([p.context().waitForEvent('page'), p.click('#invf button.primary')]);
await g.waitForURL(/calendar\.google\.com/);
const u = new URL(g.url()).searchParams;
assert.equal(u.get('add'), `${mara.email},friend@example.com`); assert.equal(u.get('sprop'), 'goo.showInvitees:false');
assert.equal(u.get('dates'), '20300105T230000Z/20300106T030000Z'); assert.equal(u.get('text'), 'Dawning Sea: Session 3: Fog & fire');
assert.equal(u.get('location'), "Kay's table"); assert.ok(u.get('details').includes(`/calendar/${sess.id}`));
await p.click('#invpost'); await p.waitForSelector('text=Posted to Announcements');
const msg = ok(await mara.sb.from('messages').select('body').eq('campaign_id', cid).like('body', '%invited%'));
assert.equal(msg.length, 1); assert.match(msg[0].body, /January 5.*6:00.*EST/);

const pl = await open(mara, 'calendar/' + sess.id, { viewport: { width: 390, height: 800 } });
assert.equal(await pl.locator('[data-inv]').count(), 0);
assert.ok(!(await pl.getAttribute('a:has-text("Add to Google Calendar")', 'href')).includes('add='));
await pl.click('[data-rsvp=yes]'); await p.click('#dlg button:has-text("Close")', { timeout: 1000 }).catch(() => {});
await p.waitForSelector('text=Coming: Mara'); await pl.screenshot({ path: SHOTS + '/invite-player.png' });
assert.deepEqual(errors, []);
await browser.close(); console.log('invites ok');
process.exit(0);
