/* One open character: its rules, the worked-out sheet and saving. */
import { compute, summary, blank } from './engine.js';
import { rulesFor, store, toast, esc } from './all.js';

export async function open(id, { fresh } = {}) {
  const ch = fresh || await store.load(id); if (!ch) throw new Error('This character is not here. It may have been deleted, or it belongs to another account.');
  for (const k of ['picks', 'abil', 'fields', 'coins', 'tracks', 'extra']) if (!ch[k] || typeof ch[k] !== 'object' || Array.isArray(ch[k])) ch[k] = {};
  for (const k of ['gear', 'conditions']) if (!Array.isArray(ch[k])) ch[k] = [];
  const R = await rulesFor(ch.system), C = { ch, R, D: null, state: 'saved', draw: () => {}, status: () => {} };
  let timer = null, busy = null, dirty = false;
  C.work = () => { C.D = compute(R, C.ch); };
  C.stamp = () => { C.ch.people = C.D.people; C.ch.sum = summary(R, C.ch, C.D); if (R.level) C.ch.level = C.D.level; };
  const flush = async () => {
    clearTimeout(timer); timer = null; if (busy) { await busy; return dirty ? flush() : undefined; } if (!dirty) return; dirty = false; C.stamp(); const sent = JSON.parse(JSON.stringify(C.ch));
    busy = (async () => { try { const out = await store.save(sent); C.state = 'saved'; if (JSON.stringify(out) !== JSON.stringify(sent)) { C.ch = store.merge3(sent, C.ch, out); C.work(); C.draw(); } } catch (e) { console.warn(e); C.state = 'error'; toast(`Not saved yet: ${esc(e.message)}`, { err: true }); } finally { busy = null; C.status(); } })();
    await busy; if (dirty) return flush();
  };
  C.flush = flush;
  C.set = (fn, { draw = true } = {}) => { fn(C.ch); C.work(); dirty = true; C.state = 'saving'; C.status(); clearTimeout(timer); timer = setTimeout(flush, 700); if (draw) C.draw(); };
  C.work(); if (fresh) { dirty = true; await flush(); }
  const stop = store.watch(ch.id, merge => { C.ch = merge(C.ch); C.work(); C.draw(); });
  const leave = () => { if (dirty) flush(); }; addEventListener('pagehide', leave); addEventListener('visibilitychange', leave);
  C.close = () => { stop(); removeEventListener('pagehide', leave); removeEventListener('visibilitychange', leave); return flush(); };
  return C;
}
export const newCharacter = R => blank(R);
