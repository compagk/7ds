// How things in a campaign lead to each other: where an entry, a scene or a line of activity opens,
// and which quests, people, places and scenes belong together because one names the other.
import { S, sb, q, esc, isGM, route } from './core.js';

export const KIND_ICON = { quest: '📜', npc: '🧑', faction: '🏴', location: '🏝', event: '🌊', item: '💎', lore: '📚' };

// The page of a quest, NPC, place and so on, opened at that entry.
export const entryRoute = r => r.kind === 'quest' ? route('quests', r.id) : route(isGM() ? 'codex' : 'quests', r.kind, r.id);
export const memberRoute = p => p.user_id === S.user.id && p.role === 'player' ? route('character') : route('party', p.user_id);

// ---------------------------------------------------------------- the adventure
// "1.3 Ship Without a Wake" and "DS01 Fortune Beneath the Waves" are the same thing with and
// without their number.
export const plain = t => String(t || '').replace(/^(?:\d+\.\d+|DS\d+)\s+/, '').replace(/[’]/g, "'").trim().toLowerCase();
export const loadNodes = () => q(sb.from('adventure_nodes').select('id,parent_id,kind,title,sort').eq('campaign_id', S.camp.id).order('sort'));
// The part of the adventure a quest or place is played in. A location comes before a scene of the
// same name: it lists its scenes, and opening it does not move the scene being played.
export function nodeFor(entry, nodes) {
  if (entry.kind !== 'quest' && entry.kind !== 'location') return null;
  const same = nodes.filter(n => n.kind !== 'adventure' && plain(n.title) === plain(entry.name));
  return same.find(n => n.kind === 'location') || same[0] || null;
}
// The quest or place a part of the adventure belongs to, looking upwards from a scene.
export function entriesFor(nodeId, nodes, entries) {
  const out = [];
  for (let n = nodes.find(x => x.id === nodeId); n; n = nodes.find(x => x.id === n.parent_id))
    for (const e of entries) if ((e.kind === 'quest' || e.kind === 'location') && plain(e.name) === plain(n.title) && !out.includes(e)) out.push(e);
  return out;
}

// ---------------------------------------------------------------- who names whom
const letter = c => !!c && /[\p{L}\p{N}]/u.test(c);
// A name counts only as whole words and with its capitals, so "Puddle" is not found in "a puddle".
export function names(text, name) {
  const n = String(name || '').replace(/^(?:\d+\.\d+|DS\d+)\s+/, '').trim();
  if (n.length < 3) return false;
  for (let i = text.indexOf(n); i >= 0; i = text.indexOf(n, i + 1)) if (!letter(text[i - 1]) && !letter(text[i + n.length])) return true;
  return false;
}
export const namedIn = (text, entries) => { const t = String(text || ''); return entries.filter(e => names(t, e.name)); };
// Entries connected to this one, in either direction. text(e) is what is written about an entry.
export function connected(entry, entries, text) {
  const mine = text(entry);
  return entries.filter(e => e.id !== entry.id && (names(mine, e.name) || names(text(e), entry.name)));
}

const ORDER = Object.keys(KIND_ICON), MAX = 10;
export function chips(list, lead = 'Connected') {
  if (!list.length) return '';
  const a = [...list].sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind)).map(e => `<a class="chip" href="${entryRoute(e)}">${KIND_ICON[e.kind] || ''} ${esc(e.name)}</a>`);
  return `<div class="ways"><span class="note">${lead}</span>${a.slice(0, MAX).join('')}${a.length > MAX ? `<details><summary class="chip">${a.length - MAX} more</summary>${a.slice(MAX).join('')}</details>` : ''}</div>`;
}

// ---------------------------------------------------------------- recent activity
// The log keeps only a kind and a sentence, so the person or handout is found by name.
export function activityRoute(a, handouts = []) {
  const who = S.party.find(p => p.status === 'active' && p.char_name && names(a.summary, p.char_name)) || S.party.find(p => p.status === 'active' && names(a.summary, p.display_name));
  const gm = isGM();
  switch (a.kind) {
    case 'member': return who ? memberRoute(who) : route(gm ? 'crew' : 'party');
    case 'character': return who ? memberRoute(who) : route('party');
    case 'reward': return gm ? route('party') : route('inventory');
    case 'handout': return route('handouts', handouts.find(h => a.summary === ('New handout: ' + h.title).slice(0, 500))?.id);
    case 'session': return route(gm ? 'sessions' : 'calendar');
    case 'adventure': return gm ? route('adventure') : '';
    case 'homebrew': return gm ? route('homebrew') : '';
    default: return '';
  }
}
