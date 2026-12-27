// The DM's homebrew: making it, reading it out of a document, and putting it on players' sheets.
// Creatures and NPCs live in the campaign bestiary (monsters), so fights and the GM screen have them.
import { holds } from './fresh.js';
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, confirmBox, on, route, go, isSeas, keptFile, uploadFile } from './core.js';
import { loadSheets } from './party.js';
import { activePlayers } from './fightmodel.js';
import { brews } from './rules.js';
import { pinButton } from './screenwin.js';
import { GROUPS, isStat, groupOf, DISCIPLINES, ABILITIES, CATEGORIES, REALMS, RARITIES, TIERS, RECHARGE, ROMAN, DICE, bodyOf, summary, limitedIn, limitedOut, tidy } from './brewmodel.js';
import { linesOf, sortDocument, readAs, TIDY_PROMPT } from './brewsort.js';
import { itemCard, creatureCard, fillPics, cardPicture, isPic, sealImg } from './itemcard.js';
import { shelves } from './itemlist.js';
import { readZip } from './zipfile.js';

const table = g => isStat(g) ? 'monsters' : 'homebrew';
const loadAll = async () => (await Promise.all(['homebrew', 'monsters'].map(t => q(sb.from(t).select('*').eq('campaign_id', S.camp.id).order('name'))))).flat();
async function save(g, name, data, id) {
  const row = { campaign_id: S.camp.id, name, data, ...(isStat(g) ? {} : { kind: g }) };
  return id ? q(sb.from(table(g)).update(row).eq('id', id).select().single()) : q(sb.from(table(g)).insert(row).select().single());
}

// Takes a picture out of storage once nothing in the campaign shows it any more (a copy shares it).
async function dropPic(path) {
  if (!isPic(path)) return;
  for (const t of ['homebrew', 'monsters']) if ((await q(sb.from(t).select('id').eq('campaign_id', S.camp.id).eq('data->>pic', path).limit(1))).length) return;
  await q(sb.storage.from('files').remove([path]));
}
const dropLater = path => dropPic(path).catch(e => console.warn('Old picture not removed:', e.message));
// Saves a picture for an item, a creature or a person. The old one goes only after the new one is in place.
export async function putPic(r, file) {
  const path = await uploadFile(await cardPicture(file), 'gm'), old = r.data.pic;
  try { await q(sb.from(table(groupOf(r))).update({ data: { ...r.data, pic: path } }).eq('id', r.id).select('id').single()); } catch (e) { sb.storage.from('files').remove([path]); throw e; }
  r.data = { ...r.data, pic: path }; if (old) await dropLater(old);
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
  const pictured = g === 'item' || isStat(g), itemHtml = r => {
    const who = has(r.id);
    return `<div class="${r.id === focus ? 'here' : ''}" data-id="${r.id}">${(isStat(g) ? creatureCard : itemCard)(r.name, r.data, { seas: isSeas(), secret: true, empty: '<button class="primary" data-pic>Add a picture</button>',
      foot: `${r.data.public_name ? `<p class="hb-who">Players see “${esc(r.data.public_name)}”</p>` : ''}${who.length ? `<p class="hb-who">On the sheet of ${esc(who.map(([, d]) => d.name).join(', '))}</p>` : ''}<button class="primary" data-give>Give to…</button><button data-edit>Edit</button><button data-copy>Copy</button>${g === 'npc' ? '<button data-codex title="Adds an entry players can be shown when they meet this person">🏝 Add to NPCs page</button>' : ''}<button data-pin title="Add to your GM screen">🖥</button><button data-del aria-label="Delete ${esc(r.name)}">🗑</button>` })}</div>`;
  }, shelf = g === 'item' ? shelves(rows) : [];
  m.innerHTML = `<div class="pagehead"><div><h1>🧪 Homebrew</h1><p>Your own items, creatures, people and abilities. Players see a piece only once you give it to them.</p></div>
     <div class="row"><a class="btn" href="${route('homebrew', 'import')}">📄 Add from a document</a>${pictured && rows.length ? '<button id="hbpics">🖼 Add many pictures</button>' : ''}<button class="primary" id="hbnew">➕ New ${G.one}</button></div></div>
   ${draft?.cid === S.camp.id ? `<div class="tip">You have ${draft.list.length} entries from “${esc(draft.name)}” waiting to be checked. <a href="${route('homebrew', 'import')}">Go back to them</a></div>` : ''}
   <nav class="tabs">${Object.entries(GROUPS).map(([k, x]) => `<a href="${route('homebrew', k)}" class="${k === g ? 'on' : ''}">${x.icon} ${x.many} <span class="note">${all.filter(r => groupOf(r) === k).length || ''}</span></a>`).join('')}</nav>
   <p class="muted">${esc(G.about)}</p>
   ${rows.length > 8 ? '<label class="fld"><span class="sr">Find</span><input type="search" id="hbfind" placeholder="Find by name or words…"></label>' : ''}
   ${shelf.length > 1 ? `<nav class="hb-jump" aria-label="Go to a kind of item">${shelf.map((s, i) => `<button type="button" data-jump="${i}">${s.title} <span class="note">${s.count}</span></button>`).join('')}</nav>` : ''}
   ${shelf.length ? `<div class="hb">${shelf.map(s => `<section class="hb-shelf"><h2 tabindex="-1">${s.title}</h2>${s.ranks.map(x => `<details class="hb-rank" open><summary><h3>${sealImg(x.rarity, 30)}${esc(x.rarity || 'No rarity set')} <span class="note">${x.rows.length}</span></h3></summary><div class="hb-items">${x.rows.map(itemHtml).join('')}</div></details>`).join('')}</section>`).join('')}</div><p class="empty" id="hbnone" hidden>No item has those words.</p>` : isStat(g) && rows.length ? `<div class="hb"><div class="hb-items">${rows.map(itemHtml).join('')}</div></div>` : rows.length ? `<div class="cards hb">${rows.map(r => {
    const who = has(r.id);
    return `<article class="card ${r.id === focus ? 'here' : ''}" data-id="${r.id}"><h3>${esc(r.name)}</h3><p class="note">${esc(summary(g, r.data))}</p>
      <div class="prose hb-text">${esc(r.data.text || '')}</div>${r.data.secret ? `<div class="secret prose">${esc(r.data.secret)}</div>` : ''}
      ${who.length ? `<p>${who.map(([, d]) => `<span class="tag ok">On ${esc(d.name)}'s sheet</span>`).join(' ')}</p>` : ''}
      <div class="row"><button class="small primary" data-give>🎁 Give to…</button><button class="small" data-edit>Edit</button><button class="small" data-copy>Copy</button><button class="small" data-pin title="Add to your GM screen">🖥</button><span class="spacer"></span><button class="small ghost" data-del aria-label="Delete ${esc(r.name)}">🗑</button></div></article>`;
  }).join('')}</div>` : `<div class="empty"><p>No homebrew ${G.many.replace(/^[IC]/, x => x.toLowerCase())} yet.</p></div>`}`;
  fillPics(m, keptFile); if ($('#hbpics', m)) act($('#hbpics', m), () => manyPics(rows, () => again(), G.one));
  if (focus) $('.here', m)?.scrollIntoView({ block: 'center' });
  const again = () => homebrewPage(m, g);
  act($('#hbnew', m), () => editDialog(g, null, async (name, data) => { await save(g, name, data); toast(`${esc(name)} saved. Use “Give to…” to put it on a sheet.`); again(); }));
  if ($('#hbfind', m)) $('#hbfind', m).oninput = e => {
    const f = e.target.value.trim().toLowerCase(), left = el => $$('.hb [data-id]', el).filter(c => !c.hidden).length; $$('.hb [data-id]', m).forEach(c => { c.hidden = !!f && !c.textContent.toLowerCase().includes(f); });
    $$('.hb-rank', m).forEach(x => { const n = left(x); x.hidden = !n; if (f) x.open = true; $('h3 .note', x).textContent = n; });
    $$('.hb-shelf', m).forEach((x, i) => { const n = left(x), b = $(`[data-jump="${i}"]`, m); x.hidden = !n; if (b) { b.disabled = !n; $('.note', b).textContent = n; } });
    if ($('#hbnone', m)) $('#hbnone', m).hidden = !!left(m);
  };
  // The kinds stay in reach at the top; the one on screen is marked.
  const jumps = $$('[data-jump]', m), parts = $$('.hb-shelf', m), bar = $('.hb-jump', m);
  jumps.forEach((b, i) => { b.onclick = () => { parts[i].scrollIntoView({ block: 'start' }); $('h2', parts[i]).focus({ preventScroll: true }); }; });
  if (bar) {
    const mark = () => {
      if (!bar.isConnected) { removeEventListener('scroll', mark); return; }
      const line = bar.getBoundingClientRect().bottom + 40; let at = -1; parts.forEach((p, i) => { if (!p.hidden && p.getBoundingClientRect().top <= line) at = i; });
      jumps.forEach((b, i) => { if (i !== at) b.removeAttribute('aria-current'); else if (!b.hasAttribute('aria-current')) { b.setAttribute('aria-current', 'true'); bar.scrollTo({ left: b.offsetLeft - bar.offsetLeft - 40 }); } });
    };
    addEventListener('scroll', mark, { passive: true }); mark();
  }
  $$('.hb [data-id]', m).forEach(el => {
    const r = rows.find(x => x.id === el.dataset.id), who = has(r.id);
    if ($('[data-pic]', el)) $('[data-pic]', el).onclick = () => { const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }), b = $('[data-pic]', el); i.onchange = async () => { if (!i.files[0]) return; b.disabled = true; b.textContent = 'Saving…'; try { await putPic(r, i.files[0]); toast(`${esc(r.name)} has a picture.`); again(); } catch (x) { fail(x); b.disabled = false; b.textContent = 'Add a picture'; } }; i.click(); };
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
      await q(sb.from(table(g)).delete().eq('id', r.id)); if (r.data.pic) await dropLater(r.data.pic); again();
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
  if (isStat(g)) return `<div class="grid3">${fld('Armor class', num('ac', d.ac, 0, 40))}${fld('Hit points', num('hp', d.hp, 0, 9999))}${fld('Initiative bonus', num('init', d.init, -10, 30))}${fld('Challenge rating', inp('cr', d.cr, 'maxlength="5" placeholder="3 or 1/2"'))}${fld('Speed', inp('speed', d.speed, 'maxlength="120" placeholder="30 ft., swim 40 ft."'))}${g === 'creature' ? fld('Side', sel('kind', d.kind || 'monster', [['monster', 'Enemy'], ['ally', 'Ally']])) + fld('Place on the Cards page', sel('realm', d.realm, [['', 'By how it moves'], ...REALMS])) : ''}</div>
    <div class="grid2">${fld('Size and type', inp('type', d.type, `maxlength="120" placeholder="${g === 'npc' ? 'Medium humanoid, harbor pilot' : 'Large beast'}"`))}${fld('Name players see (optional)', inp('public_name', d.public_name, 'maxlength="120" placeholder="Hooded figure"'))}</div>
    <div class="hb-scores">${ABILITIES.map(a => fld(a, num('s_' + a, d.scores?.[a], 1, 40))).join('')}</div>
    ${fld('First sight: one line on how it looks', inp('tale', d.tale, 'maxlength="300" placeholder="A ripple moves against the current."'))}${fld('Where it lives', area('home', d.home, 2))}
    ${fld('Saves, skills, senses, languages', area('extras', d.extras, 2, 'Skills Stealth +5. Darkvision 60 ft.'))}
    ${fld('Traits and actions', area('body', bodyOf(d), 8, 'Bite. +6 to hit, reach 5 ft. Hit: 2d8+4 piercing damage.'))}
    ${fld('How to make a friend of it (a player reads this once you give it to them)', area('trust', d.trust, 2))}
    ${fld('Limited abilities to track in a fight, one per line as "Name / uses"', area('abil', limitedOut(d.abilities), 2, 'Ink Cloud / 1'))}`;
  if (g === 'item') return `<div class="grid3">${fld('Kind of item', sel('category', d.category || 'Gear', CATEGORIES))}${fld('Rarity', sel('rarity', d.rarity, RARITIES))}${fld('Value', inp('value', d.value, 'maxlength="60" placeholder="500 Crowns"'))}${fld('Weight (lb)', inp('weight', d.weight, 'type="number" min="0" step="0.01"'))}${usesFields(d)}</div>
    <label class="check"><input type="checkbox" name="attune" ${d.attune ? 'checked' : ''}> Needs attunement</label>
    <fieldset class="hb-set" data-weapon><legend>As a weapon</legend><div class="grid3">${fld('Damage dice', inp('die', d.die, 'maxlength="8" placeholder="1d8"'))}${fld('Damage type', inp('dtype', d.dtype, 'maxlength="40" placeholder="slashing"'))}${fld('Bonus to hit and damage', num('bonus', d.bonus, -5, 10))}${fld('Attacks with', sel('ability', d.ability || 'STR/DEX', [['STR/DEX', 'Best of STR and DEX'], 'STR', 'DEX']))}${fld('Properties', inp('props', d.props, 'maxlength="200" placeholder="Versatile 1d10"'))}</div></fieldset>
    <fieldset class="hb-set"><legend>While worn or held, it changes</legend><div class="grid3">${fld('Armor class by', num('ac', d.ac, -10, 10))}${fld('All saving throws by', num('save', d.save, -10, 10))}${fld('Speed by (ft)', num('speed', d.speed, -60, 120))}</div></fieldset>
    ${fld('What it is and does', area('text', d.text, 6, 'Start with a line about how it looks. Then say what it does, each thing on its own line.'))}`;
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
    v.abilities = limitedIn(v.abil); delete v.abil; if (old?.source) v.source = old.source; for (const k of ['tale', 'home', 'trust']) v[k] = v[k].trim();
  }
  return { name, data: tidy(g, v) };
}
// The form for a new piece, opened from somewhere else. Resolves with its row, or with null when it was left.
export const newPiece = (g, name = '') => new Promise(res => { let made = null; const d = editDialog(g, { name, data: {} }, async (nm, data) => { made = await save(g, nm, data); }); d.onclose = () => { d.onclose = null; res(made); }; });
// r = null for a new one. `done(name, data)` saves it.
function editDialog(g, r, done) {
  const withPic = (g === 'item' || isStat(g)) && !r?.raw; // (an entry still being checked has no place to keep one)
  const G = GROUPS[g], d = dialog(`<form id="hbf"><h2>${r?.id || r?.raw ? 'Edit' : 'New'} ${G.one}</h2>${fld('Name', inp('name', r?.name, 'maxlength="120" required'))}${fields(g, r?.data || {})}
    ${withPic ? `<fieldset class="hb-set hb-picset"><legend>Picture</legend><div class="hb-picbox" id="hbpb"><span class="note">No picture yet</span></div><div><div class="row"><label class="btn fbtn">🖼 <span id="hbpt">Choose a picture</span><input type="file" id="hbpf" accept="image/*"></label><button type="button" id="hbpx">Remove it</button></div><p class="note">You can also drop a picture here. Its middle is cut to the card’s shape, 5 wide by 4 high. Only you and the players you give this to can open it.</p></div></fieldset>` : ''}
    ${fld('🔒 GM notes (never shown to players)', area('secret', r?.data?.secret, 2))}
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  const cat = $('[name=category]', d), weapon = $('[data-weapon]', d); if (cat) { const f = () => { weapon.hidden = cat.value !== 'Weapon' && !$('[name=die]', d).value; }; cat.onchange = f; f(); }
  const was = isPic(r?.data?.pic) ? r.data.pic : ''; let pic = was, next = null, shown = '', reading = null; // reading: a picture being made ready, which Save waits for
  if (withPic) {
    const box = $('#hbpb', d), draw = async () => {
      if (shown) URL.revokeObjectURL(shown); shown = next ? URL.createObjectURL(next) : ''; const u = shown || (pic ? await keptFile(pic).catch(() => '') : '');
      box.innerHTML = u ? `<img src="${esc(u)}" alt="The picture">` : `<span class="note">${pic ? 'The picture could not be loaded.' : 'No picture yet'}</span>`; $('#hbpx', d).hidden = !(next || pic); $('#hbpt', d).textContent = next || pic ? 'Change picture' : 'Choose a picture';
    }, take = f => { if (f) reading = (async () => { try { next = await cardPicture(f); await draw(); } catch (x) { fail(x); } })(); };
    $('#hbpf', d).onchange = e => { take(e.target.files[0]); e.target.value = ''; }; $('#hbpx', d).onclick = () => { next = null; pic = ''; draw(); };
    const set = $('.hb-picset', d); set.ondragover = e => { e.preventDefault(); set.classList.add('over'); }; set.ondragleave = () => set.classList.remove('over'); set.ondrop = e => { e.preventDefault(); set.classList.remove('over'); take(e.dataTransfer.files[0]); };
    draw();
  }
  $('#hbf', d).onsubmit = async e => {
    e.preventDefault(); const b = $('button.primary', e.target); b.disabled = true;
    try {
      await reading; const x = readForm(g, e.target, r?.data); if (!x.name) throw new Error('Give it a name.');
      let up = ''; if (withPic) { if (next) up = await uploadFile(next, 'gm'); if (up || pic) x.data.pic = up || pic; }
      try { await done(x.name, x.data); } catch (y) { if (up) sb.storage.from('files').remove([up]); throw y; }
      if (was && was !== x.data.pic) dropLater(was); closeDialog();
    } catch (x) { fail(x); } finally { b.disabled = false; }
  };
  return d;
}

// ---------------------------------------------------------------- many pictures at once
// Pictures, or a .zip of them, find their item, creature or person by file name: "first-bell-cutlass.jpg" is First Bell Cutlass.
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// save(row, file) keeps one picture; the Cards page brings its own (cardart.js).
export function manyPics(rows, done, one, save = putPic) {
  const a = /^[aeiou]/i.test(one) || one === 'NPC' ? 'an' : 'a';
  const d = dialog(`<form id="hbm"><h2>Add many pictures</h2><p>Name each picture after its ${one}, such as “${esc(rows[0].name)}.jpg”. You can choose the pictures themselves or one .zip with all of them.</p>
    <label class="hb-drop"><input type="file" id="hbmf" multiple accept="image/*,.zip"><b>🖼 Choose pictures or a .zip, or drop them here</b></label><div id="hbms" role="status"></div>
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Close</button><button class="primary" disabled>Add them</button></div></form>`), form = $('#hbm', d), drop = $('.hb-drop', d), say = $('#hbms', d), go = $('button.primary', d), by = new Map(rows.map(r => [plain(r.name), r]));
  let hits = [], busy = false;
  const take = async files => {
    if (busy) return; busy = true; go.disabled = true; say.innerHTML = '<p>Reading…</p>';
    try {
      const all = []; for (const f of files) if (/\.zip$/i.test(f.name)) all.push(...await readZip(f)); else all.push({ name: f.name, blob: async () => f });
      const pics = all.filter(f => /\.(png|jpe?g|webp|gif|avif)$/i.test(f.name) && !/(^|\/)(\.|__MACOSX)/.test(f.name)), lost = []; hits = [];
      for (const f of pics) { const short = f.name.split('/').pop(), r = by.get(plain(short.replace(/\.\w+$/, ''))); if (r && !hits.some(h => h.r === r)) hits.push({ r, f }); else lost.push(short); }
      const old = hits.filter(h => h.r.data.pic).length;
      say.innerHTML = `<p>${hits.length} of ${pics.length} picture${pics.length === 1 ? '' : 's'} match${hits.length === 1 ? 'es' : ''} ${a} ${one}.</p>${old ? `<label class="check"><input type="checkbox" id="hbmo"> Also change the ${old} that ${old === 1 ? 'has' : 'have'} a picture already</label>` : ''}${lost.length ? `<details class="x"><summary>${lost.length} without ${a} ${one}</summary><p class="note">${esc(lost.join(', '))}</p></details>` : ''}`;
      go.disabled = !hits.length;
    } catch (x) { say.innerHTML = ''; fail(x); } finally { busy = false; }
  };
  $('#hbmf', d).onchange = e => { const l = [...e.target.files]; e.target.value = ''; take(l); };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over'); drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files]); };
  form.onsubmit = async e => {
    e.preventDefault(); if (busy) return; const list = hits.filter(h => !h.r.data.pic || $('#hbmo', d)?.checked); if (!list.length) { toast('Those have pictures already. Tick the box to change them.'); return; }
    busy = true; go.disabled = true; let n = 0; const bad = [], todo = [...list], one = async () => { for (let h; d.open && (h = todo.shift());) { try { await save(h.r, new File([await h.f.blob()], h.f.name.split('/').pop())); n++; } catch (x) { console.warn(x); bad.push(h.r.name); } say.innerHTML = `<p>${n} of ${list.length} saved…</p>`; } };
    await Promise.all([one(), one(), one()]); busy = false; if (d.open) closeDialog();
    toast(`${n} picture${n === 1 ? '' : 's'} added.${bad.length ? ` These did not work: ${esc(bad.slice(0, 6).join(', '))}${bad.length > 6 ? ' and more' : ''}.` : ''}`, { err: !!bad.length }); done();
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
