// Who has this campaign open right now, shown as a dot by their name in the chats: green = online,
// amber = away (every window they have open has been out of sight for a while), grey = offline.
// The live connection keeps the list (Supabase Presence), so nothing is saved in the database: each
// window reports itself when it connects, and the server drops it when it closes or loses its connection.
import { S, $$, esc } from './core.js';

const AWAY = 5 * 60e3;  // out of sight this long = away
const GRACE = 6000;     // a page that loads again is gone for a moment; that is not going offline
const WORD = { on: 'Online', away: 'Away', off: 'Offline' };
let ch = null, seen = new Map(), away = false, awayT, goneT;

export const statusOf = id => seen.get(id) || 'off';
const rank = id => ['on', 'away', 'off'].indexOf(statusOf(id));
const others = () => S.party.filter(p => p.status === 'active' && p.user_id !== S.user.id);

// The dot for one person, or for the other people in a private chat (green when any of them is online).
const best = ids => [...ids].sort((a, b) => rank(a) - rank(b))[0];
const called = id => { const p = S.party.find(x => x.user_id === id); return p?.char_name || p?.display_name || 'Former member'; };
const says = ids => ids.length > 1 ? ids.map(id => `${called(id)}: ${WORD[statusOf(id)].toLowerCase()}`).join(', ') : WORD[statusOf(ids[0])];
export function dot(ids) {
  ids = [ids].flat().filter(id => id && id !== S.user.id); if (!ids.length) return '';
  return `<span class="ondot" role="img" data-on="${ids.join(' ')}" data-s="${statusOf(best(ids))}" title="${esc(says(ids))}" aria-label="${esc(says(ids))}"></span>`;
}

// "Who's here": everyone else in the campaign, whoever is online first. name(p) gives the HTML of a name.
const count = () => { const n = others().filter(p => statusOf(p.user_id) === 'on').length; return n ? `${n} online` : 'nobody else online'; };
const rows = name => others().map((p, i) => [p, i]).sort((a, b) => rank(a[0].user_id) - rank(b[0].user_id) || a[1] - b[1]).map(([p]) => `<li>${dot(p.user_id)}<span>${name(p)}</span></li>`).join('');
const lists = new WeakMap();
export const crewList = () => '<div class="oncrew"></div>';
export function fillCrew(root, name) {
  const el = root.querySelector('.oncrew'); if (!el) return;
  lists.set(el, name); drawCrew(el);
}
function drawCrew(el) {
  const name = lists.get(el); if (!name) return;
  el.innerHTML = others().length ? `<h4>Who's here · ${count()}</h4><ul>${rows(name)}</ul>` : '';
}

// The dots already on the page change in place, so no chat is redrawn for it.
export function show() {
  if (!S.camp) return;
  for (const d of $$('[data-on]')) { const ids = d.dataset.on.split(' '), t = says(ids); d.dataset.s = statusOf(best(ids)); d.title = t; d.setAttribute('aria-label', t); }
  $$('.oncrew').forEach(drawCrew);
}

function read(now) {
  const next = new Map();
  for (const [id, wins] of Object.entries(ch?.presenceState() || {})) next.set(id, wins.some(w => !w.away) ? 'on' : 'away');
  let gone = false;
  if (!now) for (const [id, s] of seen) if (!next.has(id)) { next.set(id, s); gone = true; }
  clearTimeout(goneT); if (gone) goneT = setTimeout(() => read(true), GRACE);
  seen = next; show();
}

const report = () => ch?.track({ away }).catch(() => {});
// Called while the campaign's live channel is made; what it returns hears how the connection goes.
export function watchOnline(channel) {
  ch = channel; seen = new Map(); clearTimeout(goneT);
  channel.on('presence', { event: 'sync' }, () => { if (ch === channel) read(); });
  return status => {
    if (ch !== channel) return;
    if (status === 'SUBSCRIBED') report(); // (after every reconnection too)
    else { clearTimeout(goneT); seen = new Map(); show(); } // not connected: nobody can be said to be online
  };
}

function sight() {
  clearTimeout(awayT);
  if (document.hidden) awayT = setTimeout(() => { away = true; report(); }, window.SEVENDS_CONFIG?.away ?? AWAY);
  else if (away) { away = false; report(); }
}
document.addEventListener('visibilitychange', sight); sight();
