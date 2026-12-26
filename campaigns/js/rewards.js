// Award rewards: experience, coins and items for the characters the DM ticks. Items are looked up in one list
// (itemlist.js) or asked of the GM assistant, whose answer comes back here: by its link (brewlink.js) or pasted.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, isSeas, uid, keptFile } from './core.js';
import { itemCard, sealImg, fillPics, isPic, wearCard } from './itemcard.js';
import { loadSheets, adjust } from './party.js';
import { brews } from './rules.js';
import { activePlayers } from './fightmodel.js';
import { SOURCES, loadItems, loadHome, homeItem, find, named, readLine, asBrew, nameFor, same, words } from './itemlist.js';
import { tidy } from './brewmodel.js';
import { linesOf, sortDocument, readAs } from './brewsort.js';
import { hasAssistant } from './screenwin.js';
import { askFor, copy } from './askgm.js';

const STEP = 60; // rows of the list drawn at a time
const NOTE = 300; // what the server keeps of a gear line's note

// The items in an assistant's answer, however it was copied: with its fences, or as the document alone.
export function itemsIn(text) {
  const inside = /^\s*```\s*homebrew\s*\n([\s\S]*?)(?:^\s*```\s*$|$(?![\s\S]))/im.exec(text)?.[1] || text;
  if (!/^\s*#{1,3}\s+\S/m.test(inside) && !/^\W*(type|rarity)\W*:/im.test(inside)) return [];
  const all = sortDocument(linesOf(inside));
  return all.map(e => e.group === 'item' ? e : e.sure ? null : { ...readAs('item', { name: e.name, raw: e.raw, sure: true }), sure: true }).filter(Boolean);
}
// Saves an item as the DM's homebrew, unless the very same one is there. Returns its row.
export async function keepItem(name, data) {
  const d = tidy('item', data), text = d.text || '', old = (await q(sb.from('homebrew').select('id,name,data').eq('campaign_id', S.camp.id).eq('kind', 'item').eq('name', name))).find(r => (r.data.text || '') === text);
  return old || q(sb.from('homebrew').insert({ campaign_id: S.camp.id, kind: 'item', name, data: d }).select('id,name,data').single());
}

const PROMPT = `Please invent an item for my tabletop game and answer with only the entry, in Markdown, laid out like this: "# Items", then "## Name", then these fact lines, each as "Label: value": Type (Weapon, Armor, Shield, Wondrous item, Ring, Potion, Relic, Tool or Gear), Rarity, Attunement (only if required), Damage and Properties (only for a weapon), Value, Weight. Then a blank line and a description of what it looks like and does, with clear numbers. Put anything the players must not know last, after a line that says "GM notes:".`;

export async function rewardDialog(players, preset = {}) {
  const seas = isSeas(), sheets = seas ? null : await loadSheets(players), coinKinds = seas ? [] : [...new Map([...sheets.values()].flatMap(d => d.sum?.coins || [])).entries()], helper = hasAssistant();
  const dl = dialog(`<form id="rwf"><h2>Award rewards</h2>
   <fieldset style="border:0;padding:0"><legend class="note">Who gets it?</legend>${players.map(p => `<label class="check"><input type="checkbox" name="u" value="${p.user_id}" checked> ${esc(p.char_name)} <span class="note">(${esc(p.display_name)})</span></label>`).join('') || '<p>No characters yet.</p>'}</fieldset>
   <div class="grid3"><label class="fld"><span>Experience each</span><input type="number" name="xp" min="0" value="${preset.xp || ''}"></label>
   ${seas ? `<label class="fld"><span>Crowns each</span><input type="number" name="crown" min="0" value="${preset.crown || ''}"></label><label class="fld"><span>Sails each</span><input type="number" name="sail" min="0" value="${preset.sail || ''}"></label>
   <label class="fld"><span>Shells each</span><input type="number" name="shell" min="0"></label><label class="fld"><span>Stars each</span><input type="number" name="star" min="0"></label>` : coinKinds.map(([k, n]) => `<label class="fld"><span>${esc(n)} each</span><input type="number" name="c_${esc(k)}" min="0"></label>`).join('')}</div>
   <h3 id="rwh">Items for each of them</h3><ul class="list rw-got" id="rwgot" aria-labelledby="rwh"></ul>
   <div class="rw-find"><input type="search" id="rwq" role="combobox" aria-expanded="false" aria-controls="rwlist" aria-autocomplete="list" aria-label="Find an item" placeholder="Search every item, or open the list" autocomplete="off" maxlength="120"><button type="button" id="rwopen" aria-label="Show the list" aria-controls="rwlist">▾</button>
     <select id="rwsrc" aria-label="Which items"><option value="">All items</option></select></div>
   <div id="rwdrop" class="rw-drop" hidden><ul id="rwlist" role="listbox" aria-label="Items"></ul></div>
   <p class="note rw-credit" id="rwcredit"></p>
   <section class="rw-ask"><label class="fld"><span>${helper ? 'Nothing fits? Describe it and your GM assistant makes it' : 'Nothing fits? Describe it for an AI chat of your choice'}</span><textarea id="rwask" rows="2" maxlength="20000" placeholder="A compass that points to what its owner misses most, for the navigator. Or leave this empty for a surprise."></textarea></label>
     <div class="row"><button type="button" id="rwsend">${helper ? '🧙 Send to the GM assistant' : '📋 Copy as a prompt'}</button><span class="note" id="rwsay" role="status">${helper ? 'In its answer, press “Add to my campaign” and the item appears above.' : 'Paste the answer in the box above and the item appears in the list.'}</span></div></section>
   <label class="fld"><span>Reason</span><input name="why" maxlength="160" value="${esc(preset.why || '')}" placeholder="${seas ? 'Salvage from the Copper Finch' : 'What they did to earn it'}"></label>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Give rewards</button></div></form>`, { wide: true });
  const form = $('#rwf', dl), camp = S.camp.id, ctx = { sb, q, camp: S.camp }, open = () => form.isConnected && dl.open && S.camp?.id === camp;
  // What will be given: { name, qty, it (from the list), base (kind of weapon or armor), text (as players will read it) }
  const got = []; let D = null, shown = [], n = STEP, at = -1;

  // ---- what was picked
  const look = it => it?.pic && isPic(it.pic) ? `<img class="ic-thumb" data-itempic="${esc(it.pic)}" alt="">` : ''; wearCard();
  const drawGot = () => {
    $('#rwgot', form).innerHTML = got.map((g, i) => { const it = g.it, one = it && (it.id || it.brew), brew = it?.brew; return `<li data-i="${i}">${look(it)}<div class="main">${it?.id ? `<span class="t">${esc(g.name)}</span>` : `<input data-name value="${esc(g.name)}" maxlength="120" aria-label="Item">`}
        <span class="note">${esc([it ? it.src === 'game' ? D.game : SOURCES[it.src] : 'As you typed it', it?.rarity, it?.cost].filter(Boolean).join(' · '))}</span></div>
        ${it?.of ? `<select data-base aria-label="Which kind"><option value="">Which kind?</option>${it.of.map(b => `<option ${b === g.base ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : ''}
        ${one ? '' : `<input type="number" data-qty min="1" max="9999" value="${g.qty}" aria-label="How many">`}<button type="button" class="small ghost" data-del aria-label="Take ${esc(g.name)} out">✕</button>
        ${it?.data ? `<details class="x"><summary>See the card</summary><div class="rw-card">${itemCard(g.name, it.data, { seas })}</div></details>` : it?.text || brew ? `<details class="x"><summary>${brew ? 'What they will read on their sheet' : 'What it does'}</summary>${brew ? `<textarea data-text rows="5" maxlength="12000" aria-label="Description of ${esc(g.name)}">${esc(g.text)}</textarea>` : `<div class="prose rw-text">${esc(it.text)}</div>`}</details>` : ''}</li>`; }).join('') || '<li class="muted">None yet.</li>';
    fillPics($('#rwgot', form), keptFile);
  };
  const add = (it, { name, qty = 1, quiet } = {}) => {
    const nm = name || nameFor(it), old = got.find(g => same(g.name) === same(nm) && (g.it?.id || '') === (it?.id || '') && !it?.of);
    if (old && (it?.id || it?.brew)) { if (!quiet) toast(`${esc(nm)} is in the rewards already.`); return; }
    if (old) old.qty += qty; else got.push({ name: nm, qty, it, base: '', text: it?.text || '' });
    drawGot(); if (!quiet) say(`${nm} added.`);
  };
  const say = t => { $('#rwsay', form).textContent = t; };
  $('#rwgot', form).addEventListener('input', e => {
    const g = got[+e.target.closest('[data-i]')?.dataset.i]; if (!g) return; const t = e.target;
    if (t.matches('[data-name]')) g.name = t.value; else if (t.matches('[data-qty]')) g.qty = Math.max(1, Math.floor(+t.value || 1)); else if (t.matches('[data-text]')) g.text = t.value;
    else if (t.matches('[data-base]')) { const was = nameFor(g.it, g.base); g.base = t.value; if (g.name === was || !g.name.trim()) { g.name = nameFor(g.it, g.base); $('[data-name]', t.closest('li')).value = g.name; } }
  });
  $('#rwgot', form).addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) { got.splice(+b.closest('[data-i]').dataset.i, 1); drawGot(); $('#rwq', form).focus(); } });
  for (const l of String(preset.items || '').split('\n')) if (l.trim()) { const x = readLine(l); got.push({ ...x, it: null, base: '', text: '' }); }
  drawGot();

  // ---- the list
  const box = $('#rwq', form), drop = $('#rwdrop', form), ul = $('#rwlist', form), src = $('#rwsrc', form);
  const show = on => { drop.hidden = !on; box.setAttribute('aria-expanded', on); if (!on) { at = -1; box.removeAttribute('aria-activedescendant'); } };
  const label = s => s === 'game' ? D.game : SOURCES[s];
  const drawList = () => {
    if (!D) { ul.innerHTML = '<li class="note">Getting the items…</li>'; return; }
    const text = readLine(box.value).name; shown = find(D.list, text, src.value); at = -1; box.removeAttribute('aria-activedescendant');
    let head = ''; const rows = shown.slice(0, n).map((it, i) => {
      const h = !text ? `${label(it.src)}: ${it.cat}` : '', top = h && h !== head ? `<li class="rw-head" role="presentation">${esc(head = h)}</li>` : '';
      return `${top}<li role="option" id="rwo${i}" data-o="${i}" aria-selected="false" class="${it.pic ? 'pic' : ''}">${look(it)}${sealImg(it.rarity, 26)}<b>${esc(nameFor(it))}</b> <span class="note">${esc([text && (it.src === 'game' ? it.cat : `${it.cat}, ${label(it.src)}`), it.rarity, it.cost].filter(Boolean).join(' · '))}</span>${it.text ? `<span class="note rw-line">${esc(it.text.slice(0, 160))}</span>` : ''}</li>`;
    });
    if (shown.length > n) rows.push(`<li role="option" id="rwmore" data-o="more" aria-selected="false">Show more (${(shown.length - n).toLocaleString()} left)</li>`);
    if (text && !named(D.list, text)) rows.push(`<li role="option" id="rwown" data-o="own" aria-selected="false">➕ Add “${esc(text)}” as you typed it</li>`);
    ul.innerHTML = rows.join('') || '<li class="note">Nothing here.</li>'; fillPics(ul, keptFile);
  };
  const pick = o => {
    if (o.dataset.o === 'more') { const y = drop.scrollTop; n += STEP * 3; drawList(); drop.scrollTop = y; return; }
    const typed = readLine(box.value);
    if (o.dataset.o === 'own') add(null, typed); else add(shown[+o.dataset.o], { qty: typed.qty });
    box.value = ''; n = STEP; show(false); box.focus(); show(false);
  };
  const mark = i => { const all = $$('[data-o]', ul); if (!all.length) return; at = (i + all.length) % all.length; all.forEach((o, k) => o.setAttribute('aria-selected', k === at)); box.setAttribute('aria-activedescendant', all[at].id); all[at].scrollIntoView({ block: 'nearest' }); };
  box.oninput = () => { n = STEP; drop.scrollTop = 0; drawList(); show(true); };
  box.onclick = () => { if (drop.hidden) { drawList(); show(true); } };
  box.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (drop.hidden) { drawList(); show(true); } mark(at < 0 && e.key === 'ArrowUp' ? -1 : at + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (drop.hidden) return; const o = $$('[data-o]', ul)[at] || (box.value.trim() ? $('[data-o]', ul) : null); if (o) pick(o); }
  };
  // Escape closes the open list first, wherever the focus is, and only then the window.
  const esc1 = e => { if (e.key === 'Escape' && form.isConnected && !drop.hidden) { e.preventDefault(); show(false); } };
  dl.addEventListener('keydown', esc1);
  $('#rwopen', form).onclick = () => { if (drop.hidden) { drawList(); show(true); box.focus(); } else show(false); };
  src.onchange = () => { n = STEP; drop.scrollTop = 0; drawList(); show(true); };
  ul.onclick = e => { const o = e.target.closest('[data-o]'); if (o) pick(o); };
  form.addEventListener('pointerdown', e => { if (!e.target.closest('.rw-find,.rw-drop')) show(false); });
  const sources = () => {
    const was = src.value, by = new Map(); for (const it of D.list) { if (!by.has(it.src)) by.set(it.src, new Map()); const c = by.get(it.src); c.set(it.cat, (c.get(it.cat) || 0) + 1); }
    src.innerHTML = `<option value="">All items (${D.list.length.toLocaleString()})</option>` + [...by].map(([s, cats]) => `<optgroup label="${esc(label(s))}"><option value="${s}">${esc(label(s))} (${[...cats.values()].reduce((a, b) => a + b, 0)})</option>${cats.size > 1 ? [...cats].map(([c, k]) => `<option value="${esc(s + '|' + c)}">${esc(c)} (${k})</option>`).join('') : ''}</optgroup>`).join('');
    src.value = was; if (src.selectedIndex < 0) src.value = '';
  };
  loadItems(ctx).then(d => {
    if (!open()) return; D = d; sources();
    $('#rwcredit', form).innerHTML = `Fifth Edition items: System Reference Document ${d.edition === 'dnd5e-2014' ? '5.1' : '5.2.1'} by Wizards of the Coast, CC BY 4.0. <a href="../characters/#/credits" target="_blank" rel="noopener">Credits</a>`;
    // Rewards written down as text get the item they name, unless it was changed meanwhile.
    for (const g of got) if (!g.it) { const it = named(D.list, g.name); if (it && !(g.qty > 1 && (it.id || it.brew))) { g.it = it; g.text = it.text || ''; } }
    if (!form.contains(document.activeElement) || !document.activeElement.closest('#rwgot')) drawGot();
    if (!drop.hidden) drawList(); if (d.missing.length) say(`Could not load: ${d.missing.join(', ')}.`);
  }).catch(fail);
  const homeAgain = async () => { const home = await loadHome(ctx); if (!open() || !D) return; D.list = [...home, ...D.list.filter(x => x.src !== 'home')]; sources(); if (!drop.hidden) drawList(); };

  // ---- from the assistant
  // Every item it made is saved in the DM's homebrew and put among the rewards.
  const bring = async text => {
    const found = itemsIn(text); if (!found.length) return [];
    const rows = []; for (const e of found) rows.push(await keepItem(e.name, e.data));
    if (!open()) return rows;
    for (const r of rows) add(homeItem(r), { quiet: true });
    await homeAgain().catch(e => console.warn(e)); say(`${rows.map(r => r.name).join(', ')} added, and saved in your homebrew.`); $('#rwgot', form).scrollIntoView({ block: 'nearest' }); return rows;
  };
  const paste = e => { const t = e.clipboardData?.getData('text/plain') || ''; if (!/\n/.test(t) || !itemsIn(t).length) return; e.preventDefault(); bring(t).catch(fail); };
  box.addEventListener('paste', paste); $('#rwask', form).addEventListener('paste', paste);
  act($('#rwsend', form), async () => {
    const want = $('#rwask', form).value.trim(), who = $$('[name=u]:checked', form).map(i => players.find(p => p.user_id === i.value)?.char_name).filter(Boolean), why = form.why.value.trim();
    const about = [who.length && `It is a reward for ${who.join(', ')}.`, why && `They earned it by: ${why}.`].filter(Boolean).join(' ');
    if (!helper) { await copy(`${PROMPT}\n\n${want ? `What I want: ${want}` : 'Surprise me with something that fits.'}${about ? `\n${about}` : ''}`); say('Copied. Paste it into the chat, then paste its answer in the box above.'); return; }
    await askFor({ name: want ? `New item: ${words(want).slice(0, 6).join(' ')}` : 'New item for a reward', note: about,
      ask: `Make a homebrew document with ${want ? 'an item I can give as a reward' : 'one item that fits this crew and what they are doing now, as a reward'}. Only items in it.${want ? ` What I want: ${want}` : ''}` });
    say('Copied. Paste it in the assistant, press Ask, then “Add to my campaign” under its answer.');
  });
  // Other tabs of this browser: the assistant's link opens one, which asks who has the rewards open (brewlink.js).
  const line = window.BroadcastChannel ? new BroadcastChannel('7ds-rewards') : null, me = uid();
  if (line) line.onmessage = async ({ data: m }) => {
    if (!open()) return line.close(); if (m?.user !== S.user.id) return;
    if (m.who) line.postMessage({ user: m.user, here: m.who, me, camp: S.camp.name });
    else if (m.to === me && typeof m.text === 'string') { try { const rows = await bring(m.text); line.postMessage({ user: m.user, done: m.id, names: rows.map(r => r.name) }); } catch (x) { line.postMessage({ user: m.user, done: m.id, error: x.message }); } }
  };
  const back = () => { if (!open()) return removeEventListener('focus', back); homeAgain().catch(() => {}); };
  addEventListener('focus', back);
  dl.addEventListener('close', () => { line?.close(); removeEventListener('focus', back); dl.removeEventListener('keydown', esc1); }, { once: true });

  // ---- giving it all
  form.onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(form)), users = $$('[name=u]:checked', form).map(i => i.value);
    if (!users.length) { toast('Pick at least one character.', { err: true }); return; }
    if (box.value.trim()) { toast(`“${esc(box.value.trim())}” is still in the search box. Pick it from the list, or clear the box.`, { err: true }); drawList(); show(true); box.focus(); return; }
    const list = got.filter(g => g.name.trim()), vague = list.find(g => g.it?.of && !g.base && g.name === nameFor(g.it)); if (vague) { toast(`Choose which kind of ${esc(vague.it.cat.toLowerCase())} ${esc(vague.name)} is, or give it a name of its own.`, { err: true }); return; }
    const coins = {}; for (const k of ['star', 'crown', 'sail', 'shell']) if (+v[k]) coins[k] = Math.floor(+v[k]);
    const items = list.filter(g => !g.it?.id && !g.it?.brew).map(g => ({ item: g.name.trim(), qty: g.qty, ...(g.it?.src === 'magic' ? { note: g.it.text.length > NOTE ? g.it.text.slice(0, NOTE - 1).trimEnd() + '…' : g.it.text } : {}) }));
    const b = $('button.primary', form); b.disabled = true;
    try {
      // Pieces of homebrew first: giving one twice changes nothing, so a failure here can simply be tried again.
      const pieces = list.filter(g => g.it?.id || g.it?.brew);
      if (pieces.length) {
        for (const g of pieces) if (!g.it.id) { const r = await keepItem(g.name.trim(), { ...asBrew(g.it, g.base, D.gear), text: g.text.trim() }); g.it = homeItem(r); g.name = r.name; }
        const all = await loadSheets(activePlayers());
        for (const g of pieces) { const have = [...all].filter(([, d]) => brews(d).some(x => x.id === g.it.id)).map(([u]) => u); if (users.some(u => !have.includes(u))) await q(sb.rpc('homebrew_give', { p_id: g.it.id, p_users: [...new Set([...have, ...users])] })); }
      }
      const c = await q(sb.rpc('gm_award', { p_campaign: S.camp.id, p_users: users, p_xp: Math.floor(+v.xp || 0), p_coins: coins, p_items: items, p_reason: v.why || '' }));
      const more = coinKinds.map(([k]) => [k, Math.floor(+v['c_' + k] || 0)]).filter(x => x[1]); // the server's own coins are 7 Deadly Seas'
      if (more.length) { const now = await loadSheets(players); for (const u of users) { const d = now.get(u); if (d) await adjust(u, { coins: { ...(d.coins || {}), ...Object.fromEntries(more.map(([k, x]) => [k, (+d.coins?.[k] || 0) + x])) } }, '', true); } }
      closeDialog(); toast(`Rewards given to ${c} character${c === 1 ? '' : 's'}.`);
    } catch (x) { fail(x); drawGot(); } finally { b.disabled = false; }
  };
}
