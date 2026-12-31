// Virtual tabletop. The DM prepares map boards (from the book's player maps, a handout or an upload),
// places tokens, draws a grid and reveals the map through fog. One board at a time is "on the table":
// players see it live, move their own token, ping spots and get handouts the DM shows to everyone.
// The server decides what each player can see (vtt_* tables and policies).
import { SITE_MODELS } from './sitemodels.js';
import { filmDialog, cutDialog, filmIn, filmOn, filmOff } from './intro.js';
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, on, route, isGM, keptFile, fileUrl, siteFile, uploadFile, hydrateFiles, fmt, confirmBox } from './core.js';
import { toolsPanel } from './tools.js';
import { setChrome } from './main.js';
import { bookSort } from './booksort.js';
import { landPath, ownLand, unpackLand } from './land3d.js';
import { turnBar } from './turnbar.js';
import { fightTable, tokenLabel } from './fight.js';
import { diceBox } from './dicebox.js';
import { makeRoom } from './makeroom.js';
import { openScreen, hasAssistant } from './screenwin.js';
import { showMenu, closeMenu, place } from './menu.js';
import { askItem } from './askgm.js';
import { seaPlay } from './seaplay.js';
import { storyFights, fightArgs } from './storyfights.js';
import { GROUNDS, GROUND_KINDS } from './grounds.js';
import { boardFolder, boardShort, playerTitle, questBoard } from './boardnames.js';
import { readHref, readLink } from './popout.js';
import { tumble } from './throw.js';
import { hereButton, wireHere, windowsHere } from './online.js';
import { changeList, difference, same, wordFor } from './undo.js';
import { lighter, modelLoader } from './glb.js';
import { pointing, heard, step } from './pointing.js';
export { lighter };

const isSlim = path => /\.slim\.glb$/.test(path || ''), slimPath = path => path.replace(/\.glb$/, '.slim.glb'); // (a model already made lighter, slim.js)
const PARTY_START = 'Party start'; // (boardmake.js puts this marker down)
const COLORS = { pc: '#2b6cb0', npc: '#2f855a', monster: '#9b2c2c', marker: '#b7791f' };
let st = null; // page state
// The DM's buttons along the left of the map. Each opens its list over the map; pressing it again closes it.
const TABS = [['guide', '🧭', 'Guide'], ['scene', '📖', 'Scene'], ['party', '👥', 'Party'], ['enc', '⚔️', 'Fight'], ['sea', '⛵', 'Sea'], ['boards', '🗺', 'Boards'], ['tokens', '♟', 'Tokens'], ['models', '🧊', 'Models'], ['handouts', '🖼', 'Handouts'], ['notes', '📝', 'Notes'], ['sound', '🔊', 'Sound']];

export async function tablePage(m) {
  const gm = isGM();
  setChrome({ nav: false, campName: S.camp.name, full: true, trail: [[S.camp.name, route('home')], ['The table', route('table')]] });
  m.classList.add('full');
  if (st) { st.pt.stop(); cancelAnimationFrame(st.gliding); st.t3?.close(); st.t3 = null; st.sea?.close(); st.ro?.disconnect(); } // drawn again without leaving: drop the old 3D view
  st = { m, gm, boards: [], board: null, tokens: [], state: null, editId: null, tool: 'move', rt: null, mapUrl: '', lastSpot: null, zoom: 1, props: [], models: [], shared: [], selProp: null, view3d: false, t3: null, cursors: new Map(), ...liveState() };
  const my = st; my.pt = myPointer(my);
  m.innerHTML = `<div class="vtt ${gm ? 'gm' : 'player'}">
   <section class="vtt-stage" aria-label="Map">
     <div class="vtt-bar">${gm ? `<a class="btn small" href="${route('home')}" title="Leave the table">‹ <span class="lbl2">Leave table</span></a><button class="small" id="vsession" hidden></button>` : ''}<b id="vtitle">The table</b>${gm ? '<button class="small primary" id="vrun" hidden></button><button class="small" id="vput" hidden></button>' : ''}<span id="vlive"></span>${hereButton()}<span class="spacer"></span>
       ${gm ? `<div class="seg" role="group" aria-label="Tool"><button data-tool="move" class="on" title="Move tokens">✋ <span class="lbl">Move</span></button><button data-tool="reveal" title="Drag to reveal part of the map">☀ <span class="lbl">Reveal</span></button><button data-tool="cover" title="Drag to hide part of the map again">☁ <span class="lbl">Hide</span></button><button data-tool="ping" title="Click to mark a spot for everyone">📍 <span class="lbl">Ping</span></button><button class="vpoint" data-tool="point" title="Show everyone where you point: hold F and move the mouse, or press this and drag on the map">👉 <span class="lbl">Point</span></button><button data-tool="crop" title="Drag a box: players see only that part of the map">✂️ <span class="lbl">Crop view</span></button></div><span class="seg" id="vfogshape" hidden role="group" aria-label="Fog shape"><button data-shape="box" class="on" title="Drag a box">▭ <span class="lbl">Box</span></button><button data-shape="brush" title="Paint freely, like an eraser (Reveal) or a brush (Hide)">🖌 <span class="lbl">Brush</span></button><label class="vbsize" title="Brush size"><span class="sr">Brush size</span><input type="range" id="vbsize" min="1" max="20" value="4" aria-label="Brush size"></label></span>`
         : `<button class="small" data-tool="ping" title="Click the map to mark a spot for everyone">📍 <span class="lbl">Ping</span></button><button class="small vpoint" data-tool="point" title="Show everyone where you point: hold F and move the mouse, or press this and drag on the map">👉 <span class="lbl">Point</span></button>${!gm ? `<a class="btn small" id="vleave" href="${route('home')}">‹ Leave</a>` : ''}`}
       ${gm ? '<button class="small" id="vrot" hidden title="Turn the map a quarter turn clockwise for everyone (fog, crop and tokens turn with it)">↻ <span class="lbl">Rotate</span></button><button class="small" id="vwhole" hidden title="Switch between the cropped part and the whole map">🗺 Whole map</button><button class="small" id="vprev" aria-pressed="false" title="See the map the way players see it">👁 <span class="lbl">Preview as players</span></button>' : ''}
       ${gm ? '<button class="small" id="vcards" title="Creatures, people, items, techniques and Godshards to hand to a player, and random loot">🃏 <span class="lbl">Cards</span></button>' : ''}
       ${gm ? '<button class="small" id="vscreen" title="Your own reference screen, in a window you can put on another monitor">🖥 <span class="lbl">GM screen</span></button>' : ''}
       ${gm ? '<button class="small" id="vfilm" title="Play the intro film or a cutscene for everyone at the table">🎬 <span class="lbl">Films</span></button>' : ''}
       <button class="small" id="v3d" aria-pressed="false" title="Show the table in 3D">🧊 3D</button>
       <button class="small" id="zout" aria-label="Zoom out">−</button><button class="small" id="zin" aria-label="Zoom in">+</button><button class="small" id="vfs" aria-pressed="false" title="Fill the whole screen with the table">⛶ <span class="lbl">Full screen</span></button></div>
     ${gm ? '<div class="fstrip" id="vfight" role="group" aria-label="Turn order" hidden></div>' : '<div class="turnbar" id="vturn" hidden></div>'}
     <div class="vtt-map">
       <div class="vtt-scroll" id="vscroll"><div class="vtt-board" id="vboard"></div></div>
       <div class="vtt-3d" id="v3dwrap" hidden></div>
       ${gm ? `<nav class="vtt-tabs" aria-label="Table lists">${TABS.map(([k, i, l]) => `<button type="button" data-tab="${k}" aria-expanded="false"><span aria-hidden="true">${i}</span>${l}</button>`).join('')}</nav>
       <section class="vdice" id="vdice" aria-label="Dice"></section>
       <section class="fcard" id="vcard" aria-label="Creature" hidden></section>` : ''}
     </div>
     <div class="vtt-view" id="vview" hidden role="region" aria-label="Handout"></div>
   </section>
   ${gm ? '' : `<section class="vtt-chat vtt-tools" aria-label="Dice, sheet and handouts">
     <nav class="tabs vtt-rtabs" role="tablist"><a href="#" data-rt="dice" class="on" role="tab">🎲 Dice</a><a href="#" data-rt="sheet" role="tab">🧑 My sheet</a><a href="#" data-rt="hand" role="tab">🖼 Handouts</a></nav>
     <div class="vtt-rpane" data-pane="dice"><div id="vtools" class="vtt-toolbox"></div></div>
     <div class="vtt-rpane" data-pane="sheet" hidden></div><div class="vtt-rpane vtt-hand" data-pane="hand" hidden></div>
   </section>`}
  </div>`;
  // Chat is in the docked bar along the bottom. Players have a column of play tools; the DM's dice float over the map.
  if (gm) st.dice = diceBox($('#vdice', m));
  else toolsPanel($('#vtools', m), ['dice']);
  if (gm) $('#vwhole', m).onclick = () => { st.gmWhole = !st.gmWhole; layout(); };
  wireHere(m);
  if (gm) act($('#vrot', m), rotateBoard);
  if (gm) act($('#vcards', m), async () => (await import('./cards.js')).cardsWindow());
  if (gm) act($('#vscreen', m), openScreen);
  if (gm) $('#vfilm', m).onclick = filmDialog;
  filmOn(payload => st?.rt?.send({ type: 'broadcast', event: 'film', payload }));
  $$('[data-tool]', m).forEach(b => b.onclick = () => pickTool(st.tool === b.dataset.tool && (!gm || b.dataset.tool === 'point') ? 'move' : b.dataset.tool));
  holdToPoint($('.vpoint', m));
  if (gm) {
    st.fogShape = localStorage.getItem('7ds-vtt-fogshape') === 'brush' ? 'brush' : 'box';
    $('#vbsize', m).value = +localStorage.getItem('7ds-vtt-brush') || 4;
    $$('[data-shape]', m).forEach(b => b.onclick = () => { st.fogShape = b.dataset.shape; localStorage.setItem('7ds-vtt-fogshape', st.fogShape); fogBar(); });
    $('#vbsize', m).oninput = e => localStorage.setItem('7ds-vtt-brush', e.target.value);
  }
  if (gm) $('#vprev', m).onclick = () => { st.preview = !st.preview; const b = $('#vprev', m); b.setAttribute('aria-pressed', st.preview); b.classList.toggle('primary', st.preview); m.querySelector('.vtt').classList.toggle('previewing', st.preview); draw(); };
  act($('#v3d', m), () => toggle3d(!st.view3d));
  $('#v3dwrap', m).addEventListener('pointermove', e => my.pt.at(e.clientX, e.clientY));
  $('#v3dwrap', m).addEventListener('pointerleave', () => my.pt.at(null));
  $('#vfs', m).onclick = () => fullScreen(!document.body.classList.contains('vtt-app'));
  act($('#zin', m), () => { st.zoom = Math.min(4, st.zoom * 1.25); layout(); });
  act($('#zout', m), () => { st.zoom = Math.max(0.4, st.zoom / 1.25); layout(); });
  if (gm) act($('#vrun', m), () => runFight(fightOn(st.board?.id)));
  if (gm) act($('#vput', m), () => st.board && (st.state.board_id === st.board.id ? takeOff() : goToBoard(st.board.id)));
  if (gm) $$('[data-tab]', m).forEach(a => a.onclick = () => (isOpen(a.dataset.tab) ? closeTab : openTab)(a.dataset.tab));
  else $$('[data-rt]', m).forEach(a => a.onclick = e => { e.preventDefault(); rtab(a.dataset.rt); });
  document.removeEventListener('click', openHere); document.addEventListener('click', openHere);
  st.sea = seaPlay(seaTable(st));
  if (localStorage.getItem('7ds-vtt-3d') === '1') { import('./table3d.js').catch(() => {}); import('../../vendor/three-3d.js').catch(() => {}); } // the 3D view follows the lists: fetch it meanwhile
  await reload();
  if (gm) {
    st.room = makeRoom(m, { docked: makeWay, changed: tabsLit });
    let was = []; try { was = JSON.parse(localStorage.getItem(OPEN_KEY)) || []; } catch { /* unreadable: none */ }
    if (innerWidth > 900) was.filter(t => st.room.undocked(t)).forEach(openTab); // undocked windows are where they were left
    const guided = sessionStorage.getItem('7ds-guide-board'); sessionStorage.removeItem('7ds-guide-board'); // sent here by the guided run, maybe with a map to open
    const reel = sessionStorage.getItem('7ds-guide-film'); sessionStorage.removeItem('7ds-guide-film'); if (reel) cutDialog(JSON.parse(reel)); // or a cutscene to show
    const toOpen = sessionStorage.getItem('7ds-open-board'); sessionStorage.removeItem('7ds-open-board'); // or with an encounter's board to look at
    if (toOpen) { if (st.boards.some(b => b.id === toOpen)) openBoard(toOpen).catch(fail); else toast('That board is gone.', { err: true }); }
    const toRun = sessionStorage.getItem('7ds-run-fight'); sessionStorage.removeItem('7ds-run-fight'); // sent here to run a fight on its board
    const mine = st, refight = () => st === mine ? loadFights().catch(e => console.warn(e)) : removeEventListener('7ds-node', refight); // a fight was changed in the guide
    addEventListener('7ds-node', refight); on('win:node', refight);
    loadFights().then(() => { const x = toRun && fightOn(toRun); if (x) return runFight(x); if (toRun) toast('That board is gone. Start the fight from the Fight list instead.', { err: true }); }).catch(fail);
    const newFor = sessionStorage.getItem('7ds-new-board'); sessionStorage.removeItem('7ds-new-board'); // or to make a board for a quest
    const design = sessionStorage.getItem('7ds-board-design'); sessionStorage.removeItem('7ds-board-design'); // sent here by a board link from the GM assistant
    if (guided) { openTab('guide'); const b = JSON.parse(guided); if (b) putBoard(b).catch(fail); }
    else if (design) newDesign(design).catch(fail);
    else if (newFor) { openTab('boards'); landDialog(null, newFor); }
    else if (toRun) { /* the board comes up once the fights are known */ }
    else if (st.early) openTab(st.early);
    else if (!st.board) openTab('boards'); // nothing to look at yet: start with the list of maps
  }
  if (gm) startFight().catch(fail);
  if (gm) import('./live.js').then(l => { const my = st; return l.sessionButton($('#vsession', m), s => { my.session = s; if (st === my) objectives(); }); }).catch(fail);
  tellPointing();
  connect().catch(fail); loadFigures().catch(console.warn); loadShared().catch(console.warn);
  if (!gm) turnBar($('#vturn', m)).catch(fail);
  if (localStorage.getItem('7ds-vtt-3d') === '1' && !st.view3d) toggle3d(true);
  addEventListener('resize', layout);
  addEventListener('keydown', panKey); addEventListener('keyup', panKey); addEventListener('blur', panStop); addEventListener('keydown', pointKey); addEventListener('keyup', pointKey); addEventListener('blur', pointStop); addEventListener('pointerup', pointUp); addEventListener('pointercancel', pointUp); addEventListener('keydown', turnKey); addEventListener('keydown', undoKey);
  // The map fits the space it has; buttons wrapping onto another row (or full screen) change that space.
  let raf = 0; st.ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => layout()); }); st.ro.observe($('#vscroll', m));
  addEventListener('resize', () => st?.fitView?.());
}

// ------------------------------------------------------------------ data
// Everything is loaded once when the table opens. After that, each change brings its own row (or, for
// deletions and hidden pieces, asks for that one list again), so a moved chair doesn't make everyone
// fetch every board and model again.
//   rev      counts changes per list, so an answer that a newer change has overtaken is asked for again
//   applied  the newest answer used per list, so an older one arriving late is dropped
//   saved    each row as the server last had it (the lists themselves change while a piece is dragged)
//   changes  what this person changed, for Ctrl+Z (undo.js)
//   wrote    when this person last changed a row here: the server's echo waits until they are done with it
const liveState = () => ({ rev: {}, applied: {}, asks: 0, wrote: new Map(), held: new Map(), heldT: 0, want: new Set(), wantT: 0, wantBoards: new Set(), boardSaves: 0, modelsLoaded: false, askedModels: new Set(), hiddenAt: 0, saved: { tokens: new Map(), props: new Map(), boards: new Map() }, changes: changeList(), undoing: Promise.resolve() });
const LISTS = ['state', 'boards', 'tokens', 'props', 'sea'];
const bump = (part, my = st) => { my.rev[part] = (my.rev[part] || 0) + 1; };
const tableSig = () => JSON.stringify([st.state, st.boards, st.board?.id, st.tokens, st.props, !!st.sea?.state()]);

// Loads the named lists (all by default; the models only the first time) and draws. quiet = draw
// only if something turned out different. Resolves to whether anything was drawn.
async function reload(parts = LISTS, { quiet = false } = {}) {
  const cid = S.camp.id, my = st, n = ++my.asks, need = new Set(parts), rev = { ...my.rev }, before = quiet && tableSig();
  if (my.gm && !my.modelsLoaded) need.add('models');
  const use = (part, rows, set) => { if (n < (my.applied[part] || 0)) return; my.applied[part] = n; set(rows); if ((my.rev[part] || 0) !== (rev[part] || 0)) later(part); };
  // The DM's boards and models don't depend on what is on the table, so they are asked for right away.
  const allBoards = my.gm && need.has('boards') ? q(sb.from('vtt_boards').select('*').eq('campaign_id', cid).order('sort').order('created_at')) : null;
  const allModels = my.gm && need.has('models') ? q(sb.from('vtt_models').select('*').eq('campaign_id', cid).order('name')).catch(() => null) : null;
  allBoards?.catch(() => {}); // (a failure shows below, where it is used)
  if (need.has('state')) {
    const row = (await q(sb.from('vtt_state').select('*').eq('campaign_id', cid).maybeSingle())) || { campaign_id: cid, board_id: null, spotlight: null };
    if (st !== my) return false;
    use('state', row, x => { st.state = x; });
  }
  if (need.has('boards')) {
    const table = st.state.board_id;
    const rows = st.gm ? bookSort(await allBoards)
      : table ? await q(sb.from('vtt_boards').select('*').eq('id', table)) : [];
    if (st !== my) return false;
    use('boards', rows, x => { st.boards = x; keepRows('boards', x); });
  }
  if (st.gm) { if (!st.editId || !st.boards.some(b => b.id === st.editId)) st.editId = st.state.board_id || st.boards[0]?.id || null; }
  else st.editId = st.boards[0]?.id || null;
  const board = st.board = st.boards.find(b => b.id === st.editId) || null;
  if (board?.id !== my.pieces) { // another board: its pieces are always loaded, and answers about the old one no longer count
    my.pieces = board?.id; st.tokens = []; st.props = []; my.applied.tokens = my.applied.props = 0; need.add('tokens').add('props').add('sea');
  }
  const get = (part, ask) => need.has(part) ? ask() : null;
  if (board?.map_path) keptFile(board.map_path).catch(() => {}); // the map comes along with the pieces
  const [tokens, props, models] = await Promise.all([
    get('tokens', () => board ? q(sb.from('vtt_tokens').select('*').eq('board_id', board.id).order('created_at')) : []),
    // 3D: scenery on this board. The DM has the whole model list; players get only what is in play.
    get('props', () => board ? q(sb.from('vtt_props').select('*').eq('board_id', board.id).order('created_at')).catch(() => null) : []),
    allModels]);
  if (st !== my) return false;
  if (models) { st.models = models; my.modelsLoaded = true; }
  if (st.board?.id !== board?.id) return false; // moved to another board meanwhile: a newer reload has it
  if (tokens) use('tokens', tokens, x => { st.tokens = x; keepRows('tokens', x); });
  if (props) use('props', props, x => { st.props = x; keepRows('props', x); });
  if (st.selProp && !st.props.some(p => p.id === st.selProp)) st.selProp = null;
  await missingModels();
  if (need.has('sea')) { await my.sea?.load(); if (st !== my || st.board?.id !== board?.id) return false; } // open water with ships on it?
  // The first time, this waits for the whole map. If the table was closed or moved to another board
  // meanwhile, a newer reload has taken over and this one stops here.
  const path = st?.board?.map_path, mapUrl = path ? await keptFile(path) : '';
  if (st !== my || st.board?.id !== board?.id || st.board?.map_path !== path) return false;
  const newMap = st.mapUrl !== mapUrl; st.mapUrl = mapUrl;
  if (st.lastSpot === null) st.lastSpot = (st.state.spotlight_at || '') + JSON.stringify(st.state.spotlight_crop || null);
  if (quiet && !newMap && tableSig() === before) return false;
  if (need.has('state') || need.has('boards') || newMap) draw();
  else if (need.has('tokens')) drawTokens(); // (refreshes the 3D pieces too)
  else st.t3?.update('pieces');
  return true;
}

// Loads the models that pieces on this board use and this browser doesn't know yet.
async function missingModels() {
  const my = st, known = new Set(st.models.map(x => x.id));
  const ids = [...new Set([...st.tokens, ...st.props].map(x => x.model_id))].filter(id => id && !known.has(id) && !st.askedModels.has(id));
  ids.forEach(id => my.askedModels.add(id));
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50), rows = await q(sb.from('vtt_models').select('*').in('id', part)).catch(() => null);
    if (!rows) part.forEach(id => my.askedModels.delete(id)); // no answer: ask again next time
    else for (const row of rows) if (!my.models.some(x => x.id === row.id)) my.models.push(row);
  }
}

// The site's owner lends every GM the models of their own campaign. Their ids work wherever a model id is
// saved: the server puts the campaign's own row for that model in its place, and makes it the first time.
async function loadShared() {
  const my = st; if (!my.gm) return;
  const rows = await q(sb.rpc('shared_models', { p_campaign: S.camp.id })).catch(() => []);
  if (st !== my || !rows?.length) return;
  my.shared = rows.map(x => ({ ...x, shared: true })); livePanel('models', 'tokens', 'sea');
}
// Every model there is to choose from or to draw: the campaign's own, then the lent ones it has no row for yet.
function everyModel(my = st) {
  if (!my.shared.length) return my.models;
  const c = my.every; if (c && c.own === my.models && c.n === my.models.length && c.shared === my.shared) return c.all;
  const have = new Set(my.models.map(x => x.path)), all = [...my.models, ...my.shared.filter(x => !have.has(x.path))].sort((a, b) => a.name.localeCompare(b.name));
  my.every = { own: my.models, n: my.models.length, shared: my.shared, all }; return all;
}
// A lent model stays findable by its own id after the campaign has its row (a piece just saved here has it for a moment).
const modelById = id => st.models.find(x => x.id === id) || st.shared.find(x => x.id === id);

// The figures players made on their character sheets (figure.js). The server hands out only those of
// characters in this campaign.
async function loadFigures() {
  const my = st, who = S.party.filter(p => p.char_id).map(p => p.user_id); if (!who.length) return;
  const rows = await q(sb.from('figures').select('owner,char_id,path,turn').in('owner', who)).catch(() => []);
  if (st !== my) return;
  my.figures = new Map(rows.map(r => [r.owner + '/' + r.char_id, { id: 'fig:' + r.path, turn: r.turn }]));
  showPieces('tokens'); livePanel('tokens');
}
const figureFor = user => { const p = S.party.find(x => x.user_id === user); return p?.char_id && st.figures?.get(user + '/' + p.char_id) || null; };
// The figure that stands on a token: only a player character's, and only when the DM gave it no model.
const figureOf = t => t.kind === 'pc' && t.member_user && !t.model_id && t.own_figure !== false ? figureFor(t.member_user) : null;

// Some tokens only name a place: the label floats above the spot and no token stands there. The DM
// chooses that per token (label_only); untouched, it goes for markers without a 3D model.
const usualLabel = (kind, model) => kind === 'marker' && !model;
const labelOnly = t => t.label_only ?? usualLabel(t.kind, t.model_id);

// Asks for lists (or 'all'), or for one board, shortly: changes that come together are fetched once.
function later(part, boardId, wait = 150) {
  const my = st; if (!my) return;
  if (boardId) my.wantBoards.add(boardId); else if (part === 'all') LISTS.forEach(x => my.want.add(x)); else my.want.add(part);
  clearTimeout(my.wantT);
  my.wantT = setTimeout(async () => {
    if (st !== my || !my.m.isConnected) return;
    const parts = [...my.want], boards = parts.includes('boards') ? [] : [...my.wantBoards]; my.want.clear(); my.wantBoards.clear();
    try {
      let drawn = false;
      if (parts.length) drawn = await reload(parts, { quiet: true });
      for (const id of boards) if (st === my) drawn = await freshBoard(id) || drawn;
      if (st === my && (drawn || parts.includes('models'))) livePanel(...(LISTS.every(x => parts.includes(x)) ? [] : ['boards', 'tokens', 'models', 'handouts']));
    } catch (x) { fail(x); }
  }, wait);
}
// One board changed. Its fog can be too big to arrive with the change, so the row is fetched.
// Resolves to whether the DM's side panel should follow.
async function freshBoard(id) {
  const my = st, rev = my.rev.boards || 0;
  if (!st.gm && id !== st.board?.id) return false;
  if (my.boardSaves) { later('', id, 300); return false; } // still saving a change made here
  const row = await q(sb.from('vtt_boards').select('*').eq('id', id).maybeSingle());
  if (st !== my) return false;
  if ((my.rev.boards || 0) !== rev) { later('', id); return false; }
  if (row) keepRow('boards', row);
  const old = st.boards.find(b => b.id === id);
  if (!row || (!old && !st.board)) return reload();
  if (!old) { if (st.gm) st.boards = bookSort([...st.boards, row]); return st.gm; }
  const diff = Object.keys(row).filter(k => k !== 'updated_at' && JSON.stringify(row[k]) !== JSON.stringify(old[k]));
  Object.assign(old, row);
  if (!diff.length) return false;
  if ('map_path' in row && diff.includes('map_path') && st.gm) st.boards = bookSort(st.boards);
  if (old === st.board) {
    if (diff.every(k => k === 'reveals' || k === 'fog')) drawFog();
    else {
      if (diff.includes('map_path')) { const url = row.map_path ? await keptFile(row.map_path) : ''; if (st !== my || st.board !== old || old.map_path !== row.map_path) return false; st.mapUrl = url; }
      draw();
    }
  }
  return diff.some(k => k !== 'reveals');
}
// Saves a change to a board; the server's echo of it waits until the save is done.
async function saveBoard(id, row, into) {
  const my = st, save = noted('boards', id, row, into); my.boardSaves++; bump('boards', my);
  try { return await save(q(sb.from('vtt_boards').update(row).eq('id', id))); } finally { my.boardSaves--; bump('boards', my); }
}
// Saves a change to a token or scenery piece. Players go through the server's own checks, which let them
// move or turn their token. into: see noted().
const HOLD = 600;
async function savePiece(part, id, row, into) {
  const my = st, save = noted(part, id, row, into), mark = () => { my.wrote.set(id, Date.now()); bump(part, my); };
  mark();
  try { return await save(q(my.gm ? sb.from('vtt_' + part).update(row).eq('id', id) : 'turn' in row ? sb.rpc('vtt_turn', { p_token: id, p_turn: row.turn }) : sb.rpc('vtt_move', { p_token: id, p_x: row.x, p_y: row.y }))); }
  finally { mark(); if (part === 'props' && ('x' in row || 'turn' in row) && my.sea?.isShip(id)) my.sea.dropped(id).catch(fail); if (part === 'props' && 'hidden' in row && my.sea?.isShip(id)) my.sea.vis(id, row.hidden).catch(fail); } // whoever is aboard comes along
}

// ------------------------------------------------------------------ undo
// Ctrl+Z (Cmd+Z on a Mac) takes back this person's newest change on the board they are looking at. What
// someone else has changed again since is left alone. Not in the list: battles at sea and fights (they keep
// their own turn order), putting boards on the table, and making or deleting whole boards.
function keepRow(part, row) { st.saved[part].set(row.id, { ...row }); }
function keepRows(part, rows) { st.saved[part] = new Map(rows.map(r => [r.id, { ...r }])); }
const newChange = (name, steps = []) => st.changes.add({ board: st.board?.id, name, steps, saves: [] });
const pieceName = (part, id) => { const x = st[part].find(o => o.id === id); return part === 'tokens' ? x?.label || 'a token' : modelShort(modelById(x?.model_id)?.name || 'a model'); };
const boardWord = row => 'reveals' in row || 'fog' in row ? 'the fog' : 'grid' in row ? 'the grid' : 'crop' in row && !('map_path' in row) ? 'the crop' : 'changing the board';
// Notes a change that is about to be saved. into: the change it is part of, when one action touches several
// pieces; false when Ctrl+Z should not take it back. Resolves to what goes round the saving.
function noted(part, id, row, into) {
  const my = st, was = my.saved[part].get(id), d = was && difference(was, row); if (was) Object.assign(was, row);
  if (!d || into === false) return p => p;
  const step = { part, id, ...d }, c = into || newChange(part === 'boards' ? boardWord(d.after) : `${wordFor(d.after)} ${pieceName(part, id)}`);
  if (part === 'boards') c.board = id;
  c.steps.push(step);
  return async p => { c.saves.push(p); try { return await p; } catch (x) { c.steps = c.steps.filter(y => y !== step); throw x; } };
}
// Puts pieces on the board and takes them off, so that both can be undone.
async function addPieces(part, rows, name) {
  const my = st, got = await q(sb.from('vtt_' + part).insert(rows, { defaultToNull: false }).select());
  if (st === my) newChange(name || `adding ${got[0].label || modelShort((modelById(got[0].model_id) || modelById(rows[0].model_id))?.name || 'a model')}`, [{ part, added: got.map(x => x.id) }]).board = got[0].board_id;
  return got;
}
async function removePiece(part, id) {
  const my = st, row = my.saved[part].get(id), name = `removing ${pieceName(part, id)}`;
  await q(sb.from('vtt_' + part).delete().eq('id', id)); if (st !== my) return;
  if (row) newChange(name, [{ part, removed: [{ ...row }] }]).board = row.board_id;
  sync(part); if (st.selProp === id) st.selProp = null; await reload([part]);
}
function undoKey(e) {
  if (e.key?.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !st?.board || st.preview || $('#dlg[open]')) return;
  const t = e.target;
  if (t?.isContentEditable || t?.matches?.('textarea, input:not([type=range], [type=checkbox], [type=radio], [type=color], [type=file])')) return; // there it undoes typing
  e.preventDefault(); if (e.repeat || st.drag || st.stroke) return;
  const my = st; closeMenu(); my.undoing = my.undoing.then(() => { if (st === my) return undo(); }).catch(fail);
}
async function undo() {
  const my = st; for (const x of [...my.turning?.values() || []]) x.save(); // a turn that was about to be saved
  const c = my.changes.take(my.board?.id); if (!c) { toast('Nothing to undo on this board.'); return; }
  await Promise.allSettled(c.saves); if (st !== my || my.board?.id !== c.board) { my.changes.add(c); return; }
  const again = new Set(); let did = false; // again: the lists to load afresh
  try { for (const s of [...c.steps].reverse()) did = await stepBack(s, again) || did; }
  catch (x) { if (!c.tried) { c.tried = true; my.changes.add(c); } if (st === my) await reload(); throw x; } // (once more if they like: the connection may have dropped)
  if (st !== my) return;
  if (again.size) await reload([...again]); if (st !== my) return;
  refreshPanel();
  toast(did ? `↩ Undone: ${esc(c.name)}` : `Not undone: ${esc(c.name)}. It has been changed or removed since.`);
}
// Takes one step back. Resolves to whether it could.
async function stepBack(s, again) {
  const b = st.board;
  if (s.dial) { if (!st.props.some(p => p.id === s.dial[0])) return false; await turnDial(s.dial[0], s.dial[1], -s.dial[2], false); return true; }
  if (s.turned) {
    const w = s.turned; if (b.rotation !== (w.rotation + 90) % 360) return false;
    for (let i = 0; i < 3; i++) await q(sb.rpc('vtt_rotate_board', { p_board: b.id, p_grid: null }));
    await saveBoard(b.id, { grid: w.grid, crop: w.crop, reveals: w.reveals }, false);
    sync(); ['boards', 'tokens', 'props'].forEach(x => again.add(x)); return true;
  }
  if (s.added) {
    const ids = s.added.filter(id => st[s.part].some(x => x.id === id)); if (!ids.length) return false;
    await q(sb.from('vtt_' + s.part).delete().in('id', ids)); sync(s.part); again.add(s.part); return true;
  }
  if (s.removed) {
    // What a piece pointed to may be gone by now.
    const model = id => !!modelById(id), rows = s.removed.filter(x => s.part === 'tokens' || model(x.model_id)).map(x => ({ ...x,
      ...(x.link_board && !st.boards.some(y => y.id === x.link_board) ? { link_board: null } : {}), ...(x.model_id && !model(x.model_id) ? { model_id: null } : {}) }));
    if (!rows.length) return false;
    await q(sb.from('vtt_' + s.part).insert(rows)); sync(s.part); again.add(s.part); return true;
  }
  const now = st.saved[s.part].get(s.id), x = st[s.part].find(o => o.id === s.id);
  if (!now || !x || !Object.keys(s.after).every(k => same(now[k], s.after[k]))) return false;
  Object.assign(x, s.before);
  if (s.part === 'boards') {
    await saveBoard(s.id, s.before, false);
    if (Object.keys(s.before).every(k => k === 'reveals' || k === 'fog')) drawFog(); else again.add('boards');
    return true;
  }
  showPieces(s.part); await savePiece(s.part, s.id, s.before, false); if ('hidden' in s.before) sync(s.part);
  return true;
}

// Someone added or changed a token or a scenery piece: the change brings the whole row.
function pieceIn(part, n) {
  bump(part);
  if (!n?.id) { later(part); return; }
  if (st.sea?.stale(n)) return; // an echo of a move that a newer one has already replaced
  const wait = HOLD - (Date.now() - (st.wrote.get(n.id) || 0));
  if (wait > 0) { // this person just changed it here; the last word from the server counts once they are done
    const my = st; st.held.set(n.id, [part, n]); clearTimeout(st.heldT);
    st.heldT = setTimeout(() => { if (st !== my) return; const all = [...st.held.values()]; st.held.clear(); for (const [p, x] of all) if (st[p].some(o => o.id === x.id)) pieceIn(p, x); }, wait + 20);
    return;
  }
  st.held.delete(n.id);
  const list = st[part], old = list.find(x => x.id === n.id), here = !!st.board && n.board_id === st.board.id;
  if (here) keepRow(part, n);
  if (!here) { if (!old) return; st[part] = list.filter(x => x !== old); if (st.selProp === n.id) st.selProp = null; }
  else if (old) {
    const drag = st.drag?.id === n.id && { x: old.x, y: old.y };
    const diff = Object.keys(n).filter(k => k !== 'updated_at' && k !== 'created_at' && JSON.stringify(n[k]) !== JSON.stringify(old[k]));
    Object.assign(old, n, drag || {});
    if (!diff.length) return;
    if (diff.every(k => k === 'x' || k === 'y')) { showPieces(part); if (st.sea?.state()) st.sea.draw(); return; } // a move: the side panel doesn't show places
  } else st[part] = [...list, n];
  const my = st, done = () => { if (st !== my) return; showPieces(part); livePanel(part === 'props' ? 'models' : 'tokens'); if (st.sea?.state()) { st.sea.draw(); livePanel('sea'); } };
  if (n.model_id) missingModels().then(done, fail); else done();
}
const showPieces = part => part === 'tokens' ? drawTokens() : st.t3?.update('pieces');

// What is on the table, or the handout being shown, changed.
function stateIn(p) {
  const n = p.new || {}; bump('state');
  if (!n.campaign_id) { later('all'); return; }
  if (!st.gm && !n.spotlight && st.viewId && st.viewId === st.state.spotlight) closeView();
  const key = n.spotlight_at + JSON.stringify(n.spotlight_crop || null);
  if (!st.gm && n.spotlight && n.spotlight_at && key !== st.lastSpot) { st.lastSpot = key; showHandout(n.spotlight, n.spotlight_crop); }
  const moved = n.board_id !== st.state.board_id, shown = n.spotlight !== st.state.spotlight;
  if (moved && (!st.gm || !st.board)) { later('all'); return; } // players see another board now
  st.state = n;
  if (moved) drawTitle();
  if (moved) livePanel('boards'); if (shown) livePanel('handouts');
}

async function connect() {
  const cid = S.camp.id, my = st;
  // supabase-js hands back a channel that already exists for the same topic, so if the table was
  // open a moment ago (or is drawn twice) the old, already-joined channel would come back and the
  // listeners below could not be added. Close any old one first and wait until it is gone.
  for (const c of sb.getChannels().filter(c => c.topic === 'realtime:vtt-' + cid)) {
    await sb.removeChannel(c).catch(() => {});
    if (sb.getChannels().includes(c)) { c.teardown?.(); sb.realtime?._remove?.(c); }
  }
  const sea = await my.sea.probe().catch(() => false);
  if (st !== my) return; // the table was closed or opened again meanwhile
  // Changes made between loading the table and being connected (or while the connection was lost)
  // send no event, so everything but the models is compared once more after each connection.
  let t; const catchUp = () => { clearTimeout(t); if (st === my) later('all'); };
  st.rt = sb.channel('vtt-' + cid, { config: { broadcast: { self: false } } })
    .on('system', {}, p => { if (p?.extension === 'postgres_changes' && p.status === 'ok') catchUp(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vtt_state', filter: `campaign_id=eq.${cid}` }, p => { if (st === my) stateIn(p); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vtt_boards', filter: `campaign_id=eq.${cid}` }, p => { if (st !== my) return; bump('boards'); if (p.new?.id) later('', p.new.id); else later('all'); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vtt_props', filter: `campaign_id=eq.${cid}` }, p => { if (st === my) pieceIn('props', p.new); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'figures' }, () => { if (st !== my) return; clearTimeout(my.figT); my.figT = setTimeout(() => { if (st === my) loadFigures().catch(console.warn); }, 200); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vtt_tokens', filter: `campaign_id=eq.${cid}` }, p => { if (st === my) pieceIn('tokens', p.new); })
    .on('broadcast', { event: 'sea' }, ({ payload }) => { if (st === my) my.sea?.moved(payload); })
    .on('broadcast', { event: 'sync' }, ({ payload }) => {
      if (st !== my) return;
      const parts = [].concat(payload?.parts || []).filter(x => LISTS.includes(x) || (x === 'models' && st.gm));
      if (parts.length) parts.forEach(x => later(x)); else if (!st.gm) later('all');
    })
    .on('broadcast', { event: 'film' }, ({ payload }) => { if (st === my) filmIn(payload); })
    .on('broadcast', { event: 'ping' }, ({ payload }) => showPing(payload))
    .on('broadcast', { event: 'cursor' }, ({ payload }) => cursorIn(payload))
    .on('broadcast', { event: 'drag' }, ({ payload }) => { const tk = st.tokens.find(x => x.id === payload.id); if (tk && st.drag?.id !== tk.id) { tk.x = payload.x; tk.y = payload.y; moveMarker(tk); st.t3?.move('token', tk); } });
  if (sea) st.rt.on('postgres_changes', { event: '*', schema: 'public', table: 'sea_boards', filter: `campaign_id=eq.${cid}` }, p => { if (st === my) my.sea?.rowIn(p); });
  st.rt.subscribe(status => { if (status === 'SUBSCRIBED') { clearTimeout(t); t = setTimeout(catchUp, 2000); } });
  on('handouts', () => { livePanel('handouts'); });
  // Everyone at the table sees other people's rolls tumble too (only rolls they are allowed to see arrive).
  on('dice_rolls', p => { const r = p.new; if (p.eventType !== 'INSERT' || !r || r.roller === S.user.id) return;
    const who = r.as_name || S.party.find(x => x.user_id === r.roller)?.char_name || S.party.find(x => x.user_id === r.roller)?.display_name || '';
    tumble(r, { name: who, mine: false }); });
  on('characters', () => { livePanel('party'); });
  // leaving the page closes the channel
  // A phone or laptop that slept may have missed changes.
  const woke = () => { if (document.hidden) my.hiddenAt = Date.now(); else if (st === my && my.hiddenAt && Date.now() - my.hiddenAt > 20000) later('all'); };
  document.addEventListener('visibilitychange', woke);
  const stop = () => { document.removeEventListener('visibilitychange', woke); filmOff(); clearTimeout(t); my.sea?.close(); my.fight?.close(); my.room?.stop(); fullScreen(false); panStop(); my.pt.stop(); cancelAnimationFrame(my.gliding); removeEventListener('keydown', pointKey); removeEventListener('keyup', pointKey); removeEventListener('blur', pointStop); removeEventListener('pointerup', pointUp); removeEventListener('pointercancel', pointUp); removeEventListener('keydown', turnKey); removeEventListener('keydown', undoKey); removeEventListener('keydown', panKey); removeEventListener('keyup', panKey); removeEventListener('blur', panStop); st?.ro?.disconnect(); st?.t3?.close(); if (st) st.t3 = null; if (st?.rt) { sb.removeChannel(st.rt); st.rt = null; } removeEventListener('hashchange', stop); removeEventListener('resize', layout); };
  addEventListener('hashchange', stop);
}
// Deleted rows, and rows a player can no longer see, send no change event, so the DM's browser tells
// the others which lists to load again (none named = everything).
const sync = (...parts) => st?.rt?.send({ type: 'broadcast', event: 'sync', payload: { parts } });
const dmView = () => st.gm && !st.preview;

// ------------------------------------------------------------------ drawing
function drawTitle() {
  const b = st.board;
  const onTable = b && st.state.board_id === b.id;
  const title = $('#vtitle', st.m); title.textContent = dmView() && b ? b.name : playerTitle(b?.name); title.title = dmView() && b ? b.name : '';
  const run = $('#vrun', st.m), x = b && fightOn(b.id);
  if (run) { run.hidden = !x || st.preview || !!st.fight?.running(); if (x) { run.textContent = '⚔️ Run this encounter'; run.title = x.e.name; } }
  const put = $('#vput', st.m);
  if (put) {
    put.hidden = !b || st.preview; put.classList.toggle('primary', !onTable); put.textContent = onTable ? '⏏ Take off the table' : '🎲 Put on the table';
    put.title = onTable ? 'Players go back to an empty table. The board stays in your list, just as it is.' : 'Show this board to your players. Until then only you can see it.';
  }
  if (st.preview) $('#vlive', st.m).innerHTML = b && onTable ? '<span class="tag ok">👁 Preview: exactly what players see</span>' : '<span class="tag gm">👁 Preview: players see this only once you put it on the table</span>';
  else $('#vlive', st.m).innerHTML = st.gm ? (b ? (onTable ? '<span class="tag ok">On the table<span class="lbl">: players see this</span></span>' : '<span class="tag gm">Only you can see this board</span>') : '') : (b ? '<span class="tag ok">Live</span>' : '');
}
function draw() {
  const b = st.board, board = $('#vboard', st.m);
  drawTitle(); seaView();
  if (!b) { st.t3?.update(); board.innerHTML = `<div class="empty" style="margin:40px">${st.gm ? 'Create a board from the 🗺 Boards list: pick one of the book\'s player maps, a handout or your own picture.' : 'Waiting for the Dungeon Master to put a map on the table.'}</div>`; board.style.width = ''; board.style.height = ''; return; }
  board.innerHTML = `<div id="vin">${st.mapUrl ? `<img id="vmap" src="${esc(st.mapUrl)}" alt="${esc(b.name)}" draggable="false">` : `<div id="vmap" class="vtt-blank ${st.sea?.state() ? 'sea' : ''}"></div>`}
    <canvas id="vgrid" aria-hidden="true"></canvas><canvas id="vfog" aria-hidden="true"></canvas><div id="vtokens"></div><div id="vcropline" hidden><span>Players' view</span></div><div id="vsel" hidden></div><div id="vbcur" hidden></div></div>`;
  const img = $('#vmap', board);
  const start = () => { layout(); fillPhone(); };
  if (img.tagName === 'IMG' && !img.complete) img.onload = start;
  start();
  wireBoard();
  fogBar();
}

// The part of the map players see: the board's crop, or all of it. The DM sees all of it unless previewing.
// With a crop, everyone (the DM too) sees just that part, blown up to fill the screen. The DM can
// switch to the whole map (🗺 Whole map) to move things outside it or draw a new box.
const viewCrop = () => (st.board?.crop && !(dmView() && st.gmWhole) && st.board.crop) || { x: 0, y: 0, w: 1, h: 1 };

// Rotation (0, 90, 180, 270 degrees clockwise) is a view setting: the picture is turned on screen
// and everything else (fog, crop, tokens, handout crops) is measured on the turned picture.
const turned = (w, h, rot) => (rot || 0) % 180 ? [h, w] : [w, h];
// Draws an <img> turned by rot so it exactly fills a w x h box (top-left at 0,0).
function rotImg(img, w, h, rot) {
  if (!img) return;
  rot = rot || 0;
  const [iw, ih] = rot % 180 ? [h, w] : [w, h];
  const move = { 0: '', 90: `translate(${w}px,0) `, 180: `translate(${w}px,${h}px) `, 270: `translate(0,${h}px) ` }[rot] ?? '';
  Object.assign(img.style, { position: 'absolute', left: '0', top: '0', width: iw + 'px', height: ih + 'px', transformOrigin: '0 0', transform: rot ? move + `rotate(${rot}deg)` : '' });
}
// A box {x,y,w,h} (fractions) after the picture turns a quarter turn clockwise.
const turnBox = c => c && { x: Math.max(0, Math.min(1, 1 - c.y - c.h)), y: c.x, w: c.h, h: c.w };
// A fog shape (box or brush stroke) after a quarter turn clockwise: (x, y) -> (1 - y, x).
const turnShape = r => ({ ...(r.p ? { p: r.p.map((v, j) => j % 2 ? r.p[j - 1] : Math.round((1 - r.p[j + 1]) * 1e4) / 1e4), r: r.r } : { x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w }), ...(r.c ? { c: true } : {}) });

// DM: turn the board a quarter turn clockwise. The server moves fog, crop and tokens with it.
async function rotateBoard() {
  const b = st.board; if (!b) return;
  const img = $('#vmap', st.m);
  const [nw, nh] = turned(img?.naturalWidth || 1600, img?.naturalHeight || 1000, b.rotation);
  const grid = b.grid ? Math.max(1, Math.min(200, Math.round(b.grid * nh / nw))) : 0;
  // The server turns boxes; brush strokes are turned here and saved right after.
  const strokes = (b.reveals || []).some(r => r.p) && (b.reveals || []).map(turnShape), was = { ...st.saved.boards.get(b.id) };
  await q(sb.rpc('vtt_rotate_board', { p_board: b.id, p_grid: grid }));
  newChange('turning the map', [{ turned: was }]);
  if (strokes) await saveBoard(b.id, { reveals: strokes }, false);
  sync(); await reload(['boards', 'tokens', 'props']); panel('boards');
}

// A wide map would be a narrow strip on a phone held upright. A player starts closer in, with their own
// token in the middle; dragging, pinching and the − button show the rest.
function fillPhone() {
  const sc = $('#vscroll', st.m), img = $('#vmap', st.m), b = st.board;
  if (st.gm || st.filled === b?.id || !sc || !matchMedia('(max-width:600px)').matches || (img?.tagName === 'IMG' && !img.naturalWidth)) return;
  const box = sc.getBoundingClientRect(); if (!box.height) return;
  st.filled = b.id; st.zoom = 1;
  const c = viewCrop(), one = mapSize(), h = one.h * c.h; st.zoom = Math.max(1, Math.min(2.5, (box.height - 16) / h)); layout();
  const t = st.tokens.find(t => t.member_user === S.user.id && t.board_id === b.id), now = mapSize();
  const at = (v, off, len) => t && v >= off && v <= off + len ? v - off : len / 2;
  sc.scrollLeft = at(t?.x, c.x, c.w) * now.w - box.width / 2; sc.scrollTop = at(t?.y, c.y, c.h) * now.h - box.height / 2;
}

function mapSize() {
  const img = $('#vmap', st.m);
  const [nw, nh] = turned(img?.naturalWidth || 1600, img?.naturalHeight || 1000, st.board?.rotation), c = viewCrop();
  const sc = $('#vscroll', st.m), box = sc.getBoundingClientRect(), pad = getComputedStyle(sc); // (the DM's buttons keep some room on the left)
  const fit = Math.min((box.width - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight)) / (nw * c.w), (box.height - 16) / (nh * c.h)) || 1;
  return { w: Math.max(200, nw * fit * st.zoom), h: Math.max(120, nh * fit * st.zoom) };
}

function layout() {
  if (!st?.board) return;
  const board = $('#vboard', st.m); if (!board || !$('#vmap', board)) return;
  const { w, h } = mapSize(), c = viewCrop(), inner = $('#vin', board);
  board.style.width = w * c.w + 'px'; board.style.height = h * c.h + 'px';
  Object.assign(inner.style, { width: w + 'px', height: h + 'px', left: -c.x * w + 'px', top: -c.y * h + 'px' });
  const line = $('#vcropline', board), bc = st.board.crop;
  line.hidden = !(dmView() && bc && st.gmWhole);
  const wb = $('#vwhole', st.m);
  if (wb) { wb.hidden = !bc || st.preview; wb.innerHTML = st.gmWhole ? '🔍 <span class="lbl">Cropped view</span>' : '🗺 <span class="lbl">Whole map</span>'; wb.classList.toggle('primary', !!st.gmWhole); }
  if (bc) Object.assign(line.style, { left: bc.x * w + 'px', top: bc.y * h + 'px', width: bc.w * w + 'px', height: bc.h * h + 'px' });
  rotImg($('#vmap', board), w, h, st.board.rotation);
  const rb = $('#vrot', st.m); if (rb) { rb.hidden = st.preview || !st.mapUrl; rb.innerHTML = `↻ <span class="lbl">${st.view3d ? 'Rotate map (everyone)' : 'Rotate'}</span>`; }
  for (const c of [$('#vgrid', board), $('#vfog', board)]) { c.width = Math.round(w); c.height = Math.round(h); c.style.width = w + 'px'; c.style.height = h + 'px'; }
  drawGrid(); drawFog(); drawTokens();
  if (st.view3d) { $('#v3dwrap', st.m).style.top = $('#vscroll', st.m).offsetTop + 'px'; st.t3?.update(); }
  if (st.cursors?.size) drawCursors();
}

function cell() { const { w } = mapSize(); return st.board.grid ? w / st.board.grid : w / 25; }

// These pages of the Adventure Book have squares printed on the map, this many across the page. A board
// set to that number keeps the printed ones: the table's own lines would run beside them.
const PRINTED = { p0204: 45, p0313: 14, p0314: 18, p0317: 27, p0321: 23, p0323: 18, p0329: 23, p0330: 21, p0331: 34, p0332: 34, p0334: 34, p0336: 20, p0337: 14, p0340: 34 };
function printedGrid(b, img = $('#vmap', st.m)) {
  const n = PRINTED[/^lib:adventure-book\/img\/(p\d{4})\.jpg$/.exec(b?.map_path || '')?.[1]]; if (!n) return false;
  return !!b.grid && Math.abs(b.grid - ((b.rotation || 0) % 180 && img?.naturalWidth ? n * img.naturalHeight / img.naturalWidth : n)) <= 1; // (turning the board rounds its number)
}
function drawGrid() {
  const c = $('#vgrid', st.m); if (!c) return; const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
  if (!st.board.grid || printedGrid(st.board)) return;
  // A faint light edge beside each dark line keeps the grid readable on dark maps (night, deep water) too.
  const s = c.width / st.board.grid; g.beginPath();
  for (let x = 0; x <= c.width + 1; x += s) { g.moveTo(Math.round(x) + .5, 0); g.lineTo(Math.round(x) + .5, c.height); }
  for (let y = 0; y <= c.height + 1; y += s) { g.moveTo(0, Math.round(y) + .5); g.lineTo(c.width, Math.round(y) + .5); }
  g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 3; g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.25; g.stroke();
}

// Reveal and Hide work with a dragged box or a free brush. The box/brush choice shows only with them.
function fogBar() {
  const bar = $('#vfogshape', st.m); if (!bar) return;
  bar.hidden = !(st.tool === 'reveal' || st.tool === 'cover');
  $$('[data-shape]', bar).forEach(x => x.classList.toggle('on', x.dataset.shape === st.fogShape));
  $('.vbsize', bar).hidden = st.fogShape !== 'brush';
  const board = $('#vboard', st.m); if (board) board.classList.toggle('brushing', !bar.hidden && st.fogShape === 'brush');
}
// Brush radius, as a fraction of sqrt(map width x map height), so it stays the same when the map turns.
const brushR = () => (+$('#vbsize', st.m)?.value || 4) / 200;

// Fog shapes: a box {x,y,w,h} or a brush stroke {p:[x0,y0,x1,y1,...], r}; c = paints fog back on.
function fogShape(g, r, W, H) {
  if (r.p) {
    const p = r.p; g.lineWidth = 2 * r.r * Math.sqrt(W * H); g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(p[0] * W, p[1] * H);
    if (p.length < 4) g.lineTo(p[0] * W + 0.01, p[1] * H); else for (let i = 2; i + 1 < p.length; i += 2) g.lineTo(p[i] * W, p[i + 1] * H);
    g.stroke();
  } else g.fillRect(r.x * W, r.y * H, r.w * W, r.h * H);
}

function drawFog() {
  const c = $('#vfog', st.m); if (!c) return; const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
  if (!st.board.fog) { st.t3?.update('fog'); return; }
  g.globalCompositeOperation = 'source-over'; g.fillStyle = dmView() ? 'rgba(10,20,30,.55)' : '#0b1620'; g.fillRect(0, 0, c.width, c.height);
  const fog = dmView() ? 'rgba(10,20,30,.55)' : '#0b1620';
  for (const r of [...(st.board.reveals || []), ...(st.stroke ? [st.stroke] : [])]) {
    // Clear first, then paint fog back, so overlapping see-through fog doesn't get darker for the DM.
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = g.strokeStyle = '#000'; fogShape(g, r, c.width, c.height);
    if (r.c) { g.globalCompositeOperation = 'source-over'; g.fillStyle = g.strokeStyle = fog; fogShape(g, r, c.width, c.height); }
  }
  g.globalCompositeOperation = 'source-over';
  st.t3?.update('fog');
}

function drawTokens() {
  const el = $('#vtokens', st.m); if (!el || !st.board) return;
  const { w, h } = mapSize(), s = cell();
  el.innerHTML = (st.sea?.flat(w, h) || '') + st.tokens.filter(t => dmView() || !t.hidden).map(t => { const d = Math.max(18, t.size * s); const mine = t.member_user === S.user.id;
    const glow = litColor(t), name = labelOnly(t);
    if (name) return `<button class="vtok vname ${t.hidden ? 'hid' : ''} ${mine ? 'mine' : ''} ${glow ? 'lit' : ''}" data-tok="${t.id}" style="${glow ? `--c:${glow};` : ''}left:${t.x * w - d / 2}px;top:${t.y * h - d / 2}px;width:${d}px;height:${d}px" title="${esc(t.label)}${t.hidden ? ' (hidden from players)' : ''}" aria-label="${esc(t.label)}"><span style="font-size:${Math.max(11, Math.min(18, d * 0.2))}px">${esc(t.label)}</span></button>`;
    return `<button class="vtok ${t.hidden ? 'hid' : ''} ${mine ? 'mine' : ''} ${glow ? 'lit' : ''}" data-tok="${t.id}" style="${glow ? `--c:${glow};` : ''}left:${t.x * w - d / 2}px;top:${t.y * h - d / 2}px;width:${d}px;height:${d}px;background:${esc(t.color)};font-size:${Math.max(9, Math.min(16, d / 3))}px" title="${esc(t.label)}${t.hidden ? ' (hidden from players)' : ''}" aria-label="${esc(t.label)}">${t.turn || ((t.model_id || figureOf(t)) && 'turn' in t) ? `<i class="vface" style="transform:rotate(${t.turn}deg)"></i>` : ''}${esc(initials(t.label))}<span>${esc(t.label)}</span></button>`; }).join('');
  st.t3?.update('pieces');
  if (!st.fight) return;
  const key = st.tokens.map(t => [t.id, t.label, t.hidden, t.member_user]).join(); if (key === st.tokKey) return;
  st.tokKey = key; st.fight.redraw(); fightLit(); // the turn order offers to show hidden foes, so it follows the tokens
}
// (drawTokens ends by refreshing the 3D pieces too)
// One token on its way somewhere: only its own marker moves, instead of drawing them all again.
function moveMarker(t) {
  const b = st.sea?.state() ? null : $(`#vtokens [data-tok="${t.id}"]`, st.m); if (!b) { drawTokens(); return; }
  const { w, h } = mapSize(), d = Math.max(18, t.size * cell()); b.style.left = t.x * w - d / 2 + 'px'; b.style.top = t.y * h - d / 2 + 'px';
}
const initials = n => String(n).split(/\s+/).map(x => x[0]).join('').slice(0, 3).toUpperCase();

// ------------------------------------------------------------------ live pointers
// While someone holds F, or drags with 👉 Point, the rest of the table sees their pointer with their name,
// and their character lights up. Otherwise a pointer sends nothing (pointing.js says why). Only on the
// board that is on the table, so the DM looking at another board shows nothing.
const CUR_COLORS = ['#2b6cb0', '#2f855a', '#b83280', '#6b46c1', '#c05621', '#0f766e', '#9b2c2c'];
function myCursorColor() {
  if (st.gm) return '#b7791f';
  const t = st.tokens.find(x => x.member_user === S.user.id && /^#[0-9a-f]{6}$/i.test(x.color));
  if (t) return t.color;
  let h = 0; for (const ch of S.user.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return CUR_COLORS[h % CUR_COLORS.length];
}
// Every pointer goes to every window, and the live service (Supabase's free plan) carries 100 messages a
// second for the whole site. About one a second each; with nine or more windows here, less often still.
const curGap = () => Math.min(2000, Math.max(1000, windowsHere() ** 2 * 12.5));
// Someone can have the table open in more than one place (a phone and a computer), so each open
// table has its own pointer, while the character lights up for any of them.
const TAB = Math.random().toString(36).slice(2, 10);
function myPointer(my) {
  const who = () => ({ u: S.user.id, tab: TAB, name: my.gm ? 'DM' : (S.me.char_name || S.profile?.display_name || 'Player').slice(0, 40), color: myCursorColor() });
  return pointing({
    gap: curGap,
    send: p => my.rt?.send({ type: 'broadcast', event: 'cursor', payload: { ...who(), ...p } }),
    spot(cx, cy) {
      if (st !== my || !my.board || my.state?.board_id !== my.board.id) return null;
      let p; if (my.view3d) p = my.t3?.mapAt(cx, cy);
      else { const r = $('#vin', my.m)?.getBoundingClientRect(); p = r?.width && { x: (cx - r.left) / r.width, y: (cy - r.top) / r.height }; }
      return p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? { x: p.x, y: p.y, b: my.board.id } : null;
    },
    // My own character lights up on my screen too.
    shown(p) { if (p) my.cursors.set('me', { ...who(), ...p, self: true }); else my.cursors.delete('me'); if (st === my) litChanged(); },
  });
}
function pickTool(k) {
  st.tool = k; if (k === 'crop' && !st.gmWhole) { st.gmWhole = true; layout(); }
  $$('[data-tool]', st.m).forEach(x => x.classList.toggle('on', x.dataset.tool === k)); fogBar();
}
// F, held down. Not while typing or in a dialog, and not as part of a shortcut such as Ctrl+F.
function pointKey(e) {
  if (e.key === 'Meta') return st?.pt.stop('key'); // (a Mac doesn't say when a key is let go during ⌘)
  if (e.code !== 'KeyF') return;
  if (e.type === 'keyup') { st?.pt.stop('key'); $('.vpoint', st?.m || document)?.classList.toggle('on', st?.tool === 'point'); return; }
  const t = e.target;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !st?.board || $('#dlg[open]') || $('#vctx') || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName)) return;
  e.preventDefault(); $('.vpoint', st.m)?.classList.add('on'); st.pt.start('key');
  if (st.gm && st.state?.board_id !== st.board.id) toast('This board isn\'t on the table, so nobody sees you point.');
}
const pointStop = () => { if (!st) return; st.pt.stop(); $('.vpoint', st.m)?.classList.toggle('on', st.tool === 'point'); };
// With 👉 Point chosen, a finger or the mouse button on the map points until it is let go.
function pointDown(e) { st.ptFinger = e.pointerId; st.ptUsed = true; st.pt.at(e.clientX, e.clientY); st.pt.start('drag'); }
function pointUp(e) { if (!st || e.pointerId !== st.ptFinger) return; st.ptFinger = null; st.pt.stop('drag'); if (e.pointerType === 'touch') st.pt.at(null); }
// On a touch screen 👉 can be tapped (it stays on) or held with one finger while another points (it goes off again).
function holdToPoint(b) {
  let was = '', touch = false;
  const pick = b.onclick; b.onclick = e => { if (touch) { touch = false; return; } pick(e); };
  b.oncontextmenu = e => e.preventDefault();
  b.onpointerdown = e => { touch = e.pointerType === 'touch'; if (!touch) return; b.setPointerCapture(e.pointerId); was = st.tool; st.ptUsed = false; pickTool('point'); };
  b.onpointerup = e => { if (e.pointerType === 'touch' && (st.ptUsed || was === 'point')) { st.pt.stop('drag'); pickTool(was === 'point' ? 'move' : was); } };
  b.onpointercancel = e => { if (e.pointerType === 'touch') { st.pt.stop('drag'); pickTool(was); touch = false; } };
}
function cursorIn(c) {
  if (!st || !c || typeof c.u !== 'string' || c.u === S.user.id) return; // (my own other devices aren't drawn)
  const key = c.u + ':' + String(c.tab || '').slice(0, 12), old = st.cursors.get(key);
  const o = heard(old?.b === c.b || c.gone ? old : null, c, performance.now()); if (!o) return;
  if (!c.gone) Object.assign(o, { k: key, u: c.u, b: c.b, name: String(c.name || '').slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#2b6cb0' });
  o.at = Date.now(); st.cursors.set(key, o); drawCursors(); glideCursors();
}
// Moves everyone's pointers along the way they sent, until all have arrived.
function glideCursors() {
  const my = st; if (my.gliding) return;
  let was = performance.now();
  const next = () => {
    my.gliding = 0; if (st !== my) return;
    const t = performance.now(), ms = Math.min(1000, t - was); was = t; let more = false;
    for (const [k, c] of my.cursors) { if (c.self) continue; if (!step(c, ms, t)) my.cursors.delete(k); else if (c.way.length || c.ending) more = true; }
    drawCursors(); if (more) my.gliding = requestAnimationFrame(next);
  };
  my.gliding = requestAnimationFrame(next);
}
function activeCursors() {
  const now = Date.now();
  for (const [u, c] of st.cursors) if (!c.self && now - c.at > 7000) st.cursors.delete(u);
  return [...st.cursors.values()].filter(c => st.board && c.b === st.board.id);
}
function litColor(t) {
  if (t.id === st.actingTok) return '#ffc83d'; // whose turn it is (DM's view)
  if (!t.member_user || !st.cursors) return '';
  for (const c of st.cursors.values()) if (c.u === t.member_user && st.board && c.b === st.board.id) return c.color;
  return '';
}
let litKey = '';
function litChanged() {
  const m = new Map(); for (const t of st.tokens) { const c = litColor(t); if (c) m.set(t.id, c); }
  const k = [...m].join(); if (k === litKey) return; litKey = k;
  drawTokens(); st.t3?.highlight(m);
}
function drawCursors() {
  if (!st?.m) return;
  const list = activeCursors(), others = list.filter(c => !c.self);
  const inner = $('#vin', st.m);
  if (inner) {
    let box = $('#vcursors', inner); if (!box) { box = Object.assign(document.createElement('div'), { id: 'vcursors' }); inner.append(box); }
    const { w, h } = mapSize();
    // The markers stay and only move.
    const old = [...box.children], same = old.length === others.length && others.every((c, i) => old[i].dataset.k === c.k + c.color + c.name);
    if (same) others.forEach((c, i) => { old[i].style.left = c.x * w + 'px'; old[i].style.top = c.y * h + 'px'; });
    else box.innerHTML = others.map(c => `<div class="vcur" data-k="${esc(c.k + c.color + c.name)}" style="left:${c.x * w}px;top:${c.y * h}px;--c:${c.color}"><svg viewBox="0 0 16 20" aria-hidden="true"><path d="M1 1 L1 16 L5 12 L8 19 L11 18 L8 11 L14 11 Z"/></svg><span>${esc(c.name)}</span></div>`).join('');
  }
  st.t3?.cursors(others);
  litChanged();
}
setInterval(() => { if (st?.cursors?.size) { const n = st.cursors.size; activeCursors(); if (st.cursors.size !== n) drawCursors(); } }, 1000);

// Pointers used to show all the time, so each person is told once how it works now.
function tellPointing() {
  if (localStorage.getItem('7ds-told-point')) return; localStorage.setItem('7ds-told-point', '1');
  toast(matchMedia('(pointer: coarse)').matches ? 'To show everyone where you point, tap 👉 and drag on the map.' : 'To show everyone where you point, hold <b>F</b> and move the mouse.', { ms: 9000 });
}

// Links to a handout (the chat's "Open handout") open it on the table instead of another page.
function openHere(e) {
  if (!st?.m || !$('.vtt', st.m)) { document.removeEventListener('click', openHere); return; }
  if (!e.target.closest('.vtt, #cdock')) return;
  const a = e.target.closest('a[href]'); if (!a) return;
  const hit = a.getAttribute('href').match(/^#\/c\/[^/]+\/handouts\/([0-9a-f-]{36})$/);
  if (hit) { e.preventDefault(); showHandout(hit[1]); }
}

// ------------------------------------------------------------------ interaction
function wireBoard() {
  const board = $('#vboard', st.m), inner = $('#vin', board);
  if (st.gm) { board.onpointermove = brushCursor; board.onpointerleave = () => { const c = $('#vbcur', board); if (c) c.hidden = true; }; }
  const pos = e => { const r = inner.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
  board.oncontextmenu = e => {
    if (!st.board) return;
    e.preventDefault();
    if (e.pointerType === 'touch' || Date.now() - (st.touchAt || 0) < 1500) return; // touch screens use press and hold (below)
    const tokEl = e.target.closest('[data-tok]'), p = e.clientX || e.clientY ? pos(e) : null;
    if (tokEl) { const t = st.tokens.find(x => x.id === tokEl.dataset.tok); const r = tokEl.getBoundingClientRect();
      return mapMenu(e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2, { kind: 'token', id: tokEl.dataset.tok, at: p || (t && { x: t.x, y: t.y }) }); }
    if (p) mapMenu(e.clientX, e.clientY, { kind: 'map', at: p });
  };
  board.onpointerdown = e => {
    if (e.button !== 0 || e.ctrlKey) return;
    if (e.pointerType === 'touch' && touches.size > 1) return; // a second finger pinches (below)
    const p = pos(e);
    if (st.tool === 'ping' || e.altKey) { ping(p); return; }
    if (st.tool === 'point') { e.preventDefault(); pointDown(e); return; }
    const tokEl = e.target.closest('[data-tok]');
    const t = tokEl && st.tokens.find(x => x.id === tokEl.dataset.tok);
    if (st.tool === 'move') st.selTok = t?.id || null;
    if (st.preview || !(st.tool === 'move' && t && (st.gm || t.member_user === S.user.id))) {
      if (e.pointerType === 'touch' && (st.tool === 'move' || st.preview)) panStart(e); // a finger on the map moves the view
      if (st.preview || st.tool === 'move') return; // previewing: look, don't edit
    }
    if (st.tool === 'move' && t) {
      e.preventDefault(); board.setPointerCapture(e.pointerId);
      st.drag = { id: t.id, sent: 0, moved: false, x0: t.x, y0: t.y, cx: e.clientX, cy: e.clientY };
      const gx = labelOnly(t) ? t.x - p.x : 0, gy = labelOnly(t) ? t.y - p.y : 0; // (a label is held above its spot)
      board.onpointermove = ev => { if (!st.drag.moved && ev.pointerType === 'touch' && Math.hypot(ev.clientX - st.drag.cx, ev.clientY - st.drag.cy) < 8) return;
        const at = pos(ev), q2 = snap({ x: at.x + gx, y: at.y + gy, size: t.size }); t.x = q2.x; t.y = q2.y; st.drag.moved = true; moveMarker(t); // (tokens hop from square to square)
        sayDrag(t); };
      board.onpointerup = async () => { board.onpointermove = st.gm ? brushCursor : null; board.onpointerup = null; const moved = st.drag.moved; st.drag = null;
        if (!moved) { if (st.gm) tapToken(t); return; }
        await saveMove(t); };
      return;
    }
    if (st.gm && (st.tool === 'reveal' || st.tool === 'cover') && st.fogShape === 'brush') {
      e.preventDefault(); board.setPointerCapture(e.pointerId);
      const { w, h } = mapSize(), k = Math.sqrt(w * h), r = brushR(), r4 = v => Math.round(v * 1e4) / 1e4;
      st.stroke = { p: [r4(p.x), r4(p.y)], r: r4(r), ...(st.tool === 'cover' ? { c: true } : {}) };
      let last = p; drawFog();
      board.onpointermove = ev => { const q2 = pos(ev); brushCursor(ev);
        if (Math.hypot((q2.x - last.x) * w, (q2.y - last.y) * h) < Math.max(2, r * k / 3)) return;
        last = q2; st.stroke.p.push(r4(q2.x), r4(q2.y)); drawFog(); };
      board.onpointerup = () => { board.onpointermove = brushCursor; board.onpointerup = null; const sk = st.stroke; st.stroke = null; saveFog(sk); };
      return;
    }
    if (st.gm && (st.tool === 'reveal' || st.tool === 'cover' || st.tool === 'crop')) {
      e.preventDefault(); board.setPointerCapture(e.pointerId);
      const sel = $('#vsel', board); sel.hidden = false;
      const a = p; let b = p;
      const show = () => { const { w, h } = mapSize(); Object.assign(sel.style, { left: Math.min(a.x, b.x) * w + 'px', top: Math.min(a.y, b.y) * h + 'px', width: Math.abs(a.x - b.x) * w + 'px', height: Math.abs(a.y - b.y) * h + 'px' }); sel.className = st.tool; };
      show();
      board.onpointermove = ev => { b = pos(ev); show(); };
      board.onpointerup = async () => { board.onpointermove = st.gm ? brushCursor : null; board.onpointerup = null; sel.hidden = true;
        const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
        if (r.w < 0.005 || r.h < 0.005) return;
        if (st.tool === 'crop') {
          if (r.w < 0.03 || r.h < 0.03) return;
          st.board.crop = r; st.gmWhole = false; st.tool = 'move'; $$('[data-tool]', st.m).forEach(x => x.classList.toggle('on', x.dataset.tool === 'move')); layout();
          try { await saveBoard(st.board.id, { crop: r }); toast('Zoomed in to that part for everyone.'); panel('boards'); } catch (x) { fail(x); }
          return;
        }
        if (st.tool === 'cover') r.c = true;
        saveFog(r); };
    }
  };

  // ---- touch screens: one finger on the map pans, two fingers pinch to zoom, press and hold opens the menu
  // (draw() wires the board again for every map, so the listeners below are added only once per table.)
  const touches = st.touches ||= new Map(), sc = $('#vscroll', st.m);
  const idle = () => { board.onpointermove = st.gm ? brushCursor : null; board.onpointerup = null; };
  function panStart(e) {
    board.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY, l0 = sc.scrollLeft, t0 = sc.scrollTop;
    board.onpointermove = ev => { sc.scrollLeft = l0 - (ev.clientX - x0); sc.scrollTop = t0 - (ev.clientY - y0); };
    board.onpointerup = idle;
  }
  // Stop whatever one finger started (a token drag, a fog stroke or box) when a second finger lands or a menu opens.
  function abandon() {
    st.pt.stop('drag');
    if (st.drag) { const t = st.tokens.find(x => x.id === st.drag.id);
      if (t && st.drag.moved) { t.x = st.drag.x0; t.y = st.drag.y0; drawTokens(); st.rt?.send({ type: 'broadcast', event: 'drag', payload: { id: t.id, x: t.x, y: t.y } }); }
      st.drag = null; }
    if (st.stroke) { st.stroke = null; drawFog(); }
    const sel = $('#vsel', board); if (sel) sel.hidden = true;
    const cur = $('#vbcur', board); if (cur) cur.hidden = true;
    idle();
  }
  if (board.dataset.touch) return;
  board.dataset.touch = '1';
  board.addEventListener('pointermove', e => st.pt.at(e.clientX, e.clientY)); // (seen by others only while pointing)
  board.addEventListener('pointerleave', () => st.pt.at(null));
  let hold = null, pinch = null, raf = 0;
  const stopHold = () => { clearTimeout(hold?.t); hold = null; };
  board.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    st.touchAt = Date.now(); touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      stopHold(); abandon();
      const [a, b] = [...touches.values()], r = board.getBoundingClientRect(), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: st.zoom, fx: (mx - r.left) / r.width, fy: (my - r.top) / r.height };
      return;
    }
    if (touches.size > 2 || !st.board) return;
    if (!(st.preview || st.tool === 'move' || st.tool === 'ping')) return; // painting fog: holding still is part of painting
    const el = e.target;
    hold = { x: e.clientX, y: e.clientY, t: setTimeout(() => {
      const h = hold; hold = null; if (!h) return;
      abandon(); navigator.vibrate?.(12);
      const r = $('#vin', board)?.getBoundingClientRect(); if (!r || !st.board) return;
      const tokEl = el.closest?.('[data-tok]'), at = { x: Math.max(0, Math.min(1, (h.x - r.left) / r.width)), y: Math.max(0, Math.min(1, (h.y - r.top) / r.height)) };
      mapMenu(h.x + 6, h.y + 6, tokEl ? { kind: 'token', id: tokEl.dataset.tok, at } : { kind: 'map', at });
    }, 550) };
  }, true);
  board.addEventListener('pointermove', e => {
    if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) stopHold();
    if (!pinch || touches.size < 2) return;
    e.stopImmediatePropagation();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      if (!pinch) return;
      const [a, b] = [...touches.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      st.zoom = Math.max(0.4, Math.min(4, pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0)); layout();
      const r = board.getBoundingClientRect(); // keep the spot between the fingers under the fingers
      sc.scrollLeft += r.left + pinch.fx * r.width - mx; sc.scrollTop += r.top + pinch.fy * r.height - my;
    });
  }, true);
  const lift = e => { if (e.pointerType !== 'touch') return; touches.delete(e.pointerId); stopHold(); if (touches.size < 2 && pinch) { pinch = null; idle(); } };
  board.addEventListener('pointerup', lift, true); board.addEventListener('pointercancel', lift, true);
}

// The brush outline under the DM's pointer.
function brushCursor(e) {
  const cur = $('#vbcur', st.m); if (!cur) return;
  const on = st.gm && !st.preview && (st.tool === 'reveal' || st.tool === 'cover') && st.fogShape === 'brush';
  cur.hidden = !on; if (!on) return;
  const inner = $('#vin', st.m).getBoundingClientRect(), { w, h } = mapSize(), d = 2 * brushR() * Math.sqrt(w * h);
  Object.assign(cur.style, { width: d + 'px', height: d + 'px', left: e.clientX - inner.left - d / 2 + 'px', top: e.clientY - inner.top - d / 2 + 'px' });
  cur.className = st.tool;
}

// Adds a fog shape and saves. Anything before the last full-map "reveal all" no longer shows, so it is dropped.
async function saveFog(shape) {
  let reveals = [...(st.board.reveals || []), shape];
  const full = reveals.findLastIndex(r => !r.p && r.x <= 0 && r.y <= 0 && r.w >= 1 && r.h >= 1);
  if (full > 0) reveals = reveals.slice(full);
  reveals = reveals.slice(-600);
  const b = st.board; b.reveals = reveals; drawFog();
  try { await saveBoard(b.id, { reveals, fog: true }); b.fog = true; } catch (x) { fail(x); }
}

// Turns one part of a piece of scenery (a ring in a frame) by one place. The server adds the step, so two
// people turning at the same moment both count.
async function turnDial(id, n, step, undoable = true) {
  const p = st.props.find(x => x.id === id); if (!p || st.preview) return;
  const my = st, d = [...(p.dials || [])]; while (d.length < n) d.push(0); d[n - 1] += step; p.dials = d; st.t3?.update('pieces');
  const was = my.saved.props.get(id), c = undoable && newChange('turning a ring', [{ dial: [id, n, step] }]); if (was) was.dials = d;
  const mark = () => { my.wrote.set(id, Date.now()); bump('props', my); };
  mark(); try { const p = q(sb.rpc('vtt_turn_dial', { p_prop: id, p_dial: n, p_step: step })); if (c) c.saves.push(p); await p; } catch (x) { if (c) my.changes.drop(c); fail(x); reload(['props']); } finally { mark(); }
}
// Saves a token's new spot (snapped to the grid). Players move only their own token, through the server.
async function saveMove(t) {
  const sn = t.onDeck ? t : snap(t); delete t.onDeck; t.x = sn.x; t.y = sn.y; drawTokens();
  try { await savePiece('tokens', t.id, { x: t.x, y: t.y }); } catch (x) { fail(x); reload(); }
}

// ------------------------------------------------------------------ 3D view
// The 3D view draws what the 2D view has (same board, crop, fog and who-sees-what) and sends moves
// back here, so both views save the same way.
function ctx3d() {
  return {
    reopen: () => { if (st.view3d) toggle3d(true, false).catch(fail); }, // a graphics choice that needs a fresh start
    board: () => st.board,
    mapUrl: () => st.mapUrl, landUrl: () => { const p = st.board?.map_path; return ownLand(p) ? st.mapUrl && unpackLand(st.mapUrl) : landPath(p) && siteFile(landPath(p)); }, printedGrid: () => printedGrid(st.board),
    crop: () => viewCrop(),
    fogCanvas: () => st.board?.fog ? $('#vfog', st.m) : null,
    dmView,
    tokens: () => st.board ? st.tokens.filter(t => dmView() || !t.hidden) : [],
    props: () => st.board ? st.props.filter(p => dmView() || !p.hidden) : [],
    models: () => everyModel(),
    sea: () => st.sea?.state() || null,
    covered: () => { // how much of the 3D view lies under the DM's list and the battle card
      const v = $('#v3dwrap', st.m).getBoundingClientRect(), side = $('.vtt-side', st.m)?.getBoundingClientRect(), card = $('.seadir:not([hidden]):not(.quiet)', st.m)?.getBoundingClientRect(), wide = innerWidth > 900;
      return { l: wide && side && side.left - v.left < 120 ? side.right - v.left : 0, b: card ? Math.max(0, v.bottom - card.top) : 0 };
    },
    modelUrl,
    labelOnly,
    figure: figureOf, figureUrl: id => keptFile(id),
    initials,
    selectedProp: () => st.selProp,
    canMoveToken: t => !st.preview && (st.gm || t.member_user === S.user.id),
    canEditProps: () => st.gm && !st.preview,
    // onDeck: the 3D view already lined the token up with the squares of the ship (or other piece)
    // it stands on, which need not match the map's squares.
    dragToken(t, x, y, onDeck) {
      st.selTok = t.id;
      st.drag = st.drag || { id: t.id, sent: 0, moved: true };
      if (onDeck) t.onDeck = true; else { delete t.onDeck; ({ x, y } = snap({ x, y, size: t.size })); }
      t.x = x; t.y = y; moveMarker(t);
      sayDrag(t);
    },
    dropToken(t) { st.drag = null; saveMove(t); },
    clickToken(t) { st.drag = null; st.selTok = t.id; if (st.gm && !st.preview) tapToken(t); },
    // how: 'held' = just taken hold of, 'dropped' = put down after a move (which opens no list), or a click.
    selectProp(id, how = '') {
      st.selProp = id; st.selTok = null; st.t3?.update('pieces');
      if (!st.gm || how === 'held' || (how === 'dropped' && !isOpen('models') && !isOpen('sea'))) return;
      if (id && st.sea?.isShip(id)) { st.sea.select(id); if (isOpen('sea')) panel('sea'); else openTab('sea'); return; }
      if (id && !isOpen('models')) openTab('models'); else panel('models');
    },
    contextMenu: (x, y, target) => mapMenu(x, y, target),
    canTurnDials: () => !st.preview && st.props.some(p => 'dials' in p),
    turnDial,
    // Linked scenery shows where it leads (DM only) and a double-click follows the link.
    linkLabel: p => (st.gm && !st.preview && p.link_board && st.boards.find(b => b.id === p.link_board)?.name) || '',
    followLink(id) { const p = st.props.find(x => x.id === id); if (st.gm && !st.preview && p?.link_board) openBoard(p.link_board).catch(fail); },
    snapProp: (p, x, y) => snapProp(p, x, y),
    // Reveal and Hide work in 3D too: the same box or brush, painted where the pointer meets the table.
    pointTool: () => st.tool === 'point', pointDown,
    fogTool: () => st.gm && !st.preview && st.board?.fog && (st.tool === 'reveal' || st.tool === 'cover') ? st.fogShape : null,
    brushRadius: () => brushR(),
    fogStart(at) {
      const r4 = v => Math.round(v * 1e4) / 1e4, c = st.tool === 'cover' ? { c: true } : {};
      st.paint = { a: at, brush: st.fogShape === 'brush', last: at };
      st.stroke = st.paint.brush ? { p: [r4(at.x), r4(at.y)], r: r4(brushR()), ...c } : { x: at.x, y: at.y, w: 0, h: 0, ...c };
      drawFog();
    },
    fogMove(at) {
      const P = st.paint; if (!P) return; const r4 = v => Math.round(v * 1e4) / 1e4;
      if (P.brush) { const { w, h } = mapSize(); if (Math.hypot((at.x - P.last.x) * w, (at.y - P.last.y) * h) < Math.max(2, brushR() * Math.sqrt(w * h) / 3)) return; P.last = at; st.stroke.p.push(r4(at.x), r4(at.y)); }
      else Object.assign(st.stroke, { x: Math.min(P.a.x, at.x), y: Math.min(P.a.y, at.y), w: Math.abs(P.a.x - at.x), h: Math.abs(P.a.y - at.y) });
      drawFog();
    },
    fogEnd() {
      const P = st.paint, sk = st.stroke; st.paint = null; st.stroke = null; if (!P || !sk) return;
      if (!P.brush && (sk.w < 0.005 || sk.h < 0.005)) { drawFog(); return; }
      saveFog(sk);
    },
    async dropProp(p) { try { await savePiece('props', p.id, { x: p.x, y: p.y }); } catch (x) { fail(x); reload(); } },
  };
}

// Ships sail in 3D, so a board at sea opens that way for everyone. What each person chose for other
// boards is kept, and so is going back to the flat map here.
function seaView() {
  const sea = !!st.sea?.state(); if (sea === !!st.atSea) return; st.atSea = sea;
  const want = sea || localStorage.getItem('7ds-vtt-3d') === '1';
  if (want !== st.view3d) toggle3d(want, false).catch(fail);
}
async function toggle3d(on, keep = !st.atSea) {
  st.view3d = on; if (keep) localStorage.setItem('7ds-vtt-3d', on ? '1' : '0');
  const m = st.m, btn = $('#v3d', m), wrap = $('#v3dwrap', m), sc = $('#vscroll', m);
  btn.setAttribute('aria-pressed', on); btn.classList.toggle('primary', on); btn.textContent = on ? '🗺 2D' : '🧊 3D';
  btn.title = on ? 'Back to the flat map' : 'Show the table in 3D';
  // Fog (Reveal / Hide, box or brush) works in both views; cropping and the ping tool use the flat map
  // (in 3D, ping from the right-click menu).
  const in3d = t => t === 'move' || t === 'reveal' || t === 'cover' || t === 'point';
  $$('[data-tool]', m).forEach(b => { if (!in3d(b.dataset.tool)) b.disabled = on; });
  if (on && !in3d(st.tool)) { st.tool = 'move'; $$('[data-tool]', m).forEach(x => x.classList.toggle('on', x.dataset.tool === 'move')); fogBar(); }
  if (on) {
    wrap.style.top = sc.offsetTop + 'px'; wrap.hidden = false; sc.style.visibility = 'hidden';
    try { const { open3d } = await import('./table3d.js'); if (!st.view3d) return; st.t3?.close(); st.t3 = await open3d(wrap, ctx3d()); wrap.__t3 = st.t3; await st.t3.update(); drawCursors(); litKey = ''; litChanged(); }
    catch (x) { fail(new Error('The 3D view could not start on this device: ' + x.message)); toggle3d(false); }
  } else { st.t3?.close(); st.t3 = null; wrap.hidden = true; sc.style.visibility = ''; }
}

// ------------------------------------------------------------------ right-click menu
// Right-click (or Ctrl-click) on the map, a token or a scenery piece. The DM gets every action;
// players can ping, move their own token there and open their sheet. The server still checks
// every change, so the menu only offers what each person may do anyway.
function mapMenu(cx, cy, target) {
  if (!st.board || !target) return;
  const gm = st.gm && !st.preview, at = target.at, items = [];
  const pingHere = p => ({ label: '📍 Ping here', run: () => ping(p) });
  if (target.dial && !st.preview) {
    const { id, n, name } = target.dial, p = st.props.find(x => x.id === id);
    items.push({ label: `↻ Turn the ${name}`, keep: true, run: () => turnDial(id, n, 1) }, { label: `↺ Turn the ${name} back`, keep: true, run: () => turnDial(id, n, -1) });
    if (gm && p?.dials?.some(Boolean)) items.push({ label: '⟲ Put every ring back as it was', run: () => { p.dials = null; st.t3?.update('pieces'); return savePiece('props', id, { dials: null }); } });
    items.push('-');
  }
  if (target.kind === 'token') {
    const t = st.tokens.find(x => x.id === target.id); if (!t) return;
    st.selTok = t.id;
    items.push(pingHere({ x: t.x, y: t.y }));
    if ('turn' in t && !labelOnly(t) && (gm || (!st.preview && t.member_user === S.user.id))) items.push(...turnItems('tokens', t.id));
    if (gm) {
      items.push({ label: '➕ Bigger', keep: true, run: () => sizeToken(t.id, 1) }, { label: '➖ Smaller', keep: true, run: () => sizeToken(t.id, -1) },
        '-', { label: '✏️ Edit token…', run: () => tokenDialog(t) },
        ...(t.kind === 'pc' && S.party.some(p => p.user_id === t.member_user && p.char_id) ? [{ label: '🧍 Player’s figure…', run: async () => (await import('./party.js')).figureOf(t.member_user) }] : []),
        { label: labelOnly(t) ? '♟ Show it as a token' : '🏷 Show only its label', run: () => { t.label_only = !labelOnly(t); drawTokens(); return savePiece('tokens', t.id, { label_only: t.label_only }).then(refreshPanel, x => { fail(x); reload(); }); } },
        { label: t.hidden ? '👁 Show to players' : '🙈 Hide from players', run: async () => { await savePiece('tokens', t.id, { hidden: !t.hidden }); sync('tokens'); await reload(['tokens']); refreshPanel(); } },
        { label: '⧉ Copy token', run: async () => {
          const row = { board_id: t.board_id, campaign_id: t.campaign_id, label: t.label, kind: t.kind === 'pc' ? 'npc' : t.kind, color: t.color, size: t.size, ...('turn' in t ? { turn: t.turn } : {}), hidden: t.hidden, label_only: t.label_only ?? null, model_id: t.model_id ?? null, member_user: null, x: Math.min(1, t.x + 0.03), y: Math.min(1, t.y + 0.03) };
          await addPieces('tokens', [row]); await reload(['tokens']); refreshPanel(); } },
        '-', { label: '🗑 Remove token', danger: true, run: async () => { if (!await confirmBox(`Remove the token "${esc(t.label)}"?`, 'Remove', true)) return; await removePiece('tokens', t.id); refreshPanel(); } });
    } else if (!st.preview && t.member_user === S.user.id) items.push({ label: '🧑 Open my sheet', run: () => rtab('sheet') });
    if (gm && hasAssistant()) items.push('-', askItem({ name: t.label, note: `A ${t.kind === 'pc' ? 'player character' : 'token'} on the tabletop map "${st.board.name}"${t.hidden ? ', hidden from the players' : ''}.` }));
    return showMenu(cx, cy, t.label, items);
  }
  if (target.kind === 'prop') {
    const p = st.props.find(x => x.id === target.id); if (!p) return;
    const name = modelById(p.model_id)?.name || 'Scenery';
    items.push(pingHere({ x: p.x, y: p.y }));
    if (gm) {
      st.selTok = null; if (st.selProp !== p.id) { st.selProp = p.id; st.t3?.update('pieces'); livePanel('models'); }
      items.push(...(st.sea?.menu(at, p.id) || []));
      const save = async row => { Object.assign(p, row); st.t3?.update('pieces'); await savePiece('props', p.id, row); if ('hidden' in row) sync('props'); panel('models'); };
      if (target.door && 'is_open' in p) items.push({ label: p.is_open ? '🚪 Close the door' : '🚪 Open the door', run: () => save({ is_open: !p.is_open }) }, '-');
      const to = p.link_board && st.boards.find(x => x.id === p.link_board);
      if (to) items.push({ label: `🗺 Open ${to.name} (only you see it)`, run: () => openBoard(to.id) }, { label: `🎲 Put ${to.name} on the table`, run: () => goToBoard(to.id) });
      items.push({ label: to ? '🔗 Change the link…' : '🔗 Link to a board…', keep: true, run: () => linkPicker(cx, cy, p) });
      if (to) items.push({ label: '✖ Remove the link', run: () => save({ link_board: null }) });
      items.push('-', { label: '✏️ Edit size, turn and height…', run: () => ctx3d().selectProp(p.id) },
        { label: p.locked ? '🔓 Unlock' : '🔒 Lock in place', run: () => save({ locked: !p.locked }) });
      if ('fog_mode' in p && st.board?.fog) items.push({ label: p.fog_mode === 'shape' ? '☁ Shape shows under fog (make it invisible)' : '☁ Show its shape under fog', run: () => save({ fog_mode: p.fog_mode === 'shape' ? 'hide' : 'shape' }) });
      if (!p.locked && st.board?.grid) items.push({ label: p.snap ? '🧲 Snap to grid: on (turn off)' : '🧲 Snap to grid', run: () => save(p.snap ? { snap: false } : { snap: true, ...snapProp({ ...p, snap: true }) }) });
      if (!p.locked) items.push(...turnItems('props', p.id),
        { label: '➕ Bigger', keep: true, run: () => { const size = Math.min(200, Math.round(p.size * 1.25 * 10) / 10); return save({ size, ...snapProp({ ...p, size }) }); } },
        { label: '➖ Smaller', keep: true, run: () => { const size = Math.max(0.1, Math.round(p.size / 1.25 * 10) / 10); return save({ size, ...snapProp({ ...p, size }) }); } });
      items.push({ label: p.solid ? '⛰ Solid: on (tokens stand on it)' : '⛰ Make solid (tokens stand on it)', run: () => save({ solid: !p.solid }) },
        { label: p.grid !== false ? '▦ Hide the grid on top' : '▦ Show the grid on top', run: () => save({ grid: p.grid === false }) },
        { label: p.hidden ? '👁 Show to players' : '🙈 Hide from players', run: () => save({ hidden: !p.hidden }) },
        { label: '⧉ Copy', run: async () => {
          const row = { board_id: p.board_id, campaign_id: p.campaign_id, model_id: p.model_id, size: p.size, turn: p.turn, lift: p.lift, hidden: p.hidden, grid: p.grid !== false, link_board: p.link_board ?? null, solid: !!p.solid, snap: !!p.snap, ...('fog_mode' in p ? { fog_mode: p.fog_mode } : {}), x: Math.min(1, p.x + 0.03), y: Math.min(1, p.y + 0.03) };
          const [c] = await addPieces('props', [row]); await reload(['props']); st.selProp = c.id; st.t3?.update('pieces'); refreshPanel(); } },
        ...(p.locked ? [] : ['-']), ...(p.locked ? [] : [{ label: '🗑 Remove from the board', danger: true, run: async () => { await removePiece('props', p.id); refreshPanel(); } }]));
    }
    if (gm && hasAssistant()) items.push('-', askItem({ name: modelShort(name), note: `Scenery on the tabletop map "${st.board.name}"${p.hidden ? ', hidden from the players' : ''}.` }));
    return showMenu(cx, cy, (p.locked ? '🔒 ' : '') + modelShort(name), items);
  }
  // A spot on the map.
  if (!at) { if (items.length) showMenu(cx, cy, 'Rings', items.slice(0, -1)); return; }
  items.push(pingHere(at));
  if (gm) {
    items.push(...(st.sea?.menu(at) || []));
    items.push({ label: '♟ Add a token here…', run: () => tokenDialog(null, { x: at.x, y: at.y }) }, { label: '🏷 Add a floating label here…', run: () => tokenDialog(null, { ...LABEL, x: at.x, y: at.y }) });
    items.push({ label: '🧊 Place a model here…', keep: true, run: () => modelPicker(cx, cy, at) });
    if (st.board.fog) {
      const r = Math.round(brushR() * 1e4) / 1e4, pt = [Math.round(at.x * 1e4) / 1e4, Math.round(at.y * 1e4) / 1e4];
      items.push('-', { label: '☀ Reveal around here', run: () => saveFog({ p: pt, r }) }, { label: '☁ Hide around here', run: () => saveFog({ p: pt, r, c: true }) });
    }
  } else if (!st.preview) {
    const mine = st.tokens.find(t => t.member_user === S.user.id && !t.hidden);
    if (mine) items.push({ label: '🎯 Move my token here', run: () => { mine.x = at.x; mine.y = at.y; return saveMove(mine); } });
  }
  if (gm && hasAssistant()) items.push('-', askItem({ name: st.board.name, note: 'The map open on the tabletop.' }));
  showMenu(cx, cy, 'This spot', items);
}
// Opens a board for the DM alone. What players see only changes with 🎲 Put on the table and ⏏ Take off the table.
async function openBoard(id) {
  if (!st.boards.some(x => x.id === id)) return;
  st.editId = id; st.selProp = null; st.gmWhole = false; await reload(); refreshPanel();
  if (st.state.board_id !== id) toast('Only you see this board. Press 🎲 Put on the table when you want your players to see it.');
}
async function takeOff() {
  await q(sb.from('vtt_state').upsert({ campaign_id: S.camp.id, board_id: null, updated_at: new Date().toISOString() }));
  await reload(['state']); drawTitle(); refreshPanel(); toast('Off the table. Players see an empty table now.');
}
// The DM moves the table to another board: it goes on the table for everyone and opens here.
// Before the table moves, the DM picks which tokens (and scenery) come along, so the party
// doesn't have to be set up again. They arrive next to the way back (a piece on the new board
// that links to the old one), or in the middle of the map.
async function goToBoard(id, spot = null) {
  const b = st.boards.find(x => x.id === id); if (!b) return;
  const from = st.state.board_id && st.state.board_id !== id ? st.state.board_id : (st.board && st.board.id !== id ? st.board.id : null);
  const live = () => q(sb.from('vtt_state').upsert({ campaign_id: S.camp.id, board_id: id, updated_at: new Date().toISOString() }));
  const show = async () => { st.editId = id; st.selProp = null; st.gmWhole = false; await reload(); };
  // A board made for a fight knows where the party starts, so there is nothing to ask.
  const x = fightOn(id), my = st;
  if (x) {
    await live(); await show(); if (st !== my || st.board?.id !== id) return;
    await addParty(x.e.board.start ? turnSpot(x.e.board.start, b.rotation) : null, from); refreshPanel(); toast(`Now on the table: ${b.name}`); return;
  }
  // So does one made from a design, by a marker only the DM sees.
  const start = spot ? null : (await q(sb.from('vtt_tokens').select('x,y').eq('board_id', id).eq('kind', 'marker').eq('hidden', true).eq('label', PARTY_START).limit(1)))[0];
  if (start) {
    await live(); await show(); if (st !== my || st.board?.id !== id) return;
    await addParty([start.x, start.y], from); refreshPanel(); toast(`Now on the table: ${b.name}`); return;
  }
  const [toks, props] = from ? await Promise.all([
    q(sb.from('vtt_tokens').select('*').eq('board_id', from).order('created_at')),
    q(sb.from('vtt_props').select('*').eq('board_id', from).order('created_at'))]) : [[], []];
  // A board that was only being looked at has nothing to bring unless the party stands on it.
  if ((toks.length || props.length) && (from === st.state.board_id || toks.some(t => t.kind === 'pc'))) {
    const pick = await carryDialog(b, toks, props); if (!pick) return;
    if (pick.tokens.length || pick.props.length) await carry(from, b, pick, spot);
  }
  await live(); await show(); refreshPanel();
  toast(`Now on the table: ${b.name}`);
}
function carryDialog(to, toks, props) {
  const mname = p => modelShort(modelById(p.model_id)?.name || 'Scenery');
  const row = (kind, id, label, on, note) => `<li><label class="check" style="margin:0"><input type="checkbox" data-carry="${kind}" value="${id}" ${on ? 'checked' : ''}> ${esc(label)} ${note || ''}</label></li>`;
  return new Promise(done => {
    const d = dialog(`<form id="cf"><h2>Going to ${esc(to.name)}</h2>
      <p>Tick what comes along. It leaves this board and appears on ${esc(to.name)}${props.length || toks.length ? ', next to the way back if there is one' : ''}.</p>
      ${toks.length ? `<div class="row"><b>Tokens</b><span class="spacer"></span><button type="button" class="small" data-all="token">All</button><button type="button" class="small" data-none="token">None</button></div>
        <ul class="list vtt-list" style="max-height:34vh;overflow:auto">${toks.map(t => row('token', t.id, t.label, t.kind === 'pc', `<span class="note">${TOKEN_FOLDERS[t.kind] || ''}${t.hidden ? ' · hidden' : ''}</span>`)).join('')}</ul>` : ''}
      ${props.length ? `<div class="row"><b>Scenery</b><span class="spacer"></span><button type="button" class="small" data-all="prop">All</button><button type="button" class="small" data-none="prop">None</button></div>
        <ul class="list vtt-list" style="max-height:24vh;overflow:auto">${props.map(p => row('prop', p.id, mname(p), false, p.hidden ? '<span class="note">hidden</span>' : '')).join('')}</ul>` : ''}
      <div class="row end"><button type="button" id="cfx">Cancel</button><button type="button" id="cfskip">Go without them</button><button class="primary">Bring them and go</button></div></form>`, { wide: true });
    let settled = false; const finish = v => { if (settled) return; settled = true; closeDialog(); done(v); };
    $$('[data-all]', d).forEach(b => b.onclick = () => $$(`[data-carry=${b.dataset.all}]`, d).forEach(c => c.checked = true));
    $$('[data-none]', d).forEach(b => b.onclick = () => $$(`[data-carry=${b.dataset.none}]`, d).forEach(c => c.checked = false));
    $('#cfx', d).onclick = () => finish(null);
    $('#cfskip', d).onclick = () => finish({ tokens: [], props: [] });
    $('#cf', d).onsubmit = e => { e.preventDefault(); const got = k => $$(`[data-carry=${k}]:checked`, d).map(c => c.value);
      finish({ tokens: toks.filter(t => got('token').includes(t.id)), props: props.filter(p => got('prop').includes(p.id)) }); };
    d.addEventListener('close', () => finish(null), { once: true });
  });
}
async function carry(fromId, to, pick, spot) {
  const back = (await q(sb.from('vtt_props').select('x,y').eq('board_id', to.id).eq('link_board', fromId).limit(1)))[0];
  const ax = spot?.[0] ?? back?.x ?? 0.5, ay = spot?.[1] ?? back?.y ?? 0.5, step = 1 / (to.grid || 25);
  // Spots around the arrival point, nearest first (the arrival spot itself stays free for the door).
  const spots = [];
  for (let r = 1; spots.length < pick.tokens.length + pick.props.length && r < 40; r++)
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) spots.push([dx, dy]);
  spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const at = i => ({ x: Math.max(0, Math.min(1, ax + spots[i][0] * step)), y: Math.max(0, Math.min(1, ay + spots[i][1] * step)) });
  let i = 0;
  // A player's character can only be in one place: an older token of theirs on the new board goes.
  const members = pick.tokens.map(t => t.member_user).filter(Boolean);
  if (members.length) await q(sb.from('vtt_tokens').delete().eq('board_id', to.id).in('member_user', members));
  for (const t of pick.tokens) await q(sb.from('vtt_tokens').update({ board_id: to.id, ...at(i++) }).eq('id', t.id));
  for (const p of pick.props) await q(sb.from('vtt_props').update({ board_id: to.id, ...at(i++), ...(p.link_board === to.id ? { link_board: null } : {}) }).eq('id', p.id));
  sync('tokens', 'props');
}
function linkPicker(cx, cy, p) {
  const others = st.boards.filter(b => b.id !== p.board_id);
  if (!others.length) { closeMenu(); toast('Make another board first, then link to it.'); return; }
  const m = showMenu(cx, cy, 'Link to a board', []);
  m.classList.add('vctx-pick');
  m.insertAdjacentHTML('beforeend', `${others.length > 8 ? '<input type="search" placeholder="Find a board…" aria-label="Find a board">' : ''}
    ${folderList('linkpick', inOrder(others), boardFolder, b => `<li data-name="${esc(boardWords(b))}"><button type="button" role="menuitem" data-lb="${b.id}" title="${esc(b.name)}">${b.id === p.link_board ? '✓ ' : ''}${esc(boardShort(b.name))}</button></li>`)}`);
  wireFolders(m, $('input', m)); place(m, cx, cy); ($('input', m) || $('[data-lb]', m))?.focus();
  $$('[data-lb]', m).forEach(btn => btn.onclick = async () => {
    closeMenu();
    try { p.link_board = btn.dataset.lb; st.t3?.update('pieces'); await savePiece('props', p.id, { link_board: p.link_board }); panel('models'); toast('Linked. Right-click it (or double-click it in 3D) to open that board.'); }
    catch (x) { fail(x); reload(); }
  });
}
const isDoor = p => 'is_open' in p && /^site:models\/door-/.test(modelById(p.model_id)?.path || '');
const modelShort = n => n.replace(/^.{1,40}? - (?=.)/, '');
function refreshPanel() { if (st.gm) { for (const t of ['boards', 'tokens', 'models', 'enc', 'sea']) livePanel(t); livePanel('guide'); } }

// The DM's models, the lent ones and those that come with the site. One of the last two joins the campaign's
// models when it is first placed; until then the id of one of the site's starts with 'site:'.
const modelList = () => [...everyModel(), ...SITE_MODELS.filter(x => !st.models.some(m => m.path === x.path))].sort((a, b) => a.name.localeCompare(b.name));
async function ownModel(id) {
  const x = modelList().find(y => y.id === id); if (!x?.site && !x?.shared) return x;
  const my = st, m = await q(sb.from('vtt_models').insert({ campaign_id: S.camp.id, name: x.name, path: x.path, bytes: x.bytes }).select().single());
  if (!my.models.some(y => y.id === m.id)) my.models.push(m); sync('models'); return m;
}

// The models by folder, to place one where they right-clicked.
function modelPicker(cx, cy, at) {
  const m = showMenu(cx, cy, 'Place a model here', []);
  m.classList.add('vctx-pick');
  m.insertAdjacentHTML('beforeend', `<input type="search" placeholder="Find a model…" aria-label="Find a model">
    ${folderList('pick', modelList(), x => modelFolder(x.name), x => `<li data-name="${esc(x.name.toLowerCase())}"><button type="button" role="menuitem" data-pm="${x.id}">${esc(modelShort(x.name))}</button></li>`)}`);
  wireFolders(m, $('input', m));
  place(m, cx, cy); $('input', m).focus();
  $$('.vfold', m).forEach(d => d.addEventListener('toggle', () => place(m, cx, cy)));
  $$('[data-pm]', m).forEach(b => b.onclick = async () => {
    closeMenu();
    try {
      const x = await ownModel(b.dataset.pm), size = await naturalSize(x);
      const [p] = await addPieces('props', [{ board_id: st.board.id, campaign_id: S.camp.id, model_id: x.id, x: at.x, y: at.y, size }]);
      await reload(['props']); st.selProp = p.id; st.t3?.update('pieces'); refreshPanel();
      toast(st.view3d ? `Placed ${modelShort(x.name)}.` : `Placed ${modelShort(x.name)}. Turn on 🧊 3D to see it.`);
    } catch (x) { fail(x); }
  });
}

// Full screen: the browser's own full screen where it has one, and the site's header hidden so
// the table fills the screen like an app. Esc (or the button) brings everything back.
function fullScreen(on) {
  document.body.classList.toggle('vtt-app', on);
  const b = $('#vfs'); if (b) { b.setAttribute('aria-pressed', on); b.classList.toggle('primary', on); b.innerHTML = `⛶ <span class="lbl">${on ? 'Exit full screen' : 'Full screen'}</span>`; }
  const el = document.documentElement, fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (on && !fsEl) (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
  if (!on && fsEl) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
  setTimeout(() => { if (st) { layout(); st.fitView?.(); } }, 60);
}
const fsOff = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && document.body.classList.contains('vtt-app')) fullScreen(false); };
document.addEventListener('fullscreenchange', fsOff); document.addEventListener('webkitfullscreenchange', fsOff);

// WASD and the arrow keys slide your own view: the flat map scrolls, the 3D camera glides. Q and E turn
// the 3D camera, Z raises it and X lowers it.
// Ignored while typing, with a dialog or menu open, or with Ctrl/Cmd/Alt held.
const PAN_KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyQ: [0, 0, -1], KeyE: [0, 0, 1], KeyZ: [0, 0, 0, 1], KeyX: [0, 0, 0, -1] };
const held = new Set(); let panRaf = 0, panLast = 0;
function panStop() { held.clear(); cancelAnimationFrame(panRaf); panRaf = 0; st?.t3?.steer(0, 0, 0, 0); }
function panKey(e) {
  if (!PAN_KEYS[e.code]) return;
  if (e.type === 'keyup') { held.delete(e.code); return; }
  const t = e.target;
  if (e.ctrlKey || e.metaKey || e.altKey || !st?.board || $('#dlg[open]') || $('#vctx') || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
  e.preventDefault(); held.add(e.code);
  if (!panRaf) { panLast = performance.now(); panRaf = requestAnimationFrame(panStep); }
}
function panStep(now) {
  const dt = Math.min(0.25, (now - panLast) / 1000); panLast = now;
  let x = 0, y = 0, r = 0, h = 0; for (const k of held) { x += PAN_KEYS[k][0]; y += PAN_KEYS[k][1]; r += PAN_KEYS[k][2] || 0; h += PAN_KEYS[k][3] || 0; }
  x = Math.sign(x); y = Math.sign(y);
  if (st?.view3d) st.t3?.steer(x, y, Math.sign(r), Math.sign(h));
  if (!held.size || !st) { panRaf = 0; return; }
  if (x || y) {
    if (!st.view3d) { const sc = $('#vscroll', st.m); sc?.scrollBy(x * 700 * dt, -y * 700 * dt); }
  }
  panRaf = requestAnimationFrame(panStep);
}

// ------------------------------------------------------------------ turning and resizing pieces
// R turns the piece under the pointer, or else the one last touched, by 45°; Shift+R turns it back.
// The DM turns any token and unlocked scenery, a player their own token.
const turnItems = (part, id) => [{ label: '↻ Turn 45° (R)', keep: true, run: () => turnPiece(part, id, 45) }, { label: '↺ Turn back 45° (Shift+R)', keep: true, run: () => turnPiece(part, id, -45) }];
function turnKey(e) {
  if (e.code !== 'KeyR' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !st?.board || st.preview || $('#dlg[open]')) return;
  if (e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
  const mine = t => t && (st.gm || t.member_user === S.user.id), tok = id => { const t = st.tokens.find(x => x.id === id); return mine(t) && !labelOnly(t) ? ['tokens', t] : null; };
  const prop = id => { const p = st.gm && st.props.find(x => x.id === id); return p ? ['props', p] : null; };
  const over = st.view3d ? st.t3?.under() : { kind: 'token', id: $('#vtokens .vtok:hover', st.m)?.dataset.tok };
  const under = over?.kind === 'token' ? tok(over.id) : over?.kind === 'prop' ? prop(over.id) : null, own = st.gm ? null : st.tokens.find(mine);
  const all = under ? [under] : [tok(st.selTok), st.view3d && prop(st.selProp), own && tok(own.id)].filter(Boolean), hit = all.find(([, x]) => !x.locked);
  e.preventDefault();
  if (!hit) { toast(all.length ? 'That piece is locked. Right-click it and choose 🔓 Unlock to turn it.' : 'Point at a token or model, then press R to turn it.'); return; }
  if (!('turn' in hit[1])) { toast('Tokens can\'t be turned yet.'); return; }
  turnPiece(hit[0], hit[1].id, e.shiftKey ? -45 : 45);
}
// The piece turns at once. Several quick turns are saved together, once they stop.
function turnPiece(part, id, by) {
  const my = st, x = my[part].find(o => o.id === id); if (!x || x.locked) return;
  const turn = x.turn = ((Math.round(x.turn) + by) % 360 + 360) % 360, saves = my.turning ||= new Map();
  my.wrote.set(id, Date.now()); bump(part, my); showPieces(part);
  clearTimeout(saves.get(id)?.t);
  const save = async () => {
    clearTimeout(saves.get(id)?.t); saves.delete(id);
    const mark = () => { my.wrote.set(id, Date.now()); bump(part, my); };
    try {
      if (st === my) await savePiece(part, id, { turn });
      else { mark(); try { await q(my.gm ? sb.from('vtt_' + part).update({ turn }).eq('id', id) : sb.rpc('vtt_turn', { p_token: id, p_turn: turn })); } finally { mark(); } }
      if (st === my && part === 'props') livePanel('models');
    } catch (e) { fail(e); if (st === my) reload(); }
  };
  saves.set(id, { save, t: setTimeout(save, 250) });
}
// Token sizes, in squares. A token that stood on the squares stays lined up with them.
const SIZES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10];
async function sizeToken(id, way) {
  const t = st.tokens.find(x => x.id === id); if (!t) return;
  const size = way > 0 ? SIZES.find(s => s > t.size + 1e-3) : SIZES.findLast(s => s < t.size - 1e-3);
  if (!size) { toast(way > 0 ? 'That is as big as a token gets.' : 'That is as small as a token gets.'); return; }
  const on = snap(t), row = { size, ...(Math.hypot(on.x - t.x, on.y - t.y) < 1e-4 ? snap({ x: t.x, y: t.y, size }) : {}) };
  Object.assign(t, row); drawTokens();
  try { await savePiece('tokens', id, row); } catch (x) { fail(x); reload(); }
}

function snap(t) {
  if (!st.board.grid) return t;
  const { w, h } = mapSize(), s = cell(), half = Math.max(1, Math.round(t.size)) % 2 ? s / 2 : 0;
  const sx = Math.round((t.x * w - half) / s) * s + half, sy = Math.round((t.y * h - half) / s) * s + half;
  return { x: Math.max(0, Math.min(1, sx / w)), y: Math.max(0, Math.min(1, sy / h)) };
}

// Scenery with 🧲 Snap to grid on lines up with the squares: its size (rounded) is how many squares
// it covers, so odd sizes sit in the middle of a square and even sizes on a line crossing, like tokens.
function snapProp(p, x = p.x, y = p.y) {
  if (!p.snap || !st.board?.grid) return { x, y };
  return snap({ x, y, size: Math.max(1, Math.round(p.size)) });
}

// A token on its way: the others hear of it when it has reached another square, and one drag keeps to
// about 40 live messages a second however many windows are open.
function sayDrag(t) {
  const d = st.drag, now = Date.now(); if ((d.x === t.x && d.y === t.y) || now - d.sent < Math.max(120, windowsHere() * 25)) return;
  Object.assign(d, { sent: now, x: t.x, y: t.y }); st.rt?.send({ type: 'broadcast', event: 'drag', payload: { id: t.id, x: t.x, y: t.y } });
}

function ping(p) {
  const payload = { x: p.x, y: p.y, name: st.gm ? 'DM' : (S.me.char_name || S.profile?.display_name || ''), color: st.gm ? '#b7791f' : '#2b6cb0' };
  showPing(payload); st.rt?.send({ type: 'broadcast', event: 'ping', payload });
}
function showPing({ x, y, name, color }) {
  st?.t3?.ping(x, y, /^#[0-9a-f]{6}$/i.test(color) ? color : '#b7791f', String(name || '').slice(0, 40));
  const board = $('#vin', st?.m || document); if (!board || !st.board) return;
  const { w, h } = mapSize();
  const el = Object.assign(document.createElement('div'), { className: 'vping' });
  el.style.left = x * w + 'px'; el.style.top = y * h + 'px'; el.style.setProperty('--c', /^#[0-9a-f]{6}$/i.test(color) ? color : '#b7791f');
  el.innerHTML = `<i></i><span>${esc(String(name || '').slice(0, 40))}</span>`;
  board.append(el); setTimeout(() => el.remove(), 2600);
}

// ------------------------------------------------------------------ handouts and the sheet, inside the table
// Shows a handout over the map, inside the table. With a crop ({x,y,w,h}, fractions of the
// picture) only that part is shown, zoomed to fit. The DM can drag a box to show players a part.
async function showHandout(id, crop = null) {
  const h = await q(sb.from('handouts').select('*').eq('id', id).maybeSingle()).catch(() => null);
  const v = $('#vview', st.m); if (!h || !v) return;
  const img = h.file_path && !/\.pdf$/i.test(h.file_path);
  v.innerHTML = `<div class="vtt-vhead"><b>${esc(h.title)}</b>${crop ? ' <span class="tag">part</span>' : ''}<span class="spacer"></span>
      ${st.gm && img ? `<button class="small" id="vvrot" title="Turn the picture a quarter turn clockwise (for everyone)">↻ Rotate</button><button class="small" id="vvcrop" title="Drag a box to show players just that part">✂️ Crop</button>${crop ? '<button class="small" id="vvwhole">Show the whole page</button>' : ''}` : ''}
      ${readLink({ handout: h.id })}<button class="small" id="vvclose" aria-label="Close the handout">✕ Close</button></div>
    <div class="vtt-vbody">${h.file_path ? (img ? `<div class="vcrop"><div class="vrot"><img data-file="${esc(h.file_path)}" alt="${esc(h.title)}" draggable="false"></div><div id="vcbox" hidden></div></div>` : `<a class="btn" data-read href="${esc(readHref({ handout: h.id }))}">📄 Open the PDF</a>`) : ''}${h.body && !crop ? `<div class="prose">${fmt(h.body)}</div>` : ''}</div>`;
  v.hidden = false; st.viewId = id;
  $('#vvclose', v).onclick = closeView;
  hydrateFiles(v);
  const pic = $('.vcrop img', v);
  if (pic) {
    pic.dataset.rot = h.rotation || 0;
    const fit = () => fitCrop(v, crop);
    if (pic.complete && pic.naturalWidth) fit(); else pic.addEventListener('load', fit, { once: true });
    st.fitView = fit;
  }
  if ($('#vvcrop', v)) $('#vvcrop', v).onclick = () => cropMode(v, h, crop);
  if ($('#vvrot', v)) act($('#vvrot', v), () => rotateHandout(h, crop));
  if ($('#vvwhole', v)) act($('#vvwhole', v), async () => { await q(sb.rpc('vtt_spotlight', { p_campaign: S.camp.id, p_handout: h.id })); toast('Showing the whole page.'); showHandout(h.id); });
}

// Sizes the picture so the crop box (or the whole picture) fills the viewer.
function fitCrop(v, crop) {
  const box = $('.vcrop', v), pic = $('img', box), body = $('.vtt-vbody', v);
  if (!pic?.naturalWidth) return;
  const rot = +pic.dataset.rot || 0, c = crop || { x: 0, y: 0, w: 1, h: 1 }, [nw, nh] = turned(pic.naturalWidth, pic.naturalHeight, rot);
  const W = body.clientWidth - 20, H = body.clientHeight - 20 - ($('.prose', body)?.offsetHeight || 0);
  const k = Math.max(0.05, Math.min(W / (c.w * nw), Math.max(160, H) / (c.h * nh)));
  Object.assign(box.style, { width: c.w * nw * k + 'px', height: c.h * nh * k + 'px' });
  Object.assign($('.vrot', box).style, { width: nw * k + 'px', height: nh * k + 'px', left: -c.x * nw * k + 'px', top: -c.y * nh * k + 'px' });
  rotImg(pic, nw * k, nh * k, rot);
}

// DM: turn a handout's picture a quarter turn clockwise. If it is being shown to the table, show it
// again so players see it turned (a shown part turns with the picture).
async function rotateHandout(h, crop) {
  const rotation = ((h.rotation || 0) + 90) % 360;
  await q(sb.from('handouts').update({ rotation }).eq('id', h.id));
  const c = turnBox(crop);
  if (st.state.spotlight === h.id) {
    if (c) await q(sb.rpc('vtt_spotlight_crop', { p_campaign: S.camp.id, p_handout: h.id, p_crop: c }));
    else await q(sb.rpc('vtt_spotlight', { p_campaign: S.camp.id, p_handout: h.id }));
  }
  showHandout(h.id, c);
}

// DM: drag a box on the whole picture, then show that part to the table.
function cropMode(v, h, crop) {
  if (crop) { fitCrop(v, null); }
  const box = $('.vcrop', v), sel = $('#vcbox', box);
  $('#vvcrop', v).outerHTML = '<span class="note" id="vvhint">Drag a box over the part to show</span>';
  box.classList.add('cropping');
  const pos = e => { const r = box.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
  box.onpointerdown = e => {
    if (e.button !== 0) return; e.preventDefault(); box.setPointerCapture(e.pointerId);
    const a = pos(e); let b = a; sel.hidden = false;
    const show = () => Object.assign(sel.style, { left: Math.min(a.x, b.x) * 100 + '%', top: Math.min(a.y, b.y) * 100 + '%', width: Math.abs(a.x - b.x) * 100 + '%', height: Math.abs(a.y - b.y) * 100 + '%' });
    show();
    box.onpointermove = ev => { b = pos(ev); show(); };
    box.onpointerup = () => {
      box.onpointermove = box.onpointerup = null;
      const c = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
      if (c.w < 0.02 || c.h < 0.02) { sel.hidden = true; return; }
      const hint = $('#vvhint', v);
      hint.outerHTML = '<button class="small primary" id="vvshow">🖥 Show this part</button><button class="small" id="vvredo">Cancel</button>';
      act($('#vvshow', v), async () => { await q(sb.rpc('vtt_spotlight_crop', { p_campaign: S.camp.id, p_handout: h.id, p_crop: c })); toast('Showing that part to the table.'); box.onpointerdown = null; showHandout(h.id, c); });
      $('#vvredo', v).onclick = () => showHandout(h.id, crop);
    };
  };
}

function closeView() { const v = $('#vview', st.m); if (v) { v.hidden = true; v.innerHTML = ''; } st.viewId = null; st.fitView = null; }

function rtab(k) {
  document.dispatchEvent(new CustomEvent('tablepane', { detail: k })); // (on a phone it lies over the map)
  $$('[data-rt]', st.m).forEach(x => x.classList.toggle('on', x.dataset.rt === k));
  $$('[data-pane]', st.m).forEach(p => p.hidden = p.dataset.pane !== k);
  if (k === 'sheet') sheetPane();
  if (k === 'hand') handList();
}

async function sheetPane() {
  const el = $('[data-pane=sheet]', st.m); if (el.firstChild) return;
  if (!S.me.char_id) { el.innerHTML = `<p class="muted" style="padding:12px">Choose your character first, on the <a href="${route('character')}">Character sheet</a> page.</p>`; return; }
  el.innerHTML = `<iframe class="vtt-sheet" title="Character sheet for ${esc(S.me.char_name || '')}" src="${esc(await (await import('./campaign.js')).mySheet('play'))}"></iframe>`;
  (await import('./campaign.js')).bridgeSheet?.();
}

async function handList() {
  const el = $('[data-pane=hand]', st.m);
  const rows = bookSort(await q(sb.from('handouts').select('id,title,body,file_path').eq('campaign_id', S.camp.id).order('revealed_at', { ascending: false })));
  el.innerHTML = rows.length ? `<ul class="list vtt-list">${rows.map(h => `<li><a href="#" class="main" data-open="${h.id}">${esc(h.title)}</a>${readLink({ handout: h.id }, '🗗')}</li>`).join('')}</ul>` : '<p class="muted">Nothing has been shared yet.</p>';
  import('./library.js').then(l => l.loadDocs()).then(docs => el.insertAdjacentHTML('afterbegin', docs.filter(d => d.pdf_path && d.audience === 'player').map(d => `<p>${readLink({ doc: d.doc }, '📖 ' + esc(d.title), 'btn')}</p>`).join('')), () => {});
  $$('[data-open]', el).forEach(a => a.onclick = e => { e.preventDefault(); showHandout(a.dataset.open); });
}

// ------------------------------------------------------------------ DM panels
// Each list opens in a window of its own. The docked one sits beside the buttons and gives way to the
// next; windows the DM has undocked (makeroom.js) stay open until they are closed.
const sideOf = tab => $(`.vtt-side[data-list="${tab}"]`, st.m);
const isOpen = tab => !!sideOf(tab);
const bodyOf = tab => $('.vtt-body', sideOf(tab) || document.createElement('i'));
const OPEN_KEY = '7ds-gm-open';
function tabsLit() {
  const open = $$('.vtt-side', st.m).map(w => w.dataset.list);
  $$('.vtt-tabs [data-tab]', st.m).forEach(b => { const on = open.includes(b.dataset.tab); b.classList.toggle('on', on); b.setAttribute('aria-expanded', on); });
  $('.vtt', st.m).classList.toggle('panel-open', !!open.length);
  if (innerWidth > 900) localStorage.setItem(OPEN_KEY, JSON.stringify(open.filter(t => st.room.undocked(t))));
}
function openTab(tab) {
  const t = TABS.find(x => x[0] === tab); if (!t) return;
  if (!st.room) { st.early = tab; return; } // pressed before the table had loaded: opens when it has
  if (isOpen(tab)) { st.room.raise(sideOf(tab)); return; }
  const w = Object.assign(document.createElement('aside'), { className: 'vtt-side', innerHTML: `<div class="row vtt-sidehead"><h2>${t[1]} ${t[2]}</h2><span class="spacer"></span><button class="small" data-dock></button><button class="small" data-x aria-label="Close ${t[2]}">✕</button></div><div class="vtt-body"></div>` });
  w.dataset.list = tab; w.setAttribute('aria-label', t[2]);
  $('[data-x]', w).onclick = () => closeTab(tab);
  $('[data-dock]', w).onclick = () => st.room.toggle(w);
  $('#vdice', st.m).before(w);
  st.room.raise(w); if (innerWidth <= 900 || !st.room.undocked(tab)) makeWay(tab); else tabsLit();
  panel(tab);
}
function closeTab(tab) { sideOf(tab)?.remove(); tabsLit(); }
// One window fits in the dock (and one sheet on a small screen): the others there close.
function makeWay(tab) { for (const w of $$('.vtt-side', st.m)) if (w.dataset.list !== tab && (innerWidth <= 900 || !st.room.undocked(w.dataset.list))) w.remove(); tabsLit(); }

// Someone else's change redraws an open list, but not under a button that is being pressed (the
// click would be lost), while something is being typed, or while a chosen file is waiting to be
// uploaded (it would be forgotten).
let pressing = null, letGo = 0; const waiting = {};
addEventListener('pointerdown', e => { clearTimeout(letGo); /* (the end of the press before this one) */ pressing = e.target.closest?.('.vtt-body') || null; }, true);
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { letGo = setTimeout(() => { pressing = null; }); }, true);
function livePanel(...tabs) {
  if (!st?.gm) return;
  for (const tab of tabs.length ? tabs : TABS.map(t => t[0])) {
    clearTimeout(waiting[tab]);
    const el = bodyOf(tab); if (!el?.isConnected) continue;
    const at = document.activeElement, typing = el.contains(at) && at.matches('input,textarea') && (tab === 'enc' || at.value !== at.defaultValue);
    if (pressing === el || typing || [...el.querySelectorAll('input[type=file]')].some(i => i.files.length)) waiting[tab] = setTimeout(livePanel, 300, tab); else panel(tab);
  }
}
async function panel(tab) {
  const el = bodyOf(tab); if (!el) return;
  try {
    if (tab === 'boards') return boardsPanel(el);
    if (tab === 'tokens') return tokensPanel(el);
    if (tab === 'handouts') return handoutsPanel(el);
    if (tab === 'models') return modelsPanel(el);
    if (tab === 'party') return partyPanel(el);
    if (tab === 'enc') return encPanel(el);
    if (tab === 'sea') return st.sea?.panel(el);
    if (tab === 'guide') {
      if ($('.vguide', el)) { st.guide?.redraw(); return; } // (it follows its own state; the board on the table may have changed)
      const my = st, box = Object.assign(document.createElement('div'), { className: 'vguide' }); el.replaceChildren(box);
      const { guidedPanel } = await import('./guided.js');
      const g = await guidedPanel(box, { table: guideTable, launch: async (...a) => my.fight ? my.fight.launch(...a) : toast('The table is still loading. Try again in a moment.', { err: true }) });
      if (box.isConnected) my.guide = g; return;
    }
    if (tab === 'scene' && !$('.vscene', el)) { // (like the notes, never redrawn while open: outcomes are typed here)
      const box = Object.assign(document.createElement('div'), { className: 'vscene', innerHTML: '<div class="loading"></div>' }); el.replaceChildren(box);
      const goal = Object.assign(document.createElement('div'), { className: 'tip prose', id: 'vgoal', hidden: true }); el.prepend(goal); objectives();
      const { scenePanel } = await import('./adventure.js');
      return await scenePanel(box, null, { launch: (...a) => st.fight ? st.fight.launch(...a) : toast('The table is still loading. Try again in a moment.', { err: true }) });
    }
    if (tab === 'sound') { if (!$('.snd', el)) (await import('./soundboard.js')).soundboard(el); return; } // (it keeps itself up to date)
    if (tab === 'notes' && !$('.vtt-toolbox', el)) { const box = Object.assign(document.createElement('div'), { className: 'vtt-toolbox' }); el.replaceChildren(box); return toolsPanel(box, ['notes']); } // (never redrawn while open: it is being typed in)
  } catch (x) { fail(x); }
}

// ------------------------------------------------------------------ folders
// Long lists in the side panel are grouped into folders that open and close, so the DM is not
// scrolling past everything. Which folders are open is remembered in this browser.
const FOLD_KEY = '7ds-vtt-folders';
const foldState = () => { try { return JSON.parse(localStorage.getItem(FOLD_KEY)) || {}; } catch { return {}; } };
// Models and scenery: "Building - Tavern" goes in the folder "Building". Rename one to move it.
const modelFolder = n => (/^(.{1,40}?) - ./.exec(n || '')?.[1].trim()) || 'Scenery';
// Handouts: the group a book handout came from ("Player maps · Adventure Book, page 203").
const handoutFolder = h => (/^(.{1,40}?) · Adventure Book, page \d+/.exec(h.body || '')?.[1]) || 'Your handouts';
const TOKEN_FOLDERS = { pc: 'Party', npc: 'NPCs', monster: 'Monsters', marker: 'Markers' };

// items → <details> folders. li(x) draws one row; `open(x)` marks a row whose folder starts open
// (the one being edited). Short lists start with their folders open. A single folder is drawn as a plain list.
function folderList(kind, items, folderOf, li, { empty = 'Nothing here yet.', sort = false, open = () => false } = {}) {
  if (!items.length) return `<ul class="list vtt-list"><li class="muted">${empty}</li></ul>`;
  const groups = new Map();
  for (const x of items) { const f = folderOf(x); if (!groups.has(f)) groups.set(f, []); groups.get(f).push(x); }
  if (groups.size === 1) return `<ul class="list vtt-list">${items.map(li).join('')}</ul>`;
  let names = [...groups.keys()];
  if (sort) names = names.sort((a, b) => a.localeCompare(b));
  const saved = foldState();
  return `<div class="vfolds" data-fkind="${kind}">${names.map(f => {
    const rows = groups.get(f), key = `${kind}:${f}`;
    return `<details class="vfold" data-fold="${esc(key)}" data-small="${items.length <= 12 ? 1 : 0}" ${rows.some(open) || (key in saved ? saved[key] : items.length <= 12) ? 'open' : ''}><summary>📁 ${esc(f)} <span class="note">${rows.length}</span></summary><ul class="list vtt-list">${rows.map(li).join('')}</ul></details>`;
  }).join('')}</div>`;
}
// Remembers folders as they are opened and closed, and wires a search box (if any) that looks
// through every folder and opens the ones with matches.
function wireFolders(el, find) {
  $$('.vfold', el).forEach(d => d.addEventListener('toggle', () => {
    if (el.dataset.finding) return;
    const s = foldState(); s[d.dataset.fold] = d.open ? 1 : 0;
    localStorage.setItem(FOLD_KEY, JSON.stringify(s));
  }));
  if (!find) return;
  find.oninput = () => {
    const v = find.value.trim().toLowerCase(), saved = foldState();
    el.dataset.finding = '1';
    $$('[data-name]', el).forEach(li => li.hidden = !!v && !li.dataset.name.includes(v));
    $$('.vfold', el).forEach(d => {
      const hits = $$('[data-name]', d).filter(li => !li.hidden).length;
      d.hidden = !!v && !hits; d.open = v ? hits > 0 : (d.dataset.fold in saved ? !!saved[d.dataset.fold] : d.dataset.small === '1') || !!$('li.sel', d);
    });
    setTimeout(() => delete el.dataset.finding);
  };
}

// A board from a design the GM assistant wrote: shown first, then made and opened for the DM alone.
async function newDesign(text = '') {
  const { designDialog, fromAssistant } = await import('./boardmake.js');
  const with_ = { models: everyModel(), sizeOf: naturalSize, boards: st.boards, made: async id => { sync('boards'); await reload(); await loadFights(); await openBoard(id); if (!st.view3d) await toggle3d(true); } };
  return text ? fromAssistant(text, with_) : designDialog(with_);
}

function boardsPanel(el) {
  if (!el.isConnected) return; // closed meanwhile
  const onTable = st.state?.board_id; // (the window can open before the table is loaded)
  el.innerHTML = `<button class="primary small" id="nb" style="width:100%">➕ New board</button>
    <button class="small" id="nland" style="width:100%;margin-top:6px">🏔 New board from a landscape</button>
    ${hasAssistant() ? '<button class="small" id="nbdesign" style="width:100%;margin-top:6px" title="Describe a scene to your GM assistant, copy the board it makes and paste it here">🧙 Paste a board from the GM assistant</button>' : ''}
    ${st.boards.length > 8 ? '<input type="search" id="bfind" placeholder="Find a board: quest, place or landscape" aria-label="Find a board" style="margin-top:6px">' : ''}
    ${folderList('boards', inOrder(st.boards), boardFolder, b => { const x = fightOn(b.id), about = [x?.n && `${x.scene}${x.page ? `, page ${x.page}` : ''}`, landName(b)].filter(Boolean).join(' · ');
      return `<li class="${b.id === st.editId ? 'sel' : ''}" data-name="${esc(boardWords(b))}"><a href="#" class="main" data-b="${b.id}" title="${esc(b.name)}">${x ? `⚔️ ${x.n ? x.n + '. ' : ''}` : ''}${esc(boardShort(b.name))}${b.id === onTable ? ' <span class="tag ok">on the table</span>' : ''}${about ? `<span class="note" style="display:block">${esc(about)}</span>` : ''}</a></li>`; }, { empty: 'No boards yet.', open: b => b.id === st.editId || b.id === onTable })}
    ${st.board ? `<div class="card" style="padding:10px"><h3 style="margin-top:0">${esc(st.board.name)}</h3>
      ${fightOn(st.board.id) ? `<button class="primary" id="brun" style="width:100%;margin-bottom:6px" ${st.fight?.running() ? 'disabled title="A fight is already running"' : ''}>⚔️ Run this encounter</button><p class="note" style="margin:0 0 6px">Starts the fight with the foes already standing here, hidden until you show them. Players see the board once you put it on the table, and the party arrives in its starting place.</p>` : ''}
      ${st.board.id === onTable ? '<button class="small" id="offt" style="width:100%">Take off the table</button>' : '<button class="small primary" id="ont" style="width:100%">🎲 Put on the table</button>'}
      <label class="fld"><span>Grid squares across (0 = no grid)</span><input type="number" id="bgrid" min="0" max="200" value="${st.board.grid}">${printedGrid(st.board) ? '<small class="note">This map has its own squares printed, so the table draws none on top.</small>' : ''}</label>
      <label class="check"><input type="checkbox" id="bfog" ${st.board.fog ? 'checked' : ''}> Fog of war (players see only revealed areas)</label>
      <div class="row"><button class="small" id="fogall">Reveal all</button><button class="small" id="fognone">Hide all</button></div>
      <p class="note" style="margin:6px 0 0">${st.board.crop ? 'The map is cropped: everyone sees just that part, blown up. 🗺 Whole map (above the map) shows you all of it.' : 'Players see the whole map. Use ✂️ Crop view to show them just part of it.'}</p>
      ${st.board.crop ? '<button class="small" id="cropclear" style="width:100%">Remove the crop (everyone sees the whole map)</button>' : ''}
      <div class="row" style="margin-top:6px"><button class="small" id="bedit">Rename or change map</button>${groundOf(st.board) ? '<button class="small" id="bland" title="A new board with this ground and nothing on it. This board stays as it is.">🏔 New board from this landscape</button>' : ''}${st.sea?.state() ? '' : '<button class="small" id="bcopy" title="A second board with the same ground, scenery and creatures. This board stays as it is.">📄 Copy this board</button>'}<button class="small danger" id="bdel">Delete</button></div>
      <p class="note">Use ☀ Reveal and ☁ Hide above the map to open or close areas: drag a ▭ Box, or pick 🖌 Brush to paint like an eraser (Reveal) or paint fog back on (Hide). Alt-click (or 📍) pings a spot for everyone. Hold F (or drag with 👉) to show everyone where you point.</p></div>` : ''}`;
  act($('#nb', el), () => boardDialog());
  act($('#nland', el), () => landDialog());
  act($('#nbdesign', el), () => newDesign());
  wireFolders(el, $('#bfind', el));
  $$('[data-b]', el).forEach(a => a.onclick = async e => { e.preventDefault(); st.editId = a.dataset.b; st.selProp = null; st.gmWhole = false; await reload([]); draw(); boardsPanel(el); });
  if (!st.board) return;
  const b = st.board;
  act($('#brun', el), () => runFight(fightOn(b.id)));
  act($('#ont', el), () => goToBoard(b.id));
  act($('#offt', el), takeOff);
  // Scenery sizes and heights are counted in squares, so a new grid would grow or shrink every
  // piece and lift or sink it. Rescale them so they stay exactly where they are on the map.
  $('#bgrid', el).onchange = async e => {
    const g = Math.max(0, Math.min(200, Math.floor(+e.target.value || 0))), k = (g || 25) / (b.grid || 25);
    try {
      const c = newChange('the grid'); await saveBoard(b.id, { grid: g }, c); b.grid = g;
      if (k !== 1) {
        const mine = st.props.filter(p => p.board_id === b.id), r1 = v => Math.round(v * 100) / 100;
        for (const p of mine) { p.size = Math.max(0.1, Math.min(200, r1(p.size * k))); p.lift = Math.max(-50, Math.min(200, r1(p.lift * k))); }
        await Promise.all(mine.map(p => savePiece('props', p.id, { size: p.size, lift: p.lift }, c)));
      }
    } catch (x) { fail(x); await reload(); }
    layout();
  };
  $('#bfog', el).onchange = async e => { b.fog = e.target.checked; drawFog(); await saveBoard(b.id, { fog: b.fog }).catch(fail); };
  act($('#fogall', el), async () => { b.reveals = [{ x: 0, y: 0, w: 1, h: 1 }]; drawFog(); await saveBoard(b.id, { reveals: b.reveals }); });
  act($('#fognone', el), async () => { b.reveals = []; b.fog = true; drawFog(); await saveBoard(b.id, { reveals: [], fog: true }); boardsPanel(el); });
  act($('#bedit', el), () => boardDialog(b));
  act($('#bcopy', el), async () => (await import('./boardcopy.js')).copyDialog(b, landName(b), async id => { sync('boards'); await reload(); refreshPanel(); await openBoard(id); toast('Your copy is ready. Only you see it.'); }));
  if (groundOf(b)) act($('#bland', el), () => landDialog(groundOf(b)));
  act($('#cropclear', el), async () => { await saveBoard(b.id, { crop: null }); b.crop = null; layout(); boardsPanel(el); });
  act($('#bdel', el), async () => { if (!await confirmBox(`Delete the board "${esc(b.name)}" and its tokens?`, 'Delete', true)) return; await q(sb.from('vtt_boards').delete().eq('id', b.id)); if (fightOn(b.id)?.node === null) await (await import('./boardmake.js')).forgetFight(b.id); sync('boards'); st.editId = null; await reload(); boardsPanel(el); });
}

async function bookMaps() {
  const list = await q(sb.rpc('library_adventures')).catch(() => []);
  const out = [];
  for (const a of list) {
    const r = (await q(sb.from('library_adventure').select('content').eq('doc', a.doc).is('parent', null).limit(1)))[0];
    for (const h of r?.content?.handouts || []) if (h.kind === 'map' && !out.some(o => o.path === 'lib:' + h.library_path)) out.push({ path: 'lib:' + h.library_path, title: h.title, from: a.title });
  }
  return bookSort(out);
}

async function boardDialog(b) {
  const [maps, hand] = await Promise.all([bookMaps(), q(sb.from('handouts').select('id,title,file_path,kind,body').eq('campaign_id', S.camp.id).not('file_path', 'is', null).order('created_at'))]);
  const imgs = bookSort(hand.filter(h => !/\.pdf$/i.test(h.file_path)));
  const d = dialog(`<form id="bf"><h2>${b ? 'Edit board' : 'New board'}</h2>
    <label class="fld"><span>Name</span><input name="name" required maxlength="120" value="${esc(b?.name || '')}" placeholder="Bellhaven harbor"></label>
    <fieldset style="border:1px solid var(--line);border-radius:8px"><legend>Map</legend>
     ${maps.length ? `<label class="check"><input type="radio" name="src" value="book" ${!b ? 'checked' : ''}> A player map from the book</label><select name="book" aria-label="Book map">${maps.map(x => `<option value="${esc(x.path)}" ${b?.map_path === x.path ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>` : '<p class="note">Install an adventure to pick its player maps here.</p>'}
     ${imgs.length ? `<label class="check"><input type="radio" name="src" value="handout"> A picture from your handouts</label><select name="handout" aria-label="Handout">${imgs.map(h => `<option value="${esc(h.file_path)}">${esc(h.title)}</option>`).join('')}</select>` : ''}
     <label class="check"><input type="radio" name="src" value="upload" ${!maps.length && !b ? 'checked' : ''}> Upload a picture</label><input type="file" name="file" accept="image/*">
     <label class="check"><input type="radio" name="src" value="blank"> No picture: a blank board to build from 3D models (a ship's hold, a room)</label>
     ${b ? '<label class="check"><input type="radio" name="src" value="keep" checked> Keep the current map</label>' : ''}
    </fieldset>
    ${b ? '' : `<div class="grid2"><label class="fld"><span>Grid squares across (0 = none)</span><input type="number" name="grid" min="0" max="200" value="0"></label><label class="check" style="align-self:end"><input type="checkbox" name="fog" checked> Start covered by fog</label></div>`}
    <p class="note">Use player maps or pictures players may see in full. Fog hides areas on screen, so keep secret GM maps off the table.</p>
    <div class="row end"><button type="button" id="bcancel">Cancel</button><button class="primary">Save</button></div></form>`, { wide: true });
  act($('#bcancel', d), () => closeDialog());
  $('#bf', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target; const src = f.src?.value || 'upload';
    try {
      let path = b?.map_path || null;
      if (src === 'book') path = f.book.value;
      else if (src === 'handout') path = f.handout.value;
      else if (src === 'blank') path = null;
      else if (src === 'upload') { const file = f.file.files[0]; if (!file) throw new Error('Choose a picture to upload.'); path = await uploadFile(file, 'gm'); }
      const row = { name: f.name.value.trim(), map_path: path };
      if (b && path !== b.map_path) { row.crop = null; row.rotation = 0; }
      if (b) await saveBoard(b.id, row);
      else { const nb = await q(sb.from('vtt_boards').insert({ ...row, campaign_id: S.camp.id, grid: Math.max(0, Math.min(200, +f.grid.value || 0)), fog: f.fog.checked, reveals: [] }).select().single()); st.editId = nb.id; }
      closeDialog(); await reload(); panel('boards');
    } catch (x) { fail(x); }
  };
}

// A new board with one of the painted landscapes: its ground and heights, and nothing standing on it.
// The boards already made with that landscape are not touched.
// (Boards the GM assistant made have a ground of their own, kept with the campaign's files.)
const groundOf = b => GROUNDS.find(g => g.path === b.map_path) || (ownLand(b.map_path) ? { id: b.map_path, name: boardShort(b.name), grid: b.grid, path: b.map_path } : null);
// Boards are named after their quests, so the plain name of the land ("Forest clearing") stands beside them, and a
// search finds them by either, by the fight or by its scene.
const landName = b => GROUNDS.find(g => g.path === b.map_path)?.name || '';
const boardWords = b => { const x = fightOn(b.id); return [b.name, landName(b), x?.e.name, x?.scene, x?.quest].filter(Boolean).join(' ').toLowerCase(); };
const OWN_LAND = 'Your own landscapes'; // (the ones the GM assistant painted)
function landDialog(first = null, quest = '') {
  const lands = [...GROUNDS, ...new Map(st.boards.filter(b => ownLand(b.map_path)).reverse().map(b => [b.map_path, groundOf(b)])).values()];
  const from = g => st.boards.filter(b => b.map_path === g.path && !b.name.startsWith('My boards - ')).map(b => b.name)[0];
  const kinds = [...GROUND_KINDS, OWN_LAND].filter(k => lands.some(g => (g.kind || OWN_LAND) === k));
  const card = g => { const used = from(g); return `<label class="vland" data-kind="${esc(g.kind || OWN_LAND)}" data-name="${esc(`${g.name} ${g.kind || OWN_LAND} ${used || ''}`.toLowerCase())}"><input type="radio" name="land" value="${esc(g.id)}" required ${g.id === first?.id ? 'checked' : ''}><img ${g.thumb ? `src="${esc(siteFile(g.thumb))}"` : `data-file="${esc(g.path)}"`} alt="" loading="lazy"><b>${esc(g.name)}</b>${used ? `<span class="note">${esc(used)}</span>` : ''}</label>`; };
  const d = dialog(`<form id="lform"><h2>New board from a landscape</h2>
    <p class="note">You get a new, empty board: only the ground, with its hills and water in 3D. The board it comes from stays as it is.</p>
    <input type="search" id="lfind" placeholder="Find a landscape or board" aria-label="Find a landscape or board">
    <div class="vkinds" role="group" aria-label="Kind of place"><button type="button" class="chip" data-k="" aria-pressed="true">All</button>${kinds.map(k => `<button type="button" class="chip" data-k="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('')}</div>
    <div class="vlands" role="radiogroup" aria-label="Landscape">${kinds.map(k => `<h3 data-kind="${esc(k)}">${esc(k)}</h3>${lands.filter(g => (g.kind || OWN_LAND) === k).map(card).join('')}`).join('')}</div>
    <p class="note" id="lnone" hidden>No landscape like that. Try another word, or press All.</p>
    <div class="grid2"><label class="fld"><span>Name</span><input name="name" required maxlength="120"></label>
    <label class="fld"><span>Grid squares across (0 = none)</span><input type="number" name="grid" min="0" max="200" required></label></div>
    <div class="row end"><button type="button" id="lcancel">Cancel</button><button class="primary">Create board</button></div></form>`, { wide: true });
  const f = $('#lform', d), name = $('[name=name]', d), picked = () => lands.find(g => g.id === $('[name=land]:checked', d)?.value);
  let named = ''; // the name offered; one that was typed is kept
  const pick = () => { const g = picked(); if (!g) return; if (name.value === named) name.value = named = quest ? questBoard(quest, g.name, st.boards) : `My boards - ${g.name}`; $('[name=grid]', d).value = g.grid; };
  $$('[name=land]', d).forEach(x => x.onchange = pick); pick();
  hydrateFiles(d);
  if (first) $('[name=land]:checked', d).closest('.vland').scrollIntoView({ block: 'center' });
  let kind = '';
  const show = () => {
    const t = $('#lfind', d).value.trim().toLowerCase(), cards = $$('.vland', d); cards.forEach(x => { x.hidden = !x.dataset.name.includes(t) || !!kind && x.dataset.kind !== kind; });
    $$('.vlands h3', d).forEach(h => { h.hidden = !cards.some(x => !x.hidden && x.dataset.kind === h.dataset.kind); }); $('#lnone', d).hidden = cards.some(x => !x.hidden);
  };
  $('#lfind', d).oninput = show;
  $$('[data-k]', d).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('[data-k]', d).forEach(x => x.setAttribute('aria-pressed', x === b)); show(); $('.vlands', d).scrollTop = 0; });
  $('#lfind', d).onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  act($('#lcancel', d), () => closeDialog());
  let busy = false;
  f.onsubmit = async e => {
    e.preventDefault(); if (busy) return; busy = true;
    try {
      const nb = await q(sb.from('vtt_boards').insert({ campaign_id: S.camp.id, name: name.value.trim(), map_path: picked().path, grid: Math.max(0, Math.min(200, +$('[name=grid]', d).value || 0)), fog: false, reveals: [] }).select().single());
      closeDialog(); sync('boards'); st.editId = nb.id; st.selProp = null; await reload(); refreshPanel(); toast('Your new board is ready. Only you see it. Add buildings and scenery from the Models tab.');
    } catch (x) { busy = false; fail(x); }
  };
}

function tokensPanel(el) {
  if (!el.isConnected) return; // closed meanwhile
  if (!st.board) { el.innerHTML = '<p class="muted">Create or pick a board first.</p>'; return; }
  const players = S.party.filter(p => p.role === 'player' && p.status === 'active');
  el.innerHTML = `<div class="row"><button class="small primary" id="tparty">👥 Add the party</button><button class="small" id="tnew">➕ Token</button><button class="small" id="tlabel" title="A name that floats above a spot, with no token">🏷 Label</button></div>
    ${folderList('tokens', [...st.tokens].sort((a, b) => Object.keys(TOKEN_FOLDERS).indexOf(a.kind) - Object.keys(TOKEN_FOLDERS).indexOf(b.kind)), t => TOKEN_FOLDERS[t.kind] || 'Other', t => `<li>${labelOnly(t) ? '<span title="Shows as a floating label">🏷</span>' : `<span class="vdot" style="background:${esc(t.color)}"></span>`}<a href="#" class="main" data-t="${t.id}">${esc(t.label)}</a>${t.hidden ? '<span class="tag gm">hidden</span>' : ''}<button class="small" data-vis="${t.id}" title="${t.hidden ? 'Show to players' : 'Hide from players'}">${t.hidden ? '👁 Show' : '🙈 Hide'}</button></li>`, { empty: 'No tokens on this board.' })}
    <p class="note">Drag tokens and labels on the map. Click one to edit it. Right-click a token to show only its label, floating above the spot. Players can move only their own. Ctrl+Z (Cmd+Z on a Mac) takes back your last change.</p>`;
  act($('#tparty', el), async () => {
    const have = new Set(st.tokens.map(t => t.member_user).filter(Boolean));
    if (players.every(p => have.has(p.user_id))) { toast('The whole party already has tokens here.'); return; }
    await addParty(null, null, true); tokensPanel(el);
  });
  wireFolders(el);
  act($('#tnew', el), () => tokenDialog(null)); act($('#tlabel', el), () => tokenDialog(null, LABEL));
  $$('[data-t]', el).forEach(a => a.onclick = e => { e.preventDefault(); tokenDialog(st.tokens.find(t => t.id === a.dataset.t)); });
  $$('[data-vis]', el).forEach(b => act(b, async () => { const t = st.tokens.find(x => x.id === b.dataset.vis); await savePiece('tokens', t.id, { hidden: !t.hidden }); sync('tokens'); await reload(['tokens']); tokensPanel(el); }));
}

// Puts the players who have no token here on the board: side by side around a spot, or along the
// bottom of the part of the map that players see. A token someone has on the board they come from moves over.
// byHand: the DM asked for just this, so Ctrl+Z takes them off again.
async function addParty(spot = null, from = null, byHand = false) {
  const c = st.board.crop || { x: 0, y: 0, w: 1, h: 1 }, have = new Set(st.tokens.map(t => t.member_user).filter(Boolean)), [dx, dy] = square();
  const who = S.party.filter(p => p.role === 'player' && p.status === 'active' && !have.has(p.user_id)), wide = Math.min(3, who.length);
  const old = from && from !== st.board.id && who.length ? await q(sb.from('vtt_tokens').select('id,member_user').eq('board_id', from).eq('kind', 'pc').in('member_user', who.map(p => p.user_id))) : [];
  const at = i => spot ? [spot[0] + (i % 3 - (wide - 1) / 2) * dx, spot[1] + Math.floor(i / 3) * dy] : [c.x + c.w * 0.08 + i * Math.min(c.w * 0.06, Math.max(dx, 0.02)) * 1.2, c.y + c.h * 0.92];
  const inside = (v, a, b) => Math.max(a, Math.min(b, v)), rows = [];
  for (const [i, p] of who.entries()) {
    const [x0, y0] = at(i), place = { board_id: st.board.id, x: inside(x0, c.x + 0.01, c.x + c.w - 0.01), y: inside(y0, c.y + 0.01, c.y + c.h - 0.01) }, mine = old.find(t => t.member_user === p.user_id);
    if (mine) await q(sb.from('vtt_tokens').update(place).eq('id', mine.id));
    else rows.push({ ...place, campaign_id: S.camp.id, label: (p.char_name || p.display_name || 'Sailor').slice(0, 60), kind: 'pc', member_user: p.user_id, color: COLORS.pc, size: 1, hidden: false });
  }
  if (rows.length) await (byHand ? addPieces('tokens', rows, 'adding the party') : q(sb.from('vtt_tokens').insert(rows, { defaultToNull: false }))); if (who.length) sync('tokens'); await reload(['tokens']);
}
// One square of the grid as a share of the map's width and height.
function square() {
  const img = $('#vmap', st.m), [w, h] = turned(img?.naturalWidth || 1600, img?.naturalHeight || 1000, st.board.rotation), s = 1 / (st.board.grid || 25);
  return [s, s * w / h];
}
// A spot measured on a map as it was printed, on this board, which the DM may have turned.
const turnSpot = ([x, y], rot) => { for (let r = rot || 0; r > 0; r -= 90) [x, y] = [1 - y, x]; return [x, y]; };

// ------------------------------------------------------------------ ships at sea (seaplay.js)
const seaTable = my => ({
  gm: my.gm, m: my.m, dmView, savePiece: (part, id, row) => savePiece(part, id, row, false), reload, sync, boards: () => my.boards, board: () => my.board, state: () => my.state, tokens: () => my.tokens, props: () => my.props, models: () => everyModel(my), figureFor, t3: () => my.t3,
  party: () => S.party.filter(p => p.role === 'player' && p.status === 'active'),
  draw: (pieces = false) => { if (st !== my) return; if (pieces) drawTokens(); else draw(); },
  panel: () => { if (st === my) panel('sea'); },
  live: () => { if (st === my) livePanel('sea'); },
  makeRoom: () => { if (st === my && isOpen('sea') && (innerWidth <= 900 || !st.room.undocked('sea'))) closeTab('sea'); }, // the battle card has everything from here
  send: (event, payload) => my.rt?.send({ type: 'broadcast', event, payload }),
  // Opens a board for the DM, and puts it on the table for everyone if asked. The crew is already aboard, so nobody is carried over.
  async show(id, live) {
    if (live) await q(sb.from('vtt_state').upsert({ campaign_id: S.camp.id, board_id: id, updated_at: new Date().toISOString() }));
    my.editId = id; my.selProp = null; my.gmWhole = false; await reload(); refreshPanel(); panel('sea'); if (live) toast('Players see the sea now.');
  },
});

// ------------------------------------------------------------------ boards made for a fight in the adventure
// A fight names its own board in the adventure (encounters[].board.id). That board stands ready with its
// scenery and its foes, hidden. Running it opens the board for the DM and starts the fight; players see the
// board when it is put on the table, which also brings the party to its starting place.
async function loadFights() { const my = st, [story, own] = await Promise.all([storyFights(), import('./boardmake.js').then(b => b.ownFights())]); if (st !== my) return; my.fights = [...story, ...own]; drawTitle(); livePanel('boards'); }
const fightOn = id => st.fights?.find(x => x.e.board?.id === id && st.boards.some(b => b.id === id)) || null;
// Boards made for the adventure's fights, in the order they come in it. Other boards keep their places.
function inOrder(boards) {
  const fights = boards.filter(b => fightOn(b.id)?.n).sort((a, b) => fightOn(a.id).n - fightOn(b.id).n);
  return boards.map(b => fightOn(b.id)?.n ? fights.shift() : b);
}
async function runFight(x) {
  const my = st;
  for (let i = 0; !my.fight && i < 50; i++) await new Promise(r => setTimeout(r, 100)); // the turn order is still loading
  if (st !== my) return;
  if (!my.fight) throw new Error('The table is still loading. Try again in a moment.');
  if (my.fight.running()) { toast('A fight is already running. End it first.', { err: true }); return; }
  await openBoard(x.e.board.id); if (st !== my || my.board?.id !== x.e.board.id) return;
  my.fight.launch(...fightArgs(x));
}
// Foes set out on a fight's own board that no creature in the fight has taken: how many there are follows the size of the party.
function setOut(enc, used) {
  const x = fightOn(st.board?.id); if (!x || x.e.name !== enc?.name) return [];
  const names = x.e.foes.map(f => f.public_name || f.name);
  return st.tokens.filter(t => t.hidden && !t.member_user && !used.has(t.id) && names.some(n => t.label === n || (t.label.startsWith(n + ' ') && /^\d+$/.test(t.label.slice(n.length + 1)))));
}

// ------------------------------------------------------------------ what the guided run does at the table
// A map from the adventure: the DM's own board with that picture if there is one, else a new board, cropped
// to the map with its grid. Then it goes on the table like any other board.
// Boards made for one fight only count when they are asked for by id: their picture may belong to a whole town.
const boardFor = b => { const same = st.boards.filter(y => y.map_path === b.path && !fightOn(y.id)); return st.boards.find(y => y.id === b.id) || same.find(y => y.id === st.state.board_id) || same[0]; };
async function putBoard(b) {
  if (!st.fights) await loadFights();
  let x = boardFor(b);
  if (!x) {
    x = await q(sb.from('vtt_boards').insert({ campaign_id: S.camp.id, name: questBoard(b.quest, b.name, st.boards), map_path: b.path, grid: b.grid || 0, fog: !!b.fog, reveals: [], crop: b.crop || null }).select().single());
    await reload(['boards']); if (b.fog) toast('This map starts covered. Use ☀ Reveal to open it up as they explore.');
  }
  await goToBoard(x.id, x.id === b.id && b.start ? turnSpot(b.start, x.rotation) : null);
}
const guideTable = {
  isOn: b => { const x = boardFor(b); return !!x && x.id === st.state.board_id; },
  partyMissing: () => { const have = new Set(st.tokens.map(t => t.member_user)); return st.board?.id === st.state.board_id && S.party.some(p => p.role === 'player' && p.status === 'active' && !have.has(p.user_id)); },
  putBoard,
  putParty: b => addParty(b.start ? turnSpot(b.start, st.board.rotation) : null, null, true),
  openScene: () => openTab('scene'),
  // An encounter's own board: 'gone', 'shut', 'open' (only the DM sees it) or 'live' (on the table).
  state: id => !st.boards.some(b => b.id === id) ? 'gone' : id === st.state.board_id ? 'live' : id === st.board?.id ? 'open' : 'shut',
  openBoard,
  async show(id) { if (!st.fights) await loadFights(); await goToBoard(id); },
  async run(id) { if (!st.fights) await loadFights(); const x = fightOn(id); if (x) await runFight(x); return !!x; },
  async showHandout(id) { await q(sb.rpc('vtt_spotlight', { p_campaign: S.camp.id, p_handout: id })); toast('Showing it to the table.'); showHandout(id); await reload(['state']); livePanel('handouts'); },
};

const LABEL = { kind: 'marker', color: COLORS.marker };
function tokenDialog(t, preset = {}) {
  const v = t || { label: '', kind: 'monster', color: COLORS.monster, size: 1, hidden: true, ...preset };
  const d = dialog(`<form id="tf"><h2>${t ? (labelOnly(t) ? 'Edit label' : 'Edit token') : labelOnly(v) ? 'New floating label' : 'New token'}</h2>
    <div class="grid2"><label class="fld"><span>Label</span><input name="label" required maxlength="60" value="${esc(v.label)}"></label>
    <label class="fld"><span>Kind</span><select name="kind">${['pc', 'npc', 'monster', 'marker'].map(k => `<option value="${k}" ${v.kind === k ? 'selected' : ''}>${{ pc: 'Player character', npc: 'NPC', monster: 'Monster', marker: 'Marker' }[k]}</option>`).join('')}</select></label>
    <label class="fld"><span>Colour</span><input type="color" name="color" value="${esc(v.color)}"></label>
    <label class="fld"><span>Size in squares</span><input type="number" name="size" min="0.25" max="10" step="0.25" value="${v.size}"></label></div>
    <label class="fld"><span>Shows on the map as</span><select name="as"><option value="">A token with its label</option><option value="label" ${labelOnly(v) ? 'selected' : ''}>A floating label only, no token</option></select></label>
    ${t && 'turn' in t && !labelOnly(t) ? `<label class="fld"><span>Turn: <b id="tturnv">${Math.round(v.turn)}°</b></span><input type="range" name="turn" min="0" max="345" step="15" value="${Math.round(v.turn / 15) * 15 % 360}"></label>` : ''}
    <label class="fld"><span>Belongs to (can move it)</span><select name="member"><option value="">Only the DM</option>${S.party.filter(p => p.role === 'player' && p.status === 'active').map(p => `<option value="${p.user_id}" ${v.member_user === p.user_id ? 'selected' : ''}>${esc(p.char_name || p.display_name)}</option>`).join('')}</select></label>
    ${everyModel().length || figureFor(v.member_user) ? `<label class="fld"><span>3D model (shown in the 🧊 3D view)</span><select name="model">${figureFor(v.member_user) && 'own_figure' in v ? `<option value="own" ${!v.model_id && v.own_figure ? 'selected' : ''}>The player's own figure</option>` : ''}<option value="" ${!v.model_id && v.own_figure === false ? 'selected' : ''}>None: a standing token</option>${everyModel().map(x => `<option value="${x.id}" ${v.model_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
    <label class="check"><input type="checkbox" name="hidden" ${v.hidden ? 'checked' : ''}> Hidden from players</label>
    <div class="row end">${t ? '<button type="button" class="danger" id="tdel">Remove</button><span class="spacer"></span>' : ''}<button type="button" id="tcancel">Cancel</button><button class="primary">Save</button></div></form>`);
  act($('#tcancel', d), () => closeDialog());
  const turn = $('[name=turn]', d); if (turn) turn.oninput = () => { $('#tturnv', d).textContent = turn.value + '°'; };
  // How it shows follows the kind and the model until the DM chooses it.
  const as = $('[name=as]', d), form = $('#tf', d); let chose = v.label_only != null; as.onchange = () => { chose = true; };
  const follow = () => { if (!chose) as.value = usualLabel(form.kind.value, form.model?.value) ? 'label' : ''; };
  form.kind.onchange = e => { if (!t) form.color.value = COLORS[e.target.value]; follow(); };
  if (form.model) form.model.onchange = follow;
  $('#tf', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const row = { label: f.label.value.trim(), kind: f.kind.value, color: f.color.value, size: Math.max(0.25, Math.min(10, +f.size.value || 1)), member_user: f.member.value || null, hidden: f.hidden.checked, label_only: chose ? !!as.value : null };
    if (f.model) { const own = f.model.value === 'own'; row.model_id = own ? null : f.model.value || null; if ($('option[value=own]', f.model)) row.own_figure = own || !!row.model_id; }
    if (f.turn) row.turn = +f.turn.value;
    try {
      if (row.model_id) row.model_id = (await ownModel(row.model_id))?.id || null; // (so that Ctrl+Z knows it again)
      if (t) { await savePiece('tokens', t.id, row); sync('tokens'); }
      else await addPieces('tokens', [{ ...row, board_id: st.board.id, campaign_id: S.camp.id, x: preset.x ?? 0.5, y: preset.y ?? 0.5 }]);
      closeDialog(); await reload(['tokens']); refreshPanel();
    } catch (x) { fail(x); }
  };
  act($('#tdel', d), async () => { await removePiece('tokens', t.id); closeDialog(); refreshPanel(); });
}

// ------------------------------------------------------------------ 3D models and scenery (DM)
const MAX_MODEL = 20 * 1024 * 1024;
// Upload .glb files one after another. A file that can't be used is listed with the reason and the rest go on.
// The DM can switch tabs meanwhile: progress lives in st, not in the form.
async function uploadModels(files, name) {
  if (!files.length) return fail(new Error('Choose a .glb file.'));
  const my = st, cid = S.camp.id, skips = [], many = files.length > 1; let added = 0;
  const progress = text => { my.uploading = text; const b = st === my && $('#mup button', my.m); if (b) { b.disabled = true; b.textContent = text; } };
  const stay = e => e.preventDefault(); addEventListener('beforeunload', stay);
  my.uploadSkips = null;
  try {
    for (const [i, file] of files.entries()) {
      progress(many ? `Uploading ${i + 1} of ${files.length}…` : 'Uploading…');
      try {
        if (!/\.glb$/i.test(file.name)) throw new Error('Only .glb models can be uploaded (export from Blender as glTF Binary).');
        if (file.size > MAX_MODEL) throw new Error('Models can be up to 20 MB.');
        const magic = new TextDecoder().decode(await file.slice(0, 4).arrayBuffer());
        if (magic !== 'glTF') throw new Error('That file is not a .glb model.');
        const label = ((!many && name) || file.name.replace(/\.glb$/i, '').trim() || 'Model').slice(0, 120);
        // Choosing the same files again only adds what is missing.
        if (many && my.models.some(x => x.name === label && (Number(x.bytes) === file.size || isSlim(x.path)))) throw new Error('Already in your models.');
        const light = await lighter(await file.arrayBuffer()), body = light || file;
        const path = `${cid}/gm/models-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}${light ? '.slim' : ''}.glb`;
        await q(sb.storage.from('files').upload(path, new Blob([body], { type: 'model/gltf-binary' }), { contentType: 'model/gltf-binary', upsert: false }));
        my.models.push(await q(sb.from('vtt_models').insert({ campaign_id: cid, name: label, path, bytes: body.size ?? body.byteLength }).select().single()));
        added++;
      } catch (x) { console.warn(file.name, x); skips.push({ name: file.name, why: x?.message || String(x) }); }
    }
  } finally { removeEventListener('beforeunload', stay); my.uploading = null; }
  if (many) my.uploadSkips = skips; else if (skips.length) fail(new Error(skips[0].why));
  if (added) { toast(added === 1 ? 'Model added.' : `${added} models added.`); const f = foldState(); f['sec:models'] = 1; localStorage.setItem(FOLD_KEY, JSON.stringify(f)); }
  if (many && skips.length) toast(`${skips.length} not uploaded. See the list in the 3D tab.`, { err: true });
  if (added) my.rt?.send({ type: 'broadcast', event: 'sync', payload: { parts: ['models'] } });
  if (st === my) panel('models');
}
// Models uploaded before that are done all at once, when the DM asks. Each gets a new, lighter file and
// the old file stays in storage, so stopping halfway (or closing the page) does no harm.
const ownFile = path => path.startsWith(S.camp.id + '/'); // (not one that is lent or comes with the site)
const HEAVY_KEY = '7ds-heavy-models'; // models that can't be made lighter
const heavySkip = () => { try { return JSON.parse(localStorage.getItem(HEAVY_KEY)) || []; } catch { return []; } };
const heavy = () => { const no = heavySkip(); return st.models.filter(x => ownFile(x.path) && !isSlim(x.path) && !no.includes(x.id)); };
async function lightenModels() {
  const my = st, list = heavy(), t0 = Date.now(); let done = 0, was = 0, now = 0, bad = 0; if (my.light) return;
  my.light = { stop: false, text: '' };
  const say = () => { const left = done ? Math.ceil((Date.now() - t0) / done * (list.length - done) / 60000) : 0; my.light.text = `${done} of ${list.length} done${left ? `, about ${left} min left` : ''}`; const e = st === my && $('#mlight .note', my.m); if (e) e.textContent = my.light.text; };
  if (st === my) panel('models'); say();
  for (const x of list) {
    if (my.light.stop || st !== my) break;
    try {
      const r = await fetch(await fileUrl(x.path)); if (!r.ok) throw new Error('The file could not be read.');
      const buf = await r.arrayBuffer(), out = await lighter(buf);
      if (!out) localStorage.setItem(HEAVY_KEY, JSON.stringify([...heavySkip(), x.id]));
      else {
        const path = slimPath(x.path), up = await sb.storage.from('files').upload(path, new Blob([out], { type: 'model/gltf-binary' }), { contentType: 'model/gltf-binary', upsert: false });
        if (up.error && !/exists/i.test(up.error.message)) throw up.error; // (there already: a run that was stopped between the two steps)
        await q(sb.from('vtt_models').update({ path, bytes: out.byteLength }).eq('id', x.id).eq('path', x.path));
        x.path = path; x.bytes = out.byteLength; was += buf.byteLength; now += out.byteLength;
      }
    } catch (e) { bad++; console.warn(x.name, e); if (bad > 4) break; }
    done++; say();
  }
  const mb = n => (n / 1048576).toFixed(0); my.light = null; if (was) sync('models'); if (st !== my) return;
  toast(was ? `Models went from ${mb(was)} MB to ${mb(now)} MB.${bad ? ` ${bad} could not be done; press the button again to retry.` : ''}` : bad ? 'The models could not be made lighter. Try again later.' : 'Nothing left to make lighter.', bad ? { err: true } : {});
  panel('models');
}
// The link to a model's file. If the DM made the models lighter since this list was loaded, the file has a new name.
async function modelUrl(x) {
  const url = await keptFile(x.path); if (url) return url;
  const row = await q(sb.from('vtt_models').select('path,bytes').eq('id', x.id).maybeSingle()).catch(() => null); if (!row || row.path === x.path) return '';
  Object.assign(x, row); return keptFile(x.path);
}
// Models built to scale (metres) land at their real size: one 5 ft square is 1.524 m, and the size
// of a piece is its longest side seen from above. Anything odd (no size, or tiny or huge) starts at 4.
const SQUARE_M = 1.524;
async function naturalSize(m) {
  try {
    const T = await import('../../vendor/three-3d.js');
    const url = m && await keptFile(m.path); if (!url) return 4;
    const gltf = await (await modelLoader(T)).loadAsync(url);
    const s = new T.Box3().setFromObject(gltf.scene).getSize(new T.Vector3());
    const sq = Math.max(s.x, s.z) / SQUARE_M;
    return sq >= 0.3 && sq <= 60 ? Math.round(sq * 10) / 10 : 4;
  } catch (x) { console.warn('Could not size the model:', x?.message); return 4; }
}
// The 3D tab's two long lists fold away like "Add 3D models"; each remembers whether it was left open.
const secOpen = (key, dflt) => { const s = foldState(); return key in s ? !!s[key] : dflt; };
function modelsPanel(el) {
  if (!el.isConnected) return; // closed meanwhile
  const name = id => modelById(id)?.name || 'Model';
  const sel = st.props.find(p => p.id === st.selProp);
  const up = st.uploading, big = heavy();
  el.innerHTML = `<details class="vfold" id="mupbox" ${!everyModel().length || up || st.mupOpen ? 'open' : ''}><summary>⬆ Add 3D models</summary><form id="mup" style="padding:0 10px 10px">
      <label class="fld"><span>Files (.glb, up to 20 MB each; pick as many as you like)</span><input type="file" name="file" accept=".glb,model/gltf-binary" multiple required ${up ? 'disabled' : ''}></label>
      <label class="fld" id="mname"><span>Name</span><input name="name" maxlength="120" placeholder="Watchtower" ${up ? 'disabled' : ''}></label>
      <p class="note" id="mmany" style="margin:6px 0;display:none"></p>
      <button class="primary small" style="width:100%" ${up ? 'disabled' : ''}>${up ? esc(up) : '⬆ Upload'}</button>
      <p class="note" style="margin:6px 0 0">Make or download models in tools like Blender and export them as .glb. Players can load a model only while it is on the table and not hidden.</p></form></details>
    ${st.light || big.length ? `<div class="card" id="mlight" style="padding:10px"><b>⚡ Faster models</b><p class="note" style="margin:4px 0">${st.light ? esc(st.light.text) : `${big.length} of your models (${(big.reduce((n, x) => n + Number(x.bytes), 0) / 1048576).toFixed(0)} MB) can be made about three times smaller, so boards open sooner for everyone. They look the same. Keep this page open until it is done.`}</p><button class="small ${st.light ? '' : 'primary'}" style="width:100%">${st.light ? 'Stop' : 'Make them lighter'}</button></div>` : ''}
    ${st.uploadSkips?.length ? `<div class="card" id="mskips" style="padding:10px"><b>Not uploaded (${st.uploadSkips.length})</b><ul style="margin:6px 0;padding-left:18px">${st.uploadSkips.map(x => `<li><b>${esc(x.name)}</b>: ${esc(x.why)}</li>`).join('')}</ul><button class="small" id="mskipsx">OK</button></div>` : ''}
    <details class="vfold vsec" data-fold="sec:models" ${secOpen('sec:models', false) ? 'open' : ''}><summary>🧊 ${st.shared.length ? 'Models' : 'Your models'} <span class="note">${everyModel().length || ''}</span></summary><div class="vsec-in">
    ${modelList().length > 8 ? '<input type="search" id="mfind" placeholder="Find a model…" aria-label="Find a model">' : ''}
    ${folderList('models', modelList(), x => modelFolder(x.name), x => `<li data-name="${esc(x.name.toLowerCase())}"><span class="main">${esc(x.name.replace(/^.{1,40}? - (?=.)/, ''))} <span class="note">${(x.bytes / 1048576).toFixed(1)} MB</span></span>${st.board ? `<button class="small" data-place="${x.id}" title="Put it on this board as scenery">➕ Place</button>` : ''}${x.site || x.shared ? '' : `<button class="small" data-mren="${x.id}" aria-label="Rename ${esc(x.name)}" title="Rename. Name it &quot;Folder - Name&quot; to put it in a folder.">✏️</button><button class="small danger" data-mdel="${x.id}" aria-label="Delete ${esc(x.name)}">🗑</button>`}</li>`, { empty: 'No models yet.', sort: true })}
    <p class="note" style="margin:4px 0">A model named "Building - Tavern" goes in the folder Building. Use ✏️ to rename or move one. ${S.admin && S.camp.owner === S.user.id ? 'Every GM on the site can use the models you upload here. ' : st.shared.length ? 'Models without ✏️ are lent to every GM on this site and don’t need uploading. ' : ''}The doors come with the site: right-click one on the board to open or close it.</p></div></details>
    ${st.board ? `<details class="vfold vsec" data-fold="sec:props" data-small="1" ${secOpen('sec:props', true) || sel ? 'open' : ''}><summary>🏝 Scenery on this board <span class="note">${st.props.length || ''}</span></summary><div class="vsec-in">
    ${folderList('props', st.props, p => modelFolder(name(p.model_id)), p => `<li class="${p.id === st.selProp ? 'sel' : ''}"><a href="#" class="main" data-psel="${p.id}">${p.locked ? '🔒 ' : ''}${esc(name(p.model_id))}</a>${p.hidden ? '<span class="tag gm">hidden</span>' : ''}</li>`, { empty: 'Nothing placed yet.', sort: true, open: p => p.id === st.selProp })}</div></details>
    ${sel ? `<div class="card" style="padding:10px"><b>${sel.locked ? '🔒 ' : ''}${esc(name(sel.model_id))}</b>
      <label class="check"><input type="checkbox" id="plock" ${sel.locked ? 'checked' : ''}> 🔒 Locked (can't be moved, turned, resized or removed)</label>
      <label class="fld"><span>Size (squares across)</span><input type="number" id="psize" min="0.1" max="200" step="0.5" value="${sel.size}" ${sel.locked ? 'disabled' : ''}></label>
      <label class="fld"><span>Turn: <b id="pturnv">${Math.round(sel.turn)}°</b></span><input type="range" id="pturn" min="0" max="345" step="15" value="${Math.round(sel.turn / 15) * 15 % 360}" ${sel.locked ? 'disabled' : ''}></label>
      <label class="fld"><span>Height above the ground (squares)</span><input type="number" id="plift" min="-50" max="200" step="0.5" value="${sel.lift}" ${sel.locked ? 'disabled' : ''}></label>
      ${isDoor(sel) ? `<label class="check"><input type="checkbox" id="popen" ${sel.is_open ? 'checked' : ''}> 🚪 The door is open</label>` : ''}
      <label class="check"><input type="checkbox" id="psolid" ${sel.solid ? 'checked' : ''}> ⛰ Solid (tokens stand on top of it, like a ship's deck)</label>
      <label class="check"><input type="checkbox" id="pgrid" ${sel.grid !== false ? 'checked' : ''}> ▦ Grid on its top (when the board has a grid)</label>
      ${'fog_mode' in sel ? `<label class="check"><input type="checkbox" id="pfog" ${sel.fog_mode === 'shape' ? 'checked' : ''}> ☁ Players see its shape under fog (otherwise each part stays invisible until you reveal it)</label>` : ''}
      ${st.board.grid ? `<label class="check"><input type="checkbox" id="psnap" ${sel.snap ? 'checked' : ''} ${sel.locked ? 'disabled' : ''}> 🧲 Snap to grid (lines up with the squares when moved)</label>` : ''}
      <label class="fld"><span>🔗 Leads to (double-click it in 3D, or right-click, to open that board)</span><select id="plink"><option value="">Nowhere</option>${st.boards.filter(b => b.id !== sel.board_id).map(b => `<option value="${b.id}" ${b.id === sel.link_board ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      ${sel.link_board && st.boards.some(b => b.id === sel.link_board) ? '<button class="small" id="pgo" style="width:100%">🚪 Open that board (only you see it)</button>' : ''}
      <label class="check"><input type="checkbox" id="phid" ${sel.hidden ? 'checked' : ''}> Hidden from players</label>
      <button class="small danger" id="pdel" style="width:100%" ${sel.locked ? 'disabled' : ''}>Remove from the board</button></div>` : ''}
    <p class="note">${st.view3d ? 'Drag scenery in the 3D view to move it. Click it to pick it.' : 'Turn on 🧊 3D (above the map) to see and drag scenery and models.'}</p>` : '<p class="muted">Pick a board to place scenery.</p>'}`;
  $('#mupbox', el).addEventListener('toggle', e => { st.mupOpen = e.target.open; });
  const lb = $('#mlight button', el); if (lb) lb.onclick = () => { if (st.light) { st.light.stop = true; lb.disabled = true; } else lightenModels(); };
  const form = $('#mup', el);
  // One file can be given a name; several are named after their files.
  form.file.onchange = () => {
    const files = [...form.file.files], many = files.length > 1;
    $('#mname', el).style.display = many ? 'none' : ''; $('#mmany', el).style.display = many ? '' : 'none';
    $('#mmany', el).textContent = many ? `${files.length} files, ${(files.reduce((n, x) => n + x.size, 0) / 1048576).toFixed(1)} MB. Each model is named after its file.` : '';
    $('button', form).textContent = many ? `⬆ Upload ${files.length} models` : '⬆ Upload';
  };
  form.onsubmit = e => { e.preventDefault(); if (!st.uploading) uploadModels([...form.file.files], form.name.value.trim()); };
  wireFolders(el, $('#mfind', el));
  const ok = $('#mskipsx', el); if (ok) ok.onclick = () => { st.uploadSkips = null; modelsPanel(el); };
  $$('[data-place]', el).forEach(b => act(b, async () => {
    const x = await ownModel(b.dataset.place), size = await naturalSize(x);
    const [p] = await addPieces('props', [{ board_id: st.board.id, campaign_id: S.camp.id, model_id: x.id, x: 0.5, y: 0.5, size }]);
    await reload(['props']); st.selProp = p.id; st.t3?.update('pieces'); modelsPanel(el);
    if (!st.view3d) toast('Placed. Turn on 🧊 3D to see it.');
  }));
  $$('[data-mren]', el).forEach(b => act(b, async () => {
    const x = st.models.find(y => y.id === b.dataset.mren);
    const d = dialog(`<form id="mrf"><h2>Rename model</h2><label class="fld"><span>Name</span><input name="name" required maxlength="120" value="${esc(x.name)}"></label>
      <p class="note">Put a folder in front with " - ", for example "Building - ${esc(x.name.replace(/^.{1,40}? - (?=.)/, ''))}". Without one it goes in Scenery.</p>
      <div class="row end"><button type="button" id="mrx">Cancel</button><button class="primary">Save</button></div></form>`);
    $('#mrx', d).onclick = () => closeDialog();
    $('#mrf', d).onsubmit = async e => { e.preventDefault(); const v = e.target.name.value.trim().slice(0, 120); if (!v) return;
      try { await q(sb.from('vtt_models').update({ name: v }).eq('id', x.id)); closeDialog(); sync('models'); await reload(['models']); modelsPanel(el); } catch (err) { fail(err); } };
  }));
  $$('[data-mdel]', el).forEach(b => act(b, async () => {
    const x = st.models.find(y => y.id === b.dataset.mdel);
    if (!await confirmBox(`Delete the model "${esc(x.name)}"? Scenery using it is removed and tokens go back to standing tokens.`, 'Delete', true)) return;
    await q(sb.from('vtt_models').delete().eq('id', x.id)); if (ownFile(x.path)) await sb.storage.from('files').remove([x.path]); sync('models', 'tokens', 'props'); await reload(['models', 'tokens', 'props']); modelsPanel(el);
  }));
  $$('[data-psel]', el).forEach(a => a.onclick = e => { e.preventDefault(); st.selProp = a.dataset.psel; st.selTok = null; st.t3?.update('pieces'); modelsPanel(el); });
  if (!sel) return;
  const save = async (row, redo) => { Object.assign(sel, row); st.t3?.update('pieces'); try { await savePiece('props', sel.id, row); if ('hidden' in row) sync('props'); } catch (x) { fail(x); reload(); } if (redo) modelsPanel(el); };
  $('#psize', el).onchange = e => { const size = Math.max(0.1, Math.min(200, +e.target.value || 4)); save({ size, ...snapProp({ ...sel, size }) }); };
  const sn = $('#psnap', el); if (sn) sn.onchange = e => save(e.target.checked ? { snap: true, ...snapProp({ ...sel, snap: true }) } : { snap: false });
  $('#pturn', el).oninput = e => { $('#pturnv', el).textContent = e.target.value + '°'; sel.turn = +e.target.value; st.t3?.update('pieces'); };
  $('#pturn', el).onchange = e => save({ turn: +e.target.value % 360 });
  $('#plift', el).onchange = e => save({ lift: Math.max(-50, Math.min(200, +e.target.value || 0)) });
  $('#phid', el).onchange = e => save({ hidden: e.target.checked }, true);
  $('#plock', el).onchange = e => save({ locked: e.target.checked }, true);
  const po = $('#popen', el); if (po) po.onchange = e => save({ is_open: e.target.checked });
  $('#psolid', el).onchange = e => save({ solid: e.target.checked });
  $('#pgrid', el).onchange = e => save({ grid: e.target.checked });
  const pf = $('#pfog', el); if (pf) pf.onchange = e => save({ fog_mode: e.target.checked ? 'shape' : 'hide' });
  $('#plink', el).onchange = e => save({ link_board: e.target.value || null }, true);
  act($('#pgo', el), () => openBoard(sel.link_board));
  act($('#pdel', el), async () => { await removePiece('props', sel.id); modelsPanel(el); });
}

async function handoutsPanel(el) {
  if (!el.isConnected) return; // closed meanwhile
  const rows = bookSort(await q(sb.from('handouts').select('id,title,kind,audience,file_path,body').eq('campaign_id', S.camp.id).order('created_at')));
  if (!el.isConnected) return;
  const showing = st.state.spotlight;
  el.innerHTML = `<input type="search" id="hfind" placeholder="Find a handout…" aria-label="Find a handout">
    ${showing ? '<button class="small" id="hstop" style="width:100%;margin-top:6px">Stop showing</button>' : ''}
    ${folderList('handouts', rows, handoutFolder, h => `<li data-name="${esc(h.title.toLowerCase())}"><span class="main">${esc(h.title)} ${h.audience === 'gm' ? '<span class="tag gm">GM only</span>' : '<span class="tag ok">shared</span>'}</span><button class="small ${h.id === showing ? 'primary' : ''}" data-show="${h.id}">${h.id === showing ? 'Showing' : '🖥 Show'}</button></li>`, { empty: 'No handouts yet. Load them from the book on the Handouts page.', open: h => h.id === showing })}
    <p class="note">🖥 Show pops the handout up on every player's screen and shares it with the party.</p>`;
  wireFolders(el, $('#hfind', el));
  $$('[data-show]', el).forEach(b => act(b, async () => { await q(sb.rpc('vtt_spotlight', { p_campaign: S.camp.id, p_handout: b.dataset.show })); toast('Showing it to the table.'); showHandout(b.dataset.show); await reload(['state']); handoutsPanel(el); }));
  act($('#hstop', el), async () => { await q(sb.rpc('vtt_spotlight', { p_campaign: S.camp.id, p_handout: null })); closeView(); await reload(['state']); handoutsPanel(el); });
}

// What the running session is meant to reach, above the scene.
function objectives() { const g = $('#vgoal', st.m), t = st.session?.objectives; if (g) { g.hidden = !t; g.innerHTML = t ? `<b>This session:</b> ${esc(t)}` : ''; } }

async function partyPanel(el) {
  const { drawMini } = await import('./live.js'), box = document.createElement('div');
  await drawMini(box);
  if (el.isConnected) el.replaceChildren(box);
}

// ------------------------------------------------------------------ the fight (DM)
async function encPanel(el) {
  const box = document.createElement('div'); el.replaceChildren(box);
  if (!st.fight) { box.innerHTML = '<div class="loading"></div>'; return; } // drawn again once it has loaded
  await st.fight.drawer(box);
}
// Whose turn it is glows on the map.
function fightLit() { drawTitle(); st.actingTok = st.fight?.actingToken() || null; litChanged(); }
// Tapping someone who is in the fight shows them in the card; any other token opens its settings (always in the right-click menu too).
function tapToken(t) { if (!st.fight?.tap(t.id)) tokenDialog(t); }
async function startFight() {
  const my = st;
  const fight = await fightTable({ strip: $('#vfight', my.m), card: $('#vcard', my.m), api: {
    tokens: () => my.board ? my.tokens : [],
    canPlace: () => !!my.board,
    changed: () => { if (st === my && my.fight) fightLit(); },
    panel: () => { if (st === my) livePanel('enc'); },
    roll: (...a) => my.dice.roll(...a),
    async setHidden(tokens, hidden) {
      const c = newChange(hidden ? 'hiding creatures' : 'showing creatures'); tokens.forEach(t => noted('tokens', t.id, { hidden }, c));
      await q(sb.from('vtt_tokens').update({ hidden }).in('id', tokens.map(t => t.id))); if (st !== my) return;
      sync('tokens'); await reload(['tokens']); livePanel('tokens');
    },
    run: x => runFight(x),
    async tidy(used, enc) {
      const spare = setOut(enc, used); if (!spare.length) return;
      await q(sb.from('vtt_tokens').delete().in('id', spare.map(t => t.id))); if (st !== my) return;
      sync('tokens'); await reload(['tokens']); livePanel('tokens');
    },
    async place(cs, used, enc) {
      // A foe standing ready under another name ("Thug 1" when only one thug comes) takes the new name and keeps its spot.
      const ready = setOut(enc, used), left = [];
      for (const c of cs) {
        const f = my.fights && fightOn(my.board.id)?.e.foes.find(f => c.name === f.name || (c.name.startsWith(f.name + ' ') && /^\d+$/.test(c.name.slice(f.name.length + 1)))), n = f && (f.public_name || f.name);
        const i = n ? ready.findIndex(t => t.label === n || t.label.replace(/ \d+$/, '') === n) : -1;
        if (i < 0) { left.push(c); continue; }
        await q(sb.from('vtt_tokens').update({ label: tokenLabel(c) }).eq('id', ready.splice(i, 1)[0].id));
      }
      if (left.length < cs.length) { if (st !== my) return; await reload(['tokens']); }
      cs = left; if (!cs.length) return;
      // Creatures from the adventure know their spot, size and model; the spot only counts on their own map.
      const c0 = my.board.crop || { x: 0, y: 0, w: 1, h: 1 }, inside = (v, a, b) => Math.max(a, Math.min(b, v));
      const model = n => n && (everyModel(my).find(m => m.name === n + ' (detailed)') || everyModel(my).find(m => m.name === n))?.id || null;
      const where = (c, i) => { const p = c.statblock?.place, at = p?.at && p.path === my.board.map_path ? turnSpot(p.at, my.board.rotation) : [c0.x + c0.w * (0.42 + (i % 6) * 0.07), c0.y + c0.h * Math.min(0.95, 0.3 + Math.floor(i / 6) * 0.07)];
        return { x: inside(at[0], 0.01, 0.99), y: inside(at[1], 0.01, 0.99), size: Math.max(0.25, Math.min(10, p?.squares || 1)), model_id: model(p?.model) }; };
      const rows = cs.map((c, i) => ({ board_id: my.board.id, campaign_id: S.camp.id, label: tokenLabel(c), kind: c.kind === 'monster' ? 'monster' : 'npc', color: c.kind === 'ally' ? COLORS.npc : COLORS.monster, ...where(c, i), hidden: true, member_user: null }));
      await q(sb.from('vtt_tokens').insert(rows, { defaultToNull: false })); if (st !== my) return;
      await reload(['tokens']); livePanel('tokens');
    },
  } });
  if (st !== my || !my.m.isConnected) { fight.close(); return; }
  my.fight = fight; fight.redraw(); fightLit(); panel('enc');
}
