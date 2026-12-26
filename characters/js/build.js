/* The builder: a game's own steps, one at a time, with what is still open. */
import { $, $$, esc, dialog, closeDialog, toast, act, md, facts, plus, rollHere, gameName, S, signIn, CAMP } from './all.js';
import { options, pick, unpick, byId, listOf } from './engine.js';
import { gearCard, wireGear, addKit } from './gear.js';
import { movesBox, wireMoves } from './action.js';

const openMain = new Set();
const optText = o => [facts(o), o.req ? `<p class="note"><b>Needs:</b> ${esc(o.req)}</p>` : '', o.text ? md(o.text) : ''].join('');
const kind = c => c.as === 'text' ? 'text' : c.big ? 'big' : c.from === 'skills' ? 'skills' : c.from === 'abilities' ? 'abilities' : null;

export function builder(root, C, step, go) {
  const steps = C.R.steps || []; let at = steps.find(s => s.id === step) || steps[0];
  const draw = () => {
    const { R, ch, D } = C, y = scrollY, need = s => D.todo.filter(t => t.step === s.id).reduce((n, t) => n + t.missing, 0), i = steps.indexOf(at), focus = document.activeElement?.dataset?.key; let num = 0;
    root.innerHTML = `<div class="pagehead"><div><h1>${esc(ch.name || 'New character')}</h1><p>${esc([D.people, R.level ? `level ${D.level}` : '', R.name].filter(Boolean).join(' · '))}</p></div>
      <div class="row">${R.level ? `<div class="stepper" role="group" aria-label="Level"><button data-lv="-1" aria-label="One level down">−</button><span>Level <b>${D.level}</b></span><button data-lv="1" aria-label="One level up">+</button></div>` : ''}<a class="btn primary" href="#/sheet/${esc(ch.id)}">Open the sheet</a></div></div>
    <div class="builder"><nav class="steps" aria-label="Steps">${steps.map(s => { const x = need(s), has = s.kind || D.choices.some(c => c.step === s.id); return !has && s !== at && !s.main ? '' : `<a href="#/build/${esc(ch.id)}/${esc(s.id)}" class="${s === at ? 'on' : ''}" ${s === at ? 'aria-current="step"' : ''}><i>${++num}</i><span>${esc(s.label)}</span>${x ? `<b class="need" title="${x} still open">${x}</b>` : '<b class="ok" title="Done">✓</b>'}</a>`; }).join('')}</nav>
    <section class="stepbody"><h2>${esc(at.label)}</h2>${at.help ? `<p class="muted">${esc(at.help)}</p>` : ''}${body(C, at)}
      <div class="row end nextrow">${i ? `<a class="btn" href="#/build/${esc(ch.id)}/${esc(prev(-1)?.id || steps[0].id)}">Back</a>` : ''}${prev(1) ? `<a class="btn primary" href="#/build/${esc(ch.id)}/${esc(prev(1).id)}">Next: ${esc(prev(1).label)}</a>` : `<a class="btn primary" href="#/sheet/${esc(ch.id)}">Finish and open the sheet</a>`}</div></section>
    <aside class="sofar card"><h3>So far</h3>${sofar(C)}</aside></div>`;
    wire(); if (focus) $(`[data-key="${CSS.escape(focus)}"]`, root)?.focus(); scrollTo(0, y);
  };
  const prev = d => { const shown = steps.filter(s => s === at || s.kind || s.main || C.D.choices.some(c => c.step === s.id)); return shown[shown.indexOf(at) + d]; };
  const find = path => C.D.choices.find(c => c.path === path);
  const take = (path, id, off) => { const c = find(path); if (!c) return; C.set(ch => { if (off) unpick(ch, c, id); else if (!pick(ch, c, id)) toast(`You can pick ${c.count} here. Take one off first.`); }); openMain.delete(path); };
  function wire() {
    $$('[data-lv]', root).forEach(b => b.onclick = () => C.set(ch => { ch.level = Math.max(C.R.level.min || 1, Math.min(C.R.level.max || 20, C.D.level + +b.dataset.lv)); }));
    $$('[data-pick]', root).forEach(b => b.onclick = () => take(b.dataset.path, b.dataset.pick));
    $$('[data-off]', root).forEach(b => b.onclick = () => take(b.dataset.path, b.dataset.off, true));
    $$('[data-change]', root).forEach(b => b.onclick = () => { openMain.add(b.dataset.change); draw(); });
    $$('[data-choose]', root).forEach(b => b.onclick = () => chooser(C, b.dataset.choose, take, find));
    $$('[data-rand]', root).forEach(b => b.onclick = () => { const c = find(b.dataset.rand), o = options(C.R, C.ch, C.D, c).filter(x => !x.no); if (o.length) { C.set(ch => { if (c.count === 1 || c.picks.length < c.count) pick(ch, c.count === 1 ? c : { ...c, repeat: false }, o[rollHere('1d' + o.length).total - 1].o.id); }); openMain.delete(c.path); } });
    $$('[data-text]', root).forEach(i => i.oninput = () => C.set(ch => { if (i.value.trim()) ch.picks[i.dataset.text] = [i.value]; else delete ch.picks[i.dataset.text]; }, { draw: false }));
    $$('[data-field]', root).forEach(i => i.oninput = () => C.set(ch => { ch.fields[i.dataset.field] = i.value; }, { draw: false }));
    const nm = $('#cname', root); if (nm) nm.oninput = () => C.set(ch => { ch.name = nm.value; }, { draw: false });
    $$('[data-kit]', root).forEach(b => b.onclick = () => { const [p, k] = JSON.parse(b.dataset.kit); C.set(ch => addKit(C, ch, p, k)); });
    wireAbilities(root, C); wireBuy(root, C); wireMoves(root, C); wireGear(root, C, draw); wirePortrait(root, C);
  }
  C.draw = draw; draw();
  return { go: id => { at = steps.find(s => s.id === id) || steps[0]; draw(); scrollTo(0, 0); $('.stepbody h2', root)?.scrollIntoView({ block: 'nearest' }); } };
}

function body(C, s) {
  const { R, D, ch } = C, own = D.choices.filter(c => c.step === s.id), out = [];
  if (s.name) out.push(`<div class="choice"><label class="fld"><span>${esc(s.name)}</span><input id="cname" data-key="cname" value="${esc(ch.name)}" maxlength="80" autocomplete="off"></label></div>`);
  if (s.kind === 'abilities' && !R.abilities?.fixed) out.push(abilityBox(C));
  if (s.kind === 'abilities' && R.abilities?.fixed) out.push(`<div class="abils">${D.abilities.map(a => `<div class="abil"><small>${esc(a.name)}</small><b>${plus(a.mod)}</b>${a.score % 1 ? '<i title="One more boost raises it">½</i>' : ''}</div>`).join('')}</div>`);
  out.push(...own.map(c => choice(C, c)));
  if (s.kind === 'abilities' && !R.abilities?.fixed && own.length) out.push(totals(C));
  if (s.kind === 'buy') out.push(buyBox(C));
  if (s.kind === 'moves') out.push(movesBox(C));
  if (s.kind === 'gear') out.push(kits(C), gearCard(C));
  if (s.kind === 'details') out.push(details(C));
  if (!own.length && !s.kind) out.push('<p class="empty">Nothing to choose here at this level.</p>');
  return out.join('');
}
const picked = (C, c) => c.picks.map((id, i) => { const o = byId(C.R, c.from, id); return `<span class="chip on">${esc(o?.name || id)}<button class="ghost" data-off="${esc(id)}" data-path="${esc(c.path)}" aria-label="Take ${esc(o?.name || id)} off">✕</button></span>`; }).join('');
const count = c => c.count === 1 ? '' : `<small>${c.picks.length} of ${c.count}</small>`;

function choice(C, c) {
  const { R, ch, D } = C, how = kind(c), src = c.source && c.source !== c.label ? `<small>${esc(c.source)}</small>` : '', head = `<div class="chhead"><h3>${esc(c.label)}${count(c)}${src}</h3>${c.random || (c.big && listOf(R, c.from).length > 3) ? `<button class="small" data-rand="${esc(c.path)}">🎲 Roll</button>` : ''}</div>${c.hint ? `<p class="note">${esc(c.hint)}</p>` : ''}`;
  if (how === 'text') return `<div class="choice"><label class="fld"><span>${esc(c.label)}${c.hint ? ` · ${esc(c.hint)}` : ''}</span><input data-text="${esc(c.path)}" data-key="${esc(c.path)}" value="${esc(c.picks[0] || '')}" maxlength="300"></label></div>`;
  if (!c.count) return '';
  const opts = options(R, ch, D, c), key = x => `data-key="${esc(c.path + '|' + x)}"`;
  if (how === 'big') {
    const id = c.picks[0], o = id && byId(R, c.from, id);
    if (o && !openMain.has(c.path)) return `<div class="choice"><div class="card chosen"><div class="row"><h3>${esc(o.name)}</h3><span class="spacer"></span><button class="small" data-change="${esc(c.path)}">Change</button></div>${o.tag ? `<p class="muted">${esc(o.tag)}</p>` : ''}${facts(o)}${o.text && o.text !== o.tag ? `<details class="x" ${o.text.length < 700 ? 'open' : ''}><summary>About</summary>${md(o.text)}</details>` : ''}${(o.features || []).length ? `<details class="x"><summary>What you get, level by level</summary><ul class="feats">${o.features.map(f => `<li class="${(f.level || 1) > D.level ? 'later' : ''}"><details><summary>${R.level ? `<i>${f.level || 1}</i> ` : ''}${esc(f.name)}</summary>${md(f.text)}</details></li>`).join('')}</ul></details>` : ''}</div></div>`;
    return `<div class="choice">${head}<div class="opts big">${opts.map(({ o, mine, no }) => `<button class="opt ${mine ? 'on' : ''}" ${key(o.id)} data-pick="${esc(o.id)}" data-path="${esc(c.path)}" ${no && !mine ? 'disabled' : ''}><b>${esc(o.name)}</b><span>${esc(o.tag || (o.text || '').replace(/[*#|]/g, '').slice(0, 110))}</span></button>`).join('')}</div></div>`;
  }
  if (how === 'skills' || how === 'abilities') return `<div class="choice">${head}<div class="pills">${opts.map(({ o, mine, no }) => { const v = how === 'skills' ? D.skills.find(s => s.id === o.id) : D.abilities.find(a => a.id === o.id), many = c.as === 'raise' || c.repeat, full = c.picks.length >= c.count && c.count > 1 && !mine;
    return `<span class="pillwrap"><button class="pill ${mine ? 'on' : ''}" ${key(o.id)} ${mine && !many ? `data-off="${esc(o.id)}"` : `data-pick="${esc(o.id)}"`} data-path="${esc(c.path)}" ${(no && !mine) || full || (many && no) ? 'disabled' : ''} title="${esc(no || o.text?.slice(0, 200) || '')}" aria-pressed="${!!mine}">${esc(o.name)} <small>${how === 'skills' ? plus(v?.value ?? 0) : C.R.abilities.style === 'score' ? v?.score : plus(v?.mod ?? 0)}</small>${many && mine > 1 ? ` ×${mine}` : ''}</button>${many && mine ? `<button class="pill minus" data-off="${esc(o.id)}" data-path="${esc(c.path)}" aria-label="One less in ${esc(o.name)}">−</button>` : ''}</span>`; }).join('')}</div></div>`;
  if (opts.length > 14) return `<div class="choice">${head}<div class="row">${picked(C, c)}<button class="${c.picks.length < c.count ? 'primary' : ''} small" ${key('choose')} data-choose="${esc(c.path)}">${c.picks.length < c.count ? 'Choose' : 'Change'}</button></div>${c.count === 1 && c.picks[0] ? about(byId(R, c.from, c.picks[0])) : ''}</div>`;
  return `<div class="choice">${head}${opts.length ? `<div class="opts">${opts.map(({ o, mine, no }) => `<div class="optrow ${mine ? 'on' : ''}"><button class="opt" ${key(o.id)} ${mine ? `data-off="${esc(o.id)}"` : `data-pick="${esc(o.id)}"`} data-path="${esc(c.path)}" ${no && !mine ? 'disabled' : ''} aria-pressed="${!!mine}"><b>${esc(o.name)}</b>${o.tag || no ? `<span>${esc(no || o.tag)}</span>` : ''}</button>${o.text ? `<details><summary aria-label="About ${esc(o.name)}">About</summary>${optText(o)}</details>` : ''}</div>`).join('')}</div>` : '<p class="note">Nothing fits here yet. Finish the earlier steps first.</p>'}</div>`;
}
const about = o => o?.text ? `<details class="x"><summary>About ${esc(o.name)}</summary>${optText(o)}</details>` : '';

/* A long list (feats, spells, weapons) in its own window, with a search field. */
function chooser(C, path, take, find) {
  const d = dialog('<div id="chooser"></div>', { wide: true }), box = $('#chooser', d); let find_ = '', rank = '';
  const draw = () => {
    const c = find(path); if (!c) return d.close(); const all = options(C.R, C.ch, C.D, c), ranks = [...new Set(all.map(x => x.o.rank ?? x.o.level).filter(x => x != null))].sort((a, b) => a - b), w = find_.toLowerCase().split(/\s+/).filter(Boolean);
    const score = o => { const n = o.name.toLowerCase(); return w.every(x => n.includes(x)) ? 2 : w.every(x => (n + ' ' + (o.tag || '') + ' ' + (o.traits || []).join(' ') + ' ' + (o.cat || '')).toLowerCase().includes(x)) ? 1 : w.length ? 0 : 2; };
    const hits = all.map(x => ({ ...x, s: score(x.o) })).filter(x => x.s && (rank === '' || (x.o.rank ?? x.o.level) === +rank)).sort((a, b) => b.mine - a.mine || b.s - a.s || (a.no ? 1 : 0) - (b.no ? 1 : 0) || (b.o.level || 0) - (a.o.level || 0) || (a.o.rank || 0) - (b.o.rank || 0) || a.o.name.localeCompare(b.o.name));
    box.innerHTML = `<div class="row"><h2 style="margin:0">${esc(c.label)} ${count(c)}</h2><span class="spacer"></span><button class="primary" data-x>Done</button></div><div class="row" style="margin:10px 0"><input type="search" placeholder="Search by name or word" value="${esc(find_)}" style="flex:1" aria-label="Search">${ranks.length > 1 ? `<select aria-label="Level" style="width:auto"><option value="">All levels</option>${ranks.map(r => `<option ${String(r) === String(rank) ? 'selected' : ''} value="${r}">${r === 0 ? esc(C.R.cast?.cantrip || 'Cantrips') : `Level ${r}`}</option>`).join('')}</select>` : ''}</div>
      <div class="picklist">${hits.slice(0, 120).map(({ o, mine, no }) => `<details class="pickrow ${mine ? 'on' : ''}"><summary><span class="main"><b>${esc(o.name)}</b> <span class="note">${esc([o.rank != null ? (o.rank ? `level ${o.rank}` : 'cantrip') : o.level ? `level ${o.level}` : '', o.tag, no && !mine ? no : ''].filter(Boolean).join(' · '))}</span>${o.req ? `<span class="note req">Needs ${esc(o.req)}</span>` : ''}</span><button class="small ${mine ? '' : 'primary'}" data-t="${esc(o.id)}" data-on="${mine ? 1 : ''}" ${(no && !mine) || (!mine && c.count > 1 && c.picks.length >= c.count) ? 'disabled' : ''}>${mine ? 'Take off' : 'Pick'}</button></summary><div class="pad">${optText(o)}</div></details>`).join('') || '<p class="empty">Nothing found. Try another word.</p>'}${hits.length > 120 ? `<p class="note">${hits.length - 120} more. Search to narrow them down.</p>` : ''}</div>`;
    const i = $('input', box); i.oninput = () => { find_ = i.value; clearTimeout(i.t); i.t = setTimeout(() => { draw(); const n = $('input', box); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 160); };
    const s = $('select', box); if (s) s.onchange = () => { rank = s.value; draw(); };
    $('[data-x]', box).onclick = () => d.close();
    $$('[data-t]', box).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const list = $('.picklist', box), y = list.scrollTop, c = find(path); take(path, b.dataset.t, !!b.dataset.on); if (c.count === 1 && !b.dataset.on) return d.close(); draw(); $('.picklist', box).scrollTop = y; });
  };
  draw(); $('input', box)?.focus();
}

/* ---------- skills bought with points ---------- */
function buyBox(C) {
  const { D, R, ch } = C, B = D.buy, groups = [...new Set(R.skills.map(s => s.group))];
  return `<div class="card"><p class="note"><b>${B.left}</b> of ${B.budget} points left. A rank costs 1 point, or 2 where it says so. The highest is ${B.max}.${B.basic ? ` Skills with a star need at least ${B.basic}.` : ''}</p>${B.basic && B.low ? `<button class="small primary" data-basic>Give every starred skill ${B.basic}</button>` : ''}
   ${groups.map(g => `<h4>${esc(g || 'Skills')}</h4><ul class="buy">${R.skills.filter(s => s.group === g).map(s => { const n = +ch.ranks?.[s.id] || 0, c = s.cost || 1, d = D.skills.find(x => x.id === s.id); return `<li><span class="main">${esc(s.name)}${s.basic ? ' ★' : ''} <small>${esc(s.ability || '')}${c > 1 ? ` · ${c} points` : ''}</small></span><div class="stepper"><button data-buy="${esc(s.id)}" data-key="b-${esc(s.id)}" data-d="-1" ${n ? '' : 'disabled'} aria-label="Less ${esc(s.name)}">−</button><b>${n}</b><button data-buy="${esc(s.id)}" data-key="b+${esc(s.id)}" data-d="1" ${n >= B.max || B.spent + c > B.budget ? 'disabled' : ''} aria-label="More ${esc(s.name)}">+</button></div><b class="sum">${plus(d.value)}</b></li>`; }).join('')}</ul>`).join('')}</div>`;
}
function wireBuy(root, C) {
  $$('[data-buy]', root).forEach(b => b.onclick = () => C.set(ch => { ch.ranks = { ...(ch.ranks || {}) }; const n = (+ch.ranks[b.dataset.buy] || 0) + +b.dataset.d; ch.ranks[b.dataset.buy] = Math.max(0, n); }));
  const a = $('[data-basic]', root); if (a) a.onclick = () => C.set(ch => { ch.ranks = { ...(ch.ranks || {}) }; for (const s of C.R.skills) if (s.basic) ch.ranks[s.id] = Math.max(+ch.ranks[s.id] || 0, C.R.buy.basic); });
}

/* ---------- ability scores ---------- */
const method = C => C.R.abilities.methods?.find(m => m.id === C.ch.abilMethod) || C.R.abilities.methods?.[0] || { id: 'own', name: 'Type them in' };
function abilityBox(C) {
  const A = C.R.abilities, ms = A.methods?.length ? A.methods : [{ id: 'own', name: 'Type them in' }], m = method(C), v = C.ch.abil, set = A.list.filter(a => v[a.id] != null);
  let tools = '', cell; const dn = n => A.style === 'die' ? 'd' + n : n;
  if (m.sizes) { cell = a => `<select data-ab="${esc(a.id)}" aria-label="${esc(a.name)}">${m.sizes.map(n => `<option value="${n}" ${(v[a.id] ?? A.base) === n ? 'selected' : ''}>${dn(n)}</option>`).join('')}</select>`; tools = m.help ? `<p class="note">${esc(m.help)}</p>` : ''; }
  else if (m.values) { const left = [...m.values]; for (const a of A.list) { const i = left.indexOf(v[a.id]); if (i >= 0) left.splice(i, 1); } cell = a => `<select data-ab="${esc(a.id)}" aria-label="${esc(a.name)}"><option value="">Pick</option>${[...new Set([...left, ...(m.values.includes(v[a.id]) ? [v[a.id]] : [])])].sort((x, y) => y - x).map(n => `<option value="${n}" ${v[a.id] === n ? 'selected' : ''}>${dn(n)}</option>`).join('')}</select>`; tools = `<p class="note">Give each ${A.style === 'die' ? 'die' : 'number'} to one ability: ${m.values.map(dn).join(', ')}.${left.length ? '' : ' All placed.'}</p>`; }
  else if (m.costs) { const spent = A.list.reduce((n, a) => n + (m.costs[v[a.id] ?? m.min] ?? 0), 0); cell = a => { const n = v[a.id] ?? m.min, up = (m.costs[n + 1] ?? 99) - (m.costs[n] ?? 0); return `<div class="stepper"><button data-pt="${esc(a.id)}" data-d="-1" ${n <= m.min ? 'disabled' : ''} aria-label="Lower ${esc(a.name)}">−</button><b>${n}</b><button data-pt="${esc(a.id)}" data-d="1" ${n >= m.max || spent + up > m.budget ? 'disabled' : ''} aria-label="Raise ${esc(a.name)}">+</button></div>`; }; tools = `<p class="note"><b>${m.budget - spent}</b> of ${m.budget} points left. Scores start at ${m.min} and go up to ${m.max}.</p>`; }
  else if (m.dice) { const bank = C.ch.fields.rolled || []; cell = a => `<input type="number" data-ab="${esc(a.id)}" data-key="ab${esc(a.id)}" value="${v[a.id] ?? ''}" min="1" max="30" aria-label="${esc(a.name)}">`; tools = `<div class="row"><button class="small primary" id="rollab">🎲 Roll ${A.list.length} times ${esc(m.dice)}</button>${set.length === A.list.length ? `<span class="row">Swap <select id="sw1" aria-label="First">${A.list.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select> and <select id="sw2" aria-label="Second">${A.list.map((a, i) => `<option value="${esc(a.id)}" ${i === 1 ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select><button class="small" id="swap">Swap</button></span>` : ''}</div>${m.help ? `<p class="note">${esc(m.help)}</p>` : ''}`; }
  else cell = a => `<input type="number" data-ab="${esc(a.id)}" data-key="ab${esc(a.id)}" value="${v[a.id] ?? ''}" min="${m.min ?? 1}" max="${m.max ?? 30}" aria-label="${esc(a.name)}">`;
  return `<div class="card">${ms.length > 1 ? `<div class="seg" role="group" aria-label="How to set the scores">${ms.map(x => `<button data-meth="${esc(x.id)}" class="${x.id === m.id ? 'on' : ''}" aria-pressed="${x.id === m.id}">${esc(x.name)}</button>`).join('')}</div>` : ''}${tools}<div class="abils">${A.list.map(a => { const d = C.D.abilities.find(x => x.id === a.id); return `<div class="abil"><small>${esc(a.name)}</small>${cell(a)}<span class="note">${d.score !== d.base ? `with bonuses ${d.score}` : ''} ${A.style === 'score' ? `<b>${plus(d.mod)}</b>` : d.shown && /[+-]/.test(d.shown) ? esc(d.shown) : ''} ${esc(a.text || '')}</span></div>`; }).join('')}</div></div>`;
}
const totals = C => `<div class="card"><h3>Final scores</h3><div class="abils">${C.D.abilities.map(a => `<div class="abil"><small>${esc(a.name)}</small><b>${esc(a.shown || a.score)}</b>${C.R.abilities.style === 'score' ? `<span class="note">${plus(a.mod)}</span>` : ''}</div>`).join('')}</div></div>`;
function wireAbilities(root, C) {
  const A = C.R.abilities; if (!A) return;
  $$('[data-meth]', root).forEach(b => b.onclick = () => C.set(ch => { const m = A.methods.find(x => x.id === b.dataset.meth); if (m.id === ch.abilMethod) return; ch.abilMethod = m.id; if (m.values || m.costs) ch.abil = {}; if (m.costs) for (const a of A.list) ch.abil[a.id] = m.min; }));
  $$('[data-ab]', root).forEach(i => i.onchange = () => C.set(ch => { const n = parseInt(i.value, 10); if (Number.isFinite(n)) ch.abil[i.dataset.ab] = Math.max(1, Math.min(99, n)); else delete ch.abil[i.dataset.ab]; }));
  $$('[data-pt]', root).forEach(b => b.onclick = () => C.set(ch => { const m = method(C); for (const a of A.list) ch.abil[a.id] ??= m.min; ch.abil[b.dataset.pt] += +b.dataset.d; }));
  const r = $('#rollab', root); if (r) r.onclick = () => C.set(ch => { for (const a of A.list) ch.abil[a.id] = rollHere(method(C).dice).total; });
  const s = $('#swap', root); if (s) s.onclick = () => C.set(ch => { const a = $('#sw1', root).value, b = $('#sw2', root).value; [ch.abil[a], ch.abil[b]] = [ch.abil[b], ch.abil[a]]; });
}

/* ---------- starting gear, details, summary ---------- */
function kits(C) {
  const ks = C.D.kits.filter(k => k.kits.length || k.text); if (!ks.length) return '';
  const had = C.ch.kits || [];
  return `<div class="card"><h3>What you start with</h3>${ks.map(k => `<div class="kit"><b>${esc(k.name)}</b>${k.text ? md(k.text) : ''}${k.kits.map((x, i) => { const id = JSON.stringify([k.path, i]); return `<div class="row"><span class="main">${esc(x.name)}${x.items?.length ? `: <span class="note">${esc(x.items.map(([n, q]) => (q > 1 ? q + ' × ' : '') + n).join(', '))}${x.coins ? esc(' and ' + Object.entries(x.coins).map(([a, b]) => `${b} ${a}`).join(', ')) : ''}</span>` : ''}</span><button class="small ${had.includes(id) ? '' : 'primary'}" data-kit="${esc(id)}" ${had.includes(id) ? 'disabled' : ''}>${had.includes(id) ? 'Added ✓' : 'Add'}</button></div>`; }).join('')}</div>`).join('')}</div>`;
}
function details(C) {
  const names = C.D.chosen[C.R.steps.find(s => s.main)?.id]?.[0]?.names;
  return `<div class="card"><div class="row" style="align-items:flex-start"><div class="face">${C.ch.portrait ? `<img src="${esc(C.ch.portrait)}" alt="Portrait">` : '<span aria-hidden="true">🙂</span>'}<label class="btn small">Picture<input type="file" id="pface" accept="image/*" hidden></label>${C.ch.portrait ? '<button class="small ghost" id="pfaceoff">Remove</button>' : ''}</div>
    <div style="flex:1;min-width:220px"><label class="fld"><span>Name</span><input id="cname" value="${esc(C.ch.name)}" maxlength="80" autocomplete="off"></label>${names?.length ? `<p class="note">Names that fit: ${esc(names.join(', '))}</p>` : ''}${C.D.languages.length ? `<p class="note">Languages from your choices: ${esc(C.D.languages.join(', '))}</p>` : ''}${C.D.tools.length ? `<p class="note">Tools you can use: ${esc(C.D.tools.join(', '))}</p>` : ''}</div></div>
    ${(C.R.fields || []).filter(f => !f.play).map(f => `<label class="fld"><span>${esc(f.label)}</span>${f.rows ? `<textarea data-field="${esc(f.id)}" rows="${+f.rows || 3}">${esc(C.ch.fields[f.id] || '')}</textarea>` : `<input data-field="${esc(f.id)}" value="${esc(C.ch.fields[f.id] || '')}">`}</label>`).join('')}</div>`;
}
function wirePortrait(root, C) {
  const i = $('#pface', root); if (i) i.onchange = async () => { try { const b = await createImageBitmap(i.files[0]), n = Math.min(b.width, b.height), c = Object.assign(document.createElement('canvas'), { width: 320, height: 320 }); c.getContext('2d').drawImage(b, (b.width - n) / 2, (b.height - n) / 3, n, n, 0, 0, 320, 320); const u = c.toDataURL('image/jpeg', .82); C.set(ch => { ch.portrait = u; }); } catch { toast('This picture could not be read. Try a JPG or PNG.', { err: true }); } };
  const o = $('#pfaceoff', root); if (o) o.onclick = () => C.set(ch => { ch.portrait = ''; });
}
function sofar(C) {
  const { D, R, ch } = C;
  return `${D.abilities.length ? `<div class="mini">${D.abilities.map(a => `<span><small>${esc(a.id)}</small><b>${a.shown ? esc(a.shown) : R.abilities.style === 'score' ? a.score : R.abilities.style === 'modifier' ? plus(a.mod) : a.score}</b></span>`).join('')}</div>` : ''}<dl class="facts one">${D.hpMax != null ? `<div><dt>${esc(R.hp.label)}</dt><dd>${D.hpMax}</dd></div>` : ''}${D.stats.map(s => `<div><dt>${esc(s.label)}</dt><dd>${s.plus || s.roll ? plus(s.value) : s.value}${s.unit ? ' ' + esc(s.unit) : ''}</dd></div>`).join('')}</dl>
   ${D.todo.length ? `<h4>Still open</h4><ul class="todo">${D.todo.slice(0, 9).map(t => `<li><a href="#/build/${esc(ch.id)}/${esc(t.step || '')}">${esc(t.label)}${t.missing > 1 ? ` (${t.missing})` : ''}</a></li>`).join('')}${D.todo.length > 9 ? `<li class="note">and ${D.todo.length - 9} more</li>` : ''}</ul>` : '<p class="tag ok">Everything is chosen</p>'}
   <p class="note save" id="savestate"></p>`;
}
