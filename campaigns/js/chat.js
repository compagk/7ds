// Campaign chat (channels) and private messages.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, fmt, on, isGM, nameOf, route, avatar, uploadFile, hydrateFiles, keptFile, go, timeOnly, confirmBox, erased } from './core.js';
import { rollCard } from './dice.js';
import { readHref, popOut } from './popout.js';
import { loadUnread, refreshNav } from './campaign.js';
import { showMenu } from './menu.js';
import { nick, chatName, subName, nickDialog, onNicks } from './nicks.js';
import { dot, crewList, fillCrew } from './online.js';
import { typingLine, watchTyping, wroteIt, setTypingName } from './typing.js';
import { searchDialog } from './findchat.js';
import { openDock } from './dock.js';

const EMOJI = ['👍', '😂', '⚓', '🎲', '⚔️', '❤️', '😮', '👀'];
const dayKey = d => new Date(d).toDateString();
const dayLabel = d => { const x = new Date(d), t = new Date(); if (x.toDateString() === t.toDateString()) return 'Today'; t.setDate(t.getDate() - 1); if (x.toDateString() === t.toDateString()) return 'Yesterday'; return x.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); };
const person = id => S.party.find(p => p.user_id === id) || { display_name: 'Former member' };
// A person in a list of people: "Mara (Kim)", with the DM's nickname for them after it.
const listName = p => `${esc(p.char_name ? p.char_name + ' (' + p.display_name + ')' : p.display_name)}${nick(p.user_id) ? ` <small class="nick">${esc(nick(p.user_id))}</small>` : ''}${p.role === 'gm' ? ' · Dungeon Master' : ''}`;
// Who wrote a message, as one line of text.
const wrote = m => { const p = person(m.author), n = nick(m.author); return (m.as_name || chatName(p)) + (n ? ` (${n})` : ''); };
const findBtn = '<button class="small" id="findchat" title="Search every channel and your private messages">🔎 Search</button>';
setTypingName((p, place) => place.startsWith('ch:') && p.char_name && S.channels.find(c => 'ch:' + c.id === place)?.key === 'in-character' ? p.char_name : chatName(p));

// Search: the chosen message is shown in its chat, which opens first when it is not on screen.
const shown = new Map(); // the message list last opened for each place ('ch:<id>' or 'dm:<id>')
let seek = null;
export const findInChats = () => searchDialog({ who: wrote, threads: () => dmThreads(true), open: (place, m) => {
  const [kind, id] = place.split(':'), v = shown.get(place);
  seek = { place, id: m.id, at: m.created_at };
  if (v?.el.offsetParent) { opened(place, v); return; }
  openDock(kind === 'ch' ? { channel: id } : { thread: id });
} });
// A chat's messages are on screen: go to the one that was searched for, if it is in here.
function opened(place, view) {
  shown.set(place, view);
  if (seek?.place !== place) return;
  const to = seek; seek = null; view.seek(to).catch(fail);
}
// Who's here, under the channels and the private conversations.
const crew = m => { fillCrew(m, listName); const el = $('.oncrew', m); if (el) onNicks(el, () => fillCrew(m, listName)); };
const nickBtn = () => isGM() ? '<button class="small" id="nicks" title="Give players nicknames only you see">🏷 Nicknames</button>' : '';

// --------------------------------------------------------------- channels
export async function chatPage(m, channelId, { compact = false, onChannel } = {}) {
  const chans = S.channels;
  const ch = chans.find(c => c.id === channelId) || chans[0];
  if (!ch) { m.innerHTML = '<div class="empty">No channels.</div>'; return; }
  const dms = Object.values(S.unread.dms || {}).reduce((a, b) => a + b, 0);
  m.innerHTML = `<div class="chat ${compact ? 'compact' : ''}" data-chview="${ch.id}">
   ${compact ? '' : `<div class="chans" role="navigation" aria-label="Channels"><a class="chswap" href="${route('messages')}">✉️ Private messages${dms ? `<span class="badge">${dms}</span>` : ''}</a><h4>Channels</h4>${chans.map(c => `<a href="${route('chat', c.id)}" class="${c.id === ch.id ? 'on' : ''}" data-ch="${c.id}"># ${esc(c.name)}${S.unread.channels?.[c.id] && c.id !== ch.id ? `<span class="badge">${S.unread.channels[c.id]}</span>` : ''}</a>`).join('')}
     ${isGM() ? `<button class="small ghost" id="newch" style="margin-top:8px">+ Add channel</button>` : ''}${crewList()}</div>`}
   <div class="pane"><div class="head">${compact ? `<select id="chsel" aria-label="Channel" style="width:auto">${chans.map(c => `<option value="${c.id}" ${c.id === ch.id ? 'selected' : ''}># ${esc(c.name)}</option>`).join('')}</select>` : `<h3># ${esc(ch.name)}</h3>`}<span class="note">${esc(ch.topic)}</span><span class="spacer"></span>${compact ? '' : findBtn}${nickBtn()}${isGM() && !compact ? '<button class="small" id="erase" title="Erase messages for everyone">🧹 Erase</button>' : ''}<button class="small" id="pins">📌 Pinned</button></div>
    <div class="msgs" id="msgs" aria-live="polite"><div class="loading"></div></div>
    ${ch.gm_post_only && !isGM() ? `<div class="compose"><p class="note">Only the Dungeon Master posts here.${ch.key === 'dice' ? ' Your public rolls appear here automatically.' : ''}</p></div>` : typingLine('ch:' + ch.id) + composer()}
   </div></div>`;
  crew(m);
  const view = new MessageView($('#msgs', m), {
    table: 'messages', canPin: isGM(), channel: ch,
    load: before => q(sb.from('messages').select('*').eq('channel_id', ch.id).order('created_at', { ascending: false }).lt('created_at', before || '9999-01-01').limit(50)),
    left: since => q(sb.from('messages').select('id,created_at').eq('channel_id', ch.id).gte('created_at', since).order('created_at', { ascending: false }).limit(1000)),
    reactions: ids => ids.length ? q(sb.from('message_reactions').select('*').in('message_id', ids)) : []
  });
  wireComposer(m, async (body, extra) => {
    const mentions = S.party.filter(p => new RegExp('@' + (p.char_name ? `(${escRe(p.char_name)}|${escRe(p.display_name)})` : escRe(p.display_name)) + '\\b', 'i').test(body)).map(p => p.user_id);
    const row = { campaign_id: S.camp.id, channel_id: ch.id, body, mentions, reply_to: extra.reply || null, attachment_path: extra.file || null,
      as_name: ch.key === 'in-character' && S.me.char_name ? S.me.char_name : null };
    const r = await q(sb.from('messages').insert(row).select().single());
    view.add(r);
  }, view, 'ch:' + ch.id);
  await view.init(); opened('ch:' + ch.id, view);
  if (compact) $('#chsel', m).onchange = e => { onChannel?.(e.target.value); chatPage(m, e.target.value, { compact, onChannel }); };
  act($('#newch', m), newChannel); act($('#erase', m), async () => (await import('./erase.js')).eraseChat(ch)); act($('#nicks', m), () => nickDialog()); act($('#findchat', m), findInChats);
  $('#pins', m).onclick = async () => {
    const pins = await q(sb.from('messages').select('*').eq('channel_id', ch.id).eq('pinned', true).order('created_at', { ascending: false }));
    dialog(`<h2>Pinned in #${esc(ch.name)}</h2>${pins.length ? pins.map(p => `<div class="msg"><span></span><div><div class="who">${esc(wrote(p))} <small>${esc(new Date(p.created_at).toLocaleString())}</small></div><div class="txt">${fmt(p.body)}</div></div></div>`).join('') : '<p class="muted">Nothing pinned yet.</p>'}<div class="row end"><button onclick="this.closest('dialog').close()">Close</button></div>`, { wide: true });
  };
  // A chat that was folded away or replaced stops following (and stops marking messages read).
  on('messages', p => {
    if (!m.isConnected) return;
    if (p.new?.channel_id !== ch.id && p.old?.channel_id !== ch.id && p.eventType !== 'DELETE') return;
    if (p.eventType === 'INSERT') { wroteIt('ch:' + ch.id, p.new.author); view.add(p.new); markRead(ch.id); }
    else if (p.eventType === 'UPDATE') view.update(p.new);
    else if (p.eventType === 'DELETE') view.remove(p.old.id);
  });
  on('back', () => { if (view.el.isConnected) view.catchUp().then(() => markRead(ch.id)).catch(e => console.warn('chat', e)); });
  on('erased', () => { if (m.isConnected) view.recheck().catch(e => console.warn('erased', e)); });
  on('message_reactions', p => { if (m.isConnected) view.reactionEvent(p); });
  on('dice_rolls', p => { if (p.eventType === 'INSERT') view.rolls.set(p.new.id, p.new); });
  markRead(ch.id);
}
const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function markRead(cid) {
  try { await sb.rpc('mark_read', { p_channel: cid }); if (S.unread.channels?.[cid]) { delete S.unread.channels[cid]; refreshNav(); $$(`.chans [data-ch="${cid}"] .badge`).forEach(b => b.remove()); } } catch (e) { }
}

function newChannel() {
  const d = dialog(`<form id="ncf"><h2>New channel</h2><label class="fld"><span>Name</span><input name="name" maxlength="60" required></label><label class="fld"><span>Topic</span><input name="topic" maxlength="200"></label>
   <label class="check"><input type="checkbox" name="gm"> Only the Dungeon Master can post</label><div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Create</button></div></form>`);
  $('#ncf', d).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try {
      const key = v.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'channel';
      const c = await q(sb.from('channels').insert({ campaign_id: S.camp.id, key: key + '-' + Math.random().toString(36).slice(2, 5), name: v.name.trim(), topic: v.topic || '', gm_post_only: !!v.gm, sort: S.channels.length }).select().single());
      S.channels.push(c); closeDialog(); location.hash = route('chat', c.id);
    } catch (x) { fail(x); }
  };
}

function composer(placeholder = 'Message… use @name to mention someone') {
  return `<form class="compose" id="compose" onsubmit="return false"><div class="replying" id="replying" hidden></div>
   <div class="line"><div class="icons"><label class="btn icon" title="Attach a picture or PDF"><span aria-hidden="true">📎</span><span class="sr">Attach a file</span><input type="file" id="attach" accept="image/*,application/pdf" hidden></label>
   <button type="button" class="btn icon" id="emobtn" data-pick-btn title="Emoji" aria-label="Add an emoji">😊</button><button type="button" class="btn icon gifbtn" id="gifbtn" data-pick-btn title="Send a GIF" aria-label="Send a GIF">GIF</button></div>
   <textarea id="body" maxlength="4000" placeholder="${esc(placeholder)}" aria-label="Message"></textarea><button class="primary" id="send">Send</button></div>
   <div class="note" id="attname" hidden></div></form>`;
}

function wireComposer(root, send, view, place) {
  const f = $('#compose', root); if (!f) return;
  const body = $('#body', root); let file = null, reply = null;
  const done = watchTyping(place, root.firstElementChild, body);
  body.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } };
  $('#attach', root).onchange = e => { file = e.target.files[0] || null; const n = $('#attname', root); n.hidden = !file; n.textContent = file ? 'Attaching ' + file.name : ''; };
  view.onReply = msg => { reply = msg.id; const r = $('#replying', root); r.hidden = false; r.innerHTML = `Replying to <b>${esc(wrote(msg))}</b>: ${esc(msg.body.slice(0, 80))} <button type="button" class="small ghost" id="noreply">✕</button>`; $('#noreply', root).onclick = () => { reply = null; r.hidden = true; }; body.focus(); };
  $('#emobtn', root).onclick = e => { const b = e.currentTarget; import('./pickers.js').then(p => p.emojiPicker(b, body)).catch(fail); };
  $('#gifbtn', root).onclick = e => { const b = e.currentTarget; import('./pickers.js').then(p => p.gifPicker(b, {
    upload: f => uploadFile(f, 'shared/' + S.user.id),
    send: async path => { await send('', { reply, file: path }); reply = null; $('#replying', root).hidden = true; }
  })).catch(fail); };
  f.onsubmit = async e => {
    e.preventDefault();
    const text = body.value.trim();
    if (!text && !file) return;
    const btn = $('#send', root); btn.disabled = true;
    try {
      const path = file ? await uploadFile(file, 'shared/' + S.user.id) : null;
      await send(text, { reply, file: path }); done();
      body.value = ''; file = null; reply = null; $('#attach', root).value = ''; $('#attname', root).hidden = true; $('#replying', root).hidden = true;
    } catch (x) { fail(x); } finally { btn.disabled = false; body.focus(); }
  };
}

// The name over a message. The DM sees the character's name with their nickname for the player beside
// it, and can click the name to change the nickname.
function whoName(m, p) {
  if (!isGM() || !p.user_id || p.user_id === S.user.id) return esc(m.as_name || p.display_name) + (m.as_name ? ` <small>${esc(p.display_name)}</small>` : '');
  const name = m.as_name || chatName(p), sub = subName(p, name), n = nick(p.user_id);
  return `<button type="button" class="who-n" data-nick="${p.user_id}" title="${esc(n ? `${p.display_name}. Click to change the nickname (only you see it)` : 'Click to give a nickname (only you see it)')}">${esc(name)}${sub ? ` <small class="${n ? 'nick' : ''}">${esc(sub)}</small>` : ''}</button>`;
}

// A picture or PDF someone shared here, not a GIF from GIPHY search (those stay on GIPHY).
const isShare = m => !!m?.attachment_path && !/^(giphy|site):/.test(m.attachment_path);
const openShare = m => popOut({ file: m.attachment_path, title: 'Shared in chat' });
// The DM keeps a shared picture or PDF as a handout. The handout gets its own copy of the file, so it
// stays when the message is deleted and players see it on the Handouts page only once it is revealed.
async function saveToHandouts(m) {
  const url = await keptFile(m.attachment_path), r = url && await fetch(url).catch(() => null);
  if (!r?.ok) throw new Error('This file could not be opened. Please try again.');
  const blob = await r.blob(), pdf = /\.pdf$/i.test(m.attachment_path);
  const said = (m.body || '').trim(), short = said && said.length <= 80 && !said.includes('\n');
  // (never the DM's private nickname: players may come to see the title)
  const title = short ? said : `${pdf ? 'PDF' : 'Picture'} from ${m.as_name || chatName(person(m.author))}`;
  const { handoutDialog } = await import('./records.js');
  handoutDialog(null, () => { if (location.hash.split('/')[3] === 'handouts') go(location.hash); }, {
    title, body: short ? '' : said, kind: pdf ? 'text' : 'image',
    file: new File([blob], m.attachment_path.split('/').pop(), { type: blob.type }),
    saved: h => `Saved to handouts. <a href="${route('handouts', h.id)}">Open it</a>`
  });
  $('#hf [name=title]')?.select();
}

// Renders a scrolling list of messages with replies, reactions, pins, edits and older-message loading.
class MessageView {
  // The list follows the conversation (stays at the newest message) until the reader scrolls up; then a
  // "Jump to present" button shows, with a count of messages that arrived meanwhile.
  constructor(el, o) { Object.assign(this, o); this.el = el; this.msgs = []; this.reacts = []; this.rolls = new Map(); this.done = false; this.follow = true; this.unseen = 0; }
  async init() {
    const rows = await this.load();
    this.msgs = rows.reverse(); this.done = rows.length < 50;
    await this.fetchExtras(this.msgs);
    this.draw(true); onNicks(this.el, () => this.draw());
    this.el.addEventListener('scroll', () => {
      if (this.el.scrollTop < 40 && !this.done && !this.busy) this.older();
      if (this.auto) return; // our own scroll to the bottom
      this.follow = this.el.scrollHeight - this.el.scrollTop - this.el.clientHeight < 60;
      if (this.follow) this.unseen = 0;
      this.jump();
    }, { passive: true });
    // Pictures and GIFs grow the list as they load; keep the newest message in view while following.
    this.el.addEventListener('load', () => { if (this.follow) this.bottom(); }, true);
    // Right-click (or press and hold) on something shared. With Shift the browser's own menu opens.
    this.el.addEventListener('contextmenu', e => {
      const on = e.target.closest('[data-share]'), m = on && this.msgs.find(x => x.id === on.dataset.share);
      if (!m || !isGM() || e.shiftKey) return;
      e.preventDefault();
      showMenu(e.clientX, e.clientY, 'Shared in chat', [{ label: '📜 Save to handouts', run: () => saveToHandouts(m) }, { label: '🗗 Open in its own window', run: () => openShare(m) }]);
    });
    this.el.addEventListener('click', e => { if (e.target.closest('.jumpnow')) { this.follow = true; this.unseen = 0; this.bottom(true); this.jump(); return; } this.click(e); });
  }
  async fetchExtras(list) {
    if (this.reactions) { const r = await this.reactions(list.map(m => m.id)); this.reacts.push(...r); }
    const rollIds = list.filter(m => m.roll_id && !this.rolls.has(m.roll_id)).map(m => m.roll_id);
    if (rollIds.length) (await q(sb.from('dice_rolls').select('*').in('id', rollIds))).forEach(r => this.rolls.set(r.id, r));
  }
  async older() {
    this.busy = true;
    const rows = await this.load(this.msgs[0]?.created_at);
    if (rows.length < 50) this.done = true;
    const h = this.el.scrollHeight;
    rows.reverse(); await this.fetchExtras(rows);
    this.msgs = [...rows, ...this.msgs];
    this.draw(); this.el.scrollTop = this.el.scrollHeight - h; this.busy = false;
  }
  async add(m) {
    if (this.msgs.some(x => x.id === m.id)) return;
    const atBottom = this.el.scrollHeight - this.el.scrollTop - this.el.clientHeight < 120;
    await this.fetchExtras([m]);
    const mine = m.author === S.user.id;
    if (mine) this.follow = true; else if (!this.follow && !atBottom) this.unseen++;
    this.msgs.push(m); this.draw(atBottom || mine);
  }
  // After a lost connection: the newest messages again, with those that were missed, changed or erased.
  async catchUp() {
    const rows = (await this.load()).reverse(), known = new Set(this.msgs.map(m => m.id));
    await this.fetchExtras(rows.filter(m => !known.has(m.id)));
    const atBottom = this.el.scrollHeight - this.el.scrollTop - this.el.clientHeight < 120, now = new Map(rows.map(m => [m.id, m]));
    // More were missed than one page holds: the list starts again from the newest, so it has no hole.
    if (rows.length === 50 && !rows.some(m => known.has(m.id))) { this.msgs = []; this.done = false; }
    const have = new Set(this.msgs.map(m => m.id)), fresh = rows.filter(m => !have.has(m.id));
    this.msgs = [...this.msgs.map(m => now.get(m.id) || m), ...fresh].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    if (!this.follow && !atBottom) this.unseen += fresh.length;
    this.draw(this.follow || atBottom);
    if (this.left) await this.recheck();
    await this.refreshReacts();
  }
  bottom(smooth) {
    this.auto = true; this.el.scrollTo({ top: this.el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    clearTimeout(this.autoT); this.autoT = setTimeout(() => { this.auto = false; }, smooth ? 600 : 80);
  }
  jump() {
    const b = $('.jumpnow', this.el); if (!b) return;
    b.hidden = this.follow;
    b.textContent = this.unseen ? `↓ ${this.unseen} new message${this.unseen > 1 ? 's' : ''} · Jump to present` : '↓ Jump to present';
  }
  // Goes to one message and marks it for a moment, loading older ones until it is there.
  async seek({ id, at }) {
    const has = () => this.msgs.some(m => m.id === id), t = +new Date(at);
    if (this.busy) await new Promise(r => setTimeout(r, 400));
    this.busy = true; this.follow = false;
    try {
      const more = [];
      while (!has() && !more.some(m => m.id === id) && !this.done) {
        const from = more[0]?.created_at || this.msgs[0]?.created_at; if (from && +new Date(from) < t) break;
        const rows = await this.load(from); if (rows.length < 50) this.done = true;
        more.unshift(...rows.reverse());
      }
      if (more.length) { await this.fetchExtras(more); this.msgs = [...more, ...this.msgs]; }
    } finally { this.busy = false; }
    this.follow = false; clearTimeout(this.autoT); this.draw(); this.follow = false;
    const el = this.el.querySelector(`[data-mid="${id}"]`);
    if (!el) { toast('That message is no longer there.', { err: true }); return; }
    this.auto = true; this.el.scrollTop += el.getBoundingClientRect().top - this.el.getBoundingClientRect().top - this.el.clientHeight / 3;
    this.autoT = setTimeout(() => { this.auto = false; }, 80);
    el.classList.add('found'); setTimeout(() => el.classList.remove('found'), 4000); this.jump();
  }
  update(m) { const i = this.msgs.findIndex(x => x.id === m.id); if (i >= 0) { this.msgs[i] = m; this.draw(); } }
  remove(id) { this.msgs = this.msgs.filter(x => x.id !== id); this.draw(); }
  // Something was erased: ask which of the messages shown here are left, and drop the others.
  async recheck() {
    const had = this.msgs; if (!had.length) return;
    const rows = await this.left(had[0].created_at), left = new Set(rows.map(r => r.id));
    const from = rows.length < 1000 ? -Infinity : +new Date(rows.at(-1).created_at); // (only as far back as the answer goes)
    const gone = new Set(had.filter(m => !left.has(m.id) && +new Date(m.created_at) >= from).map(m => m.id));
    if (!gone.size) return;
    this.msgs = this.msgs.filter(m => !gone.has(m.id)); this.draw();
    if (this.msgs.length < 50 && !this.done && !this.busy) await this.older();
  }
  reactionEvent(p) {
    if (p.eventType === 'INSERT') { if (!this.msgs.some(m => m.id === p.new.message_id)) return; this.reacts.push(p.new); }
    else if (p.eventType === 'DELETE') { this.reacts = this.reacts.filter(r => !(r.message_id === p.old.message_id && r.user_id === p.old.user_id && r.emoji === p.old.emoji)); if (!p.old.message_id) return this.refreshReacts(); }
    this.draw();
  }
  async refreshReacts() { if (!this.reactions) return; this.reacts = await this.reactions(this.msgs.map(m => m.id)); this.draw(); }
  draw(toBottom) {
    const names = S.party.flatMap(p => [p.display_name, p.char_name]).filter(Boolean);
    let prev = null, html = this.done ? '<p class="note" style="text-align:center">This is the start of the conversation.</p>' : '<p class="note" style="text-align:center">Scroll up for older messages</p>';
    for (const m of this.msgs) {
      if (!prev || dayKey(prev.created_at) !== dayKey(m.created_at)) html += `<div class="daysep">${esc(dayLabel(m.created_at))}</div>`;
      const cont = prev && prev.author === m.author && prev.as_name === m.as_name && !m.reply_to && new Date(m.created_at) - new Date(prev.created_at) < 5 * 60e3 && dayKey(prev.created_at) === dayKey(m.created_at) && !m.roll_id;
      const p = person(m.author);
      const rep = m.reply_to && this.msgs.find(x => x.id === m.reply_to);
      const rs = this.reacts.filter(r => r.message_id === m.id);
      const groups = [...new Set(rs.map(r => r.emoji))].map(e => { const who = rs.filter(r => r.emoji === e); return `<button class="${who.some(r => r.user_id === S.user.id) ? 'mine' : ''}" data-react="${esc(e)}" data-id="${m.id}" title="${esc(who.map(r => nameOf(r.user_id)).join(', '))}">${e} ${who.length}</button>`; }).join('');
      const roll = m.roll_id && this.rolls.get(m.roll_id);
      const mentioned = (m.mentions || []).includes(S.user.id);
      html += `<div class="msg ${cont ? 'cont' : ''} ${mentioned ? 'me-mentioned' : ''}" data-mid="${m.id}">
        <span class="onface">${avatar(m.as_name && m.as_name === p.char_name ? { portrait: p.portrait, char_name: p.char_name } : p)}${cont ? '' : dot(p.user_id)}</span>
        <div>${rep ? `<div class="reply">↪ ${esc(wrote(rep))}: ${esc(rep.body.slice(0, 90))}</div>` : ''}
        ${cont ? '' : `<div class="who">${whoName(m, p)}${p.role === 'gm' ? ' <span class="tag gm">DM</span>' : ''}<small>${esc(timeOnly(m.created_at))}</small></div>`}
        ${m.pinned ? '<div class="pin">📌 Pinned</div>' : ''}
        ${roll ? rollCard(roll) : `<div class="txt">${fmt(m.body, names)}${m.edited_at ? ' <small class="note">(edited)</small>' : ''}</div>`}
        ${m.handout_id ? `<a class="btn small" href="${route('handouts', m.handout_id)}">Open handout</a>` : ''}
        ${m.attachment_path ? (/\.pdf$/i.test(m.attachment_path) ? `<a class="btn small" data-share="${m.id}" data-read href="${esc(readHref({ file: m.attachment_path, title: 'Shared in chat' }))}">📄 Open PDF</a>` : `<img class="att" ${isShare(m) ? `data-share="${m.id}"` : ''} data-file="${esc(m.attachment_path)}" alt="Shared picture">`) : ''}
        ${isShare(m) && isGM() ? `<div class="keep"><button class="small ghost" data-keep="${m.id}" title="Keep this on the Handouts & maps page">📜 Save to handouts</button></div>` : ''}
        ${groups ? `<div class="reacts">${groups}</div>` : ''}</div>
        <div class="tools">${this.reactions ? EMOJI.slice(0, 4).map(e => `<button data-react="${e}" data-id="${m.id}" aria-label="React ${e}">${e}</button>`).join('') + `<button data-more="${m.id}" aria-label="More reactions">＋</button>` : ''}<button data-reply="${m.id}" aria-label="Reply">↪</button>
        ${this.canPin ? `<button data-pin="${m.id}" aria-label="${m.pinned ? 'Unpin' : 'Pin'}">📌</button>` : ''}${this.left && m.author === S.user.id && !m.roll_id ? `<button data-edit="${m.id}" aria-label="Edit">✎</button>` : ''}${this.left && ((m.author === S.user.id && !m.roll_id) || isGM()) ? `<button data-del="${m.id}" aria-label="Delete">🗑</button>` : ''}</div></div>`;
      prev = m;
    }
    if (!this.msgs.length) html += '<p class="muted" style="text-align:center">No messages yet. Say ahoy!</p>';
    html += '<button type="button" class="jumpnow" hidden></button>';
    this.el.innerHTML = html;
    hydrateFiles(this.el);
    $$('img.att', this.el).forEach(i => i.onclick = () => popOut(/^(giphy|site):/.test(i.dataset.file) ? i.src : { file: i.dataset.file, title: 'Shared in chat' }));
    if (toBottom) this.follow = true;
    if (this.follow) { this.unseen = 0; this.bottom(); }
    this.jump();
  }
  async click(e) {
    const t = e.target.closest('button'); if (!t) return;
    const find = id => this.msgs.find(m => m.id === id);
    try {
      if (t.dataset.nick) await nickDialog(t.dataset.nick);
      else if (t.dataset.keep) { t.disabled = true; try { await saveToHandouts(find(t.dataset.keep)); } finally { t.disabled = false; } }
      else if (t.dataset.react) {
        const id = t.dataset.id, em = t.dataset.react;
        const mine = this.reacts.find(r => r.message_id === id && r.user_id === S.user.id && r.emoji === em);
        if (mine) { await q(sb.from('message_reactions').delete().eq('message_id', id).eq('user_id', S.user.id).eq('emoji', em)); this.reacts = this.reacts.filter(r => r !== mine); }
        else { const r = await q(sb.from('message_reactions').insert({ message_id: id, campaign_id: S.camp.id, emoji: em }).select().single()); if (!this.reacts.some(x => x.message_id === r.message_id && x.user_id === r.user_id && x.emoji === r.emoji)) this.reacts.push(r); }
        this.draw();
      } else if (t.dataset.more) {
        const d = dialog(`<h2>React</h2><div class="pill-list">${EMOJI.map(e => `<button data-e="${e}" style="font-size:22px">${e}</button>`).join('')}</div><div class="row end" style="margin-top:12px"><button onclick="this.closest('dialog').close()">Cancel</button></div>`);
        $$('[data-e]', d).forEach(b => b.onclick = () => { closeDialog(); const fake = document.createElement('button'); fake.dataset.react = b.dataset.e; fake.dataset.id = t.dataset.more; this.el.append(fake); fake.click(); fake.remove(); });
      } else if (t.dataset.reply) this.onReply?.(find(t.dataset.reply));
      else if (t.dataset.pin) { const m = find(t.dataset.pin); this.update(await q(sb.from('messages').update({ pinned: !m.pinned }).eq('id', m.id).select().single())); }
      else if (t.dataset.edit) {
        const m = find(t.dataset.edit);
        const d = dialog(`<form id="ef"><h2>Edit message</h2><textarea name="b" rows="5" maxlength="4000">${esc(m.body)}</textarea><div class="row end" style="margin-top:10px"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`);
        $('#ef', d).onsubmit = async ev => { ev.preventDefault(); try { this.update(await q(sb.from(this.table).update({ body: ev.target.b.value.trim() }).eq('id', m.id).select().single())); closeDialog(); } catch (x) { fail(x); } };
      } else if (t.dataset.del) {
        if (!await confirmBox('Delete this message for everyone?', 'Delete', true)) return;
        await q(sb.from(this.table).delete().eq('id', t.dataset.del)); this.remove(t.dataset.del); erased();
      }
    } catch (x) { fail(x); }
  }
}

// --------------------------------------------------------------- private messages
// The private conversations this person is in, with a readable name for each (used by the docked chat).
// Conversations someone deleted for themselves stay off their list until someone writes in them again.
async function loadThreads() {
  const [threads, members] = await Promise.all([
    q(sb.from('dm_threads').select('*').eq('campaign_id', S.camp.id).order('last_message_at', { ascending: false })),
    q(sb.from('dm_members').select('*'))
  ]);
  const gone = new Set(members.filter(x => x.user_id === S.user.id && x.hidden).map(x => x.thread_id));
  // Deleting needs the database update that adds dm_members.hidden; until then the buttons stay away.
  if (members.length) S.dmDelete = 'hidden' in members[0];
  return [threads.filter(t => !gone.has(t.id)), members];
}

// Delete a private conversation for this person only; the others keep theirs.
export async function deleteDm(id, label) {
  if (!await confirmBox(`Delete your copy of <b>${esc(label || 'this conversation')}</b>? It disappears from your list and you won't see its messages again. The other people in it keep theirs. If someone writes in it later, it comes back with only the new messages.`, 'Delete for me', true)) return false;
  await q(sb.rpc('dm_delete', { p_thread: id }));
  if (S.unread.dms?.[id]) { delete S.unread.dms[id]; refreshNav(); }
  toast('Conversation deleted for you.');
  return true;
}

export async function dmThreads(full = false) {
  const [threads, members] = await loadThreads();
  return named(threads, members, full);
}
// Each conversation with its label, and sub: the DM's nicknames for the people in it.
function named(threads, members, full) {
  return threads.map(t => {
    const who = members.filter(x => x.thread_id === t.id && x.user_id !== S.user.id).map(x => person(x.user_id));
    return { ...t, who: who.map(p => p.user_id).filter(Boolean), sub: who.map(p => nick(p.user_id)).filter(Boolean).join(', '),
      label: t.title || who.map(p => full && p.char_name && !nick(p.user_id) ? `${p.char_name} (${p.display_name})` : p.char_name || p.display_name).join(', ') || 'Just you' };
  });
}

export async function dmPage(m, threadId, { compact = false, onThread } = {}) {
  const threads = await dmThreads(true);
  const sub = t => t.sub ? ` <small class="nick">${esc(t.sub)}</small>` : '';
  const links = list => list.map(t => `<a href="${route('messages', t.id)}" class="${t.id === threadId ? 'on' : ''}"><span>${dot(t.who)}${esc(t.label)}${sub(t)}</span>${S.unread.dms?.[t.id] && t.id !== threadId ? `<span class="badge">${S.unread.dms[t.id]}</span>` : ''}</a>`).join('') || '<p class="note" style="padding:0 8px">No conversations yet.</p>';
  const th = threads.find(t => t.id === threadId), chans = Object.values(S.unread.channels || {}).reduce((a, b) => a + b, 0);
  m.innerHTML = compact ? `<div class="chat compact" ${th ? `data-dmview="${th.id}"` : ''}><div class="pane"><div class="head"><select id="dmsel" aria-label="Conversation" style="width:auto;max-width:70%"><option value="">${threads.length ? 'Pick a conversation…' : 'No conversations yet'}</option>${threads.map(t => `<option value="${t.id}" ${t.id === threadId ? 'selected' : ''}>${esc(t.label + (t.sub ? ` · ${t.sub}` : ''))}${S.unread.dms?.[t.id] && t.id !== threadId ? ` (${S.unread.dms[t.id]} new)` : ''}</option>`).join('')}</select><span class="spacer"></span><button class="small" id="newdm" title="New private message">✉️ New</button></div>
      ${th ? `<div class="msgs" id="msgs"><div class="loading"></div></div>${typingLine('dm:' + th.id)}${composer('Private message…')}` : '<div class="empty" style="margin:16px">Pick a conversation above, or start a new one. Only the people in a conversation can read it.</div>'}</div></div>`
    : `<div class="chat" ${th ? `data-dmview="${th.id}"` : ''}><div class="chans" role="navigation" aria-label="Conversations"><a class="chswap" href="${route('chat')}"># Channels${chans ? `<span class="badge">${chans}</span>` : ''}</a><h4>Private conversations</h4>
    <button class="small primary" id="newdm" style="margin:0 4px 8px">✉️ New message</button>
    ${findBtn}${nickBtn()}
    <div id="dmlinks" style="display:contents">${links(threads)}</div>${crewList()}</div>
   <div class="pane">${th ? `<div class="head"><h3>${dot(th.who)}${esc(th.label)}${sub(th)}</h3><span class="note">Only the people in this conversation can read it.</span><span class="spacer"></span><button class="small" id="dmpeople">${th.created_by === S.user.id ? '➕ Add people' : '👥 People'}</button>${S.dmDelete ? '<button class="small ghost" id="deldm" title="Delete this conversation for me">🗑 Delete for me</button>' : ''}</div><div class="msgs" id="msgs"><div class="loading"></div></div>${typingLine('dm:' + th.id)}${composer('Private message…')}`
     : `<div class="empty" style="margin:20px">Pick a conversation, or start a new one. Private messages never appear in campaign channels${isGM() ? '' : ', and the Dungeon Master cannot read conversations they are not part of'}.</div>`}</div></div>`;
  act($('#newdm', m), () => newDm(compact ? t => { onThread?.(t); dmPage(m, t, { compact, onThread }); } : null));
  if (compact) $('#dmsel', m).onchange = e => { onThread?.(e.target.value || null); dmPage(m, e.target.value || null, { compact, onThread }); };
  // Someone was added to a conversation: it is named after the people in it, and for the person added
  // it is new. Only the names are redrawn, so a half-written message stays.
  const rename = async () => {
    const now = await dmThreads(true).catch(() => null); if (!now || !m.isConnected) return;
    $('#dmlinks', m).innerHTML = links(now);
    const here = now.find(t => t.id === threadId); if (here && th) $('.pane .head h3', m).innerHTML = dot(here.who) + esc(here.label) + sub(here);
  };
  crew(m);
  if (!compact) onNicks($('#dmlinks', m), rename);
  act($('#nicks', m), () => nickDialog()); act($('#findchat', m), findInChats);
  if (!compact) on('dm_messages', p => { if (m.isConnected && p.eventType === 'INSERT' && isAdded(p.new)) rename(); });
  on('back', () => { if ($('#dmlinks', m)) rename(); }); // (a conversation may have begun meanwhile)
  if (!th) return;
  act($('#deldm', m), async () => {
    if (await deleteDm(th.id, th.label)) location.hash = route('messages');
  });
  act($('#dmpeople', m), () => dmPeople(th.id, rename));
  const view = new MessageView($('#msgs', m), {
    // Reactions are stored for channel messages only, so private messages don't offer them.
    table: 'dm_messages', canPin: false, reactions: null,
    load: before => q(sb.from('dm_messages').select('*').eq('thread_id', th.id).order('created_at', { ascending: false }).lt('created_at', before || '9999-01-01').limit(50))
  });
  views.set(th.id, view);
  wireComposer(m, async (body, extra) => {
    const r = await q(sb.from('dm_messages').insert({ thread_id: th.id, campaign_id: S.camp.id, body, attachment_path: extra.file }).select().single());
    view.add(r);
  }, view, 'dm:' + th.id);
  await view.init(); opened('dm:' + th.id, view);
  const read = async () => { await sb.from('dm_members').update({ last_read_at: new Date().toISOString() }).eq('thread_id', th.id).eq('user_id', S.user.id); if (S.unread.dms?.[th.id]) { delete S.unread.dms[th.id]; refreshNav(); } };
  read();
  on('dm_messages', p => { if (m.isConnected && p.eventType === 'INSERT' && p.new.thread_id === th.id) { wroteIt('dm:' + th.id, p.new.author); view.add(p.new); read(); } });
  on('back', () => { if (view.el.isConnected) view.catchUp().then(read).catch(e => console.warn('chat', e)); });
  on('dm_threads', () => { if (m.isConnected) dmPage(m, threadId, { compact, onThread }); });
}

// The line the server writes into a conversation when people are added to it (dm_add).
export const isAdded = m => /^➕ Added /.test(m?.body || '');

// Who is in a private conversation. The person who started it can add others here.
const views = new Map(); // the message list last opened for each conversation
export async function dmPeople(id, added) {
  const [threads, members] = await loadThreads();
  const th = threads.find(t => t.id === id); if (!th) return;
  const inIt = new Set(members.filter(x => x.thread_id === id).map(x => x.user_id));
  const mine = th.created_by === S.user.id, others = S.party.filter(p => p.status === 'active' && !inIt.has(p.user_id));
  const d = dialog(`<form id="dpf"><h2>People in this chat</h2><ul>${[...inIt].map(u => `<li>${dot(u)}${listName(person(u))}${u === S.user.id ? ' · you' : ''}</li>`).join('')}</ul>
   ${!mine ? `<p class="note">Only ${esc(nameOf(th.created_by))}, who started this chat, can add people. To talk with others, start a new private message.</p>`
    : others.length ? `<fieldset style="border:0;padding:0"><legend class="note">Add to this chat</legend>${others.map(p => `<label class="check"><input type="checkbox" name="u" value="${p.user_id}"> ${dot(p.user_id)}${listName(p)}</label>`).join('')}</fieldset>
   <p class="note">They will read messages from now on, not earlier ones. Everyone in the chat sees who was added.</p>` : '<p class="note">Everyone in the campaign is already in this chat.</p>'}
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">${mine && others.length ? 'Cancel' : 'Close'}</button>${mine && others.length ? '<button class="primary">Add to chat</button>' : ''}</div></form>`);
  $('#dpf', d).onsubmit = async e => {
    e.preventDefault();
    const users = $$('[name=u]:checked', d).map(i => i.value);
    if (!users.length) { toast('Pick at least one person.', { err: true }); return; }
    const btn = $('button.primary', d); btn.disabled = true;
    try { const r = await q(sb.rpc('dm_add', { p_thread: id, p_users: users })); closeDialog(); views.get(id)?.add(r); added?.(r); toast(users.length > 1 ? 'Added to the chat.' : `${nameOf(users[0])} was added to the chat.`); }
    catch (x) { btn.disabled = false; fail(x); }
  };
}

export function newDm(opened) {
  const others = S.party.filter(p => p.user_id !== S.user.id && p.status === 'active');
  const d = dialog(`<form id="ndf"><h2>New private message</h2>${others.length ? `<fieldset style="border:0;padding:0"><legend class="note">Who is it for?</legend>${others.map(p => `<label class="check"><input type="checkbox" name="u" value="${p.user_id}"> ${dot(p.user_id)}${listName(p)}</label>`).join('')}</fieldset>
   <label class="fld"><span>Subject (optional)</span><input name="title" maxlength="120" placeholder="Leave blank to continue your usual conversation"></label>` : '<p>Nobody else is in the campaign yet.</p>'}
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button>${others.length ? '<button class="primary">Open conversation</button>' : ''}</div></form>`);
  $('#ndf', d).onsubmit = async e => {
    e.preventDefault();
    const users = $$('[name=u]:checked', d).map(i => i.value);
    if (!users.length) { toast('Pick at least one person.', { err: true }); return; }
    try { const t = await q(sb.rpc('start_dm', { p_campaign: S.camp.id, p_users: users, p_title: e.target.title.value.trim() })); closeDialog(); if (opened) opened(t); else location.hash = route('messages', t); } catch (x) { fail(x); }
  };
}
