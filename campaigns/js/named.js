// Whether a text calls something by its name. Used by ways.js and the cards of a scene.
const letter = c => !!c && /[\p{L}\p{N}]/u.test(c);
// A name counts only as whole words and with its capitals, so "Puddle" is not found in "a puddle".
export function names(text, name) {
  const n = String(name || '').replace(/^(?:\d+\.\d+|DS\d+)\s+/, '').trim();
  if (n.length < 3) return false;
  for (let i = text.indexOf(n); i >= 0; i = text.indexOf(n, i + 1)) if (!letter(text[i - 1]) && !letter(text[i + n.length])) return true;
  return false;
}
