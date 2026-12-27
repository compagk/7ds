// What the GM assistant writes for a campaign: handouts, quests, people, places and so on. This file reads
// that text into a list and holds no page code, so the site and the assistant share it (the assistant's page
// carries a copy: keep both the same).
//
//   # Handout: A letter from the harbormaster
//   Look: letter
//   Seal: H #7a1f1f
//
//   What the players read.
//
//   GM notes:
//   What only the Dungeon Master reads.
//
//   <svg viewBox="0 0 600 400">a drawing</svg>

// The word in the heading, and where the site keeps it.
const WORDS = { handout: 'handout', quest: 'quest', person: 'npc', npc: 'npc', people: 'npc', character: 'npc', faction: 'faction', place: 'location', location: 'location', event: 'event', item: 'item', lore: 'lore', journal: 'journal', 'journal entry': 'journal', note: 'note', 'gm note': 'note' };
export const ONE = { handout: 'Handout', quest: 'Quest', npc: 'Person', faction: 'Faction', location: 'Place', event: 'Event', item: 'Item', lore: 'Lore', journal: 'Journal entry', note: 'GM note' };
export const STATUS = { quest: ['active', 'rumor', 'completed', 'failed'], npc: ['ally', 'friendly', 'neutral', 'wary', 'hostile', 'dead'], faction: ['allied', 'friendly', 'neutral', 'unfriendly', 'hostile'], location: ['unvisited', 'visited', 'cleared'], event: ['upcoming', 'underway', 'past'], item: ['held', 'lost', 'sought'] };
export const LOOKS = ['letter', 'poster', 'page', 'picture', 'map'];
const REACH = { npc: 3, faction: 10 }; // how far attitude and reputation go, either way
const LONGEST = { handout: 20000, journal: 20000, note: 50000 };
const MOST = 40;

const HEAD = new RegExp(`^(#{1,3})\\s*(${Object.keys(WORDS).join('|')})\\s*:\\s*(\\S.*)$`, 'i');
const FACT = /^(look|kind|seal|status|attitude|reputation)\s*:\s*(.*)$/i;
const tidy = t => t.replace(/\n{3,}/g, '\n\n').trim();

// Text to entries: { kind, name, text, notes, status, value, look, seal, art }, leaving out what is empty.
// `notices` names what could not be used as written.
export function readKeep(raw) {
  const list = [], notices = []; let at = null, level = 0; // (entries all have the same heading; a smaller one belongs to a text)
  for (const line of String(raw).replace(/\r/g, '').replace(/^\s*```\s*campaign\s*\n/i, '').replace(/\n\s*```\s*$/, '').split('\n')) {
    const h = HEAD.exec(line);
    if (h && h[1].length === (level ||= h[1].length)) list.push(at = { kind: WORDS[h[2].toLowerCase()], name: h[3].replace(/[*_#]+$/, '').trim().slice(0, 160), lines: [] });
    else at?.lines.push(line);
  }
  if (!list.length) throw new Error('There is nothing here to save. Each entry starts with a line such as “# Handout: Its title”.');
  if (list.length > MOST) { notices.push(`Only the first ${MOST} entries fit.`); list.length = MOST; }
  return { notices, list: list.map(({ kind, name, lines }) => {
    const e = { kind, name }; let text = lines.join('\n').replace(/<svg[\s>][\s\S]*?<\/svg>/i, m => { e.art = m; return ''; });
    if (/<svg[\s>]/i.test(text)) { notices.push(`${name}: ${e.art ? 'only the first drawing is used' : 'the drawing is cut short'}.`); text = text.replace(/<svg[\s>][\s\S]*?(<\/svg>|$)/gi, ''); }
    lines = text.replace(/^\s+/, '').split('\n');
    for (let f; (f = FACT.exec(lines[0]?.trim() || '')); lines.shift()) {
      const v = f[2].trim(), low = v.toLowerCase();
      switch (f[1].toLowerCase()) {
        case 'look': case 'kind': if (kind === 'handout' && LOOKS.includes(low)) e.look = low; break;
        case 'seal': if (v && !/^none$/i.test(v)) e.seal = { mark: v.replace(/#[0-9a-f]{3,6}\b/i, '').trim().slice(0, 2), color: /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(v)?.[0] || '#7a1f1f' }; break;
        case 'status': if (STATUS[kind]?.includes(low)) e.status = low; else if (STATUS[kind] && v) notices.push(`${name}: the site has no status “${v}” for this, so it is left empty.`); break;
        default: if (REACH[kind] && Number.isFinite(parseFloat(v.replace('−', '-')))) e.value = Math.max(-REACH[kind], Math.min(REACH[kind], Math.round(parseFloat(v.replace('−', '-')))));
      }
    }
    const [seen, ...secret] = lines.join('\n').split(/^\s*\**(?:gm|dm) notes?\s*:\**[ \t]*/im), most = LONGEST[kind] || 8000;
    e.text = tidy(seen); const notes = tidy(secret.join('\n'));
    if (kind === 'note') { e.text = tidy(e.text + '\n\n' + notes); } else if (notes) e.notes = notes.slice(0, 50000);
    if (e.text.length > most) { e.text = e.text.slice(0, most); notices.push(`${name}: the text was too long for the site and is cut short.`); }
    if (kind === 'quest') e.status ||= 'active';
    if (kind === 'handout') e.look ||= e.art ? 'picture' : 'page';
    if (kind === 'journal' || kind === 'note') delete e.art;
    if (!e.text && !e.art && !e.notes) notices.push(`${name} is empty.`);
    return e;
  }) };
}
