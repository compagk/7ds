// Keeps what floats over the DM's map clear of the chat bar: the dice, the creature card, the open
// list and a handout end above the folded bar, and step aside for chats that are open.
// The DM can drag each of those windows by its title. A moved window keeps its place in this browser,
// opens upward when there is no room below, and still gives way to the chats while they are in its way.
// On phones an open chat fills the bottom of the screen and is closed again, so nothing moves there.
import { $, $$ } from './core.js';

const K = '7ds-gm-windows';

export function makeRoom(m) {
  const map = $('.vtt-map', m), side = $('.vtt-side', m), dice = $('#vdice', m), card = $('#vcard', m), view = $('#vview', m), row = $('#cdockrow');
  const put = (el, want) => { for (const [k, v] of Object.entries(want)) if (el.style[k] !== v) el.style[k] = v; };
  const px = n => Math.round(n) + 'px';
  // Where the DM put things: { 'list-party': [x, y], dice: …, card: … }, as shares of the free room.
  let moved = {}; try { moved = JSON.parse(localStorage.getItem(K)) || {}; } catch { /* unreadable: start afresh */ }
  const home = $('#vhome', m), keep = () => { home.hidden = !Object.keys(moved).length; try { localStorage.setItem(K, JSON.stringify(moved)); } catch { /* storage full or off */ } };
  const wins = [{ el: side, head: '.vtt-sidehead', body: '#vpanel', key: () => 'list-' + side.dataset.list }, { el: dice, head: '.vd-head', body: '.tool-pane', key: () => 'dice' }, { el: card, head: '.fc-head', body: '.fc-body', key: () => 'card' }];
  const canMove = el => innerWidth > (el === side ? 900 : 600); // (on a tablet held upright the list is a sheet along the bottom)
  const spot = el => canMove(el) && moved[wins.find(w => w.el === el).key()];
  // The room a window's top left corner has, and its height when only the title shows.
  const range = (w, W, H) => { const c = getComputedStyle(w.el), hh = $(w.head, w.el).offsetHeight + parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) + 2, x0 = innerWidth > 900 ? 74 : 8; return { hh, x0, xs: Math.max(1, W - 10 - w.el.offsetWidth - x0), ys: Math.max(1, H - 18 - hh) }; };
  function place(w, W, H, free, chatX) {
    const { el } = w, at = spot(el); if (!at) { el.classList.remove('up'); return; }
    put(el, { right: 'auto', transform: 'none', height: 'auto', width: el === card ? px(Math.min(card.classList.contains('folded') ? 420 : 600, W - 84)) : '' });
    const { hh, x0, xs, ys } = range(w, W, H), wd = el.offsetWidth;
    let x = x0 + at[0] * xs, floor = free(x, x + wd);
    if (floor < 260 && chatX - 10 - wd >= x0) { x = chatX - 10 - wd; floor = free(x, x + wd); } // hardly any room above the chats: beside them
    const y = Math.max(8, Math.min(8 + at[1] * ys, floor - hh)), b = $(w.body, el), need = el.offsetHeight + (b ? b.scrollHeight - b.clientHeight : 0);
    const below = floor - y, above = y + hh - 8, up = !el.classList.contains('mini') && need > below + 1 && above > below;
    el.classList.toggle('up', up);
    put(el, { left: px(x), top: up ? 'auto' : px(y), bottom: up ? px(H - y - hh) : 'auto', maxHeight: px(up ? above : below) });
  }
  function arrange() {
    if (!map.isConnected) return;
    const M = map.getBoundingClientRect(), H = M.height, W = M.width;
    if (innerWidth <= 600 || !W) {
      for (const el of [side, dice, card, view]) { el.removeAttribute('style'); el.classList.remove('up'); }
      map.style.removeProperty('--side'); return;
    }
    const wide = innerWidth > 900, open = m.querySelector('.vtt').classList.contains('panel-open');
    const chats = $$('.cwin', row).map(e => ({ r: e.getBoundingClientRect(), open: !e.classList.contains('min') })).filter(c => c.r.width && c.r.top < M.bottom)
      .map(({ r, open }) => ({ x0: r.left - M.left, x1: r.right - M.left, top: r.top - M.top, open }));
    const free = (x0, x1) => Math.min(H - 10, ...chats.filter(c => c.x1 > x0 - 6 && c.x0 < x1 + 6).map(c => c.top - 8)); // how far down a strip of the map is clear
    const chatX = Math.min(W, ...chats.filter(c => c.open).map(c => c.x0)); // where open chats begin

    // the open list: down the left, or along the bottom on an upright tablet
    let left = wide ? 76 : 8;
    for (const w of wins) if (!spot(w.el)) put(w.el, { left: '', top: '', right: '', width: '', maxHeight: '' });
    if (open && !spot(side)) {
      if (wide) { const w = side.offsetWidth; put(side, { bottom: px(H - free(74, 74 + w)), height: '' }); left = 74 + w + 10; }
      else { const f = free(0, W); put(side, { bottom: px(H - f), height: px(Math.min(innerHeight * 0.62, f - 60)) }); }
    }
    if (map.style.getPropertyValue('--side') !== px(left)) map.style.setProperty('--side', px(left));

    // the dice: top right, or left of the open chats when there is too little room above them
    const dw = dice.offsetWidth, need = dice.classList.contains('open') ? 380 : dice.offsetHeight + 8;
    let dx = W - 10 - dw;
    if (free(dx, dx + dw) < need && chatX - 10 - dw >= left) dx = chatX - 10 - dw;
    let dmax = free(dx, dx + dw) - dice.offsetTop;

    // the card: between the list and the open chats, or above the chats if that is too narrow
    if (!card.hidden && !spot(card)) {
      const full = card.classList.contains('folded') ? 420 : 600;
      let right = Math.min(W, chatX) - 10; if (right - left < 340) right = dx - 10 - left >= 340 ? dx - 10 : W - 10; // (above the chats: beside the dice if it fits)
      const cw = Math.min(full, right - left), x = Math.max(left, Math.min(right - cw, W / 2 - cw / 2)), f = free(x, x + cw);
      put(card, { left: px(x), width: px(cw), bottom: px(H - f), transform: 'none', maxHeight: px(f - 8) });
      if (dx < x + cw && dx + dw > x) dmax = Math.min(dmax, f - card.offsetHeight - 8 - dice.offsetTop);
    }
    if (!spot(dice)) put(dice, { right: px(W - dx - dw), maxHeight: px(Math.max(100, dmax)) });
    for (const w of wins) if (!w.el.hidden && (w.el !== side || open)) place(w, W, H, free, chatX);

    // a handout over the map
    if (!view.hidden) { const f = free(12, W - 12); put(view, { bottom: px(Math.max(12, f > 280 ? H - f : 12)) }); }
  }
  let raf = 0; const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(arrange); };
  const sizes = new ResizeObserver(soon); for (const el of [map, dice, card, side]) sizes.observe(el);
  const looks = new MutationObserver(soon);
  if (row) looks.observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  looks.observe(m.querySelector('.vtt'), { attributes: true, attributeFilter: ['class'] });
  for (const el of [card, view]) looks.observe(el, { attributes: true, attributeFilter: ['hidden', 'class'] });
  looks.observe(dice, { attributes: true, attributeFilter: ['class'] });
  looks.observe(side, { attributes: true, attributeFilter: ['data-list'] });
  addEventListener('resize', soon);

  // Dragging: anywhere on the title, its buttons too (a press that doesn't travel is still a click).
  for (const w of wins) w.el.addEventListener('pointerdown', e => {
    for (const o of wins) o.el.classList.toggle('front', o === w);
    if (e.button || !e.isPrimary || !canMove(w.el) || !e.target.closest(w.head)) return;
    const M = map.getBoundingClientRect(), R = w.el.getBoundingClientRect(), r = range(w, M.width, M.height), key = w.key();
    const ox = R.left - M.left, oy = (w.el.classList.contains('up') ? R.bottom - r.hh : R.top) - M.top; let on = false;
    const share = (v, room) => Math.max(0, Math.min(1, v / room));
    const go = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
      if (!on) { if (Math.hypot(dx, dy) < 6) return; on = true; w.el.classList.add('moving'); w.el.setPointerCapture(e.pointerId); }
      ev.preventDefault(); const s = range(w, M.width, M.height); moved[key] = [share(ox + dx - s.x0, s.xs), share(oy + dy - 8, s.ys)]; soon();
    };
    const end = ev => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!on) return;
      w.el.classList.remove('moving'); keep();
      const eat = c => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', eat, true); setTimeout(() => removeEventListener('click', eat, true));
    };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  home.onclick = () => { moved = {}; keep(); arrange(); };
  home.hidden = !Object.keys(moved).length; arrange();
  return () => { cancelAnimationFrame(raf); sizes.disconnect(); looks.disconnect(); removeEventListener('resize', soon); };
}
