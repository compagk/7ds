/* The sheet used at the table: hit points, dice, what is spent, spells, gear and notes. */
import { $, $$, esc, md, facts, plus, roll, mode, setMode, toast, act, myFigure, EMBED, CAMP, store } from './all.js';
import { byName, byId } from './engine.js';
import { gearCard, wireGear } from './gear.js';
import { restPatch } from './rest.js';
import { actionPlay, wireAction } from './action.js';
import { keptFile } from '../../campaigns/js/core.js';
import { itemCard, fillPics, sealImg, isPic } from '../../campaigns/js/itemcard.js';

const TABS = [['play', 'Play'], ['learn', 'Features'], ['tech', 'Spells'], ['gear', 'Gear'], ['notes', 'Notes']];
const die = (label, r, extra = '') => r ? `data-roll="${esc(r)}" data-label="${esc(label)}" ${extra}` : 'disabled';

export function sheet(root, C, tab, setTab) {
  if (!TABS.some(t => t[0] === tab)) tab = 'play'; const openSet = new Set(), action = C.R.sheet === 'action';
  const draw = () => {
    const { R, ch, D } = C, y = scrollY, has = D.casts.length || D.spells.length || D.features.some(f => f.spell);
    root.innerHTML = `<div class="sheethead">${ch.portrait ? `<img src="${esc(ch.portrait)}" alt="">` : ''}<div class="main"><h1>${esc(ch.name || 'Unnamed')}</h1><p class="muted">${esc([D.people, R.level ? `level ${D.level}` : '', R.short || R.name].filter(Boolean).join(' · '))}</p></div><div class="row">${D.todo.length ? `<a class="tag warn" href="#/build/${esc(ch.id)}/${esc(D.todo[0].step || '')}">${D.todo.length} still to choose</a>` : ''}<a class="btn small" href="#/build/${esc(ch.id)}">${R.level ? 'Edit or level up' : 'Edit'}</a><button class="small" id="myfig" title="Your character as a figure on the 3D table">🧍 My figure</button>${EMBED ? '' : '<button class="small" id="prt">Print</button>'}</div></div>
    <nav class="tabs" aria-label="Sheet">${TABS.filter(t => t[0] === 'tech' ? has : t[0] !== 'learn' || !action || D.features.length).map(([k, n]) => `<a href="#" data-tab="${k}" class="${k === tab ? 'on' : ''}" ${k === tab ? 'aria-current="page"' : ''}>${n}</a>`).join('')}<span class="spacer"></span><span class="note save" id="savestate"></span></nav>
    <div class="sheet">${({ play: action ? actionPlay : play, learn, tech: spells, gear: () => gearCard(C), notes })[tab === 'tech' && !has ? 'learn' : tab](C)}</div>`;
    $$('details[data-d]', root).forEach(d => { if (openSet.has(d.dataset.d)) d.open = true; d.ontoggle = () => d.open ? openSet.add(d.dataset.d) : openSet.delete(d.dataset.d); }); wire(); fillPics(root, keptFile); C.status(); scrollTo(0, y);
  };
  function wire() {
    act($('#myfig', root), () => myFigure(C));
    $$('[data-tab]', root).forEach(a => a.onclick = e => { e.preventDefault(); tab = a.dataset.tab; setTab(tab); draw(); });
    $$('[data-roll]', root).forEach(b => act(b, () => roll(b.dataset.label, b.dataset.roll, { d20: /^1d20/.test(b.dataset.roll) && b.dataset.under == null, under: b.dataset.under ? +b.dataset.under : null, boom: / damage$/.test(b.dataset.label) ? null : C.R.check?.boom, grow: b.dataset.abil && C.R.check?.boom === 'grow' ? n => C.set(ch => { ch.abil[b.dataset.abil] = n; }) : null })));
    $$('[data-mode]', root).forEach(b => b.onclick = () => { setMode(b.dataset.mode); showMode(); });
    const amt = $('#hpn', root), hp = d => { const n = Math.abs(parseInt(amt.value, 10)); if (!n) return amt.focus(); C.set(ch => { const max = C.D.hpMax; let h = C.D.hp, t = +ch.temp || 0; if (d < 0) { const s = Math.min(t, n); t -= s; h = Math.max(0, h - (n - s)); } else h = Math.min(max, h + n); ch.hp = h >= max ? null : h; ch.temp = t; if (h > 0) delete ch.death; }); };
    if (amt) { $('#hurt', root).onclick = () => hp(-1); $('#heal', root).onclick = () => hp(1); const tp = $('#temp', root); if (tp) tp.onchange = e => C.set(ch => { ch.temp = Math.max(0, parseInt(e.target.value, 10) || 0); }); }
    $$('[data-pip]', root).forEach(b => b.onclick = () => { const t = C.D.tracks.find(x => x.id === b.dataset.pip) || slotsOf(C).find(x => x.id === b.dataset.pip); C.set(ch => { const n = +b.dataset.n; ch.tracks[t.id] = t.used === n ? n - 1 : n; }); });
    $$('[data-step]', root).forEach(b => b.onclick = () => { const t = C.D.tracks.find(x => x.id === b.dataset.step); C.set(ch => { ch.tracks[t.id] = Math.max(0, Math.min(t.max, t.used + +b.dataset.d)); }); });
    $$('[data-set]', root).forEach(i => i.onchange = () => { const t = C.D.tracks.find(x => x.id === i.dataset.set), n = Math.max(0, Math.min(t.max, parseInt(i.value, 10) || 0)); C.set(ch => { ch.tracks[t.id] = t.up ? n : t.max - n; }); });
    $$('[data-rest]', root).forEach(b => act(b, () => rest(C, C.R.rests.find(r => r.id === b.dataset.rest))));
    $$('[data-cond]', root).forEach(b => b.onclick = () => C.set(ch => { const n = b.dataset.cond; ch.conditions = ch.conditions.includes(n) ? ch.conditions.filter(x => x !== n) : [...ch.conditions, n]; }));
    $$('[data-exh]', root).forEach(b => b.onclick = () => C.set(ch => { ch.exhaustion = Math.max(0, Math.min(C.R.exhaustion, (+ch.exhaustion || 0) + +b.dataset.exh)); }));
    $$('[data-death]', root).forEach(b => b.onclick = () => C.set(ch => { const k = b.dataset.death, n = +b.dataset.n, d = ch.death = { ...(ch.death || {}) }; d[k] = d[k] === n ? n - 1 : n; }));
    $$('[data-field]', root).forEach(i => i.oninput = () => C.set(ch => { ch.fields[i.dataset.field] = i.value; }, { draw: false }));
    $$('[data-extra]', root).forEach(i => i.onchange = () => C.set(ch => { const n = parseInt(i.value, 10) || 0; if (n) ch.extra[i.dataset.extra] = n; else delete ch.extra[i.dataset.extra]; }));
    $$('[data-off]', root).forEach(b => b.onclick = () => C.set(ch => { const s = ch.hbState = { ...(ch.hbState || {}) }, id = b.dataset.off; s[id] = { ...s[id], off: !s[id]?.off }; }));
    const nt = $('#notes', root); if (nt) nt.oninput = () => C.set(ch => { ch.notes = nt.value; }, { draw: false }); const xp = $('#xp', root); if (xp) xp.onchange = () => C.set(ch => { ch.xp = Math.max(0, parseInt(xp.value, 10) || 0); });
    const p = $('#prt', root); if (p) p.onclick = () => print(); const del = $('#del', root); if (del) act(del, async () => { if (await store.askRemove(C.ch, C.close)) location.hash = '#/'; });
    if (action && tab === 'play') wireAction(root, C); wireGear(root, C); showMode();
  }
  const showMode = () => $$('[data-mode]', root).forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', b.dataset.mode === mode); });
  document.addEventListener('mode', showMode); C.draw = draw; draw();
}

const slotsOf = C => C.D.casts.flatMap(c => c.slots.map(s => { const used = Math.max(0, Math.min(s.n, +C.ch.tracks[s.id] || 0)); return { ...s, cast: c, max: s.n, used, left: s.n - used }; }));
const pips = t => `<span class="pips" role="group" aria-label="${esc(t.label)}">${Array.from({ length: t.max }, (_, i) => { const n = i + 1, full = t.up ? n <= t.used : n > t.used; return `<button class="pip ${full ? 'full' : ''}" data-pip="${esc(t.id)}" data-n="${n}" aria-label="${esc(t.label)} ${n}${full ? (t.up ? ', marked' : ', ready') : ''}"></button>`; }).join('')}</span>`;
const track = t => `<div class="track"><span class="main">${esc(t.label)}</span>${t.max >= 99 ? '<b>no limit</b>' : t.kind === 'num' || t.max > 12 ? `<div class="stepper"><button data-step="${esc(t.id)}" data-d="${t.up ? -1 : 1}" aria-label="One less used">−</button><input type="number" data-set="${esc(t.id)}" value="${t.left}" aria-label="${esc(t.label)}"><span class="note">of ${t.max}</span><button data-step="${esc(t.id)}" data-d="${t.up ? 1 : -1}" aria-label="One more">+</button></div>`.replace(/data-d="1" aria-label="One less used"/, 'data-d="1" aria-label="Use one"') : pips(t)}${t.dice ? `<button class="small" ${die(t.label, t.dice)}>${esc(t.dice)}</button>` : ''}</div>`;
const val = s => s.text ?? (s.plus || s.roll ? plus(s.value) : s.value) + (s.unit ? ` ${s.unit}` : '');

async function rest(C, r) {
  if (r.note) toast(esc(r.note), { ms: 6000 });
  const p = restPatch(C.R, C.ch, r); C.set(ch => { Object.assign(ch, p); }); toast(`${esc(r.label)} taken.`);
}

function play(C) {
  const { R, D, ch } = C, d20 = (R.check?.dice || '1d20') === '1d20' && !R.check?.kind, pct = D.hpMax ? Math.round(D.hp / D.hpMax * 100) : 0, under = R.check?.kind === 'under';
  const slot = (list, cls = '') => `<ul class="rolls ${cls}">${list.map(s => `<li><button class="rollrow" ${die(s.name, s.roll)}><i class="rank r${Math.min(4, s.rank || 0)}" title="${esc(R.ranks?.names?.[s.rank] || 'Not trained')}"></i><span class="main">${esc(s.name)}${s.ability ? ` <small>${esc(s.ability)}</small>` : ''}</span><b>${R.check?.kind === 'pool' ? s.value : plus(s.value)}</b></button></li>`).join('')}</ul>`;
  const groups = [...new Set(D.skills.map(s => s.group))];
  return `<div class="playgrid"><div>
    ${D.hpMax != null ? `<section class="card hpcard"><h3>${esc(R.hp.label)}</h3><div class="hpline"><b class="${D.hp <= D.hpMax / 4 ? 'low' : ''}">${D.hp}</b><span class="muted">of ${D.hpMax}${+ch.temp ? ` and ${+ch.temp} temporary` : ''}</span></div><div class="hpbar"><i style="width:${pct}%"></i></div><div class="row"><input type="number" id="hpn" min="1" inputmode="numeric" placeholder="How much" aria-label="How much"><button id="hurt" class="danger">${R.check?.kind === 'pool' || !R.attack ? 'Take' : 'Damage'}</button><button id="heal">${R.check?.kind === 'pool' || !R.attack ? 'Clear' : 'Heal'}</button>${R.attack ? `<label class="tempf">Temporary <input type="number" id="temp" min="0" value="${+ch.temp || 0}"></label>` : ''}</div>
      ${R.hp.death && D.hp === 0 ? `<div class="death"><div>Death saves <button class="small" ${die('Death save', '1d20')}>🎲 Roll</button></div>${['ok', 'bad'].map(k => `<div class="track"><span class="main">${k === 'ok' ? 'Successes' : 'Failures'}</span><span class="pips">${[1, 2, 3].map(n => `<button class="pip ${(+ch.death?.[k] || 0) >= n ? 'full' : ''} ${k}" data-death="${k}" data-n="${n}" aria-label="${k === 'ok' ? 'Success' : 'Failure'} ${n}"></button>`).join('')}</span></div>`).join('')}</div>` : ''}</section>` : ''}
    ${D.stats.length ? `<div class="tiles">${D.stats.map(s => `<button class="tile" ${s.roll ? die(s.label, s.roll) : 'data-plain tabindex="-1"'}><small>${esc(s.label)}</small><b>${esc(val(s))}</b></button>`).join('')}</div>` : ''}
    ${D.abilities.length ? `<div class="tiles ab">${D.abilities.map(a => `<button class="tile" ${under ? die(`${a.name} save`, a.roll, `data-under="${a.score}"`) : die(`${a.name} check`, a.roll, `data-abil="${esc(a.id)}"`)}><small>${esc(a.name)}</small><b>${a.shown || (under ? a.score : plus(a.mod))}</b>${R.abilities.style === 'score' ? `<span>${a.score}</span>` : ''}</button>`).join('')}</div>` : ''}
    ${d20 ? `<div class="seg modes" role="group" aria-label="Next d20">${[['normal', 'Normal'], ['advantage', R.id?.endsWith('f2e') ? 'Fortune' : 'Advantage'], ['disadvantage', R.id?.endsWith('f2e') ? 'Misfortune' : 'Disadvantage']].map(([k, n]) => `<button data-mode="${k}">${n}</button>`).join('')}</div>` : ''}
    ${D.attacks.length ? `<section class="card"><h3>Attacks</h3><ul class="list">${D.attacks.map(a => `<li><div class="main"><span class="t">${esc(a.name)}</span>${a.trained ? '' : ' <span class="tag warn">not trained</span>'}<div class="note">${esc([a.range, ...a.props].filter(Boolean).join(' · '))}</div></div>${a.roll ? `<button class="small" ${die(a.name + ' attack', a.roll)} aria-label="Roll to hit with ${esc(a.name)}">${plus(a.hit)} to hit</button>` : ''}<button class="small" ${/d/.test(a.damage) ? die(a.name + ' damage', a.damage) : 'disabled'}>${esc(a.damage)} ${esc(a.type || '')}</button>${a.alt ? `<button class="small" ${die(a.name + ' two-handed damage', a.alt)} title="With two hands">${esc(a.alt)}</button>` : ''}</li>`).join('')}</ul></section>` : ''}
    ${D.tracks.length || (R.rests || []).length ? `<section class="card"><h3>Uses and rests</h3>${D.tracks.map(track).join('')}${R.exhaustion ? `<div class="track"><span class="main">Exhaustion</span><div class="stepper"><button data-exh="-1" aria-label="Less exhausted">−</button><b>${+ch.exhaustion || 0}</b><button data-exh="1" aria-label="More exhausted">+</button></div></div>` : ''}<div class="row" style="margin-top:10px">${(R.rests || []).map(r => `<button class="small" data-rest="${esc(r.id)}">${esc(r.label)}</button>`).join('')}</div></section>` : ''}
    ${(R.fields || []).some(f => f.play) ? `<section class="card">${R.fields.filter(f => f.play).map(f => `<label class="fld"><span>${esc(f.label)}</span><input data-field="${esc(f.id)}" value="${esc(ch.fields[f.id] || '')}"></label>`).join('')}</section>` : ''}
    ${aspects(C)}
   </div><div>
    ${D.saves.length ? `<section class="card"><h3>${esc(R.saveLabel || 'Saving throws')}</h3>${slot(D.saves)}</section>` : ''}
    ${D.skills.length ? `<section class="card"><h3>${esc(R.skillLabel || 'Skills')}</h3>${groups.length > 1 ? groups.map(g => `<h4>${esc(g || '')}</h4>${slot(D.skills.filter(s => s.group === g))}`).join('') : slot(D.skills, 'two')}</section>` : ''}
    ${(R.conditions || []).length ? `<section class="card"><h3>Conditions</h3><div class="pills">${R.conditions.map(([n, t]) => `<button class="pill ${ch.conditions.includes(n) ? 'on' : ''}" data-cond="${esc(n)}" title="${esc(t)}" aria-pressed="${ch.conditions.includes(n)}">${esc(n)}</button>`).join('')}</div>${R.conditions.filter(c => ch.conditions.includes(c[0])).map(([n, t]) => `<div class="condtext"><b>${esc(n)}.</b> ${md(t)}</div>`).join('')}</section>` : ''}
   </div></div>`;
}
/* Things written in the builder that matter at the table: Fate's aspects and stunts, for example. */
function aspects(C) { const t = C.D.choices.filter(c => c.as === 'text' && c.picks[0]); return t.length ? `<section class="card"><h3>In your own words</h3><dl class="facts one">${t.map(c => `<div><dt>${esc(c.label)}</dt><dd>${esc(c.picks[0])}</dd></div>`).join('')}</dl></section>` : ''; }

function learn(C) {
  const by = new Map(); for (const f of C.D.features) if (!f.spell) (by.get(f.source || '') || by.set(f.source || '', []).get(f.source || '')).push(f);
  const seen = new Set(), li = f => { const k = f.name + f.text; if (seen.has(k)) return ''; seen.add(k); return `<li><details class="x" data-d="${esc(f.path)}"><summary>${f.brew?.kind === 'item' ? isPic(f.brew.pic) ? `<img class="ic-thumb" data-itempic="${esc(f.brew.pic)}" alt=""> ` : sealImg(f.brew.rarity, 26) : ''}<b>${esc(f.name)}</b>${f.now ? ` <span class="tag">${esc(f.now)}</span>` : ''}${f.picked && f.picked !== f.name ? ` <span class="note">${esc(f.picked)}</span>` : ''}${f.tag && f.tag.length < 50 ? ` <span class="note">${esc(f.tag)}</span>` : ''}</summary>${f.brew?.kind === 'item' ? `<div class="itemcard">${itemCard(f.name, f.brew)}</div>` : facts(f) + md(f.text)}${f.brew?.kind === 'item' ? `<button class="small" data-off="${esc(f.brew.id)}">${C.ch.hbState?.[f.brew.id]?.off ? 'Put it on' : 'Take it off'}</button>` : ''}</details></li>`; };
  return [...by].map(([s, l]) => { const rows = l.map(li).join(''); return rows ? `<section class="card"><h3>${esc(s || 'Features')}</h3><ul class="feats">${rows}</ul></section>` : ''; }).join('') || '<p class="empty">Features appear here once you have picked them in the builder.</p>';
}
function spells(C) {
  const { D, R } = C, slots = slotsOf(C), show = (o, from) => `<li><details class="x" data-d="sp${esc(o.id)}"><summary><b>${esc(o.name)}</b> <span class="note">${esc([o.tag, from].filter(Boolean).join(' · '))}</span></summary>${facts(o)}${md(o.text)}</details></li>`;
  const always = D.spells.flatMap(s => s.names.map(n => ({ o: byName(R, 'spells', n) || { id: n, name: n, rank: null }, from: s.source }))), extra = D.features.filter(f => f.spell).map(f => ({ o: byId(R, 'spells', f.id) || f, from: f.picked }));
  const level = r => r === 0 ? R.cast?.cantrip || 'Cantrips' : r == null ? 'Other' : `${R.cast?.level || 'Level'} ${r}`;
  const inCasts = new Set(D.casts.flatMap(c => c.picks)), group = list => { const m = new Map(), seen = new Set(); for (const x of list) { if (!x.o || seen.has(x.o.id)) continue; seen.add(x.o.id); const k = x.o.rank ?? null; (m.get(k) || m.set(k, []).get(k)).push(x); } return [...m].sort((a, b) => (a[0] ?? 99) - (b[0] ?? 99)); };
  const part = (title, head, list) => `<section class="card"><h3>${esc(title)}</h3>${head}${group(list).map(([r, l]) => `<h4>${esc(level(r))}</h4>${slotRow(r)}<ul class="feats">${l.map(x => show(x.o, x.from)).join('')}</ul>`).join('')}</section>`;
  let current = null; const slotRow = () => ''; const free = [...always, ...extra.filter(x => !inCasts.has(x.o.id))];
  return D.casts.map((c, i) => { const mine = slots.filter(s => s.cast === c); return part(c.name, `<div class="row">${c.roll ? `<button class="small" ${die(c.name + ' attack', c.roll)}>Spell attack ${plus(c.attack)}</button>` : ''}<span class="tag">Save DC ${c.dc}</span></div>${mine.map(s => `<div class="track"><span class="main">${esc(level(s.rank))} slots</span>${pips({ ...s, label: level(s.rank) + ' slot' })}</div>`).join('')}`, [...c.picks.map(id => ({ o: byId(R, c.from || 'spells', id) })), ...(i ? [] : free)]); }).join('') || part('Spells', '', free);
}
function notes(C) {
  const { ch, R, D } = C, tune = [...new Set((JSON.stringify([R.vars, R.stats, R.saves, R.tracks]).match(/bonus\.[a-z]+/g) || []).map(x => x.slice(6)))].filter(k => !['wspec', 'rangedhit'].includes(k));
  const NAME = { hp: R.hp?.label || 'Hit points', ac: 'Armor', init: 'Initiative', speed: 'Speed', saves: 'All saves', skills: 'All skills', perception: 'Perception', focus: 'Focus Points', physical: 'Physical stress', mental: 'Mental stress', refresh: 'Refresh' };
  return `<section class="card"><label class="fld"><span>Notes</span><textarea id="notes" rows="9">${esc(ch.notes || '')}</textarea></label><p class="note">In a campaign, your GM can read these notes and they show in your journal there. Other players see them only if you publish them.</p>${R.level ? `<label class="fld" style="max-width:220px"><span>Experience points</span><input type="number" id="xp" min="0" value="${+ch.xp || 0}"></label>` : ''}</section>
   <section class="card">${(R.fields || []).filter(f => !f.play).map(f => `<label class="fld"><span>${esc(f.label)}</span>${f.rows ? `<textarea data-field="${esc(f.id)}" rows="${+f.rows || 3}">${esc(ch.fields[f.id] || '')}</textarea>` : `<input data-field="${esc(f.id)}" value="${esc(ch.fields[f.id] || '')}">`}</label>`).join('')}${D.languages.length ? `<p class="note">Languages from your choices: ${esc(D.languages.join(', '))}</p>` : ''}${D.tools.length ? `<p class="note">Tools: ${esc(D.tools.join(', '))}</p>` : ''}</section>
   ${tune.length ? `<section class="card"><h3>Adjust the numbers</h3><p class="note">For magic items or rulings the builder doesn’t know. What you type is added on top.</p><div class="grid3">${[...tune, ...(D.skills.length ? ['skills'] : [])].map(k => `<label class="fld"><span>${esc(NAME[k] || k)}</span><input type="number" data-extra="${esc(k)}" value="${+ch.extra[k] || 0}"></label>`).join('')}</div></section>` : ''}
   ${EMBED ? '' : '<div class="row end"><button class="danger" id="del">Delete this character</button></div>'}`;
}
