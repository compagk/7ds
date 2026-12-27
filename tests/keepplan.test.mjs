// The text the GM assistant writes for a campaign, read into entries.   node --test keepplan.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readKeep } from '../campaigns/js/keepplan.js';
import { toLink, fromLink } from '../campaigns/js/boardplan.js';

const TEXT = `# Handout: A letter from the harbor
Look: letter
Seal: H #7a1f1f

Come at dusk.
Status: this line is part of the letter

GM notes:
The letter is forged.

# Quest: The missing bell
Status: rumor
The bell is gone.

**GM notes:** The cook has it.

# Person: Test Cook
Attitude: +9
Status: friendly

Cooks.
<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>

# Place: Test Cove
Status: haunted

# Note: For later
Remember the bell.`;

test('entries, facts, secrets and drawings are told apart', () => {
  const { list: [letter, quest, cook, cove, note], notices } = readKeep('```campaign\n' + TEXT + '\n```');
  assert.deepEqual(letter, { kind: 'handout', name: 'A letter from the harbor', look: 'letter', seal: { mark: 'H', color: '#7a1f1f' }, text: 'Come at dusk.\nStatus: this line is part of the letter', notes: 'The letter is forged.' });
  assert.deepEqual(quest, { kind: 'quest', name: 'The missing bell', status: 'rumor', text: 'The bell is gone.', notes: 'The cook has it.' });
  assert.equal(cook.value, 3); assert.match(cook.art, /^<svg.*<\/svg>$/); assert.equal(cook.text, 'Cooks.'); assert.equal(cook.status, 'friendly');
  assert.equal(cove.status, undefined); assert.equal(note.text, 'Remember the bell.');
  assert.equal(notices.length, 2); assert.match(notices.join(' '), /haunted.*Test Cove is empty/);
});
test('secrets never end up in what players read', () => {
  for (const mark of ['GM notes:', '**GM notes:**', 'gm note: ', '  DM Notes:']) {
    const [e] = readKeep(`# Lore: Tides\nThe tide turns.\n\n${mark}\nSECRET`).list;
    assert.ok(!e.text.includes('SECRET') && e.notes.includes('SECRET'), mark);
  }
});
test('headings inside a text stay in it, and nothing to save is said so', () => {
  assert.match(readKeep('# Handout: Rules of the ship\n## Note: first\nNo fires.').list[0].text, /## Note: first/);
  assert.throws(() => readKeep('Just words'), /nothing here/);
});
test('it survives the trip through a link', async () => {
  const { list } = readKeep(TEXT); assert.deepEqual((await fromLink(await toLink({ keep: list }))).keep, list);
});
