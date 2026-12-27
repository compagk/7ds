// The item card without a browser: what it says, and that nothing an item holds can become page code.
//   node --test itemcard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { itemCard, creatureCard, medals, parts, isPic } from '../campaigns/js/itemcard.js';

test('the opening line, the rules and what it becomes later are told apart', () => {
  const p = parts('A cutlass with a cracked bell.\nYou have a +1 bonus.\nVery rare, once you keep a promise: It rings by itself.\nNote: heavy.');
  assert.equal(p.tale, 'A cutlass with a cracked bell.'); assert.deepEqual(p.body.map(b => b.rank), [undefined, 'Very rare', undefined]); assert.equal(p.body[1].text, 'It rings by itself.');
  assert.equal(parts('Only one line of rules.').tale, ''); assert.equal(parts('Damage: 1d6.\nMore.').tale, ''); assert.deepEqual(parts(null), { tale: '', body: [] });
});
test('at most four medals, and none for what an item does not change', () => {
  assert.deepEqual(medals({ die: '1d8', bonus: 1, dtype: 'slashing', uses: 1, recharge: 'long', weight: 3, ac: 0 }), [['1d8+1', 'slashing'], ['+1', 'to hit'], ['1×', 'each long rest'], ['3', 'pounds']]);
  assert.deepEqual(medals({}), []); assert.equal(medals({ die: '1d8', bonus: 1, ac: 1, save: 1, speed: 10, uses: 2 }).length, 4); assert.deepEqual(medals({ speed: -10 }), [['-10', 'feet of speed']]);
});
test('an item can carry no page code, and only a stored picture counts as one', () => {
  const x = '"><img src=x onerror=alert(1)>', h = itemCard(x, { rarity: x, category: x, text: x + '\n' + x, props: x, value: x, dtype: x, die: x, pic: x, secret: x }, { secret: true });
  assert.ok(!h.includes('<img src=x')); assert.ok(!itemCard('a', { secret: 'drowned' }).includes('drowned'));
  assert.ok(isPic('2cedd7e0-cb85-43f5-a9df-db5d6e98b427/gm/abc-def.webp')); for (const p of ['https://a.b/c.png', '../x', '2cedd7e0-cb85-43f5-a9df-db5d6e98b427/shared/a.webp', '2cedd7e0-cb85-43f5-a9df-db5d6e98b427/gm/a/b.webp', null]) assert.ok(!isPic(p));
});
test('a creature can carry no page code either, keeps the GM’s notes back, and shows what a fight saved', () => {
  const x = '"><img src=x onerror=alert(1)>', all = Object.fromEntries(['type', 'ac', 'hp', 'cr', 'speed', 'tale', 'home', 'trust', 'body', 'extras', 'secret', 'pic'].map(k => [k, x])), h = creatureCard(x, { ...all, scores: { STR: x, DEX: 14 } }, { secret: true });
  assert.ok(!h.includes('<img src=x')); assert.ok(!creatureCard('a', { secret: 'drowned' }).includes('drowned')); assert.match(creatureCard('Rat', { ac: 11, text: 'Bite +2.' }), /Bite \+2\./);
  assert.match(creatureCard('a', { body: 'Jet Blast (recharge 5–6). Water bursts out.' }), /<b class="ic-deed">Jet Blast \(recharge 5–6\)\.<\/b> Water bursts out/);
});
