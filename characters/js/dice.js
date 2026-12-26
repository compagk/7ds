/* Games where the highest number on the die rolls again: 'again' (same die), 'grow' (the next bigger die, and the ability
   keeps it; a d20 is the end), 'crit' (a d10: 10 adds one more die, 1 takes one off). The total so far goes along. */
export const UP = [4, 6, 8, 10, 12, 20];
export function further(expr, total, boom) {
  const m = /^1d(\d+)([+-]\d+)?$/.exec(expr); if (!m) return null; const sides = +m[1], face = total - (+m[2] || 0), more = t => t < 0 ? String(t) : '+' + t;
  if (boom === 'crit') return sides !== 10 ? null : face === 10 ? { expr: '1d10' + more(total), say: 'A 10! One more die on top.', end: true } : face === 1 ? { expr: '-1d10' + more(total), say: 'A 1. One more die comes off.', end: true } : null;
  if (face !== sides || boom === 'grow' && sides >= 20) return null; const big = boom === 'grow' ? UP[UP.indexOf(sides) + 1] || sides : sides;
  return { expr: `1d${big}${more(total)}`, say: boom === 'grow' ? `The d${sides} blows up${big > sides ? ` into a d${big}` : ''}! Rolling on.` : 'The highest number! Rolling again.', grow: boom === 'grow' && big > sides ? big : null };
}
