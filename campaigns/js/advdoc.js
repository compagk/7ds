// Turns the text of a written adventure into an adventure file's parts (advmodel.js): headings become
// chapters, places and scenes, and what a scene says becomes read-aloud text, checks, fights, people and
// rewards. It works from headings and the usual wording, in the browser, with no outside service, and the
// GM checks the result before anything is added. No page or database here, so node alone can test it.
import { sortDocument, linesOf } from './brewsort.js';
import { FORMAT } from './advmodel.js';

// Lines come in as brewsort's { t, h, soft }, plus quote (a boxed or quoted passage) and pic (a file name).
export function linesOfText(text) {
  const out = []; let block = [], quoted = false;
  const flush = () => { if (block.length) out.push(...linesOf(block.join('\n')).map(l => quoted && l.t && !l.h ? { ...l, soft: false, quote: true } : l)); block = []; };
  for (const l of String(text).replace(/\r\n?/g, '\n').split('\n')) { const q = /^\s*>/.test(l); if (q !== quoted) { flush(); quoted = q; } block.push(l); }
  flush(); return out;
}

// What a heading inside a scene, or a "Label:" at the start of a line, says about the text under it.
const FIELDS = [
  ['readaloud', /^(read[- ]?aloud( text)?|read (this |on arrival|to the (players|party|table)).*|boxed text)$/i],
  ['objectives', /^(objectives?|goals?|aims?|purpose)$/i],
  ['prep', /^(prep|preparation|before (you|the) (begin|start|play|session|scene).*|set ?up|you need|materials)$/i],
  ['summary', /^(summary|overview|synopsis|at a glance)$/i],
  ['dialogue', /^((important |key |sample )?(dialogue|lines|quotes)|what (he|she|they) says?)$/i],
  ['checks', /^((skill |ability )?(checks?|tests?|challenges?)|skills)$/i],
  ['npcs', /^((important |key |notable )?(npcs?|people|characters|cast)( here| present)?|who is here)$/i],
  ['decisions', /^((possible |player )?(decisions?|choices|options|outcomes)|what (might|will|could|can) the (players|party|characters|crew) do\??)$/i],
  ['treasure', /^(treasures?|rewards?|loot|treasures? (and|&|or) rewards?)$/i],
  ['secrets', /^((gm|dm|game master|dungeon master)('?s)? (notes?|only|secrets?|background|info(rmation)?)|secrets?( (and|&) background)?|hidden truth|what is really going on)$/i],
  ['improv', /^(if (the )?(players|party|characters|crew|they) .*(unexpected|off track|else|stuck).*|contingenc(y|ies)|troubleshooting|if things go wrong|the unexpected)$/i],
  ['rules', /^(rules?( that come up| used| notes?)?|mechanics)$/i],
  ['steps', /^((guided )?steps|run(ning)? (this|the) scene|how to run (it|this)( scene)?|scene steps|step by step)$/i],
  ['maps', /^(maps?|pictures?|handouts?|images?)$/i],
];
const TELL = /^(encounter|combat|fight|battle)\b(?:\s*\d+[a-z]?)?\s*[:.–—-]?\s*(.*)$/i;
const field = t => { const x = t.replace(/[:.]$/, '').trim(), f = FIELDS.find(([, re]) => re.test(x)); if (f) return { k: f[0] }; const m = TELL.exec(x); return m ? { k: 'encounter', name: m[2].trim() } : null; };
// Headings that are part of a scene's text, not a scene of their own.
const INNER = /^(developments?|tactics|features?( of the (area|room))?|description|appearance|adjust(ing|ments?).*|scaling.*|exits?|sensory.*|sights.*|atmosphere|history|aftermath|conclusion|consequences|hazards?|traps?|terrain|lighting|notes?|creatures?|enem(y|ies)|monsters?|traits?|actions?|bonus actions?|reactions?|legendary actions?|special abilities|equipment|personality|time|duration|clues?|lore|hooks?)[:.]?$/i;
// Parts of the document that list things for the whole campaign.
const LISTS = [
  ['quest', /^((side |personal |main )?quests?|(adventure |plot )?hooks|jobs|missions)( (and|&) .*)?$/i],
  ['npc', /^(the )?((important |key |notable |major |minor )?(npcs?|non-?player characters?|people|characters|cast|dramatis personae)|villains?|allies|townsfolk)( (and|&) .*|( of .*))?$/i],
  ['faction', /^(the )?(factions?|organi[sz]ations?|guilds?|groups?)( (and|&) .*)?$/i],
  ['location', /^(the )?((key |important |notable )?(locations?|places?|islands?|ports?|settlements?)|gazetteer)( (and|&) .*)?$/i],
  ['event', /^(the )?(world |key )?(events?|timeline)( (and|&) .*)?$/i],
  ['lore', /^(the )?(lore|world ?building|history|legends|secrets (and|&) lore)$/i],
  ['stats', /^(appendix\b.*?[:.–—-]\s*)?(the )?(new |homebrew |custom |magic(al)? |special )*(creatures?|monsters?|bestiary|enemies|foes|adversaries|(creature |npc |monster )?stat(istics?| ?blocks?)|items?|equipment|treasures?|relics?|artifacts?|unbound.*|godshards?.*|abilities|techniques)( (and|&) .*)?$/i],
];
const listOf = t => { const x = t.replace(/^(appendix|part|section|chapter)\s+[\w]+\s*[:.–—-]\s*/i, '').replace(/[:.]$/, '').trim(); return LISTS.find(([, re]) => re.test(x))?.[0] || null; };
const slug = t => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
const LEVELWORD = [[/^(chapter|act|part|book|episode)\s+([ivxlc]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i, 1], [/^(location|area|place)\s*(\d+|:)/i, 2], [/^scene\s*(\d+|:)/i, 3]];

// → an adventure file (not checked yet), and what could not be made sense of.
export function readAdventure(lines, { name = 'Adventure', files = [] } = {}) {
  let L = lines.map(l => ({ ...l, t: (l.t || '').trim() })); const notes = [];
  // A document without real headings: its bold lines, or lines like "Chapter 2: …", are the headings.
  if (!L.some(l => l.h)) {
    const worded = L.some(l => l.t.length < 90 && LEVELWORD.some(([re]) => re.test(l.t)));
    L = L.map(l => { if (!l.t || l.t.length > 90 || l.quote) return l; const w = LEVELWORD.find(([re]) => re.test(l.t)); return w ? { ...l, h: w[1] + 1 } : l.soft && !/^[^:]{2,30}:\s*\S/.test(l.t) ? { ...l, h: worded ? 6 : 2 } : l; });
  }
  L = L.filter(l => l.t || !l.h);
  // The title: a single biggest heading above everything else.
  const heads = L.filter(l => l.h), min = Math.min(...heads.map(l => l.h)), first = heads[0]; let title = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Adventure';
  let titled = false; if (first && first.h === min && heads.length > 1 && heads.filter(l => l.h === min).length === 1 && !field(first.t) && !listOf(first.t) && !LEVELWORD.some(([re]) => re.test(first.t))) { title = first.t; titled = true; }

  if (!heads.length && L.length) notes.push('No headings were found, so everything is in one scene. Give each scene a heading of its own to split it.');
  // ---- the tree of headings
  const root = { title, level: titled ? min : 0, kids: [], lines: [], root: true }, open = [root]; let skip = titled;
  const scenes = L.some(l => l.h && /^scene\b/i.test(l.t)), sceneLevel = scenes ? Math.min(...L.filter(l => l.h && /^scene\b/i.test(l.t)).map(l => l.h)) : 99;
  for (let i = 0; i < L.length; i++) {
    const l = L[i], top = () => open[open.length - 1];
    if (!l.h) { top().lines.push(l); continue; }
    if (skip && l === first) { skip = false; continue; }
    const f = field(l.t), inList = open.find(n => n.list && l.h > n.level), kind = !inList && listOf(l.t);
    if (inList) { inList.lines.push(l); open.length = open.indexOf(inList) + 1; continue; }
    const up = open.filter(n => n.level < l.h), par = up[up.length - 1] || root;
    // A list for the whole campaign stands beside chapters; the same words inside a scene are about that scene.
    const leaf = !par.root && !par.kids.length && !/^(chapter|act|part|book)\b/i.test(par.title);
    if (kind && !(leaf && (f || INNER.test(l.t) || kind === 'stats'))) { open.length = open.indexOf(par) + 1; const n = { title: l.t, level: l.h, kids: [], lines: [], list: kind }; par.kids.push(n); open.push(n); continue; }
    const fight = f?.k === 'encounter' && !(f.name && par.kids.some(k => !k.list)); // (beside other scenes an encounter is one of them)
    if ((f && f.k !== 'encounter') || (fight && !par.root) || INNER.test(l.t) || l.h > sceneLevel || (open.length > 3 && par === open[3])) { if (top().root && !f) { /* words before the first chapter */ } top().lines.push({ ...l, f, inner: true }); continue; }
    open.length = open.indexOf(par) + 1; const n = { title: l.t, level: l.h, kids: [], lines: [] }; par.kids.push(n); open.push(n);
  }

  // ---- lists for the whole campaign
  const codex = [], stats = [], seen = new Set(), add = (kind, name, text) => { name = name.replace(/[:.]$/, '').trim().slice(0, 160); const k = kind + '|' + name.toLowerCase(); if (!name || seen.has(k)) return; seen.add(k); codex.push({ kind, name, summary: text.trim().slice(0, 8000), status: kind === 'quest' ? 'active' : '', sort: codex.length }); };
  const readList = n => {
    if (n.list === 'stats' || n.list === 'npc') stats.push(...sortDocument([{ t: n.title.replace(/^appendix.*?[:.–—-]\s*/i, ''), h: n.level }, ...n.lines]));
    if (n.list === 'stats') return;
    const subs = n.lines.some(l => l.h), lvl = subs ? Math.min(...n.lines.filter(l => l.h).map(l => l.h)) : 0, strong = !subs && n.lines.some(l => l.soft); let cur = null; const out = [];
    for (const l of n.lines) {
      const m = !subs && !strong && /^[•\s]*([A-Z0-9“"'][^:.]{1,70}?)\s*(?::|\s[–—-])\s+(.+)$/.exec(l.t);
      if ((subs && l.h === lvl) || (strong && l.soft)) out.push(cur = { name: l.t.replace(/[:.]$/, ''), text: [] });
      else if (m) out.push(cur = { name: m[1], text: [m[2]] }); else if (cur) cur.text.push(l.t); else if (l.t) out.push(cur = { name: n.list === 'lore' ? n.title : '', text: [l.t] });
    }
    for (const x of out) if (x.name) add(n.list, x.name, x.text.join('\n').replace(/\n{3,}/g, '\n\n'));
  };

  // ---- scenes
  const parts = [], pics = [], used = new Set(), keyOf = (up, t) => { let k = (up ? up + '/' : '') + slug(t), i = 2; const b = k; while (used.has(k)) k = `${b}-${i++}`; used.add(k); return k; };
  const has = n => n.lines.some(l => l.quote || l.pic || l.f || /\bDC\s*\d/.test(l.t) || /^read[- ]?aloud\s*:/i.test(l.t));
  const visit = (n, up, depth) => {
    if (n.list) return readList(n);
    const kids = n.kids.filter(k => !k.list), key = keyOf(up, n.title);
    if (!kids.length && !n.root) { parts.push({ key, parent: up, kind: 'scene', title: n.title, content: sceneOf(n) }); n.kids.forEach(readList); return; }
    const words = plainText(n.lines), own = has(n), content = own || n.root && !kids.length && words ? {} : words.length > 1500 ? { summary: words.slice(0, words.lastIndexOf('\n', 1200) > 200 ? words.lastIndexOf('\n', 1200) : 1200), body: words } : words ? { summary: words } : {};
    parts.push({ key, parent: up, kind: n.root ? 'adventure' : depth === 1 ? 'chapter' : 'location', title: n.title, content });
    if (own || (n.root && !kids.length && words)) parts.push({ key: keyOf(key, 'opening'), parent: key, kind: 'scene', title: n.root ? 'Opening' : n.title, content: sceneOf({ ...n, title: n.title }) });
    n.kids.forEach(k => visit(k, key, depth + 1));
  };
  const plainText = ls => ls.filter(l => !l.pic).map(l => l.h ? `**${l.t}**` : l.t).join('\n').replace(/\n{3,}/g, '\n\n').trim();

  function sceneOf(n) {
    const c = { readaloud: [], checks: [], npcs: [], decisions: [], treasure: [], maps: [], encounters: [] }, text = [], buf = {}; let ls = n.lines, f = null, enc = null, quote = null;
    // Stat blocks written into the scene become creatures, and leave its text.
    const blocks = sortDocument(ls.map(l => l.f ? { t: '', h: 0 } : l.h ? { ...l, h: 0, soft: true } : { t: l.t, h: 0, soft: l.soft })).filter(b => (b.group === 'creature' || b.group === 'npc') && b.data.ac && b.data.hp);
    if (blocks.length) { const gone = new Set(blocks.flatMap(b => [b.name.toLowerCase(), ...b.raw.filter(Boolean).map(t => t.toLowerCase())])); ls = ls.filter(l => !l.t || l.f || !gone.has(l.t.toLowerCase()) && !gone.has(l.t.replace(/\s*[·|].*$/, '').toLowerCase())); stats.push(...blocks); }
    const start = (k, name) => { f = k; quote = null; if (k === 'encounter') { enc = { name: name || n.title, text: [], foes: [] }; c.encounters.push(enc); } };
    const put = t => {
      if (!t) { quote = null; if (f && buf[f]?.length) buf[f].push(''); else if (!f) text.push(''); if (enc && f === 'encounter') enc.text.push(''); return; }
      const bare = t.replace(/^•\s*/, '');
      if (f === 'readaloud') { if (quote == null) quote = c.readaloud.push(t) - 1; else c.readaloud[quote] += '\n' + t; }
      else if (f === 'checks') c.checks.push(checkOf(bare) || { dc: null, skill: '', text: bare });
      else if (f === 'npcs') { const m = /^([^:.–—]{2,70}?)\s*(?::|\s[–—-])\s+(.+)$/.exec(bare); if (m) c.npcs.push({ name: m[1], text: m[2] }); else if (c.npcs.length && !/^•/.test(t) && t.length > 60) c.npcs[c.npcs.length - 1].text += '\n' + bare; else c.npcs.push({ name: bare.slice(0, 160), text: '' }); }
      else if (f === 'decisions') { const m = /^(.{3,200}?)\s*(?:=>|→|->|:)\s*(.+)$/.exec(bare); c.decisions.push(m ? { option: m[1], outcome: m[2] } : { option: bare, outcome: '' }); }
      else if (f === 'treasure') { const m = /^(?:(\d+)\s*[x×]\s*)?(.*?)(?:\s*\(([^)]*)\))?\.?$/i.exec(bare); c.treasure.push({ qty: +m[1] || 1, item: m[2] || bare, value: m[3] || '' }); }
      else if (f === 'encounter') { const foes = foesOf(bare); if (foes.length) enc.foes.push(...foes); else enc.text.push(t); }
      else if (f === 'maps') (buf.maps ||= []).push(bare);
      else if (f) (buf[f] ||= []).push(t);
      else { text.push(t); for (const one of t.split(/(?<=[.!?])\s+(?=[A-Z“"])/)) { const k = checkOf(one, true); if (k) c.checks.push(k); } }
    };
    const all = TELL.exec(n.title); if (all && ls.some(l => !l.h && foesOf(l.t).length)) start('encounter', all[2]);
    for (const l of ls) {
      if (l.pic) { const cap = f === 'maps' && buf.maps?.pop(); pics.push({ file: l.pic, content: c, title: n.title, map: f === 'maps' || /\bmap\b/i.test(l.t + ' ' + (cap || '')), label: cap || l.t }); continue; }
      if (l.h) { if (l.f) { start(l.f.k, l.f.name); continue; } f = null; text.push(`**${l.t}**`); continue; }
      if (l.quote) { if (f === 'readaloud' || quote == null) { if (f !== 'readaloud') { f = null; quote = c.readaloud.push(l.t) - 1; } else put(l.t); } else c.readaloud[quote] += '\n' + l.t; continue; }
      if (!l.t) { const was = f; put(''); if (was === 'readaloud' && inlineAloud) { f = null; inlineAloud = false; } continue; }
      if (quote != null && f !== 'readaloud') quote = null;
      const m = /^[•\s]*([A-Za-z][A-Za-z' &-]{2,45}?)\s*:\s*(.*)$/.exec(l.t), g = m && (l.soft || m[2] || m[1].length < 30) ? field(m[1]) : null, whole = !m && l.soft ? field(l.t) : null, e = /^(encounter|combat|fight)(?:\s*\d+)?\s*:\s*(.+)$/i.exec(l.t);
      if (e) { start('encounter', e[2]); const foes = foesOf(e[2]); if (foes.length) { enc.name = n.title; enc.foes.push(...foes); } continue; }
      if (g && g.k !== 'encounter') { start(g.k); inlineAloud = g.k === 'readaloud'; if (m[2]) put(m[2]); continue; }
      if (whole) { start(whole.k, whole.name); continue; }
      if (g) { start('encounter', ''); if (m[2]) put(m[2]); continue; }
      put(l.t);
    }
    const said = k => (buf[k] || []).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    for (const k of ['objectives', 'prep', 'dialogue', 'secrets', 'improv', 'rules']) if (said(k)) c[k] = said(k);
    for (const t of buf.maps || []) text.push(t);
    const words = text.join('\n').replace(/\n{3,}/g, '\n\n').trim(), sum = said('summary');
    if (sum) { c.summary = sum; if (words) c.body = words; }
    else if (words.length > 1200) { let cut = words.lastIndexOf('\n', 900); if (cut < 150) cut = words.lastIndexOf('. ', 900) + 1 || 900; c.summary = words.slice(0, cut).trim(); c.body = words; } else if (words) c.summary = words;
    if (said('steps')) { const s = said('steps').split('\n').filter(Boolean).map(t => t.replace(/^(•|\d+[.)])\s*/, '')); c.steps = s; }
    if (blocks.some(b => b.group === 'creature') && !c.encounters.length) c.encounters.push({ name: n.title, text: [], foes: blocks.filter(b => b.group === 'creature').map(b => ({ name: b.name, count: 1 })) });
    c.lines = ls.map(l => l.t).join('\n');
    return c;
  }
  let inlineAloud = false;
  visit(root, null, 0);

  // ---- creatures and homebrew
  const creatures = [], homebrew = [], known = new Map();
  for (const x of stats) {
    if (!x.sure) { notes.push(`Left out “${x.name}”: it isn’t clear what it is.`); continue; }
    if (x.group === 'creature' || x.group === 'npc') { if (!x.data.ac && !x.data.hp) { if (x.group === 'npc') add('npc', x.name, x.raw.join('\n')); continue; } const k = x.name.toLowerCase(); if (!known.has(k)) { known.set(k, x); creatures.push({ name: x.name, data: x.data }); } }
    else homebrew.push({ kind: x.group, name: x.name, data: x.data });
  }
  const one = n => [n, n.replace(/ies$/, 'y'), n.replace(/ves$/, 'f'), n.replace(/(ch|sh|s|x)es$/, '$1'), n.replace(/s$/, ''), n.replace(/men$/, 'man')], find = n => { for (const k of one(n.toLowerCase())) if (known.has(k)) return known.get(k); };
  const bare = new Set();
  for (const p of parts) for (const e of p.content.encounters || []) {
    e.foes = e.foes.map(({ n, ...f }) => { const x = find(f.name); if (x) return { ...f, name: x.name, ac: f.ac ?? x.data.ac, hp: f.hp ?? x.data.hp, cr: f.cr ?? x.data.cr, init: f.init ?? x.data.init, text: x.data.text, abilities: x.data.abilities || [], ...(x.data.public_name ? { public_name: x.data.public_name } : {}), ...(x.data.secret ? { secret: x.data.secret } : {}), kind: x.group === 'npc' ? 'npc' : 'monster' }; if (!f.hp) bare.add(f.name); return f; });
    e.text = e.text.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  if (bare.size) notes.push(`No armor class and hit points found for: ${[...bare].slice(0, 12).join(', ')}${bare.size > 12 ? ' …' : ''}. You can add them in the scene, or when you start the fight.`);
  for (const p of parts) for (const x of p.content.npcs || []) if (x.text && x.name.length < 60) add('npc', x.name, x.text);

  // ---- pictures and models that came along
  const handouts = [], models = [], boards = [], scenesOnly = parts.filter(p => p.kind === 'scene');
  const place = (file, label, content, map, player) => {
    const base = label.slice(0, 150); let t = base, i = 2; while (handouts.some(h => h.title === t)) t = `${base} ${i++}`;
    const grid = +(/(\d{1,3})\s*x\s*\d{1,3}/i.exec(file.split('/').pop())?.[1] || 0); handouts.push({ title: t, kind: map ? 'map' : 'image', file, body: '' });
    const m = { label: t, player, file_path: file, handout: true }; if (content && !/\.pdf$/i.test(file)) (content.maps ||= []).push(m);
    if (map && !/\.pdf$/i.test(file)) {
      const b = { key: 'map-' + slug(t) + '-' + boards.length, name: t.slice(0, 120), map: file, grid }, fight = content?.encounters?.find(e => !e.board); boards.push(b);
      if (fight) fight.board = { id: b.key, name: b.name, path: file, grid }; else m.grid = grid;
    }
  };
  for (const x of pics) place(x.file, (x.label && x.label.length < 120 ? x.label : '') || (x.map ? 'Map: ' : '') + x.title, x.content, x.map, false);
  const words = t => t.toLowerCase().normalize('NFD').replace(/^(chapter|act|part|scene|location|area)\s+\w+\s*[:.–—-]\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  for (const file of files) {
    const n = file.split('/').pop(), stem = n.replace(/\.(slim\.)?[^.]+$/, '');
    if (/\.glb$/i.test(n)) { models.push({ name: stem.replace(/_/g, ' ').trim().slice(0, 120), file }); continue; }
    const map = /map|battle ?map|floor ?plan|\d+\s*x\s*\d+/i.test(stem), player = /player/i.test(stem), clean = words(stem.replace(/\d+\s*x\s*\d+/gi, '').replace(/\b(battle ?)?map\b|\bhandout\b|\bplayers?'?\b|\bgm\b|\bversion\b|\bpicture\b/gi, ' ').replace(/[_-]/g, ' '));
    const said = scenesOnly.find(p => p.content.lines?.toLowerCase().includes(n.toLowerCase())), byName = clean.length > 2 && (scenesOnly.find(p => words(p.title) === clean) || scenesOnly.find(p => { const t = words(p.title); return t.length > 3 && (` ${clean} `.includes(` ${t} `) || (clean.length > 4 && ` ${t} `.includes(` ${clean} `))); }));
    place(file, stem.replace(/[_]+/g, ' ').replace(/\s*\d+\s*x\s*\d+\s*/i, ' ').trim() || stem, (said || byName || null)?.content, map, player);
  }
  const model = n => { const k = words(n); return models.find(m => words(m.name.replace(/^.{1,40}? - (?=.)/, '')) === k || words(m.name) === k); };
  for (const p of parts) for (const e of p.content.encounters || []) for (const f of e.foes) { const m = one(f.name).map(model).find(Boolean); if (m) f.model = m.name; }
  for (const p of parts) {
    const c = p.content; delete c.lines;
    if (c.steps) { c.run = { steps: c.steps.map((t, i) => { const m = /^(.{3,90}?)[:.]\s+(.+)$/.exec(t); return { title: m ? m[1] : t.length > 90 ? 'Step ' + (i + 1) : t, do: m ? m[2] : t.length > 90 ? t : '', ...(i === 0 && c.readaloud?.length ? { read: true } : {}) }; }) }; for (const e of c.encounters) c.run.steps.push({ title: e.name, do: 'Start it if it comes to this.', fight: e.name }); const show = (c.maps || []).map(x => x.label), map = (c.maps || []).find(x => x.grid != null); if (show.length) c.run.steps[0].show = show; if (map) c.run.steps[0].board = { name: map.label, path: map.file_path, grid: map.grid }; delete c.steps; }
    if (c.readaloud?.length) c.spoken = true;
  }
  const summary = parts[0]?.content.summary || '';
  return { pack: { format: FORMAT, id: 'doc-' + slug(title), title, summary: summary.slice(0, 1000), parts: parts.length > 1 ? parts : [], codex, handouts, creatures, homebrew, models, boards }, notes };
}

const SKILLS = 'Acrobatics|Animal Handling|Arcana|Athletics|Deception|History|Insight|Intimidation|Investigation|Medicine|Nature|Perception|Performance|Persuasion|Religion|Sleight of Hand|Stealth|Survival|Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma';
const SKILL = `(?:${SKILLS})(?:\\s*\\((?:${SKILLS})\\))?(?:(?:,| or|, or)\\s+(?:${SKILLS}))*`, AFTER = new RegExp(`\\bDC\\s*(\\d{1,2})\\b[^.;:]{0,24}?\\b(${SKILL})`, 'i'), BEFORE = new RegExp(`\\b(${SKILL})\\b[^.;:]{0,30}?\\(?\\bDC\\s*(\\d{1,2})`, 'i');
// "DC 13 Athletics: what happens", or a sentence that asks for a check.
function checkOf(t, inText = false) {
  const own = !inText && /^DC\s*(\d{1,2})\s*([^:]{0,80}?)\s*:\s*(.*)$/i.exec(t); if (own) return { dc: +own[1], skill: own[2].trim(), text: own[3] };
  const a = AFTER.exec(t), b = BEFORE.exec(t), m = a && (!b || a.index <= b.index) ? { dc: +a[1], skill: a[2], at: a.index } : b ? { dc: +b[2], skill: b[1], at: b.index } : !inText && /\bDC\s*(\d{1,2})/i.exec(t); if (!m) return null;
  return m.at == null ? { dc: +m[1], skill: '', text: t } : { dc: m.dc, skill: m.skill, text: t.trim() };
}
// "3 x Bandit / AC 12 / HP 11 / CR 1/8", "2 Harbor thugs", "Captain Vane (AC 15, HP 52)".
const foesOf = t => { const l = /\b(AC|HP|CR)\b/.test(t) ? [t] : t.replace(/\.$/, '').split(/\s*(?:,|;|\band\b)\s*(?=\d)/), f = l.map(foeOf); return f.every(Boolean) ? f : []; };
function foeOf(t) {
  if (t.length > 160) return null;
  const g = re => re.exec(t)?.[1], ac = g(/\bAC\s*:?\s*(\d{1,2})/i), hp = g(/\bHP\s*:?\s*(\d{1,4})/i) || g(/\b(\d{1,4})\s*HP\b/i), cr = g(/\bCR\s*:?\s*(\d{1,2}(?:\/\d)?)/i), init = g(/\binit(?:iative)?\s*:?\s*([+-]?\d{1,2})/i);
  const m = /^(?:(\d{1,2})\s*(?:[x×]\s*)?)?([A-Z][^,/(:;|·]*?)(?:\s*[x×]\s*(\d{1,2}))?\s*(?=[,/(:;|·]|\bAC\b|\bHP\b|\.?$)/i.exec(t); if (!m) return null;
  const n = +(m[1] || m[3] || 0), name = m[2].replace(/\.$/, '').trim(); if (!name || name.length > 60 || (!n && !ac && !hp) || (n && !ac && !hp && name.split(' ').length > 5)) return null;
  return { name: name[0].toUpperCase() + name.slice(1), count: n || 1, n, ...(ac ? { ac: +ac } : {}), ...(hp ? { hp: +hp } : {}), ...(cr ? { cr } : {}), ...(init ? { init: +init } : {}) };
}

// The example a GM can download, and fill in. It is read by the code above, and by a test.
export const EXAMPLE = [
  ['h1', 'The Lighthouse at Gull Rock'], ['p', 'Replace everything in this example with your own adventure. Keep the headings: they tell the site what is what. Leave out any part you do not need.'],
  ['h2', 'Chapter 1: The Dark Lamp'], ['p', 'Say in a few lines what this chapter is about.'],
  ['h3', 'The Empty Pier'],
  ['h4', 'Read aloud'], ['p', 'Fog lies on the water. The lighthouse above you is dark, and someone has left a single boot on the pier.'],
  ['h4', 'Objectives'], ['p', 'Find out what happened to the keeper.'],
  ['h4', 'Checks'], ['p', 'DC 12 Investigation: The boot is wet inside. Its owner went into the sea.'], ['p', 'DC 14 Perception: A light moves behind the top window.'],
  ['h4', 'People'], ['p', 'Old Wenna: A fisher who saw the lamp go out, and wants to be believed.'],
  ['h4', 'Decisions'], ['p', 'They climb the cliff path => They reach the lighthouse unseen.'], ['p', 'They call out => Whoever is upstairs hides.'],
  ['h4', 'GM notes'], ['p', 'The keeper is alive, locked in the oil store.'],
  ['h3', 'The Lamp Room'],
  ['h4', 'Read aloud'], ['p', 'Broken glass crunches under your feet. Three shapes turn from the dead lamp.'],
  ['h4', 'Encounter: Wreckers at the Lamp'], ['p', '3 x Wrecker'], ['p', '1 x Wrecker Captain / AC 15 / HP 40 / CR 2'], ['p', 'They give up when the captain falls.'],
  ['h4', 'Treasure'], ['p', '60 Crowns'], ['p', '2 x Signal lantern (5 Crowns each)'],
  ['h2', 'Quests'], ['h3', 'Relight the lamp'], ['p', 'A ship is due tonight. Without the light it will hit the rocks.'],
  ['h2', 'NPCs'], ['h3', 'Keeper Aldous Finch'], ['p', 'Proud, tired and very glad to see anyone.'],
  ['h2', 'Creatures'], ['h3', 'Wrecker'], ['p', 'Medium humanoid'], ['p', 'Armor Class 12'], ['p', 'Hit Points 16'], ['p', 'Speed 30 ft.'], ['p', 'Challenge 1/4'], ['p', 'Hooked Pole. +4 to hit, 1d8 + 2 piercing damage.'],
];
export const exampleText = () => EXAMPLE.map(([k, t]) => (k === 'p' ? '' : '#'.repeat(+k[1]) + ' ') + t).join('\n\n');
export function exampleDocx() { // the parts of a Word file, to be zipped
  const x = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const style = n => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${[0, 0, 360, 280, 160][n]}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="1F4E5F"/><w:sz w:val="${[0, 44, 34, 28, 23][n]}"/></w:rPr></w:style>`;
  return [
    { name: '[Content_Types].xml', data: `${H}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
    { name: '_rels/.rels', data: `${H}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: 'word/_rels/document.xml.rels', data: `${H}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'word/styles.xml', data: `${H}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[1, 2, 3, 4].map(style).join('')}</w:styles>` },
    { name: 'word/document.xml', data: `${H}<w:document ${W}><w:body>${EXAMPLE.map(([k, t]) => `<w:p>${k === 'p' ? '' : `<w:pPr><w:pStyle w:val="Heading${k[1]}"/></w:pPr>`}<w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r></w:p>`).join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1200" w:right="1300" w:bottom="1200" w:left="1300" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>` },
  ];
}

// For notes too loose to sort: instructions for any AI chat, with the notes after them.
export const TIDY_ADVENTURE = `Please lay out the adventure below as one Markdown document that a game site can sort by its headings. Keep my wording and numbers. Do not invent anything: leave a heading out if I wrote nothing for it.

"# Title" once, at the top. "## Chapter 1: Name" for each chapter. "### Name" for each scene. Inside a scene use only these "####" headings:
#### Read aloud (only words spoken to the players)
#### Objectives
#### Preparation
#### Checks (one per line: "DC 13 Athletics: what happens")
#### People (one per line: "Name: who they are here")
#### Dialogue
#### Decisions (one per line: "What they do => what happens")
#### Encounter: Name of the fight (one creature per line: "3 x Bandit / AC 12 / HP 11 / CR 1/8", then how it goes)
#### Treasure (one per line: "2 x Pearl (5 Crowns each)")
#### Rules
#### GM notes (what the players must not know)
#### If the players do something unexpected
Anything else about the scene goes right under its "###" heading as plain text.

After the last chapter, only if I wrote about them: "## Quests", "## NPCs", "## Factions", "## Locations", "## Items" and "## Creatures", with "### Name" for each entry. A creature's entry has the lines Armor Class, Hit Points, Speed, STR to CHA and Challenge, then its traits and actions, each as "Name. What it does."

My adventure:
`;
