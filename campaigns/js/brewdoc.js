// Reads the text out of a Word document, a PDF or a text file, in the browser. Nothing is uploaded.
// For an adventure (advpack.js), pics(target) keeps a Word document's pictures: a line { pic } stands
// where each one was, and quoted or boxed paragraphs are marked { quote }.
import { linesOf, tableLines } from './brewsort.js';

export async function readDocument(file, pics = null) {
  if (file.size > 100 * 1024 * 1024) throw new Error('Documents can be up to 100 MB.');
  const n = file.name.toLowerCase();
  if (n.endsWith('.docx')) return docx(new Uint8Array(await file.arrayBuffer()), pics);
  if (n.endsWith('.pdf')) return pdf(await file.arrayBuffer());
  if (/\.(txt|md|markdown|text)$/.test(n) || file.type.startsWith('text/plain')) return linesOf(await file.text());
  throw new Error(/\.(doc|odt|rtf|pages)$/.test(n) ? 'Save this document as .docx or .pdf first, then choose that file.' : 'Choose a Word document (.docx), a PDF, or a text file.');
}

// ---------------------------------------------------------------- Word
const BIG = 60e6; // unpacked size; a document's text is never near this
async function unzip(bytes, name) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), bad = () => new Error('This Word document could not be read. Try saving it again as .docx.');
  let end = bytes.length - 22; while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0 && v.getUint32(at, true) === 0x02014b50; i--) {
    const len = v.getUint16(at + 28, true), id = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + len));
    if (id === name) {
      const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), local = v.getUint32(at + 42, true);
      if (v.getUint32(at + 24, true) > BIG) throw bad();
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), part = bytes.subarray(from, from + size);
      if (how === 0) return new TextDecoder().decode(part);
      return new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw bad();
}
async function docx(bytes, pics) {
  const xml = new DOMParser().parseFromString(await unzip(bytes, 'word/document.xml'), 'application/xml');
  const kids = (el, tag) => [...el.children].filter(c => c.localName === tag), val = el => [...(el?.attributes || [])].find(a => a.localName === 'val')?.value;
  const text = p => { let t = ''; const walk = n => { for (const c of n.children) { if (c.localName === 't') t += c.textContent; else if (c.localName === 'tab') t += ' '; else if (c.localName === 'br' || c.localName === 'cr') t += '\n'; else if (c.localName === 'noBreakHyphen') t += '-'; else if (!['pPr', 'rPr', 'del', 'Fallback', 'txbxContent'].includes(c.localName)) walk(c); } }; walk(p); return t.replace(/\u00a0/g, ' '); };
  const out = [];
  const rels = pics ? new Map([...new DOMParser().parseFromString(await unzip(bytes, 'word/_rels/document.xml.rels').catch(() => '<x/>'), 'application/xml').getElementsByTagName('*')].filter(r => r.localName === 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')])) : null;
  const para = p => {
    if (pics) for (const b of p.getElementsByTagName('*')) if (b.localName === 'blip') { const f = pics(rels.get([...b.attributes].find(a => a.localName === 'embed')?.value) || ''); if (f) out.push({ t: [...p.getElementsByTagName('*')].find(x => x.localName === 'docPr')?.getAttribute('descr') || '', h: 0, pic: f }); }
    const t = text(p).trim(), pr = kids(p, 'pPr')[0], style = val(pr && kids(pr, 'pStyle')[0]) || '', lvl = /^heading\s*(\d)/i.exec(style), outline = val(pr && kids(pr, 'outlineLvl')[0]);
    if (!t) { out.push({ t: '', h: 0 }); return; }
    const h = /^title$/i.test(style) ? 1 : lvl ? +lvl[1] + 1 : outline != null && +outline < 9 ? +outline + 2 : 0;
    if (h) { out.push({ t: '', h: 0 }, { t: t.replace(/\s*\n\s*/g, ' '), h }); return; }
    if (pics && /quote|read.?aloud|box/i.test(style)) { out.push({ t: t.replace(/\s*\n\s*/g, ' '), h: 0, quote: true }); return; }
    const runs = [...p.getElementsByTagName('*')].filter(r => r.localName === 'r' && text(r).trim()), bold = runs.length && t.length < 80 && !t.includes('\n') && runs.every(r => { const b = kids(r, 'rPr')[0] && kids(kids(r, 'rPr')[0], 'b')[0]; return b && !/^(0|false)$/.test(val(b) || ''); });
    const list = pr && kids(pr, 'numPr').length ? '• ' : '';
    if (bold) out.push({ t, h: 0, soft: true });
    else t.split('\n').forEach((l, i) => { const x = linesOf((i ? '' : list) + l)[0]; if (x) out.push(x); });
  };
  const body = el => { for (const c of el.children) { if (c.localName === 'p') para(c); else if (c.localName === 'tbl') { const rows = kids(c, 'tr').map(r => kids(r, 'tc').map(x => kids(x, 'p').map(text).join('\n').trim())); if (rows.length === 1 && rows[0].length === 1) kids(kids(c, 'tr')[0], 'tc').forEach(body); /* a box around a stat block */ else { out.push(...tableLines(rows).flatMap(l => l.t.split('\n').map((t, i) => i ? { t, h: 0 } : { ...l, t }))); } } else if (['sdt', 'sdtContent', 'body', 'ins', 'customXml'].includes(c.localName)) body(c); } };
  body(xml.documentElement);
  return out;
}

// ---------------------------------------------------------------- PDF
async function pdf(data) {
  const lib = await import('../../vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  let doc; try { doc = await lib.getDocument({ data, isEvalSupported: false }).promise; } catch (e) { throw new Error(/password/i.test(e.name + e.message) ? 'This PDF is locked with a password.' : 'This PDF could not be read.'); }
  const lines = [], chars = new Map();
  for (let n = 1; n <= Math.min(doc.numPages, 400); n++) {
    const page = await doc.getPage(n), { items } = await page.getTextContent(), [, low, , high] = page.view; let l = null;
    for (const it of items) {
      if (!it.str) continue;
      const x = it.transform[4], y = it.transform[5], s = Math.round(Math.hypot(it.transform[2], it.transform[3]) * 2) / 2;
      if (l && Math.abs(y - l.y) < Math.max(2, l.s * 0.4) && x > l.x - 2) { const gap = x - l.end; if (gap > 1 && !/\s$/.test(l.t) && !/^\s/.test(it.str)) l.t += ' '; l.t += it.str; l.end = x + it.width; if (it.str.trim()) l.s = Math.max(l.s, s); }
      else if (it.str.trim()) lines.push(l = { t: it.str, x, y, s, end: x + it.width, page: n, edge: y > high - (high - low) * 0.1 || y < low + (high - low) * 0.1 });
    }
    page.cleanup();
  }
  doc.destroy?.();
  for (const l of lines) { l.t = l.t.replace(/\s+/g, ' ').trim(); chars.set(l.s, (chars.get(l.s) || 0) + l.t.length); }
  if (!lines.length || lines.reduce((a, l) => a + l.t.length, 0) < 20) throw new Error('This PDF holds pictures of pages, not text, so there is nothing to sort. Copy the text out of it with another tool and paste it here.');
  const plain = [...chars].sort((a, b) => b[1] - a[1])[0][0], sizes = [...chars.keys()].filter(s => s > plain * 1.12).sort((a, b) => b - a);
  // The same short line at the edge of many pages, always at the same height, is a page header or footer. (Books repeat
  // short lines in their text too, such as "Prerequisite: Level 4", so the words alone say nothing.)
  const seen = new Map(), mark = (l, d = 0) => l.t.replace(/\d+/g, '#') + '|' + (Math.round(l.y / 4) + d); for (const l of lines) if (l.edge) seen.set(mark(l), (seen.get(mark(l)) || new Set()).add(l.page));
  const body = lines.filter(l => !(l.edge && /^\d{1,4}$/.test(l.t) && l.s <= plain) && !(l.edge && l.t.length < 80 && [-1, 0, 1].some(d => seen.get(mark(l, d))?.size > 3)));
  const wide = body.map(l => l.end - l.x).sort((a, b) => a - b)[Math.floor(body.length * 0.85)] || 0, out = []; let p = null;
  for (const l of body) {
    const h = l.s > plain * 1.12 ? Math.min(6, sizes.indexOf(l.s) + 1) : 0, gap = !p || p.page !== l.page || p.y - l.y > Math.max(p.s, l.s) * 1.75 || l.y > p.y;
    const wraps = p && !h && !p.h && p.page === l.page && !gap && p.end - p.x > wide * 0.8 && !/^([A-Z][A-Za-z ]{1,24}:|•|armor class|hit points|speed|str\b|saving throws|skills|senses|languages|challenge)/i.test(l.t);
    if (wraps) { const o = out.at(-1); o.t = /[a-z]-$/.test(o.t) ? o.t.slice(0, -1) + l.t : o.t + ' ' + l.t; }
    else if (h && p?.h === h && !gap) out.at(-1).t += ' ' + l.t; // a heading over two lines
    else { if (gap && !(p && p.page !== l.page && p.end - p.x > wide * 0.8)) out.push({ t: '', h: 0 }); out.push({ t: l.t, h }); }
    p = { ...l, h };
  }
  return out;
}
