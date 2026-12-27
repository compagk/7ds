// Writes characters/rules/7ds/gear.json, the 7 Deadly Seas gear list for the campaign pages (Award rewards),
// and unbound.json, the handbook's Unbound techniques for the Cards page, out of the character sheet's own
// data. Run it after changing WEAPONS, ARMOR, CATALOG or DISC in src/sheet/data.js:
//   node tools/rules/seas_gear.mjs        (--check only says whether the list is up to date)
import fs from 'node:fs';
const root = new URL('../../', import.meta.url), out = new URL('characters/rules/7ds/gear.json', root);
const { WEAPONS, ARMOR, CATALOG, DISC } = new Function(fs.readFileSync(new URL('src/sheet/data.js', root), 'utf8') + ';return{WEAPONS,ARMOR,CATALOG,DISC}')();
const cost = n => { const [v, one] = n >= 100 && n % 100 === 0 ? [n / 100, 'Crown'] : n >= 10 && n % 10 === 0 ? [n / 10, 'Sail'] : [n, 'Shell']; return n ? `${v.toLocaleString('en')} ${one}${v === 1 ? '' : 's'}` : ''; };
const row = (cat, name, shells, weight, text) => ({ name, cat, ...(shells ? { cost: cost(shells) } : {}), ...(weight ? { weight } : {}), ...(text ? { text } : {}) });
const list = [
  ...WEAPONS.filter(w => w[0] !== 'Unarmed').map(w => row('Weapons', w[0], w[5], w[6], `${w[1] === '1d1' ? '1' : w[1]} ${w[2]}. ${w[4]}`)),
  ...Object.entries(ARMOR).filter(([k]) => k !== 'none').map(([, v]) => row('Armor and shields', v[0], v[4], v[5], `AC ${v[1]}${v[2] === 99 ? ' + DEX' : v[2] ? ' + DEX (max 2)' : ''}. ${v[6]}${v[3] ? '. Stealth disadvantage' : ''}`)),
  row('Armor and shields', 'Shield', 1000, 6, '+2 AC while held; takes a hand'),
  ...CATALOG.map(x => row(x[0], x[1], x[2], x[3], x[4])),
];
// The first part of a technique's cost is what it costs, the second its action, the rest its range or target.
const unbound = DISC.flatMap(d => d.techniques.map(t => {
  const [, action = '', ...range] = t.cost.split(';').map(x => x.trim());
  return { name: t.name, discipline: d.name, ...(d.page ? { page: d.page } : {}), rank: t.rank, cost: t.ult ? 0 : t.r || 0, tier: t.ult ? 'Ultimate' : t.major ? 'Major' : 'Ordinary', action: action[0]?.toUpperCase() + action.slice(1), range: range.join('; '), text: t.text };
}));
const late = [];
for (const [name, rows] of [['gear.json', list], ['unbound.json', unbound]]) {
  const f = new URL(name, out), text = JSON.stringify(rows), was = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  if (process.argv.includes('--check')) { if (text !== was) late.push(name); continue; }
  fs.mkdirSync(new URL('./', f), { recursive: true }); fs.writeFileSync(f, text); console.log(name, rows.length, 'things,', Math.round(text.length / 1024), 'KB');
}
if (late.length) { console.error(`characters/rules/7ds: ${late.join(', ')} out of date: run node tools/rules/seas_gear.mjs`); process.exit(1); }
