// Every fight written into the adventure, for the Encounters page and the tabletop's Fight list: the ones in
// the scene being played first, then the rest by scene. n is a fight's place in the adventure (1 is the
// first). They are made when they are started, so they always fit the party that is at the table.
import { sb, S, $$, esc, q, act } from './core.js';
import { loadTree, scenesInOrder, pathOf, questOf, setProgress } from './adventure.js';
import { foesFor, partyLevels } from './fightmodel.js';
import { difficulty } from './combat.js';
import { plain } from './ways.js';

export async function storyFights() {
  const [, rows] = await Promise.all([loadTree(), q(sb.from('adventure_nodes').select('id,title,page:content->page,encounters:content->encounters').eq('campaign_id', S.camp.id).not('content->encounters', 'is', null))]);
  const by = new Map(rows.map(r => [r.id, r])), all = [], seen = new Map();
  const ids = scenesInOrder().map(s => s.id), here = S.camp.current_node;
  for (const id of ids) for (const e of by.get(id)?.encounters || []) {
    if (!e.foes?.length) continue;
    const key = pathOf(id)[0].id + '|' + e.name + '|' + e.foes.map(f => f.name).join(), was = seen.get(key), x = { node: id, scene: by.get(id).title, page: by.get(id).page, quest: questOf(id), here: id === here, e };
    if (was) { if (x.here) Object.assign(was, x); continue; } // (one fight can belong to two scenes)
    x.n = all.length + 1; seen.set(key, x); all.push(x);
  }
  return [...all.filter(x => x.here), ...all.filter(x => !x.here)];
}

// What starting one takes, in the order the launchers want it: name, options, and what to do once it is made.
export const fightArgs = x => [x.e.name, { pcs: true, foes: foesFor(x.e), node: x.node, notes: x.e.text || '', rewards: x.e.rewards || {} }, () => x.node && setProgress({ id: x.node }, p => ['open', undefined].includes(p.status) ? { status: 'in_progress' } : {})];

// → { html, wire(el, launch, run) }. launch is what the guide's own fight buttons use; run opens a fight on
// the board made for it (content.encounters[].board.id), for the fights that have one.
export function fightList(list, { open = false } = {}) {
  const levels = partyLevels();
  const li = (x, i) => { const f = foesFor(x.e), d = difficulty(f.flatMap(y => Array(y.count).fill(y)), levels);
    return `<li data-name="${esc([x.e.name, x.quest, x.scene].join(' ').toLowerCase())}"><div class="main"><div class="t">${x.n}. ${esc(x.e.name)}${d ? ` <span class="tag">${d.label}</span>` : ''}</div><div class="note">${x.quest && plain(x.quest) !== plain(x.scene) ? esc(x.quest) + ' › ' : ''}${esc(x.scene)}${x.page ? `, page ${esc(x.page)}` : ''} · ${f.map(y => (y.count > 1 ? y.count + ' × ' : '') + esc(y.name)).join(', ')}</div></div><button class="small ${x.here ? 'primary' : ''}" data-story="${i}" aria-label="Start ${esc(x.e.name)}">Start</button>${x.e.board?.id ? `<button class="small" data-onboard="${i}" title="Open its board, with the foes in place, and start. Players see the board once you put it on the table" aria-label="Run ${esc(x.e.name)} on its board">🗺 Run on its board</button>` : ''}</li>`; };
  const now = list.map((x, i) => x.here ? li(x, i) : '').join(''), rest = list.map((x, i) => x.here ? '' : li(x, i)).join('');
  return {
    html: list.length ? `${now ? `<h4 class="tool-h">In this scene</h4><ul class="list vtt-list">${now}</ul>` : ''}${rest ? `<details class="x" ${open ? 'open' : ''}><summary>All fights in the adventure (${list.filter(x => !x.here).length})</summary><ul class="list vtt-list">${rest}</ul></details>` : ''}` : '',
    wire: (el, launch, run) => {
      $$('[data-story]', el).forEach(b => act(b, () => launch(...fightArgs(list[+b.dataset.story]))));
      $$('[data-onboard]', el).forEach(b => act(b, () => run(list[+b.dataset.onboard])));
    },
  };
}
