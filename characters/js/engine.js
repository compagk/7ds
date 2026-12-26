/* Works out a character from a game's rules and the player's picks. Knows no game by name: everything comes from
   the rules file (see characters/README.md). compute() is pure, so the same code runs on the sheet, in the
   builder and in the tests. */
import { calc, fill } from './formula.js';

export const slug = s => String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const arr = v => v == null ? [] : Array.isArray(v) ? v : [v];
const own = (o, k) => o && Object.hasOwn(o, k) ? o[k] : undefined;

/* ---------- lists ---------- */
const indexes = new WeakMap();
const indexOf = list => {
  let ix = indexes.get(list);
  if (!ix || ix.n !== list.length) { ix = { n: list.length, id: new Map(list.map(o => [o.id, o])), name: new Map(list.map(o => [String(o.name).toLowerCase(), o])) }; indexes.set(list, ix); }
  return ix;
};
export const listOf = (R, from) => Array.isArray(from) ? from : from === 'skills' ? R.skills || [] : from === 'abilities' ? R.abilities?.list || [] : own(R.lists, from) || [];
export const byId = (R, from, id) => indexOf(listOf(R, from)).id.get(id);
export const byName = (R, from, name) => indexOf(listOf(R, from)).name.get(String(name || '').toLowerCase());

export const blank = (R, extra = {}) => ({ id: 'c' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4), system: R.id, v: 1, name: '', level: R.level?.min ?? 1, people: '', portrait: '', picks: {}, abil: {}, abilMethod: R.abilities?.methods?.[0]?.id || 'own', fields: {}, gear: [], coins: {}, hp: null, temp: 0, conditions: [], tracks: {}, xp: 0, notes: '', extra: {}, ...extra });

/* Does an option fit a choice's "where"? Values may be a word, several words, "$name" (something the character
   collected, such as their magic tradition or ancestry tags) or {min, max} sums. */
function fits(o, where, st, get) {
  for (const [k, want] of Object.entries(where || {})) {
    const has = arr(o[k]);
    if (want && typeof want === 'object' && !Array.isArray(want)) { const n = +(has[0] ?? 0); if (want.min != null && n < calc(want.min, get) || want.max != null && n > calc(want.max, get)) return false; continue; }
    const any = arr(want).flatMap(w => typeof w === 'string' && w[0] === '$' ? (w === '$tags' ? [...st.tags] : [...(st.words[w.slice(1)] || [])]) : [w]);
    if (!any.some(w => has.includes(w))) return false;
  }
  return true;
}

function walk(R, ch, level, prev) {
  const bag = () => Object.create(null), st = { level, visits: 0, prof: bag(), from: bag(), fixed: bag(), raises: [], adds: bag(), sets: bag(), boosts: [], tables: bag(), tracks: [], features: [], choices: [], casts: [], spells: [], brew: [], tags: new Set(), words: bag(), tools: [], languages: [], expand: new Set(), castLists: [], unarmed: [], kits: [], chosen: bag() };
  const get = prev || (n => n === 'level' ? level : 0);
  const give = (key, rank, path) => { if (rank > (st.prof[key] || 0)) st.prof[key] = rank; (st.from[key] ||= []).push(path); };
  function visit(o, path, where, depth, step) {
    if (!o || depth > 12 || st.visits++ > 6000) return;
    for (const [k, r] of Object.entries(o.prof || {})) { give(k, typeof r === 'number' ? r : calc(r, get), path); if (r === 1) st.fixed[k] = (st.fixed[k] || 0) + 1; }
    for (const [k, f] of Object.entries(o.add || {})) (st.adds[k] ||= []).push(f);
    for (const [k, f] of Object.entries(o.set || {})) (st.sets[k] ||= []).push(f);
    for (const [k, n] of Object.entries(o.boost || {})) st.boosts.push({ ability: k, amount: n, cap: o.cap });
    Object.assign(st.tables, o.tables || {});
    for (const t of arr(o.tags)) st.tags.add(t);
    for (const [k, v] of Object.entries(o.words || {})) (st.words[k] ||= new Set()).add(v);
    for (const t of o.tracks || []) if ((t.level || 0) <= level && !st.tracks.some(x => x.id === t.id)) st.tracks.push(t);
    st.tools.push(...arr(o.tools)); st.languages.push(...arr(o.languages)); st.castLists.push(...arr(o.castLists));
    for (const n of arr(o.expand)) st.expand.add(n);
    if (o.unarmed) st.unarmed.push(o.unarmed);
    if (o.cast) st.casts.push({ ...o.cast, path });
    if (o.kits || o.kitText) st.kits.push({ path, name: o.name, kits: o.kits || [], text: o.kitText });
    for (const s of o.spells || []) if ((s.level || 1) <= level) st.spells.push({ source: o.name, names: arr(s.spells) });
    for (const p of o.picks || []) { const x = byId(R, p.from, p.id); if (x) { if (x.name !== o.name) st.features.push({ ...x, level: 1, source: o.name, path: `${path}/${p.id}` }); visit(x, `${path}/${p.id}`, o.name, depth + 1, step); } }
    for (const f of o.features || []) if ((f.level || 1) <= level) { st.features.push({ ...f, level: f.level || 1, source: where || o.name, path: `${path}/${f.id}` }); visit(f, `${path}/${f.id}`, where || o.name, depth + 1, step); }
    for (const c of o.choices || []) choose(c.step ? c : { ...c, step }, `${path}/${c.id}`, o.name, depth, o.cap);
  }
  function choose(c, path, source, depth, cap) {
    if ((c.level || 0) > level) return;
    const picked = arr(own(ch.picks, path));
    if (c.as === 'text') { st.choices.push({ ...c, path, source, count: 1, picks: picked, optional: c.optional !== false }); return; }
    const count = c.count == null ? 1 : prev ? Math.max(0, Math.floor(calc(c.count, get))) : 99;
    const known = c.from === 'skills' || c.from === 'abilities' || Array.isArray(c.from) || own(R.lists, c.from);
    const rec = { ...c, path, source, count, picks: picked.slice(0, count), loaded: !!known };
    st.choices.push(rec);
    for (const [i, id] of rec.picks.entries()) {
      const key = (c.prefix || '') + id;
      if (c.as === 'prof') give(key, c.rank || 1, path);
      else if (c.as === 'raise') st.raises.push({ key, path, level: c.level || 1, cap: c.cap, n: c.amount || 1 });
      else if (c.as === 'boost') st.boosts.push({ ability: id, amount: c.amount ?? 1, cap: c.cap ?? cap });
      else if (c.as !== 'note') { const o = byId(R, c.from, id); if (o) { const p = `${path}/${id}` + (rec.picks.indexOf(id) < i ? `~${i}` : ''); (st.chosen[path] ||= []).push(o); if (o.text && !c.big) st.features.push({ ...o, features: undefined, level: c.level || 1, source, path: p, picked: c.label, spell: o.kind === 'spell' }); visit(o, p, o.name, depth + 1, c.step); } }
    }
  }
  for (const s of R.steps || []) { if (s.main) choose({ id: s.id, step: s.id, big: true, ...s.main }, s.id, '', 0); for (const c of s.choices || []) choose({ step: s.id, ...c }, `${s.id}/${c.id}`, s.label, 0); }
  visit({ name: R.name, tracks: R.tracks, features: R.features, tables: R.tables }, 'rules', '', 0);
  /* skill points spent by hand (R.buy); a weapon skill is also the training with those weapons */
  if (R.buy) for (const [k, n] of Object.entries(ch.ranks || {})) if (+n > 0) { give('skill.' + k, +n, 'ranks'); give('weapon.' + k, +n, 'ranks'); }
  /* things the GM gave this character (campaigns, Homebrew) */
  for (const [i, x] of (Array.isArray(ch.homebrew) ? ch.homebrew : []).entries()) if (x?.name) {
    st.features.push({ id: 'hb' + i, name: x.name, text: x.text || '', level: 1, source: 'From your GM', path: 'homebrew/' + i, brew: x });
    if (x.kind === 'item' && !ch.hbState?.[x.id]?.off) { if (+x.ac) (st.adds.ac ||= []).push(+x.ac); if (+x.save) (st.adds.saves ||= []).push(+x.save); if (x.die) st.brew.push(x); }
  }
  return st;
}

/* ---------- abilities ---------- */
function abilities(R, ch, st) {
  const A = R.abilities, out = {}; if (!A) return out;
  for (const a of A.list) {
    const v = A.fixed ? null : ch.abil?.[a.id]; let score = Number.isFinite(+v) && v !== '' && v != null ? +v : A.base ?? 0;
    out[a.id] = { base: score, score };
  }
  const steps = [...st.boosts].sort((a, b) => (a.amount < 0 ? 0 : 1) - (b.amount < 0 ? 0 : 1));
  for (const b of steps) { const x = out[b.ability]; if (!x) continue; const n = A.half != null && b.amount > 0 && x.score >= A.half ? b.amount / 2 : b.amount, cap = b.cap ?? A.cap ?? Infinity; x.score = n > 0 ? Math.max(x.score, Math.min(cap, x.score + n)) : x.score + n; }
  for (const x of Object.values(out)) x.mod = A.style === 'score' ? Math.floor((x.score - 10) / 2) : Math.floor(x.score);
  return out;
}

/* ---------- gear ---------- */
export function resolveItem(R, g) {
  const base = (g.ref && byId(R, 'gear', g.ref)) || byName(R, 'gear', g.item) || null;
  return { ...(base || {}), name: g.item || base?.name || '', weapon: g.weapon || base?.weapon, armor: g.armor || base?.armor, shield: g.shield || base?.shield, base };
}

export function compute(R, ch) {
  const level = R.level ? Math.max(R.level.min ?? 1, Math.min(R.level.max ?? 99, Math.floor(+ch.level || 0) || (R.level.min ?? 1))) : 1;
  let st = walk(R, ch, level, null), out;
  for (let pass = 0; pass < 4; pass++) {
    out = evaluate(R, ch, level, st);
    const next = walk(R, ch, level, out.get), sign = s => s.choices.map(c => c.path + c.count).join(), same = sign(next) === sign(st);
    st = next; if (same) break;
  }
  out = evaluate(R, ch, level, st);
  return finish(R, ch, level, st, out);
}

function evaluate(R, ch, level, st) {
  const ab = abilities(R, ch, st), prof = Object.assign(Object.create(null), st.prof);
  const memo = new Map(), busy = new Set();
  const gear = (ch.gear || []).map((g, i) => ({ i, g, x: resolveItem(R, g) }));
  const armor = gear.find(e => e.g.worn && e.x.armor)?.x, shield = gear.find(e => e.g.worn && e.x.shield)?.x;
  for (const r of [...st.raises].sort((a, b) => a.level - b.level)) { const cap = r.cap != null ? calc(r.cap, n => n === 'level' ? r.level : 0) : (R.ranks?.names?.length || 99) - 1; if ((prof[r.key] || 0) < cap) prof[r.key] = Math.min(cap, (prof[r.key] || 0) + r.n); }
  const rankValue = (rank, more = {}) => calc(R.ranks?.value ?? 'rank', n => n === 'rank' ? rank : n in more ? more[n] : get(n));
  const bonus = k => (st.adds[k] || []).reduce((n, f) => n + calc(f, get), 0) + (+ch.extra?.[k] || 0);
  function find(n) {
    if (n === 'level') return level;
    if (n === 'dups') return Object.entries(st.fixed).filter(([k]) => k.startsWith('skill.')).reduce((s, [, x]) => s + Math.max(0, x - 1), 0);
    if (n === 'key') return st.words.key ? Math.max(...[...st.words.key].map(k => ab[k]?.mod || 0)) : 0;
    if (own(ab, n)) return ab[n].mod;
    if (n.endsWith('.score')) return ab[n.slice(0, -6)]?.score || 0;
    if (n.startsWith('bonus.')) return bonus(n.slice(6));
    if (n.startsWith('rank.')) return prof[n.slice(5)] || 0;
    if (n.startsWith('trained.')) return rankValue(prof[n.slice(8)] || 0);
    if (n.startsWith('skill.')) return skill(n.slice(6));
    if (n.startsWith('save.')) { const s = (R.saves || []).find(x => x.id === n); return s ? save(s) : 0; }
    if (n.startsWith('armor.')) {
      const a = armor?.armor, k = n.slice(6); if (k === 'worn') return a ? 1 : 0; if (k === 'prof') return rankValue(prof['armor.' + (a?.group || 'none')] || 0); if (k === 'rank') return prof['armor.' + (a?.group || 'none')] || 0;
      return !a ? (k === 'dex' ? 99 : 0) : ['light', 'medium', 'heavy'].includes(k) ? +(a.group === k) : +(a[k] === true ? 1 : a[k] || 0) + (k === 'base' ? +(gear.find(e => e.x === armor)?.g.bonus || 0) : 0);
    }
    if (n === 'shield.ac') return shield ? (shield.shield.ac || 0) + (+gear.find(e => e.x === shield).g.bonus || 0) : 0;
    if (own(st.tables, n)) return +st.tables[n][level - 1] || 0;
    const sets = st.sets[n], base = own(R.vars, n);
    if (sets) return Math.max(...sets.map(f => calc(f, get)), ...(R.best?.includes(n) ? [calc(base, get)] : []));
    return base != null ? calc(base, get) : 0;
  }
  function get(n) { if (memo.has(n)) return memo.get(n); if (busy.has(n)) return 0; busy.add(n); const v = find(n); busy.delete(n); memo.set(n, v); return v; }
  function skill(id) { const s = (R.skills || []).find(x => x.id === id); if (!s) return 0; const rank = prof['skill.' + id] || 0; return (s.ability ? get(s.ability) : 0) + rankValue(rank) + (R.ranks?.skill ? calc(R.ranks.skill, n => n === 'rank' ? rank : get(n)) : 0) + bonus('skill.' + id) + bonus('skills') + (s.value ? calc(s.value, get) : 0); }
  function save(s) { const rank = prof[s.id] || 0, value = rankValue(rank), base = s.ability ? get(s.ability) : 0; return calc(s.value ?? 'base + value', n => n === 'value' ? value : n === 'rank' ? rank : n === 'base' ? base : get(n)) + bonus(s.id); }
  return { ab, prof, get, rankValue, gear, armor, shield, save, skill };
}

const signed = n => (n >= 0 ? '+' : '') + n;
/* R.buy: {budget, max, basic}: skills bought with points; a skill may cost 2 a rank (cost) or need a rank (basic). */
export function skillPoints(R, ch) {
  const B = R.buy, n = s => Math.max(0, Math.min(99, Math.floor(+ch.ranks?.[s.id] || 0))), spent = (R.skills || []).reduce((t, s) => t + n(s) * (s.cost || 1), 0);
  return { ...B, step: R.steps.find(s => s.kind === 'buy')?.id || 'skills', spent, left: Math.max(0, B.budget - spent), low: (R.skills || []).filter(s => s.basic && n(s) < (B.basic || 0)).length };
}

function finish(R, ch, level, st, E) {
  const { ab, prof, get, rankValue, gear } = E, die = R.check?.dice || '1d20';
  const check = n => R.check?.kind === 'pool' ? null : `${die}${n >= 0 ? '+' : ''}${n}`;
  const roll = (n, custom) => R.check?.kind === 'pool' && n <= 0 ? R.check.none || null : custom ? fill(custom, k => k === 'n' ? n : k === 'n0' ? Math.max(1, n) : get(k)) : check(n);
  const skills = (R.skills || []).map(s => { const value = get('skill.' + s.id), rank = prof['skill.' + s.id] || 0; return { ...s, value, rank, roll: roll(value, R.check?.skill) }; });
  const saves = (R.saves || []).map(s => { const value = get(s.id); return { ...s, value, rank: prof[s.id] || 0, roll: roll(value, s.roll || R.check?.save) }; });
  const stats = (R.stats || []).map(s => { const value = calc(s.value, get); return { ...s, value, text: s.text ? fill(s.text, get) : null, roll: s.roll ? roll(value, s.roll === true ? null : s.roll) : null }; });

  /* attacks: everything in hand, then fists */
  const attacks = [], A = R.attack;
  if (A) {
    for (const { g, x } of gear) {
      const w = x.weapon; if (!w || !g.worn) continue;
      const id = x.base?.id || slug(x.name), rank = Math.max(prof['weapon.' + id] || 0, prof['weapon.' + (w.group || 'simple')] || 0), names = arr(A.best || ['STR', 'DEX']);
      const wmod = w.ability === 'best' ? Math.max(...names.map(get)) : w.ability ? get(w.ability) : 0;
      const local = { wmod, dmod: w.damage != null ? (w.damage === 'best' ? wmod : w.damage === 'half' ? Math.floor(get('STR') / 2) : get(w.damage)) : wmod, value: rankValue(rank), wrank: rank, wbonus: +g.bonus || 0, wranged: w.ranged ? 1 : 0 }, at = n => own(local, n) ?? get(n);
      const hit = calc(A.hit, at), plus = calc(A.dmg, at), dice = g.dice || w.dice;
      attacks.push({ name: x.name, hit, roll: A.auto ? null : A.roll ? fill(A.roll, at) : check(hit), damage: dice ? dice + (plus ? (plus > 0 ? '+' : '') + plus : '') : String(Math.max(0, plus)), dice, plus, type: w.type, range: w.range, props: w.props || [], trained: rank > 0, alt: w.two ? `${w.two}${plus ? (plus > 0 ? '+' : '') + plus : ''}` : '' });
    }
    for (const b of st.brew) {
      const names = String(b.ability || 'STR/DEX').split('/').filter(a => own(ab, a)), wmod = names.length ? Math.max(...names.map(get)) : 0, rank = Math.max(1, prof['weapon.simple'] || 0), local = { wmod, dmod: wmod, value: rankValue(rank), wrank: rank, wbonus: +b.bonus || 0, wranged: 0 }, at = n => own(local, n) ?? get(n), hit = calc(A.hit, at), plus = calc(A.dmg, at);
      attacks.push({ name: b.name, hit, roll: A.auto ? null : check(hit), damage: b.die + (plus ? (plus > 0 ? '+' : '') + plus : ''), dice: b.die, plus, type: b.dtype || '', props: b.props ? [b.props] : [], trained: true, brew: true });
    }
    const u = st.unarmed.at(-1) || A.unarmed;
    if (u) { const hit = calc(u.hit, get), plus = calc(u.dmg, get), dice = u.dice ? fill(u.dice, get) : ''; attacks.push({ name: u.name || A.unarmed?.name || 'Unarmed strike', hit, roll: A.auto ? null : check(hit), damage: dice ? dice + (plus ? (plus > 0 ? '+' : '') + plus : '') : String(Math.max(1, plus)), dice, plus, type: u.type || A.unarmed?.type || '', props: u.props || [], trained: true }); }
  }

  /* spellcasting */
  const casts = [], choices = [...st.choices];
  for (const c of st.casts) {
    const row = c.slots ? c.slots[level - 1] || [] : [], mod = c.ability ? get(c.ability) : 0, value = rankValue(prof['cast.' + c.id] ?? prof.cast ?? 0), at = n => n === 'castmod' ? mod : n === 'castprof' ? value : get(n);
    const high = c.high ? calc(c.high, get) : row.reduce((m, n, i) => n ? i + 1 : m, 0), lists = [...arr(c.where?.lists), ...st.castLists];
    const base = { step: 'spells', from: c.from || 'spells', source: c.name, as: 'pick', loaded: !!own(R.lists, c.from || 'spells'), hint: c.hint }, more = [];
    const add = (id, label, count, rank) => { const path = `cast/${c.id}/${id}`; count = Math.max(0, count); if (count) more.push({ ...base, id, path, label, count, picks: arr(own(ch.picks, path)).slice(0, count), where: { ...c.where, ...(lists.length ? { lists } : {}), rank } }); };
    add('cantrips', R.cast?.cantrip || 'Cantrips', Math.floor(calc(c.cantrips ?? 0, get)), 0);
    if (c.perRank) row.forEach((n, i) => add('r' + (i + 1), `${R.cast?.level || 'Rank'} ${i + 1} spells`, n ? Math.max(1, n + (c.extra || 0)) : 0, { min: 1, max: i + 1 }));
    else if (high) add('spells', c.label || 'Spells', Math.floor(calc(c.spells ?? 0, get)), { min: 1, max: high });
    choices.push(...more);
    casts.push({ ...c, mod, attack: calc(R.cast?.attack ?? 'castmod', at), dc: calc(R.cast?.dc ?? '10+castmod', at), high, slots: row.map((n, i) => ({ rank: i + 1, n, id: `slot.${c.id}.${i + 1}` })).filter(s => s.n), picks: more.flatMap(m => m.picks), choices: more });
  }
  const atk = casts.map(c => c.attack); for (const c of casts) c.roll = check(c.attack);

  const tracks = st.tracks.map(t => ({ ...t, max: Math.max(0, Math.floor(calc(t.max, get))), dice: t.dice ? fill(t.dice, get) : null, value: ch.tracks?.[t.id] })).filter(t => t.max > 0)
    .map(t => { const used = Math.max(0, Math.min(t.max, +(t.value ?? (t.start != null && !t.up ? t.max - t.start : 0)) || 0)); return { ...t, used, left: t.up ? used : t.max - used }; });
  const hpMax = R.hp ? Math.max(1, Math.floor(calc(R.hp.max, get))) : null, hp = hpMax == null ? null : Math.max(0, Math.min(ch.hp == null ? hpMax : +ch.hp || 0, hpMax));

  /* what is still open */
  const picksOf = c => c.as === 'text' ? c.picks.filter(Boolean) : c.picks.filter(id => !c.loaded || byId(R, c.from, id));
  const room = c => c.as !== 'prof' || c.from !== 'skills' || c.has || (R.skills || []).some(s => (prof[(c.prefix || '') + s.id] || 0) < (c.rank || 1));
  const todo = choices.filter(c => !c.optional && c.count && picksOf(c).length < c.count && room(c)).map(c => ({ step: c.step, path: c.path, label: c.label, missing: c.count - picksOf(c).length }));
  if (R.abilities && !R.abilities.fixed && !R.abilities.ready && R.abilities.list.some(a => ch.abil?.[a.id] == null)) todo.push({ step: 'abilities', path: 'abil', label: R.abilities.label || 'Ability scores', missing: 1 });
  const features = st.features.map(f => ({ ...f, now: f.now ? fill(f.now, get) : null }));
  /* style "die": the ability is a die, and what is added for it (add: {STR: 1}) goes on top of the roll */
  if (R.abilities?.style === 'die') for (const a of R.abilities.list) ab[a.id].plus = get('bonus.' + a.id);
  const buy = R.buy ? skillPoints(R, ch) : null; if (buy && (buy.left || buy.low)) todo.push({ step: buy.step, path: 'ranks', label: buy.low ? 'Basic skills' : 'Skill points', missing: buy.low || buy.left });
  const D = { R, level, buy, abilities: (R.abilities?.list || []).map(a => ({ ...a, ...ab[a.id], roll: R.abilities.roll === false || (R.abilities.style === 'die' && !ab[a.id].score) ? null : roll(ab[a.id].mod, R.abilities.roll) + (R.abilities.style === 'die' && ab[a.id].plus ? signed(ab[a.id].plus) : ''), shown: R.abilities.style === 'die' ? !ab[a.id].score ? '–' : 'd' + ab[a.id].score + (ab[a.id].plus ? signed(ab[a.id].plus) : '') : null })), prof, from: st.from, skills, saves, stats, attacks, casts, tracks, features, choices, todo, spells: st.spells, tools: [...new Set(st.tools)], languages: [...new Set(st.languages)], kits: st.kits, hpMax, hp, gear, get, chosen: st.chosen, st, words: st.words, tags: st.tags, spellAttack: atk.length ? Math.max(...atk) : null };
  D.people = (R.people || []).map(s => st.chosen[s]?.[0]?.name).filter(Boolean).join(' ');
  return D;
}

/* The options a choice offers now, each with why it can't be picked (or nothing). */
export function options(R, ch, D, c) {
  const taken = new Set(Array.isArray(c.from) ? [] : D.choices.filter(x => x.from === c.from && x.path !== c.path && x.as !== 'prof' && x.as !== 'boost' && x.as !== 'raise' && x.as !== 'note').flatMap(x => x.picks));
  const upto = c.upto != null ? calc(c.upto, D.get) : D.level, where = { ...c.where };
  const out = listOf(R, c.from).filter(o => (!c.only || c.only.includes(o.id)) && (fits(o, where, D.st, D.get) || (c.where?.lists && D.st.expand.has(o.name) && fits(o, { rank: where.rank }, D.st, D.get)))).map(o => {
    const mine = c.picks.filter(p => p === o.id).length, key = (c.prefix || '') + o.id; let no = '';
    if (c.apart && !mine && (D.from[key] || []).some(p => p !== c.path)) no = 'Already rated';
    else if ((o.level || 0) > upto && !c.big) no = `From level ${o.level}`;
    else if (c.has && !mine && (D.prof[key] || 0) < c.has) no = 'Not trained in this yet';
    else if (c.as === 'prof' && !mine && (D.prof[key] || 0) >= (c.rank || 1)) no = 'You already have this';
    else if (c.as === 'raise' && c.cap != null && (D.prof[key] || 0) >= calc(c.cap, n => n === 'level' ? c.level || 1 : D.get(n))) no = 'As high as it goes now';
    else if (!c.as && !mine && taken.has(o.id) && !o.repeat) no = 'Already picked';
    return { o, mine, no };
  }).filter(x => !(x.no && x.no.startsWith('From level') && c.hideHigh !== false && !x.mine && listOf(R, c.from).length > 200));
  /* "Pick Arcana or Society", but you have both: then it is any skill. */
  return c.as === 'prof' && c.only && c.from === 'skills' && !c.has && !c.picks.length && out.length && out.every(x => x.no) ? options(R, ch, D, { ...c, only: null }) : out;
}

/* Setting a pick; clears picks that hung below the option that went away. */
export function pick(ch, c, id) {
  const now = arr(ch.picks[c.path]).slice(0, c.count === 99 ? undefined : c.count), many = c.repeat || c.as === 'raise', has = now.includes(id); let next;
  if (has && !many) next = now.filter(x => x !== id);
  else if (c.count === 1) next = [id];
  else if (now.length >= c.count) return false;
  else next = [...now, id];
  for (const x of now) if (!next.includes(x)) drop(ch, `${c.path}/${x}`);
  if (next.length) ch.picks[c.path] = next; else delete ch.picks[c.path];
  return true;
}
export function unpick(ch, c, id) { const now = arr(ch.picks[c.path]), i = now.lastIndexOf(id); if (i < 0) return; now.splice(i, 1); if (!now.includes(id)) drop(ch, `${c.path}/${id}`); if (now.length) ch.picks[c.path] = now; else delete ch.picks[c.path]; }
const drop = (ch, path) => { for (const k of Object.keys(ch.picks)) if (k === path || k.startsWith(path + '/') || k.startsWith(path + '~')) delete ch.picks[k]; };

/* What the campaign pages need to know without loading the rules: written with every save. */
export function summary(R, ch, D) {
  const s = id => D.stats.find(x => x.id === id)?.value;
  return { g: R.short || R.name, d20: (R.check?.dice || '1d20') === '1d20' && R.check?.kind !== 'pool', hpMax: D.hpMax, hpLabel: R.hp?.label, ac: s('ac') ?? null, init: D.stats.find(x => x.id === 'init')?.value ?? null, initRoll: D.stats.find(x => x.id === 'init')?.roll || null, passive: s('passive') ?? null, prof: s('prof') ?? null, level: R.level ? D.level : null,
    abilities: D.abilities.map(a => [a.id, a.name, a.score, a.shown || a.mod, a.roll]), stats: D.stats.map(x => [x.label, x.text ?? (x.plus || x.roll ? (x.value >= 0 ? '+' : '') : '') + x.value + (x.unit ? ' ' + x.unit : ''), x.roll]),
    saves: D.saves.map(x => [x.name, x.value, x.roll, x.rank]), skills: D.skills.map(x => [x.name, x.value, x.roll, x.rank]), attacks: D.attacks.slice(0, 12).map(a => [a.name, a.hit, a.roll, a.damage, a.type || '']), casts: D.casts.map(c => [c.name, c.dc, c.attack]), coins: (R.coins || []).map(c => [c[0], c[1]]) };
}
