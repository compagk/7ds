// Reading and checking a board design (campaigns/js/boardplan.js), and painting its land. node --test boardplan.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readPlan, checkPlan, groundAt, toLink, fromLink, pieceFinder } from '../campaigns/js/boardplan.js';
import { paintGround } from '../campaigns/js/boardpaint.js';

const cove = { name: 'Cove', squares: [20, 12], ground: 'sand', areas: [{ ground: 'sea', box: [0, 0, 20, 4] }, { ground: 'planks', box: [9, 1, 11, 6] }, { ground: 'rock', circle: [17, 9, 2], height: 2 }],
  pieces: [['Barrels', 3, 8, -90], ['Rowboat', 13, 2, 400, { size: 3 }]], people: [{ name: 'Smuggler', at: [[5, 8], [6, 8]] }, { name: 'Fisher', kind: 'friend', at: [10, 3] }], party: [2, 11] };
const models = pieceFinder([{ name: 'Barrels', size: 1.7 }, { name: 'Boat - Rowboat', size: 3 }, { name: 'Building - Pirate shack', size: 3.7 }]);

test('a good design comes through whole', () => {
  const { plan, notes } = checkPlan(cove, models); assert.deepEqual(notes, []);
  assert.deepEqual(plan.pieces.map(p => [p.model, p.turn, p.size]), [['Barrels', 270, 1.7], ['Boat - Rowboat', 40, 3]]);
  assert.deepEqual(plan.people.map(p => [p.kind, p.at.length]), [['monster', 2], ['npc', 1]]); assert.deepEqual(plan.party, [2, 11]);
  assert.deepEqual(checkPlan(plan, models).plan, plan); // checking it again changes nothing
});
test('the lie of the land', () => {
  const { plan } = checkPlan(cove); assert.deepEqual(groundAt(plan, 5, 2), { ground: 'water', height: -0.75, wet: true });
  assert.deepEqual(groundAt(plan, 10, 2), { ground: 'planks', height: 0, wet: false }); assert.equal(groundAt(plan, 17, 9).height, 2);
  const g = paintGround(plan, 200), at = (x, y) => g.z[Math.floor(y * 10) * g.w + Math.floor(x * 10)];
  assert.equal(g.rgb.length, 200 * 120 * 3); assert.ok(Math.abs(at(10, 2) - 1) < 0.05, 'the pier is level with the land'); assert.ok(at(5, 1) < 0.35, 'the sea lies low'); assert.ok(at(17, 9) > 2.6, 'the rock stands up');
  assert.deepEqual(paintGround(plan, 200).rgb, g.rgb); // the same design always gives the same land
});
test('what is wrong is said, and left out', () => {
  const { plan, notes } = checkPlan({ ...cove, areas: [...cove.areas, { ground: 'cheese', box: [0, 0, 1, 1] }, { ground: 'mud' }], pieces: [['Space ship', 3, 3], ['Pirate shack', 4, 2], ['Barrels', 90, 90], ['Barrels', NaN, 3]] }, models);
  assert.deepEqual(plan.pieces.map(p => p.model), ['Building - Pirate shack']); const all = notes.join(' ');
  for (const w of ['cheese', 'mud', 'Space ship', 'outside the board', 'Standing in water: Building - Pirate shack']) assert.ok(all.includes(w), w);
});
test('wild numbers stay inside the limits', () => {
  const { plan } = checkPlan({ squares: [9999, -4], ground: '<b>', areas: [{ ground: 'rock', circle: [1e9, 0, 1e9], height: 99 }], pieces: Array(500).fill(['Barrels', 1, 1, 1e12, { size: 1e9, lift: -1e9 }]), people: [{ name: 'x'.repeat(500), at: Array(500).fill([1, 1]) }], party: ['a', {}] });
  assert.deepEqual(plan.squares, [60, 6]); assert.equal(plan.ground, 'grass'); assert.equal(plan.areas[0].height, 4); assert.equal(plan.pieces.length, 90); assert.equal(plan.pieces[0].size, 60); assert.equal(plan.people[0].at.length, 40); assert.ok(plan.people[0].name.length <= 50); assert.equal(plan.party, null);
  for (const bad of [null, [], 'x', 3]) assert.throws(() => checkPlan(bad));
});
test('found inside an answer, and carried by a link', async () => {
  const d = readPlan('Here it is:\n```board\n' + JSON.stringify(cove).replace(/\]\}$/, '],}') + '\n```\nEnjoy.'); assert.deepEqual(d, cove);
  assert.throws(() => readPlan('no board here')); assert.throws(() => readPlan('{"name": '));
  const link = await toLink(cove); assert.match(link, /^[\w-]+$/); assert.deepEqual(await fromLink(link), cove); await assert.rejects(fromLink(link.slice(0, 40)));
});
