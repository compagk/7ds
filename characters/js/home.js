/* The first page: everyone's characters and the games to start from. Also the credits page. */
import { $, $$, esc, ago, md, act, toast, S, sb, signIn, GAMES, SEAS, PLAY, BOOKS, gameById, rulesFor, sheetUrl, store } from './all.js';

const card = (g, href, extra = '') => `<a class="gamecard" href="${href}"><span class="ico" aria-hidden="true">${g.tick}</span><h3>${esc(g.name)}</h3><p>${esc(g.about)}</p><span class="note">${esc(g.note)}</span>${extra}</a>`;
const portrait = c => /^data:image\/|^https:/.test(c.portrait || '') ? `<img src="${esc(c.portrait)}" alt="">` : `<span class="ph" aria-hidden="true">${gameById(c.system)?.tick || '📜'}</span>`;

export async function home(m) {
  const [chars, own, gone] = await Promise.all([store.list(), store.rulesList().catch(() => []), store.deleted().catch(() => [])]), waiting = S.user ? store.guestCount() : 0, rules = new Map(own.map(r => ['own:' + r.id, r]));
  const link = c => c.system === '7ds' ? sheetUrl('7ds', c.id) : `#/sheet/${esc(c.id)}`;
  m.innerHTML = `<div class="pagehead"><div><h1>Characters</h1><p>${S.user ? 'Saved to your account.' : 'Saved on this device. Sign in to keep them online and join campaigns.'}</p></div>${S.user ? '' : '<button class="primary" id="sin">Sign in</button>'}</div>
  ${waiting ? `<div class="tip row"><span class="main">You made ${waiting === 1 ? 'a character' : waiting + ' characters'} on this device before you signed in.</span><button id="adopt">Add ${waiting === 1 ? 'it' : 'them'} to my account</button></div>` : ''}
  ${chars.length ? `<div class="gamecards">${chars.map(c => `<div class="charbox"><a class="charcard" href="${link(c)}">${portrait(c)}<span style="min-width:0"><b>${esc(c.name || 'Unnamed')}</b><span class="note">${esc([c.people, c.level ? 'level ' + c.level : ''].filter(Boolean).join(' · '))}</span><br><span class="tag">${esc(gameById(c.system)?.short || c.game || rules.get(c.system)?.name || 'Own rules')}</span></span></a><button data-del="${esc(c.id)}" title="Delete" aria-label="Delete ${esc(c.name || 'Unnamed')}">🗑</button></div>`).join('')}</div>` : '<div class="empty"><p>No characters yet. Pick a game below to make the first one.</p></div>'}
  ${gone.length ? `<details class="card" id="gone" style="margin-top:16px"><summary>Deleted characters (${gone.length})</summary><ul class="list">${gone.map(r => `<li><div class="main"><b>${esc(r.name || 'Unnamed')}</b><div class="note">${esc([gameById(r.system || '7ds')?.short || rules.get(r.system)?.name || 'Own rules', r.people, +r.level ? 'level ' + r.level : ''].filter(Boolean).join(' · '))} · deleted ${esc(ago(r.saved_at))}</div></div><button class="small" data-back="${r.id}">Bring back</button></li>`).join('')}</ul></details>` : ''}
  <h2 style="margin-top:30px">Start a new character</h2>
  <div class="gamecards">${GAMES.map(g => card(g, '#/new/' + g.id)).join('')}</div>
  <h2 style="margin-top:30px">Read the rules</h2><p class="muted">How to play and how to run each game. Where the publisher lets anyone share the rules, you can read them here, with monsters and treasure. The others are explained in our own words.</p>
  <p class="row">${GAMES.filter(g => PLAY.has(g.id) || BOOKS.has(g.id)).map(g => `<a class="btn small" href="#/play/${g.id}">${g.tick} ${esc(g.short)}</a>`).join('')}</p>
  <h2 style="margin-top:30px">Custom campaigns</h2><p class="muted">Characters for a game or world that someone designed themselves.</p>
  <div class="gamecards">${card(SEAS, '../builder/?new=1')}${own.map(r => card({ tick: '📜', name: r.name, about: r.base ? `Starts from ${gameById(r.base)?.name || 'another game'}.` : 'A game of its own.', note: r.local ? 'On this device only.' : r.mine ? 'Your rules.' : 'From your campaign.' }, '#/new/own:' + encodeURIComponent(r.id))).join('')}${card({ tick: '➕', name: 'Your own rules', about: 'Upload a document or a file with your species, classes, spells or a whole game.', note: 'Word, PDF, text or a rules file.' }, '#/rules')}</div>
  <p class="note" style="margin-top:24px"><a href="#/credits">Where the rules come from</a></p>`;
  const si = $('#sin', m); if (si) si.onclick = () => signIn(() => home(m));
  $$('[data-del]', m).forEach(b => act(b, async () => { const c = chars.find(x => x.id === b.dataset.del); if (await store.askRemove(c)) { toast(`<b>${esc(c.name || 'Unnamed')}</b> is deleted.`); await home(m); } }));
  $$('[data-back]', m).forEach(b => act(b, async () => { const r = gone.find(x => x.id === +b.dataset.back); await store.restore(r.id); toast(`<b>${esc(r.name || 'Unnamed')}</b> is back. If it was in a campaign, choose it there again.`, { ms: 8000 }); await home(m); }));
  const ad = $('#adopt', m); if (ad) act(ad, async () => { await store.adoptGuest(); toast('They are in your account now.'); await home(m); });
}

export async function credits(m) {
  const all = await Promise.all(GAMES.map(g => rulesFor(g.id).catch(() => null)));
  m.innerHTML = `<div class="pagehead"><div><h1>Where the rules come from</h1><p>Rules text is only built in where its publisher released it for others to use. The other games are explained in our own words. Names and trademarks belong to their owners, and none of them made, sponsored or approved this site.</p></div><a class="btn" href="#/">All characters</a></div>${GAMES.map((g, i) => `<section class="card"><h3>${esc(g.name)}</h3>${md((all[i] ? all[i].credits || '' : 'The rules could not be loaded. Try again when you are online.') + (g.mark ? '\n\n' + g.mark : '')).replace(/(https?:\/\/[^\s<]+[^\s<.,)])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')}</section>`).join('')}`;
}
