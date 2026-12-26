/* Which page to show:
   #/ all characters · #/new/<game> · #/build/<id>/<step> · #/sheet/<id>/<tab> · #/rules · #/play/<game>/<part>/<entry> · #/credits
   In a campaign: ?embed=1&campaign=<id>&char=<id>#<tab>, and ?new=1&campaign=<id>&game=<game>. */
import { $, esc, S, sb, P, EMBED, CAMP, rulesFor, store, fail } from './all.js';
import { moving, mend } from '../../campaigns/js/fresh.js';
import { open, newCharacter } from './open.js';

const m = $('#main'); let C = null, turn = 0;
if (EMBED) document.body.classList.add('embed');
const back = $('#tocamp'); if (CAMP && !EMBED) { back.hidden = false; back.href = `../campaigns/#/c/${encodeURIComponent(CAMP)}/character`; }
const oops = async e => { if (await mend(e, m)) return; console.warn(e); m.innerHTML = `<div class="empty"><p>${esc(e.message)}</p><p><a class="btn" href="#/">All characters</a></p></div>`; };

async function show() {
  const me = ++turn, hash = location.hash; let [, page, a, b, c] = hash.startsWith('#/') ? hash.split('/').map(x => decodeURIComponent(x || '')) : [];
  if (!page && P.get('char')) { page = 'sheet'; a = P.get('char'); b = hash.startsWith('#/') ? '' : hash.slice(1); }
  if (!page && P.get('new') && P.get('game') && !hash) { page = 'new'; a = P.get('game'); }
  try {
    if (C && (C.ch.id !== a || !['build', 'sheet'].includes(page))) { await C.close(); C = null; }
    if (page === 'new') { const R = await rulesFor(a), fresh = newCharacter(R); const lv = +P.get('level'); if (lv) fresh.level = R.level ? Math.max(R.level.min || 1, Math.min(R.level.max || 20, lv)) : lv; // (a game without levels still passes the campaign's level check)
      const c = await open(null, { fresh }); await c.close(); location.replace('#/build/' + c.ch.id); return; }
    if (page === 'build' || page === 'sheet') {
      if (!C) { m.innerHTML = '<div class="loading">Opening the character…</div>'; const c = await open(a); if (me !== turn) return c.close(); C = c; }
      document.title = `${C.ch.name || 'Character'} · Plot & Party`;
      C.status = () => { const s = $('#savestate'); if (s) { s.textContent = { saved: S.user ? 'Saved' : 'Saved on this device', saving: 'Saving…', error: 'Not saved' }[C.state]; s.classList.toggle('bad', C.state === 'error'); } };
      if (page === 'build') { const { builder } = await import('./build.js'); if (me === turn) { builder(m, C, b, step => { location.hash = `#/build/${a}/${step}`; }); scrollTo(0, 0); } }
      else { const { sheet } = await import('./sheet.js'); if (me === turn) sheet(m, C, b, t => history.replaceState(null, '', `#/sheet/${a}/${t}`)); }
      return;
    }
    document.title = 'Characters · Plot & Party';
    if (page === 'rules') return void await (await import('./files.js')).rulesPage(m);
    if (page === 'play') return void await (await import('./play.js')).playPage(m, a, b, c);
    const h = await import('./home.js'); if (page === 'credits') return void await h.credits(m); await h.home(m);
  } catch (e) { if (me === turn) oops(e); }
}
store.start().catch(fail).then(() => { addEventListener('hashchange', async () => { if (C) await C.flush(); if (!moving()) show(); }); show(); });
