// The player's side of cards: one the DM hands over pops up wherever they are in the campaign, to read and to
// add to their character sheet; "My cards" keeps them all. The database writes the sheet (take_card).
import { sb, S, $, $$, esc, q, toast, fail, act, on, isGM, isSeas, route, keptFile, ago } from './core.js';
import { cardFor, fillPics } from './itemcard.js';

const read = () => q(sb.from('card_hands').select('*').eq('campaign_id', S.camp.id).eq('user_id', S.user.id).order('created_at'));
const NOTE = { relic: 'Adding it binds your character to this Godshard.', gear: 'It goes with your gear.' };
const face = k => cardFor({ ...k.card, name: k.name }, { seas: isSeas(), h: 2 });
const take = async k => { await q(sb.rpc('take_card', { p_id: k.id })); k.status = 'added'; };

let queue = [], shown = new Set(), cid = null;
// Called on every page of the campaign; asks for unread cards once, then hears of new ones.
export function hookCards() {
  if (isGM()) return;
  const unread = () => q(sb.from('card_hands').select('*').eq('campaign_id', cid).eq('user_id', S.user.id).eq('status', 'new').order('created_at')).then(l => { if (S.camp?.id !== cid) return; queue = queue.filter(k => l.some(x => x.id === k.id)); l.forEach(arrive); }, e => console.warn('cards', e));
  if (cid !== S.camp.id) { cid = S.camp.id; queue = []; shown = new Set(); $('#handdlg')?.close(); unread(); }
  on('back', unread); // (cards handed over while the connection was lost)
  on('card_hands', p => {
    if (p.eventType === 'INSERT' && p.new.user_id === S.user.id) arrive(p.new);
    if (p.eventType === 'DELETE') { queue = queue.filter(k => k.id !== p.old.id); const d = $('#handdlg'); if (d?.open && d.dataset.id === p.old.id) d.close(); } // taken back
  });
}
function arrive(k) { if (shown.has(k.id)) return; shown.add(k.id); queue.push(k); next(); }

function next() {
  let d = $('#handdlg'); if (d?.open || !queue.length) return;
  if ($('#film')) { setTimeout(next, 3000); return; } // (not over a film at the table)
  if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'handdlg', tabIndex: -1 }); document.body.append(d); }
  const k = queue.shift(); d.dataset.id = k.id; d.setAttribute('aria-label', `A card from your ${isSeas() ? 'Dungeon Master' : 'Game Master'}: ${k.name}`);
  d.innerHTML = `<p class="hd-top" role="status">Your GM hands you a card${queue.length ? ` <span class="note">(${queue.length} more after this)</span>` : ''}</p><div class="cd-card">${face(k)}</div><div class="hd-foot"><p class="note" id="hdsay" role="status">${k.can_add ? NOTE[k.kind] || '' : 'This card is for reading. It stays under My cards.'}</p>
    <div class="row">${k.can_add ? '<button class="primary" id="hdadd">Add to character sheet</button>' : ''}<button id="hdlater">${k.can_add ? 'Later' : 'Close'}</button></div></div>`;
  fillPics(d, keptFile); d.onclose = () => { d.innerHTML = ''; setTimeout(next, 200); };
  d.showModal(); d.focus(); d.scrollTop = 0; // (no button has the focus, so typing somewhere else doesn't press one)
  sb.rpc('see_card', { p_id: k.id }).then(r => { if (r.error) console.warn('cards', r.error.message); });
  $('#hdlater', d).onclick = () => { d.close(); if (k.can_add) toast(`It waits for you under <a href="${route('cards')}">My cards</a>.`); };
  if (k.can_add) $('#hdadd', d).onclick = async e => {
    const b = e.target; b.disabled = true; b.textContent = 'Adding…';
    try { await take(k); if (d.open && d.dataset.id === k.id) d.close(); toast(`${esc(k.name)} is on your <a href="${route(tabFor(k))}">character sheet</a>.`, { ms: 6000 }); }
    catch (x) { b.disabled = false; b.textContent = 'Add to character sheet'; const s = $('#hdsay', d); if (s) { s.textContent = x.message; s.classList.add('err'); } }
  };
}
const tabFor = k => k.kind === 'relic' || k.card.kind === 'godshard' || k.card.kind === 'unbound' ? 'powers' : k.kind === 'gear' || k.card.kind === 'item' ? 'inventory' : 'character';

export async function handPage(m) {
  const draw = async () => {
    const rows = (await read()).reverse(); if (!m.isConnected) return;
    m.innerHTML = `<div class="pagehead"><div><h1>🃏 My cards</h1><p>Everything your GM has handed you.</p></div></div>${rows.length ? `<div class="hands">${rows.map(k => `<div data-k="${k.id}">${cardFor({ ...k.card, name: k.name }, { seas: isSeas(), h: 2, foot: k.status === 'added' ? `<a class="btn" href="${route(tabFor(k))}">✓ On your sheet</a>` : k.can_add ? '<button class="primary" data-add>Add to character sheet</button>' : `<span>For reading, given ${esc(ago(k.created_at))}</span>` })}</div>`).join('')}</div>` : '<div class="empty"><p>No cards yet. When your GM hands you one, it appears on your screen and here.</p></div>'}`;
    fillPics(m, keptFile);
    $$('[data-k]', m).forEach(el => { const k = rows.find(x => x.id === el.dataset.k); act($('[data-add]', el), async () => { await take(k); toast(`${esc(k.name)} is on your character sheet.`); await draw(); }); });
  };
  await draw(); let t; for (const n of ['card_hands', 'back']) on(n, () => { clearTimeout(t); t = setTimeout(() => { if (m.isConnected && $('.hands,.empty', m)) draw().catch(fail); }, 400); });
}
