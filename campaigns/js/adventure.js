// Interactive Adventure Guide: Adventure > Chapter > Location > Scene, with progress, decisions and actions.
import { sb, S, $, $$, esc, q, toast, fail, act, on, dialog, closeDialog, route, fmt, confirmBox, ago, fileUrl, uploadFile, clean, tell } from './core.js';
import { chips, entriesFor, namedIn } from './ways.js';
import { boardsButton, wireBoards } from './questboards.js';
import { enhanceBook } from './library.js';
import { readHref, popOut } from './popout.js';
import { createEncounter } from './combat.js';
import { foesFor } from './fightmodel.js';
import { stepsText, stepsFrom } from './guided.js';
import { rewardDialog, loadSheets } from './party.js';
import { handoutDialog, codexDialog, loadBookCodex, loadBookHandouts } from './records.js';

const KIDS = { adventure: 'chapter', chapter: 'location', location: 'scene', scene: null };
const ICON = { open: '○', in_progress: '◐', completed: '●', skipped: '⤼' };
const LABEL = { adventure: 'Adventure', chapter: 'Chapter', location: 'Location', scene: 'Scene' };

let cache = null;
export async function loadTree() {
  const [nodes, prog] = await Promise.all([
    q(sb.from('adventure_nodes').select('id,parent_id,kind,title,sort').eq('campaign_id', S.camp.id).order('sort')),
    q(sb.from('scene_progress').select('*').eq('campaign_id', S.camp.id))
  ]);
  cache = { nodes, prog: new Map(prog.map(p => [p.node_id, p])) };
  return cache;
}
const kids = id => cache.nodes.filter(n => n.parent_id === id).sort((a, b) => a.sort - b.sort);
export const pathOf = id => { const out = []; let n = cache.nodes.find(x => x.id === id); while (n) { out.unshift(n); n = cache.nodes.find(x => x.id === n.parent_id); } return out; };
// The quest a scene is part of: what stands right above it in the guide, unless that is the whole adventure.
export const questOf = id => { const up = pathOf(id).at(-2); return up && up.kind !== 'adventure' ? up.title : ''; };
export const scenesInOrder = () => { const out = []; const walk = p => kids(p).forEach(n => { if (n.kind === 'scene') out.push(n); walk(n.id); }); walk(null); return out; };
export const statusOf = id => cache.prog.get(id)?.status;
function rollup(id) {
  const n = cache.nodes.find(x => x.id === id);
  if (n.kind === 'scene') return cache.prog.get(id)?.status || 'open';
  const sc = []; const walk = p => kids(p).forEach(k => { if (k.kind === 'scene') sc.push(cache.prog.get(k.id)?.status || 'open'); else walk(k.id); }); walk(id);
  if (!sc.length) return 'open';
  if (sc.every(s => s === 'completed' || s === 'skipped')) return 'completed';
  return sc.some(s => s !== 'open') ? 'in_progress' : 'open';
}

function treeHtml(cur) {
  const open = new Set(pathOf(cur).map(n => n.id));
  const li = n => {
    const ch = kids(n.id); const st = rollup(n.id); const bm = cache.prog.get(n.id)?.bookmarked;
    const a = `<a href="${route('adventure', n.id)}" class="k-${n.kind} ${n.id === cur ? 'on' : ''}" ${n.id === cur ? 'aria-current="page"' : ''}><span class="st" title="${st.replace('_', ' ')}">${ICON[st]}</span>${esc(n.title)}${bm ? ' 🔖' : ''}</a>`;
    return ch.length ? `<li><details ${open.has(n.id) || n.kind === 'adventure' ? 'open' : ''}><summary>${a}</summary><ul>${ch.map(li).join('')}</ul></details></li>` : `<li>${a}</li>`;
  };
  return `<ul>${kids(null).map(li).join('')}</ul>`;
}

export async function guidePage(m, id) {
  const read = id => q(sb.from('adventure_nodes').select('*').eq('id', id).maybeSingle());
  const guess = id || S.camp.current_node, early = guess && read(guess), named = q(sb.from('codex').select('id,kind,name').eq('campaign_id', S.camp.id).order('sort'));
  early?.catch?.(() => {}); named.catch(() => {}); // (asked for together with the tree; a failure shows where it is used)
  await loadTree();
  if (!cache.nodes.length) return emptyGuide(m);
  if (!id) { id = S.camp.current_node && cache.nodes.some(n => n.id === S.camp.current_node) ? S.camp.current_node : scenesInOrder()[0]?.id || cache.nodes[0].id; history.replaceState(history.state, '', route('adventure', id)); }
  const node = await (id === guess ? early : read(id));
  if (!node) { m.innerHTML = '<div class="empty">That part of the adventure no longer exists.</div>'; return; }
  const entries = await named;
  const quest = node.kind === 'scene' ? pathOf(id).at(-2) || node : node.kind === 'adventure' ? null : node; // whose boards the button lists
  const bookmarks = cache.nodes.filter(n => cache.prog.get(n.id)?.bookmarked);
  m.innerHTML = `<div class="pagehead"><div><h1>Adventure guide</h1><p>${pathOf(id).slice(0, -1).map(n => `<a href="${route('adventure', n.id)}">${esc(n.title)}</a>`).join(' › ') || 'Choose a scene'}</p></div>
   <div class="row">${scenesInOrder().length ? `<a class="btn primary" href="${route('guided')}">🧭 Guided run</a>` : ''}${S.camp.current_node && S.camp.current_node !== id ? `<a class="btn" href="${route('adventure', S.camp.current_node)}">⏯ Resume where you left off</a>` : ''}<button id="addroot">➕ Add adventure</button><button id="importb">📥 Load a published adventure</button><a class="btn" href="${route('adventure', 'upload')}">📦 Upload an adventure</a><a class="btn" href="${route('adventure', 'save', pathOf(id)[0]?.id)}">⬇ Save as a file</a></div></div>
   <div class="guide"><nav class="tree" aria-label="Adventure contents">${bookmarks.length ? `<p class="note" style="margin:4px 8px">Bookmarks</p><ul>${bookmarks.map(b => `<li><a href="${route('adventure', b.id)}">🔖 ${esc(b.title)}</a></li>`).join('')}</ul><hr style="border:0;border-top:1px solid var(--line)">` : ''}${treeHtml(id)}</nav>
   <div>${waysHtml(node, entries)}${quest ? `<p style="margin:0 0 8px">${boardsButton(quest.id, quest.kind !== 'location' ? 'part' : entriesFor(quest.id, cache.nodes, entries).some(e => e.kind === 'quest') ? 'quest' : 'place')}</p>` : ''}<div id="node">${await nodeHtml(node)}</div></div></div>`;
  wireNode(m, node); wireBoards(m);
  act($('#addroot', m), () => nodeDialog(null, 'adventure', () => guidePage(m, id)));
  act($('#importb', m), () => importDialog(m));
  onEdit($('#node', m), () => { const y = scrollY; guidePage(m, id).then(() => scrollTo(0, y), fail); });
  if (node.kind === 'scene' && S.camp.current_node !== id) { S.camp.current_node = id; tell('scene', id); sb.from('campaigns').update({ current_node: id }).eq('id', S.camp.id).then(() => {}); }
}

// The quest and place this part belongs to, and the people and places its text names.
function waysHtml(node, entries) {
  const own = entriesFor(node.id, cache.nodes, entries), text = JSON.stringify(node.content || {}).replace(/<[^>]+>/g, ' ');
  return chips([...own, ...namedIn(text, entries).filter(e => !own.includes(e))], 'In this ' + LABEL[node.kind].toLowerCase());
}

function emptyGuide(m) {
  m.innerHTML = `<div class="pagehead"><div><h1>Adventure guide</h1><p>Run an adventure scene by scene: read-aloud text, checks, encounters, decisions and treasure, with your progress saved as you go.</p></div></div>
   <div class="cards"><section class="card"><h2>📥 Load a published adventure</h2><p>Bring in <b>The Dawning Sea</b> (or <b>The Last Lantern</b>) from the official Adventure Book, already split into chapters, locations and scenes.</p><button class="primary" id="importb">Choose an adventure</button></section>
   <section class="card"><h2>📦 Upload an adventure</h2><p>Bring in a whole adventure at once, from a file another GM gave you or from your own Word document, PDF, pictures and maps.</p><a class="btn primary" href="${route('adventure', 'upload')}">Upload an adventure</a></section>
   <section class="card"><h2>✒️ Write your own</h2><p>Build an adventure of your own with the same structure. Everything stays private to Dungeon Masters.</p><button id="addroot">Start an adventure</button></section></div>`;
  act($('#importb', m), () => importDialog(m));
  act($('#addroot', m), () => nodeDialog(null, 'adventure', () => guidePage(m)));
}

async function importDialog(m) {
  const list = await q(sb.rpc('library_adventures')).catch(e => { fail(e); return []; });
  const d = dialog(`<h2>Load a published adventure</h2>${list.length ? `<ul class="list">${list.map(a => `<li><div class="main"><div class="t">${esc(a.title)}</div><div class="note">${esc(a.summary || '')} · ${a.scenes} scenes</div></div><button class="primary small" data-imp="${esc(a.doc)}">Load</button></li>`).join('')}</ul><p class="note">Loading copies the adventure into this campaign. Your edits and progress stay with this campaign.</p>`
    : '<p>No published adventures are installed on this site yet. The site administrator adds them from the Administration page.</p>'}<div class="row end"><button onclick="this.closest('dialog').close()">Close</button></div>`, { wide: true });
  $$('[data-imp]', d).forEach(b => act(b, async () => {
    if (cache?.nodes?.length && !await confirmBox('This adds a second copy alongside what is already in the guide.', 'Load anyway')) return;
    const n = await q(sb.rpc('import_adventure', { p_campaign: S.camp.id, p_doc: b.dataset.imp }));
    const c = await loadBookCodex(b.dataset.imp).catch(e => { fail(e); return 0; });
    const h = await loadBookHandouts(b.dataset.imp).catch(e => { fail(e); return 0; });
    closeDialog(); toast(`Loaded ${n} parts of the adventure${c ? `, ${c} quests, people and places` : ''}${h ? ` and ${h} handouts and maps` : ''}. Everything stays GM only until you share it.`); guidePage(m);
  }));
}

// The read-aloud passages in a page of the book: its read-aloud boxes, and the italic text under a
// heading that says so ("Read aloud", "Read on arrival").
function spokenIn(html, boxes) {
  const found = [], add = el => found.push(el.textContent.replace(/\s+/g, ' ').trim());
  for (const h of $$('h2,h3,h4,h5,blockquote.readaloud', new DOMParser().parseFromString(html, 'text/html'))) {
    if (h.matches('blockquote')) { if (boxes) add(h); continue; }
    if (!/^\s*Read (aloud|on arrival)\s*$/i.test(h.textContent)) continue;
    for (let p = h.nextElementSibling; p?.matches('p') && p.children.length === 1 && p.firstElementChild.matches('i,em') && p.firstElementChild.textContent.trim() === p.textContent.trim(); p = p.nextElementSibling) add(p);
  }
  return found;
}
// A scene's read-aloud passages. Boxes were stored with the scene when it was loaded; text under a
// heading was not, so it is looked up in the page and comes first. Once a DM has saved the scene's
// own passages (spoken), only those count.
export function spokenOf(c) {
  const own = c.readaloud || []; if (c.spoken || !/>\s*Read (aloud|on arrival)\s*</i.test(c.html || '')) return own;
  return [...spokenIn(c.html).filter(t => !own.includes(t)), ...own];
}

// The pages of the Adventure Book with something to read aloud, whether or not the adventure is
// loaded in this campaign; and what one of them says.
const BOOK = 'adventure-book'; let spokenList = null;
export function spokenPages() {
  return spokenList ||= q(sb.from('library_sections').select('id,title,page').eq('doc', BOOK).or('html.ilike.*blockquote class="readaloud*,html.ilike.*<h4>Read aloud<*,html.ilike.*<h4>Read on arrival<*').order('ord'))
    .then(l => { if (!l.length) spokenList = null; return l; }, e => { spokenList = null; throw e; }); // (books may be installed later)
}
export async function spokenPage(id) {
  const r = await q(sb.from('library_sections').select('title,html').eq('doc', BOOK).eq('id', id).maybeSingle());
  return r && { title: r.title, passages: spokenIn(r.html || '', true) };
}

// fn(id) runs when a part of the adventure was changed in an editor (guideedit.js), here or in another window of
// the DM, for as long as el is on the page. Not while something is being typed in el.
export function onEdit(el, fn) {
  const hear = id => { if (!el.isConnected) { off(); removeEventListener('7ds-node', local); return; } if (!(el.contains(document.activeElement) && document.activeElement.matches('textarea,input'))) fn(id); };
  const local = e => hear(e.detail), off = on('win:node', hear); addEventListener('7ds-node', local);
}
// The buttons of the editors, which are loaded when one is pressed for the first time.
export function wireEdits(el, node, opts) {
  $$('[data-part],[data-plus],[data-addmenu],[data-editfight],[data-editstep],[data-edithead],[data-editbook],[data-card],[data-move]', el).forEach(b => act(b, async () => (await import('./guideedit.js')).press(b, node, opts)));
}
export const CARD_ICON = { creature: '🐙', npc: '🧑', item: '💎', unbound: '🥋' };

const list = (a, f) => (a || []).length ? a.map(f).join('') : '';
async function nodeHtml(n) {
  const c = n.content || {}; const p = cache.prog.get(n.id) || {};
  const ch = kids(n.id);
  const seq = scenesInOrder(); const i = seq.findIndex(s => s.id === n.id);
  const prev = i > 0 ? seq[i - 1] : null, next = i >= 0 && i < seq.length - 1 ? seq[i + 1] : null;
  const pageLink = c.page ? `<button class="small" data-pdf="${c.pdf || c.page}" data-doc="${esc(c.source || '')}">📄 Book page ${esc(c.page)}</button>` : '';
  const maps = await Promise.all((c.maps || []).map(async mp => ({ ...mp, url: mp.file_path ? await fileUrl(mp.file_path) : mp.library_path ? await fileUrl('lib:' + mp.library_path) : '' })));
  const plus = (k, title) => `<button class="small ghost ge" data-plus="${k}" aria-label="${title}" title="${title}">➕</button>`, pen = (part, what, more = '') => `<button class="small ghost ge" data-part="${part}" aria-label="Edit ${what}" title="Edit">✎</button>${more}`;
  const sec = (title, body, icon = '', tools = '') => body ? `<div class="sec"><h3>${icon} ${title}${tools ? `<span class="spacer"></span>${tools}` : ''}</h3>${body}</div>` : '';
  const under = (what, attr) => `<p class="ge-under"><button class="small ghost ge" ${attr}>✎ ${what}</button></p>`, said = spokenOf(c);
  return `<article class="card">
   <div class="row"><span class="tag">${LABEL[n.kind]}</span>${n.kind === 'scene' ? `<span class="tag ${p.status === 'completed' ? 'ok' : p.status === 'in_progress' ? 'blue' : ''}">${(p.status || 'open').replace('_', ' ')}</span>` : ''}<span class="spacer"></span>${pageLink}<button class="small" id="bm">${p.bookmarked ? '🔖 Bookmarked' : '🔖 Bookmark'}</button><button class="small" data-move>⇅ Move</button><button class="small" id="editn">✎ Edit it all</button><button class="small primary" data-addmenu>➕ Add to this ${LABEL[n.kind].toLowerCase()}</button></div>
   <h2 style="margin-top:8px">${esc(n.title)}</h2>
   ${c.meta ? `<p class="note">${esc(c.meta)}</p>` : ''}
   ${c.summary ? `<div class="ge-line"><p class="prose">${fmt(c.summary)}</p>${pen('summary', 'the summary')}</div>` : ''}
   ${n.kind === 'scene' ? `<div class="row" style="margin:8px 0">${p.status !== 'in_progress' ? '<button class="small" data-st="in_progress">◐ Mark in progress</button>' : ''}${p.status !== 'completed' ? '<button class="small primary" data-st="completed">● Mark complete</button>' : ''}${p.status !== 'skipped' ? '<button class="small" data-st="skipped">⤼ Skip</button>' : ''}${p.status && p.status !== 'open' ? '<button class="small ghost" data-st="open">Reset</button>' : ''}</div>` : ''}
   <div data-scenecards></div>
   ${sec('Objectives', c.objectives ? `<div class="prose">${fmt(c.objectives)}</div>` : '', '🎯', pen('objectives', 'the objectives'))}
   ${sec('Preparation', c.prep ? `<div class="prose">${fmt(c.prep)}</div>` : '', '🧰', pen('prep', 'the preparation'))}
   ${list(said, t => `<div class="readaloud">${fmt(t)}</div>`)}${said.length ? under('Edit the read-aloud text', 'data-part="readaloud"') : ''}
   ${sec('Maps', maps.length ? `<div class="cards">${maps.map((mp, k) => `<figure style="margin:0">${mp.url ? `<a data-read href="${esc(readHref({ file: mp.file_path || 'lib:' + mp.library_path, title: mp.label }))}"><img src="${esc(mp.url)}" alt="${esc(mp.label)}" style="width:100%;border-radius:8px;border:1px solid var(--line)"></a>` : ''}<figcaption class="note">${esc(mp.label)}${mp.player ? ' · player version' : ' · GM version'}</figcaption>${mp.player || mp.file_path || mp.hid ? `<button class="small" data-reveal="${k}">👁 Reveal to players</button>` : ''}</figure>`).join('')}</div>` : '', '🗺', pen('maps', 'the maps', plus('handout', 'Add a handout or map')))}
   ${sec('People here', list(c.npcs, x => `<details class="x"><summary>${esc(x.name)}${x.tag ? ` <span class="note">${esc(x.tag)}</span>` : ''}</summary><div class="prose">${fmt(x.text || '')}${x.stat ? `<div class="statblock prose" style="margin-top:6px">${esc(x.stat)}</div>` : ''}</div></details>`), '🧑', pen('npcs', 'the people here', plus('npc', 'Add a person')))}
   ${sec('Creatures, Godshards and abilities here', list(c.cards, (x, i) => `<div class="ge-card"><div><b>${CARD_ICON[x.group] || '✨'} ${esc(x.name)}</b>${x.note ? `<div class="prose">${fmt(x.note)}</div>` : ''}</div><button class="small" data-card="${i}">🃏 Open its card</button></div>`), '', pen('cards', 'the creatures, Godshards and abilities'))}
   ${list(c.notes, x => sec(esc(x.title || 'Note'), `<div class="prose">${fmt(x.text || '')}</div>`, '📝', pen('notes', 'your sections', plus('notes', 'Add a section'))))}
   ${sec('Important dialogue', c.dialogue ? `<div class="prose">${fmt(c.dialogue)}</div>` : '', '💬', pen('dialogue', 'the dialogue'))}
   ${sec('Skill checks', list(c.checks, x => `<div style="margin:6px 0"><span class="check">${esc(x.dc ? 'DC ' + x.dc : '')} ${esc(x.skill || '')}</span> ${fmt(x.text || '')}</div>`), '🎲', pen('checks', 'the skill checks', plus('checks', 'Add a check')))}
   ${sec('Encounters', list(c.encounters, (x, k) => `<details class="x" open><summary>⚔️ ${esc(x.name)}</summary><div>${x.text ? `<div class="prose">${fmt(x.text)}</div>` : ''}${list(foesFor(x), f => `<div class="statblock" style="margin:6px 0"><h4>${esc(f.name)}${f.count > 1 ? ' ×' + f.count : ''}</h4><div class="note">AC ${esc(f.ac ?? '–')} · HP ${esc(f.hp ?? '–')}${f.cr != null ? ' · CR ' + esc(f.cr) : ''}</div>${f.text ? `<div class="prose">${esc(f.text)}</div>` : ''}</div>`)}
      <button class="primary small" data-launch="${(c.encounters || []).indexOf(x)}">⚔️ Launch encounter</button> <button class="small ge" data-editfight="${esc(x.name)}">✎ Edit this fight</button></div></details>`), '', plus('fight', 'Add a fight'))}
   ${sec('What might the players do?', list(c.decisions, (x, k) => `<div class="tip"><b>${esc(x.option)}</b>${x.outcome ? `<div class="prose">${fmt(x.outcome)}</div>` : ''}${x.next ? `<a class="btn small" href="${route('adventure', x.next)}">Go to ${esc(cache.nodes.find(z => z.id === x.next)?.title || 'scene')} ›</a>` : ''}<button class="small" data-choose="${(c.decisions || []).indexOf(x)}">✔ They chose this</button></div>`), '🔀', pen('decisions', 'the choices', plus('decisions', 'Add a choice')))}
   ${sec('Treasure and rewards', (c.treasure || []).length ? `<ul>${c.treasure.map(t => `<li>${esc(t.qty > 1 ? t.qty + ' × ' : '')}${esc(t.item)}${t.value ? ` <span class="note">(${esc(t.value)})</span>` : ''}${t.note ? `<div class="note">${esc(t.note)}</div>` : ''}</li>`).join('')}</ul><button class="small primary" id="award">🎁 Award to the party</button>` : '', '💰', pen('treasure', 'the treasure', plus('item', 'Add an item')))}
   ${sec('Rules that come up', c.rules ? `<div class="prose">${fmt(c.rules)}</div>` : '', '📖', pen('rules', 'the rules'))}
   ${c.secrets ? `<div class="secret prose">${fmt(c.secrets)}</div>${under('Edit the secrets', 'data-part="secrets"')}` : ''}
   ${sec('If the players do something unexpected', c.improv ? `<div class="tip prose">${fmt(c.improv)}</div>` : '', '🧭', pen('improv', 'what to do then'))}
   ${n.kind === 'scene' && c.run?.steps?.length ? `<details class="x ge-steps"><summary>🧭 Pages of the guided run (${c.run.steps.length})</summary><div><ol>${c.run.steps.map((s, i) => `<li><button class="linkish" data-editstep="${i}">${esc(s.title)}</button></li>`).join('')}</ol><button class="small" data-plus="step">➕ Add a page</button></div></details>` : ''}
   ${c.html ? `<details class="x" id="booktext"><summary>Full text from the book</summary><div class="book">${clean(c.html)}</div>${under('Edit this text', 'data-editbook')}</details>` : c.body ? `<details class="x"><summary>Full text from the book</summary><div class="prose">${fmt(c.body)}</div>${under('Edit this text', 'data-editbook')}</details>` : ''}
   ${ch.length ? `<div class="sec"><h3>In this ${LABEL[n.kind].toLowerCase()}</h3><ul class="list">${ch.map(k => `<li><span class="st">${ICON[rollup(k.id)]}</span><a class="main" href="${route('adventure', k.id)}">${esc(k.title)}</a><span class="tag">${LABEL[k.kind]}</span></li>`).join('')}</ul></div>` : ''}
   ${KIDS[n.kind] ? `<button class="small" id="addkid">➕ Add ${LABEL[KIDS[n.kind]].toLowerCase()}</button>` : ''} ${n.kind !== 'adventure' ? `<button class="small" id="addnext">➕ New ${LABEL[n.kind].toLowerCase()} after this one</button>` : ''}
  </article>
  ${n.kind === 'scene' ? `<article class="card"><h2>At the table</h2>
   ${(p.decisions || []).length ? `<h3>Decisions made</h3><ul class="act">${p.decisions.map(x => `<li>${esc(x.text)}<time>${esc(ago(x.at))}</time></li>`).join('')}</ul>` : ''}
   <div class="row"><input id="decision" placeholder="Record what the players decided or did…" maxlength="300" style="flex:1"><button id="adddec">Record</button></div>
   <label class="fld" style="margin-top:10px"><span>Outcome of this scene</span><textarea id="outcome" rows="3" maxlength="8000">${esc(p.outcome || '')}</textarea></label>
   <label class="fld"><span>Discoveries (clues found, secrets learned)</span><textarea id="disc" rows="3" maxlength="8000">${esc(p.discoveries || '')}</textarea></label>
   <div class="row"><span class="note" id="psave"></span><span class="spacer"></span><button class="small" id="tojournal">📓 Share discoveries in the journal</button><button class="small" id="tocodex">🏝 Add to NPCs & places</button><button class="small" id="custenc">⚔️ Custom encounter</button><button class="small" id="mkhand">🖼 New handout</button></div></article>` : ''}
  <div class="row" style="justify-content:space-between">${prev ? `<a class="btn" href="${route('adventure', prev.id)}">‹ ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="btn primary" href="${route('adventure', next.id)}">${esc(next.title)} ›</a>` : ''}</div>`;
}

// patch can be a function of what is saved so far.
export async function setProgress(n, patch) {
  const cur = cache.prog.get(n.id) || { campaign_id: S.camp.id, node_id: n.id, status: 'open', decisions: [], outcome: '', discoveries: '', bookmarked: false };
  const row = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), campaign_id: S.camp.id, node_id: n.id }; delete row.updated_at;
  const saved = await q(sb.from('scene_progress').upsert(row).select().single());
  cache.prog.set(n.id, saved); return saved;
}

// What the buttons that start a fight do in the guide: make it and open its page.
// The tabletop passes its own, which starts the fight without leaving the map.
export async function openFight(name, opts, made) { const enc = await createEncounter(name, opts); await made?.(); location.hash = route('encounters', enc.id); }

function wireNode(m, n, go = id => { location.hash = route('adventure', id); }, rerender = () => guidePage(m, n.id), launch = openFight) {
  const c = n.content || {};
  const bt = $('#booktext', m);
  if (bt) bt.addEventListener('toggle', () => { if (bt.open && !bt.dataset.done) { bt.dataset.done = 1; enhanceBook(bt, c.source || 'adventure-book', S.camp.id).catch(fail); } });
  import('./cards.js').then(x => x.sceneStrip($('[data-scenecards]', m), n)).catch(e => console.warn('cards', e));
  $$('[data-st]', m).forEach(b => act(b, async () => { await setProgress(n, { status: b.dataset.st }); if (b.dataset.st === 'completed') { const seq = scenesInOrder(); const i = seq.findIndex(s => s.id === n.id); toast('Scene complete.'); if (seq[i + 1]) { go(seq[i + 1].id); return; } } rerender(); }));
  act($('#bm', m), async () => { await setProgress(n, { bookmarked: !(cache.prog.get(n.id)?.bookmarked) }); rerender(); });
  act($('#editn', m), () => nodeDialog(n, n.kind, rerender)); wireEdits(m, n);
  act($('#addnext', m), () => nodeDialog(null, n.kind, rerender, cache.nodes.find(x => x.id === n.parent_id), { after: n.id, go }));
  act($('#addkid', m), () => nodeDialog(null, KIDS[n.kind], rerender, n, { go }));
  $$('[data-pdf]', m).forEach(b => act(b, async () => openBookPage(b.dataset.doc || 'adventure-book', +b.dataset.pdf)));
  $$('[data-launch]', m).forEach(b => act(b, async () => {
    const e = c.encounters[+b.dataset.launch];
    await launch(e.name, { pcs: true, foes: foesFor(e), node: n.id, notes: e.text || '', rewards: e.rewards || {} }, () => setProgress(n, { status: 'in_progress' }));
  }));
  $$('[data-choose]', m).forEach(b => act(b, async () => {
    const x = c.decisions[+b.dataset.choose]; const p = cache.prog.get(n.id) || {};
    await setProgress(n, { decisions: [...(p.decisions || []), { text: x.option, at: new Date().toISOString() }], status: p.status === 'open' || !p.status ? 'in_progress' : p.status });
    if (x.next) go(x.next); else rerender();
  }));
  $$('[data-reveal]', m).forEach(b => act(b, async () => {
    const mp = c.maps[+b.dataset.reveal], had = mp.hid && await q(sb.from('handouts').select('id').eq('id', mp.hid).maybeSingle());
    if (!had && !mp.file_path && !mp.library_path) throw new Error('That handout was deleted.');
    let path = mp.file_path;
    if (!had && !path && mp.library_path) {
      const blob = await q(sb.storage.from('library').download(mp.library_path));
      path = await uploadFile(new File([blob], mp.library_path.split('/').pop(), { type: blob.type || 'image/jpeg' }), 'gm');
    }
    const h = had || await q(sb.from('handouts').insert({ campaign_id: S.camp.id, kind: 'map', title: mp.label, file_path: path }).select().single());
    await q(sb.rpc('reveal_handout', { p_handout: h.id, p_audience: 'party', p_users: [], p_announce: true }));
    toast(`${esc(mp.label)} revealed to the party.`);
  }));
  act($('#award', m), async () => {
    const players = S.party.filter(p => p.role === 'player' && p.status === 'active' && p.char_id);
    const crowns = (c.treasure || []).filter(t => /^\d+\s*Crowns?$/i.test(t.item)).reduce((a, t) => a + parseInt(t.item), 0);
    rewardDialog(players, { crown: crowns ? Math.floor(crowns / Math.max(1, players.length)) : '', items: (c.treasure || []).filter(t => !/^\d+\s*Crowns?$/i.test(t.item)).map(t => (t.qty > 1 ? t.qty + ' x ' : '') + t.item).join('\n'), why: n.title });
  });
  if (n.kind !== 'scene') return;
  act($('#adddec', m), async () => { const v = $('#decision', m).value.trim(); if (!v) return; const p = cache.prog.get(n.id) || {}; await setProgress(n, { decisions: [...(p.decisions || []), { text: v, at: new Date().toISOString() }], status: !p.status || p.status === 'open' ? 'in_progress' : p.status }); rerender(); });
  let t; const autosave = () => { clearTimeout(t); $('#psave', m).textContent = 'Saving…'; t = setTimeout(async () => { try { await setProgress(n, { outcome: $('#outcome', m).value, discoveries: $('#disc', m).value }); $('#psave', m).textContent = 'Saved'; } catch (x) { $('#psave', m).textContent = x.message; } }, 700); };
  $('#outcome', m).oninput = autosave; $('#disc', m).oninput = autosave;
  act($('#tojournal', m), async () => {
    const body = $('#disc', m).value.trim(); if (!body) { toast('Write the discoveries first.', { err: true }); return; }
    await q(sb.from('journal_entries').insert({ campaign_id: S.camp.id, title: n.title, body, kind: 'discovery', status: 'published' }));
    toast('Shared with the party in the journal.');
  });
  act($('#tocodex', m), () => codexDialog('npc', null, () => toast('Saved to NPCs & places.')));
  act($('#custenc', m), () => launch(n.title, { pcs: true, node: n.id }));
  act($('#mkhand', m), () => handoutDialog(null, () => toast('Handout saved.'), { title: n.title }));
}

export async function openBookPage(doc, page) {
  const url = await q(sb.rpc('library_pdf', { p_doc: doc })).catch(() => null);
  if (!url) { toast('The original book PDF has not been uploaded yet.', { err: true }); return; }
  popOut({ doc, page });
}

// after: a new part comes right after this one. go(id) opens it.
function nodeDialog(n, kind, done, parent, { after, go } = {}) {
  const c = n?.content || {};
  const lines = a => (a || []).join('\n\n');
  const pairs = (a, f) => (a || []).map(f).join('\n');
  const d = dialog(`<form id="ndf"><h2>${n ? 'Edit' : 'New'} ${LABEL[kind].toLowerCase()}</h2>
   <label class="fld"><span>Title</span><input name="title" required maxlength="200" value="${esc(n?.title || '')}"></label>
   <label class="fld"><span>Summary</span><textarea name="summary" rows="3">${esc(c.summary || '')}</textarea></label>
   ${kind === 'scene' ? `
   <label class="fld"><span>Read-aloud text (separate passages with a blank line)</span><textarea name="readaloud" rows="4">${esc(lines(spokenOf(c)))}</textarea></label>
   <div class="grid2"><label class="fld"><span>Objectives</span><textarea name="objectives" rows="3">${esc(c.objectives || '')}</textarea></label><label class="fld"><span>Preparation</span><textarea name="prep" rows="3">${esc(c.prep || '')}</textarea></label></div>
   <label class="fld"><span>Skill checks, one per line: "DC 13 Athletics: what happens"</span><textarea name="checks" rows="3">${esc(pairs(c.checks, x => x.dc ? `DC ${x.dc} ${x.skill || ''}: ${x.text || ''}` : [x.skill, x.text].filter(Boolean).join(': ')))}</textarea></label>
   <label class="fld"><span>People, one per line: "Name: who they are"</span><textarea name="npcs" rows="3">${esc(pairs(c.npcs, x => `${x.name}: ${(x.text || '').replace(/\n/g, ' ')}`))}</textarea></label>
   <label class="fld"><span>Important dialogue</span><textarea name="dialogue" rows="3">${esc(c.dialogue || '')}</textarea></label>
   <label class="fld"><span>Possible decisions, one per line: "What they do => what happens"</span><textarea name="decisions" rows="3">${esc(pairs(c.decisions, x => `${x.option} => ${x.outcome || ''}`))}</textarea></label>
   <label class="fld"><span>Encounter (optional): creatures one per line "2 x Name / AC 13 / HP 22 / CR 1"</span><input name="encname" placeholder="Encounter name" value="${esc(c.encounters?.[0]?.name || '')}"><textarea name="foes" rows="3" style="margin-top:6px">${esc(pairs(c.encounters?.[0]?.foes, f => `${f.count ?? 1} x ${f.name} / AC ${f.ac ?? ''} / HP ${f.hp ?? ''}${f.cr != null ? ' / CR ' + f.cr : ''}`))}</textarea></label>
   <label class="fld"><span>Guided steps (separate them with a blank line; the first line is the step's title). Left empty, they are made from the rest of the scene.</span><textarea name="steps" rows="5">${esc(stepsText(c.run))}</textarea></label>
   <label class="fld"><span>Treasure, one per line ("2 x Pearl (5 Crowns each)")</span><textarea name="treasure" rows="2">${esc(pairs(c.treasure, t => `${t.qty > 1 ? t.qty + ' x ' : ''}${t.item}${t.value ? ` (${t.value})` : ''}`))}</textarea></label>
   <label class="fld"><span>Rules that come up</span><textarea name="rules" rows="2">${esc(c.rules || '')}</textarea></label>
   <label class="fld"><span>🔒 Secrets and background</span><textarea name="secrets" rows="3">${esc(c.secrets || '')}</textarea></label>
   <label class="fld"><span>If the players do something unexpected</span><textarea name="improv" rows="3">${esc(c.improv || '')}</textarea></label>
   <label class="fld"><span>Add a map picture (GM copy; you can reveal it to players later)</span><input type="file" name="map" accept="image/*,application/pdf"></label>` : ''}
   <div class="row end">${n ? '<button type="button" class="danger" id="ndel">Delete</button><span class="spacer"></span>' : ''}<button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  $('#ndf', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target; const v = Object.fromEntries(new FormData(f));
    try {
      const content = { ...c, summary: v.summary };
      // A list that was not touched stays exactly as it is: one line can't show all that an entry holds.
      const kept = k => n && f.elements[k].value === f.elements[k].defaultValue, was = (k, key, name) => (c[k] || []).find(x => x[key] === name) || {};
      if (kind === 'scene') {
        const ln = s => (s || '').split('\n').map(x => x.trim()).filter(Boolean);
        Object.assign(content, {
          readaloud: (v.readaloud || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean), spoken: true, objectives: v.objectives, prep: v.prep, dialogue: v.dialogue, rules: v.rules, secrets: v.secrets, improv: v.improv,
          checks: ln(v.checks).map(l => { const m = l.match(/^DC\s*(\d+)\s*([^:]*):?\s*(.*)$/i); const x = m ? { dc: +m[1], skill: m[2].trim(), text: m[3] } : { dc: null, skill: '', text: l }; return { ...was('checks', 'text', x.text), ...x }; }),
          npcs: ln(v.npcs).map(l => { const i = l.indexOf(':'); const old = (c.npcs || []).find(x => x.name === (i > 0 ? l.slice(0, i).trim() : l)); return { ...(old || {}), name: i > 0 ? l.slice(0, i).trim() : l, text: i > 0 ? l.slice(i + 1).trim() : '' }; }),
          decisions: ln(v.decisions).map(l => { const [o, r] = l.split('=>'); const old = (c.decisions || []).find(x => x.option === o.trim()); return { ...(old || {}), option: o.trim(), outcome: (r || '').trim() }; }),
          treasure: ln(v.treasure).map(l => { const m = l.match(/^(?:(\d+)\s*[x×]\s*)?(.*?)(?:\s*\(([^)]*)\))?$/i); return { ...was('treasure', 'item', m[2].trim()), qty: +m[1] || 1, item: m[2].trim(), value: m[3] || '' }; }),
        });
        for (const k of ['checks', 'npcs', 'decisions', 'treasure']) if (kept(k)) content[k] = c[k] || [];
        if (kept('readaloud')) { if (c.readaloud) content.readaloud = c.readaloud; else delete content.readaloud; if (!c.spoken) delete content.spoken; }
        const foes = ln(v.foes).map(l => { const parts = l.split('/').map(x => x.trim()); const m = parts[0].match(/^(?:(\d+)\s*[x×]\s*)?(.*)$/i); const g = k => parts.find(p => p.toUpperCase().startsWith(k))?.slice(k.length).trim();
          const old = (c.encounters?.[0]?.foes || []).find(x => x.name === m[2].trim()); const foe = { ...(old || {}), count: m[1] ? +m[1] : 1, name: m[2].trim(), ac: g('AC') ? +g('AC') : old?.ac ?? null, hp: g('HP') ? +g('HP') : old?.hp ?? null, cr: g('CR') ?? old?.cr ?? null };
          if (old?.size && (foe.hp !== old.hp || foe.count !== (old.count ?? 1))) delete foe.size; // (the DM's own numbers hold for any party)
          return foe; });
        const steps = v.steps.replace(/\r/g, '').trim();
        if (steps !== stepsText(c.run).trim()) { if (steps) content.run = { ...(c.run || {}), steps: stepsFrom(steps, c.run?.steps) }; else delete content.run; }
        const rest = (c.encounters || []).slice(1);
        if (!(kept('foes') && kept('encname'))) content.encounters = foes.length || v.encname ? [{ ...(c.encounters?.[0] || {}), name: v.encname || n?.title || 'Encounter', foes }, ...rest] : rest;
        const file = f.map?.files?.[0];
        if (file) { const path = await uploadFile(file, 'gm'); content.maps = [...(c.maps || []), { label: file.name.replace(/\.[^.]+$/, ''), file_path: path, player: false }]; }
      }
      const row = { campaign_id: S.camp.id, kind, title: v.title.trim(), content };
      if (n) await q(sb.from('adventure_nodes').update(row).eq('id', n.id));
      else { const sort = Math.max(0, ...cache.nodes.filter(x => x.parent_id === (parent?.id || null)).map(x => x.sort + 1)); const r = await q(sb.from('adventure_nodes').insert({ ...row, parent_id: parent?.id || null, sort }).select().single()); closeDialog();
        if (after) { const row = kids(parent?.id || null); await (await import('./guideedit.js')).place(r.id, parent?.id || null, row.findIndex(x => x.id === after) + 1); }
        if (go) go(r.id); else location.hash = route('adventure', r.id); return; }
      closeDialog(); (await import('./guideedit.js')).news(n.id);
    } catch (x) { fail(x); }
  };
  act($('#ndel', d), async () => { if (!await confirmBox(`Delete ${esc(n.title)} and everything inside it?`, 'Delete', true)) return; await q(sb.from('adventure_nodes').delete().eq('id', n.id)); closeDialog(); location.hash = route('adventure', n.parent_id || ''); });
}

// Compact scene panel for the tabletop.
export async function scenePanel(el, id, { launch } = {}) {
  await loadTree();
  if (!cache.nodes.length) { el.innerHTML = `<p class="muted">No adventure loaded. <a href="${route('adventure')}">Open the Adventure Guide</a>.</p>`; return; }
  const seq = scenesInOrder();
  id = id || (S.camp.current_node && cache.nodes.some(n => n.id === S.camp.current_node) ? S.camp.current_node : seq.find(s => cache.prog.get(s.id)?.status !== 'completed')?.id || seq[0]?.id);
  id = id || cache.nodes[0].id;
  const node = await q(sb.from('adventure_nodes').select('*').eq('id', id).single());
  el.innerHTML = `${seq.length ? '' : `<p class="note">This adventure has no scenes yet. <a href="${route('adventure', id)}" target="_blank" rel="noopener">Add some in the Adventure Guide</a>.</p>`}<div class="row"><select id="scenepick" aria-label="Jump to scene" style="flex:1">${seq.map(s => `<option value="${s.id}" ${s.id === id ? 'selected' : ''}>${ICON[cache.prog.get(s.id)?.status || 'open']} ${esc(pathOf(s.id).slice(1, -1).map(x => x.title).join(' › '))} › ${esc(s.title)}</option>`).join('')}</select><a class="btn small" href="${route('adventure', id)}" target="_blank" rel="noopener">Open full</a></div><div id="node">${await nodeHtml(node)}</div>`;
  const go = nid => { S.camp.current_node = nid; tell('scene', nid); dispatchEvent(new CustomEvent('7ds-scene', { detail: nid })); sb.from('campaigns').update({ current_node: nid }).eq('id', S.camp.id).then(() => {}); return scenePanel(el, nid, { launch }).then(() => el.scrollIntoView({ block: 'nearest' }), fail); };
  wireNode(el, node, go, () => scenePanel(el, id, { launch }).catch(fail), launch);
  onEdit($('#node', el), () => scenePanel(el, id, { launch }).catch(fail));
  $('#scenepick', el).onchange = e => go(e.target.value);
  $$('a[href*="/adventure/"]', el).forEach(a => { if (a.target === '_blank') return; a.onclick = e => { e.preventDefault(); go(a.getAttribute('href').split('/').pop()); }; });
}

// The part of the adventure being played.
const playing = () => cache.nodes.some(n => n.id === S.camp.current_node) ? S.camp.current_node : scenesInOrder()[0]?.id || cache.nodes[0]?.id;

// Every scene's read-aloud passages, in the order of the adventure, and which part is being played.
export async function spokenScenes() {
  const from = c => sb.from('adventure_nodes').select(c).eq('campaign_id', S.camp.id);
  const [, rows, marked] = await Promise.all([loadTree(), q(from('id,title,readaloud:content->readaloud,spoken:content->spoken,page:content->page,source:content->>source')), q(from('id,html:content->>html').ilike('content->>html', '%>Read %'))]); // (pages are long: only those that may have a heading)
  const html = new Map(marked.map(r => [r.id, r.html])), by = new Map(rows.map(r => [r.id, { id: r.id, title: r.title, page: r.source === BOOK ? r.page : null, passages: spokenOf({ ...r, html: html.get(r.id) }) }])), here = playing(), ids = scenesInOrder().map(s => s.id);
  if (here && !ids.includes(here)) ids.unshift(here); // a chapter or location can be the part being played
  return { here, scenes: ids.map(id => by.get(id)).filter(Boolean) };
}

// A scene to read from, for the GM screen: the guide's page without its buttons, so progress and
// decisions are only ever recorded in one place. id = null shows the scene being played.
// pick(id) is called for links to other parts of the adventure. Resolves to the part shown.
export async function sceneView(el, id, pick) {
  await loadTree();
  id = id || playing();
  const node = id && await q(sb.from('adventure_nodes').select('*').eq('id', id).maybeSingle());
  if (!node) { el.innerHTML = `<p class="muted">${cache.nodes.length ? 'This scene is no longer in the adventure.' : 'No adventure is loaded yet. Load one in the Adventure guide.'}</p>`; return null; }
  const box = document.createElement('div'); box.innerHTML = await nodeHtml(node);
  const art = box.firstElementChild; art.className = 'gs-scene';
  $$('button,.ge-under,.ge-steps', art).forEach(b => b.remove()); $('h2', art)?.remove();
  el.replaceChildren(art);
  $$('a[href*="/adventure/"]', art).forEach(a => { a.onclick = e => { e.preventDefault(); pick(a.getAttribute('href').split('/').pop()); }; });
  const bt = $('#booktext', art);
  if (bt) { bt.removeAttribute('id'); bt.addEventListener('toggle', () => { if (bt.open && !bt.dataset.done) { bt.dataset.done = 1; enhanceBook(bt, node.content?.source || 'adventure-book', S.camp.id).catch(fail); } }); }
  return node;
}
