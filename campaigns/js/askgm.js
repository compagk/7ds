// "Ask GM assist": right-click anything on the campaign site to take it to the GM assistant, together
// with what the campaign holds about it.
// The assistant is a page on claude.ai, and this site can't type into it. So it is all put on the clipboard and the assistant is opened; the DM pastes it
// there. The assistant knows such text by its first line (HEAD), so keep both sides the same.
import { sb, S, $, esc, q, toast } from './core.js';
import { showMenu } from './menu.js';
import { loadNodes, names, plain } from './ways.js';
import { loadSheets } from './party.js';
import { hp, hpMax, ac, rCap } from './rules.js';
import { hasAssistant, openAssistant } from './screenwin.js';

const HEAD = 'From the campaign site';
const MAX = 4000; // characters of the thing itself
const cut = (t, n) => t.length > n ? t.slice(0, n).trimEnd() + '…' : t;
const line = t => String(t || '').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- what was clicked
const LEAVE = 'input,textarea,select,[contenteditable],iframe,canvas,video,#bar,#nav,#vctx,#toasts'; // the browser's own menu is more use here
const BOX = 'li,tr,article,.msg,.gs-card,.card,.statblock,section,details,dialog';
const NAME = '.t,h1,h2,h3,h4,h5,.who,summary';
const DROP = 'button,select,nav,script,style,svg,.row.end,.ways,[hidden]';
// The words of an element as they read on the page, without its buttons. Filled-in boxes count as text.
function words(el) {
  let out = '';
  const walk = n => {
    if (n.nodeType === 3) { out += n.data.replace(/\s+/g, ' '); return; }
    if (n.nodeType !== 1 || n.matches(DROP)) return;
    if (n.matches('input,textarea')) { if (!/^(checkbox|radio|file|hidden|password)$/.test(n.type) && n.value) out += ` ${n.getAttribute('aria-label') || ''} ${n.value} `; return; }
    const block = !/^inline/.test(getComputedStyle(n).display); if (block || n.tagName === 'BR') out += '\n';
    n.childNodes.forEach(walk); if (block) out += '\n';
  };
  walk(el);
  return out.split('\n').map(line).filter(Boolean).join('\n');
}
// The smallest box around the click that has a name of its own, such as a quest, a scene or a message.
function thing(target) {
  const link = target.closest('a[href]'); let box = target.closest(BOX);
  while (box && !box.querySelector(NAME)) box = box.parentElement?.closest(BOX);
  box ||= $('#main');
  const head = box.querySelector(NAME)?.cloneNode(true); head?.querySelectorAll('.tag,button,.note,small,time').forEach(x => x.remove());
  const name = line(link?.textContent) || line(head?.textContent) || document.title.split(' · ')[0];
  const all = words(box), near = target.closest('p,li,tr,blockquote,h2,h3,h4,h5');
  // Of something long, such as a page of a book, the part that was clicked is named as well.
  const spot = all.length > MAX && near && near !== box ? cut(words(near), 1500) : '';
  const ref = /#\/c\/[^/]+\/(?:quests|codex|adventure)\/(?:[a-z]+\/)?([0-9a-f-]{36})$/.exec(link?.getAttribute('href') || '')?.[1];
  return { name: cut(name, 80), text: cut(all, MAX), spot, ref };
}

// ---------------------------------------------------------------- what the campaign knows about it
// Everything the assistant needs to help with the thing: how the campaign stands, and the entries,
// notes, scenes and journal pages that belong to it. The parts are cut to a size that keeps the
// whole well under what the assistant takes in at once.
const of = (t, cols) => sb.from(t).select(cols).eq('campaign_id', S.camp.id);
let got = {}; // kept for a moment, so a second right-click has it at once
function campaign() {
  if (got.id === S.camp.id && Date.now() - got.at < 20e3) return got.all;
  const all = Promise.all([
    q(of('codex', 'id,kind,name,summary,status,data')), q(of('gm_notes', 'subject_type,subject_id,title,body').in('subject_type', ['codex', 'campaign'])),
    loadNodes(), q(of('scene_progress', 'node_id,status,decisions,outcome,discoveries,updated_at').order('updated_at', { ascending: false }).limit(60)),
    q(of('campaign_sessions', 'number,title,starts_at,status,recap,objectives')), q(of('journal_entries', 'title,body,updated_at').eq('status', 'published').order('updated_at', { ascending: false }).limit(60)),
    q(of('encounters', 'id,name,round').eq('status', 'active').order('started_at', { ascending: false }).limit(1)), loadSheets(S.party.filter(p => p.role === 'player' && p.status === 'active'))
  ]);
  got = { id: S.camp.id, at: Date.now(), all }; all.catch(() => { got = {}; });
  return all;
}
const part = (title, body) => body ? `\n## ${title}\n${body}` : '';
const each = (list, f) => list.map(x => `- ${f(x)}`).join('\n');
function sailor(p, d) {
  if (!d) return p.char_name || 'A player without a character yet';
  const ds = (d.disciplines || []).map(x => x.name).join(', '), cs = [...(d.conditions || []), d.exhaustion && `Exhaustion ${d.exhaustion}`].filter(Boolean).join(', ');
  return `${d.name} (${[d.people, 'level ' + d.level, d.crewRole].filter(Boolean).join(', ')}): ${hp(d)}/${hpMax(d)} HP, AC ${ac(d) ?? 'none'}${d.system ? '' : `, Resolve ${d.resolve ?? 0}/${rCap(d)}`}${ds ? `, disciplines ${ds}` : ''}${d.godshard?.bound ? `, Godshard ${d.godshard.relic || d.godshard.domain || ''}` : ''}${cs ? `, ${cs}` : ''}`;
}
function sceneText(n, max) {
  const c = n?.content || {}, names = (l, f) => (l || []).map(f).filter(Boolean).join('; ');
  return cut([c.summary, c.objectives && `Objectives: ${c.objectives}`, c.npcs?.length && `People here: ${names(c.npcs, x => `${x.name}${x.text ? ` (${cut(line(x.text), 200)})` : ''}`)}`, c.secrets && `Secrets: ${c.secrets}`,
    c.checks?.length && `Checks: ${names(c.checks, x => line(`${x.dc ? 'DC ' + x.dc : ''} ${x.skill || ''} ${cut(x.text || '', 120)}`))}`, c.encounters?.length && `Encounters: ${names(c.encounters, x => x.name)}`,
    c.decisions?.length && `Choices: ${names(c.decisions, x => `${x.option}${x.outcome ? ` (${cut(line(x.outcome), 150)})` : ''}`)}`,
    c.cards?.length && `Also here: ${names(c.cards, x => `${x.name}${x.note ? ` (${cut(line(x.note), 200)})` : ''}`)}`, ...(c.notes || []).map(x => `${x.title || 'Note'}: ${cut(line(x.text || ''), 400)}`)].filter(Boolean).join('\n'), max);
}
async function background({ name, text = '', ref, note }) {
  const [codex, notes, nodes, progress, sessions, journal, [fight], sheets] = await campaign();
  const bare = name.replace(/^[^\p{L}\p{N}]+/u, ''), secret = id => notes.find(x => x.subject_type === 'codex' && x.subject_id === id)?.body || '';
  const about = r => [r.summary, ...(r.data?.updates || []).map(u => u.text), secret(r.id)].filter(Boolean).join('\n');
  const same = r => plain(r.name) === plain(bare), self = codex.find(r => r.id === ref) || codex.find(same);
  const [scene, clicked, foes] = await Promise.all([
    S.camp.current_node ? q(sb.from('adventure_nodes').select('id,title,content').eq('id', S.camp.current_node).maybeSingle()) : null,
    ref && nodes.some(n => n.id === ref) && ref !== S.camp.current_node ? q(sb.from('adventure_nodes').select('id,title,content').eq('id', ref).maybeSingle()) : null,
    fight ? q(sb.from('combatants').select('name,hp,hp_max,conditions,defeated').eq('encounter_id', fight.id).order('sort').limit(40)) : []
  ]);
  // Entries named in it, and entries that name it. Its own words come first: they are the closest.
  const words = [text, note, self && about(self)].filter(Boolean).join('\n');
  const near = [...new Set([...codex.filter(r => r !== self && names(words, r.name)), ...codex.filter(r => r !== self && names(about(r), bare))])].slice(0, 10);
  const mine = notes.filter(n => n.subject_type === 'campaign' && (names(n.title + '\n' + n.body, bare))).slice(0, 3), told = journal.filter(j => names(j.title + '\n' + j.body, bare)).slice(0, 3);
  const byDate = sessions.filter(x => x.starts_at).sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at)), last = byDate.find(x => x.recap), next = byDate.filter(x => x.status === 'scheduled').pop();
  const done = progress.filter(p => p.outcome || p.discoveries || p.decisions?.length).slice(0, 5), title = id => nodes.find(n => n.id === id)?.title || 'A scene';
  const quests = codex.filter(r => r.kind === 'quest' && r.status === 'active');
  const crew = S.party.filter(p => p.role === 'player' && p.status === 'active');
  return [
    // The page often shows the entry itself already.
    self && !(self.summary && text.includes(line(self.summary.split('\n')[0]))) && part(`The campaign's entry for ${self.name} (${self.kind}${self.status ? ', ' + self.status : ''})`, cut([self.summary, secret(self.id) && `GM notes: ${secret(self.id)}`].filter(Boolean).join('\n'), MAX)),
    part(`Scene: ${clicked?.title}`, clicked && sceneText(clicked, 3000)),
    part('Connected to it', each(near, r => `${r.name} (${r.kind}${r.status ? ', ' + r.status : ''}): ${cut(line(r.summary), 350)}${secret(r.id) ? ` GM notes: ${cut(line(secret(r.id)), 250)}` : ''}`)),
    part('GM notes that mention it', each(mine, n => `${n.title}: ${cut(line(n.body), 700)}`)),
    part('Journal entries that mention it', each(told, j => `${j.title}: ${cut(line(j.body), 400)}`)),
    part('The crew', each(crew, p => sailor(p, sheets.get(p.user_id)))),
    fight && part(`Fight under way: ${fight.name}, round ${fight.round}`, each(foes, c => `${c.name}${c.defeated ? ' (defeated)' : c.hp != null ? ` ${c.hp}/${c.hp_max ?? '?'} HP` : ''}${c.conditions?.length ? ' ' + c.conditions.join(', ') : ''}`)),
    scene && part(`Current scene: ${scene.title}`, sceneText(scene, 2500) || '(nothing written)'),
    part('What happened in play', each(done, p => `${title(p.node_id)}: ${cut(line([...(p.decisions || []).map(x => x.text), p.outcome, p.discoveries && `Learned: ${p.discoveries}`].filter(Boolean).join('. ')), 400)}`)),
    last && part(`Last recap: session ${last.number || ''} ${last.title}`, cut(last.recap, 1500)),
    next && part('Next session', line(`${next.title} ${next.objectives && `Goals: ${cut(next.objectives, 400)}`}`)),
    part('Active quests', quests.length ? cut(quests.map(r => r.name).join('; '), 600) : '')
  ].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------- the menu item
const quick = p => Promise.race([p.catch(e => { console.warn('ask:', e); return ''; }), new Promise(r => setTimeout(r, 2500, ''))]); // a browser allows copying only shortly after a click
// about: { name, text, spot, ref } from the page, or { name, note } for something on the map.
// The facts are fetched while the menu is open, so the click itself can copy at once.
export function askItem(about) {
  const facts = quick(background(about));
  return { label: '🧙 Ask GM assist', run: () => take(about, facts) };
}
// Asks for something straight away: `ask` is the question, which the assistant puts in its box.
export const askFor = about => take(about, quick(background(about)));
async function take(about, facts) {
  const more = await facts;
  const text = [HEAD, `Campaign: ${S.camp.name}`, `About: ${about.name}`, about.ask && `Ask: ${line(about.ask)}`, about.text && `Page: ${line(document.title)}`, '', about.note, about.text, about.spot && `The GM pointed at this part:\n${about.spot}`, more].filter(x => x || x === '').join('\n');
  await copy(text);
  toast(`${more ? '' : 'The campaign details could not be added in time. '}Copied “${esc(about.name)}”${more ? ' and what the campaign knows about it' : ''}. Now click the box in the GM assistant and press <b>${/Mac/.test(navigator.platform) ? 'Command' : 'Control'} + V</b> to bring it in.`, { ms: 12000 });
  await openAssistant('ask');
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch { throw new Error('Your browser did not allow copying. Allow the clipboard for this site, then try again.'); }
}

export function watchAsk() {
  // On a Mac a right-click also selects the word under it. Only what was selected before counts.
  let before = '';
  addEventListener('pointerdown', () => { const s = getSelection(); before = s.isCollapsed ? '' : s.toString().trim(); }, true);
  document.addEventListener('contextmenu', e => {
    // Shift + right-click always gives the browser's own menu; so does a finger held on the page.
    if (e.defaultPrevented || e.shiftKey || e.pointerType === 'touch' || !S.camp || !hasAssistant() || e.target.closest(LEAVE)) return;
    const s = getSelection(), picked = before && !s.isCollapsed && s.toString().trim() === before && s.containsNode(e.target, true) ? before : '';
    const t = thing(e.target), link = e.target.closest('a[href]');
    if (!t.text && !picked) return;
    e.preventDefault();
    const about = picked ? { name: cut(line(picked), 80), text: `${cut(picked, MAX)}\n\nIt is part of “${t.name}”:\n${cut(t.text, 1500)}` } : t;
    showMenu(e.clientX, e.clientY, about.name, [askItem(about),
      ...(picked ? [{ label: 'Copy', run: () => copy(picked) }] : []),
      ...(link ? [{ label: 'Open in a new tab', run: () => { open(link.href, '_blank', 'noopener'); } }, { label: 'Copy link', run: () => copy(link.href) }] : [])]);
  });
}
