/* What a rest changes on a character, as a set of top-level fields. The sheet uses it, and so does the GM's
   "Long rest for all" (campaigns/js/party.js). */
import { compute } from './engine.js';
import { calc } from './formula.js';
import { brewRest } from '../../campaigns/js/rules.js';

export function restPatch(R, ch, r) {
  if (!r) return {};
  const D = compute(R, ch), tracks = { ...(ch.tracks || {}) }, out = { tracks }, now = r.reset || [];
  for (const t of D.tracks) if (now.includes(t.reset)) delete tracks[t.id];
  for (const c of D.casts) if (now.includes(c.reset || 'long')) for (const s of c.slots) delete tracks[s.id];
  if (r.hp) Object.assign(out, { hp: null, temp: 0, death: {} });
  if (r.hpGain) { const h = Math.min(D.hpMax, D.hp + Math.max(0, Math.floor(calc(r.hpGain, D.get)))); out.hp = h >= D.hpMax ? null : h; }
  if (r.hd) { const t = D.tracks.find(x => x.id === 'hd'); if (t) { const used = r.hd === 'all' ? 0 : Math.max(0, t.used - Math.max(1, Math.floor(t.max / 2))); if (used) tracks.hd = used; else delete tracks.hd; } if (+ch.exhaustion) out.exhaustion = ch.exhaustion - 1; }
  if (now.includes('long') && ch.homebrew?.length) out.hbState = brewRest(ch);
  return out;
}
