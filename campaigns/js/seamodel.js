// The rules of a ship battle, with nothing about the screen or the server in here: where ships lie
// around the players' ship, whose turn it is, what a sailor can try, which dice that takes, and what
// happens once the dice are down. seaplay.js draws it and saves it; sea3d.js shows it.
//
//   st   what everyone may know (sea_boards.state)     sec  what only the DM knows (sea_secrets.state)
//   Distances between ships are in feet, hull to hull. Ship sizes (L, B: half its length and half its
//   width) are in the board's 5-foot squares.
import { attacksOf, M, PB, ac, hp, hpMax, weaponAttack, brewWeapons, skillBonus, saveBonus, SKILLS, initBonus } from './rules.js';

export const FT = 5, RATIO = 0.625; // feet per square; a blank board's height against its width
export const SKIES = [['day', '☀️ Fair day'], ['dusk', '🌅 Sunset'], ['night', '🌙 Moonlight'], ['fog', '🌫 Fog bank'], ['storm', '⛈ Storm']];
export const SAILS = ['At anchor', 'Slow', 'Under sail', 'Full sail'];
export const SPOTS = [[0, 'Ahead'], [45, 'Off the starboard bow'], [90, 'Alongside to starboard'], [135, 'Off the starboard quarter'], [180, 'Astern'], [225, 'Off the port quarter'], [270, 'Alongside to port'], [315, 'Off the port bow']];
export const spotName = b => SPOTS[Math.round(norm(b) / 45) % 8][1];
export const HULLS = { // the usual numbers for each kind of vessel; the DM can change any of them
  longboat: { label: 'Longboat', ac: 12, max: 25, thr: 0, speed: 40, hand: 2, hands: 0, mounts: [] },
  cutter: { label: 'Cutter', ac: 13, max: 70, thr: 5, speed: 120, hand: 3, hands: 6, mounts: ['ballista'] },
  sloop: { label: 'Sloop', ac: 14, max: 120, thr: 5, speed: 100, hand: 2, hands: 6, mounts: ['ballista'] },
  brig: { label: 'Brig', ac: 15, max: 200, thr: 10, speed: 80, hand: 1, hands: 14, mounts: ['cannon', 'cannon', 'harpoon'] },
  frigate: { label: 'Frigate', ac: 16, max: 320, thr: 15, speed: 80, hand: 0, hands: 30, mounts: ['cannon', 'cannon', 'ballista'] },
};
export const hullFor = squares => squares < 6 ? 'longboat' : squares < 12.5 ? 'cutter' : squares < 18 ? 'sloop' : squares < 30 ? 'brig' : 'frigate';
export const MOUNTS = {
  ballista: { label: 'Ballista', icon: '🎯', bonus: 4, near: 120, far: 480, dice: [3, 10], type: 'piercing' },
  cannon: { label: 'Light cannon', icon: '💣', bonus: 5, near: 150, far: 600, dice: [4, 10], type: 'bludgeoning' },
  harpoon: { label: 'Harpoon', icon: '🪝', bonus: 4, near: 60, far: 120, dice: [2, 10], type: 'piercing' },
};
// Where a weapon stands: cannons along the sides, so she turns her side to what she fires at; ballistas
// and harpoons on the foredeck, on a mount that turns. The DM can say otherwise for any weapon.
export const ARCS = [['sides', 'From the sides'], ['deck', 'Foredeck, turns any way'], ['bow', 'Over the bow'], ['stern', 'Over the stern']];
export const arcOf = m => m.arc || (m.k === 'cannon' ? 'sides' : 'deck');
export const CREW = { // everyday pirates; the DM can change any of them
  deckhand: { label: 'Deckhand', re: /deckhand|bandit/i, ac: 12, hp: 11, hit: 3, dmg: '1d6+1', far: 0, init: 1 },
  sharpshooter: { label: 'Sharpshooter', re: /sharp|marks|archer/i, ac: 13, hp: 16, hit: 4, dmg: '1d8+2', far: 320, near: 80, init: 2 },
  enforcer: { label: 'Enforcer', re: /enforcer|brute|thug/i, ac: 11, hp: 32, hit: 4, dmg: '1d6+2', far: 0, init: 0 },
  captain: { label: 'Captain', re: /captain|lieutenant/i, ac: 15, hp: 65, hit: 5, dmg: '1d6+3', far: 0, init: 3 },
};

const norm = a => ((a % 360) + 360) % 360, rad = a => a * Math.PI / 180;
const sgn = n => (n >= 0 ? '+' : '') + n;
const pick = (a, r = Math.random()) => a[Math.floor(r * a.length) % a.length];
export const clone = x => JSON.parse(JSON.stringify(x ?? null));

// ------------------------------------------------------------------ where ships lie
// A placed ship: { x, y, turn } as saved (x, y = 0..1 of the board), G = the board's squares across.
const bow = t => [-Math.sin(rad(t)), Math.cos(rad(t))];
function seen(home, other, G) { // the other ship's centre as [ahead, to starboard] of the home ship, in squares
  const dx = (other.x - home.x) * G, dy = (other.y - home.y) * G * RATIO, [bx, by] = bow(home.turn);
  return [dx * bx + dy * by, -dx * by + dy * bx];
}
const reach = (home, hs, other, os) => { // half of both hulls together, along and across the home ship
  const d = rad(other.turn - home.turn), c = Math.abs(Math.cos(d)), s = Math.abs(Math.sin(d));
  return [hs.L + os.L * c + os.B * s, hs.B + os.L * s + os.B * c];
};
export function gapOf(home, hs, other, os, G) {
  const [a, d] = seen(home, other, G), [L, B] = reach(home, hs, other, os);
  return Math.round(Math.hypot(Math.max(0, Math.abs(a) - L), Math.max(0, Math.abs(d) - B)) * FT);
}
export const bearingOf = (home, other, G) => { const [a, d] = seen(home, other, G); return norm(Math.atan2(d, a) * 180 / Math.PI); };
// Where a ship goes to lie `gap` feet off the home ship in one of the eight directions.
export function spotAt(home, hs, os, bearing, gap, G, turn = home.turn) {
  const b = Math.round(norm(bearing) / 45) * 45 % 360, c = Math.round(Math.cos(rad(b))), s = Math.round(Math.sin(rad(b))), g = gap / FT;
  const [L, B] = reach(home, hs, { turn }, os);
  let a = 0, d = 0;
  if (!s) a = c * (L + g); else if (!c) d = s * (B + g);
  else { a = 0.55 * L + 0.6 * g; d = s * (B + Math.sqrt(Math.max(0, g * g - Math.max(0, a - L) ** 2))); a *= c; }
  const [bx, by] = bow(home.turn), x = home.x + (a * bx - d * by) / G, y = home.y + (a * by + d * bx) / (G * RATIO);
  return { x: Math.max(0.02, Math.min(0.98, x)), y: Math.max(0.03, Math.min(0.97, y)), turn: norm(turn) };
}
// Coming close, a ship draws alongside.
export const closing = (bearing, gap) => { const b = Math.round(norm(bearing) / 45) * 45 % 360; return gap > 60 ? b : b === 0 || b < 180 && b > 0 ? 90 : 270; };
// Is a token (x, y) on this ship? L and B are the hull; a little beyond it still counts.
export function onShip(t, p, s, G) { if (s.side === 'beast') return false; const [a, d] = seen(p, t, G); return Math.abs(a) <= s.L + 0.6 && Math.abs(d) <= s.B + 0.6; }
// A token keeps its place on deck when its ship moves from p to n.
export function carry(t, p, n, G) {
  const [a, d] = seen(p, t, G), [bx, by] = bow(n.turn);
  return { x: Math.max(0, Math.min(1, n.x + (a * bx - d * by) / G)), y: Math.max(0, Math.min(1, n.y + (a * by + d * bx) / (G * RATIO))) };
}
// A place on deck: `along` -1 (stern) to 1 (bow), `across` -1 (port) to 1.
export function deckSpot(p, s, along, across, G) {
  const [bx, by] = bow(p.turn), a = along * s.L, d = across * s.B;
  return { x: p.x + (a * bx - d * by) / G, y: p.y + (a * by + d * bx) / (G * RATIO) };
}
export const rangeWord = g => g <= 15 ? 'close enough to board' : g <= 100 ? 'near' : g <= 300 ? 'far' : 'distant';

// ------------------------------------------------------------------ ships
export const newShip = (name, side, kind, dims) => { const h = HULLS[kind]; return { name, side, kind, L: dims.L, B: dims.B, speed: h.speed, hand: h.hand, q: 0, hands: h.hands, gap: null, cond: 'sound', flood: null, mounts: h.mounts.map((k, i) => ({ id: 'm' + (i + 1), k, used: false })) }; };
export const newHull = kind => { const h = HULLS[kind]; return { ac: h.ac, hull: h.max, max: h.max, thr: h.thr, bundles: 2, shots: 20, patched: false }; };
// A creature in the sea lies among the ships (side 'beast'), so it is placed, hidden and shown like one, but it
// has no hull and no guns and takes no turn. deep: 0 up, 1 half out of the water, 2 a dark shape below;
// swim: 'with' keeps its place beside us, 'round' circles us (since: when it began), 'still' only drifts.
export const newBeast = (name, dims) => ({ name, side: 'beast', L: dims.L, B: dims.B, deep: 0, swim: 'with', gap: null, cond: 'sound', mounts: [] });
export const DEPTHS = [['🐉 Up', 'Out of the water'], ['〰️ Half up', 'Half under water'], ['🌑 Below', 'Only a dark shape under the water']], SWIMS = [['with', '🐟 Follows us'], ['round', '🔄 Circles us'], ['still', '⚓ Holds still']];
const RISE = ['The water bulges and breaks. Something is there!', 'A cry from the masthead: something moves in the water!', 'The water heaves. The ship is not alone.'];
// Everything as it was when the ship set sail: she is whole, nothing else is in the water, the sky is fair.
export function calmSea(st, sec) {
  const h = homeOf(st), n = h.num, y = newHull(h.kind); Object.assign(n, { hull: n.max, bundles: Math.max(n.bundles, y.bundles), shots: Math.max(n.shots, y.shots), patched: false });
  Object.assign(h, { cond: 'sound', flood: null, stable: false, gap: null }); for (const k of ['grap', 'brace', 'aimed', 'gone']) h[k] = false; for (const m of h.mounts) m.used = false;
  st.ships = { [st.home]: h }; Object.assign(st, { battle: null, sky: 'day', wx: 'fair', speed: 2, log: [] }); for (const k of ['shot', 'muster', 'crew', 'eye']) delete st[k];
  for (const k in sec) delete sec[k]; Object.assign(sec, { ships: {}, foes: [], calls: {} });
}
// The great eye that opens under the ship. on: it is there now; n: how many times it has come.
export function theEye(st, on) {
  if (!!st.eye?.on === on) return false; st.eye = { on, n: (st.eye?.n || 0) + (on ? 1 : 0) };
  log(st, on ? 'The sails hang slack. The light goes out of the water.' : 'The water clears, and the sea begins to move again.', 'big', on ? [{ f: 'eye' }] : null);
}
// Hull numbers: the players' ship keeps them in the open, an enemy's are the DM's.
export const hullOf = (st, sec, id) => st.ships[id]?.side === 'home' ? st.ships[id].num : sec?.ships?.[id];
export const condOf = n => !n ? 'sound' : n.hull <= 0 ? 'disabled' : n.hull <= n.max / 4 ? 'crippled' : n.hull <= n.max / 2 ? 'battered' : n.hull <= n.max * 0.75 ? 'weathered' : 'sound';
const slow = { sound: 1, weathered: 1, battered: 0.75, crippled: 0.5, disabled: 0, sunk: 0 };
export const speedOf = s => Math.floor(s.speed * (slow[s.cond] ?? 1) / 5) * 5;
export const foesOf = st => Object.entries(st.ships).filter(([, s]) => s.side === 'foe' && s.cond !== 'sunk' && !s.gone && !s.hid).map(([id]) => id);
export const homeOf = st => st.ships[st.home];
export const nearest = st => foesOf(st).sort((a, b) => (st.ships[a].gap ?? 999) - (st.ships[b].gap ?? 999))[0] || null;
// ------------------------------------------------------------------ ships only the DM sees
// A hidden ship (hid) is not in what everyone may read: it lies in the DM's own page (sec.hid) until it is
// shown. In the DM's browser it stands among the others, so she can be moved. near = the distance in feet
// at which she shows herself (null: only when the DM says so).
export function unmask(st, sec) { const h = Object.entries(sec?.hid || {}); return h.length ? { ...st, ships: { ...st.ships, ...Object.fromEntries(h) } } : st; }
export function mask(st, sec) { // takes the hidden ships out of what will be saved for everyone
  const all = Object.entries(st.ships); sec.hid = Object.fromEntries(all.filter(([, s]) => s.hid)); return { ...st, ships: Object.fromEntries(all.filter(([, s]) => !s.hid)) };
}
// crew = the pirates aboard; keep = those the DM had hidden before.
export function hideShip(st, sec, id, crew = [], keep = []) {
  const s = st.ships[id], b = st.battle; if (!s || id === st.home || s.hid) return false;
  s.hid = true; s.keep = keep; s.near = s.gap > 150 ? 150 : Math.floor((s.gap || 0) / 10) * 5 || null; if (s.grap) { s.grap = false; if (!foesOf(st).some(f => st.ships[f].grap)) homeOf(st).grap = false; }
  if (st.shot && [st.shot.a, st.shot.b].includes(id)) delete st.shot;
  for (const l of st.log || []) if (l.fx) l.fx = l.fx.filter(x => !JSON.stringify(x).includes(id)); // (old effects name her)
  if (b) {
    b.foes = b.foes.filter(f => !crew.includes(f.id)); const out = o => o.k === id || (o.t === 'foes' && !b.foes.length), at = b.order[b.turn], before = b.order.slice(0, b.turn).filter(out).length;
    b.order = b.order.filter(o => !out(o)); b.turn -= before; if (at && out(at)) { b.acted = false; if (b.turn >= b.order.length) b.turn = 0; }
  }
  return true;
}
export function showShip(st, sec, id, crew = []) {
  const s = st.ships[id], b = st.battle; if (!s?.hid) return false; delete s.hid; delete s.near; delete s.keep;
  if (b) {
    if (s.side !== 'beast' && !b.order.some(o => o.k === id)) b.order.push({ k: id, n: s.name, t: 'ship', i: 0 });
    for (const f of sec.foes || []) if (crew.includes(f.id) && !b.foes.some(x => x.id === f.id)) b.foes.push({ id: f.id, n: f.n, down: f.hp <= 0, hurt: f.hp < f.max / 2 });
    if (b.foes.length && !b.order.some(o => o.t === 'foes')) b.order.push({ k: 'foes', n: 'The pirates', t: 'foes', i: 0 });
  }
  log(st, pick(s.side === 'beast' ? RISE : st.sky === 'fog' ? [`A dark shape grows in the fog. It is ${s.name}, ${s.gap} feet off!`] : [`Sail ho! ${s.name} comes into sight, ${s.gap} feet off.`, `A shout from the masthead: a sail! It is ${s.name}, ${s.gap} feet off.`]), 'big'); return true;
}
export const nearing = st => Object.keys(st.ships).find(id => { const s = st.ships[id]; return s.hid && s.near != null && s.gap != null && s.gap <= s.near; }) || null;
const dcAgainst = (st, id) => { const s = st.ships[id]; return Math.max(st.wx === 'severe' ? 15 : 10, 10 + (s?.hand || 0) + (s?.q || 0)); };

// ------------------------------------------------------------------ sailors
// What the dice need to know about a sailor: from the character sheet, or everyday numbers for one the
// DM plays (b.sailors[key]).
export function person(sheet, sailor) {
  if (sheet) {
    const tools = String(sheet.tools || '').toLowerCase(), pb = PB(sheet.level);
    return { ab: Object.fromEntries(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].map(a => [a, M(sheet, a)])), pb, ac: ac(sheet), hp: hp(sheet), max: hpMax(sheet), init: initBonus(sheet),
      vehicles: /water vehicle|boat|ship/.test(tools), siege: /siege/.test(tools), carpentry: /carpent|shipwright/.test(tools),
      weapons: sheet.system ? attacksOf(sheet).map(a => ({ n: a.name, hit: a.hit, dmg: a.dmg, ...rangeOf('') })) : [...(sheet.weapons || []), ...brewWeapons(sheet)].map(w => { const a = weaponAttack(sheet, w); return { n: w.name, hit: a.hit, dmg: a.die ? a.die + (a.bonus ? sgn(a.bonus) : '') : String(Math.max(1, a.bonus)), ...rangeOf(w.props) }; }),
      stat: n => { const s = SKILLS.find(x => x[0] === n); return s ? skillBonus(sheet, s) : / save$/.test(n) ? saveBonus(sheet, n.slice(0, 3)) : M(sheet, n); } };
  }
  const ab = { STR: 2, DEX: 2, CON: 1, INT: 1, WIS: 1, CHA: 1 };
  return { ab, pb: 2, ac: sailor?.ac ?? 13, hp: sailor?.hp ?? 20, max: sailor?.max ?? 20, init: 2, vehicles: true, siege: false, carpentry: true,
    weapons: [{ n: 'Cutlass', hit: 4, dmg: '1d8+2', far: 0 }, { n: 'Light crossbow', hit: 4, dmg: '1d8+2', near: 80, far: 320 }], stat: n => { const s = SKILLS.find(x => x[0] === n); return s ? ab[s[1]] + 2 : ab[n.slice(0, 3)] ?? 1; } };
}
const rangeOf = p => { const m = /(\d{2,3})\s*\/\s*(\d{2,3})/.exec(p || ''); return m ? { near: +m[1], far: +m[2], thrown: /thrown/i.test(p) } : { far: 0 }; };

// Each way of handling the ship, in words a player would use. The ability is theirs to choose.
export const WAYS = [['STR', 'Haul her round by force'], ['DEX', 'Quick hands on the wheel'], ['INT', 'Plot the angle'], ['WIS', 'Read wind and water']];
export const PATCHES = [['INT', 'Know the timbers'], ['DEX', 'Deft carpentry'], ['STR', 'Brace it with your back'], ['WIS', 'Find where she hurts']];

// What this sailor can try now. ctx = { st, me: person, key, foes: [{id, n, ship, down}], ship: the
// ship they stand on, hp }. no = why not (the card shows greyed out with the reason).
export function choices(ctx) {
  const { st, me, key, ship } = ctx, home = homeOf(st), at = nearest(st), foe = at && st.ships[at], gap = foe?.gap ?? 999, aboard = ship === st.home, out = [];
  if (!home) return out;
  if (me.hp <= 0) return [{ do: 'death', icon: '💀', t: 'Death save', s: 'Hold on. The crew is coming.' }];
  const add = (d, icon, t, s, no, more) => out.push({ do: d, icon, t, s, no: no || '', ...more });
  const away = !aboard && 'You are not on your own ship';
  const dead = home.cond === 'disabled' && 'The ship is dead in the water';
  for (const m of home.mounts) {
    const k = MOUNTS[m.k]; if (!foe) continue;
    add('fire', k.icon, `Fire the ${k.label.toLowerCase()}`, `${foe.name}, ${gap} ft away${gap > k.near ? ' (long shot)' : ''}${home.aimed ? ' · lined up!' : ''}`,
      away || (m.used && 'Already fired this round') || (home.num.shots <= 0 && 'No shots left') || (gap > k.far && 'Out of range') || (home.cond === 'disabled' && 'The mounts are awash'), { m: m.id });
  }
  if (foe) {
    add('helm', '⛵', 'Bring us closer', `Steal 20 feet on ${foe.name}`, away || dead || (gap <= 0 && 'Already hull to hull'), { goal: 'close' });
    if (home.grap) add('helm', '✂️', 'Break the grapple', 'Tear free of their lines', away || dead, { goal: 'shake' });
    else add('helm', '💨', 'Pull us away', 'Open the gap by 20 feet', away || dead, { goal: 'away' });
    add('helm', '📐', 'Line up the shot', 'The next shot from our deck has the advantage', away || dead || (home.aimed && 'Already lined up'), { goal: 'aim' });
    if (!home.grap) add('helm', '🪝', 'Hook their rail', 'Lash the ships together so nobody slips away', away || (gap > 15 && 'Needs to be within 15 feet'), { goal: 'hook' });
  }
  if (home.cond === 'disabled') add('patch', '🪵', 'Stop the flooding', 'Before the sea takes her', away || (home.stable && 'The leak is held') || (home.num.bundles <= 0 && 'No repair bundles left'));
  else add('patch', '🔨', 'Patch the hull', `10 Hull if it holds, 5 if it doesn't · ${home.num.bundles} bundle${home.num.bundles === 1 ? '' : 's'}`, away || (home.num.hull >= home.num.max && 'Not a scratch on her') || (home.num.patched && 'Only once in a battle') || (home.num.bundles <= 0 && 'No repair bundles left'));
  add('brace', '🛡', 'Brace the hull', 'The next hit that bites does 10 less', away || (home.brace && 'Already braced') || dead);
  const here = ctx.foes.filter(f => !f.down && f.ship && f.ship === ship), over = ctx.foes.filter(f => !f.down && f.ship !== ship);
  const shoot = me.weapons.some(w => w.far >= gap);
  add('attack', '⚔️', here.length ? 'Fight the boarders' : 'Shoot across the water', here.length ? here.map(f => f.n).slice(0, 3).join(', ') + ' on this deck' : over.length ? 'Pick a pirate on their deck' : 'Nobody in sight', (!here.length && (!over.length || !shoot)) && (over.length ? 'Nothing that reaches' : 'Nobody to fight'));
  if (foe) add('cross', '🏴‍☠️', aboard ? 'Board them!' : 'Get back aboard', aboard ? 'Swing across. You can still act after.' : 'Return to your own deck. You can still act after.', gap > 15 && 'The gap is over 15 feet', { free: true });
  add('help', '🤝', 'Help a crewmate', 'Their next roll has the advantage', Object.keys(st.battle?.sailors || {}).length < 2 && 'Nobody to help');
  add('own', '✨', 'Something else…', 'Any idea at all: say it, and the DM names the roll', '');
  return out;
}

// The roll an order needs next, or null when it needs none (now). me = person(...).
export function rollFor(ctx, o) {
  const { st, me, key } = ctx, n = o.rolls?.length || 0, home = homeOf(st), b = st.battle, boon = b?.boon?.[key];
  const d20 = (bonus, label, { up = false, down = false } = {}) => { const a = up || !!boon; return { expr: '1d20' + (bonus ? sgn(bonus) : ''), label, bonus, d20: true, mode: a && !down ? 'advantage' : down && !a ? 'disadvantage' : 'normal' }; };
  const hit = b?.hits?.[o.id];
  if (n && !hit) return null;
  if (n > 1) return null;
  if (o.do === 'death') return n ? null : { ...d20(0, 'Death save'), mode: 'normal' };
  if (o.do === 'fire') {
    const m = home?.mounts.find(x => x.id === o.m), t = nearest(st); if (!m || !t) return null; const k = MOUNTS[m.k];
    if (n) return { expr: `${k.dice[0] * (hit === 'crit' ? 2 : 1)}d${k.dice[1]}`, label: `${k.label} damage` };
    return d20(me.ab.DEX + (me.siege ? me.pb : 0), `Fire the ${k.label.toLowerCase()}`, { up: home.aimed, down: st.ships[t].gap > k.near });
  }
  if (o.do === 'helm') return d20((me.ab[o.ab] || 0) + (me.vehicles ? me.pb : 0) + home.hand, { close: 'Bring us closer', away: 'Pull us away', aim: 'Line up the shot', hook: 'Hook their rail', shake: 'Break the grapple' }[o.goal], { down: home.cond === 'crippled' });
  if (o.do === 'patch') return d20((me.ab[o.ab] || 0) + (me.carpentry ? me.pb : 0), home.cond === 'disabled' ? 'Stop the flooding' : 'Patch the hull');
  if (o.do === 'attack') {
    const w = me.weapons[o.w]; if (!w) return null; const f = ctx.foes?.find(x => x.id === o.foe), same = f && f.ship === ctx.ship;
    if (n) return { expr: hit === 'crit' ? w.dmg.replace(/(\d+)d/g, (_, c) => c * 2 + 'd') : w.dmg, label: `${w.n} damage` };
    return d20(w.hit, `${w.n} attack`, { down: !same && (nearest(st) ? st.ships[nearest(st)].gap : 0) > (w.near || 0) });
  }
  if (o.do === 'own') { const c = b?.calls?.[o.id]; return c && c.stat ? d20(me.stat(c.stat), c.stat.length === 3 ? `${c.stat} check` : c.stat, { up: c.adv === 1, down: c.adv === -1 }) : null; }
  return null;
}
export const statList = ['Athletics', 'Acrobatics', 'Intimidation', 'Persuasion', 'Deception', 'Perception', 'Investigation', 'Insight', 'Survival', 'Nature', 'Sleight of Hand', 'Stealth', 'Medicine', 'Animal Handling', 'Performance', 'Arcana', 'History', 'Religion', 'STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA', 'STR save', 'DEX save', 'CON save', 'INT save', 'WIS save', 'CHA save'];

// ------------------------------------------------------------------ the story of it
const SAY = {
  fireHit: { ballista: ['The bolt slams through {t}. Planks burst and men dive for cover!', 'A clean strike! Splinters rain across {t}.', '{a} lets fly, and the bolt buries itself deep in {t}.'], cannon: ['The gun roars. A black hole opens in the side of {t}!', 'Smoke, thunder, and a crash of timber aboard {t}!'], harpoon: ['The harpoon bites deep into {t}, and the line snaps taut!'] },
  fireMiss: ['The shot screams past {t} and throws up a column of spray.', 'Just wide! The sea swallows it a yard from {t}.', '{a} fires on the rise, and it sails clean over their heads.'],
  dull: ['It strikes {t}, skips off the thick timbers and drops into the sea.'],
  close: ['{a} finds the wind. The gap closes: {g} feet!', 'The bow swings hard over. {g} feet now, and you can hear them shouting.'],
  away: ['{a} spills the wind and lets her run. {g} feet of open water.', 'A sharp turn, a wall of spray, and the gap opens to {g} feet.'],
  aim: ['{a} holds her steady. For one long breath, {t} sits square in the sights.'],
  hook: ['Iron bites wood. The ships are lashed together!'],
  shake: ['An axe falls, a rope whips free, and the ship leaps clear!'],
  helmMiss: ['A cross-wave catches the bow. The chance slips past.', 'The wheel fights back, and {t} reads the move in time.', 'The sails luff and crack. Nothing gained.'],
  patch: ['Boards, tar, a last hammer blow. The leak slows: {n} Hull restored.'], patchMiss: ['It isn\'t pretty, but it holds some of the water back: {n} Hull restored.'],
  stable: ['The last plank goes in. She stops sinking!'], stableMiss: ['The plank tears loose, and the water keeps coming.'],
  brace: ['Shoulders to the timbers! The crew of {s} braces for the next hit.'],
  atkHit: ['{a} strikes {t}!', '{a} slips past the guard of {t} and lands it.', 'Steel flashes. {t} staggers back from {a}.'], atkMiss: ['{t} turns it aside.', '{a} swings, and {t} ducks under it.', 'The deck pitches, and the blow at {t} goes wide.'],
  down: ['{t} goes down!', '{t} drops to the deck and does not get up.'],
  cross: ['{a} leaps the gap and lands on the deck of {t}!', 'A rope, a run, a shout: {a} is aboard {t}!'],
  help: ['{a} is right there beside {t}: "Now! Go!"'],
};
const say = (k, v = {}, r) => { const l = Array.isArray(k) ? k : SAY[k]; const s = pick(l, r).replace(/\{(\w)\}/g, (_, c) => v[c] ?? ''); return s[0].toUpperCase() + s.slice(1); };
export function log(st, t, k = 'say', fx = null, extra = {}) { st.seq = (st.seq || 0) + 1; st.log = [...(st.log || []), { i: st.seq, t, k, ...(fx ? { fx } : {}), ...extra }].slice(-40); return st; }

// ------------------------------------------------------------------ turns
export const current = st => st.battle ? st.battle.order[st.battle.turn] || null : null;
export function startBattle(st, sec, entries) { // entries: [{k, n, t: 'ship' | 'pc' | 'foes', i}]
  for (const s of Object.values(st.ships)) { for (const m of s.mounts) m.used = false; s.brace = s.aimed = false; s.flood = null; s.stable = false; }
  for (const id of Object.keys(st.ships)) { const n = hullOf(st, sec, id); if (n) { n.patched = false; st.ships[id].cond = condOf(n); } }
  const rank = { ship: 0, pc: 1, foes: 2 };
  st.battle = { round: 1, turn: 0, acted: false, order: [...entries].sort((a, b) => b.i - a.i || rank[a.t] - rank[b.t]), sailors: st.battle?.sailors || {}, boon: {}, hits: {}, calls: {}, foes: st.battle?.foes || [] };
  const f = nearest(st);
  log(st, f ? `Battle stations! ${st.ships[f].name} bears down, ${st.ships[f].gap} feet off.` : 'Battle stations!', 'big');
}
// Moves to the next turn. Water keeps rising in a disabled ship at the end of her turn.
export function nextTurn(st, sec) {
  const b = st.battle, was = current(st);
  if (was?.t === 'ship' && st.ships[was.k]) {
    const s = st.ships[was.k]; s.aimed = false;
    if (s.cond === 'disabled' && !s.stable) {
      s.flood = (s.flood || 0) + 1;
      if (s.flood >= 3) { s.cond = 'sunk'; s.grap = false; for (const x of Object.values(st.ships)) if (x.side !== s.side) x.grap = false; log(st, `${s.name} rolls, lifts her bow to the sky and slides under the waves.`, 'big', [{ f: 'sink', s: was.k }]); }
      else log(st, `Water pours into ${s.name}. ${s.flood === 1 ? 'Two turns' : 'One turn'} until she goes down!`, 'bad', [{ f: 'flood', s: was.k }]);
    }
  }
  b.acted = false; b.hits = {};
  for (let i = 0; i < b.order.length; i++) {
    b.turn++; if (b.turn >= b.order.length) { b.turn = 0; b.round++; for (const s of Object.values(st.ships)) for (const m of s.mounts) m.used = false; log(st, `Round ${b.round}`, 'round'); }
    const c = current(st); if (c.t === 'ship' && ['sunk'].includes(st.ships[c.k]?.cond) || c.t === 'ship' && (!st.ships[c.k] || st.ships[c.k].gone)) continue;
    if (c.t === 'foes' && !b.foes.some(f => !f.down)) continue;
    if (c.t === 'ship') st.ships[c.k].brace = false;
    break;
  }
}

// ------------------------------------------------------------------ what happens
// Damage to a hull: nothing below the threshold, 10 less when braced. Returns what got through.
export function hurtShip(st, sec, id, n) {
  const s = st.ships[id], h = hullOf(st, sec, id); if (!h || n < h.thr) return 0;
  const d = Math.max(0, n - (s.brace ? 10 : 0)); s.brace = false;
  const was = h.hull; h.hull = Math.max(0, h.hull - d); s.cond = condOf(h);
  if (was > 0 && h.hull <= 0) { s.flood = 0; s.stable = false; log(st, `${s.name} is dead in the water, and she's flooding!`, 'big', [{ f: 'flood', s: id }]); }
  return d;
}
const mv = (st, id, gap) => { st.ships[id].gap = Math.max(0, Math.round(gap)); return { ship: id, gap: st.ships[id].gap }; };
const face = (r, bonus) => r.typed != null ? { nat: r.typed, total: r.typed + bonus } : { nat: r.nat, total: r.total }; // a real d20 typed by the DM
const amount = r => r.typed ?? r.total;

// Plays the next step of a sailor's order once its dice are down (or at once when it needs none).
// Changes st and sec. Returns { done, moves: [{ship, gap}], hurt: [{foe, n}], cross: key | null, judge }.
export function play(ctx, o) {
  const { st, sec, key, me } = ctx, b = st.battle, a = b.sailors[key]?.n || 'Someone', home = homeOf(st), hid = st.home, at = nearest(st), foe = at && st.ships[at];
  const out = { done: true, moves: [], hurt: [], cross: null }, need = rollFor(ctx, { ...o, rolls: (o.rolls || []).slice(0, -1) }), n = (o.rolls || []).length, r = o.rolls?.[n - 1];
  const spend = () => { if (b.boon?.[key]) delete b.boon[key]; };
  const roll = r && need ? (need.d20 ? face(r, need.bonus) : { total: amount(r) }) : null, tag = roll ? { r: roll.total } : {};
  const V = { a, t: foe?.name, s: home?.name };
  if (o.do === 'done') { b.acted = true; return out; }
  if (o.do === 'cross') { out.cross = key; log(st, say('cross', { a, t: ctx.ship === hid ? foe?.name : home.name }), 'move', [{ f: 'cross', k: key }]); return out; }
  if (o.do === 'brace') { home.brace = true; b.acted = true; log(st, say('brace', V), 'good', [{ f: 'brace', s: hid }]); return out; }
  if (o.do === 'help') { b.boon = { ...b.boon, [o.ally]: 1 }; b.acted = true; log(st, say('help', { a, t: b.sailors[o.ally]?.n || 'a crewmate' }), 'good'); return out; }
  if (!roll) { out.done = false; return out; }
  if (o.do === 'death') { b.acted = true; const w = roll.nat === 20 ? `${a} gasps and opens their eyes!` : roll.nat === 1 ? `${a} slips badly: two failures.` : roll.total >= 10 ? `${a} holds on.` : `${a} is fading.`; log(st, w, roll.total >= 10 ? 'good' : 'bad', null, tag); return out; }
  if (o.do === 'fire') {
    const m = home.mounts.find(x => x.id === o.m), k = MOUNTS[m.k];
    if (n === 1) {
      spend(); m.used = true; home.num.shots--; home.aimed = false; b.acted = true;
      const hit = roll.nat === 20 || (roll.nat !== 1 && roll.total >= (hullOf(st, sec, at)?.ac ?? 13));
      if (!hit) { log(st, say('fireMiss', V), 'miss', fxShot(st, hid, at, m, 0), tag); return out; }
      b.hits = { ...b.hits, [o.id]: roll.nat === 20 ? 'crit' : 'hit' };
      log(st, `${roll.nat === 20 ? 'A perfect shot' : 'A hit'}! ${a}, roll the damage.`, 'hit', null, tag); out.done = false; return out;
    }
    bite(st, sec, hid, at, m, roll.total, (d, dull) => log(st, d ? say(SAY.fireHit[m.k], V) : say(dull ? 'dull' : 'fireMiss', V), d ? 'hit' : 'miss', fxShot(st, hid, at, m, d ? 1 : 0.5, d), d ? { ...tag, d } : tag)); return out;
  }
  if (o.do === 'helm') {
    spend(); b.acted = true; const ok = roll.total >= (o.goal === 'aim' ? (st.wx === 'severe' ? 15 : 13) : dcAgainst(st, at));
    if (!ok) { log(st, say('helmMiss', V), 'miss', [{ f: 'lurch', s: hid }], tag); return out; }
    if (o.goal === 'close') out.moves.push(mv(st, at, foe.gap - 20)); if (o.goal === 'away') out.moves.push(mv(st, at, foe.gap + 20));
    if (o.goal === 'aim') home.aimed = true;
    if (o.goal === 'hook') home.grap = foe.grap = true; if (o.goal === 'shake') home.grap = foe.grap = false;
    log(st, say(o.goal, { ...V, g: foe.gap }), 'good', [{ f: o.goal === 'hook' ? 'hook' : 'lurch', s: hid, b: at }], tag); return out;
  }
  if (o.do === 'patch') {
    spend(); b.acted = true; home.num.bundles--; const ok = roll.total >= 13;
    if (home.cond === 'disabled') { if (ok) home.stable = true; log(st, say(ok ? 'stable' : 'stableMiss', V), ok ? 'good' : 'bad', [{ f: 'mend', s: hid }], tag); return out; }
    const h = home.num, got = Math.min(ok ? 10 : 5, h.max - h.hull); h.hull += got; h.patched = true; home.cond = condOf(h);
    log(st, say(ok ? 'patch' : 'patchMiss', { ...V, n: got }), 'good', [{ f: 'mend', s: hid }], tag); return out;
  }
  if (o.do === 'attack') {
    const f = sec.foes?.find(x => x.id === o.foe); if (!f) return out; const v = { a, t: f.n };
    const w = me.weapons[o.w], same = ctx.foes?.find(x => x.id === f.id)?.ship === ctx.ship, fx = d => [{ f: same ? 'melee' : 'arrow', a: key, b: f.id, hit: d }];
    if (n === 1) {
      spend(); b.acted = true; const hit = roll.nat === 20 || (roll.nat !== 1 && roll.total >= f.ac);
      if (!hit) { log(st, say('atkMiss', v), 'miss', fx(0), tag); return out; }
      b.hits = { ...b.hits, [o.id]: roll.nat === 20 ? 'crit' : 'hit' }; log(st, `${roll.nat === 20 ? 'Critical hit' : 'It lands'}! ${a}, roll the ${w.n.toLowerCase()} damage.`, 'hit', null, tag); out.done = false; return out;
    }
    hurtFoe(st, sec, f.id, roll.total); log(st, say('atkHit', v), 'hit', fx(1), tag);
    if (f.hp <= 0) log(st, say('down', v), 'good', [{ f: 'fall', k: f.id }]);
    return out;
  }
  if (o.do === 'own') { spend(); b.acted = true; const dc = sec.calls?.[o.id] ?? 13; out.judge = { key, a, text: o.text, total: roll.total, dc, ok: roll.total >= dc }; out.done = false; log(st, `${a} rolls ${roll.total} to ${o.text ? '“' + o.text + '”' : 'try something bold'}…`, 'say', null, tag); return out; }
  return out;
}
export function hurtFoe(st, sec, id, n) {
  const f = sec.foes?.find(x => x.id === id), pub = st.battle?.foes.find(x => x.id === id); if (!f) return;
  f.hp = Math.max(0, f.hp - n); if (pub) { pub.down = f.hp <= 0; pub.hurt = f.hp < f.max / 2; }
  if (f.hp <= 0 && !f.counted) { f.counted = true; const s = st.ships[f.from]; if (s) s.hands = Math.max(0, s.hands - 1); }
}
// How a shot is shown: which weapon, where it stands, and (last) the damage that floats up.
function fxShot(st, a, b, m, hit, d) { const l = st.ships[a].mounts.filter(x => arcOf(x) === arcOf(m)); return [{ f: 'shot', k: m.k, a, b, hit, arc: arcOf(m), at: l.indexOf(m), of: l.length }, ...(d ? [{ f: 'dmg', s: b, n: d }] : [])]; }
// A mounted shot that hit: from ship a to ship b. tell(damage that got through, whether it bounced off)
// writes the hit before what it led to.
function bite(st, sec, a, b, m, dmg, tell) {
  st.seq ||= 0; const before = st.log?.length || 0, seq = st.seq, d = hurtShip(st, sec, b, dmg), late = st.log?.slice(before) || [];
  if (late.length) { st.log = st.log.slice(0, before); st.seq = seq; }
  tell(d, !d); for (const l of late) log(st, l.t, l.k, l.fx);
  if (m.k === 'harpoon' && st.ships[b].gap != null && Math.min(st.ships[a].gap ?? 999, st.ships[b].gap ?? 999) <= 60) st.ships[a].grap = st.ships[b].grap = true;
  return d;
}

// ------------------------------------------------------------------ the DM's fire buttons
// One shot, told step by step in st.shot, which everyone sees:
//   ask   the players are asked for the roll      aim  the crew takes aim, the dice are about to roll
//   hit   the d20 is down and it struck: the shot flies, damage is being rolled
//   done  it is over: a miss, or the damage
// { n, a, b: from ship, to ship, m: weapon, k: its kind, step, by, who: the sailor asked, nat, total, mode,
//   dice, dmg, got: what got through; was, now, max: the players' ship's hull }
export const otherSide = (st, id) => st.ships[id]?.side === 'home' ? nearest(st) : st.home;
const between = (st, a, b) => (st.ships[a].side === 'home' ? st.ships[b] : st.ships[a]).gap ?? 200;
// The weapons of ship a, each with why it can't fire (no) and whether it already did this round.
export function guns(st, sec, a, b = otherSide(st, a)) {
  const s = st.ships[a], num = hullOf(st, sec, a); if (!s || !b || !st.ships[b]) return [];
  return s.mounts.map(m => { const k = MOUNTS[m.k], gap = between(st, a, b); return { m: m.id, k: m.k, label: k.label, icon: k.icon, used: !!(st.battle && m.used), long: gap > k.near,
    no: ['disabled', 'sunk'].includes(s.cond) ? 'The mounts are awash' : num && num.shots <= 0 ? 'No shots left' : gap > k.far ? `Out of range (${k.far} ft)` : '' }; });
}
export const nextGun = l => l.find(g => !g.no && !g.used) || l.find(g => !g.no) || null;
export function aimShot(st, sec, { a, b, m, ask = false, who = null, by = '' }) {
  const g = guns(st, sec, a, b).find(x => x.m === m); if (!g || g.no || (st.shot && st.shot.step !== 'done')) return false;
  st.shots = (st.shots || 0) + 1; st.shot = { n: st.shots, a, b, m, k: g.k, step: ask ? 'ask' : 'aim', who, by }; return true;
}
// The roll to hit: me = the sailor at the weapon (null: the ship's own crew).
export function shotRoll(st, shot, me) {
  const s = st.ships[shot.a], k = MOUNTS[shot.k], long = between(st, shot.a, shot.b) > k.near, bonus = me ? me.ab.DEX + (me.siege ? me.pb : 0) : k.bonus + (s.q || 0);
  return { expr: '1d20' + (bonus ? sgn(bonus) : ''), bonus, label: `${s.name}: ${k.label.toLowerCase()}`, mode: s.aimed && !long ? 'advantage' : long && !s.aimed ? 'disadvantage' : 'normal' };
}
// The d20 is down. roll = { nat, total, mode }, by = whose hand it was. Returns the damage dice, or null for a miss.
export function looseShot(st, sec, n, roll, by) {
  const x = st.shot; if (!x || x.n !== n || !['ask', 'aim'].includes(x.step)) return false;
  const s = st.ships[x.a], t = st.ships[x.b], m = s.mounts.find(y => y.id === x.m), k = MOUNTS[x.k], home = t.side === 'home', V = { a: by || 'the crew', t: t.name, s: s.name };
  const hit = isHit({ ac: hullOf(st, sec, x.b)?.ac ?? 13 }, roll); Object.assign(x, { nat: roll.nat ?? null, total: roll.total, mode: roll.mode || 'normal', by: by || 'the crew', step: hit ? 'hit' : 'done', hit });
  if (st.battle) m.used = true; const num = hullOf(st, sec, x.a); if (num) num.shots = Math.max(0, num.shots - 1); s.aimed = false;
  if (home) { const h = hullOf(st, sec, x.b); Object.assign(x, { ac: h.ac, was: h.hull, now: h.hull, max: h.max }); }
  if (hit) x.dice = `${k.dice[0] * (roll.nat === 20 ? 2 : 1)}d${k.dice[1]}`;
  log(st, hit ? say(SAY.fireHit[x.k], V) : say('fireMiss', V), hit ? (home ? 'bad' : 'hit') : home ? 'good' : 'miss', fxShot(st, x.a, x.b, m, hit ? 1 : 0), { r: roll.total });
  return { dice: x.dice || null };
}
export function landShot(st, sec, n, dmg) {
  const x = st.shot; if (!x || x.n !== n || x.step !== 'hit') return false;
  const t = st.ships[x.b], home = t.side === 'home', m = st.ships[x.a].mounts.find(y => y.id === x.m) || { k: x.k };
  const d = bite(st, sec, x.a, x.b, m, dmg, d => log(st, d ? `${t.name} takes ${d} damage!` : `The timbers of ${t.name} hold. No damage gets through.`, d ? (home ? 'bad' : 'hit') : home ? 'good' : 'miss', d ? [{ f: 'dmg', s: x.b, n: d }] : null));
  Object.assign(x, { step: 'done', dmg, got: d }); if (home) x.now = hullOf(st, sec, x.b).hull; return { got: d };
}

// ------------------------------------------------------------------ a ship's own turn
// Plays a ship can make: the course she takes, and one job for the crew. The first is the one suggested.
export function shipPlays(st, sec, id) {
  const s = st.ships[id], num = hullOf(st, sec, id), foe = s.side === 'home' ? nearest(st) : st.home, t = foe && st.ships[foe]; if (!num || !t) return [];
  const gap = (s.side === 'home' ? t : s).gap ?? 200, v = speedOf(s), held = !!(s.grap && t.grap), out = [], crew = s.hands >= 2;
  const m = s.mounts.find(x => !x.used), k = m && MOUNTS[m.k], shots = num.shots > 0 && crew && m;
  const nearer = held ? gap : Math.max(0, gap - v), to = x => held ? gap : Math.max(gap - v, Math.min(gap + v, x));
  const can = g => shots && g <= k.far, aim = g => can(g) ? 'fire' : crew ? 'brace' : 'none', does = g => can(g) ? `and fire the ${k.label.toLowerCase()}` : crew ? 'and brace' : '';
  const add = (icon, n, why, g, act) => out.push({ icon, t: n, s: why, gap: Math.round(g), act });
  if (s.cond === 'disabled') { if (num.bundles > 0 && crew && !s.stable) add('🪵', 'Fight the flooding', 'All hands below with planks and tar', gap, 'patch'); add('🌊', 'Drift', 'Nothing left to do but hold on', gap, 'none'); return out; }
  const close = nearer <= 15 ? Math.min(gap, 10) : nearer, best = to(Math.min(gap, 100)), run = to(gap + v);
  add('🏴‍☠️', gap <= 15 ? `Stay alongside ${does(gap)}` : close <= 15 ? `Come alongside ${does(close)}` : `Close in ${does(close)}`, gap <= 15 ? 'Close enough to board' : `${gap} ft down to ${Math.round(close)} ft${close <= 15 ? ': close enough to board' : ''}`, close, aim(close));
  if (!held && best !== close) add('🎯', `Keep our distance ${does(best)}`, `Hold at ${Math.round(best)} ft`, best, aim(best));
  if (!held) add('💨', 'Break away', `Run: ${gap} ft out to ${Math.round(run)} ft`, run, can(run) && run <= k.near ? 'fire' : crew ? 'brace' : 'none');
  if (num.hull < num.max * 0.6 && !num.patched && num.bundles > 0 && crew) add('🔨', 'Hold course and patch the hull', `${num.bundles} repair bundle${num.bundles === 1 ? '' : 's'} left`, gap, 'patch');
  add('🛡', 'Hold course and brace', 'The next hit that bites does 10 less', gap, crew ? 'brace' : 'none');
  if (s.side === 'foe' && num.hull <= Math.max(20, num.max / 4)) out.sort((a, b) => (b.icon === '💨') - (a.icon === '💨'));
  return out;
}
// The dice a ship's play needs before it happens: the crew's roll, or null. (A shot is told by st.shot, after she moved.)
export function crewRoll(st, sec, id, o) {
  const s = st.ships[id];
  if (o.act === 'patch') return { kind: 'patch', expr: '1d20' + sgn(2 + s.q), label: `${s.name}: repairs`, mode: 'normal' };
  return null;
}
// roll = { total, nat } for crewRoll. Returns the weapon to fire next, if that is her play.
export function sail(st, sec, id, o, roll) {
  const s = st.ships[id], other = s.side === 'home' ? nearest(st) : st.home, foe = s.side === 'home' ? other : id, F = st.ships[foe], num = hullOf(st, sec, id), was = F?.gap ?? 0, out = { moves: [] };
  if (F && o.gap !== was) {
    const v = speedOf(s), g = Math.max(was - v, Math.min(was + v, Math.max(0, o.gap))); out.moves.push(mv(st, foe, g));
    log(st, g < was ? pick([`${s.name} surges in, closing to ${F.gap} feet!`, `Sails crack full. ${s.name} cuts the gap to ${F.gap} feet.`]) : `${s.name} heels over and runs. ${F.gap} feet between you.`, 'move', [{ f: 'sail', s: id }]);
  }
  const c = crewRoll(st, sec, id, o), V = { a: 'the crew', t: st.ships[other]?.name, s: s.name };
  if (o.act === 'fire') out.fire = nextGun(guns(st, sec, id, other).filter(g => !g.used))?.m || null;
  else if (c?.kind === 'patch' && roll) {
    num.bundles--; const ok = roll.total >= 13;
    if (s.cond === 'disabled') { if (ok) s.stable = true; log(st, say(ok ? 'stable' : 'stableMiss', V), 'say', [{ f: 'mend', s: id }]); }
    else { const got = Math.min(ok ? 10 : 5, num.max - num.hull); num.hull += got; num.patched = true; s.cond = condOf(num); log(st, `The crew of ${s.name} hammers fresh planks over the damage.`, 'say', [{ f: 'mend', s: id }]); }
  } else if (o.act === 'brace') { s.brace = true; log(st, say('brace', V), 'say', [{ f: 'brace', s: id }]); }
  if (st.battle) st.battle.acted = true;
  return out;
}
// The DM gives the players' ship an order for her crew, at once and outside the turns.
export function command(st, sec, what, foe, roll) {
  const s = homeOf(st), F = foe && st.ships[foe], V = { a: 'the crew', s: s.name, t: F?.name }, fx = f => [{ f, s: st.home, b: foe }];
  if (what === 'brace') { s.brace = true; log(st, say('brace', V), 'good', fx('brace')); }
  if (what === 'aim') { s.aimed = true; log(st, say('aim', { ...V, t: V.t || 'the horizon' }), 'good', fx('lurch')); }
  if (what === 'hook' && F) { s.grap = F.grap = true; log(st, say('hook', V), 'good', fx('hook')); }
  if (what === 'cut') { for (const x of Object.values(st.ships)) x.grap = false; log(st, say('shake', V), 'good', fx('lurch')); }
  if (what === 'patch' && roll) {
    const h = s.num, ok = roll.total >= 13; h.bundles--;
    if (s.cond === 'disabled') { if (ok) s.stable = true; log(st, say(ok ? 'stable' : 'stableMiss', V), ok ? 'good' : 'bad', fx('mend'), { r: roll.total }); }
    else { const got = Math.min(ok ? 10 : 5, h.max - h.hull); h.hull += got; h.patched = true; s.cond = condOf(h); log(st, say(ok ? 'patch' : 'patchMiss', { ...V, n: got }), 'good', fx('mend'), { r: roll.total }); }
  }
}
export const isHit = (c, roll) => roll.nat === 20 || (roll.nat !== 1 && roll.total >= c.ac);

// ------------------------------------------------------------------ the pirates' own turn
// What each pirate does, suggested: crews = [{id, ship}], folk = [{key, ship, hp, n}].
export function pirates(st, sec, crews, folk) {
  const up = folk.filter(p => p.hp > 0), out = [], load = {};
  for (const f of sec.foes || []) {
    if (f.hp <= 0) continue;
    const c = crews.find(x => x.id === f.id); if (!c) continue;
    const from = st.ships[c.ship || f.from], gap = from?.side === 'home' ? (nearest(st) ? st.ships[nearest(st)].gap : 0) : from?.gap ?? 999;
    const near = up.filter(p => p.ship === c.ship).sort((a, b) => (load[a.key] || 0) - (load[b.key] || 0)), far = up.filter(p => p.ship !== c.ship).sort((a, b) => (load[a.key] || 0) - (load[b.key] || 0));
    let d = 'wait', t = null;
    if (f.far && far.length && gap <= f.far && !near.length) { d = 'shoot'; t = far[0].key; }
    else if (near.length) { d = 'melee'; t = near[0].key; }
    else if (gap <= 15 && far.length && !f.far) { d = 'cross'; t = far[0].key; }
    if (t) load[t] = (load[t] || 0) + 1;
    out.push({ foe: f.id, n: f.n, do: d, t, down: d === 'shoot' && gap > (f.near || 0) });
  }
  return out;
}
export function strike(st, f, name, targetKey, hit, dmg, ranged) {
  log(st, hit ? pick([`${f.n} lands a blow on ${name}: ${dmg} damage.`, `${name} takes ${dmg} from ${f.n}!`]) : pick([`${name} turns ${f.n}'s attack aside.`, `${f.n} swings wide of ${name}.`]), hit ? 'bad' : 'good', [{ f: ranged ? 'arrow' : 'melee', a: f.id, b: targetKey, hit: hit ? 1 : 0 }], hit ? { d: dmg } : {});
}
// Pirates lose heart when the ship is nearly gone or two of them are down (told once).
export function wavering(st, sec) {
  if (!st.battle || sec.wavered) return false;
  const low = foesOf(st).some(id => { const h = hullOf(st, sec, id); return h && h.hull <= Math.max(20, h.max * 0.25); }), lost = (sec.foes || []).filter(f => f.hp <= 0).length;
  return low || lost >= 2;
}
