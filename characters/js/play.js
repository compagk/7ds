/* The rules of a game, for its players and its GM. Two kinds, both under ../rules/<id>/:
   play.md         a short explanation in our own words ("# " starts a part, "## " a section): the games in PLAY
   book/index.json the text a publisher released for anyone to use (made by tools/rules/books.py): the games in BOOKS.
                   Its parts are pages of text (.md) or lists to search (.json: monsters, items, spells). */
import { $, esc, md, gameById, PLAY, BOOKS } from './all.js';

const got = new Map(), RULES = new URL('../rules/', import.meta.url);
const load = (path, kind) => { if (!got.has(path)) got.set(path, fetch(new URL(path, RULES)).then(r => { if (!r.ok) throw new Error('This page could not be loaded. Try again in a minute.'); return r[kind](); }).catch(e => { got.delete(path); throw e; })); return got.get(path); };
const cut = (t, mark) => t.split(new RegExp(`^${mark} `, 'm')).slice(1).map(x => { const i = x.indexOf('\n'); return { name: x.slice(0, i < 0 ? undefined : i).trim(), text: i < 0 ? '' : x.slice(i + 1).trim() }; });
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g, '');
const link = (id, part, entry) => `#/play/${esc(id)}/${part}${entry ? '/' + entry : ''}`;

export async function playPage(m, id, at, entry) {
  const g = gameById(id), book = BOOKS.has(id); if (!g || !book && !PLAY.has(id)) throw new Error('There is no page about this game.');
  const index = book ? await load(`${id}/book/index.json`, 'json') : null, parts = book ? index.parts : cut(await load(`${id}/play.md`, 'text'), '#').map(p => ({ ...p, id: slug(p.name) })), now = parts.find(p => p.id === at) || parts[0];
  const data = book ? await load(`${id}/book/${now.file}`, now.list ? 'json' : 'text') : now.text;
  document.title = `${g.short}: ${book ? now.name.toLowerCase() : 'how to play'} · Plot & Party`;
  const tabs = list => list.map(p => `<a class="btn small ${p === now ? 'on' : ''}" ${p === now ? 'aria-current="page"' : ''} href="${link(id, p.id)}">${esc(p.name)}</a>`).join(''), gm = parts.filter(p => p.gm);
  m.innerHTML = `<div class="pagehead"><div><h1>${g.tick} ${esc(g.name)}</h1><p>${esc(g.about)}</p></div><div class="row"><a class="btn primary" href="#/new/${esc(id)}">Make a character</a><a class="btn" href="#/">All games</a></div></div>
  <nav class="bookparts" aria-label="Parts">${gm.length ? `<div><b>For players</b>${tabs(parts.filter(p => !p.gm))}</div><div><b>For the game master</b>${tabs(gm)}</div>` : `<div>${tabs(parts)}</div>`}</nav>
  ${book ? `<h2>${esc(now.name)}</h2>` : ''}<div class="playpage" id="part"></div>
  <div id="ownbooks"></div><p class="note">${book ? esc(index.credit) + ' ' : ''}<a href="#/credits">Whose game this is, and where the rules come from</a></p>`;
  if (now.list) entries($('#part', m), id, now, data, entry); else pages($('#part', m), id, now, cut(data, '##'), entry);
  if (!entry) scrollTo(0, 0);
  import('../../campaigns/js/shelf.js').then(s => $('#ownbooks', m) && s.shelf($('#ownbooks', m), { game: id })).catch(e => console.warn(e)); // the person's own PDFs of this game
}
/* one opened entry can be shared: its place goes in the address without adding a step to Back */
const opened = (el, id, part, name) => { if (el.open) history.replaceState(null, '', link(id, part, slug(name))); };
const goTo = el => { el.open = true; el.scrollIntoView({ block: 'start' }); };

function pages(box, id, part, list, entry) {
  if (list.length < 9 && list.reduce((n, s) => n + s.text.length, 0) < 12000) { box.innerHTML = list.map(s => `<section class="card"><h2>${esc(s.name)}</h2>${md(s.text)}</section>`).join(''); return; }
  box.innerHTML = `<div class="row booktools"><input type="search" id="find" placeholder="Find in this part" aria-label="Find in this part"><button id="all" aria-pressed="false">Open all</button></div>${list.map((s, i) => `<details class="card" data-i="${i}"><summary>${esc(s.name)}</summary><div class="body"></div></details>`).join('')}<p class="empty" id="none" hidden>Nothing in this part has those words.</p>`;
  const els = [...box.querySelectorAll('details')], words = list.map(s => plain(s.name + ' ' + s.text)); let quiet = false;
  const fill = el => { const b = el.querySelector('.body'); if (!b.innerHTML) b.innerHTML = md(list[+el.dataset.i].text); };
  els.forEach((el, i) => { el.ontoggle = () => { if (el.open) { fill(el); if (!quiet) opened(el, id, part.id, list[i].name); } }; });
  $('#all', box).onclick = e => { const on = e.target.getAttribute('aria-pressed') !== 'true'; quiet = true; els.forEach(el => { el.open = on; }); setTimeout(() => { quiet = false; }, 50); e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? 'Close all' : 'Open all'; };
  $('#find', box).oninput = e => { const q = plain(e.target.value).split(/\s+/).filter(Boolean); let n = 0; els.forEach((el, i) => { const hit = q.every(w => words[i].includes(w)); el.hidden = !hit; n += hit; }); $('#none', box).hidden = !!n; };
  const i = list.findIndex(s => slug(s.name) === entry); if (i >= 0) { fill(els[i]); goTo(els[i]); } else if (!entry) { fill(els[0]); quiet = true; els[0].open = true; setTimeout(() => { quiet = false; }, 50); }
}
const num = l => l?.includes('/') ? 1 / +l.split('/')[1] : +l;
function entries(box, id, part, list, entry) {
  const level = id.startsWith('dnd5e') ? 'Challenge' : 'Level', uniq = k => [...new Set(list.map(r => r[k]).filter(x => x != null))], ls = uniq('l').sort((a, b) => num(a) - num(b)), ks = uniq('k'); if (part.by !== 'rarity') ks.sort(); else ks.sort((a, b) => ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact'].indexOf(a) - ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact'].indexOf(b));
  const sel = (n, label, xs, text) => xs.length > 1 ? `<select id="${n}" aria-label="${label}"><option value="">${label}</option>${xs.map(x => `<option value="${esc(x)}">${esc(text(x))}</option>`).join('')}</select>` : '';
  box.innerHTML = `<div class="row booktools"><input type="search" id="find" placeholder="Search ${list.length.toLocaleString()} ${esc(part.list)}" aria-label="Search ${esc(part.list)}">${sel('lv', 'Any ' + level.toLowerCase(), ls, x => `${level} ${x}`)}${sel('kd', part.by === 'rarity' ? 'Any rarity' : 'Any kind', ks, x => x)}</div><p class="note" id="count" role="status"></p><div id="rows"></div><p><button id="more" hidden>Show more</button></p>`;
  const names = list.map(r => plain([r.n, r.k].filter(Boolean).join(' '))), texts = part.pieces ? null : list.map(r => plain(r.t)), rows = $('#rows', box); let hits = [], shown = 0;
  const textOf = async i => part.pieces ? (await load(`${id}/book/${part.id}-${Math.floor(i / part.pieces)}.json`, 'json'))[i % part.pieces] : list[i].t;
  const add = n => {
    for (const i of hits.slice(shown, shown + n)) {
      const r = list[i], el = document.createElement('details'); el.className = 'card'; el.innerHTML = `<summary>${esc(r.n)} <span class="note">${esc([r.l != null ? `${level} ${r.l}` : '', r.k].filter(Boolean).join(' · '))}</span></summary><div class="body"></div>`;
      el.ontoggle = async () => { if (!el.open) return; opened(el, id, part.id, r.n); const b = el.querySelector('.body'); if (b.innerHTML) return; b.innerHTML = '<p class="note">Opening…</p>'; try { b.innerHTML = md(await textOf(i)); } catch (e) { b.innerHTML = ''; el.open = false; b.innerHTML = ''; $('#count', box).textContent = e.message; } };
      rows.append(el);
    }
    shown = Math.min(hits.length, shown + n); $('#more', box).hidden = shown >= hits.length; $('#count', box).textContent = hits.length ? `${hits.length.toLocaleString()} ${hits.length === 1 ? 'match' : 'matches'}${shown < hits.length ? `, showing ${shown}` : ''}` : 'Nothing matches. Try fewer words or another filter.';
  };
  const search = () => {
    const q = plain($('#find', box).value).split(/\s+/).filter(Boolean), l = $('#lv', box)?.value, k = $('#kd', box)?.value; rows.innerHTML = ''; shown = 0;
    const ok = i => (!l || list[i].l === l) && (!k || list[i].k === k), first = [], then = []; // names first, then the ones that only mention it
    list.forEach((r, i) => { if (!ok(i)) return; if (q.every(w => names[i].includes(w))) first.push(i); else if (texts && q.every(w => names[i].includes(w) || texts[i].includes(w))) then.push(i); });
    hits = [...first, ...then]; add(40);
  };
  $('#find', box).oninput = search; for (const s of ['#lv', '#kd']) { const el = $(s, box); if (el) el.onchange = search; } $('#more', box).onclick = () => add(80);
  search(); const i = entry ? list.findIndex(r => slug(r.n) === entry) : -1; if (i >= 0) { $('#find', box).value = list[i].n; search(); goTo(rows.children[hits.indexOf(i)] || rows.firstChild); }
}
