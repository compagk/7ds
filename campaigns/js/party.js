// Party: players see their crewmates; the Dungeon Master sees and adjusts every sheet.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, on, isGM, route, peopleArt, CONDITIONS, sg, isSeas } from './core.js';
import { hpMax, hp, ac, PB, passive, wealth, rCap, dCap, GODSHARD_RANKS, UNBOUND_RANKS, ABIL, M, saveBonus, brews, attacksOf, brewRest } from './rules.js';
import { memberRoute } from './ways.js';
import { loadParty } from './campaign.js';

const portrait = (d, p) => /^data:image/.test(d?.portrait || '') ? d.portrait : p?.portrait || peopleArt(d?.people || p?.people);

// A private message to one person, from wherever they are shown.
const msgButton = p => `<button class="small" data-msg="${p.user_id}">✉️ Message</button>`;
const wireMessages = m => $$('[data-msg]', m).forEach(b => act(b, async () => { location.hash = route('messages', await q(sb.rpc('start_dm', { p_campaign: S.camp.id, p_users: [b.dataset.msg], p_title: '' }))); }));

export async function partyPage(m, focus) {
  if (isGM()) return gmParty(m, focus);
  const players = S.party.filter(p => p.status === 'active');
  m.innerHTML = `<div class="pagehead"><div><h1>Party members</h1><p>${isSeas() ? 'Your crewmates and their sailors.' : 'The other players and their characters.'}</p></div><a class="btn" href="${route('messages')}">✉️ Message someone</a></div>
   <div id="combat"></div>
   <div class="cards">${players.map(p => `<div class="card ${p.user_id === focus ? 'here' : ''}"><div class="pc"><img src="${esc(p.portrait || peopleArt(p.people))}" alt=""><div>
     <h3 style="margin-top:0">${esc(p.char_name || (p.role === 'gm' ? 'Dungeon Master' : 'No character yet'))}</h3>
     <p class="note">${esc(p.display_name)}${p.role === 'gm' ? ' · <span class="tag gm">DM</span>' : ''}${p.people ? ' · ' + esc(p.people) + (p.level ? ' level ' + esc(p.level) : '') : ''}${p.crew_role ? ' · ' + esc(p.crew_role) : ''}${p.home ? ' · from ' + esc(p.home) : ''}</p>${p.user_id === S.user.id ? (p.role === 'player' ? `<a class="btn small" href="${memberRoute(p)}">🧑 Open my character</a>` : '') : msgButton(p)}</div></div></div>`).join('')}</div>`;
  wireMessages(m); if (focus) $('.here', m)?.scrollIntoView({ block: 'center' });
  await combatView($('#combat', m));
}

// Player-safe initiative order (reads the public mirror only).
export async function combatView(el) {
  const draw = async () => {
    if (!S.camp || !el.isConnected) return; // left the page meanwhile
    const enc = await q(sb.from('encounter_public').select('*').eq('campaign_id', S.camp.id).eq('status', 'active').order('updated_at', { ascending: false }).limit(1));
    if (!enc.length) { el.innerHTML = ''; return; }
    const e = enc[0];
    const cs = await q(sb.from('combatant_public').select('*').eq('encounter_id', e.encounter_id).order('ord'));
    el.innerHTML = `<section class="card" style="border-color:var(--red)"><h2>⚔️ ${esc(e.name)} <small>Round ${e.round}</small></h2>${orderList(cs, e.current)}</section>`;
  };
  await draw();
  let t; const again = () => { clearTimeout(t); t = setTimeout(draw, 250); };
  on('encounter_public', again); on('combatant_public', again);
}
// The turn order as players may see it.
export const orderList = (cs, current) => `<ol class="init">${cs.map(c => `<li class="${c.id === current ? 'cur' : ''} ${c.health === 'Down' ? 'down' : ''}">
      <span class="ini">${c.initiative ?? '–'}</span><div><div class="nm">${esc(c.name)}${c.id === current ? ' <span class="tag ok">Their turn</span>' : ''}${c.member_user === S.user.id ? ' <span class="tag">You</span>' : ''}</div>
      <div class="sub">${c.hp != null ? `${c.hp} / ${c.hp_max} HP${c.temp ? ` +${c.temp} temp` : ''}` : esc(c.health)} ${(c.conditions || []).map(x => `<span class="cond">${esc(x)}</span>`).join('')}</div></div><span></span></li>`).join('')}</ol>`;

// ---------------------------------------------------------------- GM party overview
const heard = new WeakSet();
async function gmParty(m, focus, quiet) {
  const players = S.party.filter(p => p.role === 'player' && p.status === 'active');
  const rows = await loadSheets(players);
  const card = p => {
    const d = rows.get(p.user_id);
    if (!d) return `<div class="card ${p.user_id === focus ? 'here' : ''}"><h3 style="margin-top:0">${esc(p.display_name)}</h3><p class="muted">Has not chosen a character yet.</p>${msgButton(p)}</div>`;
    const max = hpMax(d), cur = hp(d), pct = Math.max(0, Math.min(100, cur / max * 100));
    const discs = d.disciplines || [];
    return `<div class="card ${p.user_id === focus ? 'here' : ''}" data-u="${p.user_id}"><div class="pc"><img src="${esc(portrait(d, p))}" alt=""><div>
      <h3 style="margin-top:0">${esc(d.name)} <small>${esc(p.display_name)}</small></h3>
      <div class="note">${esc([d.people, d.system && !d.sum?.level ? '' : 'level ' + d.level, d.system && d.sum?.g].filter(Boolean).join(' · '))}${d.crewRole ? ' · ' + esc(d.crewRole) : ''}${d.xp ? ` · ${d.xp} XP` : ''}</div>
      <div class="hpbar" aria-label="Hit points"><i style="width:${pct}%"></i></div>
      <div class="stats"><div class="stat"><b>${cur}${d.temp ? `<small>+${d.temp}</small>` : ''}</b><span>of ${max} HP</span></div>${d.system ? otherStats(d) : `<div class="stat"><b>${ac(d)}</b><span>AC</span></div><div class="stat"><b>${passive(d)}</b><span>Passive Perc.</span></div>
       <div class="stat"><b>${d.resolve ?? 0}/${rCap(d)}</b><span>Resolve</span></div>`}${d.godshard?.bound ? `<div class="stat"><b>${d.reserve ?? 0}/${dCap(d)}</b><span>Divine Reserve</span></div>` : ''}${d.strain ? `<div class="stat"><b>${d.strain}</b><span>Strain</span></div>` : ''}</div>
      <div>${(d.conditions || []).map(c => `<span class="cond">${esc(c)}</span>`).join('')}${d.exhaustion ? `<span class="cond">Exhaustion ${d.exhaustion}</span>` : ''}${d.burnout ? '<span class="cond">Burnout</span>' : ''}</div>
     </div></div>
     <div class="row" style="margin-top:8px"><input type="number" min="0" inputmode="numeric" placeholder="HP" aria-label="Amount" class="amt" style="width:90px"><button class="small danger" data-hp="dmg">Damage</button><button class="small" data-hp="heal">Heal</button><button class="small" data-hp="temp">Temp</button><button class="small" data-cond>Conditions</button><button class="small" data-detail>Full sheet</button><button class="small" data-fig title="The character’s figure on the 3D table">🧍 Figure</button>${msgButton(p)}</div>
     ${d.system ? `<details class="x"><summary>Saves and skills</summary><div>${otherNumbers(d)}</div></details>` : `<details class="x"><summary>Unbound & Godshard</summary><div>${discs.length ? discs.map(x => `<div><b>${esc(x.name)}</b> · ${UNBOUND_RANKS[+x.rank || 1] || ''} (${esc(x.ability)})<div class="note">${esc((x.known || []).join(', '))}</div></div>`).join('') : '<p class="muted">No disciplines.</p>'}
      ${d.godshard?.bound ? `<p style="margin-top:8px"><b>Godshard:</b> ${esc(d.godshard.relic || 'Unnamed relic')} · ${esc(d.godshard.domain || '')} · ${GODSHARD_RANKS[+d.godshard.rank || 1]} mastery (${esc(d.godshard.ability)})${(d.godshard.techs || []).length ? `<br><span class="note">${esc(d.godshard.techs.join(', '))}</span>` : ''}</p>` : '<p class="note">No Godshard bound.</p>'}</div></details>`}
     <details class="x"><summary>Equipment & coins</summary><div><p><b>Coins:</b> ${d.system ? esc((d.sum?.coins || []).filter(c => +d.coins?.[c[0]]).map(c => `${+d.coins[c[0]]} ${c[1]}`).join(', ') || 'none') : `${['star', 'crown', 'sail', 'shell'].map(k => `${+d.coins?.[k] || 0} ${k[0].toUpperCase() + k.slice(1)}${(+d.coins?.[k] || 0) === 1 ? '' : 's'}`).join(', ')} <span class="note">(${wealth(d.coins).toLocaleString()} Crowns in all)</span>`}</p>
      <p><b>Weapons:</b> ${esc(attacksOf(d).map(w => w.name).join(', ') || '—')}</p><ul class="list">${(d.gear || []).map(g => `<li><span class="main">${esc(g.item)}</span><span class="note">×${esc(g.qty)}${g.loc ? ' · ' + esc(g.loc) : ''}</span></li>`).join('') || '<li class="muted">No gear.</li>'}</ul></div></details>
     ${brews(d).length ? `<details class="x"><summary>Homebrew (${brews(d).length})</summary><div><p>${esc(brews(d).map(b => b.name).join(', '))}</p><a href="${route('homebrew')}">Give or take back homebrew</a></div></details>` : ''}
     <details class="x"><summary>Notes & backstory</summary><div>${storyBits(d)}</div></details></div>`;
  };
  m.innerHTML = `<div class="pagehead"><div><h1>Party overview</h1><p>Live view of every ${isSeas() ? 'sailor' : 'character'}. Changes you make here go straight to the player's sheet.</p></div>
   <div class="row"><button class="primary" id="reward">🎁 Award rewards</button><button id="restall">🌙 Long rest for all</button></div></div>
   ${players.length ? `<div class="cards" id="pcs">${players.map(card).join('')}</div>` : `<div class="empty"><p>No players yet.</p><a class="btn primary" href="${route('crew')}">Invite players</a></div>`}`;
  const sheetOf = u => rows.get(u);
  $$('[data-u]', m).forEach(cardEl => {
    const u = cardEl.dataset.u, d = sheetOf(u);
    $$('[data-hp]', cardEl).forEach(b => act(b, async () => {
      const n = Math.max(0, Math.floor(+$('.amt', cardEl).value || 0)); if (!n) { toast('Type an amount first.', { err: true }); return; }
      const cur = hp(d), max = hpMax(d); let patch;
      if (b.dataset.hp === 'dmg') { const t = +d.temp || 0; const fromT = Math.min(t, n); patch = { temp: t - fromT, hp: Math.max(0, cur - (n - fromT)) }; }
      else if (b.dataset.hp === 'heal') patch = { hp: Math.min(max, Math.max(0, cur) + n), death: { s: 0, f: 0 } };
      else patch = { temp: Math.max(+d.temp || 0, n) };
      await adjust(u, patch, `${b.dataset.hp === 'dmg' ? 'took ' + n + ' damage' : b.dataset.hp === 'heal' ? 'healed ' + n : 'gained ' + n + ' temporary HP'}`);
    }));
    act($('[data-cond]', cardEl), () => conditionsDialog(u, d));
    act($('[data-detail]', cardEl), () => detailDialog(u, d));
    act($('[data-fig]', cardEl), () => figureOf(u));
  });
  act($('#reward'), () => rewardDialog(players.filter(p => rows.get(p.user_id))));
  act($('#restall'), async () => {
    const list = players.filter(p => rows.get(p.user_id));
    for (const p of list) { const d = rows.get(p.user_id); if (d.system) { await adjust(p.user_id, await longRest(d), '', true); continue; } await adjust(p.user_id, { hp: hpMax(d), temp: 0, resolve: rCap(d), reserve: dCap(d), hdSpent: Math.max(0, (+d.hdSpent || 0) - Math.max(1, Math.floor(d.level / 2))), flags: { ...(d.flags || {}), sr: false }, ...(brews(d).length ? { hbState: brewRest(d) } : {}), death: { s: 0, f: 0 }, exhaustion: Math.max(0, (+d.exhaustion || 0) - 1) }, '', true); }
    toast('Everyone finished a long rest.'); gmParty(m);
  });
  wireMessages(m); if (focus && !quiet) $('.here', m)?.scrollIntoView({ block: 'center' });
  if (heard.has(m)) return; heard.add(m); // (drawing again must not listen twice)
  let t; const again = () => { clearTimeout(t); t = setTimeout(() => { if (m.isConnected && !$('#dlg').open) gmParty(m, focus, true).catch(e => console.warn('party', e)); }, 400); }; on('characters', again); on('party', again);
}

// The figure on a player's token (figure.js), added or changed by the DM.
export async function figureOf(user) {
  const p = S.party.find(x => x.user_id === user), { openFigure } = await import('./figure.js');
  return openFigure({ sb, uid: user, id: p.char_id, name: p.char_name, gm: true });
}

// Characters of other games: the numbers their builder worked out (rules.js).
const otherStats = d => (d.sum?.stats || []).slice(0, 5).map(s => `<div class="stat"><b>${esc(s[1])}</b><span>${esc(s[0])}</span></div>`).join('');
const otherNumbers = d => [['Saves', d.sum?.saves], ['Skills', d.sum?.skills]].filter(x => x[1]?.length).map(([t, l]) => `<p><b>${t}:</b> ${l.map(x => `${esc(x[0])} ${sg(x[1])}`).join(', ')}</p>`).join('') + ((d.sum?.casts || []).map(c => `<p><b>${esc(c[0])}:</b> save DC ${esc(c[1])}</p>`).join('')) || '<p class="muted">Nothing yet.</p>';
async function longRest(d) {
  const [{ rulesFor }, { restPatch }] = await Promise.all([import('../../characters/js/kit.js'), import('../../characters/js/rest.js')]), R = await rulesFor(d.system);
  return restPatch(R, d, R.rests?.find(r => r.reset?.includes('long')) || R.rests?.at(-1));
}

function storyBits(d) {
  if (d.system) return Object.entries(d.fields || {}).filter(x => x[1]).map(([k, v]) => `<p><b>${esc(k[0].toUpperCase() + k.slice(1).replace(/_/g, ' '))}:</b> <span class="prose">${esc(v)}</span></p>`).join('') + (d.notes ? `<p><b>Player notes:</b></p><p class="prose">${esc(d.notes)}</p>` : '') || '<p class="muted">Nothing written yet.</p>';
  const s = d.story || {};
  const bits = [['First Dream', s.dream1], ['Greater Ambition', s.dream2], ['Legendary Dream', s.dream3], ['Person or place that matters', s.matters], ['Changed during the voyage', s.changed], ['Why leaving', s.leaving], ['Left behind', s.behind], ['Why cooperate', s.cooperate], ['Promise or keepsake', s.promise], ['Custom from home', s.custom], [`Question for their people${d.people ? ` (${d.people})` : ''}`, s.peopleQ], ['Backstory', s.backstory]].filter(x => x[1]);
  return (bits.length ? bits.map(([k, v]) => `<p><b>${esc(k)}:</b> ${esc(v)}</p>`).join('') : '') + (d.notes ? `<p><b>Player notes:</b></p><p class="prose">${esc(d.notes)}</p>` : '') || '<p class="muted">Nothing written yet.</p>';
}

export async function loadSheets(players) {
  const map = new Map();
  const withChar = players.filter(p => p.char_id);
  if (!withChar.length) return map;
  const rows = await q(sb.from('characters').select('owner,id,data').in('owner', withChar.map(p => p.user_id)));
  for (const p of withChar) { const r = rows.find(x => x.owner === p.user_id && x.id === p.char_id); if (r) map.set(p.user_id, r.data); }
  return map;
}

export async function adjust(user, patch, reason, quiet) {
  const name = S.party.find(p => p.user_id === user)?.char_name || 'Character';
  await q(sb.rpc('gm_update_character', { p_campaign: S.camp.id, p_user: user, p_patch: patch, p_reason: reason ? `${name} ${reason}` : '' }));
  if (!quiet) toast(`${esc(name)} updated.`);
}

async function conditionsDialog(u, d) {
  let listed = CONDITIONS.filter(c => !/^Exhaustion/.test(c));
  if (d.system) listed = await import('../../characters/js/kit.js').then(k => k.rulesFor(d.system)).then(R => (R.conditions || []).map(c => c[0]), () => listed);
  const cur = new Set(d.conditions || []);
  const dl = dialog(`<form id="cdf"><h2>Conditions for ${esc(d.name)}</h2><div class="grid3">${listed.map(c => `<label class="check"><input type="checkbox" name="c" value="${esc(c)}" ${cur.has(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>
    <div class="grid2"><label class="fld"><span>Exhaustion level</span><input type="number" name="ex" min="0" max="6" value="${+d.exhaustion || 0}"></label>${d.system ? '' : `<label class="fld"><span>Strain</span><input type="number" name="st" min="0" max="3" value="${+d.strain || 0}"></label>`}</div>
    <label class="fld"><span>Other condition</span><input name="other" maxlength="40" placeholder="Cursed, Marked by the tide…"></label>
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Apply</button></div></form>`);
  $('#cdf', dl).onsubmit = async e => {
    e.preventDefault();
    const list = $$('[name=c]:checked', dl).map(i => i.value); const o = e.target.other.value.trim(); if (o) list.push(o);
    const keep = (d.conditions || []).filter(c => !CONDITIONS.includes(c) && !listed.includes(c) && c !== o && list.includes(c));
    try { await adjust(u, { conditions: [...new Set([...list, ...keep])], exhaustion: Math.max(0, Math.min(6, +e.target.ex.value || 0)), ...(d.system ? {} : { strain: Math.max(0, Math.min(3, +e.target.st.value || 0)) }) }, list.length ? 'is now ' + list.join(', ') : 'has no conditions'); closeDialog(); } catch (x) { fail(x); }
  };
}

function detailDialog(u, d) {
  const dl = dialog(`<h2>${esc(d.name)}</h2><p class="note">${d.system ? esc([d.people, d.sum?.level && 'level ' + d.sum.level, d.sum?.g].filter(Boolean).join(' · ')) : `${esc(d.people)} · level ${d.level} · proficiency ${sg(PB(d.level))}`}</p>
   ${d.system ? `<div class="stats">${(d.sum?.abilities || []).map(a => `<div class="stat"><b>${sg(a[3])}</b><span>${esc(a[1])}</span></div>`).join('')}${otherStats(d)}</div>${otherNumbers(d)}` : ''}<div class="stats" ${d.system ? 'hidden' : ''}>${ABIL.map(a => `<div class="stat"><b>${d.abilities?.[a] ?? 10}</b><span>${a} ${sg(M(d, a))} · save ${sg(saveBonus(d, a))}</span></div>`).join('')}</div>
   <form id="ddf"><div class="grid3">
    <label class="fld"><span>Current HP</span><input type="number" name="hp" value="${hp(d)}"></label>
    <label class="fld"><span>Temporary HP</span><input type="number" name="temp" min="0" value="${+d.temp || 0}"></label>
    ${d.system ? '' : `<label class="fld"><span>Resolve</span><input type="number" name="resolve" min="0" max="${rCap(d)}" value="${+d.resolve || 0}"></label>`}
    ${d.godshard?.bound ? `<label class="fld"><span>Divine Reserve</span><input type="number" name="reserve" min="0" max="${dCap(d)}" value="${+d.reserve || 0}"></label>` : ''}
    <label class="fld"><span>Experience</span><input type="number" name="xp" min="0" value="${+d.xp || 0}"></label>
    ${d.system ? '' : `<label class="fld"><span>Extra AC (magic, cover)</span><input type="number" name="acBonus" value="${+d.acBonus || 0}"></label>`}</div>
    <label class="fld"><span>Why (shown in the activity log, optional)</span><input name="why" maxlength="160"></label>
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Close</button><button class="primary">Save changes</button></div></form>
   <p class="note">Level ups, new techniques and gear changes stay with the player in the character builder, so the rules checks there still apply.</p>`, { wide: true });
  $('#ddf', dl).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); const patch = {};
    for (const k of ['hp', 'temp', 'resolve', 'reserve', 'xp', 'acBonus']) if (v[k] !== undefined && v[k] !== '') patch[k] = Math.round(+v[k]);
    try { await adjust(u, patch, v.why || ''); closeDialog(); } catch (x) { fail(x); }
  };
}

export async function rewardDialog(players, preset = {}) {
  const seas = isSeas(), sheets = seas ? null : await loadSheets(players), coinKinds = seas ? [] : [...new Map([...sheets.values()].flatMap(d => d.sum?.coins || [])).entries()];
  const dl = dialog(`<form id="rwf"><h2>Award rewards</h2>
   <fieldset style="border:0;padding:0"><legend class="note">Who gets it?</legend>${players.map(p => `<label class="check"><input type="checkbox" name="u" value="${p.user_id}" checked> ${esc(p.char_name)} <span class="note">(${esc(p.display_name)})</span></label>`).join('') || '<p>No characters yet.</p>'}</fieldset>
   <div class="grid3"><label class="fld"><span>Experience each</span><input type="number" name="xp" min="0" value="${preset.xp || ''}"></label>
   ${seas ? `<label class="fld"><span>Crowns each</span><input type="number" name="crown" min="0" value="${preset.crown || ''}"></label><label class="fld"><span>Sails each</span><input type="number" name="sail" min="0" value="${preset.sail || ''}"></label>
   <label class="fld"><span>Shells each</span><input type="number" name="shell" min="0"></label><label class="fld"><span>Stars each</span><input type="number" name="star" min="0"></label>` : coinKinds.map(([k, n]) => `<label class="fld"><span>${esc(n)} each</span><input type="number" name="c_${esc(k)}" min="0"></label>`).join('')}</div>
   <label class="fld"><span>Items (one per line, "2 x Healing draught" for several)</span><textarea name="items" rows="4">${esc(preset.items || '')}</textarea></label>
   <label class="fld"><span>Reason</span><input name="why" maxlength="160" value="${esc(preset.why || '')}" placeholder="${seas ? 'Salvage from the Copper Finch' : 'What they did to earn it'}"></label>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Give rewards</button></div></form>`);
  $('#rwf', dl).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    const users = $$('[name=u]:checked', dl).map(i => i.value);
    if (!users.length) { toast('Pick at least one character.', { err: true }); return; }
    const coins = {}; for (const k of ['star', 'crown', 'sail', 'shell']) if (+v[k]) coins[k] = Math.floor(+v[k]);
    const items = (v.items || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(\d+)\s*[x×]\s*(.+)$/i); return m ? { item: m[2].trim(), qty: +m[1] } : { item: l, qty: 1 }; });
    try { const n = await q(sb.rpc('gm_award', { p_campaign: S.camp.id, p_users: users, p_xp: Math.floor(+v.xp || 0), p_coins: coins, p_items: items, p_reason: v.why || '' }));
      const more = coinKinds.map(([k]) => [k, Math.floor(+v['c_' + k] || 0)]).filter(x => x[1]); // the server's own coins are 7 Deadly Seas'
      if (more.length) { const now = await loadSheets(players); for (const u of users) { const d = now.get(u); if (d) await adjust(u, { coins: { ...(d.coins || {}), ...Object.fromEntries(more.map(([k, x]) => [k, (+d.coins?.[k] || 0) + x])) } }, '', true); } }
      closeDialog(); toast(`Rewards given to ${n} character${n === 1 ? '' : 's'}.`); }
    catch (x) { fail(x); }
  };
}
