// The card of a homebrew item, creature or person: parchment in a gold frame, a picture, a wax seal for an
// item's rarity and the numbers as medals. Techniques and whole
// Godshards have one too. Used by Homebrew, Cards, Award rewards, the GM screen and both character sheets, so it uses
// nothing of any of them. Everything here is escaped; `foot` is the caller's own HTML.
//   data.pic  the picture's path in the private bucket 'files' (<campaign>/gm/...), put there by savePicture
const HERE = new URL('../../assets/itemcard/', import.meta.url).href;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sg = n => (n >= 0 ? '+' : '') + n;
const SEALS = { Common: 'common', Uncommon: 'uncommon', Rare: 'rare', 'Very rare': 'very-rare', Legendary: 'legendary', Unique: 'legendary' };
const EACH = { long: 'each long rest', short: 'each rest', never: 'then gone' };
export const isPic = p => /^[0-9a-f-]{36}\/gm\/[\w.-]+$/i.test(p || '');

// The look comes along the first time a card is drawn.
export function wearCard() {
  if (typeof document === 'undefined' || document.getElementById('iccss')) return;
  document.head.append(Object.assign(document.createElement('link'), { id: 'iccss', rel: 'stylesheet', href: new URL('../css/itemcard.css', import.meta.url).href }));
}
export const sealImg = (rarity, size = 28) => SEALS[rarity] ? `<img class="ic-dot" src="${HERE}seal-${SEALS[rarity]}.webp" alt="" width="${size}" height="${size}">` : '';

// The numbers worth a medal, at most four: [what it says, what it is]
export function medals(d) {
  const out = [], b = +d.bonus || 0;
  if (d.die) out.push([d.die + (b ? sg(b) : ''), d.dtype || 'damage']); if (b) out.push([sg(b), 'to hit']);
  if (+d.ac) out.push([sg(+d.ac), 'armor class']); if (+d.save) out.push([sg(+d.save), 'to saves']); if (+d.speed) out.push([sg(+d.speed), 'feet of speed']);
  if (+d.uses) out.push([`${+d.uses}×`, EACH[d.recharge] || EACH.long]); if (+d.weight && out.length < 4) out.push([String(+d.weight), +d.weight === 1 ? 'pound' : 'pounds']);
  return out.slice(0, 4);
}
// The description in parts: an opening line of its own in italics, then paragraphs. A line that opens with a
// rarity ("Rare: ...") is what an item becomes later, and gets that seal.
export function parts(text) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean), tale = lines.length > 1 && lines[0].length < 260 && !/^[^.!?]{0,40}:/.test(lines[0]) ? lines.shift() : '';
  return { tale, body: lines.map(l => { const m = /^((Common|Uncommon|Rare|Very rare|Legendary)\b[^:.]{0,40}): (.+)$/.exec(l); return m ? { rank: m[2], head: m[1], text: m[3] } : { text: l }; }) };
}
// o: { seas: the campaign is 7 Deadly Seas (rope and ship's wheel), h: heading level, foot: HTML under the card's text,
//      secret: show the GM's notes, empty: HTML in the picture's place when there is none }
export function itemCard(name, d, o = {}) {
  wearCard(); const seal = SEALS[d.rarity], { tale, body } = parts(d.text), st = medals(d), h = o.h || 3, pic = isPic(d.pic);
  const line = [d.rarity, d.category].filter(Boolean).join(' • '), end = [d.value, d.attune && 'Needs attunement'].filter(Boolean).join(' • ');
  return `<article class="icard ${seal ? 'ic-' + seal : ''} ${o.seas ? 'ic-sea' : ''}"><div class="ic-sheet">
    <div class="ic-pic"><div class="ic-torn">${pic ? `<img data-itempic="${esc(d.pic)}" alt="Picture of ${esc(name)}">` : `<div class="ic-none"><span class="ic-wheel" aria-hidden="true"></span>${o.empty || ''}</div>`}</div><i class="ic-lip"></i>${seal ? `<img class="ic-seal" src="${HERE}seal-${seal}.webp" alt="">` : ''}</div>
    <div class="ic-in"><h${h} class="ic-name">${esc(name)}</h${h}>${line ? `<p class="ic-kind">${esc(line)}</p>` : ''}<div class="ic-rule" aria-hidden="true"></div>
      ${st.length ? `<ul class="ic-medals">${st.map(([a, b]) => `<li><b class="${a.length > 5 ? 'xs' : a.length > 3 ? 's' : ''}">${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>` : ''}
      <div class="ic-text">${tale ? `<p class="ic-tale">${esc(tale)}</p>` : ''}${body.map(p => p.rank ? `<div class="ic-grow ic-${SEALS[p.rank]}"><b>${sealImg(p.rank, 26)}${esc(p.head)}</b><p>${esc(p.text)}</p></div>` : `<p>${esc(p.text)}</p>`).join('')}${d.props ? `<p class="ic-props">${esc(d.props)}</p>` : ''}</div>
      ${end ? `<p class="ic-end">${esc(end)}</p>` : ''}<div class="ic-rope" aria-hidden="true"></div></div>
    ${o.secret && d.secret ? `<div class="ic-secret"><b>Only you see this</b>${esc(d.secret)}</div>` : ''}${o.foot ? `<div class="ic-foot">${o.foot}</div>` : ''}
    <i class="ic-c tl"></i><i class="ic-c tr"></i><i class="ic-c bl"></i><i class="ic-c br"></i></div></article>`;
}

// The card of a creature or a person: how it looks, its numbers, where it lives, how it fights and how to make
// a friend of it. d is a row of the bestiary (brewmodel.js); one saved from a fight may have only d.text.
const SCORES = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'], modOf = s => sg(Math.floor((+s - 10) / 2));
// "Bite. +5 to hit" and "Pack Hunter: ..." start with the name of what it does
const deeds = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = /^([A-Z][^.:!?]{1,60}(?:\([^)]{1,60}\))?)[.:]\s+(.+)$/.exec(l); return m && m[1].split(' ').length < 12 ? { name: m[1], text: m[2] } : { text: l }; });
export function creatureCard(name, d, o = {}) {
  wearCard(); const h = o.h || 3, has = SCORES.some(a => +d.scores?.[a]), pace = /\d+/.exec(String(d.speed || '')), swims = /swim (\d+)|fly (\d+)/i.exec(d.speed || '');
  const fast = pace && +pace[0] ? [pace[0], 'feet a turn'] : swims ? [swims[1] || swims[2], swims[1] ? 'feet, swimming' : 'feet, flying'] : null;
  const st = [d.ac && [String(d.ac), 'armor class'], d.hp && [String(d.hp), 'hit points'], d.cr != null && d.cr !== '' && [String(d.cr), 'challenge'], fast].filter(Boolean);
  const line = d.type || (d.kind === 'npc' ? 'Person' : 'Creature'), part = (title, text, cls = '') => text ? `<section class="ic-part ${cls}"><b>${title}</b>${String(text).split('\n').filter(l => l.trim()).map(l => `<p>${esc(l)}</p>`).join('')}</section>` : '';
  return `<article class="icard ic-beast ${o.seas ? 'ic-sea' : ''}"><div class="ic-sheet">
    ${top(name, d, o)}
    <div class="ic-in"><h${h} class="ic-name">${esc(name)}</h${h}><p class="ic-kind">${esc(line)}</p><div class="ic-rule" aria-hidden="true"></div>
      ${st.length ? `<ul class="ic-medals">${st.map(([a, b]) => `<li><b class="${a.length > 5 ? 'xs' : a.length > 3 ? 's' : ''}">${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>` : ''}
      ${has ? `<dl class="ic-scores">${SCORES.map(a => `<div><dt>${a}</dt><dd>${+d.scores[a] || 10} <span>${modOf(+d.scores[a] || 10)}</span></dd></div>`).join('')}</dl>` : ''}
      <div class="ic-text">${d.tale ? `<p class="ic-tale">${esc(d.tale)}</p>` : ''}${d.speed ? `<p><b>Speed</b> ${esc(d.speed)}</p>` : ''}${d.extras ? `<p>${esc(d.extras)}</p>` : ''}${part('Where it lives', d.home)}
        ${deeds(d.body ?? d.text).map(x => x.name ? `<p><b class="ic-deed">${esc(x.name)}.</b> ${esc(x.text)}</p>` : `<p>${esc(x.text)}</p>`).join('')}${part('Making a friend of it', d.trust, 'ic-trust')}</div>
      <div class="ic-rope" aria-hidden="true"></div></div>
    ${o.secret && d.secret ? `<div class="ic-secret"><b>Only you see this</b>${esc(d.secret)}</div>` : ''}${o.foot ? `<div class="ic-foot">${o.foot}</div>` : ''}
    <i class="ic-c tl"></i><i class="ic-c tr"></i><i class="ic-c bl"></i><i class="ic-c br"></i></div></article>`;
}

// The picture on top of a card. o.art: a picture that is not the piece's own yet (a path like data.pic, for the
// caller's fillPics), o.site: one that comes with the site.
const top = (name, d, o) => { const p = isPic(d.pic) ? d.pic : o.art; return `<div class="ic-pic"><div class="ic-torn">${p ? `<img data-itempic="${esc(p)}" ${isPic(d.pic) ? '' : 'class="ic-high"'} alt="Picture of ${esc(name)}">` : o.site ? `<img src="${esc(new URL('../../assets/art/' + o.site, import.meta.url).href)}" alt="">` : `<div class="ic-none"><span class="ic-wheel" aria-hidden="true"></span>${o.empty || ''}</div>`}</div><i class="ic-lip"></i></div>`; };
const RANKS = ['', 'I', 'II', 'III', 'IV', 'V'];
const frame = (cls, o, name, d, inner) => { wearCard(); const h = o.h || 3; return `<article class="icard ic-power ${cls} ${o.seas ? 'ic-sea' : ''}"><div class="ic-sheet">${top(name, d, o)}
    <div class="ic-in"><h${h} class="ic-name">${esc(name)}</h${h}>${inner}<div class="ic-rope" aria-hidden="true"></div></div>
    ${o.secret && d.secret ? `<div class="ic-secret"><b>Only you see this</b>${esc(d.secret)}</div>` : ''}${o.foot ? `<div class="ic-foot">${o.foot}</div>` : ''}
    <i class="ic-c tl"></i><i class="ic-c tr"></i><i class="ic-c bl"></i><i class="ic-c br"></i></div></article>`; };
const lines = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => `<p>${esc(l)}</p>`).join('');
const costOf = (tier, cost, unit) => tier === 'Ultimate' ? 'Once per long rest' : +cost ? `${+cost} ${unit}` : 'Free';
// A technique: Unbound (paid with Resolve) or of a Godshard (Divine Reserve).
export function abilityCard(name, d, o = {}) {
  const div = d.kind === 'godshard' || o.kind === 'godshard', art = !div && d.discipline ? 'd-' + d.discipline.toLowerCase().replace(/ /g, '-') + '.jpg' : 'relics.jpg';
  const facts = [['Cost', costOf(d.tier, d.cost, div ? 'Divine Reserve' : 'Resolve')], ['When', d.action], ['Range', d.range], ['Saving throw', d.save], ['Damage', d.damage && `${d.damage} ${d.dtype || ''}`.trim()]].filter(x => x[1]);
  return frame(div ? 'ic-divine' : '', { site: art, ...o }, name, d, `<p class="ic-kind">${esc([div ? 'Godshard technique' : d.discipline || 'Unbound technique', 'Rank ' + RANKS[+d.rank || 1], d.tier !== 'Ordinary' && d.tier].filter(Boolean).join(' • '))}</p><div class="ic-rule" aria-hidden="true"></div>
      <dl class="ic-facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl><div class="ic-text">${lines(d.text)}</div>`);
}
// A Godshard as a whole: what the bond gives at its first rank. d: { domain, text, techs, pic, secret }
export function relicCard(name, d, o = {}) {
  return frame('ic-divine', { site: 'relics.jpg', ...o }, name, d, `<p class="ic-kind">${esc(['Godshard', d.domain].filter(Boolean).join(' • '))}</p><div class="ic-rule" aria-hidden="true"></div>
      <div class="ic-text">${lines(d.text)}${(d.techs || []).length ? `<section class="ic-part"><b>What its bearer can do at first</b></section>` : ''}${(d.techs || []).map(t => `<div><p><b class="ic-deed">${esc(t.name)}</b> <i>${esc([costOf(t.kind, t.cost, 'Divine Reserve'), t.action].filter(Boolean).join(', '))}</i></p><p>${esc(t.text)}</p></div>`).join('')}</div>`);
}
// The right card for a piece as it lies on a sheet or in a player's hand.
export const cardFor = (d, o = {}) => (d.kind === 'unbound' || d.kind === 'godshard' ? abilityCard : d.kind === 'relic' ? relicCard : ['companion', 'monster', 'ally', 'npc'].includes(d.kind) ? creatureCard : itemCard)(d.name, d, o);

// ---------------------------------------------------------------- pictures
// Fills every <img data-itempic="path"> under root once it is about to be seen. find(path) gives an address.
let seer = null; const due = new WeakMap();
export function fillPics(root, find) {
  for (const img of root.querySelectorAll('img[data-itempic]:not([src])')) {
    due.set(img, () => Promise.resolve(find(img.dataset.itempic)).catch(() => '').then(u => { if (u) img.src = u; else img.closest('.ic-torn')?.classList.add('gone'); }));
    seer ||= new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { seer.unobserve(e.target); due.get(e.target)?.(); due.delete(e.target); } }, { rootMargin: '600px' });
    seer.observe(img);
  }
}
// For the character sheets, which don't have the campaign site's files code: asks for a link each time (so that
// a picture taken back stays closed), but the picture itself is kept on the device in the same store.
const held = new Map();
export function sheetPic(sb, user) {
  return path => { if (!held.has(path)) held.set(path, fetchPic(sb, user, path).catch(() => '').then(u => { if (!u) held.delete(path); return u; })); return held.get(path); };
}
async function fetchPic(sb, user, path) {
  const { data, error } = await sb.storage.from('files').createSignedUrl(path, 3600); if (error) return '';
  if (!window.caches) return data.signedUrl;
  const store = await caches.open('7ds-files-' + user), key = location.origin + '/7ds-kept/' + encodeURIComponent(path), have = await store.match(key); if (have) return URL.createObjectURL(await have.blob());
  const r = await fetch(data.signedUrl); if (!r.ok) return ''; const blob = await r.blob();
  store.put(key, new Response(blob, { headers: { 'content-type': blob.type, 'x-kept': String(Date.now()) } })).catch(() => {}); return URL.createObjectURL(blob);
}
// Any picture made ready for a card: upright, its middle cut to the card's shape (5 by 4), and light (about 80 KB).
// high: of a tall picture (a portrait) the upper part is kept, where the face is.
export async function cardPicture(file, { high = false } = {}) {
  if (file.size > 40e6) throw new Error('That picture is over 40 MB. Choose a smaller one.');
  const im = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This browser can’t read that file as a picture. Try a JPG or PNG.'); });
  const w = Math.min(im.width, im.height * 1.25), h = w / 1.25, small = Math.min(1, 880 / w), c = document.createElement('canvas'); // a small picture is not blown up
  c.width = Math.round(w * small); c.height = Math.round(h * small);
  const g = c.getContext('2d'); g.fillStyle = '#1a0d06'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, (im.width - w) / 2, (im.height - h) * (high ? .12 : .5), w, h, 0, 0, c.width, c.height); im.close?.();
  const as = (t, q) => new Promise(ok => c.toBlob(ok, t, q)); let b = await as('image/webp', .82); if (b?.type !== 'image/webp') b = await as('image/jpeg', .85); // Safari can't write WebP
  return new File([b], b.type === 'image/webp' ? 'item.webp' : 'item.jpg', { type: b.type });
}
