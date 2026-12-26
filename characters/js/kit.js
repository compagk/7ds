/* Small helpers for the character pages: light text, dice, loading a character's rules. */
import { S, sb, $, esc, toast, dialog, q } from '../../campaigns/js/core.js';
import { GAMES, PLAY, BOOKS, gameById } from './games.js';
import { further } from './dice.js';
import { loadBuiltIn, lay } from './rulesfile.js';
import * as store from './store.js';

export const P = new URLSearchParams(location.search), EMBED = P.get('embed') === '1' && parent !== window, CAMP = P.get('campaign');
const RULES = new URL('../rules/', import.meta.url);

/* Rules text: **bold**, *italic*, ### headings, "- " lists and | tables |. Everything is escaped first. */
export function md(t) {
  const line = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  return String(t || '').split(/\n{2,}/).map(p => {
    const ls = p.split('\n').filter(Boolean); if (!ls.length) return '';
    if (ls.every(l => l.startsWith('|'))) return `<div class="tblwrap"><table>${ls.filter(l => !/^\|[\s:|-]+\|$/.test(l)).map((l, i) => `<tr>${l.replace(/^\||\|$/g, '').split('|').map(c => `<${i ? 'td' : 'th'}>${line(c.trim())}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table></div>`;
    let out = '', ul = false; for (const l of ls) { const li = /^[-•*] (.*)/.exec(l), h = /^#{1,6} (.*)/.exec(l); if (li && !ul) { out += '<ul>'; ul = true; } if (!li && ul) { out += '</ul>'; ul = false; } out += li ? `<li>${line(li[1])}</li>` : h ? `<h4>${line(h[1])}</h4>` : `<p>${line(l)}</p>`; }
    return out + (ul ? '</ul>' : '');
  }).join('');
}
export const facts = o => (o.facts || []).filter(f => f[1]).length ? `<dl class="facts">${o.facts.filter(f => f[1]).map(f => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd></div>`).join('')}</dl>` : '';
export const plus = n => (n >= 0 ? '+' : '') + n;

/* ---------- rules ---------- */
const ready = new Map();
export function rulesFor(system) {
  if (!ready.has(system)) ready.set(system, make(system).catch(e => { ready.delete(system); throw e; }));
  return ready.get(system);
}
async function make(system) {
  let R; const g = gameById(system);
  if (g && g.id !== '7ds') R = await loadBuiltIn(g, RULES);
  else if (system?.startsWith('own:')) {
    const own = await store.rulesLoad(system.slice(4)); if (!own) throw new Error('These rules are not here any more. The person who uploaded them may have deleted them, or the campaign now uses other rules.');
    const b = own.base ? gameById(own.base) : null; R = lay(b ? await loadBuiltIn(b, RULES) : null, own); R.short = own.short || own.name; R.name = own.name;
  } else throw new Error('This site does not know that game.');
  R.id = system; R.lists ||= {}; await R.more?.(); return R;
}
export const forget = system => ready.delete(system);
export const gameName = (system, fallback) => gameById(system)?.short || fallback || 'Own rules';

/* ---------- dice ---------- */
const TERM = /([+-]?)(?:(\d*)d(\d+)(?:k([hl])(\d+))?|(\d+))/g;
export function rollHere(expr, mode = 'normal') {
  let total = 0; const parts = [], pick = n => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= Math.floor(2 ** 32 / n) * n); return a[0] % n + 1; };
  for (const [i, m] of [...String(expr).replace(/\s/g, '').matchAll(TERM)].entries()) {
    const sign = m[1] === '-' ? -1 : 1; if (m[6]) { total += sign * +m[6]; parts.push((sign < 0 ? '−' : '+') + m[6]); continue; }
    let n = Math.min(100, +m[2] || 1), kh = m[4], k = +m[5]; const d = Math.max(1, +m[3]); if (i === 0 && d === 20 && n === 1 && mode !== 'normal') { n = 2; kh = mode === 'advantage' ? 'h' : 'l'; k = 1; }
    const rolls = Array.from({ length: n }, () => pick(d)), keep = kh ? [...rolls].sort((a, b) => kh === 'h' ? b - a : a - b).slice(0, k) : rolls; total += sign * keep.reduce((a, b) => a + b, 0); parts.push(`${sign < 0 ? '− ' : ''}${n}d${d} [${rolls.join(', ')}]${kh ? ` keep ${keep.join(', ')}` : ''}`);
  }
  return { total, detail: parts.join(' ') };
}
export let mode = 'normal'; export const setMode = m => { mode = m; };
const waits = new Map();
addEventListener('message', e => { if (e.origin !== location.origin || e.data?.type !== '7ds-roll-result') return; const w = waits.get(e.data.id); if (!w) return; waits.delete(e.data.id); clearTimeout(w.t); e.data.error ? w.bad(new Error(e.data.error)) : w.ok(e.data); });
/* Inside a campaign the server rolls and everyone sees it. On its own this page rolls. */
export async function roll(label, expr, { d20 = true, under, boom, grow, step } = {}) {
  const how = d20 ? mode : 'normal'; let total, detail;
  if (EMBED && CAMP) { const id = Math.random().toString(36).slice(2); const r = await new Promise((ok, bad) => { waits.set(id, { ok, bad, t: setTimeout(() => { waits.delete(id); bad(new Error('The campaign did not answer. Try again.')); }, 9000) }); parent.postMessage({ type: '7ds-roll', id, label, expr, mode: how }, location.origin); }); total = r.roll.total; detail = r.roll.expression; }
  else ({ total, detail } = rollHere(expr, how));
  if (d20 && mode !== 'normal') { setMode('normal'); document.dispatchEvent(new Event('mode')); }
  const verdict = under != null ? (total === 1 || total <= under && total !== 20 ? ' · <span class="tag ok">Success</span>' : ' · <span class="tag warn">Failure</span>') : '';
  const next = boom && further(expr, total, boom); if (next?.grow) grow?.(next.grow); step?.(expr, total, next);
  if (next) { if (!step) toast(`<b class="big">${total}</b> ${esc(label)}<br><span class="note">${esc(next.say)}</span>`, { ms: 6000 }); return roll(label, next.expr, { d20: false, boom: next.end ? null : boom, grow, step }); }
  if (!step) toast(`<b class="big">${total}</b> ${esc(label)}${verdict}<br><span class="note">${esc(detail)}</span>`, { ms: 6000 }); return total;
}

export function signIn(after) {
  const d = dialog(`<form id="sif"><h2>Sign in</h2><p>Your characters are then saved online and can join campaigns.</p><label class="fld"><span>Email</span><input name="email" type="email" autocomplete="email" required></label><label class="fld"><span>Password</span><input name="password" type="password" autocomplete="current-password" required></label><p class="err" role="alert"></p><p class="note">New here, or forgot your password? <a href="../campaigns/">Go to the account page</a>.</p><div class="row end"><button type="button" data-x>Cancel</button><button class="primary">Sign in</button></div></form>`);
  $('[data-x]', d).onclick = () => d.close();
  $('#sif', d).onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target), { data, error } = await sb.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') }); if (error) { $('.err', d).textContent = error.message === 'Invalid login credentials' ? 'That email and password do not match an account.' : error.message; return; } S.user = data.user; d.close(); after?.(); };
}
/* The character's figure for the 3D table (campaigns/js/figure.js). It belongs to a character in an account. */
export async function myFigure(C) {
  if (!S.user) return signIn(() => myFigure(C));
  const { openFigure } = await import('../../campaigns/js/figure.js');
  return openFigure({ sb, uid: S.user.id, id: C.ch.id, name: C.ch.name, ready: async () => { C.set(() => {}, { draw: false }); await C.flush(); if (C.state === 'error') throw new Error('Your character is not saved online yet. Check your connection and try again.'); } });
}
export { GAMES, PLAY, BOOKS, gameById, store };
