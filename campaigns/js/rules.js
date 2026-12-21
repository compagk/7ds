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

const mod = s => Math.floor(((+s || 0) - 10) / 2);
export const PB = l => l < 5 ? 2 : l < 9 ? 3 : l < 13 ? 4 : l < 17 ? 5 : 6;
export const M = (c, a) => mod(c?.abilities?.[a]);
export function hpMax(c) {
  const con = M(c, 'CON'); let h = 10 + con + ((+c.level || 1) - 1) * Math.max(1, 6 + con); h = Math.max(1, h);
  if ((+c.exhaustion || 0) >= 4) h = Math.floor(h / 2); return h;
}
export function ac(c) {
  const a = ARMOR[c.armor] || ARMOR.none; const d = M(c, 'DEX'); let base = a[1] + Math.min(d, a[2]);
  if (c.armor === 'none' && c.people === 'Drakekin' && c.giftChoice === 'Protective Scales') base = 12 + d;
  return base + (c.shield ? 2 : 0) + (+c.acBonus || 0);
}
export const hp = c => c.hp == null ? hpMax(c) : +c.hp;
export const saveBonus = (c, a) => M(c, a) + ((c.saves || []).includes(a) ? PB(c.level) : 0);
export const skillBonus = (c, s) => { const [n, a] = s; return M(c, a) + (c.skills?.[n] ? PB(c.level) * c.skills[n] : 0); };
export const uRank = c => Math.max(0, ...(c.disciplines || []).map(d => +d.rank || 0));
export const rCap = c => POOLCAP[uRank(c)];
export const dCap = c => c.godshard?.bound ? POOLCAP[+c.godshard.rank || 1] : 0;
export const passive = c => 10 + skillBonus(c, SKILLS[12]);
export const wealth = co => (((+co?.star || 0) * 1000 + (+co?.crown || 0) * 100 + (+co?.sail || 0) * 10 + (+co?.shell || 0)) / 100);
export const initBonus = c => M(c, 'DEX');
export function weaponAttack(c, w) {
  const ab = w.ability === 'DEX' ? 'DEX' : w.ability === 'STR' ? 'STR' : (M(c, 'DEX') > M(c, 'STR') ? 'DEX' : 'STR');
  const hit = PB(c.level) + M(c, ab) + (+w.bonus || 0); const dm = Math.max(0, M(c, ab)) + (+w.bonus || 0);
  const unarmed = w.die === '0' || !/d/.test(w.die || '');
  return unarmed ? { hit, die: '', bonus: 1 + M(c, 'STR'), dmg: String(1 + M(c, 'STR')), type: w.type || '' }
    : { hit, die: w.die, bonus: dm, dmg: w.die + (dm ? sgn(dm) : ''), type: w.type || '' };
}
const sgn = n => (n >= 0 ? '+' : '') + n;
