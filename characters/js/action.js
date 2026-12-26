/* The sheet of an action-movie game (rules with sheet: "action"): nine dice that blow up into bigger ones, a tray for the
   roll on the table, tokens to push it, three levels of injury, and abilities bought with what is left. */
import { $, $$, esc, act, roll, toast, dialog, confirmBox } from './all.js';
import { further, UP } from './dice.js';
import { LEVELS, COST, injury, tokens, addTokens, price, setInjury, missing, verdict, movesOf, setMoves } from './turbo.js';

const freshId = () => 'm' + Math.random().toString(36).slice(2, 9);
const SHAPE = { 4: '50,8 95,88 5,88', 6: '12,12 88,12 88,88 12,88', 8: '50,3 96,50 50,97 4,50', 10: '50,3 96,42 82,72 50,97 18,72 4,42', 12: '50,3 97,38 79,94 21,94 3,38', 20: '50,2 93,26 93,74 50,98 7,74 7,26' };
const pic = (n, say = n) => `<svg class="dieshape" viewBox="0 0 100 100" aria-hidden="true"><polygon points="${SHAPE[n] || SHAPE[20]}"/><text x="50" y="${n === 4 ? 74 : 63}">${esc(say)}</text></svg>`;
const ladder = n => `<span class="ladder" aria-hidden="true">${UP.map(x => `<i class="${x < n ? 'past' : x === n ? 'now' : ''}">${x}</i>`).join('')}</span>`;
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function trayBody(C) {
  const { ch } = C, t = C.tray; if (!t) return '<p class="muted">The GM names a number. Put it in, then tap a die to roll it.</p>';
  const have = tokens(ch), cost = price(ch), v = verdict(t, C.dc, injury(ch)), gap = missing(t);
  return `<div class="chain">${t.chain.map((c, i) => `${i ? '<span>+</span>' : ''}<span class="link ${c.up ? 'boom' : ''}">${pic(c.sides, c.face)}<small>${t.half ? 'half a ' : ''}d${c.sides}</small></span>`).join('')}<b class="big">${t.total}</b>${v ? `<span class="tag ${v.ok ? 'ok' : 'warn'}">${v.ok ? 'Made it' : `Short by ${v.by}`}</span>` : ''}</div>
    ${t.done ? '' : `<div class="row">${!t.half && t.sides > t.face ? `<button data-raise="1" ${have < cost ? 'disabled' : ''}>+1 for ${many(cost, 'token')}</button>` : ''}${gap > 0 ? `<button class="primary" data-raise="${gap}" ${have < gap * cost ? 'disabled' : ''}>💥 Blow it up for ${many(gap * cost, 'token')}</button>` : ''}
      ${v?.ok ? '' : `<button data-fail>${v?.hurt ? `Take the hit: 1 token and ${injury(ch) === 3 ? 'you are out' : 'an injury'}` : 'It failed: take 1 token'}</button>`}</div>
      ${t.tough && !v ? '<p class="note">Missing a Tough check by 5 or more costs you one injury level. Put the number in above and the sheet works it out.</p>' : ''}`}`;
}
const tray = C => `<section class="card tray"><div class="trayhead"><h3>${esc(C.tray?.name || 'On the table')}</h3><label class="dc">To reach <input type="number" id="dc" min="1" max="99" inputmode="numeric" value="${C.dc || ''}" placeholder="?"></label></div><div class="traybody" aria-live="polite">${trayBody(C)}</div></section>`;

export function actionPlay(C) {
  const { ch, D, R } = C, have = tokens(ch), hurt = injury(ch), moves = movesOf(ch).filter(m => m.name), line = ch.picks['who/line']?.[0], real = ch.picks['who/everyday']?.[0], best = Math.max(...D.abilities.map(a => a.score));
  const other = ch.conditions.filter(c => !LEVELS.includes(c));
  return `${line ? `<blockquote class="catch">“${esc(line)}”</blockquote>` : ''}${real ? `<p class="note realself">In real life: ${esc(real)}</p>` : ''}
  <div class="actiongrid"><div>
    <div class="nine">${D.abilities.map(a => `<div class="ninth ${a.score === best && best > 4 ? 'best' : ''}"><button class="rolldie" data-act="${esc(a.id)}" title="${esc(a.text || '')}" aria-label="Roll ${esc(a.name)}, d${a.score}"><b>${esc(a.name)}</b>${pic(a.score)}</button>${C.fixing ? `<select data-size="${esc(a.id)}" aria-label="${esc(a.name)} die">${UP.map(n => `<option value="${n}" ${n === a.score ? 'selected' : ''}>d${n}</option>`).join('')}</select>` : ladder(a.score)}<button class="small ghost" data-half="${esc(a.id)}" title="Time to prepare and nobody shooting: take half the die instead of rolling">Prepared: ${a.score / 2}</button></div>`).join('')}</div>
    <div class="row end"><button class="small ghost" id="fixdice">${C.fixing ? 'Done' : 'Change a die by hand'}</button></div>
   </div><div>
    ${tray(C)}
    <section class="card fuel"><h3>Turbo Tokens</h3><div class="row"><div class="stepper"><button data-tok="-1" aria-label="One token less" ${have ? '' : 'disabled'}>−</button><b class="big">${have}</b><button data-tok="1" aria-label="One token more">+</button></div><button class="small" id="friend" ${have < 2 * price(ch) ? 'disabled' : ''} title="For someone in the same scene">Give a friend +1 (${2 * price(ch)} tokens)</button></div><p class="note">A failed check earns one.${hurt === 2 ? ' <b>You are badly hurt: everything costs double.</b>' : ''}</p></section>
    <section class="card hurtcard"><h3>Injury</h3><ol class="hurts">${LEVELS.map((l, i) => `<li class="${hurt > i ? 'full' : ''} ${hurt === i + 1 ? 'now' : ''}">${esc(l)}</li>`).join('')}</ol>${hurt ? `<p>${esc(R.conditions.find(c => c[0] === LEVELS[hurt - 1])?.[1] || '')}</p>` : '<p class="muted">Not a scratch.</p>'}<div class="row"><button class="small danger" data-hurt="1" ${hurt > 3 ? 'disabled' : ''}>One level worse</button><button class="small" data-hurt="-1" ${hurt ? '' : 'disabled'}>One level better</button></div>${other.map(c => `<button class="pill on" data-uncond="${esc(c)}" title="Tap to take it off">${esc(c)} ✕</button>`).join(' ')}</section>
    <section class="card"><h3>Abilities</h3>${moves.length ? `<ul class="list moves">${moves.map(m => `<li><div class="main"><b>${esc(m.name)}</b>${m.group ? ' <span class="tag">group</span>' : ''}${m.text ? `<div class="note">${esc(m.text)}</div>` : ''}</div>${m.once ? `<button class="small ${m.used ? '' : 'primary'}" data-used="${esc(m.id)}" aria-pressed="${!!m.used}">${m.used ? 'Used' : 'Use it'}</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">None yet. You start with three.</p>'}
      <div class="row"><button class="small" id="shop">Session over: spend tokens</button>${moves.some(m => m.used) ? '<button class="small" id="fresh">New session</button>' : ''}<a class="btn small" href="#/build/${esc(ch.id)}/moves">Edit</a></div>
      <p class="note">${best > 4 ? `Your biggest die is a d${best}, so group suites up to d${best} open as soon as everyone else in the crew has a die that big.` : 'Group suites open once everyone in the crew has a d6.'}</p></section>
  </div></div>`;
}

export function wireAction(root, C) {
  const label = a => `${a.name} check`, find = id => C.D.abilities.find(a => a.id === id), R = C.R;
  const throwIt = async (a, expr, t) => {
    C.tray = t;
    try { await roll(label(a), expr, { d20: false, boom: R.check.boom, grow: n => C.set(ch => { ch.abil[a.id] = n; }, { draw: false }),
      step: (e, total, next) => { const m = /^1d(\d+)([+-]\d+)?$/.exec(e); const sides = +m[1], face = total - (+m[2] || 0); t.chain.push({ sides, face, up: !!next }); Object.assign(t, { sides, face, total }); } }); }
    catch (e) { if (!t.chain.length) C.tray = null; throw e; } finally { C.draw(); }
  };
  $$('[data-act]', root).forEach(b => act(b, () => { const a = find(b.dataset.act); return throwIt(a, `1d${a.score}`, { id: a.id, name: a.name, tough: a.id === 'TOU', chain: [], total: 0 }); }));
  $$('[data-half]', root).forEach(b => b.onclick = () => { const a = find(b.dataset.half), n = a.score / 2; C.tray = { id: a.id, name: `${a.name}, prepared`, tough: false, half: true, chain: [{ sides: a.score, face: n }], sides: a.score, face: n, total: n }; C.draw(); });
  const wireTray = () => {
    $$('[data-raise]', root).forEach(b => act(b, async () => {
      const t = C.tray, n = +b.dataset.raise, a = find(t.id), pay = n * price(C.ch); if (tokens(C.ch) < pay) return;
      t.face += n; t.total += n; t.chain.at(-1).face = t.face; const next = further(`1d${t.sides}+${t.total - t.face}`, t.total, R.check.boom);
      C.set(ch => { addTokens(ch, -pay); if (next?.grow) ch.abil[a.id] = next.grow; }); if (!next) return;
      t.chain.at(-1).up = true; toast(`<b>${esc(a.name)}</b> ${esc(next.say)}`); await throwIt(a, next.expr, t);
    }));
    $$('[data-fail]', root).forEach(b => b.onclick = () => { const t = C.tray, v = verdict(t, C.dc, injury(C.ch)); t.done = true; let now = 0; C.set(ch => { addTokens(ch, 1); if (v?.hurt) now = setInjury(ch, injury(ch) + 1); }); if (now) toast(`${esc(LEVELS[now - 1])}.${now === 3 ? ' Ten tokens, just like that.' : ''}`); });
  };
  wireTray();
  // The number is worked in while it is typed. Drawing the page when the box is left would swallow the tap on a die.
  const dc = $('#dc', root); dc.oninput = () => { C.dc = Math.max(0, parseInt(dc.value, 10) || 0); $('.traybody', root).innerHTML = trayBody(C); wireTray(); };
  $$('[data-tok]', root).forEach(b => b.onclick = () => C.set(ch => addTokens(ch, +b.dataset.tok)));
  const fr = $('#friend', root); if (fr) fr.onclick = () => { C.set(ch => addTokens(ch, -2 * price(ch))); toast('Tell your friend: +1 on their die.'); };
  $$('[data-hurt]', root).forEach(b => b.onclick = () => { let now; C.set(ch => { now = setInjury(ch, injury(ch) + +b.dataset.hurt); }); if (now === 3 && b.dataset.hurt === '1') toast('Adrenalized. Ten tokens, just like that.'); });
  $$('[data-uncond]', root).forEach(b => b.onclick = () => C.set(ch => { ch.conditions = ch.conditions.filter(c => c !== b.dataset.uncond); }));
  $$('[data-used]', root).forEach(b => b.onclick = () => C.set(ch => setMoves(ch, movesOf(ch).map(m => m.id === b.dataset.used ? { ...m, used: !m.used } : m))));
  $$('[data-size]', root).forEach(s => s.onchange = () => C.set(ch => { ch.abil[s.dataset.size] = +s.value; }));
  const fix = $('#fixdice', root); if (fix) fix.onclick = () => { C.fixing = !C.fixing; C.draw(); };
  const fresh = $('#fresh', root); if (fresh) fresh.onclick = () => { C.set(ch => setMoves(ch, movesOf(ch).map(m => ({ ...m, used: false })))); toast('Once-a-session abilities are ready again.'); };
  act($('#shop', root), () => shop(C));
}

/* The end of a session: what is left buys abilities. */
function shop(C) {
  const d = dialog(`<form id="shopf"><h2>Spend your tokens</h2><p>You have <b>${tokens(C.ch)}</b>. Pick from the publisher’s free rules, or make one up with your GM.</p>
    <div class="choice">${[['own', 'An ability of your own'], ['group', 'One from a group suite, just for you'], ['all', 'One from a group suite, for the whole crew']].map(([k, n], i) => `<label class="check"><input type="radio" name="kind" value="${k}" ${i ? '' : 'checked'}> ${n}: ${COST[k]} tokens</label>`).join('')}</div>
    <p class="note" id="share" hidden>The crew can pay this together. Type in what comes from you. Everyone writes the ability on their own sheet, so the others put 0 or their part.</p>
    <label class="fld" id="payf" hidden><span>Tokens from you</span><input type="number" name="pay" min="0" max="18" value="18"></label>
    <label class="fld"><span>Name</span><input name="name" maxlength="60" required autocomplete="off"></label><label class="fld"><span>What it does</span><input name="text" maxlength="200" autocomplete="off"></label><label class="check"><input type="checkbox" name="once"> Once a session</label>
    <p class="err" role="alert"></p><div class="row end"><button type="button" data-x>Close</button><button class="primary">Buy it</button></div></form>`);
  const f = $('#shopf', d); $('[data-x]', d).onclick = () => d.close();
  f.onchange = () => { const all = f.kind.value === 'all'; $('#share', d).hidden = $('#payf', d).hidden = !all; };
  f.onsubmit = e => { e.preventDefault(); const k = f.kind.value, pay = k === 'all' ? Math.max(0, Math.min(18, +f.pay.value || 0)) : COST[k]; if (pay > tokens(C.ch)) { $('.err', d).textContent = `That takes ${many(pay, 'token')}, and you have ${tokens(C.ch)}.`; return; }
    C.set(ch => { addTokens(ch, -pay); setMoves(ch, [...movesOf(ch), { id: freshId(), name: f.elements.name.value.trim(), text: f.text.value.trim(), ...(f.once.checked ? { once: true } : {}), ...(k === 'own' ? {} : { group: true }) }]); }); toast('It is yours.'); d.close(); };
}

/* ---------- the builder's page for abilities ---------- */
export function movesBox(C) {
  const list = movesOf(C.ch), rows = [...list, ...Array.from({ length: Math.max(0, 3 - list.length) }, (_, i) => ({ id: 'new' + (list.length + i), name: '', text: '' }))];
  return `<div class="moverows">${rows.map((m, i) => `<div class="card moverow" data-move="${esc(m.id)}"><label class="fld"><span>${i < 3 ? `Ability ${i + 1}` : 'Bought later'}</span><input data-mk="name" data-key="mn${esc(m.id)}" value="${esc(m.name)}" maxlength="60" placeholder="Its name"></label><label class="fld"><span>What it does</span><input data-mk="text" data-key="mt${esc(m.id)}" value="${esc(m.text || '')}" maxlength="200" placeholder="In a few words"></label><div class="row"><label class="check"><input type="checkbox" data-mk="once" ${m.once ? 'checked' : ''}> Once a session</label><span class="spacer"></span>${m.name && i >= 3 ? `<button class="small ghost" data-moff="${esc(m.id)}">Remove</button>` : ''}</div></div>`).join('')}</div><button class="small" id="mvadd">Add another</button>`;
}
export function wireMoves(root, C) {
  if (!$('.moverows', root)) return;
  const read = () => $$('.moverow', root).map(r => { const old = movesOf(C.ch).find(m => m.id === r.dataset.move) || {}, g = k => $(`[data-mk="${k}"]`, r); if (/^new/.test(r.dataset.move) && g('name').value.trim()) r.dataset.move = freshId(); return { ...old, id: r.dataset.move, name: g('name').value, text: g('text').value, once: g('once').checked }; });
  const save = (more = [], opt = { draw: false }) => { const l = [...read(), ...more]; while (l.length && /^new/.test(l.at(-1).id) && !l.at(-1).name && !l.at(-1).text) l.pop(); C.set(ch => setMoves(ch, l), opt); };
  $$('.moverow input', root).forEach(i => i.oninput = () => save());
  $('#mvadd', root).onclick = () => { C.set(ch => setMoves(ch, [...read().map(m => /^new/.test(m.id) ? { ...m, id: freshId() } : m), { id: freshId(), name: '', text: '' }])); };
  $$('[data-moff]', root).forEach(b => act(b, async () => { const m = movesOf(C.ch).find(x => x.id === b.dataset.moff); if (await confirmBox(`Remove ${esc(m.name)}?`, 'Remove', true)) C.set(ch => setMoves(ch, movesOf(ch).filter(x => x.id !== m.id))); }));
}
