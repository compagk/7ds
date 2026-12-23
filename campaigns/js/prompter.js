// The teleprompter card of the GM screen: large text that scrolls by itself at a reading pace.
// It shows the read-aloud text of the scene being played or of any page of the Adventure Book, what
// the DM types into it, or a script the DM keeps (an ordinary GM note). It stops at the end of each passage, so the players can act before the next.
import { sb, S, $, $$, esc, q, fail, act, dialog, closeDialog, confirmBox, fmt } from './core.js';
import { spokenScenes, spokenPages, spokenPage } from './adventure.js';

const KEEP = '7ds-prompter'; // pace and text sizes, per browser: they depend on the monitor and the reader
const PACE = { min: 60, max: 260, step: 10 }; // words a minute
const SIZES = [18, 22, 26, 32, 38, 46, 56, 68, 82, 98, 120];
const LINE = 0.24; // how far down the reading line is
const TYPED = 8000; // longest typed text; it is saved with the layout of the screen
const START = { wpm: 130, size: 26, full: 68 };

// A line of dashes in a script is a place to stop.
export const passagesOf = text => String(text || '').split(/^\s*-{3,}\s*$/m).map(t => t.trim()).filter(Boolean);
const wordsIn = t => t.split(/\s+/).filter(Boolean).length;

function settings() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEEP)) || {}; } catch { /* start over */ }
  const o = { ...START };
  if (s.wpm >= PACE.min && s.wpm <= PACE.max) o.wpm = s.wpm;
  for (const k of ['size', 'full']) if (SIZES.includes(s[k])) o[k] = s[k];
  return o;
}

// What is shown is kept on the card as src: '' (the scene being played), 'text' (typed here, kept on
// the card as text), 'scene:<id>', 'book:<page of the Adventure Book>' or 'note:<id>'.
export async function prompterCard(el, ctx) {
  const set = settings();
  let src = ctx.card.src || '', scenes = [], here = null, notes = [], pages = [], seq = 0;
  let raw = '', typing = false, saving = 0; // raw: the text being typed, or the open note
  let list = [], tops = [0], pos = 0, shown = 0, playing = false, last = 0;
  el.innerHTML = `<div class="tp"><div class="tp-top"><select aria-label="What the teleprompter shows"></select><button type="button" class="small" data-type></button><button type="button" class="small" data-keep title="Keep this text under a name, so you can pick it again later" hidden>💾 Keep</button></div>
    <div class="tp-view"><div class="tp-stage" tabindex="0" aria-label="Teleprompter text"><div class="tp-text"></div></div><textarea class="tp-type" aria-label="What you want to say" placeholder="Type or paste what you want to say, then press Play.&#10;&#10;A line with only --- is a place to stop." hidden></textarea><i class="tp-line" aria-hidden="true"></i></div>
    <div class="tp-bar"><button type="button" class="small" data-go="-1" aria-label="Back to the start of the passage" title="Back (←)">⏮</button><button type="button" class="small primary" data-play></button><button type="button" class="small" data-go="1" aria-label="Next passage" title="Next passage (→)">⏭</button><span class="tp-at note"></span><span class="spacer"></span>
      <span class="tp-set"><button type="button" class="small" data-pace="-1" aria-label="Slower" title="Slower (↓)">−</button><span class="tp-wpm" title="Words a minute"></span><button type="button" class="small" data-pace="1" aria-label="Faster" title="Faster (↑)">+</button></span>
      <span class="tp-set"><button type="button" class="small" data-size="-1" aria-label="Smaller teleprompter text" title="Smaller text">A−</button><button type="button" class="small" data-size="1" aria-label="Larger teleprompter text" title="Larger text">A+</button></span>
      <button type="button" class="small" data-full aria-label="Fill the monitor with the teleprompter" title="Fill the monitor. Escape goes back.">⛶</button></div></div>`;
  const tp = $('.tp', el), stage = $('.tp-stage', el), text = $('.tp-text', el), pick = $('select', el), play = $('[data-play]', el), type = $('[data-type]', el), keepb = $('[data-keep]', el), ta = $('textarea', el);
  const full = () => document.fullscreenElement === tp;

  // ---- scrolling. tops[i] is where the page is scrolled to when passage i starts at the reading line;
  // the last entry is the end of the text.
  const at = () => { let i = 0; while (i < tops.length - 1 && tops[i + 1] <= pos + 1) i++; return i; };
  const to = y => { pos = Math.max(0, Math.min(y, tops.at(-1))); stage.scrollTop = pos; shown = stage.scrollTop; status(); };
  function measure() {
    const h = stage.clientHeight; if (!h) return; // (hidden while typing)
    const i = at(), part = (pos - tops[i]) / ((tops[i + 1] - tops[i]) || 1);
    text.style.paddingTop = h * LINE + 'px'; text.style.paddingBottom = h * (1 - LINE) + 4 + 'px';
    const box = stage.getBoundingClientRect(), scale = h / (box.height || h); // the card's text size zooms it
    const y = r => (r - box.top) * scale + stage.scrollTop - h * LINE, ps = $$('.tp-p', text);
    tops = ps.length ? [...ps.map(p => y(p.getBoundingClientRect().top)), y(ps.at(-1).getBoundingClientRect().bottom)] : [0];
    to(i < tops.length - 1 ? tops[i] + part * (tops[i + 1] - tops[i]) : tops.at(-1)); // the same words stay at the line
  }
  function status() {
    const i = at(), n = list.length;
    play.innerHTML = playing ? '⏸ Pause' : n && i >= n ? '↻ Again' : '▶ Play'; play.disabled = !n && !(typing && ta.value.trim());
    $('.tp-at', el).textContent = n > 1 ? `${Math.min(i + 1, n)} of ${n}` : '';
    $('.tp-wpm', el).textContent = set.wpm + ' wpm';
  }
  function frame(now) {
    if (!playing || !ctx.alive()) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (Math.abs(stage.scrollTop - shown) > 2) pos = stage.scrollTop; // scrolled by hand in between
    const i = at(); if (i >= list.length) { run(false); return; }
    const next = pos + (tops[i + 1] - tops[i]) / (wordsIn(list[i]) / set.wpm * 60) * dt;
    if (next >= tops[i + 1] - 1) { to(tops[i + 1]); run(false); return; }
    to(next); requestAnimationFrame(frame);
  }
  function run(on) {
    if (on && typing) done();
    if (on && !list.length) return;
    if (on && at() >= list.length) to(0);
    const was = playing; playing = on; tp.classList.toggle('on', on); status();
    if (on && !was) { last = performance.now(); requestAnimationFrame(frame); }
  }
  // Back goes to the start of this passage first, then to the one before it.
  const step = by => { const i = at(); to(tops[Math.max(0, Math.min(tops.length - 1, by > 0 ? i + 1 : pos - tops[i] > 20 ? i : i - 1))]); };
  stage.addEventListener('scroll', () => { if (!playing && Math.abs(stage.scrollTop - shown) > 2) { pos = shown = stage.scrollTop; status(); } });

  // ---- what it shows
  function show(passages, empty = '') {
    run(false); list = passages; pos = 0; tops = [0];
    text.innerHTML = list.map(t => `<div class="tp-p">${fmt(t)}</div>`).join('') || `<p class="tp-none">${empty}</p>`;
    measure(); to(0);
  }
  const own = () => src === 'text' || src.startsWith('note:');
  function options() {
    const o = (v, t) => `<option value="${esc(v)}" ${v === src ? 'selected' : ''}>${esc(t)}</option>`, group = (l, a) => a.length ? `<optgroup label="${l}">${a.map(x => o(x.v, x.t)).join('')}</optgroup>` : '';
    const told = scenes.filter(s => s.passages.length || src === 'scene:' + s.id), have = new Set(told.map(s => s.page).filter(Boolean)), num = p => parseInt(p) || 0;
    const book = [...told.filter(s => s.page).map(s => ({ v: 'scene:' + s.id, t: s.title, p: s.page })), ...pages.filter(p => !have.has(p.page) || src === 'book:' + p.id).map(p => ({ v: 'book:' + p.id, t: p.title, p: p.page }))]
      .sort((a, b) => num(a.p) - num(b.p)).map(x => ({ ...x, t: x.t + (x.p != null ? `, page ${x.p}` : '') }));
    const mine = told.filter(s => !s.page).map(s => ({ v: 'scene:' + s.id, t: s.title })), kept = notes.map(n => ({ v: 'note:' + n.id, t: n.title || 'Untitled' }));
    pick.innerHTML = o('', 'Scene being played') + o('text', 'Type your own text') + (src && src !== 'text' && ![...book, ...mine, ...kept].some(x => x.v === src) ? o(src, 'No longer there') : '')
      + group('From the Adventure Book', book) + group('Your own scenes', mine) + group('Your notes and scripts', kept);
    buttons();
  }
  function buttons() {
    type.textContent = typing ? '✓ Done' : own() ? '✎ Edit' : '✎ Type'; type.title = typing ? 'Show it as the teleprompter reads it' : own() ? 'Change the words' : 'Type here. Starts from the text shown.';
    keepb.hidden = src !== 'text' || !(typing ? ta.value : raw).trim();
  }
  const EMPTY = 'Nothing here yet. Press Edit and type what you want to say.';
  async function load() {
    const n = ++seq, [kind, id] = src.split(':');
    const [a, b, c, got] = await Promise.all([spokenScenes(), q(sb.from('gm_notes').select('id,title').eq('campaign_id', S.camp.id).eq('subject_type', 'campaign').order('updated_at', { ascending: false })), spokenPages().catch(e => { console.warn(e); return []; }),
      kind === 'note' ? q(sb.from('gm_notes').select('id,title,body').eq('id', id).maybeSingle()) : kind === 'book' ? spokenPage(id) : null]);
    if (n !== seq || !ctx.alive()) return;
    ({ scenes, here } = a); notes = b; pages = c; options();
    if (kind === 'text') { ctx.title('Teleprompter'); show(passagesOf(raw), EMPTY); return; }
    if (kind === 'note') { raw = got?.body || ''; ctx.title(got?.title || 'Teleprompter'); show(passagesOf(raw), got ? EMPTY : 'This note was deleted. Choose something else above.'); return; }
    if (kind === 'book') { ctx.title(got?.title || 'Teleprompter'); show(got?.passages || [], 'This page is not in the installed book any more. Choose something else above.'); return; }
    const s = scenes.find(x => x.id === (id || here)); ctx.title(s ? s.title : 'Teleprompter');
    show(s?.passages || [], s ? `“${esc(s.title)}” has no read-aloud text. Choose something else above, or press Type.` : scenes.length ? 'This scene is no longer in the adventure.' : 'No adventure is loaded yet. Press Type and write what you want to say.');
  }
  let typed = ctx.card.text || ''; // kept while something else is shown
  if (src === 'text') raw = typed;
  const choose = async (v, more = {}) => { if (typing) done(); src = v; if (v === 'text') raw = typed; ctx.save({ src: v || undefined, ...more }); await load(); };
  pick.onchange = () => choose(pick.value).then(() => { if (src === 'text' && !raw) write(); else stage.focus(); }, fail);
  ctx.on('win:scene', () => { if (!src) load().catch(fail); });
  // A note changed, here or in another window: the text follows, and what was being read stays in place.
  const heard = n => {
    const x = notes.find(y => y.id === n.id);
    if (src !== 'note:' + n.id) { if (n.gone) notes = notes.filter(y => y !== x); else if (x) x.title = n.title; else notes.unshift({ id: n.id, title: n.title }); options(); return; }
    if (n.gone) { if (typing) { clearTimeout(saving); saving = 0; typing = false; view(); } load().catch(fail); return; }
    if (x) x.title = n.title; ctx.title(n.title || 'Teleprompter'); options();
    if (saving || n.body === raw) return;
    raw = n.body; if (typing) { ta.value = raw; return; }
    const was = pos; show(passagesOf(raw), EMPTY); to(was);
  };
  ctx.onNote(heard);

  // ---- typing. It happens in the teleprompter itself and is saved as it goes.
  function view() { ta.hidden = !typing; stage.hidden = $('.tp-line', el).hidden = typing; buttons(); status(); }
  function write() { run(false); typing = true; ta.maxLength = src === 'text' ? TYPED : 50000; ta.value = raw; view(); ta.focus(); }
  async function save() {
    clearTimeout(saving); saving = 0;
    if (src === 'text') { typed = raw; ctx.save({ text: raw || undefined }); return; }
    const id = src.slice(5), body = raw; await q(sb.from('gm_notes').update({ body }).eq('id', id)); ctx.shareNote({ id, title: notes.find(n => n.id === id)?.title, body }, heard);
  }
  function done() { raw = ta.value; typing = false; view(); if (saving) save().catch(fail); show(passagesOf(raw), EMPTY); }
  ta.oninput = () => { raw = ta.value; buttons(); status(); clearTimeout(saving); saving = setTimeout(() => save().catch(fail), 700); };
  ctx.onEnd(() => { if (saving) queueMicrotask(() => save().catch(fail)); }); // (not while the page is being drawn)
  act(type, async () => {
    if (typing) { done(); stage.focus(); return; }
    if (own()) { write(); return; }
    // Something from the book is showing: a copy of it can be changed, the book stays as it is.
    const text = list.join('\n---\n').slice(0, TYPED);
    if (text && typed.trim() && typed !== text && !await confirmBox('This replaces what you typed here before. To have both, choose “Type your own text” first and press Keep.', 'Replace it')) return;
    if (text) typed = text;
    seq++; src = 'text'; raw = typed; ctx.save({ src, text: typed || undefined }); ctx.title('Teleprompter'); options(); write(); // (seq: a page still loading is not shown over it)
  });
  act(keepb, async () => {
    if (typing) done();
    const d = dialog(`<form id="tpf"><h2>Keep this text</h2><label class="fld"><span>Name</span><input name="title" maxlength="160" required placeholder="Opening of session 4"></label><p class="note">It goes under GM notes, where only Dungeon Masters can read it, and in the teleprompter’s list.</p>
      <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Keep</button></div></form>`);
    $('#tpf', d).onsubmit = async e => {
      e.preventDefault(); const b = $('.primary', d); b.disabled = true;
      try {
        const n = await q(sb.from('gm_notes').insert({ campaign_id: S.camp.id, subject_type: 'campaign', title: e.target.title.value.trim() || 'Script', body: raw }).select('id,title,body').single());
        closeDialog(); ctx.shareNote(n, heard); typed = ''; await choose('note:' + n.id, { text: undefined }); stage.focus();
      } catch (x) { b.disabled = false; fail(x); }
    };
  });

  // ---- controls
  const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(set)); } catch { /* not kept */ } };
  const pace = by => { set.wpm = Math.max(PACE.min, Math.min(PACE.max, set.wpm + by * PACE.step)); keep(); status(); };
  const size = by => { const k = full() ? 'full' : 'size'; set[k] = SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(set[k]) + by))]; if (by) keep(); text.parentNode.parentNode.style.fontSize = set[k] + 'px'; measure(); };
  play.onclick = () => { run(!playing); if (playing) stage.focus(); };
  $$('[data-go]', el).forEach(b => b.onclick = () => step(+b.dataset.go));
  $$('[data-pace]', el).forEach(b => b.onclick = () => pace(+b.dataset.pace));
  $$('[data-size]', el).forEach(b => b.onclick = () => size(+b.dataset.size));
  $('[data-full]', el).onclick = () => (full() ? document.exitFullscreen() : tp.requestFullscreen()).then(() => (typing ? ta : stage).focus(), fail);
  tp.addEventListener('fullscreenchange', () => size(0));
  // The same keys work for a presenter's remote, which sends Page Up and Page Down.
  tp.addEventListener('keydown', e => {
    if (e.target === pick || e.target === ta || e.ctrlKey || e.metaKey || e.altKey || (e.key === ' ' && e.target.closest('button'))) return;
    const f = { ' ': () => run(!playing), ArrowUp: () => pace(1), ArrowDown: () => pace(-1), ArrowLeft: () => step(-1), PageUp: () => step(-1), ArrowRight: () => step(1), PageDown: () => step(1), Home: () => to(0) }[e.key];
    if (f) { e.preventDefault(); f(); }
  });
  new ResizeObserver((_, ro) => { if (ctx.alive()) measure(); else ro.disconnect(); }).observe(stage);
  document.fonts?.ready.then(() => { if (ctx.alive()) measure(); });
  size(0); await load();
}
