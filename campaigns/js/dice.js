// Dice roller: every roll is made by the server (roll_dice) and stored where it can't be edited.
import { sb, S, $, $$, esc, q, toast, fail, act, ago, timeOnly, on, isGM, nameOf, sg, rollsFrom, rollShown } from './core.js';
import { ask, tumble, waits } from './throw.js';
import { soundOn, setSound } from './dicesound.js';
import { ABIL, ABNAME, SKILLS, M, PB, saveBonus, skillBonus, weaponAttack, initBonus, GODSHARD_RANKS, UNBOUND_RANKS, brewWeapons } from './rules.js';

const VIS = { public: ['Public', 'Everyone in the campaign'], private: ['Private', 'Only you'], gm: ['GM only', 'You and the Dungeon Master'], whisper: ['Whisper', 'You and the people you pick'] };

export function rollCard(r) {
  const terms = r.detail?.terms || [];
  const dice = terms.map(t => {
    if (t.flat != null) return `<span>${t.sign < 0 ? '−' : '+'} ${t.flat}</span>`;
    const kept = [...(t.kept || [])];
    const parts = (t.rolls || []).map(v => { const i = kept.indexOf(v); const drop = i < 0; if (!drop) kept.splice(i, 1);
      return `<span class="die ${drop ? 'drop' : ''} ${v === t.sides ? 'max' : v === 1 ? 'min' : ''}" title="d${t.sides}">${v}</span>`; }).join('');
    return `<span>${t.sign < 0 ? '− ' : ''}${t.count}d${t.sides}${t.keep ? ` (keep ${t.keep[1] === 'h' ? 'highest' : 'lowest'})` : ''} ${parts}</span>`;
  }).join(' ');
  const d20 = terms.find(t => t.sides === 20 && t.kept?.length === 1);
  const flag = d20 ? (d20.kept[0] === 20 ? ' <span class="tag ok nat">Natural 20</span>' : d20.kept[0] === 1 ? ' <span class="tag warn nat">Natural 1</span>' : '') : '';
  const who = r.as_name || nameOf(r.roller);
  const vis = r.visibility !== 'public' ? ` <span class="tag ${r.visibility === 'gm' ? 'gm' : 'purple'} vis">${esc(VIS[r.visibility][0])}${r.visibility === 'whisper' ? ' to ' + esc((r.whisper_to || []).map(nameOf).join(', ')) : ''}</span>` : '';
  return `<div class="rollcard${waits(r) ? ' wait' : ''}" data-roll-id="${r.id}"><span class="total" aria-label="Total">${r.total}</span>
    <div><span class="lab">${esc(who)}</span> · ${esc(r.label || r.expression)}${r.mode !== 'normal' ? ` <span class="tag blue">${r.mode}</span>` : ''}${flag}${vis}</div>
    <div class="dice">${dice} <span class="note">= ${r.total} · ${esc(r.expression)} · ${esc(timeOnly(r.created_at))}</span></div></div>`;
}

export async function myCharacter() {
  if (!S.me?.char_id) return null;
  const row = await q(sb.from('characters').select('data').eq('owner', S.user.id).eq('id', S.me.char_id).maybeSingle());
  return row?.data || null;
}

// The same for a character of another game: every roll its rules know, as the builder worked it out.
function otherRolls(c) {
  const s = c.sum || {}, b = (label, expr, show) => expr ? `<button class="small" data-q="${esc(expr)}" data-l="${esc(label)}">${esc(label)} <b>${esc(show ?? expr)}</b></button>` : '';
  const group = (t, l, open) => l.join('') ? `<details class="x" ${open ? 'open' : ''}><summary>${t}</summary><div class="pill-list">${l.join('')}</div></details>` : '';
  const short = r => String(r || '').replace(/^1d20/, '') || '+0';
  return group('Attacks and damage', (s.attacks || []).flatMap(([n, , r, d]) => [b(n + ' attack', r, short(r)), /d/.test(d) ? b(n + ' damage', d) : '']), true)
    + group('Checks', [...(s.stats || []).map(x => b(x[0], x[2], short(x[2]))), ...(s.abilities || []).map(x => b(x[1], x[4], short(x[4])))], true)
    + group('Saves', (s.saves || []).map(x => b(x[0], x[2], short(x[2])))) + group('Skills', (s.skills || []).map(x => b(x[0], x[2], short(x[2]))))
    || '<p class="note">Open the character once, and its rolls appear here.</p>';
}

// Quick-roll buttons built from a character sheet.
export function quickRolls(c) {
  if (!c) return '';
  if (c.system) return otherRolls(c);
  const b = (label, expr) => `<button class="small" data-q="${esc(expr)}" data-l="${esc(label)}">${esc(label.replace(/^.*?: /, ''))} <b>${esc(expr.replace(/^1d20/, '').replace(/^\+?$/, '+0') || '+0')}</b></button>`;
  const e = n => '1d20' + (n ? sg(n) : '');
  const discs = (c.disciplines || []);
  return `<details class="x" open><summary>Ability checks</summary><div class="pill-list">${ABIL.map(a => b(ABNAME[a] + ' check', e(M(c, a)))).join('')}${b('Initiative', e(initBonus(c)))}</div></details>
   <details class="x"><summary>Saving throws</summary><div class="pill-list">${ABIL.map(a => b(ABNAME[a] + ' save', e(saveBonus(c, a)))).join('')}${b('Death save', '1d20')}</div></details>
   <details class="x"><summary>Skills</summary><div class="pill-list">${SKILLS.map(s => b(s[0], e(skillBonus(c, s)))).join('')}</div></details>
   <details class="x" open><summary>Attacks and damage</summary><div class="pill-list">${[...(c.weapons || []), ...brewWeapons(c)].map(w => { const a = weaponAttack(c, w); return b(w.name + ' attack', e(a.hit)) + (a.die ? b(w.name + ' damage', a.die + (a.bonus ? sg(a.bonus) : '')) : ''); }).join('') || '<span class="note">No weapons on the sheet.</span>'}</div></details>
   ${discs.length ? `<details class="x"><summary>Unbound disciplines</summary><div class="pill-list">${discs.map(d => { const ab = /^(STR|DEX|CON|INT|WIS|CHA)$/.test(d.ability) ? d.ability : 'WIS'; const n = M(c, ab) + PB(c.level);
      return b(`${d.name} (${UNBOUND_RANKS[+d.rank || 1] || ''}) technique`, e(n)); }).join('')}</div><p class="note">Discipline ability modifier plus proficiency bonus. Use the custom box for technique damage dice.</p></details>` : ''}
   ${c.godshard?.bound ? `<details class="x"><summary>Godshard</summary><div class="pill-list">${b(`${c.godshard.relic || 'Godshard'} (${GODSHARD_RANKS[+c.godshard.rank || 1]}) power`, e(M(c, c.godshard.ability || 'WIS') + PB(c.level)))}</div></details>` : ''}`;
}

export function rollerPanel({ compact = false } = {}) {
  const others = S.party.filter(p => p.user_id !== S.user.id && p.status === 'active');
  const savedVis = localStorage.getItem('7ds-roll-vis-' + S.camp.id) || 'public';
  const label = `<input id="dlabel" placeholder="What is it for? (optional)" aria-label="Roll label" style="margin-top:6px" maxlength="120">`;
  const extra = `<div class="row" style="margin-top:8px"><label class="fld" style="margin:0;flex:1"><span>Who sees it</span><select id="dvis">${Object.entries(VIS).map(([k, [l, d]]) => `<option value="${k}" ${k === savedVis ? 'selected' : ''}>${l}: ${d}</option>`).join('')}</select></label></div>
   <div id="dwho" class="pill-list" style="margin-top:6px" ${savedVis === 'whisper' ? '' : 'hidden'}>${others.map(p => `<label class="check" style="margin:0 8px 0 0"><input type="checkbox" value="${p.user_id}"> ${esc(p.char_name || p.display_name)}${p.role === 'gm' ? ' (DM)' : ''}</label>`).join('') || '<span class="note">Nobody else is in the campaign yet.</span>'}</div>
   <label class="check" style="margin-top:8px"><input type="checkbox" id="d3d" ${localStorage.getItem('7ds-dice3d') === 'off' ? '' : 'checked'}> 🎲 Show 3D dice when rolling</label>
   <label class="check"><input type="checkbox" id="dsnd" ${soundOn() ? 'checked' : ''}> 🔊 Dice sounds</label>`;
  // Beside the map the less-used choices fold away; who sees the roll stays in sight.
  return `<div class="roller">
   <div class="dicepad">${[4, 6, 8, 10, 12, 20, 100].map(n => `<button data-die="${n}" aria-label="Roll a d${n}">d${n}</button>`).join('')}<button data-die="clear" aria-label="Clear the expression">Clear</button></div>
   <div class="row" style="margin-top:8px"><input id="dexpr" placeholder="1d20+5, 2d6+3, 4d6kh3" aria-label="Dice expression" style="flex:1"><button class="primary" id="droll">Roll</button></div>
${compact ? '' : label}
   <div class="row" style="margin-top:8px"><div class="seg" role="radiogroup" aria-label="Advantage">${[['normal', 'Normal'], ['advantage', 'Advantage'], ['disadvantage', 'Disadvantage']].map(([k, l]) => `<button type="button" data-mode="${k}" class="${k === 'normal' ? 'on' : ''}" role="radio" aria-checked="${k === 'normal'}">${l}</button>`).join('')}</div></div>
${compact ? `<details class="x dopts" ${savedVis === 'whisper' ? 'open' : ''}><summary>Options · <span id="dvisnow">${VIS[savedVis]?.[0] || 'Public'}</span></summary>${label}${extra}</details>` : extra}
   ${compact ? '' : '<p class="note">Public rolls appear in the Dice rolls channel with every die shown. Rolls are made on the server and cannot be changed afterwards.</p>'}
  </div>`;
}

export function wireRoller(root, { asName = () => S.me?.char_name || '', onRolled } = {}) {
  let mode = 'normal';
  const ex = $('#dexpr', root);
  $$('[data-die]', root).forEach(b => b.onclick = () => {
    if (b.dataset.die === 'clear') { ex.value = ''; return; }
    const n = b.dataset.die; const m = ex.value.match(new RegExp(`(?:^|\\+)(\\d*)d${n}(?!\\d)`));
    if (m) ex.value = ex.value.replace(m[0], m[0].replace(/(\d*)d/, (_, k) => ((+k || 1) + 1) + 'd'));
    else ex.value = (ex.value ? ex.value + '+' : '') + '1d' + n;
    ex.focus();
  });
  $$('[data-mode]', root).forEach(b => b.onclick = () => { mode = b.dataset.mode; $$('[data-mode]', root).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); });
  const vis = $('#dvis', root);
  const d3 = $('#d3d', root); if (d3) d3.onchange = () => localStorage.setItem('7ds-dice3d', d3.checked ? 'on' : 'off');
  const snd = $('#dsnd', root); if (snd) snd.onchange = () => setSound(snd.checked);
  vis.onchange = () => { const now = $('#dvisnow', root); if (now) now.textContent = VIS[vis.value][0]; $('#dwho', root).hidden = vis.value !== 'whisper'; localStorage.setItem('7ds-roll-vis-' + S.camp.id, vis.value); };
  const doRoll = async (expr, label) => {
    expr = (expr || '').trim(); if (!expr) { toast('Type dice to roll, like 1d20+3.', { err: true }); return; }
    const who = $$('#dwho input:checked', root).map(i => i.value);
    const r = await ask(() => q(sb.rpc('roll_dice', { p_campaign: S.camp.id, p_expression: expr, p_label: label || '', p_visibility: vis.value, p_whisper_to: who, p_as_name: asName(), p_mode: /(^|\+)1?d20(?!\d)/.test(expr) ? mode : 'normal' })));
    tumble(r, { mine: true }).then(() => onRolled?.(r)); // (the box is ready for the next roll meanwhile)
    return r;
  };
  // A successful roll clears the box, the label and advantage, ready for the next roll. Who-sees-it stays.
  act($('#droll', root), async () => {
    const r = await doRoll(ex.value, $('#dlabel', root).value);
    if (!r) return;
    ex.value = ''; $('#dlabel', root).value = '';
    mode = 'normal'; $$('[data-mode]', root).forEach(x => { const on = x.dataset.mode === 'normal'; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
  });
  ex.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#droll', root).click(); } };
  root.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b || b.disabled) return; b.disabled = true; doRoll(b.dataset.q, b.dataset.l).catch(fail).finally(() => b.disabled = false); });
  return doRoll;
}

// The DM's button beside a list of recent rolls.
export const clearBtn = () => isGM() ? '<button type="button" class="small ghost" data-clear-rolls title="Empty the recent rolls for everyone">🧹 Clear</button>' : '';
export const wireClear = root => act($('[data-clear-rolls]', root), async () => (await import('./erase.js')).clearRolls());

export async function dicePage(m) {
  const c = isGM() ? null : await myCharacter();
  m.innerHTML = `<div class="pagehead"><div><h1>Dice roller</h1><p>${c ? `Rolling as <b>${esc(c.name)}</b>. Tap any bonus to roll it.` : isGM() ? 'Roll openly, or keep it to yourself with GM only or Private.' : 'Choose a character to get one-tap rolls for your sheet.'}</p></div></div>
   <div class="cols"><div><section class="card">${rollerPanel()}</section>${c ? `<section class="card"><h2>${esc(c.name)}</h2>${quickRolls(c)}</section>` : ''}</div>
   <section class="card"><div class="row"><h2 style="margin:0">Recent rolls</h2><span class="spacer"></span>${clearBtn()}</div><div id="feed"><div class="loading"></div></div></section></div>`;
  const feed = $('#feed');
  wireClear(m);
  const recent = () => q(sb.from('dice_rolls').select('*').eq('campaign_id', S.camp.id).gt('created_at', rollsFrom()).order('created_at', { ascending: false }).limit(40));
  let list = await recent();
  const draw = rows => feed.innerHTML = rows.length ? rows.map(rollCard).join('') : '<p class="muted">No rolls yet.</p>';
  draw(list);
  const add = r => { if (feed.querySelector(`[data-roll-id="${r.id}"]`)) return; list.unshift(r); draw(list.slice(0, 60)); };
  wireRoller(m, { onRolled: r => { add(r); toast(`🎲 <b>${r.total}</b> ${esc(r.label || r.expression)}`); } });
  on('dice_rolls', p => { if (p.eventType === 'INSERT') add(p.new); });
  on('back', async () => { try { list = (await recent()).filter(rollShown); draw(list.slice(0, 60)); } catch (x) { console.warn('rolls', x); } });
  on('rolls_cleared', () => { list = list.filter(rollShown); draw(list.slice(0, 60)); });
}
