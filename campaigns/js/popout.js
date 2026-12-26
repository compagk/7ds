// Opens books, handouts, maps and chat files in the site's own reading window (../../reader/), beside the
// page, so people can keep them in view. The reader has no download button and asks the server for the
// file as the person signed in, so a link to it shows nothing to anyone else.
//   { doc, page }          a book of the reference library, at a page of its PDF
//   { handout }            a handout of the open campaign
//   { own }                a rulebook this person keeps on this device (shelf.js)
//   { file, title }        a file by its stored path ('lib:' paths are book pictures)
import { S, esc, toast } from './core.js';

export function readHref({ doc, page, handout, own, file, title, embed }) {
  const u = new URL('../../reader/', import.meta.url), set = (k, v) => v && u.searchParams.set(k, v);
  set('doc', doc); set('handout', handout); set('own', own); set('file', file); set('title', title); set('c', S.camp?.id); set('embed', embed && '1');
  if (page) u.hash = 'page=' + page;
  return u.href;
}
// A link that opens the reading window. Opened with the middle button or Ctrl/⌘ it is an ordinary tab.
export const readLink = (what, label = '🗗 Own window', cls = 'btn small') => `<a class="${cls}" data-read href="${esc(readHref(what))}" title="Open in a window of its own, to keep beside this one">${label}</a>`;

let opened = 0;
export function popOut(what) {
  const href = typeof what === 'string' ? what : readHref(what);
  // The same thing opened again comes back to its own window instead of making another.
  const name = '7ds-read-' + [...href.split('#')[0]].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7).toString(36);
  const width = Math.min(860, screen.availWidth), height = Math.min(1100, Math.round(screen.availHeight * .92)), step = opened++ % 6 * 28;
  const left = Math.max(screen.availLeft || 0, (screen.availLeft || 0) + screen.availWidth - width - step), top = (screen.availTop || 0) + step;
  const w = window.open(href, name, `popup,width=${width},height=${height},left=${Math.round(left)},top=${Math.round(top)}`);
  if (w) w.focus(); else toast(`Your browser blocked the new window. <a href="${esc(href)}" target="_blank" rel="noopener">Open it in a tab</a>`, { err: true, ms: 15000 });
}
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[data-read]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); popOut(a.href);
});
// Shared pictures are for looking at here: no "Save image" menu or dragging them out, except for a DM.
const guarded = e => S.me?.role !== 'gm' && e.target.closest?.('img[data-file],img[data-lib],.book img,#refdlg img') && e.preventDefault();
document.addEventListener('contextmenu', guarded); document.addEventListener('dragstart', guarded);
