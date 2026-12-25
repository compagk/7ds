// The sound itself: music, scene sounds and effects, for the DM and (when the DM shares it) the players.
// The board the DM presses is soundboard.js; what there is to play is soundlist.js.
//
// What is playing is one small object, the mix. Everything follows from it: applying a mix fades in
// what is new and fades out what is gone. Players get the DM's mix over a realtime channel of its own
// ('snd-<campaign>'), so nothing is stored on the server. Only names from soundlist.js are ever
// played, so a message can't make a browser load anything else.
//
// One window per person makes the sound. It holds a browser lock while it does; the DM's other windows
// (the GM screen beside the table) show the same buttons and pass each press on to it.
import { holds } from './fresh.js';
import { sb, S, on, isGM, tell, toast, fail } from './core.js';
import LIST from './soundlist.js';

export { LIST };
export const musicOf = id => LIST.music.find(m => m.id === id);
export const sceneOf = id => LIST.scenes.find(s => s.id === id);
export const effectOf = id => LIST.effects.find(e => e.id === id);
const FILE = name => new URL(`../sounds/${name}.mp3`, import.meta.url).href;
const clamp = (v, or = 1) => Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : or;

const LEVELS = '7ds-sound-levels', MINE = '7ds-sound-mine', NEXT = '7ds-sound-next';
const stored = (k, or) => { try { return { ...or, ...JSON.parse(localStorage.getItem(k)) }; } catch { return or; } };
const empty = () => ({ music: '', scenes: {} });

// mix = what plays; lv = the DM's levels (they are part of what players hear); own = this person's own
// volume on this device; share = players hear it too; next = carry on with the next piece of music.
export const snd = {
  mix: empty(), lv: stored(LEVELS, { music: .7, scenes: .8, fx: .9 }), own: stored(MINE, { vol: .8, mute: false }),
  share: false, next: localStorage.getItem(NEXT) !== '0', heard: false, blocked: false,
};
export const playing = () => !!(snd.mix.music || Object.keys(snd.mix.scenes).length);
holds.add(playing); // (a page that loads afresh is silent until the next click)

// What the page draws again when something changes.
const watchers = new Set();
export function watch(f) { watchers.add(f); return () => watchers.delete(f); }
const changed = () => { for (const f of [...watchers]) try { f(); } catch (e) { console.warn(e); } };

// ------------------------------------------------------------------ the player
let ctx = null, bus = null, decks = [], song = null, unlocked = false;
const loops = new Map(), files = new Map(), shots = new Set();
const FADE = 1.6;

function engine() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) throw new Error('This browser cannot play sound.');
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iPhone: also with the ring switch on silent
  ctx = new AC();
  const gain = to => { const g = ctx.createGain(); g.connect(to); return g; };
  const out = gain(ctx.destination); bus = { out, music: gain(out), scenes: gain(out), fx: gain(out) };
  // Two players for long music (one fades out while the other fades in). It is played from the file as it
  // arrives; short loops are read into memory instead, because only those can repeat without a gap.
  decks = [0, 1].map(() => { const el = new Audio(), g = gain(bus.music); el.preload = 'auto'; ctx.createMediaElementSource(el).connect(g); return { el, g, id: '' }; });
  ctx.onstatechange = () => { unlocked = ctx.state === 'running'; if (unlocked) snd.blocked = false; changed(); };
  levels();
  return ctx;
}
function ramp(g, to, sec = FADE) { const p = g.gain, t = ctx.currentTime; if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); } p.linearRampToValueAtTime(to, t + sec); }
// While the intro film (intro.js) plays with its sound, the board is silent on this device; it carries on after.
let film = false;
export function hush4film(on) { if (film === !!on) return; film = !!on; levels(); }
// Ears hear loudness roughly by the square of the slider.
function levels() {
  if (!ctx) return;
  const set = (g, v) => ramp(g, v * v, .12);
  set(bus.out, snd.own.mute || film ? 0 : snd.own.vol); set(bus.music, snd.lv.music); set(bus.scenes, snd.lv.scenes); set(bus.fx, snd.lv.fx);
}

// Browsers only allow sound after a press on the page. Called from one, this wakes the player up; the
// two music players each need to have been started by a press too (Safari).
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=';
let woken = false;
export function wake() {
  engine();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (woken) return; woken = true;
  for (const d of decks) if (!d.el.src) { d.el.src = SILENCE; d.el.play().catch(() => {}); }
}

const MAX_FILES = 70;
function bytes(name) { // decoded sound, kept while it is in use or recently used
  let p = files.get(name);
  if (!p) {
    p = fetch(FILE(name)).then(r => { if (!r.ok) throw new Error('This sound could not be loaded. Check your connection.'); return r.arrayBuffer(); }).then(b => engine().decodeAudioData(b));
    p.catch(() => files.delete(name));
  } else files.delete(name);
  files.set(name, p);
  // Loops are big once decoded: let go of the ones that stopped. Effects stay ready.
  let big = 0; for (const k of [...files.keys()].reverse()) if (k[0] !== 'e' && ++big > 5 && !loops.has(k)) files.delete(k);
  if (files.size > MAX_FILES) files.delete(files.keys().next().value);
  return p;
}

// A seamless loop. The file holds a little more than one period; see tools/sounds/build.py.
function startLoop(name, to, level, at = 0) {
  const g = ctx.createGain(), v = { g, level, dead: false, src: null }; g.gain.value = 0; g.connect(to); loops.set(name, v);
  v.ready = bytes(name).then(b => {
    if (v.dead) return;
    const len = LIST.len[name], s = v.src = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = .1; s.loopEnd = .1 + len; s.connect(g);
    s.start(0, .1 + (at % len)); v.t0 = ctx.currentTime - at % len; ramp(g, v.level * v.level);
  }).catch(e => { if (loops.get(name) === v) loops.delete(name); if (!v.dead) fail(e); });
}
function stopLoop(name, sec = FADE) {
  const v = loops.get(name); if (!v) return; loops.delete(name); v.dead = true; ramp(v.g, 0, sec);
  setTimeout(() => { try { v.src?.stop(); } catch { /* never started */ } v.g.disconnect(); }, sec * 1000 + 100);
}

function startMusic(id, at = 0) {
  const m = musicOf(id), name = 'm-' + id;
  if (m.loop) { startLoop(name, bus.music, 1, at); song = { id, name, at, since: Date.now() }; return; }
  const d = decks.find(x => !x.id) || decks[0]; clearTimeout(d.off); d.id = id; d.g.gain.cancelScheduledValues(0); d.g.gain.value = 0;
  song = { id, deck: d, since: Date.now() };
  const el = d.el; el.onended = () => { if (song?.deck === d) finished(); }; el.onerror = () => { if (song?.deck === d && el.src === FILE(name)) fail(new Error('This music could not be loaded. Check your connection.')); };
  el.src = FILE(name); el.loop = !ends(m);
  if (at > 1) el.addEventListener('loadedmetadata', () => { if (d.id === id && at < el.duration) el.currentTime = at; }, { once: true });
  el.play().then(() => { if (d.id === id) ramp(d.g, 1, at > 1 ? FADE : .4); }, e => { if (d.id === id && e.name === 'NotAllowedError') { snd.blocked = true; changed(); } });
}
function stopMusic(sec = FADE) {
  const s = song; song = null; if (!s) return;
  if (!s.deck) return stopLoop(s.name, sec);
  const d = s.deck; ramp(d.g, 0, sec); d.off = setTimeout(() => { d.el.pause(); d.id = ''; }, sec * 1000 + 50);
}
export const musicTime = () => !song ? 0 : song.deck ? song.deck.el.currentTime : loops.get(song.name)?.t0 ? (ctx.currentTime - loops.get(song.name).t0) % LIST.len[song.name] : 0;

// Makes the sound match snd.mix. at: how far into the music to start (someone who joins late).
function apply(at = 0) {
  if (!ctx && !playing()) return;
  engine();
  if (song?.id !== (snd.mix.music || undefined)) { stopMusic(); if (snd.mix.music) startMusic(snd.mix.music, at); }
  const want = snd.mix.scenes;
  for (const k of [...loops.keys()]) if (k.startsWith('a-') && !(k.slice(2) in want)) stopLoop(k);
  for (const [id, lv] of Object.entries(want)) {
    const v = loops.get('a-' + id);
    if (!v) startLoop('a-' + id, bus.scenes, lv);
    else if (v.level !== lv) { v.level = lv; if (v.src) ramp(v.g, lv * lv, .15); }
  }
  levels();
}

async function shoot(id, n) {
  const name = `e-${id}-${n}`; engine();
  const b = await bytes(name), s = ctx.createBufferSource(); s.buffer = b; s.connect(bus.fx); shots.add(s); s.onended = () => shots.delete(s); s.start();
}
function hush() { for (const s of shots) try { s.stop(); } catch { /* already over */ } shots.clear(); }
// Effects should sound the moment they are pressed, so they are fetched ahead, one after the other.
let ahead = false;
export async function prepare() {
  if (ahead) return; ahead = true;
  for (const e of LIST.effects) await fetch(FILE(`e-${e.id}-1`)).then(r => r.arrayBuffer()).catch(() => {});
}

// ------------------------------------------------------------------ the DM's side
// Only the holder's timer runs. A loop has no end, so it counts as finished after a while.
const TURN = 150e3;
const ends = m => snd.next || once(m); // else a piece starts over
let timer = 0, beat = 0;
const once = m => m.once || m.mood === 'endings'; // the theme song, a victory or a lament is played once, then it is quiet
const again = () => { if (song?.deck) song.deck.el.loop = !ends(musicOf(song.id)); };
function finished() {
  if (!hold.on || !dm) return; // (players wait for what the DM's browser says)
  const m = musicOf(snd.mix.music); if (!m) return;
  const list = LIST.music.filter(x => x.mood === m.mood && !x.once), next = !once(m) && snd.next ? list[(list.indexOf(m) + 1) % list.length].id : '';
  if (next || once(m)) { snd.mix.music = next; settle(); }
}
function tick() {
  if (!hold.on) return;
  const m = musicOf(snd.mix.music);
  if (m?.loop && snd.next && song && Date.now() - song.since > TURN) finished();
  if (snd.share && playing() && ++beat % 10 === 0) share(); // still here (players stop when this goes quiet)
}

// The lock says which of this person's windows makes the sound. It goes when that window closes.
const hold = { on: false, free: null, name: () => `7ds-sound-${S.camp?.id}-${S.user?.id}` };
function take() {
  if (hold.on) return Promise.resolve(true);
  if (!navigator.locks) { hold.on = true; return Promise.resolve(true); }
  return new Promise(res => navigator.locks.request(hold.name(), { ifAvailable: true }, l => {
    if (!l) { res(false); return; }
    hold.on = true; res(true); return new Promise(free => { hold.free = free; });
  }).catch(() => { hold.on = true; res(true); }));
}
function release() { hold.on = false; hold.free?.(); hold.free = null; }

const state = () => ({ mix: snd.mix, lv: snd.lv, own: snd.own, share: snd.share, next: snd.next });
// After a change in the window that makes the sound: play it, tell the other windows and the players.
function settle() { apply(); tell('sound', state()); share(); changed(); }

// Every press on the board comes here as [what, value]. It works in whichever window it is pressed.
export async function press(what, value) {
  try {
    wake(); // (within the press, or the browser won't allow it)
    if (await take()) await act(what, value); else tell('sound!', [what, value]);
  } catch (e) { fail(e); }
}
async function act(what, v) {
  if (!timer) timer = setInterval(tick, 2000);
  if (what === 'fx') { const e = effectOf(v?.id); if (!e) return; const n = v.n >= 1 && v.n <= e.n ? v.n : 1 + Math.floor(Math.random() * e.n); if (snd.share) send('fx', { id: e.id, n }); return shoot(e.id, n); }
  if (what === 'music') snd.mix.music = snd.mix.music === v || !musicOf(v) ? '' : v;
  if (what === 'scene' && sceneOf(v)) {
    if (v in snd.mix.scenes) delete snd.mix.scenes[v];
    else if (Object.keys(snd.mix.scenes).length >= MOST) throw new Error(`Up to ${MOST} scene sounds play at once. Turn one off first.`);
    else snd.mix.scenes[v] = .8;
  }
  if (what === 'level' && v.id in snd.mix.scenes) snd.mix.scenes[v.id] = clamp(v.v);
  if (what === 'mix') snd.mix = clean(v);
  if (what === 'stop') { snd.mix = empty(); hush(); if (snd.share) send('hush', {}); }
  if (what === 'lv') { Object.assign(snd.lv, v); localStorage.setItem(LEVELS, JSON.stringify(snd.lv)); }
  if (what === 'own') mine(v);
  if (what === 'next') { snd.next = !!v; localStorage.setItem(NEXT, v ? '1' : '0'); again(); }
  if (what === 'share') { snd.share = !!v; if (!v) send('mix', { ...empty(), over: true }); else await joined; }
  settle();
}
function mine(v) { Object.assign(snd.own, v); localStorage.setItem(MINE, JSON.stringify(snd.own)); levels(); }
// This person's own volume on this device (players, and the DM's speakers).
export function setOwn(v) { if (isGM()) return press('own', v); if (v.vol !== undefined || v.mute === false) wake(); mine(v); changed(); }

const MOST = 8;
// A mix from elsewhere (a saved one, a message): only known names, sensible levels.
export function clean(m) {
  const scenes = {}; for (const [k, v] of Object.entries(m?.scenes || {})) if (sceneOf(k) && Object.keys(scenes).length < MOST) scenes[k] = clamp(v, .8);
  return { music: musicOf(m?.music) ? m.music : '', scenes };
}

// ------------------------------------------------------------------ between the DM and the players
let ch = null, chFor = '', dm = false, joined = Promise.resolve(), last = 0, watchdog = 0, lateT = 0;
const send = (event, payload) => { if (ch?.live) ch.send({ type: 'broadcast', event, payload }); };
function share() {
  if (!snd.share || !hold.on) return;
  clearTimeout(lateT); lateT = setTimeout(() => send('mix', { ...snd.mix, lv: snd.lv, next: snd.next, at: Math.round(musicTime() * 10) / 10 }), 80); // (a slider sends many)
}

const QUIET = 70e3; // the DM's browser sends a sign of life every 20 seconds
let from = 0, told = false; // how far into the music the DM was at that moment; whether this player was told about it
function fromDM(p) {
  last = Date.now(); from = Math.max(0, +p?.at || 0);
  snd.mix = clean(p); snd.heard = !p?.over; snd.next = p?.next !== false;
  for (const k of ['music', 'scenes', 'fx']) if (p?.lv?.[k] !== undefined) snd.lv[k] = clamp(p.lv[k]);
  if (snd.heard && !ready()) ask().catch(console.warn);
  if (ready() || !playing()) { apply(from); again(); }
  if (!snd.heard) snd.blocked = told = false;
  changed();
}
// Players: one of their windows plays, and only once the browser allows it.
const ready = () => hold.on && ctx?.state === 'running';
const join = () => { snd.blocked = false; apply(from + (Date.now() - last) / 1000); again(); changed(); };
async function ask() {
  if (!await take()) return; // another window of theirs plays it
  engine(); if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 400))]).catch(() => {});
  if (!snd.heard) return;
  if (ctx.state === 'running') return join();
  snd.blocked = true; changed();
  if (!told) { told = true; toast('🔊 Your DM is sharing music and sounds. <button type="button" class="small" data-hear>Turn on the sound</button>', { ms: 15000 }); }
}
async function allowed() { // a press anywhere on the page
  if (dm || !snd.blocked || !snd.heard || !hold.on) return;
  wake(); await ctx.resume().catch(() => {}); if (ctx.state === 'running' && snd.blocked) join();
}

// Called each time a campaign page opens (its listeners were just reset).
export function hookSound() {
  const cid = S.camp.id;
  if (isGM()) {
    on('win:sound', s => { if (hold.on) return; Object.assign(snd, { ...s, mix: s.mix, share: s.share }); changed(); });
    on('win:sound!', ([what, v]) => { if (hold.on) act(what, v).catch(fail); });
    on('win:sound?', () => { if (hold.on) tell('sound', state()); });
    if (!hold.on) tell('sound?', 1);
  }
  if (chFor === cid) return;
  leaveSound(); chFor = cid;
  document.addEventListener('pointerup', allowed, true); document.addEventListener('keyup', allowed, true);
  const gm = dm = isGM(); let done; joined = new Promise(r => { done = r; setTimeout(r, 4000); });
  const c = ch = sb.channel('snd-' + cid, { config: { broadcast: { self: false } } });
  if (gm) c.on('broadcast', { event: 'hello' }, () => { if (hold.on) share(); });
  else c.on('broadcast', { event: 'mix' }, ({ payload }) => fromDM(payload))
    .on('broadcast', { event: 'fx' }, ({ payload }) => { const e = effectOf(payload?.id); if (e && ready()) { last = Date.now(); shoot(e.id, payload.n >= 1 && payload.n <= e.n ? Math.floor(payload.n) : 1).catch(console.warn); } })
    .on('broadcast', { event: 'hush' }, hush);
  c.subscribe(s => { c.live = s === 'SUBSCRIBED'; if (!c.live) return; done(); if (gm) share(); else c.send({ type: 'broadcast', event: 'hello', payload: {} }); });
  if (!gm) watchdog = setInterval(() => { if (playing() && Date.now() - last > QUIET) fromDM({ over: true }); }, 5000);
}
// Leaving the campaign (or signing out): quiet, and the players are told.
export function leaveSound() {
  if (!chFor) return; chFor = '';
  if (dm && hold.on) { if (snd.share) send('mix', { ...empty(), over: true }); tell('sound', { ...state(), mix: empty(), share: false }); }
  const c = ch; ch = null; if (c) setTimeout(() => sb.removeChannel(c), 300);
  clearInterval(watchdog); clearInterval(timer); timer = 0; clearTimeout(lateT);
  document.removeEventListener('pointerup', allowed, true); document.removeEventListener('keyup', allowed, true);
  snd.mix = empty(); snd.share = snd.heard = snd.blocked = told = false; apply(); hush(); release(); changed();
}
addEventListener('pagehide', () => { if (!hold.on || !dm) return; if (snd.share) send('mix', { ...empty(), over: true }); tell('sound', { ...state(), mix: empty(), share: false }); });
document.addEventListener('click', e => { if (e.target.closest?.('[data-hear]')) { e.target.closest('.toast')?.remove(); allowed(); } });
