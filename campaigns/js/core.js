// Shared state, Supabase client, formatting and small UI helpers.
const CFG = Object.assign({
  url: 'https://dbsnltzoqgzkfahnxjcr.supabase.co',
  key: 'sb_publishable_o7ub4Zu_nK86y5ehW3fhTg_I-lYuSkx'
}, window.SEVENDS_CONFIG || {});

// Same storage key as the character builder so one sign-in covers both pages.
export const sb = window.supabase.createClient(CFG.url, CFG.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
    storageKey: 'sb-' + new URL(CFG.url).hostname.split('.')[0] + '-auth-token' }
});
export const SB_URL = CFG.url;
// GIPHY's key for GIF search in chat. It is a browser key, sent with every search by design.
// Empty = no GIPHY search (uploads and campaign GIFs still work).
export const GIPHY_KEY = CFG.giphy ?? 'LNk1td4UQh5qqmLEeC3A7hUw1YJegnRC';

export const S = { user: null, profile: null, camps: [], camp: null, me: null, party: [], channels: [], unread: { channels: {}, dms: {}, mentions: 0 }, rt: null };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sg = n => (n >= 0 ? '+' : '') + n;
export const mod = s => Math.floor(((+s || 0) - 10) / 2);
export const uid = () => Math.random().toString(36).slice(2, 10);

// Light formatting for user text: **bold**, *italic*, links, @mentions. Everything is escaped first.
export function fmt(t, mentionNames = []) {
  let s = esc(t);
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  s = s.replace(/\bhttps:\/\/[^\s<>"']+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
  if (mentionNames.length) {
    const re = new RegExp('@(' + mentionNames.map(n => esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'g');
    s = s.replace(re, '<span class="mention">@$1</span>');
  }
  return s;
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
export function ago(d) {
  if (!d) return '';
  const s = (new Date(d) - Date.now()) / 1000, a = Math.abs(s);
  if (a < 45) return 'just now';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 7) return rtf.format(Math.round(s / 86400), 'day');
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(d).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
export const when = d => d ? new Date(d).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Not scheduled';
export const timeOnly = d => new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const toLocalInput = d => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

export function toast(html, opts = {}) {
  const t = document.createElement('div');
  t.className = 'toast' + (opts.err ? ' err' : '');
  t.innerHTML = html;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), opts.ms || (opts.err ? 7000 : 3800));
}
export const fail = e => { console.warn(e); if (!document.dispatchEvent(new CustomEvent('site-error', { detail: e, cancelable: true }))) return; toast(esc(e?.message || String(e)), { err: true }); };

// Run a Supabase call and throw a readable error.
export async function q(p) {
  const r = await p;
  if (r.error) {
    const m = r.error.message || 'Something went wrong';
    throw new Error(/JWT|session/i.test(m) ? 'Your sign-in has expired. Please sign in again.' : m);
  }
  return r.data;
}

// Modal dialog. body is HTML; returns the dialog element. onSubmit receives a FormData-like getter.
export function dialog(html, { wide = false, onOpen } = {}) {
  const d = $('#dlg');
  d.className = wide ? 'wide' : '';
  d.innerHTML = html;
  d.onclose = null; d.returnValue = ''; // (Esc keeps the last answer otherwise, and would repeat an earlier yes)
  if (!d.open) d.showModal();
  onOpen?.(d);
  const first = d.querySelector('[autofocus],input:not([type=hidden]),textarea,select');
  first?.focus();
  return d;
}
export const closeDialog = () => { const d = $('#dlg'); if (d.open) d.close(); };

export function confirmBox(text, yes = 'Yes', danger = false) {
  return new Promise(res => {
    const d = dialog(`<form method="dialog"><h2>Are you sure?</h2><p>${text}</p><div class="row end"><button value="no">Cancel</button><button value="yes" class="${danger ? 'primary danger' : 'primary'}">${esc(yes)}</button></div></form>`);
    d.onclose = () => res(d.returnValue === 'yes');
  });
}

// Wire a button so it shows progress and reports errors.
export function act(el, fn) {
  if (!el) return;
  el.addEventListener('click', async e => {
    e.preventDefault();
    if (el.disabled) return;
    el.disabled = true;
    try { await fn(e); } catch (err) { fail(err); } finally { if (el.isConnected) el.disabled = false; }
  });
}

export function initials(n) { return String(n || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase(); }
export function avatar(p, cls = '') {
  const url = p?.portrait || p?.avatar_url;
  return url ? `<img class="avatar ${cls}" src="${esc(url)}" alt="">` : `<span class="avatar ${cls}" aria-hidden="true">${esc(initials(p?.char_name || p?.display_name))}</span>`;
}
export const nameOf = id => S.party.find(p => p.user_id === id)?.display_name || 'Someone';
export const charOf = id => S.party.find(p => p.user_id === id)?.char_name;
export const isGM = () => S.me?.role === 'gm';
export const route = (...p) => '#/c/' + S.camp.id + '/' + p.filter(x => x != null && x !== '').join('/');

// Public art bucket URL and signed URLs for private files.
export const artUrl = path => path?.startsWith('http') ? path : `${SB_URL}/storage/v1/object/public/art/${path}`;
const signed = new Map();
// Files wanted at the same moment (a board's models) get their links in one request.
let asked = null;
function askTogether(path) {
  asked ||= { paths: [], done: new Promise(ok => setTimeout(() => { const a = asked; asked = null; signMany(a.paths).catch(() => {}).then(ok); })) };
  asked.paths.push(path); return asked.done;
}
// 'site:<file>' comes with the site itself: a picture such as a painted ground, or a 3D model in campaigns/models.
export const siteFile = path => /^site:([\w-]+\/[\w-]+\.(jpg|png)|models\/[\w-]+\.slim\.glb)$/.test(path || '') ? new URL('../' + path.slice(5), import.meta.url).href : '';
// 'lib:<doc>/img/<file>' is a book image in the reference library, 'fig:<path>' a player's own figure.
const placeOf = path => path.startsWith('lib:') ? ['library', path.slice(4)] : path.startsWith('fig:') ? ['figures', path.slice(4)] : ['files', path];
export async function fileUrl(path) {
  if (!path) return '';
  if (path.startsWith('site:')) return siteFile(path);
  // 'giphy:<id>' is a GIF from GIPHY search, shown straight from GIPHY.
  if (path.startsWith('giphy:')) return /^giphy:[A-Za-z0-9]{1,64}$/.test(path) ? `https://media.giphy.com/media/${path.slice(6)}/giphy.gif` : '';
  const hit = signed.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  await askTogether(path); const got = signed.get(path); if (got && got.exp > Date.now()) return got.url;
  const [bucket, name] = placeOf(path), { data, error } = await sb.storage.from(bucket).createSignedUrl(name, 3600);
  if (error) return '';
  signed.set(path, { url: data.signedUrl, exp: Date.now() + 3500e3 });
  return data.signedUrl;
}
// Maps and 3D models are big, and the private link to a file is a new one on every visit, so the
// browser can't tell it already has the file. This keeps a copy on the device under the file's own
// path. The server is still asked for a link first, so a file this person may no longer open is not
// shown from the copy. Copies belong to one account and are removed on sign-out.
// Uploads never change once stored; book images can be replaced by an administrator, so those are
// fetched again after a day.
const KEEP = '7ds-files-', KEEP_MAX = 900, BOOK_MS = 864e5;
const kept = new Map();
export function keptFile(path) {
  if (!path) return Promise.resolve('');
  if (!kept.has(path)) kept.set(path, keepFile(path).then(u => { if (!u.startsWith('blob:')) kept.delete(path); return u; }, e => { kept.delete(path); throw e; }));
  return kept.get(path);
}
async function keepFile(path) {
  const url = await fileUrl(path);
  if (!url || !window.caches || !S.user) return url;
  try {
    const store = await caches.open(KEEP + S.user.id), key = location.origin + '/7ds-kept/' + encodeURIComponent(path);
    const have = await store.match(key);
    if (have && !(path.startsWith('lib:') && Date.now() - +have.headers.get('x-kept') > BOOK_MS)) return URL.createObjectURL(await have.blob());
    const r = await fetch(url);
    if (!r.ok) return url;
    const blob = await r.blob();
    // Saving happens in the background: a full disk only means no copy is kept.
    (async () => {
      await store.put(key, new Response(blob, { headers: { 'content-type': blob.type, 'x-kept': String(Date.now()) } }));
      const all = await store.keys(); for (const old of all.slice(0, Math.max(0, all.length - KEEP_MAX))) await store.delete(old);
    })().catch(e => console.warn('Could not keep a copy:', e.message));
    return URL.createObjectURL(blob);
  } catch (e) { console.warn(e); return url; }
}
export async function dropKeptFiles() {
  for (const u of kept.values()) u.then(x => { if (x.startsWith('blob:')) URL.revokeObjectURL(x); }).catch(() => {});
  kept.clear();
  if (window.caches) for (const k of await caches.keys()) if (k.startsWith(KEEP)) await caches.delete(k);
}
// Fetches the links for many files at once, so a page full of pictures doesn't ask for them one by one.
async function signMany(paths) {
  const need = [...new Set(paths)].filter(p => p && !/^(giphy|site):/.test(p) && !(signed.get(p)?.exp > Date.now()));
  await Promise.all(['library', 'files', 'figures'].map(async bucket => {
    const mine = need.filter(p => placeOf(p)[0] === bucket);
    if (mine.length < 2) return;
    const { data } = await sb.storage.from(bucket).createSignedUrls(mine.map(p => placeOf(p)[1]), 3600);
    // The answers come in the order asked. One without a link is asked for again by fileUrl.
    data?.forEach((d, i) => { if (d.signedUrl && !d.error) signed.set(mine[i], { url: d.signedUrl, exp: Date.now() + 3500e3 }); });
  }));
}
// Fills <img data-file="path"> and <a data-file="path">. Pictures come from the copy on this device when
// there is one; one marked loading="lazy" is only fetched when it is about to be seen.
export async function hydrateFiles(root = document) {
  const all = $$('[data-file]', root);
  await signMany(all.map(el => el.dataset.file));
  const fill = async el => {
    const p = el.dataset.file, u = await (el.tagName === 'A' || /^(giphy|site):/.test(p) ? fileUrl(p) : keptFile(p)).catch(() => '');
    if (u) el[el.tagName === 'A' ? 'href' : 'src'] = u;
    else el.replaceWith(Object.assign(document.createElement('span'), { className: 'note', textContent: 'File not available' }));
  };
  for (const el of all) if (el.tagName === 'IMG' && el.loading === 'lazy') nearby(el, () => fill(el)); else fill(el);
}
// Calls fn once, when el comes within about a screen of what is seen.
let seer = null; const awaited = new WeakMap();
function nearby(el, fn) {
  seer ||= new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { seer.unobserve(e.target); awaited.get(e.target)?.(); awaited.delete(e.target); } }, { rootMargin: '700px' });
  awaited.set(el, fn); seer.observe(el);
}

export async function uploadFile(file, folder) {
  if (file.size > 25 * 1024 * 1024) throw new Error('Files can be up to 25 MB');
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${S.camp.id}/${folder}/${Date.now().toString(36)}-${uid()}.${ext}`;
  await q(sb.storage.from('files').upload(path, file, { contentType: file.type, upsert: false }));
  return path;
}
export async function uploadArt(file, prefix) {
  if (file.size > 5 * 1024 * 1024) throw new Error('Pictures can be up to 5 MB');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${prefix}/${Date.now().toString(36)}-${uid()}.${ext}`;
  await q(sb.storage.from('art').upload(path, file, { contentType: file.type }));
  return artUrl(path);
}

// Realtime: one channel per open campaign, page handlers subscribe by table.
const handlers = new Map();
export function on(table, fn) { if (!handlers.has(table)) handlers.set(table, new Set()); handlers.get(table).add(fn); return () => handlers.get(table)?.delete(fn); }
export function clearHandlers() { handlers.clear(); }
export function emit(table, payload) { if (!S.camp) return; /* a late event after leaving the campaign */ handlers.get(table)?.forEach(f => { try { f(payload); } catch (e) { console.warn(e); } }); handlers.get('*')?.forEach(f => f(table, payload)); }
const CAMP_TABLES = ['messages', 'message_reactions', 'dm_messages', 'dice_rolls', 'encounter_public', 'combatant_public', 'campaign_members', 'campaign_sessions',
  'session_rsvps', 'handouts', 'codex', 'journal_entries', 'campaign_activity', 'encounters', 'combatants', 'card_hands'];
// The same person's other windows on this campaign in this browser (the table and the GM screen).
// tell('note', x) there arrives here as on('win:note', …); a window never hears itself.
let windows = null;
export const tell = (what, data) => windows?.postMessage({ what, data });
function connectWindows(cid) {
  windows?.close(); windows = null;
  if (!window.BroadcastChannel || !S.user) return;
  windows = new BroadcastChannel(`7ds-${cid}-${S.user.id}`);
  windows.onmessage = ({ data: m }) => { if (S.camp?.id !== cid) return; if (m.what === 'scene') S.camp.current_node = m.data; emit('win:' + m.what, m.data); };
}
// online(channel) adds the list of who is here and returns a listener for the connection (see online.js).
export function connectRealtime(cid, live, online) {
  connectWindows(cid);
  if (S.rt) { sb.removeChannel(S.rt); S.rt = null; }
  let ch = sb.channel('camp-' + cid, { config: { presence: { key: S.user.id } } });
  for (const t of CAMP_TABLES) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: `campaign_id=eq.${cid}` }, p => emit(t, p));
  ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'characters' }, p => emit('characters', p));
  ch = ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_threads', filter: `campaign_id=eq.${cid}` }, p => emit('dm_threads', p));
  ch = ch.on('broadcast', { event: 'erased' }, () => emit('erased'));
  ch = ch.on('broadcast', { event: 'typing' }, ({ payload }) => emit('typing', payload));
  // News sent before this moment did not come through. After a lost connection (or a very slow first one)
  // 'back' tells every part of the page that follows the news to look at what it missed. RULE: whoever adds
  // on('some table', …) also listens to on('back', …), or it stays behind after a dropped connection.
  let before = false, backT; const made = Date.now();
  ch = ch.on('system', {}, p => {
    if (p.extension !== 'postgres_changes' || p.status !== 'ok') return;
    live?.(); const missed = before || Date.now() - made > 5000; before = true;
    if (missed) { clearTimeout(backT); backT = setTimeout(() => { if (S.rt === ch) emit('back'); }, 300); }
  });
  const heard = online?.(ch);
  ch.subscribe(st => { heard?.(st); if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') console.warn('realtime', st); });
  S.rt = ch;
}

// Deleted rows send no news of their own, so whoever erases messages or clears rolls tells the other
// windows to look again. The word carries nothing: each window asks the server what is left.
export function erased() { emit('erased'); S.rt?.send({ type: 'broadcast', event: 'erased', payload: {} }); }
// Recent rolls start after the moment the DM last cleared them (see erase.js).
export const rollsFrom = () => S.camp?.settings?.rolls_cleared || '-infinity';
export const rollShown = r => !S.camp?.settings?.rolls_cleared || new Date(r.created_at) > new Date(S.camp.settings.rolls_cleared);

// Browser notifications for mentions and private messages while the tab is in the background.
export function notify(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
  try { new Notification(title, { body: String(body).slice(0, 160), icon: '../assets/art/compass.jpg' }); } catch (e) { }
}

export const CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious', 'Strained', 'Concentrating', 'Exhaustion 1', 'Exhaustion 2', 'Exhaustion 3'];
export const PEOPLES = ['Human', 'Elf', 'Dwarf', 'Orc', 'Goblin', 'Halfling', 'Giantkin', 'Beastkin', 'Tidekin', 'Drakekin', 'Hornborn', 'Skykin'];
export const ART = n => '../assets/art/' + n + '.jpg';
// Characters of other games have no portrait in the book: a plain figure stands in.
const FIGURE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#3a2f27"/><circle cx="50" cy="38" r="18" fill="#c9a26b"/><path d="M14 100c2-28 18-40 36-40s34 12 36 40z" fill="#c9a26b"/></svg>');
export const peopleArt = p => !p || PEOPLES.includes(p) ? ART(String(p || 'human').toLowerCase()) : FIGURE;
// A campaign's game: settings.game, or nothing for 7 Deadly Seas (see characters/js/games.js).
export const isSeas = () => (S.camp?.settings?.game || '7ds') === '7ds';
// Navigate, re-rendering even when the address is already the same.
export function go(hash) { if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; }

// Book and adventure HTML comes from the converted PDFs. It is cleaned against an allow-list
// before display, so stored content can never run scripts or load outside resources.
const ALLOW_TAGS = new Set(['P', 'H2', 'H3', 'H4', 'H5', 'B', 'I', 'EM', 'STRONG', 'A', 'BLOCKQUOTE', 'ASIDE', 'DETAILS', 'SUMMARY', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'FIGURE', 'IMG', 'FIGCAPTION', 'SECTION', 'NAV', 'UL', 'OL', 'LI', 'BR', 'SPAN', 'SMALL', 'MARK']);
const ALLOW_ATTR = { '*': ['class'], A: ['data-doc', 'data-page'], IMG: ['data-lib', 'data-island', 'alt', 'loading'], SECTION: ['data-page'], DETAILS: ['open'] };
export function clean(html) {
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const walk = el => {
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3) continue;
      if (n.nodeType !== 1 || !ALLOW_TAGS.has(n.tagName)) {
        if (n.nodeType === 1 && !['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE'].includes(n.tagName)) { walk(n); n.replaceWith(...n.childNodes); }
        else n.remove();
        continue;
      }
      const ok = [...ALLOW_ATTR['*'], ...(ALLOW_ATTR[n.tagName] || [])];
      for (const a of [...n.attributes]) if (!ok.includes(a.name)) n.removeAttribute(a.name);
      // Island pictures are the site's own public files, so they need no signed link.
      if (n.tagName === 'IMG' && /^[a-z-]+$/.test(n.dataset.island || '')) { n.removeAttribute('data-lib'); n.setAttribute('src', `../assets/islands/${n.dataset.island}.jpg`); continue; }
      if (n.tagName === 'IMG' && !/^[a-z0-9-]+\/img\/[\w.-]+$/.test(n.getAttribute('data-lib') || '')) { n.remove(); continue; }
      walk(n);
    }
  };
  const root = doc.body.firstChild; walk(root);
  return root.innerHTML;
}
