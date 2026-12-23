// Inviting the players to a session: real calendar invitations through the DM's Google Calendar, or a post in Announcements.
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, closeDialog, route, when } from './core.js';

const sessionName = s => (s.number ? `Session ${s.number}` : 'Session') + (s.title ? ': ' + s.title : '');
const sessionUrl = s => location.origin + location.pathname + route('calendar', s.id);

// Google Calendar's "new event" page, filled in. With guests, saving it there makes Google email each of
// them a real invitation. Guests don't see each other's addresses.
export function googleUrl(s, guests = []) {
  const dt = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const end = new Date(s.starts_at).getTime() + (s.duration_min || 180) * 60e3;
  const p = new URLSearchParams({
    action: 'TEMPLATE', text: S.camp.name + ': ' + sessionName(s), dates: dt(s.starts_at) + '/' + dt(end),
    details: [(s.objectives || '').slice(0, 1000), 'Tell your DM if you can come: ' + sessionUrl(s)].filter(Boolean).join('\n\n'), location: s.place || ''
  });
  if (guests.length) { p.set('add', guests.join(',')); p.set('sprop', 'goo.showInvitees:false'); }
  return 'https://calendar.google.com/calendar/render?' + p;
}

export async function inviteDialog(s) {
  const found = await sb.rpc('campaign_emails', { p_campaign: S.camp.id });
  const mail = Object.fromEntries((found.data || []).map(x => [x.user_id, x.email]));
  const list = S.party.filter(p => p.role === 'player' && p.status === 'active');
  const ann = S.channels.find(c => c.key === 'announcements');
  const who = p => {
    const m = mail[p.user_id] || '';
    return `<label class="check"><input type="checkbox" name="to" value="${esc(m)}" ${m ? 'checked' : 'disabled'}> ${esc(p.char_name ? `${p.char_name} (${p.display_name})` : p.display_name)} <span class="note">${esc(m || 'no email')}</span></label>`;
  };
  const d = dialog(`<form id="invf" novalidate><h2>📨 Invite players</h2><p><b>${esc(sessionName(s))}</b> · ${esc(when(s.starts_at))}</p>
   <h3>Calendar invitations by email</h3>
   ${found.error ? '<p class="note">Player emails could not be loaded. You can still type them below.</p>' : ''}
   <div>${list.map(who).join('') || '<p class="note">No players have joined yet.</p>'}</div>
   <label class="fld"><span>Other emails (separate with commas)</span><input name="more" autocomplete="off" placeholder="friend@example.com"></label>
   <p class="note">Google Calendar opens with the session and guests filled in. Press <b>Save</b> there, then <b>Send</b>, and Google emails everyone an invitation from your Google account. If you move or cancel the session later, change that event in Google Calendar too.</p>
   <div class="row end"><button class="primary">📅 Open in Google Calendar</button></div>
   ${ann ? '<h3>Or post it on this site</h3><p class="note">Everyone in the campaign sees it in Announcements, with a link to reply and add it to their own calendar.</p><div class="row end"><button type="button" id="invpost">📣 Post to Announcements</button></div>' : ''}
   <div class="row end" style="margin-top:14px"><button type="button" onclick="this.closest('dialog').close()">Close</button></div></form>`);
  $('#invf', d).onsubmit = e => {
    e.preventDefault();
    const more = e.target.more.value.split(/[\s,;]+/).filter(Boolean);
    const bad = more.find(x => !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x));
    if (bad) return fail(new Error(`"${bad}" is not an email address.`));
    const to = [...new Set([...$$('[name=to]:checked', d).map(i => i.value), ...more].map(x => x.toLowerCase()))];
    if (!to.length) return fail(new Error('Pick at least one player, or type an email address.'));
    window.open(googleUrl(s, to), '_blank', 'noopener');
  };
  act($('#invpost', d), async () => {
    const at = new Date(s.starts_at).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
    await q(sb.from('messages').insert({ campaign_id: S.camp.id, channel_id: ann.id,
      body: `📅 You're invited! ${sessionName(s)}\n${at}${s.place ? '\n📍 ' + s.place : ''}\nCan you come? Reply and add it to your calendar: ${sessionUrl(s)}` }));
    closeDialog(); toast('Posted to Announcements.');
  });
}
