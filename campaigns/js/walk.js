// A book page written as "Step 1: …", "Step 2: …" is shown one step at a time, as a path to click
// through. Pages opened from a step carry a bar that leads to the next page of the step and back.
import { $, $$, esc } from './core.js';

const STEP = /^Step (\d+):\s*(.+)$/, TRAIL = '7ds-walk';
const words = h => [...h.childNodes].filter(n => n.nodeName !== 'BUTTON').map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();
const remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage is off: the path starts at the beginning */ } };
const recall = k => { try { return localStorage.getItem(k); } catch { return null; } };
// The page opened last from a path, for this window only.
const trail = () => { try { return JSON.parse(sessionStorage.getItem(TRAIL)); } catch { return null; } };
const setTrail = t => { try { t ? sessionStorage.setItem(TRAIL, JSON.stringify(t)) : sessionStorage.removeItem(TRAIL); } catch { /* no bar, then */ } };

// Turns the steps of a page into a path. Links must have their addresses already.
export function walk(el, doc) {
  const pg = $$('section.pg', el).find(p => $$(':scope>h4', p).filter(h => STEP.test(words(h))).length > 2);
  if (!pg || $('.walk', pg)) return;
  const key = `7ds-walk-${doc}-${pg.dataset.page}`, panels = [];
  let panel = null;
  for (const n of [...pg.children]) {
    if (n.tagName === 'H4') {
      const t = words(n), m = STEP.exec(t);
      panel = document.createElement('section'); panel.className = 'walk-step';
      panels.push({ el: panel, n: m ? m[1] : '', name: m ? m[2] : t });
    }
    if (panel) panel.append(n);
  }
  const stops = [];
  panels.forEach((p, i) => $$('p.refs a.xref[href]', p.el).forEach((a, k, all) => {
    a.dataset.stop = stops.length;
    stops.push({ i, k: k + 1, of: all.length, step: p.n ? `Step ${p.n}: ${p.name}` : p.name, label: a.textContent, href: a.getAttribute('href') });
  }));
  const box = document.createElement('div'); box.className = 'walk';
  box.innerHTML = `<nav class="walk-nav" aria-label="Steps">${panels.map((p, i) => `<button type="button" data-i="${i}"><b>${p.n || '★'}</b><span>${esc(p.name)}</span></button>`).join('')}</nav><div class="walk-body"></div>
    <div class="walk-foot"><button type="button" data-go="-1"></button><span class="spacer"></span><button type="button" class="primary" data-go="1"></button></div>`;
  $('.walk-body', box).append(...panels.map(p => p.el));
  pg.append(box);
  let at = 0;
  const show = (i, keep = true) => {
    at = Math.max(0, Math.min(panels.length - 1, i || 0));
    panels.forEach((p, k) => p.el.hidden = k !== at);
    $$('.walk-nav button', box).forEach((b, k) => { b.classList.toggle('on', k === at); b.classList.toggle('done', k < at); k === at ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
    const [back, next] = $$('.walk-foot button', box), title = p => p.n ? `Step ${p.n}: ${p.name}` : p.name;
    back.hidden = !at; next.hidden = at === panels.length - 1;
    if (at) back.textContent = '‹ ' + title(panels[at - 1]);
    if (!next.hidden) next.textContent = title(panels[at + 1]) + ' ›';
    { const nav = $('.walk-nav', box), b = nav.children[at]; nav.scrollLeft = b.offsetLeft - nav.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2; }
    if (keep) remember(key, at);
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('.walk-nav button,.walk-foot button'), a = e.target.closest('a[data-stop]');
    if (b) { show(b.dataset.i ? +b.dataset.i : at + +b.dataset.go); if (b.closest('.walk-foot')) $('.walk-nav', box).scrollIntoView({ block: 'nearest' }); }
    if (a) setTrail({ key, home: homeOf(a), stops, n: +a.dataset.stop, names: panels.map(p => p.n ? `Step ${p.n}: ${p.name}` : p.name) });
  }, true);
  show(+recall(key), false);
  // The path's own page, seen from here: same book, so its address differs only in the last part.
  function homeOf(a) { return a.getAttribute('href').replace(/[^/]+$/, encodeURIComponent(el.dataset.sec || '')); }
}
// Opens the step an element is in (a search result, for example).
export function reveal(x) {
  const p = x.closest('.walk-step'); if (!p) return;
  $$('.walk-nav button', p.closest('.walk'))[[...p.parentElement.children].indexOf(p)]?.click();
}

// The bar on a page that was opened from a path: where you are, the way back and what comes next.
// Null when this page is not the one the path led to.
export function walkBar(doc, sec) {
  const t = trail(), s = t?.stops[t.n]; if (!s) return null;
  const here = `/library/${encodeURIComponent(doc)}/${encodeURIComponent(sec)}`;
  if (!s.href.endsWith(here)) { if (t.home.endsWith(here)) setTrail(null); return null; }
  const next = t.stops[t.n + 1], same = next && next.i === s.i, more = same || t.names[s.i + 1];
  const bar = document.createElement('nav'); bar.className = 'walk-bar'; bar.setAttribute('aria-label', 'Your path');
  bar.innerHTML = `<a data-back href="${esc(t.home)}">‹ Back to the steps</a><span>${esc(s.step)} <small>(${s.k} of ${s.of})</small></span>${more ? `<a class="next" data-next href="${esc(same ? next.href : t.home)}">Next: ${esc(same ? next.label : t.names[s.i + 1])} ›</a>` : ''}`;
  bar.addEventListener('click', e => {
    if (e.target.closest('[data-next]') && same) setTrail({ ...t, n: t.n + 1 });
    else if (e.target.closest('a')) remember(t.key, e.target.closest('[data-next]') ? s.i + 1 : s.i);
  }, true);
  return bar;
}
