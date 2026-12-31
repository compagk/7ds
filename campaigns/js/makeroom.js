// The windows that float over the DM's map: the lists behind the side buttons, the dice, the creature
// card and a handout. They all end above the message bar along the bottom, wherever they are dragged.
// A chat that is opened lies over them, and nothing moves for it.
// The DM can drag them by the title. A dragged list is undocked: it keeps its own place in this browser
// and stays open beside others, until it is docked again (its button, or dropped by the side buttons).
// A window opens upward when there is no room below.
import { $, $$ } from './core.js';

const K = '7ds-gm-windows';
const put = (el, want) => { for (const [k, v] of Object.entries(want)) if (el.style[k] !== v) el.style[k] = v; };
const BAR = 45; // the message bar's height (dock.js), whether or not a chat is open
const px = n => Math.round(n) + 'px';

// docked(list): that list now has the dock to itself. changed(): a window was undocked.
// → { stop, undocked(list), toggle(window) docks or undocks it, raise(window) puts it in front }
export function makeRoom(m, { docked, changed }) {
  const map = $('.vtt-map', m), dice = $('#vdice', m), card = $('#vcard', m), view = $('#vview', m), tabs = $('.vtt-tabs', m);
  // Where the DM put things: { 'list-party': [x, y], dice: …, card: … }, as shares of the free room.
  let moved = {}; try { moved = JSON.parse(localStorage.getItem(K)) || {}; } catch { /* unreadable: start afresh */ }
  const sides = () => $$('.vtt-side', map);
  const win = el => el === dice ? { el, key: 'dice', head: '.vd-head', body: '.tool-pane' } : el === card ? { el, key: 'card', head: '.fc-head', body: '.fc-body' } : { el, key: 'list-' + el.dataset.list, head: '.vtt-sidehead', body: '.vtt-body', list: true };
  const canMove = w => innerWidth > (w.list ? 900 : 600); // (on a tablet held upright a list is a sheet along the bottom)
  const spot = el => { const w = win(el); return canMove(w) && moved[w.key]; };

  // The last window touched is in front.
  let order = [];
  const raise = el => { order = [...order.filter(x => x !== el && x.isConnected), el]; order.forEach((x, i) => put(x, { zIndex: String(5 + i) })); };

  // One button puts every window back; it is there only when there is something to put back.
  const home = Object.assign(document.createElement('button'), { type: 'button', id: 'vhome', title: 'Put every window back in its usual place', innerHTML: '<span aria-hidden="true">↺</span>Tidy up' });
  const keep = () => { if (Object.keys(moved).length) tabs.append(home); else home.remove(); try { localStorage.setItem(K, JSON.stringify(moved)); } catch { /* storage full or off */ } };

  // The room a window's top left corner has, and its height when only the title shows.
  const left0 = () => innerWidth > 900 ? 74 : 8;
  const range = (w, W, H) => { const c = getComputedStyle(w.el), hh = $(w.head, w.el).offsetHeight + parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) + 2; return { hh, xs: Math.max(1, W - 10 - w.el.offsetWidth - left0()), ys: Math.max(1, H - 18 - hh) }; };
  const share = (v, room) => Math.max(0, Math.min(1, v / room));

  function place(el, W, H, floor) {
    const w = win(el), at = spot(el); if (!at) { el.classList.remove('up'); return; }
    put(el, { right: 'auto', transform: 'none', height: 'auto', width: el === card ? px(Math.min(card.classList.contains('folded') ? 420 : 600, W - 84)) : '' });
    const { hh, xs, ys } = range(w, W, H), x0 = left0(), x = x0 + at[0] * xs;
    const y = Math.max(8, Math.min(8 + at[1] * ys, floor - hh)), b = $(w.body, el), need = el.offsetHeight + (b ? b.scrollHeight - b.clientHeight : 0);
    const below = floor - y, above = y + hh - 8, up = !el.classList.contains('mini') && need > below + 1 && above > below;
    el.classList.toggle('up', up);
    put(el, { left: px(x), top: up ? 'auto' : px(y), bottom: up ? px(H - y - hh) : 'auto', maxHeight: px(up ? above : below) });
  }

  function arrange() {
    if (!map.isConnected) return;
    const M = map.getBoundingClientRect(), H = M.height, W = M.width, all = [...sides(), dice, card];
    for (const el of sides()) { const b = $('[data-dock]', el), un = !!moved['list-' + el.dataset.list]; b.hidden = innerWidth <= 900; if (b.dataset.un !== String(un)) { b.dataset.un = un; b.textContent = un ? 'Dock' : 'Undock'; b.title = un ? 'Put this window back beside the buttons' : 'Let this window stay open while you open others'; } }
    const floor = Math.max(180, Math.min(H - 10, innerHeight - (innerWidth <= 600 ? 64 : BAR + 8) - M.top)); // how far down the map is clear of the bar
    if (innerWidth <= 600 || !W) {
      for (const el of [...all, view]) { const z = el.style.zIndex; el.removeAttribute('style'); if (el.classList.contains('vtt-side')) el.style.zIndex = z; el.classList.remove('up'); }
      put(dice, { maxHeight: px(floor - dice.offsetTop) }); map.style.removeProperty('--side'); return;
    }
    const wide = innerWidth > 900;

    // the docked list: down the left, or along the bottom on an upright tablet
    let left = wide ? 76 : 8;
    for (const el of all) if (!spot(el)) put(el, { left: '', top: '', right: '', width: '', maxHeight: '' });
    for (const side of sides()) if (!spot(side)) {
      if (wide) { const w = side.offsetWidth; put(side, { bottom: px(H - floor), height: '' }); left = 74 + w + 10; }
      else put(side, { bottom: px(H - floor), height: px(Math.min(innerHeight * 0.62, floor - 60)) });
    }
    if (map.style.getPropertyValue('--side') !== px(left)) map.style.setProperty('--side', px(left));

    // the card: at the bottom, beside the docked list; the dice: top right, down to the card or the bar
    const dw = dice.offsetWidth, dx = W - 10 - dw; let dmax = floor - dice.offsetTop;
    if (!card.hidden && !spot(card)) {
      const right = W - 10, cw = Math.min(card.classList.contains('folded') ? 420 : 600, right - left), x = Math.max(left, Math.min(right - cw, W / 2 - cw / 2));
      put(card, { left: px(x), width: px(cw), bottom: px(H - floor), transform: 'none', maxHeight: px(floor - 8) });
      if (dx < x + cw) dmax = Math.min(dmax, floor - card.offsetHeight - 8 - dice.offsetTop);
    }
    if (!spot(dice)) put(dice, { right: '10px', maxHeight: px(Math.max(100, dmax)) });
    for (const el of all) if (!el.hidden) place(el, W, H, floor);

    // a handout over the map
    if (view.hidden) return;
    put(view, { bottom: px(H - floor) });
    // Its title and buttons keep clear of the windows that lie over its left and right end.
    const V = view.getBoundingClientRect(), mid = V.left + V.width / 2, clear = { left: 0, right: 0 };
    for (const el of all) { const r = el.getBoundingClientRect(); if (!r.width || r.top > V.top + 50 || r.bottom < V.top) continue; if (r.right < mid) clear.left = Math.max(clear.left, r.right - V.left); else if (r.left > mid) clear.right = Math.max(clear.right, V.right - r.left); }
    if (V.width - clear.left - clear.right < 420) clear.left = 0; // (narrow: the buttons matter more than the title)
    for (const k of ['left', 'right']) { const v = px(12 + clear[k]); if (view.style.getPropertyValue('--' + k) !== v) view.style.setProperty('--' + k, v); }
  }
  let raf = 0; const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(arrange); };
  const sizes = new ResizeObserver(soon); for (const el of [map, dice, card]) sizes.observe(el);
  const looks = new MutationObserver(soon);
  for (const el of [card, view]) looks.observe(el, { attributes: true, attributeFilter: ['hidden', 'class'] });
  looks.observe(dice, { attributes: true, attributeFilter: ['class'] });
  // Lists come and go.
  const lists = new MutationObserver(ch => { for (const c of ch) { for (const n of c.addedNodes) if (n.nodeType === 1) sizes.observe(n); for (const n of c.removedNodes) if (n.nodeType === 1) sizes.unobserve(n); } arrange(); });
  lists.observe(map, { childList: true });
  addEventListener('resize', soon); addEventListener('scroll', soon, { passive: true }); // (scrolling the page moves the map under the bar)

  const dock = el => { delete moved[win(el).key]; keep(); docked(el.dataset.list); arrange(); };
  // Dragging: anywhere on the title, its buttons too (a press that doesn't travel is still a click).
  map.addEventListener('pointerdown', e => {
    const el = e.target.closest('.vtt-side,#vdice,#vcard'); if (!el) return;
    raise(el); const w = win(el);
    if (e.button || !e.isPrimary || !canMove(w) || !e.target.closest(w.head)) return;
    const M = map.getBoundingClientRect(), R = el.getBoundingClientRect(), r = range(w, M.width, M.height);
    const ox = R.left - M.left, oy = (el.classList.contains('up') ? R.bottom - r.hh : R.top) - M.top; let on = false, inDock = false;
    const go = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
      if (!on) { if (Math.hypot(dx, dy) < 6) return; on = true; el.classList.add('moving'); el.setPointerCapture(e.pointerId); }
      ev.preventDefault(); const s = range(w, M.width, M.height);
      moved[w.key] = [share(ox + dx - left0(), s.xs), share(oy + dy - 8, s.ys)]; soon();
      inDock = !!w.list && ox + dx < left0() + 30; map.classList.toggle('dockhere', inDock); // let go here and it docks
    };
    const end = ev => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!on) return;
      el.classList.remove('moving'); map.classList.remove('dockhere');
      if (inDock) dock(el); else { keep(); changed(); }
      const eat = c => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', eat, true); setTimeout(() => removeEventListener('click', eat, true));
    };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  home.onclick = () => { moved = {}; keep(); const top = order.filter(x => x.isConnected && x.dataset.list).pop(); if (top) docked(top.dataset.list); else changed(); arrange(); };
  keep(); arrange();
  return {
    raise, undocked: list => !!moved['list-' + list],
    toggle(el) {
      const w = win(el); if (moved[w.key]) { dock(el); return; }
      // The first free place to the right of the dock, or a step down from the others when there is none.
      const M = map.getBoundingClientRect(), s = range(w, M.width, M.height), wd = el.offsetWidth, out = sides().filter(spot);
      const taken = out.map(o => o.getBoundingClientRect()).map(r => [r.left - M.left, r.right - M.left]);
      let x = left0() + wd + 10, y = 0; const clash = () => taken.find(([a, b]) => a < x + wd && b > x);
      for (let t = clash(); t; t = clash()) x = t[1] + 10;
      if (x + wd > M.width - 10) { x = left0() + wd + 10 + out.length * 30; y = out.length * 30; }
      moved[w.key] = [share(x - left0(), s.xs), share(y, s.ys)]; keep(); changed(); arrange();
    },
    stop() { cancelAnimationFrame(raf); sizes.disconnect(); looks.disconnect(); lists.disconnect(); removeEventListener('resize', soon); removeEventListener('scroll', soon); },
  };
}
