// How the 3D table is drawn on this device: the ⚙️ Graphics box, what it remembers, and a speed test
// that tells what the game room and the picture settings cost on this very computer.
const KEY = '7ds-3d-graphics', QUALITY = { auto: 'Automatic: fits this device', full: 'Finest picture, on any device', light: 'Lightest: no shadows, plainer light' };
// What draws the picture on this device. "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)" -> "Apple M2"
let card = null;
function whoDraws() {
  if (card !== null) return card; card = '';
  try { const gl = document.createElement('canvas').getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info'); card = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* the 3D view itself says so if it can't start */ }
  return card;
}
const NONE = /swiftshader|llvmpipe|software|basic render/i, MODEST = /intel(?!.*\barc\b)/i;
// How to draw here, asked before the view opens: lean = built for modest graphics (such as those inside
// an Intel laptop's processor), or for a device that was too slow the last time.
export function howToDraw() {
  const k = read(), q = k.q in QUALITY ? k.q : 'auto', modest = NONE.test(whoDraws()) || MODEST.test(whoDraws()) || !!k.slow;
  return { q, modest, lean: q === 'light' || (q === 'auto' && modest) };
}
let stay = false; // the box stays open when a choice opens the view afresh
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

// t: { wrap, ui, renderer, how: from howToDraw(), apply(): the settings changed, reopen(): start the view afresh, tryOut({ room, q }): ms for one picture drawn that way }
export function graphics(t) {
  const kept = read(), g = { room: kept.room !== false, q: kept.q in QUALITY ? kept.q : 'auto', show: !!kept.show, slow: !!kept.slow };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ room: g.room, q: g.q, show: g.show, slow: g.slow })); } catch { /* it then lasts until the table is closed */ } };
  g.tooSlow = () => { if (!g.slow) { g.slow = true; save(); } };
  const none = NONE.test(whoDraws());
  const name = (/Renderer: ([^,)]+)/.exec(card)?.[1] || /ANGLE \([^,]+, ([^,)]+)/.exec(card)?.[1] || card).replace(/\s*(Direct3D|OpenGL|\().*$/, '').trim();

  const btn = Object.assign(document.createElement('button'), { className: 'small', textContent: none ? '⚠️ Graphics' : '⚙️ Graphics', title: 'How the table is drawn on this device (nobody else\'s)' });
  btn.dataset.v3 = 'gfx'; btn.setAttribute('aria-expanded', 'false'); t.ui.insertBefore(btn, t.ui.querySelector('.v3d-hint'));
  const box = Object.assign(document.createElement('div'), { className: 'v3d-gfx', hidden: true }), meter = Object.assign(document.createElement('div'), { className: 'v3d-meter', hidden: true });
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Graphics on this device');
  box.innerHTML = `${none ? '<p class="v3d-warn"><b>This browser is not using your graphics card</b>, so everything in 3D is slow. Turn on "Use graphics acceleration when available" in the browser\'s settings and restart it.</p>' : ''}
    <label><input type="checkbox" data-g="room"> 🏰 Game room around the table</label>
    ${Object.entries(QUALITY).map(([k, v]) => `<label><input type="radio" name="v3dq" value="${k}"> ${v}${k === 'auto' && t.how.modest ? ' (lighter drawing, because its graphics are modest)' : ''}</label>`).join('')}
    <label><input type="checkbox" data-g="show"> Show the speed while I play</label>
    <button class="small" data-g="test">Test this computer's speed</button><div data-g="out" aria-live="polite"></div><p class="v3d-note">Only for you, on this device.</p>`;
  t.wrap.append(box, meter);
  const el = k => box.querySelector(`[data-g=${k}]`), radios = [...box.querySelectorAll('[name=v3dq]')];
  const fill = () => { el('room').checked = g.room; el('show').checked = g.show; for (const r of radios) r.checked = r.value === g.q; meter.hidden = !g.show; };
  const changed = () => { save(); fill(); t.apply(); };
  el('room').onchange = e => { g.room = e.target.checked; changed(); }; el('show').onchange = e => { g.show = e.target.checked; meter.textContent = 'Move something to see the speed'; changed(); };
  for (const r of radios) r.onchange = () => { g.q = r.value; save(); if (howToDraw().lean !== t.how.lean) { stay = true; t.reopen(); } else changed(); };
  btn.onclick = () => { stay = false; box.hidden = !box.hidden; btn.setAttribute('aria-expanded', !box.hidden); if (!box.hidden) box.style.top = t.ui.offsetTop + t.ui.offsetHeight + 6 + 'px', box.style.left = t.ui.offsetLeft + 'px'; };
  el('test').onclick = async e => {
    const out = el('out'), b = e.target; b.disabled = true; out.textContent = 'Testing. The view turns by itself for a few seconds.';
    try {
      const rows = [], word = ms => ms <= 16 ? 'smooth' : ms <= 33 ? 'fair' : 'slow';
      for (const [label, how] of [['With the game room', { room: true, q: 'auto' }], ['Without the room', { room: false, q: 'auto' }], ['With the room, finest picture', { room: true, q: 'full' }], ['Lightest, without the room', { room: false, q: 'light' }]]) rows.push([label, await t.tryOut(how)]);
      out.innerHTML = '<table></table><p></p>'; const tb = out.firstChild;
      for (const [label, ms] of rows) { const r = tb.insertRow(); r.insertCell().textContent = label; r.insertCell().textContent = ms < 10 ? ms.toFixed(1) + ' ms' : Math.round(ms) + ' ms'; r.insertCell().textContent = word(ms); }
      out.lastChild.textContent = `Time to draw one picture of this board while it moves; under 16 is smooth. Drawn by: ${name || 'unknown'}.`;
    } catch (x) { out.textContent = 'The test could not finish: ' + x.message; } finally { b.disabled = false; }
  };
  fill(); if (stay) btn.click();

  // The speed while playing: pictures a second and the longest wait between two, over the last second
  // of movement. (A table at rest isn't drawn at all.)
  let last = 0, n = 0, sum = 0, worst = 0;
  g.drawn = (now, going, info) => {
    if (!g.show) return; const d = now - last; last = now; if (!going || d > 1000) return; n++; sum += d; worst = Math.max(worst, d); if (sum < 1000) return;
    meter.textContent = `${Math.round(n * 1000 / sum)} pictures a second · longest wait ${Math.round(worst)} ms · ${info.render.calls} parts · ${(info.render.triangles / 1e6).toFixed(2)} million triangles · sharpness ${t.renderer.getPixelRatio().toFixed(1)}`; n = sum = worst = 0;
  };
  return g;
}
