// Encounter manager (Dungeon Master). Players follow along through the public mirror (party.js combatView).
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, on, route, CONDITIONS, confirmBox, sg, ago } from './core.js';
import { loadSheets, adjust, rewardDialog } from './party.js';
import { hpMax, hp, ac, initBonus } from './rules.js';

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
  const list = await q(sb.from('encounters').select('*').eq('campaign_id', S.camp.id).order('created_at', { ascending: false }));
  const g = st => list.filter(e => e.status === st);
  const row = e => `<li><div class="main"><div class="t">${esc(e.name)} ${e.status === 'active' ? `<span class="tag ok">Round ${e.round}</span>` : ''}${e.difficulty ? ` <span class="tag">${esc(e.difficulty)}</span>` : ''}</div><div class="note">${e.status === 'ended' ? 'Ended ' + esc(ago(e.ended_at)) + (e.outcome ? ' · ' + esc(e.outcome.slice(0, 100)) : '') : 'Created ' + esc(ago(e.created_at))}</div></div><a class="btn small ${e.status === 'active' ? 'primary' : ''}" href="${route('encounters', e.id)}">${e.status === 'prepared' ? 'Open' : e.status === 'active' ? 'Resume' : 'Review'}</a></li>`;
  m.innerHTML = `<div class="pagehead"><div><h1>Encounters</h1><p>Prepare fights ahead of time, launch them from the Adventure Guide, or build one on the spot.</p></div><button class="primary" id="ne">⚔️ New encounter</button></div>
   ${[['Running now', 'active'], ['Prepared', 'prepared'], ['Finished', 'ended']].map(([l, st]) => `<section class="card"><h2>${l}</h2>${g(st).length ? `<ul class="list">${g(st).map(row).join('')}</ul>` : '<p class="muted">None.</p>'}</section>`).join('')}`;
  act($('#ne', m), async () => {
    const d = dialog(`<form id="nef"><h2>New encounter</h2><label class="fld"><span>Name</span><input name="name" maxlength="160" required placeholder="Reef ambush"></label><label class="check"><input type="checkbox" name="pcs" checked> Add the party's characters</label><div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Create</button></div></form>`);
    $('#nef', d).onsubmit = async e => { e.preventDefault(); try { const enc = await createEncounter(e.target.name.value.trim(), { pcs: e.target.pcs.checked }); closeDialog(); location.hash = route('encounters', enc.id); } catch (x) { fail(x); } };
  });
}

export async function createEncounter(name, { pcs = true, foes = [], node = null, notes = '', rewards = {} } = {}) {
  const enc = await q(sb.from('encounters').insert({ campaign_id: S.camp.id, name, node_id: node, notes, rewards }).select().single());
  const rows = [];
  if (pcs) {
    const players = S.party.filter(p => p.role === 'player' && p.status === 'active' && p.char_id);
    const sheets = await loadSheets(players);
    for (const p of players) { const d = sheets.get(p.user_id); if (!d) continue; rows.push({ encounter_id: enc.id, campaign_id: S.camp.id, name: d.name, kind: 'pc', member_user: p.user_id, init_bonus: initBonus(d), hp: hp(d), hp_max: hpMax(d), temp: +d.temp || 0, ac: ac(d), conditions: d.conditions || [], hidden: false, statblock: {}, uses: {}, notes: '', sort: 0, public_name: null, initiative: null, defeated: false }); }
  }
  for (const f of foes) for (let i = 0; i < (f.count || 1); i++) rows.push(foeRow(enc.id, f, f.count > 1 ? i + 1 : 0));
  if (rows.length) await q(sb.from('combatants').insert(rows));
  return enc;
}
function foeRow(eid, f, n) {
  return { encounter_id: eid, campaign_id: S.camp.id, name: f.name + (n ? ' ' + n : ''), public_name: f.public_name ? f.public_name + (n ? ' ' + n : '') : null, kind: f.kind || 'monster', init_bonus: +f.init || 0, hp: +f.hp || null, hp_max: +f.hp || null, temp: 0,
    ac: +f.ac || null, conditions: [], hidden: !!f.hidden, statblock: { cr: f.cr ?? null, text: f.text || '', abilities: f.abilities || [], source: f.source || '' }, uses: {}, notes: '', sort: 0, initiative: null, defeated: false, member_user: null };
}

async function tracker(m, id) {
  let enc = await q(sb.from('encounters').select('*').eq('id', id).single());
  let cs = [], sheets = new Map(), monsters = [];
  const players = S.party.filter(p => p.role === 'player' && p.status === 'active');
  const ordered = () => [...cs].filter(c => !c.hidden).sort((a, b) => (b.initiative ?? -99) - (a.initiative ?? -99) || b.init_bonus - a.init_bonus || a.sort - b.sort || a.created_at.localeCompare(b.created_at));
  const reload = async () => {
    [cs, monsters] = await Promise.all([q(sb.from('combatants').select('*').eq('encounter_id', id)), q(sb.from('monsters').select('*').eq('campaign_id', S.camp.id).order('name'))]);
    sheets = await loadSheets(players);
    for (const c of cs) if (c.kind === 'pc' && sheets.get(c.member_user)) { const d = sheets.get(c.member_user); c.hp = hp(d); c.hp_max = hpMax(d); c.temp = +d.temp || 0; c.conditions = d.conditions || []; }
  };
  await reload();
  const draw = () => {
    const o = ordered(), cur = o[enc.turn];
    const foes = cs.filter(c => c.kind === 'monster' || c.kind === 'npc');
    const diff = difficulty(foes.map(f => ({ cr: f.statblock?.cr })), players.filter(p => sheets.get(p.user_id)).map(p => +sheets.get(p.user_id).level || 1));
    m.innerHTML = `<div class="pagehead"><div><p><a href="${route('encounters')}">← All encounters</a></p><h1>${esc(enc.name)}</h1><p>${enc.status === 'prepared' ? 'Prepared. Players cannot see it yet.' : enc.status === 'active' ? `Round ${enc.round}. Players see names, order, conditions and how hurt each foe looks, but never their statistics.` : 'This encounter has ended.'}</p></div>
     <div class="row">${enc.status === 'prepared' ? '<button id="rollall">🎲 Roll initiative</button><button class="primary" id="start">⚔️ Start combat</button>' : enc.status === 'active' ? '<button id="prev">◀ Back</button><button class="primary" id="next">Next turn ▶</button><button id="end">End encounter</button>' : '<button id="reopen">Reopen</button>'}</div></div>
     <div class="cols"><div>
      <section class="card"><div class="row"><h2 style="margin:0">Initiative</h2><span class="spacer"></span><button class="small" id="addf">➕ Add creature</button><button class="small" id="addpc">➕ Add party</button></div>
      <ol class="init" style="margin-top:10px">${o.map((c, i) => row(c, i === enc.turn && enc.status === 'active')).join('') || '<li class="muted">Nobody here yet.</li>'}</ol>
      ${cs.some(c => c.hidden) ? `<h3>Waiting in the wings (hidden from players)</h3><ol class="init">${cs.filter(c => c.hidden).map(c => row(c, false)).join('')}</ol>` : ''}</section>
     </div><div>
      <section class="card"><h2>Difficulty</h2>${diff ? `<p><b style="font-size:20px">${diff.label}</b> · ${diff.xp.toLocaleString()} XP × ${diff.mult} = ${diff.adj.toLocaleString()} adjusted</p><p class="note">Party thresholds: Easy ${diff.t[0]}, Medium ${diff.t[1]}, Hard ${diff.t[2]}, Deadly ${diff.t[3]}. From GM Reference Manual p.16. Water, rescue, terrain, surprise and Silence change the odds.</p>` : '<p class="muted">Give creatures a challenge rating to see an estimate.</p>'}</section>
      <section class="card"><h2>Notes</h2><textarea id="enotes" rows="5" maxlength="8000" aria-label="Encounter notes">${esc(enc.notes)}</textarea>
       ${enc.status !== 'prepared' ? `<label class="fld" style="margin-top:8px"><span>Outcome (for the record)</span><textarea id="eout" rows="3" maxlength="4000">${esc(enc.outcome)}</textarea></label>` : ''}<p class="note" id="nsave"></p></section>
      ${enc.rewards && (enc.rewards.xp || enc.rewards.crown || enc.rewards.items) ? `<section class="card"><h2>Rewards</h2><p>${enc.rewards.xp ? enc.rewards.xp + ' XP each. ' : ''}${enc.rewards.crown ? enc.rewards.crown + ' Crowns each. ' : ''}${esc(enc.rewards.items || '')}</p><button id="give">Award these rewards</button></section>` : ''}
      <section class="card"><h2>Bestiary</h2><p class="note">Creatures you save here can be added to any encounter in this campaign.</p>${monsters.length ? `<ul class="list">${monsters.map(x => `<li><span class="main">${esc(x.name)} <span class="note">AC ${esc(x.data.ac ?? '–')} · HP ${esc(x.data.hp ?? '–')}${x.data.cr != null ? ' · CR ' + esc(x.data.cr) : ''}</span></span><button class="small" data-addm="${x.id}">Add</button></li>`).join('')}</ul>` : '<p class="muted">Empty so far.</p>'}</section>
     </div></div>`;
    wire();
  };
  const row = (c, current) => {
    const pct = c.hp_max ? Math.max(0, Math.min(100, (c.hp ?? 0) / c.hp_max * 100)) : 0;
    const sbk = c.statblock || {};
    return `<li class="${current ? 'cur' : ''} ${c.defeated || (c.hp != null && c.hp <= 0) ? 'down' : ''} ${c.hidden ? 'hidden-c' : ''}" data-c="${c.id}">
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
  // The turn is saved as a place in the order. When the order changes in mid-fight (someone is revealed,
  // hidden, added, removed or gets a new initiative), the marker stays on whoever is acting; if they
  // are the one who left, it goes to the next in line.
  const keepTurn = async change => {
    const was = enc.status === 'active' ? ordered()[enc.turn]?.id : null;
    await change();
    if (!was) return;
    const o = ordered(); let t = o.findIndex(c => c.id === was), r = enc.round;
    if (t < 0) { t = enc.turn; if (t >= o.length) { t = 0; if (o.length) r++; } }
    if (t !== enc.turn || r !== enc.round) enc = await q(sb.from('encounters').update({ turn: t, round: r }).eq('id', id).select().single());
  };
  const save = (c, patch) => q(sb.from('combatants').update(patch).eq('id', c.id));
  const wire = () => {
    act($('#start', m), async () => { await autoInit(); enc = await q(sb.from('encounters').update({ status: 'active', round: 1, turn: 0, started_at: new Date().toISOString() }).eq('id', id).select().single()); toast('Combat started. Players can now see the initiative order.'); draw(); });
    act($('#rollall', m), async () => { await autoInit(true); draw(); });
    act($('#next', m), async () => { const n = ordered().length; let t = enc.turn + 1, r = enc.round; if (t >= n) { t = 0; r++; } enc = await q(sb.from('encounters').update({ turn: t, round: r }).eq('id', id).select().single()); draw(); });
    act($('#prev', m), async () => { const n = ordered().length; let t = enc.turn - 1, r = enc.round; if (t < 0) { t = Math.max(0, n - 1); r = Math.max(1, r - 1); } enc = await q(sb.from('encounters').update({ turn: t, round: r }).eq('id', id).select().single()); draw(); });
    act($('#end', m), async () => { if (!await confirmBox('End this encounter? Players will see that combat is over.', 'End encounter')) return; enc = await q(sb.from('encounters').update({ status: 'ended', ended_at: new Date().toISOString(), outcome: $('#eout')?.value || enc.outcome }).eq('id', id).select().single()); draw(); if (enc.rewards && (enc.rewards.xp || enc.rewards.crown || enc.rewards.items)) $('#give')?.scrollIntoView(); });
    act($('#reopen', m), async () => { enc = await q(sb.from('encounters').update({ status: 'active' }).eq('id', id).select().single()); draw(); });
    act($('#give', m), () => rewardDialog(players.filter(p => sheets.get(p.user_id)), { xp: enc.rewards.xp, crown: enc.rewards.crown, items: enc.rewards.items, why: enc.name }));
    act($('#addf', m), () => foeDialog(null));
    act($('#addpc', m), async () => { const have = new Set(cs.filter(c => c.kind === 'pc').map(c => c.member_user)); const add = players.filter(p => sheets.get(p.user_id) && !have.has(p.user_id));
      if (!add.length) { toast('Everyone in the party is already here.'); return; }
      await q(sb.from('combatants').insert(add.map(p => { const d = sheets.get(p.user_id); return { encounter_id: id, campaign_id: S.camp.id, name: d.name, kind: 'pc', member_user: p.user_id, init_bonus: initBonus(d), hp: hp(d), hp_max: hpMax(d), ac: ac(d), conditions: d.conditions || [], temp: +d.temp || 0, hidden: false, statblock: {}, uses: {}, notes: '', sort: 0, public_name: null, initiative: null, defeated: false }; }))); await keepTurn(reload); draw(); });
    $$('[data-addm]', m).forEach(b => act(b, async () => { const x = monsters.find(y => y.id === b.dataset.addm); await q(sb.from('combatants').insert(foeRow(id, { ...x.data, name: x.name }, 0))); await keepTurn(reload); draw(); }));
    let nt; const notes = () => { clearTimeout(nt); $('#nsave').textContent = 'Saving…'; nt = setTimeout(async () => { try { enc = await q(sb.from('encounters').update({ notes: $('#enotes').value, outcome: $('#eout')?.value ?? enc.outcome }).eq('id', id).select().single()); $('#nsave').textContent = 'Saved'; } catch (x) { $('#nsave').textContent = x.message; } }, 700); };
    $('#enotes', m).oninput = notes; if ($('#eout', m)) $('#eout', m).oninput = notes;
    $$('[data-c]', m).forEach(li => {
      const c = cs.find(x => x.id === li.dataset.c);
      const amt = () => Math.max(0, Math.floor(+$('[data-amt]', li).value || 0));
      $('[data-ini]', li).onchange = async e => { try { await keepTurn(async () => { const v = e.target.value === '' ? null : +e.target.value; await save(c, { initiative: v }); c.initiative = v; }); draw(); } catch (x) { fail(x); } };
      const changeHp = async heal => {
        const n = amt(); if (!n) { toast('Type an amount first.', { err: true }); return; }
        let hpv = c.hp ?? 0, t = c.temp || 0;
        if (heal) hpv = Math.min(c.hp_max ?? hpv + n, Math.max(0, hpv) + n); else { const ft = Math.min(t, n); t -= ft; hpv = Math.max(0, hpv - (n - ft)); }
        if (c.kind === 'pc') await adjust(c.member_user, { hp: hpv, temp: t }, heal ? `healed ${n}` : `took ${n} damage`, true);
        c.hp = hpv; c.temp = t; await save(c, { hp: hpv, temp: t, defeated: c.kind !== 'pc' && hpv <= 0 ? true : c.defeated }); if (c.kind !== 'pc' && hpv <= 0) c.defeated = true; draw();
      };
      act($('[data-dmg]', li), () => changeHp(false)); act($('[data-heal]', li), () => changeHp(true));
      $('[data-cond]', li).onchange = async e => { const v = e.target.value; if (!v) return; try { c.conditions = [...new Set([...(c.conditions || []), v])]; if (c.kind === 'pc') await adjust(c.member_user, { conditions: c.conditions }, 'is ' + v, true); await save(c, { conditions: c.conditions }); draw(); } catch (x) { fail(x); } };
      $$('[data-rmcond]', li).forEach(b => act(b, async () => { c.conditions = c.conditions.filter(x => x !== b.dataset.rmcond); if (c.kind === 'pc') await adjust(c.member_user, { conditions: c.conditions }, '', true); await save(c, { conditions: c.conditions }); draw(); }));
      act($('[data-hide]', li), async () => { await keepTurn(async () => { await save(c, { hidden: !c.hidden }); c.hidden = !c.hidden; }); if (!c.hidden && enc.status === 'active') toast(`${esc(c.name)} joins the fight.`); draw(); });
      act($('[data-down]', li), async () => { c.defeated = !c.defeated; await save(c, { defeated: c.defeated }); draw(); });
      act($('[data-edit]', li), () => foeDialog(c));
      act($('[data-rm]', li), async () => { if (!await confirmBox(`Remove ${esc(c.name)} from this encounter?`, 'Remove')) return; await keepTurn(async () => { await q(sb.from('combatants').delete().eq('id', c.id)); cs = cs.filter(x => x !== c); }); draw(); });
      $$('[data-use]', li).forEach(b => act(b, async () => { c.uses = { ...(c.uses || {}), [b.dataset.use]: (+(c.uses?.[b.dataset.use]) || 0) + 1 }; await save(c, { uses: c.uses }); draw(); }));
      $$('[data-unuse]', li).forEach(b => act(b, async () => { c.uses = { ...(c.uses || {}), [b.dataset.unuse]: Math.max(0, (+(c.uses?.[b.dataset.unuse]) || 0) - 1) }; await save(c, { uses: c.uses }); draw(); }));
    });
  };
  // Initiative for everyone who has none, rolled on the server as GM-only rolls so they are on record.
  const autoInit = async (all = false) => {
    for (const c of cs) {
      if (c.initiative != null && !all) continue;
      const r = await q(sb.rpc('roll_dice', { p_campaign: S.camp.id, p_expression: '1d20' + (c.init_bonus ? sg(c.init_bonus) : ''), p_label: `Initiative: ${c.name}`, p_visibility: 'gm', p_whisper_to: [], p_as_name: c.name, p_mode: 'normal', p_channel: null }));
      c.initiative = r.total; await save(c, { initiative: r.total });
    }
  };
  const foeDialog = c => {
    const sbk = c?.statblock || {};
    const d = dialog(`<form id="ff"><h2>${c ? 'Edit' : 'Add'} creature</h2>
     <div class="grid2"><label class="fld"><span>Name (GM sees)</span><input name="name" required maxlength="120" value="${esc(c?.name || '')}"></label><label class="fld"><span>Name players see (optional)</span><input name="public_name" maxlength="120" value="${esc(c?.public_name || '')}" placeholder="Hooded figure"></label></div>
     <div class="grid3"><label class="fld"><span>AC</span><input type="number" name="ac" value="${c?.ac ?? ''}"></label><label class="fld"><span>Hit points</span><input type="number" name="hp" value="${c?.hp_max ?? ''}"></label><label class="fld"><span>Initiative bonus</span><input type="number" name="init" value="${c?.init_bonus ?? 0}"></label>
      <label class="fld"><span>Challenge rating</span><input name="cr" value="${esc(sbk.cr ?? '')}" placeholder="3 or 1/2"></label>${c ? '' : '<label class="fld"><span>How many</span><input type="number" name="count" min="1" max="20" value="1"></label>'}
      <label class="fld"><span>Side</span><select name="kind">${[['monster', 'Enemy'], ['npc', 'NPC'], ['ally', 'Ally']].map(([k, l]) => `<option value="${k}" ${c?.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
     <label class="fld"><span>Stat block (attacks, saves, traits; GM only)</span><textarea name="text" rows="6">${esc(sbk.text || '')}</textarea></label>
     <label class="fld"><span>Limited abilities to track, one per line as "Name / uses" (e.g. "Tidal Surge / 1")</span><textarea name="abil" rows="3">${esc((sbk.abilities || []).map(a => a.name + (a.max ? ' / ' + a.max : '')).join('\n'))}</textarea></label>
     ${c ? '' : '<label class="check"><input type="checkbox" name="hidden"> Hidden reinforcement (reveal it later)</label><label class="check"><input type="checkbox" name="save" checked> Also save to the campaign bestiary</label>'}
     <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">${c ? 'Save' : 'Add'}</button></div></form>`, { wide: true });
    $('#ff', d).onsubmit = async e => {
      e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
      const abilities = (v.abil || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, k] = l.split('/').map(x => x.trim()); return { name: n, max: +k || 0 }; });
      const f = { name: v.name.trim(), public_name: v.public_name.trim() || null, ac: v.ac, hp: v.hp, init: v.init, cr: v.cr.trim() || null, text: v.text, abilities, kind: v.kind, hidden: !!v.hidden, count: Math.max(1, Math.min(20, +v.count || 1)) };
      try {
        if (c) await save(c, { name: f.name, public_name: f.public_name, ac: +f.ac || null, hp_max: +f.hp || null, hp: c.hp == null || c.hp === c.hp_max ? (+f.hp || null) : c.hp, init_bonus: +f.init || 0, kind: f.kind, statblock: { ...sbk, cr: f.cr, text: f.text, abilities } });
        else {
          const rows = []; for (let i = 0; i < f.count; i++) rows.push(foeRow(id, f, f.count > 1 ? i + 1 : 0));
          await q(sb.from('combatants').insert(rows));
          if (v.save && !monsters.some(x => x.name === f.name)) await q(sb.from('monsters').insert({ campaign_id: S.camp.id, name: f.name, data: { ac: +f.ac || null, hp: +f.hp || null, init: +f.init || 0, cr: f.cr, text: f.text, abilities, kind: f.kind, public_name: f.public_name } }));
        }
        closeDialog(); await keepTurn(reload); draw();
      } catch (x) { fail(x); }
    };
  };
  draw();
  // Next turn may also be pressed at the tabletop or in session mode: follow it here.
  on('encounters', p => {
    const n = p.new; if (n?.id !== id || !m.isConnected || (n.turn === enc.turn && n.round === enc.round)) return;
    enc = { ...enc, turn: n.turn, round: n.round };
    if (!$('#dlg').open && !document.activeElement?.matches('input,textarea,select')) draw();
  });
  let t; on('characters', () => { clearTimeout(t); t = setTimeout(async () => { if ($('#dlg').open || document.activeElement?.matches('input,textarea,select')) return; await reload(); draw(); }, 500); });
}
