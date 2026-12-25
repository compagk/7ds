// The intro film at the table: the DM plays it for everyone, players follow, skip and join late, and the
// soundboard keeps quiet meanwhile. Needs the local stack, a web server for the repository (BASE) that
// answers Range requests, and FILM = a stand-in film of about a minute as .webm (the test browser can't play
// MP4). Cutscenes: the same for one locked film, from the guided run and from the list at the table.
import { createClient } from '@supabase/supabase-js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomBytes, createCipheriv } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots', FILM = fs.readFileSync(process.env.FILM);
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], pages = [], fetched = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/film-fail-${i}.png` }).catch(() => {}); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const until = async (what, f, n = 60) => { for (let i = 0; i < n; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Never happened: ' + what); };
for (const k of [720, 1080]) { const f = new URL(`../campaigns/film/intro-${k}.mp4`, import.meta.url), n = fs.statSync(f).size; assert.ok(n > 5e6 && n < 95e6, `${k}: GitHub takes files up to 100 MB`); }

const gm = await account('Keeper'), mara = await account('Mara'), iven = await account('Iven');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Film test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
for (const p of [mara, iven]) ok(await p.sb.rpc('join_campaign', { p_code: inv.code }));
// A made-up adventure with two cutscenes: the stand-in film, locked the way tools/cutscenes/lock.py does it,
// and one whose file is missing.
const key = randomBytes(16), nonce = randomBytes(12), lock = createCipheriv('aes-128-gcm', key, nonce), LOCKED = Buffer.concat([nonce, lock.update(FILM), lock.final(), lock.getAuthTag()]);
const cut = { f: randomBytes(6).toString('hex'), k: key.toString('base64url'), n: 'The bell rings', d: 'A made-up moment.', s: 60 }, lost = { ...cut, f: randomBytes(6).toString('hex'), n: 'A lost film' };
const node = async (parent_id, kind, title, content = {}) => ok(await gm.sb.from('adventure_nodes').insert({ campaign_id: cid, parent_id, sort: 0, kind, title, content }).select('id').single()).id;
await node(await node(await node(null, 'adventure', 'Test voyage'), 'chapter', 'Act one'), 'scene', 'The pier', { page: 1, run: { goal: 'Go.', steps: [{ title: 'Open', do: 'Begin.', film: cut }, { title: 'Then', do: 'Go on.', film: lost }] } });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
async function open(who, viewport = { width: 1360, height: 860 }) {
  const c = await browser.newContext({ viewport }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  await c.route('**/film/*.mp4', r => { const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || ''), a = m ? +m[1] : 0, b = m?.[2] ? +m[2] : FILM.length - 1;
    return r.fulfill({ status: m ? 206 : 200, headers: { 'content-type': 'video/webm', 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${a}-${b}/${FILM.length}` } : {}) }, body: FILM.subarray(a, b + 1) }); });
  await c.route('**/film/c/*.bin', r => { fetched.push([who, r.request().url()]); return r.request().url().includes(cut.f) ? r.fulfill({ status: 200, contentType: 'application/octet-stream', body: LOCKED }) : r.fulfill({ status: 404 }); });
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
}
const table = p => p.goto(`${BASE}/campaigns/#/c/${cid}/table`).then(() => p.waitForSelector('#v3d'));
const film = p => p.evaluate(() => { const v = document.querySelector('#film video'); return v ? { t: v.currentTime, paused: v.paused, muted: v.muted, w: v.videoWidth } : null; });
const plays = (p, who) => until(who + ' sees it play', async () => { const f = await film(p); return f && !f.paused && f.t > .3 && f.w > 0; });
const gone = (p, who) => until(who + ' is back at the table', async () => !await film(p));
const G = await open(gm), M = await open(mara), I = await open(iven, { width: 390, height: 780 });
await Promise.all([table(G), table(M)]); await G.waitForTimeout(2500);

await step('only the DM has the button', async () => { assert.equal(await G.locator('#vfilm').count(), 1); assert.equal(await M.locator('#vfilm').count(), 0); });
await step('only for me: the player sees nothing', async () => { await G.click('#vfilm'); await G.screenshot({ path: SHOTS + '/film-dialog.png' }); await G.click('#filmme'); await plays(G, 'the DM'); assert.equal(await film(M), null); await G.keyboard.press('Escape'); await gone(G, 'the DM'); });
await step('for everyone, in step', async () => { await G.click('#vfilm'); await G.click('#filmall'); await Promise.all([plays(G, 'the DM'), plays(M, 'Mara')]); await G.waitForTimeout(1500); const [a, b] = await Promise.all([film(G), film(M)]); assert.ok(Math.abs(a.t - b.t) < 1.6, `${a.t} ${b.t}`); assert.equal(b.muted, false); await M.screenshot({ path: SHOTS + '/film-player.png' }); });
await step('someone opens the table halfway (phone)', async () => { await table(I); await plays(I, 'Iven'); await until('Iven catches up', async () => { const [a, b] = await Promise.all([film(G), film(I)]); return Math.abs(a.t - b.t) < 1.8; }); await I.screenshot({ path: SHOTS + '/film-phone.png' }); });
await step('a player skips: only theirs closes, and it stays closed', async () => { await M.mouse.move(300, 300); await M.click('#film [data-x]'); await gone(M, 'Mara'); await M.waitForTimeout(5000); assert.equal(await film(M), null); assert.ok(await film(G)); assert.ok(await film(I)); });
await step('the DM stops it for everyone', async () => { await G.mouse.move(300, 300); await G.click('#film [data-x]'); await gone(G, 'the DM'); await gone(I, 'Iven'); });
await step('again, silent for players at one table', async () => { await G.click('#vfilm'); await G.uncheck('#filmsnd'); await G.click('#filmall'); await plays(M, 'Mara'); assert.equal((await film(M)).muted, true); assert.equal((await film(G)).muted, false); await M.mouse.move(310, 300); await M.click('#film [data-loud]'); assert.equal((await film(M)).muted, false); });
await step('the DM leaves the table: it ends for all', async () => { await G.goto(`${BASE}/campaigns/#/c/${cid}/home`); await gone(G, 'the DM'); await gone(M, 'Mara'); await gone(I, 'Iven'); await table(G); await G.waitForTimeout(2500); });
await step('it closes by itself at the end', async () => { await G.click('#vfilm'); await G.click('#filmall'); await plays(G, 'the DM'); await plays(M, 'Mara'); await G.evaluate(() => { const v = document.querySelector('#film video'); v.currentTime = v.duration - 1; }); await gone(G, 'the DM'); await M.evaluate(() => { const v = document.querySelector('#film video'); if (v) v.currentTime = v.duration - .5; }); await gone(M, 'Mara'); });
const guide = p => p.goto(`${BASE}/campaigns/#/c/${cid}/guided`).then(() => p.waitForSelector('[data-film]'));
const stop = async p => { await p.mouse.move(300 + Math.random() * 50, 300); await p.click('#film [data-x]'); };
await step('a cutscene is closed to players until it is played', async () => {
  assert.deepEqual(ok(await mara.sb.from('adventure_nodes').select('content')), []);
  await table(I); await guide(G); await G.click('[data-film]'); await G.screenshot({ path: SHOTS + '/cut-dialog-guide.png' });
  assert.equal(await G.locator('#filmall').count(), 0); await G.click('#filmme'); await plays(G, 'the DM'); assert.equal(await film(M), null); await stop(G); await gone(G, 'the DM');
  assert.ok(!fetched.some(([w]) => w !== gm), 'no player’s browser asked for it');
});
await step('from the guided run to the table, for everyone', async () => {
  await G.click('[data-film]'); await G.click('#filmgo'); await G.waitForSelector('#filmall'); await G.waitForTimeout(2500); await G.screenshot({ path: SHOTS + '/cut-dialog-table.png' }); await G.click('#filmall');
  await Promise.all([plays(G, 'the DM'), plays(M, 'Mara'), plays(I, 'Iven')]); const [a, b] = await Promise.all([film(G), film(M)]); assert.ok(Math.abs(a.t - b.t) < 1.6, `${a.t} ${b.t}`); await M.screenshot({ path: SHOTS + '/cut-player.png' });
});
await step('a player who comes back joins the cutscene halfway', async () => { await M.reload(); await M.waitForSelector('#v3d'); await plays(M, 'Mara'); await until('Mara catches up', async () => { const [a, b] = await Promise.all([film(G), film(M)]); return Math.abs(a.t - b.t) < 1.8; }); await stop(G); await Promise.all([gone(G, 'the DM'), gone(M, 'Mara'), gone(I, 'Iven')]); });
await step('the Guide tab plays it too and remembers that it was shown', async () => {
  if (!await G.locator('.grun [data-film]').count()) await G.click('[data-tab=guide]'); await G.click('.grun [data-film]'); await G.click('#filmall'); await plays(M, 'Mara'); await stop(G); await gone(M, 'Mara');
  await G.waitForFunction(() => /shown/.test(document.querySelector('.gr-film')?.textContent)); await G.waitForTimeout(800); await guide(G); assert.match(await G.textContent('.gr-film'), /The bell rings.*1:00.*shown/s);
});
await step('the list of cutscenes at the table', async () => { await table(G); await G.waitForTimeout(2500); await G.click('#vfilm'); await G.click('#filmcuts summary'); await G.waitForSelector('[data-cut]'); assert.equal(await G.locator('[data-cut]').count(), 2); await G.screenshot({ path: SHOTS + '/cut-list.png' }); await G.click('[data-cut="0"]'); await G.click('#filmall'); await plays(M, 'Mara'); await stop(G); await gone(M, 'Mara'); });
await step('a film that can’t be fetched says so and leaves nobody waiting', async () => { await G.click('#vfilm'); await G.click('#filmcuts summary'); await G.click('[data-cut="1"]'); await G.click('#filmall'); await gone(G, 'the DM'); await G.waitForSelector('text=could not be loaded'); await M.waitForTimeout(1500); assert.equal(await film(M), null); });
await step('a forged message loads nothing else', async () => { await M.evaluate(() => import('./js/intro.js').then(m => { m.filmIn({ do: 'play', id: 'x', at: 'nonsense' }); m.filmIn({ do: 'play', at: 1 }); m.filmIn({ do: 'play', id: 'x', at: 1, c: { f: '../../evil', k: 'x' } }); m.filmIn({ do: 'ready', c: 'https://example.com' }); m.filmIn(null); })); assert.equal(await film(M), null); });
await step('the soundboard: the theme is there, stops for the film and comes back', async () => {
  await G.click('[data-tab=sound]'); await G.fill('.snd [data-find]', 'dawning'); await G.click('.snd [data-music="dawning-sea"]'); await until('the theme is lit', () => G.locator('.snd [data-music="dawning-sea"]').first().evaluate(b => b.classList.contains('on')));
  await G.click('#vfilm'); await G.click('#filmme'); await plays(G, 'the DM'); await G.keyboard.press('Escape'); await gone(G, 'the DM'); assert.match(await G.locator('.snd .s-now').first().textContent(), /Dawning Sea/); await G.click('.snd [data-stop]');
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good');
