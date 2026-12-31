// The session, run from the tabletop: starting one tells the players, ending one saves and publishes a recap.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, on, route, CONDITIONS } from './core.js';
import { loadSheets, adjust, rewardDialog } from './party.js';
import { hpMax, hp, ac } from './rules.js';
import { dot } from './online.js';
import { sessionDialog } from './records.js';

const titled = s => `${s.number ? 'Session ' + s.number : 'Session'}${s.title ? ': ' + s.title : ''}`;

// The old Session page. Its links (a session's "Start this session" too) lead to the table.
export async function livePage(m, id) {
  const here = location.hash;
  if (id) {
    const s = await q(sb.from('campaign_sessions').select('*').eq('id', id).maybeSingle());
    if (s?.status === 'scheduled') await startSession(s);
    if (location.hash !== here) return; // gone elsewhere meanwhile
  }
  location.replace(route('table'));
}

async function startSession(s) {
  const row = await q(sb.from('campaign_sessions').update({ status: 'live', started_at: s.started_at || new Date().toISOString() }).eq('id', s.id).select().single());
  const ann = S.channels.find(c => c.key === 'announcements');
  if (ann) await q(sb.from('messages').insert({ campaign_id: S.camp.id, channel_id: ann.id, body: `⚓ ${row.number ? 'Session ' + row.number : 'The session'}${row.title ? ': ' + row.title : ''} has started. Grab your dice!` }));
  toast('The session has started. Players have been told.');
  return row;
}

// The session button in the table's bar: "Start session", or the running session, which ends it.
// changed(session) is called with the running session (or null) whenever that changes.
export async function sessionButton(b, changed) {
  if (!b) return; // left the table meanwhile
  let live = null, seq = 0;
  const draw = async () => {
    const n = ++seq, rows = await q(sb.from('campaign_sessions').select('*').eq('campaign_id', S.camp.id).eq('status', 'live').order('started_at', { ascending: false, nullsFirst: false }).limit(1));
    if (n !== seq || !b.isConnected) return;
    live = rows[0] || null; b.hidden = false; b.classList.toggle('primary', !live);
    b.textContent = live ? `⚓ End ${live.number ? 'session ' + live.number : 'the session'}` : '⚓ Start session';
    b.title = live ? `${titled(live)} is running. End it and write the recap.` : 'Tell the players and start keeping track for the recap';
    changed(live);
  };
  act(b, async () => { if (live) await endSession(live, draw); else await startDialog(draw); });
  for (const n of ['campaign_sessions', 'back']) on(n, () => draw().catch(fail));
  await draw();
}

async function startDialog(done) {
  const all = await q(sb.from('campaign_sessions').select('*').eq('campaign_id', S.camp.id).order('starts_at', { ascending: true, nullsFirst: false }));
  const next = all.filter(x => x.status === 'scheduled');
  const d = dialog(`<h2>⚓ Start a session</h2><p class="note">Players get a message in Announcements. Scenes, decisions and fights are gathered for the recap until you end the session.</p>
    ${next.length ? `<ul class="list">${next.map(x => `<li><div class="main"><div class="t">${esc(titled(x))}</div><div class="note">${x.starts_at ? esc(new Date(x.starts_at).toLocaleString()) : 'No date'}</div></div><button class="primary small" data-go="${x.id}">Start</button></li>`).join('')}</ul>` : '<p class="muted">No session is scheduled.</p>'}
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button id="quick" class="${next.length ? '' : 'primary'}">Start an unscheduled session now</button></div>`);
  $$('[data-go]', d).forEach(b => act(b, async () => { await startSession(next.find(x => x.id === b.dataset.go)); closeDialog(); await done(); }));
  act($('#quick', d), async () => {
    const n = Math.max(0, ...all.map(x => +x.number || 0)) + 1;
    await startSession(await q(sb.from('campaign_sessions').insert({ campaign_id: S.camp.id, number: n, title: '', starts_at: new Date().toISOString(), status: 'scheduled' }).select().single()));
    closeDialog(); await done();
  });
}

// The party beside the map: hit points, conditions and rewards.
export async function drawMini(el) {
  const players = S.party.filter(p => p.role === 'player' && p.status === 'active');
  const sheets = await loadSheets(players);
  el.innerHTML = players.map(p => { const d = sheets.get(p.user_id); if (!d) return `<div class="note">${dot(p.user_id)}${esc(p.display_name)}: no character</div>`; const max = hpMax(d), cur = hp(d);
    return `<div class="card" style="padding:10px;margin-bottom:8px" data-u="${p.user_id}"><div class="row">${dot(p.user_id)}<b>${esc(d.name)}</b><span class="note">${ac(d) == null ? '' : `AC ${ac(d)}`}</span><span class="spacer"></span><b>${cur}/${max}</b>${d.temp ? `<span class="note">+${d.temp}</span>` : ''}</div>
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

// For the guided run's own End session: true if a session was running, and its recap is now open.
export async function endRunning() {
  const [s] = await q(sb.from('campaign_sessions').select('*').eq('campaign_id', S.camp.id).eq('status', 'live').order('started_at', { ascending: false, nullsFirst: false }).limit(1));
  if (s) await endSession(s); return !!s;
}

async function endSession(s, done) {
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
  const d = dialog(`<form id="esf"><h2>End the session</h2><p>The page you are on in the guided run is kept for next time. Write a recap for the players; it goes to the Session recaps channel and the calendar when you publish it.</p>
    <label class="fld"><span>Recap</span><textarea name="recap" rows="10">${esc(s.recap || lines.join('\n'))}</textarea></label>
    <label class="check"><input type="checkbox" name="pub" checked> Publish the recap to players now</label>
    <label class="check"><input type="checkbox" name="next"> Schedule the next session</label>
    <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Keep playing</button><button class="primary">End session</button></div></form>`, { wide: true });
  $('#esf', d).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try {
      await q(sb.from('campaign_sessions').update({ status: 'ended', ended_at: new Date().toISOString(), recap: v.recap }).eq('id', s.id));
      if (v.pub && v.recap.trim()) await q(sb.rpc('publish_recap', { p_session: s.id }));
      await (await import('./guided.js')).keepPlace().catch(fail);
      closeDialog(); toast('Session saved. Fair winds!'); done?.();
      if (v.next) setTimeout(() => sessionDialog(null, [s], () => {}), 300);
    } catch (x) { fail(x); }
  };
}
