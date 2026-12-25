// The DM's own nicknames for the people in the campaign, shown as a small subtitle beside character
// names in the chats. They are kept in the GM-only notes table (like the soundboard's mixes), so they
// follow the DM to any device and players can never read them. Each DM of a campaign has their own.
import { sb, S, $, $$, esc, q, isGM, toast, fail, dialog, closeDialog, on, tell } from './core.js';

let own = {}, ownFor = '';
const mark = () => S.camp.id + S.user.id;
const who = (cid = S.camp.id) => ({ campaign_id: cid, subject_type: 'member', subject_id: 'nicknames:' + S.user.id });
const parse = r => { try { return Object.fromEntries(Object.entries(JSON.parse(r.body).names).filter(([, n]) => typeof n === 'string' && n)); } catch { return {}; } };
const read = async (cid = S.camp.id) => (await q(sb.from('gm_notes').select('id,body').match(who(cid)).order('created_at').limit(1)))[0];
export const readNicks = cid => read(cid); // (asked for while the campaign itself is still on its way)

export const nick = id => isGM() && ownFor === mark() ? own[id] || '' : '';
// The name to lead with in chats: the DM sees character names, players see account names as before.
export const chatName = p => (isGM() && p.char_name) || p.display_name;
// What the DM sees small beside that name: the nickname, or the account name until there is one.
export const subName = (p, shown) => nick(p.user_id) || (p.display_name !== shown ? p.display_name || '' : '');

// Chats on screen redraw their names when the nicknames change.
const watchers = new Set();
export const onNicks = (el, fn) => { for (const w of watchers) if (!w.el.isConnected) watchers.delete(w); watchers.add({ el, fn }); };
const changed = () => { for (const w of [...watchers]) if (w.el.isConnected) w.fn(); else watchers.delete(w); };

export async function loadNicks(early) {
  if (!isGM()) { own = {}; ownFor = ''; return; }
  const key = mark(), before = ownFor === key ? JSON.stringify(own) : '';
  const names = parse(await (early || read()));
  if (!S.camp || mark() !== key) return; // (left the campaign meanwhile)
  own = names; ownFor = key;
  if (JSON.stringify(own) !== before) changed();
}
// Another window of this DM saved nicknames.
export const hookNicks = () => on('win:nicks', () => loadNicks().catch(() => {}));

// Give, change or clear nicknames. focus = the person whose box is ready to type in.
export async function nickDialog(focus) {
  await loadNicks(); // (names given on another device)
  const people = S.party.filter(p => p.user_id !== S.user.id && p.status === 'active');
  const d = dialog(`<form id="nkf"><h2>Nicknames</h2>${people.length ? `<p class="note">Shown beside the character's name in your chats. Only you see them; players don't.</p>
   ${people.map(p => `<label class="fld"><span>${esc(p.char_name || p.display_name)}${p.char_name ? ` <small class="note">(${esc(p.display_name)})</small>` : ''}</span><input name="${p.user_id}" maxlength="40" autocomplete="off" value="${esc(own[p.user_id] || '')}" placeholder="No nickname" ${p.user_id === focus ? 'autofocus' : ''}></label>`).join('')}` : '<p>Nobody else is in the campaign yet.</p>'}
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">${people.length ? 'Cancel' : 'Close'}</button>${people.length ? '<button class="primary">Save</button>' : ''}</div></form>`);
  const box = $('input[autofocus]', d); box?.focus(); box?.select();
  $('#nkf', d).onsubmit = async e => {
    e.preventDefault(); const btn = $('button.primary', d); btn.disabled = true;
    const edits = $$('input', d).filter(i => i.value.trim() !== i.defaultValue).map(i => [i.name, i.value.trim()]);
    try {
      if (edits.length) {
        // Read again first, so only the names changed here are touched.
        const r = await read(), names = parse(r);
        for (const [id, n] of edits) if (n) names[id] = n; else delete names[id];
        const body = JSON.stringify({ names });
        if (r) await q(sb.from('gm_notes').update({ body }).eq('id', r.id)); else await q(sb.from('gm_notes').insert({ ...who(), title: 'Nicknames', body }));
        await loadNicks(); tell('nicks');
      }
      closeDialog(); if (edits.length) toast('Nicknames saved.');
    } catch (x) { btn.disabled = false; fail(x); }
  };
}
