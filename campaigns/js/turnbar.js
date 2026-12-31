// Players' turn order at the tabletop: a slim bar above the map while a fight is on. It says whose
// turn it is and who is next, opens to the full order, and tells a player when their turn starts.
// It reads only the players' view of the fight (encounter_public, combatant_public).
import { sb, S, $, esc, q, fail, on, toast, notify } from './core.js';
import { orderList } from './party.js';
import { alertsOn, soundOn, chime } from './dock.js';

export async function turnBar(el) {
  let open = false, seen = null, seq = 0, tell = 0;
  const draw = async () => {
    if (!S.camp || !el.isConnected) return; // left the table meanwhile
    const n = ++seq;
    const e = (await q(sb.from('encounter_public').select('*').eq('campaign_id', S.camp.id).eq('status', 'active').order('updated_at', { ascending: false }).limit(1)))[0];
    const cs = e ? await q(sb.from('combatant_public').select('*').eq('encounter_id', e.encounter_id).order('ord')) : [];
    if (n !== seq || !el.isConnected) return; // a newer change is already being drawn
    clearTimeout(tell);
    const i = cs.findIndex(c => c.id === e?.current), now = cs[i], next = cs.length > 1 && i >= 0 ? cs[(i + 1) % cs.length] : null;
    el.hidden = !now;
    if (!now) { seen = ''; el.innerHTML = ''; return; }
    const mine = c => c?.member_user === S.user.id, name = c => mine(c) ? 'you' : esc(c.name);
    el.classList.toggle('mine', mine(now));
    el.innerHTML = `<button type="button" class="turnbar-b" aria-expanded="${open}"><span class="turnbar-r">⚔️ Round ${e.round}</span><b>${mine(now) ? 'Your turn!' : esc(now.name) + "'s turn"}</b>${next ? `<span class="note">Next: ${name(next)}</span>` : ''}<span class="turnbar-x" aria-hidden="true">${open ? '▴' : '▾'}</span></button><div class="turnbar-l" ${open ? '' : 'hidden'}>${orderList(cs, e.current)}</div>`;
    $('.turnbar-b', el).onclick = ev => { open = !open; const b = ev.currentTarget; b.setAttribute('aria-expanded', open); $('.turnbar-l', el).hidden = !open; $('.turnbar-x', b).textContent = open ? '▴' : '▾'; };
    // One notice per turn, once the order has settled (the DM revealing a foe changes it in two steps).
    const turn = [e.encounter_id, e.round, now.id].join();
    if (seen === null) seen = turn; // already under way when the table opened: the bar shows it
    else if (turn !== seen) tell = setTimeout(() => {
      seen = turn; if (!mine(now) || !el.isConnected) return;
      toast('⚔️ <b>Your turn!</b>', { ms: 6000 });
      if (soundOn()) chime();
      navigator.vibrate?.(60);
      if (alertsOn()) notify('Your turn!', `Round ${e.round} of ${e.name}`);
    }, 600);
  };
  let t; const again = () => { clearTimeout(t); t = setTimeout(() => draw().catch(fail), 200); };
  on('encounter_public', again); on('combatant_public', again); on('back', again);
  await draw();
}
