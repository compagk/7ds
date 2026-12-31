// Browser check of a lost connection in the middle of a fight: what was missed (chat, a private message, a
// card, the turn, rolls, erased and changed messages) shows up without loading the page again. Each browser
// talks to the local stack through its own small relay, which can be cut. Needs the stack and web server.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node drop-e2e.mjs
import { createRequire } from 'node:module';
import net from 'node:net';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', URL0 = process.env.SB_URL || 'http://127.0.0.1:54321', KEY = process.env.SB_KEY, PASS = 'correct-horse-9';
const run = Date.now().toString(36), errors = [], pages = [], ok = r => { if (r.error) throw r.error; return r.data; }, wait = ms => new Promise(r => setTimeout(r, ms));
const step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${process.env.SHOTS || '/tmp/shots'}/drop-fail-${i}.png` }).catch(() => {}); console.error(e); process.exit(1); } };
const relay = async () => {
  const socks = new Set(), to = new URL(URL0), r = { up: true, cut() { r.up = false; socks.forEach(s => s.destroy()); }, back() { r.up = true; } };
  const s = net.createServer(c => { if (!r.up) return c.destroy(); const u = net.connect(+to.port, to.hostname); socks.add(c); c.on('close', () => { socks.delete(c); u.destroy(); }); u.on('close', () => c.destroy()); c.on('error', () => {}); u.on('error', () => {}); c.pipe(u); u.pipe(c); });
  await new Promise(d => s.listen(0, '127.0.0.1', d)); r.url = 'http://127.0.0.1:' + s.address().port; return r;
};
const account = async name => { const sb = createClient(URL0, KEY, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-drop-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id, name }; };

const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Drop test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true, require_approval: false } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
ok(await mara.sb.from('characters').insert({ id: 'd' + run, owner: mara.id, name: 'Mara', data: { name: 'Mara', level: 3 } })); ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: 'd' + run }));
const board = ok(await gm.sb.from('vtt_boards').insert({ name: 'Harbor', campaign_id: cid, map_path: 'site:grounds/43.jpg', grid: 20, fog: false, reveals: [] }).select().single());
ok(await gm.sb.from('vtt_state').upsert({ campaign_id: cid, board_id: board.id }));
const enc = ok(await gm.sb.from('encounters').insert({ campaign_id: cid, name: 'Dock fight', status: 'prepared' }).select().single());
const fighter = (name, initiative, more = {}) => ({ encounter_id: enc.id, campaign_id: cid, name, kind: 'monster', init_bonus: 0, hp: 10, hp_max: 10, ac: 12, initiative, hidden: false, ...more });
ok(await gm.sb.from('combatants').insert([fighter('Mara', 15, { kind: 'pc', member_user: mara.id }), fighter('Thug', 12)]));
const general = ok(await gm.sb.from('channels').select('*').eq('campaign_id', cid).eq('key', 'general').single());
const post = async body => ok(await gm.sb.from('messages').insert({ campaign_id: cid, channel_id: general.id, body }).select().single());

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(who) {
  const line = await relay(), c = await browser.newContext({ viewport: { width: 1360, height: 860 } }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, { url: line.url, key: KEY });
  const p = await c.newPage(); pages.push(p); p.line = line; p.on('pageerror', e => errors.push(`[${who.name}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
}
const go = (p, x) => p.goto(`${BASE}/campaigns/#/c/${cid}/${x}`);
const M = await open(mara), G = await open(gm);
const chat = t => M.waitForSelector(`#cdock .msg:has-text("${t}")`, { timeout: 45000 }), turn = (p, t) => p.waitForFunction(x => document.querySelector('#vturn')?.textContent.includes(x), t, { timeout: 45000 });
let first, second;

await step('a fight is on, with the chat open beside it', async () => {
  first = await post('first words'); second = await post('second words');
  await go(G, 'encounters/' + enc.id); await G.click('#start'); await wait(500);
  await go(M, 'table'); await turn(M, 'Your turn!'); await M.click('#cdockbtn'); await M.click(`[data-dock="open:ch:${general.id}"]`); await chat('second words'); await wait(3500);
});
await step('nothing arrives while the line is cut', async () => {
  M.line.cut(); G.line.cut(); await wait(1500);
  await post('while away'); ok(await gm.sb.from('messages').delete().eq('id', first.id)); ok(await gm.sb.from('messages').update({ pinned: true }).eq('id', second.id));
  ok(await gm.sb.rpc('hand_card', { p_campaign: cid, p_users: [mara.id], p_kind: 'gear', p_name: 'Brass key', p_card: { name: 'Brass key' }, p_add: true }));
  const e = ok(await gm.sb.from('encounters').select('turn').eq('id', enc.id).single()); ok(await gm.sb.from('encounters').update({ turn: e.turn + 1 }).eq('id', enc.id));
  await wait(1500); assert.equal(await M.locator('#cdock .msg:has-text("while away")').count(), 0); assert.match(await M.textContent('#vturn'), /Your turn!/);
});
await step('back again: the turn, the chat and the card catch up by themselves', async () => {
  M.line.back(); G.line.back(); await turn(M, "Thug's turn"); await chat('while away'); await M.waitForSelector('#handdlg[open]:has-text("Brass key")', { timeout: 5000 });
  assert.equal(await M.locator('#cdock .msg:has-text("first words")').count(), 0); assert.ok(await M.locator('#cdock .msg:has-text("second words") .pin').count());
  assert.equal(await M.locator('#cdock .msg:has-text("while away")').count(), 1); await M.click('#hdlater');
});
await step("the DM's own fight page follows too", async () => { await G.waitForFunction(() => document.querySelector('li.cur')?.textContent.includes('Thug') || document.querySelector('.cur')?.querySelector('input,b')?.closest('li')?.innerHTML.includes('Thug'), null, { timeout: 45000 }); });
await step('live news goes on, once each', async () => { await post('after all'); await chat('after all'); await wait(500); assert.equal(await M.locator('#cdock .msg:has-text("after all")').count(), 1); assert.equal(await M.locator('#cdock .msg:has-text("while away")').count(), 1); });
await step('what is read is not counted as new', async () => { await wait(2500); assert.equal(await M.locator('#cdock .cdock-n:not([hidden])').count(), 0); });
await step('a player on the Handouts page fetches it once per handout, not twice as often each time', async () => {
  await go(M, 'handouts'); await M.waitForSelector('.pagehead'); await wait(1500);
  let n = 0; M.on('request', r => { if (/\/rest\/v1\/handouts\?/.test(r.url()) && r.method() === 'GET') n++; });
  for (let i = 0; i < 5; i++) { ok(await gm.sb.from('handouts').insert({ campaign_id: cid, title: 'Note ' + i, body: 'x', audience: 'party' })); await wait(700); }
  await M.waitForSelector('text=Note 4'); assert.ok(n <= 12, n + ' fetches');
});
await step('six windows, all moving, send nothing; all drawing without a break, they stay well under the live service limit of 100 messages a second', async () => {
  const six = [M, G]; for (const p of [M, G, M, G]) six.push(await p.context().newPage());
  let n = 0; const lap = async ms => { n = 0; const t0 = Date.now(); let i = 0; while (Date.now() - t0 < ms) { i++; await Promise.all(six.map((p, k) => p.mouse.move(boxes[k].x + 80 + (i * 9) % 300, boxes[k].y + 90 + (i * 5) % 150))); await wait(40); } return n / ((Date.now() - t0) / 1000); };
  for (const p of six) { p.on('websocket', w => { for (const e of ['framesent', 'framereceived']) w.on(e, f => { if (/cursor|draw/.test(String(f.payload))) n++; }); }); await p.goto('about:blank'); await go(p, 'table'); }
  for (const p of six) await p.waitForSelector('#vin'); await wait(4000);
  const boxes = await Promise.all(six.map(p => p.locator('#vin').boundingBox()));
  assert.equal(await lap(3000), 0); n = 0; const t0 = Date.now();
  await Promise.all(six.map(async (p, k) => { await p.click('[data-tool=draw]'); for (let j = 0; Date.now() - t0 < 8000; j++) { const y = boxes[k].y + 90 + (j * 13) % 200; await p.mouse.move(boxes[k].x + 100, y); await p.mouse.down(); await p.mouse.move(boxes[k].x + 300, y + 30, { steps: 6 }); await p.mouse.up(); } }));
  const rate = n / ((Date.now() - t0) / 1000); process.stdout.write(`(${rate.toFixed(0)} a second) `); assert.ok(rate > 10 && rate < 60, rate + ' a second');
});
assert.deepEqual(errors, []); await browser.close(); console.log('all ok'); process.exit(0);
