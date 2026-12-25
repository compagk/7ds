/* One open character: its rules, the worked-out sheet and saving. */
import { compute, summary, blank } from './engine.js';
import { rulesFor, store, toast, esc } from './all.js';

/* A change from outside (the GM, another device) draws the page again. The person may be typing just then: the box
   they are in keeps the cursor, and a half-typed number stays. */
const alike = el => el.tagName + [...el.attributes].filter(a => a.name === 'id' || a.name === 'name' || a.name.startsWith('data-')).map(a => `[${a.name}=${a.value}]`).join('');
function redraw(C) {
  const el = document.activeElement; if (!el?.matches?.('input,textarea,select')) return C.draw();
  const kind = alike(el), all = () => [...document.querySelectorAll(el.tagName)].filter(x => alike(x) === kind), nth = all().indexOf(el), y = el.scrollTop, half = el.type === 'number' && el.value !== el.defaultValue ? el.value : null;
  let a, b; try { a = el.selectionStart; b = el.selectionEnd; } catch { /* numbers have none */ }
  C.draw(); if (el.isConnected) return;
  const to = all()[nth]; if (!to) return; to.focus({ preventScroll: true });
  if (half !== null) { to.value = half; to.addEventListener('blur', () => { if (to.value !== to.defaultValue) to.dispatchEvent(new Event('change')); }, { once: true }); }
  else if (a != null) { try { to.setSelectionRange(a, b); } catch { /* not a text box */ } to.scrollTop = y; }
}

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
    busy = (async () => { try { const out = await store.save(sent); C.state = 'saved'; if (!store.same(out, sent)) { C.ch = store.merge3(sent, C.ch, out); C.work(); redraw(C); } } catch (e) { console.warn(e); C.state = 'error'; toast(`Not saved yet: ${esc(e.message)}`, { err: true }); } finally { busy = null; C.status(); } })();
    await busy; if (dirty) return flush();
  };
  C.flush = flush;
  C.set = (fn, { draw = true } = {}) => { fn(C.ch); C.work(); dirty = true; C.state = 'saving'; C.status(); clearTimeout(timer); timer = setTimeout(flush, 700); if (draw) C.draw(); };
  C.work(); if (fresh) { dirty = true; await flush(); }
  const stop = store.watch(ch.id, merge => { C.ch = merge(C.ch); C.work(); redraw(C); });
  const leave = () => { if (dirty) flush(); }; addEventListener('pagehide', leave); addEventListener('visibilitychange', leave);
  C.close = () => { stop(); removeEventListener('pagehide', leave); removeEventListener('visibilitychange', leave); return flush(); };
  return C;
}
export const newCharacter = R => blank(R);
