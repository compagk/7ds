/* The sums behind the action sheet (action.js): tokens, injury levels, how far a die is from blowing up. Knows nothing of
   the page, so the tests can use it. */
export const LEVELS = ['Superficial', 'Severe', 'Adrenalized', 'Out of action'];
export const injury = ch => LEVELS.reduce((n, l, i) => ch.conditions.includes(l) ? i + 1 : n, 0);
export const tokens = ch => Math.max(0, +ch.tracks.turbo || 0);
export const addTokens = (ch, n) => { ch.tracks.turbo = Math.max(0, Math.min(99, tokens(ch) + n)); };
export const price = ch => injury(ch) === 2 ? 2 : 1; // what +1 costs: double with a severe injury
export function setInjury(ch, n) {
  const was = injury(ch), now = Math.max(0, Math.min(4, n)); ch.conditions = ch.conditions.filter(c => !LEVELS.includes(c)); if (now) ch.conditions.push(LEVELS[now - 1]);
  if (now === 3 && was < 3) addTokens(ch, 10); return now;
}
/* The die on the table: how many points until it blows up. A d20, or a die that was not rolled, does not. */
export const missing = t => t && !t.half && t.sides < 20 ? t.sides - t.face : null;
export const verdict = (t, dc, hurt = 0) => !dc ? null : t.total >= dc ? { ok: true } : { ok: false, by: dc - t.total, hurt: !!t.tough && (hurt === 3 || dc - t.total >= 5) };
export const movesOf = ch => Array.isArray(ch.moves) ? ch.moves : ['a1', 'a2', 'a3'].flatMap((k, i) => ch.picks['moves/' + k]?.[0] ? [{ id: 'm' + i, name: ch.picks['moves/' + k][0], text: '' }] : []);
/* The GM's view of a character shows its fields, so the abilities are written there too. */
export const setMoves = (ch, list) => { ch.moves = list; ch.fields.abilities = list.filter(m => m.name).map(m => m.name + (m.text ? `: ${m.text}` : '')).join('\n'); };
export const COST = { own: 2, group: 10, all: 18 };
