// Boot, sign-in, routing, dashboard, joining, profile.
import { sb, S, $, $$, esc, q, toast, fail, dialog, closeDialog, act, ago, when, artUrl, uploadArt, clearHandlers, connectRealtime, ART, avatar, dropKeptFiles } from './core.js';
import { watchRefs } from './refs.js';
import { alertsOn, setAlerts, pushOff, alertsHelp } from './dock.js';
import { moving, mend } from './fresh.js';
import { reportDialog, waiting } from './bugs.js';
import { watchAsk } from './askgm.js';
import { lookPicker, tileColors } from './lookpick.js';
import { deleteCampaign, ownsCampaign } from './delcamp.js';
import { gamePick, wireGamePick } from './gamepick.js';

const PENDING = '7ds-pending-invite';
const back = () => location.origin + location.pathname;
let booted = false;

// ---------------------------------------------------------------- auth
sb.auth.onAuthStateChange((ev, ses) => {
  setTimeout(async () => {
    const u = ses?.user || null;
    const changed = (u?.id || null) !== (S.user?.id || null);
    if (changed && S.user) import('./library.js').then(m => m.resetLibraryCache?.()).catch(() => {});
    S.user = u;
    if (!u) dropKeptFiles().catch(() => {}); // signed out: no private files stay on this device
    if (ev === 'PASSWORD_RECOVERY') { newPasswordDialog(); }
    if (changed || !booted) {
      booted = true;
      S.camps = []; S.camp = null; S.profile = null;
      const [, c, cid, page] = location.hash.split('/');
      if (u && c === 'c' && cid) import('./campaign.js').then(m => m.warm(decodeURIComponent(cid), page)).catch(() => {});
      if (u) await loadProfile();
      acctButton();
      router();
    }
  }, 0);
});

async function loadProfile() {
  try { S.profile = await q(sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle()); }
  catch (e) { S.profile = null; }
  if (!S.profile) S.profile = { id: S.user.id, display_name: S.user.email.split('@')[0] };
}

function acctButton() {
  const b = $('#acct');
  b.hidden = false; $('#bug').hidden = !S.user;
  b.textContent = S.user ? (S.profile?.display_name || 'Account') : 'Sign in';
  b.onclick = () => S.user ? (location.hash = '#/profile') : (location.hash = '#/');
}

function authPanel(mode = 'in', note = '') {
  const up = mode === 'up';
  return `<div class="panel" id="authpanel"><h2>${up ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Sign in'}</h2>
  ${note ? `<p>${note}</p>` : ''}
  <form id="authform" novalidate>
    ${up ? `<label class="fld"><span>Name other players will see</span><input name="name" autocomplete="nickname" maxlength="60" required></label>` : ''}
    <label class="fld"><span>Email</span><input name="email" type="email" autocomplete="email" required></label>
    ${mode !== 'forgot' ? `<label class="fld"><span>Password</span><input name="password" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="8" required></label>` : ''}
    <p class="err" id="autherr" role="alert"></p>
    <div class="row"><button class="primary" type="submit">${up ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}</button>
    ${mode === 'in' ? `<button type="button" class="ghost" data-mode="forgot">Forgot password?</button>` : ''}</div>
  </form>
  <p class="note" style="margin-top:14px">${up ? 'Already have an account? <a href="#" data-mode="in">Sign in</a>' : 'New to Plot &amp; Party? <a href="#" data-mode="up">Create an account</a>'}</p>
  <p class="note">Your account works on the character builder too. Characters you saved there come with you.</p></div>`;
}

function wireAuth(root, mode, after) {
  $$('[data-mode]', root).forEach(a => a.onclick = e => { e.preventDefault(); const p = $('#authpanel'); p.outerHTML = authPanel(a.dataset.mode); wireAuth(root, a.dataset.mode, after); });
  const f = $('#authform', root);
  f.onsubmit = async e => {
    e.preventDefault();
    const err = $('#autherr'); err.textContent = '';
    const v = Object.fromEntries(new FormData(f));
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      if (!v.email || !/^\S+@\S+\.\S+$/.test(v.email)) throw new Error('Enter your email address.');
      if (mode === 'forgot') {
        await q(sb.auth.resetPasswordForEmail(v.email, { redirectTo: back() }));
        err.textContent = ''; f.innerHTML = '<p>If that email has an account, a reset link is on its way. Open it on this device.</p>';
        return;
      }
      if ((v.password || '').length < 8) throw new Error('Use a password of at least 8 characters.');
      if (mode === 'up') {
        if (!v.name?.trim()) throw new Error('Choose a name other players will see.');
        const { data, error } = await sb.auth.signUp({ email: v.email, password: v.password, options: { data: { display_name: v.name.trim() }, emailRedirectTo: back() + location.hash } });
        if (error) throw error;
        if (!data.session) { f.innerHTML = `<p><b>Check your email.</b> Click the confirmation link we sent to ${esc(v.email)}, then come back here and sign in.</p>`; return; }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email: v.email, password: v.password });
        if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That email and password do not match an account.' : error.message);
      }
      after?.();
    } catch (x) { err.textContent = x.message; } finally { if (btn.isConnected) btn.disabled = false; }
  };
}

function newPasswordDialog() {
  const d = dialog(`<form id="npw"><h2>Choose a new password</h2><label class="fld"><span>New password</span><input name="p" type="password" autocomplete="new-password" minlength="8"></label><p class="err" id="npwerr"></p><div class="row end"><button type="button" value="no" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Save password</button></div></form>`);
  $('#npw', d).onsubmit = async e => {
    e.preventDefault();
    const p = e.target.p.value;
    if (p.length < 8) { $('#npwerr').textContent = 'Use at least 8 characters.'; return; }
    const { error } = await sb.auth.updateUser({ password: p });
    if (error) { $('#npwerr').textContent = error.message; return; }
    closeDialog(); toast('Password saved.');
  };
}

// ---------------------------------------------------------------- routing
// trail = [[label, address], …]: the way from the campaign to this page, each step a link.
export function setChrome({ nav = false, campName = '', full = false, trail = null } = {}) {
  $('#shell').classList.toggle('wide', !nav);
  $('#nav').hidden = !nav;
  $('#campname').innerHTML = (trail || (campName ? [[campName]] : [])).map(([t, to], i, all) => { const last = i === all.length - 1; return `${i ? '<span aria-hidden="true"> › </span>' : ''}${to ? `<a href="${esc(to)}"${last ? ' aria-current="page"' : ''}>${esc(t)}</a>` : esc(t)}`; }).join('');
  $('#find').hidden = !S.camp;
  $('#main').classList.toggle('full', full);
  document.title = (trail?.length > 1 ? trail[trail.length - 1][0] + ' · ' : '') + (campName ? campName + ' · ' : '') + 'Plot & Party';
}

// Going back returns to the place on the page you left, not to its top. Every step of the browser's
// history gets a number of its own; where each was scrolled to is kept until the site is closed.
const places = new Map();
let step = null, steps = 0;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
function arrive() {
  if (step !== null) places.set(step, scrollY);
  const known = history.state?.step, back = known !== undefined && places.has(known);
  if (known === undefined) { step = Date.now() + '-' + ++steps; history.replaceState({ ...history.state, step, from: steps > 1 }, ''); }
  else step = known;
  $('#goback').hidden = !history.state.from;
  return back ? places.get(step) : null;
}
$('#bug').onclick = () => reportDialog();
$('#goback').onclick = () => history.back();
async function router() {
  if (!booted) return;
  const y = arrive(), mine = step;
  if (y === null) scrollTo(0, 0);
  await draw();
  if (!y || step !== mine) return;
  scrollTo(0, y);
  const got = scrollY; setTimeout(() => { if (step === mine && Math.abs(scrollY - got) < 2) scrollTo(0, y); }, 300); // pictures above it may have come in
}

async function draw() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean).map(decodeURIComponent);
  closeDialog(); Looks.route(location.hash);
  $('#nav').classList.remove('open');
  if (parts[0] !== 'c' || !S.user) { if ($('#snd').onclick) import('./sound.js').then(s => s.leaveSound()).catch(() => {}); $('#snd').hidden = true; }
  if (parts[0] !== 'c') { clearHandlers(); if (S.rt) { sb.removeChannel(S.rt); S.rt = null; } S.camp = null; document.body.classList.remove('gs-on'); import('./dock.js').then(d => d.removeDock()).catch(() => {}); }
  const view = document.createElement('div');
  $('#main').replaceChildren(view);
  try {
    if (parts[0] === 'join' && parts[1]) return await joinPage(parts[1], view);
    if (!S.user) return landing('', view);
    const pending = localStorage.getItem(PENDING);
    if (pending) { localStorage.removeItem(PENDING); location.hash = '#/join/' + pending; return; }
    if (parts[0] === 'c' && parts[1]) { const m = await import('./campaign.js'); return await m.open(parts[1], parts.slice(2), view); }
    if (parts[0] === 'makeboard') { setChrome({}); return await (await import('./boardmake.js')).page(view, parts[1] || ''); }
    if (parts[0] === 'makebrew') { setChrome({}); return await (await import('./brewlink.js')).page(view, parts[1] || ''); }
    if (parts[0] === 'keep') { setChrome({}); return await (await import('./keep.js')).page(view, parts[1] || ''); }
    if (parts[0] === 'profile') return await profilePage(view);
    if (parts[0] === 'library') { setChrome({}); const m = await import('./library.js'); return await m.page(view, parts.slice(1), null); }
    if (parts[0] === 'bugs') { setChrome({}); return await (await import('./bugs.js')).page(view); }
    if (parts[0] === 'admin') { const m = await import('./admin.js'); setChrome({}); return await m.page(view); }
    return await dashboard(view);
  } catch (e) {
    if (await mend(e, view)) return; // (the site was updated under this page)
    fail(e);
    view.innerHTML = `<div class="empty" style="margin:20px"><p>${esc(e.message)}</p><a class="btn" href="#/">Back to your campaigns</a></div>`;
  }
}
addEventListener('hashchange', () => { if (!moving()) router(); });
addEventListener('hashchange', () => { if ($('#finddlg')?.open) $('#finddlg').close(); });
const find = () => Promise.all([import('./find.js'), import('./campaign.js')]).then(([f, c]) => f.openFind(c.menuPages()));
act($('#find'), find);
addEventListener('keydown', e => {
  if (!S.camp || document.body.classList.contains('gs-on') || $('dialog[open]')) return;
  const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
  if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) { e.preventDefault(); find().catch(fail); }
});
watchRefs();
watchAsk();
$('#menu').onclick = () => { const n = $('#nav'); n.classList.toggle('open'); $('#menu').setAttribute('aria-expanded', n.classList.contains('open')); };
document.addEventListener('click', e => { if (e.target.closest('#nav a')) $('#nav').classList.remove('open'); });

// ---------------------------------------------------------------- landing
function landing(note = '', m = $('#main')) {
  setChrome({ full: true });
  $('#switcher').hidden = true;
  m.innerHTML = `<section class="landing" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.96) 30%,rgb(var(--veil)/.47)),url(../assets/site/banner.jpg)"><div class="wrap">
   <div class="pitch"><p class="sub" style="color:var(--lit);font-family:Cinzel,serif">Tabletop campaigns, together</p><h1>Your party, your story, one table</h1>
   <p>Gather your players, keep every character sheet in one place, roll dice together, chat between sessions and run the whole adventure from here.</p></div>
   ${authPanel('in', note)}</div></section>`;
  wireAuth(m, 'in');
}

// ---------------------------------------------------------------- dashboard
async function dashboard(m) {
  setChrome({});
  m.innerHTML = '<div class="loading">Loading your campaigns…</div>';
  const [camps, looks] = await Promise.all([q(sb.rpc('my_campaigns')), q(sb.from('campaigns').select('id,theme:settings->theme')).catch(() => [])]);
  S.camps = camps; for (const c of camps) c.theme = looks.find(l => l.id === c.id)?.theme;
  fillSwitcher();
  const name = S.profile?.display_name || 'adventurer';
  m.innerHTML = `<section class="banner" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.95) 30%,rgb(var(--veil)/0) 75%),url(../assets/site/banner.jpg);background-position:0 0,50% 30%">
    <p class="sub">Your campaigns</p><h1>Welcome back, ${esc(name)}</h1>
    <p>${camps.length ? 'Pick up where you left off, or start something new.' : 'You are not in any campaigns yet. Start one as Dungeon Master, or join one with an invitation from your DM.'}</p>
    <div class="row" style="margin-top:12px"><button class="primary" id="newc">＋ Create a campaign</button><button id="joinc">🗝 Join a campaign</button><a class="btn" href="#/library">📖 Reference library</a></div></section>
   ${camps.length ? `<div class="cards">${camps.map(tile).join('')}</div>` : `<div class="empty"><p>No campaigns yet.</p></div>`}`;
  act($('#newc'), createDialog);
  act($('#joinc'), joinDialog);
  $$('[data-delcamp]', m).forEach(b => act(b, () => deleteCampaign(camps.find(c => c.id === b.dataset.delcamp), () => dashboard(m))));
}

function tile(c) {
  const art = c.art_url ? artUrl(c.art_url) : ART('map');
  const pend = c.membership === 'pending';
  const ns = c.next_session;
  const own = ownsCampaign(c);
  return `<div class="ctilebox${own ? ' own' : ''}"><a class="ctile" href="${pend ? '#/' : '#/c/' + c.id + '/home'}" ${pend ? 'aria-disabled="true" onclick="return false"' : ''}>
   <div class="top" style="background-image:url(${esc(art)});${tileColors(c.theme)}"><h2>${esc(c.name)}</h2>
   <span class="tag ${c.role === 'gm' ? 'gm' : ''}" style="position:absolute;top:10px;right:10px">${pend ? 'Waiting for approval' : c.role === 'gm' ? 'Dungeon Master' : 'Player'}</span>
   ${c.status === 'archived' ? '<span class="tag" style="position:absolute;top:10px;right:auto;left:${own ? 56 : 10}px">Archived</span>' : ''}</div>
   <div class="body">
    <div><span class="k">Dungeon Master</span>${esc((c.gms || []).join(', ') || '—')}</div>
    ${pend ? `<p class="note">The Dungeon Master needs to approve you before you can see this campaign.</p>` : `
    <div><span class="k">Party</span>${c.roster.length ? c.roster.map(r => esc(r.character ? `${r.character} (${r.name})` : r.name)).join(', ') : '<span class="muted">No players yet</span>'}</div>
    ${c.role === 'player' ? `<div><span class="k">Your character</span>${c.character ? `${esc(c.character.name)} · ${esc(c.character.people || '')} ${c.character.level || ''}` : '<span class="tag warn">Choose a character</span>'}</div>` : ''}
    <div class="row"><span><span class="k">Next session</span>${ns ? (ns.status === 'live' ? '<span class="tag ok">Live now</span> ' : '') + esc(when(ns.starts_at)) + (ns.title ? ' · ' + esc(ns.title) : '') : '<span class="muted">None scheduled</span>'}</span>
     <span class="spacer"></span>${c.unread ? `<span class="badge" title="Unread messages">${c.unread > 99 ? '99+' : c.unread} unread</span>` : ''}${c.pending ? `<span class="tag warn">${c.pending} waiting to join</span>` : ''}</div>
    ${c.activity?.length ? `<div><span class="k">Recent activity</span><ul class="act">${c.activity.map(a => `<li>${esc(a.summary)}<time>${esc(ago(a.at))}</time></li>`).join('')}</ul></div>` : ''}`}
   </div></a>${own ? `<button class="tiledel" data-delcamp="${esc(c.id)}" title="Delete this campaign" aria-label="Delete ${esc(c.name)}">🗑</button>` : ''}</div>`;
}

export function fillSwitcher(current) {
  const s = $('#switcher');
  const list = S.camps.filter(c => c.membership === 'active');
  if (!S.user || !list.length) { s.hidden = true; return; }
  s.hidden = false;
  s.innerHTML = `<option value="">All campaigns</option>` + list.map(c => `<option value="${c.id}" ${c.id === current ? 'selected' : ''}>${esc(c.name)}${c.role === 'gm' ? ' (DM)' : ''}</option>`).join('');
  s.onchange = () => { location.hash = s.value ? '#/c/' + s.value + '/home' : '#/'; };
}

function createDialog() {
  const d = dialog(`<form id="cf"><h2>Create a campaign</h2>
   <label class="fld"><span>Campaign name</span><input name="name" maxlength="120" required placeholder="The Long Winter"></label>
   <label class="fld"><span>Description for your players</span><textarea name="description" maxlength="4000" placeholder="What kind of story is this?"></textarea></label>
   ${gamePick('dnd5e-2024')}
   <div class="grid2"><label class="fld"><span>Starting level</span><input name="starting_level" type="number" min="1" max="20" value="3"></label>
   <label class="fld"><span>Highest level allowed</span><input name="max_level" type="number" min="1" max="20" value="20"></label></div>
   <label class="check"><input type="checkbox" name="require_approval"> Approve players before they join</label>
   <label class="check"><input type="checkbox" name="allow_import" checked> Players may bring an existing character</label>
   <label class="check" data-seas><input type="checkbox" name="godshards" checked> Use Godshards</label>
   <fieldset class="lk-set"><legend>Colors</legend><div id="clook"></div></fieldset>
   <p class="note">You can change all of this later, and add an adventure from the Adventure guide.</p>
   <p class="err" id="cerr"></p>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Create campaign</button></div></form>`);
  const look = lookPicker($('#clook', d), { fresh: true }); wireGamePick($('#cf', d), 'dnd5e-2024');
  $('#cf', d).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries(new FormData(f));
    try {
      if (!v.name.trim()) throw new Error('Give the campaign a name.');
      const settings = { starting_level: Math.max(1, Math.min(20, +v.starting_level || 3)), max_level: Math.max(1, Math.min(20, +v.max_level || 20)),
        require_approval: !!v.require_approval, allow_import: !!v.allow_import, godshards: !!v.godshards, theme: look(), ...(v.game === '7ds' ? {} : { game: v.game }) };
      const id = await q(sb.rpc('create_campaign', { p_name: v.name.trim(), p_description: v.description || '', p_settings: settings }));
      closeDialog(); toast('Campaign created. Invite your players from <b>Crew & invitations</b>.');
      location.hash = '#/c/' + id + '/home';
    } catch (x) { $('#cerr').textContent = x.message; }
  };
}

function joinDialog() {
  const d = dialog(`<form id="jf"><h2>Join a campaign</h2><p>Paste the invitation link or code your Dungeon Master sent you.</p>
   <label class="fld"><span>Invitation link or code</span><input name="code" required autocomplete="off"></label><p class="err" id="jerr"></p>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Continue</button></div></form>`);
  $('#jf', d).onsubmit = e => {
    e.preventDefault();
    const raw = e.target.code.value.trim();
    const code = (raw.match(/join\/([A-Za-z0-9]+)/)?.[1] || raw).replace(/[^A-Za-z0-9]/g, '');
    if (!code) { $('#jerr').textContent = 'Enter a code.'; return; }
    closeDialog(); location.hash = '#/join/' + code.toUpperCase();
  };
}

// ---------------------------------------------------------------- invitations
async function joinPage(code, m) {
  setChrome({ full: true });
  m.innerHTML = '<div class="loading">Opening your invitation…</div>';
  const info = await q(sb.rpc('invite_info', { p_code: code }));
  const art = info.art_url ? artUrl(info.art_url) : ART('port');
  const head = `<div class="pitch"><p class="sub" style="color:var(--lit);font-family:Cinzel,serif">You're invited</p><h1>${esc(info.name || 'A campaign')}</h1>
    ${info.gm ? `<p>Dungeon Master: <b>${esc(info.gm)}</b></p>` : ''}${info.description ? `<p>${esc(info.description)}</p>` : ''}</div>`;
  const wrap = inner => { m.innerHTML = `<section class="landing" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.96) 30%,rgb(var(--veil)/.47)),url(${esc(art)})"><div class="wrap">${head}${inner}</div></section>`; };
  if (!info.valid) { wrap(`<div class="panel"><h2>This invitation can't be used</h2><p>${esc(info.reason)}</p><p>Ask your Dungeon Master for a new link.</p><a class="btn" href="#/">Go to your campaigns</a></div>`); return; }
  if (!S.user) {
    localStorage.setItem(PENDING, code);
    wrap(authPanel('up', 'Create an account or sign in, and you\'ll join the party right after.'));
    wireAuth(m, 'up');
    return;
  }
  localStorage.removeItem(PENDING);
  if (info.membership === 'active') { location.hash = '#/c/' + info.campaign_id + '/home'; return; }
  if (info.membership === 'pending') { wrap(`<div class="panel"><h2>Waiting for approval</h2><p>You asked to join. The Dungeon Master will let you in soon.</p><a class="btn" href="#/">Back to your campaigns</a></div>`); return; }
  wrap(`<div class="panel"><h2>Join the party?</h2><p>You're signed in as <b>${esc(S.profile?.display_name)}</b>.</p>${info.approval ? '<p class="note">The Dungeon Master approves new players before they can see the campaign.</p>' : ''}<p class="err" id="jerr"></p><div class="row"><button class="primary" id="dojoin">Join ${esc(info.name)}</button><a class="btn" href="#/">Not now</a></div></div>`);
  act($('#dojoin'), async () => {
    const r = await q(sb.rpc('join_campaign', { p_code: code }));
    if (r.status === 'pending') { toast('Request sent. The Dungeon Master will approve you soon.'); location.hash = '#/'; }
    else { toast('Welcome to the party!'); location.hash = '#/c/' + r.campaign_id + '/character'; }
  });
}

// ---------------------------------------------------------------- profile
async function profilePage(m) {
  setChrome({});
  const p = S.profile;
  const admin = await q(sb.rpc('is_admin')).catch(() => false), bugs = admin ? await waiting() : 0;
  m.innerHTML = `<div class="pagehead"><div><h1>Your account</h1><p>Signed in as ${esc(S.user.email)}</p></div></div>
  <div class="cols"><div>
   <section class="card"><h2>Profile</h2><form id="pf">
    <div class="row" style="align-items:center;margin-bottom:12px">${avatar(p, 'lg')}<label class="btn">Change picture<input type="file" accept="image/*" id="pav" hidden></label></div>
    <label class="fld"><span>Name other players see</span><input name="display_name" maxlength="60" value="${esc(p.display_name)}"></label>
    <label class="fld"><span>Pronouns (optional)</span><input name="pronouns" maxlength="40" value="${esc(p.pronouns || '')}"></label>
    <div class="row"><button class="primary">Save profile</button></div></form></section>
   <section class="card"><h2>Sign-in</h2>
    <form id="emf"><label class="fld"><span>Email</span><input name="email" type="email" value="${esc(S.user.email)}"></label><button>Change email</button></form>
    <form id="pwf" style="margin-top:14px"><label class="fld"><span>New password</span><input name="p" type="password" autocomplete="new-password" minlength="8"></label><button>Change password</button></form>
   </section></div>
   <div><section class="card"><h2>Preferences</h2>
    <label class="fld"><span>Theme</span><select id="theme"><option value="">Match my device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <label class="check"><input type="checkbox" id="notif" ${alertsOn() ? 'checked' : ''}> 🖥 Alert me about new chat and private messages when I'm in another app (also in the Chats list)</label>${alertsHelp()}
   </section>
   <section class="card"><h2>Sign out</h2><p>Signing out keeps everything saved to your account.</p><button id="out">Sign out</button></section>
   <section class="card"><h2>Bug reports</h2><p>${admin ? (bugs ? `${bugs} open report${bugs > 1 ? 's' : ''} from players.` : 'No open reports.') : 'Something not working? Tell us, and see what came of earlier reports.'}</p><a class="btn" href="#/bugs">${admin ? 'Open bug reports' : 'Your reports'}</a></section>
   ${admin ? `<section class="card"><h2>Platform administration</h2><p>You are a platform administrator.</p><a class="btn" href="#/admin">Open administration</a></section>` : ''}</div></div>`;
  $('#theme').value = localStorage.getItem('7ds-theme') || '';
  $('#theme').onchange = e => { localStorage.setItem('7ds-theme', e.target.value); Looks.light(); };
  $('#notif').onchange = async e => { e.target.checked = await setAlerts(e.target.checked); };
  $('#pf').onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try { if (!v.display_name.trim()) throw new Error('Your name cannot be empty.');
      S.profile = await q(sb.from('profiles').update({ display_name: v.display_name.trim(), pronouns: v.pronouns.trim() || null }).eq('id', S.user.id).select().single());
      acctButton(); toast('Profile saved.'); } catch (x) { fail(x); }
  };
  $('#pav').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const url = await uploadArt(f, 'avatar/' + S.user.id); S.profile = await q(sb.from('profiles').update({ avatar_url: url }).eq('id', S.user.id).select().single()); profilePage(m); toast('Picture updated.'); } catch (x) { fail(x); }
  };
  $('#emf').onsubmit = async e => { e.preventDefault(); try { await q(sb.auth.updateUser({ email: e.target.email.value.trim() }, { emailRedirectTo: back() })); toast('Check both inboxes to confirm the change.'); } catch (x) { fail(x); } };
  $('#pwf').onsubmit = async e => { e.preventDefault(); const p = e.target.p.value; if (p.length < 8) return fail(new Error('Use at least 8 characters.')); try { await q(sb.auth.updateUser({ password: p })); e.target.reset(); toast('Password changed.'); } catch (x) { fail(x); } };
  act($('#out'), async () => { await pushOff(); await sb.auth.signOut({ scope: 'local' }); location.hash = '#/'; });
}


// Session might already be known synchronously; onAuthStateChange fires INITIAL_SESSION either way.
setTimeout(() => { if (!booted) { booted = true; acctButton(); router(); } }, 4000);
