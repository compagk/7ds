// Play tools for the tabletop (chat lives in the docked bar).
//   dice:  the roller, one-tap rolls from the player's sheet, and the campaign's recent rolls
//   notes: a GM note to jot in while playing, saved as you type (DM; gm_notes is GM-only on the server)
import { sb, S, $, $$, esc, q, fail, on, isGM, route, tell, rollsFrom, rollShown } from './core.js';
import { rollerPanel, wireRoller, rollCard, myCharacter, quickRolls, clearBtn, wireClear } from './dice.js';

const NAMES = { dice: '🎲 Dice', notes: '📝 Notes' };
const DRAW = { dice, notes };

export function toolsPanel(el, tabs, opts = {}) {
  const k = '7ds-tools-tab', saved = localStorage.getItem(k);
  el.innerHTML = `${tabs.length > 1 ? `<nav class="tabs vtt-rtabs" role="tablist">${tabs.map(t => `<a href="#" role="tab" data-tt="${t}">${NAMES[t]}</a>`).join('')}</nav>` : ''}
    ${tabs.map(t => `<div class="tool-pane" data-tp="${t}" hidden></div>`).join('')}`;
  const show = t => {
    if (tabs.length > 1) localStorage.setItem(k, t);
    $$('[data-tt]', el).forEach(a => { a.classList.toggle('on', a.dataset.tt === t); a.setAttribute('aria-selected', a.dataset.tt === t); });
    $$('[data-tp]', el).forEach(p => { p.hidden = p.dataset.tp !== t; });
    const p = $(`[data-tp="${t}"]`, el);
    if (!p.dataset.ready) { p.dataset.ready = '1'; DRAW[t](p, opts).catch(fail); }
  };
  $$('[data-tt]', el).forEach(a => a.onclick = e => { e.preventDefault(); show(a.dataset.tt); });
  show(tabs.includes(saved) ? saved : tabs[0]);
}

async function dice(p, { asName } = {}) {
  const c = isGM() ? null : await myCharacter().catch(() => null);
  p.innerHTML = `${rollerPanel({ compact: true })}
    ${c ? `<details class="x"><summary>⚡ One-tap rolls for ${esc(c.name)}</summary>${quickRolls(c)}</details>` : ''}
    <div class="row tool-hr"><h4 class="tool-h">Recent rolls</h4><span class="spacer"></span>${clearBtn()}</div><div class="tool-feed"><div class="loading"></div></div>`;
  const feed = $('.tool-feed', p);
  wireClear(p);
  const recent = () => q(sb.from('dice_rolls').select('*').eq('campaign_id', S.camp.id).gt('created_at', rollsFrom()).order('created_at', { ascending: false }).limit(20));
  let list = await recent();
  const draw = () => { feed.innerHTML = list.length ? list.slice(0, 20).map(rollCard).join('') : '<p class="muted">No rolls yet.</p>'; };
  const add = r => { if (list.some(x => x.id === r.id)) return; list.unshift(r); draw(); };
  draw();
  wireRoller(p, { ...(asName ? { asName } : {}), onRolled: add });
  on('dice_rolls', e => { if (e.eventType === 'INSERT') add(e.new); });
  on('back', async () => { try { list = (await recent()).filter(rollShown); draw(); } catch (x) { console.warn('rolls', x); } });
  on('rolls_cleared', () => { list = list.filter(rollShown); draw(); });
}

async function notes(p) {
  const list = await q(sb.from('gm_notes').select('id,title,body,updated_at').eq('campaign_id', S.camp.id).eq('subject_type', 'campaign').order('updated_at', { ascending: false }));
  const k = '7ds-tools-note-' + S.camp.id;
  let cur = list.find(n => n.id === localStorage.getItem(k)) || list[0] || null;
  let t = 0;
  const draw = () => {
    p.innerHTML = `<div class="row"><select aria-label="Note" style="flex:1;width:auto">${list.map(n => `<option value="${n.id}" ${n === cur ? 'selected' : ''}>${esc(n.title || 'Untitled')}</option>`).join('') || '<option value="">Session notes (new)</option>'}</select><button type="button" class="small" data-new>+ New</button></div>
      <textarea rows="14" style="margin-top:8px" aria-label="Note text" placeholder="Jot down names, loot, what the party promised…">${esc(cur?.body || '')}</textarea>
      <div class="row"><span class="note" data-st>${cur ? 'Saved' : ''}</span><span class="spacer"></span><a class="note" href="${route('notes', cur?.id)}">All GM notes</a></div>
      <p class="note">Only Dungeon Masters can read these.</p>`;
    $('select', p).onchange = e => { cur = list.find(n => n.id === e.target.value) || null; localStorage.setItem(k, cur?.id || ''); draw(); };
    $('[data-new]', p).onclick = async () => { try { cur = await q(sb.from('gm_notes').insert({ campaign_id: S.camp.id, subject_type: 'campaign', title: 'Session notes ' + new Date().toLocaleDateString() }).select().single()); list.unshift(cur); localStorage.setItem(k, cur.id); draw(); $('textarea', p).focus(); } catch (x) { fail(x); } };
    const ta = $('textarea', p), stl = $('[data-st]', p);
    ta.oninput = () => { stl.textContent = 'Saving…'; clearTimeout(t); t = setTimeout(async () => {
      t = 0; try {
        if (!cur) { cur = await q(sb.from('gm_notes').insert({ campaign_id: S.camp.id, subject_type: 'campaign', title: 'Session notes ' + new Date().toLocaleDateString(), body: ta.value }).select().single()); list.unshift(cur); localStorage.setItem(k, cur.id); }
        else await q(sb.from('gm_notes').update({ body: ta.value }).eq('id', cur.id));
        cur.body = ta.value; stl.textContent = 'Saved'; tell('note', { id: cur.id, title: cur.title, body: cur.body });
      } catch (x) { stl.textContent = 'Not saved: ' + x.message; }
    }, 600); };
  };
  // The same note may be open in another window (the GM screen): take over what was written there.
  on('win:note', n => {
    if (!p.isConnected) return;
    const x = list.find(y => y.id === n.id), mine = cur && cur.id === n.id;
    if (n.gone) { if (x) list.splice(list.indexOf(x), 1); if (mine) { cur = list[0] || null; draw(); } return; }
    if (x) Object.assign(x, n); else list.unshift(n);
    if (mine && !t) $('textarea', p).value = n.body;
  });
  draw();
}
