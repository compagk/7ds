// Deleting a campaign (its owner only; the database refuses everyone else) and the backup offered before it.
import { sb, S, $, esc, q, toast, fail, dialog, closeDialog, act } from './core.js';

export const ownsCampaign = c => !!S.user && c.owner === S.user.id;

export async function backupCampaign(c) {
  const [data, homebrew] = await Promise.all([q(sb.rpc('export_campaign', { p_campaign: c.id })), q(sb.from('homebrew').select('*').eq('campaign_id', c.id))]); data.homebrew = homebrew;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = c.name.replace(/[^\w]+/g, '-') + '-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
}

// Asks for the campaign's name before it deletes anything. done() runs once the campaign is gone.
export function deleteCampaign(c, done) {
  const d = dialog(`<form id="df"><h2>Delete ${esc(c.name)}?</h2><p>This removes the campaign for everyone in it: its chat, notes, homebrew, boards, encounters, journal and adventure progress. <b>It can’t be undone.</b></p>
   <p>Players keep their characters, which stay in their own accounts.</p>
   <p><button type="button" id="dbk">Download a backup first</button></p>
   <label class="fld"><span>Type <b>${esc(c.name)}</b> to confirm</span><input name="n" autocomplete="off"></label>
   <div class="row end"><button type="button" id="dno">Cancel</button><button class="primary danger" id="dyes" disabled>Delete forever</button></div></form>`);
  // (spaces are compared loosely: a name can hold two in a row, which look like one)
  const tidy = s => s.trim().replace(/\s+/g, ' '), f = $('#df', d), yes = $('#dyes', d), same = () => tidy(f.n.value) === tidy(c.name);
  f.n.oninput = () => { yes.disabled = !same(); };
  $('#dno', d).onclick = closeDialog; act($('#dbk', d), () => backupCampaign(c));
  f.onsubmit = async e => {
    e.preventDefault(); if (!same() || yes.dataset.busy) return; yes.dataset.busy = 1; yes.disabled = true;
    try {
      const gone = await q(sb.from('campaigns').delete().eq('id', c.id).eq('owner', S.user.id).select('id'));
      if (!gone.length) throw new Error('Only the owner of a campaign can delete it.');
      closeDialog(); S.camps = S.camps.filter(x => x.id !== c.id); toast(`<b>${esc(c.name)}</b> is deleted.`); await done?.();
    } catch (x) { delete yes.dataset.busy; yes.disabled = !same(); fail(x); }
  };
}
