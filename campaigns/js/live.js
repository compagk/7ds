// Start Session mode: adventure, encounters, party, dice and chat on one screen. End Session saves and publishes a recap.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, on, route, CONDITIONS } from './core.js';
import { scenePanel } from './adventure.js';
import { loadSheets, adjust, rewardDialog } from './party.js';
import { hpMax, hp, ac } from './rules.js';
import { rollerPanel, wireRoller, rollCard } from './dice.js';
import { chatPage } from './chat.js';
import { sessionDialog } from './records.js';
import { setChrome } from './main.js';

export async function livePage(m, sessionId) {
  const sessions = await q(sb.from('campaign_sessions').select('*').eq('campaign_id', S.camp.id).order('starts_at', { ascending: true, nullsFirst: false }));
  let s = sessions.find(x => x.id === sessionId) || sessions.find(x => x.status === 'live');
  if (!s) {
    setChrome({ nav: true, campName: S.camp.name }); m.classList.remove('full');
    const next = sessions.filter(x => x.status === 'scheduled');
    m.innerHTML = `<div class="pagehead"><div><h1>⚓ Start a session</h1><p>Session mode puts the Adventure Guide, encounters, the party, dice and chat on one screen, and saves your place for next time.</p></div></div>
      <section class="card">${next.length ? `<h2>Which session is this?</h2><ul class="list">${next.map(x => `<li><div class="main"><div class="t">${x.number ? 'Session ' + x.number + ': ' : ''}${esc(x.title || 'Untitled')}</div><div class="note">${x.starts_at ? new Date(x.starts_at).toLocaleString() : 'No date'}</div></div><button class="primary small" data-go="${x.id}">Start</button></li>`).join('')}</ul>` : '<p class="muted">No session is scheduled.</p>'}
      <button id="quick" style="margin-top:10px">Start an unscheduled session now</button></section>`;
    const start = async id => {
      const row = await q(sb.from('campaign_sessions').update({ status: 'live', started_at: new Date().toISOString() }).eq('id', id).select().single());
      const ann = S.channels.find(c => c.key === 'announcements');
      if (ann) await q(sb.from('messages').insert({ campaign_id: S.camp.id, channel_id: ann.id, body: `⚓ ${row.number ? 'Session ' + row.number : 'The session'}${row.title ? ': ' + row.title : ''} has started. Grab your dice!` }));
      location.hash = route('live', id);
    };
    $$('[data-go]', m).forEach(b => act(b, () => start(b.dataset.go)));
    act($('#quick', m), async () => { const n = Math.max(0, ...sessions.map(x => +x.number || 0)) + 1; const row = await q(sb.from('campaign_sessions').insert({ campaign_id: S.camp.id, number: n, title: '', starts_at: new Date().toISOString(), status: 'scheduled' }).select().single()); await start(row.id); });
    return;
  }
  if (s.status !== 'live') { s = await q(sb.from('campaign_sessions').update({ status: 'live', started_at: s.started_at || new Date().toISOString() }).eq('id', s.id).select().single()); }
  setChrome({ nav: false, campName: S.camp.name + ' · live', full: true });
  m.classList.add('full');
  m.innerHTML = `<div class="live">
    <section aria-label="Adventure"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">⚓ ${s.number ? 'Session ' + s.number : 'Live session'}${s.title ? ': ' + esc(s.title) : ''}</h2><span class="spacer"></span><a class="btn small" href="${route('home')}">Leave session mode</a><button class="small primary" id="endsess">End session</button></div>
     ${s.objectives ? `<div class="tip prose"><b>Objectives:</b> ${esc(s.objectives)}</div>` : ''}<div id="scene"><div class="loading"></div></div></section>
    <section aria-label="Combat and party"><div id="enc"></div><h2>Party</h2><div id="mini"></div></section>
    <section class="chatcol" aria-label="Chat and dice"><details class="x" style="margin:8px"><summary>🎲 Dice</summary><div>${rollerPanel({ compact: true })}<div id="lastroll"></div></div></details><div id="chat" style="flex:1;min-height:0"></div></section></div>`;
  await Promise.all([scenePanel($('#scene', m)), drawEnc($('#enc', m)), drawMini($('#mini', m)), chatPage($('#chat', m), S.channels.find(c => c.key === 'general')?.id, { compact: true })]);
  wireRoller($('.chatcol', m), { asName: () => '', onRolled: r => { $('#lastroll', m).innerHTML = rollCard(r); } });
  let t1, t2;
  on('encounters', () => { clearTimeout(t1); t1 = setTimeout(() => drawEnc($('#enc', m)), 300); });
  on('combatants', () => { clearTimeout(t1); t1 = setTimeout(() => drawEnc($('#enc', m)), 300); });
  on('characters', () => { clearTimeout(t2); t2 = setTimeout(() => { if (!document.activeElement?.closest('#mini')) drawMini($('#mini', m)); }, 400); });
  act($('#endsess', m), () => endSession(s));
}

export async function drawEnc(el) {
  const encs = await q(sb.from('encounters').select('*').eq('campaign_id', S.camp.id).in('status', ['active', 'prepared']).order('created_at', { ascending: false }));
  const active = encs.find(e => e.status === 'active');
  if (!active) { el.innerHTML = `<h2>Encounters</h2>${encs.length ? `<ul class="list">${encs.slice(0, 5).map(e => `<li><span class="main">${esc(e.name)}</span><a class="btn small" href="${route('encounters', e.id)}" target="_blank" rel="noopener">Open</a></li>`).join('')}</ul>` : '<p class="muted">No encounter running. Launch one from a scene.</p>'}`; return; }
  const cs = await q(sb.from('combatants').select('*').eq('encounter_id', active.id).eq('hidden', false));
  cs.sort((a, b) => (b.initiative ?? -99) - (a.initiative ?? -99) || b.init_bonus - a.init_bonus || a.sort - b.sort || a.created_at.localeCompare(b.created_at));
  el.innerHTML = `<h2>⚔️ ${esc(active.name)} <small>Round ${active.round}</small></h2><ol class="init">${cs.map((c, i) => `<li class="${i === active.turn ? 'cur' : ''} ${c.defeated || (c.hp != null && c.hp <= 0) ? 'down' : ''}"><span class="ini">${c.initiative ?? '–'}</span><div><div class="nm">${esc(c.name)}</div><div class="sub">AC ${c.ac ?? '–'} · ${c.hp ?? '–'}/${c.hp_max ?? '–'} HP ${(c.conditions || []).map(x => `<span class="cond">${esc(x)}</span>`).join('')}</div></div><span></span></li>`).join('')}</ol>
   <div class="row" style="margin-top:8px"><button class="primary small" id="lnext">Next turn ▶</button><a class="btn small" href="${route('encounters', active.id)}" target="_blank" rel="noopener">Full tracker</a></div>`;
  act($('#lnext', el), async () => { let t = active.turn + 1, r = active.round; if (t >= cs.length) { t = 0; r++; } await q(sb.from('encounters').update({ turn: t, round: r }).eq('id', active.id)); drawEnc(el); });
}

export async function drawMini(el) {
  const players = S.party.filter(p => p.role === 'player' && p.status === 'active');
  const sheets = await loadSheets(players);
  el.innerHTML = players.map(p => { const d = sheets.get(p.user_id); if (!d) return `<div class="note">${esc(p.display_name)}: no character</div>`; const max = hpMax(d), cur = hp(d);
    return `<div class="card" style="padding:10px;margin-bottom:8px" data-u="${p.user_id}"><div class="row"><b>${esc(d.name)}</b><span class="note">AC ${ac(d)}</span><span class="spacer"></span><b>${cur}/${max}</b>${d.temp ? `<span class="note">+${d.temp}</span>` : ''}</div>
     <div class="hpbar"><i style="width:${Math.max(0, Math.min(100, cur / max * 100))}%"></i></div><div>${(d.conditions || []).map(c => `<span class="cond">${esc(c)}</span>`).join('')}</div>
     <div class="row"><input type="number" min="0" placeholder="HP" style="width:70px;min-height:34px;padding:4px" aria-label="Amount"><button class="small danger" data-d>Hit</button><button class="small" data-h>Heal</button>
     <select style="width:auto;min-height:34px;padding:2px" aria-label="Condition"><option value="">+ Condition</option>${CONDITIONS.map(c => `<option>${c}</option>`).join('')}</select></div></div>`; }).join('') + `<button class="small" id="lreward">🎁 Award rewards</button>`;
  $$('[data-u]', el).forEach(card => {
    const u = card.dataset.u, d = sheets.get(u); if (!d) return;
    const amt = () => Math.max(0, Math.floor(+$('input', card).value || 0));
    act($('[data-d]', card), async () => { const n = amt(); if (!n) return; const t = +d.temp || 0, ft = Math.min(t, n); await adjust(u, { temp: t - ft, hp: Math.max(0, hp(d) - (n - ft)) }, `took ${n} damage`); drawMini(el); });
    act($('[data-h]', card), async () => { const n = amt(); if (!n) return; await adjust(u, { hp: Math.min(hpMax(d), Math.max(0, hp(d)) + n) }, `healed ${n}`); drawMini(el); });
    $('select', card).onchange = async e => { if (!e.target.value) return; try { await adjust(u, { conditions: [...new Set([...(d.conditions || []), e.target.value])] }, 'is ' + e.target.value); drawMini(el); } catch (x) { fail(x); } };
  });
  act($('#lreward', el), () => rewardDialog(players.filter(p => sheets.get(p.user_id))));
}

async function endSession(s) {
  // Draft a recap from what was recorded in the Adventure Guide during this session.
  const since = s.started_at || new Date(Date.now() - 6 * 3600e3).toISOString();
  const [prog, nodes, encs] = await Promise.all([
    q(sb.from('scene_progress').select('*').eq('campaign_id', S.camp.id).gte('updated_at', since)),
    q(sb.from('adventure_nodes').select('id,title').eq('campaign_id', S.camp.id)),
    q(sb.from('encounters').select('name,outcome,status').eq('campaign_id', S.camp.id).gte('created_at', since))
  ]);
  const title = id => nodes.find(n => n.id === id)?.title || 'A scene';
  const lines = [];
  for (const p of prog) { if (p.status === 'completed' || p.outcome || (p.decisions || []).length) lines.push(`• ${title(p.node_id)}${p.outcome ? ': ' + p.outcome : ''}${(p.decisions || []).filter(d => d.at >= since).map(d => '\n   – ' + d.text).join('')}`); }
  for (const e of encs) if (e.status === 'ended') lines.push(`• Fought: ${e.name}${e.outcome ? ' (' + e.outcome + ')' : ''}`);
  const d = dialog(`<form id="esf"><h2>End the session</h2><p>Your place in the adventure is already saved. Write a recap for the players; it goes to the Session recaps channel and the calendar when you publish it.</p>
    <label class="fld"><span>Recap</span><textarea name="recap" rows="10">${esc(s.recap || lines.join('\n'))}</textarea></label>
    <label class="check"><input type="checkbox" name="pub" checked> Publish the recap to players now</label>
    <label class="check"><input type="checkbox" name="next"> Schedule the next session</label>
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Keep playing</button><button class="primary">End session</button></div></form>`, { wide: true });
  $('#esf', d).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try {
      await q(sb.from('campaign_sessions').update({ status: 'ended', ended_at: new Date().toISOString(), recap: v.recap }).eq('id', s.id));
      if (v.pub && v.recap.trim()) await q(sb.rpc('publish_recap', { p_session: s.id }));
      closeDialog(); toast('Session saved. Fair winds!');
      if (v.next) { location.hash = route('sessions'); setTimeout(() => sessionDialog(null, [s], () => {}), 300); } else location.hash = route('home');
    } catch (x) { fail(x); }
  };
}
