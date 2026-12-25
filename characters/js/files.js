/* A GM's own rules: upload, look them over, keep, download and delete. */
import { $, $$, esc, md, act, toast, confirmBox, S, signIn, GAMES, gameById, rulesFor, forget, store } from './all.js';
import { check } from './rulesfile.js';
import { readRules, namedBase, EXAMPLE, PROMPT } from './rulesdoc.js';

const WORDS = { species: 'Species', classes: 'Classes', backgrounds: 'Backgrounds', feats: 'Feats', spells: 'Spells', gear: 'Weapons, armor and gear', skills: 'Skills' };
const download = (name, text, type = 'text/plain') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const fileName = n => (n || 'rules').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'rules';

export async function rulesPage(m) {
  let draft = null, replace = null; const list = async () => (await store.rulesList()).filter(r => r.mine);
  const draw = async () => {
    const mine = await list();
    m.innerHTML = `<div class="pagehead"><div><h1>Your own rules</h1><p>Add your species, classes, spells and gear to a game this site knows, or bring a whole game of your own.</p></div><a class="btn" href="#/">All characters</a></div>
    ${mine.length ? `<section class="card"><h3>Your rules</h3><ul class="list">${mine.map(r => `<li><div class="main"><a class="t" href="#/new/own:${esc(r.id)}">${esc(r.name)}</a><div class="note">${r.base ? 'Starts from ' + esc(gameById(r.base)?.name || r.base) : 'A game of its own'}${r.local ? ' · on this device only' : ''}</div></div><button class="small" data-up="${esc(r.id)}">Upload a new version</button><button class="small" data-dl="${esc(r.id)}">Save as a file</button><button class="small danger" data-rm="${esc(r.id)}">Delete</button></li>`).join('')}</ul></section>` : ''}
    <section class="card" id="up"><h3>${replace ? `New version of ${esc(replace.name)}` : 'Upload rules'}</h3>
      <div class="grid2"><label class="fld"><span>File</span><input type="file" id="file" accept=".docx,.pdf,.txt,.md,.markdown,.json"><small class="note">Word, PDF, text, or a rules file saved from this page</small></label>
      <label class="fld"><span>The rules start from</span><select id="base"><option value="?">What the file says</option>${GAMES.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}<option value="">Nothing, it is a game of its own</option></select></label></div>
      <details><summary>Or paste the text</summary><label class="fld"><span>Your rules</span><textarea id="paste" rows="8"></textarea></label><button id="readpaste">Read it</button></details>
      <div id="look" aria-live="polite"></div></section>
    <section class="card"><h3>How to write the document</h3><p>Use headings for the parts (Species, Backgrounds, Classes, Subclasses, Feats, Spells, Weapons, Armor, Gear, Skills, Conditions), a smaller heading for each entry, and short lines such as “Speed: 35 feet”. Sections the site doesn’t know, such as “Oaths”, become their own step in the builder.</p>
      <p>Your rules stay between you and the players of campaigns that use them. Only upload text you may use.</p>
      <div class="row"><button id="ex">Download an example</button><button id="ask">Copy a request for an AI chat</button></div><p class="note">The request asks an AI chat to put your notes in the right shape. Paste it there, add your notes, and upload what comes back.</p>
      <details><summary>See the example</summary><pre class="sample">${esc(EXAMPLE)}</pre></details></section>`;
    let source = null;
    const read = async () => { if (!source) return; const box = $('#look', m); box.innerHTML = '<div class="loading">Reading…</div>'; try { draft = await understand(source, $('#base', m).value); show(box); } catch (e) { draft = null; box.innerHTML = `<p class="err" role="alert">${esc(e.message)}</p>`; } };
    $('#file', m).onchange = e => { if (e.target.files[0]) { source = { file: e.target.files[0] }; read(); } }; $('#base', m).onchange = read;
    $('#readpaste', m).onclick = () => { const t = $('#paste', m).value; if (t.trim()) { source = { text: t }; read(); } };
    $('#ex', m).onclick = () => download('example-rules.txt', EXAMPLE);
    act($('#ask', m), async () => { try { await navigator.clipboard.writeText(PROMPT); toast('Copied. Paste it into an AI chat and add your notes at the end.'); } catch { download('request-for-an-ai-chat.txt', PROMPT); } });
    $$('[data-up]', m).forEach(b => act(b, async () => { replace = mine.find(r => r.id === b.dataset.up); await draw(); $('#up', m).scrollIntoView({ block: 'start' }); $('#file', m).focus(); }));
    $$('[data-dl]', m).forEach(b => act(b, async () => { const d = await store.rulesLoad(b.dataset.dl); download(fileName(d.name) + '.json', JSON.stringify(d, null, 1), 'application/json'); }));
    $$('[data-rm]', m).forEach(b => act(b, async () => { const r = mine.find(x => x.id === b.dataset.rm); if (!await confirmBox(`<b>${esc(r.name)}</b> will be deleted for good. Characters made with it can’t be opened after that, unless you upload it again.`, 'Delete', true)) return; await store.rulesRemove(r.id); forget('own:' + r.id); await draw(); }));
  };
  async function understand(src, pick) {
    let raw, notes = [];
    const text = src.text ?? (/\.json$/i.test(src.file.name) ? await src.file.text() : null);
    if (text != null && /^\s*\{/.test(text)) { try { raw = JSON.parse(text); } catch { throw new Error('This rules file is damaged: it is not complete JSON.'); } if (pick !== '?') raw.base = pick || undefined; }
    else {
      const { readDocument } = await import('../../campaigns/js/brewdoc.js'), lines = await readDocument(src.file || new File([src.text], 'rules.txt', { type: 'text/plain' }));
      const named = namedBase(lines, GAMES), id = pick === '?' ? named : pick; if (id == null) { const e = new Error('Choose which game these rules start from, in the list above. The file doesn’t say.'); throw e; }
      let base = null; if (id) { base = await rulesFor(id); }
      ({ rules: raw, notes } = readRules(lines, { base, baseId: id, name: '' })); if (!raw.name) raw.name = src.file ? src.file.name.replace(/\.\w+$/, '') : 'My rules';
    }
    return { ...check(raw, id => !!gameById(id) && id !== '7ds'), notes };
  }
  function show(box) {
    const { rules: R, errors, warnings, notes } = draft, all = [...Object.entries(R?.lists || {}), ...(R?.skills?.length ? [['skills', R.skills]] : [])].filter(x => x[1].length), more = (R?.extend || []).flatMap(x => x.options.map(o => `${o.name} (${x.name})`));
    const gone = Object.entries(R?.remove || {}).map(([k, v]) => v === 'all' ? `all ${(WORDS[k] || k).toLowerCase()}` : [].concat(v).join(', ')), warn = [...warnings, ...(notes || [])];
    const label = k => WORDS[k] || R.steps?.find(s => s.id === k)?.label || k;
    box.innerHTML = `<h3 style="margin-top:14px">What was found</h3>
    ${errors.length ? `<div class="err" role="alert"><p><b>This needs fixing first:</b></p><ul>${errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
    ${R ? `<label class="fld"><span>Name</span><input id="rname" maxlength="80" value="${esc(R.name || '')}"></label><p>${R.base ? `Starts from <b>${esc(gameById(R.base)?.name || R.base)}</b>.` : '<b>A game of its own.</b>'}${gone.length ? ` Taken out: ${esc(gone.join(', '))}.` : ''}</p>
    ${all.map(([k, l]) => `<details class="x"><summary><b>${esc(label(k))}</b> <span class="tag">${l.length}</span></summary><ul class="feats">${l.slice(0, 200).map(o => `<li><details><summary>${esc(o.name)}</summary>${(o.facts || []).length ? `<p class="note">${o.facts.map(f => esc(f.join(': '))).join('<br>')}</p>` : ''}${md(o.text)}${(o.features || []).map(f => `<p><b>${esc(f.name)}</b> <span class="note">level ${f.level || 1}</span><br>${esc(f.text || '')}</p>`).join('')}</details></li>`).join('')}</ul></details>`).join('')}
    ${more.length ? `<p><b>Subclasses:</b> ${esc(more.join(', '))}</p>` : ''}${R.conditions?.length ? `<p><b>Conditions:</b> ${esc(R.conditions.map(c => c[0]).join(', '))}</p>` : ''}${!all.length && !more.length ? '<p class="muted">No entries were found. Check that the parts have headings.</p>' : ''}` : ''}
    ${warn.length ? `<details open><summary>${warn.length} ${warn.length === 1 ? 'thing' : 'things'} to look at</summary><ul>${warn.slice(0, 40).map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
    <div class="row end">${!S.user ? '<button id="sin2">Sign in to keep them online</button>' : ''}<button class="primary" id="keep" ${errors.length ? 'disabled' : ''}>${replace ? 'Save the new version' : 'Save these rules'}</button></div>`;
    const si = $('#sin2', box); if (si) si.onclick = () => signIn(() => { si.remove(); });
    act($('#keep', box), async () => { R.name = $('#rname', box).value.trim() || R.name; const id = await store.rulesSave(R, replace?.id); forget('own:' + id); replace = null; draft = null; toast(`<b>${esc(R.name)}</b> is saved. ${S.user && store.rulesOnline() ? 'Pick it in a campaign’s settings, or make a character with it now.' : 'It is on this device only for now.'}`, { ms: 8000 }); await draw(); });
  }
  await draw();
}
