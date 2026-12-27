// Pictures for the cards of creatures and people that come out of a book or an adventure and have no row of
// their own in the campaign yet. Which picture belongs to which card is kept in the GM-only notes table (like
// the soundboard's mixes), so players never read the list; the pictures lie in the GM's part of the storage.
// When such a card is given or kept, its own row gets a copy of the picture (cards.js, ownPicture).
import { sb, S, q, uploadFile } from './core.js';
import { cardPicture, isPic } from './itemcard.js';

const who = () => ({ campaign_id: S.camp.id, subject_type: 'member', subject_id: 'cardart' });
export const artKey = c => c.group + '|' + c.key;
export const parseArt = body => { try { return Object.fromEntries(Object.entries(JSON.parse(body)).filter(([, p]) => isPic(p))); } catch { return {}; } };
const read = async () => (await q(sb.from('gm_notes').select('id,body').match(who()).order('created_at').limit(1)))[0];
export const loadArt = async () => parseArt((await read())?.body);

// Saving waits its turn, because several pictures arrive at once and all of them go in one note.
let turn = Promise.resolve();
const change = fn => { const p = turn.then(async () => {
  const r = await read(), art = parseArt(r?.body); fn(art); const body = JSON.stringify(art);
  await q(r ? sb.from('gm_notes').update({ body }).eq('id', r.id).select('id').single() : sb.from('gm_notes').insert({ ...who(), title: 'Card pictures', body }).select('id').single());
}); turn = p.catch(() => {}); return p; };
export async function saveArt(c, file) {
  const path = await uploadFile(await cardPicture(file), 'gm'); let old;
  try { await change(art => { old = art[artKey(c)]; art[artKey(c)] = path; }); } catch (e) { sb.storage.from('files').remove([path]); throw e; }
  if (old) sb.storage.from('files').remove([old]).catch(e => console.warn('Old picture not removed:', e.message));
}
