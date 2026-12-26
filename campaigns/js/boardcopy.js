// "Copy this board": a new board with the same ground, scenery and (if wanted) creatures. The party's own tokens
// stay behind, and so does the fight: the copy is an ordinary board that belongs to no quest.
import { sb, S, $, esc, q, act, fail, dialog, closeDialog } from './core.js';
import { playerTitle, boardShort } from './boardnames.js';

// Players read a copy's name when it is on the table, so a name that tells what is coming is not offered again.
export const copyName = (b, land) => 'My boards - ' + (playerTitle(b.name) === 'The table' ? land || 'Copy of a board' : boardShort(b.name)).slice(0, 100);

export async function copyBoard(b, { name, people }) {
  const cid = S.camp.id, rows = t => q(sb.from(t).select('*').eq('board_id', b.id)), [[was], props, tokens] = await Promise.all([q(sb.from('vtt_boards').select('*').eq('id', b.id)), rows('vtt_props'), people ? rows('vtt_tokens') : []]);
  if (!was) throw new Error('That board is gone.');
  const fresh = ({ id, created_at, updated_at, ...row }) => row, { id } = await q(sb.from('vtt_boards').insert({ ...fresh(was), name, sort: 0 }).select('id').single());
  const put = async (t, list) => { if (list.length) await q(sb.from(t).insert(list.map(x => ({ ...fresh(x), campaign_id: cid, board_id: id })))); };
  try { await put('vtt_props', props); await put('vtt_tokens', tokens.filter(t => t.kind !== 'pc' && !t.member_user)); }
  catch (x) { await q(sb.from('vtt_boards').delete().eq('id', id)).catch(() => {}); throw x; } // all of it or nothing
  return id;
}

export function copyDialog(b, land, made) {
  const d = dialog(`<form id="cpform"><h2>Copy this board</h2><p class="note">You get a second board with the same ground and scenery, to change as you like. “${esc(b.name)}” stays as it is.</p>
    <label class="fld"><span>Name</span><input name="name" required maxlength="120" value="${esc(copyName(b, land))}"><small class="note">Players can read this name when the board is on the table, without “My boards”.</small></label>
    <label class="check"><input type="checkbox" name="people" checked> Copy the creatures, people and labels too (never the party)</label>
    <div class="row end"><button type="button" id="cpcancel">Cancel</button><button class="primary">Copy the board</button></div></form>`), f = $('#cpform', d);
  act($('#cpcancel', d), () => closeDialog());
  let busy = false;
  f.onsubmit = async e => {
    e.preventDefault(); const name = f.elements.name.value.trim(); if (busy || !name) return; busy = true;
    try { const id = await copyBoard(b, { name, people: f.people.checked }); closeDialog(); await made(id); } catch (x) { busy = false; fail(x); }
  };
}
