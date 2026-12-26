// Every item a DM can hand out, for Award rewards: the campaign's own game, fifth edition's gear and magic
// items, the DM's homebrew, the treasure of the adventure, and the named gear in the GM books (only for
// someone who may open those: they are read from the library each time and are never part of the site).
// An item: { src, cat, name, text, cost, weight }, and with it one of
//   id    a piece of homebrew that exists already
//   brew  what it would be as homebrew. Such an item goes on the sheet with its description and numbers;
//         anything else is a line of ordinary gear with a quantity.
//   of    the kinds of weapon or armor it can be; its name then holds "{base}"
// The page itself is in rewards.js. Finding and sorting are kept free of page and database, for the tests.
import { tidy, CATEGORIES, RARITIES } from './brewmodel.js';

export const SOURCES = { home: 'Your homebrew', game: 'Your game', tale: 'Treasure in this adventure', book: 'Named gear in your GM books', gear: 'Fifth Edition gear', magic: 'Fifth Edition magic items' };
export const words = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g, '').split(/[^a-z0-9+]+/).filter(Boolean);
export const same = t => words(t).sort().join(' '); // "Crossbow, light" is "Light crossbow"

// "2 x Healing draught" and "3 Torches" as people type them.
export function readLine(l) {
  const m = /^(\d{1,4})\s*[x×]\s*(.+)$/i.exec(l.trim()); return m ? { name: m[2].trim(), qty: Math.max(1, +m[1]) } : { name: l.trim(), qty: 1 };
}

// What fits the words typed, best first. where: '' for everything, 'magic' for a source, 'magic|Ring' for a part of it.
export function find(list, text, where = '') {
  const [src, cat] = where.split('|'), ws = words(text), whole = ws.join(' ');
  const here = list.filter(x => (!src || x.src === src) && (!cat || x.cat === cat)); if (!ws.length) return here;
  const out = [];
  for (const [i, x] of here.entries()) {
    const n = x.key ||= words(x.name.replace('{base}', '')), name = n.join(' '), of = x.ofKey ||= (x.of || []).flatMap(words);
    let score = 0;
    for (const w of ws) {
      const s = n.includes(w) ? 4 : n.some(y => y.startsWith(w)) ? 3 : of.some(y => y.startsWith(w)) ? 3 : name.includes(w) ? 2 : words(x.cat).some(y => y.startsWith(w)) ? 1 : w.length > 3 && (x.low ||= (x.text || '').toLowerCase()).includes(w) ? 0.2 : -1;
      if (s < 0) { score = -1; break; } score += s;
    }
    if (score > 0) out.push([score + (name === whole ? 10 : name.startsWith(whole) ? 3 : 0), i, x]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]);
}
// The item meant by a name in full, for rewards that were written down as text.
export const named = (list, name) => { const k = same(name); return k ? list.find(x => !x.of && same(x.name) === k) : null; };

const CAT = { Weapon: 'Weapon', Staff: 'Weapon', Armor: 'Armor or shield', Shield: 'Armor or shield', Ring: 'Worn item', 'Wondrous item': 'Worn item', Wand: 'Relic', Rod: 'Relic' };
const USED_UP = ['Potion', 'Scroll', 'Ammunition']; // counted, so they are ordinary gear with a note
export function magicItem(m) {
  const it = { src: 'magic', cat: m.kind, name: m.name, text: m.text, cost: m.cost, weight: m.weight, rarity: m.rarity, attune: m.attune, ...(m.of ? { of: m.of } : {}), ...(m.as ? { as: m.as } : {}) };
  if (!USED_UP.includes(m.kind)) it.brew = { category: CAT[m.kind] || 'Gear', rarity: m.rarity, attune: m.attune, value: m.cost, weight: m.weight, ac: m.ac, save: m.save, bonus: m.bonus, text: m.text };
  return it;
}
// An item as it will be saved in the DM's homebrew. base: the kind of weapon or armor chosen for it;
// gear: the ordinary fifth edition list, for that weapon's dice.
export function asBrew(it, base, gear = []) {
  const d = { ...it.brew }, b = base || it.as, w = b && gear.find(g => same(g.name) === same(b));
  if (d.category === 'Weapon' && w?.weapon) Object.assign(d, { die: w.weapon.dice, dtype: w.weapon.type, ability: w.weapon.ability === 'best' ? 'STR/DEX' : w.weapon.ability, props: [...(w.weapon.props || []).filter(p => p !== 'Monk' && !/^Mastery/.test(p)), w.weapon.range].filter(Boolean).join(', '), weight: d.weight || w.weight });
  return tidy('item', d);
}
export const nameFor = (it, base) => it.of ? it.name.replace('{base}', base || it.cat) : it.name;

// Named gear in a page of a GM book: a heading, then its price in bold and what it does. A page counts only
// when it lists several, so that a price in passing isn't taken for an item.
export function bookItems(html, plain) {
  const out = [];
  for (const page of html.split(/(?=<section\b)/)) {
    const some = [...page.matchAll(/<h4>([^<]{3,60})<\/h4>\s*<p><b>([\d,]+ (?:Star|Crown|Sail|Shell)s?)<\/b>([\s\S]*?)<\/p>/g)]; if (some.length < 3) continue;
    const cat = plain(/<h2>([\s\S]*?)<\/h2>/.exec(page)?.[1] || '') || 'Gear';
    for (const m of some) { const text = plain(m[3]), name = plain(m[1]); out.push({ src: 'book', cat, name, cost: m[2], text, brew: { category: 'Gear', value: m[2], text } }); }
  }
  return out;
}
export const homeItem = r => ({ src: 'home', cat: kindOf(r), name: r.name, text: r.data.text, cost: r.data.value, rarity: r.data.rarity, id: r.id, pic: r.data.pic, data: r.data });

// The DM's items in order: by kind, and within a kind from the lowest rarity to the highest, then by name.
const SHELF = { Weapon: 'Weapons', 'Armor or shield': 'Armor and shields', 'Worn item': 'Worn items', Consumable: 'Consumables', Relic: 'Relics', Tool: 'Tools', Gear: 'Gear' };
const kindOf = r => CATEGORIES.includes(r.data.category) ? r.data.category : 'Gear', rankOf = r => Math.max(0, RARITIES.indexOf(r.data.rarity || ''));
export const inOrder = rows => [...rows].sort((a, b) => CATEGORIES.indexOf(kindOf(a)) - CATEGORIES.indexOf(kindOf(b)) || rankOf(a) - rankOf(b) || a.name.localeCompare(b.name));
// The same as shelves for a page: [{ kind, title, count, ranks: [{ rarity, rows }] }]
export function shelves(rows) {
  const out = [];
  for (const r of inOrder(rows)) {
    const kind = kindOf(r), rarity = RARITIES[rankOf(r)]; let s = out.at(-1); if (s?.kind !== kind) out.push(s = { kind, title: SHELF[kind], count: 0, ranks: [] });
    if (s.ranks.at(-1)?.rarity !== rarity) s.ranks.push({ rarity, rows: [] }); s.ranks.at(-1).rows.push(r); s.count++;
  }
  return out;
}

// ---------------------------------------------------------------- loading
const got = new Map(), file = path => { const u = new URL('../../characters/rules/' + path, import.meta.url).href; if (!got.has(u)) got.set(u, fetch(u).then(r => { if (!r.ok) throw new Error('The item list could not be loaded.'); return r.json(); }).catch(e => { got.delete(u); throw e; })); return got.get(u); };
export async function loadHome({ sb, q, camp }) { return inOrder(await q(sb.from('homebrew').select('id,name,data').eq('campaign_id', camp.id).eq('kind', 'item').order('name'))).map(homeItem); }
const plainText = h => new DOMParser().parseFromString(h, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
async function fromBooks({ sb, q }) {
  const docs = (await (await import('./library.js')).loadDocs()).filter(d => d.audience === 'gm').map(d => d.doc); if (!docs.length) return [];
  return (await q(sb.from('library_sections').select('html').in('doc', docs).like('html', '%s</b>%').like('html', '%<h4>%'))).flatMap(s => bookItems(s.html || '', plainText));
}
async function fromTale({ sb, q, camp }) {
  const rows = await q(sb.from('adventure_nodes').select('title,treasure:content->treasure').eq('campaign_id', camp.id).not('content->treasure', 'is', null).order('sort')), seen = new Set(), out = [];
  for (const n of rows) for (const t of Array.isArray(n.treasure) ? n.treasure : []) { const name = String(t.item || '').trim(); if (!name || /^\d+\s*(Crown|Sail|Shell|Star|gp|sp|cp)s?$/i.test(name) || seen.has(same(name))) continue; seen.add(same(name)); out.push({ src: 'tale', cat: n.title, name, cost: t.value || '' }); }
  return out;
}
// All of it: { list, gear (the ordinary fifth edition list), game (the name of the campaign's game), missing (parts that would not load) }
export async function loadItems(ctx) {
  const game = ctx.camp.settings?.game || '7ds', seas = game === '7ds', edition = seas || game === 'dnd5e-2014' ? 'dnd5e-2014' : 'dnd5e-2024', missing = [];
  const part = (name, p) => p.catch(e => { console.warn('items:', name, e); missing.push(name); return []; });
  let label = '7 Deadly Seas gear';
  const own = async () => {
    if (seas) return file('7ds/gear.json');
    const [{ rulesFor }, { listOf }] = await Promise.all([import('../../characters/js/kit.js'), import('../../characters/js/engine.js')]), R = await rulesFor(game); label = `${R.short || R.name} gear`; return listOf(R, 'gear') || [];
  };
  const [home, mine, tale, book, gear, magic] = await Promise.all([part(SOURCES.home, loadHome(ctx)), part('Your game’s gear', own()), part(SOURCES.tale, fromTale(ctx)), seas ? part(SOURCES.book, fromBooks(ctx)) : [], part(SOURCES.gear, file(edition + '/gear.json')), part(SOURCES.magic, file(edition + '/magic.json'))]);
  const row = src => g => ({ src, cat: g.cat || 'Gear', name: g.name, text: g.text?.replace(/\*\*/g, '') || (g.weapon ? `${g.weapon.dice || ''} ${g.weapon.type || ''}`.trim() : g.armor ? `AC ${g.armor.base ?? ''}`.trim() : ''), cost: g.cost, weight: g.weight });
  const have = new Set(mine.map(g => same(g.name)));
  return { list: [...home, ...mine.map(row('game')), ...tale, ...book, ...magic.filter(m => m.of || !have.has(same(m.name))).map(magicItem), ...gear.filter(g => !have.has(same(g.name))).map(row('gear'))], gear, game: label, missing, edition };
}
