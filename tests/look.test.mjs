// The campaign colors: whatever a DM picks, every word on the page can still be read.
//   node --test look.test.mjs        (needs nothing else)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.window = globalThis;
globalThis.location = { pathname: '/campaigns/', search: '', hash: '' };
globalThis.localStorage = { getItem: () => null };
globalThis.document = { documentElement: { dataset: {} }, head: { append() {} }, createElement: () => ({}), querySelector: () => null };
(0, eval)(fs.readFileSync(new URL('../campaigns/js/look.js', import.meta.url), 'utf8'));
const { READY, HOUSE, clean, values, contrast } = window.Looks;

const at = (x, i) => x === 'var(--ink)' ? null : /^light-dark\((.*),(.*)\)$/.exec(x)?.[i + 1] || x; // 0 = light, 1 = dark
const PAIRS = [['ink', 'paper', 7], ['ink', 'bg', 7], ['ink', 'paper2', 7], ['ink', 'field', 7], ['ink', 'aloud', 4.5], ['ink', 'note', 4.5], ['ink', 'brassbg', 4.5], ['mute', 'paper', 4.5], ['mute', 'paper2', 4.5],
  ['brass', 'paper', 4.5], ['link', 'paper2', 4.5], ['head', 'paper', 4.5], ['title', 'paper', 4.5], ['onbar', 'bar', 4.5], ['camp', 'bar', 4.5], ['gmtag', 'bar', 4.5], ['onsea', 'sea', 4.5], ['ongold', 'gold', 4.5], ['onbarhi', 'barhi', 4.5]];
function check(theme) {
  const v = values(theme);
  for (const i of [0, 1]) for (const [word, on, want] of PAIRS) {
    const c = contrast(at(v[word], i) || at(v.ink, i), at(v[on], i));
    assert.ok(c >= want, `${JSON.stringify(theme)} ${i ? 'dark' : 'light'}: ${word} on ${on} is ${c.toFixed(2)}`);
  }
}

test('the ready-made looks can be read', () => READY.filter(t => t.id !== 'seas').forEach(check));
test('the site\'s own look can be read', () => check(HOUSE));
test('any four colors can be read', () => {
  let n = 7; const any = () => '#' + ((n = (n * 48271) % 2147483647) % 0x1000000).toString(16).padStart(6, '0');
  for (let i = 0; i < 400; i++) check({ id: 'custom', bar: any(), button: any(), trim: any(), page: any() });
  for (const c of ['#000000', '#ffffff', '#808080', '#ff0000', '#ffff00', '#0000ff']) check({ id: 'custom', bar: c, button: c, trim: c, page: c });
});
test('only real colors get through', () => {
  const good = { id: 'custom', bar: '#112233', button: '#112233', trim: '#112233', page: '#112233', mode: 'dark' };
  assert.deepEqual(clean(good), good);
  for (const bad of [null, undefined, 'x', {}, { id: 'nope' }, { id: 'seas' }, { ...good, bar: 'red;}body{display:none' }, { ...good, page: undefined }]) assert.equal(clean(bad), null);
  assert.equal(clean({ ...good, mode: '}' }).mode, '');
});
