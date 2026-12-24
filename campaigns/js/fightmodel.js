// The rules of a running fight, shared by the full tracker (combat.js) and the tabletop (fight.js):
// loading it, whose turn it is, damage, conditions, hiding and revealing, and adding creatures.
// Each function saves its change; whoever called it draws the result.
import { sb, S, $, esc, q, toast, fail, dialog, closeDialog, confirmBox, sg } from './core.js';
import { loadSheets, adjust } from './party.js';
import { hpMax, hp, ac, initBonus } from './rules.js';

export const activePlayers = () => S.party.filter(p => p.role === 'player' && p.status === 'active');
export const hasRewards = enc => !!(enc.rewards && (enc.rewards.xp || enc.rewards.crown || enc.rewards.items));
export const isDown = c => c.defeated || (c.hp != null && c.hp <= 0);

// The GM's notes on a homebrew creature come along; a fight's stat blocks are for the GM only.
const foeText = f => [f.text, f.secret && 'GM notes: ' + f.secret].filter(Boolean).join('\n\n');
// A fight's creatures for the party at the table. A creature may carry changes for other party sizes
// (size: { 3: { hp, count, text }, 5: … }): 3 counts for three or fewer, the highest for that many or more.
// Until players have characters it is set for four.
const sailors = () => activePlayers().filter(p => p.char_id);
export const partyLevels = () => sailors().map(p => +p.level || 1);
export function foesFor(e, n = sailors().length || 4) {
  return (e?.foes || []).map(({ size, ...f }) => {
    const k = Object.keys(size || {}).map(Number).sort((a, b) => a - b), at = n < 4 ? k.find(x => x < 4 && x >= n) : k.findLast(x => x > 4 && x <= n);
    return { ...f, count: f.count ?? 1, ...(at ? size[at] : {}), ...(e.board?.path ? { board: e.board.path } : {}) };
  }).filter(f => f.count > 0);
}
// Where a creature starts on its map, for the tabletop: kept with its stat block, which players never get.
const startOf = (f, i) => f.at?.length || f.squares || f.model ? { place: { path: f.board || null, at: f.at?.[i] || f.at?.[f.at.length - 1] || null, squares: f.squares || 1, model: f.model || '' } } : {};
export function foeRow(eid, f, n) {
  return { encounter_id: eid, campaign_id: S.camp.id, name: f.name + (n ? ' ' + n : ''), public_name: f.public_name ? f.public_name + (n ? ' ' + n : '') : null, kind: f.kind || 'monster', init_bonus: +f.init || 0, hp: +f.hp || null, hp_max: +f.hp || null, temp: 0,
    ac: +f.ac || null, conditions: [], hidden: !!f.hidden, statblock: { cr: f.cr ?? null, text: foeText(f), abilities: f.abilities || [], source: f.source || '', ...startOf(f, Math.max(0, n - 1)) }, uses: {}, notes: '', sort: 0, initiative: null, defeated: false, member_user: null };
}
export function pcRow(eid, user, d) {
  return { encounter_id: eid, campaign_id: S.camp.id, name: d.name, kind: 'pc', member_user: user, init_bonus: initBonus(d), hp: hp(d), hp_max: hpMax(d), temp: +d.temp || 0, ac: ac(d), conditions: d.conditions || [], hidden: false, statblock: {}, uses: {}, notes: '', sort: 0, public_name: null, initiative: null, defeated: false };
}

export function fightModel(first) {
  const id = first.id, players = activePlayers();
  const saveEnc = async patch => { f.enc = await q(sb.from('encounters').update(patch).eq('id', id).select().single()); };
  const wrote = new Map(); // combatant id -> when this browser last changed it
  const save = async (c, patch) => {
    wrote.set(c.id, Date.now());
    try { await q(sb.from('combatants').update(patch).eq('id', c.id)); for (const x of new Set([c, f.cs.find(y => y.id === c.id) || c])) Object.assign(x, patch); } finally { wrote.set(c.id, Date.now()); }
  };
  // A player character's numbers come from the character sheet.
  const fromSheet = c => { const d = c.kind === 'pc' && f.sheets.get(c.member_user); if (d) Object.assign(c, { hp: hp(d), hp_max: hpMax(d), temp: +d.temp || 0, conditions: d.conditions || [] }); return c; };
  // The turn is saved as a place in the order. When the order changes in mid-fight (someone is revealed,
  // hidden, added, removed or gets a new initiative), the marker stays on whoever is acting; if they
  // are the one who left, it goes to the next in line.
  const keepTurn = async change => {
    const was = f.enc.status === 'active' ? f.ordered()[f.enc.turn]?.id : null;
    await change();
    if (!was) return;
    const o = f.ordered(); let t = o.findIndex(c => c.id === was), r = f.enc.round;
    if (t < 0) { t = f.enc.turn; if (t >= o.length) { t = 0; if (o.length) r++; } }
    if (t !== f.enc.turn || r !== f.enc.round) await saveEnc({ turn: t, round: r });
  };
  const changeHp = async (c, n, heal) => {
    let hpv = c.hp ?? 0, t = c.temp || 0;
    if (heal) hpv = Math.min(c.hp_max ?? hpv + n, Math.max(0, hpv) + n); else { const ft = Math.min(t, n); t -= ft; hpv = Math.max(0, hpv - (n - ft)); }
    if (c.kind === 'pc') await adjust(c.member_user, { hp: hpv, temp: t }, heal ? `healed ${n}` : `took ${n} damage`, true);
    await save(c, { hp: hpv, temp: t, defeated: c.kind !== 'pc' && hpv <= 0 ? true : c.defeated });
  };
  const setConditions = async (c, list, why) => {
    if (c.kind === 'pc') await adjust(c.member_user, { conditions: list }, why, true);
    await save(c, { conditions: list });
  };
  const uses = (c, i, by) => save(c, { uses: { ...(c.uses || {}), [i]: Math.max(0, (+(c.uses?.[i]) || 0) + by) } });

  const f = {
    enc: first, cs: [], sheets: new Map(), players, keepTurn, saveEnc,
    ordered: () => f.cs.filter(c => !c.hidden).sort((a, b) => (b.initiative ?? -99) - (a.initiative ?? -99) || b.init_bonus - a.init_bonus || a.sort - b.sort || a.created_at.localeCompare(b.created_at)),
    acting: () => f.enc.status === 'active' ? f.ordered()[f.enc.turn] || null : null,
    async load({ sheets = true } = {}) {
      const [cs, map] = await Promise.all([q(sb.from('combatants').select('*').eq('encounter_id', id)), sheets ? loadSheets(players) : f.sheets]);
      f.cs = cs; f.sheets = map; cs.forEach(fromSheet);
    },
    // Changes made elsewhere. Each returns whether there is something new to draw.
    rowIn(n) { // a combatant was added or changed
      if (!n?.id || n.encounter_id !== id || Date.now() - (wrote.get(n.id) || 0) < 600) return false;
      const old = f.cs.find(c => c.id === n.id);
      const before = JSON.stringify(old);
      if (old) fromSheet(Object.assign(old, n)); else f.cs.push(fromSheet({ ...n }));
      return JSON.stringify(old) !== before || !old;
    },
    echoWait: n => Math.max(0, 600 - (Date.now() - (wrote.get(n?.id) || 0))),
    sheetIn(n) { // a character sheet was saved
      const p = players.find(x => x.user_id === n?.owner && x.char_id === n.id); if (!p || !n.data) return false;
      f.sheets.set(p.user_id, n.data); f.cs.forEach(fromSheet); return true;
    },

    async roll(all = false) { // initiative for everyone who has none: rolled on the server, as GM-only rolls, so they are on record
      for (const c of f.cs) {
        if (c.initiative != null && !all) continue;
        const r = await q(sb.rpc('roll_dice', { p_campaign: S.camp.id, p_expression: '1d20' + (c.init_bonus ? sg(c.init_bonus) : ''), p_label: `Initiative: ${c.name}`, p_visibility: 'gm', p_whisper_to: [], p_as_name: c.name, p_mode: 'normal', p_channel: null }));
        await save(c, { initiative: r.total });
      }
    },
    async start() { await f.roll(); await saveEnc({ status: 'active', round: 1, turn: 0, started_at: new Date().toISOString() }); toast('Combat started. Players can now see the initiative order.'); },
    async next() { let t = f.enc.turn + 1, r = f.enc.round; if (t >= f.ordered().length) { t = 0; r++; } await saveEnc({ turn: t, round: r }); },
    async prev() { let t = f.enc.turn - 1, r = f.enc.round; if (t < 0) { t = Math.max(0, f.ordered().length - 1); r = Math.max(1, r - 1); } await saveEnc({ turn: t, round: r }); },
    async end(outcome) { // resolves to whether it ended
      if (!await confirmBox('End this encounter? Players will see that combat is over.', 'End encounter')) return false;
      await saveEnc({ status: 'ended', ended_at: new Date().toISOString(), outcome: outcome || f.enc.outcome }); return true;
    },
    reopen: () => saveEnc({ status: 'active' }),
    withSheets: () => players.filter(p => f.sheets.get(p.user_id)),

    hit: (c, n) => changeHp(c, n, false),
    heal: (c, n) => changeHp(c, n, true),
    addCondition: (c, v) => setConditions(c, [...new Set([...(c.conditions || []), v])], 'is ' + v),
    dropCondition: (c, v) => setConditions(c, (c.conditions || []).filter(x => x !== v), ''),
    use: (c, i) => uses(c, i, 1), unuse: (c, i) => uses(c, i, -1),
    defeat: c => save(c, { defeated: !c.defeated }),
    async hide(c) { await keepTurn(() => save(c, { hidden: !c.hidden })); if (!c.hidden && f.enc.status === 'active') toast(`${esc(c.name)} joins the fight.`); },
    initiative: (c, v) => keepTurn(() => save(c, { initiative: v })),
    async remove(c) { // resolves to whether it was removed
      if (!await confirmBox(`Remove ${esc(c.name)} from this encounter?`, 'Remove')) return false;
      await keepTurn(async () => { await q(sb.from('combatants').delete().eq('id', c.id)); f.cs = f.cs.filter(x => x.id !== c.id); });
      await saveEnc({ turn: f.enc.turn }); // a deleted row sends no change event; this one tells other windows to look again
      return true;
    },
    async addParty() { // resolves to how many were added
      const have = new Set(f.cs.filter(c => c.kind === 'pc').map(c => c.member_user));
      if (!f.sheets.size) f.sheets = await loadSheets(players);
      const add = f.withSheets().filter(p => !have.has(p.user_id));
      if (!add.length) { toast('Everyone in the party is already here.'); return 0; }
      await q(sb.from('combatants').insert(add.map(p => pcRow(id, p.user_id, f.sheets.get(p.user_id))))); await keepTurn(() => f.load()); return add.length;
    },
    async addFoe(foe, count = 1) {
      const rows = []; for (let i = 0; i < count; i++) rows.push(foeRow(id, foe, count > 1 ? i + 1 : 0));
      await q(sb.from('combatants').insert(rows)); await keepTurn(() => f.load({ sheets: false }));
    },
    // Add a creature (c = null) or edit one. `done` draws the result.
    async foeDialog(c, done) {
      const known = c ? [] : await q(sb.from('monsters').select('id,name,data').eq('campaign_id', S.camp.id).order('name'));
      const sbk = c?.statblock || {};
      const d = dialog(`<form id="ff"><h2>${c ? 'Edit' : 'Add'} creature</h2>
     ${known.length ? `<label class="fld"><span>Start from your homebrew and bestiary (or fill in a new one below)</span><select name="from"><option value="">A new creature</option>${known.map(x => `<option value="${x.id}">${esc(x.name)}${x.data.kind === 'npc' ? ' (NPC)' : ''}</option>`).join('')}</select></label>` : ''}
     <div class="grid2"><label class="fld"><span>Name (GM sees)</span><input name="name" required maxlength="120" value="${esc(c?.name || '')}"></label><label class="fld"><span>Name players see (optional)</span><input name="public_name" maxlength="120" value="${esc(c?.public_name || '')}" placeholder="Hooded figure"></label></div>
     <div class="grid3"><label class="fld"><span>AC</span><input type="number" name="ac" value="${c?.ac ?? ''}"></label><label class="fld"><span>Hit points</span><input type="number" name="hp" value="${c?.hp_max ?? ''}"></label><label class="fld"><span>Initiative bonus</span><input type="number" name="init" value="${c?.init_bonus ?? 0}"></label>
      <label class="fld"><span>Challenge rating</span><input name="cr" value="${esc(sbk.cr ?? '')}" placeholder="3 or 1/2"></label>${c ? '' : '<label class="fld"><span>How many</span><input type="number" name="count" min="1" max="20" value="1"></label>'}
      <label class="fld"><span>Side</span><select name="kind">${[['monster', 'Enemy'], ['npc', 'NPC'], ['ally', 'Ally']].map(([k, l]) => `<option value="${k}" ${c?.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
     <label class="fld"><span>Stat block (attacks, saves, traits; GM only)</span><textarea name="text" rows="6">${esc(sbk.text || '')}</textarea></label>
     <label class="fld"><span>Limited abilities to track, one per line as "Name / uses" (e.g. "Tidal Surge / 1")</span><textarea name="abil" rows="3">${esc((sbk.abilities || []).map(a => a.name + (a.max ? ' / ' + a.max : '')).join('\n'))}</textarea></label>
     ${c ? '' : '<label class="check"><input type="checkbox" name="hidden"> Hidden reinforcement (reveal it later)</label><label class="check"><input type="checkbox" name="save" checked> Also save to the campaign bestiary</label>'}
     <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">${c ? 'Save' : 'Add'}</button></div></form>`, { wide: true });
      if (known.length) $('[name=from]', d).onchange = e => {
        const x = known.find(y => y.id === e.target.value), v = x?.data || {}, el = $('#ff', d).elements;
        for (const [k, val] of Object.entries({ name: x?.name, public_name: v.public_name, ac: v.ac, hp: v.hp, init: v.init || 0, cr: v.cr, kind: v.kind || 'monster', text: foeText(v), abil: (v.abilities || []).map(a => a.name + (a.max ? ' / ' + a.max : '')).join('\n') })) el[k].value = val ?? '';
        el.save.checked = !x;
      };
      $('#ff', d).onsubmit = async e => {
        e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
        const abilities = (v.abil || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, k] = l.split('/').map(x => x.trim()); return { name: n, max: +k || 0 }; });
        const foe = { name: v.name.trim(), public_name: v.public_name.trim() || null, ac: v.ac, hp: v.hp, init: v.init, cr: v.cr.trim() || null, text: v.text, abilities, kind: v.kind, hidden: !!v.hidden };
        try {
          if (c) await keepTurn(() => save(c, { name: foe.name, public_name: foe.public_name, ac: +foe.ac || null, hp_max: +foe.hp || null, hp: c.hp == null || c.hp === c.hp_max ? (+foe.hp || null) : c.hp, init_bonus: +foe.init || 0, kind: foe.kind, statblock: { ...sbk, cr: foe.cr, text: foe.text, abilities } }));
          else {
            await f.addFoe(foe, Math.max(1, Math.min(20, +v.count || 1)));
            if (v.save && !(await q(sb.from('monsters').select('id').eq('campaign_id', S.camp.id).eq('name', foe.name).limit(1))).length) await q(sb.from('monsters').insert({ campaign_id: S.camp.id, name: foe.name, data: { ac: +foe.ac || null, hp: +foe.hp || null, init: +foe.init || 0, cr: foe.cr, text: foe.text, abilities, kind: foe.kind, public_name: foe.public_name } }));
          }
          closeDialog(); await done?.();
        } catch (x) { fail(x); }
      };
    },
  };
  return f;
}
