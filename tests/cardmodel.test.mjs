// What the cards are made of (campaigns/js/cardmodel.js, campaigns/js/named.js). All names and text are made up.
//   node cardmodel.test.mjs
import assert from 'node:assert/strict';
import { realmOf, byRealm, byRating, bookStats, foeCard, personCard, mergeCards, isShard, godshard, relicCard, sceneCards, findLoot, pickFind, oddsFor } from '../campaigns/js/cardmodel.js';
import { names } from '../campaigns/js/named.js';

export const CREATURES = `<section class="pg" data-page="12"><h3>Mud Eel</h3>
<h4>N-90 · Mud Eel</h4>
<p class="note"><i>Offer it bread.</i></p>
<p>Medium beast, unaligned · bog, ditch · CR 1 (200 XP) · PB +2 AC 13 · HP 38 (7d8+7) · Land speed 0 ft., swim 40 ft.; water breathing <b>STR DEX CON INT WIS CHA 16 (+3) 14 (+2) 12 (+1) 4 (-3) 13 (+1) 7 (-2)</b> Senses: passive Perception 11 · Languages: — Action — Bite: +5 to hit, 2d6+3 piercing. Mud Coil (action): one target is held. It lets go for bread in DS77. In the wild · Sleeps under planks. Field sample · A scale. Reference: nothing.</p></section>`;
const PEOPLE = `<section class="pg" data-page="20"><h4>H-90 · Ferry Hand</h4>
<p class="note"><i>They want to go home.</i></p>
<p>Medium humanoid · CR 1/8 (25 XP) · PB +2 AC 11 · HP 9 (2d8) · Speed 30 ft. <b>STR DEX CON INT WIS CHA 12 (+1) 12 (+1) 10 (+0) 10 (+0) 10 (+0) 10 (+0)</b> Training · Athletics +3 Senses passive Perception 10 · Languages Common. Oar. +3 to hit, one target. Pull Harder (once per day). The ferry moves faster. 2014 comparison · none.</p></section>`;
const [eel] = bookStats(CREATURES), [hand] = bookStats(PEOPLE);
assert.equal(eel.group, 'creature'); assert.equal(eel.name, 'Mud Eel'); assert.equal(eel.page, 12); assert.equal(eel.data.ac, 13); assert.equal(eel.data.hp, 38); assert.equal(eel.data.cr, '1'); assert.equal(eel.data.scores.STR, 16); assert.equal(eel.data.scores.CHA, 7);
assert.equal(eel.data.speed, 'swim 40 ft.; breathes water'); assert.deepEqual(eel.data.body.split('\n'), ['Bite: +5 to hit, 2d6+3 piercing.', 'Mud Coil (action): one target is held.']); assert.match(eel.data.home, /Sleeps under planks/);
for (const t of ['bread', 'A scale']) assert.match(eel.data.secret, new RegExp(t)); assert.ok(!/bread|scale|Reference/i.test(JSON.stringify({ ...eel.data, secret: '' })), 'the GM’s part stays apart');
assert.equal(hand.group, 'npc'); assert.equal(hand.data.cr, '1/8'); assert.deepEqual(hand.data.body.split('\n').map(l => l.split('.')[0]), ['Oar', 'Pull Harder (once per day)']); assert.ok(!/2014/.test(hand.data.body));

const pip = personCard({ id: 'p1', name: 'Pip Marl', summary: 'Ferry by day; shed by night.\n\nQuick · “Mind the gap.”\n\nGreen hat, wet boots. Ferryman; sells secrets. Goal — Get rich. Knows — Everything.', data: { page: 9 } });
assert.equal(pip.data.tale, 'Green hat, wet boots. “Mind the gap.”'); assert.equal(pip.line, 'Ferryman'); assert.match(pip.data.secret, /Get rich/); assert.ok(!personCard({ name: 'X', summary: 'One loose line.' }).data.tale, 'nothing is shown that was not laid out for it');
const foe = foeCard({ name: 'Pip', ac: 14, hp: 22, cr: 1, text: 'Str 10 (+0) · Dex 16 (+3) · Con 12 (+1) · Int 10 (+0) · Wis 10 (+0) · Cha 14 (+2)\nHook. +5 to hit.\nHow it acts: runs.' });
assert.equal(foe.data.scores.DEX, 16); assert.equal(foe.data.body, 'Hook. +5 to hit.'); assert.equal(foe.data.secret, 'How it acts: runs.');
const own = { group: 'creature', key: eel.key, name: 'Mud Eel', id: 'row', data: { kind: 'monster', ac: 20 }, line: '' };
const all = mergeCards([own], [pip], [{ ...foe, group: 'npc' }, foeCard({ name: 'Pip Marl', ac: 9, hp: 9 })], [eel, hand]);
assert.equal(all.length, 3); assert.equal(all[0].data.ac, 20); assert.equal(all[0].page, 12); const p = all.find(c => c.name === 'Pip Marl'); assert.equal(p.data.ac, 14, 'met by first name, the person has the numbers'); assert.match(p.data.secret, /Get rich[\s\S]*runs/);

export const SHARD = `<section class="pg" data-page="30"><h2>The Test Spoon</h2><p><b>GS-X-900 • Awakening &amp; Attunement</b></p><p><b>Soup</b></p><p class="label">DOMAIN OPEN</p><p class="note"><i>Hidden in the kitchen.</i></p><p><b>I / AWAKENING • LEVEL 3+</b></p>
<h4>Stir</h4><p><b>Free, action, touch, 1 h</b> Warms a bowl.</p><h4>Ladle Step</h4><p><b>1 DR, bonus action, self</b> Move 10 feet. <b>II / ATTUNEMENT • LEVEL 6+</b></p><h4>Boil Over</h4><p><b>2 DR, action, 30 ft</b> Hot.</p></section>
<section class="pg" data-page="31"><p><b>GS-X-900 • Embodiment to Transcendence</b></p><p><b>Soup</b></p><p class="label">DOMAIN OPEN</p><p><b>V / TRANSCENDENCE • LEVEL 17+</b></p><h4>The Last Supper</h4><p><b>Ultimate, action, 60 ft</b> Feeds all.</p><h4>On seconds</h4><p>There are none.</p></section>`;
assert.ok(isShard('The Test Spoon / Soup') && !isShard('Godshards by name / A – E')); const g = godshard('The Test Spoon / Soup', SHARD);
assert.deepEqual(g.techs.map(t => [t.name, t.rank, t.cost, t.tier]), [['Stir', 1, 0, 'Ordinary'], ['Ladle Step', 1, 1, 'Ordinary'], ['Boil Over', 2, 2, 'Ordinary'], ['The Last Supper', 5, 0, 'Ultimate']]);
assert.equal(g.hold, 'open'); assert.match(g.secret, /kitchen[\s\S]*seconds/); assert.equal(g.techs[2].text, 'Hot.'); assert.equal(g.techs[1].text, 'Move 10 feet.');
const card = relicCard(g, 'A spoon.'); assert.equal(card.techs.length, 2); assert.ok(!/kitchen|Hot|Supper/.test(JSON.stringify(card)), 'only what the bond gives at first');

const scene = sceneCards({ encounters: [{ foes: [{ name: 'Mud Eel' }] }], treasure: [{ item: 'Tin Cup' }, { item: '40 Crowns' }, { item: 'Odd Button', qty: 3 }], html: '<p>Pip Marl’s boat; a mud eel; ferry hands.</p>' }, [...all, { group: 'item', key: 'cup-tin', name: 'Tin Cup', data: {} }]);
assert.deepEqual(scene.map(c => c.name), ['Mud Eel', 'Tin Cup', 'Pip Marl', 'Odd Button']); assert.equal(scene.at(-1).qty, 3);
assert.ok(names('See Pip Marl.', 'Pip Marl') && !names('Pip Marlow', 'Pip Marl') && !names('a puddle', 'Puddle'));

// Sea or land, and by challenge rating.
for (const [want, d] of [['sea', eel.data], ['sea', { type: 'Large beast', speed: '0 ft., swim 60 ft.' }], ['sea', { type: 'Small beast', speed: '20 ft., swim 35 ft.' }], ['land', { type: 'Large dragon', speed: '40 ft., climb 30 ft., swim 30 ft.' }],
  ['land', { type: 'Tiny beast', speed: '25 ft., swim 30 ft.', home: 'Marsh. Eats flies.' }], ['sea', { type: 'Small beast', speed: '10 ft., fly 40 ft.', home: 'Cliff, open sea. A gull.' }], ['land', { type: 'Small beast', speed: '10 ft., fly 40 ft.', home: 'Cliff, farm. Far from the open sea.' }],
  ['sea', { type: 'Gargantuan beast', home: 'Open sea. Big.' }], ['other', { speed: '30 ft.' }], ['other', { type: 'Medium humanoid', speed: '30 ft.', home: 'Reef.' }], ['land', { type: 'Large beast', speed: 'swim 40 ft.', realm: 'land' }],
  ['sea', foeCard({ name: 'Mud Newt', text: 'Medium amphibious beast. Walk or swim 30 ft. Quick.' }).data], ['sea', foeCard({ name: 'Ditch Fish', text: 'Medium beast. Swim 40 ft., breathes water.' }).data]]) assert.equal(realmOf(d), want, JSON.stringify(d));
const zoo = [['Ox', '2', 'land'], ['Whale', '', 'sea'], ['Crab', '1/8', 'sea'], ['Bee', '0', 'land'], ['Ant', '2', 'land'], ['Bear', '10', 'land'], ['Ray', '1', 'sea']].map(([name, cr, realm]) => ({ name, data: { cr, realm } }));
assert.deepEqual(byRealm(zoo).map(s => [s.realm, s.ranks.map(r => [r.label, r.cards.map(c => c.name).join()])]), [['sea', [['CR 1/8', 'Crab'], ['CR 1', 'Ray'], ['No challenge rating', 'Whale']]], ['land', [['CR 0', 'Bee'], ['CR 2', 'Ant,Ox'], ['CR 10', 'Bear']]]]);
assert.equal(byRating(zoo).length, 6);

const pool = ['Common', 'Uncommon', 'Rare', 'Very rare', 'Legendary'].flatMap(rarity => ['home', 'magic'].flatMap(src => Array.from({ length: 30 }, (_, i) => ({ src, rarity, name: `${rarity} ${src} ${i}` })))), n = 4000, seen = {}; let home = 0;
for (let i = 0; i < n; i++) { const x = pickFind(pool, 3); seen[x.rarity] = (seen[x.rarity] || 0) + 1; if (x.src === 'home') home++; }
assert.ok(!seen.Legendary && seen.Common > n * .44 && seen.Common < n * .56 && home > n * .64 && home < n * .76, JSON.stringify({ seen, home })); assert.equal(oddsFor(25)[4], 20);
const found = findLoot({ pool, level: 12, size: 'hoard' }); assert.equal(new Set(found.items).size, 4); assert.ok(found.crowns > 0); assert.equal(findLoot({ pool: [{ rarity: 'Legendary', name: 'Only' }], level: 1, size: 'chest' }).items.length, 1);
console.log('cards: all checks passed');
