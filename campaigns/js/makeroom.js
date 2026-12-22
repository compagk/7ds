// Keeps what floats over the DM's map clear of the chat bar: the dice, the creature card, the open
// list and a handout end above the folded bar, and step aside for chats that are open.
// On phones an open chat fills the bottom of the screen and is closed again, so nothing moves there.
import { $, $$ } from './core.js';

export function makeRoom(m) {
  const map = $('.vtt-map', m), side = $('.vtt-side', m), dice = $('#vdice', m), card = $('#vcard', m), view = $('#vview', m), row = $('#cdockrow');
  const put = (el, want) => { for (const [k, v] of Object.entries(want)) if (el.style[k] !== v) el.style[k] = v; };
  const px = n => Math.round(n) + 'px';
  function arrange() {
    if (!map.isConnected) return;
    const M = map.getBoundingClientRect(), H = M.height, W = M.width;
    if (innerWidth <= 600 || !W) {
      for (const el of [side, dice, card, view]) el.removeAttribute('style');
      map.style.removeProperty('--side'); return;
    }
    const wide = innerWidth > 900, open = m.querySelector('.vtt').classList.contains('panel-open');
    const chats = $$('.cwin', row).map(e => ({ r: e.getBoundingClientRect(), open: !e.classList.contains('min') })).filter(c => c.r.width && c.r.top < M.bottom)
      .map(({ r, open }) => ({ x0: r.left - M.left, x1: r.right - M.left, top: r.top - M.top, open }));
    const free = (x0, x1) => Math.min(H - 10, ...chats.filter(c => c.x1 > x0 - 6 && c.x0 < x1 + 6).map(c => c.top - 8)); // how far down a strip of the map is clear
    const chatX = Math.min(W, ...chats.filter(c => c.open).map(c => c.x0)); // where open chats begin

    // the open list: down the left, or along the bottom on an upright tablet
    let left = wide ? 76 : 8;
    if (open) {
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
    if (!card.hidden) {
      const full = card.classList.contains('folded') ? 420 : 600;
      let right = Math.min(W, chatX) - 10; if (right - left < 340) right = dx - 10 - left >= 340 ? dx - 10 : W - 10; // (above the chats: beside the dice if it fits)
      const cw = Math.min(full, right - left), x = Math.max(left, Math.min(right - cw, W / 2 - cw / 2)), f = free(x, x + cw);
      put(card, { left: px(x), width: px(cw), bottom: px(H - f), transform: 'none', maxHeight: px(f - 8) });
      if (dx < x + cw && dx + dw > x) dmax = Math.min(dmax, f - card.offsetHeight - 8 - dice.offsetTop);
    }
    put(dice, { right: px(W - dx - dw), maxHeight: px(Math.max(100, dmax)) });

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
  addEventListener('resize', soon); arrange();
  return () => { cancelAnimationFrame(raf); sizes.disconnect(); looks.disconnect(); removeEventListener('resize', soon); };
}
