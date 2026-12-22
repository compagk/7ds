// Floating chat: a 💬 button with an unread count that stays in the corner on every campaign page,
// opening a small window with the campaign channels and private messages. New messages that
// aren't already on screen pop up for a few seconds; clicking one opens it here.
// Everything is read through the same queries and live feed as the chat pages, so it shows
// exactly what this person may read (private messages only to their members, GM-only rolls to the GM).
import { S, $, esc, nameOf } from './core.js';

const POS_KEY = '7ds-dock-pos';
const st = { open: false, tab: 'chat', channel: null, thread: null, page: '' };
const total = () => Object.values(S.unread.channels || {}).reduce((a, b) => a + b, 0) + Object.values(S.unread.dms || {}).reduce((a, b) => a + b, 0);

export function removeDock() { $('#cdock')?.remove(); $('#cpops')?.remove(); st.open = false; }

// Called each time a campaign page opens (its live listeners were just reset), so the open
// window is drawn again with fresh listeners. The chat and private-message pages are the chat
// themselves, so the dock steps aside there.
export function mountDock(page) {
  st.page = page;
  let el = $('#cdock');
  if (!el) {
    el = Object.assign(document.createElement('div'), { id: 'cdock', className: 'cdock' });
    el.innerHTML = `<button type="button" class="cdock-btn" id="cdockbtn" aria-expanded="false" title="Chat and private messages">💬 <span class="cdock-n" hidden></span></button>
      <section class="cdock-win" id="cdockwin" hidden role="dialog" aria-label="Chat">
        <header class="cdock-head" id="cdockhead"><nav class="tabs"><a href="#" data-dt="chat">💬 Chat</a><a href="#" data-dt="dm">✉️ Private</a></nav><span class="spacer"></span><button type="button" class="small" id="cdockx" aria-label="Close chat">✕</button></header>
        <div class="cdock-body" id="cdockbody"></div></section>`;
    document.body.append(el);
    $('#cdockbtn', el).onclick = () => toggle(!st.open);
    $('#cdockx', el).onclick = () => toggle(false);
    el.querySelectorAll('[data-dt]').forEach(a => a.onclick = e => { e.preventDefault(); st.tab = a.dataset.dt; draw(); });
    drag(el);
  }
  el.hidden = page === 'chat' || page === 'messages';
  el.classList.toggle('on-table', page === 'table');
  dockBadge();
  if (st.open && !el.hidden) draw(); else if (el.hidden) toggle(false);
}

export function dockBadge() {
  const n = total(), b = $('#cdock .cdock-n'); if (!b) return;
  b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
}

export function openDock(where = {}) {
  if (where.channel) { st.tab = 'chat'; st.channel = where.channel; }
  if (where.thread) { st.tab = 'dm'; st.thread = where.thread; }
  const el = $('#cdock'); if (!el) return;
  if (el.hidden) { location.hash = where.thread ? `#/c/${S.camp.id}/messages/${where.thread}` : `#/c/${S.camp.id}/chat/${where.channel || ''}`; return; }
  toggle(true);
}

function toggle(on) {
  const el = $('#cdock'); if (!el) return;
  st.open = on; $('#cdockwin', el).hidden = !on; $('#cdockbtn', el).setAttribute('aria-expanded', on);
  if (on) draw(); else $('#cdockbody', el).innerHTML = '';
}

async function draw() {
  const el = $('#cdock'), body = $('#cdockbody', el); if (!el || !st.open) return;
  el.querySelectorAll('[data-dt]').forEach(a => a.classList.toggle('on', a.dataset.dt === st.tab));
  // Keep what was being typed when the window is drawn again.
  const draft = body.querySelector('textarea')?.value || '';
  const box = document.createElement('div'); box.className = 'cdock-pane'; body.replaceChildren(box);
  const chat = await import('./chat.js');
  if (st.tab === 'chat') await chat.chatPage(box, st.channel || S.channels[0]?.id, { compact: true, onChannel: id => { st.channel = id; } });
  else await chat.dmPage(box, st.thread, { compact: true, onThread: id => { st.thread = id; } });
  const ta = body.querySelector('textarea'); if (ta && draft) ta.value = draft;
  dockBadge();
}

// A message on screen right now (an open chat for that channel or conversation) needs no pop-up.
export function showing(sel) { return [...document.querySelectorAll(sel)].some(x => x.offsetParent && document.visibilityState === 'visible'); }

export function popMessage(m, { dm = false } = {}) {
  if (showing(dm ? `[data-dmview="${m.thread_id}"]` : `[data-chview="${m.channel_id}"]`)) return false;
  let box = $('#cpops');
  if (!box) { box = Object.assign(document.createElement('div'), { id: 'cpops', className: 'cpops' }); document.body.append(box); }
  const ch = !dm && S.channels.find(c => c.id === m.channel_id);
  const p = Object.assign(document.createElement('button'), { type: 'button', className: 'cpop' });
  p.innerHTML = `<b>${dm ? '✉️ ' : ''}${esc(m.as_name || nameOf(m.author))}</b>${ch ? ` <span class="note">in #${esc(ch.name)}</span>` : dm ? ' <span class="note">private</span>' : ''}<span class="cpop-t">${esc(String(m.body || (m.attachment_path ? '📎 Attachment' : '')).slice(0, 140))}</span>`;
  p.onclick = () => { p.remove(); openDock(dm ? { thread: m.thread_id } : { channel: m.channel_id }); };
  box.append(p); while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => p.remove(), 7000);
  return true;
}

// The window can be dragged by its header; where it was left is remembered in this browser.
function drag(el) {
  const win = $('#cdockwin', el), head = $('#cdockhead', el);
  const put = (x, y) => { x = Math.max(4, Math.min(innerWidth - 120, x)); y = Math.max(4, Math.min(innerHeight - 60, y)); Object.assign(win.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' }); };
  try { const p = JSON.parse(localStorage.getItem(POS_KEY)); if (p) put(p.x, p.y); } catch { }
  head.onpointerdown = e => {
    if (e.target.closest('a,button')) return;
    const r = win.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    head.onpointermove = ev => put(ev.clientX - dx, ev.clientY - dy);
    head.onpointerup = () => { head.onpointermove = head.onpointerup = null; const q = win.getBoundingClientRect(); localStorage.setItem(POS_KEY, JSON.stringify({ x: q.left, y: q.top })); };
  };
}
