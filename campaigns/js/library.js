// Reference library: chapter navigation, full-text search, bookmarks, cross-references, quick reference.
import { sb, S, $, $$, esc, q, toast, fail, act, clean, isGM } from './core.js';
import { pinButton } from './screenwin.js';
import { walk, walkBar } from './walk.js';
import { markPages, markMaterial, landOn } from './refs.js';

export const QUICK = {
  'player-handbook': ['Actions & conditions', 'Conditions and resource pools', 'Attacks & timing', 'Damage & recovery', 'Skills at work', 'Resolve and mastery', 'A moment to breathe', 'Technique limits', 'Glossary'],
  'gm-manual': ['How Hard Is This Fight?', 'Challenge and Experience', 'Encounters and rulings', 'Quick rules', 'Treasure and commissions', 'Shops and rumors', 'Divine adjudication'],
  'adventure-book': ['Running your first session', 'At the table', 'Session navigator', 'Quick rules', 'Combat profiles', 'Encounter support', 'Shops and rumors'],
  'godshard-reference': []
};
// The book list and tables of contents are cached briefly; an empty list is never cached, so books
// installed while the site is open show up without a reload.
let docs = null, docsAt = 0; const toc = new Map();
export function resetLibraryCache() { docs = null; toc.clear(); }
const link = (cid, ...p) => (cid ? `#/c/${cid}/library/` : '#/library/') + p.filter(Boolean).map(encodeURIComponent).join('/');

export async function loadDocs() {
  if (!docs || !docs.length || Date.now() - docsAt > 5 * 60e3) { docs = await q(sb.from('library_docs').select('doc,title,kind,audience,summary,pdf_path,sort').order('sort')); docsAt = Date.now(); toc.clear(); }
  return docs;
}
export async function loadToc(doc) {
  if (!toc.get(doc)?.length) toc.set(doc, await q(sb.from('library_sections').select('id,ord,level,title,page,pages').eq('doc', doc).order('ord')));
  return toc.get(doc);
}

// The section a printed page is in; none for a page past the end of the book.
export function sectionAt(secs, p) {
  if (p > Math.max(0, ...secs.flatMap(s => s.pages?.length ? s.pages : [s.page || 0]))) return null;
  return secs.find(s => (s.pages || []).includes(p)) || [...secs].reverse().find(s => s.page != null && s.page <= p);
}
export const libLink = link;

export async function page(m, parts, cid) {
  m.classList.remove('full');
  const [docId, secId] = parts;
  const all = await loadDocs();
  if (!all.length) { m.innerHTML = `<div class="pagehead"><div><h1>Reference library</h1></div></div><div class="empty"><p>The books have not been installed on this site yet.</p><p class="note">A platform administrator loads them from the Administration page. Until then, the <a href="../handbook.pdf" target="_blank" rel="noopener">Player Handbook PDF</a> is available.</p></div>`; return; }
  if (docId === 'search') return searchPage(m, decodeURIComponent(parts[1] || ''), cid);
  if (!docId) return shelf(m, all, cid);
  const doc = all.find(d => d.doc === docId);
  if (!doc) { m.innerHTML = '<div class="empty">That book is not available to you.</div>'; return; }
  const sections = await loadToc(docId);
  const cur = sections.find(s => s.id === secId) || sections[0];
  const i = sections.indexOf(cur);
  const marks = await q(sb.from('library_bookmarks').select('*').order('created_at', { ascending: false })).catch(() => []);
  const marked = marks.some(b => b.doc === docId && b.section === cur.id);
  const quick = (QUICK[docId] || []).map(t => sections.find(s => s.title.toLowerCase() === t.toLowerCase())).filter(Boolean);
  m.innerHTML = `<div class="lib">
   <nav class="tree" aria-label="Contents">
    <select id="docpick" aria-label="Book">${all.map(d => `<option value="${d.doc}" ${d.doc === docId ? 'selected' : ''}>${esc(d.title)}${d.audience === 'gm' ? ' (GM)' : ''}</option>`).join('')}</select>
    <form id="sf" style="margin:8px 0"><input id="sq" type="search" placeholder="Search every book…" aria-label="Search the library"></form>
    <input id="tf" type="search" placeholder="Filter chapters…" aria-label="Filter the contents" style="margin-bottom:6px">
    <ul id="tocl">${sections.map(s => `<li data-t="${esc(s.title.toLowerCase())}"><a href="${link(cid, docId, s.id)}" class="${s.id === cur.id ? 'on' : ''}" style="padding-left:${(s.level - 1) * 14 + 8}px;${s.level === 1 ? 'font-weight:700' : ''}">${esc(s.title)}<span class="spacer"></span><small class="note">${s.page ?? ''}</small></a></li>`).join('')}</ul>
   </nav>
   <article class="doc book" id="docbody" aria-live="polite"><div class="loading"></div></article>
   <aside class="qref">
    <section class="card"><h3 style="margin-top:0">Quick reference</h3>${quick.length ? `<ul class="list">${quick.map(s => `<li><a href="${link(cid, docId, s.id)}">${esc(s.title)}</a></li>`).join('')}</ul>` : '<p class="note">Bookmark sections to keep them here.</p>'}</section>
    <section class="card"><h3 style="margin-top:0">🔖 Your bookmarks</h3>${marks.length ? `<ul class="list">${marks.map(b => `<li><a href="${link(cid, b.doc, b.section)}">${esc(b.title || b.section)}</a><span class="note">${esc(all.find(d => d.doc === b.doc)?.title || '')}</span></li>`).join('')}</ul>` : '<p class="note">None yet.</p>'}</section>
   </aside></div>`;
  $('#docpick', m).onchange = e => location.hash = link(cid, e.target.value);
  $('#sf', m).onsubmit = e => { e.preventDefault(); const v = $('#sq', m).value.trim(); if (v) location.hash = link(cid, 'search', v); };
  $('#tf', m).oninput = e => { const v = e.target.value.trim().toLowerCase(); $$('#tocl li', m).forEach(li => li.hidden = !!v && !li.dataset.t.includes(v)); };
  // Show the open section in the contents without moving the page (on a phone the contents sit
  // above the text, and scrolling the page to them would hide what you came to read).
  { const tree = $('.tree', m), on = $('#tocl .on', m); if (tree && on) tree.scrollTop = on.offsetTop - tree.offsetTop - tree.clientHeight / 2; }
  const body = $('#docbody', m);
  const sec = await q(sb.from('library_sections').select('*').eq('doc', docId).eq('id', cur.id).single());
  body.innerHTML = `<div class="row"><span class="note">${esc(doc.title)}${sec.page ? ' · page ' + sec.page : ''}</span><span class="spacer"></span>
    <button class="small" id="bmk">${marked ? '🔖 Bookmarked' : '🔖 Bookmark'}</button>${cid && isGM() ? '<button class="small" id="pin" title="Keep this page on your GM screen">🖥 Add to GM screen</button>' : ''}${doc.pdf_path ? `<button class="small" id="orig">📄 Original page</button>` : docId === 'player-handbook' ? `<a class="btn small" href="../handbook.pdf#page=${sec.pdf_page || sec.page || 1}" target="_blank" rel="noopener">📄 Original page</a>` : ''}</div>
    <h2>${esc(sec.title)}</h2>${sec.html ? dropTitle(clean(sec.html), sec.title) : `<p class="prose">${esc(sec.body)}</p>`}
    <div class="row" style="justify-content:space-between;margin-top:20px">${i > 0 ? `<a class="btn" href="${link(cid, docId, sections[i - 1].id)}">‹ ${esc(sections[i - 1].title)}</a>` : '<span></span>'}${i < sections.length - 1 ? `<a class="btn primary" href="${link(cid, docId, sections[i + 1].id)}">${esc(sections[i + 1].title)} ›</a>` : ''}</div>`;
  body.dataset.sec = cur.id;
  { const bar = walkBar(docId, cur.id); if (bar) body.prepend(bar); }
  enhance(body, docId, cid, all).then(() => landOn(body, docId, cur.id), fail);
  if ($('#pin', body)) pinButton($('#pin', body), () => ({ k: 'book', doc: docId, sec: cur.id, t: cur.title }));
  act($('#bmk', body), async () => {
    if (marked) await q(sb.from('library_bookmarks').delete().eq('doc', docId).eq('section', cur.id).eq('user_id', S.user.id));
    else await q(sb.from('library_bookmarks').insert({ doc: docId, section: cur.id, title: cur.title }));
    page(m, parts, cid);
  });
  // Opens in the site's own reader (phones often won't show a PDF themselves). The tab is opened
  // straight away, while the tap still counts, because phones block tabs opened after a wait.
  const orig = $('#orig', body);
  if (orig) orig.onclick = async () => {
    const w = window.open('about:blank', '_blank'); if (w) w.opener = null;
    try {
      const { data, error } = await sb.storage.from('library').createSignedUrl(doc.pdf_path, 3600);
      if (error) throw error;
      const url = `../reader/?file=${encodeURIComponent(data.signedUrl)}&title=${encodeURIComponent(doc.title || 'Book')}#page=${sec.pdf_page || sec.page || 1}`;
      if (w) w.location.href = url; else location.href = url;
    } catch (x) { w?.close(); fail(x); }
  };
  body.focus?.();
  scrollTo(0, 0);
}

// The book's own first heading usually repeats the section title shown above it.
export function dropTitle(html, title) {
  const norm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return html.replace(/^(<section[^>]*>)?((?:<figure>.*?<\/figure>\s*)?(?:<p class="label">[^<]*<\/p>\s*)?)<h2>([^<]*)<\/h2>/, (all, sec, pre, h) => norm(h.replace(/&amp;/g, '&')) === norm(title) ? (sec || '') + pre : all);
}

// Used by the adventure guide to show a scene's book text with working links and images.
export async function enhanceBook(el, docId, cid) { await enhance(el, docId, cid, await loadDocs()); }

// Cross-references, sortable tables, expandable stat blocks and private images.
async function enhance(el, docId, cid, all) {
  markPages(el, docId);
  for (const a of $$('a.xref', el)) {
    const d = a.dataset.doc || docId, p = +a.dataset.page;
    if (!all.some(x => x.doc === d)) { a.replaceWith(document.createTextNode(a.textContent)); continue; }
    const secs = await loadToc(d);
    const hit = sectionAt(secs, p);
    if (hit) a.href = link(cid, d, hit.id); else a.replaceWith(document.createTextNode(a.textContent));
  }
  walk(el, docId);
  for (const t of $$('table.it', el)) {
    const rows = [...t.tBodies[0]?.rows || []];
    if (rows.length > 8) { const f = document.createElement('input'); f.type = 'search'; f.placeholder = 'Filter this table…'; f.setAttribute('aria-label', 'Filter table'); f.oninput = () => { const v = f.value.toLowerCase(); rows.forEach(r => r.hidden = !!v && !r.textContent.toLowerCase().includes(v)); }; t.before(f); }
    $$('th', t).forEach((th, k) => { th.style.cursor = 'pointer'; th.title = 'Sort'; th.onclick = () => {
      const dir = th.dataset.dir === 'asc' ? 'desc' : 'asc'; th.dataset.dir = dir;
      const val = r => { const x = r.cells[k]?.textContent.trim() || ''; const n = parseFloat(x.replace(/[^\d.\-]/g, '')); return isNaN(n) ? x.toLowerCase() : n; };
      rows.sort((a, b) => { const A = val(a), B = val(b); return (A > B ? 1 : A < B ? -1 : 0) * (dir === 'asc' ? 1 : -1); }).forEach(r => t.tBodies[0].append(r)); }; });
  }
  for (const img of $$('img[data-lib]', el)) {
    const { data } = await sb.storage.from('library').createSignedUrl(img.dataset.lib, 3600);
    if (data) img.src = data.signedUrl; else img.closest('figure')?.remove();
  }
  await markMaterial(el, { book: docId }).catch(e => console.warn(e));
}

function shelf(m, all, cid) {
  m.innerHTML = `<div class="pagehead"><div><h1>Reference library</h1><p>The official books, searchable and cross-linked. GM books appear for people who run a campaign.</p></div></div>
   <form id="sf" class="row" style="margin-bottom:16px"><input id="sq" type="search" placeholder="Search every book: grappled, Resolve, Bellhaven, DC 15…" aria-label="Search the library" style="flex:1"><button class="primary">Search</button></form>
   <div class="cards">${all.map(d => `<a class="ctile" href="${link(cid, d.doc)}"><div class="top" style="background-image:url(../assets/art/${d.kind === 'adventure' ? 'map' : d.audience === 'gm' ? 'relics' : 'hero'}.jpg)"><h2>${esc(d.title)}</h2>${d.audience === 'gm' ? '<span class="tag gm" style="position:absolute;top:10px;right:10px">GM only</span>' : ''}</div><div class="body"><p>${esc(d.summary || '')}</p></div></a>`).join('')}</div>`;
  $('#sf', m).onsubmit = e => { e.preventDefault(); const v = $('#sq', m).value.trim(); if (v) location.hash = link(cid, 'search', v); };
}

async function searchPage(m, query, cid) {
  const all = await loadDocs();
  m.innerHTML = `<div class="pagehead"><div><p><a href="${link(cid)}">← Library</a></p><h1>Search</h1></div></div>
   <form id="sf" class="row" style="margin-bottom:16px"><input id="sq" type="search" value="${esc(query)}" aria-label="Search the library" style="flex:1"><select id="sd" style="width:auto"><option value="">All books</option>${all.map(d => `<option value="${d.doc}">${esc(d.title)}</option>`).join('')}</select><button class="primary">Search</button></form>
   <section class="card" id="res"><div class="loading"></div></section>`;
  const run = async () => {
    const v = $('#sq', m).value.trim(); if (!v) return;
    const rows = await q(sb.rpc('library_search', { p_query: v, p_doc: $('#sd', m).value || null }));
    $('#res', m).innerHTML = rows.length ? `<p class="note">${rows.length} result${rows.length === 1 ? '' : 's'}</p><ul class="results">${rows.map(r => `<li><a href="${link(cid, r.doc, r.id)}"><b>${esc(r.title)}</b></a> <span class="note">${esc(all.find(d => d.doc === r.doc)?.title || r.doc)}${r.page ? ' · p.' + r.page : ''}</span><small>${esc(r.snippet || '').replace(/&lt;(\/?)mark&gt;/g, '<$1mark>')}</small></li>`).join('')}</ul>` : '<p class="muted">Nothing found. Try fewer or different words.</p>';
  };
  $('#sf', m).onsubmit = e => { e.preventDefault(); history.replaceState(history.state, '', link(cid, 'search', $('#sq', m).value.trim())); run().catch(fail); };
  await run();
}
