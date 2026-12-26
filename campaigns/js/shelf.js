/* "Your own rulebooks": PDFs a person adds for a game and reads in the site's reading window. They stay in this browser on
   this device (IndexedDB) and are not sent anywhere, so size and the site's storage don't matter and nobody else can open
   them. A GM can also share a smaller one with the table: that uploads it as a handout only the campaign's members can open. */
import { S, sb, $, $$, esc, q, act, toast, confirmBox, uploadFile } from './core.js';
import { readHref } from './popout.js';

const MAX_SHARED = 25 * 1024 * 1024, wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let opening = null;
const db = () => opening ||= (async () => {
  const r = indexedDB.open('plot-party-books', 1); r.onupgradeneeded = () => { r.result.createObjectStore('books', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  return wait(r);
})().catch(e => { opening = null; console.warn(e); throw new Error('This browser does not let the site keep files. A private window is often the reason.'); });
const mine = () => S.user?.id || 'guest'; // more people can use one browser: each sees the books added while they were signed in
const change = async work => {
  const t = (await db()).transaction(['books', 'files'], 'readwrite'), done = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
  work(t.objectStore('books'), t.objectStore('files')); return done;
};

export async function books(game) { return (await wait((await db()).transaction('books').objectStore('books').getAll())).filter(b => b.owner === mine() && (!game || b.game === game)).sort((a, b) => a.title.localeCompare(b.title)); }
export async function bookFile(id) {
  const t = (await db()).transaction(['books', 'files']), [info, file] = await Promise.all([wait(t.objectStore('books').get(id)), wait(t.objectStore('files').get(id))]);
  return info && file && info.owner === mine() ? { ...info, file } : null;
}
export async function keepBook(file, game) {
  if (!new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer()).includes('%PDF-')) throw new Error(`${file.name} is not a PDF.`);
  const id = crypto.randomUUID(), title = file.name.replace(/\.pdf$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, 160) || 'Rulebook';
  await change((list, files) => { files.put(file, id); list.put({ id, owner: mine(), game, title, size: file.size, added: Date.now() }); })
    .catch(e => { throw new Error(e?.name === 'QuotaExceededError' ? 'There is not enough room left on this device for that book.' : 'The book could not be kept on this device.'); });
  navigator.storage?.persist?.().catch(() => {}); return id; // (asks the browser not to clear it when space runs low)
}
export const dropBook = id => change((list, files) => { list.delete(id); files.delete(id); });

const size = n => n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';
/* The box itself. share: called after a GM put a book on the table (only given inside a campaign, to its GM). */
export async function shelf(box, { game, share } = {}) {
  const list = await books(game).catch(e => { box.innerHTML = `<section class="card shelf"><h3>Your own rulebooks</h3><p class="note">${esc(e.message)}</p></section>`; return null; }); if (!list || !box.isConnected) return;
  box.innerHTML = `<section class="card shelf"><h3>Your own rulebooks</h3><p>Do you have a rulebook as a PDF? Add it to read it in a window beside your game. It stays in this browser on this device and is not uploaded, so nobody else can open it.${share ? ' You can share one of up to 25 MB with your players. That uploads it, and only members of this campaign can open it.' : ''}</p>
  ${list.length ? `<ul class="list">${list.map(b => `<li><div class="main"><a class="t" data-read href="${esc(readHref({ own: b.id }))}">📕 ${esc(b.title)}</a><div class="note">${size(b.size)}</div></div>${share ? `<button class="small" data-share="${b.id}" ${b.size > MAX_SHARED ? 'disabled title="Larger than 25 MB, so it can only stay on your device"' : ''}>Share with the table</button>` : ''}<button class="small" data-drop="${b.id}" aria-label="Remove ${esc(b.title)}">Remove</button></li>`).join('')}</ul>` : ''}
  <input type="file" accept="application/pdf,.pdf" multiple hidden><button class="small" data-add>➕ Add a PDF</button></section>`;
  const input = $('input', box), again = () => shelf(box, { game, share });
  $('[data-add]', box).onclick = () => input.click();
  input.onchange = async () => {
    const files = [...input.files]; if (!files.length) return; $('[data-add]', box).disabled = true; let n = 0;
    for (const f of files) try { await keepBook(f, game); n++; } catch (e) { toast(esc(e.message), { err: true }); }
    if (n) toast(n === 1 ? 'The book is on your shelf.' : `${n} books are on your shelf.`); again();
  };
  $$('[data-drop]', box).forEach(b => act(b, async () => { const t = list.find(x => x.id === b.dataset.drop).title; if (!await confirmBox(`Remove “${esc(t)}” from this device?`, 'Remove', true)) return; await dropBook(b.dataset.drop); again(); }));
  $$('[data-share]', box).forEach(b => act(b, async () => {
    const it = await bookFile(b.dataset.share); if (!it) return again();
    if (!await confirmBox(`Share “${esc(it.title)}” with everyone in ${esc(S.camp.name)}? Share only what you are allowed to pass on.`, 'Share')) return;
    b.textContent = 'Uploading…'; const path = await uploadFile(new File([it.file], it.title + '.pdf', { type: 'application/pdf' }), 'gm');
    const h = await q(sb.from('handouts').insert({ campaign_id: S.camp.id, title: it.title, kind: 'text', body: '', file_path: path, audience: 'gm' }).select().single());
    await q(sb.rpc('reveal_handout', { p_handout: h.id, p_audience: 'party', p_users: [], p_announce: true })); toast('Your players can open it now.'); share();
  }));
}
