// Emoji and GIF pickers for the chat box. Emoji go into the message where the cursor is. GIFs are
// pictures: a GIF uploaded here is sent like any attached picture, and GIFs already shared in this
// campaign can be sent again with one click. With a GIPHY key set, the picker also searches GIPHY.
import * as core from './core.js';
const { sb, S, $, $$, esc, q, fail, hydrateFiles } = core;
// (Read this way, an older core.js still in the browser's cache just means no GIPHY search, not an error.)
const GIPHY_KEY = core.GIPHY_KEY || '';

const EMOJI = [
  ['Smileys', [["😀", "grinning face"], ["😃", "smiling face with open mouth"], ["😄", "smiling face with open mouth and smiling eyes"], ["😁", "grinning face with smiling eyes"], ["😆", "smiling face with open mouth and tightly-closed eyes"], ["😅", "smiling face with open mouth and cold sweat"], ["😂", "lol laugh face with tears of joy"], ["🤣", "rofl laugh rolling on the floor laughing"], ["🙂", "slightly smiling face"], ["🙃", "upside-down face"], ["😉", "winking face"], ["😊", "smiling face with smiling eyes"], ["😇", "smiling face with halo"], ["🥰", "smiling face with smiling eyes and three hearts"], ["😍", "smiling face with heart-shaped eyes"], ["🤩", "grinning face with star eyes"], ["😘", "face throwing a kiss"], ["😋", "face savouring delicious food"], ["😛", "face with stuck-out tongue"], ["😜", "face with stuck-out tongue and winking eye"], ["🤪", "grinning face with one large and one small eye"], ["😝", "face with stuck-out tongue and tightly-closed eyes"], ["🤑", "money-mouth face"], ["🤗", "hugging face"], ["🤭", "smiling face with smiling eyes and hand covering mouth"], ["🤫", "face with finger covering closed lips"], ["🤔", "hmm think thinking face"], ["🤐", "zipper-mouth face"], ["🤨", "face with one eyebrow raised"], ["😐", "neutral face"], ["😑", "expressionless face"], ["😶", "face without mouth"], ["😏", "smirking face"], ["😒", "unamused face"], ["🙄", "face with rolling eyes"], ["😬", "grimacing face"], ["😮‍💨", "face with open mouth dash symbol"], ["🤥", "lying face"], ["😌", "relieved face"], ["😔", "pensive face"], ["😪", "sleepy face"], ["🤤", "drooling face"], ["😴", "sleeping face"], ["😷", "face with medical mask"], ["🤒", "face with thermometer"], ["🤕", "face with head-bandage"], ["🤢", "nauseated face"], ["🤮", "face with open mouth vomiting"], ["🥵", "overheated face"], ["🥶", "freezing face"], ["🥴", "face with uneven eyes and wavy mouth"], ["😵", "dizzy face"], ["🤯", "shocked face with exploding head"], ["🤠", "face with cowboy hat"], ["🥳", "face with party horn and party hat"], ["🥸", "disguised face"], ["😎", "smiling face with sunglasses"], ["🤓", "nerd face"], ["🧐", "face with monocle"], ["😕", "confused face"], ["😟", "worried face"], ["🙁", "slightly frowning face"], ["😮", "face with open mouth"], ["😯", "hushed face"], ["😲", "astonished face"], ["😳", "flushed face"], ["🥺", "face with pleading eyes"], ["😦", "frowning face with open mouth"], ["😧", "anguished face"], ["😨", "fearful face"], ["😰", "face with open mouth and cold sweat"], ["😥", "disappointed but relieved face"], ["😢", "crying face"], ["😭", "cry sob loudly crying face"], ["😱", "face screaming in fear"], ["😖", "confounded face"], ["😣", "persevering face"], ["😞", "disappointed face"], ["😓", "face with cold sweat"], ["😩", "weary face"], ["😫", "tired face"], ["🥱", "yawning face"], ["😤", "face with look of triumph"], ["😡", "pouting face"], ["😠", "angry face"], ["🤬", "serious face with symbols covering mouth"], ["😈", "smiling face with horns"], ["👿", "imp"], ["💀", "skull dead skull"], ["☠️", "skull and crossbones"], ["💩", "pile of poo"], ["🤡", "clown face"], ["👹", "japanese ogre"], ["👺", "japanese goblin"], ["👻", "ghost"], ["👽", "extraterrestrial alien"], ["🤖", "robot face"]]],
  ['Hands', [["👋", "waving hand sign"], ["🤚", "raised back of hand"], ["🖐️", "raised hand with fingers splayed"], ["✋", "raised hand"], ["🖖", "raised hand with part between middle and ring fingers"], ["👌", "ok hand sign"], ["🤌", "pinched fingers"], ["🤏", "pinching hand"], ["✌️", "victory hand"], ["🤞", "hand with index and middle fingers crossed"], ["🤟", "i love you hand sign"], ["🤘", "sign of the horns"], ["🤙", "call me hand"], ["👈", "white left pointing backhand index"], ["👉", "white right pointing backhand index"], ["👆", "white up pointing backhand index"], ["👇", "white down pointing backhand index"], ["☝️", "white up pointing index"], ["👍", "yes ok thumbs up thumbs up sign"], ["👎", "no thumbs down thumbs down sign"], ["✊", "raised fist"], ["👊", "fisted hand sign"], ["🤛", "left-facing fist"], ["🤜", "right-facing fist"], ["👏", "clapping hands sign"], ["🙌", "person raising both hands in celebration"], ["👐", "open hands sign"], ["🤲", "palms up together"], ["🤝", "handshake"], ["🙏", "please thanks person with folded hands"], ["✍️", "writing hand"], ["💪", "flexed biceps"], ["🦾", "mechanical arm"], ["🫡", "saluting face"], ["🫶", "heart hands"], ["👀", "eyes"], ["👁️", "eye"], ["🧠", "brain"]]],
  ['People', [["🧙", "mage"], ["🧙‍♀️", "mage female sign"], ["🧝", "elf"], ["🧛", "vampire"], ["🧟", "zombie"], ["🧞", "genie"], ["🧜", "merperson"], ["🧚", "fairy"], ["🥷", "ninja"], ["🦸", "superhero"], ["🦹", "supervillain"], ["🤴", "prince"], ["👸", "princess"], ["🧑‍🍳", "adult cooking"], ["🧑‍🔧", "adult wrench"], ["🕵️", "sleuth or spy"], ["💂", "guardsman"], ["🧔", "bearded person"], ["👴", "older man"], ["👵", "older woman"], ["🧒", "child"], ["👶", "baby"], ["🏴‍☠️", "pirate flag waving black flag skull and crossbones"]]],
  ['Hearts', [["❤️", "love heart heavy black heart"], ["🧡", "orange heart"], ["💛", "yellow heart"], ["💚", "green heart"], ["💙", "blue heart"], ["💜", "purple heart"], ["🖤", "black heart"], ["🤍", "white heart"], ["🤎", "brown heart"], ["💔", "broken heart"], ["❣️", "heavy heart exclamation mark ornament"], ["💕", "two hearts"], ["💞", "revolving hearts"], ["💓", "beating heart"], ["💗", "growing heart"], ["💖", "sparkling heart"], ["💘", "heart with arrow"], ["💝", "heart with ribbon"], ["💯", "hundred points symbol"], ["💢", "anger symbol"], ["💥", "collision symbol"], ["💫", "dizzy symbol"], ["💦", "splashing sweat symbol"], ["💨", "dash symbol"], ["💬", "speech balloon"], ["💭", "thought balloon"], ["💤", "sleeping symbol"]]],
  ['Sea', [["🌊", "water wave"], ["⚓", "anchor ship anchor"], ["⛵", "sailboat"], ["🚢", "ship"], ["🛶", "canoe"], ["🧭", "compass compass"], ["🏝️", "desert island"], ["🏖️", "beach with umbrella"], ["🌋", "volcano"], ["🗺️", "map treasure world map"], ["🐙", "octopus kraken octopus"], ["🦑", "kraken squid squid"], ["🦈", "shark"], ["🐋", "whale"], ["🐳", "spouting whale"], ["🐬", "dolphin"], ["🐟", "fish"], ["🐠", "tropical fish"], ["🐡", "blowfish"], ["🦀", "crab"], ["🦞", "lobster"], ["🦐", "shrimp"], ["🐚", "spiral shell"], ["🪸", "coral"], ["🦭", "seal"], ["🐢", "turtle"], ["🐊", "crocodile"], ["🦜", "parrot"], ["🪼", "jellyfish"], ["🌅", "sunrise"], ["🌄", "sunrise over mountains"], ["🌙", "crescent moon"], ["⭐", "white medium star"], ["🌟", "glowing star"], ["✨", "sparkles"], ["⚡", "high voltage sign"], ["🔥", "fire lit fire"], ["🌪️", "cloud with tornado"], ["🌫️", "fog"], ["☀️", "black sun with rays"], ["⛈️", "thunder cloud and rain"], ["🌧️", "cloud with rain"], ["❄️", "snowflake"], ["🌈", "rainbow"]]],
  ['Adventure', [["⚔️", "swords fight battle crossed swords"], ["🗡️", "dagger knife"], ["🏹", "bow and arrow"], ["🛡️", "shield"], ["🪓", "axe"], ["🔱", "trident emblem"], ["🪄", "magic wand"], ["🔮", "crystal ball"], ["🧿", "nazar amulet"], ["📜", "scroll"], ["📖", "open book"], ["🗝️", "old key"], ["🔑", "key"], ["💰", "gold money loot money bag"], ["💎", "gem stone"], ["🪙", "coin gold coin"], ["👑", "crown"], ["🏆", "trophy"], ["🎲", "dice d6 roll game die"], ["🧪", "test tube"], ["⚗️", "alembic"], ["💣", "bomb"], ["🧨", "firecracker"], ["🕯️", "candle"], ["🏮", "izakaya lantern"], ["⛓️", "chains"], ["🪝", "hook"], ["🦴", "bone"], ["🍖", "meat on bone"], ["🍗", "poultry leg"], ["🍺", "ale beer tavern beer mug"], ["🍻", "clinking beer mugs"], ["🥂", "clinking glasses"], ["🍷", "wine glass"], ["🥃", "tumbler glass"], ["🍞", "bread"], ["🧀", "cheese wedge"], ["🍎", "red apple"], ["🍇", "grapes"], ["🎁", "wrapped present"], ["🎉", "party yay party popper"], ["🎊", "confetti ball"], ["🎶", "multiple musical notes"], ["🎵", "musical note"], ["🥁", "drum with drumsticks"], ["🎻", "violin"], ["🪕", "banjo"]]],
  ['Symbols', [["✅", "white heavy check mark"], ["✔️", "heavy check mark"], ["❌", "cross mark"], ["⭕", "heavy large circle"], ["🛑", "octagonal sign"], ["⛔", "no entry"], ["🚫", "no entry sign"], ["❓", "black question mark ornament"], ["❗", "heavy exclamation mark symbol"], ["‼️", "double exclamation mark"], ["⁉️", "exclamation question mark"], ["🔔", "bell"], ["🔕", "bell with cancellation stroke"], ["📢", "public address loudspeaker"], ["📣", "cheering megaphone"], ["⏳", "hourglass with flowing sand"], ["⌛", "hourglass"], ["⏰", "alarm clock"], ["📍", "round pushpin"], ["📌", "pushpin"], ["🔒", "lock"], ["🔓", "open lock"], ["🆗", "squared ok"], ["🆒", "squared cool"], ["🆕", "squared new"], ["🆘", "squared sos"], ["↩️", "leftwards arrow with hook"], ["➡️", "black rightwards arrow"], ["⬅️", "leftwards black arrow"], ["⬆️", "upwards black arrow"], ["⬇️", "downwards black arrow"], ["🔄", "anticlockwise downwards and upwards open circle arrows"], ["🎯", "direct hit"], ["🏁", "chequered flag"], ["🚩", "triangular flag on post"]]],
];
const RECENT = '7ds-emoji-recent';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]').slice(0, 16); } catch { return []; } };
const remember = e => localStorage.setItem(RECENT, JSON.stringify([e, ...recent().filter(x => x !== e)].slice(0, 16)));

let open = null;
function closePop() {
  if (open) open.remove();
  open = null;
  document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true);
}
function outside(e) { if (open && !open.contains(e.target) && !e.target.closest('[data-pick-btn]')) closePop(); }
function onKey(e) { if (e.key === 'Escape') closePop(); }
function popover(btn, cls, html) {
  const same = open?.dataset.for === cls; closePop(); if (same) return null; // a second press closes it
  const p = Object.assign(document.createElement('div'), { className: 'cpick ' + cls, innerHTML: html });
  p.dataset.for = cls; p.setAttribute('role', 'dialog');
  btn.closest('.compose').append(p); open = p;
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
  return p;
}

// Puts text into the box at the cursor, as if typed.
function insert(ta, text) {
  const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
  ta.value = ta.value.slice(0, a) + text + ta.value.slice(b);
  ta.selectionStart = ta.selectionEnd = a + text.length;
  ta.dispatchEvent(new Event('input')); ta.focus();
}

export function emojiPicker(btn, ta) {
  const cell = ([e, n]) => `<button type="button" class="cpe" data-e="${e}" title="${esc(n)}" aria-label="${esc(n || e)}" data-n="${esc(n)}">${e}</button>`;
  const r = recent();
  const p = popover(btn, 'cpick-emoji', `<input type="search" class="cpick-find" placeholder="Find an emoji…" aria-label="Find an emoji">
    <div class="cpick-body">${r.length ? `<h5>Recent</h5><div class="cpe-grid">${r.map(e => cell([e, ''])).join('')}</div>` : ''}
    ${EMOJI.map(([c, list]) => `<h5>${c}</h5><div class="cpe-grid">${list.map(cell).join('')}</div>`).join('')}</div>`);
  if (!p) return;
  p.onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; insert(ta, b.dataset.e); remember(b.dataset.e); if (!e.shiftKey) closePop(); };
  const find = $('.cpick-find', p);
  find.oninput = () => {
    const v = find.value.trim().toLowerCase();
    $$('.cpe', p).forEach(b => b.hidden = !!v && !(b.dataset.n || '').includes(v));
    $$('h5', p).forEach(h => { const g = h.nextElementSibling; h.hidden = g.hidden = !!v && !$$('.cpe', g).some(b => !b.hidden); });
  };
  if (matchMedia('(pointer:fine)').matches) find.focus();
}

// GIPHY search (only when the site has a GIPHY key). GIPHY's free key allows 100 searches an hour
// for the whole site, so searches wait until typing pauses and each result list is kept for the
// browser session. Calls go straight from the browser to GIPHY, and results carry GIPHY's mark.
const GIPHY_CACHE = '7ds-giphy-';
async function giphy(qry) {
  const key = GIPHY_CACHE + (qry || '~trending');
  try { const c = JSON.parse(sessionStorage.getItem(key) || 'null'); if (c && Date.now() - c.at < 30 * 60e3) return c.list; } catch { /* fresh below */ }
  const u = new URL('https://api.giphy.com/v1/gifs/' + (qry ? 'search' : 'trending'));
  u.search = new URLSearchParams({ api_key: GIPHY_KEY, limit: '24', rating: 'pg-13', bundle: 'messaging_non_clips', ...(qry ? { q: qry.slice(0, 50), lang: 'en' } : {}) });
  const r = await fetch(u);
  if (r.status === 429) throw new Error('GIPHY search is busy for the next little while (the free key allows 100 searches an hour). Try again later, or upload a GIF.');
  if (!r.ok) throw new Error('GIPHY search did not answer.');
  const list = ((await r.json()).data || []).filter(g => /^[A-Za-z0-9]+$/.test(g.id || '')).map(g => ({ id: g.id, title: String(g.title || '').slice(0, 80), small: g.images?.fixed_width_small?.url || g.images?.fixed_width?.url || '' })).filter(g => /^https:\/\/media\d*\.giphy\.com\//.test(g.small));
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), list })); } catch { /* full: skip caching */ }
  return list;
}
function giphySearch(p, send) {
  const box = $('.cpg-giphy', p), grid = $('.cpg-gx', p), input = $('.cpg-find', p); let t = 0, ask = 0;
  const show = async qry => {
    const n = ++ask; grid.innerHTML = '<p class="note">Loading…</p>';
    try {
      const list = await giphy(qry); if (n !== ask || open !== p) return;
      grid.innerHTML = list.length ? list.map(g => `<button type="button" class="cpg" data-gif="giphy:${g.id}" aria-label="Send ${esc(g.title || 'this GIF')}"><img src="${esc(g.small)}" alt="" loading="lazy"></button>`).join('') : '<p class="note">No GIFs found.</p>';
    } catch (x) { if (n === ask) grid.innerHTML = `<p class="note">${esc(x.message)}</p>`; }
  };
  input.oninput = () => { clearTimeout(t); t = setTimeout(() => show(input.value.trim()), 600); };
  input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); show(input.value.trim()); } };
  box.onclick = async e => { const g = e.target.closest('[data-gif]'); if (!g) return; closePop(); try { await send(g.dataset.gif); } catch (x) { fail(x); } };
  show('');
  setTimeout(() => input.focus(), 0);
}

// send(path) sends a message with that picture; upload(file) stores a file and returns its path.
export async function gifPicker(btn, { send, upload }) {
  const p = popover(btn, 'cpick-gif', `${GIPHY_KEY ? `<div class="cpg-giphy"><input type="search" class="cpg-find" placeholder="Search GIPHY…" aria-label="Search GIPHY" maxlength="50" autocomplete="off">
    <div class="cpg-grid cpg-gx"></div><p class="cpg-mark">Powered by <b>GIPHY</b></p></div>` : ''}
    <label class="btn small primary cpick-up">⬆ Send a GIF from this device<input type="file" accept="image/gif" hidden></label>
    <h5>Shared in this campaign</h5><div class="cpg-grid cpg-shared"><p class="note">Loading…</p></div>
    ${GIPHY_KEY ? '' : '<p class="note">Tip: save GIFs you like from any GIF site, then send them here.</p>'}`);
  if (!p) return;
  if (GIPHY_KEY) giphySearch(p, send);
  $('input[type=file]', p).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!/gif$/i.test(f.type) && !/\.gif$/i.test(f.name)) { fail(new Error('That is not a GIF.')); return; }
    if (f.size > 10 * 1024 * 1024) { fail(new Error('GIFs can be up to 10 MB.')); return; }
    closePop();
    try { await send(await upload(f)); } catch (x) { fail(x); }
  };
  try {
    const [a, b] = await Promise.all([
      q(sb.from('messages').select('attachment_path,created_at').eq('campaign_id', S.camp.id).or('attachment_path.ilike.%.gif,attachment_path.like.giphy:%').order('created_at', { ascending: false }).limit(80)),
      q(sb.from('dm_messages').select('attachment_path,created_at').eq('campaign_id', S.camp.id).or('attachment_path.ilike.%.gif,attachment_path.like.giphy:%').order('created_at', { ascending: false }).limit(40))
    ]);
    const seen = new Set();
    const paths = [...a, ...b].sort((x, y) => y.created_at.localeCompare(x.created_at)).map(x => x.attachment_path).filter(x => !seen.has(x) && seen.add(x)).slice(0, 48);
    const grid = $('.cpg-shared', p); if (!grid || open !== p) return;
    grid.innerHTML = paths.length ? paths.map(x => `<button type="button" class="cpg" data-gif="${esc(x)}" aria-label="Send this GIF"><img data-file="${esc(x)}" alt="" loading="lazy"></button>`).join('')
      : '<p class="note">No GIFs yet. Send one and it shows up here for everyone.</p>';
    hydrateFiles(grid);
    grid.onclick = async e => { const g = e.target.closest('[data-gif]'); if (!g) return; closePop(); try { await send(g.dataset.gif); } catch (x) { fail(x); } };
  } catch (x) { const g = $('.cpg-shared', p); if (g) g.innerHTML = '<p class="note">Could not load the GIFs.</p>'; }
}
