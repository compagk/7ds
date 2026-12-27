// The sea under the 3D tabletop: moving water, sky and weather, ships that ride the waves with whoever
// stands on their deck, and what a battle looks like (shots, splinters, spray, ropes, a sinking ship).
// table3d.js makes one of these when the board is at sea and calls step() for every frame.
// Everything here is only a picture: where ships and tokens are is decided by the tabletop.
import { onShip } from './seamodel.js';

// Colours are written as they appear on screen (sRGB). amp = how high the waves are, in squares.
const LOOK = {
  day: { zen: '#2f78b7', hor: '#c4e2ea', deep: '#0b4a63', mid: '#1f8a96', sun: '#fff3d6', dir: [-0.45, 0.62, 0.55], amp: 0.3, cloud: 0.42, cloudC: '#ffffff', fog: 0.0016, hemi: [0xfff6e6, 0x2b6478, 1.75], light: [0xfff1d8, 2.4], glint: 1 },
  dusk: { zen: '#3a3f77', hor: '#f3a56a', deep: '#1b2f52', mid: '#7b5a78', sun: '#ffd08a', dir: [-0.8, 0.17, -0.55], amp: 0.3, cloud: 0.5, cloudC: '#f7b48c', fog: 0.0018, hemi: [0xffd9b8, 0x33405f, 1.45], light: [0xffb070, 2.3], glint: 1.5 },
  night: { zen: '#050b1d', hor: '#23405f', deep: '#04121f', mid: '#143a54', sun: '#dfeaff', dir: [0.5, 0.5, -0.65], amp: 0.28, cloud: 0.36, cloudC: '#33506e', fog: 0.002, hemi: [0x9db8e0, 0x0b1a2c, 1.15], light: [0xbfd3ff, 1.3], glint: 0.9, stars: 1 },
  fog: { zen: '#aebdc0', hor: '#c9d3d2', deep: '#3b5f66', mid: '#7c9c9e', sun: '#f4f6ee', dir: [-0.3, 0.8, 0.4], amp: 0.2, cloud: 0.1, cloudC: '#dfe6e4', fog: 0.011, hemi: [0xf1f6f5, 0x67808a, 2], light: [0xf5f5ea, 1.0], glint: 0.15 },
  storm: { zen: '#1b2732', hor: '#54646c', deep: '#0b2430', mid: '#2b5560', sun: '#b8c8cc', dir: [-0.4, 0.6, 0.4], amp: 0.62, cloud: 0.86, cloudC: '#3b4952', fog: 0.0042, hemi: [0xb9c9d2, 0x1d2f3a, 1.35], light: [0xc7d6de, 1.2], glint: 0.25, rain: 1 },
};
const MAX = 6; // ships that leave a wake
const WAVES = [[0.93, 0.37, 0.135, 0.42, 0.55], [0.35, 0.94, 0.24, 0.27, 0.8], [-0.6, 0.8, 0.43, 0.16, 1.1], [0.99, -0.14, 0.75, 0.1, 1.5]]; // direction, 2π/length, height, speed
const f1 = n => (Number.isInteger(n) ? n + '.0' : String(n));
const WAVE_GL = `float wave(vec2 p, float t, float amp) { return amp * (${WAVES.map(w => `${f1(w[3])} * sin(dot(p, vec2(${f1(w[0])}, ${f1(w[1])})) * ${f1(w[2])} + t * ${f1(w[4])})`).join(' + ')}); }
vec2 slope(vec2 p, float t, float amp) { vec2 g = vec2(0.0); float c;
${WAVES.map(w => `c = cos(dot(p, vec2(${f1(w[0])}, ${f1(w[1])})) * ${f1(w[2])} + t * ${f1(w[4])}) * ${f1(w[3] * w[2])}; g += c * vec2(${f1(w[0])}, ${f1(w[1])});`).join('\n')} return g * amp; }
`;
// Rough water: long swells with sharp crests and flat troughs, on top of the small waves. Direction, 2π/length, share of the height, speed.
const SWELL = [[0.83, 0.56, 0.3, 0.46, 1.15], [0.97, -0.24, 0.46, 0.27, 1.5], [0.3, 0.95, 0.2, 0.27, 0.85]], TALL = 1.7; // TALL: the highest swell, in squares
const SWELL_GL = `vec3 swell(vec2 p, float t) { vec3 r = vec3(0.0); float a, u, c;
${SWELL.map(w => `a = dot(p, vec2(${f1(w[0])}, ${f1(w[1])})) * ${f1(w[2])} + t * ${f1(w[4])}; u = 0.5 + 0.5 * sin(a); c = pow(u, 1.4); r.x += ${f1(w[3])} * (2.0 * c * u - 0.75); r.yz += ${f1(w[3] * w[2] * 2.4)} * c * cos(a) * vec2(${f1(w[0])}, ${f1(w[1])});`).join('\n')} return r; }
`;
const swellAt = (px, pz, t) => { let h = 0; for (const w of SWELL) h += w[3] * (2 * (0.5 + 0.5 * Math.sin((px * w[0] + pz * w[1]) * w[2] + t * w[4])) ** 2.4 - 0.75); return h; };
const NOISE_GL = `float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
vec3 noiseD(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f); float a = hash(i), b = hash(i + vec2(1.0, 0.0)) - a, c = hash(i + vec2(0.0, 1.0)) - a, d = hash(i + vec2(1.0, 1.0)) - a - b - c; return vec3(a + b * u.x + c * u.y + d * u.x * u.y, du * (vec2(b, c) + d * u.yx)); } // the height, and how steep it is
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03 + 7.1) * 0.27 + noise(p * 4.1 + 3.7) * 0.15 + noise(p * 8.3) * 0.08; }
`;
const smooth = k => k * k * (3 - 2 * k), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const turnTo = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

// ---- the course a ship steers from one place to another
// a, b: { x, z, r, L, B }, others: ships in the way, all in world units; cell: one square. Gives
// { at(k): where she is at k = 0..1, len: how far that is, dr: how far she turns }. She never sails
// through another ship: where the straight way is blocked she goes round, astern if that is as short.
const ahead = r => [Math.sin(r), Math.cos(r)];
function apart(p, r, L, B, o) { // open water between two hulls (each a line with a round edge)
  const [px, pz] = ahead(r), [ox, oz] = ahead(o.r), h = Math.max(0, L - B), H = Math.max(0, o.L - o.B); let best = Infinity;
  for (let i = -3; i <= 3; i++) { const x = p.x + px * h * i / 3 - o.x, z = p.z + pz * h * i / 3 - o.z, k = clamp(x * ox + z * oz, -H, H); best = Math.min(best, Math.hypot(x - ox * k, z - oz * k)); }
  return best - B - o.B;
}
export function course(a, b, others, cell) {
  const dist = Math.hypot(b.x - a.x, b.z - a.z), short = turnTo(a.r, b.r), [ax, az] = ahead(a.r), [bx, bz] = ahead(b.r), tries = [];
  const spare = others.map(o => Math.min(cell, apart(a, a.r, a.L, a.B, o), apart(b, b.r, a.L, a.B, o)) - 0.35 * cell);
  const way = (dr, wx, wz) => {
    // A change of heading is sailed as an arc: on along the old course, round, and in along the new one.
    const part = Math.min(1, Math.abs(dr) / Math.PI), T = part * (a.L * 2 + dist * 0.35), side = Math.sign(dr) * part * a.L * 1.3; wx += az * side; wz -= ax * side;
    const at = k => { const j = 1 - k, p = 3 * j * j * k, q = 3 * j * k * k, w = 4 * j * k; return {
      x: a.x * (j * j * j + p) + b.x * (q + k * k * k) + ax * T * p - bx * T * q + wx * w, z: a.z * (j * j * j + p) + b.z * (q + k * k * k) + az * T * p - bz * T * q + wz * w, r: a.r + dr * smooth(k) }; };
    let len = 0, hit = 0, last = a; for (let i = 1; i <= 24; i++) { const p = at(i / 24); len += Math.hypot(p.x - last.x, p.z - last.z); last = p; others.forEach((o, n) => { hit = Math.max(hit, spare[n] - apart(p, p.r, a.L, a.B, o)); }); }
    const mid = at(0.5), room = others.length && part > 0.8 ? Math.min(a.L * 2, ...others.map(o => apart(mid, mid.r, a.L, a.B, o))) : 0; // (coming about, she turns away from the others)
    return { at, len, dr, hit, cost: len - room };
  };
  for (const dr of Math.abs(short) > 2.6 ? [short, short - Math.sign(short) * 2 * Math.PI] : [short]) {
    const straight = way(dr, 0, 0); tries.push(straight); if (straight.hit <= 0) continue;
    for (const o of others) { const [fx, fz] = ahead(o.r); for (const [x, z, more] of [[-fx, -fz, 0], [fx, fz, 1], [fz, -fx, 1], [-fz, fx, 1]]) for (let g = 1; g <= 9; g++) { const w = way(dr, x * o.L * g * 0.6, z * o.L * g * 0.6); if (w.hit <= 0) { w.cost += more * o.L; tries.push(w); break; } } }
  }
  return tries.sort((p, q) => p.hit - q.hit > 1e-6 && p.hit > 0 ? 1 : q.hit - p.hit > 1e-6 && q.hit > 0 ? -1 : p.cost - q.cost)[0];
}

// t: what the 3D table lends us { T, scene, camera, controls, renderer, sun, hemi, propObjs, tokObjs, ctx, cell(): one square in world units, squares(): squares across, dragging(): id }
export function openSea(t) {
  const { T, scene, camera, controls, propObjs, tokObjs, ctx } = t;
  const cv = t.renderer.domElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const G = new T.Group(); scene.add(G);
  const rgb = h => { const n = parseInt(h.slice(1), 16); return new T.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
  let cell = t.cell(), look = LOOK.day, sky = '', speed = 0, want = 0, now = 0, last = 0, wind = 0, head = 0, headSet = false;
  const off = new T.Vector2();

  // ---- water and sky
  const U = { t: { value: 0 }, off: { value: off }, amp: { value: 0.15 }, rough: { value: 0 }, cell: { value: cell }, zen: { value: rgb(LOOK.day.zen) }, hor: { value: rgb(LOOK.day.hor) }, deep: { value: rgb(LOOK.day.deep) }, mid: { value: rgb(LOOK.day.mid) },
    sunC: { value: rgb(LOOK.day.sun) }, sunD: { value: new T.Vector3(0, 1, 0) }, glint: { value: 1 }, haze: { value: 0.002 }, flash: { value: 0 }, cloud: { value: 0.4 }, cloudC: { value: rgb('#ffffff') }, stars: { value: 0 },
    shipP: { value: Array.from({ length: MAX }, () => new T.Vector4()) }, shipD: { value: Array.from({ length: MAX }, () => new T.Vector4()) } }; // shipD: half length, half width, how hard she runs; shipP: place and heading
  Object.assign(U, { eye: { value: 0 }, lid: { value: 0 }, eyeP: { value: new T.Vector4(0, 0, 1, 0) }, eyeR: { value: 26 }, eyeL: { value: new T.Vector3(0, 0, 1) } }); // eye: how dark the water is, lid: how far it is open, eyeP: its place and long axis, eyeR: half its length, eyeL: where it looks, and its pupil
  U.bend = { value: Array.from({ length: MAX }, () => new T.Vector2()) }; // how the wake curves after a turn
  // The water fills the screen and is drawn anew all the time, so its costly parts (noise) are worked out
  // only for the dots that show them: grain is the lace of the foam, asked for where there is foam.
  const GRAIN = 'if (grain < 0.0) grain = fbm(p * 5.5 + vec2(t * 0.12, 0.0));';
  const water = new T.Mesh(new T.PlaneGeometry(1, 1, 150, 150), new T.ShaderMaterial({ uniforms: U,
    // The sheet follows the camera, with its fine middle where people look and its edge at the horizon.
    vertexShader: `uniform float t, amp, cell, rough; uniform vec2 off; varying vec3 vW; varying float vH, vS; ${WAVE_GL}${SWELL_GL}
      void main() { vec2 q = position.xy * 2.0; vec2 s = sign(q) * (abs(q) * 70.0 + pow(abs(q), vec2(4.0)) * 1100.0); vec3 w = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; w.x += s.x; w.z -= s.y;
      float far = 1.0 - smoothstep(60.0, 260.0, length(s)); vH = wave((w.xz + off) * 0.5 / cell, t, 1.0) * far; w.y = vH * amp; vS = 0.0; if (rough > 0.001) { vS = swell((w.xz + off) * 0.5 / cell, t).x * far; w.y += vS * rough * ${f1(TALL)} * cell; } vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float t, amp, cell, glint, haze, flash, rough, eye, lid, eyeR; uniform vec4 eyeP; uniform vec3 eyeL; uniform vec2 off; uniform vec3 zen, hor, deep, mid, sunC, sunD; uniform vec4 shipP[${MAX}], shipD[${MAX}]; uniform vec2 bend[${MAX}]; varying vec3 vW; varying float vH, vS; ${WAVE_GL}${SWELL_GL}${NOISE_GL}
      void main() {
        vec2 p = (vW.xz + off) * 0.5 / cell; vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW), near = 1.0 - smoothstep(30.0, 240.0, dist);
        if (dist > 900.0) { gl_FragColor = vec4(hor + flash * 0.35, 1.0); return; } // (nothing but haze)
        vec2 g = slope(p, t, 0.55) * 0.9;
        vec2 a = p * 2.1 + vec2(t * 0.35, t * 0.22), b = p * 4.7 - vec2(t * 0.3, -t * 0.4);
        vec3 nd = noiseD(a) + 0.5 * noiseD(b); float n0 = nd.x;
        g += nd.yz * (0.2 + 0.12 * rough) * mix(0.35, 1.0, near);
        vec3 sw = vec3(0.0); if (rough > 0.001) { sw = swell(p, t); g += sw.yz * rough * ${f1(TALL * 0.5)} * (1.0 - smoothstep(120.0, 420.0, dist)); }
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y)); float nv = max(dot(N, V), 0.0), fres = 0.04 + 0.96 * pow(1.0 - nv, 4.0);
        vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 skyC = mix(hor, zen, pow(clamp(R.y, 0.0, 1.0), 0.55));
        vec3 col = mix(deep, mid, clamp(0.28 + vH * 0.42 + g.x * 0.25 + 0.16 * n0, 0.0, 1.0));
        if (rough > 0.001) { // dark, heavy water, with light coming through the thin tops
          float top = smoothstep(0.1, 0.95, vS) * rough; col = mix(col, deep * mix(0.5, 1.0, smoothstep(-0.7, 0.3, vS)), 0.62 * rough); col += mid * vec3(0.55, 1.05, 0.9) * top * (0.3 + 0.5 * pow(1.0 - nv, 2.0)); }
        if (eye > 0.001) { // something under the ship, wider than she is: first only darkness, then the eye
          vec2 d = (vW.xz - eyeP.xy) / eyeR, q = vec2(dot(d, eyeP.zw), dot(d, vec2(-eyeP.w, eyeP.z))) + g * 0.035; float aq = abs(q.x), wide = length(q * vec2(0.62, 0.8));
          col = mix(col, vec3(0.004, 0.035, 0.036) + deep * 0.12, eye * 0.94 * (1.0 - smoothstep(0.75, 1.75, wide + 0.12 * n0)));
          if (lid > 0.001) {
            float arch = pow(max(0.0, 1.0 - aq * aq), 0.8), h = 0.56 * lid * arch, ay = abs(q.y), in1 = smoothstep(0.0, 0.035, h - ay) * step(aq, 1.0);
            float fold = 0.5 + 0.5 * sin((ay - h) * 46.0 + n0 * 2.0 + q.x * 3.0), skin = exp(-max(0.0, ay - h) * 5.0) * smoothstep(1.35, 0.7, aq) * (1.0 - in1);
            col += skin * lid * (vec3(0.02, 0.085, 0.06) * (0.4 + fold) + vec3(0.16, 0.075, 0.01) * exp(-max(0.0, ay - h) * 22.0));
            vec2 i = q - eyeL.xy; float r = length(i) / 0.5; vec2 dir = i / (length(i) + 0.001); float ray = noise(dir * 9.0 + r * 1.3) * 0.55 + noise(dir * 23.0 - r * 2.0) * 0.45, fleck = noise(i * 34.0);
            vec3 iris = mix(vec3(1.0, 0.62, 0.14), vec3(0.62, 0.17, 0.03), smoothstep(0.3, 1.0, r + 0.25 * (ray - 0.5))) * (0.22 + 1.35 * ray * ray + 0.35 * fleck * ray); iris += vec3(1.0, 0.7, 0.25) * 0.45 * exp(-abs(r - 0.36) * 9.0) * ray;
            vec3 white = vec3(0.03, 0.09, 0.07) * (0.5 + noise(q * 13.0)); vec3 e = mix(iris, white, smoothstep(0.9, 1.04, r)) * (1.0 - 0.75 * exp(-abs(r - 1.0) * 16.0));
            float tall = 1.0 - pow(min(1.0, abs(i.y) / 0.43), 2.0), slit = abs(i.x) - 0.15 * eyeL.z * sqrt(max(0.0, tall)); e = mix(e, vec3(0.004, 0.008, 0.01), 1.0 - smoothstep(-0.012, 0.014, slit));
            e *= smoothstep(0.0, 0.16, h - ay) * 0.75 + 0.25; vec2 spot = i - vec2(0.17, -0.2); e += vec3(0.75, 0.85, 0.8) * (1.0 - smoothstep(0.02, 0.05, length(spot * vec2(1.0, 1.4)))) * step(0.5, lid);
            col = mix(col, e, in1 * 0.96); } }
        col = mix(col, skyC, clamp(fres * (0.72 - 0.17 * rough) * (1.0 - 0.6 * eye), 0.0, 0.8));
        float sp = max(dot(R, sunD), 0.0); col += sunC * glint * (pow(sp, 260.0) * 1.1 + pow(sp, 40.0) * 0.16);
        float grain = -1.0, foam = 0.0; if (vH > 0.52) { ${GRAIN} foam = smoothstep(0.52, 0.95, vH) * smoothstep(0.45, 0.72, grain) * 0.75; }
        if (rough > 0.001) { // breaking crests, the lace they leave on their backs, and streaks torn along the wind
          vec2 wd = vec2(0.83, 0.56); float lee = dot(sw.yz, wd), al = dot(p, wd), ac = dot(p, vec2(-wd.y, wd.x)), patchy = noise(p * 0.55 + 3.1), lace = 0.0;
          float top2 = vS + (patchy - 0.5) * 0.9 + vH * 0.15, crest = smoothstep(0.62, 1.05, top2), front = smoothstep(-0.12, 0.3, lee);
          if (top2 > 0.0) { ${GRAIN} float torn = noise(p * vec2(4.1, 5.2) - wd * t * 0.4) * 0.6 + grain * 0.4;
          foam += rough * crest * smoothstep(0.62 - 0.3 * crest * front, 0.78 - 0.2 * front, torn * 0.55 + grain * 0.6) * mix(0.6, 1.05, front);
          if (near > 0.0) { lace = noise(p * 1.7 + vec2(t * 0.1, 0.0)) * 0.6 + grain * 0.4; foam += rough * smoothstep(0.0, 0.75, top2) * (1.0 - front * 0.6) * (1.0 - smoothstep(0.0, 0.07, abs(lace - 0.5))) * smoothstep(0.3, 0.6, torn) * 0.5 * near; } }
          float streak = smoothstep(0.42, 0.68, noise(p * 0.16 + 7.3)); if (streak > 0.0) streak *= smoothstep(0.6, 0.86, noise(vec2(al * 0.28 + t * 0.12, ac * 2.6)));
          if (streak > 0.0) { ${GRAIN} foam += rough * streak * smoothstep(0.38, 0.72, grain) * 0.3; } }
        foam *= 1.0 - 0.9 * eye;
        for (int i = 0; i < ${MAX}; i++) { vec4 P = shipP[i], S = shipD[i]; if (S.x <= 0.0) continue;
          vec2 d = vW.xz - P.xy; float al = dot(d, P.zw); if (al > S.x * 1.4 || al < -S.x * 24.0) continue; float u = clamp((-al - S.x * 0.4) / (S.x * 3.0), 0.0, 2.2), sd = dot(d, vec2(P.w, -P.z)) - u * u * (bend[i].x + bend[i].y * u), as = abs(sd), run = S.z, bst = step(1.5, S.w); if (as > S.y * 2.0 + cell * 3.0 + max(0.0, S.x - al) * 0.4) continue; ${GRAIN} // (from here on only the dots beside her and in her wake)
          float sh = bst * (S.w - 2.0), up = 1.0 - bst; // S.w: 0 a ship, 2 to 3 a creature, 3 being only a shadow
          if (bst > 0.5) { float tail = 1.0 - 0.55 * smoothstep(0.1, -1.0, al / S.x); vec2 b2 = vec2(al / S.x, (sd + sin(t * 1.6 + al / S.x * 3.0) * S.y * 0.16) / (S.y * tail)) + g * 0.12; float rr = length(b2); col = mix(col, deep * 0.16, (0.3 + 0.56 * sh) * (1.0 - smoothstep(0.45, 1.12, rr)));
            foam += (1.0 - sh) * (0.35 + 0.4 * run) * (1.0 - smoothstep(0.1, 0.42, abs(rr - 0.5 + (grain - 0.5) * 0.7))) * smoothstep(0.38, 0.62, grain); }
          float taper = S.y * sqrt(max(0.02, 1.0 - pow(clamp(al / S.x, -0.75, 1.0), 2.0))), hull = as - taper, inl = step(abs(al), S.x);
          col *= 1.0 - 0.35 * up * inl * (1.0 - smoothstep(0.0, S.y * 0.9, hull));
          foam += up * inl * (1.0 - smoothstep(0.0, cell * (0.9 + run), hull + (grain - 0.5) * cell * 1.6)) * (0.35 + 0.5 * run);
          float back = S.x - al, arm = S.y * 0.15 + back * 0.3, fade = exp(-back / (S.x * 2.6)) * step(0.0, back);
          foam += run * fade * (1.0 - smoothstep(0.0, cell * (0.55 + back * 0.09 / cell), abs(as - arm))) * smoothstep(0.3, 0.62, grain) * 1.1;
          float aft = -al - S.x * 0.8, wide = S.y * 0.75 + max(aft, 0.0) * 0.07;
          foam += run * step(0.0, aft) * exp(-aft / (S.x * 4.0)) * (1.0 - smoothstep(wide * 0.5, wide, as)) * smoothstep(0.34, 0.66, grain + 0.12 * run); }
        col = mix(col, mix(vec3(0.93, 0.97, 0.97), hor, 0.25) * (0.55 + 0.45 * clamp(sunD.y * 3.0 + glint * 0.4, 0.0, 1.0)), clamp(foam, 0.0, 0.92));
        float f = 1.0 - exp(-dist * dist * haze * haze); f = max(f, smoothstep(280.0, 900.0, dist)); col = mix(col, hor, f); gl_FragColor = vec4(col + flash * 0.35, 1.0); }` }));
  water.rotation.x = 0; water.frustumCulled = false; water.renderOrder = 1; G.add(water); // the ships first, then the water, then the sky: what is hidden is never coloured in
  const dome = new T.Mesh(new T.SphereGeometry(1100, 40, 24), new T.ShaderMaterial({ uniforms: U, side: T.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }', // (behind everything)
    fragmentShader: `uniform float t, cloud, stars, flash, glint; uniform vec2 off; uniform vec3 zen, hor, sunC, sunD, cloudC; varying vec3 vD; ${NOISE_GL}
      void main() { vec3 d = normalize(vD); float h = max(d.y, 0.0); vec3 col = mix(hor, zen, pow(h, 0.55)); float s = max(dot(d, sunD), 0.0);
        col += sunC * (smoothstep(0.9988, 0.9994, s) * 0.9 + pow(s, 90.0) * 0.35 + pow(s, 7.0) * 0.13) * min(1.0, 0.4 + glint);
        if (stars > 0.0) { vec2 q = d.xz / (0.35 + h) * 90.0; float st = hash(floor(q)); col += stars * step(0.988, st) * smoothstep(0.45, 0.05, length(fract(q) - 0.5)) * (0.5 + 0.5 * sin(t * 2.0 + st * 900.0)) * smoothstep(0.03, 0.25, h); }
        vec2 c = d.xz / (h + 0.13) * 1.15 + off * 0.0016 + t * 0.006; float m = h > 0.0 ? smoothstep(1.0 - cloud, 1.28 - cloud, fbm(c) + 0.12) * smoothstep(0.0, 0.16, h) : 0.0;
        if (m > 0.0) col = mix(col, mix(cloudC, cloudC * 0.72 + zen * 0.12, fbm(c * 1.7 + 4.0)), m * 0.85); gl_FragColor = vec4(col + flash * (0.25 + m * 0.6), 1.0); }` }));
  dome.frustumCulled = false; dome.renderOrder = 2; G.add(dome);
  // How high the water stands at a spot (the same sum the water is drawn with).
  const height = (x, z) => { const k = 0.5 / cell, px = (x + off.x) * k, pz = (z + off.y) * k; let h = 0; for (const w of WAVES) h += w[3] * Math.sin((px * w[0] + pz * w[1]) * w[2] + U.t.value * w[4]); return h * U.amp.value + (U.rough.value > 0.001 ? swellAt(px, pz, U.t.value) * U.rough.value * TALL * cell : 0); };

  // ---- islands that slip by on the horizon, and gulls
  const isleM = new T.MeshBasicMaterial({ color: 0x57707a, fog: false }), isles = [];
  for (let i = 0; i < 9; i++) {
    const w = 26 + (i * 37 % 40), h = 5 + (i * 23 % 13), g = new T.CylinderGeometry(w * 0.1, w, h, 11, 4), p = g.attributes.position;
    for (let v = 0; v < p.count; v++) { const n = Math.sin(p.getX(v) * 0.9 + i) * Math.cos(p.getZ(v) * 0.7 + i * 2); p.setXYZ(v, p.getX(v) * (1 + n * 0.25), p.getY(v) + (p.getY(v) > -h / 2 + 0.1 ? n * h * 0.16 : 0), p.getZ(v) * 0.5); }
    const o = new T.Mesh(g, isleM); o.userData = { along: (i / 9 - 0.5) * 1500, side: (i % 2 ? 1 : -1) * (330 + (i * 71 % 190)), h }; isles.push(o); G.add(o);
  }
  const gullM = new T.MeshBasicMaterial({ color: 0xf5f7f7, side: T.DoubleSide }), gulls = [];
  for (let i = 0; i < 5; i++) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, -0.16, 0, 0, 0.2, 0.75, 0, -0.1, 0, 0, -0.16, -0.75, 0, -0.1, 0, 0, 0.2], 3)); const o = new T.Mesh(g, gullM); o.userData = { r: 9 + i * 4, h: 9 + i * 1.3, w: 0.16 + i * 0.02, p: i * 1.9 }; gulls.push(o); G.add(o); }

  // ---- rain
  const RAIN = 700, rainG = new T.BufferGeometry(), rainA = new Float32Array(RAIN * 6); rainG.setAttribute('position', new T.BufferAttribute(rainA, 3).setUsage(T.DynamicDrawUsage));
  const drops = Array.from({ length: RAIN }, () => [Math.random() - 0.5, Math.random(), Math.random() - 0.5]);
  const rain = new T.LineSegments(rainG, new T.LineBasicMaterial({ color: 0xbfd3dc, transparent: true, opacity: 0.4 })); rain.frustumCulled = false; rain.visible = false; G.add(rain);
  let nextFlash = 6;

  // ---- smoke, spray, splinters: one pool of points
  const N = 700, pp = new Float32Array(N * 3), pc = new Float32Array(N * 4), ps = new Float32Array(N), parts = []; let pi = 0;
  const pg = new T.BufferGeometry(); for (const [n, a, k] of [['position', pp, 3], ['tint', pc, 4], ['size', ps, 1]]) pg.setAttribute(n, new T.BufferAttribute(a, k).setUsage(T.DynamicDrawUsage));
  const points = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { px: { value: 600 } },
    vertexShader: 'attribute vec4 tint; attribute float size; uniform float px; varying vec4 c; void main() { c = tint; vec4 m = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * px / -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec4 c; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; gl_FragColor = vec4(c.rgb, c.a * (1.0 - d * d)); }' })); points.frustumCulled = false; points.renderOrder = 4; G.add(points);
  const puff = (pos, vel, { size = 1, grow = 0, life = 1.5, c = [1, 1, 1], a = 0.8, g = 0, drag = 0.6 } = {}) => { parts[pi] = { x: pos.x, y: pos.y, z: pos.z, vx: vel[0], vy: vel[1], vz: vel[2], size, grow, life, age: 0, c, a, g, drag }; pi = (pi + 1) % N; };
  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
  const burst = (n, pos, spread, up, o) => { for (let i = 0; i < n; i++) puff({ x: pos.x + rnd(cell * 0.4), y: pos.y + rnd(cell * 0.3), z: pos.z + rnd(cell * 0.4) }, [rnd(spread) * cell, (up * (0.4 + Math.random() * 0.8) + rnd(spread * 0.2)) * cell, rnd(spread) * cell], { ...o, size: o.size * cell * (0.6 + Math.random() * 0.8), grow: (o.grow || 0) * cell, g: (o.g || 0) * cell }); };
  const smoke = (pos, n = 14) => burst(n, pos, 2.6, 1.6, { size: 1.5, grow: 1.7, life: 2.6, c: [0.86, 0.86, 0.84], a: 0.5 });
  const splash = (pos, n = 34) => { burst(n, pos, 1.5, 10, { size: 0.9, life: 1.7, c: [0.93, 0.98, 1], a: 0.85, g: 13, drag: 0.1 }); burst(12, pos, 4, 1.5, { size: 1.3, grow: 1.4, life: 1.3, c: [0.95, 1, 1], a: 0.45 }); };
  const splinters = pos => { burst(30, pos, 6, 7, { size: 0.32, life: 1.6, c: [0.46, 0.3, 0.17], a: 1, g: 14, drag: 0.1 }); burst(12, pos, 2, 2, { size: 1.6, grow: 1.6, life: 1.9, c: [0.35, 0.3, 0.27], a: 0.55 }); burst(8, pos, 2, 2, { size: 1.5, life: 0.35, c: [1, 0.78, 0.35], a: 0.95 }); };

  // ---- ships and who rides them
  const ships = new Map(); // prop id -> { x, z, r now; h: her course, yaw: how far the bow points off it, sw: how far she has swung to fire; to, way, k0, dur of a move; shock, heel, sink }
  const E = o => { o.rotation.order = 'YXZ'; };
  const st0 = () => ctx.sea();
  const isShip = p => !!ctx.sea()?.ships?.[p.id];
  const eu = new T.Vector3(), v3 = new T.Vector3(), v4 = new T.Vector3(), ray = new T.Raycaster();
  const base = { x: 0, z: 0 }; let shifted = false; // how far the picture was moved along with the ships (seaplay.js, centre)
  let first = true, follow = 0, round = null; // round: a ship that goes round another, watched from higher up until she is nearly there
  // Called after the table's pieces were put in place: ships glide there instead of jumping.
  function placed() {
    cell = t.cell(); U.cell.value = cell; const st = ctx.sea(); if (!st) return;
    if (shifted) { // the whole scene was brought back to the middle of the board: water, camera and ships go along at once, so nobody sees it
      const h = ships.get(st.home), o = propObjs.get(st.home); shifted = false;
      if (h && o) {
        const x = o.position.x - h.to.x, z = o.position.z - h.to.z, d = new T.Vector3(x, 0, z); off.x -= x; off.y -= z; base.x += x; base.z += z; camera.position.add(d); controls.target.add(d); if (glide) for (const k of ['p0', 'p1', 't0', 't1']) glide[k].add(d);
        for (const m of ships.values()) { if (m.way) { m.way = null; m.x = m.to.x; m.z = m.to.z; m.h = m.to.r; } m.x += x; m.z += z; if (m.goal) { m.goal.x += x; m.goal.z += z; m.ox += x; m.oz += z; } m.to = { x: m.to.x + x, z: m.to.z + z, r: m.to.r }; } round = null;
      }
    }
    for (const p of ctx.props()) {
      const o = propObjs.get(p.id); if (!o || !isShip(p)) continue; E(o);
      const x = o.position.x, z = o.position.z, r = -p.turn * Math.PI / 180, s = st.ships[p.id]; let m = ships.get(p.id);
      const L = (s.L || 6) * cell, B = (s.B || 2) * cell, held = t.dragging() === p.id;
      if (!m) {
        ships.set(p.id, m = { x, z, r, h: r, yaw: 0, swing: 0, sw: 0, vx: 0, vz: 0, to: { x, z, r }, way: null, t: 0, dur: 1, shock: 0, shockV: 0, heel: 0, sink: 0, run: 0, track: [] });
        // A ship that comes into sight sails in from farther out.
        const h = propObjs.get(st.home); if (!first && h && h !== o && s.side === 'beast') m.dip = 1.3; else if (!first && h && h !== o) { v3.set(x - h.position.x, 0, z - h.position.z).normalize(); m.x = x + v3.x * cell * 45 - Math.sin(r) * cell * 25; m.z = z + v3.z * cell * 45 - Math.cos(r) * cell * 25; steer(p.id, m, L, B, 7); }
      } else if (Math.hypot(m.to.x - x, m.to.z - z) > 1e-4 || Math.abs(turnTo(m.to.r, r)) > 1e-4) {
        m.to = { x, z, r }; if (held || calm) { m.way = null; if (calm) m.yaw = 0; } else { steer(p.id, m, L, B); follow = Math.max(follow, Math.min(4, m.dur)); if (m.way.len > 1.2 * Math.hypot(m.x - x, m.z - z) + L) round = { m, from: { ...m, L, B } }; }
      }
      m.L = L; m.B = B; m.held = held; m.lift = p.lift * cell; m.sunk = s.cond === 'sunk'; m.low = s.cond === 'disabled'; m.burn = s.cond === 'crippled' || s.cond === 'disabled'; m.o = o;
      m.beast = s.side === 'beast' ? s : null; if (p.id === st.home) headSet = true;
    }
    for (const id of ships.keys()) if (!propObjs.has(id) || !st.ships[id]) ships.delete(id);
    if (ships.size) first = false;
    if (follow && eyeOn) follow = 0; if (follow) { if (film && now - touched > 6) { const h = ships.get(st.home); if (round && h && round.m !== h) frame(h, round.from, 1.8, 1.45, 1.9, round.m.way.at(0.6)); else { round = null; whole(Math.max(1.6, follow)); } } else round = null; follow = 0; }
    ride(); sail();
  }
  // Sets a ship on her way to m.to. What speed she still has from the move before is carried over.
  function steer(id, m, L, B, dur) {
    const others = [...ships].filter(([i, o]) => i !== id && !o.sunk && o.L && !(o.beast && (o.beast.deep === 2 || o.beast.swim === 'round')) && !(st0()?.ships[id]?.side === 'beast' && st0().ships[id].deep === 2)).map(([, o]) => ({ ...o.to, L: o.L, B: o.B }));
    m.way = course({ x: m.x, z: m.z, r: m.h, L, B }, m.to, others, cell); m.t = 0; m.dur = dur || clamp(2.6 + m.way.len / (cell * 7.5), 3.2, 10); m.carry = { x: m.vx, z: m.vz };
  }
  const CARRY = 2.2; // seconds until the old speed is spent
  function along(m, time) {
    const p = m.way.at(smooth(clamp(time / m.dur, 0, 1))), c = clamp(time / Math.min(CARRY, m.dur), 0, 1), g = c * (1 - c) ** 3 * Math.min(CARRY, m.dur);
    p.x += m.carry.x * g; p.z += m.carry.z * g; return p;
  }
  // Moves one ship on by dt seconds. The bow points where she really goes: sideways progress on top of
  // her way through the water, so she steers into another lane, crosses it, and swings back.
  function helm(m, dt, flow) {
    const was = { x: m.x, z: m.z, r: m.r }; let vx = 0, vz = 0, free = 1;
    if (m.way) {
      m.t += dt; const p = along(m, m.t); m.x = p.x; m.z = p.z; m.h = p.r; free = 1 - Math.min(1, Math.abs(m.way.dr) / 1.8);
      const a = along(m, m.t + 0.3), b = along(m, m.t + 0.5); vx = (b.x - a.x) / 0.2; vz = (b.z - a.z) / 0.2; // (the rudder goes over a moment before)
      if (m.t >= m.dur) { m.way = null; m.x = m.to.x; m.z = m.to.z; m.h = m.to.r; vx = vz = 0; }
    } else { m.x = m.to.x; m.z = m.to.z; m.h = m.to.r; if (m.held && dt) { vx = (m.x - was.x) / dt; vz = (m.z - was.z) / dt; } }
    if (dt) { m.vx = (m.x - was.x) / dt; m.vz = (m.z - was.z) / dt; }
    const [fx, fz] = ahead(m.h), side = vx * fz - vz * fx, on = Math.max(flow, cell * 3.5) , want = calm || m.sunk ? 0 : clamp(Math.atan2(side, Math.max(on * 0.7, on + vx * fx + vz * fz)), -0.85, 0.85) * free;
    m.yaw += (want - m.yaw) * (1 - Math.exp(-dt * 3.2)); if (!m.way && !want && Math.abs(m.yaw) < 0.002) m.yaw = 0;
    m.sw += ((m.way ? 0 : m.swing) - m.sw) * (1 - Math.exp(-dt * 2.2)); if (!m.swing && Math.abs(m.sw) < 0.002) m.sw = 0;
    m.r = m.h + m.yaw + m.sw; return dt ? turnTo(was.r, m.r) / dt : 0;
  }
  // The wake lies where she has been: her track through the water, seen from her stern.
  const LINK = 1.2;
  function wakeBend(m, dt, flow, out) {
    const [fx, fz] = ahead(m.r), T = m.track, gap = LINK * cell, far = m.L * 6; let w = m.water; if (!w) { w = m.water = { x: 0, z: 0 }; for (let i = 0; i * gap < far + gap; i++) T.push({ x: -fx * gap * i, z: -fz * gap * i }); }
    const go = Math.max(flow, Math.hypot(m.vx, m.vz) * 0.8) * dt; w.x += fx * go; w.z += fz * go;
    for (let d = Math.hypot(w.x - T[0].x, w.z - T[0].z); d >= gap; d -= gap) { const q = T[0], k = gap / d; T.unshift({ x: mix(q.x, w.x, k), z: mix(q.z, w.z, k) }); }
    T.length = Math.min(T.length, Math.ceil(far / gap) + 2);
    const off = d => { const q = T[Math.min(T.length - 1, Math.round(d / gap))]; return (q.x - w.x) * fz - (q.z - w.z) * fx; }, near = clamp(off(m.L * 3.4), -m.L * 3, m.L * 3), end = clamp(off(far), -m.L * 5, m.L * 5), c = (end - 4 * near) / 4;
    out.set(near - c, c);
  }
  // Each token on a deck remembers its place there. It is worked out again only when the token itself
  // moved, because a moving ship and its crew arrive as separate changes.
  function ride() {
    const G2 = t.squares(), props = ctx.props(), st = ctx.sea();
    for (const tk of ctx.tokens()) {
      const o = tokObjs.get(tk.id); if (!o) continue; const was = o.userData.ride, key = tk.x + ',' + tk.y;
      if (was && was.key === key && ships.has(was.ship)) continue;
      let p = props.find(p => ships.has(p.id) && onShip(tk, p, st.ships[p.id], G2)) || null;
      if (!p) { o.userData.ride = null; continue; }
      const m = ships.get(p.id), dx = o.position.x - m.to.x, dz = o.position.z - m.to.z, c = Math.cos(m.to.r), s = Math.sin(m.to.r);
      const jump = was && was.ship !== p.id && o.userData.shown ? { from: o.userData.shown.clone(), t: 0 } : null;
      o.userData.ride = { key, ship: p.id, x: dx * c - dz * s, z: dx * s + dz * c, y: null, size: Math.max(0.6 * cell, tk.size * cell), jump };
    }
  }
  // The deck under a spot, in the ship's own frame: the middle of nine looks straight down.
  function deckY(o, x, z, r) {
    const bodies = o.children.filter(c => c.userData.body); if (!bodies.length) return null;
    o.updateMatrixWorld(true); const up = v4.set(0, 1, 0).transformDirection(o.matrixWorld).clone(), ys = [];
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI / 4, k = i ? r : 0; v3.set(x + Math.cos(a) * k, 60 * cell, z + Math.sin(a) * k); o.localToWorld(v3); ray.set(v3, up.clone().negate()); let y = 0;
      for (const h of ray.intersectObjects(bodies, true)) { if (!h.face) continue; eu.copy(h.face.normal).transformDirection(h.object.matrixWorld); if (eu.dot(up) > 0.5) { y = o.worldToLocal(h.point.clone()).y; break; } }
      ys.push(y);
    }
    return ys.sort((a, b) => a - b)[4];
  }
  function sail() { const st = ctx.sea(); if (!st) return; want = (st.speed ?? 2) / 3; if (sky !== (st.sky || 'day')) paint(st.sky || 'day'); }
  function paint(k) {
    dimmed = dimmed || 1e-6; sky = k; look = LOOK[k] || LOOK.day; const L = look;
    U.zen.value = rgb(L.zen); U.hor.value = rgb(L.hor); U.deep.value = rgb(L.deep); U.mid.value = rgb(L.mid); U.sunC.value = rgb(L.sun); U.cloudC.value = rgb(L.cloudC); U.sunD.value.set(...L.dir).normalize();
    U.glint.value = L.glint; U.haze.value = L.fog; U.cloud.value = L.cloud; U.stars.value = L.stars || 0; rain.visible = !!L.rain;
    scene.fog = new T.FogExp2(new T.Color(L.hor), L.fog); t.hemi.color.set(L.hemi[0]); t.hemi.groundColor.set(L.hemi[1]); t.hemi.intensity = L.hemi[2]; t.sun.color.set(L.light[0]); t.sun.intensity = L.light[1];
    t.sun.position.set(...L.dir).multiplyScalar(170); if (t.sun.position.y < 60) t.sun.position.y = 60;
    const far = U.hor.value.clone().lerp(U.zen.value, 0.32).multiplyScalar(L.stars ? 0.75 : 0.88); isleM.color.setRGB(far.x, far.y, far.z, T.SRGBColorSpace);
    gulls.forEach(g => { g.visible = k === 'day' || k === 'dusk'; }); isles.forEach(i => { i.visible = k !== 'fog' && k !== 'storm'; });
  }

  // ---- ropes between ships that are hooked together
  const ROPES = 3, SEG = 8, ropeG = new T.BufferGeometry(), ropeA = new Float32Array(ROPES * SEG * 6); ropeG.setAttribute('position', new T.BufferAttribute(ropeA, 3).setUsage(T.DynamicDrawUsage));
  const ropes = new T.LineSegments(ropeG, new T.LineBasicMaterial({ color: 0xd9c08a })); ropes.frustumCulled = false; ropes.visible = false; G.add(ropes);
  function hooked() {
    const st = ctx.sea(), h = st && ships.get(st.home), foe = st && Object.keys(st.ships).find(id => id !== st.home && st.ships[id].grap && ships.has(id));
    ropes.visible = !!(h && foe && st.ships[st.home].grap); if (!ropes.visible) return; const f = ships.get(foe);
    for (let i = 0; i < ROPES; i++) { const al = (i - 1) * 0.45 * h.L, a = rail(h, f, al), b = rail(f, h, al);
      for (let j = 0; j < SEG; j++) for (const [e, k] of [[0, j / SEG], [3, (j + 1) / SEG]]) { const q = (i * SEG + j) * 6 + e; ropeA[q] = mix(a.x, b.x, k); ropeA[q + 1] = mix(a.y, b.y, k) - Math.sin(k * Math.PI) * cell * 0.5; ropeA[q + 2] = mix(a.z, b.z, k); } }
    ropeG.attributes.position.needsUpdate = true;
  }
  const deckOf = m => (m.o.userData.sea ??= { y: null }).y ?? 1.4 * cell;
  function rail(m, other, al = 0, up = 0.6) { // a point on the rail of m that faces the other ship
    const s = Math.sin(m.r), c = Math.cos(m.r), side = Math.sign((other.x - m.x) * c - (other.z - m.z) * s) || 1;
    return new T.Vector3(m.x + s * al + c * side * m.B, m.o.position.y + deckOf(m) + up * cell, m.z + c * al - s * side * m.B);
  }

  // ---- one frame
  function step(ms) {
    const real = (ms - (last || ms)) / 1000, dt = Math.min(0.06, real), sailed = Math.min(0.25, real); last = ms; // (ships keep to the clock on a slow computer) now += dt; if (!headSet) sail();
    U.t.value += dt * (calm ? 0.45 : 1); const gaze = watch(dt, ships.get(ctx.sea()?.home)); speed += ((gaze > 0.02 && eyeOn ? 0 : want) - speed) * Math.min(1, dt * 0.7); wind += dt;
    const wild = ctx.sea()?.wx === 'severe' && !eyeOn ? calm ? 0.35 : 1 : 0; U.rough.value += (wild - U.rough.value) * Math.min(1, dt * 0.7); if (Math.abs(wild - U.rough.value) < 0.002) U.rough.value = wild; const rough = U.rough.value;
    const targetAmp = Math.min(0.66, look.amp * (1 + 0.6 * wild)) * cell * (calm ? 0.5 : 1) * (1 - 0.72 * gaze); U.amp.value += (targetAmp - U.amp.value) * Math.min(1, dt * 0.8);
    const hm = ships.get(ctx.sea()?.home); if (hm) head = hm.h; // the sea runs past the players' ship, and turns with her
    const v = (0.12 * (1 - gaze) + speed * 1.6) * cell * 5 * (calm ? 0.3 : 1); off.x += Math.sin(head) * v * dt; off.y += Math.cos(head) * v * dt;
    water.position.set(controls.target.x, 0, controls.target.z); dome.position.copy(camera.position);
    const fx = Math.sin(head), fz = Math.cos(head);
    for (const i of isles) { i.userData.along -= v * dt * 0.35; if (i.userData.along < -750) i.userData.along += 1500; i.position.set(base.x + fx * i.userData.along - fz * i.userData.side, i.userData.h * 0.42, base.z + fz * i.userData.along + fx * i.userData.side); }
    for (const g of gulls) { const d = g.userData, a = wind * d.w + d.p; g.position.set(base.x + Math.cos(a) * d.r, d.h + Math.sin(wind * 0.7 + d.p) * 0.8, base.z + Math.sin(a) * d.r); g.rotation.y = -a; g.scale.setScalar(1.3 * cell); const q = g.geometry.attributes.position, f = Math.sin(wind * 7 + d.p) * 0.32; q.setY(2, f); q.setY(4, f); q.needsUpdate = true; }
    // ships
    let n = 0;
    for (const m of ships.values()) {
      if (m.beast) { n = swim(m, hm, sailed, v, rough, n); continue; }
      const px = m.x, pz = m.z, turning = helm(m, sailed, v), s = Math.sin(m.r), c = Math.cos(m.r), go = sailed ? Math.hypot(m.x - px, m.z - pz) / sailed / (cell * 14) : 0;
      m.run += ((m.low || m.sunk ? 0 : Math.min(1.2, speed + go * 0.7)) - m.run) * Math.min(1, dt * 1.5); m.heel += (clamp(turning * 0.34, -0.2, 0.2) - m.heel) * (1 - Math.exp(-sailed * 2.4)); // she leans out of a turn
      m.shockV += (-m.shock * 26 - m.shockV * 2.6) * dt; m.shock += m.shockV * dt;
      m.sink += ((m.sunk ? 1 : m.low ? 0.07 : 0) - m.sink) * Math.min(1, dt * (m.sunk ? 0.22 : 0.5));
      const fore = height(m.x + s * m.L * 0.7, m.z + c * m.L * 0.7), aft = height(m.x - s * m.L * 0.7, m.z - c * m.L * 0.7), right = height(m.x + c * m.B, m.z - s * m.B), left = height(m.x - c * m.B, m.z + s * m.B);
      const o = m.o; o.position.set(m.x, m.lift + (fore + aft + right + left) / 4 * (0.75 + 0.2 * rough) - m.sink * m.L * 1.9, m.z);
      o.rotation.set(-(fore - aft) / (m.L * 1.4) * (0.55 + 0.35 * rough) - m.run * 0.012 - Math.min(m.sink * 1.5, 0.75), m.r, (right - left) / (m.B * 2) * (0.3 + 0.15 * rough) + Math.sin(U.t.value * 0.7 + m.L) * look.amp * 0.05 + m.heel + m.shock);
      o.visible = m.sink < 0.985;
      if (rough > 0.05 && !calm && m.sink < 0.3) { // her bow comes down into the next wave
        const dive = m.fore == null || !sailed ? 0 : (o.rotation.x - m.fore) / sailed; if (dive < 0.02 && m.dive > 0.075 && now - (m.wet || -9) > 1.4) { m.wet = now; slam(m, s, c, Math.min(1.5, m.dive * 6) * rough); } m.dive = mix(m.dive || 0, dive, Math.min(1, sailed * 8)); m.fore = o.rotation.x;
      }
      const pu = o.userData.pu; if (pu) { pu.u.uLP.value.set(m.x, m.z); pu.u.uLR.value.set(Math.cos(m.r), Math.sin(m.r)); }
      if (!m.o.userData.sea && o.children.some(b => b.userData.body)) { const y = deckY(o, 0, m.L * 0.3, m.B * 0.3); m.o.userData.sea = { y: y || 1.4 * cell }; }
      if (n < MAX && m.sink < 0.6) { U.shipP.value[n].set(m.x, m.z, s, c); U.shipD.value[n].set(m.L, m.B, clamp(m.run, 0, 1.2), 0); wakeBend(m, sailed, v, U.bend.value[n]); n++; }
      if (m.run > 0.35 && !calm && Math.random() < dt * 14 * m.run) { const sd = Math.random() < 0.5 ? 1 : -1; puff({ x: m.x + s * m.L * 0.92 + c * sd * m.B * 0.25, y: cell * 0.2, z: m.z + c * m.L * 0.92 - s * sd * m.B * 0.25 }, [c * sd * cell * 2.4 - s * cell * 3, cell * (1.6 + Math.random() * 1.6), -s * sd * cell * 2.4 - c * cell * 3], { size: cell * 0.6, grow: cell * 0.7, life: 0.9, c: [0.95, 0.99, 1], a: 0.5, g: cell * 6 }); }
      if (m.burn && !m.sunk && Math.random() < dt * 9) { const q = { x: m.x + rnd(m.L * 0.4) * s, y: o.position.y + deckOf(m) + cell * 0.4, z: m.z + rnd(m.L * 0.4) * c }; puff(q, [-s * cell * 2 + rnd(cell * 0.6), cell * 3.2, -c * cell * 2 + rnd(cell * 0.6)], { size: cell * 1.3, grow: cell * 1.3, life: 3.4, c: [0.16, 0.15, 0.16], a: 0.5, drag: 0.1 }); if (Math.random() < 0.6) puff(q, [rnd(cell * 0.4), cell * 2.2, rnd(cell * 0.4)], { size: cell * 0.8, life: 0.6, c: [1, 0.55, 0.15], a: 0.9 }); }
    }
    for (; n < MAX; n++) U.shipD.value[n].x = 0;
    // whoever stands on a deck goes where it goes
    for (const o of tokObjs.values()) {
      const r = o.userData.ride, m = r && ships.get(r.ship);
      if (!m) { if (r === null) { o.position.y = height(o.position.x, o.position.z); o.rotation.set(0, o.userData.turn || 0, 0); } continue; }
      if (r.y == null) { r.y = deckY(m.o, r.x, r.z, r.size * 0.35); }
      v3.set(r.x, r.y ?? 1.4 * cell, r.z).applyEuler(m.o.rotation).add(m.o.position);
      if (r.jump) { const k = clamp((r.jump.t += sailed) / 1.1, 0, 1); if (k < 1) { v4.copy(r.jump.from); v3.lerpVectors(v4, v3, smooth(k)); v3.y += Math.sin(k * Math.PI) * cell * 3.4; } else r.jump = null; }
      o.position.copy(v3); (o.userData.shown ??= new T.Vector3()).copy(v3); o.quaternion.copy(m.o.quaternion); if (o.userData.turn) o.rotateY(o.userData.turn); if (o.userData.fall) { o.userData.fall = Math.min(1, o.userData.fall + dt * 2); o.rotateX(-o.userData.fall * 1.45); }
    }
    if (rough > 0.05 && !calm) spindrift(dt, rough); hooked(); for (let i = guns.length - 1; i >= 0; i--) if (!guns[i].step(sailed)) guns.splice(i, 1); shots(dt); particles(dt); view(dt);
    if (rain.visible) { const c = controls.target; for (let i = 0; i < RAIN; i++) { const d = drops[i]; d[1] -= dt * 1.7; if (d[1] < 0) d[1] += 1; const x = c.x + d[0] * 70, y = d[1] * 34, z = c.z + d[2] * 70; rainA.set([x, y, z, x + 0.28, y + 1.15, z + 0.1], i * 6); } rainG.attributes.position.needsUpdate = true;
      if (!calm && (nextFlash -= dt) < 0) { nextFlash = 9 + Math.random() * 14; U.flash.value = 1; } }
    U.flash.value *= Math.exp(-dt * 5);
  }
  // A creature: where it was put, and from there it keeps up with the ship, circles her or drifts; up, half
  // under, or only a shadow. Circling is reckoned from the clock, so everyone sees it on the same side.
  function swim(m, hm, dt, flow, rough, n) {
    const o = m.o, b = m.beast, T1 = U.t.value, px = m.x, pz = m.z; helm(m, dt, flow); let x = m.x, z = m.z, r = m.r; const seed = m.L * 3.7;
    if (b.swim === 'round' && hm && hm !== m) {
      const dx = m.to.x - hm.to.x, dz = m.to.z - hm.to.z, far = Math.max(Math.hypot(dx, dz), hm.L + m.B + cell * 2), a = Math.atan2(dx, dz) + (Date.now() - (b.since || 0)) / 1000 * Math.min(0.5, cell * 5.5 / far) * (calm ? 0.3 : 1);
      x = hm.x + Math.sin(a) * far; z = hm.z + Math.cos(a) * far; r = a + Math.PI / 2;
    } else if (b.swim === 'with') { const s = Math.sin(r), c = Math.cos(r), side = Math.sin(T1 * 0.45 + seed) * cell * 0.9, on = Math.sin(T1 * 0.27 + seed) * cell * 1.3; x += c * side + s * on; z += -s * side + c * on; r += Math.cos(T1 * 0.45 + seed) * 0.13; }
    // It swims there instead of jumping, when it is told something else.
    const g = m.goal ||= { x, z, r }, dx = x - g.x, dz = z - g.z, d = Math.hypot(dx, dz), go = Math.min(d, Math.max(cell * 9 * dt, d * (1 - Math.exp(-dt * 2)))); if (d > 1e-5) { g.x += dx / d * go; g.z += dz / d * go; }
    const busy = d > cell * 2.5 ? Math.atan2(dx, dz) : r; g.r += turnTo(g.r, busy) * (1 - Math.exp(-dt * 1.8));
    const vx = dt ? (g.x - (m.ox ?? g.x)) / dt : 0, vz = dt ? (g.z - (m.oz ?? g.z)) / dt : 0; m.ox = g.x; m.oz = g.z; m.pace = mix(m.pace || 0, Math.hypot(vx, vz), Math.min(1, dt * 2));
    if (!m.tall && o.children.some(c => c.userData.body)) { const q = o.rotation.clone(), y = o.position.y; o.rotation.set(0, 0, 0); o.updateMatrixWorld(true); const box = new T.Box3().setFromObject(o); m.tall = Math.max(0.1, box.max.y - box.min.y); m.foot = box.min.y - y; o.rotation.copy(q); }
    const deep = [0.13, 0.52, 1.15][b.deep] ?? 0.13; if (m.dip == null) m.dip = deep; m.dip += (deep - m.dip) * (1 - Math.exp(-dt * 0.9)); if (m.deep != null && m.deep !== b.deep && !calm && Math.min(b.deep, m.deep) < 2) splash(new T.Vector3(g.x + rnd(m.L * 0.5), 0, g.z + rnd(m.L * 0.5)), 12); m.deep = b.deep;
    const s = Math.sin(g.r), c = Math.cos(g.r), tall = m.tall || cell, lie = (height(g.x + s * m.L * 0.5, g.z + c * m.L * 0.5) + height(g.x - s * m.L * 0.5, g.z - c * m.L * 0.5)) / 2, heave = calm ? 0 : Math.sin(T1 * 0.9 + seed) * 0.035 * tall;
    o.position.set(g.x, lie * 0.8 - (m.foot || 0) - m.dip * tall + heave, g.z); o.rotation.set(calm ? 0 : Math.sin(T1 * 0.7 + seed) * 0.05, g.r, calm ? 0 : Math.sin(T1 * 0.55 + seed) * 0.05); o.visible = !!m.tall && m.dip < 1.04;
    m.run += ((b.deep === 2 ? 0 : b.swim === 'still' && m.pace < cell ? 0 : Math.min(0.9, speed * 0.7 + m.pace / (cell * 14))) - m.run) * Math.min(1, dt * 1.5);
    if (n < MAX) { U.shipP.value[n].set(g.x, g.z, s, c); U.shipD.value[n].set(m.L, m.B, clamp(m.run, 0, 1) * 0.8, 2 + clamp((m.dip - 0.3) / 0.6, 0, 1)); wakeBend(m, dt, flow, U.bend.value[n]); n++; }
    if (m.run > 0.3 && !calm && m.dip < 0.8 && Math.random() < dt * 7) puff({ x: g.x + s * m.L * 0.7 + rnd(m.B), y: cell * 0.15, z: g.z + c * m.L * 0.7 + rnd(m.B) }, [rnd(cell * 2), cell * (1 + Math.random() * 1.5), rnd(cell * 2)], { size: cell * 0.35, grow: cell * 0.5, life: 0.8, c: [0.95, 0.99, 1], a: 0.45, g: cell * 6 });
    return n;
  }
  // The great eye: the wind dies and the light goes, a darkness wider than the ship lies under her, and it
  // opens. It stays, looking, until it is closed; then the sea moves again.
  let eyeOn = false, eyeT = 0, dimmed = 0;
  function watch(dt, hm) {
    const st = ctx.sea(), on = !!st?.eye?.on && !!hm; if (on !== eyeOn) { eyeOn = on; eyeT = 0; if (on) { const p = eyeAt(hm); toEye(p); } else whole(5); } eyeT += dt;
    const ease = (u, to, sec) => { u.value = clamp(u.value + Math.sign(to - u.value) * Math.min(Math.abs(to - u.value), dt / sec), 0, 1); };
    if (on) { ease(U.eye, 1, 4.5); if (U.eye.value > 0.9) ease(U.lid, 1, 2.6); } else { ease(U.lid, 0, 1.1); if (U.lid.value < 0.01) ease(U.eye, 0, 4); }
    const e = smooth(U.eye.value); if (e > 0 && hm) {
      const p = eyeAt(hm), k = Math.min(1, dt * 1.1), a = eyeT - 7; U.eyeP.value.set(p.x, p.z, p.ax, p.az); U.eyeR.value = p.R;
      // it finds the ship, then goes along her from end to end
      const X1 = p.R, q = (x, z) => [((x - p.x) * p.ax + (z - p.z) * p.az) / X1, (-(x - p.x) * p.az + (z - p.z) * p.ax) / X1], walk = a > 3 ? Math.sin((a - 3) * 0.5) * 0.7 : 0, [lx, lz] = q(hm.x + Math.sin(hm.r) * hm.L * walk, hm.z + Math.cos(hm.r) * hm.L * walk), look1 = a > 0.5 ? 0.3 : 0, L = U.eyeL.value;
      L.x += (clamp(lx, -1, 1) * look1 - L.x) * k; L.y += (clamp(lz, -1, 1) * look1 - L.y) * k; L.z += ((a > 0.8 ? 0.62 + 0.08 * Math.sin(eyeT * 0.8) : 1.25) - L.z) * k;
    }
    if (e > 0 || dimmed) { const k = 1 - 0.5 * e; t.hemi.intensity = look.hemi[2] * k; t.sun.intensity = look.light[1] * (1 - 0.72 * e); dimmed = e; }
    return e;
  }
  const eyeAt = h => { const R = Math.max(cell * 24, h.L * 3.6), a = h.to.r + 0.55, s = Math.sin(h.to.r), c = Math.cos(h.to.r); return { R, ax: Math.sin(a), az: Math.cos(a), x: h.to.x + c * R * 0.34 + s * R * 0.2, z: h.to.z - s * R * 0.34 + c * R * 0.2 }; };
  function toEye(p) { // from high up, across the ship
    measureRoom(); const h = ships.get(ctx.sea().home), x = mix(p.x, h.to.x, 0.3), z = mix(p.z, h.to.z, 0.3), d = clamp(p.R * 1.6 / Math.min(room.high, room.wide * 0.8) / (2 * Math.tan(camera.fov * Math.PI / 360)), p.R, 165); let ax = p.az, az = -p.ax; if (ax * (h.to.x - p.x) + az * (h.to.z - p.z) < 0) { ax = -ax; az = -az; } framed = null; // the eye lies level, the ship on this side of it
    lookAt(new T.Vector3(x, 0, z), new T.Vector3(x + ax * d * 0.42, d * 0.9, z + az * d * 0.42), 6);
  }
  // Water thrown up on both sides of the bow, and some of it over the deck.
  function slam(m, s, c, k) {
    const x = m.x + s * m.L * 0.86, z = m.z + c * m.L * 0.86, y = height(x, z);
    for (let i = 0; i < 44 * k; i++) { const sd = i % 2 ? 1 : -1, out = (2.2 + Math.random() * 3.4) * cell * k; puff({ x: x + c * sd * m.B * 0.35, y: y + cell * 0.2, z: z - s * sd * m.B * 0.35 }, [c * sd * out - s * cell * (2 + Math.random() * 5), cell * (4 + Math.random() * 5) * k, -s * sd * out - c * cell * (2 + Math.random() * 5)], { size: cell * (0.18 + Math.random() * 0.34), grow: cell * 0.5, life: 0.75 + Math.random() * 0.4, c: [0.93, 0.98, 1], a: 0.5, g: cell * 13, drag: 0.4 }); }
  }
  // Spray that the wind tears off the crests near the middle of the picture.
  let spare = 0;
  function spindrift(dt, rough) {
    spare = Math.min(4, spare + dt * 26 * rough); while (spare > 1) { spare--; for (let i = 0; i < 5; i++) { const x = controls.target.x + rnd(34), z = controls.target.z + rnd(34), px = (x + off.x) * 0.5 / cell, pz = (z + off.y) * 0.5 / cell; if (swellAt(px, pz, U.t.value) < 0.5) continue;
      puff({ x, y: height(x, z) + cell * 0.15, z }, [-0.83 * cell * (5 + Math.random() * 6), cell * (0.8 + Math.random() * 1.6), -0.56 * cell * (5 + Math.random() * 6)], { size: cell * 0.7, grow: cell * 1.5, life: 0.9, c: [0.9, 0.96, 0.98], a: 0.26, g: cell * 2.5, drag: 0.2 }); break; } }
  }
  function particles(dt) {
    for (let i = 0; i < N; i++) {
      const p = parts[i]; if (!p || p.age >= p.life) { pc[i * 4 + 3] = 0; ps[i] = 0; continue; }
      p.age += dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      pp[i * 3] = p.x; pp[i * 3 + 1] = p.y; pp[i * 3 + 2] = p.z; pc.set([...p.c, p.a * (1 - p.age / p.life)], i * 4); ps[i] = p.size;
    }
    points.material.uniforms.px.value = cv.height / (2 * Math.tan(camera.fov * Math.PI / 360)); for (const a of ['position', 'tint', 'size']) pg.attributes[a].needsUpdate = true;
  }

  // ---- things in flight
  const flying = [];
  const bolt = new T.CylinderGeometry(0.06, 0.09, 1.5, 6), ball = new T.SphereGeometry(0.3, 10, 8), dark = new T.MeshStandardMaterial({ color: 0x2a2522, roughness: 0.7 });
  function throwIt(a, b, kind, done, time) {
    const o = new T.Mesh(kind === 'cannon' ? ball : bolt, dark); o.scale.setScalar(cell * (kind === 'arrow' ? 0.45 : 1.25)); G.add(o);
    const d = a.distanceTo(b); flying.push({ o, a, b, h: Math.max(cell, d * (kind === 'cannon' ? 0.13 : 0.09)), at: 0, dur: time || clamp(d / (cell * 42), 0.35, 1.8), done, tail: kind === 'cannon' });
  }
  function shots(dt) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]; f.at += dt; const k = Math.min(1, f.at / f.dur), y = q => mix(f.a.y, f.b.y, q) + Math.sin(q * Math.PI) * f.h; f.o.position.set(mix(f.a.x, f.b.x, k), y(k), mix(f.a.z, f.b.z, k));
      v3.set(f.b.x - f.a.x, (y(Math.min(1, k + 0.02)) - y(k)) / 0.02, f.b.z - f.a.z).normalize(); f.o.quaternion.setFromUnitVectors(v4.set(0, 1, 0), v3);
      if (f.tail) puff(f.o.position, [0, 0, 0], { size: cell * 0.7, grow: cell * 0.5, life: 0.7, c: [0.8, 0.8, 0.8], a: 0.3 });
      if (k >= 1) { G.remove(f.o); flying.splice(i, 1); f.done?.(); }
    }
  }

  // ---- what the battle tells: plays one effect, resolves when the next may follow
  const wait = s => new Promise(r => setTimeout(r, s * 1000));
  const spotOf = id => { const o = tokObjs.get(id); return o ? o.position.clone().setY(o.position.y + cell * 0.9) : null; };
  const hitShip = (m, k = 1) => { m.shockV += (Math.random() < 0.5 ? -1 : 1) * 0.55 * k; };
  // Where a shot leaves ship a: a gun port on the side that faces b, the foredeck, the bow or the stern.
  function muzzle(a, b, f) {
    const s = Math.sin(a.r), c = Math.cos(a.r), end = k => new T.Vector3(a.x + s * a.L * k, a.o.position.y + deckOf(a) + 0.7 * cell, a.z + c * a.L * k);
    if (f.arc === 'deck') return end(0.62).setY(a.o.position.y + deckOf(a) + 1.1 * cell); if (f.arc === 'bow') return end(0.97); if (f.arc === 'stern') return end(-0.97);
    return rail(a, b, (((f.at || 0) - ((f.of || 1) - 1) / 2) * 0.36 - 0.08) * a.L, 0.1);
  }
  // How far ship a must swing so that the weapon bears on b.
  function bear(a, b, arc) {
    const rel = turnTo(a.h, Math.atan2(b.x - a.x, b.z - a.z)), side = Math.sign(rel) || 1, off = Math.abs(rel);
    if (arc === 'sides') return side * (off - clamp(off, 1.05, 2.1)); if (arc === 'bow') return side * (off - Math.min(off, 0.5)); if (arc === 'stern') return side * (off - Math.max(off, Math.PI - 0.5)); return 0;
  }
  const barrel = new T.CylinderGeometry(0.17, 0.24, 1.7, 12), iron = new T.MeshStandardMaterial({ color: 0x1d1c1f, roughness: 0.45, metalness: 0.6 });
  // A gun is run out, fires and jumps back. It belongs to the ship, so it moves with her.
  function runOut(a, from, dir) {
    const o = new T.Mesh(barrel, iron); o.scale.setScalar(cell * 0.8); a.o.updateMatrixWorld(true); const at = a.o.worldToLocal(from.clone()), d = v3.copy(dir).applyQuaternion(a.o.quaternion.clone().invert()).normalize().clone();
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d); a.o.add(o); let t = 0, fired = -1; const place = k => o.position.copy(at).addScaledVector(d, cell * k); place(-0.9);
    guns.push({ step(dt) { t += dt; if (fired >= 0) { fired += dt; place(fired < 0.12 ? 0.25 - fired * 8 : Math.min(0.1, -0.7 + (fired - 0.12) * 0.9)); if (fired > 2.2) { o.removeFromParent(); return false; } } else { place(Math.min(0.25, -0.9 + t * 2.3)); if (t > 6) { o.removeFromParent(); return false; } } return true; }, fire() { fired = 0; } }); return guns.at(-1);
  }
  const guns = [];
  // Numbers that float up from a ship: the damage, or a miss.
  function floater(m, text, colour) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d'); g.font = '800 120px "Alegreya Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 18; g.lineJoin = 'round'; g.strokeStyle = '#1b0f08'; g.strokeText(text, 256, 84); g.fillStyle = colour; g.fillText(text, 256, 84);
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; const o = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: false, fog: false })); o.renderOrder = 9; G.add(o); let t = 0;
    const step = dt => { t += dt; const d = camera.position.distanceTo(o.position.set(m.x, m.L * (0.75 + Math.min(1, t * 0.5) * 0.45), m.z)), k = d * 0.15 * (t < 0.2 ? 0.6 + t * 2 : 1); o.scale.set(k * 3.2, k, 1); o.material.opacity = clamp((3 - t) * 1.5, 0, 1); if (t < 3) return true; G.remove(o); map.dispose(); o.material.dispose(); return false; };
    step(0); guns.push({ step });
  }
  async function play(f, hear) {
    const a = ships.get(f.a), b = ships.get(f.b), s = ships.get(f.s);
    if (f.f === 'shot' && a && b) {
      const arc = f.arc || 'sides', cannon = f.k === 'cannon', stay = ctx.sea()?.ships?.[f.a]?.grap; focus(a, b);
      for (let i = 0; i < 60 && a.way && a.t < a.dur; i++) await wait(0.1); // (she arrives first)
      a.swing = stay || calm ? 0 : bear(a, b, arc); for (let i = 0; i < 30 && Math.abs(a.sw - a.swing) > 0.06 && !dead; i++) await wait(0.1);
      let from = muzzle(a, b, f); const to = rail(b, a, rnd(b.L * 0.45), -0.35), out = to.clone().sub(from).setY(0).normalize(), gun = cannon ? runOut(a, from, out) : null; await wait(cannon ? 0.8 : film ? 0.5 : 0.1); if (dead) return;
      from = muzzle(a, b, f); if (cannon) from.addScaledVector(out, cell * 0.9); if (!f.hit) { const over = Math.random() < 0.5, c = over ? b.B * 2 + cell * 4 : -cell * 3.5; to.x += out.x * c; to.z += out.z * c; to.y = 0; }
      gun?.fire(); hear?.(f, 'fire'); smoke(from, cannon ? 26 : 5); if (cannon) { burst(12, from, 1.5, 1, { size: 1.8, life: 0.28, c: [1, 0.8, 0.4], a: 1 }); shake = 0.3; } hitShip(a, cannon ? 0.4 : 0.1);
      return new Promise(r => throwIt(from, to, f.k, () => { hear?.(f, 'land'); if (f.hit) { splinters(to); if (f.hit === 1) { hitShip(b, 1); shake = 0.5; } else splash(to.clone().setY(0), 14); } else { splash(to); floater(b, 'Miss', '#cfe6ee'); } a.swing = 0; wait(0.8).then(r); }));
    }
    if (f.f === 'dmg' && s) { floater(s, '-' + f.n, '#ffb35c'); return wait(0.5); }
    if (f.f === 'arrow') { const p = spotOf(f.a), q = spotOf(f.b); if (p && q) return new Promise(r => { if (!f.hit) { q.x += rnd(cell * 1.6); q.y += cell; } throwIt(p, q, 'arrow', () => { if (f.hit) burst(6, q, 2, 2, { size: 0.35, life: 0.5, c: [0.75, 0.15, 0.1], a: 0.9, g: 8 }); wait(0.35).then(r); }); }); }
    if (f.f === 'melee') { const p = spotOf(f.a), q = spotOf(f.b); if (p && q) { const mid = p.lerp(q, 0.65); burst(12, mid, 5, 3, { size: 0.22, life: 0.4, c: [1, 0.9, 0.55], a: 1, g: 9 }); if (f.hit) burst(8, q, 2, 2, { size: 0.38, life: 0.6, c: [0.72, 0.12, 0.08], a: 0.9, g: 9 }); } return wait(0.55); }
    if (f.f === 'mend' && s) { for (let i = 0; i < 4; i++) { burst(6, rail(s, { x: s.x + rnd(9), z: s.z + rnd(9) }, rnd(s.L * 0.5), -0.3), 1.5, 2.5, { size: 0.3, life: 0.7, c: [1, 0.86, 0.45], a: 1, g: 6 }); await wait(0.16); } return; }
    if (f.f === 'brace' && s) { for (let i = -4; i <= 4; i++) for (const sd of [-1, 1]) burst(1, rail(s, { x: s.x + Math.cos(s.r) * sd * 9, z: s.z - Math.sin(s.r) * sd * 9 }, i / 4 * s.L * 0.8, 0.2), 0.3, 1.6, { size: 0.9, life: 1.1, c: [0.55, 0.85, 1], a: 0.8 }); return wait(0.6); }
    if (f.f === 'hook' && s && b) { focus(s, b); for (const al of [-0.45, 0, 0.45]) throwIt(rail(s, b, al * s.L), rail(b, s, al * s.L), 'arrow', null, 0.5); return wait(0.7); }
    if (f.f === 'lurch' && s) { s.shockV += 0.34; splash(rail(s, b || { x: s.x + 5, z: s.z }, s.L * 0.6, -2).setY(0), 12); return wait(0.4); }
    if (f.f === 'flood' && s) { hitShip(s, 0.6); for (const al of [-0.4, 0.1, 0.5]) splash(rail(s, { x: s.x + rnd(9), z: s.z + rnd(9) }, al * s.L, -2).setY(0), 12); return wait(0.9); }
    if (f.f === 'sink' && s) { focus(s, s); for (let i = 0; i < 7; i++) { splash(new T.Vector3(s.x + rnd(s.L * 0.7), 0, s.z + rnd(s.B * 1.4)), 20); await wait(0.5); } return; }
    if (f.f === 'fall') { const o = tokObjs.get(f.k); if (o) o.userData.fall = 0.01; return wait(0.5); }
    if (f.f === 'sail' && s) { await wait(0.1); return wait(Math.min(4.2, s.way ? s.dur * 0.7 : 0)); }
    if (f.f === 'cross') return wait(1.1);
  }
  let chain = Promise.resolve();
  const queue = (list, hear) => { for (const f of list) chain = chain.then(() => dead ? null : Promise.race([play(f, hear), wait(f.f === 'shot' ? 14 : 6)])).catch(e => console.warn(e)); return chain; };

  // ---- the camera: it glides to the action unless this person is steering it
  let glide = null, touched = -99, shake = 0, film = localStorage.getItem('7ds-sea-film') !== '0' && !calm, dead = false, shaken = new T.Vector3();
  controls.addEventListener('start', () => { touched = now; glide = null; });
  function lookAt(target, from, dur = 1.6) { glide = { p0: camera.position.clone(), t0: controls.target.clone(), p1: from, t1: target, at: 0, dur }; }
  function view(dt) {
    aside(dt); camera.position.sub(shaken); shaken.set(0, 0, 0);
    if (shake > 0.01 && !calm) { shake *= Math.exp(-dt * 6); shaken.set(rnd(shake * 0.35), rnd(shake * 0.35), rnd(shake * 0.35)); camera.position.add(shaken); }
    if (round && (!round.m.way || round.m.t > round.m.dur * 0.6)) { round = null; if (film && now - touched > 6) whole(2.6); }
    if (!glide) return; glide.at += dt; const k = smooth(clamp(glide.at / glide.dur, 0, 1));
    camera.position.lerpVectors(glide.p0, glide.p1, k); controls.target.lerpVectors(glide.t0, glide.t1, k); if (glide.at >= glide.dur) glide = null; controls.update();
  }
  // Lists and the battle card lie over parts of the picture: its middle moves to where there is room.
  let slide = { x: 0, y: 0 }, room = { x: 0, y: 0, wide: 1.5, high: 1 }, measured = -9, framed = null;
  function measureRoom() { const w = cv.clientWidth || 1, h = cv.clientHeight || 1, c = ctx.covered?.() || {}, l = c.l || 0, r = c.r || 0, b = c.b || 0; measured = now; room = { x: (r - l) / 2, y: b / 2, wide: Math.max(200, w - l - r) / h, high: Math.max(160, h - b) / h }; }
  function aside(dt) {
    if (now - measured > 0.4) { measureRoom(); if (framed && film && !eyeOn && !glide && now - touched > 6 && (Math.abs(framed.y - room.y) > 45 || Math.abs(framed.x - room.x) > 60)) whole(1.2); } const w = cv.clientWidth, h = cv.clientHeight, k = 1 - Math.exp(-dt * 4); if (!w || !h) return;
    slide.x += (room.x - slide.x) * k; slide.y += (room.y - slide.y) * k; camera.setViewOffset(w, h, Math.round(slide.x), Math.round(slide.y), w, h);
  }
  // Both ships in the picture, seen over the shoulder of whichever side the camera is on now.
  function frame(a, b, dur, tight = 1, high = 1, via = b) { // via: a spot on the way that must stay in the picture
    const x = (a.x + via.x) / 2, z = (a.z + via.z) / 2, apart = Math.hypot(a.x - b.x, a.z - b.z) + a.L + b.L, view = (measureRoom(), framed = room, 2 * Math.tan(camera.fov * Math.PI / 360)), d = clamp(Math.max(apart * 1.1 / room.wide, apart * 0.88 / room.high) / view * tight, a.L * 2.4, 150);
    // stand behind the players' ship, a little astern, looking across her at the other one
    let ax = a.x - b.x, az = a.z - b.z; const l = Math.hypot(ax, az); if (l < 0.1) { ax = Math.cos(a.r); az = -Math.sin(a.r); } else { ax /= l; az /= l; }
    ax = ax * 0.75 - Math.sin(a.r) * 0.6; az = az * 0.75 - Math.cos(a.r) * 0.6; const m = Math.hypot(ax, az) || 1;
    lookAt(new T.Vector3(x, a.L * 0.28, z), new T.Vector3(x + ax / m * d * 0.92, Math.max(d * 0.36, a.L * 0.9) * high, z + az / m * d * 0.92), dur);
  }
  const pair = () => { const st = ctx.sea(), h = ships.get(st?.home) || [...ships.values()][0]; if (!h) return null; const f = [...ships].filter(([id, m]) => m !== h && !m.sunk && !st.ships[id]?.gone).map(([, m]) => m).sort((a, b) => Math.hypot(a.to.x - h.to.x, a.to.z - h.to.z) - Math.hypot(b.to.x - h.to.x, b.to.z - h.to.z))[0]; const at = m => ({ ...m, x: m.to.x, z: m.to.z, r: m.to.r }); return [at(h), at(f || h)]; };
  function focus(a, b) { if (!film || eyeOn || now - touched < 6) return; const p = pair(); if (p) frame(p[0], a === b ? a : p[1], 1.4, a === b ? 1.3 : 0.9); }
  function whole(dur = 1.4) { const p = pair(); if (p) frame(p[0], p[1], dur); else lookAt(new T.Vector3(), new T.Vector3(-14 * cell * 2, 12 * cell, 22 * cell), dur); }
  function deck() { const p = pair(); if (!p) return; const h = p[0], s = Math.sin(h.r), c = Math.cos(h.r); lookAt(new T.Vector3(h.x + s * h.L * 0.1, deckOf(h) , h.z + c * h.L * 0.1), new T.Vector3(h.x - s * h.L * 1.15 + c * h.L * 0.75, h.L * 1.25, h.z - c * h.L * 1.15 - s * h.L * 0.75), 1.4); }

  return {
    step, placed, shift() { shifted = true; }, queue, whole, deck, height, filming: () => film, film(v) { film = v; localStorage.setItem('7ds-sea-film', v ? '1' : '0'); },
    ready: () => ships.size > 0, shipAt: id => { const m = ships.get(id); return m && { x: m.goal?.x ?? m.x, z: m.goal?.z ?? m.z, r: m.goal?.r ?? m.r, dip: m.dip, seen: m.o?.visible, moving: !!m.way || m.yaw !== 0 || m.sw !== 0 }; }, // (also used by the browser tests)
    eye: () => ({ dark: U.eye.value, open: U.lid.value }),
    rides: id => { const r = tokObjs.get(id)?.userData.ride; return r && !r.jump ? r.ship : null; }, busy: () => flying.length > 0,
    close() { dead = true; scene.remove(G); scene.fog = null; G.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); },
  };
}
