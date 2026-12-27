// Ships at sea on the tabletop: the DM's ⛵ Sea list (make the scene, lay ships round the players' ship,
// crew them) and the battle card everyone plays from. Each player picks what their sailor does and rolls
// for it; the DM's browser works out what happens (seamodel.js), saves it and moves the ships. What it
// looks like is sea3d.js.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, confirmBox, on, sg, keptFile } from './core.js';
import * as X from './seamodel.js';
import { ask, tumble, on3d } from './throw.js';

const SQUARE_M = 1.524, GRID = 200, COLORS = { pc: '#2b6cb0', npc: '#2f855a', monster: '#9b2c2c' };
const ICON = { ship: '⛵', pc: '🧑', foes: '🏴‍☠️' };
const wait = ms => new Promise(r => setTimeout(r, ms));
const beat = ms => wait(on3d() ? 600 : ms); // a moment to take a roll in, longer when no dice were seen
let known = null; // does this database have the sea tables? (null: not asked yet)

// The picture of a hull, for the compass and the flat map. Bow up.
const HULL = c => `<svg viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true"><path d="M20 1C33 18 38 36 38 58L34 97Q20 101 6 97L2 58C2 36 7 18 20 1Z" fill="${c}" stroke="#1b120a" stroke-width="2"/><path d="M20 12C28 25 32 40 32 58L29 90H11L8 58C8 40 12 25 20 12Z" fill="#c99a5b"/><path d="M4 46Q20 36 36 46" fill="none" stroke="#f6ecd3" stroke-width="7"/></svg>`;

// api = what the tabletop lends: { gm, m, board(), state(), tokens(), props(), models(), dmView(), t3(), savePiece,
//   reload(parts), sync(...parts), show(id, live), send(event, payload), draw(), panel(), openTab(), party() }
export function seaPlay(api) {
  let row = null, sec = null, forBoard = null, closed = false; // the saved sea of the open board, and the DM's own page of it
  let seen = 0, told = [], busy = false, folded = false, pick = null, mine = undefined, sheets = new Map(), where = new Map(), sel = null, soundOn = localStorage.getItem('7ds-sea-sound') !== '0';
  let shown = Promise.resolve(), oldShot = 0, doneShot = 0, doneUntil = 0, steering = false, openNum = null; const gunPick = new Map(); // shown: until the picture has caught up with the story; doneShot: the last shot told, kept in view for a while
  const st = () => row?.state?.ships ? row.state : null;
  const G = () => api.board()?.grid || GRID, prop = id => api.props().find(p => p.id === id), token = id => api.tokens().find(t => t.id === id);
  const box = Object.assign(document.createElement('section'), { className: 'seadir', hidden: true }); box.setAttribute('aria-label', 'Ship battle'); box.setAttribute('aria-live', 'polite');
  $('.vtt-map', api.m).append(box);
  const myTok = () => api.tokens().find(t => t.member_user === S.user.id && !t.hidden);

  // ---------------------------------------------------------------- loading and saving
  async function load() {
    const id = api.board()?.id || null;
    if (!id || known === false) { row = sec = null; forBoard = id; draw(); return; }
    const other = forBoard !== id; forBoard = id;
    if (other) { row = sec = null; where.clear(); told = []; pick = null; sel = null; }
    const { data, error } = await sb.from('sea_boards').select('*').eq('board_id', id).maybeSingle();
    if (error) { if (['42P01', 'PGRST205'].includes(error.code)) known = false; else console.warn(error); if (known === false) draw(); return; }
    known = true; if (closed || forBoard !== id) return;
    let s = null; if (data && api.gm) s = (await q(sb.from('sea_secrets').select('state').eq('board_id', id).maybeSingle()))?.state;
    if (closed || forBoard !== id) return;
    if (data && row && data.rev < row.rev) return;
    if (api.gm) sec = data ? { ships: {}, foes: [], calls: {}, ...s } : null;
    take(data, other);
    if (data && api.gm) refreshSheets(); else if (data && mine === undefined) loadMine();
  }
  // Whether this database can hold ship battles at all. Listening for changes in a missing table would
  // stop every other live change at the table too.
  async function probe() {
    if (known === null) { const { error } = await sb.from('sea_boards').select('board_id').limit(1); if (!error) known = true; else if (['42P01', 'PGRST205'].includes(error.code)) known = false; }
    return known === true;
  }
  function take(next, quiet) {
    row = next?.state?.ships && api.gm ? { ...next, state: X.unmask(next.state, sec) } : next; const s = st();
    if (!s) { draw(); return; }
    if (s.shot?.step === 'done' && s.shot.n !== doneShot) { doneShot = s.shot.n; if (quiet) oldShot = s.shot.n; else { doneUntil = Date.now() + 14000; setTimeout(draw, 14100); } }
    if (quiet) { seen = s.seq || 0; told = (s.log || []).slice(-3); }
    else {
      const fresh = (s.log || []).filter(l => l.i > seen);
      if (fresh.length) { seen = s.seq; told = fresh.length > 4 ? fresh.slice(-4) : [...told, ...fresh].slice(-4); const fx = fresh.flatMap(l => l.fx || []); if (fx.length) { const pic = api.t3()?.sea(); if (pic) shown = pic.queue(fx, heard); noises(pic ? fx.filter(f => f.f !== 'shot') : fx); } }
    }
    for (const id of where.keys()) if (!s.ships[id]) where.delete(id); // (a hidden ship may come back somewhere else)
    for (const id of Object.keys(s.ships)) { const p = prop(id); if (p && !where.has(id)) where.set(id, { x: p.x, y: p.y, turn: p.turn }); }
    draw(); tick(); api.live(); const near = api.gm && X.nearing(s); if (near) setTimeout(() => show(near).catch(fail), 0); // she is close enough to be seen
  }
  // A change arrived from the server.
  function rowIn(p) {
    const n = p.new;
    if (p.eventType === 'DELETE') { if (row) load().then(api.draw).catch(fail); return; }
    known = true; if (!n?.board_id || n.board_id !== api.board()?.id) return;
    if (row && n.rev < row.rev) return;
    if (!n.state || !n.orders || (api.gm && row?.rev !== n.rev)) { load().then(api.draw).catch(fail); return; } // too big to come along, or another window of the DM's played it
    const was = !!st(), look = was && JSON.stringify([st().sky, st().speed, st().ships, st().eye]); take(n);
    if (!was) api.draw(); else if (look !== JSON.stringify([st()?.sky, st()?.speed, st()?.ships, st()?.eye])) api.t3()?.update('pieces');
  }
  async function loadMine() { mine = null; try { mine = await (await import('./dice.js')).myCharacter(); } catch (x) { console.warn(x); } draw(); }
  async function refreshSheets() { try { sheets = await (await import('./party.js')).loadSheets(api.party()); draw(); } catch (x) { console.warn(x); } }
  const offs = [on('characters', () => { if (!st()) return; if (api.gm) refreshSheets(); else loadMine(); })];

  // Every change the DM makes goes through here: fn changes copies of the state and says what else must
  // happen. If another window saved first, the newest is fetched and fn runs again.
  async function change(fn, { done = {} } = {}) {
    for (let i = 0; i < 4; i++) {
      if (!row) return null;
      const s = X.clone(row.state), c = X.clone(sec), id = row.board_id, out = fn(s, c); if (out === false) return null;
      const rev = await q(sb.rpc('sea_save', { p_board: id, p_rev: row.rev, p_state: X.mask(s, c), p_secret: c, p_done: typeof out?.done === 'string' || typeof done === 'string' ? 'all' : done }));
      if (rev === -1) { row = { ...row, rev: -1 }; await load(); continue; }
      if (forBoard !== id) return null;
      sec = c; const orders = { ...row.orders };
      if (typeof done === 'string' || out?.done === 'all') for (const k in orders) delete orders[k]; else for (const k in done) if (orders[k]?.id === done[k]) delete orders[k];
      take({ ...row, rev, state: s, orders }); api.t3()?.update('pieces');
      return out || {};
    }
    throw new Error('Another window is changing this battle. Try again in a moment.');
  }

  // ---------------------------------------------------------------- ships and who is aboard
  const spot = p => ({ x: p.x, y: p.y, turn: p.turn });
  const shipOf = t => { const s = st(); if (!s || !t) return null; for (const id of Object.keys(s.ships)) { const p = prop(id); if (p && !(s.ships[id].cond === 'sunk') && X.onShip(t, where.get(id) || p, s.ships[id], G())) return id; } return null; };
  const aboard = id => api.tokens().filter(t => shipOf(t) === id);
  const isShip = id => !!st()?.ships[id];
  // Two quick moves must reach the server in the order they were made.
  let line = Promise.resolve(); const inLine = fn => { const p = line.then(fn); line = p.catch(() => {}); return p; };
  // Where each piece was sent lately, newest last. The server repeats every move back, and on a busy
  // screen that can come after the next move: such a leftover must not pull anybody back off the deck.
  const trail = new Map(), sent = (id, at) => { const l = trail.get(id) || []; l.push({ ...at }); trail.set(id, l.slice(-12)); };
  const same = (a, b) => Math.abs(a.x - b.x) < 2e-5 && Math.abs(a.y - b.y) < 2e-5 && (a.turn === undefined || b.turn === undefined || Math.abs(a.turn - b.turn) < 0.01);
  const stale = n => { const l = trail.get(n.id); return !!l && !same(l.at(-1), n) && l.some(x => same(x, n)); };
  // Moves a ship and everyone standing on it. Others see it as one move.
  async function moveShip(id, to, from = where.get(id)) {
    const p = prop(id), s = st()?.ships[id]; if (!p || !s) return;
    from = from || spot(p); const crew = api.tokens().filter(t => X.onShip(t, from, s, G())), rows = crew.map(t => [t, X.carry(t, from, to, G())]);
    where.set(id, { ...to }); Object.assign(p, to); sent(id, to); for (const [t, c] of rows) { Object.assign(t, c); sent(t.id, c); }
    api.draw(true);
    if (!s.hid) api.send('sea', { props: [{ id, ...to }], tokens: rows.map(([t]) => ({ id: t.id, x: t.x, y: t.y })) });
    await inLine(async () => { await api.savePiece('props', id, to); await Promise.all(rows.map(([t, c]) => api.savePiece('tokens', t.id, c))); });
  }
  // The board has edges, the sea has none. Before a ship is sent anywhere, a scene that drifted off is brought
  // back to the middle: every ship and token by the same way, and the 3D picture with them. Returns that way.
  async function centre() {
    const h = prop(st()?.home), none = { x: 0, y: 0 }; if (!api.gm || !h || (Math.abs(h.x - 0.5) < 0.12 && Math.abs(h.y - 0.5) < 0.12)) return none;
    const by = { x: 0.5 - h.x, y: 0.5 - h.y }, to = p => ({ x: Math.max(0, Math.min(1, p.x + by.x)), y: Math.max(0, Math.min(1, p.y + by.y)) }), props = api.props().filter(p => isShip(p.id)).map(p => [p, { ...to(p), turn: p.turn }]), tokens = api.tokens().map(t => [t, to(t)]);
    for (const [p, a] of props) { Object.assign(p, a); where.set(p.id, { ...a }); sent(p.id, a); } for (const [t, a] of tokens) { Object.assign(t, a); sent(t.id, a); }
    api.t3()?.sea()?.shift(); api.draw(true);
    api.send('sea', { shift: true, props: props.filter(([p]) => !st().ships[p.id].hid && !p.hidden).map(([p, a]) => ({ id: p.id, ...a })), tokens: tokens.filter(([t]) => !t.hidden).map(([t, a]) => ({ id: t.id, ...a })) });
    await inLine(() => Promise.all([...props.map(([p, a]) => api.savePiece('props', p.id, a)), ...tokens.map(([t, a]) => api.savePiece('tokens', t.id, a))])); return by;
  }
  // Another person's browser moved a ship: ship and crew together, so nobody is left in the water.
  function moved(m) {
    if (!m) return;
    for (const r of m.props || []) { const p = prop(r.id); if (p) { Object.assign(p, r); where.set(r.id, spot(p)); sent(r.id, spot(p)); } }
    for (const r of m.tokens || []) { const t = token(r.id); if (t) { Object.assign(t, r); sent(t.id, { x: t.x, y: t.y }); } }
    if (m.shift) api.t3()?.sea()?.shift(); api.draw(true); draw(); // (whose deck somebody stands on decides what the card offers)
  }
  // The DM dragged or turned a ship by hand: whoever is aboard comes along, and the distances are measured again.
  async function dropped(id) {
    const p = prop(id), w = where.get(id); if (!api.gm || !p || !isShip(id)) return;
    if (w && Math.abs(w.x - p.x) < 1e-5 && Math.abs(w.y - p.y) < 1e-5 && w.turn === p.turn) return;
    await moveShip(id, spot(p), w); await measure();
  }
  const gapsIn = s => { const h = prop(s.home), hs = s.ships[s.home]; if (h && hs) for (const [id, x] of Object.entries(s.ships)) if (id !== s.home) { const p = prop(id); if (p) x.gap = X.gapOf(h, hs, p, x, G()); } };
  const measure = () => change(gapsIn);
  // ---- ships the players can't see yet
  // Hiding: first the ship and her crew leave the players' screens, then what is known about her.
  async function hide(id) {
    const s = st(), x = s?.ships[id]; if (!x || x.hid || id === s.home) return; const crew = aboard(id).filter(t => !t.member_user && t.kind !== 'pc'), keep = crew.filter(t => t.hidden).map(t => t.id);
    await masked(id, crew, true); await change((a, c) => X.hideShip(a, c, id, crew.map(t => t.id), keep) ? {} : false);
    const b = api.board(), name = b.name.replace(' and ' + x.name, ''); if (name !== b.name && /^At sea - /.test(name)) { await q(sb.from('vtt_boards').update({ name }).eq('id', b.id)); api.sync('boards'); } // (players read the board's name)
    await redrawn(['boards', 'tokens', 'props']);
  }
  async function show(id) {
    const x = st()?.ships[id]; if (!x?.hid) return; const crew = aboard(id).filter(t => !(x.keep || []).includes(t.id));
    if (!await change((a, c) => X.showShip(a, c, id, crew.map(t => t.id)) ? {} : false)) return;
    await masked(id, crew, false); await redrawn(['tokens', 'props']); await enlist();
  }
  const masked = (id, crew, hidden) => inLine(async () => {
    await q(sb.from('vtt_props').update({ hidden }).eq('id', id)); if (crew.length) await q(sb.from('vtt_tokens').update({ hidden }).in('id', crew.map(t => t.id))); api.sync('tokens', 'props');
  });
  const redrawn = async parts => { await api.reload(parts); api.draw(true); api.panel(); };
  // Lays a ship in one of the eight places round the players' ship, `gap` feet off.
  async function lay(id, bearing, gap, turn) {
    if (isShip(id)) await centre();
    const s = st(), h = prop(s.home); if (!h || id === s.home) return;
    await moveShip(id, X.spotAt(h, s.ships[s.home], s.ships[id], bearing, gap, G(), turn ?? prop(id).turn));
    await change(x => { gapsIn(x); if (x.ships[id].gap > 15) x.ships[id].grap = x.ships[x.home].grap = false; });
  }
  async function toGap(id, gap) { // in a battle: nearer or farther on the same side, drawing alongside when close
    await centre();
    const s = st(), h = prop(s.home), p = prop(id); if (!h || !p) return;
    await moveShip(id, X.spotAt(h, s.ships[s.home], s.ships[id], X.closing(X.bearingOf(h, p, G()), gap), gap, G(), h.turn));
  }

  // The DM steers the players' ship herself: she moves, and the others stay where they are.
  async function sailHome(to) {
    const s = st(); await moveShip(s.home, to);
    await change(x => { gapsIn(x); const l = X.foesOf(x); if (x.ships[x.home].grap && !l.some(id => x.ships[id].grap && x.ships[id].gap <= 15)) { x.ships[x.home].grap = false; for (const id of l) x.ships[id].grap = false; } });
  }
  const STEER = {
    near: ['⬆️', 'Closer', '30 feet'], off: ['⬇️', 'Pull away', '30 feet'], side: ['⇈', 'Come alongside', 'close enough to board'], lead: ['⤴️', 'Ahead of them', ''], tail: ['⤵️', 'Behind them', ''],
    port: ['↶', 'Turn to port', ''], star: ['↷', 'Turn to starboard', ''], about: ['🔄', 'Come about', 'turn right round'],
  };
  async function steer(k) {
    await centre();
    const s = st(), h = prop(s.home), hs = s.ships[s.home], id = X.foesOf(s).includes(sel) ? sel : X.nearest(s), p = id && prop(id), os = id && s.ships[id]; if (!h) return;
    const turn = { port: -45, star: 45, about: 180 }[k]; if (turn) return sailHome({ x: h.x, y: h.y, turn: ((h.turn + turn) % 360 + 360) % 360 });
    if (!p) return; const brg = X.bearingOf(p, h, G()), gap = X.gapOf(p, os, h, hs, G());
    if (k === 'side') return sailHome(X.spotAt(p, os, hs, brg < 180 ? 90 : 270, 10, G(), p.turn));
    if (k === 'lead' || k === 'tail') return sailHome(X.spotAt(p, os, hs, k === 'lead' ? 0 : 180, Math.max(30, Math.min(120, gap)), G(), p.turn));
    // Straight along the line between the two ships, until the water between the hulls is right.
    const want = Math.max(0, gap + (k === 'near' ? -30 : 30)), at = f => ({ x: p.x + (h.x - p.x) * f, y: p.y + (h.y - p.y) * f, turn: h.turn }); let a = k === 'near' ? 0 : 1, b = k === 'near' ? 1 : 8;
    for (let i = 0; i < 24; i++) { const f = (a + b) / 2; if (X.gapOf(p, os, at(f), hs, G()) < want) a = f; else b = f; }
    const to = at(b); if (to.x < 0.02 || to.x > 0.98 || to.y < 0.03 || to.y > 0.97) { toast('That is the edge of this board. Drag the ships back to the middle first.', { err: true }); return; }
    return sailHome(to);
  }
  async function command(k) {
    const s = st(), foe = X.nearest(s); let roll = null;
    if (k === 'patch') { const c = X.crewRoll(s, sec, s.home, { act: 'patch' }), x = await dice(c.expr, c.label, { mode: c.mode, as: s.ships[s.home].name }); roll = { total: x.total }; }
    await change((a, c) => { X.command(a, c, k, foe, roll); });
  }
  // The buttons for the players' ship: on the Sea list, and on the battle card when it is opened there.
  function steerHtml(s) {
    const h = X.homeOf(s), n = h.num, foe = X.foesOf(s).includes(sel) ? sel : X.nearest(s), F = foe && s.ships[foe], b = (a, k, icon, t, sub, no = '') => `<button class="small" data-${a}="${k}" ${no ? `disabled title="${no}"` : ''}>${icon} ${t}${sub ? ` <small>${sub}</small>` : ''}</button>`;
    return `<div class="sd-steer"><div>${Object.entries(STEER).slice(0, F ? 5 : 0).map(([k, [i, t, sub]]) => b('steer', k, i, t, sub)).join('')}${F ? `<span class="note">measured from ${esc(F.name)}, ${F.gap} ft off</span>` : ''}</div>
      <div>${Object.entries(STEER).slice(5).map(([k, [i, t, sub]]) => b('steer', k, i, t, sub)).join('')}</div>
      <div role="group" aria-label="Sailing speed">${X.SAILS.map((t, i) => `<button class="small ${i === s.speed ? 'on' : ''}" data-speed="${i}">${t}</button>`).join('')}</div>
      <div>${b('order', 'brace', '🛡', 'Brace', '', h.brace && 'Already braced')}${b('order', 'aim', '📐', 'Line up the shot', '', h.aimed && 'Already lined up')}${b('order', 'patch', '🔨', 'Patch the hull', `${n.bundles} left`, n.bundles <= 0 ? 'No repair bundles left' : n.hull >= n.max ? 'Not a scratch on her' : n.patched && h.cond !== 'disabled' ? 'Only once in a battle' : '')}${h.grap ? b('order', 'cut', '✂️', 'Cut the lines') : F ? b('order', 'hook', '🪝', 'Hook their rail', '', F.gap > 15 && 'Needs to be within 15 feet') : ''}</div></div>`;
  }
  const speedTo = v => change(a => { a.speed = v; });

  // ---------------------------------------------------------------- the DM's fire buttons
  const nameOf = id => st().ships[id]?.name || 'A ship', gunners = () => crewTokens().filter(t => t.member_user && shipOf(t) === st().home);
  const gunFor = (s, a, b) => { const l = X.guns(s, sec, a, b), p = l.find(g => g.m === gunPick.get(a)); return [l, p && !p.used ? p : X.nextGun(l) || p || l[0]]; };
  function gunsHtml(s) {
    const near = X.nearest(s), foes = X.foesOf(s).filter(prop), going = s.shot && s.shot.step !== 'done'; if (!foes.length) return '';
    const pickGun = (id, l, g) => l.length > 1 ? `<select data-gun="${id}" aria-label="Weapon of ${esc(nameOf(id))}">${l.map(x => `<option value="${x.m}" ${x === g ? 'selected' : ''}>${x.label}${l.filter(y => y.k === x.k).length > 1 ? ' ' + (l.filter(y => y.k === x.k).indexOf(x) + 1) : ''}${x.used ? ' (fired)' : ''}</option>`).join('')}</select>` : '';
    const small = g => !g ? 'She carries no weapons' : g.no || `${g.icon} ${g.label}${g.long ? ', long shot' : ''}${g.used ? ', already fired this round' : ''}`, off = g => !g || g.no || going || (busy && s.battle) ? 'disabled' : '';
    const [hl, hg] = gunFor(s, s.home, near), who = gunners();
    return `<div class="sd-guns">${foes.map(id => { const [l, g] = gunFor(s, id, s.home); return `<div><button class="foe" data-fire="${id}" ${off(g)}>💥 Fire on ${esc(nameOf(s.home))} <small>${esc(nameOf(id))} · ${small(g)}</small></button>${pickGun(id, l, g)}</div>`; }).join('')}
      <div><button class="ours" data-askfire ${off(hg)}>🎲 Players fire on ${esc(nameOf(near))} <small>Asks them to roll · ${small(hg)}</small></button>${pickGun(s.home, hl, hg)}${who.length > 1 ? `<select data-who aria-label="Who rolls"><option value="">whoever is first</option>${who.map(t => `<option value="${t.id}" ${gunPick.get('who') === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select>` : ''}</div></div>`;
  }
  // The buttons above, on the Sea list and on the battle card alike.
  function wireHelm(el, after = () => {}) {
    const each = (q, fn) => $$(q, el).forEach(x => act(x, () => busy ? toast('One moment: the last order is still playing out.') : fn(x)));
    $$('[data-gun]', el).forEach(x => x.onchange = () => { gunPick.set(x.dataset.gun, x.value); drawn = ''; draw(); after(); });
    $$('[data-who]', el).forEach(x => x.onchange = () => { gunPick.set('who', x.value); });
    each('[data-fire]', x => run(async () => { const s = st(), id = x.dataset.fire, [, g] = gunFor(s, id, s.home); gunPick.delete(id); if (g && !g.no) await shoot(id, s.home, g.m); after(); }));
    each('[data-askfire]', () => run(async () => { const s = st(), b = X.nearest(s), [, g] = gunFor(s, s.home, b), who = gunPick.get('who'); gunPick.delete(s.home); if (!g || g.no) return; if (!gunners().length) { toast('No player is on deck, so the crew rolls.'); await shoot(s.home, b, g.m); } else await askShot(s.home, b, g.m, gunners().some(t => t.id === who) ? who : null); after(); }));
    each('[data-steer]', x => run(async () => { await steer(x.dataset.steer); after(); })); each('[data-order]', x => run(async () => { await command(x.dataset.order); after(); }));
    each('.sd-steer [data-speed]', async x => { await speedTo(+x.dataset.speed); after(); });
  }
  const askShot = async (a, b, m, who) => { folded = false; const old = row.orders.ship; await change((s, c) => X.aimShot(s, c, { a, b, m, ask: true, who }) ? {} : false, { done: old ? { ship: old.id } : {} }); };
  async function shoot(a, b, m) { if (await change((s, c) => X.aimShot(s, c, { a, b, m, by: nameOf(a) }) ? {} : false)) await crewShot(); }
  const sailorAt = id => { const t = id && token(id); return t ? { n: t.label, me: X.person(t.member_user ? sheetFor(t.member_user) : null, null) } : null; };
  // The DM's browser rolls to hit, for the ship's crew or for the sailor who was asked.
  async function crewShot() {
    const x = st().shot, w = sailorAt(x.who), by = w?.n || nameOf(x.a), r = X.shotRoll(st(), x, w?.me), y = await dice(r.expr, r.label, { mode: r.mode, as: by });
    await loose(x.n, { nat: natOf(y), total: y.total, mode: r.mode }, by);
  }
  // The d20 is down: the shot flies, and once it has struck the damage is rolled and told.
  async function loose(n, roll, by, done = {}) { const out = await change((s, c) => X.looseShot(s, c, n, roll, by), { done }); if (out?.dice) await damage(); else if (out) await Promise.race([shown, wait(9000)]); }
  async function damage() {
    const x = st().shot; await Promise.race([shown, wait(9000)]);
    const y = await dice(x.dice, `${X.MOUNTS[x.k].label} damage`, { as: x.by }); await change((s, c) => X.landShot(s, c, x.n, y.total));
  }
  const callOff = () => { const o = row.orders.ship; return change(s => { delete s.shot; }, { done: o ? { ship: o.id } : {} }); };
  // What everyone sees of a shot while it happens.
  const shotUp = s => !!s?.shot && (s.shot.step !== 'done' || (s.shot.n !== oldShot && s.shot.n === doneShot && Date.now() < doneUntil));
  function shotHtml(s) {
    const x = s.shot, k = X.MOUNTS[x.k], A = s.ships[x.a], B = s.ships[x.b]; if (!A || !B) return '';
    const title = `<h3>${k.icon} ${esc(A.name)} ${x.step === 'ask' ? 'takes aim at' : 'fires on'} ${esc(B.name)}</h3>`, gm = api.gm;
    if (x.step === 'ask') {
      const t = myTok(), who = x.who && token(x.who), o = row.orders.ship, rolling = o?.do === 'shot' && o.shot === x.n && api.tokens().find(y => y.member_user === o.by), mineToo = t && (!x.who || x.who === t.id), r = X.shotRoll(s, x, gm ? sailorAt(x.who)?.me : X.person(mine, null));
      if (o?.do === 'shot' && o.shot === x.n && o.rolls.length) return `<div class="sd-shot">${title}<p>${esc(rolling?.label || 'The gunner')} has rolled…</p></div>`;
      return `<div class="sd-shot ask">${title}${gm ? `<p>${who ? `Waiting for ${esc(who.label)} to roll` : 'Waiting for a player to roll'}${rolling ? `: ${esc(rolling.label)} has the dice` : ''}…</p><div class="row sd-dice"><button data-rollfor ${busy ? 'disabled' : ''}>🎲 Roll for them <small>${esc(need(r))}</small></button><form class="sd-typed" data-shottyped data-bonus="${r.bonus}"><input type="number" min="1" max="20" required placeholder="the d20 shows" aria-label="What the real d20 shows"><button class="small">Real die ${r.bonus ? sg(r.bonus) : ''}</button></form><button class="small" data-shotoff>Call it off</button></div>`
        : mineToo ? `<button class="primary sd-roll" data-shotroll>🎲 Roll to hit <small>${esc(need(r))}</small></button>` : `<p class="note">${who ? esc(who.label) : 'The gunner'} takes aim…</p>`}</div>`;
    }
    const mode = x.mode === 'advantage' ? ' with advantage' : x.mode === 'disadvantage' ? ' with disadvantage' : '', ac = x.ac ?? (gm ? X.hullOf(s, sec, x.b)?.ac : null);
    const roll = x.step === 'aim' ? '<p class="note">The gunner takes aim. The dice are rolling…</p>' : `<div class="sd-res"><span>${esc(x.by)} rolls${x.nat != null ? ` a ${x.nat}${mode}, for` : ''}</span> <b class="n">${x.total}</b>${ac != null ? `<span>against armor ${ac}</span>` : ''}<b class="tag ${x.hit ? 'hit' : 'miss'}">${x.hit ? x.nat === 20 ? 'Critical hit!' : 'Hit!' : 'Miss'}</b></div>`;
    const dmg = x.step === 'hit' ? `<p class="note">Rolling ${esc(x.dice)} damage…</p>` : x.step === 'done' && x.hit ? `<div class="sd-res"><span>${esc(x.dice)} damage</span> <b class="n">${x.dmg}</b><b class="tag ${x.got ? 'hit' : 'miss'}">${x.got === x.dmg ? 'straight through' : x.got ? `${x.got} gets through` : 'the timbers hold'}</b></div>` : '';
    const hull = x.max && x.step !== 'aim' ? `<div class="sd-hull"><span>${esc(B.name)}</span><i class="sd-bar"><i style="--was:${100 * x.was / x.max}%;width:${100 * x.now / x.max}%"></i></i><b>${x.now}/${x.max}</b></div>` : gm && x.step === 'done' && x.hit ? (h => h ? `<div class="sd-hull"><span>${esc(B.name)}</span><i class="sd-bar"><i style="--was:${100 * Math.min(h.max, h.hull + x.got) / h.max}%;width:${100 * h.hull / h.max}%"></i></i><b>${h.hull}/${h.max}</b></div>` : '')(X.hullOf(s, sec, x.b)) : '';
    return `<div class="sd-shot ${x.step}">${title}${roll}${dmg}${hull}${gm && x.step !== 'done' && !busy ? '<div class="row end"><button class="small" data-shotoff>Call it off</button><button class="primary" data-shotgo>Carry on ▶</button></div>' : ''}</div>`;
  }

  // ---------------------------------------------------------------- making a scene
  const shipModels = () => api.models().filter(m => /^(ship|boat)s? - |\b(ship|sloop|cutter|brig|frigate|galleon|schooner)\b/i.test(m.name) && !/wreck|interior|cabin|hold|deck\b|figurehead|cannon|mast/i.test(m.name.replace(/^ships? - /i, '')));
  const beastModels = () => { const l = api.models().filter(m => !shipModels().includes(m)), wild = m => /^(creature|monster|beast|animal)s? - /i.test(m.name); return [l.filter(wild), l.filter(m => !wild(m))]; };
  const figures = () => api.models().filter(m => /^(sailor|pirate|character|figure|crew|hero|npc|people)s? - /i.test(m.name));
  const short = n => n.replace(/^.{1,40}? - (?=.)/, '').replace(/ \(detailed\)$/i, '');
  const foeLike = n => /pirate|scout|cutter|raider|black|corsair/i.test(n);
  // How big a ship's hull is, in squares: its whole size for the piece, and half the length and width of
  // the hull itself (bowsprit and yards stick out over the water).
  async function measureShip(m) {
    const T = await import('../../vendor/three-3d.js'), { modelLoader } = await import('./table3d.js'), g = await (await modelLoader(T)).loadAsync(await keptFile(m.path));
    g.scene.updateMatrixWorld(true);
    const all = new T.Box3().setFromObject(g.scene), size = all.getSize(new T.Vector3()), low = all.min.y + Math.max(size.x, size.z) * 0.1, hull = new T.Box3(), v = new T.Vector3();
    g.scene.traverse(o => { const a = o.isMesh && o.geometry.attributes.position; if (a) for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); if (v.y <= low) hull.expandByPoint(v); } });
    let sq = Math.max(size.x, size.z) / SQUARE_M; const real = sq >= 1.5 && sq <= 80, k = real ? 1 / SQUARE_M : 12 / Math.max(size.x, size.z); if (!real) sq = 12;
    const h = hull.isEmpty() ? size : hull.getSize(new T.Vector3()), long = Math.max(h.x, h.z) * k / 2, wide = Math.min(h.x, h.z) * k / 2;
    return { size: Math.round(sq * 10) / 10, L: Math.round(long * 100) / 100, B: Math.round(wide * 100) / 100, kind: X.hullFor(long * 2) };
  }
  // A creature: as long as its model is made (or 15 feet, where that makes no sense), its head towards +z.
  async function measureBeast(m) {
    const T = await import('../../vendor/three-3d.js'), { modelLoader } = await import('./table3d.js'), g = await (await modelLoader(T)).loadAsync(await keptFile(m.path)); g.scene.updateMatrixWorld(true);
    const v = new T.Box3().setFromObject(g.scene).getSize(new T.Vector3()), long = Math.max(v.x, v.z), sq = long / SQUARE_M, size = sq >= 0.5 && sq <= 80 ? Math.round(sq * 10) / 10 : 3, r = x => Math.max(0.2, Math.round(x / long * size * 50) / 100);
    return { size, L: r(v.z), B: r(v.x) };
  }
  const modelOf = (list, re) => list.find(m => re.test(m.name) && !/\(detailed\)/i.test(m.name)) || list.find(m => re.test(m.name));
  async function newProp(board, m, dims, at, hidden = false) {
    return q(sb.from('vtt_props').insert({ board_id: board, campaign_id: S.camp.id, model_id: m.id, x: at.x, y: at.y, turn: at.turn, size: dims.size, lift: dims.lift ?? -Math.round((0.14 + 0.013 * dims.size) * 100) / 100, solid: true, grid: true, hidden, locked: false }).select().single());
  }
  // Places along a deck, spread out so nobody stands in the mast.
  const PLACES = [[-0.32, -0.45], [-0.32, 0.45], [0.02, -0.5], [0.02, 0.5], [0.32, -0.4], [0.32, 0.4], [-0.62, 0.3], [-0.62, -0.4], [0.56, 0], [-0.15, -0.5], [-0.15, 0.5], [0.18, 0]];
  const freePlaces = (id, p, s) => { const have = api.tokens().filter(t => X.onShip(t, p, s, G())); return PLACES.map(([a, c]) => X.deckSpot(p, s, a, c, G())).filter(c => !have.some(t => Math.hypot((t.x - c.x) * G(), (t.y - c.y) * G() * X.RATIO) < 0.8)); };
  const PIRATES = [['captain', 'Captain'], ['deckhand', 'Deckhand'], ['sharpshooter', 'Sharpshooter'], ['enforcer', 'Enforcer']];
  const tokenRow = (board, o) => ({ board_id: board, campaign_id: S.camp.id, size: 1, hidden: false, member_user: null, model_id: null, ...o });

  async function partyRows(board, spots) {
    const have = new Set(api.tokens().filter(t => t.board_id === board).map(t => t.member_user).filter(Boolean)), who = api.party().filter(p => !have.has(p.user_id));
    if (!who.length) return [];
    const old = await q(sb.from('vtt_tokens').select('member_user,model_id,color').eq('campaign_id', S.camp.id).in('member_user', who.map(p => p.user_id)).not('model_id', 'is', null)), figs = figures().filter(m => /^sailor/i.test(m.name) && !/\(detailed\)/i.test(m.name));
    return who.map((p, i) => ({ ...tokenRow(board, { label: (p.char_name || p.display_name || 'Sailor').slice(0, 60), kind: 'pc', member_user: p.user_id, color: COLORS.pc, model_id: api.figureFor(p.user_id) ? null : old.find(o => o.member_user === p.user_id)?.model_id || figs[i % (figs.length || 1)]?.id || null }), ...spots[i % spots.length] }));
  }
  const standIns = (board, spots, n) => { const figs = figures().filter(m => /^sailor/i.test(m.name) && !/\(detailed\)/i.test(m.name)); return Array.from({ length: n }, (_, i) => ({ ...tokenRow(board, { label: figs[i] ? short(figs[i].name).slice(0, 40) : 'Sailor ' + (i + 1), kind: 'npc', color: COLORS.npc, model_id: figs[i % (figs.length || 1)]?.id || null }), ...spots[i % spots.length] })); };
  function pirateRows(board, spots, counts) {
    const figs = figures(), out = []; let i = 0;
    for (const [k, label] of PIRATES) for (let n = 1; n <= (counts[k] || 0); n++) {
      const have = api.tokens().filter(t => t.board_id === board && t.label.startsWith(label)).length;
      out.push({ ...tokenRow(board, { label: counts[k] + have > 1 ? `${label} ${n + have}` : label, kind: 'monster', color: COLORS.monster, model_id: (modelOf(figs, new RegExp('^pirate - ' + label, 'i')) || modelOf(figs, /^pirate/i))?.id || null }), ...spots[i++ % spots.length] });
    }
    return out;
  }
  const addTokens = rows => rows.length ? q(sb.from('vtt_tokens').insert(rows, { defaultToNull: false })) : null;

  function sceneDialog() {
    const ships = shipModels(); if (!ships.length) return toast('Add a ship to your 🧊 Models first (a .glb file), then set sail.', { err: true });
    const last = localStorage.getItem('7ds-sea-home-' + S.camp.id), home = ships.find(m => m.id === last) || ships.find(m => /^ship/i.test(m.name) && !foeLike(m.name)) || ships[0], foe = ships.find(m => m !== home && foeLike(m.name)) || null, party = api.party().length;
    const opts = (v, none) => (none ? `<option value="">${none}</option>` : '') + ships.map(m => `<option value="${m.id}" ${m === v ? 'selected' : ''}>${esc(short(m.name))}</option>`).join('');
    const d = dialog(`<form id="seaf"><h2>⛵ Set sail</h2><p>This makes a new board: open water, moving under your ship.</p>
      <div class="grid2"><label class="fld"><span>The players' ship</span><select name="home">${opts(home)}</select></label><label class="fld"><span>Pirate ship</span><select name="foe">${opts(foe, 'None yet: just sailing')}</select></label>
      <label class="fld"><span>Where they appear</span><select name="at">${X.SPOTS.map(([b, n]) => `<option value="${b}" ${b === 225 ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="fld"><span>How far off (feet)</span><input type="number" name="gap" min="0" max="450" step="5" value="140"></label>
      <label class="fld"><span>Sky</span><select name="sky">${X.SKIES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div>
      <label class="check"><input type="checkbox" name="hid"> Keep the pirate ship hidden from the players until it is close, or until you show it</label>
      ${party ? `<label class="check"><input type="checkbox" name="party" checked> Put the party on deck</label>` : ''}<label class="check"><input type="checkbox" name="stand" ${party ? '' : 'checked'}> Add four sailors you play yourself${party ? '' : ' (nobody has joined yet, so you can try the battle alone)'}</label>
      <fieldset class="seacount"><legend>Pirates aboard</legend>${PIRATES.map(([k, l], i) => `<label><span>${l}s</span><input type="number" name="n_${k}" min="0" max="8" value="${[1, 2, 1, 0][i]}"></label>`).join('')}</fieldset>
      <p class="note">Everything can be changed afterwards. Players see nothing until you put it on the table.</p>
      <div class="row end"><button type="button" id="seax">Cancel</button><button class="primary">⛵ Make the scene</button></div></form>`, { wide: true });
    act($('#seax', d), () => closeDialog());
    $('#seaf', d).onsubmit = async e => {
      e.preventDefault(); const f = e.target, go = $('.primary', f); go.disabled = true; go.textContent = 'Building…';
      try {
        const hm = ships.find(m => m.id === f.home.value), fm = ships.find(m => m.id === f.foe.value) || null, counts = Object.fromEntries(PIRATES.map(([k]) => [k, +f['n_' + k].value || 0]));
        await makeScene({ hm, fm, bearing: +f.at.value, gap: Math.max(0, Math.min(450, +f.gap.value || 0)), sky: f.sky.value, hid: f.hid.checked, party: !!f.party?.checked, stand: f.stand.checked, counts }); closeDialog();
        localStorage.setItem('7ds-sea-home-' + S.camp.id, hm.id);
      } catch (x) { go.disabled = false; go.textContent = '⛵ Make the scene'; fail(x); }
    };
  }
  async function makeScene({ hm, fm, bearing, gap, sky, hid, party, stand, counts }) {
    const [hd, fd] = await Promise.all([measureShip(hm), fm && measureShip(fm)]);
    const b = await q(sb.from('vtt_boards').insert({ campaign_id: S.camp.id, name: ('At sea - ' + short(hm.name) + (fm && !hid ? ' and ' + short(fm.name) : '')).slice(0, 120), map_path: null, grid: GRID, fog: false, reveals: [] }).select().single());
    try {
      const at = { x: 0.5, y: 0.5, turn: 270 }, hs = X.newShip(short(hm.name), 'home', hd.kind, hd), h = await newProp(b.id, hm, hd, at), s = { sky, speed: 2, wx: sky === 'storm' ? 'severe' : 'fair', home: h.id, ships: { [h.id]: hs }, battle: null, log: [], seq: 0 }, c = { ships: {}, foes: [], calls: {} };
      hs.num = X.newHull(hd.kind); const rows = [], deck = X.clone(PLACES).map(([a, x]) => X.deckSpot(at, hs, a, x, GRID));
      if (fm) {
        const fs = X.newShip(short(fm.name), 'foe', fd.kind, fd), fat = X.spotAt(at, hs, fs, bearing, gap, GRID), p = await newProp(b.id, fm, fd, fat, hid); fs.gap = gap; s.ships[p.id] = fs; c.ships[p.id] = X.newHull(fd.kind);
        rows.push(...pirateRows(b.id, PLACES.map(([a, x]) => X.deckSpot(fat, fs, a, x, GRID)), counts).map(r => ({ ...r, hidden: hid }))); if (hid) X.hideShip(s, c, p.id);
      }
      const crew = party ? await partyRows(b.id, deck) : []; rows.push(...crew); if (stand) rows.push(...standIns(b.id, deck.slice(crew.length % deck.length), 4));
      await addTokens(rows);
      await q(sb.from('sea_boards').insert({ board_id: b.id, campaign_id: S.camp.id, state: X.mask(s, c) })); await q(sb.from('sea_secrets').insert({ board_id: b.id, campaign_id: S.camp.id, state: c }));
    } catch (x) { await sb.from('vtt_boards').delete().eq('id', b.id); throw x; }
    await api.show(b.id, false); toast('The sea is ready. Lay the ships where you want them, then put it on the table.');
  }
  async function addShip(m, hid, side = 'foe') {
    await centre(); const dims = await measureShip(m), s = st(), h = prop(s.home), hs = s.ships[s.home], x = X.newShip(short(m.name), side, dims.kind, dims);
    const taken = Object.keys(s.ships).filter(i => i !== s.home).map(i => Math.round(X.bearingOf(h, prop(i) || h, G()) / 45) * 45 % 360), b = [225, 135, 315, 45, 90, 270, 180, 0].find(v => !taken.includes(v)) ?? 180, at = X.spotAt(h, hs, x, b, 200, G());
    const p = await newProp(row.board_id, m, dims, at, hid); x.gap = 200;
    await change((a, c) => { a.ships[p.id] = x; c.ships[p.id] = X.newHull(dims.kind); if (hid) X.hideShip(a, c, p.id); }); sel = p.id; where.set(p.id, spot(p)); await api.reload(['props']); api.panel(); return p.id;
  }

  async function addBeast(m, hid) {
    await centre(); const dims = await measureBeast(m), s = st(), h = prop(s.home), hs = s.ships[s.home], x = X.newBeast(m.name.replace(/^creatures? - /i, '').slice(0, 40), dims);
    const taken = Object.keys(s.ships).filter(i => i !== s.home).map(i => Math.round(X.bearingOf(h, prop(i) || h, G()) / 45) * 45 % 360), b = [90, 270, 135, 225, 45, 315, 180, 0].find(v => !taken.includes(v)) ?? 90; x.gap = 40;
    const p = await newProp(row.board_id, m, { ...dims, lift: 0 }, X.spotAt(h, hs, x, b, x.gap, G()), hid);
    await change((a, c) => { a.ships[p.id] = x; if (hid) X.hideShip(a, c, p.id); else a.seq = a.seq || 0; }); sel = p.id; where.set(p.id, spot(p)); await api.reload(['props']); api.sync('props'); api.panel(); return p.id;
  }
  const beast = (id, fn) => change(a => { const x = a.ships[id]; if (x?.side !== 'beast') return false; fn(x); });
  // How long it is, in feet: the model and the room it takes grow together.
  async function beastSize(id, feet) {
    const p = prop(id), x = st().ships[id], size = Math.round(Math.max(2, Math.min(400, feet || 0)) / X.FT * 10) / 10, k = size / p.size; if (!(k > 0) || k === 1) return;
    p.size = size; await api.savePiece('props', id, { size }); await change(a => { const y = a.ships[id]; y.L = x.L * k; y.B = x.B * k; }); api.sync('props'); const s = st(); await lay(id, X.bearingOf(prop(s.home), p, G()), x.gap ?? 40); api.draw(true);
  }
  async function under(id) { // right below the keel
    await centre(); const h = prop(st().home); await beast(id, x => { x.deep = 2; if (x.swim === 'round') x.swim = 'with'; }); await moveShip(id, spot(h)); await measure();
  }
  // Back to the start: our ship whole and alone on a fair sea, her people on deck, everybody else gone.
  async function reset() {
    const s = st(), home = s.home, rest = Object.keys(s.ships).filter(id => id !== home), foes = api.tokens().filter(t => t.kind === 'monster'), names = rest.map(id => s.ships[id].name);
    told = []; doneUntil = 0; sel = null; pick = null; await change((a, c) => { X.calmSea(a, c); return { done: 'all' }; }); told = [];
    if (foes.length) await q(sb.from('vtt_tokens').delete().in('id', foes.map(t => t.id))); if (rest.length) await q(sb.from('vtt_props').delete().in('id', rest)); await api.reload(['tokens', 'props']);
    await centre(); const hs = st().ships[home]; await moveShip(home, { x: 0.5, y: 0.5, turn: 270 });
    const lost = crewTokens().filter(t => shipOf(t) !== home), free = freePlaces(home, prop(home), hs); await Promise.all(lost.map((t, i) => { const at = free[i % free.length] || X.deckSpot(prop(home), hs, 0, 0, G()); Object.assign(t, at); sent(t.id, at); return api.savePiece('tokens', t.id, at); }));
    const b = api.board(), name = names.reduce((n, x) => n.replace(' and ' + x, ''), b.name); if (name !== b.name && /^At sea - /.test(name)) await q(sb.from('vtt_boards').update({ name }).eq('id', b.id));
    api.sync('boards', 'tokens', 'props'); await redrawn(['boards', 'tokens', 'props']); api.t3()?.sea()?.whole();
  }

  // ---------------------------------------------------------------- the DM's ⛵ Sea list
  function panel(el) {
    if (!el.isConnected) return;
    if (known === false) { el.innerHTML = '<div class="tip"><b>Almost ready.</b> Ship battles need a small addition to your campaign\'s database, and it is waiting for your OK in the project chat. Nothing else on the table is affected.</div>'; return; }
    const s = st();
    if (!s) {
      const seas = api.boards().filter(b => /^At sea - /.test(b.name));
      el.innerHTML = `<p>Put a ship on moving water, crew it, and sail another ship in around it. When the shooting starts, everyone is asked what they do and rolls for it.</p><button class="primary" id="seanew" style="width:100%">⛵ Set sail</button>
        ${seas.length ? `<h3>Your sea scenes</h3><ul class="list vtt-list">${seas.map(b => `<li><a href="#" class="main" data-seab="${b.id}">${esc(b.name.replace(/^At sea - /, ''))}</a></li>`).join('')}</ul>` : ''}`;
      act($('#seanew', el), sceneDialog); $$('[data-seab]', el).forEach(a => a.onclick = e => { e.preventDefault(); api.show(a.dataset.seab, false).catch(fail); }); return;
    }
    const live = api.state()?.board_id === row.board_id, ids = Object.keys(s.ships).filter(id => prop(id) && !['sunk'].includes(s.ships[id].cond)), others = ids.filter(id => id !== s.home), b = s.battle;
    if (!sel || !others.includes(sel)) sel = X.nearest(s) && others.includes(X.nearest(s)) ? X.nearest(s) : others[0] || null;
    const h = prop(s.home), at = sel && h ? Math.round(X.bearingOf(h, prop(sel), G()) / 45) * 45 % 360 : null;
    const B = sel && s.ships[sel].side === 'beast' ? s.ships[sel] : null, below = !!B && !!h && Math.hypot(prop(sel).x - h.x, prop(sel).y - h.y) * G() < 1.5, she = B ? 'It' : 'She', her = B ? 'it' : 'her', [wild, tame] = beastModels();
    const pad = [315, 0, 45, 270, null, 90, 225, 180, 135];
    const nums = id => { const x = s.ships[id], n = X.hullOf(s, sec, id) || X.newHull(x.kind); return `<details class="seanum" data-num="${id}" ${openNum === id ? 'open' : ''}><summary>⚙️ ${esc(x.name)}: hull ${n.hull}/${n.max}, armor ${n.ac}</summary><div class="seagrid">${[['hull', 'Hull', n.hull], ['max', 'Hull at full', n.max], ['ac', 'Armor', n.ac], ['thr', 'Shrugs off under', n.thr], ['bundles', 'Repair bundles', n.bundles], ['shots', 'Shots', n.shots], ['speed', 'Speed (ft)', x.speed], ['hand', 'Handling', x.hand], ['hands', 'Deck crew', x.hands]].map(([k, l, v]) => `<label><span>${l}</span><input type="number" data-n="${k}" value="${v}"></label>`).join('')}</div>
      <label class="fld"><span>Name</span><input data-n="name" maxlength="40" value="${esc(x.name)}"></label><div class="seaguns"><span>Weapons</span>${x.mounts.map((m, i) => `<div><select data-mk="${i}" aria-label="Weapon ${i + 1}">${Object.entries(X.MOUNTS).map(([k, y]) => `<option value="${k}" ${k === m.k ? 'selected' : ''}>${y.label}</option>`).join('')}</select><select data-ma="${i}" aria-label="Where weapon ${i + 1} fires from">${X.ARCS.map(([k, l]) => `<option value="${k}" ${k === X.arcOf(m) ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="small" data-mx="${i}" aria-label="Remove weapon ${i + 1}" title="Remove">✕</button></div>`).join('')}${x.mounts.length < 8 ? '<button class="small" data-madd>➕ A weapon</button>' : ''}</div>
      ${id !== s.home ? `<button class="small danger" data-shipdel="${id}">Remove this ship</button>` : ''}</details>`; };
    const pir = api.tokens().filter(t => t.kind === 'monster'), figs = figures(), crew = api.tokens().filter(t => t.kind === 'pc' || t.kind === 'npc');
    const who = t => { const f = b && sec.foes?.find(x => x.id === t.id); return `<li><span class="vdot" style="background:${esc(t.color)}"></span><span class="main">${esc(t.label)}${shipOf(t) ? '' : ' <span class="tag gm">overboard</span>'}</span>${f ? `<label class="seahp"><input type="number" data-fhp="${t.id}" value="${f.hp}" aria-label="Hit points of ${esc(t.label)}">/${f.max}</label>` : ''}<select data-fig="${t.id}" aria-label="Model for ${esc(t.label)}"><option value="">No model</option>${(figs.some(m => m.id === t.model_id) || !t.model_id ? figs : [...api.models().filter(m => m.id === t.model_id), ...figs]).map(m => `<option value="${m.id}" ${m.id === t.model_id ? 'selected' : ''}>${esc(m.name.replace(/^.{1,40}? - (?=.)/, ''))}</option>`).join('')}</select><button class="small" data-off="${t.id}" aria-label="Remove ${esc(t.label)}" title="Remove">✕</button></li>`; };
    el.innerHTML = `${live ? '<span class="tag ok">Players see this sea</span>' : '<button class="primary" id="sealive" style="width:100%">🎲 Put it on the table</button>'}
      <h3>Around ${esc(s.ships[s.home].name)}</h3>
      ${others.length > 1 ? `<div class="seg seapick" role="group" aria-label="Ship to move">${others.map(id => `<button class="small ${id === sel ? 'on' : ''}" data-pick="${id}">${s.ships[id].hid ? '🙈 ' : s.ships[id].side === 'beast' ? '🐙 ' : ''}${esc(s.ships[id].name)}</button>`).join('')}</div>` : ''}
      ${sel ? `<p class="note">Pick where <b>${esc(s.ships[sel].name)}</b> ${B ? 'swims' : 'sails'} to. It is ${below ? 'right under your ship' : `${X.spotName(at).toLowerCase()}, ${s.ships[sel].gap ?? '?'} feet off`}.</p>
        <div class="seapad" role="group" aria-label="Place ${esc(s.ships[sel].name)}"><span class="seabow">▲ bow</span>${pad.map(v => v === null ? `<i class="seahull">${HULL('#2b6cb0')}</i>` : `<button data-lay="${v}" class="${v === at && !below ? 'on' : ''}" title="${X.spotName(v)}" aria-label="${X.spotName(v)}">${v === at && !below ? `<i style="transform:rotate(${Math.round(prop(sel).turn - h.turn)}deg)">${HULL('#9b2c2c')}</i>` : ''}</button>`).join('')}</div>
        <label class="seagap"><span>Distance</span><input type="range" id="seagap" min="0" max="400" step="5" value="${s.ships[sel].gap ?? 100}"><output>${s.ships[sel].gap ?? 100} ft</output></label>
        <div class="seg seaturn" role="group" aria-label="Heading"><button class="small" data-turn="same">⇈ Same course</button><button class="small" data-turn="in">↘ Bow at us</button><button class="small" data-turn="cross">⇄ Across</button><button class="small" data-turn="against">⇅ Opposite</button></div>
        ${B ? `<div class="seabeast"><div class="seg" role="group" aria-label="How deep">${X.DEPTHS.map(([n, t], i) => `<button class="small ${i === B.deep ? 'on' : ''}" data-deep="${i}" title="${t}">${n}</button>`).join('')}</div>
          <div class="seg" role="group" aria-label="How it moves">${X.SWIMS.map(([k, n]) => `<button class="small ${k === B.swim ? 'on' : ''}" data-swim="${k}">${n}</button>`).join('')}</div>
          <div class="row"><button class="small ${below ? 'on' : ''}" data-under>⬇️ Right under our ship</button><label><span>Length</span><input type="number" id="sealong" min="2" max="400" step="5" value="${Math.round(prop(sel).size * X.FT)}"><span>feet</span></label></div></div>` : ''}
        ${s.ships[sel].hid ? `<div class="seahid"><b>🙈 The players can't see ${esc(s.ships[sel].name)}</b><label><span>${she} shows ${B ? 'itself' : 'herself'} within</span><input type="number" id="seanear" min="0" max="500" step="5" value="${s.ships[sel].near ?? ''}" placeholder="never"><span>feet</span></label><button class="primary" data-show="${sel}">👁 Show ${her} now</button></div>` : `<button class="small" data-hide="${sel}">🙈 Hide ${esc(s.ships[sel].name)} from the players</button>`}${B ? ` <button class="small danger" data-shipdel="${sel}">Remove ${esc(B.name)}</button>` : ''}` : '<p class="note">Only your ship is in sight.</p>'}
      <div class="row seanew"><select id="seabeast" aria-label="A sea creature"><option value="">🐙 Something in the water…</option>${[['Creatures', wild], ['Other models', tame]].filter(x => x[1].length).map(([n, l]) => `<optgroup label="${n}">${l.map(m => `<option value="${m.id}">${esc(m.name.replace(/^creatures? - /i, ''))}</option>`).join('')}</optgroup>`).join('')}</select></div>
      <div class="row"><select id="seaadd" aria-label="Another ship"><option value="">➕ A ship comes into sight…</option>${shipModels().map(m => `<option value="${m.id}">${esc(short(m.name))}</option>`).join('')}</select><label class="check"><input type="checkbox" id="seaaddhid"> Hidden from the players at first</label></div>
      ${b ? '' : gunsHtml(s)}<h3>Sail ${esc(s.ships[s.home].name)} yourself</h3>${steerHtml(s)}
      ${b ? '<button class="danger" id="seaend" style="width:100%">🏁 End the battle</button>' : `<button class="primary" id="seafight" style="width:100%" ${X.foesOf(s).length ? '' : 'disabled title="No enemy ship is in sight"'}>⚔️ ${s.muster ? 'Gathering initiative…' : 'Battle stations!'}</button>`}
      <h3>Sky and sea</h3><div class="seg seasky" role="group" aria-label="Sky">${X.SKIES.map(([k, n]) => `<button class="small ${k === s.sky ? 'on' : ''}" data-sky="${k}">${n}</button>`).join('')}</div>
      <button class="seaeye ${s.eye?.on ? 'on' : ''}" id="seaeye">${s.eye?.on ? '👁 Close the eye' : '👁 The great eye opens below'}</button>
      <label class="check"><input type="checkbox" id="seawx" ${s.wx === 'severe' ? 'checked' : ''}> 🌊 Rough water: big waves, and steering is harder (DC 15)</label><label class="check"><input type="checkbox" id="seasnd" ${soundOn ? 'checked' : ''}> Battle sounds from my browser</label>
      <h3>Crew</h3><ul class="list vtt-list seacrew">${crew.map(who).join('') || '<li class="muted">Nobody on deck yet.</li>'}</ul><div class="row"><button class="small" id="seaparty">👥 Party on deck</button><button class="small" id="seasailor">➕ A sailor I play</button></div>
      <h3>Pirates</h3><ul class="list vtt-list seacrew">${pir.map(who).join('') || '<li class="muted">None.</li>'}</ul>${sel && !B ? `<div class="row seapir">${PIRATES.map(([k, l]) => `<button class="small" data-pir="${k}">➕ ${l}</button>`).join('')}</div>` : ''}
      <h3>The ships' numbers</h3>${ids.filter(id => s.ships[id].side !== 'beast').map(nums).join('')}
      <p class="note">You can also drag a ship across the water, or right-click the water to send one there. Whoever is on deck comes along. Players drag their own sailor around the deck.</p>
      <button class="danger" id="seareset" style="width:100%">↺ Reset the sea</button>`;
    const refresh = async parts => { await api.reload(parts); api.panel(); };
    if (!live) act($('#sealive', el), async () => { await api.show(row.board_id, true); api.panel(); });
    $$('[data-pick]', el).forEach(x => x.onclick = () => { sel = x.dataset.pick; api.panel(); });
    $$('[data-lay]', el).forEach(x => act(x, async () => { await lay(sel, +x.dataset.lay, st().ships[sel].gap ?? 140); api.panel(); }));
    $$('[data-hide]', el).forEach(x => act(x, () => hide(x.dataset.hide))); $$('[data-show]', el).forEach(x => act(x, () => show(x.dataset.show)));
    const nr = $('#seanear', el); if (nr) nr.onchange = () => change(a => { const x = a.ships[sel]; if (!x?.hid) return false; x.near = nr.value === '' ? null : Math.max(0, Math.min(500, Math.round(+nr.value || 0))); }).catch(fail);
    const g = $('#seagap', el); if (g) { g.oninput = () => { g.nextElementSibling.textContent = g.value + ' ft'; }; g.onchange = async () => { try { await lay(sel, X.bearingOf(h, prop(sel), G()), +g.value); api.panel(); } catch (x) { fail(x); } }; }
    $$('[data-turn]', el).forEach(x => act(x, async () => {
      const p = prop(sel), k = x.dataset.turn, brg = X.bearingOf(h, p, G()), t = k === 'same' ? h.turn : k === 'cross' ? h.turn + 90 : k === 'against' ? h.turn + 180 : h.turn + brg + 180, gap = st().ships[sel].gap;
      await lay(sel, brg, gap, ((Math.round(t) % 360) + 360) % 360); api.panel(); }));
    $('#seaadd', el).onchange = async e => { const m = api.models().find(x => x.id === e.target.value); if (!m) return; e.target.disabled = true; try { const hid = $('#seaaddhid', el).checked; await addShip(m, hid); toast(hid ? `${esc(short(m.name))} is out there. Only you can see her.` : `${esc(short(m.name))} comes into sight.`); } catch (x) { fail(x); api.panel(); } };
    $('#seabeast', el).onchange = async e => { const m = api.models().find(x => x.id === e.target.value); if (!m) return; e.target.disabled = true; try { const hid = $('#seaaddhid', el).checked; await addBeast(m, hid); toast(hid ? 'It is out there. Only you can see it.' : 'It is in the water.'); } catch (x) { fail(x); api.panel(); } };
    $$('[data-deep]', el).forEach(x => act(x, async () => { await beast(sel, y => { y.deep = +x.dataset.deep; }); api.panel(); })); $$('[data-swim]', el).forEach(x => act(x, async () => { await beast(sel, y => { y.swim = x.dataset.swim; y.since = Date.now(); }); api.panel(); }));
    $$('[data-under]', el).forEach(x => act(x, async () => { await under(sel); api.panel(); })); const lg = $('#sealong', el); if (lg) lg.onchange = () => beastSize(sel, +lg.value).then(api.panel).catch(fail);
    act($('#seaeye', el), async () => { await change(a => X.theEye(a, !a.eye?.on)); api.panel(); });
    act($('#seareset', el), async () => { if (await confirmBox('Reset the sea? Your ship goes back to the middle with a whole hull, on a fair day. Every other ship, creature and pirate is removed, and a battle ends. The party stays on deck and keeps its hit points.', 'Reset', true)) { await reset(); toast('Your ship is alone on a calm sea.'); } });
    if (b) act($('#seaend', el), async () => { if (await confirmBox('End the ship battle? The ships stay where they are.', 'End it')) await endBattle('The guns fall silent.'); }); else act($('#seafight', el), muster);
    $$('[data-sky]', el).forEach(x => act(x, async () => { await change(a => { a.sky = x.dataset.sky; a.wx = x.dataset.sky === 'storm' ? 'severe' : a.sky !== 'storm' && s.sky === 'storm' ? 'fair' : a.wx; }); api.panel(); }));
    wireHelm(el, api.panel);
    $('#seawx', el).onchange = e => change(a => { a.wx = e.target.checked ? 'severe' : 'fair'; }).catch(fail);
    $('#seasnd', el).onchange = e => { soundOn = e.target.checked; localStorage.setItem('7ds-sea-sound', soundOn ? '1' : '0'); };
    act($('#seaparty', el), async () => { const rows = await partyRows(row.board_id, freePlaces(s.home, h, s.ships[s.home])); if (!rows.length) { toast(api.party().length ? 'The whole party is already here.' : 'No players have joined this campaign yet.'); return; } await addTokens(rows); await refresh(['tokens']); await enlist(); });
    act($('#seasailor', el), async () => { const f = freePlaces(s.home, h, s.ships[s.home]), n = crew.filter(t => /^Sailor \d/.test(t.label)).length; const [r] = standIns(row.board_id, [f[0] || X.deckSpot(h, s.ships[s.home], 0, 0, G())], 1); await addTokens([{ ...r, label: 'Sailor ' + (n + 1) }]); await refresh(['tokens']); await enlist(); });
    $$('[data-pir]', el).forEach(x => act(x, async () => { const p = prop(sel), f = freePlaces(sel, p, s.ships[sel]); await addTokens(pirateRows(row.board_id, f.length ? f : [X.deckSpot(p, s.ships[sel], 0, 0, G())], { [x.dataset.pir]: 1 }).map(r => ({ ...r, hidden: !!s.ships[sel].hid }))); await refresh(['tokens']); await enlist(); }));
    $$('[data-fig]', el).forEach(x => x.onchange = async () => { const t = token(x.dataset.fig); try { t.model_id = x.value || null; await api.savePiece('tokens', t.id, { model_id: t.model_id }); api.draw(true); } catch (e) { fail(e); } });
    $$('[data-off]', el).forEach(x => act(x, async () => { await q(sb.from('vtt_tokens').delete().eq('id', x.dataset.off)); api.sync('tokens'); await refresh(['tokens']); }));
    $$('[data-fhp]', el).forEach(x => x.onchange = () => change((a, c) => { const f = c.foes.find(y => y.id === x.dataset.fhp), p = a.battle?.foes.find(y => y.id === x.dataset.fhp); if (!f) return false; f.hp = Math.max(0, Math.min(f.max, +x.value || 0)); if (p) { p.down = f.hp <= 0; p.hurt = f.hp < f.max / 2; } }).catch(fail));
    $$('[data-num]', el).forEach(d => $$('[data-n]', d).forEach(i => i.onchange = () => change((a, c) => {
      const id = d.dataset.num, x = a.ships[id], n = X.hullOf(a, c, id) || (c.ships[id] = X.newHull(x.kind)), k = i.dataset.n, v = Math.max(k === 'hand' || k === 'q' ? -5 : 0, Math.min(9999, Math.round(+i.value || 0)));
      if (k === 'name') x.name = i.value.trim().slice(0, 40) || x.name;
      else if (['speed', 'hand', 'hands'].includes(k)) x[k] = v; else n[k] = v;
      n.hull = Math.min(n.hull, n.max); x.cond = X.condOf(n); if (x.cond !== 'disabled') { x.flood = null; x.stable = false; }
    }).catch(fail)));
    $$('[data-num]', el).forEach(d => {
      d.ontoggle = () => { if (d.open) openNum = d.dataset.num; else if (openNum === d.dataset.num) openNum = null; };
      const arm = fn => change(a => { const x = a.ships[d.dataset.num]; fn(x.mounts); if (a.shot && a.shot.step !== 'done') delete a.shot; x.mounts.forEach((m, i) => { m.id = 'm' + (i + 1); }); }).then(api.panel).catch(fail);
      $$('[data-mk]', d).forEach(e => e.onchange = () => arm(l => { l[+e.dataset.mk] = { k: e.value, used: false }; })); $$('[data-ma]', d).forEach(e => e.onchange = () => arm(l => { l[+e.dataset.ma].arc = e.value; }));
      $$('[data-mx]', d).forEach(e => act(e, () => arm(l => { l.splice(+e.dataset.mx, 1); }))); $$('[data-madd]', d).forEach(e => act(e, () => arm(l => { l.push({ k: 'cannon', used: false }); })));
    });
    $$('[data-shipdel]', el).forEach(x => act(x, async () => {
      const id = x.dataset.shipdel; if (!await confirmBox(`Remove ${esc(s.ships[id].name)} and whoever is aboard?`, 'Remove', true)) return;
      const gone = aboard(id).filter(t => t.kind !== 'pc'); await change((a, c) => { delete a.ships[id]; delete c.ships[id]; if (a.battle) a.battle.order = a.battle.order.filter(o => o.k !== id); if (a.shot && [a.shot.a, a.shot.b].includes(id)) delete a.shot; });
      if (gone.length) await q(sb.from('vtt_tokens').delete().in('id', gone.map(t => t.id))); await q(sb.from('vtt_props').delete().eq('id', id)); api.sync('tokens', 'props'); await refresh(['tokens', 'props']);
    }));
  }
  // The right-click menu on open water and on a ship.
  function menu(at, propId) {
    const s = st(); if (!s || !api.gm) return [];
    const h = prop(s.home), ids = Object.keys(s.ships).filter(id => prop(id) && s.ships[id].cond !== 'sunk');
    if (propId) {
      if (!s.ships[propId] || propId === s.home || !h) return [];
      return [s.ships[propId].hid ? { label: `👁 Show ${s.ships[propId].side === 'beast' ? 'it' : 'her'} to the players`, run: () => show(propId) } : { label: s.ships[propId].side === 'beast' ? '🙈 Hide it' : '🙈 Hide her and her crew', run: () => hide(propId) },
        ...(s.ships[propId].side === 'beast' ? [...X.DEPTHS.map(([n], i) => ({ label: n, run: () => beast(propId, y => { y.deep = i; }).then(api.panel) })), ...X.SWIMS.map(([k, n]) => ({ label: n, run: () => beast(propId, y => { y.swim = k; y.since = Date.now(); }).then(api.panel) }))] : []), ...X.SPOTS.map(([b, n]) => ({ label: `⛵ ${n}`, run: () => { sel = propId; return lay(propId, b, s.ships[propId].gap ?? 100).then(api.panel); } }))];
    }
    return ids.map(id => ({ label: s.ships[id].side === 'beast' ? `🐙 ${s.ships[id].name} swims here` : `⛵ Sail ${s.ships[id].name} here`, run: async () => { const by = await centre(), on = v => Math.max(0.08, Math.min(0.92, v)); await moveShip(id, { x: on(at.x + by.x), y: on(at.y + by.y), turn: prop(id).turn }); await measure(); api.panel(); } }));
  }

  // ---------------------------------------------------------------- starting and ending a battle
  const crewKind = t => { const m = api.models().find(x => x.id === t.model_id)?.name || ''; return Object.keys(X.CREW).find(k => X.CREW[k].re.test(t.label)) || Object.keys(X.CREW).find(k => X.CREW[k].re.test(m)) || 'deckhand'; };
  const sailorOf = t => { const sheet = t.member_user && sheets.get(t.member_user), p = X.person(sheet || null, null); return { n: t.label, uid: t.member_user || null, ac: p.ac, hp: p.hp, max: p.max }; };
  const foeOf = (t, s) => { const c = X.CREW[crewKind(t)]; return { id: t.id, n: t.label, ac: c.ac, hp: c.hp, max: c.hp, hit: c.hit, dmg: c.dmg, far: c.far || 0, near: c.near || 0, from: shipOf(t) || X.nearest(s), counted: false }; };
  const crewTokens = () => api.tokens().filter(t => (t.kind === 'pc' || t.kind === 'npc') && !t.hidden), pirateTokens = () => api.tokens().filter(t => t.kind === 'monster' && !t.hidden);
  async function muster() {
    await refreshSheets(); if (!crewTokens().length) { toast('Put somebody on deck first: 👥 Party on deck, or a sailor you play.', { err: true }); return; }
    await change((s, c) => {
      gapsIn(s); delete s.shot; s.muster = true; s.battle = null; c.foes = pirateTokens().map(t => foeOf(t, s)); c.wavered = false; c.calls = {}; c.judge = null; s.crew = Object.fromEntries(crewTokens().map(t => [t.id, sailorOf(t)]));
      X.log(s, 'All hands on deck! Everyone, roll for initiative.', 'big'); return { done: 'all' };
    });
    api.panel();
  }
  const d = n => 1 + Math.floor(Math.random() * n);
  async function begin(typed) {
    await change((s, c) => {
      const e = [], ord = row.orders;
      for (const [id, x] of Object.entries(s.ships)) if (x.cond !== 'sunk' && !x.gone && !x.hid && x.side !== 'beast') e.push({ k: id, n: x.name, t: 'ship', i: d(20) + x.hand });
      for (const [k, x] of Object.entries(s.crew || {})) { const r = ord[k]?.rolls?.[0]; e.push({ k, n: x.n, t: 'pc', i: Number.isFinite(typed[k]) ? typed[k] : r ? r.total : d(20) + X.person(x.uid ? sheets.get(x.uid) : null).init }); }
      if (c.foes.length) e.push({ k: 'foes', n: 'The pirates', t: 'foes', i: d(20) + Math.max(...c.foes.map(f => X.CREW[crewKind(token(f.id) || { label: f.n })].init)) });
      s.battle = { sailors: s.crew || {}, foes: c.foes.map(f => ({ id: f.id, n: f.n, down: false, hurt: false })) }; delete s.crew; delete s.muster; X.startBattle(s, c, e); return { done: 'all' };
    });
    api.makeRoom(); api.t3()?.sea()?.whole();
  }
  // Somebody who came aboard in the middle of a battle joins it.
  async function enlist() {
    if (!st()?.battle) return;
    await change((s, c) => {
      const b = s.battle; let n = 0;
      for (const t of crewTokens()) if (!b.sailors[t.id]) { b.sailors[t.id] = sailorOf(t); b.order.push({ k: t.id, n: t.label, t: 'pc', i: 0 }); n++; }
      for (const t of pirateTokens()) if (!c.foes.some(f => f.id === t.id)) { c.foes.push(foeOf(t, s)); b.foes.push({ id: t.id, n: t.label, down: false, hurt: false }); if (!b.order.some(o => o.t === 'foes')) b.order.push({ k: 'foes', n: 'The pirates', t: 'foes', i: 0 }); n++; }
      if (!n) return false;
    });
  }
  async function endBattle(line, more) { await change((s, c) => { more?.(s, c); if (line) X.log(s, line, 'big'); s.battle = null; delete s.muster; delete s.shot; for (const x of Object.values(s.ships)) { x.brace = x.aimed = false; } c.judge = null; c.calls = {}; return { done: 'all' }; }); pick = null; api.panel(); }

  // ---------------------------------------------------------------- playing it out
  const sheetFor = uid => api.gm ? sheets.get(uid) : uid === S.user.id ? mine : null;
  function ctxOf(key, s = st(), c = sec) {
    const b = s.battle, sl = b?.sailors[key]; if (!sl) return null; const me = X.person(sl.uid ? sheetFor(sl.uid) : null, sl); if (!sl.uid || !sheetFor(sl.uid)) Object.assign(me, { hp: sl.hp, max: sl.max });
    return { st: s, sec: c, me, key, ship: shipOf(token(key)) || s.home, foes: b.foes.map(f => ({ ...f, ship: shipOf(token(f.id)) })) };
  }
  async function dice(expr, label, { mode = 'normal', as = '', vis = 'public' } = {}) {
    const seen = vis === 'public' || api.gm, go = () => q(sb.rpc('roll_dice', { p_campaign: S.camp.id, p_expression: expr, p_label: label, p_visibility: vis, p_whisper_to: [], p_as_name: as, p_mode: mode }));
    const r = await (seen ? ask(go) : go()); if (seen) await tumble(r, { mine: true }); // what happens next waits for the dice
    return r;
  }
  const natOf = r => { for (const t of r.detail?.terms || []) if (t.sides === 20) return t.kept?.[0]; return null; };
  const order = async (key, o) => { const id = row.board_id, r = await q(sb.rpc('sea_order', { p_board: id, p_key: key, ...o })); if (row?.board_id !== id) return; const orders = { ...row.orders }; if (r) orders[key] = r; else delete orders[key]; row = { ...row, orders }; draw(); tick(); };
  const choose = (key, o) => { pick = null; return order(key, { p_order: o }); };
  async function rollIt(key, need) {
    const sl = st().battle?.sailors[key] || st().crew?.[key], r = await dice(need.expr, need.label, { mode: need.mode || 'normal', as: api.gm ? sl?.n || '' : '' });
    await order(key, { p_roll: r.id });
  }
  // The DM's browser looks for something it can settle: a choice that needs no (more) dice.
  let tock = 0;
  function tick() {
    if (!api.gm || busy || closed) return; const s = st(), b = s?.battle, cur = s && X.current(s), g = row?.orders?.ship;
    if (s?.shot?.step === 'ask' && g?.do === 'shot' && g.shot === s.shot.n && g.rolls.length) { // a player rolled to hit
      clearTimeout(tock); busy = true; const r = g.rolls[0], by = api.tokens().find(t => t.member_user === g.by)?.label || 'The gunner', n = s.shot.n;
      tock = setTimeout(() => { busy = false; run(() => loose(n, { nat: r.nat, total: r.total, mode: r.mode }, by, { ship: g.id })); }, 1500); return;
    }
    if (!b || !cur) return;
    const key = cur.t === 'pc' ? cur.k : cur.t === 'ship' && cur.k === s.home ? 'ship' : null, o = key && row.orders[key]; if (!o) return;
    if (key === 'ship') { if (o.do === 'sail') run(() => runShip(s.home, o.play, o.id)); return; }
    const c = ctxOf(key); if (!c || sec.judge?.id === o.id) return;
    if (X.rollFor(c, o) || (o.do === 'own' && !o.rolls.length)) return;
    clearTimeout(tock); const last = o.rolls.at(-1), rest = last && last.id ? 1500 : 0; busy = true; // the dice finish tumbling first
    tock = setTimeout(() => { busy = false; run(() => settle(key, o)); }, rest);
  }
  async function run(fn) { if (busy) return; busy = true; try { await fn(); } catch (x) { fail(x); } finally { busy = false; draw(); } setTimeout(tick, 50); }
  async function settle(key, o) {
    if (o.do === 'done') { await change((s, c) => { if (X.current(s)?.k !== key) return false; X.nextTurn(s, c); return { done: 'all' }; }); api.t3()?.update('pieces'); return; }
    const trial = X.play(ctxOf(key, X.clone(row.state), X.clone(sec)), o), done = trial.done || trial.judge ? { [key]: o.id } : {};
    const out = await change((s, c) => { if (row.orders[key]?.id !== o.id) return false; const r = X.play(ctxOf(key, s, c), o); if (r.judge) c.judge = { id: o.id, ...r.judge }; return r; }, { done });
    if (!out) return;
    for (const m of out.moves || []) await toGap(m.ship, m.gap);
    if (out.cross) await crossOver(key);
    const sl = st().battle?.sailors[key]; if (o.do === 'death' && sl) await deathSave(sl, o.rolls.at(-1));
  }
  // Three good saves and the sailor is stable; three bad ones and they are gone. The sheet keeps count.
  async function deathSave(sl, r) {
    const nat = r.typed ?? r.nat, d = sl.uid && sheets.get(sl.uid)?.death; if (nat === 20) { await setHp(sl, 1); return; }
    if (!d) return; const good = (r.typed ?? r.total) >= 10, n = { s: Math.min(3, (+d.s || 0) + (good ? 1 : 0)), f: Math.min(3, (+d.f || 0) + (good ? 0 : nat === 1 ? 2 : 1)) };
    const { adjust } = await import('./party.js'); await adjust(sl.uid, { death: n }, '', true); await refreshSheets();
    if (n.s >= 3 || n.f >= 3) await change(s => { X.log(s, n.f >= 3 ? `The sea takes ${sl.n}.` : `${sl.n} is stable.`, n.f >= 3 ? 'big' : 'good'); });
  }
  // A sailor (or a pirate) swings over to the other ship.
  async function crossOver(key, to) {
    const s = st(), t = token(key), at = shipOf(t); if (!t) return; to = to || (at === s.home ? X.nearest(s) : s.home); const p = prop(to), x = s.ships[to]; if (!p) return;
    const f = freePlaces(to, p, x), c = f[Math.floor(Math.random() * Math.min(4, f.length))] || X.deckSpot(p, x, 0, 0, G());
    Object.assign(t, c); sent(t.id, c); api.draw(true); api.send('sea', { tokens: [{ id: t.id, ...c }] }); await inLine(() => api.savePiece('tokens', t.id, c));
  }
  async function setHp(sl, hp) {
    const key = Object.keys(st().battle?.sailors || {}).find(k => st().battle.sailors[k].n === sl.n && st().battle.sailors[k].uid === sl.uid); hp = Math.max(0, Math.min(sl.max, hp));
    if (sl.uid && sheets.has(sl.uid)) { const { adjust } = await import('./party.js'); await adjust(sl.uid, { hp, ...(hp > 0 ? { death: { s: 0, f: 0 } } : {}) }, '', true); await refreshSheets(); }
    await change(s => { const x = s.battle?.sailors[key]; if (!x) return false; x.hp = hp; });
  }
  async function hurt(key, n) {
    const sl = st().battle?.sailors[key]; if (!sl || !n) return; const sheet = sl.uid && sheets.get(sl.uid), temp = +sheet?.temp || 0, soak = Math.min(temp, n), now = ctxOf(key).me.hp, hp = Math.max(0, now - (n - soak));
    if (soak) { const { adjust } = await import('./party.js'); await adjust(sl.uid, { temp: temp - soak }, '', true); }
    await setHp(sl, hp);
    if (now > 0 && hp <= 0) await change(s => { X.log(s, `${sl.n} is down!`, 'big', [{ f: 'fall', k: key }]); });
  }
  // A ship's own turn: her course, and one job for the hands on deck, who roll by themselves.
  async function runShip(id, play, orderId) {
    const s = st(); if (!play || X.current(s)?.k !== id || s.battle.acted) { if (orderId) await change(() => {}, { done: { ship: orderId } }); return; }
    const c = X.crewRoll(s, sec, id, play); let r = null;
    if (c) { const x = await dice(c.expr, c.label, { mode: c.mode, as: s.ships[id].name }); r = { total: x.total, nat: natOf(x) }; await beat(1300); }
    const out = await change((a, b) => X.sail(a, b, id, play, r), { done: orderId ? { ship: orderId } : {} });
    for (const m of out?.moves || []) await toGap(m.ship, m.gap);
    if (out?.fire) await shoot(id, X.otherSide(st(), id), out.fire);
  }
  // The pirates' turn, one after another, the way the DM set it (or as suggested).
  async function runPirates(plan) {
    for (const a of plan) {
      if (!a.t || a.do === 'wait' || !st()?.battle) continue; const f = sec.foes.find(x => x.id === a.foe), sl = st().battle.sailors[a.t]; if (!f || f.hp <= 0 || !sl) continue;
      if (a.do === 'cross') { const to = shipOf(token(a.t)) || st().home; await change(s => { X.log(s, `${f.n} swings across onto the deck!`, 'bad', [{ f: 'cross', k: f.id }]); }); await crossOver(f.id, to); await wait(700); }
      const r = await dice('1d20' + sg(f.hit), `${f.n} attacks ${sl.n}`, { mode: a.down ? 'disadvantage' : 'normal', as: f.n }), ac = ctxOf(a.t).me.ac, nat = natOf(r), hit = nat === 20 || (nat !== 1 && r.total >= ac); await beat(1100);
      let n = 0; if (hit) { const y = await dice(nat === 20 ? f.dmg.replace(/(\d+)d/g, (_, c) => c * 2 + 'd') : f.dmg, `${f.n} damage`, { as: f.n }); n = Math.max(1, y.total); await beat(900); }
      await change(s => { X.strike(s, f, sl.n, a.t, hit, n, a.do === 'shoot'); }); if (hit) await hurt(a.t, n);
    }
    await change(s => { if (!s.battle) return false; s.battle.acted = true; });
  }
  const next = () => run(async () => { await change((s, c) => { if (!s.battle) return false; c.judge = null; X.nextTurn(s, c); return { done: 'all' }; }); });

  // Has something happened that might end it? The DM decides.
  function ending(s) {
    const b = s.battle; if (!b) return null; const home = s.ships[s.home], foes = Object.entries(s.ships).filter(([, x]) => x.side === 'foe' && !x.hid), up = b.foes.filter(f => !f.down), left = X.foesOf(s);
    if (home.cond === 'sunk') return { t: `${home.name} is lost`, s: 'The sea closes over her. The crew is in the water.', a: [['End the battle', () => endBattle(`${home.name} is gone. Hold on to anything that floats.`)]] };
    if (foes.length && !left.length) return { t: 'The pirate ship is gone', s: 'Nothing left but splinters and foam.', a: [['🏆 Victory!', () => endBattle('Victory! A ragged cheer goes up from the deck.')]] };
    if (b.foes.length && !up.length) return { t: 'No pirate left standing', s: 'Their ship drifts without a hand at the wheel.', a: [['🏆 Take the ship', () => endBattle('The last pirate falls. The ship is yours!')], ['Fight on', () => change((x, c) => { c.quiet = 'down'; })]], q: 'down' };
    const f = X.nearest(s); if (f && s.ships[f].gap >= 300) return { t: 'Far apart', s: `${s.ships[f].gap} feet of open water. Does somebody slip away?`, a: [['💨 They lose each other', () => endBattle('The sail shrinks to a speck, and then the horizon is empty.', x => { x.ships[f].gone = true; })], ['The chase goes on', () => change((x, c) => { c.quiet = 'far'; })]], q: 'far' };
    if (X.wavering(s, sec)) return { t: 'The pirates are losing heart', s: 'Their ship is failing or too many are down. What do they do?', a: [['🏳️ They surrender', () => endBattle('Steel clatters to the deck. The pirates raise their empty hands!')], ['💨 They run for it', () => change((x, c) => { c.wavered = true; X.log(x, `"Cut us loose!" ${x.ships[f]?.name || 'The pirate ship'} turns to run.`, 'big'); })], ['⚔️ They fight on', () => change((x, c) => { c.wavered = true; X.log(x, 'Their captain roars, and the pirates hold their ground.', 'bad'); })]] };
    return null;
  }

  // ---------------------------------------------------------------- the battle card
  const need = n => `${n.expr.replace(/^1d20/, 'd20 ').trim()}${n.mode === 'advantage' ? ' · advantage' : n.mode === 'disadvantage' ? ' · disadvantage' : ''}`;
  const bar = (n, m) => `<i class="sd-bar"><i style="width:${Math.max(0, Math.min(100, 100 * n / (m || 1)))}%"></i></i>`;
  const COND = { sound: 'sound', weathered: 'scratched', battered: 'battered', crippled: 'crippled', disabled: 'sinking', sunk: 'sunk' };
  let drawn = '';
  function draw() {
    if (closed) return; const s = st(), was = box.hidden;
    box.hidden = !s || (!s.battle && !s.muster && !told.length && !shotUp(s)); api.m.querySelector('.vtt')?.classList.toggle('atsea', !!(s?.battle || s?.muster));
    if (box.hidden) { drawn = ''; box.innerHTML = ''; return; }
    if (box.contains(document.activeElement) && document.activeElement.matches('input,textarea,select') && !busy && document.activeElement.value !== document.activeElement.defaultValue && document.activeElement.matches('input,textarea')) { clearTimeout(draw.t); draw.t = setTimeout(draw, 400); return; }
    const b = s.battle, cur = b && X.current(s), html = body(s, b, cur); if (html === drawn && !was) return; drawn = html;
    box.innerHTML = html; box.classList.toggle('folded', folded); box.classList.toggle('quiet', !b && !s.muster && !shotUp(s)); wire(s, b, cur); const c = $('.sd-c.cur', box); if (c) c.parentNode.scrollLeft = c.offsetLeft - c.parentNode.offsetLeft - 12;
  }
  const story = () => `<div class="sd-story">${told.slice(-3).map((l, i, a) => `<p class="${l.k} ${i === a.length - 1 ? 'new' : ''}">${esc(l.t)}${l.r != null ? ` <small>${l.r}${l.d ? ` · ${l.d} damage` : ''}</small>` : ''}</p>`).join('')}</div>`;
  function body(s, b, cur) {
    const head = (t, mid = '<span class="spacer"></span>') => `<div class="sd-head"><b>${t}</b>${mid}<button class="small" data-fold aria-expanded="${!folded}">${folded ? '▴ Open' : '▾ Fold'}</button></div>`;
    if (s.muster) return head('⚔️ Battle stations') + story() + musterHtml(s);
    if (!b) return (shotUp(s) ? shotHtml(s) : '') + story();
    const home = s.ships[s.home], n = home.num, foes = X.foesOf(s).map(id => s.ships[id]);
    const chips = b.order.map((o, i) => { const sl = b.sailors[o.k], c = o.t === 'pc' && sl ? ctxOf(o.k) : null; return `<span class="sd-c ${o.t} ${i === b.turn ? 'cur' : ''} ${c && c.me.hp <= 0 ? 'down' : ''}">${ICON[o.t]} ${esc(o.n)}${c && (api.gm || sl.uid === S.user.id || !sl.uid) ? ` <small>${c.me.hp}/${c.me.max}</small>` : ''}</span>`; }).join('');
    const look = `<div class="sd-ships"><span><b>⛵ ${esc(home.name)}</b> ${bar(n.hull, n.max)} ${n.hull}/${n.max}${home.brace ? ' 🛡' : ''}${home.aimed ? ' 📐' : ''}${home.grap ? ' 🪝' : ''}</span>${foes.map(f => { const h = api.gm && sec.ships[Object.keys(s.ships).find(k => s.ships[k] === f)]; return `<span class="foe"><b>🏴‍☠️ ${esc(f.name)}</b> ${COND[f.cond]}${h ? ` (${h.hull}/${h.max})` : ''} · <b class="sd-gap">${f.gap} ft</b> ${X.rangeWord(f.gap ?? 999)}</span>`; }).join('')}${api.gm ? Object.entries(s.ships).filter(([, x]) => x.hid).map(([id, x]) => `<span class="hid">🙈 ${esc(x.name)}, hidden, ${x.gap} ft off <button class="small" data-show="${id}">👁 Show</button></span>`).join('') : ''}</div>`;
    const going = s.shot && s.shot.step !== 'done', helmB = api.gm && !going ? `<button class="small ${steering ? 'on' : ''}" data-helm aria-expanded="${steering}">🧭 Sail ${esc(home.name)}</button>` : '';
    return head(`Round ${b.round}`, `<div class="sd-order">${chips}</div>${helmB}`) + look + (going ? shotHtml(s) + story() : `${api.gm ? `<div class="sd-dm">${gunsHtml(s)}${steering ? steerHtml(s) : ''}</div>` : ''}${shotUp(s) ? shotHtml(s) : ''}${story()}<div class="sd-turn">${turnHtml(s, b, cur)}</div>`);
  }
  function musterHtml(s) {
    if (api.gm) return `<div class="sd-turn"><div class="sd-muster">${Object.entries(s.crew || {}).map(([k, x]) => { const r = row.orders[k]?.rolls?.[0], init = X.person(x.uid ? sheets.get(x.uid) : null).init; return `<label><span>${esc(x.n)}</span><input type="number" data-init="${k}" value="${r ? r.total : ''}" placeholder="${x.uid ? 'waiting…' : 'd20 ' + sg(init)}"></label>`; }).join('')}</div>
      <p class="note">Players roll on their own screens. Type a number for anyone who rolled real dice; whoever is left blank is rolled for.</p><div class="row end"><button data-calloff>Call it off</button><button class="primary" data-begin>⚔️ Begin</button></div></div>`;
    const t = myTok(), o = t && row.orders[t.id]; if (!t || !s.crew?.[t.id]) return '<p class="note">The crew takes its places…</p>';
    if (o?.rolls?.length) return `<div class="sd-turn"><p>You rolled <b>${o.rolls[0].total}</b>. Waiting for the others…</p></div>`;
    const i = X.person(mine).init; return `<div class="sd-turn"><button class="primary sd-roll" data-minit="${i}">🎲 Roll initiative <small>d20 ${sg(i)}</small></button></div>`;
  }
  function turnHtml(s, b, cur) {
    if (!cur) return ''; const gmEnd = api.gm && ending(s);
    const endBox = gmEnd && sec.quiet !== gmEnd.q || (gmEnd && !gmEnd.q) ? `<div class="sd-end"><b>${esc(gmEnd.t)}</b> ${esc(gmEnd.s)}<div class="row">${gmEnd.a.map(([l], i) => `<button class="small ${i ? '' : 'primary'}" data-end="${i}">${l}</button>`).join('')}</div></div>` : '';
    const nextB = `<button class="${b.acted ? 'primary' : ''}" data-next>Next turn ▶</button>`;
    if (api.gm && sec.judge) return judgeHtml(s, b);
    if (cur.t === 'foes') {
      if (!api.gm) return '<h3>The pirates are on the move…</h3>';
      if (b.acted) return endBox + `<div class="row"><b>The pirates have acted.</b><span class="spacer"></span>${nextB}</div>`;
      const plan = X.pirates(s, sec, sec.foes.filter(f => !token(f.id)?.hidden).map(f => ({ id: f.id, ship: shipOf(token(f.id)) })), Object.keys(b.sailors).filter(token).map(k => ({ key: k, ship: shipOf(token(k)), hp: ctxOf(k).me.hp, n: b.sailors[k].n })));
      return endBox + `<h3>The pirates' turn</h3><div class="sd-plan">${plan.map(a => `<div data-foe="${a.foe}" data-down="${a.down ? 1 : ''}"><b>${esc(a.n)}</b><select data-do aria-label="What ${esc(a.n)} does">${[['wait', 'waits'], ['melee', 'strikes'], ['shoot', 'shoots at'], ['cross', 'swings over and strikes']].map(([k, l]) => `<option value="${k}" ${k === a.do ? 'selected' : ''}>${l}</option>`).join('')}</select><select data-to aria-label="Target of ${esc(a.n)}"><option value="">nobody</option>${Object.entries(b.sailors).map(([k, x]) => `<option value="${k}" ${k === a.t ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select></div>`).join('') || '<p class="note">No pirate is left to act.</p>'}</div><div class="row end">${nextB}<button class="primary" data-pirates ${busy ? 'disabled' : ''}>${busy ? 'Rolling…' : '🎲 Play their turn'}</button></div>`;
    }
    if (cur.t === 'ship') {
      const own = cur.k === s.home, x = s.ships[cur.k];
      if (!own && !api.gm) return `<h3>${esc(x.name)} is on the move…</h3>`;
      if (row.orders.ship?.do === 'sail' || busy) return `<h3>${esc(x.name)} answers the helm…</h3>`;
      if (b.acted) return endBox + `<div class="row"><b>${esc(x.name)} has moved.</b><span class="spacer"></span>${api.gm ? nextB : '<span class="note">The DM calls the next turn.</span>'}</div>`;
      const pl = X.shipPlays(s, sec, cur.k); if (!pl.length && !api.gm) return '<h3>Open water ahead…</h3>';
      return endBox + `<h3>${own ? `Where does ${esc(x.name)} go? <small>${api.gm ? 'The players choose together, or you do' : 'Decide together: anyone can press'}</small>` : `${esc(x.name)}'s turn`}</h3><div class="sd-cards">${pl.map((p, i) => `<button data-play="${i}" class="${i ? '' : 'first'}"><span>${p.icon}</span><b>${esc(p.t)}</b><small>${esc(p.s)}</small></button>`).join('')}</div>${api.gm ? `<div class="row end">${nextB}</div>` : ''}`;
    }
    const key = cur.k, sl = b.sailors[key], c = ctxOf(key), o = row.orders[key], me = sl?.uid === S.user.id; if (!c || !token(key)) return `<div class="row"><b>${esc(cur.n)} is not on the board.</b><span class="spacer"></span>${api.gm ? nextB : ''}</div>`;
    const title = me ? 'Your turn. What do you do?' : `${esc(sl.n)}'s turn`;
    if (!me && !api.gm) return `<h3>${title}</h3><p class="note">${b.acted ? 'Done. On to the next.' : o ? doing(o, c) : 'Deciding…'}</p>`;
    if (b.acted && !o) return endBox + `<div class="row"><b>${me ? 'Your turn is done.' : `${esc(sl.n)} has acted.`}</b><span class="spacer"></span>${api.gm ? nextB : '<button class="primary" data-done>End my turn ▶</button>'}</div>`;
    if (o) {
      const n = X.rollFor(c, o);
      if (o.do === 'own' && !o.rolls.length && !n) return api.gm ? callHtml(sl, o) : `<h3>“${esc(o.text)}”</h3><p class="note">The DM is deciding what you roll…</p><button class="small" data-undo>Change my mind</button>`;
      if (!n) return `<h3>${doing(o, c)}</h3><p class="note">The dice are down…</p>`;
      return `<h3>${doing(o, c)}</h3><div class="row sd-dice"><button class="primary sd-roll" data-roll ${busy ? 'disabled' : ''}>🎲 ${me ? 'Roll' : `Roll for ${esc(sl.n)}`} <small>${esc(n.label)}: ${esc(need(n))}</small></button>
        ${api.gm ? `<form class="sd-typed" data-typed><input type="number" min="1" max="${n.d20 ? 20 : 999}" required placeholder="${n.d20 ? 'the d20 shows' : 'total'}" aria-label="${n.d20 ? 'What the real d20 shows' : 'Real damage total'}"><button class="small">Real die</button></form>` : ''}${o.rolls.length ? '' : '<button class="small" data-undo>Change my mind</button>'}</div>`;
    }
    if (pick?.key === key) return pickHtml(c, sl);
    const list = X.choices(c);
    return endBox + `<h3>${title}${api.gm && sl.uid ? ' <small>They choose on their own screen. You can choose for them.</small>' : ''}</h3><div class="sd-cards">${list.map((x, i) => x.no ? '' : `<button data-ch="${i}"><span>${x.icon}</span><b>${esc(x.t)}</b><small>${esc(x.s)}</small></button>`).join('')}</div>${list.some(x => x.no) ? `<p class="sd-no"><b>Not now:</b> ${list.filter(x => x.no).map(x => `${x.icon} ${esc(x.t)} <i>(${esc(x.no[0].toLowerCase() + x.no.slice(1))})</i>`).join(' · ')}</p>` : ''}<div class="row end">${api.gm ? nextB : '<button class="small" data-done>End my turn ▶</button>'}</div>`;
  }
  const doing = (o, c) => { const x = X.choices({ ...c, me: { ...c.me, hp: Math.max(1, c.me.hp) } }).find(y => y.do === o.do && (y.goal || '') === (o.goal || '') && (!y.m || y.m === o.m)); const f = o.foe && c.st.battle.foes.find(y => y.id === o.foe)?.n; return o.do === 'own' ? `“${esc(o.text)}”` : o.do === 'death' ? '💀 Holding on…' : o.do === 'attack' ? `⚔️ ${esc(c.me.weapons[o.w]?.n || 'Attack')} against ${esc(f || 'a pirate')}` : x ? `${x.icon} ${esc(x.t)}` : 'Acting…'; };
  // The second question some choices ask: how, with what, whom.
  function pickHtml(c, sl) {
    const x = pick.c, back = '<button class="small" data-back>‹ Back</button>';
    if (x.do === 'helm' || x.do === 'patch') { const plus = x.do === 'helm' ? (c.me.vehicles ? c.me.pb : 0) + X.homeOf(c.st).hand : c.me.carpentry ? c.me.pb : 0; return `<h3>${x.icon} ${esc(x.t)}: how?</h3><div class="sd-cards">${(x.do === 'helm' ? X.WAYS : X.PATCHES).map(([a, t]) => `<button data-ab="${a}"><b>${t}</b><small>${a} · d20 ${sg(c.me.ab[a] + plus)}</small></button>`).join('')}</div>${back}`; }
    if (x.do === 'attack') {
      const here = c.foes.filter(f => !f.down && f.ship === c.ship), list = here.length ? here : c.foes.filter(f => !f.down), gap = c.st.ships[X.nearest(c.st)]?.gap ?? 0, w = c.me.weapons.map((y, i) => [y, i]).filter(([y]) => here.length || y.far >= gap);
      pick.foe = list.some(f => f.id === pick.foe) ? pick.foe : list[0]?.id;
      return `<h3>⚔️ Whom, and with what?</h3><div class="seg sd-foes">${list.map(f => `<button class="small ${f.id === pick.foe ? 'on' : ''}" data-foeid="${f.id}">${esc(f.n)}${f.hurt ? ' 🩸' : ''}</button>`).join('')}</div><div class="sd-cards">${w.map(([y, i]) => `<button data-w="${i}"><b>${esc(y.n)}</b><small>d20 ${sg(y.hit)} · ${esc(y.dmg)}${!here.length && gap > y.near ? ' · long shot' : ''}</small></button>`).join('')}</div>${back}`;
    }
    if (x.do === 'help') return `<h3>🤝 Help whom?</h3><div class="sd-cards">${Object.entries(c.st.battle.sailors).filter(([k]) => k !== c.key).map(([k, y]) => `<button data-ally="${k}"><b>${esc(y.n)}</b></button>`).join('')}</div>${back}`;
    return `<h3>✨ What does ${sl.uid === S.user.id ? 'your sailor' : esc(sl.n)} do?</h3><form data-own><textarea maxlength="240" required placeholder="I swing from the rigging and cut their mainsail loose…" aria-label="What you do"></textarea><div class="row end">${back}<button class="primary">Say it</button></div></form>`;
  }
  // "Something else": the DM names the roll, then says what comes of it.
  const callHtml = (sl, o) => `<h3>${esc(sl.n)}: “${esc(o.text)}”</h3><form data-call class="sd-call"><label><span>Roll</span><select name="stat">${X.statList.map(x => `<option>${x}</option>`).join('')}</select></label><label><span>To beat</span><input type="number" name="dc" value="13" min="1" max="30"></label><label><span>Chance</span><select name="adv"><option value="0">Normal</option><option value="1">Advantage</option><option value="-1">Disadvantage</option></select></label><button class="primary">Ask for it</button><button type="button" data-just>It just works</button><button type="button" class="small" data-undo>Choose again</button></form>`;
  function judgeHtml(s, b) {
    const j = sec.judge, f = X.nearest(s);
    return `<h3>${esc(j.a)}: “${esc(j.text)}” ${j.total != null ? `<span class="tag ${j.ok ? 'ok' : 'gm'}">${j.total} against ${j.dc}: ${j.ok ? 'it works' : 'it fails'}</span>` : ''}</h3><form data-judge class="sd-call"><label class="wide"><span>What happens (everyone reads this)</span><input name="say" maxlength="240" value="${esc(j.ok ? `It works! ${j.a} pulls it off.` : `So close. ${j.a}'s plan falls apart.`)}"></label>
      <label><span>And</span><select name="fx"><option value="">nothing more</option>${f ? `<option value="hull">their hull takes…</option><option value="near">the gap closes by…</option><option value="off">the gap opens by…</option>` : ''}${b.foes.some(x => !x.down) ? '<option value="foe">a pirate takes…</option><option value="out">a pirate is out of the fight</option>' : ''}<option value="adv">a crewmate gets advantage</option><option value="mend">our hull is mended by…</option></select></label><label><span>How much</span><input type="number" name="n" value="10" min="0" max="500"></label>
      <label><span>Who</span><select name="who">${b.foes.filter(x => !x.down).map(x => `<option value="${x.id}">${esc(x.n)}</option>`).join('')}${Object.entries(b.sailors).map(([k, x]) => `<option value="${k}">${esc(x.n)}</option>`).join('')}</select></label><button class="primary">Tell it</button></form>`;
  }
  async function judge(f) {
    const j = sec.judge, say = f.say.value.trim(), fx = f.fx.value, n = Math.max(0, +f.n.value || 0), who = f.who.value; let gap = null;
    await change((s, c) => {
      if (c.judge?.id !== j.id) return false; const at = X.nearest(s); c.judge = null; if (say) X.log(s, say, j.ok ? 'good' : 'miss');
      if (fx === 'hull' && at) { X.hurtShip(s, c, at, n); X.log(s, `${s.ships[at].name} shudders.`, 'hit', [{ f: 'lurch', s: at }]); }
      if ((fx === 'near' || fx === 'off') && at) gap = [at, s.ships[at].gap = Math.max(0, s.ships[at].gap + (fx === 'near' ? -n : n))];
      if (fx === 'foe' || fx === 'out') { const t = c.foes.find(x => x.id === who); if (t) { X.hurtFoe(s, c, who, fx === 'out' ? t.hp : n); if (t.hp <= 0) X.log(s, `${t.n} is out of the fight!`, 'good', [{ f: 'fall', k: who }]); } }
      if (fx === 'adv' && s.battle.sailors[who]) s.battle.boon = { ...s.battle.boon, [who]: 1 };
      if (fx === 'mend') { const h = X.homeOf(s); h.num.hull = Math.min(h.num.max, h.num.hull + n); h.cond = X.condOf(h.num); }
    });
    if (gap) await toGap(...gap);
  }
  function wire(s, b, cur) {
    const each = (sl, fn) => $$(sl, box).forEach(x => act(x, () => fn(x))), key = cur?.t === 'pc' ? cur.k : null;
    const f = $('[data-fold]', box); if (f) f.onclick = () => { folded = !folded; drawn = ''; draw(); };
    const go = fn => run(fn); if (api.gm) wireHelm(box); each('[data-helm]', () => { steering = !steering; draw(); });
    each('[data-show]', x => go(() => show(x.dataset.show)));
    each('[data-shotroll]', async () => { const n = st().shot.n, r = X.shotRoll(st(), st().shot, X.person(mine, null)); await order('ship', { p_order: { do: 'shot', shot: n } }); const y = await dice(r.expr, r.label, { mode: r.mode }); if (st()?.shot?.n === n && st().shot.step === 'ask') await order('ship', { p_roll: y.id }); });
    each('[data-rollfor]', () => go(crewShot)); each('[data-shotoff]', callOff); each('[data-shotgo]', () => go(() => st().shot?.step === 'hit' ? damage() : crewShot()));
    each('[data-calloff]', () => change(x => { delete x.muster; delete x.crew; return { done: 'all' }; }).then(api.panel));
    each('[data-begin]', () => begin(Object.fromEntries($$('[data-init]', box).filter(i => i.value !== '').map(i => [i.dataset.init, Math.round(+i.value)]))));
    each('[data-minit]', async x => { const t = myTok(), i = +x.dataset.minit; await order(t.id, { p_order: { do: 'init' } }); const r = await dice('1d20' + (i ? sg(i) : ''), 'Initiative at sea'); await order(t.id, { p_roll: r.id }); });
    each('[data-next]', next); each('[data-end]', async x => { await ending(st())?.a[+x.dataset.end]?.[1](); });
    each('[data-play]', async x => { const p = X.shipPlays(st(), sec, cur.k)[+x.dataset.play]; if (!p) return; if (api.gm) return go(() => runShip(cur.k, p)); return order('ship', { p_order: { do: 'sail', play: { gap: p.gap, act: p.act } } }); });
    each('[data-pirates]', () => { const plan = $$('[data-foe]', box).map(r => ({ foe: r.dataset.foe, down: !!r.dataset.down, do: $('[data-do]', r).value, t: $('[data-to]', r).value })); go(() => { drawn = ''; draw(); return runPirates(plan); }); });
    each('[data-done]', () => choose(key, { do: 'done' })); each('[data-undo]', () => order(key, {})); each('[data-back]', () => { pick = null; draw(); });
    each('[data-ch]', x => { const c = X.choices(ctxOf(key))[+x.dataset.ch]; if (!c || c.no) return; if (['helm', 'patch', 'attack', 'help', 'own'].includes(c.do)) { pick = { key, c }; draw(); $('textarea', box)?.focus(); return; } return choose(key, { do: c.do, ...(c.m ? { m: c.m } : {}) }); });
    each('[data-ab]', x => choose(key, { do: pick.c.do, ab: x.dataset.ab, ...(pick.c.goal ? { goal: pick.c.goal } : {}) }));
    each('[data-foeid]', x => { pick.foe = x.dataset.foeid; draw(); }); each('[data-w]', x => choose(key, { do: 'attack', foe: pick.foe, w: +x.dataset.w })); each('[data-ally]', x => choose(key, { do: 'help', ally: x.dataset.ally }));
    each('[data-roll]', () => { const n = X.rollFor(ctxOf(key), row.orders[key]); if (n) return rollIt(key, n); });
    const form = (sl, fn) => { const x = $(sl, box); if (x) x.onsubmit = async e => { e.preventDefault(); try { document.activeElement?.blur(); await fn(x); } catch (y) { fail(y); } }; };
    form('[data-shottyped]', x => { const nat = Math.round(+$('input', x).value), sh = st().shot; return go(() => loose(sh.n, { nat, total: nat + +x.dataset.bonus }, sailorAt(sh.who)?.n || 'The gunner')); });
    form('[data-typed]', x => order(key, { p_typed: Math.round(+$('input', x).value) }));
    form('[data-own]', x => choose(key, { do: 'own', text: $('textarea', x).value.trim().slice(0, 240) }));
    form('[data-call]', x => { const o = row.orders[key]; return change((a, c) => { a.battle.calls = { ...a.battle.calls, [o.id]: { stat: x.stat.value, adv: +x.adv.value } }; c.calls = { ...c.calls, [o.id]: +x.dc.value || 13 }; }); });
    form('[data-judge]', x => judge(x));
    each('[data-just]', () => { const o = row.orders[key]; return change((a, c) => { c.judge = { id: o.id, key, a: a.battle.sailors[key].n, text: o.text, ok: true }; a.battle.acted = true; }, { done: { [key]: o.id } }); });
  }

  // ---------------------------------------------------------------- sounds (the DM's soundboard)
  const SOUND = { shot: 'cannon', melee: 'clash', sail: 'surge', sink: 'splash', flood: 'splash', eye: 'titan' };
  // With the 3D sea in view, the guns are heard when they are seen.
  const heard = (f, when) => { if (!api.gm || !soundOn) return; const id = when === 'land' ? f.hit ? 'ship-hit' : 'splash' : f.k === 'cannon' ? 'cannon' : null; if (id) import('./sound.js').then(m => m.press('fx', { id })).catch(x => console.warn(x)); };
  async function noises(fx) {
    if (!api.gm || !soundOn) return;
    try { const { press } = await import('./sound.js'); let at = 0; for (const f of fx) { const id = f.f === 'shot' && f.k !== 'cannon' ? null : SOUND[f.f]; if (id) { setTimeout(() => press('fx', { id }), at); } if (f.f === 'shot') setTimeout(() => press('fx', { id: f.hit ? 'ship-hit' : 'splash' }), at + 1500); at += 900; } } catch (x) { console.warn(x); }
  }

  // Ships on the flat map, for anyone who switched the 3D view off.
  function flat(w, h) {
    const s = st(); if (!s) return ''; const c = w / G();
    return Object.entries(s.ships).filter(([id, x]) => prop(id) && x.cond !== 'sunk' && !x.gone).map(([id, x]) => { const p = prop(id); return `<div class="vship" style="left:${(p.x * w - x.B * c).toFixed(1)}px;top:${(p.y * h - x.L * c).toFixed(1)}px;width:${(2 * x.B * c).toFixed(1)}px;height:${(2 * x.L * c).toFixed(1)}px;transform:rotate(${p.turn}deg)" ${x.side === 'beast' ? '' : `title="${esc(x.name)}"`}>${x.side === 'beast' ? `<i class="vbeast" style="opacity:${x.deep === 2 ? 0.35 : 0.8}"></i>` : HULL(x.side === 'home' ? '#5b3a1e' : '#2a1c16')}</div>`; }).join('');
  }
  return {
    vis: (id, hidden) => hidden ? hide(id) : show(id),
    load, probe, rowIn, panel, menu, moved, dropped, draw, flat, isShip, stale, state: st, known: () => known,
    select(id) { if (isShip(id) && id !== st().home) sel = id; },
    close() { closed = true; clearTimeout(tock); clearTimeout(draw.t); offs.forEach(f => f?.()); box.remove(); },
  };
}
