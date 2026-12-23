// Bug reports: the "Report a bug" form, opened from any page, and the page that lists reports.
// A person sees their own reports and the answers; a platform administrator sees everyone's.
import { sb, S, $, $$, esc, q, toast, dialog, closeDialog, confirmBox, act, ago } from './core.js';

// The site's own latest error messages go along with a report, without the private parts of links.
const errors = [];
const tidy = t => String(t || '').replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, '$1');
const note = t => { errors.push(new Date().toISOString().slice(11, 19) + ' ' + tidy(t).slice(0, 280)); if (errors.length > 8) errors.shift(); };
addEventListener('error', e => { if (e.message) note(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`); });
addEventListener('unhandledrejection', e => note(e.reason?.message || e.reason));
const warn = console.warn; // caught errors are shown to the person and logged with console.warn
console.warn = (...a) => { const e = a.find(x => x instanceof Error); if (e) note(e.message); warn.apply(console, a); };

// The page's address, without an invitation's code or anything that signs a person in.
const address = () => { const h = location.hash; return !h.startsWith('#/') ? '#/' : h.startsWith('#/join') ? '#/join' : h.split('?')[0].slice(0, 300); };
const pageName = () => $('#campname').textContent.split('›').slice(1).join('›').trim();
const device = () => `${navigator.userAgent.slice(0, 340)} · ${innerWidth}×${innerHeight}`;

export function reportDialog(after) {
  const here = { campaign_id: S.camp?.id || null, page: address(), device: device(), errors: errors.join('\n').slice(0, 3000) };
  const d = dialog(`<form id="bugf"><h2>Report a bug</h2>
   <label class="fld"><span>What went wrong?</span><textarea name="body" maxlength="4000" rows="6" autofocus placeholder="What you did, what happened, and what you expected instead"></textarea></label>
   <label class="fld"><span>Where on the site?</span><input name="place" maxlength="200" value="${esc(pageName())}" placeholder="For example: character sheet, tabletop"></label>
   <p class="note">Your name, this page's address, your browser and screen size, and any recent error messages from the site are sent with it.</p>
   <p class="err" id="bugerr" role="alert"></p>
   <div class="row end"><a class="btn ghost" href="#/bugs" onclick="this.closest('dialog').close()">Your reports</a><span class="spacer"></span><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary" type="submit">Send report</button></div></form>`);
  $('#bugf', d).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, body = f.body.value.trim(), b = f.querySelector('[type=submit]');
    if (body.length < 5) { $('#bugerr').textContent = 'Describe what went wrong.'; return; }
    b.disabled = true;
    try { await q(sb.from('bug_reports').insert({ ...here, body, place: f.place.value.trim() })); closeDialog(); toast('Report sent. Thank you!'); after?.(); }
    catch (x) { $('#bugerr').textContent = x.message; b.disabled = false; }
  };
}

const STATUS = { new: ['New', 'blue'], working: ['Being worked on', 'warn'], fixed: ['Fixed', 'ok'], closed: ['Closed', ''] };
const open = r => r.status === 'new' || r.status === 'working';
export const waiting = async () => (await sb.from('bug_reports').select('id', { count: 'exact', head: true }).in('status', ['new', 'working'])).count || 0;

export async function page(m) {
  const admin = !!(await q(sb.rpc('is_admin')));
  const rows = await q(sb.from('bug_reports').select('*').order('id', { ascending: false }).limit(300));
  const names = admin && rows.length ? Object.fromEntries((await q(sb.from('profiles').select('id,display_name').in('id', [...new Set(rows.map(r => r.reporter))]))).map(p => [p.id, p.display_name])) : {};
  const card = r => `<section class="card bug" data-bug="${r.id}"><div class="row" style="align-items:center"><b>#${r.id}</b><span class="tag ${STATUS[r.status][1]}">${STATUS[r.status][0]}</span>
     <span class="note">${admin ? esc(names[r.reporter] || 'Someone') + ' · ' : ''}${r.place ? esc(r.place) + ' · ' : ''}${esc(ago(r.created_at))}</span><span class="spacer"></span>
     ${admin || r.status === 'new' ? '<button class="ghost" data-del>Delete</button>' : ''}</div>
    <p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(r.body)}</p>
    ${r.reply && !admin ? `<p style="white-space:pre-wrap;overflow-wrap:anywhere"><b>Reply:</b> ${esc(r.reply)}</p>` : ''}
    ${admin ? `<details><summary>Technical details</summary><p class="note" style="white-space:pre-wrap;overflow-wrap:anywhere">Page: ${esc(r.page)}\nBrowser: ${esc(r.device)}${r.errors ? '\n' + esc(r.errors) : ''}</p></details>
     <form class="row" style="align-items:end"><label class="fld" style="flex:1 1 240px;margin:0"><span>Reply to the reporter</span><input name="reply" maxlength="2000" value="${esc(r.reply)}"></label>
     <label class="fld" style="margin:0"><span>Status</span><select name="status">${Object.entries(STATUS).map(([k, [t]]) => `<option value="${k}" ${k === r.status ? 'selected' : ''}>${t}</option>`).join('')}</select></label><button>Save</button></form>` : ''}</section>`;
  const now = rows.filter(open), done = rows.filter(r => !open(r));
  m.innerHTML = `<div class="pagehead"><div><h1>Bug reports</h1><p>${admin ? 'Everything players have reported. Only you see this list; each player sees their own reports and your replies.' : 'Problems you have reported, and what came of them.'}</p></div><button class="primary" id="newbug">🐞 Report a bug</button></div>
   ${now.map(card).join('') || `<div class="empty"><p>${done.length ? 'No open reports.' : 'No reports yet.'}</p></div>`}
   ${done.length ? `<h2 style="margin-top:20px">Finished</h2>${done.map(card).join('')}` : ''}`;
  act($('#newbug', m), () => reportDialog(() => page(m)));
  for (const el of $$('[data-bug]', m)) {
    const id = +el.dataset.bug, f = $('form', el);
    act($('[data-del]', el), async () => { if (await confirmBox(`Delete report #${id}?`, 'Delete', true)) { await q(sb.from('bug_reports').delete().eq('id', id)); page(m); } });
    if (f) act($('button', f), async () => { await q(sb.from('bug_reports').update({ status: f.status.value, reply: f.reply.value.trim() }).eq('id', id)); toast(`Report #${id} saved.`); page(m); });
  }
}
