// Makes every mention of a book page, handout or map a link, wherever the text comes from: the books,
// scenes, quests, notes, chat, homebrew. In the library a page link goes to that page; anywhere else
// it opens over what you are doing. What counts as a mention is decided in refscan.js.
// Only things this person may open become links: the book list and the handouts come from the
// server under their own sign-in.
import { sb, S, $, $$, esc, q, fmt, fail, clean, route, isGM, keptFile } from './core.js';
import { pageRefs, codeRefs, titleRefs, namedAround, PH, AB, GM } from './refscan.js';
import { readHref, readLink } from './popout.js';
const lib = () => import('./library.js'); // (library.js uses this file too)

// ---------------------------------------------------------------- finding the text
const SKIP = 'a,button,input,textarea,select,label,summary,script,style,svg,nav,h1,h2,h3,h4,h5,h6,form,.tree,[contenteditable],#bar,#toasts,.who,#docbody>.row,#refdlg>.row,#dlg>.row,.walk-bar';
const PROSE = 'p,li,td,dd,blockquote,.prose,.readaloud,.tip,.secret,.statblock,.txt,.note';
function texts(root, skip) {
  if (root.nodeType === 3) return root.parentElement && !root.parentElement.closest(skip) ? [root] : [];
  if (root.nodeType !== 1 || root.closest(skip)) return [];
  const out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeType === 3 ? (/\S/.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) : n.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP });
  while (w.nextNode()) out.push(w.currentNode);
  return out;
}
// Puts links into a text. make(ref) returns the link, or null to leave the words as they are.
function put(node, refs, make) {
  const t = node.data, f = document.createDocumentFragment(); let at = 0, n = 0;
  for (const r of refs) { const a = make(r); if (!a) continue; a.textContent = t.slice(r.i, r.j); f.append(t.slice(at, r.i), a); at = r.j; n++; }
  if (!n) return;
  f.append(t.slice(at));
  // In a row of boxes each piece would become a box of its own.
  if (/flex|grid/.test(getComputedStyle(node.parentElement).display)) { const s = document.createElement('span'); s.append(f); node.replaceWith(s); } else node.replaceWith(f);
}
const pageLink = (doc, page, find) => { const a = document.createElement('a'); a.className = 'xref'; a.dataset.doc = doc; a.dataset.page = page; if (find) a.dataset.find = find; return a; };

// ---------------------------------------------------------------- pages
// The book's own text. The links get their addresses from library.js afterwards.
export function markPages(el, doc) {
  // Links made when the book was converted, where the words beside them name another book.
  for (const a of $$('a.xref', el)) {
    if (!/^\s*(?:pages?|pp?\.)/i.test(a.textContent)) continue;
    const d = namedAround(a.previousSibling?.nodeType === 3 ? a.previousSibling.data : '', a.nextSibling?.nodeType === 3 ? a.nextSibling.data : '');
    if (d) a.dataset.doc = d;
  }
  const opts = { doc, letters: doc !== PH };
  for (const n of texts(el, SKIP)) {
    const prev = n.previousSibling, cell = /^T[DH]$/.test(n.parentElement.tagName) && n.parentElement.childNodes.length === 1;
    const refs = pageRefs(n.data, { ...opts, cell, tail: prev?.matches?.('a.xref') ? prev.dataset.doc : null });
    if (refs.length) put(n, refs, r => pageLink(r.doc, r.page));
  }
  // Tables with a column of page numbers: under "PAGE", or a contents list without column names.
  for (const t of $$('table', el)) {
    const head = [...t.tHead?.rows[0]?.cells || []], rows = [...t.tBodies[0]?.rows || []];
    head.forEach((h, k) => {
      const cells = rows.map(r => r.cells[k]).filter(Boolean), num = /^\s*\d{1,3}\s*$/;
      const named = /\bpage$/i.test(h.textContent.trim()), list = k === head.length - 1 && k > 0 && num.test(h.textContent) && cells.length > 2 && [h, ...cells].every((c, i, all) => num.test(c.textContent) && (!i || +c.textContent >= +all[i - 1].textContent));
      if (!named && !list) return;
      for (const c of list ? [h, ...cells] : cells) {
        const n = c.childNodes.length === 1 && c.firstChild.nodeType === 3 && c.firstChild, m = n && /(\d{1,3})\s*$/.exec(n.data);
        if (m) put(n, [{ i: m.index, j: m.index + m[1].length, doc, page: +m[1] }], r => pageLink(r.doc, r.page));
      }
    });
  }
}

// ---------------------------------------------------------------- handouts, maps and other numbered material
let hand = { at: 0 };
function handouts() {
  if (!S.camp || !S.user) return Promise.resolve([]);
  const key = S.camp.id + S.user.id;
  if (hand.key !== key || Date.now() - hand.at > 60e3) hand = { key, at: Date.now(), rows: q(sb.from('handouts').select('id,title,body').eq('campaign_id', S.camp.id)).catch(() => []) };
  return hand.rows;
}
const codeOf = t => /^((?:MAP-DS-(?:\d\d|DIVIDE)|PH-0\d\d|[TS]\d\d[A-F]?)(?:-P)?)\b(?= [·/])/.exec(t)?.[1];
const pageOf = h => +(/Adventure Book, page (\d+)/.exec(h.body || '')?.[1] || 0);
async function material() {
  const L = await lib(), [rows, docs] = await Promise.all([handouts(), L.loadDocs().catch(() => [])]);
  const has = d => docs.some(x => x.doc === d), toc = has(AB) ? await L.loadToc(AB) : [], codes = new Map(), titles = new Map(), byPage = new Map();
  for (const h of rows) {
    const c = codeOf(h.title), p = pageOf(h); if (p && !byPage.has(p)) byPage.set(p, h);
    if (c) { if (!codes.has(c)) codes.set(c, h); continue; }
    // A portrait's title is a person's name, which is everywhere; a title that is also a scene's
    // name usually means the scene.
    if (!/\S \S/.test(h.title) || h.title.length < 8 || (p && !/^Handout pack/.test(h.body))) continue;
    if (toc.some(s => s.title.replace(/^[\d.]+ /, '').toLowerCase() === h.title.toLowerCase() && s.page !== p)) continue;
    if (!titles.has(h.title)) titles.set(h.title, h);
  }
  const section = c => toc.find(s => s.title.startsWith(c) && !/[\w-]/.test(s.title[c.length] || ''));
  const find = code => {
    let m;
    const h = codes.get(code) || codes.get(code.replace(/^PH-0*(\d)$/, 'PH-00$1'));
    if (h) return { h };
    if (m = /^Kit (\d+)$/.exec(code)) { const p = 393 + +m[1]; return +m[1] < 1 || +m[1] > 12 ? null : byPage.has(p) ? { h: byPage.get(p) } : has(AB) ? { doc: AB, page: p } : null; }
    if (m = /^H-(\d+)$/.exec(code)) return +m[1] <= 8 && has(AB) ? { doc: AB, page: 140, find: code } : +m[1] <= 32 && has(GM) ? { doc: GM, page: 168, find: code } : null;
    if (/^R\d/.test(code)) return has(AB) ? { doc: AB, page: 119, find: code } : null;
    const s = section(code.replace(/-[PG]$/, '')); return s ? { doc: AB, page: s.page } : null;
  };
  return { find, titles, section, any: rows.length || has(AB) };
}
// Links the numbered material and the handouts named in an element. gm-only codes such as "H-05"
// are looked for only in text from the books (book) or in a Dungeon Master's own pages.
export async function markMaterial(el, { book = null, codes = true } = {}) {
  if (!S.user || book === PH) return;
  const list = (el.nodeType ? texts(el, SKIP) : el).filter(n => n.parentElement?.closest(PROSE));
  if (!list.length || !(S.camp || list.some(n => codeRefs(n.data).length))) return;
  const m = await material(); if (!m.any) return;
  const names = [...m.titles.keys()].sort((a, b) => b.length - a.length), L = await lib(), toc = new Map();
  for (const n of list) {
    if (!n.isConnected && !el.contains?.(n)) continue;
    const c = codes ? codeRefs(n.data) : codeRefs(n.data).filter(r => m.find(r.code)?.h);
    const refs = [...c, ...titleRefs(n.data, names).filter(t => !c.some(r => t.i < r.j && t.j > r.i))].sort((a, b) => a.i - b.i);
    if (!refs.length) continue;
    const to = refs.map(r => r.title ? { h: m.titles.get(r.title) } : m.find(r.code));
    for (const t of to) if (t?.doc && !toc.has(t.doc)) toc.set(t.doc, await L.loadToc(t.doc));
    put(n, refs, r => {
      const t = to[refs.indexOf(r)]; if (!t) return null;
      if (t.h) { const a = document.createElement('a'); a.className = 'xref'; a.dataset.hand = t.h.id; if (r.code) a.dataset.code = r.code; a.href = route('handouts', t.h.id); a.title = t.h.title; return a; }
      const s = L.sectionAt(toc.get(t.doc), t.page); if (!s) return null;
      const a = pageLink(t.doc, t.page, t.find); a.href = L.libLink(S.camp?.id, t.doc, s.id); a.title = s.title; return a;
    });
  }
}

// ---------------------------------------------------------------- the rest of the site
// Text that is not a page of a book: which book does a bare "page 12" mean? The adventure's own
// pages are for the Dungeon Master and come from the Adventure Book. What people write to each
// other, and characters, go by the Player Handbook.
function meaning(n) {
  const p = n.parentElement, part = location.hash.split('/')[3] || '';
  if (p.closest('#cdock,.msg') || !S.camp || ['chat', 'dm', 'journal', 'homebrew', 'party', 'characters', 'character', 'calendar'].includes(part)) return { doc: PH };
  return isGM() ? { doc: AB, letters: true } : { doc: AB };
}
const HINT = /\d/;
async function scan(roots) {
  // Book text is done by library.js, which knows the book.
  const nodes = [...new Set(roots.flatMap(r => r.isConnected ? texts(r, SKIP + ',.book,#docbody') : []))];
  const found = nodes.filter(n => HINT.test(n.data)).map(n => ({ n, t: n.data, refs: pageRefs(n.data, meaning(n)) })).filter(x => x.refs.length);
  if (found.length) {
    const L = await lib(), docs = await L.loadDocs(), toc = new Map();
    for (const d of new Set(found.flatMap(x => x.refs.map(r => r.doc)))) if (docs.some(x => x.doc === d)) toc.set(d, await L.loadToc(d));
    for (const { n, t, refs } of found) if (n.isConnected && n.data === t) put(n, refs, r => {
      const s = toc.has(r.doc) && L.sectionAt(toc.get(r.doc), r.page); if (!s) return null;
      const a = pageLink(r.doc, r.page); a.href = L.libLink(S.camp?.id, r.doc, s.id); a.title = s.title; return a;
    });
  }
  if (!S.camp) return;
  const left = roots.flatMap(r => r.isConnected ? texts(r, SKIP + ',.book,#docbody') : []), gm = left.filter(n => meaning(n).letters);
  await markMaterial(gm); await markMaterial(left.filter(n => !gm.includes(n)), { codes: false });
}
export function watchRefs() {
  let todo = new Set(), timer = 0;
  const run = () => { timer = 0; const r = [...todo].filter(n => n.isConnected); todo = new Set(); if (S.user && r.length) scan(r.filter(n => !r.some(o => o !== n && o.contains(n)))).catch(e => console.warn('links:', e)); };
  new MutationObserver(ms => {
    for (const m of ms) for (const n of m.addedNodes) if ((n.nodeType === 1 || n.nodeType === 3) && !(n.nodeType === 1 && n.matches('a.xref'))) todo.add(n);
    if (todo.size && !timer) timer = setTimeout(run, 60);
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', click, true);
  addEventListener('hashchange', () => $('#refdlg')?.close());
}

// ---------------------------------------------------------------- opening one
let jump = null; // where on the next library page to land
function click(e) {
  const a = e.target.closest?.('a.xref,#refdlg a[href*="/library/"]');
  if (!a || !a.getAttribute('href') || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.target === '_blank') return;
  const inside = a.closest('#refdlg');
  if (a.dataset.hand) {
    if (a.closest('.vtt')) return; // the tabletop shows it over the map
    e.preventDefault(); e.stopPropagation(); openHandout(a.dataset.hand, a.dataset.code, !!inside).catch(fail); return;
  }
  const m = /\/library\/([^/]+)\/([^/]+)$/.exec(a.getAttribute('href')); if (!m) return;
  const doc = decodeURIComponent(m[1]), sec = decodeURIComponent(m[2]);
  if (a.matches('[data-lib-open]')) { jump = { doc, sec, page: a.dataset.page }; return; }
  if (!inside && a.closest('#docbody')) { jump = { doc, sec, page: a.dataset.page, find: a.dataset.find }; return; }
  if (!inside && a.closest('.gs-card,#dlg') && document.body.classList.contains('gs-on')) return; // the GM screen has its own window for pages
  e.preventDefault(); // (goes on to the page's own handlers: a path of steps remembers where it is)
  openPage(doc, sec, { ...a.dataset }, !!inside).catch(fail);
}
// Goes to the page or heading a link meant, inside the section that was opened.
export function landAt(el, { page, find } = {}) {
  const pages = $$('section.pg', el);
  const x = find ? $$('h3,h4,h5', el).find(h => h.textContent.trim().startsWith(find)) : pages.length > 1 && pages[0].dataset.page !== String(page) && pages.find(p => p.dataset.page === String(page));
  if (x) { x.style.scrollMarginTop = '80px'; x.scrollIntoView({ block: 'start' }); }
}
export function landOn(el, doc, sec) { const j = jump; jump = null; if (j && j.doc === doc && j.sec === sec && el.isConnected) landAt(el, j); }

const past = [];
let showing = null;
function win(again, inside) {
  let d = $('#refdlg');
  if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'refdlg' }); d.addEventListener('close', () => { past.length = 0; showing = null; d.replaceChildren(); }); d.addEventListener('click', e => { if (e.target === d) d.close(); }); document.body.append(d); }
  if (inside === true && showing) past.push(showing);
  showing = again;
  return d;
}
function head(d, note, title, tools = '') {
  d.innerHTML = `<div class="row top">${past.length ? '<button type="button" class="small" data-back>‹ Back</button>' : ''}<span class="note">${esc(note)}</span><span class="spacer"></span>${tools}<button type="button" class="small" data-x>Close</button></div><h2>${esc(title)}</h2>`;
  $('[data-x]', d).onclick = () => d.close();
  if (past.length) $('[data-back]', d).onclick = () => past.pop()('back');
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
export async function openPage(doc, sec, at = {}, inside = false) {
  const L = await lib(), docs = await L.loadDocs(), s = await q(sb.from('library_sections').select('id,title,page,html,body').eq('doc', doc).eq('id', sec).maybeSingle());
  if (!s) throw new Error('This page is not in the installed books any more.');
  const d = win(how => openPage(doc, sec, at, how).catch(fail), inside), page = at.page || s.page;
  head(d, `${docs.find(x => x.doc === doc)?.title || ''}${page ? ' · page ' + page : ''}`, s.title, `<a class="btn small" data-lib-open data-page="${esc(page || '')}" href="${esc(L.libLink(S.camp?.id, doc, sec))}">📖 Open in the library</a>`);
  const box = document.createElement('div'); box.className = 'book'; box.dataset.sec = sec;
  box.innerHTML = s.html ? L.dropTitle(clean(s.html), s.title) : `<p class="prose">${esc(s.body)}</p>`;
  const bar = (await import('./walk.js')).walkBar(doc, sec); if (bar) d.append(bar);
  d.append(box);
  await L.enhanceBook(box, doc, S.camp?.id);
  if (box.isConnected) landAt(box, at);
}
export async function openHandout(id, code, inside = false) {
  const h = await q(sb.from('handouts').select('*').eq('id', id).maybeSingle());
  if (!h) throw new Error('This handout is not available any more.');
  const d = win(how => openHandout(id, code, how).catch(fail), inside), pdf = /\.pdf$/i.test(h.file_path || '');
  const s = code && isGM() ? (await material()).section(code.replace(/-[PG]$/, '')) : null;
  head(d, isGM() ? h.audience === 'gm' ? 'Players can’t see this yet' : 'Shared with players' : 'Handout', h.title,
    `${s ? `<a class="xref" data-doc="${AB}" data-page="${s.page}" href="${esc((await lib()).libLink(S.camp.id, AB, s.id))}">GM version, page ${s.page}</a> ` : ''}<a class="btn small" href="${esc(route('handouts', h.id))}">🖼 Open in handouts</a> ${readLink({ handout: h.id })}`);
  const box = document.createElement('div'); d.append(box);
  const url = !h.file_path ? '' : pdf ? readHref({ handout: h.id, embed: true }) : await keptFile(h.file_path);
  box.innerHTML = `${!h.file_path ? '' : !url ? '<p class="muted">The file is not available.</p>' : pdf ? `<iframe src="${esc(url)}" title="${esc(h.title)}"></iframe>` : `<img class="whole" src="${esc(url)}" alt="${esc(h.title)}">`}${h.body ? `<div class="prose" style="margin-top:8px">${fmt(h.body)}</div>` : ''}`;
}
