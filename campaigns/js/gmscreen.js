// The GM screen: a page of cards the DM puts together, made for a second monitor beside the table.
// Each card shows something from the campaign or the books. Cards are for reading: hit points, turns
// and scene progress are changed at the table and show here at once. (Notes can be written in.)
// The layout and how it is saved are in screenwin.js; where cards go on the page is in screengrid.js.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, confirmBox, on, route, fmt, clean, uid, sg, keptFile, uploadFile, tell, isSeas } from './core.js';
import { screenStore, cardKey, pageAt, addCard, addPage, inScreenWindow, hasAssistant, openAssistant } from './screenwin.js';
import { COLS, arrange, settle, group, placeAt, linkTo, takeOut, resizeTo, swap, nextTo } from './screengrid.js';
import { loadDocs, loadToc, enhanceBook, dropTitle, QUICK } from './library.js';
import { walkBar, reveal } from './walk.js';
import { landAt } from './refs.js';
import { readHref } from './popout.js';
import { sceneView } from './adventure.js';
import { prompterCard } from './prompter.js';
import { loadSheets } from './party.js';
import { GROUPS, summary } from './brewmodel.js';
import { fightModel, activePlayers, isDown } from './fightmodel.js';
import { hpMax, hp, ac, PB, M, passive, saveBonus, skillBonus, weaponAttack, rCap, dCap, ABIL, SKILLS, UNBOUND_RANKS, GODSHARD_RANKS, CONDITION_TEXT, brewWeapons } from './rules.js';

const ROW = 38, GAP = 8;        // height of one row, and the space between cards that is part of it
const SIZE = '7ds-screen-text'; // text size, per browser: it depends on the monitor
const SIZES = [0.85, 1, 1.15, 1.3, 1.5];

let gs = null; // the open screen

export async function screenPage(m) {
  gs?.cards.forEach(c => c.end());
  const store = screenStore();
  const my = gs = { m, store, cards: new Map(), index: null, find: '', cat: '' };
  await store.load();
  if (!m.isConnected) return;
  document.title = `GM screen · ${S.camp.name}`;
  m.innerHTML = `<div class="gs">
    <header class="gs-bar">${inScreenWindow() ? '' : `<a class="btn small" href="${route('home')}">‹ Campaign</a>`}<b class="gs-camp">${esc(S.camp.name)}</b>
      <nav class="gs-pages" aria-label="Pages of the screen"></nav><span class="spacer"></span>
      <button class="small" data-size="-1" aria-label="Smaller text" title="Smaller text">A−</button><button class="small" data-size="1" aria-label="Larger text" title="Larger text">A+</button>
      ${hasAssistant() ? '<button class="small" data-assist title="Ask your GM assistant. It opens in a small chat window.">🧙 <span class="lbl">GM assistant</span></button>' : ''}
      <button class="small" data-fs title="Fill the whole monitor">⛶ <span class="lbl">Full screen</span></button>
      <button class="small primary" data-add aria-expanded="false">➕ Add</button></header>
    <div class="gs-main"><div class="gs-scroll"><div class="gs-grid"></div><p class="gs-empty muted" hidden>This page is empty. Press ➕ Add and pick what you want to see here.</p></div>
      <aside class="gs-drawer" aria-label="Add to the screen" hidden></aside></div></div>`;
  const size = by => { const i = Math.max(0, Math.min(SIZES.length - 1, (SIZES.indexOf(+localStorage.getItem(SIZE) || 1) + SIZES.length) % SIZES.length + by)); localStorage.setItem(SIZE, SIZES[i]); $('.gs-grid', m).style.setProperty('--gs-text', SIZES[i]); relayout(); };
  $$('[data-size]', m).forEach(b => b.onclick = () => size(+b.dataset.size)); size(0);
  $('[data-fs]', m).onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(fail);
  const ask = $('[data-assist]', m); if (ask) ask.onclick = () => openAssistant().catch(fail);
  $('[data-add]', m).onclick = () => drawer($('.gs-drawer', m).hidden);
  dragging($('.gs-grid', m));
  const ro = new ResizeObserver(() => { if (!m.isConnected) return ro.disconnect(); relayout(); }); ro.observe($('.gs-scroll', m));
  // Something was added elsewhere on the site, or changed on another device.
  const again = async () => { if (gs !== my || !m.isConnected || store.busy()) return; const was = JSON.stringify(store.data); await store.load(); if (gs === my && JSON.stringify(store.data) !== was) draw(); };
  on('win:screen', () => again().catch(fail));
  const focus = () => { if (gs !== my || !m.isConnected) return removeEventListener('focus', focus); again().catch(console.warn); };
  addEventListener('focus', focus);
  draw();
}

const page = () => pageAt(gs.store.data);
// Makes a change to the layout, shows it, and saves it.
function change(f) {
  let saved; try { saved = gs.store.do(f); } catch (x) { fail(x); return; }
  saved.catch(fail); draw();
}

// ---------------------------------------------------------------- pages and grid
function draw() {
  drawPages();
  const grid = $('.gs-grid', gs.m), list = page().cards, keep = new Set(list.map(c => c.id));
  for (const [id, c] of gs.cards) if (!keep.has(id)) { c.end(); c.el.remove(); gs.cards.delete(id); }
  for (const card of list) {
    let c = gs.cards.get(card.id);
    if (!c) { c = makeCard(card); gs.cards.set(card.id, c); grid.append(c.el); c.load(); }
    c.card = card;
  }
  layout();
  $('.gs-empty', gs.m).hidden = !!list.length;
  marks();
}

function drawPages() {
  const nav = $('.gs-pages', gs.m), at = page().id;
  nav.innerHTML = gs.store.data.pages.map(p => `<button type="button" class="small ${p.id === at ? 'on' : ''}" data-page="${esc(p.id)}" ${p.id === at ? 'aria-current="page" title="Press again to rename or delete this page"' : ''}>${esc(p.name)}${p.id === at ? ' <span aria-hidden="true">✎</span>' : ''}</button>`).join('') + '<button type="button" class="small ghost" data-newpage aria-label="New page" title="New page">＋</button>';
  $$('[data-page]', nav).forEach(b => b.onclick = () => { const id = b.dataset.page; if (id === at) pageDialog(page()); else { change(d => { d.at = id; }); $('.gs-scroll', gs.m).scrollTop = 0; } });
  $('[data-newpage]', nav).onclick = () => pageDialog(null);
}

function pageDialog(p) {
  const only = gs.store.data.pages.length < 2;
  const d = dialog(`<form id="gspf"><h2>${p ? 'This page' : 'New page'}</h2><label class="fld"><span>Name</span><input name="name" maxlength="40" required value="${esc(p?.name || '')}" placeholder="Sea travel"></label>
    <div class="row end">${p && !only ? '<button type="button" class="danger" id="gspdel">Delete page</button><span class="spacer"></span>' : ''}<button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">${p ? 'Save' : 'Create'}</button></div></form>`);
  $('#gspf', d).onsubmit = e => {
    e.preventDefault(); const name = e.target.name.value.trim(); if (!name) return;
    const id = p?.id || uid(); closeDialog();
    change(p ? x => { const y = x.pages.find(z => z.id === id); if (y) y.name = name; } : x => addPage(x, { id, name, cards: [] }));
    if (!p) drawer(true);
  };
  act($('#gspdel', d), async () => {
    if (!await confirmBox(`Delete the page “${esc(p.name)}” and its ${p.cards.length} card${p.cards.length === 1 ? '' : 's'}? What the cards show stays in the campaign.`, 'Delete page', true)) return;
    closeDialog(); change(x => { if (x.pages.length > 1) x.pages = x.pages.filter(y => y.id !== p.id); if (x.at === p.id) x.at = x.pages[0].id; });
  });
}

const room = () => $('.gs-grid', gs.m).clientWidth;
const stacked = () => room() < 700; // a phone or a narrow window: one card below the other
const ordinary = () => stacked() ? 3 : Math.min(6, Math.floor(room() / 350)); // cards of ordinary width side by side

// A card without a height of its own is as tall as its content, up to a limit.
function high(card) {
  if (card.h) return card.h;
  const { el } = gs.cards.get(card.id), fill = $('.gs-note,.gs-pdf,.tp', el);
  const inside = fill ? (fill.matches('.gs-note') ? 210 : 440) : $('.gs-in', el).getBoundingClientRect().height || 60;
  return Math.max(3, Math.min(KINDS[card.k]?.max || 13, Math.ceil((inside + $('.gs-head', el).offsetHeight + 34) / ROW)));
}

// A copy of this page's cards in which every card has a place.
function placed() {
  const cards = JSON.parse(JSON.stringify(page().cards)), per = ordinary();
  for (const c of cards) gs.cards.get(c.id).el.style.width = stacked() ? `calc(100% - ${GAP}px)` : across(c.c || Math.min(per, c.w || 1) * COLS / per); // the height depends on it
  settle(cards, high, per);
  return cards;
}
const across = c => `calc(${c / COLS * 100}% - ${GAP}px)`;
// Where everything is on this monitor.
function spots(cards) {
  const at = arrange(cards, high);
  if (stacked()) { let y = 0; for (const [, p] of [...at].sort(([, a], [, b]) => a.y - b.y || a.x - b.x)) { Object.assign(p, { x: 0, c: COLS, y }); y += p.h; } }
  return at;
}
function spot(el, p) { Object.assign(el.style, { left: p.x / COLS * 100 + '%', width: across(p.c), top: p.y * ROW + 'px', height: p.h * ROW - GAP + 'px' }); }

function layout(cards = placed()) {
  const at = spots(cards); let end = 0;
  for (const c of cards) {
    const { el } = gs.cards.get(c.id), p = at.get(c.id), to = c.l && !c.l[2] && cards.find(o => o.id === c.l[0]), b = $('.gs-link', el);
    spot(el, p); end = Math.max(end, p.y + p.h);
    b.hidden = !to; if (to) { b.title = `Linked to ${titleOf(to)}. Press to unlink.`; b.setAttribute('aria-label', b.title); }
  }
  $('.gs-grid', gs.m).style.height = end * ROW + 'px';
}
// After content arrived or the window changed; once for everything that happens at the same time.
function relayout() {
  const my = gs; if (!my || my.due) return; my.due = true;
  queueMicrotask(() => { my.due = false; if (gs === my && !my.held && my.m.isConnected && page().cards.every(c => my.cards.has(c.id))) layout(); });
}

// Changes to places are worked out here and saved as the new places of the cards they touched, so
// that a change made on another device in the meantime stays.
const PLACE = ['x', 'c', 'y', 'h', 'l'];
const places = cards => cards.map(c => [c.id, Object.fromEntries(PLACE.map(k => [k, c[k]]))]);
function moved(cards) { const was = new Map(places(page().cards).map(([id, p]) => [id, JSON.stringify(p)])); return places(cards).filter(([id, p]) => JSON.stringify(p) !== was.get(id)); }
function setPlaces(cards, list) { for (const [id, p] of list) { const c = cards.find(x => x.id === id); if (c) for (const k of PLACE) if (p[k] == null) delete c[k]; else c[k] = p[k]; } }
function arrangeBy(f) {
  const cards = placed(); if (f(cards) === false) return;
  const list = moved(cards), pid = page().id;
  change(d => { const p = d.pages.find(x => x.id === pid); if (p) setPlaces(p.cards, list); });
}

function remove(id) {
  const p = page(), i = p.cards.findIndex(c => c.id === id), pid = p.id; if (i < 0) return;
  const before = placed(), card = before[i], list = moved(takeOut(placed(), high, id)), old = places(before).filter(([x]) => list.some(([y]) => x === y));
  change(d => { const x = d.pages.find(y => y.id === pid); if (x) { x.cards = x.cards.filter(c => c.id !== id); setPlaces(x.cards, list); } });
  toast(`${esc(titleOf(card))} removed from the screen. <button type="button" class="small" data-undo>Undo</button>`, { ms: 7000 });
  const t = $('#toasts').lastElementChild;
  $('[data-undo]', t).onclick = () => { t.remove(); change(d => { const x = d.pages.find(y => y.id === pid) || pageAt(d); if (!x.cards.some(c => c.id === id)) { x.cards.splice(i, 0, { ...card }); setPlaces(x.cards, old); } }); };
}

// A note that was changed on one card also changes on the others here, and in the DM's other windows.
const hearing = new Set();
function shareNote(n, from) { tell('note', n); for (const f of [...hearing]) if (f !== from) f(n); }

const titleOf = card => card.t || KINDS[card.k]?.title || 'Card';

function makeCard(card) {
  const k = KINDS[card.k], el = document.createElement('section');
  el.className = 'gs-card k-' + (k ? card.k : 'none'); el.dataset.id = card.id; el.setAttribute('aria-label', titleOf(card));
  el.innerHTML = `<header class="gs-head" title="Drag to move"><button type="button" class="gs-grip" aria-label="Move ${esc(titleOf(card))}. Use the arrow keys." title="Drag to move, or use the arrow keys">⠿</button><h3><span aria-hidden="true">${k?.icon || '❔'}</span> <span class="gs-t">${esc(titleOf(card))}</span></h3><span class="gs-tools"></span><button type="button" class="gs-link" hidden>🔗</button><button type="button" class="gs-x" aria-label="Remove ${esc(titleOf(card))}" title="Remove from the screen">✕</button></header>
    <div class="gs-body" tabindex="0"><div class="gs-in"><div class="loading"></div></div></div>
    <button type="button" class="gs-size" aria-label="Resize ${esc(titleOf(card))}. Use the arrow keys." title="Drag to resize. Double-click to fit the content."></button>`;
  const offs = [], c = { card, el, dead: false };
  c.end = () => { c.dead = true; offs.forEach(f => f?.()); offs.length = 0; };
  const inner = $('.gs-in', el);
  const ctx = {
    card, tools: $('.gs-tools', el), body: $('.gs-body', el),
    alive: () => !c.dead && el.isConnected,
    on: (t, f) => offs.push(on(t, x => { if (!c.dead) f(x); })),
    title: t => { $('.gs-t', el).textContent = t; },
    fit: () => { if (!c.dead) relayout(); },
    // What a card shows can be changed on the card itself; it is saved with the layout.
    save: patch => change(d => { const x = d.pages.flatMap(p => p.cards).find(y => y.id === card.id); if (x) Object.assign(x, patch); }),
    onNote: f => { ctx.on('win:note', f); hearing.add(f); offs.push(() => hearing.delete(f)); },
    shareNote, onEnd: f => offs.push(f),
  };
  c.load = async () => {
    try { if (!k) throw new Error('This card needs a newer version of the site. Reload the page.'); await k.draw(inner, ctx); }
    catch (x) { inner.innerHTML = `<p class="err">${esc(x.message)}</p>`; }
    ctx.fit();
  };
  inner.addEventListener('load', ctx.fit, true); inner.addEventListener('toggle', ctx.fit, true); // pictures arriving, folds opening
  $('.gs-x', el).onclick = () => remove(card.id);
  $('.gs-link', el).onclick = () => arrangeBy(cards => { const x = cards.find(y => y.id === card.id); if (x.l) x.l[2] = 1; });
  el.addEventListener('click', links);
  return c;
}

// Links inside a card open over the screen instead of leaving it.
function links(e) {
  const a = e.target.closest('a[href^="#"]'); if (!a || a.target === '_blank' || e.defaultPrevented) return;
  e.preventDefault();
  const m = /\/library\/([^/]+)\/([^/]+)$/.exec(a.getAttribute('href'));
  if (m) peek(decodeURIComponent(m[1]), decodeURIComponent(m[2]), '', a).catch(fail);
  else window.open(a.href, '_blank', 'noopener');
}

// ---------------------------------------------------------------- moving and resizing
// A dragged card links to the side of the card it is held over, or goes to the empty place it is held
// over. A gold outline shows beforehand where it will be. Cards linked to it come along, unless it is
// held over one of those: then only the dragged card moves.
function dragging(grid) {
  const ghost = document.createElement('div'); ghost.className = 'gs-ghost';
  const clearMarks = () => { ghost.remove(); $$('.gs-drop', gs.m).forEach(x => x.classList.remove('gs-drop')); };
  const col = () => grid.clientWidth / COLS;
  const tall = h => Math.max(3, Math.min(40, h));

  // What dropping the card at the pointer does: a change to the places, or null.
  function aim(id, ev, grab) {
    const under = document.elementFromPoint(ev.clientX, ev.clientY), other = under?.closest('.gs-card'); if (!under?.closest('.gs-scroll')) return null;
    if (other) {
      const r = other.getBoundingClientRect(), to = other.dataset.id;
      const near = { t: ev.clientY - r.top, b: r.bottom - ev.clientY, ...stacked() ? {} : { l: ev.clientX - r.left, r: r.right - ev.clientX } };
      const side = Object.keys(near).sort((a, b) => near[a] - near[b]).find(k => linkTo(placed(), high, id, to, k));
      return side ? cards => linkTo(cards, high, id, to, side) : null;
    }
    if (stacked()) return null;
    const g = grid.getBoundingClientRect(), y = Math.round((ev.clientY - grab.y - g.top) / ROW);
    let x = Math.round((ev.clientX - grab.x - g.left) / col());
    const now = placed(), mine = group(now, id), wide = now.find(c => c.id === id).c; // it lines up with the edges of other cards
    const pull = now.filter(c => !mine.has(c.id)).flatMap(c => [c.x, c.x + c.c]).flatMap(e => [e, e - wide]).filter(e => e >= 0 && e + wide <= COLS).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0];
    if (pull != null && Math.abs(pull - x) <= 2) x = pull;
    return cards => placeAt(cards, high, id, x, y);
  }

  grid.addEventListener('pointerdown', e => {
    const el = e.target.closest('.gs-card'); if (!el || e.button) return;
    const corner = e.target.closest('.gs-size'), head = e.target.closest('.gs-head');
    if (!corner && (!head || (e.target.closest('button,select,a,input') && !e.target.closest('.gs-grip')))) return;
    if (e.pointerType !== 'mouse' && !corner && !e.target.closest('.gs-grip')) return; // a finger on the title scrolls the page
    const my = gs, id = el.dataset.id, x0 = e.clientX, y0 = e.clientY, box = el.getBoundingClientRect(), grab = { x: x0 - box.left, y: y0 - box.top };
    let on = false, tab = null, plan = null, team = [];
    const move = ev => {
      if (!on && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!on) {
        on = my.held = true; document.body.classList.add('gs-busy');
        if (corner) el.classList.add('gs-sizing'); else { team = [...group(page().cards, id)].map(x => gs.cards.get(x).el); team.forEach(x => x.classList.add('gs-moving')); el.classList.add('gs-lead'); }
      }
      ev.preventDefault();
      if (corner) {
        const h = tall(Math.round((box.height + GAP + ev.clientY - y0) / ROW)), w = Math.round((box.width + GAP + ev.clientX - x0) / col());
        plan = cards => resizeTo(cards, high, id, stacked() ? cards.find(c => c.id === id).c : w, h);
        const cards = placed(); plan(cards); layout(cards); return;
      }
      const sc = $('.gs-scroll', gs.m), s = sc.getBoundingClientRect();
      if (ev.clientY > s.bottom - 50) sc.scrollTop += 18; else if (ev.clientY < s.top + 40 && ev.clientY > s.top) sc.scrollTop -= 18;
      clearMarks(); plan = null;
      tab = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-page]'); if (tab?.dataset.page === page().id) tab = null;
      if (tab) { tab.classList.add('gs-drop'); return; }
      plan = aim(id, ev, grab);
      if (plan) { const cards = placed(); plan(cards); spot(ghost, spots(cards).get(id)); grid.append(ghost); }
    };
    const up = ev => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      my.held = false; if (gs !== my) return;
      el.classList.remove('gs-sizing', 'gs-lead'); team.forEach(x => x.classList.remove('gs-moving')); document.body.classList.remove('gs-busy'); clearMarks();
      if (!on) return;
      if (ev.type === 'pointercancel' || !(tab || plan)) return draw();
      if (plan) return arrangeBy(plan);
      const pid = tab.dataset.page, from = page().id, name = gs.store.data.pages.find(p => p.id === pid)?.name, list = moved(takeOut(placed(), high, id));
      change(d => {
        const a = d.pages.find(p => p.id === from), b = d.pages.find(p => p.id === pid), c = a?.cards.find(x => x.id === id); if (!b || !c) return;
        const { x, c: wide, y, l, ...card } = c; addCard(d, card, pid);
        a.cards = a.cards.filter(o => o.id !== id); setPlaces(a.cards, list);
      });
      toast(`Moved to ${esc(name)}.`);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  grid.addEventListener('dblclick', e => { const id = e.target.closest('.gs-size')?.closest('.gs-card').dataset.id; if (id) arrangeBy(cards => resizeTo(cards, high, id, cards.find(c => c.id === id).c, 0)); });
  grid.addEventListener('keydown', e => {
    const b = e.target.closest('.gs-grip,.gs-size'), step = { ArrowLeft: [-1, 0, 'l'], ArrowRight: [1, 0, 'r'], ArrowUp: [0, -1, 't'], ArrowDown: [0, 1, 'b'] }[e.key]; if (!b || !step) return;
    e.preventDefault();
    const id = b.closest('.gs-card').dataset.id;
    arrangeBy(cards => {
      if (b.classList.contains('gs-size')) { const c = cards.find(x => x.id === id); return resizeTo(cards, high, id, c.c + step[0] * 2, step[1] ? tall(high(c) + step[1]) : c.h); }
      const other = nextTo(cards, high, id, step[2]); return other ? swap(cards, id, other) : false;
    });
  });
}

// ---------------------------------------------------------------- book pages
const pages = new Map(); // doc/section → its text, for as long as the window is open
async function bookPage(doc, sec) {
  const k = doc + '/' + sec;
  if (!pages.has(k)) pages.set(k, q(sb.from('library_sections').select('id,title,page,html,body').eq('doc', doc).eq('id', sec).maybeSingle()).catch(e => { pages.delete(k); throw e; }));
  const s = await pages.get(k); if (!s) throw new Error('This page is not in the installed books any more.');
  const box = document.createElement('div'); box.className = 'book'; box.dataset.sec = sec;
  box.innerHTML = s.html ? dropTitle(clean(s.html), s.title) : `<p class="prose">${esc(s.body)}</p>`;
  return { ...s, box };
}
// A heading and what belongs to it can be a card of its own. It is found again by its words,
// and by its number among headings with the same words.
const words = h => h.textContent.replace(/\s+/g, ' ').trim();
function headings(box) {
  const seen = new Map();
  return $$('h2,h3,h4,h5', box).map(h => { const t = words(h), n = seen.get(t) || 0; seen.set(t, n + 1); return { h, t, n }; }).filter(x => x.t);
}
function under(h) {
  const out = [h];
  for (let n = h.nextElementSibling; n && !(/^H[2-5]$/.test(n.tagName) && n.tagName <= h.tagName) && !n.matches('nav.pnav'); n = n.nextElementSibling) out.push(n);
  return out;
}
const plain = t => t.replace(/^[A-Z]-\d+\s*[·•—–-]\s*/, '');
// The six ability scores of a creature run together in the book's text; they read better as boxes.
function scores(box) {
  for (const b of $$('b', box)) {
    const m = /^\s*STR DEX CON INT WIS CHA\s+((?:\d+ \([+−-]\d+\)\s*){6})$/.exec(b.textContent); if (!m) continue;
    const v = m[1].match(/\d+ \([+−-]\d+\)/g), d = document.createElement('span'); d.className = 'gs-abil';
    d.innerHTML = ABIL.map((a, i) => `<span><small>${a}</small><b>${esc(v[i].split(' ')[1].slice(1, -1))}</b><small>${esc(v[i].split(' ')[0])}</small></span>`).join('');
    b.replaceWith(d);
  }
}

// Shows a page of a book over the screen; the whole page or any part of it can be added.
async function peek(doc, sec, find = '', from = null) {
  const s = await bookPage(doc, sec), name = (await loadDocs()).find(d => d.doc === doc)?.title || '';
  const heads = headings(s.box);
  for (const { h, t, n } of heads) { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'small gs-part', textContent: '➕' }); b.dataset.part = t; b.dataset.n = n; b.title = 'Add only this part'; b.setAttribute('aria-label', `Add only “${t}”`); h.append(' ', b); }
  const d = dialog(`<div class="row"><span class="note">${esc(name)}${s.page ? ' · page ' + esc(s.page) : ''}</span><span class="spacer"></span><button class="primary small" data-whole>➕ Add this page</button><button class="small" onclick="this.closest('dialog').close()">Close</button></div><h2 style="margin-top:8px">${esc(s.title)}</h2>${heads.length ? '<p class="note">➕ beside a heading adds only that part.</p>' : ''}<div class="gs-peek"></div>`, { wide: true });
  { const bar = walkBar(doc, sec); if (bar) { bar.addEventListener('click', links); d.prepend(bar); } }
  $('.gs-peek', d).append(s.box); d.scrollTop = 0;
  const add = card => { put(card); toast(`${esc(card.t)} added.`); };
  $('[data-whole]', d).onclick = () => add({ k: 'book', doc, sec, t: s.title });
  $$('[data-part]', d).forEach(b => b.onclick = e => { e.preventDefault(); add({ k: 'book', doc, sec, part: b.dataset.part, n: +b.dataset.n, t: plain(b.dataset.part) }); });
  s.box.addEventListener('click', links);
  await enhanceBook(s.box, doc, S.camp.id);
  if (from) landAt(s.box, from.dataset);
  if (find) {
    const f = find.toLowerCase(), all = $$('h2,h3,h4,h5,p,td', s.box), hit = all.find(x => /^H/.test(x.tagName) && x.textContent.toLowerCase().includes(f)) || all.find(x => x.textContent.toLowerCase().includes(f)) || all.find(x => x.textContent.toLowerCase().includes(f.split(/\s+/)[0]));
    if (hit) { reveal(hit); hit.classList.add('gs-hit'); hit.scrollIntoView({ block: 'center' }); }
  }
}

// ---------------------------------------------------------------- what cards can show
const bar = (n, max) => `<div class="hpbar"><i style="width:${max ? Math.max(0, Math.min(100, n / max * 100)) : 0}%"></i></div>`;
const conds = list => (list || []).map(c => `<span class="cond">${esc(c)}</span>`).join('');
const later = (f, ms = 250) => { let t; return () => { clearTimeout(t); t = setTimeout(() => f().catch(fail), ms); }; };
const gone = (el, what) => { el.innerHTML = `<p class="muted">This ${what} is no longer in the campaign.</p>`; };
const statText = f => `<div class="note">AC ${esc(f.ac ?? '–')} · HP ${esc(f.hp ?? '–')}${f.cr != null && f.cr !== '' ? ' · CR ' + esc(f.cr) : ''}</div>${f.text ? `<div class="prose">${esc(f.text)}</div>` : '<p class="muted">No stat block written.</p>'}${(f.abilities || []).length ? `<p class="note">Limited: ${esc(f.abilities.map(a => a.name + (a.max ? ` (${a.max})` : '')).join(', '))}</p>` : ''}`;

const KINDS = {
  party: { icon: '👥', title: 'Party', max: 14, draw: partyCard },
  fight: { icon: '⚔️', title: 'Fight', max: 16, draw: fightCard },
  scene: { icon: '📖', title: 'Current scene', max: 16, draw: sceneCard },
  prompter: { icon: '📜', title: 'Teleprompter', max: 13, draw: prompterCard },
  conditions: { icon: '🩹', title: 'Conditions', max: 14, draw: async el => { el.innerHTML = `<dl class="gs-dl">${CONDITION_TEXT.map(([n, t]) => `<div><dt>${esc(n)}</dt><dd>${esc(t)}</dd></div>`).join('')}</dl>`; } },
  sound: { icon: '🔊', title: 'Soundboard', max: 16, draw: async el => (await import('./soundboard.js')).soundboard(el) },
  char: { icon: '🧑', title: 'Character', max: 16, draw: charCard },
  book: { icon: '📚', title: 'Book page', max: 14, draw: bookCard },
  foe: { icon: '🐙', title: 'Creature', max: 14, draw: async (el, { card }) => {
    const r = await q(sb.from('monsters').select('name,data').eq('id', card.ref).maybeSingle()); if (!r) return gone(el, 'creature'); const { creatureCard, fillPics } = await import('./itemcard.js'); el.innerHTML = creatureCard(r.name, r.data || {}, { seas: isSeas(), secret: true }); fillPics(el, keptFile); } },
  scenefoe: { icon: '🐙', title: 'Creature', max: 14, draw: async (el, { card }) => {
    const r = await q(sb.from('adventure_nodes').select('encounters:content->encounters').eq('id', card.ref).maybeSingle());
    const f = (r?.encounters || []).flatMap(x => x.foes || []).find(x => x.name === card.part); if (!f) return gone(el, 'creature'); el.innerHTML = statText(f); } },
  brew: { icon: '🧪', title: 'Homebrew', max: 12, draw: async (el, { card }) => {
    const r = await q(sb.from('homebrew').select('*').eq('id', card.ref).maybeSingle()); if (!r) return gone(el, 'homebrew'); if (r.kind === 'item') { const { itemCard, fillPics } = await import('./itemcard.js'); el.innerHTML = itemCard(r.name, r.data, { seas: isSeas(), secret: true }); fillPics(el, keptFile); return; }
    el.innerHTML = `<div class="note">${esc(summary(r.kind, r.data))}</div><div class="prose">${esc(r.data.text || '')}</div>${r.data.secret ? `<div class="secret prose">${esc(r.data.secret)}</div>` : ''}`; } },
  codex: { icon: '🏝', title: 'Entry', max: 12, draw: codexCard },
  hand: { icon: '🖼', title: 'Handout', max: 14, draw: handCard },
  note: { icon: '📝', title: 'Note', max: 9, draw: noteCard },
};

// "Fortitude +5 · Reflex +3" for a character of another game
const otherLine = l => (l || []).map(x => `${esc(x[0])} <b>${esc(typeof x[1] === 'number' && x[2] ? sg(x[1]) : x[1])}</b>`).join(' · ');
async function partyCard(el, ctx) {
  const draw = async () => {
    const players = activePlayers(), sheets = await loadSheets(players); if (!ctx.alive()) return;
    el.innerHTML = players.map(p => {
      const d = sheets.get(p.user_id); if (!d) return `<div class="gs-pc"><b>${esc(p.display_name)}</b> <span class="note">no character yet</span></div>`;
      if (d.system) return `<div class="gs-pc"><div class="row"><b class="gs-n">${esc(d.name)}</b><span class="note">${esc(p.display_name)} · ${esc(d.people)}${d.sum?.level ? ' ' + esc(d.sum.level) : ''}</span><span class="spacer"></span><span><b>${hp(d)}</b>/${hpMax(d)}${d.temp ? ` <span class="note">+${esc(d.temp)}</span>` : ''}</span></div>${bar(hp(d), hpMax(d))}<div class="note">${otherLine(d.sum?.stats)}</div>${d.sum?.saves?.length ? `<div class="note">Saves: ${otherLine(d.sum.saves)}</div>` : ''}${conds([...(d.conditions || []), ...(d.exhaustion ? ['Exhaustion ' + d.exhaustion] : [])])}</div>`;
      const sk = n => 10 + skillBonus(d, SKILLS.find(s => s[0] === n));
      return `<div class="gs-pc"><div class="row"><b class="gs-n">${esc(d.name)}</b><span class="note">${esc(p.display_name)}</span><span class="spacer"></span><span>AC <b>${ac(d)}</b></span><span><b>${hp(d)}</b>/${hpMax(d)}${d.temp ? ` <span class="note">+${esc(d.temp)}</span>` : ''}</span></div>${bar(hp(d), hpMax(d))}
        <div class="note">Passive: Perception <b>${passive(d)}</b> · Insight <b>${sk('Insight')}</b> · Investigation <b>${sk('Investigation')}</b></div>
        <div class="note">Saves: ${ABIL.map(a => `${a} <b>${sg(saveBonus(d, a))}</b>`).join(' · ')}</div>
        <div class="note">Resolve <b>${d.resolve ?? 0}/${rCap(d)}</b>${d.godshard?.bound ? ` · Divine Reserve <b>${d.reserve ?? 0}/${dCap(d)}</b>` : ''}${d.strain ? ` · Strain <b>${esc(d.strain)}</b>` : ''}</div>
        ${conds([...(d.conditions || []), ...(d.exhaustion ? ['Exhaustion ' + d.exhaustion] : [])])}</div>`;
    }).join('') || '<p class="muted">No players yet.</p>';
    ctx.fit();
  };
  const again = later(draw); ctx.on('characters', again); ctx.on('campaign_members', later(draw, 900));
  await draw();
}

async function charCard(el, ctx) {
  const u = ctx.card.ref;
  const draw = async () => {
    const p = S.party.find(x => x.user_id === u), d = p && (await loadSheets([p])).get(u); if (!ctx.alive()) return;
    if (!d) { el.innerHTML = '<p class="muted">This player has no character in the campaign right now.</p>'; return; }
    ctx.title(d.name); const g = d.godshard;
    if (d.system) {
      const s = d.sum || {};
      el.innerHTML = `<p class="note">${esc(p.display_name)} · ${esc(d.people)}${s.level ? ' level ' + esc(s.level) : ''} · ${esc(s.g || '')}</p><div class="row"><span>${esc(s.hpLabel || 'HP')} <b>${hp(d)}</b>/${hpMax(d)}</span></div>${bar(hp(d), hpMax(d))}${conds(d.conditions)}
        <p>${otherLine(s.stats)}</p>${s.abilities?.length ? `<div class="gs-abil">${s.abilities.map(a => `<span><small>${esc(a[0])}</small><b>${typeof a[3] === 'string' ? esc(a[3]) : sg(a[3])}</b></span>`).join('')}</div>` : ''}${s.saves?.length ? `<p><b>Saves:</b> ${otherLine(s.saves)}</p>` : ''}
        ${s.skills?.length ? `<p><b>Skills:</b> ${s.skills.map(x => `<span class="${x[3] ? 'gs-prof' : ''}">${esc(x[0])} ${sg(x[1])}</span>`).join(', ')}</p>` : ''}${s.attacks?.length ? `<p><b>Attacks:</b> ${s.attacks.map(a => `${esc(a[0])}${a[2] ? ' ' + sg(a[1]) : ''}, ${esc(a[3])} ${esc(a[4])}`).join('; ')}</p>` : ''}
        ${s.casts?.length ? `<p><b>Spells:</b> ${s.casts.map(c => `${esc(c[0])}: DC ${esc(c[1])}`).join('; ')}</p>` : ''}${(d.gear || []).length ? `<p><b>Gear:</b> ${esc(d.gear.map(x => x.item + (+x.qty > 1 ? ' ×' + x.qty : '')).join(', '))}</p>` : ''}`;
      return ctx.fit();
    }
    el.innerHTML = `<p class="note">${esc(p.display_name)} · ${esc(d.people)} level ${esc(d.level)} · proficiency ${sg(PB(d.level))}</p>
      <div class="row"><span>AC <b>${ac(d)}</b></span><span>HP <b>${hp(d)}</b>/${hpMax(d)}</span><span>Resolve <b>${d.resolve ?? 0}/${rCap(d)}</b></span>${g?.bound ? `<span>Reserve <b>${d.reserve ?? 0}/${dCap(d)}</b></span>` : ''}</div>${bar(hp(d), hpMax(d))}${conds(d.conditions)}
      <div class="gs-abil">${ABIL.map(a => `<span><small>${a}</small><b>${sg(M(d, a))}</b><small>save ${sg(saveBonus(d, a))}</small></span>`).join('')}</div>
      <p><b>Skills:</b> ${SKILLS.map(s => `<span class="${d.skills?.[s[0]] ? 'gs-prof' : ''}">${s[0]} ${sg(skillBonus(d, s))}</span>`).join(', ')}</p>
      ${(d.weapons || []).length || brewWeapons(d).length ? `<p><b>Weapons:</b> ${[...(d.weapons || []), ...brewWeapons(d)].map(w => { const x = weaponAttack(d, w); return `${esc(w.name)} ${sg(x.hit)}, ${esc(x.dmg)} ${esc(x.type)}`; }).join('; ')}</p>` : ''}
      ${(d.disciplines || []).map(x => `<p><b>${esc(x.name)}</b> <span class="note">${UNBOUND_RANKS[+x.rank || 1] || ''}</span><br>${esc((x.known || []).join(', '))}</p>`).join('')}
      ${g?.bound ? `<p><b>Godshard:</b> ${esc(g.relic || 'Unnamed relic')}, ${esc(g.domain || '')} <span class="note">${GODSHARD_RANKS[+g.rank || 1]}</span><br>${esc((g.techs || []).join(', '))}</p>` : ''}
      ${(d.gear || []).length ? `<p><b>Gear:</b> ${esc(d.gear.map(x => x.item + (+x.qty > 1 ? ' ×' + x.qty : '')).join(', '))}</p>` : ''}
      ${d.story?.dream1 || d.story?.dream2 ? `<p><b>Dreams:</b> ${esc([d.story.dream1, d.story.dream2].filter(Boolean).join(' / '))}</p>` : ''}`;
    ctx.fit();
  };
  ctx.on('characters', later(draw));
  await draw();
}

async function fightCard(el, ctx) {
  let picked = null, turn = '', seq = 0;
  const load = async () => {
    const n = ++seq, e = (await q(sb.from('encounters').select('*').eq('campaign_id', S.camp.id).eq('status', 'active').order('started_at', { ascending: false, nullsFirst: false }).limit(1)))[0];
    const f = e && fightModel(e); if (f) await f.load();
    if (n === seq && ctx.alive()) draw(f);
  };
  const draw = f => {
    if (!f) { ctx.title('Fight'); el.innerHTML = '<p class="muted">No fight right now. When you start one at the table, the turn order and the stat block of whoever is acting show here.</p>'; ctx.fit(); return; }
    ctx.title(`${f.enc.name} · round ${f.enc.round}`);
    const now = f.acting(), at = f.enc.round + '/' + now?.id; if (at !== turn) { turn = at; picked = null; }
    const sel = f.cs.find(c => c.id === picked) || now, hid = f.cs.filter(c => c.hidden), st = sel?.statblock || {};
    const li = c => `<li class="${c === now ? 'cur' : ''} ${c === sel ? 'sel' : ''} ${isDown(c) ? 'down' : ''}"><button type="button" data-c="${esc(c.id)}"><span class="gs-i">${c.initiative ?? '–'}</span><span class="gs-n">${esc(c.name)}${conds(c.conditions)}</span><span class="note">AC ${c.ac ?? '–'}</span><span><b>${c.hp ?? '–'}</b>/${c.hp_max ?? '–'}</span></button></li>`;
    const top = ctx.body.scrollTop;
    el.innerHTML = `<ol class="gs-order">${f.ordered().map(li).join('')}</ol>${hid.length ? `<p class="note">Hidden from players</p><ol class="gs-order">${hid.map(li).join('')}</ol>` : ''}
      ${sel ? `<h4>${esc(sel.name)}${sel === now ? ' <span class="tag ok">Acting</span>' : ''}</h4>${sel.kind === 'pc' ? '<p class="muted">A player character. Add their card for the full numbers.</p>' : `${(st.abilities || []).map((a, i) => `<div class="note">${esc(a.name)}${a.max ? `: ${+(sel.uses?.[i] || 0)}/${esc(a.max)} used` : ''}</div>`).join('')}<div class="prose">${st.text ? esc(st.text) : '<span class="muted">No stat block written.</span>'}</div>`}` : ''}`;
    $$('[data-c]', el).forEach(b => b.onclick = () => { picked = b.dataset.c; draw(f); });
    ctx.fit(); ctx.body.scrollTop = top;
  };
  const again = later(load); for (const t of ['encounters', 'combatants', 'characters']) ctx.on(t, again);
  await load();
}

async function sceneCard(el, ctx) {
  let look = ctx.card.ref || null; const pinned = !!look; // a card can also stay on one scene
  const show = async id => {
    const n = await sceneView(el, id, x => { look = x; show(x).then(() => { ctx.body.scrollTop = 0; }, fail); }); if (!n) return;
    ctx.title(n.title);
    const home = pinned ? ctx.card.ref : S.camp.current_node, away = home && n.id !== home;
    ctx.tools.innerHTML = away ? `<button type="button" class="small">↩ ${pinned ? 'Back' : 'Current scene'}</button>` : '';
    if (away) $('button', ctx.tools).onclick = () => { look = pinned ? ctx.card.ref : null; show(look).then(() => { ctx.body.scrollTop = 0; }, fail); };
    ctx.fit();
  };
  if (!pinned) ctx.on('win:scene', () => { look = null; show(null).then(() => { ctx.body.scrollTop = 0; }, fail); });
  ctx.on('win:node', () => { const y = ctx.body.scrollTop; show(look).then(() => { ctx.body.scrollTop = y; }, fail); });
  await show(look);
}

async function bookCard(el, ctx) {
  const { doc, sec, part, n = 0, t } = ctx.card, s = await bookPage(doc, sec);
  let at = s.page;
  if (part) {
    const x = headings(s.box).find(y => y.t === part && y.n === n) || headings(s.box).find(y => y.t === part);
    if (x) { at = x.h.closest('[data-page]')?.dataset.page || at; const keep = under(x.h); keep.shift(); s.box.replaceChildren(...keep); } // (else the book was reworded: the whole page is shown)
  }
  if (t) ctx.title(t);
  scores(s.box); el.replaceChildren(s.box);
  if (at != null) { ctx.tools.innerHTML = `<button type="button" class="small ghost" title="Read the whole page">p. ${esc(at)}</button>`; $('button', ctx.tools).onclick = () => peek(doc, sec, part || '').catch(fail); }
  await enhanceBook(s.box, doc, S.camp.id);
}

async function codexCard(el, ctx) {
  const id = ctx.card.ref;
  const draw = async () => {
    const [r, note] = await Promise.all([q(sb.from('codex').select('*').eq('id', id).maybeSingle()), q(sb.from('gm_notes').select('body').eq('campaign_id', S.camp.id).eq('subject_type', 'codex').eq('subject_id', id).limit(1))]);
    if (!ctx.alive()) return; if (!r) return gone(el, 'entry');
    ctx.title(r.name);
    el.innerHTML = `${r.status ? `<span class="tag">${esc(r.status)}</span> ` : ''}<span class="tag ${r.audience === 'gm' ? 'gm' : 'ok'}">${r.audience === 'gm' ? 'Players don’t know this' : 'Shared with players'}</span><div class="prose">${fmt(r.summary) || '<span class="muted">Nothing written yet.</span>'}</div>${note[0]?.body ? `<div class="secret prose">${fmt(note[0].body)}</div>` : ''}`;
    ctx.fit();
  };
  ctx.on('codex', later(draw)); await draw();
}

async function handCard(el, ctx) {
  const r = await q(sb.from('handouts').select('*').eq('id', ctx.card.ref).maybeSingle()); if (!r) return gone(el, 'handout');
  ctx.title(r.title);
  const pdf = /\.pdf$/i.test(r.file_path || ''), url = !r.file_path ? '' : pdf ? readHref({ handout: r.id, embed: true }) : await keptFile(r.file_path);
  if (!ctx.alive()) return;
  el.innerHTML = !r.file_path ? `<div class="prose">${fmt(r.body)}</div>` : !url ? '<p class="muted">The file is not available.</p>'
    : pdf ? `<iframe class="gs-pdf" src="${esc(url)}" title="${esc(r.title)}"></iframe>` : `<a data-read href="${esc(readHref({ handout: r.id }))}" title="Open in a window of its own"><img class="gs-img" src="${esc(url)}" alt="${esc(r.title)}"></a>`;
}

async function noteCard(el, ctx) {
  const id = ctx.card.ref, r = await q(sb.from('gm_notes').select('id,title,body').eq('id', id).maybeSingle()); if (!r) return gone(el, 'note');
  ctx.title(r.title || 'Note');
  el.innerHTML = `<textarea class="gs-note" maxlength="50000" aria-label="${esc(r.title || 'Note')}" placeholder="Write anything here. Only Dungeon Masters can read it.">${esc(r.body)}</textarea>`;
  const ta = $('textarea', el); let t = 0;
  if (gs.write === id) { gs.write = null; ta.focus(); ta.scrollIntoView({ block: 'nearest' }); }
  const st = s => { ctx.tools.innerHTML = `<span class="note">${esc(s)}</span>`; };
  const save = async () => { t = 0; const body = ta.value; try { await q(sb.from('gm_notes').update({ body }).eq('id', id)); ctx.shareNote({ id, title: r.title, body }, heard); if (!t) st('Saved'); } catch (x) { st('Not saved'); fail(x); } };
  ta.oninput = () => { st('Saving…'); clearTimeout(t); t = setTimeout(save, 600); };
  const heard = n => { if (n.id !== id) return; if (n.gone) { gone(el, 'note'); return; } r.title = n.title; ctx.title(n.title || 'Note'); if (!t) ta.value = n.body; };
  ctx.onNote(heard);
}

// ---------------------------------------------------------------- the ➕ Add drawer
const CATS = [['live', '⚡ Live'], ['books', '📚 Books'], ['foes', '🐙 Creatures'], ['brew', '🧪 Homebrew'], ['codex', '🏝 People & places'], ['hand', '🖼 Handouts & maps'], ['char', '🧑 Characters'], ['scene', '📖 Scenes'], ['note', '📝 Notes']];
const CODEX = { quest: 'Quest', npc: 'NPC', faction: 'Faction', location: 'Location', event: 'Event', item: 'Item', lore: 'Lore' };
const FOE_PAGES = ['Encounter support', 'Humanoid profiles']; // GM Reference Manual sections with full creature profiles

function put(card) { change(d => addCard(d, card)); }
const fresh = card => ({ id: uid(), ...card });

// Everything that can be added from this campaign, by name. Read when the drawer opens.
async function buildIndex() {
  const cid = S.camp.id, from = (t, c) => sb.from(t).select(c).eq('campaign_id', cid);
  const [codex, hand, notes, foes, nodes, brew] = await Promise.all([
    q(from('codex', 'id,kind,name').order('kind').order('name')), q(from('handouts', 'id,title,kind,body').order('title')),
    q(from('gm_notes', 'id,title').eq('subject_type', 'campaign').order('updated_at', { ascending: false })), q(from('monsters', 'id,name').order('name')),
    q(from('adventure_nodes', 'id,title,kind,encounters:content->encounters').in('kind', ['location', 'scene']).order('sort')),
    q(from('homebrew', 'id,name,kind').order('name'))
  ]);
  const seen = new Set(), sceneFoes = [];
  for (const n of nodes) for (const e of n.encounters || []) for (const f of e.foes || []) { const k = f.name + '|' + (f.text || ''); if (seen.has(k)) continue; seen.add(k); sceneFoes.push({ cat: 'foes', t: f.name, sub: n.title, card: { k: 'scenefoe', ref: n.id, part: f.name, t: f.name } }); }
  return [
    ...['party', 'fight', 'scene', 'prompter', 'conditions', 'sound'].map(k => ({ cat: 'live', t: KINDS[k].title, sub: { party: 'hit points, AC, passives, saves', fight: 'turn order and stat blocks', scene: 'follows the scene you are playing', prompter: 'the book’s read-aloud text or what you type, scrolling by itself', conditions: 'what each one does', sound: 'music, scene sounds and effects' }[k], card: { k } })),
    ...foes.map(x => ({ cat: 'foes', t: x.name, sub: 'Your bestiary', card: { k: 'foe', ref: x.id, t: x.name } })), ...sceneFoes, ...await bookFoes(),
    ...brew.map(x => ({ cat: 'brew', t: x.name, sub: GROUPS[x.kind].one, card: { k: 'brew', ref: x.id, t: x.name } })),
    ...codex.map(x => ({ cat: 'codex', t: x.name, sub: CODEX[x.kind] || '', card: { k: 'codex', ref: x.id, t: x.name } })),
    ...hand.map(x => ({ cat: 'hand', t: x.title, sub: /^(.{1,40}?) · Adventure Book, page \d+/.exec(x.body || '')?.[1] || x.kind, card: { k: 'hand', ref: x.id, t: x.title } })),
    ...activePlayers().filter(p => p.char_id).map(p => ({ cat: 'char', t: p.char_name, sub: p.display_name, card: { k: 'char', ref: p.user_id, t: p.char_name } })),
    ...nodes.filter(n => n.kind === 'scene').map(x => ({ cat: 'scene', t: x.title, sub: '', card: { k: 'scene', ref: x.id, t: x.title } })),
    ...notes.map(x => ({ cat: 'note', t: x.title || 'Untitled', sub: '', card: { k: 'note', ref: x.id, t: x.title || 'Note' } })),
  ];
}
async function bookFoes() {
  if (!(await loadDocs()).some(d => d.doc === 'gm-manual')) return [];
  const out = [];
  for (const s of (await loadToc('gm-manual')).filter(x => FOE_PAGES.includes(x.title))) {
    const { box } = await bookPage('gm-manual', s.id);
    for (const { t, n } of headings(box)) if (/^[A-Z]-\d+\s*·/.test(t)) out.push({ cat: 'foes', t: plain(t), sub: 'GM Reference Manual', card: { k: 'book', doc: 'gm-manual', sec: s.id, part: t, n, t: plain(t) } });
  }
  return out;
}

async function drawer(open) {
  const el = $('.gs-drawer', gs.m); el.hidden = !open; $('[data-add]', gs.m).setAttribute('aria-expanded', open);
  if (!open) return;
  el.innerHTML = `<div class="row"><h2>Add to this page</h2><span class="spacer"></span><button class="small" data-close aria-label="Close">✕</button></div>
    <div class="row"><button class="small" data-write>📝 Write a note</button><label class="btn small">📎 Picture or PDF<input type="file" accept="image/*,application/pdf" hidden></label></div>
    <input type="search" placeholder="Search the books and the campaign…" aria-label="Search the books and the campaign" value="${esc(gs.find)}">
    <div class="gs-cats">${CATS.map(([k, l]) => `<button type="button" class="small" data-cat="${k}">${l}</button>`).join('')}</div>
    <div class="gs-list" aria-live="polite"><div class="loading"></div></div>`;
  $('[data-close]', el).onclick = () => { drawer(false); $('[data-add]', gs.m).focus(); };
  $$('[data-cat]', el).forEach(b => b.onclick = () => { gs.cat = b.dataset.cat; gs.find = ''; $('input[type=search]', el).value = ''; list().catch(fail); });
  const s = $('input[type=search]', el); let t; s.oninput = () => { gs.find = s.value.trim(); clearTimeout(t); t = setTimeout(() => list().catch(fail), 250); };
  act($('[data-write]', el), writeNote);
  $('input[type=file]', el).onchange = async e => {
    const f = e.target.files[0], lab = e.target.closest('label'); if (!f) return; e.target.value = '';
    lab.classList.add('gs-wait');
    try {
      if (!/^image\/|^application\/pdf$/.test(f.type)) throw new Error('Choose a picture or a PDF.');
      const title = (f.name.replace(/\.[^.]+$/, '').trim() || 'Picture').slice(0, 160);
      const path = await uploadFile(f, 'gm'), h = await q(sb.from('handouts').insert({ campaign_id: S.camp.id, kind: 'image', title, file_path: path }).select('id,title').single());
      put(fresh({ k: 'hand', ref: h.id, t: h.title })); toast(`${esc(h.title)} added. It is also under Handouts & maps, visible only to you.`); await reindex();
    } catch (x) { fail(x); } finally { lab.classList.remove('gs-wait'); }
  };
  if (matchMedia('(pointer:fine)').matches) s.focus();
  await reindex();
}
async function reindex() { const my = gs; const i = await buildIndex(); if (gs !== my) return; gs.index = i; await list(); }

async function writeNote() {
  const d = dialog(`<form id="gsnf"><h2>New note</h2><label class="fld"><span>Title</span><input name="title" maxlength="160" required placeholder="Prices in Bellhaven"></label><p class="note">You write in the note on the screen itself. It is also kept under GM notes.</p><div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Add</button></div></form>`);
  $('#gsnf', d).onsubmit = async e => {
    e.preventDefault(); const b = $('.primary', d); b.disabled = true;
    try {
      const n = await q(sb.from('gm_notes').insert({ campaign_id: S.camp.id, subject_type: 'campaign', title: e.target.title.value.trim() || 'Note' }).select('id,title,body').single());
      closeDialog(); shareNote(n); gs.write = n.id; put(fresh({ k: 'note', ref: n.id, t: n.title })); await reindex();
    } catch (x) { b.disabled = false; fail(x); }
  };
}

let asked = 0;
async function list() {
  const el = $('.gs-list', gs.m); if (!el || !gs.index) return;
  const n = ++asked, f = gs.find.toLowerCase(), cat = gs.cat || 'live';
  $$('[data-cat]', gs.m).forEach(b => b.setAttribute('aria-pressed', !f && b.dataset.cat === cat));
  const items = [], row = x => `<li><button type="button" class="gs-item" data-i="${items.push(x) - 1}">${esc(x.t)}${x.sub ? `<small class="note">${esc(x.sub)}</small>` : ''}${x.snip ? `<small>${x.snip}</small>` : ''}</button><button type="button" class="small" data-put="${items.length - 1}"></button></li>`;
  const ul = a => `<ul class="gs-items">${a.map(row).join('')}</ul>`;
  const sec = (doc, s) => ({ t: s.title, sub: s.page != null ? 'page ' + s.page : '', look: [doc, s.id], card: { k: 'book', doc, sec: s.id, t: s.title } });
  let html = '';
  if (f) {
    for (const [k, l] of CATS) { const a = gs.index.filter(x => x.cat === k && (x.t + ' ' + x.sub).toLowerCase().includes(f)); if (a.length) html += `<h4>${l}</h4>${ul(a.slice(0, 12))}${a.length > 12 ? `<p class="note">${a.length - 12} more. Type more of the name.</p>` : ''}`; }
    if (f.length > 1) {
      const [docs, hits] = await Promise.all([loadDocs(), q(sb.rpc('library_search', { p_query: gs.find, p_doc: null }))]); if (n !== asked) return;
      if (hits.length) html += `<h4>📚 In the books</h4>${ul(hits.slice(0, 25).map(r => ({ ...sec(r.doc, r), sub: `${docs.find(d => d.doc === r.doc)?.title || ''}${r.page != null ? ' · page ' + r.page : ''}`, snip: esc(r.snippet || '').replace(/&lt;(\/?)mark&gt;/g, '<$1mark>'), find: gs.find })))}`;
    }
    html ||= '<p class="muted">Nothing found. Try fewer or different words.</p>';
  } else if (cat === 'books') {
    const docs = await loadDocs(), tocs = await Promise.all(docs.map(d => loadToc(d.doc))); if (n !== asked) return;
    html = docs.map((d, i) => {
      const quick = (QUICK[d.doc] || []).map(t => tocs[i].find(s => s.title.toLowerCase() === t.toLowerCase())).filter(Boolean);
      return `<details class="x"><summary>${esc(d.title)}</summary>${quick.length ? `<h4>Used most at the table</h4>${ul(quick.map(s => sec(d.doc, s)))}<h4>All pages</h4>` : ''}${ul(tocs[i].map(s => sec(d.doc, s)))}</details>`;
    }).join('') || '<p class="muted">The books are not installed on this site.</p>';
  } else {
    const a = gs.index.filter(x => x.cat === cat);
    html = a.length ? ul(a) : `<p class="muted">${{ char: 'No player has chosen a character yet.', note: 'No notes yet. Write one with the button above.', scene: 'No adventure is loaded in this campaign.', hand: 'No handouts yet. Add a picture or PDF with the button above.' }[cat] || 'Nothing here yet.'}</p>`;
  }
  const open = new Set($$('details[open]>summary', el).map(s => s.textContent)), top = el.scrollTop;
  el.innerHTML = html; gs.items = items;
  $$('details', el).forEach(d => { if (open.has($('summary', d).textContent)) d.open = true; }); el.scrollTop = top;
  $$('[data-put]', el).forEach(b => b.onclick = () => toggle(items[b.dataset.put]));
  $$('[data-i]', el).forEach(b => b.onclick = () => { const x = items[b.dataset.i]; if (x.look) peek(...x.look, x.find || '').catch(fail); else toggle(x); });
  marks();
}
function toggle(x) { const on = page().cards.find(c => cardKey(c) === cardKey(x.card)); if (on) remove(on.id); else put(fresh(x.card)); }
// Which rows of the drawer are already on this page.
function marks() {
  const have = new Set(page().cards.map(cardKey));
  $$('.gs-list [data-put]', gs.m).forEach(b => { const x = gs.items[b.dataset.put], on = have.has(cardKey(x.card)); b.textContent = on ? '✓' : '➕'; b.classList.toggle('on', on); b.title = on ? 'On this page. Press to remove it.' : 'Add to this page'; b.setAttribute('aria-label', `${on ? 'Remove' : 'Add'} ${x.t}`); });
}
