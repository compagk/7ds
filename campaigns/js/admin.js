// Platform administration: overview and installing the books into the reference library.
import { sb, S, $, $$, esc, q, toast, fail, act, ago, confirmBox } from './core.js';

export async function page(m) {
  m.classList.remove('full');
  let o, people;
  try { [o, people] = await Promise.all([q(sb.rpc('admin_overview')), q(sb.rpc('admin_library_people')).catch(() => null)]); } catch (e) { m.innerHTML = '<div class="empty">This page is for platform administrators.</div>'; return; }
  m.innerHTML = `<div class="pagehead"><div><h1>Administration</h1><p>Platform-wide settings. Only platform administrators can open this page.</p></div></div>
   <div class="stats" style="margin-bottom:16px">${[['users', 'Accounts'], ['campaigns', 'Campaigns'], ['characters', 'Characters'], ['messages', 'Chat messages']].map(([k, l]) => `<div class="stat" style="min-width:120px"><b>${o[k]}</b><span>${l}</span></div>`).join('')}</div>
   <div class="cols"><div>
    <section class="card"><h2>Reference library</h2>${o.docs.length ? `<table class="t"><thead><tr><th>Book</th><th>Who can read it</th><th>Sections</th><th>Adventure parts</th><th>PDF</th><th>Updated</th></tr></thead><tbody>${o.docs.map(d => `<tr><td>${esc(d.title)}</td><td>${d.audience === 'gm' ? 'Only people you let in' : 'Players in your campaigns'}</td><td>${d.sections}</td><td>${d.nodes || '—'}</td><td>${d.pdf ? '✓' : '—'}</td><td>${esc(ago(d.updated_at))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No books installed yet.</p>'}</section>
    <section class="card"><h2>Install or update a book</h2>
     <p>Choose the library bundle files (the <span class="kbd">.json</span> files in the <span class="kbd">library</span> folder). Installing a book replaces its earlier version; campaigns that already loaded an adventure keep their own copy.</p>
     <label class="fld"><span>Library bundles</span><input type="file" id="bundles" accept=".json,application/json" multiple></label>
     <button class="primary" id="install">Install</button><pre id="log" class="note" style="white-space:pre-wrap;max-height:260px;overflow:auto"></pre></section>
    <section class="card"><h2>Book images</h2><p>Choose the <span class="kbd">images</span> folder that came with the bundles (or one book's folder inside it). Files go to private storage that only that book's readers can open.</p>
     <label class="fld"><span>Images folder</span><input type="file" id="imgs" webkitdirectory multiple></label><button id="upimgs">Upload images</button><p class="note" id="imglog"></p></section>
    <section class="card"><h2>Original PDFs</h2><p>Upload the web-sized PDF for a book so readers can open the original page. Up to 50 MB each. Choose several at once if each is named after its book: ${o.docs.filter(d => d.kind === 'book').map(d => `<span class="kbd">${esc(d.doc)}.pdf</span>`).join(', ')}.</p>
     <div class="grid2"><label class="fld"><span>Book (for one file with another name)</span><select id="pdfdoc">${o.docs.map(d => `<option value="${d.doc}">${esc(d.title)}</option>`).join('')}</select></label><label class="fld"><span>PDFs</span><input type="file" id="pdf" accept="application/pdf" multiple></label></div>
     <button id="uppdf">Upload PDF</button><p class="note" id="pdflog"></p></section>
   </div><div>
    <section class="card"><h2>Who can open your GM books</h2><p>Only you, and the people you switch on here. They can read every GM book and load the adventures into campaigns of their own, so do this only for someone you have given the game to.</p>
     <ul class="list" id="people">${!people ? '<li class="muted">The list could not be loaded. The database step library_access.sql may still be waiting.</li>' : people.map(p => `<li><label class="check main"><input type="checkbox" data-let="${p.user_id}" ${p.holds ? 'checked' : ''} ${p.admin ? 'disabled' : ''}><span><b>${esc(p.name || 'No name yet')}</b>${p.admin ? ' <span class="tag gm">Owner</span>' : ''}<br><small class="note">${esc(p.email)}${+p.runs ? ` · runs ${p.runs} campaign${+p.runs === 1 ? '' : 's'}` : ''}</small></span></label></li>`).join('')}</ul>
     <p class="note">Switching someone off closes the books for them. An adventure they already loaded into their own campaign stays there.</p></section>
    <section class="card"><h2>Newest campaigns</h2><ul class="list">${o.recent_campaigns.map(c => `<li><span class="main">${esc(c.name)}</span><span class="note">${c.members} members · ${esc(ago(c.created_at))}</span></li>`).join('') || '<li class="muted">None yet.</li>'}</ul>
     <p class="note">Administrators can see these totals but not inside campaigns they don't belong to.</p></section>
   </div></div>`;
  const log = t => { const l = $('#log'); l.textContent += t + '\n'; l.scrollTop = l.scrollHeight; };
  $$('[data-let]', m).forEach(b => b.onchange = async () => {
    const p = people.find(x => x.user_id === b.dataset.let), on = b.checked, who = esc(p.name || p.email); b.disabled = true;
    try {
      if (on && !await confirmBox(`<b>${who}</b> (${esc(p.email)}) will be able to read every GM book and both adventures, spoilers included.`, 'Let them in')) { b.checked = false; return; }
      await q(sb.rpc('admin_library_grant', { p_user: p.user_id, p_on: on })); toast(on ? `${who} can open the GM books now.` : `The GM books are closed for ${who}.`);
    } catch (x) { b.checked = !on; fail(x); } finally { b.disabled = false; }
  });
  act($('#install'), async () => {
    const files = [...$('#bundles').files]; if (!files.length) { toast('Choose the bundle files first.', { err: true }); return; }
    for (const f of files) {
      const b = JSON.parse(await f.text());
      if (b.format !== '7ds-library-1') { log(`${f.name}: not a library bundle, skipped`); continue; }
      log(`${b.doc.title}: installing…`);
      await q(sb.rpc('admin_library_doc', { p_doc: { ...b.doc, replace: true } }));
      for (let i = 0; i < (b.sections || []).length; i += 40) { await q(sb.rpc('admin_library_sections', { p_doc: b.doc.doc, p_rows: b.sections.slice(i, i + 40) })); log(`  sections ${Math.min(i + 40, b.sections.length)} / ${b.sections.length}`); }
      for (let i = 0; i < (b.adventure || []).length; i += 40) { await q(sb.rpc('admin_library_adventure', { p_doc: b.doc.doc, p_rows: b.adventure.slice(i, i + 40) })); log(`  adventure ${Math.min(i + 40, b.adventure.length)} / ${b.adventure.length}`); }
      log(`${b.doc.title}: done`);
    }
    (await import('./library.js').catch(() => ({}))).resetLibraryCache?.();
    toast('Library installed.'); setTimeout(() => page(m), 800);
  });
  act($('#upimgs'), async () => {
    const files = [...$('#imgs').files].filter(f => /\.(jpe?g|png|webp)$/i.test(f.name)); if (!files.length) { toast('Choose the images folder first.', { err: true }); return; }
    let n = 0, failed = 0, i = 0;
    const one = async () => {
      while (i < files.length) {
        const f = files[i++];
        const rel = (f.webkitRelativePath || f.name).split('/'); const path = rel.slice(-3).join('/'); // <doc>/img/<file>
        if (rel.length < 3 || rel[rel.length - 2] !== 'img') { failed++; continue; }
        const { error } = await sb.storage.from('library').upload(path, f, { upsert: true, contentType: f.type || 'image/jpeg' });
        if (error) failed++; else n++;
        $('#imglog').textContent = `Uploaded ${n} of ${files.length}${failed ? ` · ${failed} failed` : ''}`;
      }
    };
    await Promise.all([one(), one(), one(), one()]);
    toast(failed ? `${failed} images did not upload. Run it again to retry.` : 'Images uploaded.', { err: !!failed });
  });
  act($('#uppdf'), async () => {
    const files = [...$('#pdf').files], picked = $('#pdfdoc').value; if (!files.length) { toast('Choose the PDFs first.', { err: true }); return; }
    // "gm-manual.pdf", or "gm-manual (1).pdf" when it was downloaded twice, belongs to the book gm-manual.
    const list = files.map(f => { const n = f.name.replace(/( ?\(\d+\))?\.pdf$/i, '').toLowerCase(); return [f, o.docs.find(d => d.doc === n)?.doc || (files.length === 1 ? picked : '')]; });
    const lost = list.find(x => !x[1]), big = files.find(f => f.size > 50 * 1024 * 1024);
    if (lost) { toast(`“${esc(lost[0].name)}” isn’t named after a book. Upload it on its own and pick its book.`, { err: true }); return; }
    if (big) { toast(`“${esc(big.name)}” is over 50 MB. Use the web-sized version.`, { err: true }); return; }
    for (const [k, [f, doc]] of list.entries()) {
      $('#pdflog').textContent = `Uploading ${k + 1} of ${list.length}: ${f.name}…`;
      const path = `${doc}/${doc}.pdf`;
      await q(sb.storage.from('library').upload(path, f, { upsert: true, contentType: 'application/pdf' }));
      await q(sb.rpc('admin_set_pdf', { p_doc: doc, p_path: path }));
    }
    (await import('./library.js').catch(() => ({}))).resetLibraryCache?.();
    $('#pdflog').textContent = 'Uploaded.'; toast(list.length > 1 ? `${list.length} PDFs uploaded.` : 'PDF uploaded.');
  });
}
