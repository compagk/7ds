// What a piece of homebrew is made of. No page or database here, so it can be tested with node alone.
// Items and abilities are rows of the homebrew table; creatures and NPCs are rows of the bestiary
// (monsters), told apart by data.kind. The character sheet (src/sheet/app.js) reads the same fields.
export const GROUPS = {
  item: { many: 'Items', one: 'item', icon: '💎', about: 'Weapons, armor, potions, relics and curios. An item can change armor class, saves and speed while it is worn, or show up as an attack.' },
  creature: { many: 'Creatures', one: 'creature', icon: '🐙', about: 'Everything here can be added to a fight or your GM screen. Give one to a player to make it their companion.' },
  npc: { many: 'NPCs', one: 'NPC', icon: '🧑', about: 'People with statistics of their own. They can join fights, or travel with a player as an ally.' },
  unbound: { many: 'Unbound abilities', one: 'Unbound ability', icon: '🥋', about: 'New techniques paid for with Resolve. They use the player\'s own discipline, save DC and earned efficiency.' },
  godshard: { many: 'Godshard abilities', one: 'Godshard ability', icon: '✨', about: 'New divine techniques paid for with Divine Reserve. Only the player you give one to can see it.' },
};
export const isStat = g => g === 'creature' || g === 'npc'; // kept in the bestiary
export const groupOf = row => row.kind || (row.data?.kind === 'npc' ? 'npc' : 'creature');

export const DISCIPLINES = ['Blade Mastery', 'Iron Body', 'Deadeye', 'Creature Hunter', 'Inventor', 'Spirit Discipline', 'Medicine', 'Hand-to-Hand', 'Shadow Arts', 'Acrobatics', 'Beast Bond', 'Command'];
export const ABILITIES = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
export const REALMS = [['sea', '🌊 Sea'], ['land', '🌲 Land'], ['other', '👥 People and others']]; // where the Cards page puts a creature
export const CATEGORIES = ['Weapon', 'Armor or shield', 'Worn item', 'Consumable', 'Relic', 'Tool', 'Gear'];
export const RARITIES = ['', 'Common', 'Uncommon', 'Rare', 'Very rare', 'Legendary', 'Unique'];
export const TIERS = ['Ordinary', 'Major', 'Ultimate'];
export const RECHARGE = [['long', 'Long rest'], ['short', 'Short or long rest'], ['never', 'Never (used up)']];
export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const DICE = /^\s*(\d{0,2}d\d{1,3})\s*([+\-−]\s*\d{1,3})?\s*$/i;

const sg = n => (n >= 0 ? '+' : '') + n;
export const mod = s => Math.floor(((+s || 0) - 10) / 2);

// The stat block as one text: what the fight tracker, the table and the GM screen show.
export function statText(d) {
  const has = ABILITIES.some(a => d.scores?.[a]);
  return [d.type, d.speed && 'Speed ' + String(d.speed).replace(/^speed:?\s*/i, ''), has && ABILITIES.map(a => `${a} ${d.scores[a] || 10} (${sg(mod(d.scores[a] || 10))})`).join('  '), d.extras, d.body && (d.type || d.speed || has || d.extras ? '\n' : '') + d.body].filter(Boolean).join('\n').trim();
}
export const bodyOf = d => d.body ?? d.text ?? ''; // creatures saved from a fight have only the text

// One line that says what it is.
export function summary(g, d) {
  if (isStat(g)) return [d.type, `AC ${d.ac || '–'}`, `HP ${d.hp || '–'}`, d.cr != null && d.cr !== '' && 'CR ' + d.cr].filter(Boolean).join(' · ');
  if (g === 'item') return [d.category, d.rarity, d.die && `${d.die}${+d.bonus ? sg(+d.bonus) : ''} ${d.dtype || ''}`.trim(), +d.ac && `AC ${sg(+d.ac)}`, +d.save && `Saves ${sg(+d.save)}`, +d.speed && `Speed ${sg(+d.speed)} ft`, +d.uses && `${d.uses} use${+d.uses === 1 ? '' : 's'}`, d.attune && 'Needs attunement'].filter(Boolean).join(' · ');
  return [g === 'unbound' ? d.discipline || 'Any discipline' : null, `Rank ${ROMAN[+d.rank || 1]}`, d.tier === 'Ultimate' ? 'Ultimate' : (+d.cost ? `${d.cost} ${g === 'unbound' ? 'Resolve' : 'Divine Reserve'}` : 'Free') + (d.tier === 'Major' ? ', Major' : ''), d.action, d.range, d.damage && `${d.damage} ${d.dtype || ''}`.trim()].filter(Boolean).join(' · ');
}

// "Tidal Surge / 1" lines and back.
export const limitedIn = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = /^(.*?)\s*\/\s*(\d+)\s*$/.exec(l); return m ? { name: m[1], max: +m[2] } : { name: l, max: 0 }; });
export const limitedOut = a => (a || []).map(x => x.name + (x.max ? ' / ' + x.max : '')).join('\n');

// Clears out what is empty and makes numbers numbers, whether it was typed or read from a document.
const NUM = ['ac', 'hp', 'init', 'bonus', 'uses', 'rank', 'cost', 'weight'];
export function tidy(g, d) {
  const out = {};
  for (const [k, v] of Object.entries(d)) {
    if (v == null || v === '' || v === false) continue;
    out[k] = NUM.includes(k) || (g === 'item' && (k === 'speed' || k === 'save')) ? Math.round((+v || 0) * 100) / 100 : typeof v === 'string' ? v.trim().slice(0, 12000) : v;
  }
  if (isStat(g)) { out.kind = g === 'npc' ? 'npc' : out.kind === 'ally' ? 'ally' : 'monster'; out.text = statText(out); out.abilities ||= []; }
  else if (g !== 'item') { out.rank = Math.max(1, Math.min(5, out.rank || 1)); out.cost = Math.max(0, Math.min(20, out.cost || 0)); out.tier ||= 'Ordinary'; }
  if (out.uses) out.recharge ||= 'long'; else delete out.recharge;
  return out;
}
