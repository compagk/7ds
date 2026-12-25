// Films at the table: the intro that opens a session (campaigns/film/), and the cutscenes of the guided
// run (campaigns/film/c/). The DM starts one and it plays on every screen that has the table open, in step
// with the DM's.
//
// They travel over the table's own realtime channel as 'film' messages: ready (load it now), play (again
// every few seconds, so someone who opens the table halfway joins in), stop. A message can only name a
// film in those two folders, so it can't make a browser load anything else.
//
// A cutscene shows moments of the story, and this site's files are public. So each one is stored locked
// (AES-GCM, the first 12 bytes are the nonce) under a name that says nothing. Its key is in the step it
// belongs to, which only DMs can read (step.film, see guided.js: { f: file, k: key, n: name, d: what it
// shows, s: seconds }); players get the key with the message that plays it.
// How the intro is made: tools/intro/film.py and tools/sounds/theme/compose.py. Cutscenes: tools/cutscenes.
import { sb, S, q, $, $$, esc, dialog, closeDialog, toast, fail, isGM } from './core.js';
import { snd, hush4film } from './sound.js';

const SRC = big => new URL(`../film/intro-${big ? 1080 : 720}.mp4`, import.meta.url).href;
const SHARE = '7ds-film-sound', BEAT = 4000;
const size = () => !navigator.connection?.saveData && Math.max(innerWidth, innerHeight) * devicePixelRatio > 1400;
let send = null, now = null, spare = null, skipped = ''; // now = the film on screen, spare = one loading ahead
const good = c => c && /^[0-9a-f]{12}$/.test(c.f) && /^[\w-]{22}$/.test(c.k) ? { f: c.f, k: c.k } : null;
export const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// The table tells how to reach the others when it opens, and calls filmOff when it closes.
export function filmOn(say) { send = say; }
export function filmOff() { if (now?.all) send?.({ do: 'stop', id: now.id }); close(); send = null; drop(spare); spare = null; }

// Fetches a locked cutscene and opens it: the address of a film the browser can play.
async function unlock({ f, k }) {
  const r = await fetch(new URL(`../film/c/${f}.bin`, import.meta.url)); if (!r.ok) throw new Error('film ' + r.status);
  const all = new Uint8Array(await r.arrayBuffer()), raw = Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return URL.createObjectURL(new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12))], { type: 'video/mp4' }));
}
// Loads the intro, or the cutscene c. v.has = when it can start to play.
function load(c = null) {
  const what = c?.f || 'intro'; if (spare?.what === what) return spare;
  drop(spare);
  const v = spare = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.what = what;
  if (c) {
    v.has = unlock(c).then(u => { v.blob = u; if (v.gone) drop(v); else { v.src = u; v.load(); } });
    v.has.catch(() => { if (spare === v) spare = null; }); // the next try loads it again
  } else { v.src = SRC(size()); v.load(); v.has = Promise.resolve(); }
  return v;
}
function drop(v) { if (!v) return; v.gone = true; v.removeAttribute('src'); v.load(); if (v.blob) { URL.revokeObjectURL(v.blob); v.blob = ''; } }

// ---------------------------------------------------------------- what the DM sees
const share = () => `<label class="check"><input type="checkbox" id="filmsnd" ${localStorage.getItem(SHARE) === '0' ? '' : 'checked'}> <span><b>Players hear it too</b><br><small class="note">On their own devices. Turn it off when you all sit at one table, or it will echo.</small></span></label>`;
function wire(d, c, played) {
  $('#filmx', d).onclick = () => closeDialog();
  $('#filmme', d).onclick = () => { closeDialog(); show({ c, sound: true }); };
  const all = $('#filmall', d);
  if (all) all.onclick = () => { const sound = $('#filmsnd', d).checked; localStorage.setItem(SHARE, sound ? '1' : '0'); closeDialog(); show({ c, all: true, sound: true, theirs: sound, id: Math.random().toString(36).slice(2) }); played?.(); };
}
// 🎬 at the table.
export function filmDialog() {
  load(); send?.({ do: 'ready' });
  const d = dialog(`<h2>🎬 Intro film</h2><p>The opening of The Dawning Sea with its theme song, 1 minute 43 seconds. It has fast cuts and some flashes of light, so ask first if anyone at the table is sensitive to those.</p>
    ${share()}
    <div class="row end"><button type="button" id="filmx">Not now</button><button type="button" id="filmme">Only for me</button><button type="button" class="primary" id="filmall" autofocus>▶ Play for everyone</button></div>
    <details class="x" id="filmcuts"><summary>Cutscenes of the adventure</summary><div class="film-list"><p class="note">Loading…</p></div></details>`);
  wire(d, null);
  $('#filmcuts', d).addEventListener('toggle', e => { if (e.target.open) cutList($('.film-list', d)).catch(fail); });
}
// Every cutscene of the campaign's adventure in the order of its scenes, for one out of turn.
async function cutList(el) {
  if (el.dataset.done) return; el.dataset.done = 1;
  const { loadTree, scenesInOrder } = await import('./adventure.js');
  const [rows] = await Promise.all([q(sb.from('adventure_nodes').select('id,run:content->run').eq('campaign_id', S.camp.id).eq('kind', 'scene')), loadTree()]);
  const run = new Map(rows.map(r => [r.id, r.run])), all = scenesInOrder().flatMap(n => (run.get(n.id)?.steps || []).filter(s => good(s.film)).map(s => ({ scene: n.title, film: s.film })));
  el.innerHTML = all.length ? all.map((x, i) => `<button type="button" class="small" data-cut="${i}"><span>${esc(x.film.n)}<small>${esc(x.scene)}</small></span><span>${clock(x.film.s)}</span></button>`).join('') : '<p class="note">This campaign’s adventure has no cutscenes.</p>';
  $$('[data-cut]', el).forEach(b => { b.onclick = () => cutDialog(all[+b.dataset.cut].film); });
}
// One cutscene. played = told when it is shown to everyone; elsewhere = what to do when the DM wants to
// show it but isn't at the table.
export function cutDialog(film, { played = null, elsewhere = null } = {}) {
  const c = good(film); if (!c) return;
  load(c);
  const d = dialog(`<h2>🎬 ${esc(film.n)}</h2><p>${film.d ? esc(film.d) + ' ' : ''}<span class="note">${film.s ? clock(film.s) : ''}</span></p>
    ${send ? share() : '<p class="note">Players see it when they have the tabletop open.</p>'}
    <div class="row end"><button type="button" id="filmx">Not now</button><button type="button" id="filmme">Only for me</button>${send ? '<button type="button" class="primary" id="filmall" autofocus>▶ Play for everyone</button>' : elsewhere ? '<button type="button" class="primary" id="filmgo">Show it at the table</button>' : ''}</div>`);
  wire(d, c, played);
  const go = $('#filmgo', d); if (go) go.onclick = () => { closeDialog(); elsewhere(); };
}

// ---------------------------------------------------------------- playing
// A message from the DM's browser.
export function filmIn(p) {
  if (isGM() || !p) return;
  const c = p.c == null ? null : good(p.c); if (p.c != null && !c) return;
  if (p.do === 'ready') { load(c); return; }
  if (p.do === 'stop') { if (now?.id === p.id) close(); return; }
  const at = +p.at; if (p.do !== 'play' || typeof p.id !== 'string' || !(at >= 0 && at < 600) || skipped === p.id) return;
  if (now?.id === p.id) { const v = now.v; if (!v.paused && Math.abs(v.currentTime - at) > 1.5) v.currentTime = at; return; }
  show({ c, id: p.id, sound: !!p.sound, at });
}

function show({ c = null, id = '', all = false, theirs = false, sound = true, at = 0 }) {
  close();
  if (all) send?.({ do: 'ready', c });
  const v = load(c), gm = isGM(), d = document.createElement('dialog'); spare = null;
  d.id = 'film'; d.setAttribute('aria-label', c ? 'Cutscene' : 'Intro film');
  d.innerHTML = `<div class="film-b"><button type="button" data-loud></button><button type="button" data-x>${all ? '⏹ Stop for everyone' : gm ? '✕ Close' : 'Skip ✕'}</button></div>`;
  d.prepend(v); document.body.append(d); d.showModal(); document.body.classList.add('filming');
  const me = now = { id, all, v, d, beat: 0 }, loud = $('[data-loud]', d);
  const paint = () => { loud.textContent = v.muted ? '🔇 Turn on the sound' : '🔊'; loud.setAttribute('aria-label', v.muted ? 'Turn on the sound' : 'Turn off the sound'); loud.classList.toggle('primary', v.muted && sound); hush4film(!v.muted); };
  v.volume = Math.max(.05, snd.own.vol ** 2); v.muted = !sound || snd.own.mute;
  loud.onclick = () => { v.muted = !v.muted; paint(); };
  const leave = () => { if (all) send?.({ do: 'stop', id }); else skipped = id; close(); };
  $('[data-x]', d).onclick = leave; d.addEventListener('cancel', e => { e.preventDefault(); leave(); });
  // The buttons fade while nobody moves the mouse.
  let idle; const awake = () => { d.classList.remove('still'); clearTimeout(idle); idle = setTimeout(() => d.classList.add('still'), 2500); }; d.onpointermove = d.onpointerdown = d.onkeydown = awake; awake();
  // Join where the DM is. Loading takes a moment, so count that in.
  const t0 = Date.now(), seek = () => { const to = at + (Date.now() - t0) / 1000; if (at > 0 && to > 1 && to < v.duration - 1) v.currentTime = to; };
  if (v.readyState >= 1) seek(); else v.addEventListener('loadedmetadata', seek, { once: true });
  const broken = () => { if (now !== me) return; if (all) send?.({ do: 'stop', id }); close(); fail(new Error('The film could not be loaded. Check your connection.')); };
  v.onended = () => { if (now === me) { skipped = id; close(); } };
  v.onerror = () => { if (v.src) broken(); };
  // Browsers may refuse sound until the page was pressed once: then it plays silently, with a button for the sound.
  const go = () => {
    if (now !== me) return;
    me.on = true; d.classList.remove('wait');
    v.play().catch(e => { if (now !== me || e.name !== 'NotAllowedError') return; v.muted = true; paint(); return v.play(); }).catch(() => { if (now === me) toast('Press the film to start it.'); });
  };
  v.onclick = () => { if (v.paused && me.on) v.play().catch(() => {}); };
  if (all) { const say = () => { if (me.on) send?.({ do: 'play', c, id, at: Math.round(v.currentTime * 10) / 10, sound: theirs }); }; me.beat = setInterval(say, BEAT); v.addEventListener('playing', say); }
  paint();
  // A cutscene is loaded whole before it starts. For everyone, the players' screens get a moment to fetch it too.
  if (c) { d.classList.add('wait'); Promise.all([v.has, all && new Promise(r => setTimeout(r, 1500))]).then(go, broken); } else go();
}

function close() {
  const me = now; if (!me) return; now = null; clearInterval(me.beat);
  me.v.onended = me.v.onerror = null; me.v.pause(); drop(me.v);
  me.d.close(); me.d.remove(); document.body.classList.remove('filming'); hush4film(false);
}
