/* Small sums for rules files: numbers, names, + - * / ( ), comparisons and a few functions. Nothing in a file
   is ever run as code. A name may hold dots and dashes of a key ("bonus.hp", "skill.perception"). */
const F = {
  min: Math.min, max: Math.max, floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs,
  if: (c, a, b = 0) => c ? a : b,
  at: (i, ...v) => v.length ? v[Math.max(0, Math.min(v.length, Math.floor(i)) - 1)] : 0,
};
const PREC = { '<': 1, '>': 1, '<=': 1, '>=': 1, '==': 1, '!=': 1, '+': 2, '-': 2, '*': 3, '/': 3 };
const OPS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => b ? a / b : 0, '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b) };
const cache = new Map();

/* compile('10 + DEX') gives a function that takes "what is DEX?" and returns a number. */
export function compile(src) {
  const key = String(src ?? 0).trim() || '0';
  if (cache.has(key)) return cache.get(key);
  if (key.length > 600) throw new Error('This sum is too long.');
  const tokens = key.match(/\d+(?:\.\d+)?|[A-Za-z_][\w.]*|<=|>=|==|!=|[-+*/(),<>]|\S/g) || []; let i = 0, depth = 0;
  const eat = t => { if (tokens[i] !== t) throw new Error(`“${key}”: expected ${t}`); i++; };
  function unary() {
    const t = tokens[i++];
    if (t === '-') { const a = unary(); return g => -a(g); }
    if (t === '+') return unary();
    if (t === '(') { const a = expr(0); eat(')'); return a; }
    if (/^\d/.test(t || '')) { const n = +t; return () => n; }
    if (/^[A-Za-z_]/.test(t || '')) {
      if (tokens[i] !== '(') return g => { const v = +g(t); return Number.isFinite(v) ? v : 0; };
      if (!Object.hasOwn(F, t)) throw new Error(`“${t}” is not a function rules files can use.`);
      i++; const args = [];
      if (tokens[i] !== ')') for (;;) { args.push(expr(0)); if (tokens[i] !== ',') break; i++; }
      eat(')'); const f = F[t]; return g => { const v = +f(...args.map(a => a(g))); return Number.isFinite(v) ? v : 0; };
    }
    throw new Error(`“${key}” is not a sum this builder can read.`);
  }
  function expr(p) {
    if (++depth > 60) throw new Error('This sum is nested too deeply.');
    let a = unary();
    while (Object.hasOwn(PREC, tokens[i] ?? '') && PREC[tokens[i]] > p) { const op = OPS[tokens[i]], q = PREC[tokens[i++]], l = a, r = expr(q); a = g => op(l(g), r(g)); }
    depth--; return a;
  }
  const fn = expr(0);
  if (i < tokens.length) throw new Error(`“${key}” is not a sum this builder can read.`);
  if (cache.size > 4000) cache.clear();
  cache.set(key, fn); return fn;
}
/* A sum that is wrong counts as 0 on a sheet; rulesfile.js reports it when the file is uploaded. */
export function calc(src, get) { if (typeof src === 'number') return src; try { return compile(src)(get); } catch { return 0; } }
/* "1d{hd}+{CON}": every {sum} becomes its number. */
export const fill = (text, get) => String(text ?? '').replace(/\{([^{}]+)\}/g, (_, e) => String(calc(e, get))).replace(/\+-/g, '-');
