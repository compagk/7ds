// The even pace of the sea board (campaigns/js/steady.js), with a made-up graphics card on a 60 Hz screen.
import assert from 'node:assert';
import { steady } from '../campaigns/js/steady.js';
const F = 1000 / 60;
// cost(sharp) = how long one picture takes; a picture shows at the next turn of the screen after it is done
function play(cost, secs, o = {}, seen = 120) {
  const log = []; let changes = 0; const s = steady({ most: 1.5, ...o, sharpen: () => changes++ });
  for (let k = 0; k * F < secs * 1000;) { const now = 1000 + k * F; if (s.turn(now)) { log.push(now); k += Math.max(1, Math.ceil(cost(s.sharp, now) / F)); } else k++; }
  const last = log.slice(-seen), gaps = last.slice(1).map((t, i) => t - last[i]);
  return { sharp: s.sharp, half: s.half, changes, fps: 1000 / (gaps.reduce((a, b) => a + b) / gaps.length), uneven: Math.max(...gaps) - Math.min(...gaps) };
}
let r = play(() => 6, 30); assert(r.sharp === 1.5 && !r.half && r.changes === 0 && r.fps > 59, 'fast: left alone');
r = play(v => 9 * v * v, 30); assert(r.sharp >= 1 && r.sharp < 1.5 && !r.half && r.fps > 59, 'a little slow: a little less sharp, full speed ' + JSON.stringify(r));
r = play(v => 24 * v * v, 40); assert(r.sharp === 1 && r.half && r.uneven < 1 && Math.abs(r.fps - 30) < 1, 'slow: an even 30 ' + JSON.stringify(r));
r = play(v => 60 * v * v, 180, {}, 2400); assert(r.sharp < 1 && r.sharp >= 0.6 && r.half && r.fps > 29, // (now and then it tries a step sharper)
  'very slow: fewer dots until 30 is held ' + JSON.stringify(r));
r = play((v, t) => t < 20000 ? 24 * v * v : 4, 90); assert(r.sharp === 1.5 && !r.half, 'comes back when there is room ' + JSON.stringify(r));
r = play(v => 9 * v * v, 300); assert(r.changes < 24, 'does not keep trying ' + JSON.stringify(r));
console.log('steady: all good');
