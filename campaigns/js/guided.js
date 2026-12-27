// The guided run: the adventure one step at a time, with everything a step needs one tap away (its
// words to read aloud, its map, handouts, fight and counters). The DM can pause it, leave it when the
// players go somewhere else, and come back to the same step. The same panel is a page of its own and
// a window at the tabletop; it follows along in the DM's other windows.
//
// A scene's steps are in content.run: { time, goal, back, steps: [{ title, do, read, show, board, fight,
// challenge, film }], off: [{ if, do, page }], next: [{ label, page, when }] }. Scenes are named by their page in
// the book, because ids change when an adventure is loaded into a campaign. A scene without steps of its
// own gets them from what it does have (runOf), so homebrew adventures can be run this way too.
import { sb, S, $, $$, esc, q, toast, fail, act, on, tell, route, fmt } from './core.js';
import { loadTree, scenesInOrder, pathOf, questOf, setProgress, statusOf, spokenOf, openFight, wireEdits, onEdit, CARD_ICON } from './adventure.js';
import { foesFor, partyLevels } from './fightmodel.js';
import { difficulty } from './combat.js';
import { cutDialog, clock } from './intro.js';

// ---------------------------------------------------------------- the steps of a scene
export function runOf(c, title = '') {
  if (c.run?.steps?.length) return { off: [], next: [], ...c.run };
  const steps = [], add = (title, text, more = {}) => { if (text || more.read || more.fight || more.show) steps.push({ title, do: text || '', ...more }); };
  const lines = (a, f) => (a || []).map(f).filter(Boolean).join('\n');
  // Pictures that came with an uploaded adventure are handouts too, and its maps can go on the table.
  const pics = (c.maps || []).filter(x => x.handout && x.file_path), map = pics.find(x => x.grid != null), more = { ...(pics.length ? { show: pics.map(x => x.label) } : {}), ...(map ? { board: { name: map.label, path: map.file_path, grid: map.grid } } : {}) };
  if (spokenOf(c).length) add('Set the scene', c.objectives || '', { read: true, ...more });
  else add('Set the scene', c.objectives || c.summary, more);
  add('Have this ready', c.prep);
  add('People here', lines(c.npcs, x => `${x.name}: ${String(x.text || '').replace(/\s+/g, ' ').slice(0, 220)}`));
  add('What they may try', lines(c.checks, x => x.text && /\bDC\b/.test(x.text) ? x.text : `${x.dc ? `DC ${x.dc} ` : ''}${x.skill || ''}${x.text ? ': ' + x.text : ''}`));
  for (const e of c.encounters || []) add(e.name, 'Start it if it comes to this.', { fight: e.name });
  add('Treasure and rewards', lines(c.treasure, t => `${t.qty > 1 ? t.qty + ' × ' : ''}${t.item}${t.value ? ` (${t.value})` : ''}${t.note ? `. ${t.note}` : ''}`));
  if (!steps.length) steps.push({ title: title || 'This scene', do: c.summary || 'Nothing is written for this scene yet. Play it your way, or add steps with Edit in the adventure guide.' });
  const ways = c.decisions || [];
  return { steps, off: [...(c.improv ? [{ if: 'They do something unexpected', do: c.improv }] : []), ...ways.filter(d => d.outcome).map(d => ({ if: d.option, do: d.outcome, id: d.next }))], next: ways.filter(d => d.next).map(d => ({ label: d.option, id: d.next })) };
}
// The steps as text for the scene's editor, and back: one block per step, its title on the first line.
// What the text can't show (maps, handouts, fights, counters) stays with the step of the same title.
export const stepsText = run => (run?.steps || []).map(s => s.title + (s.do ? '\n' + s.do : '')).join('\n\n');
export function stepsFrom(text, old = []) {
  return text.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map((b, i) => {
    const [title, ...rest] = b.split('\n'), was = old.find(s => s.title === title.trim()) || (old[i] && !text.includes(old[i].title) ? old[i] : null);
    return { ...(was || {}), title: title.trim(), do: rest.join('\n').trim() };
  });
}

// ---------------------------------------------------------------- where the guided run is
// One GM-only note per campaign, shared by its DMs:
//   at      { node, step } or { title, notes } for a detour the DM made up
//   back    the places to return to, the newest last
//   paused  null or { note, since }     marks  "node:step" -> [successes, failures]
//   seen    the cutscenes the players have been shown
//   trail   the scenes played before this one, for ‹ Back: [{ at, back }], the newest last
//   saved   the page where they last pressed End session: { at, back, trail, paused, when }
//   ends    every page where they pressed it: "node:step" -> when
const who = () => ({ campaign_id: S.camp.id, subject_type: 'member', subject_id: 'guided-run' });
const fresh = node => ({ at: { node, step: 0 }, back: [], paused: null, marks: {}, trail: [] });
const good = v => v && v.at && (v.at.node || v.at.title != null) && Array.isArray(v.back) ? { paused: null, marks: {}, trail: [], ...v } : null;
const same = (a, b) => !!a && !!b && (a.node || null) === (b.node || null) && (a.node ? (a.step || 0) === (b.step || 0) : a.title === b.title);
let writing = null, writeNow = null, chain = Promise.resolve();
async function loadState() {
  writeNow?.(); await writing?.catch(() => {});
  const r = (await q(sb.from('gm_notes').select('id,body').match(who()).order('created_at').limit(1)))[0];
  try { return { id: r?.id || null, v: good(JSON.parse(r?.body || 'null')) }; } catch { return { id: r.id, v: null }; }
}

// ---------------------------------------------------------------- one sitting
// Opened anew or reloaded, the guide goes back to the page where a session was last ended.
// Going to the table and back is not anew: from the first page they move to, this window is in a
// sitting, which ends with a reload, when it closes or after hours without use. A second window asks the others.
const IDLE = 6 * 3600e3, sits = new Map(), sitKey = () => `${S.camp.id}-${S.user.id}`;
const sat = key => Date.now() - (sits.get(key) || 0) < IDLE, sit = () => sits.set(sitKey(), Date.now());
const reloaded = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const others = window.BroadcastChannel ? new BroadcastChannel('7ds-guide') : null, asking = new Map();
if (others) others.onmessage = ({ data: m }) => { if (m.ask) { if (sat(m.ask)) others.postMessage({ here: m.ask }); } else asking.get(m.here)?.(true); };
async function sitting() {
  const key = sitKey(); if (sat(key)) return true;
  if (reloaded || !others) return false;
  const yes = await new Promise(done => { asking.set(key, done); others.postMessage({ ask: key }); setTimeout(done, 250, false); });
  asking.delete(key); return yes;
}

// The page being played becomes the one the guide opens on next time. Also called when the session is ended
// from the table's bar, maybe without a guide open in this window.
let panel = null; // the guide drawn in this window, if any
const ending = v => ({ ...v, ends: v.at.node ? { ...v.ends, [v.at.node + ':' + (v.at.step || 0)]: new Date().toISOString() } : v.ends, saved: { at: v.at, back: v.back, trail: v.trail, paused: v.paused, when: new Date().toISOString() } });
export async function keepPlace() {
  if (panel?.alive()) return panel.keep();
  if (!await sitting()) return; // nobody has moved in the guide since it was last kept
  const { id, v } = await loadState(); if (!v) return;
  const next = ending(v); await q(sb.from('gm_notes').update({ body: JSON.stringify(next) }).eq('id', id).eq('campaign_id', S.camp.id)); tell('guide', next);
}

// What the DM added to a scene (guideedit.js), where the scene's own steps don't mention it.
function addedHtml(c, hand) {
  const own = !!c.run?.steps?.length, mine = k => own ? (c[k] || []).filter(x => x.mine) : [], out = [];
  const li = (part, icon, name, body = '', more = '') => out.push(`<li><div class="main"><b>${icon} ${esc(name)}</b>${body.length > 260 ? `<details><summary>${text(body.slice(0, 160).trimEnd())}…</summary><div>${text(body)}</div></details>` : body ? `<div>${text(body)}</div>` : ''}${more}</div><button type="button" class="small ghost ge" data-part="${part}" aria-label="Edit ${esc(name)}" title="Edit">✎</button></li>`), lines = (...a) => a.filter(Boolean).join('\n');
  for (const x of c.notes || []) li('notes', '📝', x.title || 'Note', x.text);
  for (const x of mine('npcs')) li('npcs', '🧑', x.name, lines(x.tag, x.text));
  (c.cards || []).forEach((x, i) => li('cards', CARD_ICON[x.group] || '✨', x.name, x.note, `<div><button type="button" class="small" data-card="${i}">🃏 Open its card</button></div>`));
  for (const x of mine('treasure')) li('treasure', '💎', (x.qty > 1 ? x.qty + ' × ' : '') + x.item, lines(x.value, x.note));
  for (const x of mine('checks')) li('checks', '🎲', [x.dc && 'DC ' + x.dc, x.skill].filter(Boolean).join(' ') || 'Check', x.text);
  for (const x of mine('decisions')) li('decisions', '🔀', x.option, x.outcome);
  for (const x of mine('maps')) li('maps', '🖼', x.label, '', hand.has(x.label) ? `<div><button type="button" class="small" data-show="${esc(x.label)}">Show it to the players</button></div>` : '');
  return out.length ? `<section class="gr-mine" aria-label="What you added"><h3>What you added</h3><ul class="list">${out.join('')}</ul></section>` : '';
}

const SAID = { fight: '⚔️ ', map: '🗺 ', show: '🖼 ' };
const text = t => esc(t).replace(/\n/g, '<br>');

// Draws the guided run into el. launch starts a fight without leaving; table does things on the map
// (see the tabletop); without it, maps open the tabletop and handouts are shown there.
export async function guidedPanel(el, { launch = openFight, table = null } = {}) {
  let st = null, row = null, nodes = [], pages = [], node = null, run = null, hand = new Map(), mode = '', drift = null, saving = 0, seq = 0, encOpen = false, left = null, steps = new Map();
  const alive = () => el.isConnected && !!S.camp;
  // A long scene can be two with one title: say which part.
  const title = id => {
    const n = nodes.find(x => x.id === id); if (!n) return 'a scene that was removed';
    const same = scenesInOrder().filter(x => x.parent_id === n.parent_id && x.title === n.title);
    return same.length > 1 ? `${n.title}, part ${same.indexOf(n) + 1}` : n.title;
  };
  const place = a => a.node ? title(a.node) : a.title || 'Somewhere else';
  const rootOf = id => pathOf(id)[0]?.id;
  // A page of the book is a scene of the same adventure.
  const idFor = t => {
    if (t.id) return nodes.some(n => n.id === t.id) ? t.id : null;
    if (t.page == null) return null;
    const all = pages.filter(p => +p.page === +t.page && (!node?.content?.source || p.source === node.content.source));
    return (all.find(p => rootOf(p.id) === rootOf(node?.id)) || all[0])?.id || null;
  };

  const save = () => {
    sit(); tell('guide', st); const v = JSON.stringify(st), camp = S.camp.id, key = who(); clearTimeout(saving);
    // One write at a time, the newest last; a guide opened meanwhile waits for it (writing).
    return writing = new Promise(done => { saving = setTimeout(done, 200); writeNow = done; }).then(() => (chain = chain.catch(() => {}).then(async () => {
      if (row) await q(sb.from('gm_notes').update({ body: v }).eq('id', row).eq('campaign_id', camp));
      else row = (await q(sb.from('gm_notes').insert({ ...key, title: 'Guided run', body: v }).select('id').single())).id;
    })));
  };
  const change = async patch => { st = { ...st, ...patch }; mode = ''; left = null; await show(); save().catch(fail); };
  const playing = id => { // the scene being played is the same everywhere: the guide, the GM screen, the teleprompter
    if (!id || S.camp.current_node === id) return;
    S.camp.current_node = id; tell('scene', id); sb.from('campaigns').update({ current_node: id }).eq('id', S.camp.id).then(() => {});
  };
  const begin = async id => { if (['open', undefined].includes(statusOf(id))) await setProgress({ id }, { status: 'in_progress' }); };

  // A scene is done once they leave it from its last step.
  const finish = async () => { if (st.at.node && st.at.step >= run.steps.length - 1) await setProgress({ id: st.at.node }, { status: 'completed' }); };

  const spot = () => ({ at: st.at, back: st.back }), trailed = () => [...st.trail, spot()].slice(-30);
  // Moves on to a scene: from here (the scene is done), or as a detour that leads back.
  async function goTo(id, { detour = false, step = 0 } = {}) {
    if (!id) { toast('That scene is not in this campaign.', { err: true }); return; }
    if (!detour) await finish();
    playing(id); drift = null;
    await change({ at: { node: id, step }, back: detour ? [...st.back, st.at].slice(-12) : st.back, trail: trailed(), paused: null }); await begin(id);
  }
  async function goBack() {
    const at = st.back[st.back.length - 1]; if (!at) return;
    await finish();
    // ‹ Back then leads to what came before the detour, not into it again.
    const k = st.trail.findLastIndex(x => same(x.at, at));
    playing(at.node); drift = null; await change({ at, back: st.back.slice(0, -1), trail: k < 0 ? st.trail : st.trail.slice(0, k) });
  }
  // Leafing through the guide: nothing is marked as done, and a pause stays on.
  const LAST = 1e3; // (show() makes it the scene's last step)
  const beside = by => { const all = scenesInOrder(), i = all.findIndex(n => n.id === st.at.node); return i < 0 ? null : all[i + by]?.id || null; };
  const before = () => { const t = [...st.trail]; while (t.length) { const x = t.pop(); if (!x.at.node || nodes.some(n => n.id === x.at.node)) return { ...x, trail: t }; } const id = beside(-1); return id ? { at: { node: id, step: LAST }, back: [], trail: [] } : null; };
  const turnTo = async to => { playing(to.at.node); drift = null; await change(to); };
  const pageBack = () => { if (st.at.node && st.at.step > 0) return change({ at: { ...st.at, step: st.at.step - 1 } }); const to = before(); if (to) return turnTo(to); };
  const jump = (id, k) => id === st.at.node ? change({ at: { ...st.at, step: k } }) : turnTo({ at: { node: id, step: k }, back: [], trail: trailed() });

  // The page they are on is where the guide opens next time.
  async function keep() { st = ending(st); left = null; draw(); const done = save(); writeNow?.(); await done; }
  async function endHere() {
    await keep();
    if (!await (await import('./live.js')).endRunning()) toast('Your place is kept. The guide opens on this page next time.');
  }
  // Opened anew: back to where a session was last ended. Nothing is written until they move, and one tap undoes it.
  function reopen() {
    const v = st.saved; if (!v || same(v.at, st.at) || v.at.node && !nodes.some(n => n.id === v.at.node)) return;
    left = { at: st.at, back: st.back, trail: st.trail, paused: st.paused }; st = { ...st, at: v.at, back: v.back || [], trail: v.trail || [], paused: v.paused || null };
    playing(st.at.node); drift = null;
  }

  // ---- drawing
  async function show() {
    const n = ++seq, id = st.at.node;
    if (id && node?.id !== id) {
      const got = await q(sb.from('adventure_nodes').select('id,title,kind,content').eq('id', id).maybeSingle());
      if (n !== seq || !alive()) return;
      if (!got) { st = { ...st, at: { node: scenesInOrder()[0].id, step: 0 }, back: [] }; return show(); } // that scene was deleted
      node = got; run = runOf(node.content || {}, node.title);
    }
    if (id && st.at.step > run.steps.length - 1) st = { ...st, at: { ...st.at, step: run.steps.length - 1 } };
    draw();
  }
  const foes = e => foesFor(e);
  const fightLine = e => {
    const f = foes(e), d = difficulty(f.flatMap(x => Array(x.count).fill(x)), partyLevels());
    return `${f.map(x => `${x.count > 1 ? x.count + ' × ' : ''}${esc(x.name)} <span class="note">(${esc(x.hp ?? '–')} HP)</span>`).join(', ') || 'Only the party'}${d ? ` <span class="tag">${d.label} for ${partyLevels().length}</span>` : ''}`;
  };
  // An encounter with a board of its own opens it for the DM alone; the players see it when it is put on the table.
  const boardState = e => !e.board?.id ? 'gone' : table ? table.state(e.board.id) : 'shut';
  const openButton = (e, name) => boardState(e) === 'gone' ? '' : boardState(e) === 'shut' ? `<button class="primary small" data-openb="${e.board.id}" title="Only you see it until you put it on the table">🗺 ${name}</button>`
    : boardState(e) === 'open' ? `<button class="primary small" data-showb="${e.board.id}" title="Show it to the players. The party arrives in its starting place.">🎲 Put on the table</button>` : '<span class="tag ok">on the table</span>';
  const fightBox = e => `<div class="gr-fight">${boardState(e) === 'gone' ? `<button class="primary small" data-fight="${esc(e.name)}">⚔️ ${esc(e.name)}</button>` : `<b>⚔️ ${esc(e.name)}</b><div class="row">${openButton(e, 'Open this encounter')}<button class="small" data-fight="${esc(e.name)}">⚔️ Start the fight</button></div>`}<div>${fightLine(e)} <button class="small ghost ge" data-editfight="${esc(e.name)}" aria-label="Edit ${esc(e.name)}" title="Edit this fight">✎</button></div>${e.text ? `<details><summary>How it goes, and other ways through</summary><div>${text(e.text)}</div></details>` : ''}</div>`;
  // The scene's encounters, at the top of every step, so none has to be looked for.
  const encounterBar = list => {
    const own = list.filter(e => boardState(e) !== 'gone'); if (!own.length) return '';
    const rows = own.map(e => `<div class="row"><span>⚔️ ${esc(e.name)}</span>${openButton(e, 'Open encounter')}</div>`).join('');
    return `<section class="gr-enc" aria-label="Encounters in this scene">${own.length > 2 ? `<details ${encOpen ? 'open' : ''}><summary>⚔️ Encounters in this scene (${own.length})</summary>${rows}</details>` : rows}</section>`;
  };
  const counter = (c, i) => {
    const [s, f] = st.marks[st.at.node + ':' + i] || [0, 0], dots = (n, of, k) => Array.from({ length: Math.max(of, n) }, (_, j) => `<i class="${k} ${j < n ? 'on' : ''}"></i>`).join('');
    const line = (k, label, n, of) => `<div class="gr-count"><span>${label}</span><span class="gr-dots" role="img" aria-label="${n} of ${of}">${dots(n, of, k)}</span><button class="small" data-mark="${k},-1" aria-label="${label}: one less" ${n ? '' : 'disabled'}>−</button><button class="small" data-mark="${k},1" aria-label="${label}: one more">+</button></div>`;
    const end = c.fail && f >= c.fail ? 'Too many failures.' : s >= c.need ? (c.fail ? 'They did it.' : 'That is all of them.') : '';
    return `<div class="gr-ch"><b>${esc(c.name)}</b>${c.dc ? ` <span class="check">DC ${esc(c.dc)}</span>` : ''}${c.fail ? line('s', 'Successes', s, c.need) + line('f', 'Failures', f, c.fail) : line('s', 'So far', s, c.need)}${end ? `<p class="gr-end" role="status">${end}</p>` : ''}${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}</div>`;
  };
  const scenePick = () => `<div class="row"><select id="grpick" aria-label="Another scene" style="flex:1">${scenesInOrder().map(s => `<option value="${s.id}" ${s.id === st.at.node ? 'selected' : ''}>${esc(pathOf(s.id).slice(-2, -1).map(x => x.title).join(''))} › ${esc(title(s.id))}</option>`).join('')}</select><button class="small" data-pickgo>Go there</button></div>`;

  const offHtml = () => `<section class="gr-off" aria-label="Off the path"><h3>↪ They went off track</h3>
    <p class="note">Your place is kept. Wherever you go from here, one button brings you back to this step.</p>
    ${run && st.at.node && run.back ? `<div class="gr-nudge"><b>To bring them back</b><p>${text(run.back)}</p></div>` : ''}
    ${run && st.at.node && run.off.length ? `<h4>If they… <button class="small ghost ge" data-part="run.off" aria-label="Edit the ways off the path" title="Edit">✎</button></h4>${run.off.map((o, i) => { const id = idFor(o); return `<details class="x"><summary>${esc(o.if)}</summary><div><p>${text(o.do)}</p><div class="row">${id ? `<button class="small primary" data-offgo="${i}">Go to ${esc(title(id))}</button>` : ''}<button class="small" data-happened="${i}">✔ Note that this happened</button></div></div></details>`; }).join('')}` : ''}
    <h4>Somewhere else in the adventure</h4>${scenePick()}
    <h4>Somewhere of your own</h4><form class="row" id="grfree"><input name="t" maxlength="120" required placeholder="The smuggler’s cousin’s boat" aria-label="Name this detour" style="flex:1"><button class="small">Start the detour</button></form>
    <div class="row end"><button class="small" data-mode="">Close</button></div></section>`;

  // Every page of the adventure in one list, for looking ahead or putting the guide where the players really
  // are. An anchor marks the pages where a session was ended; the guide opens on the newest of them.
  const pageOptions = () => {
    const last = st.saved?.at, ended = (id, k) => st.ends?.[id + ':' + k] || same(last, { node: id, step: k });
    return (st.at.node ? '' : `<option value="" selected disabled>${esc(st.at.title || 'A detour')}</option>`) + scenesInOrder().map(s => {
      const list = (s.id === node?.id && run ? run.steps.map(x => x.title) : steps.get(s.id)) || ['First page'];
      return `<optgroup label="${esc([...pathOf(s.id).slice(-2, -1).map(x => x.title), title(s.id)].join(' › '))}">${list.map((t, k) => `<option value="${s.id}:${k}" ${s.id === st.at.node && k === st.at.step ? 'selected' : ''}>${ended(s.id, k) ? '⚓ ' : ''}${k + 1}. ${esc(t)}${same(last, { node: s.id, step: k }) ? ' (opens here)' : ''}</option>`).join('')}</optgroup>`;
    }).join('');
  };
  const pagesHtml = () => `<label class="gr-pages"><span>Go to page</span><select id="grpages">${pageOptions()}</select><small class="note">⚓ marks the pages where you ended a session.</small></label>`;
  // The names of the pages come after the guide is on screen; scenes without steps of their own need all their text.
  async function loadPages() {
    const from = () => sb.from('adventure_nodes'), got = await q(from().select('id,steps:content->run->steps').eq('campaign_id', S.camp.id).eq('kind', 'scene'));
    for (const n of got) if (n.steps?.length) steps.set(n.id, n.steps.map(x => x.title));
    const bare = got.filter(n => !n.steps?.length).map(n => n.id);
    for (let i = 0; i < bare.length; i += 50) for (const n of await q(from().select('id,title,content').in('id', bare.slice(i, i + 50)))) steps.set(n.id, runOf(n.content || {}, n.title).steps.map(x => x.title));
    const list = alive() && $('#grpages', el); if (list) list.innerHTML = pageOptions();
  }

  const nextHtml = () => {
    const seen = new Set(), ways = run.next.map(x => ({ ...x, id: idFor(x) })).filter(x => x.id && x.id !== st.at.node && !seen.has(x.id) && seen.add(x.id));
    const all = scenesInOrder(), i = all.findIndex(s => s.id === st.at.node), after = all[i + 1];
    if (!ways.length && after && !st.back.length) ways.push({ label: title(after.id), id: after.id });
    const back = st.back.length ? `<button class="primary" data-return>↩ Return to ${esc(place(st.back[st.back.length - 1]))}</button>` : '';
    return `<section class="gr-next"><h3>${back ? 'When this detour is over' : 'Where next?'} <button class="small ghost ge" data-part="run.next" aria-label="Edit the ways on" title="Edit">✎</button></h3>${back}${ways.length ? `<div class="gr-ways">${ways.map((w, k) => `<button class="${!back && k === 0 ? 'primary' : ''}" data-go="${w.id}"><span>${esc(w.label)}${w.when ? `<small>${esc(w.when)}</small>` : ''}</span><span aria-hidden="true">›</span></button>`).join('')}</div>` : back ? '' : '<p class="muted">This is the end of the adventure as written.</p>'}</section>`;
  };

  function draw() {
    if (!alive()) return;
    const free = !st.at.node, steps = free ? [] : run.steps, i = free ? 0 : Math.max(0, Math.min(steps.length - 1, st.at.step || 0)), s = steps[i], c = node?.content || {};
    const fights = c.encounters || [], fight = s?.fight && fights.find(e => e.name === s.fight), rest = fights.filter(e => !steps.some(x => x.fight === e.name));
    const from = st.back[st.back.length - 1], was = $('.grun', el)?.dataset.at, at = JSON.stringify(st.at) + !!st.paused + mode;
    const reads = !s?.read ? [] : s.read === true ? spokenOf(c) : [s.read];
    const own = !!fight && !!s.board?.id && s.board.id === fight.board?.id && boardState(fight) !== 'gone'; // (the encounter's own buttons open it)
    const board = s?.board && (table ? table.isOn(s.board) : false);
    const panelHtml = mode === 'off' ? offHtml() : '';
    el.innerHTML = `<div class="grun ${st.paused ? 'paused' : ''}" data-at="${esc(at)}">
      ${pagesHtml()}
      ${from ? `<div class="gr-bar"><span>↪ Detour from <b>${esc(place(from))}</b>${from.node ? `, step ${(from.step || 0) + 1}` : ''}</span><button class="small primary" data-return>↩ Return</button></div>` : ''}
      ${drift ? `<div class="gr-bar"><span>You opened <b>${esc(title(drift))}</b>.</span><span class="row"><button class="small" data-follow>Go there as a detour</button><button class="small" data-stay>Stay here</button></span></div>` : ''}
      ${left ? `<div class="gr-bar"><span>Opened where you last ended a session. You had gone on to <b>${esc(place(left.at))}</b>${left.at.node ? `, step ${(left.at.step || 0) + 1}` : ''}.</span><button class="small" data-goon>Go there</button></div>`
        : same(st.saved?.at, st.at) ? `<div class="gr-bar gr-kept" role="status"><span>⚓ You ended a session here. The guide opens on this page.</span></div>` : ''}
      ${st.paused ? `<section class="gr-pause"><h2>⏸ Paused</h2>
          <label class="fld"><span>A note for when you come back (only DMs see it)</span><textarea id="grnote" rows="3" maxlength="2000" placeholder="Mid-argument with the captain. The lamp is still lit.">${esc(st.paused.note || '')}</textarea></label>
          <button class="primary" data-resume>▶ Carry on</button></section>` : ''}
      ${free ? `<header><h2>${esc(st.at.title || 'A detour')}</h2><p class="note">A detour of your own. The adventure waits where you left it.</p></header>
          <label class="fld"><span>What happens here (only DMs see it)</span><textarea id="grfreenote" rows="6" maxlength="6000" placeholder="Who is here? What do they want? What will the crew remember?">${esc(st.at.notes || '')}</textarea></label>
          <div class="row"><button class="small" data-quick>⚔️ Start a fight here</button></div>
          <p class="note">Stuck? Give them one person who wants something, one thing in the way, and one reason to go back.</p>
          ${panelHtml}
          <section class="gr-next"><button class="primary" data-return>↩ Return to ${esc(place(from || {}))}</button></section>`
      : `<header><p class="note">${esc(pathOf(node.id).slice(-2, -1).map(x => x.title).join(''))}${run.time ? ` · ${esc(run.time)}` : ''}</p><div class="gr-h"><h2>${esc(title(node.id))}</h2><button class="small ghost ge" data-edithead aria-label="Edit the heading" title="Edit the title, goal and time">✎</button></div>${run.goal ? `<p class="gr-goal">🎯 ${esc(run.goal)}</p>` : ''}</header>
        ${encounterBar(fights.filter(e => e !== fight))}
        <div data-scenecards></div>
        <ol class="gr-steps" aria-label="Steps">${steps.map((x, k) => `<li><button type="button" data-step="${k}" class="${k < i ? 'done' : k === i ? 'on' : ''}" ${k === i ? 'aria-current="step"' : ''} title="${esc(x.title)}" aria-label="Step ${k + 1}: ${esc(x.title)}">${k < i ? '✓' : k + 1}</button></li>`).join('')}</ol>
        <article class="gr-step"><h3>${esc(s.title)}</h3>
          ${reads.map(t => `<div class="readaloud">${fmt(t)}</div>`).join('')}
          ${s.do ? `<div class="gr-do">${text(s.do)}</div>` : ''}
          ${s.film ? `<div class="gr-film"><button class="small" data-film>🎬 ${esc(s.film.n)}</button><span class="note">Cutscene, ${clock(s.film.s)}${st.seen?.includes(s.film.f) ? ' · ✓ shown' : ''}</span></div>` : ''}
          ${(s.board && !own) || s.show?.length ? `<div class="gr-tools">${s.board && !own ? `<button class="small ${board ? '' : 'primary'}" data-map ${board ? 'disabled' : ''}>${SAID.map}${board ? `${esc(s.board.name)} is on the table` : `Put ${esc(s.board.name)} on the table`}</button>${board && table.partyMissing() ? '<button class="small primary" data-party>👥 Put the party on it</button>' : ''}` : ''}
            ${(s.show || []).map(h => `<button class="small" data-show="${esc(h)}" ${hand.has(h) ? '' : 'disabled title="This handout is not in the campaign. Add the book’s handouts from Handouts & maps."'}>${SAID.show}Show: ${esc(h.replace(/^[A-Z][A-Z0-9 \/-]*·\s*/, ''))}</button>`).join('')}</div>` : ''}
          ${s.challenge ? counter(s.challenge, i) : ''}
          ${fight ? fightBox(fight) : ''}
          <div class="gr-edit"><button class="small ghost" data-editstep="${i}">✎ Edit this page</button><button class="small ghost" data-addmenu>➕ Add to this scene</button></div></article>
        ${addedHtml(c, hand)}
        ${i === steps.length - 1 ? nextHtml() : ''}
        ${panelHtml}
        ${rest.length ? `<details class="x"><summary>Other fights in this scene (${rest.length})</summary><div>${rest.map(fightBox).join('')}</div></details>` : ''}
        <p class="note"><button type="button" class="linkish" data-full>Open everything in this scene</button></p>`}
      <footer class="gr-foot"><button data-prev ${i || before() ? '' : 'disabled title="This is the first page"'}>‹ Back</button>${!free && i < steps.length - 1 ? `<button class="primary" data-next>Next: ${esc(steps[i + 1].title)} ›</button>` : '<span class="spacer"></span>'}
        <div class="gr-more"><button class="small" data-mode="off" aria-expanded="${mode === 'off'}" title="They went off track">↪ Off track</button>${st.paused ? '' : '<button class="small" data-pause>⏸ Pause</button>'}<button class="small" data-end title="Keep this page as the one the guide opens on next time">⚓ End session</button></div></footer></div>`;
    wire({ i, s, steps, free });
    if (!free) import('./cards.js').then(x => x.sceneStrip($('[data-scenecards]', el), node, true)).catch(e => console.warn('cards', e));
    if (was !== at) { const top = mode ? $('.gr-off', el) : null, box = el.closest('.vtt-body'); if (top) top.scrollIntoView({ block: 'nearest' }); else if (box) box.scrollTop = 0; }
  }

  function wire({ i, s, steps, free }) {
    if (node && !free) wireEdits(el, node, { step: i });
    const c = node?.content || {}, step = k => change({ at: { ...st.at, step: k } });
    const all = (sel, fn) => $$(sel, el).forEach(b => act(b, () => fn(b)));
    all('[data-step]', b => step(+b.dataset.step)); all('[data-prev]', pageBack); all('[data-next]', async () => { await step(i + 1); await begin(node.id); });
    $('#grpages', el).onchange = e => { const [id, k] = e.target.value.split(':'); jump(id, +k).catch(fail); };
    all('[data-end]', endHere); all('[data-goon]', async () => { const to = left; playing(to.at.node); await change(to); });
    all('[data-mode]', async b => { mode = mode === b.dataset.mode ? '' : b.dataset.mode; draw(); });
    all('[data-go]', b => goTo(b.dataset.go)); all('[data-return]', goBack);
    all('[data-pause]', () => change({ paused: { note: '', since: new Date().toISOString() } })); all('[data-resume]', () => change({ paused: null }));
    all('[data-follow]', () => goTo(drift, { detour: true }));
    all('[data-stay]', async () => { drift = null; playing(st.at.node); draw(); });
    all('[data-pickgo]', () => { const id = $('#grpick', el).value; if (id === st.at.node) { toast('You are already there.'); return; } return goTo(id, { detour: true }); });
    all('[data-offgo]', b => goTo(idFor(run.off[+b.dataset.offgo]), { detour: true }));
    all('[data-happened]', async b => { await setProgress({ id: node.id }, d => ({ decisions: [...(d.decisions || []), { text: run.off[+b.dataset.happened].if, at: new Date().toISOString() }] })); b.textContent = '✔ Noted'; });
    all('[data-mark]', async b => {
      const [k, by] = b.dataset.mark.split(','), key = st.at.node + ':' + i, m = [...(st.marks[key] || [0, 0])], j = k === 's' ? 0 : 1; m[j] = Math.max(0, Math.min(20, m[j] + +by));
      st = { ...st, marks: { ...st.marks, [key]: m } }; draw(); save().catch(fail); $(`[data-mark="${k},${by}"]`, el)?.focus();
    });
    all('[data-map]', () => table ? table.putBoard(forQuest(s.board)).then(draw) : toTable(forQuest(s.board))); all('[data-party]', () => table.putParty(s.board).then(draw));
    all('[data-film]', async () => cutDialog(s.film, { elsewhere: toFilm(s.film), played: () => { if (st.seen?.includes(s.film.f)) return; st = { ...st, seen: [...(st.seen || []), s.film.f] }; draw(); save().catch(fail); } }));
    all('[data-show]', b => showTable(hand.get(b.dataset.show)));
    all('[data-fight]', async b => {
      const e = (c.encounters || []).find(x => x.name === b.dataset.fight);
      if (boardState(e) !== 'gone') { if (!table) return toTable(null, '7ds-run-fight', e.board.id); if (await table.run(e.board.id)) return draw(); }
      return launch(e.name, { pcs: true, foes: foes(e), node: node.id, notes: e.text || '', rewards: e.rewards || {}, board: e.board }, () => begin(node.id));
    });
    all('[data-openb]', b => table ? table.openBoard(b.dataset.openb).then(draw) : toTable(null, '7ds-open-board', b.dataset.openb));
    all('[data-showb]', b => table.show(b.dataset.showb).then(draw));
    const enc = $('.gr-enc details', el); if (enc) enc.ontoggle = () => { encOpen = enc.open; };
    all('[data-quick]', () => launch(st.at.title || 'A detour', { pcs: true, foes: [] }));
    all('[data-full]', async () => { if (table) table.openScene(); else location.hash = route('adventure', node.id); });
    const f = $('#grfree', el); if (f) f.onsubmit = e => { e.preventDefault(); change({ at: { title: f.t.value.trim() || 'A detour', notes: '' }, back: [...st.back, st.at].slice(-12), trail: trailed() }).catch(fail); };
    const typed = (sel, put) => { const t = $(sel, el); if (t) t.oninput = () => { put(t.value); save().catch(fail); }; };
    typed('#grnote', v => { st = { ...st, paused: { ...st.paused, note: v } }; }); typed('#grfreenote', v => { st = { ...st, at: { ...st.at, notes: v } }; });
  }

  // From its own page the map opens at the tabletop, with this guide beside it.
  const forQuest = b => ({ ...b, quest: questOf(st.at.node) }); // (a map that has no board yet gets one in its quest's folder)
  const toTable = async (board, key, id) => { if (key) sessionStorage.setItem(key, id); sessionStorage.setItem('7ds-guide-board', JSON.stringify(board)); location.hash = route('table'); };
  const toFilm = film => () => { sessionStorage.setItem('7ds-guide-board', 'null'); sessionStorage.setItem('7ds-guide-film', JSON.stringify(film)); location.hash = route('table'); };
  async function showTable(h) {
    if (!h) return;
    if (table) return table.showHandout(h);
    await q(sb.rpc('vtt_spotlight', { p_campaign: S.camp.id, p_handout: h })); toast('Showing it at the table.');
  }

  // ---- loading, and following the other windows
  el.innerHTML = '<div class="loading">Loading…</div>';
  const [tree, pg, hs, saved, going] = await Promise.all([loadTree(), q(sb.from('adventure_nodes').select('id,page:content->page,source:content->>source').eq('campaign_id', S.camp.id).eq('kind', 'scene')),
    q(sb.from('handouts').select('id,title').eq('campaign_id', S.camp.id).order('created_at')), loadState(), sitting()]);
  if (!alive()) return null;
  nodes = tree.nodes; pages = pg; row = saved.id; for (const h of hs) if (!hand.has(h.title)) hand.set(h.title, h.id);
  const order = scenesInOrder();
  if (!order.length) { el.innerHTML = `<div class="empty"><p>The guided run needs an adventure with scenes.</p><a class="btn primary" href="${route('adventure')}">Load or write an adventure</a></div>`; return null; }
  const cur = S.camp.current_node, here = order.some(n => n.id === cur) ? cur : null;
  st = saved.v || fresh(here || order[0].id);
  if (saved.v && here && st.at.node && here !== st.at.node) drift = here;
  if (!going) reopen();
  // Ended from the table's bar before moving on from the page it opened on: the place they had got to stays too.
  panel = { alive, keep: () => left ? null : keep() };
  // A scene was changed in an editor, here or in another window. A new or moved page is the one they are on now.
  onEdit(el, async id => { try {
    const [t, hs] = await Promise.all([loadTree(), q(sb.from('handouts').select('id,title').eq('campaign_id', S.camp.id).order('created_at'))]); if (!alive()) return;
    nodes = t.nodes; hand = new Map(); for (const h of hs) if (!hand.has(h.title)) hand.set(h.title, h.id); if (id === node?.id) node = null; if (scenesInOrder().length) await show(); loadPages().catch(e => console.warn(e));
  } catch (x) { fail(x); } });
  const stepped = e => alive() ? st.at.node === e.detail.node && change({ at: { ...st.at, step: e.detail.step } }).catch(fail) : removeEventListener('7ds-step', stepped); addEventListener('7ds-step', stepped);
  await show(); loadPages().catch(e => console.warn(e)); // (without them the list still opens every scene)
  const moved = id => { if (!alive() || !order.some(n => n.id === id)) return; drift = id && st.at.node && id !== st.at.node ? id : null; draw(); };
  const stop = on('win:guide', v => { if (!alive()) return stop(); if (!good(v)) return; const typing = el.contains(document.activeElement) && document.activeElement.matches('textarea,input'); st = good(v); left = null; drift = null; if (!typing) show().catch(fail); });
  const stopScene = on('win:scene', id => alive() ? setTimeout(() => moved(id), 150) : stopScene());
  const local = e => alive() ? moved(e.detail) : removeEventListener('7ds-scene', local); addEventListener('7ds-scene', local);
  // A window left open since the last session is opened anew too.
  const woke = () => { if (!alive()) return document.removeEventListener('visibilitychange', woke); if (document.hidden || !st.saved || left || !sits.has(sitKey()) || sat(sitKey())) return; sits.delete(sitKey()); reopen(); show().catch(fail); };
  document.addEventListener('visibilitychange', woke);
  return { redraw: () => { if (alive() && !(el.contains(document.activeElement) && document.activeElement.matches('textarea,input,select'))) draw(); } };
}

export async function guidedPage(m) {
  m.innerHTML = `<div class="pagehead"><div><h1>Guided run</h1><p>The adventure one step at a time. Pause it, or follow the players anywhere and come back to the same step. <b>⚓ End session</b> keeps the page you are on for next time.</p></div><div class="row"><a class="btn primary" id="grtable" href="${route('table')}">⚓ Run it beside the map</a><a class="btn" href="${route('adventure')}">Adventure guide</a></div></div><section class="card gr-page"></section>`;
  $('#grtable', m).onclick = () => sessionStorage.setItem('7ds-guide-board', 'null');
  await guidedPanel($('.gr-page', m));
}
