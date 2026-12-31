// Running a fight from the DM's tabletop: the turn order along the top of the map, a card for whoever
// is acting (or was tapped), and the ⚔️ Fight drawer with the whole list. The rules live in fightmodel.js.
//   strip, card: the two elements to draw into        api: what the tabletop does for the fight (see fightTable)
import { sb, S, $, $$, esc, q, toast, fail, act, on, route, CONDITIONS, dialog, closeDialog } from './core.js';
import { rewardDialog } from './party.js';
import { fightModel, hasRewards, isDown } from './fightmodel.js';
import { createEncounter } from './combat.js';
import { storyFights, fightList } from './storyfights.js';

const nameSeen = c => c.public_name || c.name;
export const tokenLabel = c => nameSeen(c).slice(0, 60); // foes are matched to their tokens by this
const pct = c => c.hp_max ? Math.max(0, Math.min(100, (c.hp ?? 0) / c.hp_max * 100)) : 0;
const FOLD = '7ds-vtt-card';

// Dice written in a stat block become buttons: "1d8+3" rolls as it is, "+5" rolls 1d20+5.
export function diceText(text) {
  const re = /(\d{1,2}d\d{1,3}(?:\s*[+\-−]\s*\d{1,3}(?!\d*d\d))?)|(?<![\w.)+\-−])([+−-]\d{1,2})(?![\w.%]|\s*(?:ft|feet|foot)\b)/g;
  let out = '', at = 0;
  for (const m of text.matchAll(re)) {
    if (m[2] && m[2][0] !== '+' && text[m.index - 1] !== '(') continue; // a lone "-2" is only a roll in "(-2)"
    const expr = (m[1] || '1d20' + m[2]).replace(/−/g, '-').replace(/\s+/g, '').replace(/[+-]0+$/, '');
    // What it is for: the word or two before a bonus ("Stealth +4"), or simply damage.
    const why = m[2] ? text.slice(0, m.index).split(/[.;:,()\n]/).findLast(x => x.trim())?.replace(/[+−-]?\d+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(-4).join(' ') || '' : 'damage';
    out += esc(text.slice(at, m.index)) + `<button type="button" class="sbroll" data-roll="${esc(expr)}" data-why="${esc(why)}" title="Roll ${esc(expr)}">${esc(m[0])}</button>`;
    at = m.index + m[0].length;
  }
  return out + esc(text.slice(at));
}

// api: tokens() on the board · color(c) · changed() the lit token may differ · setHidden(tokens, hidden)
//      · place(combatants, used, enc) puts foes on the board, hidden (used = ids of the tokens already paired up)
//      · tidy(used, enc) clears away foes that were set out for this fight but aren't in it · run(x) a fight from the adventure on its own board
//      · canPlace() · panel() redraw the drawer if open · roll(expr, label, { as, secret })
export async function fightTable({ strip, card, api }) {
  let f = null, picked = null, seq = 0, folded = (localStorage.getItem(FOLD) ?? (innerWidth <= 600 ? '0' : '1')) === '0', lastRoll = '', statsOpen = localStorage.getItem(FOLD + '-stats') === '1';
  const alive = () => strip.isConnected && !!S.camp;

  // ---- combatants and tokens
  // A player's token belongs to them; a foe's carries the name players see. When several share a name, they pair up in order.
  const byAge = (a, b) => (a.created_at || '').localeCompare(b.created_at || '') || a.id.localeCompare(b.id);
  const pairs = () => {
    const out = new Map(); if (!f) return out; // token id -> combatant
    const toks = [...api.tokens()].sort(byAge), used = new Set();
    for (const c of [...f.cs].sort(byAge)) {
      const t = toks.find(x => !used.has(x.id) && (c.kind === 'pc' ? x.member_user && x.member_user === c.member_user : !x.member_user && x.label === tokenLabel(c)));
      if (t) { used.add(t.id); out.set(t.id, c); }
    }
    return out;
  };
  const tokenOf = c => { for (const [id, x] of pairs()) if (x.id === c.id) return api.tokens().find(t => t.id === id); return null; };
  const waiting = () => [...pairs()].filter(([, c]) => c.kind !== 'pc' && !c.hidden).map(([id]) => api.tokens().find(t => t.id === id)).filter(t => t.hidden);

  const acting = () => f?.acting() || null;
  const shown = () => (f && f.cs.find(c => c.id === picked)) || acting();

  // ---- drawing
  const drawStrip = () => {
    const was = strip.hidden; strip.hidden = !f;
    if (!f) { strip.innerHTML = ''; return; }
    const o = f.ordered(), cur = acting(), sel = shown(), hid = f.cs.filter(c => c.hidden).length, foes = waiting();
    const left = $('.fs-list', strip)?.scrollLeft || 0;
    strip.innerHTML = `<span class="fs-round" title="${esc(f.enc.name)}">Round <b>${f.enc.round}</b></span>
      <button class="small" data-prev aria-label="Back one turn" title="Back one turn">◀</button>
      <div class="fs-list" role="list">${o.map(c => `<button type="button" role="listitem" class="fs-c ${c === cur ? 'cur' : ''} ${c === sel && c !== cur ? 'sel' : ''} ${isDown(c) ? 'down' : ''} ${c.kind}" data-c="${c.id}" ${c === cur ? 'aria-current="true"' : ''} title="${esc(c.name)}: ${c.hp ?? '–'}/${c.hp_max ?? '–'} HP"><span class="fs-i">${c.initiative ?? '–'}</span><span class="fs-n">${esc(c.name)}</span><span class="fs-h">${c.hp ?? '–'}</span><i style="width:${pct(c)}%"></i></button>`).join('') || '<span class="note">Nobody is in the order yet.</span>'}${hid ? `<span class="note fs-hid" title="Hidden creatures are in the Fight list">+${hid} hidden</span>` : ''}</div>
      ${foes.length ? `<button class="small" data-foes title="Players can't see ${foes.length === 1 ? 'this foe\'s token' : 'these foes\' tokens'} yet">👁 Show ${foes.length === 1 ? 'the foe' : foes.length + ' foes'} on the map</button>` : ''}
      <button class="primary small" data-next>Next turn ▶</button>`;
    const list = $('.fs-list', strip), now = $('.fs-c.cur', list);
    list.scrollLeft = left;
    if (now && (was || strip.dataset.cur !== cur.id)) list.scrollLeft = now.offsetLeft - list.offsetLeft - (list.clientWidth - now.offsetWidth) / 2;
    strip.dataset.cur = cur?.id || '';
    const turn = go => async () => { await go(); picked = null; draw(); };
    act($('[data-next]', strip), turn(f.next)); act($('[data-prev]', strip), turn(f.prev));
    act($('[data-foes]', strip), async () => { await api.setHidden(waiting(), false); draw(); });
    $$('[data-c]', strip).forEach(b => b.onclick = () => pick(b.dataset.c));
  };

  let cardFor = null;
  const drawCard = () => {
    const c = shown(); card.hidden = !c;
    if (!c) { card.innerHTML = ''; cardFor = null; return; }
    // Keep a half-typed amount and the place in the stat block when something else changes.
    const same = cardFor === c.id, amt0 = same && $('[data-amt]', card)?.value || '', typing = same && document.activeElement === $('[data-amt]', card), top = same && $('.fc-stats', card)?.scrollTop || 0;
    if (!same) lastRoll = '';
    cardFor = c.id;
    const cur = acting(), sbk = c.statblock || {}, abil = sbk.abilities || [], stats = sbk.text || abil.length;
    card.classList.toggle('folded', folded);
    card.innerHTML = `<div class="fc-head"><button type="button" class="fc-t" data-fold aria-expanded="${!folded}" title="${folded ? 'Open' : 'Fold'} this card"><b>${esc(c.name)}</b>${c === cur ? '<span class="tag ok">Acting</span>' : ''}${c.hidden ? '<span class="tag gm">Hidden</span>' : ''}${isDown(c) ? '<span class="tag warn">Down</span>' : ''}<span class="note">AC ${c.ac ?? '–'}</span><span class="fc-hp"><b>${c.hp ?? '–'}</b>/${c.hp_max ?? '–'}${c.temp ? ` <span class="note">+${c.temp} temp</span>` : ''}</span><span aria-hidden="true">${folded ? '▴' : '▾'}</span></button>${picked && cur && c !== cur ? '<button class="small" data-back title="Back to whoever is acting">↩ Acting</button>' : ''}</div>
      <div class="fc-body"><div class="hpbar"><i style="width:${pct(c)}%"></i></div>
      ${folded ? '' : `<div class="fc-row"><input type="number" min="0" inputmode="numeric" placeholder="HP" data-amt aria-label="Amount for ${esc(c.name)}" value="${esc(amt0)}"><button class="small danger" data-hit>Hit</button><button class="small" data-heal>Heal</button>
        <select data-cond aria-label="Add condition"><option value="">+ Condition</option>${CONDITIONS.map(x => `<option>${x}</option>`).join('')}</select>
        ${c.kind !== 'pc' ? `<button class="small" data-hide title="${c.hidden ? 'Players see it in the turn order and on the map' : 'Take it off the players\' turn order and map'}">${c.hidden ? '👁 Reveal' : '🙈 Hide'}</button>` : ''}<button class="small" data-down>${c.defeated ? 'Revive' : 'Defeated'}</button>${c.kind !== 'pc' ? '<button class="small ghost" data-edit aria-label="Edit creature" title="Edit creature">✏️</button>' : ''}</div>
      ${(c.conditions || []).length ? `<div class="fc-conds">${c.conditions.map(x => `<button class="cond" data-rmcond="${esc(x)}" title="Remove ${esc(x)}">${esc(x)} ✕</button>`).join('')}</div>` : ''}
      ${stats ? `<details class="fc-d" ${statsOpen ? 'open' : ''}><summary>Attacks and stat block <span class="note" data-last>${lastRoll}</span></summary><div class="fc-stats">
        ${abil.map((a, i) => { const used = +(c.uses?.[i] || 0); return `<div class="fc-abil"><span>${esc(a.name)} ${a.max ? `<span class="note">${used}/${a.max} used</span>` : ''}</span>${a.max ? `<button class="small" data-use="${i}" ${used >= a.max ? 'disabled' : ''}>Use</button><button class="small ghost" data-unuse="${i}" ${used ? '' : 'disabled'} aria-label="Take back one use of ${esc(a.name)}">↺</button>` : ''}</div>`; }).join('')}
        <div class="fc-text">${diceText(sbk.text || '')}</div></div></details>` : ''}`}</div>`;
    if ($('.fc-stats', card)) $('.fc-stats', card).scrollTop = top;
    if (typing) $('[data-amt]', card)?.focus();
    const then = (sel, fn) => act($(sel, card), async () => { await fn(); draw(); });
    $('[data-fold]', card).onclick = () => { folded = !folded; localStorage.setItem(FOLD, folded ? '0' : '1'); drawCard(); };
    $('[data-back]', card)?.addEventListener('click', () => pick(null));
    if (folded) return;
    const hp = fn => async () => {
      const i = $('[data-amt]', card), n = Math.max(0, Math.floor(+i.value || 0)); if (!n) { toast('Type an amount first.', { err: true }); i.focus(); return; }
      await fn(c, n); if (cardFor === c.id && $('[data-amt]', card)) $('[data-amt]', card).value = ''; draw();
    };
    act($('[data-hit]', card), hp(f.hit)); act($('[data-heal]', card), hp(f.heal));
    $('[data-amt]', card).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-hit]', card).click(); } };
    $('[data-cond]', card).onchange = async e => { const v = e.target.value; e.target.blur(); if (!v) return; try { await f.addCondition(c, v); draw(); } catch (x) { fail(x); } };
    $$('[data-rmcond]', card).forEach(b => act(b, async () => { await f.dropCondition(c, b.dataset.rmcond); draw(); }));
    then('[data-hide]', () => setHidden(c)); then('[data-down]', () => f.defeat(c));
    act($('[data-edit]', card), () => f.foeDialog(c, draw));
    $$('[data-use]', card).forEach(b => act(b, async () => { await f.use(c, b.dataset.use); draw(); }));
    $$('[data-unuse]', card).forEach(b => act(b, async () => { await f.unuse(c, b.dataset.unuse); draw(); }));
    const det = $('.fc-d', card); if (det) det.ontoggle = () => { if (det.isConnected) { statsOpen = det.open; localStorage.setItem(FOLD + '-stats', det.open ? '1' : '0'); } };
    $$('[data-roll]', card).forEach(b => act(b, async () => {
      const r = await api.roll(b.dataset.roll, b.dataset.why, { as: nameSeen(c), secret: c.hidden });
      if (r) { lastRoll = `🎲 <b>${r.total}</b> ${esc(b.dataset.why || r.expression)}`; const l = $('[data-last]', card); if (l && cardFor === c.id) l.innerHTML = lastRoll; }
    }));
  };

  // Hiding or revealing a creature does the same to its token.
  const setHidden = async c => {
    const t = tokenOf(c); await f.hide(c); // (the token is looked up first: its pairing doesn't depend on this)
    if (t && t.hidden !== c.hidden) await api.setHidden([t], c.hidden);
  };

  const draw = () => { if (!alive()) return; drawStrip(); drawCard(); api.changed(); api.panel(); };
  function pick(id) { picked = id && id !== acting()?.id ? id : null; if (id && folded) { folded = false; localStorage.setItem(FOLD, '1'); } draw(); }

  // ---- loading and following changes
  const load = async () => {
    const n = ++seq;
    const e = (await q(sb.from('encounters').select('*').eq('campaign_id', S.camp.id).eq('status', 'active').order('started_at', { ascending: false, nullsFirst: false }).limit(1)))[0];
    if (n !== seq || !alive()) return;
    if (!e) { f = null; picked = null; draw(); return; }
    const next = f?.enc.id === e.id ? f : fightModel(e); next.enc = e;
    await next.load();
    if (n !== seq || !alive()) return;
    f = next; draw();
  };
  let t; const again = () => { clearTimeout(t); t = setTimeout(() => load().catch(fail), 250); };
  // Redraws from elsewhere wait while a list of conditions is open or a button is being pressed.
  let pressing = false, td;
  for (const el of [strip, card]) el.addEventListener('pointerdown', () => { pressing = true; });
  const up = () => setTimeout(() => { pressing = false; }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  const soon = () => { clearTimeout(td); td = setTimeout(() => { if (!alive()) return; if (pressing || (card.contains(document.activeElement) && document.activeElement.matches('select'))) return soon(); draw(); }, 60); };
  on('back', again);
  on('encounters', async p => {
    const n = p.new; if (!n?.id) return;
    if (!f || n.id !== f.enc.id) { if (n.status === 'active' || !f) again(); return; }
    if (n.status !== 'active') { again(); return; }
    const moved = n.turn !== f.enc.turn || n.round !== f.enc.round; f.enc = { ...f.enc, ...n };
    if (moved) picked = null;
    // Deleted creatures send no event of their own, so the list is compared by id.
    try {
      const my = f, ids = await q(sb.from('combatants').select('id').eq('encounter_id', my.enc.id)); if (f !== my) return;
      if (ids.some(x => !my.cs.some(c => c.id === x.id))) return again();
      my.cs = my.cs.filter(c => ids.some(x => x.id === c.id)); soon();
    } catch (x) { fail(x); }
  });
  const held = new Map();
  const settle = cid => {
    const n = held.get(cid); if (!n || !f || !alive()) return held.delete(cid);
    const wait = f.echoWait(n); if (wait) { setTimeout(() => settle(cid), wait + 20); return; }
    held.delete(cid); if (n.encounter_id === f.enc.id && f.rowIn(n)) soon();
  };
  on('combatants', p => {
    const n = p.new; if (!f || !n?.id || n.encounter_id !== f.enc.id) return;
    // Just changed here: only the server's last word counts, once this person is done.
    held.set(n.id, n); settle(n.id);
  });
  on('characters', p => { if (!f) return; const pc = f.cs.some(c => c.member_user && c.member_user === p.new?.owner); if (!pc) return; if (f.sheetIn(p.new)) soon(); else if (!p.new.data) again(); });

  // ---- the ⚔️ Fight drawer
  async function drawer(el) {
    if (!f) return startList(el);
    const cur = acting(), li = c => `<li class="${c === cur ? 'cur' : ''} ${isDown(c) ? 'down' : ''} ${c.hidden ? 'hidden-c' : ''}" data-c="${c.id}"><input type="number" class="fd-ini" data-ini value="${c.initiative ?? ''}" aria-label="Initiative for ${esc(c.name)}"><button type="button" class="fd-n" data-pick><b>${esc(c.name)}</b><span class="note">${c.public_name ? `players see “${esc(c.public_name)}” · ` : ''}${c.hp ?? '–'}/${c.hp_max ?? '–'} HP · AC ${c.ac ?? '–'}${(c.conditions || []).length ? ' · ' + esc(c.conditions.join(', ')) : ''}</span></button>${c.hidden ? '<button class="small" data-show>👁 Reveal</button>' : ''}<button class="small ghost" data-rm aria-label="Remove ${esc(c.name)}">🗑</button></li>`;
    const hid = f.cs.filter(c => c.hidden);
    el.innerHTML = `<h3 class="fd-h">${esc(f.enc.name)} <span class="note">Round ${f.enc.round}</span></h3>
      <ol class="fd-list">${f.ordered().map(li).join('') || '<li class="muted">Nobody here yet.</li>'}</ol>
      ${hid.length ? `<h4 class="tool-h">Hidden from players</h4><ol class="fd-list">${hid.map(li).join('')}</ol>` : ''}
      <div class="row fd-b"><button class="small" data-addf>➕ Add creature</button><button class="small" data-addpc>➕ Add party</button><button class="small" data-place ${api.canPlace() ? '' : 'disabled'}>♟ Put this fight's foes on the board</button></div>
      <div class="row fd-b"><a class="btn small" href="${route('encounters', f.enc.id)}" target="_blank" rel="noopener">Full tracker</a><span class="spacer"></span><button class="small danger" data-end>End the fight</button></div>`;
    $$('[data-c]', el).forEach(row => {
      const c = f.cs.find(x => x.id === row.dataset.c);
      $('[data-pick]', row).onclick = () => pick(c.id);
      $('[data-ini]', row).onchange = async e => { e.target.blur(); try { await f.initiative(c, e.target.value === '' ? null : +e.target.value); draw(); } catch (x) { fail(x); } };
      act($('[data-show]', row), async () => { await setHidden(c); draw(); });
      act($('[data-rm]', row), async () => { if (await f.remove(c)) draw(); });
    });
    act($('[data-addf]', el), () => f.foeDialog(null, draw));
    act($('[data-addpc]', el), async () => { if (await f.addParty()) draw(); });
    act($('[data-place]', el), async () => { await place(true); draw(); });
    act($('[data-end]', el), async () => {
      const done = f; if (!await done.end()) return;
      f = null; picked = null; draw();
      if (hasRewards(done.enc)) rewardDialog(done.withSheets(), { xp: done.enc.rewards.xp, crown: done.enc.rewards.crown, items: done.enc.rewards.items, why: done.enc.name });
    });
  }
  async function startList(el) {
    const [list, story] = await Promise.all([q(sb.from('encounters').select('id,name,difficulty').eq('campaign_id', S.camp.id).eq('status', 'prepared').order('created_at', { ascending: false })), storyFights()]);
    if (!el.isConnected || f) return;
    const fromStory = fightList(story, { open: $('.fd-story details', el)?.open });
    el.innerHTML = `<p class="note">Starting a fight rolls initiative, shows the turn order to players and puts the foes on the map, hidden until you show them.</p>
      <div class="fd-story">${fromStory.html}</div>
      ${list.length ? `<h4 class="tool-h">Prepared</h4><ul class="list vtt-list">${list.map(e => `<li><a class="main" href="${route('encounters', e.id)}" target="_blank" rel="noopener" title="Open to change it">${esc(e.name)}${e.difficulty ? ` <span class="tag">${esc(e.difficulty)}</span>` : ''}</a><button class="primary small" data-start="${e.id}">Start</button></li>`).join('')}</ul>` : story.length ? '' : '<p class="muted">No prepared fights. Make one here, or launch one from a scene.</p>'}
      <button class="small" data-new>➕ New fight</button>`;
    fromStory.wire(el, async (...a) => launch(...a), x => api.run(x));
    $$('[data-start]', el).forEach(b => act(b, () => start(b.dataset.start)));
    act($('[data-new]', el), () => {
      const d = dialog(`<form id="nff"><h2>New fight</h2><label class="fld"><span>Name</span><input name="name" maxlength="160" required placeholder="Reef ambush"></label><p class="note">The party joins on its own. Add creatures from the Fight list once it has started.</p><div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Start</button></div></form>`);
      $('#nff', d).onsubmit = async e => { e.preventDefault(); const b = $('.primary', e.target); b.disabled = true; try { const enc = await createEncounter(e.target.name.value.trim()); closeDialog(); await start(enc.id); } catch (x) { b.disabled = false; fail(x); } };
    });
  }
  // A fight from a scene: the DM first checks who is in it, what players will call them and who starts hidden.
  function launch(name, opts, made) {
    if (f) { toast('A fight is already running. End it first.', { err: true }); return; }
    const foes = opts.foes || [];
    const d = dialog(`<form id="lff"><h2>⚔️ ${esc(name)}</h2><p class="note">Starting rolls initiative and shows players the turn order. Foes go on the map hidden, until you show them.</p>
      ${foes.length ? `<div class="lf-foes">${foes.map((x, i) => `<div class="lf-foe"><div><b>${esc(x.name)}</b>${x.count > 1 ? ` ×${+x.count}` : ''}<span class="note"> AC ${esc(x.ac ?? '–')} · HP ${esc(x.hp ?? '–')}</span></div><label class="fld"><span>Players see</span><input name="pub${i}" maxlength="110" value="${esc(x.public_name || '')}" placeholder="${esc(x.name)}"></label><label class="check"><input type="checkbox" name="hid${i}" ${x.hidden ? 'checked' : ''}> Not in the turn order yet</label></div>`).join('')}</div>` : '<p>Only the party for now. Add creatures from the Fight list.</p>'}
      <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button value="keep">Prepare for later</button><button class="primary" value="go">Start the fight</button></div></form>`);
    $('#lff', d).onsubmit = async e => {
      e.preventDefault(); const form = e.target, go = e.submitter?.value !== 'keep', bs = $$('button', form); bs.forEach(b => { b.disabled = true; });
      try {
        const enc = await createEncounter(name, { ...opts, foes: foes.map((x, i) => ({ ...x, public_name: form['pub' + i].value.trim() || null, hidden: form['hid' + i].checked })) });
        await made?.(); closeDialog();
        if (go) await start(enc.id); else { toast(`${esc(name)} is ready in the Fight list.`); api.panel(); }
      } catch (x) { bs.forEach(b => { b.disabled = false; }); fail(x); }
    };
  }
  async function place(tell) {
    const have = new Set(pairs().values()), add = f.cs.filter(c => c.kind !== 'pc' && !have.has(c));
    if (add.length) await api.place(add, new Set(pairs().keys()), f.enc);
    if (tell || add.length) toast(add.length ? `Added ${add.length} token${add.length === 1 ? '' : 's'}, hidden until you show them.` : 'Those foes are already on the board.');
  }
  async function start(id) {
    const next = fightModel(await q(sb.from('encounters').select('*').eq('id', id).single()));
    await next.load(); await next.start();
    seq++; f = next; picked = null; draw();
    if (api.canPlace()) { await place(false); await api.tidy(new Set(pairs().keys()), f.enc); draw(); }
  }

  await load();
  return {
    drawer, start, launch, running: () => !!f, redraw: () => { if (f) { drawStrip(); drawCard(); } },
    actingToken: () => { const c = acting(); return c ? tokenOf(c)?.id : null; },
    // A tap on a token: resolves to true when it belongs to someone in the fight, who then shows in the card.
    tap(tokenId) { const c = f && pairs().get(tokenId); if (!c) return false; pick(c.id); return true; },
    close() { clearTimeout(t); clearTimeout(td); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); },
  };
}
