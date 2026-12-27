// The DM's clean-up: erasing channel messages for everyone, and clearing the recent rolls.
// Erased messages are really deleted. Cleared rolls are only left out of the lists: the server never
// lets anyone change or remove a roll, so the campaign remembers from when on rolls are shown
// (settings.rolls_cleared, a time given by the server).
import { sb, S, $, esc, q, fail, toast, dialog, closeDialog, erased } from './core.js';

const midnight = (back = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return d.toISOString(); };
const WHEN = { all: ['Everything', () => null], today: ['Everything before today', () => midnight()], week: ['Everything older than a week', () => midnight(7)] };

// Deletes in portions, oldest first, so that a long history does not run into the server's time limit.
async function eraseWhere(narrow) {
  const PART = 500; let n = 0;
  for (;;) {
    const [edge] = await q(narrow(sb.from('messages').select('created_at')).order('created_at').range(PART - 1, PART - 1));
    let del = narrow(sb.from('messages').delete({ count: 'exact' }));
    if (edge) del = del.lte('created_at', edge.created_at);
    const r = await del; if (r.error) throw r.error;
    n += r.count || 0;
    if (!edge || !r.count) return n;
  }
}
const said = n => n === 1 ? '1 message' : `${n.toLocaleString()} messages`;

export function eraseChat(ch) {
  const d = dialog(`<form id="erf"><h2>Erase chat messages</h2>
   <label class="fld"><span>Where</span><select name="where"><option value="here"># ${esc(ch.name)}</option><option value="all">Every channel, announcements and recaps too</option></select></label>
   <label class="fld"><span>What</span><select name="when">${Object.entries(WHEN).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
   <label class="check"><input type="checkbox" name="pins" checked> Keep pinned messages</label>
   <p id="ercount" aria-live="polite">&nbsp;</p>
   <p class="note">They are erased for everyone and can't be brought back. Private messages are not touched.</p>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary danger" disabled>Erase</button></div></form>`);
  const f = $('#erf', d), btn = $('button.danger', d), info = $('#ercount', d);
  const picked = () => {
    const here = f.where.value === 'here', before = WHEN[f.when.value][1](), pins = f.pins.checked;
    return x => { x = here ? x.eq('channel_id', ch.id) : x.eq('campaign_id', S.camp.id); if (before) x = x.lt('created_at', before); return pins ? x.eq('pinned', false) : x; };
  };
  let turn = 0;
  const count = async () => {
    const my = ++turn; btn.disabled = true;
    try {
      const r = await picked()(sb.from('messages').select('id', { count: 'exact', head: true })); if (r.error) throw r.error;
      if (my !== turn) return;
      info.innerHTML = r.count ? `This erases <b>${said(r.count)}</b>.` : 'There is nothing to erase here.'; btn.disabled = !r.count;
    } catch (x) { if (my === turn) fail(x); }
  };
  f.onchange = count; count();
  f.onsubmit = async e => {
    e.preventDefault(); const narrow = picked(); turn++;
    btn.disabled = true; btn.textContent = 'Erasing…';
    try { const n = await eraseWhere(narrow); closeDialog(); toast(`${said(n)} erased.`); }
    catch (x) { btn.textContent = 'Erase'; count(); fail(x); }
    finally { erased(); } // (also after a failure: a part may be gone already)
  };
}

export function clearRolls() {
  const d = dialog(`<form id="clf"><h2>Clear the recent rolls?</h2><p>The list of recent rolls starts empty again for everyone in the campaign, including rolls only some of you could see.</p>
   <label class="check"><input type="checkbox" name="chat"> Also erase the rolls from the chat channels. That can't be undone.</label>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary danger">Clear</button></div></form>`);
  $('#clf', d).onsubmit = async e => {
    e.preventDefault(); const btn = $('button.danger', d), cid = S.camp.id, chat = e.target.chat.checked; btn.disabled = true;
    try {
      // The first update brings the server's own time and the settings as they are now.
      const now = await q(sb.from('campaigns').update({ updated_at: new Date().toISOString() }).eq('id', cid).select('settings,updated_at').single());
      await q(sb.from('campaigns').update({ settings: { ...now.settings, rolls_cleared: now.updated_at } }).eq('id', cid).select('id').single());
      if (chat) await eraseWhere(x => x.eq('campaign_id', cid).not('roll_id', 'is', null));
      closeDialog(); toast('Recent rolls cleared.');
    } catch (x) { btn.disabled = false; fail(x); }
    finally { erased(); }
  };
}
