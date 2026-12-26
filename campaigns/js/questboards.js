// "Open this quest's boards": every board that belongs to a part of the adventure, in one list. A board belongs to a
// quest when it is in the quest's folder (see boardnames.js), or when a fight or a step of the quest is played on it.
import { sb, S, $, $$, esc, q, act, dialog, closeDialog, route } from './core.js';
import { loadNodes, plain } from './ways.js';
import { boardFolder, boardShort } from './boardnames.js';
import { GROUNDS } from './grounds.js';

export const boardsButton = (id, what = 'quest') => `<button type="button" class="small" data-qboards="${id}">🎲 Open this ${what}’s boards</button>`;
export const wireBoards = el => $$('[data-qboards]', el).forEach(b => act(b, () => boardsOf(b.dataset.qboards)));

async function boardsOf(id) {
  const [nodes, boards, state] = await Promise.all([loadNodes(), q(sb.from('vtt_boards').select('id,name,map_path').eq('campaign_id', S.camp.id).order('sort').order('created_at')), q(sb.from('vtt_state').select('board_id').eq('campaign_id', S.camp.id).maybeSingle())]);
  const top = nodes.find(n => n.id === id); if (!top) throw new Error('That part of the adventure no longer exists.');
  const part = [top]; for (const n of part) part.push(...nodes.filter(x => x.parent_id === n.id)); // (grows while it is read: everything below it)
  const pages = await q(sb.from('adventure_nodes').select('encounters:content->encounters,run:content->run').in('id', part.map(n => n.id)));
  const played = new Set(pages.flatMap(p => [...(p.encounters || []), ...(p.run?.steps || [])]).map(x => x.board?.id).filter(Boolean)), titles = new Set(part.map(n => plain(n.title)));
  const own = b => titles.has(plain(boardFolder(b))), list = boards.filter(b => own(b) || played.has(b.id)).sort((a, b) => own(b) - own(a));
  const open = (key, value) => { sessionStorage.setItem(key, value); closeDialog(); location.hash = route('table'); };
  const d = dialog(`<h2>Boards: ${esc(top.title)}</h2>${list.length ? `<p class="note">A board opens for you alone. Players see it once you put it on the table.</p>
    <ul class="list">${list.map(b => { const about = [own(b) ? '' : boardFolder(b), GROUNDS.find(g => g.path === b.map_path)?.name].filter(Boolean).join(' · ');
    return `<li><div class="main"><div class="t">${esc(boardShort(b.name))}${b.id === state?.board_id ? ' <span class="tag ok">on the table</span>' : ''}</div>${about ? `<div class="note">${esc(about)}</div>` : ''}</div><button class="small primary" data-qopen="${b.id}" aria-label="Open ${esc(boardShort(b.name))}">Open</button></li>`; }).join('')}</ul>`
    : '<p>No board has been made for this yet. You can start one from a painted landscape.</p>'}
    <div class="row end"><button id="qbnew">🏔 New board for this</button><button id="qbclose">Close</button></div>`, { wide: true });
  $$('[data-qopen]', d).forEach(b => { b.onclick = () => open('7ds-open-board', b.dataset.qopen); });
  $('#qbnew', d).onclick = () => open('7ds-new-board', top.title); $('#qbclose', d).onclick = () => closeDialog();
}
