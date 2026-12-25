// Makes a tabletop board from a design (boardplan.js) that the GM assistant wrote: paints its land,
// uploads it, and puts out the scenery and people. Nobody but the DM sees it until it goes on the table.
import { S, $, sb, q, esc, act, dialog, closeDialog, toast, fail, uid } from './core.js';
import { checkPlan, readPlan, fromLink, pieceFinder, markOf, isFight } from './boardplan.js';
import { paintGround, canvasOf, heightsOf, drawPlan } from './boardpaint.js';
import { packLand, TOP } from './land3d.js';

// The encounters made this way, in the shape storyfights.js gives the adventure's own.
export const ownFights = async () => (await q(sb.from('gm_notes').select('body').eq('campaign_id', S.camp.id).eq('subject_type', 'encounter').like('subject_id', 'board:%'))).flatMap(r => { try { return [{ node: null, scene: 'On the fly', here: false, e: JSON.parse(r.body) }]; } catch { return []; } });
export const forgetFight = id => q(sb.from('gm_notes').delete().eq('campaign_id', S.camp.id).eq('subject_type', 'encounter').eq('subject_id', 'board:' + id));

const COLOR = { npc: '#2f855a', monster: '#9b2c2c' }, FOLDER = 'On the fly - ';

// #/makeboard/<design>: finds the campaign it is for and takes the design to that table.
export async function page(m, code) {
  const text = JSON.stringify(await fromLink(code)), mine = (await q(sb.rpc('my_campaigns'))).filter(c => c.role === 'gm' && c.membership === 'active' && c.status !== 'archived');
  if (!mine.length) throw new Error('Only a Dungeon Master can make boards, and you run no campaign here.');
  const go = id => { sessionStorage.setItem('7ds-board-design', text); location.replace(`#/c/${id}/table`); };
  if (mine.length === 1) return go(mine[0].id);
  m.innerHTML = `<div class="card" style="max-width:480px;margin:24px auto"><h2>Which campaign is this board for?</h2>${mine.map(c => `<button style="width:100%;margin-top:8px" data-camp="${c.id}">${esc(c.name)}</button>`).join('')}</div>`;
  m.querySelectorAll('[data-camp]').forEach(b => b.onclick = () => go(b.dataset.camp));
}

// People have finer figures than scenery needs: use those where there are any.
const finder = models => { const find = pieceFinder(models), byName = new Map(models.map(m => [m.name, m])); return { any: find, person: n => { const m = find(n); return m && byName.get(m.name + ' (detailed)') || m; } }; };

const read = (raw, find) => checkPlan(raw, n => { const m = find.any(n); return m && { name: m.name }; });
const madeBefore = async (raw, boards) => { const mark = await markOf(raw); return boards.find(b => b.map_path?.endsWith(`-${mark}-land.jpg`)); };

// A link clicked in the assistant: nothing to ask. The first time it makes the board, after that it opens the same one.
export async function fromAssistant(text, { models, sizeOf, boards, made }) {
  const raw = readPlan(text), old = await madeBefore(raw, boards); if (old) return made(old.id);
  const find = finder(models), { plan, notes } = read(raw, find), d = dialog(`<h2>${esc(plan.name)}</h2><p role="status" id="dsay">Setting out the board…</p>`);
  try { const id = await makeBoard(plan, raw, find, sizeOf, t => { const s = $('#dsay', d); if (s) s.textContent = t; }); closeDialog(); await made(id); if (notes.length) toast(notes.map(esc).join('<br>'), { ms: 12000 }); }
  catch (x) { closeDialog(); throw x; }
}

// A design pasted in: shown first. made(id) runs once the board is there.
export function designDialog({ models, sizeOf, boards, made }) {
  const d = dialog(`<h2>Board from the GM assistant</h2><div id="dpaste"><p class="note">Press Copy board in your GM assistant, then paste it here.</p>
    <textarea id="dtext" rows="7" aria-label="The board" placeholder="Paste the board here"></textarea></div>
    <div id="dshow" hidden><p class="note" style="margin-top:0" id="dsum"></p><div id="dpic"></div><ul class="note" id="dnotes" style="margin:8px 0 0;padding-left:18px"></ul></div>
    <div class="row end"><span class="note" id="dsay" role="status"></span><span class="spacer"></span><button type="button" id="dno">Cancel</button><button class="primary" id="dmake" disabled>Make this board</button></div>`, { wide: true });
  let raw = null, plan = null, old = null; const find = finder(models), say = t => { const s = $('#dsay', d); if (s) s.textContent = t; };
  $('#dno', d).onclick = () => closeDialog(); $('#dtext', d).focus();
  $('#dtext', d).oninput = async e => {
    if (!e.target.value.trim()) return say('');
    try {
      raw = readPlan(e.target.value); const c = read(raw, find); plan = c.plan; old = await madeBefore(raw, boards); say('');
      const n = plan.people.reduce((k, p) => k + p.at.length, 0);
      $('#dsum', d).textContent = `${plan.name}: ${plan.squares[0]} by ${plan.squares[1]} squares, ${plan.pieces.length} piece${plan.pieces.length === 1 ? '' : 's'} of scenery, ${n} hidden token${n === 1 ? '' : 's'}. Only you see it until you put it on the table.`;
      $('#dnotes', d).innerHTML = [...c.notes, ...(old ? ['You have made this board already.'] : [])].map(x => `<li>${esc(x)}</li>`).join('');
      const cv = drawPlan(plan, 760); cv.style.cssText = 'width:100%;max-height:52vh;object-fit:contain;display:block;border-radius:8px'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'The board from above'); $('#dpic', d).replaceChildren(cv);
      $('#dshow', d).hidden = false; $('#dpaste', d).hidden = true; $('#dmake', d).disabled = false; if (old) $('#dmake', d).textContent = 'Open it';
    } catch (x) { say(x.message); }
  };
  act($('#dmake', d), async () => {
    try { const id = old?.id || await makeBoard(plan, raw, find, sizeOf, say); closeDialog(); await made(id); }
    catch (x) { fail(x); say('The board was not made. Try again.'); }
  });
}

async function makeBoard(plan, raw, find, sizeOf, say) {
  const [W, H] = plan.squares, camp = S.camp.id, toBlob = (cv, type, k) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('The land could not be painted on this device.')), type, k));
  const unsized = [...new Set(plan.pieces.filter(p => !p.size).map(p => p.model))];
  if (unsized.length) { say('Measuring the pieces…'); const sizes = new Map(await Promise.all(unsized.map(async n => [n, await sizeOf(find.any(n))]))); for (const p of plan.pieces) p.size ||= sizes.get(p.model); }
  say('Painting the land…'); await new Promise(r => setTimeout(r, 30));
  const land = paintGround(plan, Math.round(W >= H ? 1600 : 1600 * W / H));
  const file = packLand(await toBlob(canvasOf(land), 'image/jpeg', 0.78), await toBlob(heightsOf(land, TOP), 'image/png'));
  say('Setting out the board…');
  const path = `${camp}/gm/${Date.now().toString(36)}-${uid()}-${await markOf(raw)}-land.jpg`; // (the last part finds the board again when its link is clicked)
  await q(sb.storage.from('files').upload(path, file, { contentType: 'image/jpeg', upsert: false }));
  let id = null;
  try {
    id = (await q(sb.from('vtt_boards').insert({ campaign_id: camp, name: (FOLDER + plan.name).slice(0, 120), map_path: path, grid: W, fog: false, reveals: [] }).select('id').single())).id;
    const spot = (x, y) => ({ board_id: id, campaign_id: camp, x: Math.max(0, Math.min(1, x / W)), y: Math.max(0, Math.min(1, y / H)) }), inside = (v, a, b) => Math.max(a, Math.min(b, v));
    const props = plan.pieces.map(p => ({ ...spot(p.x, p.y), model_id: find.any(p.model).id, size: inside(p.size, 0.1, 200), turn: p.turn, lift: p.lift, solid: p.solid, hidden: !!p.hidden, grid: false, locked: true }));
    const people = plan.people.flatMap(p => p.at.map(([x, y], i) => ({ ...spot(x, y), label: (p.seen_as || p.name) + (p.at.length > 1 ? ` ${i + 1}` : ''), kind: p.kind, color: COLOR[p.kind], size: p.size, hidden: true, model_id: p.model ? find.person(p.model)?.id || null : null })));
    if (plan.party) people.push({ ...spot(...plan.party), label: 'Party start', kind: 'marker', color: '#2b6cb0', size: 1, hidden: true, model_id: null }); // (tabletop.js looks for it when the board goes on the table)
    // An encounter is kept like the adventure's own (content.encounters), but in the DM's notes, by its board.
    const at = ([x, y]) => [x / W, y / H], fight = isFight(plan) && { name: plan.name, text: '', board: { id, path, grid: W, start: plan.party && at(plan.party) },
      foes: plan.people.filter(p => p.stats).map(p => ({ name: p.name, ...(p.seen_as ? { public_name: p.seen_as } : {}), kind: p.kind === 'npc' ? 'ally' : 'monster', count: p.at.length, ...p.stats, at: p.at.map(at), squares: p.size, model: p.model })) };
    if (fight) await q(sb.from('gm_notes').insert({ campaign_id: camp, subject_type: 'encounter', subject_id: 'board:' + id, title: plan.name, body: JSON.stringify(fight) }));
    await Promise.all([props.length && q(sb.from('vtt_props').insert(props)), people.length && q(sb.from('vtt_tokens').insert(people))]);
    return id;
  } catch (x) { // nothing half made is left behind
    if (id) await q(sb.from('vtt_boards').delete().eq('id', id)).catch(() => {}); await sb.storage.from('files').remove([path]).catch(() => {}); throw x;
  }
}
