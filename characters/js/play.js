/* "How to play": what a game's players and its GM need to know. The text is ../rules/<id>/play.md, where "# " starts a
   part (playing, running the game) and "## " a section. */
import { $, esc, md, gameById, PLAY } from './all.js';

const got = new Map();
const text = id => { if (!got.has(id)) got.set(id, fetch(new URL(`../rules/${id}/play.md`, import.meta.url)).then(r => { if (!r.ok) throw new Error('This page could not be loaded. Try again in a minute.'); return r.text(); }).catch(e => { got.delete(id); throw e; })); return got.get(id); };
const cut = (t, mark) => t.split(new RegExp(`^${mark} `, 'm')).slice(1).map(x => { const i = x.indexOf('\n'); return { name: x.slice(0, i < 0 ? undefined : i).trim(), text: i < 0 ? '' : x.slice(i + 1).trim() }; });
export async function playPage(m, id, at) {
  const g = gameById(id); if (!g || !PLAY.has(id)) throw new Error('There is no page about this game.');
  const parts = cut(await text(id), '#').map(p => ({ ...p, id: p.name.toLowerCase().replace(/[^a-z]+/g, '-') })), now = parts.find(p => p.id === at) || parts[0];
  document.title = `${g.short}: how to play · Plot & Party`;
  m.innerHTML = `<div class="pagehead"><div><h1>${g.tick} ${esc(g.name)}</h1><p>${esc(g.about)}</p></div><div class="row"><a class="btn primary" href="#/new/${esc(id)}">Make a character</a><a class="btn" href="#/">All games</a></div></div>
  <nav class="seg" aria-label="Parts">${parts.map(p => `<a class="btn ${p === now ? 'on' : ''}" ${p === now ? 'aria-current="page"' : ''} href="#/play/${esc(id)}/${p.id}">${esc(p.name)}</a>`).join('')}</nav>
  <div class="playpage">${cut(now.text, '##').map(s => `<section class="card"><h2>${esc(s.name)}</h2>${md(s.text)}</section>`).join('')}</div>
  <p class="note"><a href="#/credits">Whose game this is, and where the rules come from</a></p>`;
  scrollTo(0, 0);
}
