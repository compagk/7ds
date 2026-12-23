// Browser check of the soundboard: music, scene sounds, effects and mixes for the DM, the same board in
// a second window, and players who hear it on their own devices. What is measured is the sound that
// reaches the speakers, not just the buttons. Needs the local stack and a web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node sound-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9', pages = [];
const ok = r => { if (r.error) throw r.error; return r.data; };
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/sound-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };

// Every file in the list is there, and nothing else is.
const list = JSON.parse(fs.readFileSync(new URL('../campaigns/js/soundlist.js', import.meta.url), 'utf8').split('/*data*/')[1]);
const want = [...list.music.map(m => 'm-' + m.id), ...list.scenes.map(s => 'a-' + s.id), ...list.effects.flatMap(e => Array.from({ length: e.n }, (_, i) => `e-${e.id}-${i + 1}`))].sort();
assert.deepEqual(fs.readdirSync(new URL('../campaigns/sounds/', import.meta.url)).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4)).sort(), want);
for (const n of want) assert.ok(list.len[n] > 0, n + ' has a length');
for (const m of list.mixes) { assert.ok(!m.music || list.music.some(x => x.id === m.music), m.id); for (const s in m.scenes) assert.ok(list.scenes.some(x => x.id === s), m.id + ' ' + s); }

const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Sound test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const watch = (p, who) => { pages.push(p); p.on('pageerror', e => errors.push(`[${who}] ${e.message}`)); return p; };
async function open(who, viewport = { width: 1360, height: 860 }) {
  const c = await browser.newContext({ viewport }); await c.addInitScript(cfg => {
    window.SEVENDS_CONFIG = cfg;
    // Listens in on whatever a page sends to its speakers.
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...a) { if (to instanceof AudioDestinationNode) { const m = window.meter = to.context.createAnalyser(); m.fftSize = 32768; connect.call(this, m); } return connect.call(this, to, ...a); };
    window.loud = () => { if (!window.meter) return 0; const b = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(b); return Math.sqrt(b.reduce((s, x) => s + x * x, 0) / b.length); };
  }, CFG);
  const p = watch(await c.newPage(), who.email);
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile');
  return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const until = async (what, f, n = 60) => { for (let i = 0; i < n; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } throw new Error('Never happened: ' + what); };
const loud = p => p.evaluate(() => loud());
const heard = (p, what) => until(what + ' is heard', async () => await loud(p) > .002);
const quiet = (p, what) => until(what + ' is quiet', async () => await loud(p) < .0005);
const on = (p, sel) => until(sel + ' is lit', () => p.locator(sel).first().evaluate(b => b.getAttribute('aria-pressed') === 'true').catch(() => false));
const now = (p, re) => until('now playing ' + re, async () => re.test(await p.locator('.s-now').first().textContent()));
const G = await open(gm); let W, M;
// The player closes the site and opens it again: a page nobody has pressed anything on yet. (A mere reload may play at once.)
const afresh = async () => { const c = M.context(); await M.close(); M = watch(await c.newPage(), 'player again');
  await M.addInitScript(() => { // (Playwright counts as a press by itself, so the browser's rule is acted out here)
    let pressed = false; for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, e => { pressed ||= e.isTrusted; }, true);
    const AC = window.AudioContext, play = HTMLMediaElement.prototype.play;
    window.AudioContext = class extends AC { constructor(...a) { super(...a); if (!pressed) super.suspend(); } get state() { return pressed ? super.state : 'suspended'; } resume() { return pressed ? super.resume() : new Promise(() => {}); } };
    HTMLMediaElement.prototype.play = function () { return pressed ? play.call(this) : Promise.reject(new DOMException('No press yet', 'NotAllowedError')); };
  });
  await go(M, 'home'); };

await step('the DM opens the board from the header and plays music', async () => {
  await go(G, 'home'); await G.waitForSelector('.banner h1'); await G.click('#snd'); await G.waitForSelector('#sndpop .snd');
  await now(G, /Nothing is playing/); await G.click('[data-mood=sea]');
  await G.click('[data-music=sea-salt]'); await now(G, /Sea Salt/i); await heard(G, 'music'); await on(G, '[data-music=sea-salt]');
  await G.screenshot({ path: `${SHOTS}/sound-header.png` });
});
await step('it goes on when the DM moves to another page, and the next piece fades in', async () => {
  await go(G, 'table'); await G.waitForSelector('.vtt-tabs [data-tab=sound]'); await G.waitForTimeout(500); assert.ok(await loud(G) > .001);
  if (await G.locator('#sndpop').count()) await G.click('#sndpop [data-x]');
  await G.click('.vtt-tabs [data-tab=sound]'); await G.waitForSelector('.vtt-side[data-list=sound] .snd'); await on(G, '[data-music=sea-salt]');
  await G.click('[data-mood=battle]'); await G.click('[data-music=war-drums]'); await now(G, /drum/i); await G.waitForTimeout(2200); await heard(G, 'a looped piece');
  await G.click('[data-music=war-drums]'); await now(G, /Nothing/); await quiet(G, 'pressing it again');
});
await step('scene sounds stack, each with its own volume; effects sound at once', async () => {
  await G.click('[data-scene=storm]'); await G.click('[data-scene=ropes]'); await heard(G, 'a storm'); assert.equal(await G.locator('.s-scene [data-level]:visible').count(), 2);
  await G.locator('[data-level=storm]').fill('0'); await G.locator('[data-level=ropes]').fill('0'); await quiet(G, 'both at nothing');
  await G.click('[data-scene=storm]'); await G.click('[data-scene=ropes]'); await now(G, /Nothing/);
  await G.click('[data-fx=cannon]'); await heard(G, 'a cannon'); await G.screenshot({ path: `${SHOTS}/sound-table.png` });
});
await step('the epic music and effects have groups of their own', async () => {
  await G.click('[data-mood=epic]'); assert.ok(await G.locator('[data-list=epic] .s-chip:visible').count() >= 10);
  await G.waitForTimeout(3000); await G.click('[data-fx=braam]'); await heard(G, 'a braam'); await G.screenshot({ path: `${SHOTS}/sound-epic.png` });
});
await step('every sound can be played', async () => {
  const bad = await G.evaluate(async names => {
    const c = new OfflineAudioContext(2, 1, 44100), bad = [];
    await Promise.all([0, 1, 2, 3].map(async () => { for (let n; (n = names.pop());) { const b = await fetch(`sounds/${n[0]}.mp3`).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).catch(() => null); if (!b || b.duration + .15 < n[1]) bad.push(n[0] + ' ' + b?.duration + ' < ' + n[1]); } }));
    return bad;
  }, want.map(n => [n, list.len[n] + (/^a-/.test(n) || list.music.some(m => m.loop && 'm-' + m.id === n) ? .25 : 0)]));
  assert.deepEqual(bad, []);
});
await step('a ready-made mix, a mix of the DM’s own, and finding a sound by name', async () => {
  await G.click('[data-mix]'); await until('mix lit', async () => await G.locator('[data-mix].on').count() === 1); await heard(G, 'a mix');
  await G.click('[data-save]'); await G.fill('#sndmix input[name=name]', 'Night <watch>'); await G.click('#sndmix .primary'); await G.waitForSelector('.s-mine:has-text("Night <watch>")');
  await G.click('[data-stop]'); await now(G, /Nothing/); await quiet(G, 'stop all');
  await G.reload(); await G.waitForSelector('.vtt-tabs [data-tab=sound]'); if (!await G.locator('.vtt-side[data-list=sound]').count()) await G.click('.vtt-tabs [data-tab=sound]');
  await G.click('.s-mine .s-chip'); await until('own mix lit', async () => await G.locator('.s-mine .on').count() === 1); await heard(G, 'their own mix'); await G.click('[data-stop]');
  await G.fill('[data-find]', 'thunder'); await until('found', async () => await G.locator('.s-chip:visible').count() >= 1); assert.ok((await G.locator('.s-chip:visible').allTextContents()).every(t => /thunder/i.test(t)));
  await G.fill('[data-find]', 'zzz'); await G.waitForSelector('[data-none]:visible'); await G.fill('[data-find]', '');
  assert.equal(ok(await mara.sb.from('gm_notes').select('id').eq('campaign_id', cid)).length, 0, 'players can’t read mixes');
});
await step('a card on the GM screen steers the same sound, which plays once', async () => {
  [W] = await Promise.all([G.waitForEvent('popup'), G.click('#vscreen')]); watch(W, 'screen'); await W.waitForSelector('[data-add]'); await W.click('[data-add]');
  await W.click('[aria-label="Add Soundboard"]'); await W.waitForSelector('.gs-card .snd'); await W.click('.gs-card [data-scene=rain]'); await on(G, '[data-scene=rain]');
  // Whichever window took the first press makes the sound; the other only shows it.
  await until('sound in one window', async () => (await loud(W) > .002) !== (await loud(G) > .002));
  await G.click('[data-scene=rain]'); await now(W, /Nothing/); await quiet(W, 'the screen'); await quiet(G, 'the table');
  await W.click('.gs-card [data-scene=fire]'); await on(G, '[data-scene=fire]'); await W.screenshot({ path: `${SHOTS}/sound-screen.png` });
  await W.close(); await G.waitForTimeout(500); await G.click('[data-scene=river]'); await on(G, '[data-scene=river]'); await heard(G, 'the window that is left'); await G.click('[data-stop]'); await now(G, /Nothing/);
});
await step('players hear nothing until the DM shares it, and then after a press', async () => {
  M = await open(mara, { width: 390, height: 844 }); await go(M, 'home'); await M.waitForSelector('.banner h1');
  await G.click('[data-mood=town]'); await G.click('[data-music=quiet-tavern]'); await G.waitForTimeout(1200); assert.equal(await M.locator('#snd').isVisible(), false); assert.equal(await loud(M), 0);
  await afresh(); await M.waitForSelector('.banner h1');
  await G.check('[data-share]'); await M.waitForSelector('#snd:visible'); await M.waitForSelector('[data-hear]'); assert.ok(await loud(M) < .0005);
  await M.screenshot({ path: `${SHOTS}/sound-player-ask.png` });
  await M.click('[data-hear]'); await heard(M, 'the DM’s music'); await M.click('#snd'); await now(M, /tavern/i); await M.screenshot({ path: `${SHOTS}/sound-player.png` });
});
await step('the player’s volume is their own; effects and scene sounds reach them too', async () => {
  await M.uncheck('[data-hear2]'); await quiet(M, 'a muted player'); assert.ok(await loud(G) > .001); await M.check('[data-hear2]'); await heard(M, 'sound back on');
  await G.click('[data-music=quiet-tavern]'); await now(M, /Nothing/); await quiet(M, 'the music is over'); await G.waitForTimeout(1500);
  await G.click('[data-fx=bell]'); await heard(M, 'a bell'); await G.click('[data-scene=harbor]'); await now(M, /harbor/i); await heard(M, 'the harbor');
});
await step('someone who comes in late joins where the music is', async () => {
  await G.click('[data-music=old-tower-inn]'); await G.waitForTimeout(6000);
  await afresh(); await M.waitForSelector('[data-hear]'); await M.click('[data-hear]'); await heard(M, 'music after coming back');
  await until('close together', async () => { const at = p => p.evaluate(async () => (await import('/campaigns/js/sound.js')).musicTime()); const [a, b] = [await at(G), await at(M)]; return b > 4 && Math.abs(a - b) < 3; });
});
await step('it stops for players when the DM stops sharing, or leaves', async () => {
  await G.uncheck('[data-share]'); await until('button gone', async () => !await M.locator('#snd').isVisible()); await quiet(M, 'no longer shared'); assert.ok(await loud(G) > .001);
  await G.check('[data-share]'); await heard(M, 'shared again');
  await G.goto(BASE + '/campaigns/#/'); await G.waitForSelector('.ctile'); await quiet(M, 'the DM has left'); await quiet(G, 'outside the campaign'); assert.equal(await G.locator('#snd').isVisible(), false);
});
await step('on a phone the DM has the board at the table', async () => {
  const P = await open(gm, { width: 390, height: 844 }); await go(P, 'table'); await P.waitForSelector('.vtt-tabs [data-tab=sound]'); await P.click('.vtt-tabs [data-tab=sound]'); await P.waitForSelector('.vtt-side .snd'); await P.click('.vtt-side [data-fx=bell]'); await heard(P, 'a bell');
  assert.ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out'); await P.waitForTimeout(400); await P.screenshot({ path: `${SHOTS}/sound-phone.png` });
});
await browser.close();
assert.deepEqual(errors, []);
console.log('Soundboard: all good');
