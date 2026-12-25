// The sound of dice, made on the spot (no recordings): a dull knock on the table, a bright click when
// two dice meet. Every knock is as loud as that knock was hard. Turned off with 🔊 Dice sounds (per browser).
const KEY = '7ds-dice-sound';
export const soundOn = () => localStorage.getItem(KEY) !== 'off';
export const setSound = v => localStorage.setItem(KEY, v ? 'on' : 'off');
let A = null, clips = null, out = null;

// One knock: a few ringing tones that die away fast, and a breath of noise at the very start.
function clip(tones, ring, noise, len) {
  const n = Math.floor(A.sampleRate * len), buf = A.createBuffer(1, n, A.sampleRate), d = buf.getChannelData(0); let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / A.sampleRate; let v = 0;
    for (const [hz, loud, fade] of tones) v += Math.sin(2 * Math.PI * hz * t) * loud * Math.exp(-t * fade * ring);
    low += ((Math.random() * 2 - 1) - low) * .45; v += low * noise * Math.exp(-t * 420);
    d[i] = v * Math.min(1, i / 12);
  }
  return buf;
}
function ready() {
  if (!A) {
    A = new (window.AudioContext || window.webkitAudioContext)(); out = A.createDynamicsCompressor(); out.connect(A.destination);
    const several = f => [0, 1, 2, 3].map(i => f(.9 + i * .07));
    clips = {
      table: several(k => clip([[190 * k, .7, 55], [420 * k, .5, 90], [1150 * k, .28, 150], [2600 * k, .12, 230]], 1, .9, .12)),
      dice: several(k => clip([[2300 * k, .5, 130], [3750 * k, .4, 170], [5900 * k, .22, 240]], 1, .5, .06)),
    };
  }
  if (A.state === 'suspended') A.resume().catch(() => {});
  return A.state === 'running';
}
/** Plays a throw's knocks: hits from dicephysics.js; loud 0..1; wide: half the table, to place them left or right. */
export function clatter(hits, { loud = 1, wide = 10 } = {}) {
  if (!soundOn()) return () => {};
  if (!ready()) { return () => {}; } // a browser stays silent until the page has been clicked
  const t0 = A.currentTime + .01, gain = A.createGain(); gain.gain.value = .5 * loud; gain.connect(out);
  let last = -1, n = 0;
  for (const h of hits) {
    if (h.kind === 'wall' || h.t - last < .012 || n > 60) continue; last = h.t; n++; // (the edge of the screen makes no sound)
    const s = A.createBufferSource(), g = A.createGain(), p = A.createStereoPanner?.();
    const set = clips[h.kind]; s.buffer = set[Math.floor(Math.random() * set.length)]; s.playbackRate.value = .94 + Math.random() * .12;
    g.gain.value = Math.min(1, (h.hard / 32) ** 1.25); s.connect(g);
    if (p) { p.pan.value = Math.max(-.6, Math.min(.6, h.x / wide * .6)); g.connect(p); p.connect(gain); } else g.connect(gain);
    s.start(t0 + h.t);
  }
  return () => { try { gain.gain.setTargetAtTime(0, A.currentTime, .03); } catch { /* already quiet */ } };
}
