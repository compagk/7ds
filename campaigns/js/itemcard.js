// The card of a homebrew item: parchment in a gold frame, a picture, a wax seal for its rarity and its
// numbers as medals. Used by Homebrew, Award rewards, the GM screen and both character sheets, so it uses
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
export async function cardPicture(file) {
  if (file.size > 40e6) throw new Error('That picture is over 40 MB. Choose a smaller one.');
  const im = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This browser can’t read that file as a picture. Try a JPG or PNG.'); });
  const w = Math.min(im.width, im.height * 1.25), h = w / 1.25, small = Math.min(1, 880 / w), c = document.createElement('canvas'); // a small picture is not blown up
  c.width = Math.round(w * small); c.height = Math.round(h * small);
  const g = c.getContext('2d'); g.fillStyle = '#1a0d06'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, (im.width - w) / 2, (im.height - h) / 2, w, h, 0, 0, c.width, c.height); im.close?.();
  const as = (t, q) => new Promise(ok => c.toBlob(ok, t, q)); let b = await as('image/webp', .82); if (b?.type !== 'image/webp') b = await as('image/jpeg', .85); // Safari can't write WebP
  return new File([b], b.type === 'image/webp' ? 'item.webp' : 'item.jpg', { type: b.type });
}
