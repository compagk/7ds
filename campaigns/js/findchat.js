// Search in the chats: every channel, and the private conversations this person is in (the server
// only answers with messages they may read). Picking a result opens the chat at that message.
import { sb, S, $, $$, esc, q, fail, dialog, closeDialog } from './core.js';

const MOST = 40;
// % and _ mean "anything" to the database, so they are taken literally here.
const literal = s => s.replace(/[\\%_]/g, '\\$&');
const words = s => [...new Set(s.trim().split(/\s+/).filter(Boolean))].slice(0, 6);
function snippet(body, ws) {
  const low = body.toLowerCase(), at = Math.max(0, Math.min(...ws.map(w => low.indexOf(w.toLowerCase())).filter(i => i >= 0), body.length) - 50);
  const cut = (at ? '…' : '') + body.slice(at, at + 190) + (body.length > at + 190 ? '…' : '');
  const re = new RegExp('(' + ws.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|') + ')', 'gi');
  return cut.split(re).map((t, i) => i % 2 ? `<mark>${esc(t)}</mark>` : esc(t)).join('');
}
const ask = (table, cols, ws) => { let r = sb.from(table).select(cols).eq('campaign_id', S.camp.id); for (const w of ws) r = r.ilike('body', `%${literal(w)}%`); return q(r.order('created_at', { ascending: false }).limit(MOST + 1)); };

// who(m) = who wrote it; threads() = the private conversations with their names; open(place, m) shows one.
export function searchDialog({ who, threads, open }) {
  const d = dialog(`<form id="fcf" onsubmit="return false"><h2>Search the chats</h2>
    <label class="fld"><span>Words to look for</span><input name="s" type="search" maxlength="80" autocomplete="off" autofocus placeholder="A name, a clue, a place…"></label>
    <div id="fcr" aria-live="polite"><p class="note">Looks in every channel and your own private messages.</p></div>
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Close</button></div></form>`, { wide: true });
  const out = $('#fcr', d); let t, turn = 0, names, found = [];
  const look = async s => {
    const mine = ++turn, ws = words(s);
    if (s.trim().length < 2) { out.innerHTML = '<p class="note">Type at least two letters.</p>'; return; }
    out.innerHTML = '<p class="note">Looking…</p>';
    try {
      const [a, b, th] = await Promise.all([ask('messages', 'id,channel_id,author,as_name,body,created_at', ws), ask('dm_messages', 'id,thread_id,author,body,created_at', ws), names ||= threads()]);
      if (mine !== turn || !out.isConnected) return;
      const all = [...a.map(m => ({ ...m, place: 'ch:' + m.channel_id, where: '# ' + (S.channels.find(c => c.id === m.channel_id)?.name || 'channel') })),
        ...b.map(m => ({ ...m, place: 'dm:' + m.thread_id, where: '✉️ ' + (th.find(x => x.id === m.thread_id)?.label || 'Private') }))].sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
      found = all.slice(0, MOST);
      out.innerHTML = found.length ? `<p class="note">${all.length > MOST ? `The newest ${MOST} messages. Add a word to narrow it down.` : `${found.length} message${found.length > 1 ? 's' : ''}`}</p><ul class="fclist">${found.map((m, i) => `<li><button type="button" data-i="${i}"><span class="note">${esc(m.where)} · ${esc(new Date(m.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</span><b>${esc(who(m))}</b> <span>${snippet(m.body, ws)}</span></button></li>`).join('')}</ul>`
        : '<p class="muted">Nothing found.</p>';
    } catch (x) { if (mine === turn) { out.innerHTML = ''; fail(x); } }
  };
  $('[name=s]', d).oninput = e => { clearTimeout(t); turn++; t = setTimeout(look, 300, e.target.value); };
  $('#fcf', d).onsubmit = e => { e.preventDefault(); clearTimeout(t); look(e.target.s.value); };
  out.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; const m = found[+b.dataset.i]; closeDialog(); open(m.place, m); };
}
