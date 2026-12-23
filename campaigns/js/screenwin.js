// The GM screen's window and its saved layout. (What is on it is drawn by gmscreen.js.)
// A layout is { pages: [{ id, name, cards: [card] }], at: pageId }. A card only says what it shows
// ({ id, k: kind, t: title, w, h, ...reference }); the content is read fresh each time.
// It is saved per DM and campaign, in the GM-only notes table (subject 'member' / 'screen:<user>'),
// so it follows the DM to any device and players can never read it.
import { sb, S, isGM, act, q, toast, fail, esc, uid, tell, route } from './core.js';

const MAX_CARDS = 60, MAX_PAGES = 12;
const winName = () => '7ds-screen-' + S.camp.id;
export const inScreenWindow = () => window.name === winName();

// Opens the GM screen in its own window, or brings the open one to the front as it is. With a
// second monitor the browser may ask once to "manage windows on all your displays"; when that is
// allowed the window goes to the other monitor. It never waits for the answer: until then it is an
// ordinary window that can be dragged over.
export async function openScreen() {
  const hash = route('screen'), url = location.origin + location.pathname + hash;
  if (inScreenWindow()) { location.hash = hash; return; }
  const may = screen.isExtended && window.getScreenDetails && await navigator.permissions.query({ name: 'window-management' }).then(p => p.state, () => 'denied');
  const known = may === 'granted' ? await otherMonitor() : null;
  const at = known || { width: Math.min(1500, screen.availWidth), height: Math.min(1000, screen.availHeight) };
  const w = window.open('', winName(), 'popup,' + Object.entries(at).map(([k, v]) => `${k}=${Math.round(v)}`).join(','));
  if (!w) { toast(`Your browser blocked the new window. <a href="${esc(hash)}" target="_blank" rel="noopener">Open the GM screen in a tab</a>`, { err: true, ms: 15000 }); return; }
  let there = false; try { there = w.location.hash === hash; } catch { /* it went to another site */ }
  if (!there) w.location.href = url;
  w.focus();
  if (may === 'prompt' && !there) otherMonitor().then(o => { if (o && !w.closed) { w.moveTo(o.left, o.top); w.resizeTo(o.width, o.height); } });
}
async function otherMonitor() {
  try {
    const d = await window.getScreenDetails(), o = d.screens.find(s => s !== d.currentScreen);
    return o ? { left: o.availLeft, top: o.availTop, width: o.availWidth, height: o.availHeight } : null;
  } catch { return null; } // not allowed
}

// The GM assistant is the site owner's own private Claude page (it opens only for the owner's Claude
// account), so it is offered only to a platform administrator while running a campaign as DM.
export const GM_ASSISTANT = 'https://claude.ai/artifact/CFaZQ8va2rrY7Tkjr4FoLc';
export const hasAssistant = () => isGM() && S.admin;
// Opens it as a small chat window, beside this one or over its lower right corner when there is no room.
// (Claude does not let other sites show its pages inside theirs. It may also hide an open window from
// this page; then pressing again opens another one.)
let helper = null;
// at: a part of the assistant's page to open it at ('ask': waiting for a paste from askgm.js).
export async function openAssistant(at = '') {
  if (helper && !helper.closed) { helper.focus(); return; }
  if (document.fullscreenElement) { // the screen's own full screen: leave it, but keep filling the monitor
    await document.exitFullscreen(); for (let i = 0; i < 15 && fills(); i++) await new Promise(r => setTimeout(r, 100));
    if (inScreenWindow()) { moveTo(screen.availLeft || 0, screen.availTop || 0); resizeTo(screen.availWidth, screen.availHeight); }
  }
  // While a Mac browser is in full screen it makes every new window that size too, whatever is asked for.
  if (/Mac/.test(navigator.platform) && fills()) {
    again('This browser is in full screen, and on a Mac the chat would then fill the screen too. Press Control + Command + F to leave full screen, then press GM assistant again.', 'Open it anyway', at); return;
  }
  chatWindow(at);
}
const fills = () => outerHeight >= screen.height; // a Mac window that isn't in full screen always leaves the menu bar free
function chatWindow(at) {
  const width = Math.min(420, screen.availWidth), height = Math.min(640, screen.availHeight), end = (screen.availLeft || 0) + screen.availWidth, bottom = (screen.availTop || 0) + screen.availHeight;
  const left = Math.min(screenX + outerWidth, end - width), top = Math.max(screen.availTop || 0, Math.min(screenY + outerHeight, bottom) - height);
  helper = window.open(GM_ASSISTANT + (at && '#' + at), '7ds-assistant', `popup,width=${width},height=${height},left=${Math.round(left)},top=${Math.round(top)}`);
  if (!helper) again('Your browser blocked the chat window.', 'Open it', at);
}
function again(text, label, at) {
  toast(`${text} <button type="button" class="small" data-chat>${label}</button>`, { ms: 15000 });
  const t = document.querySelector('#toasts').lastElementChild; t.querySelector('[data-chat]').onclick = () => { t.remove(); chatWindow(at); };
}

// What a card refers to: two cards with the same key show the same thing.
export const cardKey = c => [c.k, c.ref, c.doc, c.sec, c.part, c.n].map(x => x ?? '').join('|');
export const pageAt = d => d.pages.find(p => p.id === d.at) || d.pages[0];
export function addCard(d, card, pageId) {
  const p = d.pages.find(x => x.id === pageId) || pageAt(d);
  if (p.cards.length >= MAX_CARDS) throw new Error(`A page holds up to ${MAX_CARDS} cards. Remove some, or start a new page.`);
  if (!p.cards.some(c => cardKey(c) === cardKey(card))) p.cards.push(card);
}
export function addPage(d, page) {
  if (d.pages.length >= MAX_PAGES) throw new Error(`Up to ${MAX_PAGES} pages fit on the screen.`);
  d.pages.push(page); d.at = page.id;
}

// A first screen to start from: the live cards, plus the rules pages that come up most when the books are installed.
async function starter() {
  const card = (k, more) => ({ id: uid(), k, ...more });
  const books = [];
  try {
    const { loadDocs, loadToc } = await import('./library.js');
    const docs = await loadDocs();
    if (docs.some(d => d.doc === 'player-handbook')) {
      const toc = await loadToc('player-handbook');
      for (const t of ['Actions & conditions', 'Attacks & timing']) { const s = toc.find(x => x.title === t); if (s) books.push(card('book', { doc: 'player-handbook', sec: s.id, t: s.title })); }
    }
  } catch (e) { console.warn(e); }
  const main = { id: uid(), name: 'Main', cards: [card('party'), card('fight'), card('scene'), card('conditions'), ...books] };
  return { pages: [main], at: main.id };
}
function parse(body) {
  try { const d = JSON.parse(body); if (Array.isArray(d?.pages) && d.pages.length && d.pages.every(p => p.id && Array.isArray(p.cards))) return d; } catch { /* below */ }
  return null;
}

// Changes are functions applied to the layout. If another window or device saved in between, its
// layout is fetched and the unsaved changes are applied to that, so neither one is lost.
export function screenStore() {
  const who = { campaign_id: S.camp.id, subject_type: 'member', subject_id: 'screen:' + S.user.id };
  let row = null, base = '', ops = [], saving = null;
  const copy = () => JSON.parse(base);
  const redo = () => { const d = copy(); for (const f of ops) f(d); s.data = d; };
  const s = {
    data: null,
    async load() {
      const r = (await q(sb.from('gm_notes').select('id,body,updated_at').match(who).order('created_at').limit(1)))[0] || null;
      const d = r && parse(r.body);
      if (d || !base) base = JSON.stringify(d || await starter());
      row = r; redo();
    },
    // Applies a change at once and saves it; resolves when it is saved.
    do(f) { const d = JSON.parse(JSON.stringify(s.data)); f(d); s.data = d; ops.push(f); return saving ||= save().finally(() => { saving = null; }); },
    busy: () => !!ops.length,
  };
  async function save() {
    for (let tries = 0; ops.length;) {
      const n = ops.length, body = JSON.stringify(s.data);
      const saved = row
        ? await q(sb.from('gm_notes').update({ body }).eq('id', row.id).eq('updated_at', row.updated_at).select('id,updated_at'))
        : await q(sb.from('gm_notes').insert({ ...who, title: 'GM screen', body }).select('id,updated_at'));
      if (saved.length) { row = saved[0]; base = body; ops = ops.slice(n); tries = 0; tell('screen'); continue; }
      if (++tries > 5) throw new Error('The GM screen could not be saved. Reload the page and try again.');
      await s.load();
    }
  }
  return s;
}

// "Add to GM screen" buttons elsewhere on the site. The card goes on the page that is open there.
export function pinButton(b, card) {
  act(b, async () => {
    const s = screenStore(), c = { id: uid(), ...card() }; await s.load();
    const p = pageAt(s.data), had = p.cards.some(x => cardKey(x) === cardKey(c));
    if (!had) await s.do(d => addCard(d, c));
    toast(`${esc(c.t)} is ${had ? 'already ' : ''}on your GM screen${s.data.pages.length > 1 ? `, page ${esc(p.name)}` : ''}. <button type="button" class="small" data-openscreen>Open it</button>`, { ms: 6000 });
    document.querySelector('#toasts .toast:last-child [data-openscreen]').onclick = () => openScreen().catch(fail);
  });
}
