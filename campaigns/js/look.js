// The colors of the site. Loaded before anything is drawn (a plain script, not a module), so a page never
// shows one theme and then jumps to another. Used by campaigns/index.html and, for a sheet inside a
// campaign, by the character builder.
//
// The stylesheets hold the 7 Deadly Seas colors as their starting values, and that look needs nothing from
// here. Any other look is a set of values for the same names (--bar, --paper, …) put on top of them.
//   main pages (outside a campaign)      HOUSE
//   a campaign                           campaigns.settings.theme: { id } or { id: 'custom', bar, button, trim, page, mode }
//                                        nothing saved = 7 Deadly Seas, so older campaigns look as they always did
(() => {
  const root = document.documentElement, KEEP = '7ds-look-';

  // ------------------------------------------------------------ color sums (OKLCH: even steps of lightness)
  const hexOk = h => /^#[0-9a-f]{6}$/i.test(h || '');
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const lum = h => { const [r, g, b] = rgb(h).map(lin); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  function lch(h) {
    const [r, g, b] = rgb(h).map(lin);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
  }
  function hex(L, C, H) {
    for (let c = C; ; c = c > .004 ? c * .92 : 0) { // less color until the screen can show it
      const A = c * Math.cos(H), B = c * Math.sin(H), l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
      const v = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
      if (!c || v.every(x => x > -.002 && x < 1.002)) return '#' + v.map(x => Math.round(255 * Math.min(1, Math.max(0, x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055))).toString(16).padStart(2, '0')).join('');
    }
  }
  // The color itself, or the nearest lighter/darker one that can be read on every one of `on`.
  function readable(h, on, want) {
    const good = x => on.every(o => contrast(x, o) >= want); if (good(h)) return h;
    const [L, C, H] = lch(h), up = lum(on[0]) < .18;
    for (let i = 1; i <= 50; i++) { const l = L + (up ? 1 : -1) * i * .02; if (l <= 0 || l >= 1) break; const x = hex(l, C, H); if (good(x)) return x; }
    return up ? '#ffffff' : '#000000';
  }
  const textOn = (h, H) => [hex(.95, .02, H), hex(.17, .02, H), '#ffffff', '#000000'].find(x => contrast(x, h) >= 4.5);

  // ------------------------------------------------------------ a whole look from four colors
  // bar = the top bar, button = buttons and the chosen menu line, trim = lines and highlights, page = tint of the paper.
  // Whatever is picked, text is kept readable: colors used for words are lightened or darkened as needed.
  function derive({ bar, button, trim, page }) {
    const [, pc, ph] = lch(page), [bl, bc, bh] = lch(bar), [, tc, th] = lch(trim), k = Math.min(1, pc / .09);
    const day = (l, c) => hex(l, c * k, ph), dark = (l, c) => hex(l, c * k, ph), ld = (a, b) => `light-dark(${a},${b})`;
    const L = { bg: day(.9, .04), paper: day(.965, .02), paper2: day(.925, .033), paper3: day(.885, .045) }, D = { bg: dark(.2, .022), paper: dark(.265, .03), paper2: dark(.31, .036), paper3: dark(.35, .042) };
    const lightOn = [L.paper2, L.paper, L.bg], darkOn = [D.paper2, D.paper, D.bg], words = [readable(trim, lightOn, 4.5), readable(trim, darkOn, 4.5)];
    const onbar = textOn(bar, bh), onsea = textOn(button, lch(button)[2]), night = hex(.24, Math.min(bc, .05), bh);
    const v = {
      bg: ld(L.bg, D.bg), paper: ld(L.paper, D.paper), paper2: ld(L.paper2, D.paper2), paper3: ld(L.paper3, D.paper3),
      ink: ld(day(.22, .025), dark(.93, .02)), mute: ld(readable(day(.46, .035), lightOn, 4.5), readable(dark(.75, .025), darkOn, 4.5)), line: ld(day(.8, .055), dark(.41, .045)),
      field: ld(day(.985, .012), dark(.225, .026)), field2: ld(day(.985, .012), dark(.225, .026)), well: ld(day(.86, .045), dark(.18, .02)), hover: ld(day(.935, .035), dark(.33, .04)), stat: ld(day(.975, .016), dark(.235, .026)), aloud: ld(day(.93, .045), dark(.33, .04)),
      bar, bar2: hex(Math.max(.12, bl - .06), bc, bh), onbar, barline: `color-mix(in srgb,${bar} 68%,${onbar})`, barhi: readable(trim, [bar], 3), onbarhi: textOn(readable(trim, [bar], 3), th), camp: readable(trim, [bar], 4.5),
      sea: button, onsea, sea2: hex(.38, Math.min(bc, .07), bh), tick: button, sea3: hex(.2, Math.min(bc, .05), bh),
      gold: trim, ongold: textOn(trim, th), brass: ld(...words), link: ld(...words), brassbg: ld(hex(.9, Math.min(tc, .07), th), hex(.33, Math.min(tc, .05), th)), note: ld(hex(.92, Math.min(tc, .06), th), hex(.33, Math.min(tc, .05), th)),
      head: ld(...words), title: 'var(--ink)', gmtag: readable(trim, [bar], 4.5), lit: readable(trim, [night], 5.5), deep: hex(.16, Math.min(bc, .03), bh), deep2: hex(.25, Math.min(bc, .045), bh)
    };
    v.veil = v.veilh = rgb(hex(.21, Math.min(bc, .045), bh)).join(' ');
    return v;
  }

  // ------------------------------------------------------------ ready-made looks
  const seed = (id, name, note, mode, bar, button, trim, page) => ({ id, name, note, mode, bar, button, trim, page });
  const READY = [
    seed('seas', '7 Deadly Seas', 'Deep sea and parchment', '', '#0f3347', '#0f3347', '#c8962f', '#cdb88f'),
    seed('wilds', 'Elderwood', 'Forest, moss and old gold', '', '#1d3a26', '#2c5e3a', '#b8923a', '#a9ab7c'),
    seed('frost', 'Frozen North', 'Ice, slate and silver', '', '#22384d', '#2f6690', '#7fb2cf', '#93b0c9'),
    seed('crimson', 'Crimson Court', 'Blood red, black and rose', 'dark', '#2a0d12', '#9c1f30', '#c9828a', '#8f5a5e'),
    seed('arcane', 'Arcane Tower', 'Violet, midnight and starlight', 'dark', '#241a45', '#6a45c4', '#b79cf2', '#6d62a0'),
    seed('desert', 'Sunken Dunes', 'Sandstone, clay and turquoise', 'light', '#6b3a20', '#a4491f', '#1f8a8a', '#d9b27c'),
    seed('neon', 'Neon City', 'Black glass, cyan and magenta', 'dark', '#0c0f1c', '#d6247f', '#25c7de', '#4a5578'),
    seed('grave', 'Hollow Grave', 'Bone, ash and sickly green', 'dark', '#1b1d1b', '#5f7a3a', '#9db06a', '#83857a')
  ];
  const READY_BY = Object.fromEntries(READY.map(t => [t.id, t]));

  // The site's own look (Kyle, December 2026: orange, black and bronze). Chosen by hand rather than worked out.
  const pair = (light, dark) => Object.fromEntries(Object.keys(light).map(k => [k, `light-dark(${light[k]},${dark[k]})`]));
  const HOUSE = { id: 'house', name: 'Plot & Party', note: 'Orange, black and bronze', mode: 'dark', bar: '#f07d18', button: '#f5831f', trim: '#b87a42', page: '#35261a',
    v: { ...pair({
      bg: '#f3ebe2', paper: '#fffdfa', paper2: '#faf0e5', paper3: '#f0dfcd', ink: '#1a1410', mute: '#66584b', line: '#dcbf9f',
      field: '#ffffff', field2: '#ffffff', well: '#e8d5c2', hover: '#fbefe2', stat: '#fffaf4', aloud: '#fce8d2', note: '#ffe3c4',
      brassbg: '#fddcb8', brass: '#8a5420', link: '#a84a05', head: '#a84a05', title: '#a34704', red: '#a8281f', green: '#2f6b3a' }, {
      bg: '#0d0a08', paper: '#19130f', paper2: '#271c14', paper3: '#35261a', ink: '#f7ede1', mute: '#c0ae9b', line: '#5f422a',
      field: '#100c09', field2: '#100c09', well: '#0a0705', hover: '#2d2017', stat: '#140f0b', aloud: '#2f2015', note: '#3e2712',
      brassbg: '#40280f', brass: '#e3a468', link: '#ffa04d', head: '#ff9a3d', title: '#ff9a3d', red: '#ff8278', green: '#86d293' }),
      bar: '#f07d18', bar2: '#ffb46e', onbar: '#170b03', barline: '#a14f0b', barhi: '#170b03', onbarhi: '#ffb46e', camp: '#341704',
      gmtag: '#170b03', sea: '#f5831f', onsea: '#170b03', sea2: '#5a3416', sea3: '#1a110a', tick: '#d9690c', gold: '#b87a42',
      ongold: '#170b03', veil: '14 9 6', veilh: '14 9 6', lit: '#ff9a3d', deep: '#0a0705', deep2: '#21170f' } };
  const css = v => `:root[data-look]{${Object.entries(v).map(([k, x]) => `--${k}:${x}`).join(';')}}`;
  const clean = t => { // what is saved is only trusted this far
    if (!t || typeof t !== 'object') return null;
    if (t.id === 'custom') return ['bar', 'button', 'trim', 'page'].every(k => hexOk(t[k])) ? { id: 'custom', bar: t.bar, button: t.button, trim: t.trim, page: t.page, mode: ['light', 'dark'].includes(t.mode) ? t.mode : '' } : null;
    if (t.id === 'house') return HOUSE;
    return t.id !== 'seas' && READY_BY[t.id] || null;
  };
  const values = t => t.v || derive(t);

  let mode = ''; const sheet = document.createElement('style'); document.head.append(sheet);
  // Light or dark: the person's own choice on the account page first, then the look's, then the device's.
  function light() {
    let own = ''; try { own = localStorage.getItem('7ds-theme') || ''; } catch { /* no storage */ }
    if (own || mode) root.dataset.theme = own || mode; else delete root.dataset.theme;
  }
  function show(theme) {
    const t = clean(theme), v = t && values(t);
    mode = t?.mode || ''; sheet.textContent = v ? css(v) : ''; if (v) root.dataset.look = t.id; else delete root.dataset.look;
    light(); document.querySelector('meta[name=theme-color]')?.setAttribute('content', v ? v.bar : '#0f3347');
  }
  const kept = cid => { try { return JSON.parse(localStorage.getItem(KEEP + cid)); } catch { return null; } };
  const house = () => show(HOUSE);
  // A campaign's look as last seen on this device, until its real one is known.
  const campaign = (cid, theme) => {
    if (theme === undefined) return show(kept(cid));
    try { if (clean(theme)) localStorage.setItem(KEEP + cid, JSON.stringify(theme)); else localStorage.removeItem(KEEP + cid); } catch { /* no storage: only the first moment looks different */ }
    show(theme);
  };
  const route = hash => { const [, c, cid] = hash.split('/'); if (c === 'c' && cid) campaign(decodeURIComponent(cid)); else house(); };
  window.Looks = { READY, HOUSE, show, house, campaign, route, light, clean, derive, contrast, values };

  const embedded = new URLSearchParams(location.search).get('campaign');
  if (/\/builder\//.test(location.pathname)) { if (embedded) campaign(embedded); else light(); } else if (embedded && /\/characters\//.test(location.pathname)) campaign(embedded); else route(location.hash);
})();
