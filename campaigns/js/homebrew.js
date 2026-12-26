// The DM's homebrew: making it, reading it out of a document, and putting it on players' sheets.
// Creatures and NPCs live in the campaign bestiary (monsters), so fights and the GM screen have them.
import { holds } from './fresh.js';
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, confirmBox, on, route, go } from './core.js';
import { loadSheets } from './party.js';
import { activePlayers } from './fightmodel.js';
import { brews } from './rules.js';
import { pinButton } from './screenwin.js';
import { GROUPS, isStat, groupOf, DISCIPLINES, ABILITIES, CATEGORIES, RARITIES, TIERS, RECHARGE, ROMAN, DICE, bodyOf, summary, limitedIn, limitedOut, tidy } from './brewmodel.js';
import { linesOf, sortDocument, readAs, TIDY_PROMPT } from './brewsort.js';

const table = g => isStat(g) ? 'monsters' : 'homebrew';
const loadAll = async () => (await Promise.all(['homebrew', 'monsters'].map(t => q(sb.from(t).select('*').eq('campaign_id', S.camp.id).order('name'))))).flat();
async function save(g, name, data, id) {
  const row = { campaign_id: S.camp.id, name, data, ...(isStat(g) ? {} : { kind: g }) };
  return id ? q(sb.from(table(g)).update(row).eq('id', id).select().single()) : q(sb.from(table(g)).insert(row).select().single());
}

let draft = null; // a sorted document waiting to be checked: { cid, name, list }
holds.add(() => !!draft);
// Entries from a link (brewlink.js), to be checked on this campaign's import page.
export const checkLater = (cid, name, list) => { draft = { cid, name, list }; };

export async function homebrewPage(m, tab = 'item', focus) {
  if (tab === 'import') return importPage(m);
  const g = GROUPS[tab] ? tab : 'item', G = GROUPS[g];
  const [all, sheets] = await Promise.all([loadAll(), loadSheets(activePlayers())]);
  const rows = all.filter(r => groupOf(r) === g), has = id => [...sheets].filter(([, d]) => brews(d).some(b => b.id === id));
  m.innerHTML = `<div class="pagehead"><div><h1>🧪 Homebrew</h1><p>Your own items, creatures, people and abilities. Players see a piece only once you give it to them.</p></div>
     <div class="row"><a class="btn" href="${route('homebrew', 'import')}">📄 Add from a document</a><button class="primary" id="hbnew">➕ New ${G.one}</button></div></div>
   ${draft?.cid === S.camp.id ? `<div class="tip">You have ${draft.list.length} entries from “${esc(draft.name)}” waiting to be checked. <a href="${route('homebrew', 'import')}">Go back to them</a></div>` : ''}
   <nav class="tabs">${Object.entries(GROUPS).map(([k, x]) => `<a href="${route('homebrew', k)}" class="${k === g ? 'on' : ''}">${x.icon} ${x.many} <span class="note">${all.filter(r => groupOf(r) === k).length || ''}</span></a>`).join('')}</nav>
   <p class="muted">${esc(G.about)}</p>
   ${rows.length > 8 ? '<label class="fld"><span class="sr">Find</span><input type="search" id="hbfind" placeholder="Find by name or words…"></label>' : ''}
   ${rows.length ? `<div class="cards hb">${rows.map(r => {
    const who = has(r.id);
    return `<article class="card ${r.id === focus ? 'here' : ''}" data-id="${r.id}"><h3>${esc(r.name)}</h3>${r.data.public_name ? `<p class="note">Players see “${esc(r.data.public_name)}”</p>` : ''}<p class="note">${esc(summary(g, r.data))}</p>
      <div class="prose hb-text">${esc(isStat(g) ? r.data.text : r.data.text || '')}</div>${r.data.secret ? `<div class="secret prose">${esc(r.data.secret)}</div>` : ''}
      ${who.length ? `<p>${who.map(([, d]) => `<span class="tag ok">On ${esc(d.name)}'s sheet</span>`).join(' ')}</p>` : ''}
      <div class="row"><button class="small primary" data-give>🎁 Give to…</button><button class="small" data-edit>Edit</button><button class="small" data-copy>Copy</button>${g === 'npc' ? '<button class="small" data-codex title="Adds an entry players can be shown when they meet this person">🏝 Add to NPCs page</button>' : ''}<button class="small" data-pin title="Add to your GM screen">🖥</button><span class="spacer"></span><button class="small ghost" data-del aria-label="Delete ${esc(r.name)}">🗑</button></div></article>`;
  }).join('')}</div>` : `<div class="empty"><p>No homebrew ${G.many.replace(/^[IC]/, x => x.toLowerCase())} yet.</p></div>`}`;
  if (focus) $('.here', m)?.scrollIntoView({ block: 'center' });
  const again = () => homebrewPage(m, g);
  act($('#hbnew', m), () => editDialog(g, null, async (name, data) => { await save(g, name, data); toast(`${esc(name)} saved. Use “Give to…” to put it on a sheet.`); again(); }));
  if ($('#hbfind', m)) $('#hbfind', m).oninput = e => { const f = e.target.value.trim().toLowerCase(); $$('.hb [data-id]', m).forEach(c => { c.hidden = !!f && !c.textContent.toLowerCase().includes(f); }); };
  $$('.hb [data-id]', m).forEach(el => {
    const r = rows.find(x => x.id === el.dataset.id), who = has(r.id);
    act($('[data-give]', el), () => giveDialog(r, sheets, who.map(([u]) => u), again));
    act($('[data-edit]', el), () => editDialog(g, r, async (name, data) => { await save(g, name, data, r.id); toast(who.length ? `${esc(name)} saved, also on ${esc(who.map(([, d]) => d.name).join(', '))}'s sheet.` : `${esc(name)} saved.`); again(); }));
    act($('[data-copy]', el), async () => { await save(g, (r.name + ' (copy)').slice(0, 120), r.data); toast('Copied.'); again(); });
    act($('[data-codex]', el), async () => {
      const name = r.data.public_name || r.name;
      if ((await q(sb.from('codex').select('id').eq('campaign_id', S.camp.id).eq('kind', 'npc').eq('name', name).limit(1))).length) { toast(`${esc(name)} is already on the NPCs page.`); return; }
      await q(sb.from('codex').insert({ campaign_id: S.camp.id, kind: 'npc', name, audience: 'gm' }, { defaultToNull: false })); toast(`${esc(name)} is on the NPCs page, visible only to you until you share it.`);
    });
    pinButton($('[data-pin]', el), () => ({ k: isStat(g) ? 'foe' : 'brew', ref: r.id, t: r.name }));
    act($('[data-del]', el), async () => {
      if (!await confirmBox(`Delete ${esc(r.name)}?${who.length ? ` It also comes off ${esc(who.map(([, d]) => d.name).join(', '))}'s sheet.` : ''}`, 'Delete', true)) return;
      if (who.length) await q(sb.rpc('homebrew_give', { p_id: r.id, p_users: [] }));
      await q(sb.from(table(g)).delete().eq('id', r.id)); again();
    });
  });
  let t; on('characters', () => { clearTimeout(t); t = setTimeout(() => { if (m.isConnected && !$('#dlg').open && !$('#hbfind', m)?.value) again().catch(fail); }, 600); });
}

function giveDialog(r, sheets, have, done) {
  const g = groupOf(r), list = activePlayers().filter(p => sheets.get(p.user_id));
  const what = isStat(g) ? 'They see its whole stat block' : 'They see everything about it';
  const d = dialog(`<form id="hbg"><h2>Who has ${esc(r.name)}?</h2>${list.length ? list.map(p => `<label class="check"><input type="checkbox" name="u" value="${p.user_id}" ${have.includes(p.user_id) ? 'checked' : ''}> ${esc(sheets.get(p.user_id).name)} <span class="note">(${esc(p.display_name)})</span></label>`).join('') : '<p>No player has a character in this campaign yet.</p>'}
    <p class="note">It appears on the character sheet of everyone ticked, and comes off the others. ${what} except your GM notes.${g === 'godshard' && list.some(p => !sheets.get(p.user_id).godshard?.bound) ? ` ${esc(list.filter(p => !sheets.get(p.user_id).godshard?.bound).map(p => sheets.get(p.user_id).name).join(', '))} can use it only after bonding a Godshard.` : ''}</p>
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button>${list.length ? '<button class="primary">Save</button>' : ''}</div></form>`);
  $('#hbg', d).onsubmit = async e => {
    e.preventDefault(); const users = $$('[name=u]:checked', d).map(i => i.value);
    try { await q(sb.rpc('homebrew_give', { p_id: r.id, p_users: users })); closeDialog(); toast(users.length ? `${esc(r.name)} is on ${esc(users.map(u => sheets.get(u).name).join(', '))}'s sheet.` : `Nobody has ${esc(r.name)} now.`); done(); } catch (x) { fail(x); }
  };
}

// ---------------------------------------------------------------- the form
const fld = (l, html) => `<label class="fld"><span>${l}</span>${html}</label>`;
const inp = (n, v, more = '') => `<input name="${n}" value="${esc(v ?? '')}" ${more}>`;
const num = (n, v, min, max) => inp(n, v, `type="number" min="${min}" max="${max}"`);
const sel = (n, v, list) => `<select name="${n}">${list.map(x => { const [k, l] = Array.isArray(x) ? x : [x, x || '—']; return `<option value="${esc(k)}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
const area = (n, v, rows, ph = '') => `<textarea name="${n}" rows="${rows}" maxlength="12000" placeholder="${esc(ph)}">${esc(v ?? '')}</textarea>`;
const usesFields = d => fld('Limited uses (empty = no limit)', num('uses', d.uses, 0, 99)) + fld('Uses come back after', sel('recharge', d.recharge || 'long', RECHARGE));

function fields(g, d) {
  if (isStat(g)) return `<div class="grid3">${fld('Armor class', num('ac', d.ac, 0, 40))}${fld('Hit points', num('hp', d.hp, 0, 9999))}${fld('Initiative bonus', num('init', d.init, -10, 30))}${fld('Challenge rating', inp('cr', d.cr, 'maxlength="5" placeholder="3 or 1/2"'))}${fld('Speed', inp('speed', d.speed, 'maxlength="120" placeholder="30 ft., swim 40 ft."'))}${g === 'creature' ? fld('Side', sel('kind', d.kind || 'monster', [['monster', 'Enemy'], ['ally', 'Ally']])) : ''}</div>
    <div class="grid2">${fld('Size and type', inp('type', d.type, `maxlength="120" placeholder="${g === 'npc' ? 'Medium humanoid, harbor pilot' : 'Large beast'}"`))}${fld('Name players see (optional)', inp('public_name', d.public_name, 'maxlength="120" placeholder="Hooded figure"'))}</div>
    <div class="hb-scores">${ABILITIES.map(a => fld(a, num('s_' + a, d.scores?.[a], 1, 40))).join('')}</div>
    ${fld('Saves, skills, senses, languages', area('extras', d.extras, 2, 'Skills Stealth +5. Darkvision 60 ft.'))}
    ${fld('Traits and actions', area('body', bodyOf(d), 8, 'Bite. +6 to hit, reach 5 ft. Hit: 2d8+4 piercing damage.'))}
    ${fld('Limited abilities to track in a fight, one per line as "Name / uses"', area('abil', limitedOut(d.abilities), 2, 'Ink Cloud / 1'))}`;
  if (g === 'item') return `<div class="grid3">${fld('Kind of item', sel('category', d.category || 'Gear', CATEGORIES))}${fld('Rarity', sel('rarity', d.rarity, RARITIES))}${fld('Value', inp('value', d.value, 'maxlength="60" placeholder="500 Crowns"'))}${fld('Weight (lb)', inp('weight', d.weight, 'type="number" min="0" step="0.01"'))}${usesFields(d)}</div>
    <label class="check"><input type="checkbox" name="attune" ${d.attune ? 'checked' : ''}> Needs attunement</label>
    <fieldset class="hb-set" data-weapon><legend>As a weapon</legend><div class="grid3">${fld('Damage dice', inp('die', d.die, 'maxlength="8" placeholder="1d8"'))}${fld('Damage type', inp('dtype', d.dtype, 'maxlength="40" placeholder="slashing"'))}${fld('Bonus to hit and damage', num('bonus', d.bonus, -5, 10))}${fld('Attacks with', sel('ability', d.ability || 'STR/DEX', [['STR/DEX', 'Best of STR and DEX'], 'STR', 'DEX']))}${fld('Properties', inp('props', d.props, 'maxlength="200" placeholder="Versatile 1d10"'))}</div></fieldset>
    <fieldset class="hb-set"><legend>While worn or held, it changes</legend><div class="grid3">${fld('Armor class by', num('ac', d.ac, -10, 10))}${fld('All saving throws by', num('save', d.save, -10, 10))}${fld('Speed by (ft)', num('speed', d.speed, -60, 120))}</div></fieldset>
    ${fld('What it is and does', area('text', d.text, 6))}`;
  const pool = g === 'unbound' ? 'Resolve' : 'Divine Reserve';
  return `<div class="grid3">${g === 'unbound' ? fld('Discipline', sel('discipline', d.discipline, [['', 'Any discipline'], ...DISCIPLINES])) + fld('Ability, if they lack the discipline', sel('ability', d.ability || 'WIS', ABILITIES)) : ''}${fld('Rank', sel('rank', d.rank || 1, [1, 2, 3, 4, 5].map(r => [r, ROMAN[r]])))}${fld('Kind', sel('tier', d.tier || 'Ordinary', TIERS))}${fld(`Cost in ${pool}`, num('cost', d.cost ?? 0, 0, 20))}
      ${fld('Action', inp('action', d.action, 'maxlength="80" placeholder="Bonus action"'))}${fld('Range or target', inp('range', d.range, 'maxlength="120" placeholder="30 ft, one creature"'))}${fld('Saving throw', sel('save', d.save, [['', 'None'], ...ABILITIES]))}${usesFields(d)}</div>
    <div class="row"><label class="check"><input type="checkbox" name="attack" ${d.attack ? 'checked' : ''}> Needs an attack roll</label></div>
    <div class="grid3">${fld('Damage or healing dice', inp('damage', d.damage, 'maxlength="12" placeholder="2d6"'))}${fld('Damage type', inp('dtype', d.dtype, 'maxlength="40" placeholder="fire, or healing"'))}<label class="check"><input type="checkbox" name="addMod" ${d.addMod ? 'checked' : ''}> Add their ability modifier</label></div>
    ${fld('What it does', area('text', d.text, 6))}
    <p class="note">${g === 'unbound' ? 'Earned efficiency applies: rank I turns free at Adept in its discipline, rank II at Expert, and ranks III and IV cost less from level 13.' : 'Earned efficiency and Overchannel apply as they do for handbook techniques.'} An Ultimate has no cost and works once per long rest.</p>`;
}
function readForm(g, form, old) {
  const v = Object.fromEntries(new FormData(form)), name = v.name.trim(); delete v.name;
  for (const k of ['die', 'damage']) if (v[k]?.trim()) { if (!DICE.test(v[k])) throw new Error(`Write dice like 2d6${k === 'damage' ? ' or 2d6+3' : ''}.`); v[k] = v[k].replace(/\s/g, '').replace('−', '-').toLowerCase(); }
  if (g === 'item' && v.die && !/^\d*d\d+$/.test(v.die)) throw new Error('Put the weapon\'s bonus in its own box, and only dice like 1d8 under damage.');
  for (const k of ['attune', 'attack', 'addMod']) v[k] = v[k] === 'on';
  if (isStat(g)) {
    v.scores = {}; for (const a of ABILITIES) { if (v['s_' + a]) v.scores[a] = +v['s_' + a]; delete v['s_' + a]; }
    v.abilities = limitedIn(v.abil); delete v.abil; if (old?.source) v.source = old.source;
  }
  return { name, data: tidy(g, v) };
}
// r = null for a new one. `done(name, data)` saves it.
function editDialog(g, r, done) {
  const G = GROUPS[g], d = dialog(`<form id="hbf"><h2>${r?.id || r?.raw ? 'Edit' : 'New'} ${G.one}</h2>${fld('Name', inp('name', r?.name, 'maxlength="120" required'))}${fields(g, r?.data || {})}
    ${fld('🔒 GM notes (never shown to players)', area('secret', r?.data?.secret, 2))}
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  const cat = $('[name=category]', d), weapon = $('[data-weapon]', d); if (cat) { const f = () => { weapon.hidden = cat.value !== 'Weapon' && !$('[name=die]', d).value; }; cat.onchange = f; f(); }
  $('#hbf', d).onsubmit = async e => {
    e.preventDefault(); const b = $('button.primary', e.target); b.disabled = true;
    try { const x = readForm(g, e.target, r?.data); if (!x.name) throw new Error('Give it a name.'); await done(x.name, x.data); closeDialog(); } catch (x) { fail(x); } finally { b.disabled = false; }
  };
}

// ---------------------------------------------------------------- from a document
async function importPage(m) {
  if (draft?.cid === S.camp.id) return checkPage(m);
  m.innerHTML = `<div class="pagehead"><div><p><a href="${route('homebrew')}">← Homebrew</a></p><h1>Add from a document</h1><p>Choose a document with your homebrew. It is sorted into items, creatures, NPCs and abilities, and you check everything before it is saved.</p></div></div>
   <div class="cols"><div><section class="card"><h2>Choose a document</h2><label class="hb-drop"><input type="file" id="hbfile" accept=".docx,.pdf,.txt,.md,text/plain"><b>📄 Choose a file, or drop it here</b><span class="note">Word (.docx), PDF or text. It is read on your own device and not uploaded.</span></label><p class="note" id="hbread" role="status"></p></section>
     <section class="card"><h2>Or paste the text</h2><textarea id="hbpaste" rows="9" aria-label="Text to sort" placeholder="Paste stat blocks, item descriptions, abilities…"></textarea><div class="row end" style="margin-top:8px"><button class="primary" id="hbsort">Sort this text</button></div></section></div>
   <div><section class="card"><h2>What it understands best</h2><ul class="hb-tips"><li>A heading, or a line of its own, with each name.</li><li>Section headings such as Items, Creatures, NPCs, Unbound abilities and Godshard abilities.</li><li>The usual stat block lines: Armor Class, Hit Points, Speed, STR to CHA, Challenge.</li><li>Facts written as “Rank: II”, “Cost: 2 Resolve”, “Damage: 2d6 fire”.</li><li>Anything after “GM notes:” stays with you.</li></ul>
     <p>Loosely written notes will need some fixing by hand. You can also have any AI chat tidy them first: copy these instructions, add your notes at the end, and paste its answer here.</p><button id="hbprompt">📋 Copy the instructions</button></section></div></div>`;
  const take = (name, lines) => {
    const list = sortDocument(lines); if (!list.length) throw new Error('No entries were found. Give each one its name on a line of its own, with its text below, and try again.');
    draft = { cid: S.camp.id, name, list }; return checkPage(m);
  };
  const file = async f => {
    if (!f) return; const st = $('#hbread', m); st.textContent = `Reading ${f.name}…`;
    try { const lines = await (await import('./brewdoc.js')).readDocument(f); if (m.isConnected && st.isConnected) await take(f.name, lines); } catch (x) { st.textContent = ''; fail(x); }
  };
  const drop = $('.hb-drop', m); $('#hbfile', m).onchange = e => { file(e.target.files[0]); e.target.value = ''; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); file(e.dataTransfer.files[0]); };
  act($('#hbsort', m), async () => { const t = $('#hbpaste', m).value; if (!t.trim()) throw new Error('Paste some text first.'); await take('pasted text', linesOf(t)); });
  act($('#hbprompt', m), async () => { try { await navigator.clipboard.writeText(TIDY_PROMPT); toast('Copied. Paste it into the chat and add your notes at the end.'); } catch { dialog(`<h2>Instructions</h2><textarea rows="14" readonly>${esc(TIDY_PROMPT)}</textarea><div class="row end"><button onclick="this.closest('dialog').close()">Done</button></div>`); } });
}

async function checkPage(m) {
  const mine = draft, have = new Set((await loadAll()).map(r => groupOf(r) + '|' + r.name.toLowerCase()));
  const dup = x => have.has(x.group + '|' + x.name.toLowerCase());
  for (const x of mine.list) x.on ??= x.sure && !dup(x);
  if (!m.isConnected) return;
  const draw = () => {
    const n = mine.list.filter(x => x.on).length, unsure = mine.list.filter(x => !x.sure);
    const row = (x, i) => `<li data-i="${i}" class="${x.on ? '' : 'off'}"><input type="checkbox" ${x.on ? 'checked' : ''} aria-label="Add ${esc(x.name)}"><div class="main"><div class="t">${esc(x.name)} ${dup(x) ? '<span class="tag warn">You already have one with this name</span>' : ''}</div>${x.sure ? `<div class="note">${esc(summary(x.group, x.data))}</div>` : ""}${x.notes.length ? `<div class="note hb-miss">⚠ ${esc(x.notes.join(', '))}</div>` : ''}
        <details><summary class="note">Text from the document</summary><div class="prose hb-raw">${esc(x.raw.join('\n'))}</div></details></div>
        <select aria-label="What ${esc(x.name)} is" data-kind>${x.sure ? '' : '<option value="">What is it?</option>'}${Object.entries(GROUPS).map(([k, g]) => `<option value="${k}" ${x.sure && k === x.group ? 'selected' : ''}>${g.icon} ${g.one[0].toUpperCase() + g.one.slice(1)}</option>`).join('')}</select><button class="small" data-edit ${x.sure ? '' : 'disabled'}>Edit</button></li>`;
    const part = (title, list) => list.length ? `<section class="card"><h2>${title} <small>${list.length}</small></h2><ul class="list hb-check">${list.map(x => row(x, mine.list.indexOf(x))).join('')}</ul></section>` : '';
    m.innerHTML = `<div class="pagehead"><div><p><a href="${route('homebrew')}">← Homebrew</a></p><h1>Check what was found</h1><p>${mine.list.length} entries from “${esc(mine.name)}”. Fix what is wrong, untick what you don't want, then add the rest. Players see nothing until you give it to them.</p></div>
      <div class="row"><button id="hbcancel">Start over</button><button class="primary" id="hbadd" ${n ? '' : 'disabled'}>Add ${n} to my homebrew</button></div></div>
      ${part('❔ Not sure what these are', unsure)}${Object.entries(GROUPS).map(([k, g]) => part(`${g.icon} ${g.many}`, mine.list.filter(x => x.sure && x.group === k))).join('')}`;
    act($('#hbcancel', m), async () => { if (!await confirmBox('Leave these entries out and choose another document? Nothing has been saved.', 'Start over')) return; draft = null; importPage(m); });
    act($('#hbadd', m), add);
    $$('.hb-check li', m).forEach(li => {
      const x = mine.list[+li.dataset.i];
      $('input[type=checkbox]', li).onchange = e => { if (e.target.checked && !x.sure) { e.target.checked = false; toast('Say what it is first.', { err: true }); return; } x.on = e.target.checked; draw(); };
      $('[data-kind]', li).onchange = e => { if (!e.target.value) return; const y = readAs(e.target.value, { name: x.name, raw: x.raw, disc: x.disc, sure: true }); mine.list[+li.dataset.i] = { ...y, on: !dup(y) }; draw(); };
      act($('[data-edit]', li), () => editDialog(x.group, x, async (name, data) => { Object.assign(x, { name, data, notes: [], on: true }); draw(); }));
    });
  };
  const add = async () => {
    const list = mine.list.filter(x => x.on);
    for (const t of ['homebrew', 'monsters']) {
      const part = list.filter(x => table(x.group) === t);
      for (let i = 0; i < part.length; i += 50) {
        const some = part.slice(i, i + 50);
        await q(sb.from(t).insert(some.map(x => ({ campaign_id: S.camp.id, name: x.name, data: x.data, ...(t === 'homebrew' ? { kind: x.group } : {}) }))));
        mine.list = mine.list.filter(x => !some.includes(x)); // if a later part fails, these are not added twice
      }
    }
    draft = null; toast(`${list.length} ${list.length === 1 ? 'entry' : 'entries'} added to your homebrew.`); go(route('homebrew', list[0].group));
  };
  draw();
}
