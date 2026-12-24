// The intro film (campaigns/film/) that opens a session. The DM starts it from the table's 🎬 button and
// it plays on every screen that has the table open, in step with the DM's.
//
// It travels over the table's own realtime channel as 'film' messages: ready (load it now), play (again
// every few seconds, so someone who opens the table halfway joins in), stop. The film itself is always
// the one below, so a message can't make a browser load anything else.
// How it is made: tools/intro/film.py and tools/sounds/theme/compose.py.
import { $, dialog, closeDialog, toast, fail, isGM } from './core.js';
import { snd, hush4film } from './sound.js';

const SRC = big => new URL(`../film/intro-${big ? 1080 : 720}.mp4`, import.meta.url).href;
const LONG = 103, SHARE = '7ds-film-sound', BEAT = 4000;
const size = () => !navigator.connection?.saveData && Math.max(innerWidth, innerHeight) * devicePixelRatio > 1400;
let send = null, now = null, spare = null, skipped = ''; // now = the film on screen, spare = one loading ahead

// The table tells how to reach the others when it opens, and calls filmOff when it closes.
export function filmOn(say) { send = say; }
export function filmOff() { if (now?.all) send?.({ do: 'stop', id: now.id }); close(); send = null; spare = null; }

function load() {
  if (spare) return spare;
  const v = spare = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = SRC(size()); v.load();
  return v;
}

// What the DM sees when pressing 🎬.
export function filmDialog() {
  load(); send?.({ do: 'ready' });
  const d = dialog(`<h2>🎬 Intro film</h2><p>The opening of The Dawning Sea with its theme song, 1 minute 43 seconds. It has fast cuts and some flashes of light, so ask first if anyone at the table is sensitive to those.</p>
    <label class="check"><input type="checkbox" id="filmsnd" ${localStorage.getItem(SHARE) === '0' ? '' : 'checked'}> <span><b>Players hear it too</b><br><small class="note">On their own devices. Turn it off when you all sit at one table, or it will echo.</small></span></label>
    <div class="row end"><button type="button" id="filmx">Not now</button><button type="button" id="filmme">Only for me</button><button type="button" class="primary" id="filmall" autofocus>▶ Play for everyone</button></div>`);
  $('#filmx', d).onclick = () => closeDialog();
  $('#filmme', d).onclick = () => { closeDialog(); show({ sound: true }); };
  $('#filmall', d).onclick = () => { const sound = $('#filmsnd', d).checked; localStorage.setItem(SHARE, sound ? '1' : '0'); closeDialog(); show({ all: true, sound: true, theirs: sound, id: Math.random().toString(36).slice(2) }); };
}

// A message from the DM's browser.
export function filmIn(p) {
  if (isGM() || !p) return;
  if (p.do === 'ready') { load(); return; }
  if (p.do === 'stop') { if (now?.id === p.id) close(); return; }
  const at = +p.at; if (p.do !== 'play' || typeof p.id !== 'string' || !(at >= 0 && at < LONG - 2) || skipped === p.id) return;
  if (now?.id === p.id) { const v = now.v; if (!v.paused && Math.abs(v.currentTime - at) > 1.5) v.currentTime = at; return; }
  show({ id: p.id, sound: !!p.sound, at });
}

function show({ id = '', all = false, theirs = false, sound = true, at = 0 }) {
  close();
  const v = load(), gm = isGM(), d = document.createElement('dialog'); spare = null;
  d.id = 'film'; d.setAttribute('aria-label', 'Intro film');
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
  const t0 = Date.now(), seek = () => { const to = at + (Date.now() - t0) / 1000; if (at > 0 && to > 1 && to < LONG - 1) v.currentTime = to; };
  if (v.readyState >= 1) seek(); else v.addEventListener('loadedmetadata', seek, { once: true });
  v.onended = () => { if (now === me) { skipped = id; close(); } };
  v.onerror = () => { if (now === me) { if (all) send?.({ do: 'stop', id }); close(); fail(new Error('The intro film could not be loaded. Check your connection.')); } };
  // Browsers may refuse sound until the page was pressed once: then it plays silently, with a button for the sound.
  v.play().catch(e => { if (now !== me || e.name !== 'NotAllowedError') return; v.muted = true; paint(); return v.play(); }).catch(() => { if (now === me) toast('Press the film to start it.'); });
  v.onclick = () => { if (v.paused) v.play().catch(() => {}); };
  if (all) { const say = () => send?.({ do: 'play', id, at: Math.round(v.currentTime * 10) / 10, sound: theirs }); say(); me.beat = setInterval(say, BEAT); v.addEventListener('playing', say); }
  paint();
}

function close() {
  const me = now; if (!me) return; now = null; clearInterval(me.beat);
  me.v.onended = me.v.onerror = null; me.v.pause(); me.v.removeAttribute('src'); me.v.load();
  me.d.close(); me.d.remove(); document.body.classList.remove('filming'); hush4film(false);
}
