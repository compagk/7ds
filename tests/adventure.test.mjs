// The parts of adventure uploads that need no page: zip files, reading a written adventure, checking a file.
//   node --test adventure.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readZip, writeZip } from '../campaigns/js/zipfile.js';
import { readAdventure, linesOfText, exampleText, exampleDocx } from '../campaigns/js/advdoc.js';
import { checkPack, relink, matchParts, markOf, pagesToKeys, tidyContent } from '../campaigns/js/advmodel.js';

const read = (t, files = []) => checkPack(readAdventure(linesOfText(t), { name: 'x.md', files }).pack).pack, scene = (p, t) => p.parts.find(x => x.title === t).content;

test('zip: out and in again, and damaged ones are refused', async () => {
  const z = await writeZip([{ name: 'adventure.json', data: '{"a":1}' }, { name: 'files/Möwe.png', data: new Blob([new Uint8Array(5000).fill(7)]) }]), l = await readZip(z);
  assert.deepEqual(l.map(e => [e.name, e.size]), [['adventure.json', 7], ['files/Möwe.png', 5000]]); assert.equal(await (await l[0].blob()).text(), '{"a":1}');
  await assert.rejects(readZip(z.slice(0, 4000)), /damaged/); await assert.rejects(readZip(new Blob(['hello'])), /damaged/);
  assert.equal((await readZip(await writeZip(exampleDocx()))).length, 4); // (hidden files are passed over)
});
test('zip: one that unpacks to more than it says is stopped', async () => {
  const data = new Uint8Array(await new Response(new Blob([new Uint8Array(1e6)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const z = new Uint8Array(await (await writeZip([{ name: 'a.txt', data: new Blob([data]) }])).arrayBuffer()), v = new DataView(z.buffer), at = v.getUint32(z.length - 6, true);
  v.setUint16(at + 10, 8, true); v.setUint32(at + 24, 100, true); await assert.rejects((await readZip(new Blob([z])))[0].blob(), /damaged/);
});
test('the example reads as it says', () => {
  const p = read(exampleText(), ['files/The Lamp Room map 24x18.png']), lamp = scene(p, 'The Lamp Room'), pier = scene(p, 'The Empty Pier');
  assert.equal(p.title, 'The Lighthouse at Gull Rock'); assert.deepEqual(p.parts.map(x => x.kind), ['adventure', 'chapter', 'scene', 'scene']);
  assert.equal(pier.readaloud.length, 1); assert.deepEqual(pier.checks.map(c => [c.dc, c.skill]), [[12, 'Investigation'], [14, 'Perception']]); assert.equal(pier.decisions.length, 2); assert.match(pier.secrets, /oil store/);
  assert.deepEqual(lamp.encounters[0].foes.map(f => [f.name, f.count, f.ac, f.hp]), [['Wrecker', 3, 12, 16], ['Wrecker Captain', 1, 15, 40]]);
  assert.equal(lamp.encounters[0].board.grid, 24); assert.equal(p.boards[0].key, lamp.encounters[0].board.id); assert.equal(lamp.maps[0].file_path, 'files/The Lamp Room map 24x18.png');
  assert.deepEqual(p.codex.map(c => c.kind), ['quest', 'npc', 'npc']); assert.equal(p.creatures.length, 1);
});
test('a looser document: quoted boxes, checks in the text, a stat block in a scene', () => {
  const p = read(`# The Bell\n\n## Act One\n\n### 1. Office\n> It smells of ink.\n> A clerk looks up.\n\nA DC 13 Wisdom (Insight) check shows a lie. The desk hides a ledger (Investigation DC 15).\n\n#### Developments\nHe runs.\n\n### 2. The Flats\n**Encounter:** 4 mud crabs and 1 Bog Hag\n\n**Mud Crab**\nSmall beast\nArmor Class 13\nHit Points 9\n\n## Characters\n- Pell: a nervous clerk.`);
  assert.deepEqual(scene(p, '1. Office').readaloud, ['It smells of ink.\nA clerk looks up.']); assert.deepEqual(scene(p, '1. Office').checks.map(c => c.dc), [13, 15]); assert.match(scene(p, '1. Office').summary, /He runs/);
  assert.deepEqual(scene(p, '2. The Flats').encounters[0].foes.map(f => [f.name, f.count, f.hp ?? null]), [['Mud Crab', 4, 9], ['Bog Hag', 1, null]]); assert.equal(p.codex[0].name, 'Pell');
});
test('a document without headings still splits by its chapter and scene lines', () => {
  const p = read('Chapter 1: Ashore\n\nScene 1: The beach\n\nSand.\n\nScene 2: The cave\n\nDark.'); assert.deepEqual(p.parts.map(x => x.kind + ':' + x.title), ['adventure:x', 'chapter:Chapter 1: Ashore', 'scene:Scene 1: The beach', 'scene:Scene 2: The cave']);
});
test('a file from a stranger: only sound values pass', () => {
  const { pack, notes } = checkPack({ format: 'adventure-pack-1', id: 'x"><b>', title: 'T', evil: 1, parts: [
    { key: 'a', parent: 'b', kind: 'chapter', title: 'A', content: {} }, { key: 'b', parent: 'a', kind: 'chapter', title: 'B', content: {} },
    { key: 's', kind: 'scene', title: 'S', content: { script: 'x', maps: [{ label: 'm', file_path: '../secret.png' }, { label: 'n', file_path: 'other-campaign/gm/x.png' }], encounters: [{ name: 'E', rewards: { xp: '<img src=x>', crown: '5' }, foes: [{ name: 'F', count: '<b>', ac: '14' }] }], run: { steps: [{ title: 'x', film: { f: '../../x', s: 1 } }] } } }],
    boards: [{ name: 'B', map: 'https://evil.example/x.png', tokens: [{ label: 'T', color: 'red;x', x: 9 }] }], handouts: [{ title: 'H', file: 'files/none.png' }] }, () => false);
  assert.equal(pack.id, 'xb'); assert.equal(pack.evil, undefined); assert.equal(pack.parts.filter(p => !p.parent).length, 1); assert.equal(pack.parts.length, 4);
  const c = pack.parts.find(p => p.title === 'S').content; assert.equal(c.script, undefined); assert.equal(c.maps, undefined); assert.deepEqual(c.encounters[0].rewards, { crown: 5 }); assert.equal(c.encounters[0].foes[0].count, 1); assert.equal(c.run.steps[0].film, undefined);
  assert.equal(pack.boards[0].map, null); assert.equal(pack.boards[0].tokens[0].color, '#9b2c2c'); assert.equal(pack.boards[0].tokens[0].x, 1); assert.equal(pack.handouts.length, 0); assert.match(notes.join(), /missing/);
  assert.throws(() => checkPack({ format: 'adventure-pack-9' }), /newer version/); assert.throws(() => checkPack({}), /not an adventure file/);
});
test('a model that comes with the site needs no file in the zip', () => {
  const m = file => checkPack({ format: 'adventure-pack-1', title: 'T', parts: [{ key: 'a', kind: 'chapter', title: 'A', content: {} }], models: [{ name: 'M', file, bytes: 5 }] }, () => false).pack.models.map(x => x.file);
  assert.deepEqual(m('site:models/stone-rings.slim.glb'), ['site:models/stone-rings.slim.glb']); for (const bad of ['site:models/../js/x.slim.glb', 'site:grounds/01.jpg', 'site:models/x.glb']) assert.deepEqual(m(bad), [], bad);
});
test('links, pages and what is here already', () => {
  const p = checkPack({ format: 'adventure-pack-1', id: 'k', title: 'T', parts: [{ key: 'r', kind: 'adventure', title: 'T' }, { key: '1', parent: 'r', kind: 'scene', title: 'One', content: { page: 1, decisions: [{ option: 'go', next: '2' }], run: { steps: [{ title: 'x' }], next: [{ label: 'on', page: 2 }] } } }, { key: '2', parent: 'r', kind: 'scene', title: 'Two', content: { page: 2 } }] }).pack;
  pagesToKeys(p.parts); const c = relink(p.parts[1].content, { node: k => 'id' + k, board: () => null, file: x => x }); assert.equal(c.decisions[0].next, 'id2'); assert.equal(c.run.next[0].id, 'id2');
  assert.equal(markOf('a', { x: 1, y: [2] }), markOf('a', { y: [2], x: 1, pack: { h: 1 } })); assert.notEqual(markOf('a', { x: 1 }), markOf('a', { x: 2 }));
  const nodes = [{ id: 'n1', parent_id: null, kind: 'adventure', title: 't', sort: 0, pack: null }, { id: 'n2', parent_id: 'n1', kind: 'scene', title: 'Two', sort: 0, pack: null }];
  assert.deepEqual([...matchParts(p, nodes)].map(([k, n]) => k + n.id), ['rn1', '2n2']); assert.deepEqual(tidyContent(tidyContent(c)), tidyContent(c));
});
test('what a GM adds in the guide comes along, and a part without additions keeps the mark it had', () => {
  const c = tidyContent({ treasure: [{ qty: 2, item: 'Rope', note: 'In the loft', mine: true }], npcs: [{ name: 'Tam', text: 'x', mine: true }], cards: [{ group: 'relic', name: 'The Spoon', note: 'Hidden', mine: true }, { group: 'evil', name: 'No' }, { group: 'item' }], notes: [{ title: 'Weather', text: 'Rain', mine: true }, {}] });
  assert.deepEqual(c, { treasure: [{ qty: 2, item: 'Rope', value: '', note: 'In the loft', mine: true }], npcs: [{ name: 'Tam', text: 'x', mine: true }], cards: [{ group: 'relic', name: 'The Spoon', note: 'Hidden', mine: true }], notes: [{ title: 'Weather', text: 'Rain', mine: true }] });
  assert.deepEqual(tidyContent({ treasure: [{ item: 'Rope' }], checks: [{ dc: 12, skill: 'Luck' }] }), { checks: [{ dc: 12, skill: 'Luck', text: '' }], treasure: [{ qty: 1, item: 'Rope', value: '' }] });
});
