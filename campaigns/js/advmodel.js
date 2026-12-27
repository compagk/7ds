// What an adventure file holds: checked and tidied on the way in, and its links turned from ids of one
// campaign into names inside the file and back. No page or database here, so node alone can test it.
//
// An adventure file is a .zip with adventure.json and a files/ folder. adventure.json:
//   format 'adventure-pack-1', id, title, summary
//   parts      [{ key, parent, kind, title, content }]      the guide, content as in adventure_nodes
//   codex      [{ kind, name, summary, status, value, data }]  quests, people, places …
//   handouts   [{ title, kind, body, file, rotation }]
//   creatures  [{ name, data }]      homebrew [{ kind, name, data }]
//   models     [{ name, file, bytes }]
//   boards     [{ key, name, map, grid, fog, crop, rotation, props, tokens, fight }]
// A file is 'files/…' in the zip, or 'lib:…' / 'site:…' for what the site itself has. Everything may have
// been written by a stranger, so only known fields with sound values pass.
import { tidy, groupOf } from './brewmodel.js';

export const FORMAT = 'adventure-pack-1', KINDS = ['adventure', 'chapter', 'location', 'scene'];
const CODEX = ['quest', 'npc', 'faction', 'location', 'event', 'item', 'lore'], BREW = ['item', 'unbound', 'godshard'];
const MOST = { parts: 1500, codex: 1500, handouts: 800, creatures: 800, homebrew: 800, models: 800, boards: 200, props: 600, tokens: 300 };

const str = (v, n = 20000) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
const line = (v, n) => str(v, n * 4).replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, a, b, or = null) => { const n = typeof v === 'string' && v.trim() ? +v : v; return typeof n === 'number' && isFinite(n) ? Math.max(a, Math.min(b, n)) : or; };
const int = (v, a, b, or) => { const n = num(v, a, b, or); return n == null ? n : Math.round(n); };
const list = v => Array.isArray(v) ? v : [], obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : null;
const spot = v => list(v).length === 2 && v.every(x => typeof x === 'number' && isFinite(x)) ? v.map(x => Math.max(0, Math.min(1, x))) : null;
const slim = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length)));
const plain = (v, d = 0) => typeof v === 'string' ? str(v, 12000) : typeof v === 'number' ? (isFinite(v) ? v : null) : typeof v === 'boolean' ? v : d > 5 ? null
  : Array.isArray(v) ? v.slice(0, 200).map(x => plain(x, d + 1)) : obj(v) ? Object.fromEntries(Object.entries(v).slice(0, 80).filter(([k]) => k !== '__proto__').map(([k, x]) => [str(k, 80), plain(x, d + 1)])) : null;
const cropOf = c => { const o = obj(c); if (!o) return null; const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(k => num(o[k], 0, 1, null)); return x == null || y == null || !(w > 0.01) || !(h > 0.01) || x + w > 1.001 || y + h > 1.001 ? null : { x, y, w, h }; };
const SITE_MODEL = /^site:models\/[\w-]+\.slim\.glb$/; // (a model that comes with the site)
const FILES = /^files\/[^\\]{1,300}$/, OURS = /^(lib:[a-z0-9-]+\/img\/[\w.-]+|site:[\w-]+\/[\w-]+\.(jpg|png))$/;

const foeOf = f => {
  const more = {}; for (const k of ['3', '5', '6']) { const s = obj(obj(f.size)?.[k]); if (s) more[k] = slim({ count: int(s.count, 0, 40), hp: int(s.hp, 1, 5000), ac: int(s.ac, 0, 50), text: s.text && str(s.text) }); }
  return slim({ name: line(f.name, 110) || 'Creature', public_name: line(f.public_name, 110), kind: ['monster', 'npc', 'ally'].includes(f.kind) ? f.kind : 'monster', count: int(f.count, 0, 40, 1), ac: int(f.ac, 0, 50), hp: int(f.hp, 0, 5000), cr: line(f.cr, 8), init: int(f.init, -20, 40), text: str(f.text),
    secret: str(f.secret), hidden: f.hidden === true || null, source: line(f.source, 200), model: line(f.model, 120), squares: num(f.squares, 0.25, 10), at: list(f.at).map(spot).filter(Boolean).slice(0, 40), size: Object.keys(more).length ? more : null,
    abilities: list(f.abilities).filter(obj).slice(0, 40).map(a => ({ ...plain(a), name: line(a.name, 120), max: int(a.max, 0, 99, 0) })) });
};
const fightOf = (e, file, board) => slim({ name: line(e.name, 150) || 'Encounter', text: str(e.text), optional: e.optional === true || null, mine: e.mine === true || null, foes: list(e.foes).filter(obj).slice(0, 60).map(foeOf), board: board(e.board),
  rewards: obj(e.rewards) && slim({ xp: int(e.rewards.xp, 0, 1e7), crown: int(e.rewards.crown, 0, 1e7), items: str(e.rewards.items, 4000) }) });

function contentOf(raw, file) {
  const c = obj(raw) || {}, T = k => str(c[k], 30000), key = v => line(v, 200) || null;
  const board = b => { const o = obj(b); if (!o) return null; const x = slim({ id: key(o.id), name: line(o.name, 120) || 'Map', path: file(o.path), crop: cropOf(o.crop), grid: int(o.grid, 0, 200, 0), fog: o.fog === true, start: spot(o.start) }); return x.path || x.id ? x : null; };
  const ref = t => ({ id: key(t.id), page: num(t.page, 0, 1e5) }), film = f => { const o = obj(f); return o && /^\w{1,80}$/.test(o.f || '') ? { f: o.f, k: line(o.k, 200), n: line(o.n, 200), d: line(o.d, 500), s: num(o.s, 0, 3600, 0) } : null; };
  const run = obj(c.run) && { time: line(c.run.time, 80), goal: str(c.run.goal, 4000), back: str(c.run.back, 4000),
    steps: list(c.run.steps).filter(obj).slice(0, 80).map(s => slim({ title: line(s.title, 200) || 'Step', do: str(s.do) || null, read: s.read === true ? true : str(s.read), show: list(s.show).map(x => line(x, 160)).filter(Boolean).slice(0, 20), board: board(s.board), fight: line(s.fight, 150), film: film(s.film),
      challenge: obj(s.challenge) && slim({ name: line(s.challenge.name, 200) || 'Challenge', need: int(s.challenge.need, 1, 20, 3), fail: int(s.challenge.fail, 0, 20) || null, dc: line(s.challenge.dc, 40), note: str(s.challenge.note, 2000) }) })),
    off: list(c.run.off).filter(obj).slice(0, 40).map(o => slim({ if: str(o.if, 500), do: str(o.do), ...ref(o) })), next: list(c.run.next).filter(obj).slice(0, 40).map(o => slim({ label: line(o.label, 200) || 'Next', when: str(o.when, 500), ...ref(o) })) };
  return slim({ summary: T('summary'), meta: line(c.meta, 500), objectives: T('objectives'), prep: T('prep'), dialogue: T('dialogue'), rules: T('rules'), secrets: T('secrets'), improv: T('improv'), body: str(c.body, 200000), html: str(c.html, 400000),
    page: num(c.page, 0, 1e5), pdf: num(c.pdf, 0, 1e5), source: /^[a-z0-9-]{1,60}$/.test(c.source || '') ? c.source : null, spoken: c.spoken === true || null, readaloud: list(c.readaloud).map(x => str(x)).filter(Boolean).slice(0, 60),
    checks: list(c.checks).filter(obj).slice(0, 80).map(x => ({ dc: int(x.dc, 0, 60), skill: line(x.skill, 120), text: str(x.text, 6000), ...(x.mine === true ? { mine: true } : {}) })),
    npcs: list(c.npcs).filter(obj).slice(0, 80).map(x => slim({ name: line(x.name, 160) || 'Someone', tag: line(x.tag, 160), text: str(x.text), stat: str(x.stat), mine: x.mine === true || null })),
    decisions: list(c.decisions).filter(obj).slice(0, 60).map(x => slim({ option: str(x.option, 1000) || 'They choose', outcome: str(x.outcome), next: key(x.next), mine: x.mine === true || null })),
    treasure: list(c.treasure).filter(obj).slice(0, 100).map(x => ({ qty: int(x.qty, 1, 1e6, 1), item: line(x.item, 400) || 'Treasure', value: line(x.value, 200), ...(line(x.note, 400) ? { note: line(x.note, 400) } : {}), ...(x.mine === true ? { mine: true } : {}) })),
    cards: list(c.cards).filter(x => obj(x) && ['creature', 'npc', 'item', 'unbound', 'godshard', 'relic'].includes(x.group) && line(x.name, 160)).slice(0, 80).map(x => slim({ group: x.group, name: line(x.name, 160), id: line(x.id, 40), note: str(x.note, 6000), mine: x.mine === true || null })),
    notes: list(c.notes).filter(obj).slice(0, 60).map(x => slim({ title: line(x.title, 400), text: str(x.text), mine: x.mine === true || null })).filter(x => x.title || x.text),
    maps: list(c.maps).filter(obj).slice(0, 60).map(x => { const p = file(x.file_path) || (OURS.test('lib:' + x.library_path) ? 'lib:' + x.library_path : null); return p && slim({ label: line(x.label, 160) || 'Map', player: x.player === true, file_path: p, handout: x.handout === true || null, mine: x.mine === true || null, grid: int(x.grid, 0, 200), bytes: int(x.bytes, 0, 1e9) || null }); }).filter(Boolean),
    encounters: list(c.encounters).filter(obj).slice(0, 40).map(e => fightOf(e, file, board)), run: run && run.steps.length ? slim(run) : null });
}

// The same for content that is in the campaign already, whose files have paths of their own.
export const tidyContent = c => contentOf(c, p => str(p, 400) || null);

// → { pack, notes }. has(name) says whether the zip holds that file.
export function checkPack(raw, has = () => true) {
  if (!obj(raw)) throw new Error('There is no adventure in this file.');
  if (raw.format === '7ds-library-1') raw = fromLibrary(raw);
  if (raw.format !== FORMAT) throw new Error(/^adventure-pack-/.test(raw.format || '') ? 'This adventure file was made by a newer version of the site. Reload the page and try again.' : 'This file is not an adventure file.');
  const notes = [], lost = new Set(), file = p => { p = str(p, 400); if (!p) return null; if (OURS.test(p) || SITE_MODEL.test(p)) return p; if (FILES.test(p) && has(p)) return p; lost.add(p.split('/').pop()); return null; };
  const take = k => { const l = list(raw[k]).filter(obj); if (l.length > MOST[k]) notes.push(`Only the first ${MOST[k]} ${k} are used.`); return l.slice(0, MOST[k]); };
  const pack = { format: FORMAT, id: line(raw.id, 120).replace(/[^\w:.-]/g, '') || 'pack', title: line(raw.title, 160) || 'Adventure', summary: str(raw.summary, 4000) };

  // The guide: every part under a parent that exists, one adventure at the top.
  const keys = new Map(), parts = take('parts').map((p, i) => ({ key: line(p.key, 200) || 'part-' + i, parent: line(p.parent, 200) || null, kind: KINDS.includes(p.kind) ? p.kind : 'scene', title: line(p.title, 200) || 'Untitled', was: line(p.was, 40) || null, content: contentOf(p.content, file) })).filter(p => !keys.has(p.key) && keys.set(p.key, p));
  const above = p => { const seen = new Set(); for (let x = p; x; x = keys.get(x.parent)) { if (seen.has(x)) return false; seen.add(x); } return true; };
  for (const p of parts) if (p.parent && (!keys.has(p.parent) || !above(p))) p.parent = null;
  let tops = parts.filter(p => !p.parent), root = tops.find(p => p.kind === 'adventure');
  if (parts.length && !root) { root = { key: '~top', parent: null, kind: 'adventure', title: pack.title, was: null, content: slim({ summary: pack.summary }) }; parts.unshift(root); keys.set(root.key, root); }
  for (const p of tops) if (p !== root) p.parent = root.key;
  for (const p of parts) if (p !== root && p.kind === 'adventure') p.kind = 'chapter';
  // Parents come before what is in them; the order inside each stays.
  pack.parts = []; const walk = (key, depth) => parts.filter(p => p.parent === key).forEach((p, i) => { pack.parts.push({ ...p, sort: i, depth }); walk(p.key, depth + 1); }); walk(null, 0);

  pack.codex = take('codex').filter(c => CODEX.includes(c.kind) && line(c.name, 160)).map(c => { const data = plain(obj(c.data) || {}); delete data.updates; return { kind: c.kind, name: line(c.name, 160), summary: str(c.summary, 8000), status: line(c.status, 40), value: int(c.value, -1000, 1000), sort: int(c.sort, -1e6, 1e6, 0), data }; });
  pack.handouts = take('handouts').map(h => ({ title: line(h.title, 160) || 'Handout', kind: ['text', 'image', 'map'].includes(h.kind) ? h.kind : 'image', body: str(h.body, 20000), file: file(h.file), rotation: [90, 180, 270].includes(h.rotation) ? h.rotation : 0 })).map(h => h.file ? h : { ...h, kind: 'text' }).filter(h => h.file || h.body);
  const ownPic = x => { const p = x.data.pic; delete x.data.pic; const f = FILES.test(p || '') ? file(p) : null; if (f) x.data.pic = f; return x; }; // a picture comes from the file itself, never by a path of some campaign
  pack.creatures = take('creatures').map(c => { const d = plain(obj(c.data) || {}); return { name: line(c.name, 120) || 'Creature', data: { ...tidy(d.kind === 'npc' ? 'npc' : 'creature', d), ...(d.text && !d.body && !d.type ? { text: d.text } : {}) } }; }).map(ownPic);
  pack.homebrew = take('homebrew').filter(h => BREW.includes(h.kind)).map(h => ({ kind: h.kind, name: line(h.name, 120) || 'Unnamed', data: tidy(h.kind, plain(obj(h.data) || {})) })).map(h => { const p = h.data.pic; delete h.data.pic; const f = h.kind === 'item' && FILES.test(p || '') ? file(p) : null; if (f) h.data.pic = f; return h; }).filter(h => new TextEncoder().encode(JSON.stringify(h.data)).length < 38000);
  pack.models = take('models').map(x => ({ name: line(x.name, 120), file: file(x.file), bytes: int(x.bytes, 0, 26214400, 0) })).filter(x => x.name && x.file && (FILES.test(x.file) || SITE_MODEL.test(x.file)));

  const names = new Set(pack.models.map(x => x.name)), pos = v => num(v, 0, 1, 0.5), turn = v => ((num(v, -36000, 36000, 0) % 360) + 360) % 360, away = new Set();
  const model = n => { n = line(n, 120); if (!n) return null; if (names.has(n)) return n; away.add(n); return n; }; // (it may be among the campaign's own models)
  pack.boards = take('boards').map((b, i) => {
    const map = file(b.map), key = line(b.key, 200) || 'board-' + i;
    return { key, name: line(b.name, 120) || 'Board', map, grid: int(b.grid, 0, 200, 0), fog: b.fog === true, crop: cropOf(b.crop), rotation: [90, 180, 270].includes(b.rotation) ? b.rotation : 0,
      props: list(b.props).filter(obj).slice(0, MOST.props).map(p => ({ model: model(p.model), x: pos(p.x), y: pos(p.y), size: num(p.size, 0.1, 200, 4), turn: turn(p.turn), lift: num(p.lift, -50, 200, 0), hidden: p.hidden === true, solid: p.solid === true, locked: p.locked === true, grid: p.grid !== false, snap: p.snap === true, fog_mode: p.fog_mode === 'shape' ? 'shape' : 'hide', link: line(p.link, 200) || null })).filter(p => p.model),
      tokens: list(b.tokens).filter(obj).slice(0, MOST.tokens).map(t => ({ label: line(t.label, 60) || 'Token', kind: ['npc', 'monster', 'marker'].includes(t.kind) ? t.kind : 'monster', color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#9b2c2c', x: pos(t.x), y: pos(t.y), size: num(t.size, 0.25, 10, 1), turn: turn(t.turn), hidden: t.hidden === true, label_only: typeof t.label_only === 'boolean' ? t.label_only : null, model: model(t.model) })),
      fight: obj(b.fight) ? fightOf(b.fight, file, () => null) : null, start: spot(b.start) };
  });
  if (lost.size) notes.push(`${lost.size === 1 ? 'A file is' : lost.size + ' files are'} missing, so left out: ${[...lost].slice(0, 6).join(', ')}${lost.size > 6 ? ' …' : ''}.`);
  pack.wants = [...away];
  return { pack, notes };
}

// The site's own library bundles (tools/books) hold an adventure too.
function fromLibrary(b) {
  const nodes = list(b.adventure).filter(obj), root = nodes.find(n => !n.parent)?.content || {};
  if (!nodes.length) throw new Error('This is a book without an adventure. An administrator installs books on the Administration page.');
  return { format: FORMAT, id: 'lib-' + line(b.doc?.doc, 60), title: b.doc?.title, summary: b.doc?.summary, parts: nodes.map((n, i) => ({ ...n, i, key: n.id })).sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.i - b.i), codex: root.codex,
    handouts: list(root.handouts).filter(obj).map(h => ({ title: h.title, kind: h.kind, body: [h.group || 'Handout', h.page && 'page ' + h.page].filter(Boolean).join(' · '), file: 'lib:' + h.library_path })) };
}

// ---------------------------------------------------------------- links
// Every place in a part's content that points at another part, a board or a file, changed by to:
// { node(id), board(id), file(path) }. One that answers null loses the link.
export function relink(content, to) {
  const c = structuredClone(content), set = (o, k, v) => { if (v == null) delete o[k]; else o[k] = v; };
  const board = b => { if (!b) return null; if (b.id) set(b, 'id', to.board(b.id)); if (b.path) set(b, 'path', to.file(b.path)); return b.id || b.path ? b : null; };
  for (const d of c.decisions || []) if (d.next) set(d, 'next', to.node(d.next));
  for (const x of [...c.run?.off || [], ...c.run?.next || []]) if (x.id) set(x, 'id', to.node(x.id));
  for (const s of c.run?.steps || []) if (s.board) set(s, 'board', board(s.board));
  for (const e of c.encounters || []) if (e.board) set(e, 'board', board(e.board));
  if (c.maps) c.maps = c.maps.filter(m => { if (m.file_path) set(m, 'file_path', to.file(m.file_path)); return m.file_path || m.library_path; });
  return c;
}
// Book pages name scenes inside one adventure. In a campaign with another adventure the same number could
// mean another scene, so what the file itself can answer gets its scene now.
export function pagesToKeys(parts) {
  const by = new Map(); for (const p of parts) if (p.kind === 'scene' && p.content.page != null) { const k = (p.content.source || '') + '|' + p.content.page; if (!by.has(k)) by.set(k, p.key); }
  for (const p of parts) for (const x of [...p.content.run?.off || [], ...p.content.run?.next || []]) if (!x.id && x.page != null) { const k = by.get((p.content.source || '') + '|' + x.page); if (k) x.id = k; }
}
export function filesIn(content) { const out = new Set(); relink(content, { node: x => x, board: x => x, file: p => (out.add(p), p) }); return out; }

// A short mark of what a part says. The database keeps fields in its own order, so order doesn't count.
export function markOf(title, content) {
  const flat = v => Array.isArray(v) ? '[' + v.map(flat).join() + ']' : obj(v) ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + flat(v[k])).join() + '}' : JSON.stringify(v ?? null);
  const { pack, ...rest } = content || {}, s = title + '\n' + flat(rest); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

// Which parts of the file are in the campaign already: key -> node. First by the mark an upload leaves on
// what it makes (content.pack), or the node the file was saved from; the rest by the same titles in the same places.
export function matchParts(pack, nodes) {
  const out = new Map(), byKey = new Map(nodes.filter(n => n.pack?.id === pack.id).map(n => [n.pack.key, n])), byId = new Map(nodes.map(n => [n.id, n]));
  for (const p of pack.parts) { const n = byKey.get(p.key) || byId.get(p.key); if (n) out.set(p.key, n); }
  const same = t => t.trim().toLowerCase(), root = pack.parts[0], top = root && !out.size && nodes.find(n => !n.parent_id && n.kind === 'adventure' && same(n.title) === same(root.title)); if (top) out.set(root.key, top);
  const used = new Set([...out.values()].map(n => n.id));
  for (const p of pack.parts.slice(1)) { if (out.has(p.key)) continue; const up = out.get(p.parent), n = up && nodes.filter(x => x.parent_id === up.id && !used.has(x.id) && same(x.title) === same(p.title)).sort((a, b) => a.sort - b.sort)[0]; if (n) { used.add(n.id); out.set(p.key, n); } }
  return out;
}

export const partSays = c => {
  const n = (k, one, many = one + 's') => c[k]?.length ? `${c[k].length} ${c[k].length === 1 ? one : many}` : '';
  return [c.readaloud?.length || /Read (aloud|on arrival)/i.test(c.html || '') ? 'read-aloud' : '', c.run?.steps?.length ? `${c.run.steps.length} guided steps` : '', n('checks', 'check'), n('npcs', 'person', 'people'), n('decisions', 'choice'), n('maps', 'picture'), n('treasure', 'reward'), n('cards', 'card'), n('notes', 'section'),
    ...(c.encounters || []).map(e => `⚔️ ${e.name}${e.foes?.length ? ': ' + e.foes.map(f => (f.count > 1 ? f.count + ' × ' : '') + f.name).join(', ') : ''}`)].filter(Boolean).join(' · ');
};
export { groupOf };
