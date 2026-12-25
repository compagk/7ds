// The parts of the character builder's rules math that the campaign pages need.
// Kept identical to src/sheet/app.js and data.js; change both together.
export const ABIL = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
export const ABNAME = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };
export const ARMOR = { none: ['Unarmored', 10, 99], padded: ['Padded', 11, 99], leather: ['Leather', 11, 99], studded: ['Studded leather', 12, 99], hide: ['Hide', 12, 2],
  chainshirt: ['Chain shirt', 13, 2], scale: ['Scale mail', 14, 2], breast: ['Breastplate', 14, 2], half: ['Half plate', 15, 2], ring: ['Ring mail', 14, 0],
  chain: ['Chain mail', 16, 0], splint: ['Splint', 17, 0], heavy: ['Heavy plate', 18, 0] };
export const POOLCAP = [0, 4, 6, 8, 10, 10];
export const SKILLS = [['Athletics', 'STR'], ['Acrobatics', 'DEX'], ['Sleight of Hand', 'DEX'], ['Stealth', 'DEX'], ['Arcana', 'INT'], ['History', 'INT'], ['Investigation', 'INT'],
  ['Nature', 'INT'], ['Religion', 'INT'], ['Animal Handling', 'WIS'], ['Insight', 'WIS'], ['Medicine', 'WIS'], ['Perception', 'WIS'], ['Survival', 'WIS'], ['Deception', 'CHA'],
  ['Intimidation', 'CHA'], ['Performance', 'CHA'], ['Persuasion', 'CHA']];
export const GODSHARD_RANKS = ['', 'Awakening', 'Attunement', 'Embodiment', 'Ascendancy', 'Transcendence'];
export const UNBOUND_RANKS = ['', 'Initiate', 'Adept', 'Expert', 'Grandmaster', 'Legend'];

// Homebrew the DM put on the sheet, and what the player does with it (hbState: off = not worn, used, hp).
export const brews = (c, kind) => (Array.isArray(c?.homebrew) ? c.homebrew : []).filter(b => b && (!kind || b.kind === kind));
export const brewOn = (c, b) => !c.hbState?.[b.id]?.off;
const brewSum = (c, k) => brews(c, 'item').reduce((a, b) => a + (brewOn(c, b) ? +b[k] || 0 : 0), 0);
export const brewWeapons = c => brews(c, 'item').filter(b => b.die && brewOn(c, b)).map(b => ({ name: b.name, ability: b.ability || 'STR/DEX', die: b.die, type: b.dtype || '', props: b.props || '', bonus: +b.bonus || 0 }));
// A long rest brings back everything that recharges, and companions' hit points.
export function brewRest(c) {
  const st = { ...(c.hbState || {}) };
  for (const b of brews(c)) if (st[b.id]) { const x = { ...st[b.id] }; if (b.recharge !== 'never') delete x.used; delete x.hp; st[b.id] = x; }
  return st;
}

// Characters of other games (c.system) carry their worked-out numbers in c.sum, written by the builder in
// characters/ with every save. Everything below answers from there for them.
const SAVE_OF = { CON: 'Fortitude', DEX: 'Reflex', WIS: 'Will' };
const named = (list, n) => (list || []).find(x => x[0] === n)?.[1] || 0;
export const attacksOf = c => c?.system ? (c.sum?.attacks || []).map(([name, hit, roll, dmg, type]) => ({ name, hit, roll, dmg, type }))
  : [...(c?.weapons || []), ...brewWeapons(c)].map(w => { const a = weaponAttack(c, w); return { name: w.name, hit: a.hit, roll: '1d20' + (a.hit ? sgn(a.hit) : ''), dmg: a.dmg, type: a.type }; });

const mod = s => Math.floor(((+s || 0) - 10) / 2);
export const PB = l => l < 5 ? 2 : l < 9 ? 3 : l < 13 ? 4 : l < 17 ? 5 : 6;
export const M = (c, a) => c?.system ? (c.sum?.abilities || []).find(x => x[0] === a)?.[3] || 0 : mod(c?.abilities?.[a]);
export function hpMax(c) {
  if (c.system) return c.sum?.hpMax || 1;
  const con = M(c, 'CON'); let h = 10 + con + ((+c.level || 1) - 1) * Math.max(1, 6 + con); h = Math.max(1, h);
  if ((+c.exhaustion || 0) >= 4) h = Math.floor(h / 2); return h;
}
export function ac(c) {
  if (c.system) return c.sum?.ac ?? null;
  const a = ARMOR[c.armor] || ARMOR.none; const d = M(c, 'DEX'); let base = a[1] + Math.min(d, a[2]);
  if (c.armor === 'none' && c.people === 'Drakekin' && c.giftChoice === 'Protective Scales') base = 12 + d;
  return base + (c.shield ? 2 : 0) + (+c.acBonus || 0) + brewSum(c, 'ac');
}
export const hp = c => c.hp == null ? hpMax(c) : +c.hp;
export const saveBonus = (c, a) => c?.system ? named(c.sum?.saves, ABNAME[a]) || named(c.sum?.saves, SAVE_OF[a]) : M(c, a) + ((c.saves || []).includes(a) ? PB(c.level) : 0) + brewSum(c, 'save');
export const skillBonus = (c, s) => { const [n, a] = s; if (c?.system) return named(c.sum?.skills, n); return M(c, a) + (c.skills?.[n] ? PB(c.level) * c.skills[n] : 0); };
export const uRank = c => Math.max(0, ...(c.disciplines || []).map(d => +d.rank || 0));
export const rCap = c => POOLCAP[uRank(c)];
export const dCap = c => c.godshard?.bound ? POOLCAP[+c.godshard.rank || 1] : 0;
export const passive = c => c?.system ? c.sum?.passive ?? null : 10 + skillBonus(c, SKILLS[12]);
export const wealth = co => (((+co?.star || 0) * 1000 + (+co?.crown || 0) * 100 + (+co?.sail || 0) * 10 + (+co?.shell || 0)) / 100);
export const initBonus = c => c?.system ? +c.sum?.init || 0 : M(c, 'DEX');
export function weaponAttack(c, w) {
  const ab = w.ability === 'DEX' ? 'DEX' : w.ability === 'STR' ? 'STR' : (M(c, 'DEX') > M(c, 'STR') ? 'DEX' : 'STR');
  const hit = PB(c.level) + M(c, ab) + (+w.bonus || 0); const dm = Math.max(0, M(c, ab)) + (+w.bonus || 0);
  const unarmed = w.die === '0' || !/d/.test(w.die || '');
  return unarmed ? { hit, die: '', bonus: 1 + M(c, 'STR'), dmg: String(1 + M(c, 'STR')), type: w.type || '' }
    : { hit, die: w.die, bonus: dm, dmg: w.die + (dm ? sgn(dm) : ''), type: w.type || '' };
}
const sgn = n => (n >= 0 ? '+' : '') + n;
// What each condition does, in short, for the GM screen.
export const CONDITION_TEXT = [['Blinded','Cannot see; your attacks have disadvantage, attacks against you advantage.'],['Charmed','Cannot attack the charmer; charmer has advantage on social checks against you.'],['Deafened','Cannot hear; fail hearing checks.'],['Frightened','Disadvantage on attacks and checks while source is visible; cannot move closer.'],['Grappled','Speed 0.'],['Incapacitated','No actions, bonus actions or reactions; cannot maintain Focus.'],['Invisible','Attacks against you disadvantage, your attacks advantage.'],['Paralyzed','Incapacitated, cannot move or speak; fail STR/DEX saves; hits within 5 ft are critical.'],['Petrified','Incapacitated, immobile; resist all damage.'],['Poisoned','Disadvantage on attacks and ability checks.'],['Prone','Crawl or spend half speed to stand; your attacks disadvantage.'],['Restrained','Speed 0; your attacks and DEX saves disadvantage.'],['Stunned','Incapacitated; fail STR/DEX saves.'],['Unconscious','Incapacitated, prone; hits within 5 ft are critical.'],['Silenced','Divine abilities suppressed. Unbound abilities unaffected.'],['Focus','Maintaining a Focus effect (CON save DC 10 or half damage when hit).']];
