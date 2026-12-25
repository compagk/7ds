// Rolling on screen: the server makes the roll, the 3D dice show it, and nothing on the page gives the
// result away while they are still tumbling. Small on purpose; the dice themselves (dice3d.js) load
// with the first roll.
//   const r = await ask(() => q(sb.rpc('roll_dice', …)));   your own roll: its card keeps quiet from the start
//   await tumble(r, { mine: true });                        shows the dice; done when they lie still
import { S } from './core.js';

const KEY = '7ds-dice3d';
export const on3d = () => localStorage.getItem(KEY) !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

const held = new Map(), shown = new Set(); // rolls whose result waits, and those already seen
let asked = 0;
const cards = id => document.querySelectorAll(`.rollcard[data-roll-id="${CSS.escape(String(id))}"]`);
function hold(id, sure) {
  let h = held.get(id);
  if (!h) { h = {}; h.done = new Promise(ok => { h.ok = ok; }); held.set(id, h); h.t = setTimeout(() => free(id), 6500); } // whatever happens, a result never stays hidden
  if (sure) h.sure = true; cards(id).forEach(c => c.classList.add('wait')); return h;
}
function free(id) { shown.add(id); const h = held.get(id); if (!h) return; held.delete(id); clearTimeout(h.t); cards(id).forEach(c => c.classList.remove('wait')); h.ok(); }

/** Whether a roll's result should not be told yet. (While a roll is on its way, its card can arrive before its answer.) */
export function waits(r) {
  if (!r || shown.has(r.id)) return false; if (held.has(r.id)) return true;
  if (!asked || r.roller !== S.user?.id || !(Math.abs(Date.now() - new Date(r.created_at)) < 15000)) return false;
  hold(r.id); return true;
}
/** Resolves once a roll's result may be told; at once when no dice are showing it. */
export const landed = r => waits(r) ? held.get(r.id).done : Promise.resolve();

export async function ask(roll) {
  if (!on3d()) return roll();
  asked++; import('./dice3d.js').then(d => d.warm()).catch(() => {});
  try { const r = await roll(); if (r?.id) hold(r.id, true); return r; }
  finally { if (!--asked) for (const [id, h] of held) if (!h.sure) free(id); }
}
/** Shows a finished roll as 3D dice. opts: { name, mine } */
export async function tumble(r, opts) {
  if (!r) return; if (!on3d()) { free(r.id); return; }
  const h = hold(r.id, true);
  try { await Promise.race([import('./dice3d.js').then(d => d.showDice(r, opts)), h.done]); } catch (e) { console.warn('3D dice unavailable:', e.message); } finally { free(r.id); }
}
