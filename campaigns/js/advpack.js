// Whole adventures in one go: #/c/<id>/adventure/upload takes an adventure file (.zip), a written document
// or a pile of files, shows what was found, and puts everything where it belongs; adventure/save makes such
// a file from what is in the campaign, to keep or to give to another GM. What a file may hold is decided in
// advmodel.js, how a document is read in advdoc.js. Everything arrives for the DM's eyes only.
import { holds } from './fresh.js';
import { sb, S, $, $$, esc, q, toast, fail, act, dialog, confirmBox, route, uid, tell } from './core.js';
import { FORMAT, checkPack, relink, pagesToKeys, filesIn, matchParts, markOf, tidyContent, partSays, groupOf } from './advmodel.js';
import { readZip, writeZip } from './zipfile.js';
import { GROUPS, summary } from './brewmodel.js';

const DOC = /\.(docx|pdf|txt|md|markdown)$/i, KEEP = /\.(png|jpe?g|webp|gif|pdf|glb)$/i, TYPE = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', glb: 'model/gltf-binary' };
const MAX = 25 * 1024 * 1024, ALL = 500e6, MUCH = 100e6;
const typeOf = n => TYPE[n.split('.').pop().toLowerCase()], size = n => n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB', many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const CODEX = { quest: ['📜', 'quest'], npc: ['🧑', 'NPC'], faction: ['🏴', 'faction'], location: ['🏝', 'place'], event: ['🌊', 'event'], item: ['💎', 'item'], lore: ['📚', 'lore'] };
// Every row, also when there are more than the server hands out at once.
async function all(table, cols, more = x => x) { const out = []; for (let i = 0; ; i += 1000) { const r = await q(more(sb.from(table).select(cols).eq('campaign_id', S.camp.id)).order('id').range(i, i + 999)); out.push(...r); if (r.length < 1000) return out; } }
// What a part says, whatever its links are called here: tells whether two copies differ.
const says = (title, content) => markOf(title, relink(tidyContent(content), { node: () => null, board: () => null, file: () => 'file' }));
async function crowd(list, fn, n = 4) { let i = 0; const one = async () => { while (i < list.length) await fn(list[i++]); }; await Promise.all(Array.from({ length: n }, one)); }
const stay = e => e.preventDefault();

let draft = null; // { cid, name, sources, pack, notes, files, here, where, off, mine }
holds.add(() => !!draft);
export async function page(m, what, id) {
  if (what === 'save') return savePage(m, id);
  return draft?.cid === S.camp.id ? checkPage(m) : uploadPage(m);
}

// ---------------------------------------------------------------- choosing files
function uploadPage(m) {
  m.innerHTML = `<div class="pagehead"><div><p><a href="${route('adventure')}">← Adventure guide</a></p><h1>Upload an adventure</h1><p>One upload fills the whole campaign: chapters and scenes, fights, people, quests, handouts, maps and 3D models. You check everything first, and players see nothing until you share it.</p></div></div>
   <div class="cols"><div><section class="card"><h2>Choose your files</h2><label class="hb-drop"><input type="file" id="apfile" multiple accept=".zip,.json,.docx,.pdf,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.glb"><b>📦 Choose files, or drop them here</b><span class="note">An adventure file (.zip), or a Word, PDF or text document together with its pictures, maps and .glb models.</span></label>
     <div class="row" style="margin-top:10px"><button id="apfolder">📁 Choose a whole folder</button><input type="file" id="apdir" webkitdirectory hidden><span class="note" id="apread" role="status"></span></div></section>
    <section class="card"><h2>Or paste the text</h2><textarea id="appaste" rows="7" aria-label="The adventure’s text" placeholder="# The Lighthouse at Gull Rock&#10;## Chapter 1: The Dark Lamp&#10;### The Empty Pier …"></textarea><div class="row end" style="margin-top:8px"><button class="primary" id="apsort">Read this text</button></div></section></div>
   <div><section class="card"><h2>Writing it as a document</h2><p>The site reads your headings. Start from the example and replace its text with yours:</p><div class="row"><button class="primary" id="apword">⬇ Example for Word</button><button id="apmd">⬇ Example as text</button></div>
     <ul class="hb-tips"><li>Chapters and scenes are headings, with scenes one level smaller.</li><li>Inside a scene, small headings say what is what: Read aloud, Checks, People, Decisions, Treasure, GM notes, and Encounter with its name.</li><li>Quests, NPCs, Factions, Items and Creatures go under headings of their own at the end.</li><li>A picture named after a scene goes with that scene. One with “map” in its name also becomes a board, and “24x18” in the name sets its squares.</li></ul></section>
    <section class="card"><h2>Loose notes?</h2><p>Any AI chat can put them in order first. Copy these instructions, add your notes at the end, and paste the answer here.</p><button id="apprompt">📋 Copy the instructions</button></section></div></div>`;
  const st = $('#apread', m), read = async (list, name) => {
    if (!list.length) return; st.textContent = 'Reading…';
    try { const d = await understand(list, name, t => { st.textContent = t; }); if (!m.isConnected || !st.isConnected) return; draft = d; await checkPage(m); } catch (x) { st.textContent = ''; fail(x); }
  };
  wireDrop(m, read);
  act($('#apsort', m), async () => { const t = $('#appaste', m).value; if (!t.trim()) throw new Error('Paste some text first.'); await read([new File([t], 'Adventure.md')]); });
  const doc = () => import('./advdoc.js');
  act($('#apword', m), async () => download(await writeZip((await doc()).exampleDocx(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'Example adventure.docx'));
  act($('#apmd', m), async () => download(new Blob([(await doc()).exampleText()], { type: 'text/markdown' }), 'Example adventure.md'));
  act($('#apprompt', m), async () => { const t = (await doc()).TIDY_ADVENTURE; try { await navigator.clipboard.writeText(t); toast('Copied. Paste it into the chat and add your notes at the end.'); } catch { dialog(`<h2>Instructions</h2><textarea rows="14" readonly>${esc(t)}</textarea><div class="row end"><button onclick="this.closest('dialog').close()">Done</button></div>`); } });
}
function wireDrop(m, read) {
  const drop = $('.hb-drop', m), take = e => { const l = [...e.target.files]; e.target.value = ''; read(l); };
  $('#apfile', m).onchange = take; const dir = $('#apdir', m); if (dir) { dir.onchange = take; $('#apfolder', m).onclick = () => dir.click(); }
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = async e => {
    e.preventDefault(); drop.classList.remove('over'); const out = [], tops = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean), loose = [...e.dataTransfer.files];
    if (!tops.some(x => x.isDirectory)) return read(loose);
    const walk = async x => { if (x.isFile) out.push(await new Promise((ok, no) => x.file(ok, no))); else { const r = x.createReader(); for (;;) { const l = await new Promise((ok, no) => r.readEntries(ok, no)); if (!l.length) break; for (const y of l) await walk(y); } } };
    try { for (const x of tops) await walk(x); await read(out); } catch (x) { fail(x); }
  };
}
export function download(blob, name) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

// Files as the GM has them → a draft: one checked adventure file, whatever it was made from.
async function understand(sources, name, say = () => {}) {
  const loose = [], notes = [], odd = [];
  for (const f of sources) {
    if (/\.zip$/i.test(f.name)) { say(`Opening ${f.name}…`); loose.push(...(await readZip(f)).map(e => ({ ...e, zip: f.name }))); }
    else if (!/^(\.|Thumbs\.db$|desktop\.ini$)/.test(f.name)) loose.push({ name: f.webkitRelativePath || f.name, size: f.size, blob: async type => type ? new Blob([f], { type }) : f });
  }
  const packs = loose.filter(e => /(^|\/)[^/]*\.json$/i.test(e.name)), main = packs.find(e => /(^|\/)adventure\.json$/i.test(e.name)) || packs[0], files = new Map();
  let raw;
  if (main) {
    if (packs.length > 1) notes.push(`Only one adventure is read at a time: ${main.name.split('/').pop()}.`);
    if (main.size > 30e6) throw new Error('This adventure file is too big to read.');
    try { raw = JSON.parse(await (await main.blob()).text()); } catch { throw new Error(`“${main.name.split('/').pop()}” can’t be read. It may be cut short.`); }
    const base = main.name.replace(/[^/]*$/, ''); for (const e of loose) if (e !== main && e.name.startsWith(base) && KEEP.test(e.name)) files.set(e.name.slice(base.length), e);
  } else {
    // Beside a Word or text document, a PDF is a handout; alone, it is the adventure.
    const docs = loose.filter(e => DOC.test(e.name)), written = docs.filter(e => !/\.pdf$/i.test(e.name)), texts = (written.length ? written : docs.filter(e => !/handout|\bmaps?\b|letter|player/i.test(e.name))).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const { readAdventure, linesOfText } = await import('./advdoc.js'), { readDocument } = await import('./brewdoc.js'), lines = []; let pdfs = false;
    for (const e of loose) if (!texts.includes(e)) { if (!KEEP.test(e.name)) { odd.push(e.name.split('/').pop()); continue; } let n = 'files/' + e.name.split('/').pop(), i = 2; while (files.has(n)) n = `files/${i++}-${e.name.split('/').pop()}`; files.set(n, e); }
    const own = [...files.keys()];
    for (const e of texts) {
      const short = e.name.split('/').pop(); say(`Reading ${short}…`); const file = new File([await e.blob()], short); let l;
      if (/\.docx$/i.test(short)) {
        const media = new Map((await readZip(file)).filter(x => /^word\/media\//.test(x.name)).map(x => [x.name.slice(5), x])); let left = 0;
        l = await readDocument(file, to => { const x = media.get(to.replace(/^\/?(word\/)?/, '')); if (!x) return null; if (!/\.(png|jpe?g|webp|gif)$/i.test(to)) { left++; return null; } const n = `files/${texts.indexOf(e) + 1}-${to.split('/').pop()}`; files.set(n, x); return n; });
        if (left) notes.push(`${many(left, 'drawing')} in ${short} can’t be used. Add ${left === 1 ? 'it' : 'them'} as PNG or JPG files.`);
      } else if (/\.pdf$/i.test(short)) { l = await readDocument(file); pdfs = true; } else l = linesOfText(await file.text());
      if (texts.length > 1) { lines.push({ t: short.replace(/\.[^.]+$/, '').replace(/_/g, ' '), h: 1 }); l = l.map(x => x.h ? { ...x, h: x.h + 1 } : x); }
      lines.push(...l, { t: '', h: 0 });
    }
    if (!texts.length && !files.size) throw new Error('There is nothing here the site can use. Choose an adventure file, a document, pictures or .glb models.');
    if (pdfs) notes.push('Pictures inside a PDF can’t be taken out. Add them as separate files if you want them here.');
    const r = readAdventure(lines, { name: name || (texts.length === 1 ? texts[0].name.split('/').pop() : loose[0].name.split('/')[0]), files: own }); raw = r.pack; notes.push(...r.notes);
    if (texts.length && !raw.parts.length) throw new Error('No scenes were found. Give each scene a heading of its own, as in the example, and try again.');
  }
  const heavy = new Set([...files].filter(([, e]) => e.size > MAX).map(([n]) => n)); if (heavy.size) notes.push(`Over 25 MB, so left out: ${[...heavy].map(n => n.split('/').pop()).join(', ')}.`);
  if (odd.length) notes.push(`Not used: ${odd.slice(0, 6).join(', ')}${odd.length > 6 ? ' …' : ''}.`);
  const c = checkPack(raw, n => files.has(n) && !heavy.has(n) && KEEP.test(n)), pack = c.pack;
  pagesToKeys(pack.parts);
  for (const p of pack.parts) for (const x of p.content.maps || []) if (files.has(x.file_path)) x.bytes = files.get(x.file_path).size;
  for (const x of pack.models) x.bytes ||= files.get(x.file).size;
  if (!GROUP.some(g => list(pack, g).length)) throw new Error('This adventure file is empty.');
  return look({ cid: S.camp.id, sources, pack, notes: [...notes, ...c.notes], files, off: new Set(), mine: false });
}

// ---------------------------------------------------------------- what is here already
const GROUP = ['parts', 'codex', 'creatures', 'homebrew', 'handouts', 'boards', 'models'], list = (pack, g) => pack[g];
async function look(d) {
  const [nodes, codex, monsters, brew, handouts, boards, models, lent] = await Promise.all([all('adventure_nodes', 'id,parent_id,kind,title,sort,content'), all('codex', 'id,kind,name'), all('monsters', 'id,name,data'), all('homebrew', 'id,kind,name'), all('handouts', 'id,title,file_path'), all('vtt_boards', 'id,name,map_path,grid'), all('vtt_models', 'id,name,bytes,path'), q(sb.rpc('shared_models', { p_campaign: S.camp.id })).catch(() => [])]);
  d.here = { nodes: nodes.map(n => ({ ...n, pack: n.content?.pack || null })).sort((a, b) => a.sort - b.sort), codex, monsters, brew, handouts, boards, models, lent }; // (lent: the models every GM may use; the server gives the campaign its own row when a piece uses one)
  d.match = matchParts(d.pack, d.here.nodes);
  d.where ||= d.match.size ? 'update' : 'new';
  return sortOut(d);
}
// For each thing in the file: new, or what happens because something like it is here.
function sortOut(d) {
  const { pack, here } = d, up = d.where === 'update', low = t => t.toLowerCase(), S1 = (l, f) => new Set(l.map(f));
  d.state = new Map(); const set = (x, s) => d.state.set(x, s);
  for (const p of pack.parts) {
    const n = up && d.match.get(p.key); if (!n) { set(p, 'new'); continue; }
    const now = says(n.title, n.content), next = says(p.title, p.content), base = n.pack?.h || p.was; set(p, now === next ? 'same' : base && base === now ? 'update' : 'mine');
  }
  const cx = S1(here.codex, c => c.kind + '|' + low(c.name)), hb = S1(here.brew, c => c.kind + '|' + low(c.name)), mon = new Map(here.monsters.map(c => [low(c.name), c])), ht = S1(here.handouts, h => low(h.title)), hp = S1(here.handouts, h => h.file_path), bd = new Map(here.boards.map(b => [low(b.name), b]));
  for (const x of pack.codex) set(x, cx.has(x.kind + '|' + low(x.name)) ? 'have' : 'new');
  for (const x of pack.creatures) { const h = mon.get(low(x.name)); set(x, h && (up || markOf('', { ...h.data, pic: undefined }) === markOf('', { ...x.data, pic: undefined })) ? 'have' : 'new'); }
  for (const x of pack.homebrew) set(x, hb.has(x.kind + '|' + low(x.name)) ? 'have' : 'new');
  for (const x of pack.handouts) set(x, (x.file?.startsWith('lib:') && hp.has(x.file)) || (up && ht.has(low(x.title))) ? 'have' : 'new');
  for (const x of pack.boards) set(x, up && bd.has(low(x.name)) ? 'have' : 'new');
  for (const x of pack.models) set(x, here.models.some(h => h.name === x.name && (+h.bytes === x.bytes || /\.slim\.glb$/.test(h.path))) || here.lent.some(h => h.name === x.name && +h.bytes === x.bytes) ? 'have' : 'new');
  return d;
}
const goes = (d, x) => !d.off.has(x) && ['new', 'update', ...(d.mine ? ['mine'] : [])].includes(d.state.get(x));
// The files that what is ticked needs.
function needed(d) {
  const out = new Set(), add = f => { if (f?.startsWith('files/')) out.add(f); }, { pack } = d;
  for (const p of pack.parts) if (goes(d, p)) filesIn(p.content).forEach(add);
  for (const h of pack.handouts) if (goes(d, h)) add(h.file); for (const h of pack.homebrew) if (goes(d, h)) add(h.data.pic); for (const c of pack.creatures) if (goes(d, c)) add(c.data.pic); for (const b of pack.boards) if (goes(d, b)) add(b.map); for (const x of pack.models) if (goes(d, x)) add(x.file);
  return out;
}

async function checkPage(m) {
  const d = draft, { pack } = d, tops = d.here.nodes.filter(n => !n.parent_id && n.kind === 'adventure');
  const TAG = { have: '<span class="tag">already here</span>', same: '<span class="tag">no change</span>', update: '<span class="tag blue">changed</span>', mine: '<span class="tag warn">edited here</span>', new: '' };
  const draw = () => {
    const root = pack.parts[0], open = new Set($$('details[data-g][open]', m).map(x => x.dataset.g)), first = !$('#apadd', m), want = needed(d), heavy = [...want].reduce((a, f) => a + d.files.get(f).size, 0);
    const row = (x, main, note = '', deep = 0) => { const s = d.state.get(x), can = ['new', 'update'].includes(s) || (s === 'mine' && d.mine), i = d.rows.push(x) - 1; return `<li class="${goes(d, x) ? '' : 'off'}" style="${deep ? `padding-left:${deep * 22}px` : ''}"><input type="checkbox" data-x="${i}" ${goes(d, x) ? 'checked' : ''} ${can ? '' : 'disabled'} aria-label="Add ${esc(x.title || x.name)}"><div class="main"><div class="t">${main} ${TAG[s]}</div>${note ? `<div class="note">${note}</div>` : ''}</div></li>`; };
    d.rows = [];
    const box = (g, icon, title, items, rows) => items.length ? `<details class="card x" data-g="${g}" ${first ? (g === 'parts' ? 'open' : '') : open.has(g) ? 'open' : ''}><summary><b>${icon} ${title}</b> <span class="note">${items.filter(x => goes(d, x)).length} of ${items.length}</span></summary><ul class="list hb-check">${rows()}</ul></details>` : '';
    const edited = pack.parts.filter(p => d.state.get(p) === 'mine').length, kept = d.where === 'update' && root ? (() => { const has = new Set([...d.match.values()].map(n => n.id)), top = d.match.get(root.key)?.id, under = id => d.here.nodes.filter(n => n.parent_id === id).flatMap(n => [n, ...under(n.id)]); return top ? under(top).filter(n => !has.has(n.id)).length : 0; })() : 0;
    const n = GROUP.reduce((a, g) => a + pack[g].filter(x => goes(d, x)).length, 0), scenes = pack.parts.filter(p => p.kind === 'scene').length, fights = pack.parts.reduce((a, p) => a + (p.content.encounters?.length || 0), 0);
    const missing = pack.wants.filter(w => ![...d.here.models, ...d.here.lent].some(x => x.name === w));
    m.innerHTML = `<div class="pagehead"><div><p><a href="${route('adventure')}">← Adventure guide</a></p><h1>Check what was found</h1><p><b>${esc(pack.title)}</b>: ${[scenes && many(scenes, 'scene'), fights && many(fights, 'fight'), pack.codex.length && many(pack.codex.length, 'entry on quests, people and places', 'entries on quests, people and places'), pack.handouts.length && many(pack.handouts.length, 'handout'), pack.boards.length && many(pack.boards.length, 'board')].filter(Boolean).join(', ') || 'files only'}. Nothing has been saved yet.</p></div>
      <div class="row"><button id="apcancel">Start over</button><button class="primary" id="apadd" ${n ? '' : 'disabled'}>${d.where === 'update' ? 'Update the campaign' : 'Add to the campaign'}</button></div></div>
     ${d.notes.length || missing.length ? `<div class="tip"><ul style="margin:0;padding-left:18px">${d.notes.map(x => `<li>${esc(x)}</li>`).join('')}${missing.length ? `<li>These 3D models are not in the file or the campaign, so their pieces are left out: ${esc(missing.slice(0, 8).join(', '))}${missing.length > 8 ? ' …' : ''}.</li>` : ''}</ul></div>` : ''}
     ${root && (d.match.size || tops.length) ? `<section class="card"><h2>Where does it go?</h2><div class="ap-where">
       ${d.match.size ? `<label><input type="radio" name="apw" value="update" ${d.where === 'update' ? 'checked' : ''}> <span><b>Update “${esc((d.match.get(root.key) || tops[0])?.title || pack.title)}”</b>, which is here already. Your progress in it stays.</span></label>` : ''}
       <label><input type="radio" name="apw" value="new" ${d.where === 'new' ? 'checked' : ''}> <span><b>A new adventure</b> beside what is in the guide</span></label>
       ${tops.map(t => `<label><input type="radio" name="apw" value="${t.id}" ${d.where === t.id ? 'checked' : ''}> <span><b>More of “${esc(t.title)}”</b>: its chapters go after the ones that are there</span></label>`).join('')}</div>
       ${edited ? `<label class="ap-mine"><input type="checkbox" id="apmine" ${d.mine ? 'checked' : ''}> <span>Also replace ${many(edited, 'part')} marked “edited here”. Otherwise your own version stays.</span></label>` : ''}${kept ? `<p class="note">${many(kept, 'part')} of the adventure here ${kept === 1 ? 'is' : 'are'} not in this file. ${kept === 1 ? 'It stays' : 'They stay'} as ${kept === 1 ? 'it is' : 'they are'}.</p>` : ''}</section>` : ''}
     ${box('parts', '🗺', 'The adventure guide', pack.parts, () => pack.parts.map(p => row(p, esc(p.title), `${p.kind === 'scene' ? '' : p.kind[0].toUpperCase() + p.kind.slice(1)}${partSays(p.content) ? (p.kind === 'scene' ? '' : ' · ') + esc(partSays(p.content)) : p.kind === 'scene' && !p.content.summary && !p.content.html && !p.content.body ? '<span class="hb-miss">⚠ nothing under this heading</span>' : ''}`, p.depth)).join(''))}
     ${box('codex', '📜', 'Quests, people and places', pack.codex, () => pack.codex.map(c => row(c, `${CODEX[c.kind][0]} ${esc(c.name)}`, `${CODEX[c.kind][1]}${c.summary ? ' · ' + esc(c.summary.replace(/\s+/g, ' ').slice(0, 140)) : ''}`)).join(''))}
     ${box('creatures', '🐙', 'Creatures and stat blocks', pack.creatures, () => pack.creatures.map(c => row(c, esc(c.name), esc(summary(groupOf(c), c.data)))).join(''))}
     ${box('homebrew', '🧪', 'Items and abilities', pack.homebrew, () => pack.homebrew.map(c => row(c, `${GROUPS[c.kind].icon} ${esc(c.name)}`, esc(summary(c.kind, c.data)))).join(''))}
     ${box('handouts', '🖼', 'Handouts and maps', pack.handouts, () => pack.handouts.map(h => row(h, esc(h.title), h.kind === 'text' ? 'text' : h.kind === 'map' ? 'map' : 'picture')).join(''))}
     ${box('boards', '⚓', 'Boards for the table', pack.boards, () => pack.boards.map(b => row(b, esc(b.name), [b.grid ? `${b.grid} squares across` : 'no squares yet', b.props.length && many(b.props.length, 'piece') + ' of scenery', b.tokens.length && many(b.tokens.length, 'token')].filter(Boolean).join(' · '))).join(''))}
     ${box('models', '🧊', '3D models', pack.models, () => pack.models.map(x => row(x, esc(x.name), size(x.bytes))).join(''))}
     ${want.size ? `<p class="note ${heavy > MUCH ? 'hb-miss' : ''}">${many(want.size, 'file')} to upload, ${size(heavy)}.${heavy > MUCH ? ' That is a lot of the space all campaigns on this site share. Untick models or boards you don’t need.' : ''}</p>` : ''}<p class="note" id="apsay" role="status"></p>`;
    act($('#apcancel', m), async () => { if (!await confirmBox('Leave this adventure out and choose other files? Nothing has been saved.', 'Start over')) return; draft = null; uploadPage(m); });
    act($('#apadd', m), async () => {
      if (heavy > ALL) throw new Error('This is over 500 MB. Untick some models or boards first.');
      const lock = $$('input,button', m); lock.forEach(x => { x.disabled = true; });
      try { const done = await install(d, t => { const s = $('#apsay', m); if (s) s.textContent = t; $('#apadd', m) && ($('#apadd', m).textContent = t); }); draft = null; donePage(m, done); } catch (x) { if (m.isConnected && draft === d) draw(); throw x; }
    });
    $$('[name=apw]', m).forEach(r => { r.onchange = () => { d.where = r.value; d.mine = false; sortOut(d); draw(); $(`[name=apw][value="${r.value}"]`, m)?.focus(); }; });
    if ($('#apmine', m)) $('#apmine', m).onchange = e => { d.mine = e.target.checked; draw(); };
    $$('[data-x]', m).forEach(b => { b.onchange = () => {
      const x = d.rows[+b.dataset.x], put = y => b.checked ? d.off.delete(y) : d.off.add(y); put(x);
      if (x.key && pack.parts.includes(x)) { const kids = k => pack.parts.filter(p => p.parent === k).forEach(p => { put(p); kids(p.key); }); kids(x.key); if (b.checked) for (let p = x; (p = pack.parts.find(y => y.key === p.parent));) d.off.delete(p); }
      const i = b.dataset.x, y = scrollY; draw(); scrollTo(0, y); $(`[data-x="${i}"]`, m)?.focus({ preventScroll: true });
    }; });
  };
  draw();
}

// ---------------------------------------------------------------- putting it in the campaign
async function install(d, say) {
  const { pack, here } = d, cid = S.camp.id, made = [], paths = [], before = [], id = () => crypto.randomUUID(), up = d.where === 'update', low = t => t.toLowerCase();
  const undo = async () => {
    for (const n of before) await q(sb.from('adventure_nodes').update({ title: n.title, content: n.content }).eq('id', n.id));
    for (const [table, ids] of [...made].reverse()) await q(sb.from(table).delete().eq('campaign_id', cid).in('id', ids));
    for (let i = 0; i < paths.length; i += 100) await q(sb.storage.from('files').remove(paths.slice(i, i + 100)));
  };
  const insert = async (table, rows) => { for (let i = 0; i < rows.length; i += 50) { const part = rows.slice(i, i + 50); made.push([table, part.map(r => r.id)]); await q(sb.from(table).insert(part, { defaultToNull: false })); } };
  addEventListener('beforeunload', stay);
  try {
    // Files first. A name keeps the endings the tabletop goes by (a painted land, a light model).
    const want = [...needed(d)], at = new Map(), kept = new Map(); let n = 0; const sizes = new Map(pack.models.map(x => [x.file, x]));
    for (const p of pack.parts) for (const x of (up && d.match.get(p.key)?.content?.maps) || []) if (x.bytes && x.file_path) kept.set(x.label + '|' + x.bytes, x.file_path); // the same picture as last time
    for (const p of pack.parts) for (const x of p.content.maps || []) { const k = kept.get(x.label + '|' + x.bytes); if (k) at.set(x.file_path, k); }
    await crowd(want.filter(f => !at.has(f)), async f => {
      say(`Uploading ${++n} of ${want.length}…`);
      const e = d.files.get(f), type = typeOf(f); let end = /(-[0-9a-f]{12}-land\.jpg|-land\.jpg|\.slim\.glb|\.[a-z0-9]+)$/i.exec(f)[0].toLowerCase(), body = await e.blob(type); if (body.type !== type) body = new Blob([body], { type });
      if (type === TYPE.glb) {
        if (await body.slice(0, 4).text() !== 'glTF') throw new Error(`“${f.split('/').pop()}” is not a .glb model.`);
        if (end !== '.slim.glb') { const light = await (await import('./tabletop.js')).lighter(await body.arrayBuffer()); if (light) { body = new Blob([light], { type }); end = '.slim.glb'; } if (sizes.has(f)) sizes.get(f).stored = body.size; }
      }
      const path = `${cid}/gm/adv-${Date.now().toString(36)}-${uid()}${end}`;
      await q(sb.storage.from('files').upload(path, body, { contentType: type, upsert: false })); paths.push(path); at.set(f, path);
    });
    const file = f => !f ? null : f.startsWith('files/') ? at.get(f) || null : f;
    say('Adding everything…');

    const newModels = pack.models.filter(x => goes(d, x)).map(x => ({ id: id(), campaign_id: cid, name: x.name, path: file(x.file), bytes: x.stored || x.bytes }));
    await insert('vtt_models', newModels); const model = new Map([...here.lent, ...here.models, ...newModels].map(x => [x.name, x.id]));
    await insert('codex', pack.codex.filter(x => goes(d, x)).map(x => ({ id: id(), campaign_id: cid, ...x, audience: 'gm', audience_users: [] })));
    await insert('monsters', pack.creatures.filter(x => goes(d, x)).map(x => ({ id: id(), campaign_id: cid, ...x, data: x.data.pic ? { ...x.data, pic: file(x.data.pic) } : x.data })));
    await insert('homebrew', pack.homebrew.filter(x => goes(d, x)).map(x => ({ id: id(), campaign_id: cid, ...x, data: x.data.pic ? { ...x.data, pic: file(x.data.pic) } : x.data })));
    await insert('handouts', pack.handouts.filter(x => goes(d, x)).map(x => ({ id: id(), campaign_id: cid, title: x.title, kind: x.kind, body: x.body, file_path: file(x.file), rotation: x.rotation, audience: 'gm', audience_users: [] })));

    const boards = pack.boards.filter(x => goes(d, x)), board = new Map(boards.map(b => [b.key, id()]));
    if (up) for (const b of pack.boards) if (!board.has(b.key)) { const h = here.boards.find(x => low(x.name) === low(b.name)); if (h) board.set(b.key, h.id); }
    await insert('vtt_boards', boards.map(b => ({ id: board.get(b.key), campaign_id: cid, name: b.name, map_path: file(b.map), grid: b.grid, fog: b.fog, reveals: [], crop: b.crop, rotation: b.rotation })));
    await insert('vtt_props', boards.flatMap(b => b.props.filter(p => model.has(p.model)).map(({ model: name, link, ...p }) => ({ id: id(), campaign_id: cid, board_id: board.get(b.key), ...p, model_id: model.get(name), link_board: board.get(link) || null }))));
    const turns = !(await sb.from('vtt_tokens').select('turn').limit(1)).error; // (a column the database may not have yet)
    await insert('vtt_tokens', boards.flatMap(b => b.tokens.map(({ model: name, turn, ...t }) => ({ id: id(), campaign_id: cid, board_id: board.get(b.key), ...t, ...(turns ? { turn } : {}), model_id: model.get(name) || null }))));
    await insert('gm_notes', boards.filter(b => b.fight).map(b => ({ id: id(), campaign_id: cid, subject_type: 'encounter', subject_id: 'board:' + board.get(b.key), title: b.fight.name.slice(0, 160), body: JSON.stringify({ ...b.fight, board: { id: board.get(b.key), path: file(b.map), grid: b.grid, start: b.start } }) })));

    // The guide last, chapters before their scenes, so nobody opens it half done.
    const node = new Map(), under = ![null, 'new', 'update'].includes(d.where) ? d.where : null, root = pack.parts[0];
    if (up) for (const [k, n] of d.match) node.set(k, n.id);
    const parts = pack.parts.filter(p => goes(d, p) && !(under && p === root)); for (const p of parts) if (!node.has(p.key)) node.set(p.key, id());
    const top = under || (up && root && (node.get(root.key) || here.nodes.find(n => pack.parts.some(p => p.parent === root.key && node.get(p.key) === n.id))?.parent_id)) || null;
    const parentOf = p => { for (let k = p.parent; k; k = pack.parts.find(x => x.key === k)?.parent) { if (k === root.key) return node.get(k) || top; if (node.has(k)) return node.get(k); } return null; };
    const ends = new Map(), last = pid => { if (!ends.has(pid)) ends.set(pid, Math.max(-1, ...here.nodes.filter(n => (n.parent_id || null) === pid).map(n => n.sort)) + 1); return ends.get(pid); };
    const boardsHere = new Map(here.boards.map(b => [b.id, b])), rows = [], links = { node: k => node.get(k) || null, board: k => board.get(k) || null, file };
    for (const p of parts) {
      const content = relink(p.content, links), old = up && d.match.get(p.key); content.pack = { id: pack.id, key: p.key, h: says(p.title, p.content) };
      for (const x of [...content.encounters || [], ...content.run?.steps || []]) { const b = x.board?.id && boardsHere.get(x.board.id); if (b?.map_path) x.board.path = b.map_path; } // (a board that was here keeps its own picture)
      if (old) { before.push(old); await q(sb.from('adventure_nodes').update({ title: p.title, content }).eq('id', old.id)); }
      else { const pid = parentOf(p), here_ = pid === null || d.here.nodes.some(n => n.id === pid); rows.push({ id: node.get(p.key), campaign_id: cid, parent_id: pid, kind: !pid ? 'adventure' : p.kind, title: p.title, sort: here_ ? last(pid) + p.sort : p.sort, content }); }
    }
    for (let depth = 0; depth < 5; depth++) await insert('adventure_nodes', rows.filter(r => (pack.parts.find(p => node.get(p.key) === r.id)?.depth || 0) === depth));
    if (rows.length || before.length) tell('scene', S.camp.current_node);
    const start = parts.find(p => p.kind === 'scene');
    return { title: pack.title, up, added: rows.length, changed: before.length, scene: start && node.get(start.key), open: top || (root && node.get(root.key)), boards: boards.length, handouts: pack.handouts.filter(x => goes(d, x)).length, codex: pack.codex.filter(x => goes(d, x)).length, creatures: pack.creatures.filter(x => goes(d, x)).length + pack.homebrew.filter(x => goes(d, x)).length, models: newModels.length, undo };
  } catch (x) {
    console.warn(x); say('Taking back what was added…');
    try { await undo(); } catch (y) { console.warn(y); throw new Error(`The upload stopped (${x.message}), and some of what it had added could not be removed again. Look through the guide and the handouts.`); }
    throw new Error(`Nothing was added: ${x.message}`);
  } finally { removeEventListener('beforeunload', stay); }
}

function donePage(m, r) {
  const li = (n, one, more, to) => n ? `<li><a class="main" href="${route(...to)}">${many(n, one, more)}</a></li>` : '';
  m.innerHTML = `<div class="card" style="max-width:620px;margin:24px auto"><h1>✅ ${esc(r.title)} ${r.up ? 'is up to date' : 'is in your campaign'}</h1><p>Everything is for your eyes only until you share it.</p>
    <ul class="list">${li(r.added, 'part added to the guide', 'parts added to the guide', ['adventure', r.open])}${li(r.changed, 'part updated', 'parts updated', ['adventure', r.open])}${li(r.codex, 'quest, person or place', 'quests, people and places', ['codex'])}${li(r.creatures, 'creature or item', 'creatures and items', ['homebrew'])}${li(r.handouts, 'handout or map', 'handouts and maps', ['handouts'])}${li(r.boards, 'board', 'boards', ['table'])}${li(r.models, '3D model', '3D models', ['table'])}</ul>
    <div class="row" style="margin-top:12px">${r.added || r.changed ? `<a class="btn primary" href="${route('adventure', r.open)}">🗺 Open it in the guide</a>` : ''}<span class="spacer"></span><button class="small ghost" id="apundo">↶ Undo this upload</button></div></div>`;
  act($('#apundo', m), async () => { if (!await confirmBox('Take everything this upload added out of the campaign again, along with any progress made in it? Parts it changed go back to how they were.', 'Undo the upload', true)) return; await r.undo(); toast('The upload was undone.'); draft = null; uploadPage(m); });
}

// ---------------------------------------------------------------- saving an adventure as one file
async function savePage(m, id) {
  const [nodes, codex, monsters, brew, handouts, boards, models, props, tokens, fights, sea, admin] = await Promise.all([all('adventure_nodes', 'id,parent_id,kind,title,sort,content'), all('codex', '*'), all('monsters', 'id,name,data'), all('homebrew', 'id,kind,name,data'), all('handouts', '*'), all('vtt_boards', '*'), all('vtt_models', '*'), all('vtt_props', '*'), all('vtt_tokens', '*'),
    all('gm_notes', 'id,subject_id,body', x => x.eq('subject_type', 'encounter').like('subject_id', 'board:%')), q(sb.from('sea_boards').select('board_id').eq('campaign_id', S.camp.id)), q(sb.rpc('is_admin')).catch(() => false)]);
  nodes.sort((a, b) => a.sort - b.sort); const under = x => [x, ...nodes.filter(n => n.parent_id === x.id).flatMap(under)];
  // The books on this site are not for passing on: only the site's own administrator can save them.
  const book = n => under(n).some(x => x.content?.html && x.content?.source), tops = nodes.filter(n => !n.parent_id), free = tops.filter(n => admin || !book(n)), ours = p => p?.startsWith('lib:') && !admin;
  if (!m.isConnected) return;
  if (!free.length) { m.innerHTML = `<div class="pagehead"><div><p><a href="${route('adventure')}">← Adventure guide</a></p><h1>Save an adventure as a file</h1></div></div><div class="empty"><p>${tops.length ? 'The adventure here is a published one, which can’t be saved as a file. Adventures you write or upload yourself can.' : 'There is no adventure in this campaign yet.'}</p></div>`; return; }
  const afloat = new Set(sea.map(s => s.board_id)), off = new Set(), bytes = new Map(models.map(x => [x.id, +x.bytes]));
  const groups = { codex: ['📜', 'Quests, people and places', codex, c => `${CODEX[c.kind][0]} ${esc(c.name)}`], creatures: ['🐙', 'Creatures and stat blocks', monsters, c => esc(c.name)], homebrew: ['🧪', 'Items and abilities', brew, c => `${GROUPS[c.kind].icon} ${esc(c.name)}`],
    handouts: ['🖼', 'Handouts and maps', handouts.filter(h => !ours(h.file_path)), h => esc(h.title)], boards: ['⚓', 'Boards with their scenery', boards.filter(b => !afloat.has(b.id) && !ours(b.map_path)), b => esc(b.name)] };
  const used = () => { const on = new Set(groups.boards[2].filter(b => !off.has(b.id)).map(b => b.id)); return new Set([...props, ...tokens].filter(p => on.has(p.board_id) && p.model_id).map(p => p.model_id)); };
  let root = (free.find(n => n.id === id) || free[0]).id, models3 = true;
  const draw = () => {
    const open = new Set($$('details[open]', m).map(x => x.dataset.g)), u = used(), heavy = [...u].reduce((a, x) => a + (bytes.get(x) || 0), 0), n = nodes.find(x => x.id === root);
    m.innerHTML = `<div class="pagehead"><div><p><a href="${route('adventure')}">← Adventure guide</a></p><h1>Save an adventure as a file</h1><p>Makes one .zip with the whole adventure. Upload it to another campaign, or give it to another GM. The secrets written into scenes and creatures come along. Your players, their progress and your GM notes page are never in it.</p></div><div class="row"><button class="primary" id="asgo">⬇ Save the file</button></div></div>
     <section class="card"><label class="fld"><span>Adventure</span><select id="asroot">${free.map(t => `<option value="${t.id}" ${t.id === root ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select></label><p class="note">${many(under(n).filter(x => x.kind === 'scene').length, 'scene')}, with their fights, checks and rewards.${tops.length > 1 ? ' The lists below hold everything in this campaign: untick what belongs to another adventure.' : ''}</p>
      ${u.size ? `<label class="ap-mine"><input type="checkbox" id="asmodels" ${models3 ? 'checked' : ''}> <span>Include the 3D models its boards use (${u.size}, ${size(heavy)})</span></label>` : ''}</section>
     ${Object.entries(groups).map(([g, [icon, title, items, show]]) => items.length ? `<details class="card x" data-g="${g}" ${open.has(g) ? 'open' : ''}><summary><b>${icon} ${title}</b> <span class="note">${items.filter(x => !off.has(x.id)).length} of ${items.length}</span></summary><div class="row"><button class="small" data-all="${g}">Tick all</button><button class="small" data-none="${g}">Tick none</button></div><ul class="list hb-check">${items.map(x => `<li class="${off.has(x.id) ? 'off' : ''}"><label class="main"><input type="checkbox" data-id="${x.id}" ${off.has(x.id) ? '' : 'checked'}> ${show(x)}</label></li>`).join('')}</ul></details>` : '').join('')}<p class="note" id="assay" role="status"></p>`;
    $('#asroot', m).onchange = e => { root = e.target.value; draw(); }; if ($('#asmodels', m)) $('#asmodels', m).onchange = e => { models3 = e.target.checked; };
    $$('[data-id]', m).forEach(b => { b.onchange = () => { b.checked ? off.delete(b.dataset.id) : off.add(b.dataset.id); const y = scrollY, k = b.dataset.id; draw(); scrollTo(0, y); $(`[data-id="${k}"]`, m)?.focus({ preventScroll: true }); }; });
    $$('[data-all],[data-none]', m).forEach(b => { b.onclick = () => { for (const x of groups[b.dataset.all || b.dataset.none][2]) b.dataset.all ? off.delete(x.id) : off.add(x.id); draw(); }; });
    act($('#asgo', m), save);
  };
  const save = async () => {
    const say = t => { const s = $('#assay', m), b = $('#asgo', m); if (s) s.textContent = t; if (b) b.textContent = t || '⬇ Save the file'; }, on = g => groups[g][2].filter(x => !off.has(x.id)), names = new Map(), taken = new Set();
    // A path of this campaign becomes a readable name in the zip.
    const file = (p, label = 'picture') => {
      if (!p) return null; if (/^(lib|site):/.test(p)) return ours(p) ? null : p; if (names.has(p)) return names.get(p);
      const end = /(-[0-9a-f]{12}-land\.jpg|-land\.jpg|\.slim\.glb|\.[a-z0-9]+)$/i.exec(p)?.[0] || '', base = label.normalize('NFC').replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'file'; let n = `files/${base}${end}`, i = 2; while (taken.has(n.toLowerCase())) n = `files/${base} ${i++}${end}`;
      taken.add(n.toLowerCase()); names.set(p, n); return n;
    };
    say('Gathering everything…');
    const top = nodes.find(n => n.id === root), mine = under(top), keep = top.content?.pack, keysUsed = new Set(), inside = new Map(mine.map(n => { let k = n.content?.pack?.key; if (!k || keysUsed.has(k)) k = n.id; keysUsed.add(k); return [n.id, k]; })), chosen = new Set(on('boards').map(b => b.id)), modelOf = new Map(models.map(x => [x.id, x])), wanted = models3 ? used() : new Set();
    const hs = on('handouts').map(h => ({ title: h.title, kind: h.kind, body: h.body, file: file(h.file_path, h.title), rotation: h.rotation || 0 })), byId = new Map(fights.map(f => [f.subject_id.slice(6), f.body]));
    const bs = on('boards').map(b => { let fight = null; try { fight = JSON.parse(byId.get(b.id) || 'null'); } catch { /* not a fight */ }
      return { key: b.id, name: b.name, map: file(b.map_path, b.name), grid: b.grid, fog: b.fog, crop: b.crop, rotation: b.rotation, start: fight?.board?.start || null, fight: fight && { ...fight, board: null },
        props: props.filter(p => p.board_id === b.id && modelOf.has(p.model_id)).map(p => ({ model: modelOf.get(p.model_id).name, x: p.x, y: p.y, size: p.size, turn: p.turn, lift: p.lift, hidden: p.hidden, solid: p.solid, locked: p.locked, grid: p.grid, snap: p.snap, fog_mode: p.fog_mode, link: chosen.has(p.link_board) ? p.link_board : null })),
        tokens: tokens.filter(t => t.board_id === b.id && t.kind !== 'pc' && !t.member_user).map(t => ({ label: t.label, kind: t.kind, color: t.color, x: t.x, y: t.y, size: t.size, turn: t.turn || 0, hidden: t.hidden, label_only: t.label_only ?? null, model: modelOf.get(t.model_id)?.name || null })) }; });
    const parts = mine.map(n => { const { pack, ...c } = n.content || {}; delete c.codex; delete c.handouts; for (const x of c.maps || []) if (x.file_path) file(x.file_path, x.label);
      return { key: inside.get(n.id), parent: n.id === root ? null : inside.get(n.parent_id), kind: n.kind, title: n.title, was: says(n.title, c), content: relink(c, { node: x => inside.get(x) || null, board: x => chosen.has(x) ? x : null, file: p => file(p) }) }; });
    const pack = { format: FORMAT, id: keep?.id || 'camp-' + root, title: top.title, summary: top.content?.summary || '', parts,
      codex: on('codex').map(c => ({ kind: c.kind, name: c.name, summary: c.summary, status: c.kind === 'quest' && ['completed', 'failed'].includes(c.status) ? 'active' : c.status, value: c.value, sort: c.sort, data: { ...c.data, updates: undefined } })), handouts: hs, creatures: on('creatures').map(({ name, data }) => ({ name, data: data.pic ? { ...data, pic: file(data.pic, name) } : data })), homebrew: on('homebrew').map(({ kind, name, data }) => ({ kind, name, data: data.pic ? { ...data, pic: file(data.pic, name) } : data })), boards: bs,
      models: models.filter(x => wanted.has(x.id)).map(x => ({ name: x.name, file: file(x.path, x.name), bytes: +x.bytes })) };
    const list = [...names], got = new Map(), gone = []; let n = 0;
    await crowd(list, async ([p, name]) => { say(`Fetching file ${++n} of ${list.length}…`); const { data, error } = await sb.storage.from('files').download(p); if (error) gone.push(name.split('/').pop()); else got.set(name, data); });
    say('Packing…');
    const zip = await writeZip([{ name: 'adventure.json', data: JSON.stringify(pack, null, 1) }, ...list.filter(([, k]) => got.has(k)).map(([, k]) => ({ name: k, data: got.get(k) }))]);
    download(zip, (top.title.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'Adventure') + '.zip'); say('');
    toast(gone.length ? `Saved, but ${many(gone.length, 'file')} could not be fetched: ${esc(gone.slice(0, 4).join(', '))}` : `Saved as one file, ${size(zip.size)}.`, { err: !!gone.length });
  };
  draw();
}
