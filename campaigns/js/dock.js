// Docked chat, along the bottom of every campaign page like a messenger bar. The "💬 Chats" tab in
// the corner lists the channels and private conversations with unread counts; each conversation
// opened from it gets its own small window beside it, which folds down to its title bar and opens
// upward again. Open windows stay open from page to page. New messages that aren't on screen pop
// up for a few seconds; clicking one opens its window.
// Everything is read through the same queries and live feed as the chat pages, so it shows
// exactly what this person may read (private messages only to their members, GM-only rolls to the GM).
import { sb, S, $, $$, esc, nameOf, isGM, fail, toast } from './core.js';
import { before } from './fresh.js';
import { nick, chatName, nickDialog, onNicks } from './nicks.js';
import { dot, crewList, fillCrew } from './online.js';

const st = { page: '', wins: [], list: false, threads: [], drafts: {} };
// Half-written messages outlive the page loading afresh after an update.
const KEPT = '7ds-dock-drafts';
const gather = () => { for (const s of $$('#cdock .cwin[data-w]')) { const t = s.querySelector('textarea'); if (t?.value) st.drafts[s.dataset.w] = t.value; } };
before.add(() => { gather(); sessionStorage.setItem(KEPT, JSON.stringify(st.drafts)); });
try { Object.assign(st.drafts, JSON.parse(sessionStorage.getItem(KEPT))); sessionStorage.removeItem(KEPT); } catch { /* nothing kept */ }
const phone = () => matchMedia('(max-width: 600px)').matches;
const key = () => '7ds-dock-' + S.camp.id;
const total = () => Object.values(S.unread.channels || {}).reduce((a, b) => a + b, 0) + Object.values(S.unread.dms || {}).reduce((a, b) => a + b, 0);
const unread = w => (w.kind === 'ch' ? S.unread.channels : S.unread.dms)?.[w.id] || 0;
const wkey = w => w.kind + ':' + w.id;
const save = () => localStorage.setItem(key(), JSON.stringify({ wins: st.wins, list: st.list }));
const maxWins = () => phone() ? 3 : Math.max(1, Math.min(3, Math.floor((innerWidth - 300) / 370)));
const title = w => w.kind === 'ch' ? '# ' + (S.channels.find(c => c.id === w.id)?.name || 'channel') : '✉️ ' + (st.threads.find(t => t.id === w.id)?.label || 'Private');
const sub = t => t?.sub ? `<small class="nick">${esc(t.sub)}</small>` : '';
// Who wrote a message, for pop-ups and alerts (the DM sees character names and their own nicknames).
const by = m => { const p = S.party.find(x => x.user_id === m.author); return m.as_name || (p ? chatName(p) : nameOf(m.author)); };
const byLine = m => by(m) + (nick(m.author) ? ` (${nick(m.author)})` : '');
const badge = n => `<span class="cdock-n" ${n ? '' : 'hidden'}>${n > 99 ? '99+' : n || ''}</span>`;

export function removeDock() { $('#cdock')?.remove(); $('#cpops')?.remove(); $('#pbar')?.remove(); document.body.classList.remove('pbar'); }

// For the bar on phones (phonebar.js): is a chat or the Chats list open, and open the list or put everything away.
export const chatsOpen = () => !!$('#cdock') && !$('#cdock').hidden && (st.list || st.wins.some(w => !w.min));
export function toggleChats(on = !chatsOpen()) { fold(); st.list = on; save(); render(); }

// Called each time a campaign page opens (its live listeners were just reset), so the open windows
// are drawn again with fresh listeners. The chat and private-message pages are the chat
// themselves, so the dock steps aside there.
export async function mountDock(page) {
  st.page = page;
  let el = $('#cdock');
  if (el && el.dataset.camp !== S.camp.id) { el.remove(); el = null; }
  if (!el) {
    el = Object.assign(document.createElement('div'), { id: 'cdock', className: 'cdock' });
    el.dataset.camp = S.camp.id;
    el.innerHTML = '<div class="cdock-row" id="cdockrow"></div>';
    document.body.append(el);
    try { const s = JSON.parse(localStorage.getItem(key())) || {}; st.wins = (s.wins || []).filter(w => w && (w.kind === 'ch' || w.kind === 'dm') && w.id); st.list = !!s.list; } catch { st.wins = []; st.list = false; }
    el.addEventListener('click', onClick);
    onNicks(el, async () => { try { st.threads = await (await import('./chat.js')).dmThreads(); } catch { return; } render(); });
  }
  el.hidden = page === 'chat' || page === 'messages';
  st.wins = st.wins.filter(w => w.kind === 'dm' || S.channels.some(c => c.id === w.id));
  gather();
  $('#cdockrow', el).innerHTML = '';
  try { st.threads = await (await import('./chat.js')).dmThreads(); } catch { st.threads = []; }
  render(true);
}

// The dock's own clicks: the Chats tab, conversation picks, folding and closing windows.
function onClick(e) {
  const b = e.target.closest('[data-dock]'); if (!b) return;
  e.preventDefault();
  const [act, kind, id] = b.dataset.dock.split(':');
  if (act === 'list') { st.list = !st.list; if (st.list && phone()) st.wins.forEach(w => { w.min = true; }); save(); render(); }
  else if (act === 'open') openWin(kind, id);
  else if (act === 'del') { const t = st.threads.find(x => x.id === id); import('./chat.js').then(c => c.deleteDm(id, t?.label)).then(ok => { if (ok) dropDm(id); }).catch(fail); }
  else if (act === 'people') import('./chat.js').then(c => c.dmPeople(id, renameDms)).catch(fail);
  else if (act === 'erase') { const c = S.channels.find(x => x.id === id); if (c) import('./erase.js').then(x => x.eraseChat(c)).catch(fail); }
  else if (act === 'find') import('./chat.js').then(c => c.findInChats()).catch(fail);
  else if (act === 'nicks') nickDialog().catch(fail);
  else if (act === 'new') import('./chat.js').then(c => c.newDm(async t => { st.threads = await c.dmThreads(); openWin('dm', t); })).catch(fail);
  else if (act === 'min') { const w = st.wins.find(x => wkey(x) === kind + ':' + id); if (w) { w.min = !w.min; if (!w.min && phone()) fold(w); save(); render(); } }
  else if (act === 'close') { st.wins = st.wins.filter(x => wkey(x) !== kind + ':' + id); save(); render(); }
}
// Someone was added to a private conversation: its name in the list and window titles follows.
export function renameDms(m) { import('./chat.js').then(async c => { if (c.isAdded(m)) { st.threads = await c.dmThreads(); render(); } }).catch(() => {}); }
// A private conversation this person deleted: off the list, and its window closes.
function dropDm(id) { st.threads = st.threads.filter(t => t.id !== id); st.wins = st.wins.filter(w => !(w.kind === 'dm' && w.id === id)); save(); render(); }
// On a phone one thing is open at a time, as a sheet along the bottom.
function fold(keep) { st.wins.forEach(w => { if (w !== keep) w.min = true; }); st.list = false; }

function openWin(kind, id) {
  let w = st.wins.find(x => x.kind === kind && x.id === id);
  if (!w) { w = { kind, id, min: false }; st.wins.push(w); while (st.wins.length > maxWins()) st.wins.shift(); }
  w.min = false;
  if (phone()) fold(w); else st.list = false;
  save(); render();
}

export function openDock(where = {}) {
  const el = $('#cdock');
  if (!el || el.hidden) { location.hash = where.thread ? `#/c/${S.camp.id}/messages/${where.thread}` : `#/c/${S.camp.id}/chat/${where.channel || ''}`; return; }
  if (where.thread) openWin('dm', where.thread);
  else if (where.channel) openWin('ch', where.channel);
  else { st.list = true; save(); render(); }
}

// Draw the bar: the Chats tab at the right, then each window. A window that is already showing
// keeps its conversation (and its live feed); a new or reopened one loads its conversation.
function render(fresh = false) {
  const row = $('#cdockrow'); if (!row) return;
  const have = new Map($$('.cwin', row).map(s => [s.dataset.w, s])), keep = new Set();
  const all = [{ list: true }, ...st.wins];
  for (const w of all) keep.add(w.list ? 'list' : wkey(w));
  for (const [k, s] of have) if (!keep.has(k)) s.remove();
  for (const [i, w] of all.entries()) {
    const k = w.list ? 'list' : wkey(w);
    let s = have.get(k);
    if (!s) {
      s = Object.assign(document.createElement('section'), { className: 'cwin' + (w.list ? ' cwin-list' : '') });
      s.dataset.w = k; s.setAttribute('role', 'dialog');
      s.innerHTML = w.list
        ? `<header class="cwin-head"><button type="button" class="cwin-t" id="cdockbtn" data-dock="list" aria-expanded="false" title="Chat and private messages">💬 <span class="cwin-name">Chats</span> ${badge(0)}</button></header><div class="cwin-body" id="cdocklist"></div>`
        : `<header class="cwin-head"><button type="button" class="cwin-t" data-dock="min:${k}" aria-expanded="true" title="Fold or open this chat"><span class="cwin-name"></span> ${badge(0)}</button>${w.kind === 'dm' ? `<button type="button" class="cwin-x cwin-people" data-dock="people:${k}"></button>` : isGM() ? `<button type="button" class="cwin-x" data-dock="erase:${k}" title="Erase messages for everyone" aria-label="Erase messages">🧹</button>` : ''}<button type="button" class="cwin-x" data-dock="close:${k}" aria-label="Close this chat">✕</button></header><div class="cwin-body"></div>`;
    }
    // In order, the Chats tab first: the row runs right to left. A window already in its place is left
    // alone, because taking it out and putting it back sends its messages to the top.
    if (row.children[i] !== s) row.insertBefore(s, row.children[i] || null);
    const open = w.list ? st.list : !w.min, drawn = !!s.dataset.drawn;
    s.classList.toggle('min', !open);
    s.querySelector('.cwin-t').setAttribute('aria-expanded', open);
    s.setAttribute('aria-label', w.list ? 'Chats' : title(w));
    if (w.list) { if (open) drawList(s.querySelector('.cwin-body')); continue; }
    s.querySelector('.cwin-name').innerHTML = (w.kind === 'dm' ? dot(st.threads.find(t => t.id === w.id)?.who || []) : '') + esc(title(w)) + (w.kind === 'dm' ? sub(st.threads.find(t => t.id === w.id)) : '');
    const pb = s.querySelector('.cwin-people');
    if (pb) { const mine = st.threads.find(t => t.id === w.id)?.created_by === S.user.id; pb.textContent = mine ? '+ 👥' : '👥'; pb.title = mine ? 'Add people to this chat' : 'People in this chat'; pb.setAttribute('aria-label', pb.title); }
    if (open && (fresh || !drawn)) { s.dataset.drawn = '1'; drawPane(w, s.querySelector('.cwin-body')); }
    else if (!open && drawn) { const t = s.querySelector('textarea'); if (t?.value) st.drafts[k] = t.value; s.querySelector('.cwin-body').innerHTML = ''; delete s.dataset.drawn; }
  }
  // (Phones: an open chat fills the bottom of the screen, so the round Chats button steps aside
  // instead of covering its message box; the chat's own title bar folds or closes it.)
  row.classList.toggle('win-open', st.wins.some(w => !w.min));
  document.dispatchEvent(new Event('chatswin'));
  dockBadge();
}

// The Chats list: conversations with new messages first (then the usual order), channels in a
// drop-down that remembers whether it was left open, private conversations always shown, and the
// chat settings behind a small Settings button in a window of their own.
const CH_OPEN = '7ds-dock-channels';
const unreadFirst = (list, counts) => list.map((x, i) => [x, i]).sort((a, b) => (!!counts?.[b[0].id] - !!counts?.[a[0].id]) || a[1] - b[1]).map(x => x[0]);
const listOrder = () => [...unreadFirst(S.channels, S.unread.channels), ...unreadFirst(st.threads, S.unread.dms)].map(x => x.id).join(',');
function drawList(body) {
  const item = (kind, x, label) => `<button type="button" class="cdock-item" data-dock="open:${kind}:${x.id}"><span>${label}</span>${badge((kind === 'ch' ? S.unread.channels : S.unread.dms)?.[x.id])}</button>`;
  const ch = unreadFirst(S.channels, S.unread.channels).map(c => item('ch', c, '# ' + esc(c.name))).join('');
  const dm = unreadFirst(st.threads, S.unread.dms).map(t => `<div class="cdock-dm">${item('dm', t, dot(t.who) + esc(t.label) + sub(t))}${S.dmDelete ? `<button type="button" class="cdock-del" data-dock="del:dm:${t.id}" title="Delete this conversation for me" aria-label="Delete ${esc(t.label)} for me">🗑</button>` : ''}</div>`).join('');
  const chNew = Object.values(S.unread.channels || {}).reduce((a, b) => a + b, 0);
  body.dataset.order = listOrder();
  body.innerHTML = `<div class="cdock-tools"><button type="button" class="small ghost" data-dock="find" title="Search every channel and your private messages">🔎 Search</button><button type="button" class="small ghost" id="cdockset" aria-expanded="${st.setOpen ? 'true' : 'false'}" aria-controls="cdocksetbox" title="Chat settings">⚙️ Settings</button></div>
    <div class="cdock-set" id="cdocksetbox" role="dialog" aria-label="Chat settings" ${st.setOpen ? '' : 'hidden'}>
      <div class="cdock-set-h"><b>Chat settings</b><button type="button" class="small ghost" id="cdocksetx" aria-label="Close the settings">✕</button></div>
      <label class="check cdock-sound"><input type="checkbox" id="cdocksound" ${soundOn() ? 'checked' : ''}> 🔔 Play a sound for new messages</label>
      ${alertsPossible() ? `<label class="check cdock-sound"><input type="checkbox" id="cdockalert" ${alertsOn() ? 'checked' : ''}> 🖥 Alert me when I'm in another app</label>` : ''}
      ${isGM() ? `<label class="check cdock-sound"><input type="checkbox" id="cdockcame" ${tellArrivals() ? 'checked' : ''}> 👋 Tell me when a player arrives</label>` : ''}
      ${alertsHelp()}
    </div>
    ${crewList()}
    <details class="cdock-chans" ${localStorage.getItem(CH_OPEN) === '0' ? '' : 'open'}><summary><h4>Channels</h4>${badge(chNew)}</summary>${ch}</details>
    <h4>Private</h4>${dm || '<p class="note">No private conversations yet.</p>'}<button type="button" class="small primary" data-dock="new">✉️ New private message</button>${isGM() ? '<button type="button" class="small ghost" data-dock="nicks" title="Give players nicknames only you see">🏷 Nicknames</button>' : ''}`;
  fillCrew(body, p => esc(chatName(p)) + (nick(p.user_id) ? ` <small class="nick">${esc(nick(p.user_id))}</small>` : ''));
  $('.cdock-chans', body).addEventListener('toggle', e => localStorage.setItem(CH_OPEN, e.target.open ? '1' : '0'));
  const setBox = $('#cdocksetbox', body), setBtn = $('#cdockset', body);
  const showSet = on => { st.setOpen = on; setBox.hidden = !on; setBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) setBox.querySelector('input')?.focus(); };
  setBtn.onclick = () => showSet(setBox.hidden);
  $('#cdocksetx', body).onclick = () => { showSet(false); setBtn.focus(); };
  setBox.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); showSet(false); setBtn.focus(); } };
  $('#cdocksound', body).onchange = e => { localStorage.setItem(SOUND, e.target.checked ? 'on' : 'off'); if (e.target.checked) chime(); };
  const cm = $('#cdockcame', body); if (cm) cm.onchange = e => localStorage.setItem(CAME, e.target.checked ? 'on' : 'off');
  const al = $('#cdockalert', body); if (al) al.onchange = async e => { e.target.checked = await setAlerts(e.target.checked); };
}

async function drawPane(w, body) {
  const k = wkey(w), draft = st.drafts[k] || ''; delete st.drafts[k];
  const box = document.createElement('div'); box.className = 'cdock-pane'; body.replaceChildren(box);
  try {
    const chat = await import('./chat.js');
    if (w.kind === 'ch') await chat.chatPage(box, w.id, { compact: true });
    else await chat.dmPage(box, w.id, { compact: true });
  } catch (x) { fail(x); }
  const ta = body.querySelector('textarea'); if (ta && draft) ta.value = draft;
  dockBadge();
}

export function dockBadge() {
  const row = $('#cdockrow'); if (!row) return;
  const set = (b, n) => { if (!b) return; b.hidden = !n; b.textContent = n > 99 ? '99+' : n || ''; };
  set($('.cwin-list .cwin-head .cdock-n', row), total());
  for (const w of st.wins) set($(`.cwin[data-w="${wkey(w)}"] .cwin-head .cdock-n`, row), unread(w));
  for (const b of $$('.cdock-item', row)) { const [, kind, id] = b.dataset.dock.split(':'); set($('.cdock-n', b), (kind === 'ch' ? S.unread.channels : S.unread.dms)?.[id] || 0); }
  // New messages move their conversation to the top of the open Chats list.
  const lb = $('.cwin-list:not(.min) .cwin-body', row);
  if (lb && lb.dataset.order && lb.dataset.order !== listOrder() && !lb.contains(document.activeElement)) drawList(lb);
  set($('.cdock-chans > summary .cdock-n', row), Object.values(S.unread.channels || {}).reduce((a, b) => a + b, 0));
  // A private conversation someone else started: learn its name for the list and window titles.
  const missing = Object.keys(S.unread.dms || {}).some(id => !st.threads.some(t => t.id === id));
  if (missing && !st.loading) { st.loading = true; import('./chat.js').then(c => c.dmThreads()).then(t => { st.threads = t; st.loading = false; render(); }).catch(() => { st.loading = false; }); }
}

// A message on screen right now (an open chat for that channel or conversation) needs no pop-up.
export function showing(sel) { return [...document.querySelectorAll(sel)].some(x => x.offsetParent && document.visibilityState === 'visible'); }

function popUp(p) {
  let box = $('#cpops');
  if (!box) { box = Object.assign(document.createElement('div'), { id: 'cpops', className: 'cpops' }); document.body.append(box); }
  box.append(p); while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => p.remove(), 7000);
}
export function popMessage(m, { dm = false } = {}) {
  // Already on screen: no pop-up, but still a chime if the person is in another window or app.
  if (showing(dm ? `[data-dmview="${m.thread_id}"]` : `[data-chview="${m.channel_id}"]`)) { if (!document.hasFocus()) { if (soundOn()) chime(); desktopAlert(m, dm); } return false; }
  const ch = !dm && S.channels.find(c => c.id === m.channel_id);
  const p = Object.assign(document.createElement('button'), { type: 'button', className: 'cpop' });
  p.innerHTML = `<b>${dm ? '✉️ ' : ''}${esc(by(m))}</b>${nick(m.author) ? ` <small class="nick">${esc(nick(m.author))}</small>` : ''}${ch ? ` <span class="note">in #${esc(ch.name)}</span>` : dm ? ' <span class="note">private</span>' : ''}<span class="cpop-t">${esc(String(m.body || (m.attachment_path ? '📎 Attachment' : '')).slice(0, 140))}</span>`;
  p.onclick = () => { p.remove(); openDock(dm ? { thread: m.thread_id } : { channel: m.channel_id }); };
  popUp(p);
  attention(m, dm);
  return true;
}

// A small note for the DM when a player opens the campaign. A click opens the Chats list.
const CAME = '7ds-chat-arrivals';
const tellArrivals = () => localStorage.getItem(CAME) !== 'off';
export function popArrival(id) {
  const who = S.party.find(p => p.user_id === id && p.status === 'active'); if (!who || !tellArrivals()) return;
  const p = Object.assign(document.createElement('button'), { type: 'button', className: 'cpop cpop-came' });
  p.innerHTML = `${dot(id)}<b>${esc(chatName(who))}</b>${nick(id) ? ` <small class="nick">${esc(nick(id))}</small>` : ''} just arrived`;
  p.onclick = () => { p.remove(); openDock(); };
  popUp(p);
}

// ---------------------------------------------------------------- getting attention
// Alerts from the computer itself (the corner pop-ups of macOS and Windows, or the phone's
// notification shade on Android) for people who turn them on. They show while this site is open
// somewhere in the browser and the person is looking at another tab, window or app. Clicking one
// brings the site back with that conversation open.
const ALERTS = '7ds-chat-alerts';
export const alertsPossible = () => 'Notification' in window;
// People who allowed notifications before this switch existed keep getting them.
export const alertsOn = () => alertsPossible() && Notification.permission === 'granted' && localStorage.getItem(ALERTS) !== 'off';
export async function setAlerts(on) {
  if (!alertsPossible()) return false;
  if (!on) { localStorage.setItem(ALERTS, 'off'); await pushOff(); return false; }
  const r = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (r !== 'granted') { toast(r === 'denied' ? 'Notifications are blocked for this site. Allow them in the browser\'s site settings (the icon left of the address), then try again.' : 'Notifications were not turned on.', { err: r === 'denied' }); return false; }
  localStorage.setItem(ALERTS, 'on'); await pushSync(true); return true;
}

// Push: alerts that reach this device even when the site is closed (and on phones, which pause
// pages in the background). The browser gives an address; the server sends each new message there
// for the people who may read it. iPhones allow it only for the site added to the Home Screen.
// VAPID_PUBLIC is the server's public key (the private half is kept in the database's Vault).
const VAPID_PUBLIC = 'BPXGvtF82txH_7RqJtXr2H4vjG39L9RpLb8WlbeY3oDmfiGeakAD_m-mWhctN-t4y_-YntWX-GMNas-lJb9BeLo';
const vapid = () => window.SEVENDS_CONFIG?.vapid ?? VAPID_PUBLIC;
const PUSHED = '7ds-push-on';
export const pushPossible = () => !!vapid() && 'serviceWorker' in navigator && 'PushManager' in window;
// Setup steps shown under the alert switch, for this kind of device first.
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export function alertsHelp() {
  const ios = '<li><b>iPhone or iPad:</b> open the site in Safari, tap Share (the square with an arrow), then <b>Add to Home Screen</b>. Open the site from that new icon, then tick the box and tap Allow.</li>';
  const other = '<li><b>Android phone or computer:</b> tick the box, then tap or click <b>Allow</b> when the browser asks.</li>';
  const here = isIOS() ? (navigator.standalone ? '<li><b>On this iPhone:</b> you opened the site from the Home Screen, so just tick the box and tap Allow.</li>' : ios) : other;
  return `<details class="cdock-help"${needsHomeScreen() && vapid() ? ' open' : ''}><summary>How to get alerts on this device</summary><ul>${here}${isIOS() ? other : ios}
    <li>Each device is set up on its own. On a phone set to vibrate, alerts buzz like any app's. The dice feed never sends alerts.</li>
    <li>Said no by mistake? Allow notifications for this site in the browser's settings (on a computer, the icon left of the address), then tick the box again.</li></ul></details>`;
}
export const needsHomeScreen = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && !('PushManager' in window);
const pushOn = () => localStorage.getItem(PUSHED) === 'on';
const keyBytes = k => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
// Makes sure this browser's address is saved for whoever is signed in (or, with ask, creates it).
async function pushSync(ask) {
  if (!pushPossible() || !S.user) return false;
  try {
    const r = await swReg() || await navigator.serviceWorker.ready;
    let sub = await r.pushManager.getSubscription();
    if (!sub && ask) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapid()) });
    if (!sub) { localStorage.removeItem(PUSHED); return false; }
    const j = sub.toJSON();
    const { error } = await sb.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    localStorage.setItem(PUSHED, 'on'); return true;
  } catch (e) { console.warn('push', e); localStorage.removeItem(PUSHED); return false; }
}
// Called when alerts are switched off or the person signs out: this device stops getting them.
export async function pushOff() {
  localStorage.removeItem(PUSHED);
  try {
    const r = await navigator.serviceWorker?.getRegistration(new URL('./', location.href).href); const sub = await r?.pushManager?.getSubscription();
    if (sub) { try { await sb.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }); } catch (e) { } await sub.unsubscribe(); }
  } catch (e) { }
}
// Android's Chrome shows notifications only through a service worker; it also handles the click.
let reg = null;
function swReg() {
  if (reg || !('serviceWorker' in navigator)) return reg;
  reg = navigator.serviceWorker.register('sw.js').catch(() => null);
  return reg;
}
// Registered for everyone: besides alerts, it keeps the site's files in step after an update (sw.js).
swReg();
if (alertsOn()) setTimeout(() => pushSync(false), 3000);
navigator.serviceWorker?.addEventListener('message', e => {
  const d = e.data || {}; if (d.type !== 'open-chat') return;
  const camp = /^#\/c\/([0-9a-f-]{36})/.exec(d.route || '')?.[1];
  if (camp && camp !== S.camp?.id) { location.hash = d.route; return; } // (a message from another campaign)
  openDock(d.dm ? { thread: d.id } : { channel: d.id });
});
async function desktopAlert(m, dm) {
  if (!alertsOn() || (document.visibilityState === 'visible' && document.hasFocus())) return;
  if (pushOn()) return; // (the push alert for this message is on its way and shows the same thing)
  const ch = !dm && S.channels.find(c => c.id === m.channel_id);
  const who = byLine(m), mention = !dm && (m.mentions || []).includes(S.user.id);
  const title = dm ? `✉️ ${who} (private)` : mention ? `${who} mentioned you in #${ch?.name || 'chat'}` : `${who} in #${ch?.name || 'chat'}`;
  const id = dm ? m.thread_id : m.channel_id;
  const opts = { body: `${S.camp?.name ? S.camp.name + ': ' : ''}${String(m.body || '').slice(0, 160)}`, icon: new URL('../assets/art/compass.jpg', location.href).href,
    tag: `7ds-${id}`, renotify: true, data: { url: location.href, id, dm } };
  try {
    const n = new Notification(title, opts);
    n.onclick = () => { window.focus(); n.close(); openDock(dm ? { thread: id } : { channel: id }); };
  } catch (e) { // (Android: only through the service worker)
    try { const r = await swReg(); await (r || await navigator.serviceWorker.ready).showNotification(title, opts); } catch (e2) { }
  }
}

// While the site's browser tab is in the background, a new message makes the tab blink (its title
// and a red dot on its icon) until the person comes back. A short chime plays too, for people who
// turned the sound on in the Chats list (off unless they do; it is remembered in this browser).
const SOUND = '7ds-chat-sound';
const blink = { n: 0, timer: 0, title: '', icon: '' };
let audio = null;
export const soundOn = () => localStorage.getItem(SOUND) === 'on';
function iconLink() { return document.querySelector('link[rel~="icon"]'); }
function dotIcon() {
  const c = Object.assign(document.createElement('canvas'), { width: 32, height: 32 }), g = c.getContext('2d');
  // the logo: a d20 that is also a map pin
  g.fillStyle = '#d96d10'; g.fill(new Path2D('M16 1L26 7V19L16 31L6 19V7Z'));
  g.fillStyle = '#ffab57'; g.fill(new Path2D('M16 1L26 7L16 6L6 7Z')); g.fillStyle = '#120c08'; g.beginPath(); g.arc(16, 13, 3, 0, 7); g.fill();
  g.fillStyle = '#d33'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(24, 8, 7, 0, 7); g.fill(); g.stroke();
  return c.toDataURL('image/png');
}
function attention(m, dm) {
  if (soundOn()) chime();
  desktopAlert(m, dm);
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  blink.n++;
  if (blink.timer) return;
  blink.title = document.title; blink.icon = iconLink()?.href || '';
  const dot = dotIcon(), who = byLine(m);
  let on = false;
  blink.timer = setInterval(() => {
    on = !on;
    document.title = on ? `(${blink.n}) ${dm ? '✉️' : '💬'} ${who} wrote` : blink.title;
    const l = iconLink(); if (l) l.href = on ? dot : blink.icon;
  }, 1000);
}
function calm() {
  if (!blink.timer) return;
  clearInterval(blink.timer); blink.timer = 0; blink.n = 0;
  document.title = blink.title; const l = iconLink(); if (l && blink.icon) l.href = blink.icon;
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') calm(); });
addEventListener('focus', calm);

// The chime is a short sound file made here (two soft notes), played through an audio element:
// phones mute page sound made the other way while the ringer switch is on silent. Browsers only
// let a page play sound once the person has tapped or clicked on it, so the first tap (or turning
// the sound on) unlocks it.
let unlocked = false;
function chimeFile() {
  const rate = 22050, len = Math.floor(rate * 0.55), data = new Int16Array(len);
  for (const [f, at] of [[880, 0], [1320, 0.13]]) {
    const a = Math.floor(at * rate);
    for (let i = a; i < len; i++) { const t = (i - a) / rate, env = Math.min(1, t / 0.015) * Math.exp(-t * 9); data[i] += Math.max(-32000, Math.min(32000, Math.sin(2 * Math.PI * f * t) * env * 17000)); }
  }
  const buf = new ArrayBuffer(44 + len * 2), v = new DataView(buf), w = (o, str) => [...str].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, len * 2, true);
  new Int16Array(buf, 44).set(data);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function player() { if (!audio) { audio = new Audio(chimeFile()); audio.preload = 'auto'; } return audio; }
function unlock() {
  if (unlocked || !soundOn()) return;
  const a = player(); a.muted = true;
  a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; unlocked = true; }).catch(() => { a.muted = false; });
}
export function chime() {
  try { const a = player(); a.muted = false; a.currentTime = 0; a.play().then(() => { unlocked = true; }).catch(() => {}); } catch { /* no sound available */ }
}
addEventListener('pointerdown', unlock, { capture: true });
addEventListener('keydown', unlock, { capture: true });

// Phones: keep the open chat above the on-screen keyboard (iPhones lay the keyboard over the page
// instead of shrinking it), so the message box stays in sight while typing.
if (window.visualViewport) {
  const vv = window.visualViewport;
  const fit = () => { const r = document.documentElement.style; r.setProperty('--vvh', vv.height + 'px'); r.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
}
