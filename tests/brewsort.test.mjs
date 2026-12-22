// How a document is sorted into homebrew. Needs nothing else: node --test brewsort.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linesOf, sortDocument, readAs } from '../campaigns/js/brewsort.js';

const MD = `# My Homebrew
Some words about this document.

## Magic Items
### Tidebreaker
*Weapon (longsword), rare (requires attunement)*

You gain a +1 bonus to attack and damage rolls made with this weapon.
Value: 500 Crowns
Weight: 3 lb

### Cloak of Mist
Wondrous item, uncommon
While wearing this cloak you gain a +1 bonus to AC and saving throws. It has 3 charges and regains them at dawn.

GM notes: It belongs to the drowned queen.

### Sailor's Draught
Potion, common
Regain 2d4+2 hit points.

## Creatures
### Reef Lurker
Large beast, unaligned
**Armor Class** 14 (natural armor)
**Hit Points** 52 (7d10 + 14)
**Speed** 20 ft., swim 40 ft.

| STR | DEX | CON | INT | WIS | CHA |
|---|---|---|---|---|---|
| 18 (+4) | 13 (+1) | 15 (+2) | 3 (−4) | 12 (+1) | 6 (−2) |

**Skills** Stealth +5
**Senses** darkvision 60 ft., passive Perception 11
**Challenge** 3 (700 XP)

***Ink Cloud (1/Day).*** The lurker fills a 20-foot cube with ink.

#### Actions
***Bite.*** *Melee Weapon Attack:* +6 to hit, reach 5 ft. *Hit:* 13 (2d8 + 4) piercing damage.

## NPCs
### Old Bram
A retired pilot with one good eye.
Occupation: Harbor pilot

### Captain Sorrel
Medium humanoid, neutral
AC 15, HP 45, Speed 30 ft.
STR 12 DEX 16 CON 12 INT 13 WIS 10 CHA 15
Rapier. +5 to hit, 1d8+3 piercing damage.

## Unbound Abilities
### Riptide Kick
Discipline: Hand-to-Hand
Rank: II
Cost: 2 Resolve
Action: Bonus action
Range: 5 ft
The target makes a Strength saving throw or takes 2d6 bludgeoning damage and is knocked prone.

## Godshard Abilities
### Drowned Choir
Rank 3
4 DR; Action; 60 ft
Major technique
Each creature makes a Wisdom save, taking 6d6 psychic damage on a failure.
`;
const by = (list, n) => { const x = list.find(e => e.name === n); assert.ok(x, `${n} was not found among: ${list.map(e => e.name).join(', ')}`); return x; };

test('a document with headings', () => {
  const r = sortDocument(linesOf(MD));
  assert.deepEqual(r.map(x => [x.group, x.name]), [['item', 'Tidebreaker'], ['item', 'Cloak of Mist'], ['item', "Sailor's Draught"], ['creature', 'Reef Lurker'], ['npc', 'Old Bram'], ['npc', 'Captain Sorrel'], ['unbound', 'Riptide Kick'], ['godshard', 'Drowned Choir']]);
  assert.ok(r.every(x => x.sure));
  const t = by(r, 'Tidebreaker').data; assert.deepEqual([t.category, t.rarity, t.attune, t.die, t.dtype, t.bonus, t.weight, t.value], ['Weapon', 'Rare', true, '1d8', 'slashing', 1, 3, '500 Crowns']); assert.match(t.text, /^You gain/);
  const c = by(r, 'Cloak of Mist').data; assert.deepEqual([c.category, c.ac, c.save, c.uses, c.recharge], ['Worn item', 1, 1, 3, 'long']); assert.match(c.secret, /drowned queen/); assert.doesNotMatch(c.text, /queen/);
  assert.deepEqual([by(r, "Sailor's Draught").data.uses, by(r, "Sailor's Draught").data.recharge], [1, 'never']);
  const l = by(r, 'Reef Lurker').data; assert.deepEqual([l.ac, l.hp, l.cr, l.init, l.speed], [14, 52, '3', 1, '20 ft., swim 40 ft.']); assert.deepEqual(l.scores, { STR: 18, DEX: 13, CON: 15, INT: 3, WIS: 12, CHA: 6 });
  assert.deepEqual(l.abilities, [{ name: 'Ink Cloud', max: 1 }]); assert.match(l.body, /Actions\nBite\. Melee/); assert.match(l.text, /STR 18 \(\+4\)/); assert.match(l.extras, /Stealth/);
  const s = by(r, 'Captain Sorrel').data; assert.deepEqual([s.ac, s.hp, s.speed, s.scores.CHA, s.kind], [15, 45, '30 ft.', 15, 'npc']); assert.match(s.body, /^Rapier/);
  assert.deepEqual(by(r, 'Old Bram').notes, ['no armor class found', 'no hit points found']);
  const k = by(r, 'Riptide Kick').data; assert.deepEqual([k.discipline, k.rank, k.cost, k.action, k.range, k.save, k.damage, k.dtype], ['Hand-to-Hand', 2, 2, 'Bonus action', '5 ft', 'STR', '2d6', 'bludgeoning']);
  const g = by(r, 'Drowned Choir').data; assert.deepEqual([g.rank, g.cost, g.tier, g.action, g.range, g.save, g.damage], [3, 4, 'Major', 'Action', '60 ft', 'WIS', '6d6']);
});

test('plain text without headings or sections', () => {
  const r = sortDocument(linesOf(`GULL THIEF
Tiny beast, unaligned
Armor Class 13
Hit Points 7
Speed 5 ft., fly 60 ft.
STR
4 (-3)
DEX
16 (+3)
CON
10 (+0)
INT
5 (-3)
WIS
12 (+1)
CHA
7 (-2)
Challenge 1/8

Snatch. The gull steals a small object.

Storm Compass
Wondrous item, rare
The needle points at the nearest storm.

Breath of the Deep
Cost: 1 Resolve
You hold your breath for an hour.`));
  assert.deepEqual(r.map(x => [x.group, x.name]), [['creature', 'Gull Thief'], ['item', 'Storm Compass'], ['unbound', 'Breath of the Deep']]);
  const g = r[0].data; assert.deepEqual([g.cr, g.init, g.scores.DEX], ['1/8', 3, 16]); assert.equal(g.body, 'Snatch. The gull steals a small object.');
});

test('a table with one item per row', () => {
  const r = sortDocument(linesOf(`# Items\n| Item | Rarity | Effect |\n|---|---|---|\n| Salt Charm | Common | Keeps fish away. |\n| Pearl Eye | Rare | See through fog. |`));
  assert.deepEqual(r.map(x => [x.group, x.name, x.data.rarity]), [['item', 'Salt Charm', 'Common'], ['item', 'Pearl Eye', 'Rare']]);
});

test('a discipline as a heading, and an entry nobody can place', () => {
  const r = sortDocument(linesOf(`# Shadow Arts Techniques\n## Fog Step\nRank: Expert\nCost: 1\nMove 30 ft unseen.\n\n# The Long Night\nThe crew argued until dawn.`));
  assert.equal(r[0].data.discipline, 'Shadow Arts'); assert.equal(r[0].data.rank, 3); assert.equal(r[1].sure, false);
  assert.equal(readAs('npc', r[1]).group, 'npc'); // the GM can say what it is
});

test('short lists of creatures, and techniques marked Major or Ultimate', () => {
  const r = sortDocument(linesOf(`## Foes at the docks\nOwlbear · CR 3, AC 13, HP 59\nVeteran · CR 3, AC 17, HP 58\n\n## Ashen Guardian (Major)\nHuge upright phoenix, fly 80 feet no hover; deal 2d8 + DA fire damage.`));
  assert.deepEqual(r.map(x => [x.group, x.name]), [['creature', 'Owlbear'], ['creature', 'Veteran'], ['godshard', 'Ashen Guardian']]);
  assert.deepEqual([r[1].data.ac, r[1].data.hp, r[1].data.cr], [17, 58, '3']); assert.deepEqual([r[2].data.tier, r[2].data.damage, r[2].data.addMod], ['Major', '2d8', true]);
});
