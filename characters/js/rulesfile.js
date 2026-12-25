/* A game's rules as data: loading the built-in ones, laying a GM's file over a built-in game, and checking files.
   No page code in here, so the tests can use all of it. */
import { compile } from './formula.js';
import { slug } from './engine.js';

export const FORMAT = 'character-rules-1';
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const clone = x => JSON.parse(JSON.stringify(x));

/* ---------- loading ---------- */
const got = new Map();
const getJson = url => { if (!got.has(url)) got.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('These rules could not be loaded. Check your connection and try again.'); return r.json(); }).catch(e => { got.delete(url); throw e; })); return got.get(url); };
/* The core of a built-in game; its long lists (feats, spells, gear) follow with R.more(). */
export async function loadBuiltIn(g, root) {
  const base = await getJson(new URL(`${g.id}/core.json`, root)), R = { ...base, lists: { ...(base.lists || {}) }, name: g.name, short: g.short, credits: g.credits || base.credits };
  let all = null; R.more = () => all ||= Promise.all(Object.entries(base.files || {}).map(async ([k, f]) => { R.lists[k] = await getJson(new URL(`${g.id}/${f}`, root)); }));
  return R;
}
/* A GM's file over the game it starts from. Lists are joined: an entry with the same name replaces the old one.
   "remove" names entries to take out ({classes: ['Wizard']} or {classes: 'all'}). */
export function lay(base, own) {
  const R = { ...base, ...own, lists: { ...(base?.lists || {}) }, credits: [own.credits, base?.credits].filter(Boolean).join('\n\n'), files: base?.files };
  for (const k of ['level', 'abilities', 'vars', 'ranks', 'attack', 'cast', 'hp', 'check']) if (isObj(base?.[k]) && isObj(own[k])) R[k] = { ...base[k], ...own[k] };
  for (const k of ['skills', 'stats', 'saves', 'fields', 'tracks', 'rests']) if (own[k]) R[k] = base && !own.replace?.includes(k) ? join(base[k] || [], own[k]) : own[k];
  for (const k of ['conditions', 'coins']) if (own[k]) R[k] = base && k === 'conditions' && !own.replace?.includes(k) ? [...(base[k] || []).filter(c => !own[k].some(o => o[0] === c[0])), ...own[k]] : own[k];
  if (own.steps) { R.steps = base && !own.replace?.includes('steps') ? (base.steps || []).map(s => { const o = own.steps.find(x => x.id === s.id); return o ? { ...s, ...o, choices: [...(s.choices || []), ...(o.choices || [])] } : s; }) : [...own.steps]; if (base && !own.replace?.includes('steps')) for (const [i, s] of own.steps.entries()) if (!base.steps?.some(x => x.id === s.id)) { const after = own.steps[i - 1]?.id, at = after ? R.steps.findIndex(x => x.id === after) + 1 : 0; R.steps.splice(at || Math.max(0, R.steps.findIndex(x => ['gear', 'details'].includes(x.kind))), 0, s); } }
  const lists = () => {
    for (const k of new Set([...Object.keys(base?.lists || {}), ...Object.keys(own.lists || {}), ...Object.keys(own.remove || {})])) {
      const gone = own.remove?.[k], names = new Set([].concat(gone || []).map(x => String(x).toLowerCase()));
      const old = gone === 'all' ? [] : (base?.lists?.[k] || []).filter(o => !names.has(String(o.name).toLowerCase()) && !names.has(o.id));
      R.lists[k] = join(old, own.lists?.[k] || []);
    }
    if (own.remove?.skills) { const n = new Set([].concat(own.remove.skills).map(x => String(x).toLowerCase())); R.skills = R.skills.filter(s => !n.has(s.name.toLowerCase())); delete R.lists.skills; }
  };
  /* "extend" adds options to a choice inside an entry, such as a new subclass for a class the base game has. */
  const widen = () => { for (const x of own.extend || []) { const l = R.lists[x.list] || [], i = l.findIndex(o => o.name.toLowerCase() === x.name.toLowerCase()), c = l[i]?.choices?.find(c => c.id === x.choice); if (!c || !Array.isArray(c.from)) continue; R.lists[x.list] = l.map((o, n) => n !== i ? o : { ...o, choices: o.choices.map(k => k !== c ? k : { ...c, from: join(c.from, x.options) }) }); } };
  const both = () => { lists(); widen(); };
  both(); R.more = async () => { if (base?.more) await base.more(); both(); };
  return R;
}
const join = (a, b) => { const by = new Map(b.map(o => [o.id, o])), names = new Map(b.map(o => [String(o.name ?? o.label ?? '').toLowerCase(), o])), used = new Set(); const out = a.map(o => { const n = by.get(o.id) || (o.name && names.get(o.name.toLowerCase())); if (!n || used.has(n)) return n ? null : o; used.add(n); return n.patch ? { ...o, ...n, id: o.id } : { ...n, id: o.id }; }).filter(Boolean); return [...out, ...b.filter(o => !used.has(o))]; };

/* ---------- checking a file ---------- */
const LIMIT = 6e6;
const FORMULA_KEYS = new Set(['count', 'max', 'min', 'value', 'cap', 'upto', 'cantrips', 'high', 'hit', 'dmg', 'attack', 'dc', 'hpGain']);
/* Says what is wrong in plain words. "errors" stop the upload, "warnings" are shown. */
export function check(raw, builtIn = () => true) {
  const errors = [], warnings = [];
  if (!isObj(raw)) return { errors: ['This file does not hold character rules.'], warnings };
  const J = JSON.stringify(raw); if (J.length > LIMIT) return { errors: ['This file is too big. The most is 6 MB of text.'], warnings };
  const R = tidy(clone(raw));
  if (R.format && R.format !== FORMAT) errors.push(`This file says it is “${String(R.format).slice(0, 40)}”, but the builder reads “${FORMAT}”.`);
  R.format = FORMAT;
  if (!R.name || typeof R.name !== 'string') errors.push('The rules need a name.');
  if (R.base && !builtIn(R.base)) errors.push(`“${R.base}” is not a game this site has, so the file can’t start from it.`);
  if (!R.base && !R.steps?.length) errors.push('Say which game the rules start from, or list the builder’s own steps.');
  if (!R.base && !R.abilities && !R.skills) warnings.push('The rules have no abilities and no skills. That works, but the sheet will be short.');
  const bad = new Set(), sum = (f, where) => { if (typeof f === 'number' || f == null || typeof f === 'boolean') return; try { compile(f); } catch (e) { bad.add(`${where}: ${e.message}`); } };
  for (const [k, f] of Object.entries(R.vars || {})) sum(f, k);
  const see = (x, where, depth) => {
    if (depth > 24) return; if (Array.isArray(x)) return x.forEach(y => see(y, isObj(y) ? y.name || y.label || where : where, depth + 1)); if (!isObj(x)) return;
    for (const [k, v] of Object.entries(x)) {
      if (FORMULA_KEYS.has(k) && (typeof v === 'string')) { if (!(k === 'attack' && typeof v !== 'string')) sum(v, where); }
      else if ((k === 'add' || k === 'set') && isObj(v)) Object.values(v).forEach(f => sum(f, where));
      else if (k !== 'text') see(v, isObj(v) ? v.name || v.label || where : where, depth + 1);
    }
  };
  for (const k of ['steps', 'lists', 'stats', 'saves', 'tracks', 'attack', 'cast', 'hp', 'rests', 'extend']) see(R[k], k, 0);
  errors.push(...[...bad].slice(0, 12));
  const n = Object.values(R.lists || {}).reduce((s, l) => s + l.length, 0);
  if (R.base && !n && !Object.keys(R.remove || {}).length && !R.skills && !R.steps && !R.extend && !R.conditions && !R.vars && !R.level) warnings.push('The file adds nothing to the game it starts from.');
  return { errors, warnings, rules: R };
}
/* Gives every entry an id and drops what isn't the expected shape, so the builder never meets a surprise. */
export function tidy(R) {
  const TOP = ['format', 'id', 'name', 'short', 'blurb', 'version', 'credits', 'base', 'replace', 'remove', 'people', 'best', 'level', 'abilities', 'skills', 'ranks', 'vars', 'stats', 'saves', 'saveLabel', 'skillLabel', 'tracks', 'steps', 'lists', 'conditions', 'coins', 'startCoins', 'attack', 'cast', 'rests', 'fields', 'check', 'hp', 'exhaustion', 'features', 'extend'];
  for (const k of Object.keys(R)) if (!TOP.includes(k)) delete R[k];
  for (const k of ['skills', 'stats', 'saves', 'tracks', 'steps', 'rests', 'fields', 'features', 'conditions', 'coins', 'people', 'best', 'replace']) if (R[k] != null && !Array.isArray(R[k])) delete R[k];
  for (const k of ['level', 'abilities', 'ranks', 'vars', 'attack', 'cast', 'check', 'hp', 'lists', 'remove', 'startCoins']) if (R[k] != null && !isObj(R[k])) delete R[k];
  const opt = (o, depth = 0) => {
    if (typeof o === 'string') o = { name: o }; if (!isObj(o) || depth > 12) return null;
    o.name = String(o.name ?? o.label ?? o.id ?? '').slice(0, 200); if (!o.name) return null; o.id = String(o.id || slug(o.name) || 'x').replace(/[~/]/g, '_').slice(0, 80);
    for (const k of ['text', 'tag', 'req']) if (o[k] != null) o[k] = String(o[k]);
    if (o.level != null) o.level = +o.level || 0;
    for (const k of ['features', 'tracks', 'choices', 'kits', 'spells', 'picks', 'facts']) if (o[k] != null && !Array.isArray(o[k])) delete o[k];
    for (const k of ['prof', 'add', 'set', 'boost', 'tables', 'words', 'cast', 'weapon', 'armor', 'shield']) if (o[k] != null && !isObj(o[k])) delete o[k];
    if (o.features) o.features = list(o.features, depth + 1); if (o.choices) o.choices = o.choices.map(c => pickTidy(c, depth + 1)).filter(Boolean);
    if (o.spells) o.spells = o.spells.map(s => typeof s === 'string' ? { level: 1, spells: [s] } : isObj(s) ? { level: +s.level || 1, spells: [].concat(s.spells || []).map(String) } : null).filter(Boolean);
    if (o.facts) o.facts = o.facts.filter(f => Array.isArray(f) && f.length === 2).map(f => f.map(String));
    if (o.picks) o.picks = o.picks.filter(p => isObj(p) && p.from && p.id);
    if (o.tracks) o.tracks = o.tracks.filter(isObj).map(t => ({ ...t, id: String(t.id || slug(t.label)), label: String(t.label || t.id || ''), max: t.max ?? 1 }));
    if (o.kits) o.kits = o.kits.filter(isObj).map(k => ({ ...k, items: (Array.isArray(k.items) ? k.items : []).map(i => typeof i === 'string' ? [i, 1] : Array.isArray(i) ? [String(i[0]), +i[1] || 1, ...(isObj(i[2]) ? [i[2]] : [])] : null).filter(Boolean) }));
    for (const [k, t] of Object.entries(o.tables || {})) if (!Array.isArray(t)) delete o.tables[k];
    if (o.cast?.slots && !Array.isArray(o.cast.slots)) delete o.cast.slots;
    return o;
  };
  const pickTidy = (c, depth) => { if (!isObj(c)) return null; c.label = String(c.label || c.id || 'Choose'); c.id = String(c.id || slug(c.label)).replace(/[~/]/g, '_'); if (Array.isArray(c.from)) c.from = list(c.from, depth); else if (c.from != null) c.from = String(c.from); else if (c.as !== 'text') c.as = 'text'; return c; };
  const list = (l, depth = 0) => { const seen = new Map(); return l.map(o => opt(o, depth)).filter(Boolean).map(o => { const n = seen.get(o.id) || 0; seen.set(o.id, n + 1); if (n) o.id += '_' + (n + 1); return o; }); };
  for (const [k, l] of Object.entries(R.lists || {})) if (Array.isArray(l)) R.lists[k] = list(l); else delete R.lists[k];
  if (R.extend) R.extend = (Array.isArray(R.extend) ? R.extend : []).filter(x => isObj(x) && x.list && x.name && x.choice && Array.isArray(x.options)).map(x => ({ list: String(x.list), name: String(x.name), choice: String(x.choice), options: list(x.options) }));
  if (R.skills) R.skills = list(R.skills); if (R.features) R.features = list(R.features);
  if (R.abilities) { if (!Array.isArray(R.abilities.list)) delete R.abilities.list; else R.abilities.list = R.abilities.list.map(a => typeof a === 'string' ? { id: a.slice(0, 3).toUpperCase(), name: a } : a).filter(a => isObj(a) && a.id).map(a => ({ ...a, id: /^[A-Za-z]\w*$/.test(a.id) ? a.id : slug(a.id).replace(/^\d/, 'a$&') || 'a', name: String(a.name || a.id) })); if (!R.abilities.list && !R.base) delete R.abilities; if (R.abilities?.methods && !Array.isArray(R.abilities.methods)) delete R.abilities.methods; }
  if (R.steps) R.steps = R.steps.filter(isObj).map(s => ({ ...s, label: String(s.label || s.id || 'Step'), id: String(s.id || slug(s.label)), ...(Array.isArray(s.choices) ? { choices: s.choices.map(c => pickTidy(c, 1)).filter(Boolean) } : { choices: undefined }), ...(isObj(s.main) ? {} : { main: undefined }) }));
  for (const k of ['stats', 'saves', 'tracks', 'fields', 'rests']) if (R[k]) R[k] = R[k].filter(isObj).map(x => ({ ...x, id: String(x.id || slug(x.label || x.name)), ...(k === 'saves' ? { name: String(x.name || x.label || x.id) } : { label: String(x.label || x.name || x.id) }) }));
  if (R.conditions) R.conditions = R.conditions.map(c => Array.isArray(c) ? [String(c[0]), String(c[1] || '')] : isObj(c) ? [String(c.name), String(c.text || '')] : [String(c), '']);
  if (R.coins) R.coins = R.coins.map(c => Array.isArray(c) ? [slug(c[0]) || 'coin', String(c[1] || c[0])] : [slug(c), String(c)]);
  return R;
}
