// Sorts the text of a document into homebrew: finds where each entry starts, decides what it is
// (item, creature, NPC, Unbound or Godshard ability) and reads its numbers. It works from headings
// and the usual stat block wording, in the browser, with no outside service. The GM checks the
// result before anything is saved. No page or database here, so it can be tested with node alone.
import { DISCIPLINES, ABILITIES, tidy, mod } from './brewmodel.js';

// Lines come in as { t: text, h: heading level (1 = biggest, 0 = ordinary text), soft: a bold line }.
export function linesOf(text) {
  const out = [], rows = [];
  const flush = () => { if (rows.length) out.push(...tableLines(rows.splice(0))); };
  for (const raw of String(text).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n')) {
    const l = raw.trim().replace(/^>\s?/, '');
    if (/^\|.*\|$/.test(l)) { const cells = l.slice(1, -1).split('|').map(c => bare(c.trim())); if (!cells.every(c => /^:?-*:?$/.test(c))) rows.push(cells); continue; }
    flush();
    if (/^([-*_=]\s*){3,}$/.test(l)) { out.push({ t: '', h: 0 }); continue; }
    const h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l), b = /^(\*\*|__)([^*_]{2,80})\1:?$/.exec(l);
    out.push(h ? { t: bare(h[2]), h: h[1].length } : b ? { t: bare(b[2]), h: 0, soft: true } : { t: bare(l.replace(/^[-*•]\s+/, '• ')), h: 0 });
  }
  flush();
  return out;
}
const bare = t => t.replace(/\*\*\*|\*\*|__|`/g, '').replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|[.,:;]|$)/g, '$1$2').trim();

// A table that lists things ("Name | Rarity | Effect") becomes one entry per row; any other table is
// read as text, one line per row.
export function tableLines(rows) {
  const head = rows[0]?.map(c => c.trim()) || [];
  if (rows.length > 1 && head.length > 1 && /^(name|item|weapon|armou?r|creature|monster|npc|ability|technique|character)s?$/i.test(head[0]))
    return rows.slice(1).filter(r => r[0]?.trim()).flatMap(r => [{ t: '', h: 0 }, { t: r[0].trim(), h: 7, row: true }, ...head.slice(1).map((c, i) => ({ t: r[i + 1]?.trim() ? `${c}: ${r[i + 1].trim()}` : '', h: 0 })).filter(x => x.t)]);
  return rows.map(r => ({ t: r.map(c => c.trim()).filter(Boolean).join(' '), h: 0 }));
}

const DISC = new RegExp(`\\b(${DISCIPLINES.join('|')})\\b`, 'i');
const discipline = t => { const m = DISC.exec(t); return m ? DISCIPLINES.find(d => d.toLowerCase() === m[1].toLowerCase()) : ''; };
// Headings that say what the entries under them are.
const SECTIONS = [
  ['godshard', /^(the )?(new |homebrew |custom )*(godshards?|divine|shard)( (abilit(y|ies)|techniques?|powers?|arts?))?$/i],
  ['unbound', /^(the )?(new |homebrew |custom )*(unbound( (abilit(y|ies)|techniques?|disciplines?|powers?))?|techniques?|abilit(y|ies)|disciplines?)$/i],
  ['npc', /^(the )?(new |homebrew |custom |important |notable |key )*(npcs?|non-?player characters?|people|characters|cast|allies|townsfolk|villains?)( (and|&) .*)?$/i],
  ['creature', /^(the )?(new |homebrew |custom |sea )*(creatures?|monsters?|beasts?|bestiary|enemies|foes|adversaries|animals|stat ?blocks?|creature stat ?blocks?)( (and|&) .*)?$/i],
  ['item', /^(the )?(new |homebrew |custom |magic(al)? |wondrous |special )*(items?|weapons?|armou?rs?|equipment|gear|treasures?|relics?|loot|artifacts?|potions?|consumables?|trinkets?|curios)( (and|&) .*)?$/i],
];
const sectionOf = t => { t = t.replace(/^(chapter|part|section|appendix)\s+[\w]+\s*[:.–-]\s*/i, '').replace(/[:.]$/, '').trim(); const s = SECTIONS.find(([, re]) => re.test(t)); if (s) return { kind: s[0] }; const d = discipline(t); return d && t.length < d.length + 24 && /^\W*$|disciplin|techniq|abilit|unbound|^\W*(new|homebrew)\W*$/i.test(t.replace(DISC, '')) ? { kind: 'unbound', disc: d } : null; };

// Headings inside an entry.
const INNER = /^(actions?|bonus actions?|reactions?|legendary actions?|lair actions?|traits?|features?|special traits?|(special )?abilities|attacks?|description|appearance|personality|background|history|roleplaying.*|tactics|stat(istic)?s|stat ?block|properties|effects?|notes?|gm notes?|secrets?|dm notes?|equipment|inventory|spellcasting|skills|goals?|motivation|at higher ranks?|lore|combat|rewards?|loot)[:.]?$/i;
const SIZE = /^(tiny|small|medium|large|huge|gargantuan)\b/i;
const ITEMLINE = /^(simple |martial |melee |ranged )*(weapon|armou?r|shield|wondrous item|potion|ring|rod|staff|wand|scroll|amulet|cloak|ammunition|tool|adventuring gear|gear|consumable|trinket|relic|artifact|worn item)\b.{0,70}$/i;
const RARITY = /\b(very rare|uncommon|common|rare|legendary|unique|artifact)\b/i;
const LABEL = /^[A-Z][A-Za-z /]{1,24}:\s*\S/;
const STATLINE = /^(armou?r class|ac|hit points|hp|speed|str(ength)?|dex|con|int|wis|cha|challenge|cr)\b\s*:?\s*\d|^str\s+dex\b/i;
const COSTLINE = /^(rank|cost|tier|discipline|resolve|divine reserve|dr|action|type|domain)\s*:|^\d+\s*(R|DR|resolve|divine reserve)\b|^rank\s+[IV\d]/i;
const FACT = /^(saving throws?|saves|skills|senses|languages|proficiency|damage|condition|resistances?|immunit|vulnerab)/i;
const signature = t => SIZE.test(t) || (ITEMLINE.test(t) && (RARITY.test(t) || t.length < 34)) || STATLINE.test(t) || COSTLINE.test(t);
const titled = t => t.length <= 70 && t.length > 1 && !/[.!?;,]$/.test(t) && !/^[•\d]/.test(t) && !LABEL.test(t) && !STATLINE.test(t) && !COSTLINE.test(t) && !SIZE.test(t) && !INNER.test(t) && !FACT.test(t) && /^["“'‘(]?[A-Z]/.test(t);

export function sortDocument(lines) {
  // "Owlbear · CR 3, AC 13, HP 59" is a name and its numbers.
  const split = lines.flatMap(l => { const m = /^([A-Z][^.;:·|]{1,60}?)\s*[·|:–-]\s*((?=.*\bAC\s*\d).*\bHP\s*\d.*)$/.exec(l.t); return m && !SIZE.test(l.t) && !FACT.test(l.t) ? [{ t: '', h: 0 }, { t: m[1], h: l.h || 7, row: !l.h }, { t: m[2], h: 0 }] : [l]; });
  const L = split.filter((l, i) => l.t || (i && split[i - 1].t)); // single blank lines are enough
  const next = i => { for (let j = i + 1; j < L.length; j++) if (L[j].t) return j; return -1; };
  const entries = []; let sec = null, secLevel = 0, cur = null;
  const open = (name, level) => { cur = { name, level, sec, raw: [] }; entries.push(cur); };
  for (let i = 0; i < L.length; i++) {
    const { t, h, soft, row } = L[i];
    if (!t) { cur?.raw.push(''); continue; }
    const n = next(i), after = n < 0 ? null : L[n], blank = !i || !L[i - 1].t;
    if (INNER.test(t) && cur && !(h && h < cur.level)) { const s = sectionOf(t); if (!s || !h || h > cur.level) { cur.raw.push(t); continue; } }
    const s = (h || soft || (blank && t.length < 50)) && !signatureNear(L, i) && sectionOf(t);
    if (s && !row) { if (cur && h > cur.level) cur.intro = true; /* the document's title and opening words */ sec = s; secLevel = h || 9; cur = null; continue; }
    const named = /^(name|item|creature|monster|npc|technique|ability)\s*:\s*(.{2,100})$/i.exec(t);
    if (named && (!cur || cur.raw.some(Boolean))) { open(named[2], h || 8); if (!/^name$/i.test(named[1])) cur.hint = named[1].toLowerCase(); continue; }
    if (h) {
      if (row) { open(t, 7); continue; }
      if (cur && h > cur.level && cur.level < 7 && !(after && signature(after.t))) { cur.raw.push(t); continue; }
      if (after?.h && after.h > h) { // a chapter: only more headings under it
        sec = secLevel && h > secLevel ? sec : null; if (!sec) secLevel = 0; cur = null; continue; }
      if (h <= secLevel && secLevel < 9) { sec = null; secLevel = 0; }
      open(t, h); continue;
    }
    if (after && !after.h && !(cur?.level < 7) && titled(t) && (signature(after.t) || (blank && sec && n === i + 1) || (soft && (!cur || blank)))) { if (!(cur && !cur.raw.some(Boolean))) { open(t, 8); continue; } }
    if (cur) cur.raw.push(t);
    else if (sec && !t.includes('. ') && titled(t) && blank) open(t, 8);
  }
  const out = [];
  for (const e of entries) {
    while (e.raw.length && !e.raw[0]) e.raw.shift(); while (e.raw.length && !e.raw.at(-1)) e.raw.pop();
    if (!e.raw.length || e.intro) continue;
    const g = guess(e);
    out.push(readAs(g.kind || 'item', { name: e.name, raw: e.raw, disc: e.sec?.disc || '', sure: !!g.kind }));
  }
  return out;
}
const signatureNear = (L, i) => { for (let j = i + 1; j < Math.min(L.length, i + 3); j++) if (L[j].t) return !L[j].h && signature(L[j].t); return false; };

const count = (t, ...res) => res.reduce((a, re) => a + (re.test(t) ? 1 : 0), 0);
function guess(e) {
  const t = e.raw.join('\n'), first = e.raw.find(Boolean) || '', s = { item: 0, creature: 0, npc: 0, unbound: 0, godshard: 0 };
  s.creature += 2 * count(t, /\b(armou?r class|ac)\b\s*:?\s*\d/i, /\b(hit points|hp)\b\s*:?\s*\d/i, /\bstr\b[\s\S]{0,60}\bdex\b/i, /\b(challenge( rating)?|cr)\b\s*:?\s*\d/i) + (SIZE.test(first) && first.length < 70 && !/[.;]/.test(first) ? 3 : 0);
  s.godshard += 4 * count(t, /\bdivine reserve\b/i, /\b\d+\s*DR\b|\bDR\s*:?\s*\d/) + 2 * count(t, /\bgodshard\b/i, /\bdomain\s*:/i, /\b(awakening|attunement rank|embodiment|ascendancy|transcendence)\b/i);
  s.unbound += 4 * count(t, /\b\d+\s*resolve\b|\bresolve\s*:?\s*\d|\bcost\s*:\s*resolve/i, /\b\d+\s*R\b/) + 2 * count(t, /\bdiscipline\s*:/i, /\bunbound\b/i, /\b(initiate|adept|expert|grandmaster|legend)\b\s*(rank|technique)?/i, /\brank\s*:?\s*([IV]+|\d)\b/i);
  if (/\((major|ultimate)\)$/i.test(e.name)) s[/\b(DR|DA|divine|godshard)\b/i.test(t) || e.sec?.kind === 'godshard' ? 'godshard' : 'unbound'] += 5;
  if (/\brank\s*:?\s*([IV]+|\d)\b/i.test(t)) s.godshard += 1;
  s.item += (ITEMLINE.test(first) ? 4 : 0) + 2 * count(t, RARITY, /\battune(ment|d)?\b/i, /^(value|price|worth|weight)\s*:/im, /\b\d+\s*(charges|crowns?|sails?|shells?|gp)\b/i) + count(t, /\b(wield|wearing|wear|drink|worn|carry|carrying|holding)\b/i);
  s.npc += 2 * count(t, /\bnpc\b/i, /^(occupation|role|personality|ideal|bond|flaw|motivation|goal|home|race|people|wants)\s*:/im);
  if (e.sec) s[e.sec.kind] += e.sec.kind === 'npc' ? 3 : 4;
  const hint = { item: 'item', creature: 'creature', monster: 'creature', npc: 'npc' }[e.hint]; if (hint) s[hint] += 6;
  if (s.creature >= 4 && (e.sec?.kind === 'npc' || s.npc >= 2)) s.npc += s.creature;
  if (e.sec?.kind === 'creature' && s.creature > 4) s.creature += 3;
  const [[k, a], [, b]] = Object.entries(s).sort((x, y) => y[1] - x[1]);
  return { kind: a >= 2 && a > b ? k : '' };
}

// ---------------------------------------------------------------- reading the numbers
const FULL = { strength: 'STR', dexterity: 'DEX', constitution: 'CON', intelligence: 'INT', wisdom: 'WIS', charisma: 'CHA' };
const ab = t => { const m = /\b(str(?:ength)?|dex(?:terity)?|con(?:stitution)?|int(?:elligence)?|wis(?:dom)?|cha(?:risma)?)\b/i.exec(t || ''); return m ? FULL[m[1].toLowerCase()] || m[1].toUpperCase() : ''; };
const DMG = 'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';
const WEAPONS = { dagger: ['1d4', 'piercing', 'Light, finesse, thrown 20/60'], club: ['1d4', 'bludgeoning', 'Light'], handaxe: ['1d6', 'slashing', 'Light, thrown 20/60'], javelin: ['1d6', 'piercing', 'Thrown 30/120'], mace: ['1d6', 'bludgeoning', ''], quarterstaff: ['1d6', 'bludgeoning', 'Versatile 1d8'], spear: ['1d6', 'piercing', 'Thrown 20/60, versatile 1d8'], 'light crossbow': ['1d8', 'piercing', '80/320, loading, two hands'], shortbow: ['1d6', 'piercing', '80/320, two hands'], battleaxe: ['1d8', 'slashing', 'Versatile 1d10'], glaive: ['1d10', 'slashing', 'Heavy, reach, two hands'], greataxe: ['1d12', 'slashing', 'Heavy, two hands'], greatsword: ['2d6', 'slashing', 'Heavy, two hands'], halberd: ['1d10', 'slashing', 'Heavy, reach, two hands'], longsword: ['1d8', 'slashing', 'Versatile 1d10'], maul: ['2d6', 'bludgeoning', 'Heavy, two hands'], rapier: ['1d8', 'piercing', 'Finesse'], scimitar: ['1d6', 'slashing', 'Light, finesse'], shortsword: ['1d6', 'piercing', 'Light, finesse'], trident: ['1d6', 'piercing', 'Thrown 20/60, versatile 1d8'], warhammer: ['1d8', 'bludgeoning', 'Versatile 1d10'], whip: ['1d4', 'slashing', 'Finesse, reach'], 'hand crossbow': ['1d6', 'piercing', '30/120, light, loading'], 'heavy crossbow': ['1d10', 'piercing', '100/400, heavy, loading, two hands'], longbow: ['1d8', 'piercing', '150/600, heavy, two hands'] };
const RANKS = { initiate: 1, adept: 2, expert: 3, grandmaster: 4, legend: 5, awakening: 1, attunement: 2, embodiment: 3, ascendancy: 4, transcendence: 5, i: 1, ii: 2, iii: 3, iv: 4, v: 5 };
const minus = t => t.replace(/[−–](?=\s*\d)/g, '-');

// Reads an entry as one kind. Used for the first guess, and again when the GM picks another kind.
export function readAs(g, e) {
  const lines = e.raw.map(minus), used = new Set(), notes = [], d = {};
  let name = e.name.replace(/^(name|item|creature|monster|npc)\s*:\s*/i, '').replace(/[:.]$/, '').trim();
  if (name === name.toUpperCase() && /[A-Z]{3}/.test(name)) name = name.toLowerCase().replace(/(^|[\s"“(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/ (Of|The|And|A|An|In|To)\b/g, x => x.toLowerCase());
  // Takes the value of a line like "Weight: 3 lb". The line then no longer belongs to the description.
  const label = re => { for (let i = 0; i < lines.length; i++) { const m = !used.has(i) && new RegExp(`^(?:${re})\\s*:\\s*(.+)$`, 'i').exec(lines[i]); if (m) { used.add(i); return m[1].trim(); } } return ''; };
  const line = (re, keep) => { for (let i = 0; i < lines.length; i++) { const m = !used.has(i) && re.exec(lines[i]); if (m) { if (!keep) used.add(i); return m; } } return null; };
  const secret = []; // everything after a "GM notes" heading, up to the next inner heading
  for (let i = 0, on = false; i < lines.length; i++) {
    const m = /^((?:gm|dm) (?:notes?|only|secrets?)|secrets?)\s*[:.]?\s*(.*)$/i.exec(lines[i]);
    if (m && (!m[2] || /[:.]/.test(lines[i].slice(0, m[1].length + 1)))) { on = !m[2]; used.add(i); if (m[2]) secret.push(m[2]); } else if (on && INNER.test(lines[i])) on = false; else if (on) { used.add(i); secret.push(lines[i]); }
  }
  d.secret = secret.join('\n').trim();
  const rest = () => lines.filter((_, i) => !used.has(i)).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^(description|effects?|text)\s*:\s*/i, '').trim();
  const all = lines.filter((_, i) => !used.has(i)).join('\n');

  if (g === 'creature' || g === 'npc') {
    d.type = line(new RegExp(SIZE.source + '.{0,90}$', 'i'))?.[0] || label('type|race|people|kind') || '';
    // "AC 15, HP 45, Speed 30 ft." can be one line or three.
    const stat = re => { for (let i = 0; i < lines.length; i++) { if (secret.length && used.has(i) && secret.includes(e.raw[i])) continue; const m = re.exec(lines[i]); if (m) { if (lines[i].length < 90) used.add(i); return m; } } return null; };
    d.ac = stat(/(?:^|[\s,;|(])(?:armou?r class|ac)\b\s*:?\s*(\d{1,2})/i)?.[1]; d.hp = stat(/(?:^|[\s,;|(])(?:hit points|hp)\b\s*:?\s*(\d{1,4})/i)?.[1];
    d.speed = stat(/(?:^|[\s,;|])speed\b\s*:?\s*(\d[^;|]{0,80}?)(?=$|[;|]|,\s*(?:ac|hp|cr|initiative)\b)/i)?.[1]?.trim();
    d.cr = stat(/(?:^|[\s,;|(])(?:challenge(?: rating)?|cr)\b\s*:?\s*(\d{1,2}(?:\/\d)?)/i)?.[1];
    d.init = stat(/(?:^|[\s,;|])initiative\b(?: bonus)?\s*:?\s*([+-]?\d{1,2})/i)?.[1];
    const flat = all.replace(/\s+/g, ' '), scores = {};
    const run = /\bSTR\W+DEX\W+CON\W+INT\W+WIS\W+CHA\W+((?:\d{1,2}\s*(?:\(\s*[+-]?\d+\s*\))?\W*){6})/i.exec(flat);
    if (run) { const v = run[1].replace(/\([^)]*\)/g, ' ').match(/\d{1,2}/g) || []; ABILITIES.forEach((a, i) => { scores[a] = +v[i]; }); }
    else for (const [w, a] of [...Object.entries(FULL), ...ABILITIES.map(x => [x, x])]) { const m = new RegExp(`\\b${w}\\b\\s*:?\\s*(\\d{1,2})(?!\\d|d\\d)`, w === a ? '' : 'i').exec(flat); if (m && !scores[a]) scores[a] = +m[1]; }
    if (Object.keys(scores).length >= 3) {
      d.scores = scores;
      lines.forEach((l, i) => { if (l.length < 110 && (/^\W*STR\b.*\bDEX\b/i.test(l) || /^(\s*\d{1,2}\s*(\([+-]?\d+\))?\s*){1,6}$/.test(l) || /^(\s*\(?[+-]\d+\)?\s*){1,6}$/.test(l) || /^(str(ength)?|dex(terity)?|con(stitution)?|int(elligence)?|wis(dom)?|cha(risma)?)\b\s*:?\s*\d{1,2}\s*(\([+-]?\d+\))?\W*$/i.test(l) || /^(\W*(STR|DEX|CON|INT|WIS|CHA)\b\s*:?\s*\d{1,2}\s*(\([+-]?\d+\))?\W*){2,}$/i.test(l) || /^\W*(STR|DEX|CON|INT|WIS|CHA)\W*$/.test(l))) used.add(i); });
    }
    const ex = []; lines.forEach((l, i) => { if (!used.has(i) && /^(saving throws?|saves|skills|senses|languages|(damage |condition )?(resistances?|immunit(y|ies)|vulnerabilit(y|ies))|proficiency bonus)\b\s*:?\s*\S/i.test(l) && l.length < 200) { used.add(i); ex.push(l); } });
    d.extras = ex.join('\n');
    const lim = []; for (const m of all.matchAll(/(?:^|\n)[•\s]*([A-Z][^.\n(]{1,50}?)\s*\((\d{1,2})\s*\/\s*(?:day|long rest|short rest|rest)[^)]*\)/gi)) lim.push({ name: m[1].trim(), max: +m[2] });
    d.abilities = lim.slice(0, 12); if (d.init == null && scores.DEX) d.init = mod(scores.DEX);
    d.public_name = label('public name|players see|known as');
    d.body = rest();
    if (!d.ac) notes.push('no armor class found'); if (!d.hp) notes.push('no hit points found');
  } else if (g === 'item') {
    const tl = line(ITEMLINE)?.[0] || label('type|category|kind') || '', r = RARITY.exec(tl)?.[1] || RARITY.exec(label('rarity'))?.[1] || '';
    d.rarity = r ? /artifact/i.test(r) ? 'Unique' : r[0].toUpperCase() + r.slice(1).toLowerCase() : '';
    d.attune = /attune/i.test(tl) || /\brequires? attunement|needs attunement/i.test(all); const at = label('attunement'); if (/^(yes|required|requires)/i.test(at)) d.attune = true;
    const what = tl + ' ' + name, base = Object.keys(WEAPONS).sort((a, b) => b.length - a.length).find(w => new RegExp(`\\b${w}\\b`, 'i').test(what)), weapon = /\bweapon\b/i.test(tl) || !!base || /\bammunition\b/i.test(tl);
    d.category = weapon ? 'Weapon' : /\barmou?r\b|\bshield\b/i.test(what) ? 'Armor or shield' : /\bpotion|scroll|consumable|elixir|draught|oil\b/i.test(what) ? 'Consumable' : /\b(ring|amulet|cloak|wondrous|worn|boots|gloves|hat|belt|necklace)\b/i.test(what) ? 'Worn item' : /\b(relic|artifact)\b/i.test(what) ? 'Relic' : /\btool/i.test(what) ? 'Tool' : 'Gear';
    const dl = label('damage'), dm = new RegExp(`(\\d{1,2}d\\d{1,3})\\s*([+-]\\s*\\d+)?\\s*(${DMG})?`, 'i').exec(dl || '');
    if (weapon) {
      const w = base && WEAPONS[base]; d.die = dm?.[1] || w?.[0] || ''; d.dtype = (dm?.[3] || w?.[1] || '').toLowerCase(); d.props = label('properties|property') || w?.[2] || '';
      d.bonus = /([+]\s*\d)\s*(?:bonus )?to (?:the )?(?:attack|hit)/i.exec(all)?.[1] || /(?:^|\s)\+(\d)(?=\s|$)/.exec(name)?.[1] || dm?.[2]; if (d.bonus) d.bonus = String(d.bonus).replace(/\s/g, '');
      d.ability = /finesse/i.test(d.props) ? 'STR/DEX' : /bow|\d+\/\d+, .*(loading|two hands)/i.test((base || '') + d.props) && !/thrown/i.test(d.props) ? 'DEX' : 'STR';
      if (!d.die) notes.push('no damage dice found');
    } else if (dl) d.text = 'Damage: ' + dl;
    d.ac = /\+\s*(\d)\s*(?:bonus )?to (?:your )?(?:ac|armou?r class)\b/i.exec(all)?.[1]; d.save = /\+\s*(\d)\s*(?:bonus )?to (?:your |all )*(?:ac and )?(?:saving throws|saves)\b/i.exec(all)?.[1] || /\+\s*(\d)\s*(?:bonus )?to (?:your )?(?:ac|armou?r class) and (?:all )?(?:saving throws|saves)/i.exec(all)?.[1];
    d.speed = /speed (?:increases|is increased) by (\d+)/i.exec(all)?.[1] || /\+\s*(\d+)\s*(?:ft|feet|foot)\.? (?:to |of )?(?:your )?(?:walking |swimming )?speed/i.exec(all)?.[1];
    d.value = label('value|price|worth|cost'); d.weight = /[\d.]+/.exec(label('weight'))?.[0];
    const u = /\b(\d{1,2})\s*(?:charges|uses)\b/i.exec(all) || (/^(uses|charges)/im.test(all) && /(\d+)/.exec(label('uses|charges'))); d.uses = u?.[1] || (/\bonce per (?:long|short) rest|once per day\b/i.test(all) ? 1 : d.category === 'Consumable' ? 1 : '');
    if (d.uses) d.recharge = d.category === 'Consumable' ? 'never' : /short rest/i.test(all) ? 'short' : /long rest|dawn|per day|daily|regains?/i.test(all) ? 'long' : 'never';
    d.text = [d.text, rest()].filter(Boolean).join('\n');
  } else {
    const marked = /\s*\((major|ultimate)\)$/i.exec(name)?.[1] || ''; name = name.replace(/\s*\((major|ultimate)\)$/i, '');
    const divine = g === 'godshard', head = lines.filter((l, i) => l && l.length < 100 && !used.has(i)).slice(0, 8).join('\n'); // the lines of facts above the description
    d.discipline = divine ? '' : discipline(label('disciplines?')) || e.disc || discipline(head) || '';
    const rk = label('(?:mastery )?rank|mastery|level') || /\brank\s+([IV]+|\d)\b/i.exec(head)?.[1] || /\b(initiate|adept|expert|grandmaster|legend|awakening|attunement|embodiment|ascendancy|transcendence)\b/i.exec(head)?.[1] || '';
    const rw = /\b(initiate|adept|expert|grandmaster|legend|awakening|attunement|embodiment|ascendancy|transcendence|iv|v|i{1,3})\b/i.exec(rk)?.[1]?.toLowerCase(); d.rank = RANKS[rw] || /[1-5]/.exec(rk)?.[0]; if (!d.rank) { notes.push('no rank found, set to I'); d.rank = 1; }
    const cl = label('(?:resolve |dr |divine reserve )?cost|resolve|divine reserve|dr'), cm = /(\d{1,2})/.exec(cl) || (divine ? /\b(\d{1,2})\s*(?:DR|divine reserve)\b/i : /\b(\d{1,2})\s*(?:R|resolve)\b/i).exec(head);
    const kind = label('type|tier|kind') + ' ' + marked; d.tier = /ultimate/i.test(kind + ' ' + cl + ' ' + head) ? 'Ultimate' : /\bmajor\b/i.test(kind + ' ' + cl + ' ' + head) ? 'Major' : 'Ordinary';
    d.cost = cm?.[1] || 0; if (!cm && d.tier !== 'Ultimate' && !/free|none|\b0\b/i.test(cl)) notes.push('no cost found, set to free');
    const w = t => /\b(bonus action|reaction|full action|attack slot|action|passive|always on)\b/i.exec(t || '')?.[1], act = label('action|when|activation|casting time|timing') || w(cl) || w(head) || '';
    d.action = act && act[0].toUpperCase() + act.slice(1); d.range = label('range|target|area') || /\b(\d+\s*(?:-| )?(?:ft|feet|foot)\b[^.;\n]{0,30}|self|touch|weapon reach)(?=$|[.;\n])/im.exec(cl + '\n' + head)?.[1] || '';
    d.save = ab(label('save|saving throw')) || ab(/\b(\w+)\s+(?:saving throw|save)\b/i.exec(all)?.[1]); d.attack = /\b(technique|divine|melee|ranged|spell) attack\b|\battack roll\b/i.test(all);
    const dl = label('damage'), dm = new RegExp(`(\\d{1,2}d\\d{1,3}(?:\\s*[+-]\\s*\\d{1,3})?)(?:\\s*\\+\\s*[A-Za-z ]{2,30}?(?:modifier|DA|A))?\\s*(${DMG})?`, 'i').exec(dl) || new RegExp(`(\\d{1,2}d\\d{1,3}(?:\\s*[+-]\\s*\\d{1,3})?)(?:\\s*\\+\\s*[\\w ]{1,40}?)?\\s+(${DMG}|extra|weapon)?\\s*damage`, 'i').exec(all);
    if (dm) { d.damage = dm[1].replace(/\s/g, ''); d.dtype = new RegExp(`^(${DMG})$`, 'i').test(dm[2] || '') ? dm[2].toLowerCase() : ''; d.addMod = /\d\s*\+\s*(your |the )?([a-z]+ )?(modifier|divine ability|ability|DA\b|A\b)/i.test(dl || all); }
    const u = /\b(\d{1,2})\s*(?:times|uses) per (long|short) rest/i.exec(all) || /\bonce per (long|short) rest/i.exec(all); if (u && d.tier !== 'Ultimate') { d.uses = u[2] ? u[1] : 1; d.recharge = (u[2] || u[1]).toLowerCase(); }
    // Lines that only held facts read above, such as "2 R; Action; 30 ft".
    lines.forEach((l, i) => { if (!used.has(i) && l.length < 90 && (/^(unbound|godshard|rank|initiate|adept|expert|grandmaster|legend|awakening|attunement|embodiment|ascendancy|transcendence)\b[^.]*$/i.test(l) || /^\d+\s*(R|DR|resolve|divine reserve)\s*([;,·|].*)?$/i.test(l))) used.add(i); });
    d.text = rest();
  }
  return { ...e, group: g, name: name.slice(0, 120) || 'Unnamed', data: tidy(g, d), notes };
}

// For notes too loose to sort: instructions the GM can paste into any AI chat, with the notes after them.
export const TIDY_PROMPT = `Please rewrite the notes below as tidy homebrew entries for a tabletop game, in Markdown. Keep my wording and numbers. Do not invent anything: leave a line out if I did not say it.

Use only these section headings, and put each entry under the right one: "# Items", "# Creatures", "# NPCs", "# Unbound abilities", "# Godshard abilities". Start each entry with "## Name", then the fact lines that apply, then a blank line and the description.

Items: Type (Weapon, Armor, Shield, Wondrous item, Potion, Relic, Tool or Gear), Rarity, Attunement, Damage, Properties, Value, Weight, Charges.
Creatures and NPCs: Type, Armor Class, Hit Points, Speed, STR, DEX, CON, INT, WIS, CHA, Skills, Senses, Languages, Challenge. Then the traits and actions, each as "Name. What it does."
Unbound abilities: Discipline, Rank (1 to 5), Cost (in Resolve), Tier (Ordinary, Major or Ultimate), Action, Range, Save, Damage.
Godshard abilities: Rank (1 to 5), Cost (in Divine Reserve), Tier, Action, Range, Save, Damage.
Write each fact line as "Label: value". Put anything the players must not know after a line that says "GM notes:".

My notes:
`;
