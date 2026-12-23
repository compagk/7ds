// Finds mentions of book pages ("page 12", "Handbook pages 82–87 and 95", "PH55", "A 245") and of
// numbered material ("T03B", "MAP-DS-04", "Kit 7") in plain text. No page access here: refs.js turns
// what this finds into links.
export const PH = 'player-handbook', AB = 'adventure-book', GM = 'gm-manual', GC = 'godshard-reference';

const NAMES = [
  [PH, "Player(?:['’]?s)? Handbook|Handbook|PHB?"], [AB, 'Adventure Book'],
  [GM, "GM Reference Manual|GM(?:['’]s)? Manual|GM"], [GC, 'Godshard Codex|Godshard Reference|Codex']
];
const ANY = NAMES.map(([, r]) => r).join('|');
const book = t => NAMES.find(([, r]) => new RegExp(`^(?:${r})$`, 'i').test(t))?.[0];
// One page or a range, and not the start of "30-foot", "12.5" or "1,000".
const NUM = '(\\d{1,3})(?:\\s?[–-]\\s?\\d{1,3})?(?![A-Za-z\\d])(?!\\s?[–-]\\s?\\d)(?!-[A-Za-z])(?![.,]\\d)';
const PAGE = new RegExp(`(?:\\b(${ANY})[\\s,.·:(]{1,3})?\\b(?:pages?|pp?\\.)\\s*${NUM}`, 'gi');
// (Not written as a lookbehind: older iPhones can't read those.)
const dashed = (text, i) => text[i - 1] === '-';
const SHORT = new RegExp(`\\b(PHB?|GM)\\s?${NUM}`, 'g');
const LETTER = new RegExp(`\\b([AC])\\s${NUM}`, 'g');
const LABEL = new RegExp(`\\b(?:GM map|Reveal map|Portrait|Adventure / ref)\\s${NUM}`, 'g');
const CELL = new RegExp(`^\\s*(?:Scene|Sheet|Map|Deck|Timing|Port|Jobs|Rulings|Crew|Divide|Contract)\\s${NUM}\\s*$`);
const AFTER = new RegExp(`^\\s*(?:,|of|in|from)\\s+(?:the\\s+)?(${ANY})\\b(?!\\s*(?:pages?|pp?\\.)?\\s*\\d)`, 'i');
// More numbers after a page: "and 95", ", 43–46". What follows must not be a thing being counted.
const MORE = new RegExp(`^(\\s*(?:, and|,|and|or|&)\\s*)${NUM}(?=\\s*(?:$|[.;:)•·|]|,|(?:and|or|for|when|if|before|with|in|to|on|as)\\b))`);

// opts.doc: the book meant by a page with no name. opts.letters: also "A 245" and "C 148", as the
// books write them. opts.cell: the text is a whole table cell. opts.tail: the text follows a link to
// this book, so it may go on with more page numbers.
export function pageRefs(text, { doc = null, letters = false, cell = false, tail = null } = {}) {
  const out = [], add = (i, j, d, page) => { if (d && page > 0 && !out.some(r => i < r.j && j > r.i)) out.push({ i, j, doc: d, page: +page }); };
  for (const m of text.matchAll(PAGE)) {
    const end = m.index + m[0].length, after = AFTER.exec(text.slice(end));
    add(m.index, end, m[1] ? book(m[1]) : after ? book(after[1]) : doc, m[2]);
  }
  for (const m of text.matchAll(SHORT)) if ((m[1] !== 'GM' || letters) && !dashed(text, m.index)) add(m.index, m.index + m[0].length, book(m[1]), m[2]);
  if (letters) for (const m of text.matchAll(LETTER)) {
    if (dashed(text, m.index)) continue;
    const before = text.slice(0, m.index).trimEnd(), rest = text.slice(m.index + m[0].length);
    // "A 5 or 6 restores it" starts a sentence; "see A 5" does not.
    if (m[1] === 'A' && (before ? !/[\wà-ÿ,;(·•—–/&]$/.test(before) : !/^\s*(?:$|[•·)]|A \d)/.test(rest))) continue;
    if (/^\s*(?:or (?:higher|lower|more|less)|feet|ft|Crowns?|HP)\b/.test(rest)) continue;
    add(m.index, m.index + m[0].length, m[1] === 'A' ? AB : GC, m[2]);
  }
  if (letters && doc === AB) {
    for (const m of text.matchAll(LABEL)) add(m.index, m.index + m[0].length, AB, m[1]);
    const c = cell && CELL.exec(text); if (c) add(text.search(/\S/), text.trimEnd().length, AB, c[1]);
  }
  const go = (from, d) => { for (let m; (m = MORE.exec(text.slice(from))); from += m[0].length) add(from + m[1].length, from + m[0].length, d, m[2]); };
  if (tail) go(0, tail);
  for (const r of [...out]) go(r.j, r.doc);
  return out.sort((a, b) => a.i - b.i);
}

const CODE = /\b(?:MAP-DS-(?:\d\d|DIVIDE)(?:-[PG])?|PH-0\d\d|DS\d\d|[TS]\d\d[A-F]?|H-\d\d|R\d\d|Kit \d{1,2})(?![\w-])/g;
export const codeRefs = text => [...text.matchAll(CODE)].filter(m => !dashed(text, m.index)).map(m => ({ i: m.index, j: m.index + m[0].length, code: m[0] }));
export const titleRefs = (text, titles) => {
  const out = [];
  for (const t of titles) for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + t.length))
    if (!/[\wà-ÿ]/.test((text[i - 1] || '') + (text[i + t.length] || '')) && !out.some(r => i < r.j && i + t.length > r.i)) out.push({ i, j: i + t.length, title: t });
  return out;
};
// The book a link's surrounding words name, when the installed text has it wrong: "see Adventure
// Book" before it, or "of the Player Handbook" after it.
export function namedAround(before, after) {
  const b = new RegExp(`\\b(${ANY})[\\s,]*$`, 'i').exec(before), a = AFTER.exec(after);
  return book((b || a)?.[1] || '') || null;
}
