// The rules files and the part that works out a character: every class of every built-in game can be finished,
// known numbers come out right, and a written document becomes rules. Needs nothing else:
//   node --test characters.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compute, blank, options, pick, unpick, summary } from '../characters/js/engine.js';
import { calc, compile, fill } from '../characters/js/formula.js';
import { further } from '../characters/js/dice.js';
import * as turbo from '../characters/js/turbo.js';
import { lay, check } from '../characters/js/rulesfile.js';
import { readRules, namedBase, EXAMPLE } from '../characters/js/rulesdoc.js';
import { GAMES, PLAY, BOOKS, sheetUrl, gamesFor } from '../characters/js/games.js';
import { linesOf } from '../campaigns/js/brewsort.js';
import * as sheet from '../campaigns/js/rules.js';

const dir = id => new URL(`../characters/rules/${id}/`, import.meta.url), json = u => JSON.parse(fs.readFileSync(u));
const load = id => { const R = json(new URL('core.json', dir(id))); R.lists ||= {}; for (const [k, f] of Object.entries(R.files || {})) R.lists[k] = json(new URL(f, dir(id))); R.id = id; return R; };
const games = Object.fromEntries(GAMES.map(g => [g.id, load(g.id)]));
// Picks the first thing on offer until nothing is left to choose.
function finish(R, level, first = {}, scores = [15, 14, 13, 12, 10, 8]) {
  const ch = blank(R); ch.level = level; for (const [k, v] of Object.entries(first)) ch.picks[k] = [v];
  if (R.abilities && !R.abilities.fixed) R.abilities.list.forEach((a, i) => { ch.abil[a.id] = R.abilities.style === 'score' ? scores[i] : 1; });
  for (let i = 0; i < 500; i++) {
    const D = compute(R, ch); if (!D.todo.length) return { ch, D }; let moved = false;
    for (const t of D.todo) { const c = D.choices.find(x => x.path === t.path); if (!c) continue; if (c.as === 'text') { ch.picks[c.path] = ['words']; moved = true; break; } const l = options(R, ch, D, c).filter(x => !x.no), o = l.find(x => !x.mine) || l[0]; if (o && pick(ch, c, o.o.id)) { moved = true; break; } }
    if (!moved) return { ch, D };
  }
  return { ch, D: compute(R, ch) };
}

test('sums: only arithmetic, never code', () => {
  const get = n => ({ level: 5, CON: 2 })[n] || 0;
  assert.equal(calc('max(level, 8+CON + (level-1)*5)', get), 30); assert.equal(calc('at(level,1,2,3,4,5)', get), 5); assert.equal(fill('1d{hd}+{CON}', n => n === 'hd' ? 8 : 2), '1d8+2');
  for (const bad of ['constructor("x")', 'a[0]', 'x=>1', '1;2', '`${1}`', 'window.alert(1)']) { assert.throws(() => compile(bad), bad); assert.equal(calc(bad, get), 0); };
});

for (const id of ['dnd5e-2024', 'dnd5e-2014', 'pf2e', 'sf2e']) test(`${id}: every class can be finished at levels 1, 5 and 20`, () => {
  const R = games[id]; for (const c of R.lists.classes) for (const lv of [1, 5, 20]) { const { D } = finish(R, lv, { class: c.id }); assert.deepEqual(D.todo.map(t => t.label), [], `${c.name} ${lv}`); assert.ok(D.hpMax >= lv * 2, `${c.name} ${lv} hit points`); }
});
for (const id of ['fate', 'cairn2e', 'fitd', 'kids-bikes', 'kids-brooms', 'blowing-up']) test(`${id}: a character can be finished`, () => assert.deepEqual(finish(games[id], 1).D.todo, []));

test('dice as abilities: the bonus goes on the roll, and the highest number rolls on', () => {
  const R = games['kids-bikes'], ch = blank(R); ch.picks = { age: ['teenager'] }; assert.equal(compute(R, ch).abilities[0].roll, null); Object.assign(ch.abil, { BRA: 20, BRW: 12 }); const D = compute(R, ch);
  assert.deepEqual(D.abilities.slice(0, 2).map(a => [a.shown, a.roll]), [['d20', '1d20'], ['d12+1', '1d12+1']]); assert.equal(summary(R, ch, D).abilities[1][3], 'd12+1');
  assert.equal(further('1d12+1', 13, 'again').expr, '1d12+13'); assert.equal(further('1d12+1', 12, 'again'), null); assert.equal(further('1d12+13', 25, 'again').expr, '1d12+25');
  const up = further('1d4', 4, 'grow'); assert.equal(up.expr, '1d6+4'); assert.equal(up.grow, 6); assert.equal(further('1d20', 20, 'grow'), null); assert.equal(further('1d12+5', 17, 'grow').expr, '1d20+17'); assert.equal(further('3d6', 18, 'grow'), null);
  assert.equal(further('1d10+12', 22, 'crit').expr, '1d10+22'); assert.equal(further('1d10+12', 13, 'crit').expr, '-1d10+13'); assert.equal(further('1d10+12', 15, 'crit'), null);
});
test('action sheet: tokens, injury and how far a die is from blowing up', () => {
  const ch = blank(games['blowing-up']); assert.equal(turbo.injury(ch), 0); turbo.setInjury(ch, 1); assert.equal(turbo.price(ch), 1); turbo.setInjury(ch, 2); assert.equal(turbo.price(ch), 2); assert.equal(turbo.tokens(ch), 0);
  turbo.setInjury(ch, 3); assert.equal(turbo.tokens(ch), 10); assert.equal(turbo.price(ch), 1); assert.deepEqual(ch.conditions, ['Adrenalized']); turbo.setInjury(ch, 9); assert.equal(turbo.tokens(ch), 10); assert.equal(turbo.injury(ch), 4);
  assert.equal(turbo.missing({ sides: 6, face: 5 }), 1); assert.equal(turbo.missing({ sides: 20, face: 5 }), null); assert.equal(turbo.missing({ sides: 6, face: 3, half: true }), null);
  const t = { total: 3, tough: true }; assert.equal(turbo.verdict(t, 0), null); assert.equal(turbo.verdict(t, 3).ok, true); assert.equal(turbo.verdict(t, 7).hurt, false); assert.equal(turbo.verdict(t, 8).hurt, true); assert.equal(turbo.verdict(t, 4, 3).hurt, true); assert.equal(turbo.verdict({ total: 1 }, 9).hurt, false);
  ch.picks['moves/a1'] = ['Old one']; assert.equal(turbo.movesOf(ch)[0].name, 'Old one'); turbo.setMoves(ch, [{ id: 'x', name: 'A', text: 'b' }]); assert.equal(ch.fields.abilities, 'A: b'); assert.equal(turbo.movesOf(ch).length, 1);
});
test('skill points: basics, double cost, and what a weapon skill does', () => {
  const R = games['cyberpunk-red'], ch = blank(R); for (const a of R.abilities.list) ch.abil[a.id] = 6; ch.picks = { role: ['solo'] }; assert.equal(R.skills.filter(s => s.basic).length, 13);
  let D = compute(R, ch); assert.deepEqual(D.todo.map(t => t.label), ['Basic skills']); assert.equal(D.hpMax, 40);
  ch.ranks = Object.fromEntries(R.skills.filter(s => s.basic).map(s => [s.id, 2])); ch.ranks.martial_arts = 6; ch.ranks.handgun = 6; D = compute(R, ch); assert.equal(D.buy.left, 86 - 26 - 12 - 6);
  ch.gear = [{ item: 'Heavy pistol', worn: true }, { item: 'Kevlar', worn: true }]; D = compute(R, ch); assert.equal(D.attacks[0].hit, 12); assert.equal(D.attacks[0].damage, '3d6'); assert.equal(D.stats.find(s => s.id === 'ac').value, 7);
});
test('every "How to play" page has a part for players and one for the GM', () => {
  for (const id of BOOKS) { // the publishers' free rules: every part is there, players and the GM both have some, the credit is shown, no names of a setting
    const at = f => new URL('book/' + f, dir(id)), index = JSON.parse(fs.readFileSync(at('index.json'), 'utf8')); assert.ok(index.credit.length > 80 && index.parts.some(p => p.gm) && index.parts.some(p => !p.gm), id);
    for (const p of index.parts) {
      const t = fs.readFileSync(at(p.file), 'utf8'); if (!p.list) { assert.match(t, /^## /, id + p.id); continue; }
      const list = JSON.parse(t), text = p.pieces ? fs.readdirSync(at('.')).filter(f => new RegExp(`^${p.id}-\\d+\\.json$`).test(f)).map(f => JSON.parse(fs.readFileSync(at(f), 'utf8'))).reduce((n, x) => n + x.length, 0) : list.filter(r => r.t).length;
      assert.ok(list.length === p.count && text === p.count && list.every(r => r.n), `${id}/${p.id}`);
    }
    const all = fs.readdirSync(at('.')).filter(f => f !== 'index.json').map(f => fs.readFileSync(at(f), 'utf8')).join('\n');
    if (['pf2e', 'sf2e'].includes(id)) assert.doesNotMatch(all, /pathfinder|starfinder|paizo|golarion|pharasma|hellknight|corpse fleet|absalom/i, id); if (id.startsWith('dnd')) assert.doesNotMatch(all, /dungeons (&|and) dragons|forgotten realms/i, id);
  }
  for (const id of PLAY) { const t = fs.readFileSync(new URL('play.md', dir(id)), 'utf8'), parts = t.split(/^# /m).slice(1); assert.ok(parts.length >= 2, id); for (const p of parts) assert.ok(p.split(/^## /m).length > 3, id); }
});
test('fifth edition numbers', () => {
  const R = games['dnd5e-2024'], ch = blank(R); ch.level = 5; ch.abil = { STR: 16, DEX: 14, CON: 14, INT: 8, WIS: 10, CHA: 10 }; ch.picks = { class: ['fighter'] };
  let D = compute(R, ch); assert.equal(D.hpMax, 44); assert.equal(D.get('ac'), 12); assert.equal(D.get('prof'), 3); assert.equal(D.saves.find(s => s.name === 'Strength').value, 6);
  ch.gear = [{ item: 'Chain Mail', worn: true }, { item: 'Shield', worn: true }, { item: 'Longsword', worn: true }]; D = compute(R, ch); assert.equal(D.get('ac'), 18); assert.equal(D.attacks[0].hit, 6); assert.equal(D.attacks[0].damage, '1d8+3');
  const wiz = blank(R); wiz.level = 5; wiz.abil = { INT: 17 }; wiz.picks = { class: ['wizard'] }; const W = compute(R, wiz).casts[0]; assert.equal(W.dc, 14); assert.deepEqual(W.slots.map(s => s.n), [4, 3, 2]);
});
test('changing a pick drops what hung below it, and only offered picks count', () => {
  const R = games['dnd5e-2024'], { ch, D } = finish(R, 3, { class: 'fighter' }); assert.ok(Object.keys(ch.picks).some(k => k.startsWith('class/fighter/')));
  pick(ch, D.choices.find(c => c.path === 'class'), 'wizard'); assert.ok(!Object.keys(ch.picks).some(k => k.startsWith('class/fighter/')));
  unpick(ch, D.choices.find(c => c.path === 'class'), 'wizard'); assert.equal(ch.picks.class, undefined);
});
test('every built-in game has its credits, and its name is one the publisher allows', () => {
  const words = g => `${g.name} ${g.short} ${g.about} ${g.note}`, never = /dungeons\b|d&d|dragon|wizards of|player.s handbook|player core|paizo|evil hat/i;
  for (const g of gamesFor(false)) { assert.ok((g.credits || games[g.id].credits || g.mark || '').length > 100, g.id); assert.doesNotMatch(words(g), never); assert.doesNotMatch(g.name + g.short, /blades in/i); if (/pathfinder|starfinder/i.test(words(g))) assert.match(g.mark, /Community Use Policy.*prohibited from charging.*not published, endorsed/s); }
  // once the site is sold: no trademark, play on one, book title or comparison
  for (const g of gamesFor(true)) { assert.doesNotMatch(words(g), /kids on|blowing up|cyberpunk/i); assert.doesNotMatch(words(g), never); assert.doesNotMatch(words(g), /pathfinder|starfinder|find your|\bpath|greatest|blades in/i); assert.doesNotMatch(g.mark || '', /Community Use/); }
  // a rules file that names a game keeps working whichever names are shown
  for (const a of gamesFor(false)) { const b = gamesFor(true).find(g => g.id === a.id); if (!b) { assert.equal(a.id in games, true); continue; } assert.ok([b.name, ...b.was].includes(a.name), a.id); assert.ok([a.name, ...(a.was || [])].includes(b.name), a.id); }
});

test('the names of the publisher’s setting are nowhere in the two ORC games', () => {
  const bad = []; const look = (o, id) => { if (typeof o === 'string') { if (!o.includes('_') && /pathfinder|starfinder|paizo|golarion|lost omens|\bcayden|abadar|akiton|castrovel|veskarium|triune|damoritosh|\bdrift\b/i.test(o)) bad.push(`${id}: ${o.slice(0, 80)}`); } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (k !== 'id' && k !== 'credits') look(v, o.id || id); };
  for (const g of ['pf2e', 'sf2e']) look(games[g], g); assert.deepEqual(bad, []);
});
test('a written document becomes rules on top of a game', () => {
  const lines = linesOf(EXAMPLE), id = namedBase(lines, GAMES), base = games[id]; assert.equal(id, 'dnd5e-2024');
  const { rules, notes } = readRules(lines, { base, baseId: id }); assert.deepEqual(notes, []); const c = check(rules, i => !!games[i]); assert.deepEqual(c.errors, []); assert.deepEqual(c.warnings, []);
  const R = lay(base, c.rules), names = k => R.lists[k].map(o => o.name);
  assert.ok(names('classes').includes('Skyhand') && !names('classes').includes('Sorcerer') && names('species').includes('Cloudborn') && !names('species').includes('Orc') && names('gear').includes('Boarding Hook') && names('spells').includes('Calm Wind'));
  assert.ok(R.lists.classes.find(x => x.id === 'fighter').choices.find(x => x.id === 'subclass').from.some(x => x.name === 'Deck Guard')); assert.ok(!base.lists.classes.find(x => x.id === 'fighter').choices.find(x => x.id === 'subclass').from.some(x => x.name === 'Deck Guard'), 'the built-in game stays as it was');
  const { D } = finish(R, 5, { class: 'skyhand', species: 'cloudborn', background: 'dock_runner' }); assert.deepEqual(D.todo, []); assert.equal(D.get('speed'), 35); assert.ok(D.features.some(f => f.name === 'Gust Step') && D.features.some(f => f.name === 'Lightning Rope'));
});
test('a whole game of its own from a document', () => {
  const text = '# Tiny Quest\n\nStarts from: nothing\nDice: 2d6\nHit points: 6 + Brawn x 2\n\n## Abilities\nBrawn, Wits, Heart\n\n## Skills\n- Sneak (Wits): Move unseen.\n- Fight (Brawn)\n\n## Classes\n### Knight\nHit points: 4\nSkills: Fight\nLevel 2: Shield Wall. Block for a friend.\n\n## Oaths\n### Oath of Iron\nAdds: Hit points +2\nNever flee.\n\n## Weapons\n### Sword\nDamage: d8\n';
  assert.equal(namedBase(linesOf(text), GAMES), ''); const c = check(readRules(linesOf(text)).rules); assert.deepEqual(c.errors, []); const R = lay(null, c.rules), ch = blank(R);
  ch.level = 2; ch.abil = { BRA: 2, WIT: 1, HEA: 0 }; ch.picks = { class: ['knight'], 'oaths/pick': ['oath_of_iron'] }; const D = compute(R, ch);
  assert.equal(D.hpMax, 16); assert.equal(D.skills.find(s => s.name === 'Fight').roll, '2d6+4'); assert.ok(D.features.some(f => f.name === 'Shield Wall'));
});
test('bad files are refused or cleaned, and never run', () => {
  assert.ok(check([]).errors.length); assert.ok(check({ name: 'x', base: 'nope' }, () => false).errors.length); assert.ok(check({ name: 'x', base: 'fate', vars: { ac: 'fetch("//x")' } }).errors.some(e => /ac/.test(e)));
  const loop = { id: 'a', name: 'A' }; const c = check({ name: 'Loop', base: 'fate', lists: { things: [{ ...loop, choices: [{ id: 'b', from: 'things', count: 1 }] }, null, 7, { name: '' }] }, surprise: 1 }); assert.equal(c.rules.surprise, undefined); assert.equal(c.rules.lists.things.length, 1);
  const R = lay(null, check({ name: 'Deep', lists: { t: [{ id: 'a', name: 'A', picks: [{ from: 't', id: 'a' }], features: [{ name: 'F' }] }] }, steps: [{ id: 's', main: { from: 't' } }] }).rules), ch = blank(R); ch.picks.s = ['a']; assert.ok(compute(R, ch).features.length < 100, 'a circle ends');
});
test('the campaign pages read other games from the summary, and 7 Deadly Seas as before', () => {
  const R = games.pf2e, { ch, D } = finish(R, 4, { class: 'wizard' }), c = JSON.parse(JSON.stringify({ ...ch, sum: summary(R, ch, D) }));
  assert.equal(sheet.hpMax(c), D.hpMax); assert.equal(sheet.ac(c), D.get('ac')); assert.equal(sheet.saveBonus(c, 'CON'), D.saves.find(s => s.name === 'Fortitude').value); assert.equal(sheet.attacksOf(c).length, D.attacks.length);
  const seas = { level: 3, abilities: { STR: 16, DEX: 14, CON: 14 }, armor: 'leather', weapons: [{ name: 'Cutlass', ability: 'STR', die: '1d6', type: 'slashing' }], saves: ['STR'], skills: { Athletics: 1 } };
  assert.equal(sheet.hpMax(seas), 28); assert.equal(sheet.ac(seas), 13); assert.equal(sheet.saveBonus(seas, 'STR'), 5); assert.deepEqual(sheet.attacksOf(seas)[0], { name: 'Cutlass', hit: 5, roll: '1d20+5', dmg: '1d6+3', type: 'slashing' });
  assert.equal(sheetUrl(undefined, 'k1', { embed: true, campaign: 'c', tab: 'play' }), '../builder/?embed=1&campaign=c&char=k1#play'); assert.equal(sheetUrl('pf2e', 'k1'), '../characters/?char=k1');
});

test('rules files that name a game by its earlier name still find it', async () => {
  const { namedBase } = await import('../characters/js/rulesdoc.js'), { GAMES } = await import('../characters/js/games.js');
  for (const g of GAMES) for (const n of [g.name, g.short, ...(g.was || [])]) assert.equal(namedBase([{ t: 'Starts from: ' + n }], GAMES), g.id, n);
});
