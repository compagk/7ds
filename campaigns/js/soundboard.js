// The DM's soundboard, and the 🔊 button in the site's header. The board can be open in several places at
// once (a list on the table, a card on the GM screen, the header); all of them show and steer the same
// sound, which is made by sound.js.
import { sb, S, $, $$, esc, q, isGM, toast, fail, act, dialog, closeDialog, confirmBox, uid } from './core.js';
import { LIST, snd, playing, press, setOwn, watch, prepare, musicOf, sceneOf } from './sound.js';

const FOLDS = '7ds-sound-folds', MOOD = '7ds-sound-mood';
const folds = () => { try { return JSON.parse(localStorage.getItem(FOLDS)) || {}; } catch { return {}; } };
const chip = (kind, x, icon = x.icon) => `<button type="button" class="s-chip" data-${kind}="${esc(x.id)}" data-name="${esc(x.name.toLowerCase())}">${icon ? `<span aria-hidden="true">${icon}</span>` : ''}${esc(x.name)}</button>`;
const slide = (attr, label, v) => `<input type="range" min="0" max="100" value="${Math.round(v * 100)}" ${attr} aria-label="${esc(label)}">`;
const fold = (id, title, html, open = true) => `<details class="x" data-fold="${id}" ${folds()[id] ?? open ? 'open' : ''}><summary>${title}</summary><div>${html}</div></details>`;

// ------------------------------------------------------------------ the DM's own mixes
// Kept in the GM-only notes table, like the GM screen's layout: they follow the DM to any device.
let own = null, ownFor = '';
const who = () => ({ campaign_id: S.camp.id, subject_type: 'member', subject_id: 'sounds:' + S.user.id });
async function readOwn() {
  const r = (await q(sb.from('gm_notes').select('id,body').match(who()).order('created_at').limit(1)))[0];
  let mixes = []; try { mixes = JSON.parse(r.body).mixes.filter(m => m.id && m.name); } catch { /* none yet */ }
  ownFor = S.camp.id; own = { id: r?.id, mixes };
  return own;
}
async function changeOwn(f) { // (read again first, so mixes saved on another device stay)
  const o = await readOwn(); f(o.mixes); const body = JSON.stringify({ mixes: o.mixes });
  if (o.id) await q(sb.from('gm_notes').update({ body }).eq('id', o.id)); else await q(sb.from('gm_notes').insert({ ...who(), title: 'Soundboard', body }));
  await readOwn(); boards.forEach(b => b.mixes());
}
function saveMix() {
  if (!playing()) { toast('Start some music or scene sounds first. A mix remembers what is playing.'); return; }
  const mix = JSON.parse(JSON.stringify(snd.mix));
  const d = dialog(`<form id="sndmix"><h2>Save this mix</h2><p class="note">${esc(nowText(mix))}</p><label class="fld"><span>Name</span><input name="name" maxlength="40" required placeholder="Night on the Gull"></label><div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`);
  $('#sndmix', d).onsubmit = async e => {
    e.preventDefault(); const b = $('.primary', d), name = e.target.name.value.trim(); if (!name) return; b.disabled = true;
    try { await changeOwn(l => { if (l.length >= 40) throw new Error('Up to 40 mixes can be saved. Remove one first.'); l.push({ id: uid(), name, ...mix }); }); closeDialog(); toast(`${esc(name)} saved under Mixes.`); } catch (x) { b.disabled = false; fail(x); }
  };
}

function credits() {
  const by = x => (Array.isArray(x.by) ? x.by : [[x.by, x.url]]).map(([n, u]) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>` : esc(n)).join(', ');
  dialog(`<h2>Who made the sounds</h2><p>What says "Made for 7 Deadly Seas" was made for this game, the theme song among it. Everyone else gave their work to the public domain (CC0), so all of it may be played, changed and sold with the game. Thank you!</p>${[['Music', LIST.music], ['Scene sounds', LIST.scenes], ['Effects', LIST.effects]].map(([h, l]) => `<h3>${h}</h3><ul class="list">${l.map(x => `<li><span><b>${esc(x.name)}</b>: ${by(x)}</span></li>`).join('')}</ul>`).join('')}<div class="row end"><button type="button" onclick="this.closest('dialog').close()">Close</button></div>`, { wide: true });
}

const nowText = m => [musicOf(m.music) && '♪ ' + musicOf(m.music).name, ...Object.keys(m.scenes || {}).map(k => sceneOf(k)?.name)].filter(Boolean).join(' · ');

// ------------------------------------------------------------------ the board
const boards = new Set();
export function soundboard(el) {
  const mood0 = localStorage.getItem(MOOD) || LIST.moods[0][0];
  const box = Object.assign(document.createElement('div'), { className: 'snd' });
  box.innerHTML = `<div class="s-top"><p class="s-now" aria-live="polite"></p><button type="button" class="small" data-stop>⏹ Stop all</button></div>
    <label class="s-share"><input type="checkbox" data-share> <span><b>Players hear it too</b><small class="note">On their own devices. Leave it off when you all sit at one table.</small></span></label>
    <div class="s-levels"><label><span>🔊 This device</span>${slide('data-own', 'Volume on this device', snd.own.vol)}</label>${[['music', '🎵 Music'], ['scenes', '🌊 Scene sounds'], ['fx', '💥 Effects']].map(([k, l]) => `<label><span>${l}</span>${slide(`data-lv="${k}"`, l.slice(3) + ' volume', snd.lv[k])}</label>`).join('')}</div>
    <input type="search" data-find placeholder="Find a sound" aria-label="Find a sound" autocomplete="off">
    ${fold('mixes', '🎚 Mixes', `<div class="s-chips">${LIST.mixes.map(m => chip('mix', m)).join('')}</div><div class="s-chips s-own"></div><button type="button" class="small" data-save>＋ Save what is playing as a mix</button>`)}
    ${fold('fx', '💥 Effects', LIST.groups.map(([g, l]) => `<section><h4>${esc(l)}</h4><div class="s-chips">${LIST.effects.filter(e => e.group === g).map(e => chip('fx', e)).join('')}</div></section>`).join(''))}
    ${fold('scenes', '🌊 Scene sounds', `<p class="note">Several can play at once.</p><div class="s-chips">${LIST.scenes.map(s => `<span class="s-scene">${chip('scene', s)}${slide(`data-level="${s.id}" hidden`, s.name + ' volume', .8)}</span>`).join('')}</div>`)}
    ${fold('music', '🎵 Music', `<div class="seg s-moods" role="group" aria-label="Kind of music">${LIST.moods.map(([k, l]) => `<button type="button" data-mood="${k}">${esc(l)}</button>`).join('')}</div>${LIST.moods.map(([k]) => `<div class="s-chips" data-list="${k}">${LIST.music.filter(m => m.mood === k).map(m => chip('music', m, '♪')).join('')}</div>`).join('')}<label class="s-next"><input type="checkbox" data-next> Carry on with the next piece when one ends</label>`)}
    <p class="muted" data-none hidden>No sound has that name.</p>
    <p class="note">Made for this game or in the public domain. <button type="button" class="small ghost" data-credits>Who made it</button></p>`;
  el.replaceChildren(box);

  const setMood = k => { localStorage.setItem(MOOD, k); for (const b of $$('[data-mood]', box)) { const on = b.dataset.mood === k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } for (const l of $$('[data-list]', box)) l.hidden = l.dataset.list !== k; };
  setMood(LIST.moods.some(m => m[0] === mood0) ? mood0 : LIST.moods[0][0]);
  const mixOf = id => LIST.mixes.find(m => m.id === id) || own?.mixes.find(m => m.id === id);

  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !box.contains(b)) return; const d = b.dataset;
    if (d.fx) { press('fx', { id: d.fx }); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
    else if (d.music) press('music', d.music);
    else if (d.scene) press('scene', d.scene);
    else if (d.mix) press('mix', mixOf(d.mix));
    else if ('stop' in d) press('stop');
    else if (d.mood) setMood(d.mood);
    else if ('save' in d) saveMix();
    else if ('credits' in d) credits();
    else if (d.drop) { const m = mixOf(d.drop); confirmBox(`Remove the mix ${esc(m.name)}?`, 'Remove', true).then(yes => yes && changeOwn(l => l.splice(0, l.length, ...l.filter(x => x.id !== m.id)))).catch(fail); }
  });
  box.addEventListener('input', e => {
    const t = e.target, d = t.dataset, v = t.value / 100;
    if (d.lv) press('lv', { [d.lv]: v });
    else if (d.level) press('level', { id: d.level, v });
    else if ('own' in d) press('own', { vol: v, mute: false });
    else if ('find' in d) find(t.value.trim().toLowerCase());
  });
  box.addEventListener('change', e => { const d = e.target.dataset; if ('share' in d) press('share', e.target.checked); if ('next' in d) press('next', e.target.checked); });
  let finding = false;
  for (const f of $$('details', box)) $('summary', f).addEventListener('click', () => { if (!finding) localStorage.setItem(FOLDS, JSON.stringify({ ...folds(), [f.dataset.fold]: !f.open })); });
  function find(t) {
    const was = finding; finding = !!t; box.classList.toggle('finding', finding); let any = false;
    for (const c of $$('.s-chip', box)) { const hit = !t || c.dataset.name.includes(t); (c.closest('.s-scene,.s-mine') || c).hidden = !hit; any ||= hit; }
    for (const x of $$('section', box)) x.hidden = finding && !$('.s-chip:not([hidden])', x);
    for (const x of $$('details', box)) { const some = [...$$('.s-chip', x)].some(c => !(c.closest('.s-scene,.s-mine') || c).hidden); x.hidden = finding && !some; if (finding) x.open = true; else if (was) x.open = folds()[x.dataset.fold] ?? true; }
    if (finding) for (const l of $$('[data-list]', box)) l.hidden = false; else if (was) setMood(localStorage.getItem(MOOD) || LIST.moods[0][0]);
    $('[data-none]', box).hidden = any;
  }

  const set = (i, v) => { if (i !== document.activeElement || !i.matches(':active')) i.value = Math.round(v * 100); };
  const same = (a, b) => a.music === (b.music || '') && Object.keys(a.scenes).sort().join() === Object.keys(b.scenes || {}).sort().join();
  function paint() {
    const m = snd.mix, on = playing();
    $('.s-now', box).textContent = on ? nowText(m) : 'Nothing is playing.'; $('.s-now', box).classList.toggle('muted', !on);
    const light = (b, yes) => { b.classList.toggle('on', yes); b.setAttribute('aria-pressed', yes); };
    for (const b of $$('[data-music]', box)) light(b, b.dataset.music === m.music);
    for (const b of $$('[data-scene]', box)) { const yes = b.dataset.scene in m.scenes, r = b.nextElementSibling; light(b, yes); r.hidden = !yes; if (yes) set(r, m.scenes[b.dataset.scene]); }
    for (const b of $$('[data-mix]', box)) { const x = mixOf(b.dataset.mix); light(b, on && !!x && same(m, x)); }
    $('[data-share]', box).checked = snd.share; $('[data-next]', box).checked = snd.next;
    set($('[data-own]', box), snd.own.mute ? 0 : snd.own.vol); for (const r of $$('[data-lv]', box)) set(r, snd.lv[r.dataset.lv]);
  }
  function mixes() { $('.s-own', box).innerHTML = (ownFor === S.camp?.id ? own.mixes : []).map(m => `<span class="s-mine">${chip('mix', m, '⭐')}<button type="button" class="s-x" data-drop="${esc(m.id)}" aria-label="Remove the mix ${esc(m.name)}" title="Remove">✕</button></span>`).join(''); paint(); }
  const me = { mixes }; boards.add(me);
  const stop = watch(() => { if (box.isConnected) paint(); else { stop(); boards.delete(me); } });
  mixes(); if (ownFor !== S.camp.id) readOwn().then(() => boards.forEach(b => b.mixes())).catch(fail);
  prepare();
}

// ------------------------------------------------------------------ 🔊 in the header
// The DM: opens the board over any page. Players: their own volume, shown while the DM shares sound.
let pop = null, wired = false;
const button = () => $('#snd');
function shut() { pop?.remove(); pop = null; button().setAttribute('aria-expanded', 'false'); }
function show() {
  pop = Object.assign(document.createElement('section'), { id: 'sndpop', className: isGM() ? 'gm' : '' }); pop.setAttribute('aria-label', isGM() ? 'Soundboard' : 'Sound');
  pop.innerHTML = `<div class="row"><h2>${isGM() ? '🔊 Soundboard' : '🔊 Sound from your DM'}</h2><span class="spacer"></span><button type="button" class="small" data-x aria-label="Close">✕</button></div><div class="s-in"></div>`;
  document.body.append(pop); button().setAttribute('aria-expanded', 'true'); $('[data-x]', pop).onclick = shut;
  if (isGM()) soundboard($('.s-in', pop)); else mine($('.s-in', pop));
}
function mine(el) {
  el.innerHTML = `<p class="s-now"></p><label class="s-share"><input type="checkbox" data-hear2> <b>Sound on</b></label><label class="fld"><span>Volume on this device</span>${slide('data-vol', 'Volume on this device', snd.own.vol)}</label>`;
  $('[data-hear2]', el).onchange = e => setOwn({ mute: !e.target.checked }); $('[data-vol]', el).oninput = e => setOwn({ vol: e.target.value / 100, mute: false });
}
function header() {
  const b = button(), gm = isGM(); b.hidden = !S.camp || !(gm || snd.heard);
  if (b.hidden) { if (pop) shut(); return; }
  const off = !gm && (snd.own.mute || snd.blocked);
  b.firstElementChild.textContent = off ? '🔇' : '🔊'; b.classList.toggle('playing', playing() && !off);
  b.title = gm ? (playing() ? 'Soundboard. Playing: ' + nowText(snd.mix) : 'Soundboard: music, scene sounds and effects') : off ? 'Your DM is sharing sound. It is off on this device' : 'Sound from your DM: volume';
  if (pop && !gm) { $('.s-now', pop).textContent = playing() ? nowText(snd.mix) : 'Nothing is playing right now.'; $('[data-hear2]', pop).checked = !off; const r = $('[data-vol]', pop); if (!r.matches(':active')) r.value = Math.round(snd.own.vol * 100); }
}
// Called when a campaign page opens, and (with S.camp empty) when one is left.
export function soundButton() {
  if (!wired) {
    wired = true; watch(header);
    button().onclick = () => { if (pop) shut(); else { show(); header(); } };
    addEventListener('keydown', e => { if (e.key === 'Escape' && pop && !$('dialog[open]')) { shut(); button().focus(); } });
  }
  if (pop && pop.classList.contains('gm') !== isGM()) shut();
  header();
}
