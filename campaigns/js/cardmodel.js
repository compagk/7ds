// What the cards of the Cards page are made of: creatures and people out of the GM books, the people of an
// adventure, Godshards and their techniques, and a random find. Kept free of page and database, for the tests.
// A card: { group, key, name, line (one line under its name), data (fields as in brewmodel.js), from (where it
// comes from), id (its row, once it is a piece of the campaign's homebrew or bestiary), page (in the book) }
import { ABILITIES, REALMS } from './brewmodel.js';
import { same } from './itemlist.js';
import { names } from './named.js';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const plainText = h => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m).replace(/\s+/g, ' ').trim();
export const keyOf = name => same(name).replace(/\s+/g, '-');
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';

// ---------------------------------------------------------------- creatures and roles of the GM manual
// "Bite: ... Coil: ..." and "Cutlass. ... Boarding Crew. ...": one line for each thing it can do.
const NAME = "[A-Z][\\w’'-]*(?: (?:[A-Z][\\w’'-]*|of|the|and|a|to|in|slam|strike|shove|sweep|swipe|signal|jab|kick|bow|crossbow|club)){0,4}(?: \\([^)]{1,60}\\))?";
const deedLines = (t, mark) => t.split(new RegExp(`(?<=[.!?)]) (?=${NAME}${mark} )`)).map(x => x.trim()).filter(Boolean).join('\n');
const scoresOf = m => Object.fromEntries(ABILITIES.map((a, i) => [a, +m[i + 1]]));
const SIX = /STR DEX CON INT WIS CHA ((?:\d+ \([+\-−–]\d+\) ?){6})/;

function statEntry(code, name, note, text) {
  const person = code[0] === 'H', d = { kind: person ? 'npc' : 'monster' }, secret = [note];
  const num = (re, k) => { const m = re.exec(text); if (m) d[k] = m[1]; };
  num(/\bAC (\d+)/, 'ac'); num(/\bHP (\d+)/, 'hp'); num(/\bCR ([\d/]+)/, 'cr'); if (d.ac) d.ac = +d.ac; if (d.hp) d.hp = +d.hp;
  const six = SIX.exec(text); if (six) d.scores = scoresOf([0, ...[...six[1].matchAll(/(\d+) \(/g)].map(m => m[1])]);
  const cut = (from, to) => { const i = text.search(from); if (i < 0) return ''; const rest = text.slice(i).replace(from, ''), j = to ? rest.search(to) : -1; return (j < 0 ? rest : rest.slice(0, j)).trim(); };
  const head = (/((?:Tiny|Small|Medium|Large|Huge|Gargantuan)\b.*?) · (?:CR|environmental)/.exec(text)?.[1] || '').split(' · ');
  d.type = cap(head[0]); const place = person ? '' : head[1];
  if (person) {
    d.speed = cut(/ · Speed /, /STR DEX/).replace(/\.$/, '.'); const after = text.slice(six ? six.index + six[0].length : 0).replace(/\s*(2014 comparison|Use CR as an estimate)[\s\S]*$/, '').trim();
    const m = /^(?:Training · (.*?) )?Senses (.*?) · Languages ([A-Z][a-z]+(?:(?:,| and|;) [A-Z][a-z]+)*|—)\.? ([\s\S]*)$/.exec(after);
    d.extras = m ? [m[1], cap(m[2]) + '.', m[3] !== '—' && `Languages: ${m[3]}.`].filter(Boolean).join('. ').replace(/\.\./g, '.') : ''; d.body = deedLines(m ? m[4] : after, '\\.');
  } else {
    d.speed = (cut(/Land speed |Movement \/ breathing: land /, / STR DEX|(?=[A-Z][\w ]+: )/)).replace(/;? ?(air and water|air|water) breathing\.?$/, (m, a) => `; breathes ${a}`).replace(/^0 ft\., /, '');
    const sense = cut(/Senses: /, / · Languages/), talk = cut(/Languages: /, /— Action —|Action —/).replace(/^—\s*/, '');
    d.extras = [sense && cap(sense) + '.', talk && `Languages: ${talk.replace(/\.$/, '')}.`].filter(Boolean).join(' ');
    const wild = /In the wild · /; let deeds = cut(/(?:— )?Action — /, wild); if (!deeds) deeds = (/(?:breathing|feature:) ((?:[A-Z][\w ]+): .*?) In the wild/.exec(text)?.[1] || '').trim();
    d.body = deedLines(deeds, ':'); d.home = [place && cap(place) + '.', cut(wild, /Field sample|Reference:/)].filter(Boolean).join(' ');
    const sample = cut(/Field sample · /, /Reference:/); if (sample) secret.push('Field sample: ' + sample);
  }
  // A sentence about one adventure ("in DS01") is for the GM.
  for (const k of ['body', 'home']) if (/\bDS\d\d\b/.test(d[k] || '')) { d[k] = d[k].split('\n').map(l => l.split(/(?<=\.) /).filter(t => !/\bDS\d\d\b/.test(t) || (secret.push(t), false)).join(' ')).filter(Boolean).join('\n'); }
  d.secret = secret.filter(Boolean).join('\n'); for (const k of Object.keys(d)) if (d[k] === '' || d[k] == null) delete d[k];
  return { group: person ? 'npc' : 'creature', key: keyOf(name), name, data: d, line: [d.type, d.cr && 'CR ' + d.cr].filter(Boolean).join(' · '), from: 'GM manual', code };
}
// Every profile (N-01 natural, V-01 Veiled, H-01 people) in a section of the GM manual.
export function bookStats(html) {
  const out = [];
  for (const pg of String(html || '').split(/(?=<section\b)/)) {
    const page = +/data-page="(\d+)"/.exec(pg)?.[1] || null;
    for (const m of pg.matchAll(/<h4>([NVH]-\d+) [·—–-] ([^<]+)<\/h4>\s*(?:<p class="note"><i>([\s\S]*?)<\/i><\/p>)?((?:\s*<p>[\s\S]*?<\/p>)+)/g)) {
      const text = plainText(m[4]); if (!/\b(AC \d|environmental)/.test(text)) continue;
      out.push({ ...statEntry(m[1], plainText(m[2]), plainText(m[3]), text), page });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the adventure's own creatures and people
// A foe of a scene as a card. Advice on how to run it is for the GM.
export function foeCard(f) {
  const d = { kind: f.kind === 'npc' ? 'npc' : 'monster', ...(f.ac ? { ac: +f.ac } : {}), ...(f.hp ? { hp: +f.hp } : {}), ...(f.cr != null && f.cr !== '' ? { cr: String(f.cr) } : {}), ...(f.init ? { init: +f.init } : {}), ...(f.public_name ? { public_name: f.public_name } : {}), ...(f.abilities?.length ? { abilities: f.abilities } : {}) };
  const lines = String(f.text || '').split('\n').map(l => l.trim()).filter(Boolean), secret = [], body = [];
  for (const l of lines) {
    const six = /^Str (\d+)\D.*?Dex (\d+)\D.*?Con (\d+)\D.*?Int (\d+)\D.*?Wis (\d+)\D.*?Cha (\d+)/i.exec(l);
    if (six) d.scores = scoresOf(six);
    else if (!d.type && /^(Tiny|Small|Medium|Large|Huge|Gargantuan)\b/.test(l)) { const [, type, rest] = /^([^.]+)\.?\s*(.*)$/.exec(l); d.type = type; const s = /(?:Speed|Walk or swim) [^.]*ft\.(?:,? (?:swim|fly|climb) \d+ ft\.)*/.exec(rest); if (s) d.speed = s[0].replace(/^Speed /, ''); d.extras = rest.replace(s?.[0] || '', '').replace(/\s+/g, ' ').trim(); }
    else if (/^(How it acts|Behavior|Retreats?|Against (three|four|five|six)|Surrenders?|Tactics)\b/i.test(l)) secret.push(l);
    else body.push(l);
  }
  d.body = body.join('\n'); d.secret = secret.join('\n'); for (const k of Object.keys(d)) if (d[k] === '') delete d[k];
  const group = d.kind === 'npc' ? 'npc' : 'creature', page = +/p\.(\d+)/.exec(f.source || '')?.[1] || null;
  return { group, key: keyOf(f.name), name: f.name, data: d, line: [d.type || (group === 'npc' ? 'Person' : 'Creature'), d.cr && 'CR ' + d.cr].filter(Boolean).join(' · '), from: 'Adventure', page, doc: page ? 'adventure-book' : null };
}
// A person of the "NPCs, factions & places" page. The book writes them as where and when, how they speak with
// a line of theirs, how they look, and then what only the GM should know. A player's card gets the look and
// the spoken line; everything stays in the GM's notes.
export function personCard(r) {
  const parts = String(r.summary || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean), quote = /“([^”]+)”/.exec(parts[1] || '')?.[0] || '', known = parts.length > 2 && / · |“/.test(parts[1]);
  const [look, rest] = known ? (/^([^.]+\.)\s*([\s\S]*)$/.exec(parts[2]) || [0, '', '']).slice(1) : ['', ''], role = /^([^.;]+)/.exec(rest)?.[1] || '';
  const d = { kind: 'npc', ...(look || quote ? { tale: [look, quote].filter(Boolean).join(' ') } : {}), secret: r.summary || '' };
  return { group: 'npc', key: keyOf(r.name), name: r.name, data: d, line: cap(role) || 'Person', from: 'NPCs page', page: r.data?.page || null, doc: r.data?.source || null, codex: r.id };
}
// Cards of the same name become one: what comes first wins, later ones fill in what it lacks. A person met in
// a scene by part of their name gives that person their numbers.
export function mergeCards(...lists) {
  const by = new Map(), all = lists.flat().filter(Boolean);
  const put = (c, x) => { const gm = [c.data.secret, x.data.secret].filter(Boolean); c.data = { ...x.data, ...c.data, ...(gm.length ? { secret: [...new Set(gm)].join('\n\n') } : {}) }; if (x.data.scores && !c.data.scores) c.data.scores = x.data.scores; c.page ??= x.page; c.doc ??= x.doc; if (/^(Person|Creature)$/.test(c.line)) c.line = x.line; };
  for (const x of all) {
    // The same name as a person and as a creature is one card, the person's (a captain met in a fight).
    const k = (x.group === 'creature' && by.has('npc|' + x.key) ? 'npc' : x.group) + '|' + x.key, first = x.group === 'npc' && x.from === 'Adventure' && !by.has(k) ? [...by.values()].filter(c => c.group === 'npc' && c.name.startsWith(x.name + ' ')) : [];
    const c = by.get(k) || (first.length === 1 ? first[0] : null);
    if (!c) by.set(k, { ...x, data: { ...x.data } }); else if (c.id) { if (!c.page) Object.assign(c, { page: x.page, doc: x.doc }); } else put(c, x); // (a row of the campaign is as the GM left it)
    if (c && c.key !== x.key && !c.also?.includes(x.name)) (c.also ||= []).push(x.name);
  }
  return [...by.values()];
}

// ---------------------------------------------------------------- Godshards
const STAGE = { AWAKENING: 1, ATTUNEMENT: 2, EMBODIMENT: 3, ASCENDANCY: 4, TRANSCENDENCE: 5 };
export const isShard = title => /^(?!Godshards )(.+) \/ (.+)$/.exec(title || ''); // ("Godshards by name / A – E" is an index)
// One profile of the Godshard reference: { name, domain, code, hold, secret, techs: [{ name, rank, tier, cost, action, range, text }] }
export function godshard(title, html) {
  const [, name, domain] = isShard(title) || [0, title, ''], out = { name, domain, code: /\bGS-[A-Z]+-\d+/.exec(html)?.[0] || '', hold: plainText(/<p class="label">([^<]*)/.exec(html)?.[1]).replace(/^DOMAIN /i, '').toLowerCase(), secret: '', techs: [] };
  const notes = []; let rank = 1, tech = null;
  for (const m of String(html || '').matchAll(/<(h4|p)([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const [, tag, attr, inner] = m, stage = [...inner.matchAll(/\b(?:I{1,3}|IV|V) \/ (AWAKENING|ATTUNEMENT|EMBODIMENT|ASCENDANCY|TRANSCENDENCE)[^<]*/g)].at(-1);
    if (tag === 'h4') { const t = plainText(inner), k = /\((Major|Ultimate)\)$/.exec(t); tech = { name: t.replace(/ \((Major|Ultimate)\)$/, ''), rank, tier: k?.[1] || 'Ordinary', cost: 0, action: '', range: '', text: '', fresh: true }; continue; }
    if (/class="label"/.test(attr) || /^\s*(GS-[A-Z]+-\d+ •|DOMAIN (OPEN|HELD|RESERVED)\s*$)/.test(plainText(inner)) || plainText(inner) === domain) { /* the head of the profile's second page */ }
    else if (/class="note"/.test(attr)) { const t = plainText(inner); if (!/^DR (is|=)|^Use an Ultimate once/.test(t)) notes.push(t); }
    else if (tech) {
      const top = tech.fresh && /^\s*<b>([^<]*)<\/b>([\s\S]*)$/.exec(inner), body = plainText((top ? top[2] : inner).replace(/<b>\s*(?:I{1,3}|IV|V) \/ [^<]*<\/b>/g, ''));
      if (tech.fresh && !top) { notes.push(`${tech.name}: ${body}`); tech.fresh = false; tech.rule = true; }
      else if (tech.rule) notes.push(body);
      else if (tech.fresh) {
        const bits = plainText(top[1]).split(top[1].includes('·') ? /\s*·\s*/ : /,\s+/), c = bits.shift();
        if (/ultimate|once per long rest/i.test(c)) tech.tier = 'Ultimate'; tech.cost = tech.tier === 'Ultimate' ? 0 : +/(\d+) DR/.exec(c)?.[1] || 0; if (tech.tier === 'Ultimate' && !/^ultimate$/i.test(c)) bits.push(c);
        tech.action = cap(bits.shift() || ''); tech.range = bits.join(', '); tech.text = body; delete tech.fresh; out.techs.push(tech);
      } else if (body) tech.text += '\n' + body;
    }
    if (stage) rank = STAGE[stage[1]];
  }
  out.secret = notes.join('\n'); return out;
}
// The Godshard as the player may read it: the techniques that come with the bond, and what the GM writes.
export const relicCard = (g, text = '') => ({ domain: g.domain, text, techs: g.techs.filter(t => t.rank === 1).map(t => ({ name: t.name, rank: 1, cost: t.cost, kind: t.tier, action: [t.action, t.range].filter(Boolean).join(', '), text: t.text })) });

// ---------------------------------------------------------------- creatures in order
const feet = (t, how) => +(new RegExp(`\\b${how} (\\d+)`, 'i').exec(t)?.[1] || 0);
// Whether a creature belongs to the sea or the land: as its GM says (data.realm), else by how it moves and
// breathes, else by the places it lives in. A bird of the open sea counts as sea. People met in a fight and
// creatures nothing is known about are neither.
export function realmOf(d) {
  if (REALMS.some(([k]) => k === d.realm)) return d.realm;
  const move = [d.speed, d.extras].filter(Boolean).join('; '), first = String(d.home || '').split('.')[0], both = /\b(?:walk|land) or swim\b/i.test(move);
  const swim = feet(move, 'swim'), walk = +(/^(?:walk |land )?(\d+)/i.exec(d.speed || '')?.[1] || 0), marsh = /^marsh/i.test(first);
  if (/\bhumanoid\b/i.test(d.type || '')) return 'other';
  if (/breathes water\b/i.test(move) || (swim && !walk && !both) || ((both || swim > walk) && !marsh)) return 'sea';
  if (/\b(?:open sea|deep sea|calm sea|reefs?)\b/i.test(first) || /^(?:wreck|ship)/i.test(first)) return 'sea';
  return d.type || d.home ? 'land' : 'other';
}
const crOf = v => { const m = /^\s*(\d+)(?:\s*\/\s*(\d+))?/.exec(v ?? ''); return m ? m[1] / (m[2] || 1) : Infinity; };
// Cards by challenge rating, low to high, and by name in each: [{ cr, label, cards }]
export function byRating(cards) {
  return [...new Set(cards.map(c => crOf(c.data.cr)))].sort((a, b) => a - b).map(n => {
    const list = cards.filter(c => crOf(c.data.cr) === n).sort((a, b) => a.name.localeCompare(b.name)), cr = n === Infinity ? '' : String(list[0].data.cr).trim();
    return { cr, label: cr ? 'CR ' + cr : 'No challenge rating', cards: list };
  });
}
// [{ realm, label, cards, ranks }]: sea first, then land.
export const byRealm = cards => REALMS.map(([realm, label]) => { const here = cards.filter(c => realmOf(c.data) === realm); return { realm, label, cards: here, ranks: byRating(here) }; }).filter(s => s.cards.length);

// ---------------------------------------------------------------- which cards belong to a scene
// The card of something the DM put into a scene (content.cards: { group, name, id }). The id counts in the campaign
// it was made in; after an upload somewhere else the name does.
export const inScene = (cards, x) => (x.id && cards.find(c => c.id === x.id)) || cards.find(c => c.group === x.group && (c.key === keyOf(x.name) || c.also?.some(a => keyOf(a) === keyOf(x.name)))) || null;
// Its foes, its treasure, what the DM put there, and everyone and everything its text calls by their full name.
// all: the cards that count only when the DM put them there.
export function sceneCards(content, cards, all = cards) {
  const c = content || {}, out = [], add = x => { if (x && !out.includes(x)) out.push(x); };
  const find = (n, groups) => { const k = keyOf(n); return cards.find(x => groups.includes(x.group) && (x.key === k || x.also?.some(a => keyOf(a) === k))); };
  for (const e of c.encounters || []) for (const f of e.foes || []) add(find(f.name, ['npc', 'creature']));
  for (const n of c.npcs || []) add(find(n.name, ['npc', 'creature']));
  for (const x of c.cards || []) add(inScene(all, x));
  const missing = []; for (const t of c.treasure || []) { if (/^[\d,]+\s*(Crown|Sail|Shell|Star|gp|sp|cp)s?$/i.test(t.item || '')) continue; const x = find(t.item, ['item']); if (x) add(x); else if (t.item) missing.push({ group: 'item', key: keyOf(t.item), name: t.item, line: t.value || 'Treasure', gear: true, qty: t.qty || 1, data: { text: '', value: t.value || '' }, from: 'Adventure' }); }
  const text = [c.html && plainText(c.html), c.summary, c.objectives, c.prep, c.dialogue, c.secrets, c.improv, ...(c.readaloud || []), ...(c.checks || []).map(x => x.text), ...(c.decisions || []).map(x => `${x.option} ${x.outcome}`), ...(c.notes || []).map(x => `${x.title || ''}. ${x.text || ''}`), ...(c.run?.steps || []).map(s => `${s.title}. ${s.do || ''}`), ...(c.encounters || []).map(e => e.text)].filter(Boolean).join('\n').replace(/[’]/g, "'");
  for (const x of cards) if (!x.common && names(text, x.name.replace(/[’]/g, "'"))) add(x);
  return [...out, ...missing];
}

// ---------------------------------------------------------------- a random find
export const SIZES = { pocket: ['A pocketful', 1], chest: ['A chest', 2], hoard: ['A hoard', 4] };
const ODDS = [[4, [50, 40, 9, 1, 0]], [10, [25, 45, 25, 5, 0]], [16, [5, 25, 45, 20, 5]], [20, [0, 10, 35, 35, 20]]], RANK = ['Common', 'Uncommon', 'Rare', 'Very rare', 'Legendary'];
const roll = (rnd, n, d) => { let t = 0; for (let i = 0; i < n; i++) t += 1 + Math.floor(rnd() * d); return t; };
export const oddsFor = level => (ODDS.find(([l]) => level <= l) || ODDS.at(-1))[1];
// One item out of the pool: first its rarity by the party's level, then any item of that rarity.
// When there is none of that rarity, the nearest lower one is used, then the nearest higher.
export function oneFind(pool, level, rnd = Math.random) {
  const by = RANK.map(r => pool.filter(x => (x.rarity || '') === r || (r === 'Legendary' && x.rarity === 'Unique'))); let n = rnd() * 100, i = 0;
  for (const w of oddsFor(level)) { if (n < w) break; n -= w; i++; } i = Math.min(i, 4);
  const best = [...Array(i + 1).keys()].reverse().concat([...Array(4 - i).keys()].map(k => i + 1 + k)).find(k => by[k].length);
  return best == null ? null : by[best][Math.floor(rnd() * by[best].length)];
}
// Seven times in ten it is one of the GM's own items (src 'home'), when there are any.
export function pickFind(pool, level, rnd = Math.random) {
  const own = pool.filter(x => x.src === 'home'), rest = pool.filter(x => x.src !== 'home');
  return oneFind(own.length && (!rest.length || rnd() < .7) ? own : rest, level, rnd);
}
// { crowns, items }: no item twice.
export function findLoot({ pool, level = 3, size = 'chest', rnd = Math.random }) {
  const band = level <= 4 ? 1 : level <= 10 ? 3 : level <= 16 ? 8 : 20, items = [], left = [...pool];
  for (let i = 0; i < SIZES[size][1]; i++) { const x = pickFind(left, level, rnd); if (!x) break; items.push(x); left.splice(left.indexOf(x), 1); }
  return { crowns: band * (size === 'pocket' ? roll(rnd, 2, 10) : size === 'chest' ? 20 + roll(rnd, 4, 10) : 50 + roll(rnd, 10, 10)), items };
}
