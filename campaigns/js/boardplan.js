// A board described in words and numbers: what kind of ground, where the water, roads and hills are,
// which pieces stand where. The GM assistant writes one, and this file reads and checks it. Places are
// counted in squares from the top left corner. It knows nothing of the page or the campaign, because
// the GM assistant carries an unchanged copy of this file and of boardpaint.js.
export const GROUNDS = ['grass', 'dirt', 'sand', 'mud', 'rock', 'cave', 'snow', 'ice', 'cobble', 'stone', 'planks', 'wall', 'water', 'lava'];
const SAME = { sea: 'water', ocean: 'water', river: 'water', lake: 'water', shallows: 'water', deep: 'water', earth: 'dirt', path: 'dirt', beach: 'sand', desert: 'sand', swamp: 'mud', marsh: 'mud', cliff: 'rock', mountain: 'rock', cavern: 'cave', street: 'cobble', cobbles: 'cobble', cobblestone: 'cobble', slabs: 'stone', tiles: 'stone', floor: 'stone', marble: 'stone', wood: 'planks', deck: 'planks', dock: 'planks', meadow: 'grass', field: 'grass', forest: 'grass' };
export const BUILT = { cobble: 1, stone: 1, planks: 1, wall: 1 }; // laid by hand: straight, sharp edges
export const WATER = -0.75, LOW = -3, HIGH = 4, MOST = { areas: 60, pieces: 90, people: 40 };
const LEVEL = { water: WATER, lava: -0.3, wall: 1.6 }; // how high a ground lies when nobody says
const AFLOAT = /\bships?\b|boat|pier|bridge|boardwalk|buoy|kelp|coral|sea |stilts|float|clam|raft|swimmer|reef|whale|iceberg|mangrove|reeds|dry dock|^creature/i;
const STAND_ON = /interior|^ship\b|\bpier\b|bridge|boardwalk|^stairs - (going up|wooden|landing|rock|plank|porch|corner|curved|two|grand|crumbling)|dock$|quay/i;

const num = (v, a, b, or) => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && isFinite(n) ? Math.max(a, Math.min(b, n)) : or; };
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
const nums = a => Array.isArray(a) && a.every(v => typeof v === 'number' && isFinite(v));
const round = v => Math.round(v * 100) / 100;

// Finds the design in what was pasted: the JSON itself, or a whole answer with it inside.
export function readPlan(raw) {
  const s = String(raw || ''), from = s.indexOf('{'), to = s.lastIndexOf('}');
  if (from < 0 || to < from) throw new Error('There is no board in this text.');
  const body = s.slice(from, to + 1);
  for (const fix of [t => t, t => t.replace(/,(\s*[}\]])/g, '$1'), t => t.replace(/[“”]/g, '"').replace(/,(\s*[}\]])/g, '$1')]) try { return JSON.parse(fix(body)); } catch { /* a comma too many and curly quotes are common slips: try without */ }
  throw new Error('This board has a mistake in it and can’t be read. Ask for it again.');
}

// → { plan, notes }: every number inside its limits, and what was left out or looks wrong.
// models(name) gives { name, size } for a piece that exists, else null; leave it out to take every name.
export function checkPlan(d, models = null) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('There is no board in this text.');
  const notes = [], sq = d.squares || d.size || [], W = Math.round(num(sq[0], 6, 60, 24)), H = Math.round(num(sq[1], 6, 60, 16));
  const ground = v => { const g = text(v, 30).toLowerCase(); return GROUNDS.includes(g) ? g : SAME[g] || ''; };
  const plan = { name: text(d.name, 80) || 'New board', squares: [W, H], ground: ground(d.ground) || 'grass', areas: [], pieces: [], people: [], party: null };
  const X = v => round(num(v, 0, W, 0)), Y = v => round(num(v, 0, H, 0)), list = v => Array.isArray(v) ? v : [];
  for (const a of list(d.areas).slice(0, MOST.areas)) {
    const g = ground(a?.ground); if (!g) { notes.push(`Left out an area: there is no ground called “${text(a?.ground, 30)}”.`); continue; }
    const o = { ground: g }, edge = v => round(num(v, -20, 80, 0)), pts = p => list(p).filter(q => nums(q) && q.length === 2).slice(0, 60).map(q => q.map(edge));
    if (nums(a.box) && a.box.length === 4) { const [x0, y0, x1, y1] = a.box.map(edge); o.box = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]; }
    else if (nums(a.circle) && a.circle.length === 3) o.circle = [edge(a.circle[0]), edge(a.circle[1]), round(num(a.circle[2], 0.2, 60, 1))];
    else if (pts(a.path).length > 1) { o.path = pts(a.path); o.wide = round(num(a.wide ?? a.width, 0.2, 40, g === 'wall' ? 0.5 : 2)); }
    else if (pts(a.shape).length > 2) o.shape = pts(a.shape);
    else { notes.push(`Left out an area of ${g} that has no place.`); continue; }
    if (a.height != null) o.height = round(num(a.height, LOW, HIGH, 0));
    if (a.edge === 'steep' || a.edge === 'soft') o.edge = a.edge;
    plan.areas.push(o);
  }
  const missing = new Set(), wet = new Set(), away = [];
  const inside = (x, y, name) => { if (num(x, 0, W, null) == null || num(y, 0, H, null) == null) return false; if (x < -1 || y < -1 || x > W + 1 || y > H + 1) { away.push(name); return false; } return true; };
  for (const p of list(d.pieces).slice(0, MOST.pieces)) {
    const [model, x, y, turn, more] = Array.isArray(p) ? p : [p?.model, ...(p?.at || [p?.x, p?.y]), p?.turn, p], name = text(model, 120), m = models ? models(name) : { name };
    if (!name) continue; if (!m) { missing.add(name); continue; } if (!inside(x, y, m.name)) continue;
    const o = { model: m.name, x: X(x), y: Y(y), turn: round((num(turn, -3600, 3600, 0) % 360 + 360) % 360) % 360 }, k = num(more?.size, 0.2, 60, 0) || m.size;
    if (k) o.size = round(k);
    o.lift = round(num(more?.lift, -5, 10, /^ship - /i.test(m.name) ? -0.3 : 0)); o.solid = typeof more?.solid === 'boolean' ? more.solid : STAND_ON.test(m.name); if (more?.hidden) o.hidden = true;
    if (!AFLOAT.test(m.name) && !o.lift && groundAt(plan, o.x, o.y).wet && !plan.pieces.some(q => q.solid && Math.hypot(q.x - o.x, q.y - o.y) < (q.size || 4) / 2)) wet.add(m.name);
    plan.pieces.push(o);
  }
  let left = MOST.people;
  for (const p of list(d.people)) {
    const spots = nums(p?.at) && p.at.length === 2 ? [p.at] : list(p?.at).filter(q => nums(q) && q.length === 2), name = text(p?.name, 50) || 'Someone', m = p?.model ? models ? models(text(p.model, 120)) : { name: text(p.model, 120) } : null;
    if (p?.model && !m) missing.add(text(p.model, 120));
    const at = spots.filter(([x, y]) => inside(x, y, name)).slice(0, left).map(([x, y]) => [X(x), Y(y)]); if (!at.length) continue; left -= at.length;
    const o = { name, model: m?.name || '', kind: ['npc', 'friend', 'bystander'].includes(p.kind) ? 'npc' : 'monster', size: round(num(p.size, 0.25, 10, 0) || Math.max(1, Math.min(10, m?.size || 1))), at };
    if (text(p.seen_as, 50)) o.seen_as = text(p.seen_as, 50);
    // What it takes to fight them. With it the board is an encounter, which the DM can run in one tap.
    const t = p.stats, f = String(t?.cr ?? '').split('/'), cr = f[1] ? num(f[0] / f[1], 0, 30, null) : num(t?.cr, 0, 30, null);
    if (t && typeof t === 'object' && num(t.hp, 1, 2000, 0)) o.stats = { ac: Math.round(num(t.ac, 1, 40, 10)), hp: Math.round(num(t.hp, 1, 2000, 1)), init: Math.round(num(t.init, -10, 20, 0)), cr, text: String(t.text ?? '').slice(0, 4000).trim() };
    plan.people.push(o);
  }
  if (nums(d.party) && d.party.length === 2) { plan.party = [X(d.party[0]), Y(d.party[1])]; if (groundAt(plan, ...plan.party).wet && !plan.pieces.some(q => q.solid && Math.hypot(q.x - plan.party[0], q.y - plan.party[1]) < (q.size || 4) / 2)) notes.push('The party starts in the water.'); }
  if (missing.size) notes.push(`Not among your pieces, so left out: ${[...missing].join(', ')}.`);
  if (away.length) notes.push(`Placed outside the board, so left out: ${[...new Set(away)].join(', ')}.`);
  if (wet.size) notes.push(`Standing in water: ${[...wet].join(', ')}.`);
  for (const [k, what] of [['areas', 'areas'], ['pieces', 'pieces']]) if (list(d[k]).length > MOST[k]) notes.push(`Only the first ${MOST[k]} ${what} are used.`);
  if (list(d.people).reduce((n, p) => n + (nums(p?.at) ? 1 : list(p?.at).length), 0) > MOST.people) notes.push(`Only the first ${MOST.people} people are used.`);
  return { plan, notes };
}

// Finds a piece by its name among those there are ([{ name, … }]): the same name, else the name without
// its folder, else the shortest one that has all the words.
export function pieceFinder(list) {
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim(), bare = s => plain(s.replace(/^.{1,40}? - (?=.)/, ''));
  const whole = new Map(), short = new Map(); for (const m of list) { whole.set(plain(m.name), m); if (!short.has(bare(m.name))) short.set(bare(m.name), m); }
  return name => {
    const n = plain(name), words = bare(name).split(' ').filter(w => w.length > 2);
    return whole.get(n) || short.get(n) || short.get(bare(name)) || (words.length ? list.filter(m => { const has = plain(m.name).split(' '); return words.every(w => has.includes(w)); }).sort((a, b) => a.name.length - b.name.length)[0] : null) || null;
  };
}

// ---------------------------------------------------------------- the shape of the ground
// How far a spot is from an area's edge, in squares: less than 0 is inside.
export function away(a, x, y) {
  if (a.box) { const [x0, y0, x1, y1] = a.box, dx = Math.max(x0 - x, x - x1), dy = Math.max(y0 - y, y - y1); return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); }
  if (a.circle) return Math.hypot(x - a.circle[0], y - a.circle[1]) - a.circle[2];
  const p = a.path || a.shape, n = p.length; let near = Infinity, within = false;
  for (let i = a.path ? 1 : 0, j = a.path ? 0 : n - 1; i < n; j = i++) {
    const [ax, ay] = p[j], [bx, by] = p[i], ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
    near = Math.min(near, (x - ax - ex * t) ** 2 + (y - ay - ey * t) ** 2);
    if (ay > y !== by > y && x < ex * (y - ay) / (by - ay) + ax) within = !within;
  }
  near = Math.sqrt(near); return a.path ? near - a.wide / 2 : within ? -near : near;
}
// The height an area is brought to. One that says nothing keeps the land as it lies, but over water it
// is dry land, a bank or a deck.
export const levelOf = (a, was, wet) => a.height ?? LEVEL[a.ground] ?? (wet ? 0 : was);
export const slopeOf = (a, rise) => a.edge === 'steep' || (a.edge !== 'soft' && BUILT[a.ground]) ? 0.12 : a.edge === 'soft' ? Math.max(1, Math.abs(rise) * 2.2) : Math.max(0.6, Math.abs(rise) * 1.1);
export function groundAt(plan, x, y) {
  let g = plan.ground, h = LEVEL[g] ?? 0;
  for (const a of plan.areas) { if (away(a, x, y) > 0) continue; h = levelOf(a, h, g === 'water'); g = a.ground; }
  return { ground: g, height: h, wet: g === 'water' };
}

export const isFight = plan => plan.people.some(p => p.stats && p.kind === 'monster');
// A short name for a design: the same design always has the same one.
export async function markOf(d) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(d))))].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join(''); }

// ---------------------------------------------------------------- as a link
// The design travels in the part of an address after the #, which browsers never send to a server.
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function toLink(plan) {
  const b = await through(new TextEncoder().encode(JSON.stringify(plan)), new CompressionStream('deflate-raw')); let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function fromLink(code) {
  try {
    if (!/^[\w-]{10,60000}$/.test(code)) throw 0;
    const s = new TextDecoder().decode(await through(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')));
    return JSON.parse(s);
  } catch { throw new Error('This board link is broken or cut short. Copy the board from the GM assistant and paste it in the Boards list instead.'); }
}
