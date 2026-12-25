// The game room around the 3D tabletop: the board lies on a gaming table in a room with a medieval
// hall on the left, a gaming den in the middle and a science-fiction lab on the right. table3d.js opens one and
// tells it the size of the board. It is only a picture: nothing here can be clicked or moved.
//
// It is built to cost very little. The light is worked out once and painted into the corners of
// every shape, shapes that share a surface are joined into one, and nothing here casts live shadows.
// Each wall (with what stands along it) is left out while the camera is behind it, so the room never
// gets between a person and the board.
//
// Lengths are in units of the board: the board is 100 wide, and one foot of the room is 16.
const FLOOR = -44, CEIL = 112, X = 190, BACK = -165, FRONT = 180, SPLIT = 62; // SPLIT: where the three parts of the back wall meet
const RIM = 19; // table around the board

// ---------------------------------------------------------------- pictures (posters, screens, signs)
// One sheet holds them all. Each has a place [x, y, w, h] on a 2048 sheet.
const ART = {
  castle: [0, 0, 400, 600], space: [400, 0, 1000, 500], tv: [1400, 0, 640, 360], rug: [0, 600, 720, 720],
  banner1: [720, 520, 220, 460], banner2: [940, 520, 220, 460], poster1: [1160, 520, 260, 380], poster2: [1420, 380, 260, 380], poster3: [1690, 380, 260, 380],
  arcade1: [1160, 910, 240, 200], arcade2: [1410, 780, 240, 200], arcade3: [1660, 780, 240, 200], marq1: [1410, 990, 240, 64], marq2: [1660, 990, 240, 64], marq3: [1410, 1060, 240, 64],
  holo1: [720, 990, 420, 260], code: [1160, 1130, 300, 220], chart: [0, 1330, 460, 330], pinball: [1480, 1130, 200, 340], door: [470, 1330, 240, 480], hatch: [1690, 1060, 340, 440],
  games: [720, 1260, 420, 420], parch: [0, 1670, 300, 220], tablet: [310, 1670, 150, 220], shield: [1160, 1360, 300, 330], mat: [720, 1690, 500, 340], tapestry: [1230, 1700, 560, 340],
};
const GLOW = { neon: [0, 0, 640, 200], d20: [0, 210, 300, 300], halo: [310, 210, 200, 200], flame: [520, 210, 120, 200], pad: [650, 0, 360, 220], ring: [650, 230, 300, 300], word: [0, 520, 640, 130], sword: [0, 660, 640, 60], grid: [650, 540, 360, 360], heart: [320, 420, 200, 90] };

function seeded(s) { return () => { s = (s * 16807) % 2147483647; return (s & 0xfffff) / 0x100000; }; }
const sheet = (w, h = w) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); return [c, c.getContext('2d')]; };

function paintArt() {
  const [cv, g] = sheet(2048), rnd = seeded(77);
  const on = (n, f) => { const [x, y, w, h] = ART[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const grad = (w, h, ...cs) => { const q = g.createLinearGradient(0, 0, 0, h); cs.forEach((c, i) => q.addColorStop(i / (cs.length - 1), c)); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  const text = (s, x, y, px, c, font = 'Cinzel, Georgia, serif', weight = 700, max) => { g.font = `${weight} ${px}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x, y, max); };
  const pixels = (rows, x, y, s, cs) => rows.forEach((r, j) => [...r].forEach((k, i) => { if (cs[k]) fill(cs[k], x + i * s, y + j * s, s, s); }));
  const die = (x, y, r, line, face, n = '20') => {
    const p = i => [x + r * Math.sin(i * Math.PI / 3), y - r * Math.cos(i * Math.PI / 3)], t = i => [x + r * 0.56 * Math.sin(i * Math.PI * 2 / 3), y - r * 0.56 * Math.cos(i * Math.PI * 2 / 3)];
    if (face) poly(face, ...[0, 1, 2, 3, 4, 5].flatMap(p));
    g.strokeStyle = line; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(...p(i)); for (let i = 0; i <= 3; i++) g[i ? 'lineTo' : 'moveTo'](...t(i));
    for (const [a, b] of [[0, 0], [0, 1], [0, 5], [1, 1], [1, 2], [1, 3], [2, 3], [2, 4], [2, 5]]) { g.moveTo(...t(a)); g.lineTo(...p(b)); } g.stroke();
    if (n) text(n, x, y + r * 0.04, r * 0.42, line);
  };
  // medieval
  on('castle', (w, h) => { // night outside, seen through an arched window
    grad(w, h, '#0c1840', '#27407c', '#7a6ba0'); for (let i = 0; i < 70; i++) dot(rnd() * w, rnd() * h * 0.6, 0.8 + rnd() * 1.4, '#fff'); dot(290, 130, 46, '#fdf6d8'); dot(278, 120, 8, '#e4dbb6'); dot(304, 146, 6, '#e4dbb6');
    poly('#2a3260', 0, 430, 90, 340, 180, 420, 270, 320, 400, 430, 400, 600, 0, 600);
    for (const [x, y, a, b] of [[90, 300, 60, 300], [150, 360, 130, 240], [270, 270, 56, 330], [185, 240, 50, 200]]) { fill('#121836', x, y, a, b); for (let i = 0; i < a; i += 16) fill('#121836', x + i, y - 9, 9, 10); fill('#ffcf6b', x + a / 2 - 4, y + 34, 8, 16); }
    poly('#121836', 180, 232, 210, 170, 240, 232); poly('#121836', 262, 262, 298, 190, 332, 262); poly('#0b1028', 0, 540, 200, 490, 400, 540, 400, 600, 0, 600);
    g.strokeStyle = '#1b1512'; g.lineWidth = 9; for (const x of [133, 267]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 120; y < h; y += 120) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  for (const [n, a, b, sign] of [['banner1', '#7d1420', '#4e0a14', 'crown'], ['banner2', '#163a6b', '#0b2145', 'sword']]) on(n, (w, h) => {
    grad(w, h, a, b); g.strokeStyle = '#d9a93f'; g.lineWidth = 9; g.strokeRect(13, 13, w - 26, h - 26); g.lineWidth = 2; g.strokeRect(25, 25, w - 50, h - 50);
    const c = '#e6bd57', x = w / 2; dot(x, 225, 74, '#00000040'); g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.arc(x, 225, 74, 0, 7); g.stroke();
    if (sign === 'crown') { poly(c, x - 46, 255, x - 54, 190, x - 24, 220, x, 178, x + 24, 220, x + 54, 190, x + 46, 255); for (const d of [-54, 0, 54]) dot(x + d, d ? 188 : 176, 7, '#f6dd8c'); }
    else { poly(c, x - 6, 170, x, 156, x + 6, 170, x + 6, 262, x - 6, 262); fill(c, x - 32, 250, 64, 9); fill(c, x - 4, 258, 8, 28); dot(x, 290, 8, c); }
    for (let i = 0; i < 5; i++) poly('#d9a93f', 34 + i * 38, h - 58, 53 + i * 38, h - 90, 72 + i * 38, h - 58);
  });
  on('tapestry', (w, h) => { // a dragon over the hills
    grad(w, h, '#37221c', '#6b3a22', '#8a5a2c'); poly('#3f3a22', 0, 250, 140, 190, 300, 250, 430, 200, 560, 250, 560, 340, 0, 340); dot(430, 90, 40, '#e8b95a');
    g.strokeStyle = '#1c2f26'; g.lineCap = 'round'; const s = (lw, ...p) => { g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); g.bezierCurveTo(...p.slice(2)); g.stroke(); };
    s(34, 190, 190, 250, 235, 320, 210, 350, 160); s(22, 350, 160, 370, 110, 330, 90, 310, 70); s(20, 190, 190, 140, 160, 110, 210, 60, 240); s(9, 60, 240, 40, 250, 30, 230, 24, 214);
    poly('#1c2f26', 318, 58, 262, 66, 250, 84, 300, 92, 330, 84); poly('#1c2f26', 316, 60, 346, 34, 334, 74); poly('#2c4a38', 240, 200, 150, 60, 210, 90, 236, 50, 268, 96, 312, 74, 316, 190); g.strokeStyle = '#1c2f26'; s(4, 280, 200, 240, 140, 230, 90, 236, 52); s(4, 300, 196, 290, 140, 290, 100, 312, 76); dot(292, 74, 4, '#ffd75e');
    poly('#f0a02c', 250, 80, 170, 74, 120, 96, 176, 104, 140, 122, 200, 110, 252, 90); poly('#ffe07a', 250, 82, 196, 82, 170, 96, 206, 98, 252, 89);
    g.strokeStyle = '#d9a93f'; g.lineWidth = 12; g.strokeRect(8, 8, w - 16, h - 16); for (let i = 18; i < w; i += 22) dot(i, 8, 3, '#7d1420'), dot(i, h - 8, 3, '#7d1420');
  });
  on('shield', (w, h) => { fill('#7d1420', 0, 0, w, h); poly('#e6e0cf', w / 2, 0, w, 0, w, h / 2, w / 2, h / 2); poly('#e6e0cf', 0, h / 2, w / 2, h / 2, w / 2, h, 0, h); g.strokeStyle = '#d9a93f'; g.lineWidth = 16; g.strokeRect(6, 6, w - 12, h - 12); });
  on('parch', (w, h) => { fill('#dcc48f', 0, 0, w, h); for (let i = 0; i < 60; i++) dot(rnd() * w, rnd() * h, rnd() * 14, '#b8965218'); g.strokeStyle = '#6b4a24'; g.lineWidth = 3; g.beginPath(); g.ellipse(100, 90, 56, 34, 0.4, 0, 7); g.moveTo(236, 150); g.ellipse(206, 150, 34, 26, 0, 0, 7); g.stroke(); g.setLineDash([8, 6]); g.beginPath(); g.moveTo(110, 110); g.quadraticCurveTo(140, 180, 200, 150); g.stroke(); g.setLineDash([]); text('✕', 204, 150, 30, '#a01c1c'); });
  // gaming
  on('tv', (w, h) => { // a side-scrolling sea game
    grad(w, h, '#2b1a5e', '#c2447e', '#ffb25c'); dot(480, 200, 62, '#ffe9a0'); for (let i = 0; i < 4; i++) fill('#e8708a', 410, 206 + i * 16, 140, 4 + i * 1.6);
    for (let i = 0; i < 40; i++) { const y = 262 + Math.floor(rnd() * 10) * 10; fill(rnd() < 0.5 ? '#3c57b0' : '#2a3c8c', Math.floor(rnd() * 64) * 10 - 20, y, 60, 10); } g.globalCompositeOperation = 'destination-over'; g.globalCompositeOperation = 'source-over'; fill('#24357f', 0, 262, w, 100); for (let i = 0; i < 60; i++) fill(['#3c57b0', '#4f79d1', '#1c2968'][i % 3], Math.floor(rnd() * 64) * 10, 262 + Math.floor(rnd() * 10) * 10, 30 + 10 * (i % 4), 5);
    pixels(['.......m......', '.....wwmww....', '....wwwmwww...', '...wwwwmwwww..', '...wwswmwsww..', '....wwwmwww...', '.......m......', 'b......m.....b', 'bbbbbbbbbbbbbb', '.byybbyybbyyb.', '..bbbbbbbbbb..'], 130, 126, 14, { m: '#4a2c1a', w: '#f4ead2', s: '#a02030', b: '#6b3d20', y: '#ffd35c' });
    for (let i = 0; i < 5; i++) { fill('#ffd84a', 370 + i * 34, 110, 18, 24); fill('#fff3b0', 374 + i * 34, 114, 5, 16); } text('SCORE 020620', 118, 30, 24, '#fff', 'monospace'); text('♥♥♥', 580, 30, 30, '#ff4766', 'monospace');
  });
  on('arcade1', (w, h) => { fill('#04050f', 0, 0, w, h); const inv = ['..x.....x..', '...x...x...', '..xxxxxxx..', '.xx.xxx.xx.', 'xxxxxxxxxxx', 'x.xxxxxxx.x', 'x.x.....x.x', '...xx.xx...']; for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) pixels(inv, 18 + i * 54, 16 + j * 36, 3.6, { x: ['#5cf08a', '#ff5cc8', '#5cd6ff'][j] }); fill('#fff', 118, 130, 4, 18); fill('#5cf08a', 100, 176, 40, 10); fill('#5cf08a', 114, 168, 12, 10); });
  on('arcade2', (w, h) => { fill('#05030c', 0, 0, w, h); g.strokeStyle = '#3f6dff'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); for (const [x, y, a, b] of [[36, 36, 60, 30], [144, 36, 60, 30], [36, 96, 30, 70], [174, 96, 30, 70], [94, 96, 52, 36], [94, 160, 52, 12]]) g.strokeRect(x, y, a, b); for (let i = 0; i < 11; i++) dot(24 + i * 19, 82, 3, '#ffd9a0'); g.fillStyle = '#ffe23c'; g.beginPath(); g.moveTo(80, 82); g.arc(80, 82, 13, 0.6, 5.7); g.fill(); for (const [x, c] of [[150, '#ff4a5e'], [185, '#5cf0e0']]) { dot(x, 78, 11, c); fill(c, x - 11, 78, 22, 14); dot(x - 4, 77, 3, '#fff'); dot(x + 4, 77, 3, '#fff'); } });
  on('arcade3', (w, h) => { grad(w, h, '#12002e', '#5e0c6e', '#ff6a3c'); poly('#1a1030', 0, 200, 0, 120, 240, 120, 240, 200); g.strokeStyle = '#ff4ad8'; g.lineWidth = 2; for (let i = -8; i < 9; i++) { g.beginPath(); g.moveTo(120 + i * 8, 120); g.lineTo(120 + i * 44, 200); g.stroke(); } for (const y of [124, 131, 142, 158, 180]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } dot(120, 84, 34, '#ffd35c'); poly('#e8283c', 84, 186, 94, 160, 146, 160, 156, 186); fill('#ffef9a', 88, 172, 14, 6); fill('#ffef9a', 138, 172, 14, 6); });
  for (const [n, s, a, b] of [['marq1', 'STAR RAID', '#0c7a4a', '#d6ffe6'], ['marq2', 'MAZE KING', '#1a2fae', '#ffe23c'], ['marq3', 'TURBO', '#b01466', '#fff']]) on(n, (w, h) => { grad(w, h, a, '#0a0614'); text(s, w / 2, h / 2 + 2, 32, b, '"Arial Black", Impact, sans-serif', 900, w - 20); });
  on('poster1', (w, h) => { grad(w, h, '#14243c', '#2f6f86', '#0c1a26'); dot(180, 100, 34, '#fbeec2'); poly('#0b1520', 60, 250, 200, 250, 184, 282, 78, 282); fill('#0b1520', 126, 130, 5, 122); poly('#e9dcc0', 122, 140, 122, 236, 66, 236); poly('#d6c39c', 136, 136, 190, 236, 136, 236); for (let i = 0; i < 6; i++) fill('#7fb6c455', 10 + i * 24, 288 + i % 2 * 9, 110, 3); text('THE 7', 130, 32, 30, '#f2d489'); text('DEADLY SEAS', 130, 330, 27, '#f2d489', undefined, 700, 230); });
  on('poster2', (w, h) => { grad(w, h, '#2a0b4a', '#0a0418'); g.lineWidth = 6; die(130, 160, 104, '#ff5cc8', '#5a1a80'); text('ROLL', 130, 306, 46, '#fff', '"Arial Black", Impact, sans-serif', 900); text('FOR GLORY', 130, 346, 24, '#5cf0ff', '"Arial Black", Impact, sans-serif', 900); });
  on('poster3', (w, h) => { grad(w, h, '#e9dcc0', '#c9a86a'); g.lineWidth = 5; dot(130, 160, 96, '#a02030'); poly('#f6ecd3', 124, 82, 136, 82, 140, 200, 120, 200); poly('#d9a93f', 88, 196, 172, 196, 172, 208, 88, 208); fill('#5c3a1c', 124, 208, 12, 36); text('CRITICAL', 130, 294, 32, '#4a1018', undefined, 900, 240); text('HIT', 130, 334, 40, '#a02030', undefined, 900); });
  on('games', (w, h) => { // two shelves' worth of game boxes, spines out
    fill('#120c18', 0, 0, w, h); const cs = ['#b3263a', '#1f5fa8', '#e0a52e', '#2e8a57', '#6a3aa0', '#d9682c', '#1d9aa0', '#e8dcc0', '#33343f', '#c23c86'];
    for (let r = 0; r < 4; r++) { let x = 4; const b = (r + 1) * 105 - 6; while (x < w - 14) { if (rnd() < 0.22 && x < w - 100) { const n = 3 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) { const c = cs[Math.floor(rnd() * 10)], q = 76 + rnd() * 12; fill(c, x, b - 17 * (i + 1), q, 16); fill('#ffffffb0', x + 14, b - 17 * i - 11, q * 0.5, 4); } x += 96; } else { const t = 12 + rnd() * 18, q = 66 + rnd() * 28, c = cs[Math.floor(rnd() * 10)]; fill(c, x, b - q, t, q); fill('#ffffff30', x, b - q, 3, q); fill('#ffffffb0', x + t * 0.35, b - q * 0.82, t * 0.3, q * 0.5); x += t + 1.5; } } }
  });
  on('rug', (w, h) => { const c = w / 2; dot(c, c, c, '#120a26'); for (const [r, k, l] of [[350, '#ff3cac', 7], [334, '#2bd9ff', 4], [262, '#7a4dff', 5]]) { g.strokeStyle = k; g.lineWidth = l; g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke(); } for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; g.save(); g.translate(c + Math.cos(a) * 298, c + Math.sin(a) * 298); g.rotate(a + Math.PI / 2); text(['♠', '◆', '★', '▲'][i % 4], 0, 0, 44, ['#ff3cac', '#2bd9ff', '#ffd35c', '#7dff9a'][i % 4], 'sans-serif'); g.restore(); } g.lineWidth = 8; die(c, c, 236, '#b79bff', '#241250', ''); });
  on('mat', (w, h) => { grad(w, h, '#101a3a', '#311052'); for (let i = 0; i < 90; i++) dot(rnd() * w, rnd() * h, rnd() * 2, '#ffffff90'); g.lineWidth = 4; die(250, 170, 110, '#e8c766', '#1c1240'); g.strokeStyle = '#e8c766'; g.strokeRect(10, 10, w - 20, h - 20); });
  on('pinball', (w, h) => { grad(w, h, '#3a0b5e', '#0d1f6b'); for (const [x, y, c] of [[60, 90, '#ff4766'], [140, 80, '#ffd84a'], [100, 140, '#5cf0ff']]) { dot(x, y, 25, '#fff'); dot(x, y, 20, c); dot(x, y, 9, '#fff'); } for (let i = 0; i < 9; i++) dot(24 + i * 19, 210 + Math.sin(i) * 14, 6, ['#ffd84a', '#7dff9a', '#ff5cc8'][i % 3]); poly('#ffef9a', 46, 280, 92, 306, 88, 314, 42, 292); poly('#ffef9a', 154, 280, 108, 306, 112, 314, 158, 292); });
  on('door', (w, h) => { fill('#3a2414', 0, 0, w, h); for (let i = 0; i < 5; i++) { fill(i % 2 ? '#5b3a20' : '#66422a', i * 48 + 2, 0, 44, h); } for (const y of [70, 380]) { fill('#26262c', 0, y, w, 26); for (let i = 0; i < 6; i++) dot(20 + i * 40, y + 13, 5, '#7a7a86'); } dot(204, 250, 12, '#d9a93f'); fill('#0c0c10', 40, 150, 160, 74); text('QUEST', 120, 175, 28, '#ffd35c'); text('IN PROGRESS', 120, 203, 18, '#ffd35c', undefined, 700, 150); });
  // science fiction
  on('space', (w, h) => {
    grad(w, h, '#02030d', '#0a1236', '#1b0f3c'); for (const [x, y, r, c] of [[250, 330, 260, '#5a2aa855'], [420, 180, 220, '#1f6fc044'], [130, 130, 160, '#c0409044']]) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, '#00000000'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
    for (let i = 0; i < 420; i++) dot(rnd() * w, rnd() * h, rnd() * 1.7, ['#fff', '#bfe3ff', '#ffe9c9'][i % 3]);
    g.save(); g.beginPath(); g.arc(700, 300, 168, 0, 7); g.clip(); const q = g.createLinearGradient(560, 180, 860, 430); q.addColorStop(0, '#ffcf94'); q.addColorStop(0.5, '#c4583c'); q.addColorStop(1, '#1c0a24'); g.fillStyle = q; g.fillRect(500, 100, 400, 400); for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#ffe0b030' : '#6b1f3030'; g.beginPath(); g.ellipse(700, 160 + i * 34, 210, 10 + i % 3 * 5, -0.16, 0, 7); g.fill(); } g.restore();
    g.strokeStyle = '#ffdca8b0'; for (const [r, l] of [[250, 10], [272, 5], [230, 4]]) { g.lineWidth = l; g.beginPath(); g.ellipse(700, 300, r, r * 0.2, -0.2, -0.35, Math.PI + 0.35); g.stroke(); } dot(330, 130, 34, '#9fb6d8'); dot(342, 122, 32, '#0a1236e0');
    poly('#8b98ad', 130, 380, 250, 350, 300, 360, 250, 376, 150, 400); poly('#c4d0e0', 180, 368, 220, 330, 236, 356); fill('#5cf0ff', 118, 382, 16, 9);
  });
  on('holo1', (w, h) => { fill('#021420', 0, 0, w, h); g.strokeStyle = '#1d6c86'; g.lineWidth = 1; for (let i = 0; i < w; i += 30) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); } for (let i = 0; i < h; i += 30) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } g.strokeStyle = '#5cf0ff'; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 260; i++) g.lineTo(20 + i, 80 + Math.sin(i / 11) * 26 * Math.sin(i / 40)); g.stroke(); for (const r of [24, 44, 64]) { g.beginPath(); g.arc(345, 90, r, 0, 7); g.stroke(); } poly('#5cf0ff88', 345, 90, 400, 60, 408, 84); for (let i = 0; i < 12; i++) fill(i % 3 ? '#2bb7d9' : '#ffb84a', 22 + i * 21, 240 - 20 - rnd() * 70, 14, 200); fill('#5cf0ff', 290, 180, 110, 6); fill('#5cf0ff', 290, 196, 80, 6); fill('#ff5c7a', 290, 212, 96, 6); });
  on('code', (w, h) => { fill('#07121c', 0, 0, w, h); for (let i = 0; i < 17; i++) { let x = 14 + (i * 5 % 4) * 14; for (let k = 0; k < 1 + i % 4; k++) { const l = 16 + rnd() * 60; fill(['#5cf08a', '#5cd6ff', '#ff7ad1', '#ffd35c'][Math.floor(rnd() * 4)], x, 12 + i * 12, l, 5); x += l + 7; } } });
  on('chart', (w, h) => { fill('#0a0e1c', 0, 0, w, h); for (let i = 0; i < 16; i++) for (let j = 0; j < 11; j++) if (rnd() < 0.72) fill(['#2bd9ff', '#1c5f86', '#7dff9a', '#ff5c7a', '#ffb84a', '#123048', '#123048'][Math.floor(rnd() * 7)], 12 + i * 28, 14 + j * 28, rnd() < 0.3 ? 22 : 9, 9); });
  on('tablet', (w, h) => { fill('#03222e', 0, 0, w, h); g.strokeStyle = '#5cf0ff'; g.lineWidth = 3; g.beginPath(); g.arc(75, 74, 46, 0, 7); g.moveTo(75, 20); g.lineTo(75, 128); g.moveTo(20, 74); g.lineTo(130, 74); g.stroke(); for (let i = 0; i < 6; i++) fill('#5cf0ff', 16, 146 + i * 11, 40 + rnd() * 76, 5); });
  on('hatch', (w, h) => { fill('#48566a', 0, 0, w, h); fill('#5d6d84', 14, 14, 148, h - 28); fill('#5d6d84', 178, 14, 148, h - 28); for (let i = 0; i < 12; i++) poly('#ffb52e', i * 34, h - 60, i * 34 + 17, h - 60, i * 34 - 10, h - 16, i * 34 - 27, h - 16); g.strokeStyle = '#2bd9ff'; g.lineWidth = 7; g.beginPath(); g.moveTo(170, 14); g.lineTo(170, 150); g.lineTo(120, 200); g.lineTo(170, 250); g.lineTo(170, h - 66); g.stroke(); text('07', 246, 86, 80, '#dbe7f5', '"Arial Black", Impact, sans-serif', 900); });
  return cv;
}
// Light that is added on top: neon, halos, flames, holograms.
function paintGlow() {
  const [cv, g] = sheet(1024); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  const on = (n, f) => { const [x, y, w, h] = GLOW[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const neon = (c, lw, f) => { g.lineJoin = g.lineCap = 'round'; for (const [w, col, b] of [[lw * 1.6, c, 26], [lw, c, 12], [lw * 0.45, '#fff', 0]]) { g.lineWidth = w; g.strokeStyle = col; g.shadowColor = c; g.shadowBlur = b; f(); } g.shadowBlur = 0; };
  const soft = (x, y, r, ...cs) => { const q = g.createRadialGradient(x, y, 0, x, y, r); cs.forEach((c, i) => q.addColorStop(i / (cs.length - 1), c)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  const word = (s, x, y, px, c, lw) => { g.font = `900 ${px}px "Arial Black", Impact, "Alegreya Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; neon(c, lw, () => g.strokeText(s, x, y, 580)); };
  on('neon', (w, h) => { word('GAME ON', w / 2, 76, 92, '#ff2fa0', 7); neon('#22c8ff', 7, () => { g.beginPath(); g.moveTo(60, 158); g.lineTo(580, 158); g.stroke(); }); });
  on('word', (w, h) => word('ROLL INITIATIVE', w / 2, h / 2, 60, '#22c8ff', 5));
  on('d20', () => { const x = 150, y = 150, r = 122, p = i => [x + r * Math.sin(i * Math.PI / 3), y - r * Math.cos(i * Math.PI / 3)], t = i => [x + r * 0.56 * Math.sin(i * Math.PI * 2 / 3), y - r * 0.56 * Math.cos(i * Math.PI * 2 / 3)];
    neon('#8a4dff', 7, () => { g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(...p(i)); for (let i = 0; i <= 3; i++) g[i ? 'lineTo' : 'moveTo'](...t(i)); for (const [a, b] of [[0, 0], [0, 1], [0, 5], [1, 1], [1, 2], [1, 3], [2, 3], [2, 4], [2, 5]]) { g.moveTo(...t(a)); g.lineTo(...p(b)); } g.stroke(); });
    g.font = '900 50px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillText('20', x, y + 6); neon('#ffd23c', 3, () => g.strokeText('20', x, y + 6)); });
  on('halo', () => soft(100, 100, 100, '#fff', '#777', '#222', '#000'));
  on('flame', () => { for (const [c, k] of [['#d8410a', 1], ['#ff9a1f', 0.72], ['#fff0a8', 0.42]]) { g.shadowColor = c; g.shadowBlur = 16; g.fillStyle = c; g.beginPath(); g.moveTo(60, 186 - 165 * k); g.bezierCurveTo(60 + 26 * k, 186 - 95 * k, 60 + 50 * k, 186 - 70 * k, 60 + 34 * k, 180); g.quadraticCurveTo(60, 196, 60 - 34 * k, 180); g.bezierCurveTo(60 - 52 * k, 186 - 60 * k, 60 - 16 * k, 186 - 90 * k, 60, 186 - 165 * k); g.fill(); } g.shadowBlur = 0; });
  on('pad', () => neon('#38ff9a', 7, () => { g.beginPath(); g.moveTo(110, 50); g.lineTo(250, 50); g.bezierCurveTo(330, 50, 346, 200, 300, 196); g.bezierCurveTo(268, 194, 262, 150, 230, 150); g.lineTo(130, 150); g.bezierCurveTo(98, 150, 92, 194, 60, 196); g.bezierCurveTo(14, 200, 30, 50, 110, 50); g.moveTo(112, 78); g.lineTo(112, 122); g.moveTo(90, 100); g.lineTo(134, 100); g.moveTo(262, 84); g.arc(256, 84, 7, 0, 7); g.moveTo(262, 116); g.arc(256, 116, 7, 0, 7); g.stroke(); }));
  on('ring', () => { g.strokeStyle = '#2bd9ff'; for (const [r, l, d] of [[140, 5, []], [122, 2, [10, 8]], [92, 8, [40, 24]], [58, 3, []]]) { g.lineWidth = l; g.setLineDash(d); g.beginPath(); g.arc(150, 150, r, 0, 7); g.stroke(); } g.setLineDash([]); });
  on('sword', (w, h) => { g.lineCap = 'round'; for (const [l, c, b] of [[22, '#777', 16], [13, '#ddd', 8], [7, '#fff', 0]]) { g.lineWidth = l; g.strokeStyle = c; g.shadowColor = '#999'; g.shadowBlur = b; g.beginPath(); g.moveTo(34, 30); g.lineTo(w - 34, 30); g.stroke(); } g.shadowBlur = 0; });
  on('grid', (w) => { g.strokeStyle = '#1487b0'; g.lineWidth = 2; for (let i = 0; i <= 12; i++) { const a = i * 30; g.beginPath(); g.moveTo(a, 0); g.lineTo(a, w); g.moveTo(0, a); g.lineTo(w, a); g.stroke(); } });
  on('heart', () => { const p = ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...']; for (let k = 0; k < 3; k++) p.forEach((r, j) => [...r].forEach((c, i) => { if (c === 'x') { g.fillStyle = k < 2 ? '#ff2f55' : '#4a1020'; g.fillRect(8 + k * 64 + i * 8, 20 + j * 8, 7, 7); } })); });
  return cv;
}
// Surfaces that repeat: grey, so the shape's own colour comes through.
function paintTiles() {
  const rnd = seeded(5), out = {};
  const noise = (g, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * a})`; g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 5, 1 + rnd() * 5); } };
  { const [c, g] = sheet(512); g.fillStyle = '#1d1a18'; g.fillRect(0, 0, 512, 512); for (let r = 0; r < 6; r++) { const y = r * 512 / 6; let x = -(r % 2) * 60; while (x < 512) { const w = 84 + rnd() * 70, v = 165 + rnd() * 75; for (const q of x < 0 ? [x, x + 512] : [x]) { g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.beginPath(); g.roundRect(q + 3, y + 3, w - 5, 512 / 6 - 6, 9); g.fill(); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(q + 8, y + 5, w - 16, 5); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(q + 8, y + 512 / 6 - 12, w - 16, 7); } x += w; } } noise(g, 2600, 0.12); out.stone = c; }
  { const [c, g] = sheet(512); for (let r = 0; r < 4; r++) { const v = 185 + rnd() * 55; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, r * 128, 512, 128); for (let i = 0; i < 34; i++) { const y = r * 128 + rnd() * 124; g.strokeStyle = `rgba(0,0,0,${0.05 + rnd() * 0.13})`; g.lineWidth = 0.8 + rnd() * 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + rnd() * 9 - 4, 340, y + rnd() * 9 - 4, 512, y); g.stroke(); } g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(0, r * 128, 512, 3); g.fillRect((r * 197 + 60) % 512, r * 128, 3, 128); } out.wood = c; }
  { const [c, g] = sheet(512); g.fillStyle = '#d5dae2'; g.fillRect(0, 0, 512, 512); for (const [x, y, w, h] of [[0, 0, 256, 170], [256, 0, 256, 340], [0, 170, 256, 342], [256, 340, 256, 172]]) { g.fillStyle = '#3a4350'; g.fillRect(x, y, w, h); g.fillStyle = ['#c9d0da', '#b9c2ce', '#d6dce4'][Math.floor(rnd() * 3)]; g.beginPath(); g.roundRect(x + 4, y + 4, w - 8, h - 8, 14); g.fill(); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x + 18, y + 6, w - 36, 3); for (const [a, b] of [[16, 16], [w - 16, 16], [16, h - 16], [w - 16, h - 16]]) { g.fillStyle = '#6a7686'; g.beginPath(); g.arc(x + a, y + b, 5, 0, 7); g.fill(); } } noise(g, 500, 0.05); out.panel = c; }
  { const [c, g] = sheet(512); g.fillStyle = '#111'; g.fillRect(0, 0, 512, 512); const s = 128; for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) for (const up of [0, 1]) { const v = 110 + rnd() * 120, x = i * s, y = r * s; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); if (up) { g.moveTo(x + 4, y + s - 3); g.lineTo(x + s - 4, y + s - 3); g.lineTo(x + 4, y + 8); } else { g.moveTo(x + s - 3, y + 3); g.lineTo(x + s - 3, y + s - 9); g.lineTo(x + 9, y + 3); } g.fill(); } out.foam = c; }
  return out;
}

// ---------------------------------------------------------------- the light in the room
// [x, y, z, colour, strength, reach]
const LAMPS = [
  [-126, -26, -138, '#ff7a26', 2.6, 52], [-174, 40, -70, '#ff8a34', 1.25, 44], [-174, 40, 92, '#ff8a34', 1.25, 44], [-70, 40, -148, '#ff8a34', 0.8, 34], [-168, 34, 10, '#7f9cff', 0.8, 60],
  [0, 62, -146, '#ff2fa0', 1.5, 52], [0, 0, -120, '#8a5cff', 1.3, 60], [-44, 8, -124, '#38ff9a', 0.5, 26], [44, 8, -124, '#ff7a3c', 0.5, 26],
  [126, 6, -118, '#22d0ff', 2.0, 54], [172, 40, 0, '#5a8cff', 1.4, 64], [172, 6, 100, '#38ffd0', 1.3, 44], [88, 60, -150, '#22d0ff', 0.8, 40], [172, 20, -100, '#22d0ff', 1, 46],
  [60, 34, 150, '#ff3cac', 1.2, 50], [-60, 50, 150, '#ffb868', 1.4, 64], [130, 30, 150, '#2bd9ff', 0.9, 44], [0, 100, 0, '#ffe3b8', 1.5, 130], [0, -40, 0, '#a03cff', 0.9, 60],
];

export function openRoom({ T, scene, camera, redraw, anisotropy = 4 }) {
  const root = new T.Group(); scene.add(root);
  const tex = (cv, wrap) => { const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = Math.min(4, anisotropy); if (wrap) t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
  const tiles = paintTiles(), basic = o => new T.MeshBasicMaterial({ vertexColors: true, fog: false, ...o });
  const MATS = { flat: basic({}), stone: basic({ map: tex(tiles.stone, true) }), wood: basic({ map: tex(tiles.wood, true) }), panel: basic({ map: tex(tiles.panel, true) }), foam: basic({ map: tex(tiles.foam, true) }), art: basic({ map: tex(paintArt()), alphaTest: 0.5 }),
    glow: basic({ map: tex(paintGlow()), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }),
    shade: basic({ transparent: true, depthWrite: false }), glass: basic({ transparent: true, opacity: 0.3, depthWrite: false }) };
  { const [c, g] = sheet(128), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,.85)'); q.addColorStop(0.55, 'rgba(255,255,255,.5)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); MATS.shade.map = tex(c); }
  const lamps = LAMPS.map(([x, y, z, c, s, r]) => ({ x, y, z, c: new T.Color(c), s, r2: r * r }));
  const SCALE = { stone: 64, wood: 44, panel: 74, foam: 46 }; // how much one tile covers

  // ---- joining shapes
  const rnd = seeded(31), M = new T.Matrix4(), V = new T.Vector3(), N = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(1, 1, 1), col = new T.Color();
  let base = new T.Matrix4(), side = 'mid', bins = new Map();
  const spinM = (rx, ry, rz) => { const e = new T.Group(); e.rotation.order = 'YXZ'; e.rotation.set(rx, ry, rz); return Q.copy(e.quaternion); };
  function put(geo, x, y, z, color, { mat = 'flat', emit = 0, rx = 0, ry = 0, rz = 0, uv = null, tile = 1, flipUV = false } = {}) {
    const key = side + '|' + mat; let b = bins.get(key); if (!b) bins.set(key, b = { p: [], c: [], u: [], i: [], side, mat });
    M.compose(V.set(x, y, z), spinM(rx, ry, rz), S.set(1, 1, 1)); const W = base.clone().multiply(M), P = geo.attributes.position, Nn = geo.attributes.normal, U = geo.attributes.uv, at = b.p.length / 3; col.set(color);
    const sc = SCALE[mat];
    for (let i = 0; i < P.count; i++) {
      V.fromBufferAttribute(P, i); N.fromBufferAttribute(Nn, i); let u = U.getX(i), v = U.getY(i);
      if (sc) { const ax = Math.abs(N.x), ay = Math.abs(N.y), az = Math.abs(N.z), k = 1 / (sc * tile), [a, c] = ay > ax && ay > az ? [V.x + x, V.z + z] : ax > az ? [V.z + z, V.y + y] : [V.x + x, V.y + y]; u = (flipUV ? c : a) * k; v = (flipUV ? a : c) * k; }
      else if (uv) { u = uv[0] + u * uv[2]; v = uv[1] + v * uv[3]; }
      V.applyMatrix4(W); N.transformDirection(W); b.p.push(V.x, V.y, V.z); b.u.push(u, v);
      if (emit) b.c.push(col.r * emit, col.g * emit, col.b * emit); else shine(b.c, V, N);
    }
    const ix = geo.index; if (ix) for (let i = 0; i < ix.count; i++) b.i.push(at + ix.getX(i)); else for (let i = 0; i < P.count; i++) b.i.push(at + i);
    geo.dispose();
  }
  // How bright a spot is: a little light from everywhere, and the lamps.
  function shine(out, p, n) {
    let r = 0.15 + n.y * 0.05, g = 0.14 + n.y * 0.05, b = 0.2 + n.y * 0.05;
    for (const l of lamps) { const x = l.x - p.x, y = l.y - p.y, z = l.z - p.z, d2 = x * x + y * y + z * z, d = Math.sqrt(d2) || 1, f = Math.max(0, (n.x * x + n.y * y + n.z * z) / d * 0.72 + 0.28); if (!f) continue; const k = l.s * f / (1 + d2 / l.r2 * 1.6); r += l.c.r * k; g += l.c.g * k; b += l.c.b * k; }
    const ao = 0.62 + 0.38 * Math.min(1, (p.y - FLOOR) / 22), e = v => { v *= ao; return v < 0.7 ? v : 0.7 + 0.5 * (1 - Math.exp(-(v - 0.7) / 0.5)); };
    out.push(col.r * e(r), col.g * e(g), col.b * e(b));
  }
  const segs = v => Math.max(1, Math.min(18, Math.round(v / 11)));
  const box = (x, y, z, w, h, d, c, o = {}) => put(new T.BoxGeometry(w, h, d, segs(w), segs(h), segs(d)), x, y + h / 2, z, c, o); // y = its foot
  const cyl = (x, y, z, r1, r2, h, c, o = {}) => put(new T.CylinderGeometry(r1, r2, h, o.seg || 14, segs(h), !!o.open), x, y + h / 2, z, c, o); // r1 = top
  const ball = (x, y, z, r, c, o = {}) => { const g = new T.SphereGeometry(r, o.seg || 14, o.rows || 10); if (o.sy) g.scale(1, o.sy, o.sz || 1); put(g, x, y, z, c, o); };
  const rod = (a, b, r, c, o = {}) => { const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = d.length(), g = new T.CylinderGeometry(o.r2 ?? r, r, h, o.seg || 8); Q.setFromUnitVectors(V.set(0, 1, 0), d.normalize()); g.applyQuaternion(Q.clone()); put(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, c, o); };
  const place = (t, n, size) => { const [x, y, w, h] = t[n]; return [x / size + 0.0008, 1 - (y + h) / size + 0.0008, w / size - 0.0016, h / size - 0.0016]; };
  const pic = (x, y, z, w, h, n, o = {}) => put(new T.PlaneGeometry(w, h, o.emit ? 1 : segs(w), o.emit ? 1 : segs(h)), x, y, z, o.c || '#ffffff', { mat: 'art', uv: place(ART, n, 2048), ...o }); // x, y = its middle, facing +z
  const glow = (x, y, z, w, h, n, c = '#ffffff', emit = 1, o = {}) => put(new T.PlaneGeometry(w, h), x, y, z, c, { mat: 'glow', uv: place(GLOW, n, 1024), emit, ...o });
  const shade = (x, z, w, d, c = '#000000') => put(new T.PlaneGeometry(w, d), x, 0.25, z, c, { mat: 'shade', emit: 1, rx: -Math.PI / 2 });
  // Things are written down standing at 0, 0, 0 and facing +z, then put somewhere.
  function at(x, y, z, turn, f) { const old = base; base = old.clone().multiply(new T.Matrix4().makeTranslation(x, y, z)).multiply(new T.Matrix4().makeRotationY(turn)); f(); base = old; }
  const L = Math.PI / 2, WOOD = '#8a5a34', DARK = '#4a2e1c', IRON = '#5b606b', STEEL = '#b9c3d1', GOLD = '#e0a93a', STONE = '#a59a8c';
  // Moving bits: a few flames and the hologram.
  const flames = []; let globe = null;
  function flame(x, y, z, s) { V.set(x, y, z).applyMatrix4(base); flames.push({ x: V.x, y: V.y, z: V.z, s, side, p: rnd() * 9 }); glow(x, y + s * 0.5, z + 0.4, s * 5, s * 5, 'halo', '#ff8a2a', 0.42); }

  // ---------------------------------------------------------------- furniture
  // medieval
  function fireplace() {
    shade(0, 14, 84, 46);
    for (const s of [-1, 1]) { box(s * 25, 0, 9, 13, 38, 18, STONE, { mat: 'stone', tile: 0.5 }); box(s * 25, 38, 10, 15, 4, 21, '#c2b6a4', { mat: 'stone', tile: 0.5 }); }
    box(0, 34, 9, 38, 8, 18, STONE, { mat: 'stone', tile: 0.5 }); box(0, 42, 11, 72, 5, 24, WOOD, { mat: 'wood', tile: 0.6 }); box(0, 47, 6, 46, 109, 12, STONE, { mat: 'stone', tile: 0.7 });
    box(0, 0, 0.6, 38, 34, 1, '#1a0f0a', { emit: 1 }); box(0, 0, 12, 66, 2.4, 30, '#8d8276', { mat: 'stone', tile: 0.5 });
    glow(0, 15, 1.6, 52, 46, 'halo', '#ff6a1a', 0.9); for (const [x, z, r] of [[-7, 9, 0.2], [6, 9, -0.25], [0, 12, 0.05]]) rod([x - 11, 4.4 + r * 4, z], [x + 11, 4.4 - r * 4, z], 2.4, '#6b3a1c'); for (let i = 0; i < 9; i++) ball(-12 + i * 3, 3, 9 + (i % 3) * 2, 1.4, i % 2 ? '#ff7a1a' : '#ffb03a', { emit: 1, seg: 6, rows: 4 });
    flame(0, 5, 10, 24); flame(-9, 5, 11, 16); flame(9, 5, 9, 17);
    for (const x of [-31, 31]) { cyl(x, 47, 13, 1.3, 1.5, 7, '#f1e6c9'); flame(x, 54, 13, 4.5); } cyl(-20, 47, 14, 2.6, 1.2, 6, GOLD); cyl(19, 47, 14, 2.4, 2.8, 6, '#7d2430'); ball(9, 50, 14, 3.4, '#e6dcc4'); box(9, 47, 15.6, 3.4, 2.4, 3.4, '#e6dcc4');
    // shield and crossed swords on the chimney
    for (const s of [-1, 1]) { rod([s * 21, 60, 13.4], [-s * 17, 98, 13.4], 0.9, STEEL, { r2: 0.5 }); rod([s * 25, 56, 13.4], [s * 21, 60, 13.4], 1.2, DARK); rod([s * 24.6, 63.4, 13.4], [s * 17.6, 56.6, 13.4], 0.9, GOLD); }
    cyl(0, 76, 14, 12.6, 12.6, 2, GOLD, { rx: L, seg: 24 }); pic(0, 77, 16.4, 16, 16, 'shield'); ball(0, 77, 16, 2.8, GOLD);
  }
  function armor() {
    shade(0, 0, 34, 28); cyl(0, 0, 0, 10, 11.5, 4, DARK, { mat: 'wood', seg: 18 }); const m = '#9aa6b6', d = '#6d7888';
    for (const s of [-1, 1]) { box(s * 3.4, 4, 1.5, 3.8, 2.6, 7.5, d); cyl(s * 3.2, 6, 0, 2.5, 2, 13, m); ball(s * 3.2, 18, 0.6, 2.8, STEEL, { seg: 10 }); cyl(s * 3, 18, 0, 3.4, 2.7, 13, m); ball(s * 9.4, 52, 0, 4.7, STEEL, { seg: 12, sy: 0.85 }); cyl(s * 10, 39, 0, 2.5, 2.1, 12, m); ball(s * 10, 39, 0, 2.5, STEEL, { seg: 8 }); rod([s * 10, 38, 0], [s * 6.5, 31, 6.4], 2.1, m); ball(s * 6, 30.5, 7, 2.5, d, { seg: 8 }); }
    cyl(0, 29, 0, 6.2, 8.4, 7, d, { seg: 16 }); cyl(0, 35, 0, 8, 6, 17, STEEL, { seg: 16 }); box(0, 37, 5.8, 1, 14, 3, '#dbe3ee'); cyl(0, 51, 0, 3.4, 5, 4, d); cyl(0, 54, 0, 4.6, 4.2, 9, STEEL); ball(0, 63, 0, 4.6, STEEL, { sy: 0.75 }); box(0, 58.4, 3.4, 7.4, 1.2, 2.4, '#0a0c10', { emit: 1 }); box(0, 54.4, 3.6, 1.1, 8, 1.6, GOLD); for (let i = 0; i < 6; i++) ball(0, 66 + Math.sin(i / 5 * 3) * 3, 1 - i * 2.2, 2.4 - i * 0.15, '#b3182c', { seg: 7, rows: 5 });
    rod([0, 4, 8.4], [0, 33, 8.4], 0.5, '#dfe7f2', { r2: 1.5 }); box(0, 33, 8.4, 11, 1.6, 1.8, GOLD); cyl(0, 34, 8.4, 0.9, 0.9, 7, DARK); ball(0, 42, 8.4, 1.6, GOLD);
  }
  function chest() {
    shade(0, 2, 44, 34); const w = '#9a5f30'; box(0, 0, 0, 30, 13, 18, w, { mat: 'wood', tile: 0.35 }); for (const x of [-14.4, 0, 14.4]) box(x, 0, 0, 2.6, 13.4, 18.8, GOLD); box(0, 12, 0, 31, 1.6, 19, GOLD);
    box(0, 13, -8.4, 30, 15, 4, w, { mat: 'wood', tile: 0.35, rx: -0.32 }); box(0, 25, -11, 31, 2, 5, GOLD, { rx: -0.32 }); ball(0, 11, 0, 13, '#f0b62e', { sy: 0.4, sz: 0.62, seg: 18 }); for (let i = 0; i < 40; i++) cyl(rnd() * 24 - 12, 13.4 + rnd() * 2.4, rnd() * 13 - 6, 1.4, 1.4, 0.4, i % 3 ? '#ffd24a' : '#fff0a0', { rx: rnd() - 0.5, rz: rnd() - 0.5, seg: 9 });
    ball(-6, 17, 3, 1.6, '#ff2f55', { emit: 0.9, seg: 6, rows: 4 }); ball(5, 17.4, 1, 1.5, '#2fe08a', { emit: 0.9, seg: 6, rows: 4 }); ball(1, 17, 5, 1.3, '#4aa8ff', { emit: 0.9, seg: 6, rows: 4 }); glow(0, 18, 4, 40, 26, 'halo', '#ffb02a', 0.35);
  }
  function barrel(x, z, r = 9, h = 24) { shade(x, z, r * 3.2, r * 3.2); const c = '#a06a3a'; cyl(x, 0, z, r, r * 0.82, h / 2, c, { mat: 'wood', tile: 0.5, flipUV: true, seg: 18 }); cyl(x, h / 2, z, r * 0.82, r, h / 2, c, { mat: 'wood', tile: 0.5, flipUV: true, seg: 18 }); for (const [y, k] of [[2.4, 0.88], [h * 0.36, 1.0], [h * 0.6, 1.0], [h - 3.6, 0.88]]) cyl(x, y, z, r * k + 0.35, r * k + 0.35, 1.5, IRON, { seg: 18 }); }
  function torch(y = 34) { box(0, y - 4, 1, 4, 10, 2, IRON); rod([0, y - 2, 1], [0, y + 8, 7], 1.2, DARK, { r2: 1.7 }); cyl(0, y + 6.6, 6.9, 2.7, 2, 3.6, IRON); flame(0, y + 9, 7, 13); }
  function bookcase(w = 52, h = 86) {
    shade(0, 6, w * 1.3, 34); box(0, 0, 1, w, h, 2, '#3a2416', { mat: 'wood' }); for (const s of [-1, 1]) { box(s * (w / 2 - 1.2), 0, 7, 2.4, h, 14, WOOD, { mat: 'wood', flipUV: true }); } box(0, h, 8, w + 4, 3, 17, WOOD, { mat: 'wood' });
    const cs = ['#7d2430', '#2c4a7a', '#37603c', '#8a6a2a', '#5a3470', '#8d4a24', '#d8c8a0'], rows = 5, rh = h / rows;
    for (let r = 0; r < rows; r++) { const y = r * rh; box(0, y, 7, w - 4, 1.8, 13, WOOD, { mat: 'wood' }); let x = -w / 2 + 3.4; while (x < w / 2 - 5) { const k = rnd(); if (k < 0.14) { const c = ['#3fe08a', '#ff5a7a', '#5ab4ff', '#ffc04a'][Math.floor(rnd() * 4)]; ball(x + 2.6, y + 4.6, 8, 2.6, c, { emit: 0.75, seg: 9, rows: 6 }); cyl(x + 2.6, y + 6.4, 8, 0.8, 1, 3, '#cfd8dc'); x += 6.6; } else if (k < 0.2 && r) { ball(x + 3.4, y + 5, 8, 3, '#e6dcc4', { seg: 9 }); box(x + 3.4, y + 1.8, 9.4, 3, 2.4, 3, '#e6dcc4'); x += 7.6; } else { const t = 1.6 + rnd() * 1.8, q = rh * (0.55 + rnd() * 0.24), c = cs[Math.floor(rnd() * 7)], lean = rnd() < 0.07 ? 0.16 : 0; box(x + t / 2, y + 1.8, 7, t, q, 9, c, { rz: lean }); box(x + t / 2, y + 1.8 + q * 0.7, 11.6, t + 0.05, 1, 0.3, GOLD, { rz: lean }); x += t + 0.35 + lean * 8; } } }
    ball(-w * 0.24, h + 9, 8, 6.4, '#3a6ea8', { seg: 18 }); cyl(-w * 0.24, h + 2.6, 8, 1, 4, 2.4, GOLD); cyl(w * 0.2, h + 3, 8, 1.4, 1.5, 6, '#f1e6c9'); flame(w * 0.2, h + 9, 8, 4.5);
  }
  function rack() { // a rack of weapons
    shade(0, 6, 62, 30); for (const s of [-1, 1]) box(s * 23, 0, 4, 3.4, 56, 5, DARK, { mat: 'wood', flipUV: true }); for (const y of [12, 44]) box(0, y, 5, 50, 3.4, 4, WOOD, { mat: 'wood' });
    [-17, -6, 5, 16].forEach((x, i) => { const z = 9; if (i === 0) { rod([x, 3, z], [x, 58, z], 0.9, WOOD); for (const s of [-1, 1]) put(new T.CylinderGeometry(6, 6, 1.1, 10, 1, false, -0.8, 1.6), x, 50, z, STEEL, { rx: L, rz: s * L }); cyl(x, 58, z, 0, 1.2, 6, STEEL); } else if (i === 1) { rod([x, 8, z], [x, 44, z], 0.4, '#e2e9f3', { r2: 1.7 }); box(x, 44, z, 10, 1.6, 2, GOLD); cyl(x, 45, z, 0.9, 0.9, 8, '#7d2430'); ball(x, 54, z, 1.6, GOLD); } else if (i === 2) { rod([x, 3, z], [x, 60, z], 0.8, WOOD); cyl(x, 59, z, 0, 2.2, 11, STEEL, { seg: 4 }); ball(x, 59, z, 1.5, GOLD); } else { rod([x, 3, z], [x, 40, z], 1, DARK); ball(x, 44, z, 4.6, IRON, { seg: 10 }); for (let k = 0; k < 9; k++) { const a = k * 2.4, y = 1 - k / 4; const q = Math.sqrt(1 - y * y); rod([x, 44, z], [x + Math.cos(a) * q * 7.6, 44 + y * 7.6, z + Math.sin(a) * q * 7.6], 1.2, STEEL, { r2: 0.05, seg: 5 }); } } });
  }
  function castleWindow() { // stone arch with the night behind it
    pic(0, 60, 0.8, 38, 57, 'castle', { emit: 0.95 }); for (const s of [-1, 1]) box(s * 21.5, 28, 2, 7, 62, 7, '#b5aa9a', { mat: 'stone', tile: 0.4 }); box(0, 24, 3.4, 56, 6, 10, '#c2b6a4', { mat: 'stone', tile: 0.4 });
    for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; box(Math.cos(a) * 21.5, 86 + Math.sin(a) * 9, 2, 9, 7, 7, '#b5aa9a', { mat: 'stone', tile: 0.4, rz: a - L }); }
    glow(0, 56, 5, 96, 112, 'halo', '#5a7cff', 0.2);
  }
  function banner(n, y = 64) { pic(0, y, 2.4, 27, 56, n); rod([-17, y + 29, 2.6], [17, y + 29, 2.6], 1, GOLD); for (const s of [-1, 1]) ball(s * 17, y + 29, 2.6, 1.9, GOLD, { seg: 8 }); }
  // gaming
  function cabinet(n, m, c, led) { // an arcade machine
    shade(0, 4, 44, 48, '#000000'); for (const s of [-1, 1]) { box(s * 13, 0, 0, 1.8, 44, 26, c); box(s * 13, 44, -3, 1.8, 42, 20, c); box(s * 13.1, 0, 13.2, 1, 40, 0.8, led, { emit: 1 }); box(s * 13.1, 44, 7.3, 1, 42, 0.8, led, { emit: 1 }); }
    box(0, 0, -1, 25, 40, 24, '#15121f'); box(0, 40, -8, 25, 46, 10, '#0b0912'); box(0, 40, 8, 26, 3, 14, '#2a2438', { rx: 0.18 }); pic(0, 59, -1.6, 23, 20, n, { emit: 1, rx: -0.22 }); box(0, 74, 2, 25, 10, 9, '#15121f'); pic(0, 79, 6.8, 25, 8, m, { emit: 1.1 }); glow(0, 60, 3, 54, 50, 'halo', led, 0.3); glow(0, 1, 16, 50, 20, 'halo', led, 0.4);
    cyl(-6, 42.6, 9, 0.5, 0.5, 4, STEEL); ball(-6, 47.6, 9, 1.7, '#ff2f55', { emit: 0.9, seg: 9 }); ['#ffd84a', '#5cf0ff', '#7dff9a'].forEach((k, i) => cyl(2 + i * 3.6, 43, 9 - i * 0.4, 1.3, 1.3, 1, k, { emit: 0.95, seg: 10 })); for (const x of [-4, 4]) { box(x, 18, 11.2, 5, 8, 0.6, '#2a2438'); box(x, 21, 11.7, 0.8, 3, 0.4, '#ffb84a', { emit: 1 }); }
  }
  function tvWall() {
    shade(0, 8, 84, 40); box(0, 4, 9, 66, 13, 18, '#1c1730'); box(0, 17, 9, 68, 1.6, 20, '#2c2448'); box(0, 3.2, 17.8, 66, 0.9, 0.6, '#b04dff', { emit: 1.1 }); for (const x of [-22, 0, 22]) box(x, 6, 18.1, 20, 9, 0.5, '#272040');
    box(0, 24, 3, 58, 34, 3, '#08070d'); pic(0, 41, 4.7, 55, 31, 'tv', { emit: 1 }); box(0, 18, 7, 16, 1, 7, '#08070d'); box(0, 18, 4, 5, 8, 2, '#08070d'); glow(0, 41, 1, 118, 84, 'halo', '#a04dff', 0.4);
    box(-24, 18.6, 9, 13, 3.4, 11, '#e4e4ec'); box(-24, 20, 14.7, 8, 0.6, 0.3, '#22c8ff', { emit: 1 }); box(23, 18.6, 9, 7, 11, 11, '#14141c'); cyl(23, 25, 14.6, 1.4, 1.4, 0.5, '#38ff9a', { rx: L, emit: 1 }); for (const [x, c] of [[-9, '#f0f0f4'], [9, '#e8283c']]) pad(x, 18.6, 14, c, 0.75);
  }
  function pad(x, y, z, c, k = 1, turn = 0) { at(x, y, z, turn, () => { box(0, 0.6 * k, 0, 7 * k, 1.7 * k, 4 * k, c); for (const s of [-1, 1]) { ball(s * 3.9 * k, 1.4 * k, 0.4 * k, 2.2 * k, c, { sy: 0.62, seg: 10 }); rod([s * 4.2 * k, 1.2 * k, 0.8 * k], [s * 5 * k, 0.9 * k, 4.4 * k], 1.4 * k, c, { r2: 1 * k }); cyl(s * 1.8 * k, 2.2 * k, 1.1 * k, 0.9 * k, 0.7 * k, 1.1 * k, '#15151b', { seg: 9 }); } ['#ff4766', '#5cf0ff', '#ffd84a', '#7dff9a'].forEach((b, i) => cyl((3.9 + [0, 0.9, 0, -0.9][i]) * k, 2.5 * k, (-0.2 + [-0.9, 0, 0.9, 0][i]) * k, 0.4 * k, 0.4 * k, 0.5 * k, b, { emit: 1, seg: 7 })); }); }
  function beanbag(x, z, c) { shade(x, z, 38, 38); ball(x, 7, z, 13, c, { sy: 0.6, seg: 18, rows: 12 }); ball(x, 14, z - 5, 9, c, { sy: 0.85, seg: 16 }); }
  function gameShelf(w = 60, h = 84, pictures = true) {
    shade(0, 6, w * 1.3, 32); box(0, 0, 7, w, h, 14, '#241d3a'); pic(0, h / 2, 14.2, w - 5, h - 6, 'games'); for (let i = 0; i <= 4; i++) box(0, i * (h - 3) / 4, 14, w, 2.4, 2.6, '#3a2f5c'); for (const s of [-1, 0, 1]) box(s * (w / 2 - 1.2), 0, 14, 2.4, h, 2.6, '#3a2f5c');
    for (let i = 1; i <= 4; i++) box(0, i * (h - 3) / 4 - 0.7, 15, w - 5, 0.7, 0.7, i % 2 ? '#ff3cac' : '#2bd9ff', { emit: 1.1 });
    if (pictures) { d20(-w * 0.28, h + 7, 7, 7, '#7a2fd0', '#d9b8ff'); box(w * 0.05, h, 7, 14, 10, 10, '#c23c86'); box(w * 0.05, h + 10, 7, 12, 4, 9, '#1f5fa8'); mini(w * 0.32, h, 7, 1.7, '#5a8c5a'); }
  }
  // A twenty-sided die with bright edges.
  function d20(x, y, z, r, c, edge, turn = 0.4) {
    const p = (1 + Math.sqrt(5)) / 2, q = r / Math.hypot(1, p), vs = [[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]].map(v => v.map(n => n * q)), f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(f.flatMap(i => vs[i]), 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(120).fill(0), 2)); g.computeVertexNormals();
    at(x, y, z, turn, () => { put(g, 0, 0, 0, c); const seen = new Set(); for (let i = 0; i < 60; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const m = f[i + a], n = f[i + b], k = Math.min(m, n) + '-' + Math.max(m, n); if (seen.has(k)) continue; seen.add(k); rod(vs[m], vs[n], r * 0.035, edge, { seg: 4 }); } });
  }
  const cube = (x, y, z, s, c, turn) => at(x, y, z, turn, () => { box(0, 0, 0, s, s, s, c); const r = s * 0.1, k = s * 0.27; for (const [a, b] of [[-k, -k], [k, k], [0, 0], [-k, k], [k, -k]]) cyl(a, s, b, r, r, 0.08, '#ffffff', { emit: 0.95, seg: 8 }); for (const [a, b] of [[-k, k], [k, -k], [0, 0]]) cyl(a, s / 2 + b - 0.04, s / 2, r, r, 0.1, '#ffffff', { emit: 0.9, rx: L, seg: 8 }); });
  function mini(x, y, z, k, c) { cyl(x, y, z, 2 * k, 2.2 * k, 0.6 * k, '#17171c'); cyl(x, y + 0.6 * k, z, 0.9 * k, 1.5 * k, 3.6 * k, c, { seg: 10 }); ball(x, y + 5 * k, z, 0.95 * k, '#d9b08c', { seg: 9 }); rod([x + 1.4 * k, y + 1.4 * k, z + 0.6 * k], [x + 1.7 * k, y + 7.4 * k, z + 0.6 * k], 0.18 * k, STEEL); ball(x - 1.3 * k, y + 2.8 * k, z + 0.7 * k, 1.1 * k, GOLD, { seg: 8 }); }
  function battlestation() { // a gaming desk
    shade(0, 14, 108, 50); box(0, 34, 14, 88, 2.6, 28, '#1c1826'); for (const x of [-41, 41]) box(x, 0, 14, 3, 34, 24, '#12101a'); box(0, 33.4, 28, 88, 0.8, 0.7, '#ff3cac', { emit: 1.1 });
    for (const [x, t, n] of [[-20, 0.2, 'tv'], [20, -0.2, 'code']]) at(x, 36.6, 8, t, () => { box(0, 5, 0, 38, 22, 1.8, '#0a0a10'); pic(0, 16, 1.1, 36, 20, n, { emit: 1 }); box(0, 0, -1, 3, 7, 2, '#0a0a10'); box(0, 0, 0, 14, 0.8, 8, '#0a0a10'); }); glow(0, 52, 2, 130, 70, 'halo', '#ff3cac', 0.35);
    box(0, 36.6, 21, 24, 1.4, 8, '#15151c'); for (let i = 0; i < 12; i++) box(-10.4 + i * 1.9, 37.8, 21, 1.4, 0.7, 6, ['#ff4766', '#ffb84a', '#ffe23c', '#7dff9a', '#2bd9ff', '#a86bff'][Math.floor(i / 2)], { emit: 0.9 }); ball(18, 37.2, 21, 2, '#22222c', { sy: 0.6 });
    box(54, 0, 14, 15, 36, 28, '#101018'); for (const y of [10, 20, 30]) { cyl(54, y - 2, 28.2, 4.4, 4.4, 0.5, '#2bd9ff', { rx: L, emit: 1, open: true, seg: 18 }); glow(54, y - 1.7, 28.9, 12, 12, 'ring', y === 20 ? '#ff5cc8' : '#5cf0ff', 1); }
    pic(0, 92, 0.8, 66, 13.4, 'marq2', { c: '#000', emit: 0.01 }); glow(0, 92, 1.4, 86, 18, 'word');
  }
  function pinball() { shade(0, 10, 38, 66); for (const x of [-10, 10]) for (const z of [-8, 30]) cyl(x, 0, z, 1.2, 0.9, 26, STEEL); box(0, 24, 11, 25, 10, 50, '#7a1450', { rx: 0.09 }); pic(0, 36.2, 11, 22, 46, 'pinball', { emit: 0.95, rx: -L + 0.09 }); box(0, 36, -14, 27, 32, 7, '#7a1450'); pic(0, 53, -10.3, 24, 26, 'poster2', { emit: 0.9 }); glow(0, 50, -8, 60, 60, 'halo', '#ff3cac', 0.3); }
  function chair(c, trim, style) { // backs to -z: facing +z, towards the table
    shade(0, 0, 34, 34);
    if (style === 'throne') { box(0, 0, 0, 22, 19, 20, DARK, { mat: 'wood', tile: 0.5 }); box(0, 19, 1, 18, 3.4, 18, c); box(0, 19, -9, 22, 40, 3.4, WOOD, { mat: 'wood', tile: 0.5, flipUV: true }); box(0, 24, -7, 15, 28, 1.6, c); for (const s of [-1, 1]) { box(s * 10, 19, 0, 3, 11, 19, WOOD, { mat: 'wood', tile: 0.5 }); cyl(s * 10, 59, -9, 0, 2.4, 7, trim, { seg: 6 }); ball(s * 10, 31, 9, 2.2, trim, { seg: 9 }); } cyl(0, 58, -9, 0, 5, 9, trim, { seg: 4 }); return; }
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; rod([0, 4, 0], [Math.cos(a) * 11, 2, Math.sin(a) * 11], 1.2, '#1b1b22'); ball(Math.cos(a) * 11, 1.6, Math.sin(a) * 11, 1.6, '#0c0c10', { seg: 7 }); } cyl(0, 4, 0, 1.4, 1.4, 13, '#1b1b22'); box(0, 17, 1, 20, 5, 19, c); for (const s of [-1, 1]) { box(s * 9.4, 17.6, 1, 3, 6, 19, trim); box(s * 12, 27, 1, 3, 1.8, 13, '#1b1b22'); rod([s * 12, 18, 1], [s * 12, 27, 1], 0.9, '#1b1b22'); }
    box(0, 21, -9.5, 17, 38, 4, c, { rx: -0.12 }); for (const s of [-1, 1]) box(s * 8.6, 23, -8.9, 3, 30, 5, trim, { rx: -0.12 }); box(0, 48, -9.6, 11, 6, 3, trim, { rx: -0.12 }); if (style === 'neon') { box(0, 24, -11.4, 18.6, 30, 0.8, trim, { emit: 0.9, rx: -0.12 }); }
  }
  // science fiction
  function projector() {
    shade(0, 0, 70, 70, '#021018'); cyl(0, 0, 0, 19, 23, 7, '#5d6b80', { seg: 24 }); cyl(0, 7, 0, 14, 17, 11, '#39455a', { seg: 24 }); cyl(0, 6, 0, 19.4, 19.4, 1.2, '#22d0ff', { emit: 1.1, seg: 28 }); cyl(0, 18, 0, 13, 14, 2, '#8a98ae', { seg: 24 }); cyl(0, 20, 0, 11, 11, 0.5, '#9af0ff', { emit: 1, seg: 24 });
    put(new T.CylinderGeometry(25, 11, 34, 24, 1, true), 0, 37, 0, '#22d0ff', { mat: 'glow', uv: [GLOW.halo[0] / 1024 + 0.07, 1 - 330 / 1024, 0.05, 0.03], emit: 0.16 }); glow(0, 47, 0, 100, 100, 'halo', '#22b8ff', 0.4); V.set(0, 50, 0).applyMatrix4(base); globe = { p: V.clone(), side };
  }
  function pod() { // a tank with something asleep in it
    shade(0, 2, 52, 48, '#021018'); cyl(0, 0, 0, 16, 18, 9, '#5d6b80', { seg: 24 }); cyl(0, 9, 0, 16.4, 16.4, 1.4, '#38ffd0', { emit: 1.1, seg: 24 }); cyl(0, 68, 0, 17, 15, 9, '#5d6b80', { seg: 24 }); cyl(0, 66.6, 0, 16.4, 16.4, 1.4, '#38ffd0', { emit: 1.1, seg: 24 }); cyl(0, 77, 0, 9, 13, 8, '#39455a', { seg: 18 });
    cyl(0, 10, 0, 14, 14, 57, '#1fb89a', { mat: 'glass', emit: 1, open: true, seg: 28 }); glow(0, 38, -13, 34, 58, 'halo', '#38ffd0', 1.1); glow(0, 38, 15, 62, 84, 'halo', '#38ffd0', 0.32); const c = '#1d7a68';
    ball(0, 50, 0, 6.4, c, { sy: 1.12, emit: 0.9 }); for (const s of [-1, 1]) { ball(s * 2.5, 49.5, 5.4, 1.5, '#d8fff4', { emit: 1, seg: 8 }); rod([s * 4, 38, 0], [s * 7.6, 27, 2], 1.4, c, { emit: 0.8 }); rod([s * 2, 27, 0], [s * 3, 14, 1], 1.7, c, { emit: 0.8 }); } cyl(0, 26, 0, 5, 3, 17, c, { emit: 0.85, seg: 12 });
    for (let i = 0; i < 16; i++) ball(Math.cos(i * 2.4) * 10, 14 + i * 3.2, Math.sin(i * 2.4) * 10, 0.5 + (i % 3) * 0.35, '#bffff0', { emit: 1, seg: 6, rows: 4 }); for (const s of [-1, 1]) rod([s * 17, 4, -8], [s * 14, 76, -8], 1.8, '#39455a');
  }
  function server(w = 24, led = '#22d0ff') { shade(0, 6, w * 1.6, 36); box(0, 0, 9, w, 82, 18, '#1a2230'); pic(0, 41, 18.3, w - 4, 76, 'chart', { emit: 0.95 }); for (const s of [-1, 1]) box(s * (w / 2 - 0.6), 0, 18.4, 0.9, 82, 0.8, led, { emit: 1 }); glow(0, 40, 20, w * 2, 100, 'halo', led, 0.16); }
  function robot() {
    shade(0, 2, 44, 38); const a = '#dfe6ee', b = '#e8762c', d = '#3a4454'; for (const s of [-1, 1]) { box(s * 6, 0, 2, 8, 5, 14, d); cyl(s * 6, 5, 0, 2.6, 3, 9, d); ball(s * 6, 15, 0.6, 3.2, b, { seg: 9 }); cyl(s * 6, 15, 0, 3.4, 2.7, 10, a); ball(s * 14.4, 43, 0, 4.8, b, { seg: 12 }); cyl(s * 15.4, 30, 0, 2.5, 2.5, 11, d); ball(s * 15.6, 29, 0.6, 3, b, { seg: 9 }); rod([s * 15.6, 29, 1], [s * 14, 22, 10], 3.2, a, { r2: 2.8 }); box(s * 14, 19.4, 11.4, 5, 4, 4, d); }
    box(0, 24, 0, 15, 6, 11, d); box(0, 30, 0, 22, 17, 14, a); box(0, 33, 7.2, 12, 9, 0.8, '#0c1420'); cyl(0, 35.6, 7.7, 3, 3, 0.7, '#22d0ff', { rx: L, emit: 1.1, seg: 18 }); glow(0, 37.4, 9, 18, 18, 'halo', '#22d0ff', 0.8); cyl(0, 47, 0, 3, 3.6, 3, d); box(0, 50, 0, 15, 11, 12, a); box(0, 52.4, 6, 12, 5.4, 1, '#0c1420'); for (const s of [-1, 1]) { ball(s * 3, 55, 6.6, 1.4, '#5cf0ff', { emit: 1.1, seg: 9 }); cyl(s * 8, 53, 0, 1.8, 1.8, 2.4, b, { rz: L }); } rod([4, 61, 0], [5, 68, 0], 0.4, d); ball(5, 68.6, 0, 1.3, '#ff4766', { emit: 1, seg: 8 });
  }
  function spaceWindow() {
    pic(0, 56, 0.8, 112, 56, 'space', { emit: 1.05 }); for (const s of [-1, 1]) { box(0, 56 + s * 29.4 - 2.4, 3, 122, 4.8, 7, '#7d8a9e'); box(s * 58.4, 27, 3, 5, 58, 7, '#7d8a9e'); box(0, 56 + s * 25.8 - 0.4, 3.4, 108, 0.8, 0.8, '#22d0ff', { emit: 1.1 }); rod([s * 57, 40, 4], [s * 43, 27, 4], 2, '#7d8a9e'); rod([s * 57, 72, 4], [s * 43, 85, 4], 2, '#7d8a9e'); } for (const x of [-19, 19]) box(x, 28, 2.6, 2.6, 56, 4, '#59667a'); glow(0, 56, 6, 170, 110, 'halo', '#4a7cff', 0.2);
  }
  function blades() { // energy swords on the wall
    box(0, 34, 1, 60, 46, 2, '#1a2230'); ['#ff3048', '#38ff6a', '#3c8cff', '#b45cff'].forEach((c, i) => { const y = 40 + i * 10.5; glow(6, y, 5, 48, 5.6, 'sword', c, 1.3); glow(6, y, 4, 64, 20, 'halo', c, 0.45); rod([-28, y, 5], [-17, y, 5], 1.3, STEEL); rod([-20, y, 5], [-17.4, y, 5], 1.7, '#30363f'); for (const x of [-22, 24]) box(x, y - 2, 3, 2, 2.4, 5, '#59667a'); });
  }
  function console_() { shade(0, 10, 92, 50, '#021018'); box(0, 0, 10, 74, 26, 16, '#3a475c'); box(0, 25, 12, 78, 3, 24, '#8a98ae', { rx: 0.2 }); box(0, 3, 18.4, 74, 1, 0.8, '#22d0ff', { emit: 1.1 }); for (let i = 0; i < 26; i++) box(-32 + (i % 13) * 5.3, 28.4 - (i > 12 ? 1.1 : 0), 12 + (i > 12 ? 5.4 : 0), 3.4, 0.8, 2.8, ['#22d0ff', '#ff5c7a', '#ffb84a', '#7dff9a', '#33455e'][(i * 7) % 5], { emit: 1, rx: 0.2 }); for (const [x, t] of [[-24, 0.22], [24, -0.22]]) pic(x, 50, 8, 40, 25, 'holo1', { emit: 1, ry: t }); glow(0, 50, 6, 130, 70, 'halo', '#22d0ff', 0.3); }

  // ---------------------------------------------------------------- the room
  const box3 = (x0, y0, z0, x1, y1, z1, c, o) => box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c, o);
  const wall = (x, z, turn, w, c, mat, tile) => at(x, FLOOR, z, turn, () => put(new T.PlaneGeometry(w, CEIL - FLOOR, Math.round(w / 7), 22), 0, (CEIL - FLOOR) / 2, 0, c, { mat, tile }));
  const floor = (x0, x1, z0, z1, c, mat, tile) => put(new T.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / 9), Math.round((z1 - z0) / 9)), (x0 + x1) / 2, FLOOR, (z0 + z1) / 2, c, { mat, tile, rx: -L, flipUV: false });
  const beam = (y, c, em, z = 1.2) => (x0, x1) => box3(x0, y, 0, x1, y + 2, z, c, { emit: em });

  side = 'mid';
  floor(-X, -82, BACK, FRONT, '#8f867a', 'stone', 0.9); floor(-82, 82, BACK, FRONT, '#7a5238', 'wood', 1); floor(82, X, BACK, FRONT, '#6c7a90', 'panel', 0.8);
  box3(-83.4, FLOOR, BACK, -80.6, FLOOR + 0.8, FRONT, GOLD); box3(80.6, FLOOR, BACK, 83.4, FLOOR + 0.8, FRONT, '#22d0ff', { emit: 1 }); for (const z of [-96, -20, 56, 132]) box3(83, FLOOR, z, X, FLOOR + 0.5, z + 1.6, '#1a8fb8', { emit: 1 });
  at(0, FLOOR, 6, 0, () => { pic(0, 0.5, 0, 236, 236, 'rug', { rx: -L }); shade(0, 0, 190, 160); });
  const ceiling = () => { side = 'top'; put(new T.PlaneGeometry(2 * X, FRONT - BACK, 24, 22), 0, CEIL, (BACK + FRONT) / 2, '#4a4152', { rx: L }); for (let i = 0; i < 6; i++) box3(-X, CEIL - 9, BACK + 20 + i * 60, -SPLIT, CEIL, BACK + 30 + i * 60, DARK, { mat: 'wood' }); for (let i = 0; i < 4; i++) box3(SPLIT + 12, CEIL - 1.5, BACK + 40 + i * 78, X - 14, CEIL, BACK + 46 + i * 78, '#8fe6ff', { emit: 1 }); };
  ceiling();

  // the wall behind the board, in three parts
  side = 'back';
  wall((-X - SPLIT) / 2, BACK, 0, X - SPLIT, '#a89c8c', 'stone', 1); wall(0, BACK, 0, SPLIT * 2, '#4b3a86', 'foam', 1); wall((X + SPLIT) / 2, BACK, 0, X - SPLIT, '#8d9db6', 'panel', 1);
  at(-SPLIT, FLOOR, BACK, 0, () => { box(0, 0, 4, 9, 156, 9, WOOD, { mat: 'wood', flipUV: true }); for (const y of [10, 78, 140]) box(0, y, 4, 10, 5, 10.4, IRON); });
  at(SPLIT, FLOOR, BACK, 0, () => { box(0, 0, 4, 9, 156, 9, '#6d7c92'); box(-3.4, 0, 8.8, 1.2, 156, 0.6, '#ff3cac', { emit: 1.1 }); box(3.4, 0, 8.8, 1.2, 156, 0.6, '#22d0ff', { emit: 1.1 }); });
  at(-126, FLOOR, BACK, 0, fireplace); at(-76, FLOOR, BACK + 18, 0.12, armor); at(-172, FLOOR, BACK + 26, 0.5, chest); at(-172, FLOOR, BACK, 0, () => banner('banner1', 96)); at(-80, FLOOR, BACK, 0, () => { banner('banner2', 104); });
  at(0, FLOOR, BACK, 0, tvWall); at(-46, FLOOR, BACK + 16, 0.16, () => cabinet('arcade1', 'marq1', '#0c5a3a', '#38ff9a')); at(46, FLOOR, BACK + 16, -0.16, () => cabinet('arcade3', 'marq3', '#7a1450', '#ff7a3c'));
  at(0, FLOOR, BACK, 0, () => { glow(0, 78, 2, 74, 23, 'neon', '#ffffff', 1.25); glow(0, 78, 1.4, 130, 70, 'halo', '#ff2fa0', 0.4); glow(0, 118, 2, 40, 40, 'd20', '#ffffff', 1.25); glow(0, 118, 1.4, 90, 90, 'halo', '#7a3cff', 0.4); for (const s of [-1, 1]) { box(s * 42, 108, 6, 30, 1.8, 11, '#3a2f5c'); box(s * 42, 107.2, 11.4, 30, 0.7, 0.5, s < 0 ? '#38ff9a' : '#ff7a3c', { emit: 1 }); } mini(-50, 109.8, 6, 1.7, '#7d2430'); mini(-41, 109.8, 6, 1.8, '#2c4a7a'); d20(-33, 115.4, 6, 5.4, '#b3182c', '#ffd8a0'); pad(42, 109.8, 5, '#e4e4ec', 1); box(33, 109.8, 6, 6, 9, 8, '#e0a52e'); box(51, 109.8, 6, 6, 7, 8, '#1d9aa0'); });
  at(0, FLOOR, 0, 0, () => { beanbag(-24, BACK + 46, '#d9286e'); beanbag(22, BACK + 48, '#2a7ad9'); pad(-3, 0.6, BACK + 42, '#38d98a', 1, 0.5); });
  at(120, FLOOR, BACK + 42, 0, projector); at(78, FLOOR, BACK + 2, 0, () => server(20)); at(100, FLOOR, BACK + 2, 0, () => server(20, '#b45cff')); at(174, FLOOR, BACK + 22, -0.5, robot); at(140, FLOOR, BACK, 0, () => { box(0, 20, 0.6, 52, 76, 1.2, '#39455a'); pic(0, 60, 1.6, 48, 30, 'holo1', { emit: 1 }); pic(0, 84, 1.6, 48, 14, 'chart', { emit: 0.9 }); });
  at((X + SPLIT) / 2, FLOOR, BACK, 0, () => { for (const y of [100, 104]) beam(y, '#22d0ff', y === 100 ? 1.1 : 0.45)(-60, 60); box3(-60, 0, 0, 60, 1.4, 1.6, '#22d0ff', { emit: 1.1 }); });

  // the hall, on the left
  side = 'left';
  wall(-X, (BACK + FRONT) / 2, L, FRONT - BACK, '#a89c8c', 'stone', 1);
  at(-X, FLOOR, 0, L, () => { for (const x of [156, 60, -50, -168]) box(x, 0, 3, 8, 156, 7, WOOD, { mat: 'wood', flipUV: true }); box3(-176, 100, 0, 164, 107, 8, WOOD, { mat: 'wood' }); });
  at(-X, FLOOR, -112, L, () => bookcase(58, 88)); at(-X, FLOOR, -72, L, () => torch(58)); at(-X, FLOOR, -34, L, () => banner('banner1')); at(-X, FLOOR, 8, L, castleWindow); at(-X, FLOOR, 8, L, () => { barrel(-14, 14); barrel(8, 13, 8, 21); }); at(-X, FLOOR, 74, L, () => torch(62)); at(-X, FLOOR, 74, L, rack); at(-X, FLOOR, 130, L, () => { pic(0, 64, 1.4, 78, 47, 'tapestry'); rod([-42, 88, 2], [42, 88, 2], 1.2, GOLD); }); at(-X, FLOOR, 130, L, () => { at(0, 0, 14, 0, chest); });

  // the lab, on the right
  side = 'right';
  wall(X, (BACK + FRONT) / 2, -L, FRONT - BACK, '#8d9db6', 'panel', 1);
  at(X, FLOOR, 0, -L, () => { for (const x of [-140, -76, 66, 150]) { box(x, 0, 3, 8, 156, 7, '#6d7c92'); box(x, 0, 6.8, 1.4, 156, 0.6, '#22d0ff', { emit: 1.1 }); } beam(100, '#22d0ff', 1.1)(-180, 165); beam(0, '#22d0ff', 1)(-180, 165); });
  at(X, FLOOR, -108, -L, () => { blades(); at(0, 0, 0, 0, () => { box(0, 0, 8, 56, 24, 14, '#3a475c'); box(0, 24, 8, 58, 2, 16, '#8a98ae'); for (let i = 0; i < 4; i++) box(-21 + i * 14, 5, 15.2, 11, 14, 0.5, '#59667a'); }); }); at(X, FLOOR, 0, -L, spaceWindow); at(X, FLOOR, 0, -L, console_); at(X - 20, FLOOR, 100, -L, pod); at(X, FLOOR, 138, -L, () => server(30, '#38ffd0'));

  // the wall behind the first view: the way in, shelves of games and a desk
  side = 'front';
  wall((-X - 60) / 2, FRONT, Math.PI, X - 60, '#a89c8c', 'stone', 1); wall(35, FRONT, Math.PI, 190, '#3b2c70', 'foam', 1); wall((X + 130) / 2, FRONT, Math.PI, X - 130, '#8d9db6', 'panel', 1);
  at(-104, FLOOR, FRONT, Math.PI, () => { pic(0, 46, 1.4, 46, 92, 'door'); for (const s of [-1, 1]) box(s * 26, 0, 3, 7, 96, 7, WOOD, { mat: 'wood', flipUV: true }); box(0, 94, 3, 62, 8, 8, WOOD, { mat: 'wood' }); }); at(-150, FLOOR, FRONT, Math.PI, () => torch(60)); at(-164, FLOOR, FRONT - 16, Math.PI * 0.86, armor);
  at(-26, FLOOR, FRONT, Math.PI, () => { gameShelf(56, 88); at(0, 0, 0, 0, () => pic(0, 126, 1.2, 26, 38, 'poster1')); }); at(56, FLOOR, FRONT, Math.PI, battlestation); at(112, FLOOR, FRONT - 22, Math.PI, pinball); for (const [x, n] of [[74, 'poster2'], [38, 'poster3']]) at(x, FLOOR, FRONT, Math.PI, () => { box(0, 104, 0.6, 28, 40, 1, '#0c0c10'); pic(0, 124, 1.3, 26, 38, n); });
  at(160, FLOOR, FRONT, Math.PI, () => { pic(0, 50, 1.4, 60, 78, 'hatch'); for (const s of [-1, 1]) { box(s * 32, 0, 3, 5, 96, 7, '#6d7c92'); box(s * 29.4, 4, 5, 1, 88, 1, '#ffb52e', { emit: 1 }); } box(0, 92, 3, 68, 6, 8, '#6d7c92'); });

  // One mesh for each surface of each side.
  function join(parent) {
    const made = [];
    for (const b of bins.values()) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2)); g.setIndex(b.i); const m = new T.Mesh(g, MATS[b.mat]); m.renderOrder = b.mat === 'shade' ? -3 : b.mat === 'glow' ? -1 : b.mat === 'glass' ? -2 : -4; (typeof parent === 'function' ? parent(b.side) : parent).add(m); made.push(m); }
    bins = new Map(); return made;
  }
  const sides = {}; const part = n => sides[n] || (root.add(sides[n] = new T.Group()), sides[n]);
  join(part);
  const moving = flames.map(f => { const [u, v, w, h] = place(GLOW, 'flame', 1024), g = new T.PlaneGeometry(f.s * 0.6, f.s); g.translate(0, f.s * 0.46, 0); const U = g.attributes.uv; for (let i = 0; i < 4; i++) U.setXY(i, u + U.getX(i) * w, v + U.getY(i) * h); g.setAttribute('color', new T.Float32BufferAttribute(new Array(12).fill(1.15), 3)); const m = new T.Mesh(g, MATS.glow); m.position.set(f.x, f.y, f.z); m.userData.p = f.p; m.renderOrder = 0; part(f.side).add(m); return m; });
  let holo = null;
  if (globe) {
    holo = new T.Group(); holo.position.copy(globe.p); const add = c => new T.LineBasicMaterial({ color: c, transparent: true, opacity: 0.75, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const sg = new T.SphereGeometry(15, 14, 9); holo.add(new T.LineSegments(new T.EdgesGeometry(sg, 1), add('#2bd9ff'))); sg.dispose();
    const sat = new T.Mesh(new T.SphereGeometry(2, 10, 8), new T.MeshBasicMaterial({ color: '#ffd23c', fog: false })); sat.position.set(24, 6, 0); holo.add(sat);
    const [u, v, w, h] = place(GLOW, 'ring', 1024), g = new T.PlaneGeometry(58, 58), U = g.attributes.uv; for (let i = 0; i < 4; i++) U.setXY(i, u + U.getX(i) * w, v + U.getY(i) * h); g.setAttribute('color', new T.Float32BufferAttribute(new Array(12).fill(0.9), 3)); const ring = new T.Mesh(g, MATS.glow); ring.rotation.set(-L + 0.25, 0, 0); holo.add(ring); part(globe.side).add(holo);
  }

  // ---------------------------------------------------------------- the gaming table, made to fit the board
  const table = new T.Group(); root.add(table); const chairs = {};
  const felt = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshStandardMaterial({ color: '#1d2340', roughness: 1 })); felt.rotation.x = -L; felt.position.y = -1.3; felt.receiveShadow = true; scene.add(felt);
  const slab = new T.Mesh(new T.BoxGeometry(1, 1.24, 1), new T.MeshStandardMaterial({ color: '#0d0b10', roughness: 0.8 })); slab.position.y = -0.66; slab.receiveShadow = true; scene.add(slab);
  let size = '', k = 1, W = 100, D = 60, k2 = 1;
  function build() {
    for (const m of [...table.children]) { table.remove(m); m.traverse(o => o.geometry?.dispose()); }
    const hw = W / 2 / k + RIM, hd = D / 2 / k + RIM, bw = W / 2 / k, bd = D / 2 / k, WD = '#9c6238'; // (in the room's own size)
    side = 'table'; base = new T.Matrix4();
    for (const s of [-1, 1]) { // rails, with a line of light underneath
      box3(-hw - 5, -4, s * (hd + 2.5) - 2.5, hw + 5, 1.4, s * (hd + 2.5) + 2.5, WD, { mat: 'wood', tile: 0.6 }); at(s * (hw + 2.5), -4, 0, L, () => box(0, 0, 0, hd * 2, 5.4, 5, WD, { mat: 'wood', tile: 0.6 }));
      box3(-hw, -1.2, s * hd - 0.4, hw, 0.2, s * hd + 0.4, '#22c8ff', { emit: 1 }); box3(s * hw - 0.4, -1.2, -hd, s * hw + 0.4, 0.2, hd, '#ff3cac', { emit: 1 });
      box3(-hw - 3, -9, s * (hd + 1) - 1.5, hw + 3, -4, s * (hd + 1) + 1.5, DARK, { mat: 'wood' }); box3(s * (hw + 1) - 1.5, -9, -hd, s * (hw + 1) + 1.5, -4, hd, DARK, { mat: 'wood' });
      for (const q of [-1, 1]) { ball(s * (hw + 2.5), 1.6, q * (hd + 2.5), 3.4, GOLD, { sy: 0.5 }); box(s * (hw - 6), FLOOR, q * (hd - 6), 10, -4 - FLOOR, 10, DARK, { mat: 'wood', flipUV: true }); box(s * (hw - 6), FLOOR, q * (hd - 6), 13, 5, 13, GOLD); }
    }
    // What lies around the board, each side in the style of its wall.
    const y = -1.3 / k, lx = -bw - RIM / 2, rx = -lx, bz = -bd - RIM / 2, fz = -bz, kk = Math.max(0.45, Math.min(1, bd / 34));
    at(lx, y, -bd * 0.66, 0.2, () => { cyl(0, 0, 0, 3.6, 3.2, 8, '#a06a3a', { mat: 'wood', tile: 0.3, flipUV: true, seg: 16 }); for (const q of [1, 6]) cyl(0, q, 0, 3.75, 3.75, 0.9, GOLD, { seg: 16 }); ball(0, 7.8, 0, 3.3, '#fff6e0', { sy: 0.35 }); box(-4.8, 1.6, 0, 1.2, 5, 1.4, DARK); box(-4, 1.6, 0, 2, 1.2, 1.4, DARK); box(-4, 5.6, 0, 2, 1.2, 1.4, DARK); });
    at(lx, y, -bd * 0.12, 1.45, () => { pic(0, 0.3, 0, 21 * kk, 15 * kk, 'parch', { rx: -L }); for (const s of [-1, 1]) rod([s * 10.5 * kk, 0.9, -8 * kk], [s * 10.5 * kk, 0.9, 8 * kk], 0.9, '#cdb37c'); }); at(lx, y, bd * 0.52, 0, () => { cyl(0, 0, 0, 4.4, 5, 0.9, GOLD, { seg: 18 }); cyl(0, 0.9, 0, 1.5, 1.7, 6, '#f1e6c9'); for (const a of [0, L]) glow(0, 9.4, 0, 3, 5, 'flame', '#ffffff', 0.7, { ry: a }); glow(0, 1.2, 0, 24, 24, 'halo', '#ff8a2a', 0.35, { rx: -L }); for (const [a, b] of [[3, 4], [-3, 3.6], [4.6, -1.4]]) cyl(a, 0.9, b, 1.1, 1.1, 0.4, '#ffd24a', { seg: 10 }); });
    at(rx, y, -bd * 0.6, -0.35, () => { box(0, 0, 0, 10 * kk, 0.8, 14.6 * kk, '#59667a'); pic(0, 0.95, 0, 9 * kk, 13.4 * kk, 'tablet', { emit: 1.05, rx: -L }); }); at(rx, y, 0, 0.5, () => { box(0, 0, 0, 7, 1, 7, '#39455a'); box(0, 1, 0, 4.6, 4.6, 4.6, '#0c6f8c', { emit: 1 }); for (const a of [-1, 1]) for (const b of [-1, 1]) { rod([a * 2.4, 1, b * 2.4], [a * 2.4, 5.8, b * 2.4], 0.24, '#aef4ff', { emit: 1 }); rod([-2.4, a > 0 ? 5.8 : 1, b * 2.4], [2.4, a > 0 ? 5.8 : 1, b * 2.4], 0.24, '#aef4ff', { emit: 1 }); rod([b * 2.4, a > 0 ? 5.8 : 1, -2.4], [b * 2.4, a > 0 ? 5.8 : 1, 2.4], 0.24, '#aef4ff', { emit: 1 }); } glow(0, 0.4, 0, 22, 22, 'halo', '#22d0ff', 0.6, { rx: -L }); }); at(rx, y, bd * 0.62, 0, () => { cyl(0, 0, 0, 2.6, 2.6, 7.6, '#2a3240', { seg: 16 }); cyl(0, 2, 0, 2.7, 2.7, 3.4, '#38ff9a', { emit: 0.95, seg: 16 }); cyl(0, 7.6, 0, 2.3, 2.6, 0.5, STEEL, { seg: 16 }); });
    at(0, y, bz, 0, () => { pic(0, 0.2, 0, 26, 15, 'mat', { rx: -L }); d20(-3, 3.9, 0, 4.4, '#7a2fd0', '#e8d0ff'); cube(4.6, 0.2, 2.4, 3.2, '#d9283c', 0.5); d20(6.4, 2.4, -3.2, 2.5, '#0f9aa8', '#d0fbff', 1.2); }); pad(hw * 0.45, y, bz + 1, '#f0f0f4', 1.15, -0.35); at(-hw * 0.48, y, bz, 0, () => { cyl(0, 0, 0, 6, 4, 4, '#c2305a', { seg: 20 }); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * 5; ball(Math.cos(a) * r, 4.4 + (1 - r / 5) * 1.4, Math.sin(a) * r, 1.1, i % 4 ? '#ffd98a' : '#fff0c0', { seg: 6, rows: 4 }); } }); for (const [i, c] of [[0, '#7d2430'], [1, '#2c4a7a'], [2, '#5a8c5a']]) mini(hw * 0.64 + i * 5 - 1, y, bz - 2 + (i % 2) * 4, 0.95, c);
    at(-bw * 0.7, y, fz, 0.15, () => { box(0, 0, 0, 16, 1.6, 12, WOOD, { mat: 'wood', tile: 0.3 }); box(0, 1.6, 0, 13.6, 0.1, 9.6, '#6b1626'); d20(-2.6, 3.4, 0.6, 2.2, '#e0a93a', '#fff2c0'); cube(2.6, 1.7, -1, 2.2, '#f0ead8', 0.7); cube(3, 1.7, 2.4, 1.9, '#26262e', 0.2); }); at(bw * 0.7, y, fz, -0.1, () => { ['#1f5fa8', '#e0a52e', '#b3263a', '#2e8a57'].forEach((c, i) => at(-6 + i * 3.6, 0.2 + i * 0.12, i * 0.4, 0.3 - i * 0.2, () => { box(0, 0, 0, 6, 0.15, 8.6, '#f4efe2'); box(0, 0.15, 0, 5.2, 0.06, 7.8, c); })); cyl(10, 0, -1, 0.5, 0.5, 0.1, GOLD); });
    join(table);
    for (const [n, x, z, t] of [['left', -hw - 17, -6, L], ['right', hw + 17, 4, -L], ['back1', -bw * 0.52, -hd - 18, 0.12], ['back2', bw * 0.52, -hd - 18, -0.12], ['front1', -bw * 0.5, hd + 18, Math.PI - 0.1], ['front2', bw * 0.5, hd + 18, Math.PI + 0.1]]) { chairs[n] = new T.Group(); table.add(chairs[n]); at(x, FLOOR, z, t, () => n === 'left' ? chair('#7d1420', GOLD, 'throne') : n === 'right' ? chair('#d6dee8', '#22d0ff', 'neon') : chair(n.endsWith('1') ? '#17171f' : '#1b1430', n.endsWith('1') ? '#e8283c' : '#8a4dff')); join(chairs[n]); }
    felt.scale.set((hw * 2 + 1) * k, (hd * 2 + 1) * k, 1); slab.scale.set(W + 1.6, 1, D + 1.6);
  }

  // Whatever is behind the camera, or between it and the board, is left out.
  function look() {
    const x = camera.position.x / k, y = camera.position.y / k, z = camera.position.z / k, far = Math.hypot(x, z), o = 22;
    const show = { left: x > -X + o, right: x < X - o, back: z > BACK + o, front: z < FRONT - o, top: y < CEIL - 4 };
    for (const n in show) if (sides[n]) sides[n].visible = show[n];
    for (const [n, g] of Object.entries(chairs)) { const [a, b] = n === 'left' ? [-1, 0] : n === 'right' ? [1, 0] : n[0] === 'b' ? [0, -1] : [0, 1]; g.visible = far < 30 || (x * a + z * b) / far < 0.3; }
    for (const m of moving) m.rotation.y = Math.atan2(camera.position.x - m.position.x * k, camera.position.z - m.position.z * k);
  }

  // ---- a little life: fire flickers and the hologram turns, ten times a second at most, and only
  // while this computer keeps up easily.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(pointer: coarse)').matches;
  const v = new T.Vector3(), inView = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; o.getWorldPosition(v).project(camera); return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.1; };
  let next = 0, drew = 0, slow = 0, off = still;
  function tick(now) {
    if (off || !root.visible) return false;
    if (drew) { const d = now - drew; drew = 0; if (d < 500) slow = d > 30 ? slow + 1 : Math.max(0, slow - 0.25); if (slow > 8) { off = true; return false; } }
    if (now < next || document.hidden) return false; next = now + 100; if (![...moving, ...(holo ? [holo] : [])].some(inView)) return false; const t = now / 1000;
    for (const m of moving) { const p = m.userData.p; m.scale.set(1 + Math.sin(t * 7 + p) * 0.1, 1 + Math.sin(t * 9.1 + p * 2) * 0.13 + Math.sin(t * 5.3 + p) * 0.08, 1); }
    if (holo) holo.rotation.y = t * 0.35;
    drew = now; return true;
  }
  return {
    // The board's size, in the units of the 3D table. A tall board gets a bigger room.
    fit(w, d) { const key = w.toFixed(1) + ',' + d.toFixed(1); if (key === size) return; size = key; W = w; D = d; k = Math.max(1, Math.max(w / 100, d / 78)); root.scale.setScalar(k); build(); look(); redraw(); },
    show(on) { root.visible = felt.visible = on; slab.visible = on; },
    board(on) { slab.visible = on && root.visible; },
    scale: () => k, look, tick, moving: () => !off, parts: sides,
  };
}
