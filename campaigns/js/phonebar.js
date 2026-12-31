// The bar along the bottom of a phone: the places people switch between while playing, one tap apart.
// At the table the player's Sheet and Dice open over the lower part of the map instead of leaving it,
// and Table puts them away again. The DM's own table on a phone has its lists there, so no bar.
import { S, $, $$, isGM, route } from './core.js';
import { chatsOpen, toggleChats } from './dock.js';

const PLAYER = [['home', '🧭', 'Home'], ['table', '🗺', 'Table'], ['character', '🧑', 'Sheet'], ['dice', '🎲', 'Dice'], ['chat', '💬', 'Chat']];
const GM = [['home', '🧭', 'Home'], ['table', '⚓', 'Run'], ['adventure', '📖', 'Guide'], ['party', '👥', 'Party'], ['chat', '💬', 'Chat']];
const SAME = { progression: 'character', powers: 'character', inventory: 'character', messages: 'chat', guided: 'adventure' };
const PANE = { character: 'sheet', dice: 'dice' };
let page = '';

const table = () => $('.vtt.player');
export function removeBar() { $('#pbar')?.remove(); document.body.classList.remove('pbar'); }

export function phoneBar(now, unread) {
  page = now;
  if (now === 'screen' || (now === 'table' && isGM())) return removeBar();
  let el = $('#pbar');
  if (!el) {
    el = Object.assign(document.createElement('nav'), { id: 'pbar' }); el.setAttribute('aria-label', 'Quick places');
    el.addEventListener('click', tap); document.body.append(el); document.body.classList.add('pbar');
  }
  el.innerHTML = (isGM() ? GM : PLAYER).map(([k, i, l]) => `<a href="${route(k)}" data-p="${k}"><span class="ic" aria-hidden="true">${i}</span>${l}${k === 'chat' && unread ? `<span class="badge">${unread > 99 ? '99+' : unread}</span>` : ''}</a>`).join('');
  mark();
}

// Which button is lit: the open chat, then what lies over the map, then the page.
function mark() {
  const at = page === 'chat' || page === 'messages' ? 'chat' : chatsOpen() ? 'chat' : page === 'table' ? Object.keys(PANE).find(k => PANE[k] === table()?.dataset.open) || 'table' : SAME[page] || page;
  $$('#pbar a').forEach(a => { const on = a.dataset.p === at; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
}

function tap(e) {
  const a = e.target.closest('a'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const k = a.dataset.p, chats = page !== 'chat' && page !== 'messages', v = page === 'table' && table();
  if (k === 'chat') { if (chats) { e.preventDefault(); toggleChats(); mark(); } return; }
  const covered = chats && chatsOpen(); if (covered) toggleChats(false);
  if (v && (k === 'table' || PANE[k])) {
    e.preventDefault();
    if (k === 'table' || (v.dataset.open === PANE[k] && !covered)) delete v.dataset.open; else $(`[data-rt=${PANE[k]}]`, v).click();
  }
  mark();
}
// Whatever opens one of the player's tools (the bar, the tabs above them, "Open my sheet" on a token) shows it.
document.addEventListener('tablepane', e => { const v = table(); if (v) { v.dataset.open = e.detail; mark(); } });
// A chat opened or closed elsewhere (a pop-up, its own title bar)
document.addEventListener('chatswin', mark);
