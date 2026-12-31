// Campaign shell: navigation, overview, character choice, crew and invitations, settings.
import { sb, S, $, $$, esc, q, toast, fail, dialog, closeDialog, act, ago, when, artUrl, uploadArt, clearHandlers, connectRealtime, on, emit, ART, avatar, isGM, route, confirmBox, peopleArt, nameOf, PEOPLES, go, tell, isSeas } from './core.js';
import { setChrome, fillSwitcher } from './main.js';
import { hookSound, leaveSound } from './sound.js';
import { soundButton } from './soundboard.js';
import { mountDock, removeDock, dockBadge, popMessage, popArrival, showing } from './dock.js';
import * as dock from './dock.js';
import { phoneBar } from './phonebar.js';
import { loadNicks, readNicks, hookNicks } from './nicks.js';
import { watchOnline, show as showOnline, dot } from './online.js';
import { hookTyping } from './typing.js';
import { entryRoute, memberRoute, activityRoute, loadNodes, nodeFor } from './ways.js';
import { reportDialog } from './bugs.js';
import { hookCards, handPage } from './cardhand.js';
import { lookPicker } from './lookpick.js';
import { sheetUrl, campGame, charGame, gameById } from '../../characters/js/games.js';
import { gamePick, wireGamePick } from './gamepick.js';
import { ask as askDice, tumble } from './throw.js';
import { backupCampaign, deleteCampaign } from './delcamp.js';
import { openScreen, openAssistant, GM_ASSISTANT, hasAssistant } from './screenwin.js';

let loadedFor = null;

// A fourth word names the entry a page belongs to: it has no line of its own in the menu, but Find and the trail know it.
// A fourth word names the entry a page belongs to: it has no line of its own in the menu, but Find and the trail know it.
const NAV_PLAYER = [
  ['Play', [['home', '🧭', 'Overview'], ['table', '🗺', 'Virtual tabletop'], ['character', '🧑', 'Character sheet'], ['progression', '📈', 'Progression', 'character'], ['powers', '✨', 'Godshards & Unbound', 'character'], ['inventory', '🎒', 'Inventory & equipment', 'character'],
    ['cards', '🃏', 'My cards'], ['dice', '🎲', 'Dice roller'], ['chat', '💬', 'Chat'], ['messages', '✉️', 'Private messages', 'chat']]],
  ['The story', [['quests', '📜', 'Quest log'], ['journal', '📓', 'Campaign journal'], ['handouts', '🖼', 'Shared handouts'], ['party', '👥', 'Party members'], ['calendar', '📅', 'Session calendar'], ['library', '📖', 'Reference library']]]
];
const NAV_GM = [
  ['Play', [['home', '🧭', 'Overview'], ['table', '⚓', 'Run the game'], ['guided', '👣', 'Guided run'], ['screen', '🖥', 'GM screen ↗'], ['party', '👥', 'Party overview'], ['dice', '🎲', 'Dice roller'], ['chat', '💬', 'Chat'], ['messages', '✉️', 'Private messages', 'chat']]],
  ['Prepare', [['adventure', '🗺', 'Adventure guide'], ['encounters', '⚔️', 'Encounters'], ['quests', '📜', 'Quests'], ['codex', '🏝', 'NPCs, factions & places'], ['handouts', '🖼', 'Handouts & maps'], ['cards', '🃏', 'Cards'], ['homebrew', '🧪', 'Homebrew'], ['notes', '🔒', 'GM notes'], ['library', '📖', 'Reference library']]],
  ['Campaign', [['sessions', '📅', 'Sessions & recaps'], ['journal', '📓', 'Campaign journal'], ['crew', '🗝', 'Crew & invitations'], ['settings', '⚙️', 'Campaign settings']]]
];
// The pages of the menu, for the header trail and for Find.
const menu = () => isGM() ? NAV_GM : isSeas() ? NAV_PLAYER : NAV_PLAYER.map(([g, l]) => [g, l.map(x => x[0] === 'powers' ? ['powers', '✨', 'Spells & powers'] : x)]);
export const menuPages = () => menu().flatMap(([g, items]) => items.filter(([k]) => k !== 'screen').map(([k, icon, t]) => ({ t, note: g, icon, href: route(k) })));
function trailTo(page) {
  const name = menu().flatMap(([, items]) => items).find(([k]) => k === page)?.[2];
  return [[S.camp.name, route('home')], ...(name && page !== 'home' ? [[name, route(page)]] : [])];
}
const SHEET_TABS = { character: 'play', progression: 'learn', powers: 'tech', inventory: 'gear' };

// All a campaign needs, asked for at once: one wait for the server instead of one after the other.
let asked = null;
const noUnread = () => ({ channels: {}, dms: {}, mentions: 0 });
function ask(cid) {
  const a = { cid, user: S.user.id, at: Date.now(),
    camp: q(sb.from('campaigns').select('*').eq('id', cid).maybeSingle()),
    me: q(sb.from('campaign_members').select('*').eq('campaign_id', cid).eq('user_id', S.user.id).maybeSingle()),
    party: q(sb.rpc('party', { p_campaign: cid })), channels: q(sb.from('channels').select('*').eq('campaign_id', cid).order('sort')),
    unread: q(sb.rpc('unread', { p_campaign: cid })).catch(() => null), admin: loadAdmin(), nicks: readNicks(cid) };
  for (const p of Object.values(a)) p?.catch?.(() => {}); // (whoever is not a member hears so from load)
  return a;
}
// The page is opening straight into a campaign: ask before the rest of the site is ready.
export const warm = (cid, page) => { asked = ask(cid); code(page || 'home'); };
let campsAsk = null;
const myCampaigns = () => campsAsk ||= q(sb.rpc('my_campaigns')).then(x => { S.camps = x; }, () => {}).finally(() => { campsAsk = null; });

export async function load(cid, force) {
  if (!force && loadedFor === cid && S.camp?.id === cid) return;
  const a = asked?.cid === cid && asked.user === S.user.id && Date.now() - asked.at < 15000 ? asked : ask(cid); asked = null;
  const [camp, me] = await Promise.all([a.camp, a.me]);
  if (!camp || !me) throw new Error('This campaign does not exist, or you are not a member of it.');
  if (me.status !== 'active') throw new Error('The Dungeon Master has not approved you yet.');
  S.camp = camp; S.me = me; Looks.campaign(cid, camp.settings?.theme || null);
  const [party, channels, unread] = await Promise.all([a.party, a.channels, a.unread, a.admin, loadNicks(a.nicks).catch(e => console.warn('nicknames', e))]);
  setParty(party); S.channels = channels; S.unread = unread || noUnread();
  if (!S.camps.length) a.camps = myCampaigns().then(() => { if (S.camp?.id === cid) fillSwitcher(cid); }); // (only the list in the header waits for it)
  loadedFor = cid;
  clearHandlers();
  connectRealtime(cid, () => { if (S.camp?.id === cid) partyNews().catch(() => {}); }, watchOnline);
}
let adminFor = null;
async function loadAdmin() { if (adminFor === S.user.id) return; S.admin = !!(await q(sb.rpc('is_admin')).catch(() => false)); adminFor = S.user.id; }
export async function loadParty() { setParty(await q(sb.rpc('party', { p_campaign: S.camp.id }))); }
// Someone joined, left or picked a character: the menu and the open page ('party') hear of it when something changed.
async function partyNews() {
  const cid = S.camp.id, rows = await q(sb.rpc('party', { p_campaign: cid }));
  if (S.camp?.id !== cid || JSON.stringify(rows) === JSON.stringify(S.party)) return;
  setParty(rows); if (currentPage) renderNav(currentPage); showOnline(); emit('party', rows);
}
function setParty(rows) { S.party = rows; S.me = { ...S.me, ...(S.party.find(p => p.user_id === S.user.id) || {}) }; }
export async function loadChannels() { S.channels = await q(sb.from('channels').select('*').eq('campaign_id', S.camp.id).order('sort')); }
export async function loadUnread() { S.unread = await q(sb.rpc('unread', { p_campaign: S.camp.id })).catch(() => S.unread) || { channels: {}, dms: {}, mentions: 0 }; }

const unreadChat = () => Object.values(S.unread.channels || {}).reduce((a, b) => a + b, 0);
const unreadDm = () => Object.values(S.unread.dms || {}).reduce((a, b) => a + b, 0);

// The groups of the menu this person folded away, on this device. The group of the open page always shows.
const FOLDS = '7ds-menu-folded';
const foldedGroups = () => { try { return JSON.parse(localStorage.getItem(FOLDS)) || []; } catch { return []; } };

export function renderNav(page) {
  const nav = $('#nav');
  const groups = menu();
  const badge = k => { const n = k === 'chat' ? unreadChat() + unreadDm() : 0; return n ? `<span class="badge">${n > 99 ? '99+' : n}</span>` : ''; };
  const lit = groups.flatMap(([, items]) => items).find(([k]) => k === page)?.[3] || page, folded = foldedGroups();
  const art = S.camp.art_url ? artUrl(S.camp.art_url) : ART('map');
  nav.innerHTML = `<div class="art" style="background-image:url(${esc(art)})">${esc(S.camp.name)}</div>
   <p class="role">${isGM() ? '<span class="tag gm">Dungeon Master</span>' : `<span class="tag">Player</span> ${S.me.char_name ? '· ' + esc(S.me.char_name) : ''}`}</p>
   ${groups.map(([g, items]) => `<details class="navg" data-g="${g}" ${folded.includes(g) && !items.some(([k]) => k === lit) ? '' : 'open'}><summary>${g}</summary>${items.filter(x => !x[3]).map(([k, ic, label]) => `<a href="${route(k)}" class="${k === lit ? 'on' : ''}" ${k === lit ? 'aria-current="page"' : ''}><span class="ic" aria-hidden="true">${ic}</span>${label}${badge(k)}</a>`).join('')}${g === 'Play' && hasAssistant() ? `<a href="${GM_ASSISTANT}" target="_blank" rel="noopener" id="gmassist" title="Your private Claude page for running the game (opens in a small window)"><span class="ic" aria-hidden="true">🧙</span>GM assistant ↗</a>` : ''}</details>`).join('')}
   <h4>Elsewhere</h4><a href="#/"><span class="ic" aria-hidden="true">⛵</span>All campaigns</a><a href="#/bugs" id="navbug"><span class="ic" aria-hidden="true">🐞</span>Report a bug</a>`;
  $$('.navg>summary', nav).forEach(x => x.onclick = () => { const d = x.parentElement, g = d.dataset.g, now = foldedGroups().filter(y => y !== g); localStorage.setItem(FOLDS, JSON.stringify(d.open ? [...now, g] : now)); }); // (d.open is still the state before the click)
  $('#navbug', nav).onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); reportDialog(); };
  const gs = $(`a[href="${route('screen')}"]`, nav);
  if (gs) { gs.title = 'Your own reference screen, in a window you can put on another monitor'; gs.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openScreen().catch(fail); }; }
  const ga = $('#gmassist', nav); if (ga) ga.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openAssistant().catch(fail); };
  dockBadge(); phoneBar(page, unreadChat() + unreadDm());
}
export const refreshNav = () => renderNav(currentPage);

// The same person can have the campaign open on a phone and a computer. Messages read on one
// should stop showing as new on the other, so the counts are fetched again when this window
// comes back into view.
let unreadAt = 0;
async function recount() {
  if (document.visibilityState !== 'visible' || !S.camp || Date.now() - unreadAt < 3000) return;
  unreadAt = Date.now(); const cid = S.camp.id;
  loadNicks().catch(() => {}); await loadUnread(); if (S.camp?.id === cid && $('#nav')) refreshNav();
}
document.addEventListener('visibilitychange', recount);
addEventListener('focus', recount);

function hookGlobal() {
  // keep unread badges current wherever you are in the campaign
  on('messages', p => {
    if (p.eventType !== 'INSERT') return;
    const m = p.new;
    if (m.author === S.user.id) return;
    // Counted as unread and popped up unless that channel is open on screen right now.
    if (!showing(`[data-chview="${m.channel_id}"]`)) {
      S.unread.channels[m.channel_id] = (S.unread.channels[m.channel_id] || 0) + 1;
      if (S.channels.find(c => c.id === m.channel_id)?.key !== 'dice' && currentPage !== 'screen') popMessage(m); // (the GM screen leaves this to the main window)
    }
    renderNav(currentPage);
  });
  on('dm_messages', p => {
    if (p.eventType === 'INSERT') dock.renameDms?.(p.new);
    if (p.eventType !== 'INSERT' || p.new.author === S.user.id) return;
    if (!showing(`[data-dmview="${p.new.thread_id}"]`)) {
      S.unread.dms[p.new.thread_id] = (S.unread.dms[p.new.thread_id] || 0) + 1;
      if (currentPage !== 'screen') popMessage(p.new, { dm: true });
    }
    renderNav(currentPage);
  });
  // Back after a lost connection: the open chats catch up by themselves and mark what they show as read,
  // so the counts are fetched a little later.
  on('back', () => { const cid = S.camp.id; setTimeout(() => { if (S.camp?.id === cid) recountAll(); }, 1500); });
  // A player opened the campaign: the DM hears of it (the GM screen leaves this to the main window).
  on('arrived', id => { if (isGM() && currentPage !== 'screen') popArrival(id); });
  // Messages were erased or the recent rolls cleared: count the unread again, and learn from when on rolls show.
  const recountAll = async () => {
    const cid = S.camp.id;
    try {
      const c = await q(sb.from('campaigns').select('settings').eq('id', cid).single()); if (S.camp?.id !== cid) return;
      S.camp.settings = { ...S.camp.settings, rolls_cleared: c.settings?.rolls_cleared }; emit('rolls_cleared');
      await loadUnread(); if (S.camp?.id === cid && $('#nav')) refreshNav();
    } catch (e) { console.warn('erased', e); }
  };
  on('erased', recountAll);
  on('win:look', t => { S.camp.settings = { ...S.camp.settings, theme: t }; Looks.campaign(S.camp.id, t); }); // changed in another window of the same person
  on('campaign_members', () => partyNews().catch(e => console.warn('party', e)));
}
let currentPage = 'home';

// The script of each page, fetched while the campaign's data is on its way.
const CODE = { chat: () => import('./chat.js'), messages: () => import('./chat.js'), dice: () => import('./dice.js'), quests: () => import('./records.js'), codex: () => import('./records.js'), notes: () => import('./records.js'),
  journal: () => import('./records.js'), handouts: () => import('./records.js'), calendar: () => import('./records.js'), sessions: () => import('./records.js'), homebrew: () => import('./homebrew.js'), cards: () => import('./cards.js'), encounters: () => import('./combat.js'),
  adventure: () => import('./adventure.js'), guided: () => import('./guided.js'), live: () => import('./live.js'), screen: () => import('./gmscreen.js'), table: () => import('./tabletop.js'), library: () => import('./library.js') };
const code = page => CODE[page]?.().catch(() => {}); // (if it fails, the page itself says so)
export async function open(cid, parts, view) {
  const page = parts[0] || 'home';
  if (S.camp?.id !== cid) leaveSound(); // (while it is still known who we were there)
  code(page); await load(cid);
  clearHandlers(); hookGlobal(); hookNicks(); hookTyping(); hookCards(); hookSound(); soundButton();
  currentPage = page;
  fillSwitcher(cid);
  const screen = page === 'screen' && isGM();
  document.body.classList.toggle('gs-on', screen); // no site header, menu or chat around the GM screen
  const full = screen || page === 'live' || page === 'table' || (SHEET_TABS[page] && S.me.char_id && !isGM());
  setChrome({ nav: !screen && page !== 'live' && page !== 'table', campName: S.camp.name, full: !!full, trail: trailTo(page) });
  renderNav(page);
  if (screen) removeDock(); else mountDock(page);
  const m = view;
  if (!full) m.innerHTML = '<div class="loading">Loading…</div>';
  const gmOnly = ['live', 'screen', 'adventure', 'guided', 'encounters', 'codex', 'homebrew', 'notes', 'sessions', 'crew', 'settings'];
  if (gmOnly.includes(page) && !isGM()) { m.innerHTML = `<div class="empty"><p>That page is for the Dungeon Master.</p><a class="btn" href="${route('home')}">Go to the overview</a></div>`; return; }
  const sub = parts.slice(1);
  switch (page) {
    case 'home': return overview(m);
    case 'character': case 'progression': case 'powers': case 'inventory': return sheetPage(m, page);
    case 'crew': return crewPage(m);
    case 'settings': return settingsPage(m);
    case 'chat': return (await import('./chat.js')).chatPage(m, sub[0]);
    case 'messages': return (await import('./chat.js')).dmPage(m, sub[0]);
    case 'dice': return (await import('./dice.js')).dicePage(m);
    case 'party': return (await import('./party.js')).partyPage(m, sub[0]);
    case 'quests': { const r = await import('./records.js'); return !isGM() && r.KINDS[sub[0]] ? r.codexPage(m, sub[0], sub[1]) : r.codexPage(m, 'quest', sub[0]); }
    case 'codex': return (await import('./records.js')).codexPage(m, sub[0] || 'npc', sub[1]);
    case 'homebrew': return (await import('./homebrew.js')).homebrewPage(m, sub[0], sub[1]);
    case 'cards': return isGM() ? (await import('./cards.js')).cardsPage(m, sub[0], sub[1]) : handPage(m);
    case 'notes': return (await import('./records.js')).notesPage(m, sub[0]);
    case 'journal': return (await import('./records.js')).journalPage(m, sub[0]);
    case 'handouts': return (await import('./records.js')).handoutsPage(m, sub[0]);
    case 'calendar': case 'sessions': return (await import('./records.js')).sessionsPage(m, sub[0]);
    case 'encounters': return (await import('./combat.js')).encountersPage(m, sub[0]);
    case 'adventure': if (sub[0] === 'upload' || sub[0] === 'save') return (await import('./advpack.js')).page(m, sub[0], sub[1]); return (await import('./adventure.js')).guidePage(m, sub[0]);
    case 'guided': return (await import('./guided.js')).guidedPage(m);
    case 'live': return (await import('./live.js')).livePage(m, sub[0]);
    case 'screen': return (await import('./gmscreen.js')).screenPage(m);
    case 'table': return (await import('./tabletop.js')).tablePage(m);
    case 'library': return (await import('./library.js')).page(m, sub, S.camp.id);
    default: m.innerHTML = `<div class="empty"><p>Page not found.</p><a class="btn" href="${route('home')}">Go to the overview</a></div>`;
  }
}

// ---------------------------------------------------------------- overview
// A row that is a link as a whole.
const goRow = (to, inner, tail = '') => to ? `<li class="go"><a class="golink" href="${esc(to)}">${inner}<span class="chev" aria-hidden="true">›</span></a>${tail}</li>` : `<li><div class="main">${inner}</div>${tail}</li>`;

// What this person most likely wants to do now, most pressing first.
function nextSteps({ gm, sessions, nodes, players, waiting, rsvp }) {
  const live = sessions.find(s => s.status === 'live'), next = sessions.find(s => s.status === 'scheduled' && s.starts_at), out = [];
  if (gm) {
    if (live) out.push(['table', '⚓', 'Return to the session in progress', live.title]);
    if (!players.length) out.push(['crew', '🗝', 'Invite your players', 'Make a link and send it to them']);
    const at = nodes.find(n => n.id === S.camp.current_node);
    if (!nodes.length) out.push(['adventure', '📥', 'Load or write an adventure', 'Scenes, quests, people and maps come with a published one']);
    else out.push(['guided', '🧭', at ? 'Carry on with the guided run' : 'Start the guided run', at ? at.title : 'The adventure one step at a time'], [['adventure', at?.id], '⏯', at ? 'Pick up the adventure' : 'Open the adventure', at ? at.title : 'Start at the first scene']);
    if (waiting) out.push([['journal', 'review'], '📓', `${waiting} journal ${waiting === 1 ? 'entry' : 'entries'} to approve`, 'Players see them once you do']);
    if (!live && !next) out.push(['sessions', '📅', 'Schedule the next session', '']);
  } else if (next && !rsvp.some(r => r.session_id === next.id)) out.push([['calendar', next.id], '📅', 'Say if you can come', `${next.title || 'Next session'} · ${when(next.starts_at)}`]);
  return out;
}

async function overview(m) {
  const cid = S.camp.id, gm = isGM();
  const [sessions, activity, open, encs, table, nodes, waiting, rsvp] = await Promise.all([
    q(sb.from('campaign_sessions').select('*').eq('campaign_id', cid).in('status', ['scheduled', 'live']).order('starts_at', { ascending: true, nullsFirst: false }).limit(3)),
    q(sb.from('campaign_activity').select('*').eq('campaign_id', cid).order('created_at', { ascending: false }).limit(12)),
    q(sb.from('codex').select('id,kind,name,status,summary').eq('campaign_id', cid).eq('kind', 'quest').neq('status', 'completed').neq('status', 'failed').order('sort')),
    q(sb.from('encounter_public').select('*').eq('campaign_id', cid).eq('status', 'active')),
    q(sb.from('vtt_state').select('board_id').eq('campaign_id', cid).maybeSingle()).catch(() => null),
    gm ? loadNodes() : [],
    gm ? q(sb.from('journal_entries').select('id').eq('campaign_id', cid).eq('status', 'submitted').neq('author', S.user.id)) : [],
    gm ? [] : q(sb.from('session_rsvps').select('session_id').eq('campaign_id', cid).eq('user_id', S.user.id))
  ]);
  const hands = activity.some(a => a.kind === 'handout') ? await q(sb.from('handouts').select('id,title').eq('campaign_id', cid)) : [];
  const onTable = !!table?.board_id; // a map is on the table right now
  const players = S.party.filter(p => p.role === 'player' && p.status === 'active');
  const pending = S.party.filter(p => p.status === 'pending');
  const art = S.camp.art_url ? artUrl(S.camp.art_url) : ART('map');
  const ns = sessions[0], sessionTo = ns && route(gm ? 'sessions' : 'calendar', ns.id);
  const quests = [...open.filter(x => x.status !== 'rumor'), ...open.filter(x => x.status === 'rumor')].slice(0, 6);
  const steps = nextSteps({ gm, sessions, nodes, players, waiting: waiting.length, rsvp });
  m.innerHTML = `<section class="banner" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.95) 30%,rgb(var(--veil)/.27)),url(${esc(art)})">
   <p class="sub">${gm ? 'You are the Dungeon Master' : 'Your campaign'}</p><h1>${esc(S.camp.name)}</h1>
   ${S.camp.description ? `<p>${esc(S.camp.description)}</p>` : ''}
   <div class="row" style="margin-top:10px">${onTable || gm ? `<a class="btn primary" id="gotable" href="${route('table')}">${gm ? '⚓ Run the game' : '🗺 Go to the table'}</a>` : ''}${gm ? `<a class="btn" href="${route('adventure')}">Adventure guide</a><a class="btn" href="${route('crew')}">Invite players</a>`
     : `<a class="btn ${onTable ? '' : 'primary'}" href="${route('character')}">Open my character</a><a class="btn" href="${route('chat')}">Campaign chat</a><a class="btn" href="${route('dice')}">Roll dice</a>`}</div></section>
  ${encs.length ? `<div class="card" style="border-color:var(--red)"><h3>⚔️ Combat in progress: ${esc(encs[0].name)}</h3><a class="btn" href="${route(gm || onTable ? 'table' : 'party')}">${gm ? 'Run the fight' : 'See initiative'}</a></div>` : ''}
  ${!gm && !S.me.char_id ? `<div class="card" style="border-color:var(--brass)"><h3>Choose your character</h3><p>Bring ${isSeas() ? 'a sailor' : 'one'} you've built, or make a new one for this campaign.</p><a class="btn primary" href="${route('character')}">Choose a character</a></div>` : ''}
  ${gm && pending.length ? `<div class="card" style="border-color:var(--brass)"><h3>${pending.length} ${isSeas() ? 'sailor' : 'player'}${pending.length > 1 ? 's' : ''} waiting to join</h3><a class="btn primary" href="${route('crew')}">Review</a></div>` : ''}
  ${steps.length ? `<section class="card" id="nextup"><h2>Up next</h2><ul class="list">${steps.map(([to, icon, t, note]) => goRow(route(...[to].flat()), `<span class="ic" aria-hidden="true">${icon}</span><span class="main"><span class="t">${esc(t)}</span>${note ? `<span class="note">${esc(note)}</span>` : ''}</span>`)).join('')}</ul></section>` : ''}
  <div class="cols"><div>
   <section class="card"><h2>Next session</h2>${ns ? `<ul class="list">${goRow(sessionTo, `<span class="main"><span class="t">${esc(ns.title || 'Session ' + (ns.number || ''))}</span><span class="note">${ns.status === 'live' ? '<span class="tag ok">Live now</span>' : esc(when(ns.starts_at))}</span></span>`)}</ul>${ns.objectives ? `<p class="prose">${esc(ns.objectives)}</p>` : ''}<a class="btn" href="${sessionTo}">${gm ? 'Manage' : 'RSVP and details'}</a>` : `<p class="muted">Nothing scheduled yet.</p>${gm ? `<a class="btn" href="${route('sessions')}">Schedule a session</a>` : ''}`}</section>
   <section class="card" id="ovquests"><h2>Active quests</h2>${quests.length ? `<ul class="list">${quests.map(x => { const n = gm && nodeFor(x, nodes), s = x.summary || '';
     return goRow(entryRoute(x), `<span class="main"><span class="t">${esc(x.name)}</span>${s ? `<span class="note">${esc(s.slice(0, 160))}${s.length > 160 ? '…' : ''}</span>` : ''}</span>${x.status ? `<span class="tag">${esc(x.status)}</span>` : ''}`, n ? `<a class="btn small" href="${route('adventure', n.id)}" title="Open this quest in the adventure guide" aria-label="Scenes of ${esc(x.name)}">🗺 Scenes</a>` : ''); }).join('')}</ul>` : '<p class="muted">No quests yet.</p>'}<a class="btn" href="${route('quests')}">${gm ? 'All quests' : 'Quest log'}</a></section>
  </div><div>
   <section class="card" id="ovcrew"><h2>${isSeas() ? 'The crew' : 'The party'}</h2><ul class="list">${players.length ? players.map(p => goRow(memberRoute(p), `${p.portrait ? `<img class="avatar" src="${esc(p.portrait)}" alt="">` : `<img class="avatar" src="${peopleArt(p.people)}" alt="">`}<span class="main"><span class="t">${dot(p.user_id)}${esc(p.char_name || 'No character yet')}</span><span class="note">${esc(p.display_name)}${p.people ? ' · ' + esc(p.people) + ' ' + (p.level || '') : ''}</span></span>`)).join('') : '<li class="muted">No players yet.</li>'}</ul>
    <p class="note">Dungeon Master: ${S.party.filter(p => p.role === 'gm').map(p => gm ? esc(p.display_name) : `<a href="${memberRoute(p)}">${esc(p.display_name)}</a>`).join(', ')}</p><a class="btn" href="${route('party')}">${gm ? 'Party overview' : 'Party members'}</a></section>
   <section class="card" id="ovactivity"><h2>Recent activity</h2>${activity.length ? `<ul class="act">${activity.map(a => { const to = activityRoute(a, hands); return `<li>${to ? `<a href="${esc(to)}">${esc(a.summary)}</a>` : esc(a.summary)}${a.gm_only ? ' <span class="tag gm">GM</span>' : ''}<time>${esc(ago(a.created_at))}</time></li>`; }).join('')}</ul>` : `<p class="muted">${isSeas() ? 'Quiet seas so far.' : 'Nothing yet.'}</p>`}</section>
  </div></div>`;
}

// ---------------------------------------------------------------- characters
async function sheetPage(m, page) {
  if (isGM()) { m.innerHTML = `<div class="empty"><p>Dungeon Masters see every ${isSeas() ? 'sailor' : 'character'} in the <a href="${route('party')}">Party overview</a>.</p></div>`; m.classList.remove('full'); return; }
  if (!S.me.char_id) { m.classList.remove('full'); return choosePage(m); }
  const tab = SHEET_TABS[page];
  const src = await mySheet(tab); if (!m.isConnected) return;
  m.innerHTML = `<iframe class="sheetframe" title="Character sheet for ${esc(S.me.char_name || '')}" src="${esc(src)}"></iframe>`;
  bridgeSheet(m.querySelector('iframe'));
}

// The player's own sheet: each game's characters open in the builder made for them.
let mine = {};
export async function mySheet(tab) {
  const id = S.me.char_id;
  if (mine.id !== id) { const r = await q(sb.from('characters').select('system:data->>system').eq('owner', S.user.id).eq('id', id).maybeSingle()); mine = { id, system: charGame(r) }; }
  return sheetUrl(mine.system, id, { embed: true, campaign: S.camp.id, tab });
}

// The character builder runs inside the frame; its dice go through the campaign's server roller.
let bridged = false;
export function bridgeSheet() {
  if (bridged) return; bridged = true;
  addEventListener('message', async e => {
    if (e.origin !== location.origin || e.data?.type !== '7ds-roll' || !S.camp) return;
    const d = e.data;
    try {
      const vis = localStorage.getItem('7ds-roll-vis-' + S.camp.id) || 'public';
      const r = await askDice(() => q(sb.rpc('roll_dice', { p_campaign: S.camp.id, p_expression: d.expr, p_label: d.label || '', p_visibility: vis === 'whisper' ? 'gm' : vis,
        p_whisper_to: [], p_as_name: S.me.char_name || '', p_mode: d.mode || 'normal' })));
      await tumble(r, { mine: true }); // the sheet hears the result once the dice lie still
      e.source.postMessage({ type: '7ds-roll-result', id: d.id, roll: r, visibility: vis }, location.origin);
    } catch (err) {
      e.source.postMessage({ type: '7ds-roll-result', id: d.id, error: err.message }, location.origin);
    }
  });
}

async function choosePage(m) {
  if (!S.camps.length) await myCampaigns();
  const game = campGame(S.camp), seas = game === '7ds', all = await q(sb.from('characters').select('id,name,data,updated_at').eq('owner', S.user.id).order('updated_at', { ascending: false })), mine = all.filter(c => charGame(c.data) === game), others = all.length - mine.length;
  const played = seas ? '' : gameById(game)?.name || await import('../../characters/js/store.js').then(s => s.rulesList()).then(l => l.find(r => 'own:' + r.id === game)?.name).catch(() => '') || 'your GM’s own rules';
  const elsewhere = new Set(S.camps.filter(c => c.id !== S.camp.id && c.character).map(c => c.character.id));
  const st = S.camp.settings || {};
  const ok = c => {
    const d = c.data || {};
    if (elsewhere.has(c.id)) return seas ? 'Already sails in another campaign' : 'Already plays in another campaign';
    if ((+d.level || 1) > (+st.max_level || 20)) return `This campaign allows up to level ${st.max_level}`;
    if (st.allow_import === false && (+d.level || 1) !== (+st.starting_level || 3)) return `This campaign needs a new level ${st.starting_level} character`;
    if (Array.isArray(st.allowed_peoples) && st.allowed_peoples.length && !st.allowed_peoples.includes(d.people)) return `${d.people} characters are not allowed here`;
    if (st.godshards === false && d.godshard?.bound) return 'Godshards are not used in this campaign';
    return '';
  };
  m.innerHTML = `<div class="pagehead"><div><h1>Choose your character</h1><p>${played ? `This campaign plays <b>${esc(played)}</b>. ` : ''}Starting level ${esc(st.starting_level || 3)}${st.allow_import === false ? ', new characters only' : ''}${seas && st.godshards === false ? ', no Godshards' : ''}${Array.isArray(st.allowed_peoples) && st.allowed_peoples.length ? ', peoples: ' + esc(st.allowed_peoples.join(', ')) : ''}.</p></div>
   <a class="btn primary" href="${esc(sheetUrl(game, null, { fresh: true, campaign: S.camp.id, level: st.starting_level || 3 }))}">➕ Build a new character</a></div>
   ${st.house_rules ? `<div class="tip"><b>House rules:</b> <span class="prose">${esc(st.house_rules)}</span></div>` : ''}
   ${mine.length ? `<div class="cards">${mine.map(c => { const why = ok(c); const d = c.data || {}; return `<div class="card"><div class="pc"><img src="${esc(/^data:image/.test(d.portrait || '') ? d.portrait : peopleArt(d.people))}" alt=""><div><h3 style="margin-top:0">${esc(d.name || c.name || 'Unnamed')}</h3><p class="note">${esc(d.people || '')} · level ${esc(d.level || 1)}${d.crewRole ? ' · ' + esc(d.crewRole) : ''}</p>
     ${why ? `<p class="note err">${esc(why)}</p>` : `<button class="primary" data-pick="${esc(c.id)}">${seas ? 'Sail with' : 'Play'} ${esc(d.name || 'this character')}</button>`} <button class="small danger" data-delchar="${esc(c.id)}">Delete</button></div></div></div>`; }).join('')}</div>`
     : `<div class="empty"><p>You have no characters${others ? ' for this game' : ' saved to your account'} yet.</p><p>Build one in the character builder. It saves to your account automatically while you're signed in.</p></div>`}
   <p class="note">Characters you built before signing in live only in that browser. Open the <a href="${seas ? '../builder/' : '../characters/'}">character builder</a> while signed in and it will offer to add them to your account.</p>${others ? `<p class="note">You also have ${others} ${others === 1 ? 'character' : 'characters'} made for other games. They can’t join this campaign.</p>` : ''}`;
  $$('[data-delchar]', m).forEach(b => act(b, async () => {
    const c = mine.find(x => x.id === b.dataset.delchar), { askRemove } = await import('../../characters/js/store.js');
    if (await askRemove({ id: c.id, name: c.data?.name || c.name })) { S.camps = []; await choosePage(m); }
  }));
  $$('[data-pick]', m).forEach(b => act(b, async () => {
    await q(sb.rpc('select_character', { p_campaign: S.camp.id, p_char: b.dataset.pick }));
    await loadParty(); S.camps = await q(sb.rpc('my_campaigns'));
    toast(seas ? 'Welcome aboard!' : 'Welcome to the campaign!'); go(route('character'));
  }));
}

// ---------------------------------------------------------------- crew and invitations
async function crewPage(m) {
  const cid = S.camp.id;
  const invites = await q(sb.from('campaign_invites').select('*').eq('campaign_id', cid).order('created_at', { ascending: false }));
  const link = code => location.origin + location.pathname + '#/join/' + code;
  const live = i => !i.revoked_at && (!i.expires_at || new Date(i.expires_at) > new Date()) && (!i.max_uses || i.uses < i.max_uses);
  const pending = S.party.filter(p => p.status === 'pending');
  const active = S.party.filter(p => p.status === 'active');
  m.innerHTML = `<div class="pagehead"><div><h1>Crew & invitations</h1><p>Invite players, approve them and manage who can see this campaign.</p></div><button class="primary" id="newinv">🗝 New invitation</button></div>
  ${pending.length ? `<section class="card" style="border-color:var(--brass)"><h2>Waiting for approval</h2><ul class="list">${pending.map(p => `<li>${avatar(p)}<div class="main"><div class="t">${esc(p.display_name)}</div></div><button class="primary small" data-mm="approve" data-u="${p.user_id}">Let them in</button><button class="small danger" data-mm="reject" data-u="${p.user_id}">Decline</button></li>`).join('')}</ul></section>` : ''}
  <section class="card"><h2>Invitations</h2>${invites.length ? `<ul class="list">${invites.map(i => `<li><div class="main"><div><span class="code">${esc(i.code)}</span> ${i.label ? `<b>${esc(i.label)}</b>` : ''} ${live(i) ? '<span class="tag ok">Active</span>' : '<span class="tag warn">' + (i.revoked_at ? 'Revoked' : 'Expired') + '</span>'}</div>
     <div class="note">Used ${i.uses}${i.max_uses ? ' of ' + i.max_uses : ''} times${i.expires_at ? ' · expires ' + esc(when(i.expires_at)) : ''}${i.require_approval === true ? ' · needs approval' : i.require_approval === false ? ' · joins straight away' : ''}</div></div>
     ${live(i) ? `<button class="small" data-copy="${esc(link(i.code))}">Copy link</button><button class="small danger" data-revoke="${i.id}">Revoke</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">No invitations yet. Make one and send the link to your players.</p>'}</section>
  <section class="card"><h2>Members</h2><div class="scroll"><table class="t"><thead><tr><th>Member</th><th>Role</th><th>Character</th><th>Joined</th><th></th></tr></thead><tbody>
   ${active.map(p => `<tr><td>${esc(p.display_name)}${p.user_id === S.user.id ? ' (you)' : ''}</td><td>${p.role === 'gm' ? '<span class="tag gm">Dungeon Master</span>' : 'Player'}</td><td>${esc(p.char_name || '—')}</td><td></td>
    <td class="row">${p.user_id !== S.camp.owner && p.user_id !== S.user.id ? `${p.role === 'player' ? `<button class="small" data-mm="promote" data-u="${p.user_id}">Make co-DM</button>` : `<button class="small" data-mm="demote" data-u="${p.user_id}">Make player</button>`}<button class="small danger" data-mm="remove" data-u="${p.user_id}">Remove</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div><p class="note">Removing a player takes away their access to this campaign straight away. Their character stays in their account.</p></section>`;
  act($('#newinv'), () => inviteDialog(m));
  $$('[data-copy]', m).forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Link copied.'); } catch (e) { dialog(`<h2>Invitation link</h2><input value="${esc(b.dataset.copy)}" readonly onclick="this.select()"><div class="row end" style="margin-top:10px"><button onclick="this.closest('dialog').close()">Done</button></div>`); } });
  $$('[data-revoke]', m).forEach(b => act(b, async () => { if (!await confirmBox('Nobody new will be able to join with this link.', 'Revoke', true)) return; await q(sb.from('campaign_invites').update({ revoked_at: new Date().toISOString() }).eq('id', b.dataset.revoke)); crewPage(m); }));
  $$('[data-mm]', m).forEach(b => act(b, async () => {
    const a = b.dataset.mm;
    if ((a === 'remove' || a === 'reject') && !await confirmBox(a === 'remove' ? 'They will lose access to the campaign, its chat and handouts.' : 'Decline this request to join?', a === 'remove' ? 'Remove' : 'Decline', true)) return;
    await q(sb.rpc('manage_member', { p_campaign: S.camp.id, p_user: b.dataset.u, p_action: a }));
    await loadParty(); renderNav('crew'); crewPage(m);
  }));
}

function inviteDialog(m) {
  const d = dialog(`<form id="inf"><h2>New invitation</h2>
   <label class="fld"><span>Label (only you see it)</span><input name="label" maxlength="80" placeholder="Discord group, Friday table…"></label>
   <div class="grid2"><label class="fld"><span>Expires</span><select name="exp"><option value="">Never</option><option value="1">In 1 day</option><option value="7" selected>In 7 days</option><option value="30">In 30 days</option></select></label>
   <label class="fld"><span>Number of uses</span><input name="max" type="number" min="1" placeholder="Unlimited"></label></div>
   <label class="fld"><span>New players</span><select name="appr"><option value="">Follow the campaign setting (${S.camp.settings?.require_approval ? 'approve first' : 'join straight away'})</option><option value="1">Approve each player first</option><option value="0">Join straight away</option></select></label>
   <div class="row end"><button type="button" onclick="this.closest('dialog').close()">Cancel</button><button class="primary">Create link</button></div></form>`);
  $('#inf', d).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try {
      const row = { campaign_id: S.camp.id, label: v.label || '', expires_at: v.exp ? new Date(Date.now() + v.exp * 864e5).toISOString() : null, max_uses: v.max ? +v.max : null, require_approval: v.appr === '' ? null : v.appr === '1' };
      const inv = await q(sb.from('campaign_invites').insert(row).select().single());
      const url = location.origin + location.pathname + '#/join/' + inv.code;
      dialog(`<h2>Invitation ready</h2><p>Send this link to your players. They'll be asked to sign in or create an account, then join.</p>
        <label class="fld"><span>Link</span><input value="${esc(url)}" readonly id="invurl"></label><p>Or they can enter the code <span class="code">${esc(inv.code)}</span> on their dashboard.</p>
        <div class="row end"><button id="cpy">Copy link</button><button class="primary" onclick="this.closest('dialog').close()">Done</button></div>`);
      $('#cpy').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch (x) { $('#invurl').select(); } };
      $('#dlg').onclose = () => { if (m.isConnected) crewPage(m); };
    } catch (x) { fail(x); }
  };
}

// ---------------------------------------------------------------- settings
async function settingsPage(m) {
  const c = S.camp, st = c.settings || {};
  const owner = c.owner === S.user.id;
  m.innerHTML = `<div class="pagehead"><div><h1>Campaign settings</h1></div></div>
  <form id="sf" class="cols"><div>
   <section class="card"><h2>The campaign</h2>
    <label class="fld"><span>Name</span><input name="name" maxlength="120" value="${esc(c.name)}" required></label>
    <label class="fld"><span>Description</span><textarea name="description" maxlength="4000" rows="5">${esc(c.description)}</textarea></label>
    <div class="row"><div style="width:220px;height:110px;border-radius:10px;background:var(--sea2) center/cover;background-image:url(${esc(c.art_url ? artUrl(c.art_url) : ART('map'))})" id="artprev"></div>
     <label class="btn">Upload artwork<input type="file" accept="image/*" id="artup" hidden></label>
     <select id="artpick" style="width:auto"><option value="">…or pick from the book art</option>${['hero', 'harbor', 'map', 'port', 'storm', 'tavern', 'lighthouse', 'cliff', 'night', 'dusk', 'relics', 'crowd'].map(a => `<option value="${a}">${a}</option>`).join('')}</select></div>
   </section>
   <section class="card"><h2>Colors <small>for everyone in this campaign</small></h2><div id="look"></div><p class="note" id="looknote" style="margin-top:10px" hidden>Only you can see this preview. Press <b>Save settings</b> to keep it.</p></section>
   <section class="card"><h2>House rules</h2><textarea name="house_rules" rows="6" maxlength="4000" placeholder="Optional rules your table uses. Players see this when they choose a character.">${esc(st.house_rules || '')}</textarea></section>
  </div><div>
   <section class="card"><h2>Characters</h2>
    ${gamePick(campGame(c))}
    <div class="grid2"><label class="fld"><span>Starting level</span><input name="starting_level" type="number" min="1" max="20" value="${esc(st.starting_level ?? 3)}"></label>
    <label class="fld"><span>Highest level</span><input name="max_level" type="number" min="1" max="20" value="${esc(st.max_level ?? 20)}"></label></div>
    <label class="check"><input type="checkbox" name="allow_import" ${st.allow_import !== false ? 'checked' : ''}> Players may bring existing characters</label>
    <label class="check" data-seas><input type="checkbox" name="godshards" ${st.godshards !== false ? 'checked' : ''}> Godshards are in play</label>
    <fieldset data-seas style="border:1px solid var(--line);border-radius:8px;margin-top:10px"><legend>Allowed peoples (leave all unticked for any)</legend><div class="grid3">${PEOPLES.map(p => `<label class="check"><input type="checkbox" name="pp" value="${p}" ${(st.allowed_peoples || []).includes(p) ? 'checked' : ''}> ${p}</label>`).join('')}</div></fieldset>
   </section>
   <section class="card"><h2>Joining</h2><label class="check"><input type="checkbox" name="require_approval" ${st.require_approval ? 'checked' : ''}> Approve players before they join</label></section>
   <div class="row"><button class="primary">Save settings</button></div>
   <section class="card" style="margin-top:16px"><h2>Backups</h2><p>Download everything in this campaign, including GM-only material, as a file you can keep.</p><button type="button" id="exp">Download campaign backup</button></section>
   ${owner ? `<section class="card"><h2>${c.status === 'archived' ? 'Archived' : 'Archive'}</h2><p>${c.status === 'archived' ? 'This campaign is archived. Invitations no longer work.' : 'Archiving keeps everything but stops new players joining.'}</p><button type="button" id="arch">${c.status === 'archived' ? 'Restore campaign' : 'Archive campaign'}</button>
     <p style="margin-top:12px"><button type="button" class="danger" id="del">Delete campaign forever</button></p></section>` : ''}
  </div></form>`;
  let artUrlNew = null; wireGamePick($('#sf'), campGame(c), S.party.some(p => p.char_id));
  const look = lookPicker($('#look'), { theme: st.theme, changed: t => { Looks.show(t); $('#looknote').hidden = false; } });
  $('#artup').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { artUrlNew = await uploadArt(f, 'campaign/' + c.id); $('#artprev').style.backgroundImage = `url(${artUrlNew})`; toast('Artwork uploaded. Save to keep it.'); } catch (x) { fail(x); } };
  $('#artpick').onchange = e => { if (!e.target.value) return; artUrlNew = new URL(ART(e.target.value), location.href).href; $('#artprev').style.backgroundImage = `url(${artUrlNew})`; };
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries(new FormData(f));
    try {
      const settings = { ...st, rolls_cleared: S.camp.settings?.rolls_cleared, starting_level: Math.max(1, Math.min(20, +v.starting_level || 3)), max_level: Math.max(1, Math.min(20, +v.max_level || 20)), allow_import: !!v.allow_import, godshards: !!v.godshards,
        require_approval: !!v.require_approval, house_rules: v.house_rules || '', theme: look(), allowed_peoples: v.game === '7ds' ? $$('[name=pp]:checked', f).map(x => x.value) : [] };
      if (v.game === '7ds') delete settings.game; else settings.game = v.game;
      const patch = { name: v.name.trim(), description: v.description, settings };
      if (artUrlNew) patch.art_url = artUrlNew;
      S.camp = await q(sb.from('campaigns').update(patch).eq('id', c.id).select().single());
      tell('look', settings.theme); if (m.isConnected) { Looks.campaign(c.id, settings.theme); $('#looknote').hidden = true; }
      toast('Settings saved.'); renderNav('settings'); setChrome({ nav: true, campName: S.camp.name, trail: trailTo('settings') });
    } catch (x) { fail(x); }
  };
  act($('#exp'), () => backupCampaign(c));
  act($('#arch'), async () => { S.camp = await q(sb.from('campaigns').update({ status: c.status === 'archived' ? 'active' : 'archived' }).eq('id', c.id).select().single()); settingsPage(m); });
  act($('#del'), () => deleteCampaign(c, () => { loadedFor = null; S.camps = []; location.hash = '#/'; }));
}
