// Keeps a page that is already open working when the site is updated.
// A page takes its scripts one by one, when they are needed. After an update it would add a new script to old ones,
// and the two may not fit ("does not provide an export named …"). So it looks now and then whether the site was
// updated, and loads afresh the next time its person moves to another page: never while they are on one.
import { $ } from './core.js';

// Things that live only in this page (a document being checked, music). While one is there nothing reloads by itself.
export const holds = new Set();
// (An upload under way says so by objecting to the page being closed.)
const held = () => [...holds].some(f => { try { return f(); } catch { return false; } }) || !dispatchEvent(new Event('beforeunload', { cancelable: true }));
// Things to put aside before loading afresh (half-written chat messages).
export const before = new Set();

// Every file of the site carries the time of the last update, so this page's own time tells which one it has.
const mine = Date.parse(document.lastModified) || Date.now(), PAGE = location.origin + location.pathname;
let news = 0, looked = 0;
export async function look(wait = 60000) {
  if (news || !navigator.onLine || Date.now() - looked < wait) return news;
  looked = Date.now();
  try {
    const r = await fetch(PAGE, { method: 'HEAD', cache: 'no-store' }), t = r.ok && Date.parse(r.headers.get('last-modified'));
    if (t > mine + 1000) news = t;
  } catch { /* no line: later */ }
  return news;
}
setInterval(() => { if (!document.hidden) look(); }, 120000);
addEventListener('visibilitychange', () => { if (!document.hidden) look(); });

const KEY = '7ds-fresh';
let going = false;
function again() {
  if (going) return true;
  // Twice in two minutes is enough: then something else is wrong, and the person decides.
  let l = [];
  try { l = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { /* nothing kept */ }
  l = l.filter(t => Date.now() - t < 120000);
  if (l.length > 1) return false;
  try { sessionStorage.setItem(KEY, JSON.stringify([...l, Date.now()])); } catch { return false; }
  reload(); return true;
}
// The browser may keep a script for ten minutes without asking, so every one this page has is asked for again first.
// The two seconds are for notes that save themselves a moment after the last key.
export async function reload() {
  if (going) return;
  going = true;
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = 'Getting the newest version of the site…'; $('#toasts')?.append(t);
  const l = new Set([...performance.getEntriesByType('resource').map(r => r.name), ...[...document.querySelectorAll('link[rel=modulepreload],link[rel=stylesheet],script[src]')].map(x => x.href || x.src)]);
  const all = [...l].filter(u => u.startsWith(location.origin) && /\.(m?js|css)$/.test(u.split('?')[0])).map(u => fetch(u, { cache: 'reload' }).then(r => r.arrayBuffer()).catch(() => 0));
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  await Promise.all([Promise.race([Promise.all(all), wait(6000)]), wait(2000)]);
  for (const f of before) try { f(); } catch (e) { console.warn(e); }
  location.reload();
}

// Moving to another page: true when the page is loading afresh instead.
export function moving() {
  if (news && !held()) return again();
  look(20000); return false;
}

// Scripts that don't fit together, in the words of Chrome, Firefox and Safari.
const MIXED = /provide an export named|ambiguous (indirect )?export|Importing binding name/i, MISSING = /dynamically imported module|Importing a module script failed/i;
export const mixed = e => MIXED.test(e?.message || '');
/* A page's script would not start. True when this was the update's doing and it has been dealt with. */
export async function mend(e, view) {
  if (!mixed(e) && !(MISSING.test(e?.message || '') && await look(0))) return false;
  if (!held() && again()) return true;
  view.innerHTML = `<div class="empty" style="margin:20px"><p>The site was just updated. Reload it to open this page.</p>${held() ? '<p class="note">Music that is playing stops for a moment, and a document you were checking has to be chosen again.</p>' : ''}<button class="primary" id="freshen">Reload</button></div>`;
  $('#freshen', view).onclick = reload; return true;
}
// Anything else that trips over an update says so plainly (fail() in core.js asks here first).
document.addEventListener('site-error', ev => {
  if (!mixed(ev.detail)) return;
  ev.preventDefault();
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = 'The site was just updated. <button class="small">Reload</button>';
  $('button', t).onclick = reload; $('#toasts').append(t); setTimeout(() => t.remove(), 20000);
});
try { sessionStorage.removeItem('7ds-boot'); } catch { /* no storage */ } // (the page started, see index.html)
