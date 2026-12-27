// #/keep/<entries>: handouts, quests, people, places and the like that the GM assistant wrote (keepplan.js),
// brought here by its link and saved in the campaign with their pictures. Only the Dungeon Master sees them
// until they are shared. The same link clicked again finds what it saved the first time.
import { sb, S, $, $$, esc, q, act, uid } from './core.js';
import { fromLink } from './boardplan.js';
import { readKeep, ONE } from './keepplan.js';
import { paintKeep } from './keeppaint.js';

const WHERE = { handout: ['handouts', 'title'], journal: ['journal_entries', 'title'], note: ['gm_notes', 'title'] }; // all others are codex entries
const tableOf = k => WHERE[k] || ['codex', 'name'];
const PLACE = { handout: id => `handouts/${id}`, journal: id => `journal/${id}`, note: id => `notes/${id}`, quest: id => `quests/${id}` };
const hrefOf = (cid, e) => `#/c/${cid}/${(PLACE[e.kind] || (id => `codex/${e.kind}/${id}`))(e.id)}`;
const MARK = { handout: '🗺', quest: '📜', npc: '🧑', faction: '🏴', location: '🏝', event: '🌊', item: '💎', lore: '📚', journal: '📓', note: '🔒' };

// The same entry in the same campaign always has the same id, so a second click finds it.
async function idFor(cid, e) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(['7ds-assistant', cid, JSON.stringify(e)].join('|')))).slice(0, 16);
  b[6] = b[6] & 15 | 128; b[8] = b[8] & 63 | 128;
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

export async function page(m, code) {
  let list = null;
  if (code) { try { list = (await fromLink(code)).keep; } catch { /* said below */ } if (!Array.isArray(list) || !list.length || !list.every(e => ONE[e?.kind] && typeof e.name === 'string' && e.name.trim() && typeof e.text === 'string')) list = null; }
  if (!list) return paste(m, code ? 'This link is broken or cut short.' : '');
  return choose(m, list);
}
// Without a link that works: the text itself can be pasted.
function paste(m, why) {
  m.innerHTML = `<div class="card" style="max-width:640px;margin:24px auto"><h2>From the GM assistant</h2><p>${why ? esc(why) + ' ' : ''}Press Copy text in your GM assistant, then paste it here.</p>
    <textarea id="ktext" rows="10" style="width:100%" aria-label="What the assistant wrote"></textarea><div class="row end" style="margin-top:8px"><button class="primary" id="kread">Save to my campaign</button></div></div>`;
  $('#ktext', m).focus(); act($('#kread', m), () => choose(m, readKeep($('#ktext', m).value).list));
}
async function choose(m, list) {
  const mine = (await q(sb.rpc('my_campaigns'))).filter(c => c.role === 'gm' && c.membership === 'active' && c.status !== 'archived');
  if (!mine.length) throw new Error('Only a Dungeon Master can save these, and you run no campaign here.');
  if (mine.length === 1) return check(m, mine[0], list);
  m.innerHTML = `<div class="card" style="max-width:480px;margin:24px auto"><h2>Which campaign is this for?</h2>${mine.map(c => `<button style="width:100%;margin-top:8px" data-camp="${c.id}">${esc(c.name)}</button>`).join('')}</div>`;
  $$('[data-camp]', m).forEach(b => act(b, () => check(m, mine.find(c => c.id === b.dataset.camp), list)));
}

const journalText = e => [e.text, e.notes].filter(Boolean).join('\n\n').slice(0, 20000);
// What is there already, and what has the name of something that is.
async function check(m, camp, list) {
  m.innerHTML = '<div class="loading" role="status">Saving to your campaign…</div>';
  const had = {}, names = {};
  for (const t of new Set(list.map(e => tableOf(e.kind)[0]))) {
    const col = t === 'codex' ? 'name' : 'title'; let read = sb.from(t).select(t === 'codex' ? 'id,kind,name,audience,made:data->>made' : t === 'handouts' ? 'id,title,audience,file_path' : t === 'journal_entries' ? 'id,title,body,status,author' : 'id,title,body').eq('campaign_id', camp.id);
    if (t === 'gm_notes') read = read.eq('subject_type', 'campaign');
    const rows = await q(read); had[t] = new Set(rows.map(r => r.id));
    names[t] = new Map(rows.filter(r => t !== 'journal_entries' || r.author === S.user.id).map(r => [`${r.kind || ''}|${r[col].trim().toLowerCase()}`, r]));
  }
  const all = [], seen = new Set();
  for (const e of list) {
    const id = await idFor(camp.id, e), t = tableOf(e.kind)[0]; if (seen.has(id)) continue; seen.add(id);
    const same = names[t].get(`${t === 'codex' ? e.kind : ''}|${e.name.trim().toLowerCase()}`);
    // (one that took the place of another keeps that one's id, and is known by its mark, its file or its words)
    const again = same && (same.made === id || same.file_path?.includes(id) || same.body?.trim() === (e.kind === 'journal' ? journalText(e) : e.text));
    all.push({ ...e, mark: id, id: again ? same.id : id, there: had[t].has(id) || again, same: !had[t].has(id) && !again && same || null });
  }
  const clash = all.filter(e => e.same);
  if (!clash.length) return save(m, camp, all);
  const open = clash.filter(e => (e.same.audience || 'gm') !== 'gm' || e.same.status === 'published');
  m.innerHTML = `<div class="card" style="max-width:560px;margin:24px auto"><h2>You have ${clash.length === 1 ? 'one' : 'some'} with the same name</h2><ul class="list">${clash.map(e => `<li>${MARK[e.kind]} ${esc(e.name)} <span class="tag">${ONE[e.kind]}</span></li>`).join('')}</ul>
    <p>Replacing puts the assistant’s version in place of yours. Your own secret notes stay.${open.length ? ` <b>Players can see ${open.map(e => esc(e.same.name || e.same.title)).join(', ')} already, so they would see the new version at once.</b>` : ''}</p>
    <div class="row end"><button id="kboth">Keep both</button><button class="primary" id="kswap">Replace</button></div></div>`;
  act($('#kboth', m), () => save(m, camp, all.map(e => ({ ...e, same: null })))); act($('#kswap', m), () => save(m, camp, all));
}

const upload = async (cid, canvas, mark) => {
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', .88)), path = `${cid}/gm/${mark}-${uid()}.jpg`;
  await q(sb.storage.from('files').upload(path, blob, { contentType: 'image/jpeg', upsert: false })); return path;
};
async function secret(cid, type, id, title, body) {
  if (!body) return;
  let find = sb.from('gm_notes').select('id,body').eq('campaign_id', cid).eq('subject_type', type).eq('subject_id', id); if (type === 'campaign') find = find.eq('title', title.slice(0, 160)); // notes of a handout are found by their title
  const cur = (await q(find.limit(1)))[0];
  if (!cur) return q(sb.from('gm_notes').insert({ campaign_id: cid, subject_type: type, subject_id: id, title: title.slice(0, 160), body }));
  if (!cur.body.includes(body)) await q(sb.from('gm_notes').update({ body: `${cur.body.trim()}\n\n${body}`.trim().slice(0, 50000) }).eq('id', cur.id));
}
async function save(m, camp, all) {
  const cid = camp.id, notes = [], out = []; let n = 0;
  for (const e of all) {
    m.innerHTML = `<div class="loading" role="status">${all.length > 1 ? `Saving ${++n} of ${all.length}: ` : 'Saving '}${esc(e.name)}…</div>`;
    if (e.there) { out.push(e); continue; }
    let pic = null; try { pic = await paintKeep(e, new URL('../fonts/', import.meta.url)); } catch (x) { notes.push(`${e.name}: ${x.message} Everything else was saved.`); }
    const file = pic && await upload(cid, pic, e.mark), id = e.same?.id || e.id, put = async (t, row) => { await q(e.same ? sb.from(t).update(row).eq('id', id) : sb.from(t).insert({ id, campaign_id: cid, ...row })); };
    try {
      if (e.kind === 'handout') {
        await put('handouts', { title: e.name, body: e.text, kind: e.look === 'map' ? 'map' : e.look === 'picture' ? 'image' : 'text', ...(file || !e.same ? { file_path: file } : {}), ...(e.same ? {} : { audience: 'gm' }) });
        await secret(cid, 'campaign', '', `Handout: ${e.name}`, e.notes);
      } else if (e.kind === 'journal') await put('journal_entries', { title: e.name, body: journalText(e), ...(e.same ? {} : { status: 'gm', author: S.user.id }) });
      else if (e.kind === 'note') await put('gm_notes', { title: e.name, body: e.text, ...(e.same ? {} : { subject_type: 'campaign', subject_id: '' }) });
      else {
        const was = e.same && await q(sb.from('codex').select('data,audience,audience_users,status,value').eq('id', id).single()); let data = { ...was?.data, made: e.mark };
        // An entry's picture is a handout of its own, so it can be shown at the table and is locked the same way.
        const old = file && data.picture && (await q(sb.from('handouts').update({ file_path: file }).eq('id', data.picture).select('id')))[0];
        if (file && !old) { const h = await q(sb.from('handouts').insert({ campaign_id: cid, title: e.name, body: '', kind: 'image', file_path: file, audience: was?.audience || 'gm', audience_users: was?.audience_users || [] }).select('id').single()); data = { ...data, picture: h.id }; }
        await put('codex', { kind: e.kind, name: e.name, summary: e.text, status: e.status || was?.status || '', value: e.value ?? was?.value ?? null, data, ...(was ? {} : { audience: 'gm' }) });
        await secret(cid, 'codex', id, e.name, e.notes);
      }
    } catch (x) { if (file) sb.storage.from('files').remove([file]).catch(() => {}); throw x; }
    out.push({ ...e, id });
  }
  if (out.length === 1 && !notes.length) return location.replace(hrefOf(cid, out[0]));
  const old = out.every(e => e.there);
  m.innerHTML = `<div class="card" style="max-width:640px;margin:24px auto"><h2>${old ? 'Already in' : 'Saved to'} ${esc(camp.name)}</h2><p>Only you can see ${out.length === 1 ? 'it' : 'them'} until you share ${out.length === 1 ? 'it' : 'them'}.</p>
    <ul class="list">${out.map(e => `<li><div class="main"><a class="t" href="${hrefOf(cid, e)}">${MARK[e.kind]} ${esc(e.name)}</a> <span class="tag">${ONE[e.kind]}</span></div></li>`).join('')}</ul>${notes.map(t => `<p class="note">${esc(t)}</p>`).join('')}</div>`;
}
