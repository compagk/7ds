// Who has this campaign open right now, shown as a dot by their name in the chats: green = online,
// amber = away (every window they have open has been out of sight for a while), grey = offline.
// The live connection keeps the list (Supabase Presence), so nothing is saved in the database: each
// window reports itself when it connects, and the server drops it when it closes or loses its connection.
import { sb, S, $$, esc, emit, ago, dialog } from './core.js';

const AWAY = 5 * 60e3;  // out of sight this long = away
const GRACE = 6000;     // a page that loads again is gone for a moment; that is not going offline
const WORD = { on: 'Online', away: 'Away', off: 'Offline' };
const BACK = 10 * 60e3; // gone for less than this and back again is not "arriving"
const MARK = 4 * 60e3;  // how often the server is told this person is still here
let ch = null, seen = new Map(), away = false, awayT, goneT;
let first = true, camp = null; // first: the list is new, so whoever is on it was here before us
const here = new Map(); // when each person was last on the list, as seen from this window
const last = new Map(); // when each was last here, as the server knows

// How many windows are connected to this campaign, all people together (0 = not known yet).
export const windowsHere = () => Object.values(ch?.presenceState?.() || {}).reduce((n, w) => n + w.length, 0);
export const statusOf = id => seen.get(id) || 'off';
const rank = id => ['on', 'away', 'off'].indexOf(statusOf(id));
const others = () => S.party.filter(p => p.status === 'active' && p.user_id !== S.user.id);

// The dot for one person, or for the other people in a private chat (green when any of them is online).
const best = ids => [...ids].sort((a, b) => rank(a) - rank(b))[0];
const called = id => { const p = S.party.find(x => x.user_id === id); return p?.char_name || p?.display_name || 'Former member'; };
const lastHere = id => statusOf(id) === 'off' && last.has(id) ? ago(new Date(last.get(id)).toISOString()) : '';
const word = id => WORD[statusOf(id)] + (lastHere(id) ? `, last here ${lastHere(id)}` : '');
const says = ids => ids.length > 1 ? ids.map(id => `${called(id)}: ${word(id).toLowerCase()}`).join(', ') : word(ids[0]);
export function dot(ids) {
  ids = [ids].flat().filter(id => id && id !== S.user.id); if (!ids.length) return '';
  return `<span class="ondot" role="img" data-on="${ids.join(' ')}" data-s="${statusOf(best(ids))}" title="${esc(says(ids))}" aria-label="${esc(says(ids))}"></span>`;
}

// "Who's here": everyone else in the campaign, whoever is online first. name(p) gives the HTML of a name.
const count = () => { const n = others().filter(p => statusOf(p.user_id) === 'on').length; return n ? `${n} online` : 'nobody else online'; };
const rows = name => others().map((p, i) => [p, i]).sort((a, b) => rank(a[0].user_id) - rank(b[0].user_id) || a[1] - b[1]).map(([p]) => `<li>${dot(p.user_id)}<span>${name(p)}${lastHere(p.user_id) ? ` <small class="note">last here ${esc(lastHere(p.user_id))}</small>` : ''}</span></li>`).join('');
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

// At the table: a button that says how many are here, and opens the list.
export const hereButton = () => '<button type="button" class="small onhere" title="Who is here"></button>';
export function wireHere(root) {
  const b = root.querySelector('.onhere'); if (!b) return;
  drawHere(b);
  b.onclick = () => { const d = dialog(`${crewList()}<div class="row end"><button type="button" onclick="this.closest('dialog').close()">Close</button></div>`); fillCrew(d, p => esc(p.char_name ? `${p.char_name} (${p.display_name})` : p.display_name) + (p.role === 'gm' ? ' · Dungeon Master' : '')); };
}
function drawHere(b) {
  const all = others(), n = all.filter(p => statusOf(p.user_id) !== 'off').length;
  b.hidden = !all.length; b.innerHTML = `<span class="ondot" data-s="${n ? 'on' : 'off'}" aria-hidden="true"></span><span>${n} of ${all.length}<span class="lbl"> here</span></span>`;
}

// The dots already on the page change in place, so no chat is redrawn for it.
export function show() {
  if (!S.camp) return;
  for (const d of $$('[data-on]')) { const ids = d.dataset.on.split(' '), t = says(ids); d.dataset.s = statusOf(best(ids)); d.title = t; d.setAttribute('aria-label', t); }
  $$('.oncrew').forEach(drawCrew); $$('.onhere').forEach(drawHere);
}

function read(now) {
  const next = new Map();
  for (const [id, wins] of Object.entries(ch?.presenceState() || {})) next.set(id, wins.some(w => !w.away) ? 'on' : 'away');
  let gone = false;
  if (!now) for (const [id, s] of seen) if (!next.has(id)) { next.set(id, s); gone = true; }
  clearTimeout(goneT); if (gone) goneT = setTimeout(() => read(true), GRACE);
  const t = Date.now(), came = first ? [] : [...next.keys()].filter(id => !seen.has(id) && id !== S.user?.id && t - (here.get(id) || 0) > BACK);
  if (now) for (const id of seen.keys()) if (!next.has(id)) last.set(id, t);
  for (const id of new Set([...seen.keys(), ...next.keys()])) here.set(id, t);
  first = false; seen = next; show();
  for (const id of came) emit('arrived', id);
}

// Tells the server this person is here and learns when the others last were. Until the database has
// this (migration last_here), offline people show without a time.
let noSeen = false;
async function mark() {
  if (noSeen || away || !S.camp || !S.user) return;
  const cid = S.camp.id, { data, error } = await sb.rpc('seen', { p_campaign: cid });
  if (error) { if (error.code === 'PGRST202') noSeen = true; return; }
  if (S.camp?.id !== cid) return;
  for (const r of data) last.set(r.user_id, Math.max(+new Date(r.seen_at), last.get(r.user_id) || 0));
  show();
}
setInterval(() => mark().catch(() => {}), MARK);

const report = () => ch?.track({ away }).catch(() => {});
// Called while the campaign's live channel is made; what it returns hears how the connection goes.
export function watchOnline(channel) {
  ch = channel; seen = new Map(); first = true; clearTimeout(goneT);
  if (camp !== S.camp.id) { camp = S.camp.id; here.clear(); last.clear(); }
  channel.on('presence', { event: 'sync' }, () => { if (ch === channel) read(); });
  return status => {
    if (ch !== channel) return;
    if (status === 'SUBSCRIBED') { report(); mark().catch(() => {}); } // (after every reconnection too)
    else { clearTimeout(goneT); seen = new Map(); first = true; show(); } // not connected: nobody can be said to be online
  };
}

function sight() {
  clearTimeout(awayT);
  if (document.hidden) awayT = setTimeout(() => { away = true; report(); }, window.SEVENDS_CONFIG?.away ?? AWAY);
  else if (away) { away = false; report(); }
}
document.addEventListener('visibilitychange', sight); sight();
