#!/usr/bin/env python3
"""Convert the 7 Deadly Seas PDFs into reference-library bundles.

The output is a set of '7ds-library-1' JSON bundles plus page images, which a platform
administrator installs from the Administration page of the campaign site. Book text is
copyrighted and the GM material is secret, so the output must never be committed to the
public repository: write it somewhere private (the default is ./library-out).

    python3 tools/books/convert.py --books /path/to/pdfs --out /path/to/library-out

Each PDF page becomes HTML that keeps the book's own words and numbers. Headings are taken
from the type sizes, read-aloud text from the italic face, "At the table" callouts become
tips, tables become sortable tables, stat blocks become expandable blocks, "page N"
references become links, and pages that are mostly art or maps are kept as images.
"""
import argparse, html, json, os, re, sys
import pymupdf

DOCS = [
    # doc id, file, title, audience, sort, summary, page offset (printed = pdf + offset)
    ('player-handbook', '7DS_Player_Handbook.pdf', 'Player Handbook', 'player', 1,
     'Rules for players: making a sailor, the Unbound disciplines, action on deck and the voyage.'),
    ('gm-manual', '7DS_GM_Reference_Manual.pdf', 'GM Reference Manual', 'gm', 2,
     'Procedures, encounters and rulings, ships, the world and its people for the Game Master.'),
    ('godshard-reference', 'Godshard_Reference_GM.pdf', 'Godshard Codex', 'gm', 3,
     'Every Godshard profile and its powers. Game Master only.'),
    ('adventure-book', '7DS_Adventure_Book.pdf', 'The Dawning Sea (Adventure Book)', 'gm', 4,
     'The full adventure book: voyage, expeditions, islands, people, maps and props.'),
]

DISPLAY = ('MarrowickCaps', 'CormorantGaramond', 'Cinzel')
SPACED = re.compile(r'^(?:\S[ \u00a0]{1,4}){3,}\S?')
NAV = re.compile(r'^(?:(?:Next|Back|Previous|Return)\s*/\s*)?(.{1,60}?)\s+·\s+(\d{1,3})$')
CHIP = re.compile(r'^(?:[A-Z]{1,2}\s?\d{1,3}\s*[›‹]?|[›‹]\s*[A-Z]?\s?\d{1,3}|PAGE\s+\d+|\d{1,3})$')
REF = re.compile(r'^(.{2,40}?)(?:,\s+page\s+|\s*[·•/›]?\s+(?:A\s+)?)(\d{1,3})$')
BACK = 'Back to the steps'    # printed way back to a path; the site shows its own
STAT = re.compile(r'^AC \d+,\s*\d+\s*HP')
XREF = re.compile(r'\b((?:Handbook|PH|GM|Codex|Adventure Book|GM Reference Manual)\s+)?(pages?|p\.|PH|GM)\s+(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?')


def esc(s):
    return html.escape(s, quote=True)


def split_rows(rows):
    """Undo rows the table finder ran together: every cell then holds the same number of lines, one per row."""
    out = []
    for r in rows:
        cells = [(c or '').split('\n') for c in r]
        n = len(cells[0])
        out += [list(c) for c in zip(*cells)] if n > 3 and all(len(c) == n for c in cells) else [r]
    return out


def is_display(font):
    return any(font.startswith(f) for f in DISPLAY)


class Page:
    """One PDF page turned into an ordered list of blocks."""

    def __init__(self, doc_id, pdf, index, img_dir, render_all=False):
        self.doc_id, self.index = doc_id, index
        self.page = pdf[index]
        self.w, self.h = self.page.rect.width, self.page.rect.height
        self.img_dir = img_dir
        self.printed = None
        self.nav = []            # (label, printed page) links from the footer
        self.blocks = []         # dicts: kind, y, x, html/text
        self.images = []
        self.text_chars = 0
        self._read(render_all)

    # --- extraction -------------------------------------------------------------------
    def _lines(self):
        d = self.page.get_text('dict', flags=pymupdf.TEXT_PRESERVE_WHITESPACE)
        out, imgs = [], []
        R = self.page.rect
        for im in self.page.get_image_info():
            r = pymupdf.Rect(im['bbox']) & R
            if not r.is_empty: imgs.append(tuple(r))
        for b in d['blocks']:
            if b['type'] != 0: continue
            for l in b['lines']:
                spans = [s for s in l['spans'] if s['text'].strip()]
                if not spans: continue
                text = ''.join(s['text'] for s in l['spans']).strip()
                x0, y0, x1, y1 = l['bbox']
                out.append(dict(text=text, x0=x0, y0=y0, x1=x1, y1=y1, spans=spans,
                                font=spans[0]['font'], size=round(spans[0]['size'], 1),
                                bold='Bold' in spans[0]['font'] or bool(spans[0]['flags'] & 16),
                                italic='Italic' in spans[0]['font'] or bool(spans[0]['flags'] & 2),
                                vertical=abs(l['dir'][1]) > 0.1))
        return out, imgs

    def _read(self, render_all):
        lines, imgs = self._lines()
        keep = []
        for l in lines:
            t = l['text']
            if l['vertical'] or l['y1'] < 32 or t.startswith(BACK): continue                       # running header, side labels
            if SPACED.match(t) and len(t) > 6 and l['size'] < 12: continue  # letter-spaced labels
            if l['y0'] > self.h * 0.78:
                m = NAV.match(t)
                if m and l['bold']:
                    self.nav.append((m.group(1).strip(), int(m.group(2)))); continue
                if re.fullmatch(r'\d{1,3}', t) and l['bold']:
                    self.printed = int(t); continue
                if CHIP.match(t): continue
            else:
                m = NAV.match(t)
                if m and l['bold'] and l['size'] < 11 and l['y0'] > self.h * 0.7:
                    self.nav.append((m.group(1).strip(), int(m.group(2)))); continue
                if re.fullmatch(r'\d{1,3}', t) and l['bold'] and l['y0'] > self.h * 0.6 and l['size'] >= 10:
                    self.printed = int(t); continue
                if CHIP.match(t) and l['size'] < 12 and l['font'].startswith('Lato'): continue
            keep.append(l)
        self.text_chars = sum(len(l['text']) for l in keep)

        # Term tables ("Blinded  Cannot see…") have no ruling lines: find them from the layout.
        keep, term_tables = self._term_tables(keep)
        # Tables are read as a whole and their lines are left out of the running text.
        tables = []
        if self.text_chars > 80:
            try:
                for tb in self.page.find_tables().tables:
                    rows = tb.extract()
                    if len(rows) < 2 or max(len(r) for r in rows) < 2: continue
                    rows = split_rows(rows)
                    tables.append((tb.bbox, rows))
            except Exception:
                pass

        def in_table(l):
            for (x0, y0, x1, y1), _ in tables:
                if l['x0'] >= x0 - 2 and l['x1'] <= x1 + 2 and l['y0'] >= y0 - 2 and l['y1'] <= y1 + 2:
                    return True
            return False

        tables = [t for t in tables if not any(not (t[0][3] < y0 or t[0][1] > y1) for (y0, y1), _ in term_tables)]
        keep = [l for l in keep if not in_table(l)]
        keep = self._refs(keep)
        for (y0, y1), rows in term_tables:
            self.blocks.append(dict(kind='table', x=0, y=y0, y1=y1, w=self.w, rows=rows))
        area = self.w * self.h
        # A page that is mostly a picture (maps, art, handouts) is kept as an image.
        big = [b for b in imgs if (b[2] - b[0]) * (b[3] - b[1]) > area * 0.08]
        picture_page = render_all or (self.text_chars < 500 and big) or (big and self.text_chars < 700 and
                       sum((b[2] - b[0]) * (b[3] - b[1]) for b in big if (b[2] - b[0]) * (b[3] - b[1]) < area * 0.95) > area * 0.45)
        if picture_page:
            self.images.append(self._render(None))
        else:
            for b in big:
                a = (b[2] - b[0]) * (b[3] - b[1])
                if a > area * 0.6: continue          # backgrounds and page frames
                if (b[2] - b[0]) < 120 or (b[3] - b[1]) < 90: continue
                self.blocks.append(dict(kind='img', x=b[0], y=b[1], y1=b[3], w=b[2] - b[0], src=self._render(b)))
        for bbox, rows in tables:
            self.blocks.append(dict(kind='table', x=bbox[0], y=bbox[1], y1=bbox[3], w=bbox[2] - bbox[0], rows=rows))
        for l in keep:
            self.blocks.append(dict(kind='line', x=l['x0'], y=l['y0'], y1=l['y1'], w=l['x1'] - l['x0'], line=l))
        self.picture = bool(picture_page)

    def _refs(self, lines):
        """Take out the short bold page links ("Scene 19") that stand beside or under a passage.

        They sit in columns of their own, so in reading order they would drift to other headings.
        ordered() puts them back under the heading they belong to."""
        rects = [(pymupdf.Rect(k['from']), k['page']) for k in self.page.get_links() if k['kind'] == pymupdf.LINK_GOTO]
        self.refs, rest = [], []
        for l in lines:
            m = REF.match(l['text']) if l['bold'] and not is_display(l['font']) and not l['font'].startswith('Lato') else None
            mid = pymupdf.Point((l['x0'] + l['x1']) / 2, (l['y0'] + l['y1']) / 2)
            # The link must lead to the page the words name, whatever the book's page offset.
            if m and any(mid in r and abs(p + 1 - int(m.group(2))) <= 2 for r, p in rects):
                self.refs.append(dict(label=m.group(1).strip(), page=int(m.group(2)), x=l['x0'], y=l['y0']))
            else: rest.append(l)
        return rest

    def _place_refs(self, out):
        """Each group of page links goes at the end of the passage it was printed in."""
        def head(b): return b['kind'] == 'line' and (is_display(b['line']['font']) or (b['line']['bold'] and b['line']['size'] >= 14))
        groups = {}
        rows = []                            # links on one line belong together
        for f in sorted(self.refs, key=lambda f: (f['y'], f['x'])):
            if rows and f['y'] - rows[-1][0]['y'] < 3: rows[-1].append(f)
            else: rows.append([f])
        for row in rows:
            row.sort(key=lambda f: f['x']); f = row[0]
            above = [b for b in out if head(b) and b['y'] <= f['y'] + 2 and b['x'] <= f['x'] + 2]
            h = max(above, key=lambda b: (b['y'], b['x'])) if above else None
            groups.setdefault(id(h), (h, []))[1].extend(row)
        for h, fs in groups.values():
            i = next(k for k, b in enumerate(out) if b is h) + 1 if h else 0
            while i < len(out) and not head(out[i]) and out[i]['kind'] not in ('table', 'img'): i += 1
            out.insert(i, dict(kind='refs', x=fs[0]['x'], y=fs[0]['y'], y1=fs[-1]['y'], w=0, refs=fs))
        return out

    def _term_tables(self, lines):
        pairs = []
        for L in lines:
            if L['x1'] - L['x0'] > 130 or is_display(L['font']): continue
            for R in lines:
                if R is L or abs(R['y0'] - L['y0']) > 2.5 or R['x0'] < L['x1'] + 6: continue
                if not (30 < R['x0'] - L['x0'] < 220) or abs(R['size'] - L['size']) > 1.5 or is_display(R['font']): continue
                pairs.append((L, R)); break
        if not pairs: return lines, []
        # Group pairs that share a left edge and a definition column.
        groups = {}
        for L, R in pairs:
            # Three or more columns are a real table for find_tables, not a term list.
            if any(o is not L and o is not R and abs(o['y0'] - L['y0']) < 2.5 and (o['x1'] <= L['x0'] + 2 or o['x0'] >= R['x1'] - 2) for o in lines): continue
            groups.setdefault(round(L['x0'] / 4), []).append((L, R))
        split = []
        for g in groups.values():
            g.sort(key=lambda p: p[1]['x0'])
            cur = [g[0]]
            for p in g[1:]:
                if p[1]['x0'] - cur[-1][1]['x0'] > 30: split.append(cur); cur = [p]
                else: cur.append(p)
            split.append(cur)
        used, out = set(), []
        for g in split:
            g.sort(key=lambda p: p[0]['y0'])
            if len({round(L['y0']) for L, _ in g}) < 3: continue
            if max(R['x0'] for _, R in g) - min(R['x0'] for _, R in g) > 40: continue
            # Split into runs of rows that follow each other closely.
            runs, cur = [], [g[0]]
            for p in g[1:]:
                if p[0]['y0'] - cur[-1][0]['y0'] > 4.5 * p[0]['size']: runs.append(cur); cur = [p]
                else: cur.append(p)
            runs.append(cur)
            for run in runs:
                if len(run) < 3: continue
                lx, rx1 = min(L['x0'] for L, _ in run), max(R['x1'] for _, R in run)
                rows = []
                for k, (L, R) in enumerate(run):
                    nxt = run[k + 1][0]['y0'] if k + 1 < len(run) else None
                    used.add(id(L)); used.add(id(R))
                    term, text = [L['text']], [R['text']]
                    last = R['y1']
                    for l in sorted(lines, key=lambda l: l['y0']):
                        if id(l) in used or l['y0'] <= R['y0'] + 1 or l['x0'] < lx - 12 or l['x0'] > rx1: continue
                        if nxt is not None and l['y0'] >= nxt - 1: break
                        if nxt is None and l['y0'] - last > l['size'] * 0.9: break
                        if is_display(l['font']) or abs(l['size'] - R['size']) > 1.2: break
                        if l['x0'] >= R['x0'] - 6 or l['x0'] < L['x1']: text.append(l['text']); used.add(id(l)); last = l['y1']
                    rows.append([' '.join(term), ' '.join(text)])
                y0 = run[0][0]['y0']
                # A label pair just above the first row is the header.
                head = [l for l in lines if 0 < y0 - l['y0'] < 2.2 * run[0][0]['size'] and l['font'].startswith('Lato') and lx - 8 <= l['x0'] <= rx1]
                if len(head) == 2:
                    head.sort(key=lambda l: l['x0']); rows.insert(0, [head[0]['text'], head[1]['text']])
                    for h in head: used.add(id(h))
                else:
                    rows.insert(0, ['', ''])
                out.append(((y0 - 1, last + 1), rows))
        return [l for l in lines if id(l) not in used], out

    def _render(self, clip):
        n = len(self.images) + sum(1 for b in self.blocks if b['kind'] == 'img')
        name = f'p{self.index + 1:04d}' + (f'-{n}' if clip else '') + '.jpg'
        path = os.path.join(self.img_dir, name)
        if not os.path.exists(path):
            r = pymupdf.Rect(clip) if clip else None
            zoom = 1.6 if clip else 1.9
            pix = self.page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=r, alpha=False)
            pix.save(path, jpg_quality=72)
        return f'{self.doc_id}/img/{name}'

    # --- reading order ----------------------------------------------------------------
    def ordered(self):
        """Full-width items split the page into bands; inside a band columns read left to right."""
        mid = self.w / 2
        items = sorted(self.blocks, key=lambda b: (b['y'], b['x']))
        def wide(b):
            return b['w'] > self.w * 0.5 and b['x'] < mid - 40 and b['x'] + b['w'] > mid + 40
        out, band = [], []
        def flush():
            if not band: return
            xs = sorted(set(round(b['x']) for b in band))
            cols = []
            for x in xs:
                if cols and x - cols[-1][-1] < 70: cols[-1].append(x)
                else: cols.append([x])
            starts = [c[0] for c in cols]
            def col(b):
                i = 0
                for k, s in enumerate(starts):
                    if round(b['x']) >= s - 1: i = k
                return i
            for k in range(len(starts)):
                out.extend(sorted([b for b in band if col(b) == k], key=lambda b: (b['y'], b['x'])))
            band.clear()
        for b in items:
            if wide(b) and b['kind'] != 'line' or (b['kind'] == 'line' and wide(b) and b['line']['size'] >= 9):
                flush(); out.append(b)
            else:
                band.append(b)
        flush()
        return self._place_refs(out)


def link_refs(text, doc_id, default_doc):
    """Turn 'page 19', 'pages 82–87', 'PH 13' and 'GM 40' into cross-reference links."""
    def sub(m):
        pre, word, a = m.group(1) or '', m.group(2), m.group(3)
        tgt = default_doc
        key = (pre.strip() or word).upper()
        if key in ('HANDBOOK', 'PH'): tgt = 'player-handbook'
        elif key in ('GM', 'GM REFERENCE MANUAL'): tgt = 'gm-manual'
        elif key == 'ADVENTURE BOOK': tgt = 'adventure-book'
        elif key == 'CODEX': tgt = 'godshard-reference'
        return f'<a class="xref" data-doc="{tgt}" data-page="{a}">{m.group(0)}</a>'
    return XREF.sub(sub, text)


def para_html(lines, doc_id):
    """Join lines into one paragraph, keeping bold and italic runs."""
    parts = []
    for i, l in enumerate(lines):
        for s in l['spans']:
            t = esc(s['text'])
            if 'Bold' in s['font'] or s['flags'] & 16: t = f'<b>{t}</b>'
            if ('Italic' in s['font'] or s['flags'] & 2) and not all('Italic' in x['font'] for x in l['spans']): t = f'<i>{t}</i>'
            parts.append(t)
        if i < len(lines) - 1:
            last = parts[-1]
            if last.endswith('-') and not last.endswith(' -'): parts[-1] = last[:-1]
            else: parts.append(' ')
    h = re.sub(r'</b>(\s*)<b>', r'\1', ''.join(parts))
    h = re.sub(r'</i>(\s*)<i>', r'\1', h)
    h = re.sub(r'\s+', ' ', h).strip()
    return link_refs(h, doc_id, doc_id)


def page_items(pg, body_size):
    """Group ordered blocks into headings, paragraphs, tables and images."""
    items = []
    cur, tip = [], False
    tip_y = None
    for b in pg.blocks:
        if b['kind'] == 'line' and b['line']['text'].upper() == 'AT THE TABLE':
            tip_y = b['y'] - 4
    def flush():
        nonlocal cur
        if cur:
            l0 = cur[0]
            items.append(dict(kind='p', lines=list(cur), italic=all(l['italic'] for l in cur),
                              bold=all(l['bold'] for l in cur), size=l0['size'], tip=l0.get('_tip', False), y=l0['y0']))
            cur = []
    for b in pg.ordered():
        if b['kind'] != 'line':
            flush(); items.append(dict(b)); continue
        l = b['line']
        l['_tip'] = tip_y is not None and l['y0'] >= tip_y
        if l['text'].upper() == 'AT THE TABLE':
            flush(); items.append(dict(kind='tiphead', y=l['y0'])); continue
        heading = (is_display(l['font']) and l['size'] >= body_size * 0.95) or l['size'] >= body_size * 1.55
        label = l['font'].startswith('Lato') and l['size'] < 11
        if heading or label:
            flush()
            if items and items[-1]['kind'] in ('h', 'label') and items[-1]['kind'] == ('h' if heading else 'label') \
                    and abs(items[-1]['size'] - l['size']) < 0.5 and l['y0'] - items[-1]['y1'] < l['size'] * 0.9:
                items[-1]['text'] += ' ' + l['text']; items[-1]['y1'] = l['y1']; continue
            items.append(dict(kind='h' if heading else 'label', text=l['text'], size=l['size'], y=l['y0'], y1=l['y1'], font=l['font']))
            continue
        if cur:
            p = cur[-1]
            same_col = abs(l['x0'] - p['x0']) < 30 or (l['x0'] > p['x0'] and l['x0'] - p['x0'] < 30)
            gap = l['y0'] - p['y1']
            style_change = (l['italic'] != p['italic'] and len(l['text']) > 25) or abs(l['size'] - p['size']) > 0.8 or l['_tip'] != p['_tip']
            starts_bold = l['spans'][0]['flags'] & 16 and not p['bold'] and len(l['spans']) > 1
            if l['text'].startswith('• '): flush(); cur.append(l); continue
            if not same_col or gap > p['size'] * 0.75 or gap < -2 or style_change or starts_bold:
                flush()
        cur.append(l)
    flush()
    return items


def items_html(items, doc_id, adventure, sizes):
    big, mid = sizes
    out, tip = [], []
    i = 0
    while i < len(items):
        it = items[i]
        k = it['kind']
        if k == 'h':
            lvl = 2 if it['size'] >= big else 3 if it['size'] >= mid else 4
            nxt = items[i + 1] if i + 1 < len(items) else None
            if nxt and nxt['kind'] == 'p' and STAT.match(nxt['lines'][0]['text']):
                body = [para_html(nxt['lines'], doc_id)]
                j = i + 2
                while j < len(items) and items[j]['kind'] == 'p' and abs(items[j]['size'] - nxt['size']) < 0.3 and not items[j]['italic'] \
                        and items[j]['lines'][0]['x0'] == nxt['lines'][0]['x0'] and items[j]['y'] - items[j - 1]['lines'][-1]['y1'] < 14:
                    body.append(para_html(items[j]['lines'], doc_id)); j += 1
                out.append(f'<details class="stat" open><summary>{esc(it["text"])}</summary>' + ''.join(f'<p>{b}</p>' for b in body) + '</details>')
                i = j; continue
            out.append(f'<h{lvl}>{esc(it["text"])}</h{lvl}>')
        elif k == 'label':
            out.append(f'<p class="label">{esc(it["text"])}</p>')
        elif k == 'tiphead':
            pass
        elif k == 'p':
            h = para_html(it['lines'], doc_id)
            if h.startswith('• ') and not it['tip']:
                li = f'<li>{h[2:].strip()}</li>'
                if out and out[-1].startswith('<ul class="pts">'): out[-1] = out[-1][:-5] + li + '</ul>'
                else: out.append(f'<ul class="pts">{li}</ul>')
                i += 1; continue
            if it['tip']: tip.append(f'<p>{h}</p>')
            elif it['italic'] and adventure and re.match(r'^[“"]', it['lines'][0]['text']):
                out.append(f'<blockquote class="readaloud">{h}</blockquote>')
            elif it['italic']:
                out.append(f'<p class="note"><i>{h}</i></p>')
            elif it['bold'] and len(h) < 120 and not h.startswith('<b>'):
                out.append(f'<p><b>{h}</b></p>')
            else:
                out.append(f'<p>{h}</p>')
        elif k == 'refs':
            out.append('<p class="refs">' + ' '.join(f'<a class="xref" data-doc="{doc_id}" data-page="{f["page"]}">{esc(f["label"])}, page {f["page"]}</a>' for f in it['refs']) + '</p>')
        elif k == 'table':
            rows = [[re.sub(r'\s+', ' ', c or '').strip() for c in r] for r in it['rows']]
            head, body = rows[0], rows[1:]
            t = '<table class="it">' + ('<thead><tr>' + ''.join(f'<th>{esc(c)}</th>' for c in head) + '</tr></thead>' if any(head) else '') + '<tbody>'
            t += ''.join('<tr>' + ''.join(f'<td>{link_refs(esc(c), doc_id, doc_id)}</td>' for c in r) + '</tr>' for r in body)
            out.append(t + '</tbody></table>')
        elif k == 'img':
            out.append(f'<figure><img data-lib="{esc(it["src"])}" alt="" loading="lazy"></figure>')
        i += 1
    if tip:
        out.append('<aside class="tip"><p class="label">At the table</p>' + ''.join(tip) + '</aside>')
    return out


def page_html(pg, doc_id, adventure, bs):
    """A picture page shows the page image, with its words available underneath for reading aloud and search."""
    hp = items_html(pg.items, doc_id, adventure, (bs * 2.3, bs * 1.35))
    if not pg.images: return hp
    figs = [f'<figure class="page"><img data-lib="{esc(src)}" alt="Page {pg.printed}" loading="lazy"></figure>' for src in pg.images]
    if not hp: return figs
    return figs + ['<details class="x"><summary>Text on this page</summary>' + '\n'.join(hp) + '</details>']


def text_of(items):
    parts = []
    for it in items:
        if it['kind'] in ('h', 'label'): parts.append(it['text'])
        elif it['kind'] == 'p': parts.append(' '.join(l['text'] for l in it['lines']))
        elif it['kind'] == 'refs': parts.append(' '.join(f"{f['label']} {f['page']}" for f in it['refs']))
        elif it['kind'] == 'table': parts.append(' '.join(' '.join(c or '' for c in r) for r in it['rows']))
    return re.sub(r'\s+', ' ', ' '.join(parts)).strip()


# Pages that were renamed keep the id that bookmarks and GM screens already use.
KEEP_IDS = {'running-your-first-session': 'first-sails-opening-run-sheet'}


def slug(s):
    s = re.sub(r'[’\'`]', '', s.lower())
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'section'


def body_size(pdf, pages):
    from collections import Counter
    c = Counter()
    for i in pages:
        for b in pdf[i].get_text('dict')['blocks']:
            for l in b.get('lines', []):
                for s in l['spans']:
                    if s['font'].startswith('LiberationSerif') and 'Bold' not in s['font']:
                        c[round(s['size'])] += len(s['text'])
    return c.most_common(1)[0][0] if c else 10


def convert(doc_id, path, title, audience, sort, summary, out_dir, adventure_pages=False):
    pdf = pymupdf.open(path)
    img_dir = os.path.join(out_dir, 'images', doc_id, 'img')
    os.makedirs(img_dir, exist_ok=True)
    n = pdf.page_count
    bs = body_size(pdf, range(0, n, max(1, n // 40)))
    pages = []
    for i in range(n):
        pg = Page(doc_id, pdf, i, img_dir)
        pg.items = page_items(pg, bs)
        pages.append(pg)
        if i % 50 == 0: print(f'  {doc_id}: page {i + 1}/{n}', file=sys.stderr)

    # Printed page numbers: read them where printed, otherwise use the most common offset.
    from collections import Counter
    off = Counter(p.printed - (p.index + 1) for p in pages if p.printed is not None)
    offset = off.most_common(1)[0][0] if off else 0
    for p in pages:
        if p.printed is None or p.printed - (p.index + 1) != offset: p.printed = p.index + 1 + offset

    toc = pdf.get_toc()
    if not toc or toc[0][2] > 1:
        toc = [[1, title, 1]] + toc
    # Several bookmarks can point at one page: later ones on the same page become aliases.
    entries = []
    for k, (lvl, t, pno) in enumerate(toc):
        t = re.sub(r'\s+', ' ', t).strip()
        entries.append(dict(level=min(lvl, 3), title=t, pdf=max(1, pno)))
    sections, used = [], set()
    for k, e in enumerate(entries):
        start = e['pdf']
        end = n
        for f in entries[k + 1:]:
            if f['pdf'] > start: end = f['pdf'] - 1; break
        alias = any(f['pdf'] == start for f in entries[:k])
        sid = slug(e['title']); sid = KEEP_IDS.get(sid, sid)
        while sid in used: sid += '-' + str(start)
        used.add(sid)
        pg_range = list(range(start - 1, end))
        sec = dict(id=sid, ord=k, level=e['level'], title=e['title'], page=pages[start - 1].printed, pdf_page=start,
                   pages=[pages[i].printed for i in pg_range])
        if alias:
            owner = next(s for s in sections if s['pdf_page'] == start)
            sec['html'] = f'<p class="note">This topic is on the same page as <a class="xref" data-doc="{doc_id}" data-page="{sec["page"]}">{esc(owner["title"])}</a>.</p>'
            sec['body'] = ''
            sec['pages'] = [sec['page']]
        else:
            html_parts, text_parts = [], []
            for i in pg_range:
                pg = pages[i]
                hp = page_html(pg, doc_id, adventure_pages, bs)
                if pg.nav:
                    hp.append('<nav class="pnav">' + ' '.join(f'<a class="xref" data-doc="{doc_id}" data-page="{p}">{esc(t)} · {p}</a>' for t, p in pg.nav) + '</nav>')
                html_parts.append(f'<section class="pg" data-page="{pg.printed}">' + '\n'.join(hp) + '</section>')
                text_parts.append(text_of(pg.items))
            sec['html'] = '\n'.join(html_parts)
            sec['body'] = ' '.join(text_parts)[:400000]
        sections.append(sec)
    bundle = dict(format='7ds-library-1', doc=dict(doc=doc_id, title=title, kind='book', audience=audience, summary=summary, sort=sort,
                                                     pdf_offset=offset, toc=[dict(id=s['id'], title=s['title'], level=s['level'], page=s['page']) for s in sections]),
                  sections=sections, adventure=[])
    return bundle, pages, offset, bs


# --- adventures ------------------------------------------------------------------------
CHECK = re.compile(r'(?:\bDC\s*(\d{1,2})\s+((?:[A-Z][a-z]+)(?:\s*\((?:[A-Z][a-z]+\s*)+\))?(?:\s+(?:check|save|saving throw))?)|((?:[A-Z][a-z]+)(?:\s*\([A-Z][a-z]+(?:\s[A-Z][a-z]+)?\))?)\s+(?:check|save)\s+(?:at\s+)?DC\s*(\d{1,2}))')
FOE = re.compile(r'^(.{2,40}?)\s+•\s+([A-Z]{1,3}-\d{1,3})$')


def scene_content(pages, idxs, doc_id, printed_to_node, maps_for, bs, title='', codes=()):
    c = dict(readaloud=[], npcs=[], checks=[], decisions=[], encounters=[], maps=[], source=doc_id)
    foes, html_parts, text_parts, tips = [], [], [], []
    for i in idxs:
        pg = pages[i]
        items = pg.items
        for k, it in enumerate(items):
            if it['kind'] == 'p':
                t = ' '.join(l['text'] for l in it['lines'])
                t = re.sub(r'\s+', ' ', t)
                if it['italic'] and re.match(r'^[“"]', t) and not it['tip']:
                    c['readaloud'].append(t)
                if it['tip']: tips.append(t)
                for m in CHECK.finditer(t):
                    dc = m.group(1) or m.group(4); sk = (m.group(2) or m.group(3) or '').strip()
                    sent = re.search(r'[^.]*' + re.escape(m.group(0)) + r'[^.]*\.?', t)
                    entry = dict(dc=int(dc), skill=sk, text=(sent.group(0).strip() if sent else '')[:400])
                    if entry not in c['checks'] and len(c['checks']) < 12: c['checks'].append(entry)
            if it['kind'] == 'h':
                fm = FOE.match(it['text'])
                nxt = items[k + 1] if k + 1 < len(items) else None
                if nxt and nxt['kind'] == 'p' and STAT.match(nxt['lines'][0]['text']):
                    stat = ' '.join(l['text'] for l in nxt['lines'])
                    j = k + 2
                    while j < len(items) and items[j]['kind'] == 'p' and abs(items[j]['size'] - nxt['size']) < 0.3 and not items[j]['italic'] \
                            and items[j]['lines'][0]['x0'] == nxt['lines'][0]['x0'] and items[j]['y'] - items[j - 1]['lines'][-1]['y1'] < 14:
                        stat += '\n' + ' '.join(l['text'] for l in items[j]['lines']); j += 1
                    stat = re.sub(r'[ \t]+', ' ', stat)
                    name = re.sub(r'\s+', ' ', fm.group(1).strip() if fm else it['text'])
                    tag = fm.group(2) if fm else ''
                    ac = re.match(r'AC (\d+)', stat); hp = re.match(r'AC \d+,\s*(\d+)\s*HP', stat)
                    c['npcs'].append(dict(name=name, tag=tag, text='', stat=stat))
                    foes.append(dict(name=name, ac=int(ac.group(1)) if ac else None, hp=int(hp.group(1)) if hp else None,
                                     count=1, kind='npc' if tag.startswith('H') else 'monster', text=stat, source=f'{doc_id} p.{pg.printed}'))
        for t, p in pg.nav:
            if re.match(r'^(?:Next|Back)', t) or True:
                tgt = printed_to_node.get(p)
                if tgt and (t, tgt) not in [(d['option'], d.get('next')) for d in c['decisions']]:
                    c['decisions'].append(dict(option=t, outcome='', next=tgt))
        hp = page_html(pg, doc_id, True, bs)
        html_parts.append('\n'.join(hp))
        text_parts.append(text_of(items))
    body = ' '.join(text_parts)
    c['maps'] = maps_for(title, body, codes)
    if foes: c['encounters'].append(dict(name='If a fight breaks out', text='Profiles from the book. Use only the ones the scene calls for.', foes=foes))
    if tips: c['rules'] = '\n\n'.join(tips)
    c['html'] = '\n'.join(html_parts)
    c['page'] = pages[idxs[0]].printed
    c['pdf'] = idxs[0] + 1
    c['meta'] = f'Adventure Book, page {pages[idxs[0]].printed}' + (f'–{pages[idxs[-1]].printed}' if len(idxs) > 1 else '')
    for k in [k for k, v in c.items() if v in ([], '', None)]: del c[k]
    return c


def build_adventures(pages, pdf_toc, bs):
    """Two templates from the Adventure Book: the main voyage and The Last Lantern."""
    toc = [(l, re.sub(r'\s+', ' ', t).strip(), p) for l, t, p in pdf_toc]
    # Map pages carry a "Cartographer's collection" header, GM ONLY or PLAYER REVEAL, a code and a name.
    maps = []
    for pg in pages:
        lines = [l for l in pg.page.get_text().split('\n') if l.strip()]
        if len(lines) < 4 or 'CARTOGRAPHER' not in lines[0].upper() or not pg.images: continue
        kind = lines[1].strip().upper()
        if kind not in ('GM ONLY', 'PLAYER REVEAL'): continue
        maps.append(dict(code=lines[2].strip(), name=lines[3].strip(), player=kind == 'PLAYER REVEAL', src=pg.images[0]))
    def map_entries(code):
        return [dict(label=f"{m['code']} · {m['name']}", library_path=m['src'], player=m['player']) for m in maps if m['code'] == code]
    # The expedition navigator names each expedition's maps.
    exp_codes = {}
    for pg in pages[:12]:
        t = pg.page.get_text()
        for m in re.finditer(r'(DS\d{2})[^\n]*\n[^\n]*·\s*([T\d/ A-F]+)', t):
            exp_codes[m.group(1)] = re.findall(r'T\d{2}[A-F]?', m.group(2))
    def maps_for(title, body, extra_codes=()):
        codes = list(extra_codes)
        codes += re.findall(r'\b(T\d{2}[A-F]?|S\d{2}|MAP-DS-(?:\d{2}|DIVIDE))\b', body)
        low_t, low_b = title.lower(), body.lower()
        for m in maps:
            name = m['name'].lower()
            if name and (name in low_t or low_t.replace('the ', '') == name or (len(name) >= 12 and name in low_b and not name.startswith('the last lantern'))):
                codes.append(m['code'])
        out = []
        for c in dict.fromkeys(codes):
            for e in map_entries(c):
                if e not in out: out.append(e)
        return out[:8]

    def node(nid, parent, kind, title, sort, content=None):
        return dict(id=nid, parent=parent, kind=kind, title=title, sort=sort, content=content or {})

    def run(entries, first, last):
        """entries: (title, pdf page) in order; returns page index lists per entry."""
        out = []
        for k, (t, p) in enumerate(entries):
            end = entries[k + 1][1] - 1 if k + 1 < len(entries) else last
            out.append((t, list(range(p - 1, max(p, end)))))
        return out

    templates = {}
    # The main voyage: 1.x are locations; the bookmarks after each are its scenes.
    mv = [(t, p) for l, t, p in toc if 13 <= p <= 52 and l == 2]
    ex = [(t, p) for l, t, p in toc if 54 <= p <= 80 and l == 2]
    isl = [(t, p) for l, t, p in toc if 90 <= p <= 117 and l == 2]
    ll = [(t, p) for l, t, p in toc if 370 <= p <= 392 and l == 2]

    def assemble(doc, title, summary, chapters):
        nodes, printed_to_node, plan = [node('root', None, 'adventure', title, 0, {'summary': summary})], {}, []
        for ci, (ctitle, groups) in enumerate(chapters):
            cid = f'c{ci}'
            nodes.append(node(cid, 'root', 'chapter', ctitle, ci))
            for gi, (gtitle, scenes) in enumerate(groups):
                lid = f'{cid}-l{gi}'
                nodes.append(node(lid, cid, 'location', gtitle, gi))
                dsm = re.match(r'^(DS\d{2})', gtitle) or (re.match(r'^Fortune Beneath', gtitle) and ['DS01'])
                codes = exp_codes.get(dsm[0] if isinstance(dsm, list) else dsm.group(1), []) if dsm else []
                for si, (stitle, idxs) in enumerate(scenes):
                    sid = f'{lid}-s{si}'
                    plan.append((sid, lid, stitle, si, idxs, codes))
                    for i in idxs: printed_to_node.setdefault(pages[i].printed, sid)
        for sid, lid, stitle, si, idxs, codes in plan:
            nodes.append(node(sid, lid, 'scene', stitle, si, scene_content(pages, idxs, 'adventure-book', printed_to_node, maps_for, bs, stitle, codes)))
        # Decisions pointing back at their own scene add nothing.
        for n in nodes:
            ds = n['content'].get('decisions')
            if ds is not None:
                n['content']['decisions'] = [d for d in ds if d['next'] != n['id']]
                if not n['content']['decisions']: del n['content']['decisions']
        return dict(format='7ds-library-1', doc=dict(doc=doc, title=title, kind='adventure', audience='gm', summary=summary, sort=10 if doc == 'dawning-sea' else 11, toc=[]),
                    sections=[], adventure=nodes)

    def by_location(entries, start_rx, last):
        groups = []
        for t, idxs in run(entries, entries[0][1], last):
            m = re.match(start_rx, t)
            if m or not groups:
                name = t if not m else t
                groups.append((name, []))
                scene_title = re.sub(r'^(?:\d+\.\d+|DS\d{2})\s+', '', t)
                groups[-1][1].append((scene_title, idxs))
            else:
                groups[-1][1].append((t, idxs))
        return groups

    main = by_location(mv, r'^\d+\.\d+\s', 52)
    exp = by_location(ex, r'^DS\d{2}\s', 80)
    islands = [(t, [(t, idxs)]) for t, idxs in run(isl, 90, 117)]
    templates['dawning-sea'] = assemble('dawning-sea', 'The Dawning Sea',
        'The main voyage, the optional expeditions and the islands, ready to run.',
        [('The main voyage', main), ('Optional expeditions', exp), ('Fifteen islands', islands)])
    ll_groups = [('Bellhaven', [(t, idxs) for t, idxs in run(ll, 370, 392)])]
    templates['last-lantern'] = assemble('last-lantern', 'The Last Lantern',
        'The alternate opening adventure, ready to run.', [('The Last Lantern', ll_groups)])
    return templates


def write(bundle, out_dir):
    path = os.path.join(out_dir, bundle['doc']['doc'] + '.json')
    with open(path, 'w') as f: json.dump(bundle, f, ensure_ascii=False)
    print(f'wrote {path} ({os.path.getsize(path) // 1024} KB)', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--books', required=True)
    ap.add_argument('--out', default='library-out')
    ap.add_argument('--only', nargs='*')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    for doc_id, fn, title, aud, sort, summary in DOCS:
        if a.only and doc_id not in a.only: continue
        print(f'{doc_id} ← {fn}', file=sys.stderr)
        bundle, pages, offset, bs = convert(doc_id, os.path.join(a.books, fn), title, aud, sort, summary, a.out, adventure_pages=doc_id == 'adventure-book')
        write(bundle, a.out)
        if doc_id == 'adventure-book':
            pdf = pymupdf.open(os.path.join(a.books, fn))
            for t in build_adventures(pages, pdf.get_toc(), bs).values(): write(t, a.out)


if __name__ == '__main__':
    main()
