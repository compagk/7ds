// Changing the adventure from where it is read: every part of a scene has its own ✎, and ➕ puts items, people,
// creatures, Godshards, abilities, fights, handouts, checks or a section of the DM's own into it. Used by the
// Adventure guide, the scene beside the map and the guided run; each of them hears of a change by '7ds-node'
// (this window) or on('win:node') (the DM's other windows) and draws itself again.
// What the DM added carries mine: true, so the guided run can list it beside the steps of the book.
// New fields of a scene (cards, notes, mine, note) must also be known to advmodel.js, or an upload drops them.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, clean, tell, confirmBox } from './core.js';
import { loadTree, spokenOf, pathOf, scenesInOrder, CARD_ICON } from './adventure.js';
import { runOf } from './guided.js';
import { foesFor } from './fightmodel.js';
import { markOf } from './advmodel.js';
import { statText } from './brewmodel.js';
import { loadDeck, loadGoods, forgetCards, openCard } from './cards.js';
import { inScene } from './cardmodel.js';
import { find as findItems, same } from './itemlist.js';

const list = v => Array.isArray(v) ? v : [];
// ---------------------------------------------------------------- saving
export const news = id => { forgetCards(); tell('node', id); dispatchEvent(new CustomEvent('7ds-node', { detail: id })); };

const read = id => q(sb.from('adventure_nodes').select('id,title,kind,parent_id,content').eq('id', id).maybeSingle()).then(n => { if (!n) throw new Error('That part of the adventure no longer exists.'); return { ...n, content: n.content || {} }; });
const write = (id, title, content) => q(sb.from('adventure_nodes').update({ title, content }).eq('id', id).select('id').single());
// change(content, node) alters a copy of what is saved now; it may answer a new title. was: what the editor started
// from, as part(content) said it then: if another window changed it meanwhile, nothing is overwritten.
async function save(id, change, { said = 'Saved.', part, was } = {}) {
  const n = await read(id), content = structuredClone(n.content);
  if (part && markOf('', { x: part(n.content) }) !== was) throw new Error('This part was changed in another window meanwhile. Copy what you typed, close this and open it again.');
  const title = change(content, n) || n.title; await write(id, title, content); news(id);
  const after = markOf(title, content), t = document.createElement('div'); t.className = 'toast ge-undo'; $('.ge-undo')?.remove(); t.setAttribute('role', 'status'); t.innerHTML = `${esc(said)} <button class="small">↶ Undo</button>`; $('#toasts').append(t); setTimeout(() => t.remove(), 12000);
  act($('button', t), async () => { const now = await read(id); if (markOf(now.title, now.content) !== after) throw new Error('It was changed again since, so this can no longer be undone.'); await write(id, n.title, n.content); t.remove(); news(id); toast('Undone.'); });
}
const mark = v => markOf('', { x: v });
const submit = (d, sel, fn) => { $(sel, d).onsubmit = async e => { e.preventDefault(); const b = $('button.primary', e.target); if (b.disabled) return; b.disabled = true; try { await fn(e.target); closeDialog(); } catch (x) { fail(x); } finally { b.disabled = false; } }; };
const foot = (more = '', yes = 'Save') => `<div class="row end">${more}<button type="button" data-shut>Cancel</button><button class="primary">${yes}</button></div>`;
const open = (html, wide = true) => { const d = dialog(html, { wide }); $$('[data-shut]', d).forEach(b => { b.onclick = () => closeDialog(); }); return d; };
const fld = (label, html) => `<label class="fld"><span>${label}</span>${html}</label>`;
const inp = (n, v, more = '') => `<input name="${n}" value="${esc(v ?? '')}" ${more}>`;
const area = (n, v, rows = 3, more = '') => `<textarea name="${n}" rows="${rows}" ${more}>${esc(v ?? '')}</textarea>`;

// ---------------------------------------------------------------- the parts of a scene
// text: one text. rows: a list, one field each: [key, label, kind, more]. need: what a row can't be without.
const NPCS = [['name', 'Name', 'line'], ['tag', 'Who they are, in a few words', 'line'], ['text', 'What you should know about them', 'area', 4], ['stat', 'Statistics (optional)', 'area', 2]];
export const PARTS = {
  summary: { t: 'Summary', i: '📄', text: 4 }, objectives: { t: 'Objectives', i: '🎯', text: 5 }, prep: { t: 'Preparation', i: '🧰', text: 6 }, dialogue: { t: 'Important dialogue', i: '💬', text: 8 },
  rules: { t: 'Rules that come up', i: '📖', text: 6 }, secrets: { t: 'Secrets and background', i: '🔒', text: 8 }, improv: { t: 'If the players do something unexpected', i: '🧭', text: 6 },
  readaloud: { t: 'Read-aloud text', i: '📣', one: 'passage', need: 'text', rows: [['text', 'Passage', 'area', 5]], get: c => spokenOf(c).map(text => ({ text })), set: (c, r) => { c.readaloud = r.map(x => x.text); c.spoken = true; } },
  npcs: { t: 'People here', i: '🧑', one: 'person', need: 'name', rows: NPCS },
  checks: { t: 'Skill checks', i: '🎲', one: 'check', need: 'skill|text', rows: [['dc', 'DC', 'num'], ['skill', 'Skill or save', 'line'], ['text', 'What happens', 'area', 2]] },
  decisions: { t: 'What might the players do?', i: '🔀', one: 'choice', need: 'option', rows: [['option', 'What they do', 'line'], ['outcome', 'What happens', 'area', 3], ['next', 'It leads to', 'scene']] },
  treasure: { t: 'Treasure and rewards', i: '💰', one: 'reward', need: 'item', rows: [['qty', 'How many', 'num'], ['item', 'What it is', 'line'], ['value', 'Worth', 'line'], ['note', 'Where it is, or who has it', 'line']] },
  cards: { t: 'Creatures, Godshards and abilities here', i: '✨', need: 'name', rows: [['name', 'Name', 'fixed'], ['note', 'What about it? Where is it, who holds it?', 'area', 2]] },
  notes: { t: 'Your own sections', i: '📝', one: 'section', need: 'title|text', rows: [['title', 'Heading', 'line'], ['text', 'Text', 'area', 5]] },
  maps: { t: 'Maps and pictures', i: '🗺', need: 'label', rows: [['label', 'Name', 'line'], ['player', 'Safe to show to players', 'check']] },
  'run.off': { t: 'If they go off track', i: '↪', one: 'way off the path', need: 'if', rows: [['if', 'If they…', 'line'], ['do', 'What happens', 'area', 3], ['id', 'It leads to', 'scene']] },
  'run.next': { t: 'Where next?', i: '🧭', one: 'way on', need: 'label', rows: [['label', 'The way on', 'line'], ['when', 'When (optional)', 'line'], ['id', 'It leads to', 'scene']] },
};
const ICONS = { ...CARD_ICON, godshard: '✨', relic: '✨' };
const getPart = (c, k) => k.startsWith('run.') ? list(runOf(c)[k.slice(4)]) : PARTS[k].get ? PARTS[k].get(c) : PARTS[k].text ? c[k] || '' : list(c[k]);
// A scene without steps of its own gets the ones the guided run made for it, so they can be changed.
const ownRun = (c, title) => c.run = c.run?.steps?.length ? c.run : { ...(c.run || {}), ...structuredClone(runOf(c, title)) };
function setPart(c, k, v, title) {
  if (k.startsWith('run.')) ownRun(c, title)[k.slice(4)] = v; else if (PARTS[k].set) PARTS[k].set(c, v); else c[k] = v;
}
const sceneOptions = (v, page) => `<option value="">Nowhere in particular</option>${page != null ? `<option value="page" ${v ? '' : 'selected'}>Page ${esc(page)} of the book</option>` : ''}${scenesInOrder().map(s => `<option value="${s.id}" ${s.id === v ? 'selected' : ''}>${esc([...pathOf(s.id).slice(-2, -1).map(x => x.title), s.title].join(' › '))}</option>`).join('')}`;

// The editor of one part. add: start with an empty row to fill in.
export async function editPart(id, k, { add = false } = {}) {
  const P = PARTS[k], [n] = await Promise.all([read(id), loadTree()]), part = c => getPart(c, k), was = mark(part(n.content));
  const head = `<h2>${P.i} ${P.t}</h2><p class="note">${esc(n.title)}</p>`;
  if (P.text) {
    const d = open(`<form id="gef">${head}<textarea name="v" rows="${P.text + 4}" maxlength="30000" aria-label="${P.t}">${esc(part(n.content))}</textarea><p class="note">Leave it empty to take this part out of the scene.</p>${foot()}</form>`);
    submit(d, '#gef', f => save(id, c => setPart(c, k, f.elements.v.value.trim()), { part, was })); return;
  }
  let rows = part(n.content).map(x => ({ x, v: { ...x } })); if (add) rows.push({ x: {}, v: {} });
  const d = open(`<form id="gef">${head}<ol class="ge-rows"></ol>${P.one ? `<button type="button" id="gemore">➕ Add another ${P.one}</button>` : ''}${foot()}</form>`), ol = $('.ge-rows', d);
  const field = (r, [key, label, kind, more], i) => {
    const v = r.v[key], nm = `${key}:${i}`;
    if (kind === 'fixed') return `<b class="ge-name">${ICONS[r.v.group] || ''} ${esc(v)}</b>`;
    if (kind === 'check') return `<label class="check"><input type="checkbox" name="${nm}" ${v ? 'checked' : ''}> ${label}</label>`;
    return `<label class="fld ge-${kind}"><span>${label}</span>${kind === 'area' ? area(nm, v, more, 'maxlength="20000"') : kind === 'num' ? inp(nm, v, 'type="number" min="0" max="999999"') : kind === 'scene' ? `<select name="${nm}">${sceneOptions(v, r.x.page)}</select>` : inp(nm, v, 'maxlength="400"')}</label>`;
  };
  const take = () => rows.forEach((r, i) => P.rows.forEach(([key, , kind]) => { const e = $(`[name="${key}:${i}"]`, d); if (e) r.v[key] = kind === 'check' ? e.checked : e.value; }));
  const draw = () => { ol.innerHTML = rows.map((r, i) => `<li><div class="ge-f">${P.rows.map(f => field(r, f, i)).join('')}</div><div class="ge-b"><button type="button" class="small" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button type="button" class="small" data-down="${i}" aria-label="Move down" ${i < rows.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="small" data-out="${i}" aria-label="Take this out">🗑</button></div></li>`).join('') || '<li class="muted">Nothing here yet.</li>'; };
  const last = () => { const e = $('li:last-child input,li:last-child textarea', ol); e?.focus(); e?.scrollIntoView({ block: 'center' }); };
  ol.onclick = e => {
    const b = e.target.closest('[data-up],[data-down],[data-out]'); if (!b) return; take(); const { up, down, out } = b.dataset;
    if (out) rows.splice(+out, 1); else { const i = +(up ?? down), j = up ? i - 1 : i + 1; [rows[i], rows[j]] = [rows[j], rows[i]]; } draw();
  };
  if (P.one) $('#gemore', d).onclick = () => { take(); rows.push({ x: {}, v: {} }); draw(); last(); };
  draw(); if (add) last();
  submit(d, '#gef', () => {
    take(); const out = [];
    for (const { x, v } of rows) {
      const r = { ...x };
      for (const [key, , kind] of P.rows) {
        if (kind === 'fixed') continue; let y = typeof v[key] === 'string' ? v[key].trim() : v[key];
        if (kind === 'num') y = y === '' || y == null ? null : Math.max(0, Math.round(+y) || 0);
        if (kind === 'scene') { if (y !== 'page') { if (y !== (x[key] || '') || !y) delete r.page; } else y = ''; }
        if (y === '' || y == null || (y === false && !(key in x))) { if (kind === 'num' && key in x) r[key] = null; else delete r[key]; } else r[key] = y;
      }
      if (k === 'treasure') r.qty = Math.max(1, r.qty || 1);
      if (!P.need.split('|').some(key => r[key])) continue; // (a row left empty)
      if (!Object.keys(x).length && !k.startsWith('run.')) r.mine = true; out.push(r);
    }
    return save(id, c => setPart(c, k, out, n.title), { part, was });
  });
}

// The text of the book, as it stands on the page.
export async function editBook(id) {
  const n = await read(id), part = c => c.html || c.body || '', was = mark(part(n.content)), html = !!n.content.html;
  const d = open(`<form id="gef"><h2>📖 Full text from the book</h2><p class="note">${esc(n.title)}. This changes only the copy in your campaign, not the book.</p>${html ? `<div class="book ge-book" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Text from the book">${clean(n.content.html)}</div>` : area('v', n.content.body, 16)}${foot()}</form>`), box = $('.ge-book', d);
  if (box) {
    box.onfocus = () => { try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* the browser's own way */ } };
    box.onpaste = e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); };
    box.onclick = e => { if (e.target.closest('a')) e.preventDefault(); };
  }
  submit(d, '#gef', f => save(id, c => { if (html) c.html = clean(box.innerHTML); else c.body = f.elements.v.value.trim(); }, { part, was }));
}

// ---------------------------------------------------------------- the menu of ➕
const MENU = [['item', '💎', 'Item'], ['npc', '🧑', 'Person'], ['creature', '🐙', 'Creature'], ['godshard', '✨', 'Godshard'], ['unbound', '🥋', 'Unbound ability'], ['fight', '⚔️', 'Fight'], ['handout', '🖼', 'Handout or map'], ['notes', '📝', 'Section of your own'], ['step', '🧭', 'Page in the guided run']];
export async function addMenu(id, { step } = {}) {
  const n = await read(id), seas = (S.camp.settings?.game || '7ds') === '7ds', c = n.content;
  const more = ['readaloud', 'checks', 'decisions', 'objectives', 'prep', 'dialogue', 'rules', 'secrets', 'improv'];
  const d = open(`<h2>Add to “${esc(n.title)}”</h2><div class="ge-menu">${MENU.filter(([k]) => (seas || !['godshard', 'unbound'].includes(k)) && (k !== 'step' || n.kind === 'scene')).map(([k, i, t]) => `<button type="button" data-k="${k}"><span aria-hidden="true">${i}</span>${t}</button>`).join('')}</div>
    <h3>Words for the scene</h3><div class="ge-menu ge-less">${more.map(k => `<button type="button" data-k="${k}"><span aria-hidden="true">${PARTS[k].i}</span>${PARTS[k].t}${PARTS[k].text && c[k] ? ' <small>(change it)</small>' : ''}</button>`).join('')}</div>
    <p class="note">Only you see what you add, until you hand it out or show it.</p><div class="row end"><button type="button" data-shut>Cancel</button></div>`);
  $$('[data-k]', d).forEach(b => act(b, () => addTo(id, b.dataset.k, { step })));
}
export function addTo(id, k, { step } = {}) {
  if (k === 'fight') return editFight(id, null); if (k === 'handout') return addHandout(id); if (k === 'step') return editStep(id, null, { after: step });
  return ['item', 'npc', 'creature', 'godshard', 'unbound'].includes(k) ? addCards(id, k) : editPart(id, k, { add: !PARTS[k].text });
}

// ---------------------------------------------------------------- finding a card
const KIND = { item: 'item', npc: 'NPC', creature: 'creature', godshard: 'Godshard or technique', unbound: 'ability' };
// A search box over the campaign's cards of some groups. pick(card) hears what was chosen; a card without data
// is a name that was typed.
async function finder(el, groups, pick, { own = true } = {}) {
  const items = groups.includes('item'); let cards, goods; el.innerHTML = '<div class="loading">Getting the cards…</div>';
  if (items) { goods = await loadGoods(); cards = goods.cards; } else cards = (await loadDeck()).cards.filter(c => groups.includes(c.group)).sort((a, b) => !!b.own - !!a.own || a.name.localeCompare(b.name));
  if (!el.isConnected) return null;
  const byItem = items && new Map(goods.list.map((it, i) => [it, cards[i]])), low = items ? null : cards.map(c => `${c.name} ${c.line || ''}`.toLowerCase());
  el.innerHTML = `<input type="search" class="ge-q" placeholder="Find by name or kind, or type a new name" aria-label="Find by name or kind" maxlength="120"><ul class="ge-found" aria-label="What was found"></ul>`;
  const box = $('.ge-q', el), ul = $('.ge-found', el); let got = [], most = 30;
  const draw = () => {
    const t = box.value.trim(), ws = t.toLowerCase().split(/\s+/).filter(Boolean); got = items ? findItems(goods.list, t).map(it => byItem.get(it)) : cards.filter((c, i) => ws.every(w => low[i].includes(w)));
    ul.innerHTML = got.slice(0, most).map((c, i) => `<li><button type="button" data-i="${i}">${ICONS[c.group] || ''} <b>${esc(c.name)}</b> <span class="note">${esc([c.line, c.from].filter(Boolean).join(' · '))}</span></button></li>`).join('')
      + (got.length > most ? `<li><button type="button" data-more>Show more (${(got.length - most).toLocaleString()} left)</button></li>` : '') + (own && t && !cards.some(c => same(c.name) === same(t)) ? `<li><button type="button" data-own>➕ Add “${esc(t)}” as you typed it</button></li>` : '') || '<li class="note">None yet.</li>';
  };
  box.oninput = () => { most = 30; draw(); }; box.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (box.value.trim()) $('button', ul)?.click(); } };
  ul.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('more' in b.dataset) { most += 90; draw(); return; } pick('own' in b.dataset ? { group: groups[0], name: box.value.trim(), typed: true } : got[+b.dataset.i]); box.value = ''; most = 30; draw(); box.focus(); };
  draw(); return { box };
}

// What the DM should know about a person who comes from a card: everything the campaign or the books say.
const about = c => c.data?.secret || c.data?.tale || '';
async function addCards(id, k, chosen = []) {
  const n = await read(id), groups = k === 'godshard' ? ['relic', 'godshard'] : [k];
  const d = open(`<form id="gef"><h2>${ICONS[k]} Add ${k === 'item' ? 'items' : k === 'npc' ? 'people' : k === 'creature' ? 'creatures' : k === 'godshard' ? 'a Godshard' : 'abilities'}</h2><p class="note">To “${esc(n.title)}”. ${k === 'creature' ? 'To have creatures ready to fight, add a fight instead.' : 'Choose as many as you like.'}</p>
    <ol class="ge-rows" id="gegot"></ol><div id="gefind"></div><p><button type="button" id="genew">🧪 Make a new ${k === 'godshard' ? 'Godshard ability' : k === 'unbound' ? 'Unbound ability' : KIND[k]}</button></p>${foot('', 'Add to the scene')}</form>`), ol = $('#gegot', d);
  const F = k === 'item' ? [['qty', 'How many', 'num'], ['value', 'Worth', 'line'], ['note', 'Where it is, or who has it', 'line']] : k === 'npc' ? NPCS.slice(1, 3) : [['note', 'What about it? Where is it, who holds it?', 'area']];
  const take = () => chosen.forEach((r, i) => F.forEach(([key]) => { const e = $(`[name="${key}:${i}"]`, ol); if (e) r[key] = e.value; }));
  const draw = () => { ol.hidden = !chosen.length; ol.innerHTML = chosen.map((r, i) => `<li><div class="ge-f"><b class="ge-name">${ICONS[r.group] || ''} ${esc(r.name)}</b>${F.map(([key, l, kind]) => `<label class="fld ge-${kind}"><span>${l}</span>${kind === 'area' ? area(`${key}:${i}`, r[key], 3) : kind === 'num' ? inp(`${key}:${i}`, r[key], 'type="number" min="1" max="999999"') : inp(`${key}:${i}`, r[key], 'maxlength="400"')}</label>`).join('')}</div><div class="ge-b"><button type="button" class="small" data-out="${i}" aria-label="Take ${esc(r.name)} out">🗑</button></div></li>`).join(''); };
  const pick = c => {
    take(); chosen.push({ group: c.group, name: c.name, ...(c.id ? { id: c.id } : {}), ...(k === 'item' ? { qty: 1, value: c.data?.value || '' } : k === 'npc' ? { tag: c.line && c.line !== 'Person' ? c.line : '', text: about(c) } : {}) }); draw();
  };
  ol.onclick = e => { const b = e.target.closest('[data-out]'); if (b) { take(); chosen.splice(+b.dataset.out, 1); draw(); } };
  draw();
  act($('#genew', d), async () => {
    take(); const typed = $('.ge-q', d)?.value.trim() || '', r = await (await import('./homebrew.js')).newPiece(k, typed); forgetCards();
    if (r) chosen.push({ group: k, name: r.name, id: r.id, ...(k === 'item' ? { qty: 1, value: r.data.value || '' } : k === 'npc' ? { tag: r.data.type || '', text: r.data.secret || r.data.tale || '' } : {}) }); await addCards(id, k, chosen);
  });
  submit(d, '#gef', async () => {
    take(); const left = $('.ge-q', d)?.value.trim(); if (left) throw new Error(`“${left}” is still in the search box. Pick it from the list, or clear the box.`);
    if (!chosen.length) throw new Error('Choose something from the list first.');
    await save(id, c => {
      for (const { group, name, id: ref, ...r } of chosen) {
        const v = Object.fromEntries(Object.entries(r).map(([a, b]) => [a, typeof b === 'string' ? b.trim() : b]).filter(([, b]) => b !== '' && b != null));
        if (k === 'item') (c.treasure = list(c.treasure)).push({ ...v, qty: Math.max(1, Math.round(+v.qty) || 1), item: name, mine: true });
        else if (k === 'npc') (c.npcs = list(c.npcs)).push({ ...v, name, mine: true });
        else (c.cards = list(c.cards)).push({ group, name, ...(ref ? { id: ref } : {}), ...v, mine: true });
      }
    }, { said: `Added to “${n.title}”: ${chosen.map(r => r.name).join(', ')}.` });
  });
  try { const f = await finder($('#gefind', d), groups, pick); if (!chosen.length) f?.box.focus(); } catch (x) { fail(x); }
}
// The card of something that stands in a scene.
export async function showCard(x) {
  const { cards } = await loadDeck(), c = inScene(cards, x);
  if (c) return openCard(c); toast(`${esc(x.name)} has no card yet. Make one in Homebrew with the same name.`);
}

// ---------------------------------------------------------------- handouts
async function addHandout(id) {
  const [n, all] = await Promise.all([read(id), q(sb.from('handouts').select('id,title,kind,file_path').eq('campaign_id', S.camp.id).order('title'))]);
  const add = h => save(id, c => { (c.maps = list(c.maps)).push({ label: h.title, player: true, handout: true, mine: true, hid: h.id, ...(h.file_path ? { file_path: h.file_path } : {}) }); }, { said: `${h.title} is in “${n.title}”.` });
  const d = open(`<h2>🖼 Add a handout or map</h2><p class="note">To “${esc(n.title)}”.</p><input type="search" class="ge-q" placeholder="Find one of your handouts" aria-label="Find one of your handouts"><ul class="ge-found"></ul><div class="row end"><button type="button" id="genew">⬆ New handout or picture</button><span class="spacer"></span><button type="button" data-shut>Cancel</button></div>`), box = $('.ge-q', d), ul = $('.ge-found', d);
  let got = []; const draw = () => { const ws = box.value.toLowerCase().split(/\s+/).filter(Boolean); got = all.filter(h => ws.every(w => h.title.toLowerCase().includes(w))); ul.innerHTML = got.slice(0, 60).map((h, i) => `<li><button type="button" data-i="${i}">${{ text: '📜', map: '🗺' }[h.kind] || '🖼'} <b>${esc(h.title)}</b></button></li>`).join('') + (got.length > 60 ? `<li class="note">${got.length - 60} more. Type part of the name.</li>` : '') || `<li class="note">${all.length ? 'No handout has those words.' : 'No handouts yet.'}</li>`; };
  box.oninput = draw; draw(); let busy = false;
  ul.onclick = async e => { const b = e.target.closest('[data-i]'); if (!b || busy) return; busy = true; try { await add(got[+b.dataset.i]); closeDialog(); } catch (x) { fail(x); } busy = false; };
  act($('#genew', d), async () => (await import('./records.js')).handoutDialog(null, h => add(h).catch(fail), { title: box.value.trim() }));
}

// ---------------------------------------------------------------- fights
// The numbers shown are the ones for the party at the table. A number that is changed counts for every party size.
const FOE = [['count', 'How many', 'num'], ['name', 'Name', 'line'], ['ac', 'AC', 'num'], ['hp', 'HP', 'num'], ['init', 'Initiative', 'num'], ['cr', 'CR', 'line']];
const nowFoe = f => foesFor({ foes: [f] })[0] || { ...f, count: 0 };
const asFoe = c => { const d = c.data || {}, o = { name: c.name, count: 1, kind: c.group === 'npc' ? 'npc' : 'monster', ac: +d.ac || null, hp: +d.hp || null, cr: d.cr || null, init: +d.init || null, text: d.text || statText(d), abilities: list(d.abilities), secret: d.secret, public_name: d.public_name }; return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length))); };
export async function editFight(id, name) {
  const n = await read(id), part = c => list(c.encounters), was = mark(part(n.content)), at = name == null ? -1 : part(n.content).findIndex(e => e.name === name), e = part(n.content)[at] || { name: '', foes: [] };
  if (name != null && at < 0) throw new Error('That fight is no longer in this scene.');
  const foes = list(e.foes).map(f => ({ f, now: nowFoe(f), v: { ...nowFoe(f) } })), rw = e.rewards || {};
  const d = open(`<form id="gef"><h2>⚔️ ${at < 0 ? 'New fight' : 'Edit the fight'}</h2><p class="note">${esc(n.title)}</p>${fld('Name', inp('name', e.name, 'maxlength="150" required placeholder="Ambush at the pier"'))}
    <h3>Who they fight</h3><ol class="ge-rows"></ol><details class="x" ${foes.length ? '' : 'open'}><summary>➕ Add a creature or person</summary><div id="gefind"></div></details>
    ${fld('How it goes, and other ways through', area('text', e.text, 4))}
    <details class="x" ${rw.xp || rw.crown || rw.items ? 'open' : ''}><summary>🎁 Rewards</summary><div><div class="grid2">${fld('Experience each', inp('xp', rw.xp, 'type="number" min="0"'))}${fld('Crowns each', inp('crown', rw.crown, 'type="number" min="0"'))}</div>${fld('Items, one per line', area('items', rw.items, 2))}</div></details>
    ${foot(at < 0 ? '' : '<button type="button" class="danger" id="gedel">Delete this fight</button><span class="spacer"></span>')}</form>`), ol = $('.ge-rows', d);
  const take = () => foes.forEach((r, i) => [...FOE, ['text']].forEach(([k]) => { const x = $(`[name="${k}:${i}"]`, ol); if (x) r.v[k] = x.value; }));
  const draw = () => { ol.innerHTML = foes.map((r, i) => `<li><div class="ge-f ge-foe">${FOE.map(([k, l, kind]) => `<label class="fld ge-${kind}"><span>${l}</span>${inp(`${k}:${i}`, r.v[k], kind === 'num' ? 'type="number" min="-20" max="9999"' : 'maxlength="110"')}</label>`).join('')}<details><summary class="note">What it can do</summary>${area(`text:${i}`, r.v.text, 6, `aria-label="What ${esc(r.v.name)} can do"`)}</details></div><div class="ge-b"><button type="button" class="small" data-out="${i}" aria-label="Take ${esc(r.v.name)} out">🗑</button></div></li>`).join('') || '<li class="muted">Nobody yet. Choose from the list below.</li>'; };
  ol.onclick = x => { const b = x.target.closest('[data-out]'); if (b) { take(); foes.splice(+b.dataset.out, 1); draw(); } };
  draw(); finder($('#gefind', d), ['creature', 'npc'], c => { take(); const f = asFoe(c); foes.push({ f, now: f, v: { ...f } }); draw(); }).catch(fail);
  // Steps of the guided run call a fight by its name.
  const rename = (c, to) => { for (const s of c.run?.steps || []) if (name != null && s.fight === name) { if (to) s.fight = to; else delete s.fight; } };
  if (at >= 0) act($('#gedel', d), async () => { if (!await confirmBox(`Take “${esc(name)}” out of this scene?`, 'Delete', true)) return; await save(id, c => { c.encounters.splice(at, 1); rename(c, ''); }, { said: 'The fight is gone.', part, was }); });
  submit(d, '#gef', fm => {
    take(); const E = fm.elements, to = E.name.value.trim(); if (!to) throw new Error('Give the fight a name.');
    if (part(n.content).some((x, i) => i !== at && x.name === to)) throw new Error('Another fight in this scene has that name.');
    const out = foes.filter(r => String(r.v.name || '').trim()).map(({ f, now, v }) => {
      const r = { ...f, ...(f.size ? { size: structuredClone(f.size) } : {}) };
      for (const [k, , kind] of [...FOE, ['text', '', 'line']]) {
        let y = String(v[k] ?? '').trim(); if (kind === 'num') y = y === '' ? null : Math.round(+y) || 0; if (String(y ?? '') === String(now[k] ?? '').trim()) continue;
        if (k === 'count') y = Math.max(0, Math.min(40, y ?? 1)); if (y == null || y === '') delete r[k]; else r[k] = y;
        for (const s of Object.values(r.size || {})) delete s[k];
      }
      if (r.size) { for (const s of Object.keys(r.size)) if (!Object.keys(r.size[s]).length) delete r.size[s]; if (!Object.keys(r.size).length) delete r.size; }
      return r;
    });
    const rewards = { ...rw }; for (const k of ['xp', 'crown']) if (+E[k].value) rewards[k] = Math.max(0, Math.floor(+E[k].value)); else delete rewards[k]; if (E.items.value.trim()) rewards.items = E.items.value.trim(); else delete rewards.items;
    const next = { ...e, name: to, text: E.text.value.trim(), foes: out, ...(at < 0 ? { mine: true } : {}) }; if (Object.keys(rewards).length) next.rewards = rewards; else delete next.rewards;
    return save(id, c => { c.encounters = list(c.encounters); if (at < 0) c.encounters.push(next); else c.encounters[at] = next; rename(c, to); }, { part, was });
  });
}

// ---------------------------------------------------------------- the pages of the guided run
// k: which page, or null for a new one that comes after page `after` (at the end without it).
export async function editStep(id, k, { after } = {}) {
  const [n, hands, boards] = await Promise.all([read(id), q(sb.from('handouts').select('title').eq('campaign_id', S.camp.id).order('title')), q(sb.from('vtt_boards').select('id,name,map_path,grid,crop,fog').eq('campaign_id', S.camp.id).order('sort'))]);
  const part = c => runOf(c, n.title).steps, was = mark(part(n.content)), steps = part(n.content), fresh = k == null; if (!fresh && !steps[k]) throw new Error('That page is no longer in this scene.');
  const s = fresh ? {} : steps[k], spot = fresh ? Math.min(steps.length, (after ?? steps.length - 1) + 1) : k, others = steps.filter((_, i) => i !== k), ch = s.challenge || {}, has = spokenOf(n.content).length, here = s.board && boards.find(b => b.id === s.board.id), shows = new Set(list(s.show));
  const d = open(`<form id="gef"><h2>🧭 ${fresh ? 'New page' : 'Edit this page'}</h2><p class="note">Of the guided run, in “${esc(n.title)}”.</p>
    ${fld('Title', inp('title', s.title, 'maxlength="200" required'))}${fld('What to do', area('do', s.do, 7, 'maxlength="20000"'))}
    ${fld('To read aloud', `<select name="how"><option value="">Nothing</option>${has || s.read === true ? `<option value="scene" ${s.read === true ? 'selected' : ''}>The scene’s own read-aloud text</option>` : ''}<option value="own" ${typeof s.read === 'string' && s.read ? 'selected' : ''}>Words for this page</option></select>`)}${area('read', typeof s.read === 'string' ? s.read : '', 4, 'maxlength="20000" aria-label="Words to read aloud on this page"')}
    <div class="grid2">${fld('Its place', `<select name="spot">${others.map((x, i) => `<option value="${i}" ${i === spot ? 'selected' : ''}>${i + 1}. Before “${esc(x.title)}”</option>`).join('')}<option value="${others.length}" ${spot >= others.length ? 'selected' : ''}>${others.length + 1}. ${others.length ? 'At the end' : 'The only page'}</option></select>`)}
    ${fld('A fight to start here', `<select name="fight"><option value="">None</option>${list(n.content.encounters).map(e => `<option ${e.name === s.fight ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>`)}
    ${fld('A board to put on the table', `<select name="board"><option value="">None</option>${s.board && !here ? `<option value="keep" selected>${esc(s.board.name || 'Its map')}</option>` : ''}${boards.map(b => `<option value="${b.id}" ${b.id === here?.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`)}
    ${fld('Add a handout to show', `<select id="gehand"><option value="">Choose…</option>${[...new Set(hands.map(h => h.title))].map(t => `<option>${esc(t)}</option>`).join('')}</select>`)}</div><div class="row" id="geshow"></div>
    <details class="x" ${s.challenge ? 'open' : ''}><summary>🎲 Count successes and failures</summary><div><div class="grid2">${fld('What is being tried', inp('cname', ch.name, 'maxlength="200" placeholder="Win the crowd"'))}${fld('DC', inp('cdc', ch.dc, 'maxlength="40"'))}${fld('Successes needed', inp('cneed', ch.need ?? 3, 'type="number" min="1" max="20"'))}${fld('Failures allowed (empty = no limit)', inp('cfail', ch.fail, 'type="number" min="0" max="20"'))}</div>${fld('Note', inp('cnote', ch.note, 'maxlength="2000"'))}<p class="note">Leave “What is being tried” empty for no counter.</p></div></details>
    ${foot(fresh || steps.length < 2 ? '' : '<button type="button" class="danger" id="gedel">Delete this page</button><span class="spacer"></span>')}</form>`), form = $('#gef', d), E = form.elements;
  const how = () => { E.read.hidden = E.how.value !== 'own'; }; E.how.onchange = how; how();
  const drawShows = () => { $('#geshow', d).innerHTML = [...shows].map(t => `<button type="button" class="chip" data-t="${esc(t)}" title="Take it out">🖼 ${esc(t)} ✕</button>`).join(''); }; drawShows();
  $('#gehand', d).onchange = e => { if (e.target.value) shows.add(e.target.value); e.target.value = ''; drawShows(); }; $('#geshow', d).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { shows.delete(b.dataset.t); drawShows(); } };
  const steer = (c, list) => { ownRun(c, n.title).steps = list; };
  if ($('#gedel', d)) act($('#gedel', d), async () => { if (!await confirmBox(`Delete the page “${esc(s.title)}”?`, 'Delete', true)) return; await save(id, c => steer(c, others), { said: 'The page is gone.', part, was }); });
  let went = null;
  submit(d, '#gef', async () => {
    const r = { ...s, title: E.title.value.trim() }, put = (key, v) => { if (v == null || v === '' || (Array.isArray(v) && !v.length)) delete r[key]; else r[key] = v; }; if (!r.title) throw new Error('Give the page a title.');
    put('do', E.do.value.trim()); put('read', E.how.value === 'scene' ? true : E.how.value === 'own' ? E.read.value.trim() : null); put('fight', E.fight.value); put('show', [...shows]);
    const b = boards.find(x => x.id === E.board.value); if (E.board.value !== 'keep' && b?.id !== here?.id) put('board', b && { id: b.id, name: b.name, ...(b.map_path ? { path: b.map_path } : {}), ...(b.grid ? { grid: b.grid } : {}), ...(b.crop ? { crop: b.crop } : {}), ...(b.fog ? { fog: true } : {}) });
    const cname = E.cname.value.trim(); put('challenge', cname ? { ...ch, name: cname, need: Math.max(1, Math.min(20, +E.cneed.value || 3)), fail: Math.max(0, Math.min(20, +E.cfail.value || 0)) || null, dc: E.cdc.value.trim(), note: E.cnote.value.trim() } : null);
    const next = [...others]; went = +E.spot.value; next.splice(went, 0, r); await save(id, c => steer(c, next), { part, was });
    dispatchEvent(new CustomEvent('7ds-step', { detail: { node: id, step: went } }));
  });
}
// The heading of a scene in the guided run.
export async function editHead(id) {
  const n = await read(id), r = n.content.run || {}, part = c => [c.run?.goal, c.run?.time, c.run?.back], was = mark(part(n.content));
  const d = open(`<form id="gef"><h2>✎ Edit the heading</h2>${fld('Title', inp('title', n.title, 'maxlength="200" required'))}${fld('🎯 What this scene is for', area('goal', r.goal, 2, 'maxlength="4000"'))}${fld('About how long it takes', inp('time', r.time, 'maxlength="80" placeholder="20 minutes"'))}${fld('To bring them back when they wander off', area('back', r.back, 3, 'maxlength="4000"'))}${foot()}</form>`);
  submit(d, '#gef', f => save(id, c => {
    const E = f.elements, v = Object.fromEntries(['goal', 'time', 'back'].map(k => [k, E[k].value.trim()]));
    if (v.goal || v.time || v.back || c.run) { const run = ownRun(c, n.title); for (const k in v) if (v[k]) run[k] = v[k]; else delete run[k]; }
    return E.title.value.trim();
  }, { part, was }));
}

// One of the buttons was pressed (see wireEdits in adventure.js). step: the page of the guided run it stands on.
export function press(b, n, { step } = {}) {
  const x = b.dataset;
  return 'part' in x ? editPart(n.id, x.part) : 'plus' in x ? addTo(n.id, x.plus, { step }) : 'addmenu' in x ? addMenu(n.id, { step }) : 'editfight' in x ? editFight(n.id, x.editfight)
    : 'editstep' in x ? editStep(n.id, +x.editstep) : 'edithead' in x ? editHead(n.id) : 'editbook' in x ? editBook(n.id) : 'card' in x ? showCard(list(n.content?.cards)[+x.card]) : moveDialog(n.id);
}

// ---------------------------------------------------------------- the order of the guide
// Puts a part under a parent at a place among its other parts.
export async function place(id, parent, at) {
  const { nodes } = await loadTree(), me = nodes.find(x => x.id === id), row = nodes.filter(x => x.parent_id === parent && x.id !== id).sort((a, b) => a.sort - b.sort); row.splice(at, 0, me);
  for (const [i, x] of row.entries()) if (x.sort !== i || x === me) await q(sb.from('adventure_nodes').update({ sort: i, ...(x === me ? { parent_id: parent } : {}) }).eq('id', x.id));
  news(id);
}
const ABOVE = { chapter: 'adventure', location: 'chapter', scene: 'location' };
async function moveDialog(id) {
  const { nodes } = await loadTree(), me = nodes.find(x => x.id === id), ups = nodes.filter(x => x.id === me.parent_id || x.kind === ABOVE[me.kind]);
  const d = open(`<form id="gef"><h2>⇅ Move “${esc(me.title)}”</h2>${ups.length ? fld('It belongs to', `<select name="up">${ups.map(x => `<option value="${x.id}" ${x.id === me.parent_id ? 'selected' : ''}>${esc(pathOf(x.id).map(y => y.title).join(' › '))}</option>`).join('')}</select>`) : ''}${fld('Its place', '<select name="at"></select>')}<p class="note">Everything inside it moves along. The guided run follows the new order.</p>${foot('', 'Move it')}</form>`, false), E = $('#gef', d).elements;
  const up = () => E.up?.value || null, fill = () => { const row = nodes.filter(x => x.parent_id === up() && x.id !== id).sort((a, b) => a.sort - b.sort), at = up() === me.parent_id ? row.filter(x => x.sort < me.sort).length : row.length; E.at.innerHTML = `${row.map((x, i) => `<option value="${i}" ${i === at ? 'selected' : ''}>Before “${esc(x.title)}”</option>`).join('')}<option value="${row.length}" ${at >= row.length ? 'selected' : ''}>At the end</option>`; };
  if (E.up) E.up.onchange = fill; fill(); submit(d, '#gef', async () => { await place(id, up(), +E.at.value); toast('Moved.'); });
}
