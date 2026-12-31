// Quest log and codex, GM notes, journal, handouts and sessions.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, on, isGM, route, fmt, ago, when, toLocalInput, uploadFile, hydrateFiles, confirmBox, nameOf, charOf, tell } from './core.js';
import { entryRoute, chips, connected, loadNodes, nodeFor } from './ways.js';
import { boardsButton, wireBoards } from './questboards.js';
import { pinButton } from './screenwin.js';
import { googleUrl, inviteDialog } from './invites.js';
import { readHref, readLink } from './popout.js';
import { campGame } from '../../characters/js/games.js';

export const KINDS = { quest: ['Quests', 'Quest', '📜'], npc: ['NPCs', 'NPC', '🧑'], faction: ['Factions', 'Faction', '🏴'], location: ['Locations', 'Location', '🏝'], event: ['World events', 'Event', '🌊'], item: ['Important items', 'Item', '💎'], lore: ['Lore', 'Lore', '📚'] };
const STATUS = { quest: ['active', 'rumor', 'completed', 'failed'], npc: ['', 'ally', 'friendly', 'neutral', 'wary', 'hostile', 'dead'], faction: ['', 'allied', 'friendly', 'neutral', 'unfriendly', 'hostile'], location: ['', 'unvisited', 'visited', 'cleared'], event: ['', 'upcoming', 'underway', 'past'], item: ['', 'held', 'lost', 'sought'], lore: [''] };
const audTag = r => r.audience === 'party' ? '<span class="tag ok">Shared with party</span>' : r.audience === 'some' ? `<span class="tag purple">Shared with ${esc((r.audience_users || []).map(u => S.party.find(p => p.user_id === u)?.char_name || nameOf(u)).join(', '))}</span>` : '<span class="tag gm">GM only</span>';
const players = () => S.party.filter(p => p.role === 'player' && p.status === 'active');
function audienceFields(r = {}) {
  return `<fieldset style="border:1px solid var(--line);border-radius:8px"><legend>Who can see it</legend>
   <label class="check"><input type="radio" name="aud" value="gm" ${(r.audience || 'gm') === 'gm' ? 'checked' : ''}> Only Dungeon Masters</label>
   <label class="check"><input type="radio" name="aud" value="party" ${r.audience === 'party' ? 'checked' : ''}> The whole party</label>
   <label class="check"><input type="radio" name="aud" value="some" ${r.audience === 'some' ? 'checked' : ''}> Only these players:</label>
   <div class="pill-list" style="padding-left:24px">${players().map(p => `<label class="check"><input type="checkbox" name="au" value="${p.user_id}" ${(r.audience_users || []).includes(p.user_id) ? 'checked' : ''}> ${esc(p.char_name || p.display_name)}</label>`).join('') || '<span class="note">No players yet</span>'}</div></fieldset>`;
}
const readAudience = d => { const aud = $('[name=aud]:checked', d)?.value || 'gm'; const users = $$('[name=au]:checked', d).map(i => i.value); if (aud === 'some' && !users.length) throw new Error('Pick at least one player, or choose another option.'); return { audience: aud, audience_users: aud === 'some' ? users : [] }; };

async function gmNote(type, id) { return (await q(sb.from('gm_notes').select('*').eq('campaign_id', S.camp.id).eq('subject_type', type).eq('subject_id', id).limit(1)))[0] || null; }
async function saveGmNote(type, id, body, title = '') {
  const cur = await gmNote(type, id);
  if (cur) await q(sb.from('gm_notes').update({ body, title }).eq('id', cur.id));
  else if (body.trim()) await q(sb.from('gm_notes').insert({ campaign_id: S.camp.id, subject_type: type, subject_id: id, body, title }));
}

// Published adventures can carry a ready-made codex. Loading adds every entry the campaign doesn't
// have yet (matched by kind and name), all GM-only, so it is safe to run again.
export async function loadBookCodex(doc) {
  const root = (await q(sb.from('library_adventure').select('content').eq('doc', doc).is('parent', null).limit(1)))[0];
  const list = root?.content?.codex || [];
  if (!list.length) return 0;
  const have = new Set((await q(sb.from('codex').select('kind,name').eq('campaign_id', S.camp.id))).map(r => r.kind + '|' + r.name.toLowerCase()));
  const rows = list.filter(c => KINDS[c.kind] && !have.has(c.kind + '|' + c.name.toLowerCase()))
    .map(c => ({ campaign_id: S.camp.id, kind: c.kind, name: c.name, summary: c.summary || '', status: c.status || '', sort: c.sort || 0, data: c.data || {}, audience: 'gm', audience_users: [] }));
  for (let i = 0; i < rows.length; i += 50) await q(sb.from('codex').insert(rows.slice(i, i + 50), { defaultToNull: false }));
  return rows.length;
}

// Book handouts reference library images ('lib:' paths); they start GM-only like any handout.
export async function loadBookHandouts(doc) {
  const root = (await q(sb.from('library_adventure').select('content').eq('doc', doc).is('parent', null).limit(1)))[0];
  const list = root?.content?.handouts || [];
  if (!list.length) return 0;
  const have = new Set((await q(sb.from('handouts').select('file_path').eq('campaign_id', S.camp.id))).map(h => h.file_path));
  const rows = list.filter(h => !have.has('lib:' + h.library_path)).map(h => ({ campaign_id: S.camp.id, kind: h.kind === 'map' ? 'map' : 'image', title: h.title.slice(0, 160),
    body: `${h.group || 'Handout'} · Adventure Book, page ${h.page}`, file_path: 'lib:' + h.library_path, audience: 'gm', audience_users: [] }));
  for (let i = 0; i < rows.length; i += 50) await q(sb.from('handouts').insert(rows.slice(i, i + 50), { defaultToNull: false }));
  return rows.length;
}

export async function bookHandoutsDialog(done) {
  const list = await q(sb.rpc('library_adventures')).catch(() => []);
  const avail = [];
  for (const a of list) { const r = (await q(sb.from('library_adventure').select('content').eq('doc', a.doc).is('parent', null).limit(1)))[0]; if (r?.content?.handouts?.length) avail.push({ ...a, n: r.content.handouts.length }); }
  const d = dialog(`<h2>Handouts from a published adventure</h2>${avail.length ? `<p>Adds the adventure's player handouts, portraits and player maps. They stay <b>GM only</b> until you reveal or show them. Ones you already have are skipped.</p>
    <ul class="list">${avail.map(a => `<li><div class="main"><div class="t">${esc(a.title)}</div><div class="note">${a.n} handouts and maps</div></div><button class="primary small" data-hx="${esc(a.doc)}">Load</button></li>`).join('')}</ul>`
    : '<p>No installed adventure includes handouts yet. An administrator installs them from the Administration page.</p>'}<div class="row end"><button id="hxclose">Close</button></div>`, { wide: true });
  act($('#hxclose', d), () => closeDialog());
  $$('[data-hx]', d).forEach(b => act(b, async () => { const n = await loadBookHandouts(b.dataset.hx); closeDialog(); toast(n ? `Added ${n} handouts and maps. They are GM only until you reveal them.` : 'Every handout from that adventure is already here.'); done?.(); }));
}

async function bookCodexDialog(done) {
  const list = await q(sb.rpc('library_adventures')).catch(() => []);
  const withCodex = [];
  for (const a of list) { const r = (await q(sb.from('library_adventure').select('content').eq('doc', a.doc).is('parent', null).limit(1)))[0]; if (r?.content?.codex?.length) withCodex.push({ ...a, n: r.content.codex.length }); }
  const d = dialog(`<h2>Load from a published adventure</h2>${withCodex.length ? `<p>Adds the adventure's quests, NPCs, factions, places, world events and important items to this campaign. Everything starts as <b>GM only</b>; share each entry when the players learn about it. Entries you already have are skipped.</p>
    <ul class="list">${withCodex.map(a => `<li><div class="main"><div class="t">${esc(a.title)}</div><div class="note">${a.n} entries</div></div><button class="primary small" data-cx="${esc(a.doc)}">Load</button></li>`).join('')}</ul>`
    : '<p>No installed adventure includes ready-made quests and characters yet. An administrator installs them from the Administration page.</p>'}<div class="row end"><button id="cxclose">Close</button></div>`, { wide: true });
  act($('#cxclose', d), () => closeDialog());
  $$('[data-cx]', d).forEach(b => act(b, async () => { const n = await loadBookCodex(b.dataset.cx); closeDialog(); toast(n ? `Added ${n} entries. They are GM only until you share them.` : 'Everything from that adventure is already here.'); done?.(); }));
}

// ---------------------------------------------------------------- codex (quests, NPCs, factions, places, events, items, lore)
let codexLive = null; // stops the listener of the page drawn before
export async function codexPage(m, kind = 'quest', focus, quiet) {
  if (!KINDS[kind]) kind = 'npc';
  const gm = isGM();
  const [every, nodes, notes] = await Promise.all([q(sb.from('codex').select('*').eq('campaign_id', S.camp.id).order('sort').order('created_at')), gm ? loadNodes() : [],
    gm ? q(sb.from('gm_notes').select('subject_id,body').eq('campaign_id', S.camp.id).eq('subject_type', 'codex')) : []]);
  const rows = every.filter(r => r.kind === kind);
  // A picture is a handout of its own (made by keep.js); players get only those that were shared with them.
  const drawn = rows.map(r => r.data?.picture).filter(Boolean), pics = new Map(drawn.length ? (await q(sb.from('handouts').select('id,title,file_path').in('id', drawn))).map(h => [h.id, h]) : []);
  const picOf = r => { const h = pics.get(r.data?.picture); return h?.file_path ? `<a data-read href="${esc(readHref({ handout: h.id }))}" title="Open in a window of its own" style="display:inline-block"><img class="entrypic" data-file="${esc(h.file_path)}" alt="${esc(r.name)}" loading="lazy"></a>` : ''; };
  const noted = new Map(notes.map(n => [n.subject_id, n.body])), noteOf = id => noted.get(id);
  // Who and what an entry leads to: the scenes it is played in, and entries that name it or that it names.
  const about = new Map(every.map(r => [r.id, [r.summary, ...(r.data?.updates || []).map(u => u.text), noteOf(r.id)].filter(Boolean).join('\n')]));
  const leads = r => { const n = gm && nodeFor(r, nodes); return `${n ? `<p style="margin:8px 0 0"><a class="btn small" href="${route('adventure', n.id)}">🗺 Open its scenes in the adventure guide</a> ${boardsButton(n.id, r.kind === 'quest' ? 'quest' : 'place')}</p>` : ''}${chips(connected(r, every, e => about.get(e.id)))}`; };
  const tabs = kind === 'quest' && !gm ? '' : `<nav class="tabs">${Object.entries(KINDS).filter(([k]) => gm ? k !== 'quest' : true).map(([k, [l, , ic]]) => `<a href="${route(gm ? 'codex' : 'quests', k)}" class="${k === kind ? 'on' : ''}">${ic} ${l}</a>`).join('')}</nav>`;
  const groups = kind === 'quest' ? [['Active', r => !r.status || r.status === 'active'], ['Rumors and leads', r => r.status === 'rumor'], ['Completed', r => r.status === 'completed'], ['Failed', r => r.status === 'failed']] : [['', () => true]];
  const item = r => `<li id="x-${r.id}" class="${r.id === focus ? 'here' : ''}"><div class="main"><div class="t">${esc(r.name)} ${r.status && kind !== 'quest' ? `<span class="tag">${esc(r.status)}</span>` : ''}${r.value != null && (kind === 'faction' || kind === 'npc') ? ` <span class="tag ${r.value > 0 ? 'ok' : r.value < 0 ? 'warn' : ''}">${kind === 'faction' ? 'Reputation' : 'Attitude'} ${r.value > 0 ? '+' : ''}${r.value}</span>` : ''} ${gm ? audTag(r) : ''}</div>
     ${picOf(r)}${r.summary ? `<div class="prose">${fmt(r.summary)}</div>` : ''}${gm && noteOf(r.id) ? `<div class="secret prose">${fmt(noteOf(r.id))}</div>` : ''}${r.data?.updates?.length ? `<ul class="act">${r.data.updates.map(u => `<li>${esc(u.text)}<time>${esc(ago(u.at))}</time></li>`).join('')}</ul>` : ''}${leads(r)}</div>
     ${gm ? `<div class="row"><button class="small" data-pin="${r.id}" title="Add to your GM screen" aria-label="Add ${esc(r.name)} to your GM screen">🖥</button><button class="small" data-edit="${r.id}">Edit</button>${r.audience === 'gm' ? `<button class="small primary" data-share="${r.id}">Share with party</button>` : ''}</div>` : ''}</li>`;
  const label = gm ? KINDS[kind][0] : kind === 'quest' ? 'Quest log' : KINDS[kind][0];
  m.innerHTML = `<div class="pagehead"><div><h1>${gm && kind !== 'quest' ? 'NPCs, factions & places' : label}</h1><p>${gm ? 'Everything starts hidden. Share an entry with the whole party or with chosen players when they learn of it.' : 'What your crew knows so far.'}</p></div>${gm ? `<div class="row"><button id="frombook">📚 Load from the book</button><button class="primary" id="add">➕ New ${KINDS[kind][1].toLowerCase()}</button></div>` : ''}</div>
   ${!gm ? `<nav class="tabs">${Object.entries(KINDS).map(([k, [l, , ic]]) => `<a href="${route('quests', k)}" class="${k === kind ? 'on' : ''}">${ic} ${l}</a>`).join('')}</nav>` : tabs}
   ${rows.length ? groups.map(([g, f]) => { const list = rows.filter(f); return list.length ? `<section class="card">${g ? `<h2>${g}</h2>` : ''}<ul class="list">${list.map(item).join('')}</ul></section>` : ''; }).join('') : `<div class="empty">${gm ? 'Nothing here yet.' : 'Nothing has been shared with you yet.'}</div>`}`;
  hydrateFiles(m).catch(fail);
  if (gm) {
    act($('#add', m), () => codexDialog(kind, null, () => codexPage(m, kind)));
    act($('#frombook', m), () => bookCodexDialog(() => codexPage(m, kind)));
    wireBoards(m);
    $$('[data-pin]', m).forEach(b => pinButton(b, () => { const r = rows.find(x => x.id === b.dataset.pin); return { k: 'codex', ref: r.id, t: r.name }; }));
    $$('[data-edit]', m).forEach(b => act(b, () => codexDialog(kind, rows.find(r => r.id === b.dataset.edit), () => codexPage(m, kind))));
    $$('[data-share]', m).forEach(b => act(b, async () => { const r = rows.find(x => x.id === b.dataset.share); await q(sb.from('codex').update({ audience: 'party' }).eq('id', r.id)); await sharePicture(r, { audience: 'party', audience_users: [] }); toast(`${esc(r.name)} is now visible to the party.`); codexPage(m, kind); }));
  }
  if (focus && !quiet) $('#x-' + focus, m)?.scrollIntoView({ block: 'center' });
  codexLive?.(); const offs = ['codex', 'back'].map(n => on(n, () => { if (m.isConnected && !$('#dlg').open) codexPage(m, kind, focus, true).catch(fail); })); codexLive = () => offs.forEach(off => off());
}

// The picture of an entry is seen by whoever sees the entry.
const sharePicture = async (r, aud) => { if (r.data?.picture) await q(sb.rpc('reveal_handout', { p_handout: r.data.picture, p_audience: aud.audience, p_users: aud.audience_users, p_announce: false })); };

export async function codexDialog(kind, r, done) {
  const note = r ? (await gmNote('codex', r.id))?.body || '' : '';
  const k = KINDS[kind];
  const d = dialog(`<form id="xf"><h2>${r ? 'Edit' : 'New'} ${k[1].toLowerCase()}</h2>
   <label class="fld"><span>Name</span><input name="name" maxlength="160" required value="${esc(r?.name || '')}"></label>
   <div class="grid2"><label class="fld"><span>Status</span><select name="status">${STATUS[kind].map(s => `<option value="${s}" ${(r?.status || (kind === 'quest' ? 'active' : '')) === s ? 'selected' : ''}>${s || '—'}</option>`).join('')}</select></label>
   ${kind === 'faction' || kind === 'npc' ? `<label class="fld"><span>${kind === 'faction' ? 'Reputation (−10 to +10)' : 'Attitude to the crew (−3 to +3)'}</span><input type="number" name="value" min="${kind === 'faction' ? -10 : -3}" max="${kind === 'faction' ? 10 : 3}" value="${r?.value ?? 0}"></label>` : ''}</div>
   <label class="fld"><span>What the players know (shown to whoever you share it with)</span><textarea name="summary" rows="5" maxlength="8000">${esc(r?.summary || '')}</textarea></label>
   ${kind === 'quest' ? `<label class="fld"><span>Add a quest update (players see it with a date)</span><input name="upd" maxlength="300" placeholder="The harbormaster pointed us to the old lighthouse."></label>` : ''}
   <label class="fld"><span>🔒 Secret GM notes (never shown to players)</span><textarea name="note" rows="4">${esc(note)}</textarea></label>
   ${audienceFields(r || {})}
   <div class="row end" style="margin-top:12px">${r ? '<button type="button" class="danger" id="xdel">Delete</button><span class="spacer"></span>' : ''}<button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  $('#xf', d).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try {
      const aud = readAudience(d);
      const data = { ...(r?.data || {}) };
      if (v.upd?.trim()) data.updates = [{ text: v.upd.trim(), at: new Date().toISOString() }, ...(data.updates || [])].slice(0, 30);
      const row = { campaign_id: S.camp.id, kind, name: v.name.trim(), summary: v.summary, status: v.status || '', value: v.value === undefined || v.value === '' ? null : +v.value, data, ...aud };
      const saved = r ? await q(sb.from('codex').update(row).eq('id', r.id).select().single()) : await q(sb.from('codex').insert(row).select().single());
      await saveGmNote('codex', saved.id, v.note || '', saved.name);
      if (r && (r.audience !== aud.audience || JSON.stringify(r.audience_users || []) !== JSON.stringify(aud.audience_users))) await sharePicture(saved, aud);
      closeDialog(); toast('Saved.'); done?.(saved);
    } catch (x) { fail(x); }
  };
  act($('#xdel', d), async () => { if (!await confirmBox(`Delete ${esc(r.name)}?`, 'Delete', true)) return; await q(sb.from('codex').delete().eq('id', r.id)); closeDialog(); done?.(); });
}

// ---------------------------------------------------------------- GM notes
export async function notesPage(m, focus) {
  const notes = await q(sb.from('gm_notes').select('*').eq('campaign_id', S.camp.id).eq('subject_type', 'campaign').order('updated_at', { ascending: false }));
  const cur = notes.find(n => n.id === focus) || null;
  m.innerHTML = `<div class="pagehead"><div><h1>🔒 GM notes</h1><p>Private to Dungeon Masters. Players can never load these, even by asking the server directly.</p></div><button class="primary" id="nn">New note</button></div>
   <div class="guide"><nav class="tree"><ul>${notes.map(n => `<li><a href="${route('notes', n.id)}" class="${n.id === focus ? 'on' : ''}">${esc(n.title || 'Untitled')}<span class="spacer"></span><small class="note">${esc(ago(n.updated_at))}</small></a></li>`).join('') || '<li class="note" style="padding:8px">No notes yet.</li>'}</ul></nav>
   <section class="card">${cur ? `<form id="nf"><input name="title" maxlength="160" value="${esc(cur.title)}" aria-label="Title" style="font:700 20px Cinzel,serif"><textarea name="body" rows="22" style="margin-top:8px" aria-label="Note">${esc(cur.body)}</textarea>
     <div class="row" style="margin-top:8px"><span class="note" id="nst">Saved ${esc(ago(cur.updated_at))}</span><span class="spacer"></span><button type="button" class="danger" id="ndel">Delete</button></div></form>` : '<p class="muted">Pick a note or start a new one. Notes save automatically as you type.</p>'}</section></div>`;
  act($('#nn', m), async () => { const n = await q(sb.from('gm_notes').insert({ campaign_id: S.camp.id, subject_type: 'campaign', title: 'New note' }).select().single()); location.hash = route('notes', n.id); });
  if (!cur) return;
  let t; const f = $('#nf', m);
  f.oninput = () => { $('#nst').textContent = 'Saving…'; clearTimeout(t); t = setTimeout(async () => { try { await q(sb.from('gm_notes').update({ title: f.title.value, body: f.body.value }).eq('id', cur.id)); tell('note', { id: cur.id, title: f.title.value, body: f.body.value }); $('#nst').textContent = 'Saved'; } catch (x) { $('#nst').textContent = 'Not saved: ' + x.message; } }, 700); };
  on('win:note', n => { if (n.id !== cur.id || n.gone || !f.isConnected || f.contains(document.activeElement)) return; f.title.value = n.title; f.body.value = n.body; });
  act($('#ndel', m), async () => { if (!await confirmBox('Delete this note?', 'Delete', true)) return; await q(sb.from('gm_notes').delete().eq('id', cur.id)); tell('note', { id: cur.id, gone: true }); location.hash = route('notes'); });
}

// ---------------------------------------------------------------- journal
// Private entries are read by their writer and the DMs. A player asks to publish one; a DM approves or denies it.
const JS = { draft: ['Private (writer and DM)', ''], submitted: ['Waiting for DM approval', 'warn'], published: ['Published', 'ok'], gm: ['DM only', 'gm'] };
const byGm = r => S.party.find(p => p.user_id === r.author)?.role === 'gm';
const openWriters = new Set(); // whose drop-downs are open; kept while moving around the site
// Notes a player keeps on the character sheet show in their journal straight from the sheet, so they are never out of
// date or there twice. Publishing them makes one entry, whose id comes from the campaign and the character, and
// publishing again updates that entry.
const NOTES_MAX = 20000; // the longest entry the database takes
const sheetText = (notes, ship) => [String(notes || '').trim(), String(ship || '').trim() && 'Ship notes\n' + String(ship).trim()].filter(Boolean).join('\n\n').slice(0, NOTES_MAX);
async function notesEntryId(owner, char) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(['7ds-sheet-notes', S.camp.id, owner, char].join('|')))).slice(0, 16);
  b[6] = b[6] & 15 | 128; b[8] = b[8] & 63 | 128;
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
async function sheetNotes(entries) {
  const who = S.party.filter(p => p.role === 'player' && p.status === 'active' && p.char_id && (isGM() || p.user_id === S.user.id));
  if (!who.length) return [];
  const chars = await q(sb.from('characters').select('id,owner,updated_at,notes:data->>notes,ship:data->ship->>notes').in('owner', who.map(p => p.user_id)).in('id', who.map(p => p.char_id)));
  const out = await Promise.all(who.map(async p => {
    const c = chars.find(c => c.owner === p.user_id && c.id === p.char_id), body = c && sheetText(c.notes, c.ship);
    if (!body) return null;
    const entry = await notesEntryId(c.owner, c.id), copy = entries.find(e => e.id === entry);
    return copy?.body.trim() === body.trim() ? null : { id: 'sheet-' + c.owner, sheet: true, entry, copy, author: c.owner, title: 'Notes from the character sheet', body, at: c.updated_at };
  }));
  return out.filter(Boolean);
}
const setEntry = (id, status) => q(sb.from('journal_entries').update({ status }).eq('id', id));
export async function journalPage(m, filter = 'all') {
  const gm = isGM(), me = S.user.id;
  let rows = [], waiting = [], find = '', focus;
  const load = async () => {
    const [entries, recaps] = await Promise.all([
      q(sb.from('journal_entries').select('*').eq('campaign_id', S.camp.id)),
      q(sb.from('campaign_sessions').select('id,number,title,recap,starts_at,ended_at,updated_at').eq('campaign_id', S.camp.id).eq('recap_published', true).neq('recap', ''))
    ]);
    const sheets = await sheetNotes(entries);
    rows = [...[...sheets, ...entries.map(r => ({ ...r, at: r.updated_at }))].map(r => ({ ...r, who: nameOf(r.author), char: byGm(r) ? '' : charOf(r.author) || '' })),
      ...recaps.map(s => ({ id: s.id, recap: true, title: `${s.number ? `Session ${s.number}` : 'Session'}${s.title ? ': ' + s.title : ''}`, body: s.recap, at: s.ended_at || s.starts_at || s.updated_at, who: '', char: '' }))]
      .sort((a, b) => !!b.sheet - !!a.sheet || new Date(b.at) - new Date(a.at));
    waiting = entries.filter(r => r.status === 'submitted' && r.author !== me);
  };
  await load();
  focus = rows.find(r => r.id === filter)?.id; // the address of one entry
  if (focus) openWriters.add(rows.find(r => r.id === focus).author);
  if (!['mine', 'review'].includes(filter) || (filter === 'review' && !gm)) filter = 'all';
  m.innerHTML = `<div class="pagehead"><div><h1>Campaign journal</h1><p>${gm ? 'The story so far: published entries and session recaps. You can read players’ private entries and the notes on their character sheets, and you approve what they publish.' : 'The story so far: published entries and session recaps. Your own entries and the notes on your character sheet stay between you and the Dungeon Master until you publish them.'}</p></div><button class="primary" id="nj">✒️ New entry</button></div>
   <nav class="tabs" id="jtabs"></nav>
   <input type="search" id="jfind" placeholder="Search the journal…" aria-label="Search the journal" style="margin-bottom:12px">
   <div id="jlist"></div>`;
  const buttons = r => {
    if (r.recap) return `<a class="btn small" href="${route(gm ? 'sessions' : 'calendar', r.id)}">📅 Open the session</a>`;
    if (r.sheet) return r.author === me ? `<button class="small primary" data-pubnotes="${r.id}">${r.copy ? 'Publish the latest version' : 'Publish to the campaign'}</button><a class="btn small" href="${route('character')}">🧑 Open my sheet</a>` : '';
    const mine = r.author === me, b = (to, label, cls = '') => `<button class="small ${cls}" data-js="${r.id}" data-to="${to}">${label}</button>`;
    return (gm && r.status === 'submitted' && !mine ? b('published', 'Approve', 'primary') + `<button class="small" data-deny="${r.id}">Deny</button>` : '')
      + (gm && mine && r.status !== 'published' ? b('published', 'Publish', 'primary') : '')
      + (!gm && mine && r.status === 'draft' ? b('submitted', 'Publish to the campaign', 'primary') : '')
      + (!gm && mine && r.status === 'submitted' ? b('draft', 'Keep private') : '')
      + (r.status === 'published' && (mine || gm) ? b(byGm(r) ? 'gm' : 'draft', 'Make private') : '')
      + (mine || gm ? `<button class="small" data-je="${r.id}">Edit</button>` : '');
  };
  const card = r => `<article class="card ${r.id === focus ? 'here' : ''}"><div class="row"><h3 style="margin:0">${esc(r.title)}</h3>${r.recap ? '<span class="tag">Session recap</span>' : r.sheet ? `<span class="tag">${JS.draft[0]}</span>` : r.status !== 'published' ? `<span class="tag ${JS[r.status][1]}">${JS[r.status][0]}</span>` : ''}<span class="spacer"></span><span class="note">${r.who ? esc(r.who) + ' · ' : ''}${r.sheet ? 'follows the sheet' : esc(ago(r.at))}</span></div>
     ${r.image_url ? `<img data-file="${esc(r.image_url)}" alt="" style="max-width:100%;max-height:360px;border-radius:8px;margin-top:8px">` : ''}<div class="prose" style="margin-top:6px">${fmt(r.body)}</div>
     <div class="row" style="margin-top:8px">${buttons(r)}</div></article>`;
  // Everything: each player's entries in a drop-down under their character's name, then recaps and the DM's own entries.
  const folders = (shown, searching) => {
    const by = new Map(), rest = [];
    for (const r of shown) { if (r.recap || byGm(r)) rest.push(r); else by.has(r.author) ? by.get(r.author).push(r) : by.set(r.author, [r]); }
    return [...by].map(([id, list]) => ({ id, list, name: list[0].char || list[0].who, player: list[0].char ? list[0].who : '' })).sort((a, b) => a.name.localeCompare(b.name))
      .map(f => { const wait = gm ? f.list.filter(r => r.status === 'submitted').length : 0;
        return `<details class="x" data-writer="${f.id}" ${searching || openWriters.has(f.id) ? 'open' : ''}><summary>${esc(f.name)}${f.player ? ` <span class="note">${esc(f.player)}</span>` : ''}<span class="spacer"></span>${wait ? `<span class="tag warn">${wait} to approve</span>` : ''}<span class="note">${f.list.length} ${f.list.length === 1 ? 'entry' : 'entries'}</span></summary><div>${f.list.map(card).join('')}</div></details>`; }).join('') + rest.map(card).join('');
  };
  const draw = async () => {
    const tab = (k, label) => `<a href="${route('journal', k)}" class="${filter === k ? 'on' : ''}">${label}</a>`;
    $('#jtabs', m).innerHTML = tab('all', 'Everything') + tab('mine', 'Mine') + (gm && (waiting.length || filter === 'review') ? tab('review', `To approve ${waiting.length ? `<span class="badge">${waiting.length}</span>` : ''}`) : '');
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = (filter === 'mine' ? rows.filter(r => r.author === me) : filter === 'review' ? waiting : rows)
      .filter(r => { const t = `${r.title} ${r.body} ${r.who} ${r.char}`.toLowerCase(); return words.every(w => t.includes(w)); });
    const list = $('#jlist', m);
    list.innerHTML = (filter === 'all' ? folders(shown, words.length) : shown.map(card).join('')) || `<div class="empty">${words.length ? 'Nothing in the journal matches that.' : filter === 'review' ? 'Nothing is waiting for you.' : 'No entries here yet.'}</div>`;
    if (!words.length) $$('[data-writer]>summary', list).forEach(s => s.addEventListener('click', () => { const d = s.parentElement; openWriters[d.open ? 'delete' : 'add'](d.dataset.writer); }));
    const entry = id => rows.find(r => r.id === id);
    $$('[data-je]', list).forEach(b => act(b, () => journalDialog(entry(b.dataset.je), refresh)));
    $$('[data-pubnotes]', list).forEach(b => act(b, () => { const r = entry(b.dataset.pubnotes); journalDialog(r.copy ? { ...r.copy, body: r.body } : null, refresh, { id: r.entry, title: 'Session notes', body: r.body }); }));
    $$('[data-js]', list).forEach(b => act(b, async () => { const to = b.dataset.to; await setEntry(b.dataset.js, to); toast(to === 'published' ? 'Published to the campaign.' : to === 'submitted' ? 'Sent to the Dungeon Master to approve.' : 'This entry is private now.'); await refresh(); }));
    $$('[data-deny]', list).forEach(b => act(b, () => denyDialog(entry(b.dataset.deny), refresh)));
    await hydrateFiles(list);
  };
  const refresh = async () => { await load(); if (m.isConnected && $('#jlist', m)) await draw(); };
  $('#jfind', m).oninput = e => { find = e.target.value.trim(); draw().catch(fail); };
  act($('#nj', m), () => journalDialog(null, () => { openWriters.add(me); return refresh(); }));
  await draw();
  if (focus) $('.here', m)?.scrollIntoView({ block: 'center' });
  on('characters', p => { // hit points change all the time; only new notes matter here
    const c = p.new; if (!c?.owner || $('#dlg').open || !S.party.some(x => x.user_id === c.owner && x.char_id === c.id)) return;
    const now = c.data && sheetText(c.data.notes, c.data.ship?.notes), shown = rows.find(r => r.sheet && r.author === c.owner)?.body || '';
    if (now !== shown) refresh().catch(fail);
  });
  for (const t of ['journal_entries', 'campaign_sessions', 'back']) on(t, () => { if (!$('#dlg').open) refresh().catch(fail); });
}

// Denying returns the entry to its writer as a private one, and tells them in a private message.
function denyDialog(r, done) {
  const d = dialog(`<form id="jdf"><h2>Deny “${esc(r.title)}”?</h2><p>It goes back to being private. ${esc(r.who)} gets a private message from you saying so.</p>
   <label class="fld"><span>Reason (optional)</span><textarea name="why" rows="3" maxlength="1000"></textarea></label>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Deny</button></div></form>`);
  $('#jdf', d).onsubmit = async e => {
    e.preventDefault(); const b = $('button.primary', d), why = e.target.why.value.trim(); if (b.disabled) return; b.disabled = true;
    try {
      await setEntry(r.id, 'draft');
      closeDialog(); done?.();
      const th = await q(sb.rpc('start_dm', { p_campaign: S.camp.id, p_users: [r.author] }));
      await q(sb.from('dm_messages').insert({ thread_id: th, campaign_id: S.camp.id, body: `Your journal entry “${r.title}” wasn't approved, so it is still private.${why ? '\n' + why : ''}` }));
      toast(`Denied. ${esc(r.who)} has a message about it.`);
    } catch (x) { fail(x); b.disabled = false; }
  };
}

// `notes`: what the player is publishing from the character sheet, { id, title, body }.
function journalDialog(r, done, notes) {
  const gm = isGM(), theirs = r && r.author !== S.user.id;
  // New entries start private (the first choice). A DM editing a player's entry leaves it as private, waiting or published as it was.
  const choices = theirs ? [] : gm ? [['gm', 'Private: only Dungeon Masters'], ['published', 'Publish to the campaign']] : [['draft', 'Private: only you and the Dungeon Master'], ['submitted', 'Publish to the campaign, once the Dungeon Master approves']];
  const now = notes ? 'submitted' : !r ? choices[0]?.[0] : gm ? (r.status === 'published' ? 'published' : 'gm') : r.status === 'draft' ? 'draft' : 'submitted';
  const d = dialog(`<form id="jf"><h2>${notes ? 'Publish your notes' : r ? 'Edit entry' : 'New journal entry'}</h2>${notes ? '<p>Take out anything the others shouldn’t read. Your character sheet keeps the full notes.</p>' : ''}
   <label class="fld"><span>Title</span><input name="title" maxlength="160" required value="${esc((r || notes)?.title || '')}"></label>
   <label class="fld"><span>Entry</span><textarea name="body" rows="8" maxlength="${NOTES_MAX}">${esc((r || notes)?.body || '')}</textarea></label>
   <label class="fld"><span>Picture or sketch (optional)</span><input type="file" name="img" accept="image/*"></label>
   ${choices.length ? `<fieldset style="border:1px solid var(--line);border-radius:8px"><legend>Who can see it</legend>${choices.map(([k, l]) => `<label class="check"><input type="radio" name="status" value="${k}" ${k === now ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>` : ''}
   ${r && !gm && r.status === 'published' ? '<p class="note">Changing a published entry sends it back to the Dungeon Master for approval.</p>' : ''}
   <div class="row end" style="margin-top:12px">${r ? '<button type="button" class="danger" id="jdel">Delete</button><span class="spacer"></span>' : ''}<button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  $('#jf', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target; const v = Object.fromEntries(new FormData(f));
    try {
      const file = f.img.files[0]; const img = file ? await uploadFile(file, 'shared/' + S.user.id) : r?.image_url || null;
      const row = { campaign_id: S.camp.id, title: v.title.trim(), body: v.body, image_url: img, ...(v.status ? { status: v.status } : {}) };
      if (r) await q(sb.from('journal_entries').update(row).eq('id', r.id)); else await q(sb.from('journal_entries').insert(notes ? { ...row, id: notes.id } : row));
      closeDialog(); toast(v.status === 'submitted' ? 'Sent to the Dungeon Master to approve.' : 'Journal saved.'); done?.();
    } catch (x) { fail(x); }
  };
  act($('#jdel', d), async () => { if (!await confirmBox('Delete this entry?', 'Delete', true)) return; await q(sb.from('journal_entries').delete().eq('id', r.id)); closeDialog(); done?.(); });
}

// ---------------------------------------------------------------- handouts
// Book handouts in the order of the book; ones you made yourself come after, newest first.
const inBookOrder = async rows => { try { return (await import('./booksort.js')).bookSort(rows); } catch { return rows; } };
let handoutsLive = [];
export async function handoutsPage(m, focus) {
  const gm = isGM();
  const rows = await inBookOrder(await q(sb.from('handouts').select('*').eq('campaign_id', S.camp.id).order('created_at', { ascending: false })));
  m.innerHTML = `<div class="pagehead"><div><h1>${gm ? 'Handouts & maps' : 'Shared handouts'}</h1><p>${gm ? 'Upload letters, maps and pictures. Players only see what you reveal, and the files themselves stay locked until then.' : 'Letters, maps and pictures your Dungeon Master has shared. Each one can be opened in a window of its own, to keep in view while you play.'}</p></div><div class="row"><button id="tobooks">📕 Your rulebooks</button>${gm ? '<button id="hbook">📚 Load from the book</button><button class="primary" id="nh">➕ New handout</button>' : ''}</div></div>
   ${rows.length ? `<div class="cards">${rows.map(h => `<article class="card" id="h-${h.id}" ${h.id === focus ? 'style="border-color:var(--brass);border-width:2px"' : ''}><div class="row"><h3 style="margin:0">${esc(h.title)}</h3><span class="tag">${h.kind}</span>${gm ? audTag(h) : ''}<span class="spacer"></span>${readLink({ handout: h.id })}</div>
     ${h.file_path ? (/\.pdf$/i.test(h.file_path) ? `<p><a class="btn" data-read href="${esc(readHref({ handout: h.id }))}">📄 Open PDF</a></p>` : `<a data-read href="${esc(readHref({ handout: h.id }))}" title="Open in a window of its own"><img data-file="${esc(h.file_path)}" alt="${esc(h.title)}" loading="lazy" onload="this.style.minHeight=''" style="min-height:220px;width:100%;max-height:420px;object-fit:contain;border-radius:8px;margin-top:8px;background:var(--paper2)"></a>`) : ''}
     ${h.body ? `<div class="prose" style="margin-top:8px">${fmt(h.body)}</div>` : ''}${h.revealed_at ? `<p class="note">Shared ${esc(ago(h.revealed_at))}</p>` : ''}
     ${gm ? `<div class="row" style="margin-top:8px"><button class="small" data-he="${h.id}">Edit</button>${h.audience !== 'party' ? `<button class="small primary" data-hr="${h.id}">Reveal to party</button>` : `<button class="small" data-hh="${h.id}">Hide again</button>`}<button class="small" data-hs="${h.id}" title="Pops it up on every player's screen">🎭 Show to the table</button><button class="small" data-pin="${h.id}" title="Add to your GM screen">🖥 GM screen</button></div>` : ''}</article>`).join('')}</div>`
     : `<div class="empty">${gm ? 'No handouts yet.' : 'Nothing has been shared with you yet.'}</div>`}<div id="ownbooks" style="margin-top:18px"></div>`;
  hydrateFiles(m).catch(fail); // not waited for: the buttons below must work while the pictures load
  const own = $('#ownbooks', m); import('./shelf.js').then(s => s.shelf(own, { game: campGame(S.camp), share: gm ? () => handoutsPage(m) : null })).catch(fail);
  if (focus) $('#h-' + focus, m)?.scrollIntoView({ behavior: 'smooth' });
  $('#tobooks', m).onclick = () => $('#ownbooks', m).scrollIntoView({ behavior: 'smooth' });
  // (drawing again must not listen twice: each new handout would double the work)
  handoutsLive.forEach(off => off()); handoutsLive = [];
  if (!gm) { const again = () => { if (m.isConnected) handoutsPage(m, focus).catch(fail); }; handoutsLive = ['handouts', 'back'].map(n => on(n, again)); return; }
  act($('#nh', m), () => handoutDialog(null, () => handoutsPage(m)));
  act($('#hbook', m), () => bookHandoutsDialog(() => handoutsPage(m)));
  $$('[data-pin]', m).forEach(b => pinButton(b, () => { const h = rows.find(x => x.id === b.dataset.pin); return { k: 'hand', ref: h.id, t: h.title }; }));
  $$('[data-hs]', m).forEach(b => act(b, async () => { await q(sb.rpc('vtt_spotlight', { p_campaign: S.camp.id, p_handout: b.dataset.hs })); toast('Showing it to everyone at the table.'); handoutsPage(m); }));
  $$('[data-he]', m).forEach(b => act(b, () => handoutDialog(rows.find(r => r.id === b.dataset.he), () => handoutsPage(m))));
  $$('[data-hr]', m).forEach(b => act(b, async () => { await q(sb.rpc('reveal_handout', { p_handout: b.dataset.hr, p_audience: 'party', p_users: [], p_announce: true })); toast('Revealed and announced in General.'); handoutsPage(m); }));
  $$('[data-hh]', m).forEach(b => act(b, async () => { await q(sb.rpc('reveal_handout', { p_handout: b.dataset.hh, p_audience: 'gm', p_users: [], p_announce: false })); handoutsPage(m); }));
}

// What the file store accepts (the 'files' bucket).
const HANDOUT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'];
// preset fills in a new handout; preset.file is a File, as if it had been chosen in the window.
export function handoutDialog(h, done, preset = {}) {
  const had = h?.file_path || preset.file_path;
  const d = dialog(`<form id="hf"><h2>${h ? 'Edit handout' : 'New handout'}</h2>
   <label class="filedrop" id="hdrop"><input type="file" name="file" accept="${HANDOUT_TYPES.join(',')}"><b>${had ? '📤 Replace the file' : '📤 Upload a picture, map or PDF'}</b><span class="note" id="hfile" aria-live="polite">Click to choose a file, or drop one here. Up to 25 MB.${had ? '' : ' You can also leave this empty and only write text.'}</span><img id="hprev" alt="" hidden></label>
   <div class="grid2"><label class="fld"><span>Title</span><input name="title" maxlength="160" required value="${esc(h?.title || preset.title || '')}"></label>
   <label class="fld"><span>Kind</span><select name="kind">${['text', 'image', 'map'].map(k => `<option ${(h?.kind || preset.kind) === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label></div>
   <label class="fld"><span>Text (optional)</span><textarea name="body" rows="6" maxlength="20000">${esc(h?.body || preset.body || '')}</textarea></label>
   ${audienceFields(h || {})}
   <div class="row end" style="margin-top:10px">${h ? '<button type="button" class="danger" id="hdel">Delete</button><span class="spacer"></span>' : ''}<button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  const form = $('#hf', d), drop = $('#hdrop', d), prev = $('#hprev', d), hint = $('#hfile', d).textContent;
  const picked = () => {
    const file = form.file.files[0], bad = file && (!HANDOUT_TYPES.includes(file.type) ? 'Choose a picture (PNG, JPG, WebP or GIF) or a PDF.' : file.size > 25 * 1024 * 1024 ? 'Files can be up to 25 MB.' : '');
    if (bad) { form.file.value = ''; fail(new Error(bad)); }
    const f = bad ? null : file;
    if (prev.src) URL.revokeObjectURL(prev.src);
    prev.hidden = !f?.type.startsWith('image/');
    if (prev.hidden) prev.removeAttribute('src'); else prev.src = URL.createObjectURL(f);
    $('#hfile', d).textContent = f ? `${f.name} (${f.size < 1e6 ? Math.max(1, Math.round(f.size / 1e3)) + ' KB' : (f.size / 1e6).toFixed(1) + ' MB'})` : hint;
    if (!f) return;
    const title = form.elements.title;
    if (!title.value.trim()) title.value = f.name.replace(/\.[^.]+$/, '').replace(/[_\s]+/g, ' ').trim().slice(0, 160);
    if (!h && form.kind.value === 'text' && f.type.startsWith('image/')) form.kind.value = 'image';
  };
  form.file.onchange = picked;
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => {
    e.preventDefault(); drop.classList.remove('over'); if (!e.dataTransfer.files.length) return;
    const one = new DataTransfer(); one.items.add(e.dataTransfer.files[0]); form.file.files = one.files; picked();
  };
  if (preset.file) { const one = new DataTransfer(); one.items.add(preset.file); form.file.files = one.files; picked(); }
  form.onsubmit = async e => {
    e.preventDefault(); const f = e.target; const v = Object.fromEntries(new FormData(f));
    const b = $('button.primary', f); if (b.disabled) return; b.disabled = true;
    try {
      const aud = readAudience(d);
      const file = f.file.files[0];
      if (file) b.textContent = 'Uploading…';
      const path = file ? await uploadFile(file, 'gm') : h?.file_path || preset.file_path || null;
      const row = { campaign_id: S.camp.id, title: v.title.trim(), kind: v.kind, body: v.body, file_path: path };
      const saved = h ? await q(sb.from('handouts').update(row).eq('id', h.id).select().single()) : await q(sb.from('handouts').insert({ ...row, audience: 'gm' }).select().single());
      if (aud.audience !== (h?.audience || 'gm') || JSON.stringify(aud.audience_users) !== JSON.stringify(h?.audience_users || []))
        await q(sb.rpc('reveal_handout', { p_handout: saved.id, p_audience: aud.audience, p_users: aud.audience_users, p_announce: aud.audience === 'party' }));
      closeDialog(); toast(preset.saved?.(saved) || 'Handout saved.'); done?.(saved);
    } catch (x) { fail(x); b.disabled = false; b.textContent = 'Save'; }
  };
  act($('#hdel', d), async () => { if (!await confirmBox('Delete this handout?', 'Delete', true)) return; await q(sb.from('handouts').delete().eq('id', h.id)); if (h.file_path && !h.file_path.startsWith('lib:') && !await inUse(h.file_path)) await sb.storage.from('files').remove([h.file_path]); closeDialog(); done?.(); });
}

// A map can be a handout, a board and a picture in the guide at once: the file stays while anything shows it.
async function inUse(path) {
  const has = (t, col) => sb.from(t).select('id').eq('campaign_id', S.camp.id).like(col, `%${path}%`).limit(1);
  return (await Promise.all([has('handouts', 'file_path'), has('vtt_boards', 'map_path'), has('adventure_nodes', 'content->>maps'), has('adventure_nodes', 'content->>encounters'), has('adventure_nodes', 'content->>run')].map(q))).some(r => r.length);
}

// ---------------------------------------------------------------- sessions and calendar
function ics(s) {
  const dt = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const end = new Date(new Date(s.starts_at).getTime() + (s.duration_min || 180) * 60e3);
  const txt = t => String(t || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Plot & Party//Campaigns//EN', 'BEGIN:VEVENT', `UID:${s.id}@7ds`, `DTSTAMP:${dt(new Date())}`, `DTSTART:${dt(s.starts_at)}`, `DTEND:${dt(end)}`,
    `SUMMARY:${txt(S.camp.name + ': ' + (s.title || 'Session ' + (s.number || '')))}`, `DESCRIPTION:${txt(s.objectives)}`, `LOCATION:${txt(s.place)}`,
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Session tomorrow', 'END:VALARM', 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Session in one hour', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function downloadIcs(s) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics(s)], { type: 'text/calendar' })); a.download = (s.title || 'session').replace(/[^\w]+/g, '-') + '.ics'; a.click(); }

let sessionsLive = []; // stops the listeners of the page drawn before
export async function sessionsPage(m, focus) {
  const gm = isGM(), here = location.hash;
  const [sessions, rsvps] = await Promise.all([
    q(sb.from('campaign_sessions').select('*').eq('campaign_id', S.camp.id).order('starts_at', { ascending: false, nullsFirst: true })),
    q(sb.from('session_rsvps').select('*').eq('campaign_id', S.camp.id))
  ]);
  if (location.hash !== here) return; // another page was opened meanwhile
  const upcoming = sessions.filter(s => s.status === 'scheduled' || s.status === 'live').reverse();
  const past = sessions.filter(s => s.status === 'ended' || s.status === 'cancelled');
  const mine = s => rsvps.find(r => r.session_id === s.id && r.user_id === S.user.id)?.status;
  const rs = s => { const list = rsvps.filter(r => r.session_id === s.id); return ['yes', 'maybe', 'no'].map(k => { const w = list.filter(r => r.status === k); return w.length ? `<span class="tag ${k === 'yes' ? 'ok' : k === 'no' ? 'warn' : ''}">${k === 'yes' ? 'Coming' : k === 'no' ? "Can't make it" : 'Maybe'}: ${esc(w.map(r => S.party.find(p => p.user_id === r.user_id)?.char_name || nameOf(r.user_id)).join(', '))}</span>` : ''; }).join(' ') || '<span class="note">No replies yet</span>'; };
  const card = s => `<article class="card" id="s-${s.id}" ${s.id === focus ? 'style="border-color:var(--brass);border-width:2px"' : ''}><div class="row"><h3 style="margin:0">${s.number ? `Session ${s.number}: ` : ''}${esc(s.title || 'Untitled session')}</h3>${s.status === 'live' ? '<span class="tag ok">Live now</span>' : s.status === 'cancelled' ? '<span class="tag warn">Cancelled</span>' : ''}<span class="spacer"></span><b>${esc(when(s.starts_at))}</b></div>
    ${s.place ? `<p class="note">📍 ${esc(s.place)}${s.duration_min ? ` · about ${Math.round(s.duration_min / 60 * 10) / 10} hours` : ''}</p>` : ''}
    ${s.objectives ? `<div class="sec"><h4>Objectives</h4><div class="prose">${fmt(s.objectives)}</div></div>` : ''}
    ${s.recap && (s.recap_published || gm) ? `<details class="x" ${s.id === focus ? 'open' : ''}><summary>Recap ${!s.recap_published ? '<span class="tag gm">Not published</span>' : ''}</summary><div class="prose">${fmt(s.recap)}</div></details>` : ''}
    ${s.status === 'scheduled' || s.status === 'live' ? `<div class="row" style="margin-top:6px">${rs(s)}</div>${!gm ? `<div class="row" style="margin-top:8px"><span class="note">Can you come?</span>${[['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']].map(([k, l]) => `<button class="small ${mine(s) === k ? 'primary' : ''}" data-rsvp="${k}" data-s="${s.id}">${l}</button>`).join('')}</div>` : ''}` : ''}
    <div class="row" style="margin-top:8px">${s.starts_at && s.status === 'scheduled' ? `<button class="small" data-ics="${s.id}">📅 Add to my calendar (with reminders)</button><a class="btn small" href="${esc(googleUrl(s))}" target="_blank" rel="noopener noreferrer">Add to Google Calendar</a>` : ''}
    ${gm ? `${s.starts_at && s.status === 'scheduled' ? `<button class="small" data-inv="${s.id}">📨 Invite players</button>` : ''}<button class="small" data-se="${s.id}">Edit</button>${s.status === 'scheduled' ? `<a class="btn small primary" href="${route('live', s.id)}">⚓ Start this session</a>` : ''}${s.status === 'live' ? `<a class="btn small primary" href="${route('table')}">Return to the live session</a>` : ''}${s.recap && !s.recap_published ? `<button class="small" data-pub="${s.id}">Publish recap</button>` : ''}` : ''}</div></article>`;
  const now = new Date(); const y = now.getFullYear(), mo = now.getMonth();
  const first = new Date(y, mo, 1), startDay = (first.getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate();
  const cells = []; for (let i = 0; i < 42; i++) { const d = new Date(y, mo, 1 - startDay + i); cells.push(d); }
  const onDay = d => sessions.filter(s => s.starts_at && new Date(s.starts_at).toDateString() === d.toDateString());
  m.innerHTML = `<div class="pagehead"><div><h1>${gm ? 'Sessions & recaps' : 'Session calendar'}</h1><p>${gm ? 'Schedule sessions, collect RSVPs, keep prep notes and publish recaps.' : 'Upcoming sessions, your RSVPs and recaps of past voyages.'}</p></div>${gm ? '<button class="primary" id="ns">📅 Schedule a session</button>' : ''}</div>
   <div class="cols"><div><h2>Upcoming</h2>${upcoming.length ? upcoming.map(card).join('') : '<div class="empty">Nothing scheduled.</div>'}<h2 style="margin-top:20px">Past sessions</h2>${past.length ? past.map(card).join('') : '<div class="empty">No past sessions yet.</div>'}</div>
   <section class="card"><h2>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2><div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="h">${d}</div>`).join('')}
    ${cells.map(d => `<div class="d ${d.getMonth() !== mo ? 'out' : ''} ${d.toDateString() === now.toDateString() ? 'today' : ''}">${d.getDate()}${onDay(d).map(s => `<a class="ev" href="${route(gm ? 'sessions' : 'calendar', s.id)}">${esc(new Date(s.starts_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }))} ${esc(s.title || 'Session')}</a>`).join('')}</div>`).join('')}</div></section></div>`;
  if (focus) $('#s-' + focus, m)?.scrollIntoView({ behavior: 'smooth' });
  $$('[data-rsvp]', m).forEach(b => act(b, async () => { await q(sb.from('session_rsvps').upsert({ session_id: b.dataset.s, campaign_id: S.camp.id, user_id: S.user.id, status: b.dataset.rsvp, updated_at: new Date().toISOString() })); toast('Thanks, your DM can see your reply.'); sessionsPage(m, focus); }));
  $$('[data-ics]', m).forEach(b => b.onclick = () => downloadIcs(sessions.find(s => s.id === b.dataset.ics)));
  const again = () => { if (!$('#dlg').open) sessionsPage(m, focus).catch(fail); };
  sessionsLive.forEach(off => off()); sessionsLive = [on('session_rsvps', again), on('campaign_sessions', again), on('back', again)];
  if (!gm) return;
  act($('#ns', m), () => sessionDialog(null, sessions, () => sessionsPage(m)));
  $$('[data-inv]', m).forEach(b => act(b, () => inviteDialog(sessions.find(s => s.id === b.dataset.inv))));
  $$('[data-se]', m).forEach(b => act(b, () => sessionDialog(sessions.find(s => s.id === b.dataset.se), sessions, () => sessionsPage(m, b.dataset.se))));
  $$('[data-pub]', m).forEach(b => act(b, async () => { await q(sb.rpc('publish_recap', { p_session: b.dataset.pub })); toast('Recap published to the Session recaps channel.'); sessionsPage(m); }));
}

export async function sessionDialog(s, all = [], done) {
  const prep = s ? (await gmNote('session', s.id))?.body || '' : '';
  const nextNum = Math.max(0, ...all.map(x => +x.number || 0)) + 1;
  const d = dialog(`<form id="sdf"><h2>${s ? 'Edit session' : 'Schedule a session'}</h2>
   <div class="grid3"><label class="fld"><span>Number</span><input type="number" name="number" min="0" value="${s?.number ?? nextNum}"></label>
   <label class="fld"><span>Date and time</span><input type="datetime-local" name="starts_at" value="${esc(toLocalInput(s?.starts_at))}"></label>
   <label class="fld"><span>Length (minutes)</span><input type="number" name="duration_min" min="0" max="1440" value="${s?.duration_min ?? 180}"></label></div>
   <div class="grid2"><label class="fld"><span>Title</span><input name="title" maxlength="160" value="${esc(s?.title || '')}"></label><label class="fld"><span>Where (table, video link…)</span><input name="place" maxlength="300" value="${esc(s?.place || '')}"></label></div>
   <label class="fld"><span>Objectives (players see these)</span><textarea name="objectives" rows="3" maxlength="4000">${esc(s?.objectives || '')}</textarea></label>
   <label class="fld"><span>🔒 Prep notes (GM only)</span><textarea name="prep" rows="4">${esc(prep)}</textarea></label>
   <label class="fld"><span>Recap</span><textarea name="recap" rows="5" maxlength="20000">${esc(s?.recap || '')}</textarea></label>
   <label class="fld"><span>Status</span><select name="status">${['scheduled', 'live', 'ended', 'cancelled'].map(x => `<option ${(s?.status || 'scheduled') === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
   <div class="row end">${s ? '<button type="button" class="danger" id="sdel">Delete</button><span class="spacer"></span>' : ''}<button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  $('#sdf', d).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try {
      const row = { campaign_id: S.camp.id, number: v.number === '' ? null : +v.number, starts_at: v.starts_at ? new Date(v.starts_at).toISOString() : null, duration_min: v.duration_min === '' ? null : +v.duration_min,
        title: v.title, place: v.place, objectives: v.objectives, recap: v.recap, status: v.status };
      const saved = s ? await q(sb.from('campaign_sessions').update(row).eq('id', s.id).select().single()) : await q(sb.from('campaign_sessions').insert(row).select().single());
      await saveGmNote('session', saved.id, v.prep || '', 'Prep: ' + (saved.title || 'session'));
      closeDialog(); toast('Session saved.'); done?.(saved);
    } catch (x) { fail(x); }
  };
  act($('#sdel', d), async () => { if (!await confirmBox('Delete this session?', 'Delete', true)) return; await q(sb.from('campaign_sessions').delete().eq('id', s.id)); closeDialog(); done?.(); });
}
