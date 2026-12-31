// Live pointers: while someone holds F (or 👉 Point), the rest of the table sees where they point.
// The live service counts every message once for the sender and once for each window that gets it, and
// everyone on the site shares its limit. So a pointer speaks up about once a second, and each time sends
// the whole way it went since the last time. The others draw it going that same way, about a second
// behind, so a circle around a door still looks like a circle.
const TICK = 80;     // how often the way is noted down
const STILL = 3000;  // a pointer held still says so this often, or the others would take it for gone
const MOST = 40;     // spots in one message
const ok = v => typeof v === 'number' && v >= 0 && v <= 1;
const r4 = v => Math.round(v * 1e4) / 1e4;

// The sender. spot(x, y): the place on the board under a point of the screen ({ x, y, b }), or null.
// gap(): the least time between two messages. shown(p): told when pointing starts and (null) ends.
export function pointing({ spot, send, gap, shown }) {
  const why = new Set(); // what is held down: the key, a finger or the mouse button
  let at = null, timer = 0, now = null, seen = 0, sent = 0, way = [];
  const say = more => { sent = performance.now(); send({ x: now.x, y: now.y, b: now.b, path: way, ...more }); way = []; };
  const end = () => { if (!now) return; say({ gone: true }); now = null; shown(null); };
  function look() {
    const s = why.size && at ? spot(at.x, at.y) : null, t = performance.now();
    if (!s) return end();
    const p = { x: r4(s.x), y: r4(s.y), b: s.b };
    if (now && now.b !== p.b) end();
    if (!now) { now = p; seen = t; way = []; shown(p); return say(); }
    if (p.x !== now.x || p.y !== now.y) { way.push([p.x, p.y, Math.round(Math.min(500, t - seen))]); if (way.length > MOST) way.shift(); now = p; }
    seen = t;
    if (t - sent >= (way.length ? gap() : STILL)) say();
  }
  return {
    on: () => why.size > 0,
    start(k) { why.add(k); timer ||= setInterval(look, TICK); look(); },
    stop(k) { if (k === undefined) why.clear(); else why.delete(k); if (why.size) return; clearInterval(timer); timer = 0; end(); },
    // Where the mouse or finger is on the screen; null once it leaves the map.
    at(x, y) { at = x === null ? null : { x, y }; },
  };
}

// The viewer. A message turns into the spots still to go through; step() moves the pointer along them.
export function heard(c, msg, t) {
  const way = (Array.isArray(msg.path) ? msg.path : []).slice(-MOST).filter(p => Array.isArray(p) && ok(p[0]) && ok(p[1])).map(p => [p[0], p[1], Math.max(0, Math.min(500, +p[2] || 0))]);
  if (!c || (c.ending && !msg.gone)) { // someone starts to point
    if (msg.gone || !ok(msg.x) || !ok(msg.y)) return c || null;
    const [x, y] = way[0] || [msg.x, msg.y];
    c = { x, y, way: [], born: t, done: t };
  }
  if (!way.length && !msg.gone && ok(msg.x) && ok(msg.y) && (msg.x !== c.x || msg.y !== c.y) && !c.way.length) way.push([msg.x, msg.y, 200]);
  const all = c.way.concat(way), sum = l => l.reduce((n, p) => n + p[2], 0);
  // Behind by more than this message: go a little faster, so as not to fall further back.
  return Object.assign(c, { way: all, rate: way.length ? Math.max(1, sum(all) / Math.max(250, sum(way))) : c.rate || 1, ending: !!msg.gone });
}
// Moves c on by ms. False once it is over and has been seen long enough.
export function step(c, ms, t) {
  let left = ms * c.rate;
  while (c.way.length) {
    const p = c.way[0];
    if (p[2] > left) { c.x += (p[0] - c.x) * left / p[2]; c.y += (p[1] - c.y) * left / p[2]; p[2] -= left; break; }
    left -= p[2]; [c.x, c.y] = p; c.way.shift(); c.done = t;
  }
  return !(c.ending && !c.way.length && t - c.born > 900 && t - c.done > 250);
}
