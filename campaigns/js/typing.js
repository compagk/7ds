// "Ari is typing…" under a chat. Each window tells the others while something is being written; nothing
// is saved. A channel's word goes over the campaign's live connection. A private chat has a connection
// of its own, named after the chat, so only the people in it can know of it.
import { sb, S, $$, esc, on } from './core.js';

const EVERY = 2500, LASTS = 5000; // said again this often; forgotten after this long without a word
const busy = new Map();  // place → Map(user → when it is forgotten); a place is 'ch:<id>' or 'dm:<id>'
const lines = new Map(); // private chats listened to: thread → { ch, el }
let nameOfWriter = p => p.display_name;
export const setTypingName = fn => { nameOfWriter = fn; };

export const typingLine = place => `<div class="typing" data-typing="${place}" aria-live="off"></div>`;
function draw(place) {
  const now = Date.now(), who = [...busy.get(place) || []].filter(([, t]) => t > now).map(([u]) => S.party.find(p => p.user_id === u)).filter(Boolean).map(p => nameOfWriter(p, place));
  const text = !who.length ? '' : who.length === 1 ? `${who[0]} is typing…` : who.length === 2 ? `${who[0]} and ${who[1]} are typing…` : 'Several people are typing…';
  for (const el of $$(`[data-typing="${place}"]`)) if (el.textContent !== text) el.innerHTML = esc(text);
}
// Someone's word arrived: writing, or (on = false) stopped.
function heard(place, user, on = true) {
  if (!user || user === S.user?.id || !S.camp) return;
  if (!busy.has(place)) busy.set(place, new Map());
  const m = busy.get(place); if (on) m.set(user, Date.now() + LASTS); else m.delete(user);
  draw(place); if (on) setTimeout(() => { if (S.camp) draw(place); }, LASTS + 50);
}
// Their message is here, so they are done writing it.
export const wroteIt = (place, user) => { if (busy.get(place)?.has(user)) heard(place, user, false); };
// The campaign's own connection carries the channels' words (hooked again on each page).
export const hookTyping = () => on('typing', p => { if (typeof p?.ch === 'string') heard('ch:' + p.ch, p.u, p.on !== false); });

const sweep = () => { for (const [id, l] of lines) if (!l.el.isConnected) { lines.delete(id); sb.removeChannel(l.ch); } };
function line(thread, el) {
  sweep();
  const l = lines.get(thread); if (l) { l.el = el; return l.ch; }
  const ch = sb.channel('typing-' + thread).on('broadcast', { event: 'typing' }, ({ payload: p }) => heard('dm:' + thread, p?.u, p?.on !== false));
  ch.subscribe(); lines.set(thread, { ch, el }); return ch;
}

// root = the chat's element, box = its message box. Returns what to call once the message is sent.
export function watchTyping(place, root, box) {
  const [kind, id] = place.split(':'), dm = kind === 'dm'; let last = 0;
  if (dm) line(id, root); else sweep();
  const say = on => {
    const ch = dm ? lines.get(id)?.ch : S.rt; if (!ch) return;
    ch.send({ type: 'broadcast', event: 'typing', payload: { u: S.user.id, on, ...(dm ? {} : { ch: id }) } }).catch(() => {});
  };
  const stop = () => { if (last) { last = 0; say(false); } };
  box?.addEventListener('input', () => {
    if (!box.value.trim()) return stop();
    if (Date.now() - last > EVERY) { last = Date.now(); say(true); }
  });
  return stop;
}
