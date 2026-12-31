// Drawing on the map: drag, and everyone at the table sees the line, so a player can show what they mean.
// The live service counts a message once for the sender and once for each window that gets it, and
// everyone on the site shares its limit. So a line is sent once, whole, when it is let go, and quick
// scribbles go together, at most one message a second. Nothing is saved: a person's drawing stays
// for a while after their last line, then fades.
export const STAY = 20e3, FADE = 1500;
const LINES = 60;    // lines one person can have on the map
const SPOTS = 100;   // spots in one line
const AT_ONCE = 12;  // lines in one message
const ok = v => typeof v === 'number' && v >= 0 && v <= 1;
const r4 = v => Math.round(v * 1e4) / 1e4;

// The same line with fewer spots: those that hardly bend it are left out. p: [[x, y], …]
export function tidy(p, most = SPOTS) {
  const off = ([x, y], [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
  for (let slack = 0.001; ; slack *= 1.6) {
    const keep = new Set([0, p.length - 1]), todo = [[0, p.length - 1]];
    while (todo.length) {
      const [a, b] = todo.pop(); let far = slack, at = 0;
      for (let i = a + 1; i < b; i++) { const d = off(p[i], p[a], p[b]); if (d > far) { far = d; at = i; } }
      if (at) { keep.add(at); todo.push([a, at], [at, b]); }
    }
    if (keep.size <= most) return [...keep].sort((a, b) => a - b).map(i => [r4(p[i][0]), r4(p[i][1])]);
  }
}
// Lines from somebody else, with whatever makes no sense left out.
export function readLines(s) {
  return (Array.isArray(s) ? s : []).slice(0, AT_ONCE).map(l => (Array.isArray(l) ? l : []).slice(0, SPOTS).filter(p => Array.isArray(p) && ok(p[0]) && ok(p[1])).map(p => [p[0], p[1]])).filter(l => l.length > 1);
}

// spot(x, y): the place on the board under a point of the screen ({ x, y, b }), or null off the map.
// who(): { u, name, color }. gap(): the least time between two messages. changed(): draw them again.
export function drawings({ spot, send, who, gap, changed }) {
  let lines = [], live = null, wait = [], waitT = 0, sent = -1e9, tick = 0, n = 0;
  const count = () => { tick ||= setInterval(() => {
    const now = Date.now(), was = lines.length; let news = false;
    lines = lines.filter(l => l.until > now); for (const l of lines) if (!l.bye && l.until - now < FADE) l.bye = news = true;
    if (!lines.length) { clearInterval(tick); tick = 0; }
    if (news || lines.length !== was) changed();
  }, 250); };
  // A person's lines go together, so a new one keeps the earlier ones a while longer.
  const put = (me, b, all) => {
    const until = Date.now() + STAY; lines = lines.filter(l => l.u !== me.u || l.b === b);
    for (const p of all) lines.push({ ...me, id: ++n, b, p });
    const mine = lines.filter(l => l.u === me.u), old = new Set(mine.slice(0, -LINES)); lines = lines.filter(l => !old.has(l));
    for (const l of mine) { l.until = until; l.bye = false; } count(); changed();
  };
  const flush = () => { clearTimeout(waitT); waitT = 0; if (!wait.length) return; const b = wait[0].b, now = wait.filter(l => l.b === b).slice(0, AT_ONCE); wait = wait.filter(l => !now.includes(l)); sent = Date.now(); send({ ...who(), b, s: now.map(l => l.p) }); if (wait.length) waitT = setTimeout(flush, gap()); };
  const add = e => { const s = spot(e.clientX, e.clientY); if (!s || s.b !== live.b) return; const [x, y] = live.p.at(-1); if (s.x === x && s.y === y) return; live.p.push([s.x, s.y]); if (live.p.length > 3000) live.p = tidy(live.p, 1000); changed(); };
  const move = e => { if (!live || e.pointerId !== live.pid) return; if (!live.on && Math.hypot(e.clientX - live.cx, e.clientY - live.cy) < 6) return; live.on = true; live.last = e; if (e.timeStamp - live.t < 16) return; live.t = e.timeStamp; add(e); };
  const quit = () => { live = null; for (const [k, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', cancel]]) removeEventListener(k, f, true); };
  function up(e) {
    if (!live || e.pointerId !== live.pid) return;
    if (live.on) add(live.last); const l = live; quit();
    if (!l.on || l.p.length < 2) return changed();
    const p = tidy(l.p); put(who(), l.b, [p]); wait.push({ b: l.b, p });
    const left = gap() - (Date.now() - sent); if (left <= 0) flush(); else waitT ||= setTimeout(flush, left);
  }
  function cancel(e) { if (!live || (e && e.pointerId !== live.pid)) return; quit(); changed(); }
  return {
    down(e) {
      if (live) return; const s = spot(e.clientX, e.clientY); if (!s) return;
      live = { pid: e.pointerId, cx: e.clientX, cy: e.clientY, t: 0, on: false, b: s.b, p: [[s.x, s.y]] };
      for (const [k, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', cancel]]) addEventListener(k, f, true);
    },
    cancel: () => cancel(),
    heard(m) {
      if (!m || typeof m.u !== 'string' || typeof m.b !== 'string') return;
      if (m.clear) { lines = lines.filter(l => m.clear !== 'all' && l.u !== m.u); return changed(); }
      const all = readLines(m.s); if (all.length) put({ u: m.u, name: String(m.name || '').slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#2b6cb0' }, m.b, all);
    },
    // Wipes this person's lines, or everybody's, for the whole table.
    clear(all, b) { const { u } = who(); wait = []; lines = lines.filter(l => !all && l.u !== u); send({ u, b, clear: all ? 'all' : 'mine' }); changed(); },
    // What to draw on board b now. The line being drawn has no id yet, because it still changes.
    on: b => { const l = lines.filter(x => x.b === b); if (live?.on && live.b === b && live.p.length > 1) l.push({ ...who(), id: 0, b, p: live.p }); return l; },
    close() { quit(); clearInterval(tick); clearTimeout(waitT); tick = 0; lines = []; wait = []; },
  };
}
// Each person's name stands once, at the end of their newest line.
export const named = lines => new Map(lines.map(l => [l.u, l]));
