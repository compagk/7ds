// The item list behind Award rewards: finding things in it, and the files it is made of. Node alone is enough:
//   node --test itemlist.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { find, named, readLine, magicItem, asBrew, nameFor, bookItems, same, shelves } from '../campaigns/js/itemlist.js';
const read = p => JSON.parse(fs.readFileSync(new URL('../characters/rules/' + p, import.meta.url)));
const gear = read('dnd5e-2014/gear.json'), magic = read('dnd5e-2014/magic.json').map(magicItem), list = [...read('7ds/gear.json').map(g => ({ src: 'game', ...g })), ...magic];
const first = (t, w) => find(list, t, w)[0]?.name;

test('the 7 Deadly Seas list matches the character sheet', () => { execFileSync('node', [new URL('../tools/rules/seas_gear.mjs', import.meta.url).pathname, '--check']); });
test('search puts the closest name first', () => {
  assert.equal(first('cutlass'), 'Cutlass'); assert.equal(first('hold bag'), 'Bag of Holding'); assert.equal(first('+2 shield'), 'Shield +2'); assert.equal(nameFor(find(list, 'longsword +1')[0]), 'Weapon +1');
  assert.ok(find(list, '', 'magic|Ring').every(x => x.cat === 'Ring')); assert.equal(find(list, 'zzzz').length, 0); assert.equal(find(list, '').length, list.length);
});
test('typed lines and full names', () => {
  assert.deepEqual(readLine(' 3 x Rope '), { name: 'Rope', qty: 3 }); assert.deepEqual(readLine('10-foot pole'), { name: '10-foot pole', qty: 1 }); assert.equal(same('Crossbow, light'), same('Light crossbow')); assert.equal(named(list, 'ring of protection').name, 'Ring of Protection'); assert.equal(named(list, ''), null);
});
test('magic items carry only the numbers that always count', () => {
  const by = n => magic.find(m => m.name === n), w = asBrew(magic.find(m => m.of && m.name === '{base} +1' && m.cat === 'Weapon'), 'Light crossbow', gear);
  assert.deepEqual([w.die, w.bonus, w.ability], ['1d8', 1, 'DEX']); assert.deepEqual([by('Ring of Protection').brew.ac, by('Ring of Protection').brew.save], [1, 1]); assert.equal(by('Potion of Speed').brew, undefined); assert.equal(by('Rod of Alertness').brew.ac, undefined);
  for (const v of ['2014', '2024']) for (const m of read(`dnd5e-${v}/magic.json`)) assert.ok(m.name && m.text && m.kind && m.rarity && !/\*\*|\{/.test(m.text), m.name);
});
test('named gear in a book page, but not a price in passing', () => {
  const one = n => `<h4>${n}</h4><p><b>5 Crowns</b> Does <i>${n}</i> things.</p>`, plain = h => h.replace(/<[^>]+>/g, '').trim();
  assert.deepEqual(bookItems(`<section><h2>Shop</h2>${one('Aaa')}${one('Bbb')}${one('Ccc')}</section><section><h2>Road</h2>${one('Toll')}</section>`, plain).map(x => [x.cat, x.name, x.cost, x.text]), ['Aaa', 'Bbb', 'Ccc'].map(n => ['Shop', n, '5 Crowns', `Does ${n} things.`]));
});
test('homebrew items stand by kind, from the lowest rarity to the highest', () => {
  const r = (name, category, rarity) => ({ name, data: { category, rarity } });
  const got = shelves([r('Zed', 'Relic', 'Common'), r('B', 'Weapon', 'Legendary'), r('C', 'Weapon', 'Very rare'), r('A', 'Weapon', 'Rare'), r('D', 'Weapon', 'Uncommon'), r('Aa', 'Weapon', 'Uncommon'), r('E', 'Weapon', ''), r('F', undefined, undefined), r('G', 'Boat', 'Odd'), r('H', 'Armor or shield', 'Unique')]);
  assert.deepEqual(got.map(s => [s.title, s.count, s.ranks.map(x => `${x.rarity}: ${x.rows.map(y => y.name).join(' ')}`)]), [
    ['Weapons', 6, [': E', 'Uncommon: Aa D', 'Rare: A', 'Very rare: C', 'Legendary: B']], ['Armor and shields', 1, ['Unique: H']], ['Relics', 1, ['Common: Zed']], ['Gear', 2, [': F G']]]);
  assert.deepEqual(shelves([]), []);
});
