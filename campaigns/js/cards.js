// The DM's Cards: every creature, person, item, Unbound technique and Godshard of the campaign in one place,
// the ones that belong to the scene being played, a roll for random loot, and what has been handed out.
// Clicking a card shows it as the players will read it, with a button for each of them. The same view is a page
// (#/c/<campaign>/cards/<tab>/<card>) and a window over the tabletop. What a player does with a card they were
// handed is in cardhand.js.
// What the GM books say is read from the library each time, by those who may open them. A creature or a person
// out of a book becomes a row of the campaign's bestiary the first time its card is given, an item or a
// technique a piece of its homebrew; from then on it can be edited there.
import { holds } from './fresh.js';
import { sb, S, $, $$, esc, q, toast, fail, act, on, route, isSeas, keptFile, uploadFile, ago } from './core.js';
import { loadSheets } from './party.js';
import { activePlayers, partyLevels } from './fightmodel.js';
import { brews } from './rules.js';
import { tidy, GROUPS, groupOf, summary, ROMAN } from './brewmodel.js';
import { cardFor, fillPics, cardPicture, isPic, sealImg, wearCard } from './itemcard.js';
import { loadItems, homeItem, asBrew, nameFor, find, same, SOURCES } from './itemlist.js';
import { keepItem, rewardDialog } from './rewards.js';
import { loadArt, saveArt, artKey } from './cardart.js';
import { bookStats, foeCard, personCard, mergeCards, keyOf, isShard, godshard, relicCard, sceneCards, byRealm, byRating, findLoot, pickFind, SIZES } from './cardmodel.js';

const TABS = { scene: ['🎬', 'This scene'], creature: ['🐙', 'Creatures'], npc: ['🧑', 'NPCs'], item: ['💎', 'Items'], unbound: ['🥋', 'Unbound'], godshard: ['✨', 'Godshards'], loot: ['🎲', 'Random loot'], hands: ['🤲', 'Handed out'] };
const tabOf = c => c.group === 'relic' ? 'godshard' : c.group;
const BOOK = 'gm-manual', SHARDS = 'godshard-reference', BOOKS = { 'adventure-book': 'Adventure Book', 'gm-manual': 'GM manual', 'godshard-reference': 'Godshard Reference', 'player-handbook': 'Player Handbook' };

// ---------------------------------------------------------------- all the cards
const KEEP = 60e3; let deck = null, goods = null;
const again = d => d && d.cid === S.camp.id && Date.now() - d.at < KEEP;
const hold = p => { const d = { cid: S.camp.id, at: Date.now(), p }; p.catch(() => { if (deck === d) deck = null; if (goods === d) goods = null; }); return d; };
const forget = () => { deck = goods = null; };
export const forgetCards = forget;
// What the books say doesn't change while the page is open.
let book = null;
async function fromBooks() {
  if (!isSeas()) return { stats: [], shards: [], unbound: [] };
  const docs = new Set((await (await import('./library.js')).loadDocs()).map(d => d.doc)), secs = doc => sb.from('library_sections').select('id,title,page,html').eq('doc', doc);
  const quiet = p => p.catch(e => { console.warn('cards:', e); return []; });
  const [stats, shards, open, unbound] = await Promise.all([
    docs.has(BOOK) ? quiet(q(secs(BOOK).in('title', ['Encounter support', 'Humanoid profiles']))) : [],
    docs.has(SHARDS) ? quiet(q(sb.from('library_sections').select('id,title,page').eq('doc', SHARDS).like('title', '% / %').order('ord'))) : [],
    docs.has(SHARDS) ? quiet(q(sb.from('library_sections').select('id').eq('doc', SHARDS).like('html', '%DOMAIN OPEN%'))) : [],
    quiet(fetch(new URL('../../characters/rules/7ds/unbound.json', import.meta.url)).then(r => r.json()))
  ]);
  const free = new Set(open.map(x => x.id));
  return { stats: stats.flatMap(s => bookStats(s.html)).map(c => ({ ...c, doc: BOOK })),
    shards: shards.filter(s => isShard(s.title) && s.page < 144).map(s => { const [name, domain] = s.title.split(' / '); return { group: 'relic', key: keyOf(name), name, line: domain, sec: s.id, open: free.has(s.id), page: s.page, doc: SHARDS, from: 'Godshard Reference', data: { kind: 'relic', domain } }; }),
    unbound: unbound.map(t => ({ group: 'unbound', key: keyOf(t.name), name: t.name, line: `${t.discipline} · ${ROMAN[t.rank]}`, from: 'Player Handbook', page: t.page, doc: 'player-handbook', data: { kind: 'unbound', discipline: t.discipline, rank: t.rank, cost: t.cost, tier: t.tier, action: t.action, range: t.range, text: t.text } })) };
}
const ownCard = r => { const group = groupOf(r); return { group, key: keyOf(r.name), name: r.name, id: r.id, own: true, data: { ...r.data, kind: group === 'creature' ? 'monster' : group }, from: 'Yours',
  line: group === 'creature' || group === 'npc' ? [r.data.type || (group === 'npc' ? 'Person' : 'Creature'), r.data.cr && 'CR ' + r.data.cr].filter(Boolean).join(' · ') : group === 'item' ? [r.data.rarity, r.data.category].filter(Boolean).join(' · ') : summary(group, r.data) }; };
// { cards, scene(node) } of the campaign: its own pieces, its adventure and the books, one card a name.
export function loadDeck() {
  if (!again(deck)) deck = hold((async () => {
    const all = (t, cols) => q(sb.from(t).select(cols).eq('campaign_id', S.camp.id)), cid = S.camp.id;
    if (book?.cid !== cid) { const b = book = { cid, p: fromBooks() }; b.p.catch(() => { if (book === b) book = null; }); }
    const [brew, foes, people, fights, hands, art, { stats, shards, unbound }] = await Promise.all([all('homebrew', 'id,kind,name,data'), all('monsters', 'id,name,data'), q(sb.from('codex').select('id,name,summary,data').eq('campaign_id', cid).eq('kind', 'npc').order('sort')),
      q(sb.from('adventure_nodes').select('id,encounters:content->encounters').eq('campaign_id', cid).not('content->encounters', 'is', null)), all('handouts', 'title,file_path'), loadArt(), book.p]);
    const met = fights.flatMap(n => (Array.isArray(n.encounters) ? n.encounters : []).flatMap(e => (e.foes || []).filter(f => f?.name).map(foeCard)));
    const cards = [...mergeCards([...brew, ...foes].map(ownCard), people.map(personCard), met, stats, unbound), ...shards].map(c => (c.group === 'npc' && !c.id && (c.data.type ||= 'Person'), c));
    // The picture the DM added for a card without a row of its own.
    for (const c of cards) if (!c.id && !isPic(c.data.pic) && art[artKey(c)]) { c.data.pic = art[artKey(c)]; c.lent = true; }
    // A portrait or a Godshard's painting that is among the handouts stands on the card until it has its own.
    for (const c of cards) if (!isPic(c.data.pic) && (c.group === 'npc' || c.group === 'relic')) { const want = same(c.group === 'relic' ? 'Godshard card: ' + c.name : c.name), h = hands.find(h => h.file_path && (same(h.title) === want || (c.group === 'npc' && h.title.endsWith(' ' + c.name) && h.title.split(' ').length <= c.name.split(' ').length + 1))); if (h) c.art = h.file_path; }
    return { cards, byName: new Map(cards.map(c => [tabOf(c) + '|' + c.key, c])) };
  })());
  return deck.p;
}
// Every item, for the Items tab and the loot roll.
export function loadGoods() {
  if (!again(goods)) goods = hold((async () => {
    const d = await loadItems({ sb, q, camp: S.camp }); return { ...d, cards: d.list.map(it => itemCardOf(it, d)) };
  })());
  return goods.p;
}
function itemCardOf(it, d) {
  const c = { group: 'item', key: keyOf(nameFor(it)), name: nameFor(it), src: it.src, it, rarity: it.rarity, line: [it.rarity, it.cat].filter(Boolean).join(' · '), from: it.src === 'game' ? d.game : SOURCES[it.src] };
  if (it.id) return { ...c, id: it.id, own: true, data: { ...it.data, kind: 'item' } };
  if (it.brew) return { ...c, base: '', data: { ...asBrew(it, '', d.gear), kind: 'item' } };
  return { ...c, gear: true, qty: 1, data: { kind: 'gear', category: it.cat, rarity: it.rarity, text: it.text || '', value: it.cost || '' } };
}
// An item of several kinds ("Weapon, +1") becomes one of them.
const chooseBase = (c, base, gear) => { c.base = base; c.name = nameFor(c.it, base); c.data = { ...asBrew(c.it, base, gear), kind: 'item' }; };
// The rest of a Godshard is fetched when its card is opened.
async function whole(c) {
  if (c.group !== 'relic' || c.shard) return c;
  const s = await q(sb.from('library_sections').select('title,html').eq('id', c.sec).eq('doc', SHARDS).single()); c.shard = godshard(s.title, s.html);
  c.data = { ...c.data, ...relicCard(c.shard, c.data.text || ''), secret: c.shard.secret }; return c;
}
const techCard = (c, t) => ({ group: 'godshard', key: keyOf(t.name), name: t.name, line: `${c.name} · ${ROMAN[t.rank]}`, from: 'Godshard Reference', page: c.page, doc: SHARDS, data: { kind: 'godshard', rank: t.rank, cost: t.cost, tier: t.tier, action: t.action, range: t.range, text: t.text, secret: `A technique of ${c.name} (${c.line}).` } });

// ---------------------------------------------------------------- giving a card
const NUMBERS = ['ac', 'hp', 'cr', 'init', 'speed', 'scores', 'extras', 'body', 'text', 'abilities']; // as card_plain in the database
const isStat = c => c.group === 'creature' || c.group === 'npc', numbered = c => isStat(c) && !!(c.data.ac || c.data.hp || c.data.scores || c.data.body || c.data.text);
const bare = d => Object.fromEntries(Object.entries(d).filter(([k]) => !NUMBERS.includes(k)));
// The picture that stood in from the handouts becomes the card's own, cut to its shape.
async function ownPicture(c) {
  if (c.lent) { // (a copy: the row's own can be changed or deleted without the card losing its picture)
    const from = c.data.pic; try { const b = await (await fetch(await keptFile(from))).blob(); c.data.pic = await uploadFile(new File([b], 'card.' + from.split('.').pop(), { type: b.type }), 'gm'); } catch (e) { delete c.data.pic; console.warn('card picture:', e); } c.lent = false; return;
  }
  if (isPic(c.data.pic) || !c.art) return;
  try { const u = await keptFile(c.art), b = await (await fetch(u)).blob(); c.data.pic = await uploadFile(await cardPicture(new File([b], 'card', { type: b.type }), { high: true }), 'gm'); } catch (e) { console.warn('card picture:', e); } // (the card goes out without it)
}
// A picture for a card: on its row when it has one (read again, it may have been edited since), else beside it.
const savePicture = async (r, file) => r.card.id ? (await import('./homebrew.js')).putPic(await q(sb.from('monsters').select('id,name,data').eq('id', r.card.id).single()), file) : saveArt(r.card, file);
// Gives the card a row of its own in the campaign, unless it has one.
async function keep(c, gear) {
  if (c.id) return c;
  await ownPicture(c); const { kind, ...data } = c.data;
  let r;
  if (c.group === 'item') r = await keepItem(c.name, data);
  else {
    const t = isStat(c) ? 'monsters' : 'homebrew', had = (await q(sb.from(t).select('id,name,data').eq('campaign_id', S.camp.id).eq('name', c.name))).find(x => t === 'homebrew' || groupOf(x) === c.group);
    r = had || await q(sb.from(t).insert({ campaign_id: S.camp.id, name: c.name.slice(0, 120), data: tidy(c.group, { ...data, ...(c.group === 'npc' ? { kind: 'npc' } : {}) }), ...(t === 'homebrew' ? { kind: c.group } : {}) }).select('id,name,data').single());
  }
  c.id = r.id; c.own = true; c.data = { ...r.data, kind }; if (c.group === 'item') { c.it = homeItem(r); goods = null; } return c;
}
async function give(c, users, { add, plain, text }) {
  const hand = (kind, more) => q(sb.rpc('hand_card', { p_campaign: S.camp.id, p_users: users, p_kind: kind, p_name: c.name, p_add: add, ...more }));
  if (c.group === 'relic') { await ownPicture(c); const { secret, ...card } = c.data; return hand('relic', { p_card: { ...card, text } }); }
  if (c.gear) return hand('gear', { p_card: { ...c.data, qty: c.qty || 1 } });
  await keep(c);
  if (text != null && text !== (c.data.tale || '')) { const { data } = await q(sb.from('monsters').select('data').eq('id', c.id).single()), next = { ...data, tale: text }; if (!text) delete next.tale; await q(sb.from('monsters').update({ data: next }).eq('id', c.id)); c.data.tale = text; }
  return hand('piece', { p_ref: c.id, p_plain: !!plain });
}

// The window of one card: as they will read it, and a button for each player. done() hears when one was given.
let shut = null; // closes the listener of the card that is open
export async function openCard(c, { done, close } = {}) {
  let d = $('#carddlg'); if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'carddlg' }); d.addEventListener('click', e => { if (e.target === d) d.close(); }); document.body.append(d); }
  shut?.(); d.setAttribute('aria-label', c.name); d.innerHTML = '<div class="loading">Loading…</div>'; if (!d.open) d.showModal();
  const mine = {}; d.now = mine; const live = () => d.open && d.now === mine;
  d.onclose = () => { shut?.(); shut = null; d.innerHTML = ''; close?.(); };
  const players = activePlayers(); let sheets, hands, gear = [];
  const look = async () => { [sheets, hands] = await Promise.all([loadSheets(players), q(sb.from('card_hands').select('id,user_id,ref,name,kind,status').eq('campaign_id', S.camp.id))]); };
  try { await Promise.all([look(), whole(c), c.it?.of ? loadGoods().then(g => { gear = g.gear; }) : 0]); } catch (x) { fail(x); if (live()) d.close(); return; }
  if (!live()) return;
  const o = { add: true, plain: c.group === 'npc', text: c.group === 'relic' ? c.data.text || '' : isStat(c) ? c.data.tale || '' : null }, who = p => sheets.get(p.user_id)?.name || p.display_name;
  const has = p => { const h = hands.filter(k => k.user_id === p.user_id && (c.id ? k.ref === c.id : k.kind === c.group && k.name === c.name)).at(-1); return (c.id && brews(sheets.get(p.user_id)).some(b => b.id === c.id)) || h?.status === 'added' ? 'on their sheet' : h ? h.status === 'new' ? 'not read yet' : 'read it' : ''; };
  const face = () => { const data = { ...c.data, name: c.data.public_name || c.name, ...(isStat(c) ? { tale: o.text } : c.group === 'relic' ? { text: o.text } : {}) }; return cardFor(o.plain && isStat(c) ? { ...bare(data), secret: c.data.secret } : data, { seas: isSeas(), secret: true, art: c.art, kind: c.group, h: 2 }); };
  const people = () => players.length ? `${players.map(p => { const h = has(p); return `<button class="primary" data-to="${p.user_id}">🤲 ${esc(who(p))}${h ? `<small>${h}</small>` : ''}</button>`; }).join('')}${players.length > 1 ? '<button data-to="all">Everyone</button>' : ''}` : `<p class="note">No players yet. <a href="${route('crew')}">Invite them</a></p>`;
  const links = [c.own && `<a class="btn small" href="${route('homebrew', c.group, c.id)}">✎ Edit in Homebrew</a>`, c.codex && `<a class="btn small" href="${route('codex', 'npc', c.codex)}">🏝 NPCs page</a>`, c.page && c.doc && `<button type="button" class="small" data-page>📖 ${BOOKS[c.doc] || 'Book'}, page ${c.page}</button>`].filter(Boolean);
  d.innerHTML = `<button type="button" class="cd-x" data-x aria-label="Close">✕</button><div class="cd"><div class="cd-card" id="cdcard"></div><div class="cd-side">
    <h2>Give it to</h2>${c.it?.of ? `<label class="fld"><span>Which kind is it?</span><select id="cdbase"><option value="">Choose…</option>${c.it.of.map(b => `<option ${b === c.base ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>` : ''}
    <div class="cd-to" id="cdto">${people()}</div><p class="note" id="cdsay" role="status"></p>
    <label class="check"><input type="checkbox" id="cdadd" checked> They can add it to their character sheet</label>
    ${numbered(c) ? `<label class="check"><input type="checkbox" id="cdnum" ${o.plain ? '' : 'checked'}> Show its numbers and what it can do</label>` : ''}
    ${c.gear ? `<label class="fld cd-qty"><span>How many</span><input type="number" id="cdqty" min="1" max="999" value="${c.qty || 1}"></label>` : ''}
    ${o.text != null ? `<label class="fld"><span>${c.group === 'relic' ? 'What they read about it' : 'First sight: what they read on top'}</span><textarea id="cdtext" rows="3" maxlength="2000" placeholder="${c.group === 'relic' ? 'A ring of dark brass, warm to the touch.' : 'One line on how it looks.'}">${esc(o.text)}</textarea></label>` : ''}
    ${c.group === 'relic' ? `<p class="note">Adding it binds their character to this Godshard, with the four techniques of the first rank. It needs level 3 and works once.</p><details class="x"><summary>Give a single technique instead</summary><ul class="list cd-techs">${(c.shard?.techs || []).map((t, i) => `<li><button type="button" class="linkish main" data-tech="${i}">${esc(t.name)}</button><span class="note">${ROMAN[t.rank]}${t.tier !== 'Ordinary' ? ' · ' + t.tier : ''}</span></li>`).join('')}</ul></details>` : ''}
    ${links.length ? `<div class="row cd-links">${links.join('')}</div>` : ''}</div></div>`;
  const draw = () => { $('#cdcard', d).innerHTML = face(); fillPics($('#cdcard', d), keptFile); }, say = t => { $('#cdsay', d).textContent = t; }; draw(); d.scrollTop = 0;
  $('[data-x]', d).onclick = () => d.close(); $$('.cd-links a', d).forEach(a => a.addEventListener('click', () => { d.close(); $('#cardsdlg')?.close(); }));
  act($('[data-page]', d), async () => (await import('./adventure.js')).openBookPage(c.doc, c.page));
  $('#cdadd', d).onchange = e => { o.add = e.target.checked; };
  if ($('#cdnum', d)) $('#cdnum', d).onchange = e => { o.plain = !e.target.checked; draw(); };
  if ($('#cdqty', d)) $('#cdqty', d).oninput = e => { c.qty = Math.max(1, Math.min(999, Math.floor(+e.target.value || 1))); };
  if ($('#cdtext', d)) $('#cdtext', d).oninput = e => { o.text = e.target.value.trim(); draw(); };
  if ($('#cdbase', d)) $('#cdbase', d).onchange = e => { chooseBase(c, e.target.value, gear); draw(); };
  $$('[data-tech]', d).forEach(b => b.onclick = () => openCard(techCard(c, c.shard.techs[+b.dataset.tech]), { done, close }));
  $('#cdto', d).onclick = async e => {
    const b = e.target.closest('[data-to]'); if (!b) return; if (c.it?.of && !c.base) { say('Choose which kind it is first.'); $('#cdbase', d).focus(); return; }
    const users = b.dataset.to === 'all' ? players.map(p => p.user_id) : [b.dataset.to]; $$('#cdto button', d).forEach(x => { x.disabled = true; }); say('Handing it over…');
    let told = '';
    try {
      const n = await give(c, users, o); told = n ? `${users.length > 1 ? n === users.length ? 'Everyone' : `${n} player${n === 1 ? '' : 's'}` : who(players.find(p => p.user_id === users[0]))} ${users.length > 1 && n !== users.length && n !== 1 ? 'have' : 'has'} the card now.` : users.length > 1 ? 'They all have it on their sheets already.' : 'It is on their sheet already.';
      forget(); done?.(c); await look();
    } catch (x) { told = x.message; console.warn(x); }
    if (live()) { $('#cdto', d).innerHTML = people(); say(told); (d.querySelector(`[data-to="${b.dataset.to}"]`) || d).focus(); } else toast(esc(told));
  };
  const off = on('card_hands', () => { clearTimeout(mine.t); mine.t = setTimeout(async () => { try { await look(); if (live() && !$('#cdto button:disabled', d)) $('#cdto', d).innerHTML = people(); } catch { /* the next change tries again */ } }, 300); }); shut = () => { clearTimeout(mine.t); off(); };
  $('[data-to]', d)?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- lists of cards
const thumb = c => isPic(c.data.pic) || c.art ? `<img class="ic-thumb ${isPic(c.data.pic) ? '' : 'ic-high'}" data-itempic="${esc(isPic(c.data.pic) ? c.data.pic : c.art)}" alt="">` : c.group === 'unbound' && c.data.discipline ? `<img class="ic-thumb" src="../assets/art/d-${esc(c.data.discipline.toLowerCase().replace(/ /g, '-'))}.jpg" alt="" loading="lazy">` : `<span class="ic-thumb ct-none" aria-hidden="true">${c.group === 'relic' ? '✨' : GROUPS[c.group]?.icon || '💎'}</span>`;
const tile = (c, i, more = '') => `<li><button type="button" class="ct" data-c="${i}">${thumb(c)}<span class="ct-t"><b>${esc(c.name)}</b><span class="note">${c.group === 'item' ? sealImg(c.data.rarity, 20) : ''}${esc(c.line || '')}</span>${c.qty > 1 ? `<span class="note">${c.qty} of them</span>` : ''}</span></button>${more}</li>`;
function tiles(el, list, opts, html = list.map((c, i) => tile(c, i)).join('')) { wearCard(); el.innerHTML = html; fillPics(el, keptFile); el.onclick = e => { const b = e.target.closest('[data-c]'); if (b) openCard(list[+b.dataset.c], opts).catch(fail); }; }

// Creatures: sea and land apart, and in each the challenge ratings from low to high. What was folded stays folded, but a search shows all it finds.
const folded = new Set();
function shelves(el, list, opts, searching) {
  const order = [];
  tiles(el, order, opts, byRealm(list).map(s => `<section class="cr-shelf" data-realm="${s.realm}"><h2>${s.label} <span class="note">${s.cards.length}</span></h2>${s.ranks.map(r => { const id = `${s.realm} ${r.cr}`; return `<details class="hb-rank" data-fold="${esc(id)}" ${folded.has(id) && !searching ? '' : 'open'}><summary><h3>${esc(r.label)} <span class="note">${r.cards.length}</span></h3></summary><ul class="cts">${r.cards.map(c => tile(c, order.push(c) - 1)).join('')}</ul></details>`; }).join('')}</section>`).join(''));
  if (!searching) $$('[data-fold]', el).forEach(x => { x.firstElementChild.onclick = () => { if (x.open) folded.add(x.dataset.fold); else folded.delete(x.dataset.fold); }; }); // (the click comes before it opens or closes)
}

// Abilities have everyday names, so only the ones the DM put there count.
const cardsHere = (node, cards) => sceneCards(node.content, cards.filter(c => c.group !== 'unbound' && c.group !== 'godshard'), cards);
// "Cards in this scene" for the adventure guide, the tabletop and the guided run.
// small: in the narrow guide it starts folded.
export async function sceneStrip(el, node, small) {
  if (!el || !node) return; const { cards } = await loadDeck(), list = cardsHere(node, cards); if (!el.isConnected || !list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<details class="x cardstrip" ${small || list.length > 6 ? '' : 'open'}><summary>🃏 Cards in this scene (${list.length})</summary><ul class="cts"></ul></details>`; tiles($('.cts', el), list);
}

let loot = null, size = 'chest', luck = false; // the last find, kept while the page is open
holds.add(() => !!loot?.items.some(x => !x.given));
async function rollable() {
  const [g, sheets] = await Promise.all([loadGoods(), loadSheets(activePlayers())]), taken = new Set();
  for (const d of sheets.values()) { for (const b of brews(d, 'item')) taken.add(same(b.name)); }
  for (const c of g.cards) if (c.src === 'tale') taken.add(same(c.name)); // (what a scene holds is found there)
  return { gear: g.gear, pool: g.cards.filter(c => (c.src === 'home' || c.src === 'magic') && c.rarity && !taken.has(same(c.name))) };
}
const level = () => { const l = partyLevels(); return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : S.camp.settings?.starting_level || 3; };
const fresh = (c, gear) => { const x = { ...c, given: false }; if (x.it?.of) chooseBase(x, x.it.of[Math.floor(Math.random() * x.it.of.length)], gear); return x; };

// opts: { tab, card (its key), page: it is a page of the campaign, so the address follows }
export async function mountCards(el, { tab = 'scene', card = '', page = false } = {}) {
  const seas = isSeas(), keys = Object.keys(TABS).filter(k => seas || (k !== 'unbound' && k !== 'godshard')); if (!keys.includes(tab)) tab = 'scene';
  const { cards } = await loadDeck(), me = el.cardsAt = {}, alive = () => el.isConnected && el.cardsAt === me, move = (t, k) => page ? (location.hash = route('cards', t, k)) : mountCards(el, { tab: t }).catch(fail);
  const list = cards.filter(c => tabOf(c) === tab);
  el.innerHTML = `<nav class="tabs" aria-label="Kinds of cards">${keys.map(k => `<${page ? `a href="${route('cards', k)}"` : 'button type="button"'} data-tab="${k}" class="${k === tab ? 'on' : ''}" ${k === tab ? 'aria-current="true"' : ''}>${TABS[k][0]} ${TABS[k][1]}</${page ? 'a' : 'button'}>`).join('')}</nav><div id="cbody"></div>`;
  if (!page) $$('[data-tab]', el).forEach(b => b.onclick = () => move(b.dataset.tab));
  const body = $('#cbody', el), opts = { close: () => { if (page && alive() && card) { card = ''; history.replaceState(history.state, '', route('cards', tab)); } } };
  const finder = (n, about) => `<div class="cfind"><input type="search" id="cq" placeholder="Find by name or kind…" aria-label="Find a card">${about || ''}</div><p class="note" id="cn" role="status"></p>${tab === 'creature' ? '<div id="cl"></div>' : '<ul class="cts" id="cl"></ul>'}`;

  if (tab === 'scene') {
    const id = S.camp.current_node, node = id && await q(sb.from('adventure_nodes').select('id,title,content').eq('id', id).maybeSingle()); if (!alive()) return;
    const here = node ? cardsHere(node, cards) : [];
    body.innerHTML = node ? `<h2>${esc(node.title)}</h2><p class="note">The scene you are playing: its creatures, the people it names, its treasure and its Godshards. <a href="${route('adventure', node.id)}">Open the scene</a></p><ul class="cts" id="cl"></ul>${here.length ? '' : '<div class="empty"><p>Nothing in this scene has a card. The other tabs have all of them.</p></div>'}` : `<div class="empty"><p>Open a scene in the <a href="${route('adventure')}">Adventure guide</a> and its cards appear here.</p></div>`;
    if (here.length) tiles($('#cl', body), here, opts);
  } else if (tab === 'item') {
    body.innerHTML = '<div class="loading">Getting the items…</div>'; const g = await loadGoods(); if (!alive()) return;
    const kinds = [...new Set(g.list.map(x => x.src))], label = s => s === 'game' ? g.game : SOURCES[s]; let n = 60;
    body.innerHTML = finder(0, `<select id="csrc" aria-label="Which items"><option value="">All items (${g.list.length.toLocaleString()})</option>${kinds.map(s => `<option value="${s}" ${s === 'home' ? 'selected' : ''}>${esc(label(s))} (${g.list.filter(x => x.src === s).length})</option>`).join('')}</select>`) + '<button id="cmore" hidden>Show more</button>';
    const cardOf = new Map(g.list.map((it, i) => [it, g.cards[i]])), draw = () => { const got = find(g.list, $('#cq', body).value, $('#csrc', body).value).map(it => cardOf.get(it)); tiles($('#cl', body), got.slice(0, n), opts); $('#cn', body).textContent = got.length ? `${got.length.toLocaleString()} card${got.length === 1 ? '' : 's'}` : 'No item has those words.'; $('#cmore', body).hidden = got.length <= n; };
    $('#cq', body).oninput = $('#csrc', body).onchange = () => { n = 60; draw(); }; $('#cmore', body).onclick = () => { n += 120; draw(); }; draw();
    if (card) { const c = g.cards.find(x => x.key === card || x.id === card); if (c) openCard(c, opts).catch(fail); }
    return;
  } else if (tab === 'loot') await lootTab(body, alive, move);
  else if (tab === 'hands') await handsTab(body, alive);
  else {
    const G = GROUPS[tab], pictured = (tab === 'creature' || tab === 'npc') && list.length, first = tab === 'unbound' ? c => c.data.discipline || 'Any discipline' : tab === 'godshard' ? c => c.group === 'godshard' ? 'Your techniques' : c.open ? 'Free to give' : 'Held or reserved' : null, kinds = first ? [...new Set(list.map(first))].sort((a, b) => ['Your techniques', 'Free to give', 'Held or reserved'].indexOf(a) - ['Your techniques', 'Free to give', 'Held or reserved'].indexOf(b)) : [];
    // For creatures: which of them are in the chosen realm and of the chosen rating.
    const realms = tab === 'creature' ? byRealm(list) : [], rated = realms.length ? byRating(list) : [], pick = (id, all, rows) => `<select id="${id}" aria-label="${all[1]}"><option value="${all[0]}">${all[1]}</option>${rows.map(([k, l, n]) => `<option value="${esc(k)}">${esc(l)} (${n})</option>`).join('')}</select>`;
    const among = (rows, id, key) => new Set(rows.find(x => x[key] === $(id, body)?.value)?.cards || list);
    body.innerHTML = finder(0, `${realms.length ? pick('crealm', ['all', 'Sea and land'], realms.map(s => [s.realm, s.label, s.cards.length])) + pick('ccr', ['all', 'Any challenge rating'], rated.map(r => [r.cr, r.label, r.cards.length])) : ''}${kinds.length > 1 ? `<select id="ckind" aria-label="Which"><option value="">All</option>${kinds.map(k => `<option>${esc(k)}</option>`).join('')}</select>` : ''}${pictured ? '<button type="button" id="cpics">🖼 Add many pictures</button>' : ''}<a class="btn" href="${route('homebrew', tab)}">🧪 Make your own</a>`);
    const low = list.map(c => `${c.name} ${c.line} ${c.data.type || ''} ${c.data.home || ''}`.toLowerCase());
    const draw = () => { const ws = $('#cq', body).value.toLowerCase().split(/\s+/).filter(Boolean), k = $('#ckind', body)?.value, there = among(realms, '#crealm', 'realm'), strong = among(rated, '#ccr', 'cr'), got = list.filter((c, i) => ws.every(w => low[i].includes(w)) && (!k || first(c) === k) && there.has(c) && strong.has(c)); if (realms.length) shelves($('#cl', body), got, opts, ws.length > 0); else tiles($('#cl', body), got, opts); $('#cn', body).textContent = got.length ? `${got.length} card${got.length === 1 ? '' : 's'}` : list.length ? 'No card has those words.' : `No ${G.many} yet.`; };
    if (pictured) act($('#cpics', body), async () => (await import('./homebrew.js')).manyPics(list.map(c => ({ name: c.name, card: c, data: { pic: isPic(c.data.pic) ? c.data.pic : c.art } })), () => { forget(); if (alive()) mountCards(el, { tab, page }).catch(fail); }, G.one, savePicture));
    if (realms.length) $('#crealm', body).onchange = $('#ccr', body).onchange = draw;
    $('#cq', body).oninput = draw; if ($('#ckind', body)) $('#ckind', body).onchange = draw; draw();
  }
  if (card && alive()) { const c = list.find(x => x.key === card || x.id === card); if (c) openCard(c, opts).catch(fail); }
}

// ---------------------------------------------------------------- random loot
async function lootTab(el, alive, move) {
  const seas = isSeas(), players = activePlayers().filter(p => p.char_id);
  const draw = () => {
    el.innerHTML = `<form id="lootf" class="lootf"><label class="fld"><span>How much is there?</span><select name="size">${Object.entries(SIZES).map(([k, [l, n]]) => `<option value="${k}" ${k === size ? 'selected' : ''}>${l} (${n} card${n > 1 ? 's' : ''})</option>`).join('')}</select></label>
      ${seas ? `<label class="check"><input type="checkbox" name="luck" ${luck ? 'checked' : ''}> A Godshard may turn up (1 in 20)</label>` : ''}<button class="primary">🎲 Roll the loot</button></form>
      <p class="note">Rarity follows the party’s level, now ${level()}. Most finds come from your own items. What a player owns already, or a scene holds, is left out.</p>
      ${loot ? `<section aria-label="What they find"><h2>They find</h2>${loot.crowns ? `<div class="lootc"><b>${loot.crowns} ${seas ? 'Crowns' : 'gold'}</b>${seas && players.length ? `<button type="button" id="lootshare" ${loot.shared ? 'disabled' : ''}>${loot.shared ? 'Shared out' : `Share out, ${Math.floor(loot.crowns / players.length)} each`}</button>` : ''}</div>` : ''}<ul class="cts loot" id="lootl">${loot.items.map((c, i) => tile(c, i, c.given ? '<span class="tag ok">Given</span>' : `<button type="button" class="small" data-re="${i}">🎲 Roll this one again</button>`)).join('')}</ul></section>` : ''}`;
    fillPics(el, keptFile);
    const form = $('#lootf', el); form.size.onchange = () => { size = form.size.value; }; if (form.luck) form.luck.onchange = () => { luck = form.luck.checked; };
    form.onsubmit = async e => {
      e.preventDefault(); const b = $('button.primary', form); if (b.disabled) return; b.disabled = true;
      try {
        const { pool, gear } = await rollable(), got = findLoot({ pool, level: level(), size }); got.items = got.items.map(c => fresh(c, gear));
        if (luck && Math.random() < .05) { const free = (await loadDeck()).cards.filter(c => c.group === 'relic' && c.open); if (free.length) got.items.push({ ...free[Math.floor(Math.random() * free.length)] }); }
        loot = got; if (alive()) { draw(); $('#lootl [data-c]', el)?.focus(); }
      } catch (x) { fail(x); b.disabled = false; }
    };
    if ($('#lootshare', el)) act($('#lootshare', el), async () => { const now = loot; await rewardDialog(players, { crown: Math.floor(loot.crowns / players.length), why: 'Found loot' }); const d = $('#dlg'); d.addEventListener('close', () => { if ($('#rwf', d)) return; now.shared = true; if (alive()) draw(); }, { once: true }); });
    if ($('#lootl', el)) $('#lootl', el).onclick = async e => {
      const b = e.target.closest('[data-c]'), r = e.target.closest('[data-re]');
      if (b) { const c = loot.items[+b.dataset.c]; openCard(c, { done: () => { c.given = true; if (alive()) draw(); } }).catch(fail); }
      if (r) { r.disabled = true; try { const { pool, gear } = await rollable(), have = new Set(loot.items.map(x => same(x.it?.name || x.name))), x = pickFind(pool.filter(c => !have.has(same(c.it.name))), level()); if (x) loot.items[+r.dataset.re] = fresh(x, gear); if (alive()) { draw(); $(`[data-re="${r.dataset.re}"]`, el)?.focus(); } } catch (x) { fail(x); r.disabled = false; } }
    };
  };
  draw();
}

// ---------------------------------------------------------------- handed out
async function handsTab(el, alive) {
  const STATE = { new: ['', 'Not read yet'], seen: ['blue', 'Read'], added: ['ok', 'On their sheet'] };
  const draw = async () => {
    const rows = await q(sb.from('card_hands').select('*').eq('campaign_id', S.camp.id).order('created_at', { ascending: false }).limit(300)); if (!alive()) return;
    const who = u => { const p = S.party.find(x => x.user_id === u); return p?.char_name || p?.display_name || 'A former player'; };
    el.innerHTML = rows.length ? `<ul class="list chands">${rows.map(k => `<li data-h="${k.id}"><button type="button" class="linkish main" data-see><b>${esc(k.name)}</b> <span class="note">to ${esc(who(k.user_id))}, ${esc(ago(k.created_at))}</span></button><span class="tag ${STATE[k.status][0]}">${k.status === 'seen' && !k.can_add ? 'Read (only for reading)' : STATE[k.status][1]}</span><button class="small" data-back>Take back</button></li>`).join('')}</ul><p class="note">Taking back an item, creature, person or technique also takes it off their sheet. Counted gear and a Godshard’s bond stay on it.</p>` : '<div class="empty"><p>You have not handed out a card yet.</p></div>';
    $$('[data-h]', el).forEach(li => {
      const k = rows.find(x => x.id === li.dataset.h);
      $('[data-see]', li).onclick = () => { let d = $('#carddlg'); if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'carddlg' }); document.body.append(d); } shut?.(); shut = null; d.now = null; d.onclose = () => { d.innerHTML = ''; }; d.setAttribute('aria-label', k.name); d.innerHTML = `<button type="button" class="cd-x" data-x aria-label="Close">✕</button><div class="cd one"><div class="cd-card">${cardFor({ ...k.card, name: k.name }, { seas: isSeas(), h: 2 })}</div></div>`; $('[data-x]', d).onclick = () => d.close(); fillPics(d, keptFile); d.showModal(); };
      act($('[data-back]', li), async () => { await q(sb.rpc('take_back_card', { p_id: k.id })); toast(`${esc(k.name)} is back with you.`); await draw(); });
    });
  };
  await draw(); let t; const offs = ['card_hands', 'back'].map(n => on(n, () => { clearTimeout(t); if (!alive()) return offs.forEach(off => off()); t = setTimeout(() => { if (alive()) draw().catch(fail); }, 300); }));
}

// ---------------------------------------------------------------- the page and the window
export async function cardsPage(m, tab, card) {
  m.innerHTML = `<div class="pagehead"><div><h1>🃏 Cards</h1><p>Open a card and press a player’s name. It pops up on their screen, they read it, and add it to their character sheet.</p></div></div><div id="cards"><div class="loading">Getting the cards…</div></div>`;
  await mountCards($('#cards', m), { tab: tab || 'scene', card: card ? decodeURIComponent(card) : '', page: true });
}
export function cardsWindow(tab) {
  let d = $('#cardsdlg'); if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'cardsdlg', className: 'wide' }); d.setAttribute('aria-label', 'Cards'); d.addEventListener('click', e => { if (e.target === d) d.close(); if (e.target.closest('a[href^="#"]')) d.close(); }); document.body.append(d); }
  d.innerHTML = '<div class="row"><h2>🃏 Cards</h2><span class="spacer"></span><button type="button" class="small" data-x>Close</button></div><div id="cardsin"><div class="loading">Getting the cards…</div></div>';
  $('[data-x]', d).onclick = () => d.close(); if (!d.open) d.showModal(); return mountCards($('#cardsin', d), { tab });
}
