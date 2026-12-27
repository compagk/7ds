// The site's right-click menu. items: { label, run, danger, keep } or '-' for a line; keep leaves it open.
import { $, $$, esc, fail } from './core.js';

export function closeMenu() { $('#vctx')?.remove(); removeEventListener('pointerdown', menuAway, true); removeEventListener('keydown', menuKey, true); }
function menuAway(e) { if (!e.target.closest('#vctx')) closeMenu(); }
function menuKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const items = $$('#vctx [role=menuitem]').filter(b => b.offsetParent), i = items.indexOf(document.activeElement);
  e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
}
export function showMenu(cx, cy, title, items) {
  closeMenu();
  const m = Object.assign(document.createElement('div'), { id: 'vctx', className: 'vctx' });
  m.setAttribute('role', 'menu'); m.setAttribute('aria-label', title);
  m.innerHTML = `<div class="vctx-t">${esc(title)}</div>` + items.map((it, i) => it === '-' ? '<hr>' : `<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'danger' : ''}">${esc(it.label)}</button>`).join('');
  ($$('dialog[open]').pop() || document.body).append(m); // a dialog covers everything outside it
  place(m, cx, cy);
  // After a press and hold the lifted finger sends a click to whatever is under it, which may be the
  // new menu: an item only counts once a press started inside the menu (keyboard use always counts).
  let armed = false; m.addEventListener('pointerdown', () => { armed = true; });
  $$('[data-i]', m).forEach(b => b.onclick = async e => { if (!armed && e.detail) return; const it = items[+b.dataset.i]; if (!it.keep) closeMenu(); try { await it.run(b); } catch (x) { fail(x); } });
  addEventListener('pointerdown', menuAway, true); addEventListener('keydown', menuKey, true);
  $('[role=menuitem]', m)?.focus();
  return m;
}
export function place(m, cx, cy) {
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(cx, innerWidth - r.width - 4)) + 'px'; m.style.top = Math.max(4, Math.min(cy, innerHeight - r.height - 4)) + 'px';
}

// ---------------------------------------------------------------- the browser's own menu
// On the table and on our menu a right-click never brings up the browser's menu. It stays where it is
// of use: in boxes to type in, on links, and with Shift.
const OWN = 'input,textarea,select,[contenteditable],a[href]';
let dragged = false; // a right-drag that turns or moves the 3D view may end on a list or the chat, where Windows then asks for a menu
addEventListener('pointerdown', e => { dragged = (e.button === 2 || (e.button === 0 && e.ctrlKey)) && !!e.target.closest?.('.v3d-canvas'); }, true);
addEventListener('contextmenu', e => {
  const stray = dragged && !e.target.closest?.('.v3d-canvas'); dragged = false;
  if (stray) { e.preventDefault(); e.stopPropagation(); }
}, true);
addEventListener('contextmenu', e => { if (!e.shiftKey && e.target.closest?.('.vtt,#vctx') && !e.target.closest(OWN)) e.preventDefault(); });
