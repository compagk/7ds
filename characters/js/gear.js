/* What a character carries: from the game's lists, from starting packages, or typed in. */
import { $, $$, esc, dialog, md, toast, rollHere, roll } from './all.js';
import { byName, resolveItem, listOf } from './engine.js';

const nums = s => Math.max(0, Math.min(9999, parseInt(s, 10) || 0));
export function addItem(C, ch, name, qty = 1, extra = {}) {
  const base = byName(C.R, 'gear', name), hit = ch.gear.find(g => g.item === (base?.name || name) && !g.note && !extra.note); if (hit) { hit.qty = (+hit.qty || 1) + qty; return; }
  const it = { item: base?.name || name, qty, ...(base ? { ref: base.id } : {}), ...extra }, x = resolveItem(C.R, it);
  if (x.weapon || (x.armor && !ch.gear.some(g => g.worn && resolveItem(C.R, g).armor)) || (x.shield && !ch.gear.some(g => g.worn && resolveItem(C.R, g).shield))) it.worn = true;
  ch.gear.push(it); if (base?.contents) it.note ||= base.contents.map(([n, q]) => (q > 1 ? q + ' × ' : '') + n).join(', ');
}
export function addKit(C, ch, path, i) {
  const k = C.D.kits.find(x => x.path === path)?.kits[i]; if (!k) return; for (const [n, q, x] of k.items || []) addItem(C, ch, n, q, x || {});
  for (const [c, n] of Object.entries(k.coins || {})) ch.coins[c] = (+ch.coins[c] || 0) + n; for (const [c, d] of Object.entries(k.roll || {})) { const r = rollHere(d).total; ch.coins[c] = (+ch.coins[c] || 0) + r; toast(`You start with ${r} ${esc(c)}.`); }
  (ch.kits ||= []).push(JSON.stringify([path, i]));
}
const word = x => [x.weapon ? `${x.weapon.dice || ''} ${x.weapon.type || ''}` : '', x.weapon?.range, x.armor ? `armor ${x.armor.base}` : '', x.shield ? `shield +${x.shield.ac}` : ''].filter(Boolean).join(' · ');
export function gearCard(C) {
  const { ch, R } = C;
  return `<div class="card"><div class="row"><h3 style="margin:0">Equipment</h3><span class="spacer"></span>${listOf(R, 'gear').length ? '<button class="small primary" id="gadd">Add from the list</button>' : ''}<button class="small" id="gown">Add your own</button></div>
    ${ch.gear.length ? `<ul class="list gear">${ch.gear.map((g, i) => { const x = resolveItem(R, g), wear = x.weapon || x.armor || x.shield; return `<li>${wear ? `<label class="check" title="In use"><input type="checkbox" data-worn="${i}" ${g.worn ? 'checked' : ''} aria-label="${esc(g.item)} in use"></label>` : ''}<div class="main"><span class="t">${esc(g.item)}</span>${+g.bonus ? ` <span class="tag">+${+g.bonus}</span>` : ''} <span class="note">${esc(word(x))}</span>${g.note ? `<div class="note">${esc(g.note)}</div>` : ''}</div><input type="number" class="qty" min="0" value="${+g.qty || 1}" data-qty="${i}" aria-label="How many"><button class="small ghost" data-gmore="${i}" aria-label="About ${esc(g.item)}">⋯</button></li>`; }).join('')}</ul>` : '<p class="empty">Nothing here yet.</p>'}
    ${(R.coins || []).length ? `<div class="coins">${R.coins.map(([k, n]) => `<label class="fld"><span>${esc(n)}</span><input type="number" min="0" data-coin="${esc(k)}" value="${+ch.coins[k] || 0}"></label>`).join('')}</div>` : ''}</div>`;
}
export function wireGear(root, C) {
  $$('[data-worn]', root).forEach(i => i.onchange = () => C.set(ch => { const g = ch.gear[i.dataset.worn], x = resolveItem(C.R, g); if (i.checked) for (const o of ch.gear) if (o !== g && o.worn) { const y = resolveItem(C.R, o); if (x.armor && y.armor || x.shield && y.shield) o.worn = false; } g.worn = i.checked; }));
  $$('[data-qty]', root).forEach(i => i.onchange = () => C.set(ch => { const n = nums(i.value); if (n) ch.gear[i.dataset.qty].qty = n; else ch.gear.splice(i.dataset.qty, 1); }));
  $$('[data-coin]', root).forEach(i => i.onchange = () => C.set(ch => { ch.coins[i.dataset.coin] = nums(i.value); }));
  $$('[data-gmore]', root).forEach(b => b.onclick = () => edit(C, +b.dataset.gmore));
  const a = $('#gadd', root); if (a) a.onclick = () => shop(C); const o = $('#gown', root); if (o) o.onclick = () => edit(C, null);
}
function edit(C, i) {
  const g = i == null ? { item: '', qty: 1 } : C.ch.gear[i], x = resolveItem(C.R, g), own = !x.base, w = g.weapon || {};
  const d = dialog(`<form id="gf"><h2>${esc(g.item || 'Your own item')}</h2>${x.base?.text ? `<div class="scrollbox">${md(x.base.text)}</div>` : ''}${x.weapon?.props?.length ? `<p class="note">${esc(x.weapon.props.join(', '))}</p>` : ''}
    <label class="fld"><span>Name</span><input name="item" required maxlength="120" value="${esc(g.item)}"></label><div class="grid3"><label class="fld"><span>How many</span><input name="qty" type="number" min="1" value="${+g.qty || 1}"></label><label class="fld"><span>Magic bonus</span><input name="bonus" type="number" min="0" max="20" value="${+g.bonus || 0}"></label><label class="fld"><span>Damage dice</span><input name="dice" value="${esc(g.dice || w.dice || '')}" placeholder="${esc(x.weapon?.dice || 'none')}"></label></div>
    ${own ? `<label class="fld"><span>Protection it gives as armor</span><input name="armor" type="number" min="0" max="30" value="${g.armor?.base || ''}" placeholder="not armor"></label>` : ''}<label class="fld"><span>Note</span><textarea name="note" rows="3">${esc(g.note || '')}</textarea></label><p class="err" role="alert"></p>
    <div class="row">${i == null ? '' : '<button type="button" class="danger" id="gdel">Remove</button>'}<span class="spacer"></span><button type="button" id="gx">Cancel</button><button class="primary">Save</button></div></form>`);
  $('#gx', d).onclick = () => d.close(); const del = $('#gdel', d); if (del) del.onclick = () => { C.set(ch => ch.gear.splice(i, 1)); d.close(); };
  $('#gf', d).onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), dice = f.dice.replace(/\s/g, '').toLowerCase().replace(/^d/, '1d'); if (dice && !/^\d+d\d+([+-]\d+(d\d+)?)*$/.test(dice)) { $('.err', d).textContent = 'Write the dice like 1d8 or 2d6+1.'; return; }
    C.set(ch => { const n = i == null ? {} : ch.gear[i]; n.item = f.item.trim(); n.qty = nums(f.qty) || 1; n.bonus = nums(f.bonus) || undefined; n.note = f.note.trim() || undefined; if (own) { if (dice) { n.weapon = { ability: 'best', group: 'simple', ...n.weapon, dice }; n.worn ??= true; } else delete n.weapon; if (+f.armor) { n.armor = { group: 'light', dex: 99, ...n.armor, base: +f.armor }; } else delete n.armor; } else if (dice && dice !== x.weapon?.dice) n.dice = dice; else delete n.dice; if (i == null) ch.gear.push(n); }); d.close(); };
}
function shop(C) {
  const all = listOf(C.R, 'gear'), cats = [...new Set(all.map(g => g.cat).filter(Boolean))]; let f = '', cat = '';
  const d = dialog('<div id="shop"></div>', { wide: true }), box = $('#shop', d);
  const draw = () => { const w = f.toLowerCase().split(/\s+/).filter(Boolean), hits = all.filter(g => (!cat || g.cat === cat) && w.every(x => g.name.toLowerCase().includes(x)));
    box.innerHTML = `<div class="row"><h2 style="margin:0">Add equipment</h2><span class="spacer"></span><button class="primary" data-x>Done</button></div><div class="row" style="margin:10px 0"><input type="search" placeholder="Search" value="${esc(f)}" style="flex:1" aria-label="Search equipment"><select aria-label="Kind" style="width:auto"><option value="">Everything</option>${cats.map(c => `<option ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div><div class="picklist">${hits.slice(0, 120).map(g => `<details class="pickrow"><summary><span class="main"><b>${esc(g.name)}</b> <span class="note">${esc([word(g), g.cost, g.lv ? `level ${g.lv}` : ''].filter(Boolean).join(' · '))}</span></span><button class="small primary" data-t="${esc(g.id)}">Add</button></summary><div class="pad">${g.weapon?.props?.length ? `<p class="note">${esc(g.weapon.props.join(', '))}</p>` : ''}${md(g.text) || '<p class="note">No description.</p>'}</div></details>`).join('') || '<p class="empty">Nothing found.</p>'}${hits.length > 120 ? `<p class="note">${hits.length - 120} more. Search to narrow them down.</p>` : ''}</div>`;
    const i = $('input', box); i.oninput = () => { f = i.value; clearTimeout(i.t); i.t = setTimeout(() => { draw(); const n = $('input', box); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 160); }; $('select', box).onchange = e => { cat = e.target.value; draw(); }; $('[data-x]', box).onclick = () => d.close();
    $$('[data-t]', box).forEach(b => b.onclick = e => { e.preventDefault(); const g = all.find(x => x.id === b.dataset.t); C.set(ch => addItem(C, ch, g.name)); toast(`${esc(g.name)} added.`); }); };
  draw();
}
