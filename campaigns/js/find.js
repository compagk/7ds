// "Find": one box that opens anything in the campaign by name. Button in the header, Ctrl/Cmd + K,
// or "/" when not typing. It lists only what the server lets this person read.
import { sb, S, $, $$, esc, q, fail, isGM, route, when } from './core.js';
import { entryRoute, memberRoute, loadNodes, KIND_ICON } from './ways.js';

const KEEP_MS = 60e3, SHOWN = 30;
const KIND_NAME = { quest: 'Quest', npc: 'NPC', faction: 'Faction', location: 'Location', event: 'World event', item: 'Item', lore: 'Lore' };
const CARD = { creature: 'Creature', npc: 'Person', unbound: 'Unbound technique', relic: 'Godshard', godshard: 'Godshard technique' };
let kept = { key: '', at: 0, list: null };

function things() {
  const key = S.camp.id + S.user.id;
  if (!kept.list || kept.key !== key || Date.now() - kept.at > KEEP_MS) {
    const list = load(); kept = { key, at: Date.now(), list };
    list.catch(() => { if (kept.list === list) kept.list = null; });
  }
  return kept.list;
}
async function load() {
  const gm = isGM(), cid = S.camp.id;
  const rows = (table, cols, by = 'created_at') => q(sb.from(table).select(cols).eq('campaign_id', cid).order(by, { ascending: false }).limit(1000));
  const [codex, hands, sessions, journal, nodes, fights, notes, brew, foes] = await Promise.all([
    q(sb.from('codex').select('id,kind,name,status').eq('campaign_id', cid).order('sort').limit(1000)),
    rows('handouts', 'id,title,kind'), rows('campaign_sessions', 'id,number,title,starts_at'), rows('journal_entries', 'id,title', 'updated_at'),
    ...(gm ? [loadNodes(), rows('encounters', 'id,name,status'), q(sb.from('gm_notes').select('id,title').eq('campaign_id', cid).eq('subject_type', 'campaign')),
      rows('homebrew', 'id,name,kind'), rows('monsters', 'id,name,kind:data->>kind')] : [[], [], [], [], []])
  ]);
  const cards = gm ? (await import('./cards.js').then(x => x.loadDeck()).catch(e => (console.warn('cards', e), { cards: [] }))).cards : [];
  const byId = new Map(nodes.map(n => [n.id, n]));
  return [
    ...S.party.filter(p => p.status === 'active').map(p => ({ t: p.char_name || p.display_name, note: p.char_name ? p.display_name : p.role === 'gm' ? 'Dungeon Master' : 'Crew', icon: '👥', href: memberRoute(p) })),
    ...codex.map(e => ({ t: e.name, note: [KIND_NAME[e.kind], e.status].filter(Boolean).join(' · '), icon: KIND_ICON[e.kind], href: entryRoute(e), quest: e.kind === 'quest' && e.status === 'active' })),
    ...nodes.map(n => ({ t: n.title, note: [n.kind[0].toUpperCase() + n.kind.slice(1), byId.get(n.parent_id)?.title].filter(Boolean).join(' · '), icon: '🗺', href: route('adventure', n.id), now: n.id === S.camp.current_node })),
    ...hands.map(h => ({ t: h.title, note: 'Handout', icon: '🖼', href: route('handouts', h.id) })),
    ...sessions.map(s => ({ t: `${s.number ? `Session ${s.number}` : 'Session'}${s.title ? ': ' + s.title : ''}`, note: when(s.starts_at), icon: '📅', href: route(gm ? 'sessions' : 'calendar', s.id) })),
    ...journal.map(j => ({ t: j.title, note: 'Journal', icon: '📓', href: route('journal', j.id) })),
    ...fights.map(e => ({ t: e.name, note: 'Encounter · ' + e.status, icon: '⚔️', href: route('encounters', e.id) })),
    ...notes.map(n => ({ t: n.title || 'Untitled', note: 'GM note', icon: '🔒', href: route('notes', n.id) })),
    ...brew.map(b => ({ t: b.name, note: 'Homebrew', icon: '🧪', href: route('homebrew', b.kind, b.id) })),
    ...foes.map(b => ({ t: b.name, note: 'Bestiary', icon: '🧪', href: route('homebrew', b.kind === 'npc' ? 'npc' : 'creature', b.id) })),
    ...cards.filter(c => !c.id).map(c => ({ t: c.name, note: 'Card · ' + CARD[c.group], icon: '🃏', href: route('cards', c.group === 'relic' ? 'godshard' : c.group, encodeURIComponent(c.key)) }))
  ];
}

// Best first: the name itself, then names that start with the words, then a word that does, then the rest.
const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();
export function rank(list, find) {
  const f = fold(find).trim(), words = f.split(/\s+/);
  return list.map((x, i) => { const t = fold(x.t), all = t + ' ' + fold(x.note || '');
    return { x, i, s: !words.every(w => all.includes(w)) ? 0 : t === f ? 5 : t.startsWith(f) ? 4 : (' ' + t).includes(' ' + f) ? 3 : words.every(w => t.includes(w)) ? 2 : 1 }; })
    .filter(r => r.s).sort((a, b) => b.s - a.s || a.i - b.i).map(r => r.x);
}

export function openFind(pages) {
  if (!S.camp) return;
  let d = $('#finddlg');
  if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'finddlg' }); d.setAttribute('aria-label', 'Find anything in this campaign'); d.addEventListener('click', e => { if (e.target === d) d.close(); }); document.body.append(d); }
  if (d.open) return;
  d.innerHTML = `<div class="row"><input type="search" id="findq" autocomplete="off" placeholder="${isGM() ? 'A quest, person, place, scene, page…' : 'A quest, crewmate, handout, page…'}" aria-label="Find anything in this campaign" role="combobox" aria-expanded="true" aria-controls="findl"><button type="button" class="small" data-x>Close</button></div><ul id="findl" role="listbox" aria-label="Results"></ul>`;
  const input = $('#findq', d), box = $('#findl', d), menu = pages.map(p => ({ ...p, page: true }));
  let all = null, at = 0;
  const mark = i => { const o = $$('a', box); if (!o.length) return; at = (i + o.length) % o.length; o.forEach((a, k) => a.setAttribute('aria-selected', k === at)); input.setAttribute('aria-activedescendant', o[at].id); o[at].scrollIntoView({ block: 'nearest' }); };
  const draw = () => {
    const f = input.value.trim();
    const list = f ? rank([...menu, ...(all || [])], f).slice(0, SHOWN) : [...(all || []).filter(x => x.now), ...(all || []).filter(x => x.quest).slice(0, 5), ...menu];
    if (f) list.push({ t: `Search the books for “${f}”`, note: 'Library', icon: '📖', href: route('library', 'search', encodeURIComponent(f)) });
    box.innerHTML = list.map((x, i) => `<li role="presentation"><a role="option" id="find-${i}" aria-selected="false" tabindex="-1" href="${esc(x.href)}"><span class="ic" aria-hidden="true">${x.icon}</span><span class="main">${esc(x.t)}</span><span class="note">${esc(x.now ? 'Current scene' : x.note || '')}</span></a></li>`).join('') + (all ? '' : '<li class="note" role="presentation">Loading the campaign…</li>');
    mark(0);
  };
  input.oninput = draw;
  input.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(at + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Enter') { e.preventDefault(); $$('a', box)[at]?.click(); }
  };
  box.onclick = e => { if (e.target.closest('a') && !e.ctrlKey && !e.metaKey && !e.shiftKey) d.close(); };
  $('[data-x]', d).onclick = () => d.close();
  draw(); d.showModal(); input.focus();
  things().then(l => { all = l; if (d.open && input.isConnected) draw(); }, e => { all = []; fail(e); if (input.isConnected) draw(); });
}
