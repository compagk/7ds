// #/makebrew/<text>: a homebrew document the GM assistant wrote, brought here by its link. When this browser has
// Award rewards open in another tab, its items go straight in there. Otherwise it is saved in the campaign.
import { S, sb, q, esc, $, $$, uid, act } from './core.js';
import { fromLink } from './boardplan.js';
import { linesOf, sortDocument } from './brewsort.js';

// Finds an open Award rewards window and hands it the text. Returns null when there is none.
function toRewards(text) {
  if (!window.BroadcastChannel) return null;
  const line = new BroadcastChannel('7ds-rewards'), id = uid(), user = S.user.id;
  return new Promise((ok, no) => {
    let to = null, t = setTimeout(() => end(ok, null), 1500); const end = (f, x) => { clearTimeout(t); line.close(); f(x); };
    line.onmessage = ({ data: m }) => {
      if (m?.user !== user) return;
      if (m.here === id && !to) { to = m; line.postMessage({ user, id, to: m.me, text }); clearTimeout(t); t = setTimeout(() => end(no, new Error('The rewards window did not answer. Look there first, then try the link again.')), 15000); }
      else if (m.done === id) m.error ? end(no, new Error(m.error)) : end(ok, { camp: to.camp, names: m.names });
    };
    line.postMessage({ user, who: id });
  });
}

export async function page(m, code) {
  let text = ''; try { text = (await fromLink(code)).homebrew; } catch { /* said below */ }
  if (typeof text !== 'string' || !text.trim()) throw new Error('This link is broken or cut short. Press Copy text in the GM assistant and paste it on your Homebrew page instead.');
  const list = sortDocument(linesOf(text)); if (!list.length) throw new Error('There is nothing in this link that the site can read as homebrew.');
  let rest = list;
  if (list.some(e => e.group === 'item' || !e.sure)) {
    const r = await toRewards(text);
    if (r?.names.length) {
      rest = list.filter(e => e.sure && e.group !== 'item'); // creatures and the like can't be a reward
      m.innerHTML = `<div class="card" style="max-width:520px;margin:24px auto"><h2>Added to your rewards</h2><p>${esc(r.names.join(', '))} ${r.names.length === 1 ? 'is' : 'are'} in the rewards you have open for ${esc(r.camp)}, and in your homebrew.</p>${rest.length ? `<p>${esc(rest.map(e => e.name).join(', '))} can’t be a reward, but can go in your homebrew.</p><button id="rest">Check the rest</button>` : '<p class="note">You can close this tab and go back to them.</p>'}</div>`;
      if (rest.length) act($('#rest', m), () => keep(m, rest)); return;
    }
  }
  return keep(m, rest);
}
async function keep(m, list) {
  const mine = (await q(sb.rpc('my_campaigns'))).filter(c => c.role === 'gm' && c.membership === 'active' && c.status !== 'archived');
  if (!mine.length) throw new Error('Only a Dungeon Master can add homebrew, and you run no campaign here.');
  const go = async id => { (await import('./homebrew.js')).checkLater(id, 'your GM assistant', list); location.replace(`#/c/${id}/homebrew/import`); };
  if (mine.length === 1) return go(mine[0].id);
  m.innerHTML = `<div class="card" style="max-width:480px;margin:24px auto"><h2>Which campaign is this for?</h2>${mine.map(c => `<button style="width:100%;margin-top:8px" data-camp="${c.id}">${esc(c.name)}</button>`).join('')}</div>`;
  $$('[data-camp]', m).forEach(b => act(b, () => go(b.dataset.camp)));
}
