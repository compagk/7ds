// Keeps a board that never stands still (the sea) running evenly. Told the time at every turn of the
// screen, it answers whether to draw now, and tells `sharpen` when to use fewer or more dots.
//  - Too slow for the screen: a little less sharp, one small step at a time, never under `least`.
//  - Still too slow at `least`: 30 even pictures a second, which looks calmer than 25 to 55 by turns.
//    Slower than even that: fewer dots still, down to 0.6.
//  - Room to spare for a while: a step sharper again. A step that turned out too much is not tried again soon.
const STEP = 0.88, FEW = 0.6;
export function steady({ most, start = most, least = Math.min(1, most), sharpen, tired = () => {} }) {
  let sharp = start, half = false, last = 0, drawn = 0, sum = 0, n = 0, good = 0, wait = 5, rose = false, skip = 2;
  const fresh = () => { sum = n = good = 0; skip = 2; };
  const set = v => { v = Math.min(most, Math.max(FEW, v)); fresh(); if (Math.abs(v - sharp) < 0.001) return; sharp = v; sharpen(sharp); };
  return {
    get sharp() { return sharp; }, get half() { return half; },
    turn(now) {
      const gap = now - last; last = now;
      if (gap > 400) { drawn = now; fresh(); return true; } // another tab, a pause: says nothing about speed
      if (half && now - drawn < 29) return false;
      const d = now - drawn; drawn = now; if (skip > 0) { skip--; return true; } // (the first pictures after a change are always slow)
      sum += d; if (++n < 40) return true;
      const av = sum / n, slow = half ? av > 38 : av > 21, easy = half ? av < 34.5 : av < 18; sum = n = 0;
      if (slow) {
        if (rose) wait = Math.min(60, wait * 3); rose = false; good = 0;
        if (sharp > least + 0.001) set(Math.max(least, sharp * STEP)); else if (!half) { half = true; fresh(); tired(); } else set(sharp * STEP);
      } else if (easy && (half || sharp < most) && ++good >= wait) {
        rose = true; if (half && sharp >= least - 0.001) { half = false; fresh(); } else set(sharp / STEP);
      } else if (!easy) good = 0;
      else if (rose && good >= 3) rose = false;
      return true;
    },
  };
}
