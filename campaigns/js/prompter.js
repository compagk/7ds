// The teleprompter card of the GM screen: large text that scrolls by itself at a reading pace.
// It shows the read-aloud text of the scene being played, of any other scene, or a script of the DM's
// own (an ordinary GM note). It stops at the end of each passage, so the players can act before the next.
import { sb, S, $, $$, esc, q, fail, act, dialog, closeDialog, fmt } from './core.js';
import { spokenScenes } from './adventure.js';

const KEEP = '7ds-prompter'; // pace and text sizes, per browser: they depend on the monitor and the reader
const PACE = { min: 60, max: 260, step: 10 }; // words a minute
const SIZES = [18, 22, 26, 32, 38, 46, 56, 68, 82, 98, 120];
const LINE = 0.24; // how far down the reading line is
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

// What is shown is kept on the card as src: '' (the scene being played), 'scene:<id>' or 'note:<id>'.
export async function prompterCard(el, ctx) {
  const set = settings();
  let src = ctx.card.src || '', scenes = [], here = null, notes = [], seq = 0;
  let list = [], tops = [0], pos = 0, shown = 0, playing = false, last = 0;
  el.innerHTML = `<div class="tp"><div class="tp-top"><select aria-label="What the teleprompter shows"></select><button type="button" class="small" data-edit hidden>✎ Edit</button><button type="button" class="small" data-new title="Write a script of your own">📝 Write</button></div>
    <div class="tp-view"><div class="tp-stage" tabindex="0" aria-label="Teleprompter text"><div class="tp-text"></div></div><i class="tp-line" aria-hidden="true"></i></div>
    <div class="tp-bar"><button type="button" class="small" data-go="-1" aria-label="Back to the start of the passage" title="Back (←)">⏮</button><button type="button" class="small primary" data-play></button><button type="button" class="small" data-go="1" aria-label="Next passage" title="Next passage (→)">⏭</button><span class="tp-at note"></span><span class="spacer"></span>
      <span class="tp-set"><button type="button" class="small" data-pace="-1" aria-label="Slower" title="Slower (↓)">−</button><span class="tp-wpm" title="Words a minute"></span><button type="button" class="small" data-pace="1" aria-label="Faster" title="Faster (↑)">+</button></span>
      <span class="tp-set"><button type="button" class="small" data-size="-1" aria-label="Smaller teleprompter text" title="Smaller text">A−</button><button type="button" class="small" data-size="1" aria-label="Larger teleprompter text" title="Larger text">A+</button></span>
      <button type="button" class="small" data-full aria-label="Fill the monitor with the teleprompter" title="Fill the monitor. Escape goes back.">⛶</button></div></div>`;
  const tp = $('.tp', el), stage = $('.tp-stage', el), text = $('.tp-text', el), pick = $('select', el), play = $('[data-play]', el), edit = $('[data-edit]', el);
  const full = () => document.fullscreenElement === tp;

  // ---- scrolling. tops[i] is where the page is scrolled to when passage i starts at the reading line;
  // the last entry is the end of the text.
  const at = () => { let i = 0; while (i < tops.length - 1 && tops[i + 1] <= pos + 1) i++; return i; };
  const to = y => { pos = Math.max(0, Math.min(y, tops.at(-1))); stage.scrollTop = pos; shown = stage.scrollTop; status(); };
  function measure() {
    const h = stage.clientHeight; if (!h) return;
    const i = at(), part = (pos - tops[i]) / ((tops[i + 1] - tops[i]) || 1);
    text.style.paddingTop = h * LINE + 'px'; text.style.paddingBottom = h * (1 - LINE) + 4 + 'px';
    const box = stage.getBoundingClientRect(), scale = h / (box.height || h); // the card's text size zooms it
    const y = r => (r - box.top) * scale + stage.scrollTop - h * LINE, ps = $$('.tp-p', text);
    tops = ps.length ? [...ps.map(p => y(p.getBoundingClientRect().top)), y(ps.at(-1).getBoundingClientRect().bottom)] : [0];
    to(i < tops.length - 1 ? tops[i] + part * (tops[i + 1] - tops[i]) : tops.at(-1)); // the same words stay at the line
  }
  function status() {
    const i = at(), n = list.length;
    play.innerHTML = playing ? '⏸ Pause' : n && i >= n ? '↻ Again' : '▶ Play'; play.disabled = !n;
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
  function options() {
    const o = (v, t) => `<option value="${esc(v)}" ${v === src ? 'selected' : ''}>${esc(t)}</option>`;
    pick.innerHTML = o('', 'Scene being played') + (src && ![...scenes.map(s => 'scene:' + s.id), ...notes.map(n => 'note:' + n.id)].includes(src) ? o(src, 'No longer there') : '')
      + (notes.length ? `<optgroup label="Your notes and scripts">${notes.map(n => o('note:' + n.id, n.title || 'Untitled')).join('')}</optgroup>` : '')
      + (scenes.some(s => s.passages.length) ? `<optgroup label="Read-aloud text of a scene">${scenes.filter(s => s.passages.length || src === 'scene:' + s.id).map(s => o('scene:' + s.id, s.title)).join('')}</optgroup>` : '');
    edit.hidden = !src.startsWith('note:');
  }
  async function load() {
    const n = ++seq;
    const [a, b] = await Promise.all([spokenScenes(), q(sb.from('gm_notes').select('id,title').eq('campaign_id', S.camp.id).eq('subject_type', 'campaign').order('updated_at', { ascending: false }))]);
    const [kind, id] = src.split(':'), note = kind === 'note' ? await q(sb.from('gm_notes').select('id,title,body').eq('id', id).maybeSingle()) : null;
    if (n !== seq || !ctx.alive()) return;
    ({ scenes, here } = a); notes = b; options();
    if (kind === 'note') { ctx.title(note?.title || 'Teleprompter'); show(passagesOf(note?.body), note ? 'This script is empty. Press Edit to write it.' : 'This note was deleted. Choose something else above.'); return; }
    const s = scenes.find(x => x.id === (id || here)); ctx.title(s ? s.title : 'Teleprompter');
    show(s?.passages || [], s ? `“${esc(s.title)}” has no read-aloud text. Choose something else above, or press Write.` : scenes.length ? 'This scene is no longer in the adventure.' : 'No adventure is loaded yet. Press Write to make a script of your own.');
  }
  const choose = v => { src = v; ctx.save({ src: v || undefined }); return load(); };
  pick.onchange = () => choose(pick.value).then(() => stage.focus(), fail);
  ctx.on('win:scene', () => { if (!src) load().catch(fail); });
  // A note changed, here or in another window: the text follows, and what was being read stays in place.
  ctx.onNote(n => {
    const x = notes.find(y => y.id === n.id);
    if (src !== 'note:' + n.id) { if (n.gone) notes = notes.filter(y => y !== x); else if (x) x.title = n.title; else notes.unshift({ id: n.id, title: n.title }); options(); return; }
    if (n.gone) { load().catch(fail); return; }
    if (x) x.title = n.title; ctx.title(n.title || 'Teleprompter'); options();
    const now = passagesOf(n.body), same = JSON.stringify(now) === JSON.stringify(list), was = pos; if (same) return;
    show(now, 'This script is empty. Press Edit to write it.'); to(was);
  });

  async function write(id) {
    const n = id ? await q(sb.from('gm_notes').select('id,title,body').eq('id', id).maybeSingle()) : { title: '', body: '' }; if (!n) { await load(); return; }
    const d = dialog(`<form id="tpf"><h2>${id ? 'Edit the script' : 'New script'}</h2><label class="fld"><span>Title</span><input name="title" maxlength="160" required value="${esc(n.title)}" placeholder="Opening of session 4"></label>
      <label class="fld"><span>What you want to say</span><textarea name="body" rows="12" maxlength="50000">${esc(n.body)}</textarea></label><p class="note">A line with only --- makes the teleprompter stop there until you press Play. The script is kept under GM notes, where only Dungeon Masters can read it.</p>
      <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
    $('#tpf', d).onsubmit = async e => {
      e.preventDefault(); const b = $('.primary', d), v = { title: e.target.title.value.trim() || 'Script', body: e.target.body.value }; b.disabled = true;
      try {
        const r = await q(id ? sb.from('gm_notes').update(v).eq('id', id).select('id,title,body').single() : sb.from('gm_notes').insert({ campaign_id: S.camp.id, subject_type: 'campaign', ...v }).select('id,title,body').single());
        closeDialog(); ctx.shareNote(r); if (!id) await choose('note:' + r.id); stage.focus();
      } catch (x) { b.disabled = false; fail(x); }
    };
  }
  act(edit, () => write(src.slice(5))); act($('[data-new]', el), () => write());

  // ---- controls
  const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(set)); } catch { /* not kept */ } };
  const pace = by => { set.wpm = Math.max(PACE.min, Math.min(PACE.max, set.wpm + by * PACE.step)); keep(); status(); };
  const size = by => { const k = full() ? 'full' : 'size'; set[k] = SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(set[k]) + by))]; if (by) keep(); text.parentNode.parentNode.style.fontSize = set[k] + 'px'; measure(); };
  play.onclick = () => run(!playing);
  $$('[data-go]', el).forEach(b => b.onclick = () => step(+b.dataset.go));
  $$('[data-pace]', el).forEach(b => b.onclick = () => pace(+b.dataset.pace));
  $$('[data-size]', el).forEach(b => b.onclick = () => size(+b.dataset.size));
  $('[data-full]', el).onclick = () => (full() ? document.exitFullscreen() : tp.requestFullscreen()).then(() => stage.focus(), fail);
  tp.addEventListener('fullscreenchange', () => size(0));
  // The same keys work for a presenter's remote, which sends Page Up and Page Down.
  tp.addEventListener('keydown', e => {
    if (e.target === pick || e.ctrlKey || e.metaKey || e.altKey || (e.key === ' ' && e.target.closest('button'))) return;
    const f = { ' ': () => run(!playing), ArrowUp: () => pace(1), ArrowDown: () => pace(-1), ArrowLeft: () => step(-1), PageUp: () => step(-1), ArrowRight: () => step(1), PageDown: () => step(1), Home: () => to(0) }[e.key];
    if (f) { e.preventDefault(); f(); }
  });
  new ResizeObserver((_, ro) => { if (ctx.alive()) measure(); else ro.disconnect(); }).observe(stage);
  document.fonts?.ready.then(() => { if (ctx.alive()) measure(); });
  size(0); await load();
}
