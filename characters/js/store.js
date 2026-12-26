/* Characters and rules files: in the person's account when signed in, on this device otherwise.
   Characters share the "characters" table with 7 Deadly Seas; data.system says which game one belongs to
   (none = 7 Deadly Seas, which this page lists and can delete, but never edits). */
import { sb, S, q, esc, confirmBox } from '../../campaigns/js/core.js';
import { FORMAT } from './rulesfile.js';

const GUEST = 'pp-chars', LOCAL_RULES = 'pp-rules', UNSAVED = 'pp-unsaved';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
// (the database hands back the same thing with its keys in another order)
const plain = x => Array.isArray(x) ? x.map(plain) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, plain(x[k])])) : x;
export const same = (a, b) => a === b || JSON.stringify(plain(a)) === JSON.stringify(plain(b));
export const guest = () => !S.user;

/* What this device changed since it last heard from the server, over everything the server has (such as hit points
   or rewards from the GM). */
export function merge3(base, mine, theirs) {
  if (!base) return { ...theirs, ...mine };
  const out = {}; for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) { const v = same(mine[k], base[k]) ? (k in theirs ? theirs[k] : mine[k]) : mine[k]; if (v !== undefined) out[k] = v; }
  return out;
}

export async function start() {
  const { data } = await sb.auth.getSession(); S.user = data?.session?.user || null;
  if (S.user) retry().catch(console.warn);
}

/* ---------- characters ---------- */
// What the server had when this page last heard from it, and which version of the character that was.
const bases = new Map(), seen = new Map();
const heard = (id, r) => { bases.set(id, structuredClone(r.data)); seen.set(id, r.version); };
export async function list() {
  if (guest()) return Object.values(read(GUEST, {})).map(row).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const rows = await q(sb.from('characters').select('id,name,updated_at,system:data->>system,people:data->>people,level:data->>level,portrait:data->>portrait,lost:data->sum->>g').eq('owner', S.user.id).order('updated_at', { ascending: false }));
  return rows.map(r => ({ id: r.id, name: r.name, system: r.system || '7ds', people: r.people, level: +r.level || null, portrait: r.portrait, game: r.lost, at: r.updated_at }));
}
const row = c => ({ id: c.id, name: c.name, system: c.system, people: c.people, level: c.level, portrait: c.portrait, game: c.sum?.g, at: c.at });
export async function load(id) {
  if (guest()) return read(GUEST, {})[id] || null;
  const r = await q(sb.from('characters').select('data,version').eq('owner', S.user.id).eq('id', id).maybeSingle()), kept = read(UNSAVED, {})[S.user.id + id];
  if (r) heard(id, r);
  if (kept) return r ? merge3(kept.base, kept.data, r.data) : kept.data;
  return r?.data || null;
}
/* Saves now. Answers with the character as stored, which may hold changes from the GM. */
export async function save(ch) {
  const data = JSON.parse(JSON.stringify(ch));
  if (guest()) { const all = read(GUEST, {}); all[ch.id] = { ...data, at: new Date().toISOString() }; if (!put(GUEST, all)) throw new Error('This device has no room left to save. Sign in to save to your account.'); return data; }
  const key = S.user.id + ch.id, wait = read(UNSAVED, {}), base = bases.get(ch.id) || wait[key]?.base || null;
  const rest = u => { const w = read(UNSAVED, {}); if (u) w[key] = u; else delete w[key]; put(UNSAVED, w); };
  try {
    let out, done = null;
    for (let i = 0; !done; i++) {
      if (i > 6) throw new Error('Someone else keeps changing this character. Try again in a moment.');
      const mine = () => sb.from('characters'), now = await q(mine().select('data,version').eq('owner', S.user.id).eq('id', ch.id).maybeSingle());
      // Deleted in another tab or on another device: saving must not bring it back.
      if (!now && base) throw Object.assign(new Error('This character was deleted. You can bring it back from the Characters page.'), { gone: true });
      out = now ? merge3(base, data, now.data) : data; const v = { name: out.name || '', data: out, updated_at: new Date().toISOString() };
      // Only over the version just read: a change by the GM in between is read again, never lost.
      done = await q(now ? mine().update(v).eq('owner', S.user.id).eq('id', ch.id).eq('version', now.version).select('version').maybeSingle() : mine().insert({ owner: S.user.id, id: ch.id, ...v }).select('version').maybeSingle());
    }
    heard(ch.id, { data: out, version: done.version }); if (wait[key]) rest(null); return out;
  } catch (e) { rest(e.gone ? null : { base, data }); throw e; }
}
async function retry() { for (const [k, u] of Object.entries(read(UNSAVED, {}))) if (k.startsWith(S.user.id)) { const now = await q(sb.from('characters').select('data').eq('owner', S.user.id).eq('id', u.data.id).maybeSingle()); if (now) bases.set(u.data.id, u.base || now.data); await save(u.data); } }
export async function remove(id) {
  if (guest()) { const all = read(GUEST, {}); delete all[id]; put(GUEST, all); return; }
  await q(sb.from('characters').delete().eq('owner', S.user.id).eq('id', id)); const w = read(UNSAVED, {}); delete w[S.user.id + id]; put(UNSAVED, w); bases.delete(id); seen.delete(id);
}
/* Asks first, and says which campaigns the character plays in. Answers whether it was deleted. */
export async function askRemove(c, before) {
  const plays = guest() ? [] : (await q(sb.rpc('my_campaigns')).catch(() => [])).filter(x => x.character?.id === c.id).map(x => `<b>${esc(x.name)}</b>`);
  const text = `<b>${esc(c.name || 'This character')}</b> will be deleted.${plays.length ? ` It also leaves ${plays.join(' and ')}, where you can then choose another character.` : ''} ${guest() ? 'This can’t be undone.' : 'If you change your mind, you can bring it back from the Characters page.'}`;
  if (!await confirmBox(text, 'Delete', true)) return false;
  await before?.(); await remove(c.id); return true;
}
/* Characters this person deleted, newest first. The database keeps the last version of each. */
export async function deleted() {
  if (guest()) return [];
  const [old, now] = await Promise.all([q(sb.from('character_history').select('id,char_id,saved_at,name:data->>name,people:data->>people,level:data->>level,system:data->>system').eq('owner', S.user.id).eq('reason', 'deleted').order('saved_at', { ascending: false }).limit(200)), q(sb.from('characters').select('id').eq('owner', S.user.id))]);
  const skip = new Set(now.map(r => r.id));
  return old.filter(r => !skip.has(r.char_id) && skip.add(r.char_id));
}
export const restore = historyId => q(sb.rpc('restore_character', { p_history: historyId }));

/* Calls fn with the stored character whenever someone else (the GM, another device) changes it. */
export function watch(id, fn) {
  if (guest()) return () => {};
  const c = sb.channel('char-' + id).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'characters', filter: 'owner=eq.' + S.user.id }, p => {
    // News can be late: anything not newer than what this page saved or read last is old.
    if (p.new?.id !== id || !p.new.data || p.new.version <= (seen.get(id) || 0)) return; const base = bases.get(id); heard(id, p.new); if (same(base, p.new.data)) return; fn(mine => merge3(base, mine, p.new.data));
  }).subscribe();
  return () => sb.removeChannel(c);
}
export const guestCount = () => Object.keys(read(GUEST, {})).length;
export async function adoptGuest() { const all = read(GUEST, {}); for (const c of Object.values(all)) { delete c.at; await save(c); delete all[c.id]; put(GUEST, all); } }

/* ---------- a GM's own rules ----------
   system 'own:<id>'. In the account they live in the table "rulesets", where a campaign that uses them lets its
   players read them. Without an account (or before that table exists) they stay on this device. */
let table = null;
const missing = e => /rulesets|schema cache|does not exist|PGRST205/i.test(e?.message || '');
async function cloudRules(fn, other) { if (guest() || table === false) return other(); try { const r = await fn(); table = true; return r; } catch (e) { if (!missing(e)) throw e; table = false; return other(); } }
export const rulesOnline = () => table === true;
const localList = () => Object.entries(read(LOCAL_RULES, {})).map(([id, r]) => ({ id, name: r.name, base: r.base, at: r.at, mine: true, local: true }));
export const rulesList = () => cloudRules(async () => [...(await q(sb.from('rulesets').select('id,name,owner,updated_at,base:data->>base').order('updated_at', { ascending: false }))).map(r => ({ id: r.id, name: r.name, base: r.base, at: r.updated_at, mine: r.owner === S.user.id })), ...localList()], async () => localList());
export async function rulesLoad(id) {
  const here = read(LOCAL_RULES, {})[id]; if (here) return here.data;
  return cloudRules(async () => (await q(sb.from('rulesets').select('data').eq('id', id).maybeSingle()))?.data || null, async () => null);
}
export async function rulesSave(data, id) {
  data = { ...data, format: FORMAT };
  const here = () => { const all = read(LOCAL_RULES, {}); id ||= 'local-' + crypto.randomUUID(); all[id] = { name: data.name, base: data.base, at: new Date().toISOString(), data }; if (!put(LOCAL_RULES, all)) throw new Error('This device has no room for a file this big. Sign in to keep it in your account.'); return id; };
  if (id?.startsWith('local-')) return here();
  return cloudRules(async () => { const v = { name: data.name.slice(0, 120), data, updated_at: new Date().toISOString() }; const r = await q(id ? sb.from('rulesets').update(v).eq('id', id).select('id').single() : sb.from('rulesets').insert({ ...v, owner: S.user.id }).select('id').single()); return r.id; }, async () => here());
}
export async function rulesRemove(id) { const all = read(LOCAL_RULES, {}); if (all[id]) { delete all[id]; put(LOCAL_RULES, all); return; } await q(sb.from('rulesets').delete().eq('id', id)); }
