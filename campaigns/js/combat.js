// Encounter manager (Dungeon Master). Players follow along through the public mirror (party.js combatView).
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, on, route, CONDITIONS, ago } from './core.js';
import { loadSheets, rewardDialog } from './party.js';
import { storyFights, fightList } from './storyfights.js';
import { openFight } from './adventure.js';
import { fightModel, foeRow, pcRow, activePlayers, hasRewards, isDown } from './fightmodel.js';

// GM Reference Manual p.15–16 (2014 SRD encounter math): XP by CR, thresholds by level, group multipliers.
const CR_XP = { '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000, 24: 62000, 25: 75000, 26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000 };
const THRESH = [null, [25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400], [125, 250, 375, 500], [250, 500, 750, 1100], [300, 600, 900, 1400], [350, 750, 1100, 1700], [450, 900, 1400, 2100], [550, 1100, 1600, 2400], [600, 1200, 1900, 2800],
  [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500], [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400], [1600, 3200, 4800, 7200], [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500], [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700]];
const MULTS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
function multIndex(n) { return n <= 1 ? 1 : n === 2 ? 2 : n <= 6 ? 3 : n <= 10 ? 4 : n <= 14 ? 5 : 6; }
export function difficulty(foes, levels) {
  const xp = foes.reduce((a, f) => a + (CR_XP[String(f.cr ?? '')] || 0), 0);
  if (!xp || !levels.length) return null;
  let i = multIndex(foes.length); if (levels.length < 3) i = Math.min(7, i + 1); else if (levels.length >= 6) i = Math.max(0, i - 1);
  const adj = Math.round(xp * MULTS[i]);
  const t = [0, 1, 2, 3].map(k => levels.reduce((a, l) => a + (THRESH[Math.max(1, Math.min(20, l))]?.[k] || 0), 0));
  const label = adj >= t[3] ? 'Deadly' : adj >= t[2] ? 'Hard' : adj >= t[1] ? 'Medium' : adj >= t[0] ? 'Easy' : 'Trivial';
  return { xp, adj, mult: MULTS[i], t, label };
}

export async function encountersPage(m, id) {
  if (id) return tracker(m, id);
  const [list, story] = await Promise.all([q(sb.from('encounters').select('*').eq('campaign_id', S.camp.id).order('created_at', { ascending: false })), storyFights()]);
  const fromStory = fightList(story, { open: true });
  const g = st => list.filter(e => e.status === st);
  const row = e => `<li><div class="main"><div class="t"><a href="${route('encounters', e.id)}">${esc(e.name)}</a> ${e.status === 'active' ? `<span class="tag ok">Round ${e.round}</span>` : ''}${e.difficulty ? ` <span class="tag">${esc(e.difficulty)}</span>` : ''}</div><div class="note">${e.status === 'ended' ? 'Ended ' + esc(ago(e.ended_at)) + (e.outcome ? ' · ' + esc(e.outcome.slice(0, 100)) : '') : 'Created ' + esc(ago(e.created_at))}</div></div><a class="btn small ${e.status === 'active' ? 'primary' : ''}" href="${route('encounters', e.id)}">${e.status === 'prepared' ? 'Open' : e.status === 'active' ? 'Resume' : 'Review'}</a></li>`;
  m.innerHTML = `<div class="pagehead"><div><h1>Encounters</h1><p>Prepare fights ahead of time, launch them from the Adventure Guide, or build one on the spot.</p></div><button class="primary" id="ne">⚔️ New encounter</button></div>
   ${[['Running now', 'active'], ['Prepared', 'prepared'], ['From the adventure', ''], ['Finished', 'ended']].map(([l, st]) => !st ? (fromStory.html ? `<section class="card" id="storyf"><h2>${l}</h2><p class="note">Ready to run: stat blocks, numbers for the size of your party, and where everyone starts on the map. Start one here, from its scene, or from Fight at the table.</p>${fromStory.html}</section>` : '') : `<section class="card"><h2>${l}</h2>${g(st).length ? `<ul class="list">${g(st).map(row).join('')}</ul>` : '<p class="muted">None.</p>'}</section>`).join('')}`;
  fromStory.wire(m, openFight, x => { sessionStorage.setItem('7ds-run-fight', x.e.board.id); location.hash = route('table'); });
  act($('#ne', m), async () => {
    const d = dialog(`<form id="nef"><h2>New encounter</h2><label class="fld"><span>Name</span><input name="name" maxlength="160" required placeholder="Reef ambush"></label><label class="check"><input type="checkbox" name="pcs" checked> Add the party's characters</label><div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Create</button></div></form>`);
    $('#nef', d).onsubmit = async e => { e.preventDefault(); try { const enc = await createEncounter(e.target.name.value.trim(), { pcs: e.target.pcs.checked }); closeDialog(); location.hash = route('encounters', enc.id); } catch (x) { fail(x); } };
  });
}

export async function createEncounter(name, { pcs = true, foes = [], node = null, notes = '', rewards = {} } = {}) {
  const enc = await q(sb.from('encounters').insert({ campaign_id: S.camp.id, name, node_id: node, notes, rewards }).select().single());
  const rows = [];
  if (pcs) {
    const players = activePlayers().filter(p => p.char_id);
    const sheets = await loadSheets(players);
    for (const p of players) { const d = sheets.get(p.user_id); if (d) rows.push(pcRow(enc.id, p.user_id, d)); }
  }
  for (const f of foes) for (let i = 0; i < (f.count || 1); i++) rows.push(foeRow(enc.id, f, f.count > 1 ? i + 1 : 0));
  if (rows.length) await q(sb.from('combatants').insert(rows));
  return enc;
}

async function tracker(m, id) {
  const f = fightModel(await q(sb.from('encounters').select('*').eq('id', id).single()));
  let monsters = [];
  const reload = async () => { const list = q(sb.from('monsters').select('*').eq('campaign_id', S.camp.id).order('name')); await f.load(); monsters = await list; };
  await reload();
  const draw = () => {
    const { enc, cs, players, sheets } = f, o = f.ordered();
    const foes = cs.filter(c => c.kind === 'monster' || c.kind === 'npc');
    const diff = difficulty(foes.map(f => ({ cr: f.statblock?.cr })), players.filter(p => sheets.get(p.user_id)).map(p => +sheets.get(p.user_id).level || 1));
    m.innerHTML = `<div class="pagehead"><div><p><a href="${route('encounters')}">← All encounters</a></p><h1>${esc(enc.name)}</h1><p>${enc.status === 'prepared' ? 'Prepared. Players cannot see it yet.' : enc.status === 'active' ? `Round ${enc.round}. Players see names, order, conditions and how hurt each foe looks, but never their statistics.` : 'This encounter has ended.'}</p></div>
     <div class="row">${enc.node_id ? `<a class="btn" href="${route('adventure', enc.node_id)}">🗺 Its scene</a>` : ''}${enc.status === 'active' ? `<a class="btn" href="${route('table')}">⚓ The table</a>` : ''}${enc.status === 'prepared' ? '<button id="rollall">🎲 Roll initiative</button><button class="primary" id="start">⚔️ Start combat</button>' : enc.status === 'active' ? '<button id="prev">◀ Back</button><button class="primary" id="next">Next turn ▶</button><button id="end">End encounter</button>' : '<button id="reopen">Reopen</button>'}</div></div>
     <div class="cols"><div>
      <section class="card"><div class="row"><h2 style="margin:0">Initiative</h2><span class="spacer"></span><button class="small" id="addf">➕ Add creature</button><button class="small" id="addpc">➕ Add party</button></div>
      <ol class="init" style="margin-top:10px">${o.map((c, i) => row(c, i === enc.turn && enc.status === 'active')).join('') || '<li class="muted">Nobody here yet.</li>'}</ol>
      ${cs.some(c => c.hidden) ? `<h3>Waiting in the wings (hidden from players)</h3><ol class="init">${cs.filter(c => c.hidden).map(c => row(c, false)).join('')}</ol>` : ''}</section>
     </div><div>
      <section class="card"><h2>Difficulty</h2>${diff ? `<p><b style="font-size:20px">${diff.label}</b> · ${diff.xp.toLocaleString()} XP × ${diff.mult} = ${diff.adj.toLocaleString()} adjusted</p><p class="note">Party thresholds: Easy ${diff.t[0]}, Medium ${diff.t[1]}, Hard ${diff.t[2]}, Deadly ${diff.t[3]}. From GM Reference Manual p.16. Water, rescue, terrain, surprise and Silence change the odds.</p>` : '<p class="muted">Give creatures a challenge rating to see an estimate.</p>'}</section>
      <section class="card"><h2>Notes</h2><textarea id="enotes" rows="5" maxlength="8000" aria-label="Encounter notes">${esc(enc.notes)}</textarea>
       ${enc.status !== 'prepared' ? `<label class="fld" style="margin-top:8px"><span>Outcome (for the record)</span><textarea id="eout" rows="3" maxlength="4000">${esc(enc.outcome)}</textarea></label>` : ''}<p class="note" id="nsave"></p></section>
      ${hasRewards(enc) ? `<section class="card"><h2>Rewards</h2><p>${enc.rewards.xp ? enc.rewards.xp + ' XP each. ' : ''}${enc.rewards.crown ? enc.rewards.crown + ' Crowns each. ' : ''}${esc(enc.rewards.items || '')}</p><button id="give">Award these rewards</button></section>` : ''}
      <section class="card"><h2>Bestiary</h2><p class="note">Creatures you save here can be added to any encounter in this campaign.</p>${monsters.length ? `<ul class="list">${monsters.map(x => `<li><span class="main">${esc(x.name)} <span class="note">AC ${esc(x.data.ac ?? '–')} · HP ${esc(x.data.hp ?? '–')}${x.data.cr != null ? ' · CR ' + esc(x.data.cr) : ''}</span></span><button class="small" data-addm="${x.id}">Add</button></li>`).join('')}</ul>` : '<p class="muted">Empty so far.</p>'}</section>
     </div></div>`;
    wire();
  };
  const row = (c, current) => {
    const pct = c.hp_max ? Math.max(0, Math.min(100, (c.hp ?? 0) / c.hp_max * 100)) : 0;
    const sbk = c.statblock || {};
    return `<li class="${current ? 'cur' : ''} ${isDown(c) ? 'down' : ''} ${c.hidden ? 'hidden-c' : ''}" data-c="${c.id}">
     <input class="ini" type="number" value="${c.initiative ?? ''}" aria-label="Initiative for ${esc(c.name)}" data-ini style="width:52px;padding:4px;min-height:36px;text-align:center">
     <div><div class="nm">${esc(c.name)} ${c.public_name ? `<span class="note">(players see “${esc(c.public_name)}”)</span>` : ''} ${c.kind === 'pc' ? '<span class="tag">PC</span>' : c.kind === 'ally' ? '<span class="tag ok">Ally</span>' : ''}${current ? ' <span class="tag ok">Acting</span>' : ''}</div>
      <div class="sub">AC ${c.ac ?? '–'} · ${c.hp ?? '–'}/${c.hp_max ?? '–'} HP${c.temp ? ` +${c.temp}` : ''} ${sbk.cr != null && sbk.cr !== '' ? '· CR ' + esc(sbk.cr) : ''} ${(c.conditions || []).map(x => `<button class="cond" data-rmcond="${esc(x)}" title="Remove ${esc(x)}">${esc(x)} ✕</button>`).join('')}</div>
      <div class="hpbar"><i style="width:${pct}%"></i></div>
      <div class="row"><input type="number" min="0" placeholder="HP" data-amt style="width:80px;min-height:34px;padding:4px 6px" aria-label="Amount"><button class="small danger" data-dmg>Hit</button><button class="small" data-heal>Heal</button>
       <select data-cond style="width:auto;min-height:34px;padding:2px 6px" aria-label="Add condition"><option value="">+ Condition</option>${CONDITIONS.map(x => `<option>${x}</option>`).join('')}</select>
       ${c.kind !== 'pc' ? `<button class="small" data-hide>${c.hidden ? 'Reveal' : 'Hide'}</button>` : ''}<button class="small" data-down>${c.defeated ? 'Revive' : 'Defeated'}</button>${c.kind !== 'pc' ? '<button class="small" data-edit>Edit</button>' : ''}<button class="small ghost" data-rm aria-label="Remove">🗑</button></div>
      ${(sbk.text || (sbk.abilities || []).length) ? `<details class="x"><summary>Stat block${(sbk.abilities || []).length ? ' & abilities' : ''}</summary><div><div class="statblock prose">${esc(sbk.text || '')}</div>
        ${(sbk.abilities || []).map((a, i) => { const used = +(c.uses?.[i] || 0); return `<div class="row" style="margin-top:4px"><span class="main">${esc(a.name)} <span class="note">${a.max ? `${used}/${a.max} used` : ''}</span></span>${a.max ? `<button class="small" data-use="${i}" ${used >= a.max ? 'disabled' : ''}>Use</button><button class="small ghost" data-unuse="${i}" ${used ? '' : 'disabled'}>↺</button>` : ''}</div>`; }).join('')}</div></details>` : ''}
     </div><span></span></li>`;
  };
  const wire = () => {
    const { enc, cs } = f;
    const then = (sel, fn) => act($(sel, m), async () => { await fn(); draw(); });
    then('#start', f.start); then('#rollall', () => f.roll(true)); then('#next', f.next); then('#prev', f.prev); then('#reopen', f.reopen);
    act($('#end', m), async () => { if (!await f.end($('#eout')?.value)) return; draw(); if (hasRewards(f.enc)) $('#give')?.scrollIntoView(); });
    act($('#give', m), () => rewardDialog(f.withSheets(), { xp: enc.rewards.xp, crown: enc.rewards.crown, items: enc.rewards.items, why: enc.name }));
    const added = async () => { await reload(); draw(); };
    act($('#addf', m), () => f.foeDialog(null, added));
    act($('#addpc', m), async () => { if (await f.addParty()) draw(); });
    $$('[data-addm]', m).forEach(b => act(b, async () => { const x = monsters.find(y => y.id === b.dataset.addm); await f.addFoe({ ...x.data, name: x.name }); draw(); }));
    let nt; const notes = () => { clearTimeout(nt); $('#nsave').textContent = 'Saving…'; nt = setTimeout(async () => { try { await f.saveEnc({ notes: $('#enotes').value, outcome: $('#eout')?.value ?? f.enc.outcome }); $('#nsave').textContent = 'Saved'; } catch (x) { $('#nsave').textContent = x.message; } }, 700); };
    $('#enotes', m).oninput = notes; if ($('#eout', m)) $('#eout', m).oninput = notes;
    $$('[data-c]', m).forEach(li => {
      const c = cs.find(x => x.id === li.dataset.c);
      const amt = () => Math.max(0, Math.floor(+$('[data-amt]', li).value || 0));
      const then = (b, fn) => act(b, async () => { await fn(b); draw(); });
      const changeHp = fn => async () => { const n = amt(); if (!n) { toast('Type an amount first.', { err: true }); return; } await fn(c, n); draw(); };
      $('[data-ini]', li).onchange = async e => { try { await f.initiative(c, e.target.value === '' ? null : +e.target.value); draw(); } catch (x) { fail(x); } };
      act($('[data-dmg]', li), changeHp(f.hit)); act($('[data-heal]', li), changeHp(f.heal));
      $('[data-cond]', li).onchange = async e => { if (!e.target.value) return; try { await f.addCondition(c, e.target.value); draw(); } catch (x) { fail(x); } };
      $$('[data-rmcond]', li).forEach(b => then(b, () => f.dropCondition(c, b.dataset.rmcond)));
      then($('[data-hide]', li), () => f.hide(c)); then($('[data-down]', li), () => f.defeat(c)); then($('[data-rm]', li), () => f.remove(c));
      act($('[data-edit]', li), () => f.foeDialog(c, draw));
      $$('[data-use]', li).forEach(b => then(b, () => f.use(c, b.dataset.use)));
      $$('[data-unuse]', li).forEach(b => then(b, () => f.unuse(c, b.dataset.unuse)));
    });
  };
  draw();
  // The fight may also be run from the tabletop: follow it here.
  const busy = () => $('#dlg').open || document.activeElement?.matches('input,textarea,select');
  let t; const again = () => { clearTimeout(t); t = setTimeout(async () => { if (!m.isConnected || busy()) return; try { await f.load(); draw(); } catch (x) { fail(x); } }, 500); };
  on('encounters', p => {
    const n = p.new, e = f.enc; if (n?.id !== id || !m.isConnected || (n.turn === e.turn && n.round === e.round && n.status === e.status)) return;
    f.enc = { ...e, turn: n.turn, round: n.round, status: n.status };
    if (!busy()) draw();
  });
  on('combatants', p => { if (p.new?.encounter_id === id && !f.echoWait(p.new)) again(); });
  on('characters', again);
  on('back', async () => { // (the round and turn too: a lost connection may have missed them)
    if (!m.isConnected) return;
    try { const e = await q(sb.from('encounters').select('turn,round,status').eq('id', id).maybeSingle()); if (e) f.enc = { ...f.enc, ...e }; again(); } catch (x) { console.warn('fight', x); }
  });
}
