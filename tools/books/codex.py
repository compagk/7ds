#!/usr/bin/env python3
"""Build the campaign codex (quests, NPCs, factions, places, events, items) for The Dawning Sea.

The entries are added to the root of the 'dawning-sea' adventure bundle (content.codex). A DM loads
them into a campaign from the Adventure guide or the NPCs & places page; every entry starts GM-only.

    python3 tools/books/codex.py --book /path/7DS_Adventure_Book.pdf --bundle /private/library-out/dawning-sea.json

Like convert.py, the output holds the book's own words and must never be committed.
"""
import argparse, json, re, sys, os
import pymupdf
sys.path.insert(0, os.path.dirname(__file__))
import convert as C

SPLIT = re.compile(r'^(.+?)\s+/\s+(.+)$')


def page_items(pdf, pno, bs, tmp):
    pg = C.Page('adventure-book', pdf, pno - 1, tmp)
    return pg, C.page_items(pg, bs)


def ptext(it):
    return re.sub(r'\s+', ' ', ' '.join(l['text'] for l in it['lines'])).strip()


def entries(pdf, pages, bs, tmp, match, min_size=12.5):
    """Headings that match, each with the paragraphs that follow it (until the next heading)."""
    out = []
    for pno in pages:
        pg, items = page_items(pdf, pno, bs, tmp)
        cur = None
        for it in items:
            if it['kind'] == 'h':
                m = match(it['text']) if it['size'] >= min_size else None
                cur = None
                if m:
                    cur = dict(head=it['text'], m=m, paras=[], page=pg.printed)
                    out.append(cur)
            elif it['kind'] == 'p' and cur is not None and not it['tip']:
                cur['paras'].append(ptext(it))
            elif it['kind'] in ('label', 'tiphead', 'table'):
                cur = None
    return out


def clip(paras, limit=1400):
    s = '\n\n'.join(p for p in paras if p)
    return s if len(s) <= limit else s[:limit].rsplit(' ', 1)[0] + ' …'


def first_paras(pdf, pno, bs, tmp, n=3):
    pg, items = page_items(pdf, pno, bs, tmp)
    paras, started = [], False
    for it in items:
        if it['kind'] == 'h':
            started = True; continue
        if it['kind'] == 'p' and started and not it['tip']:
            t = ptext(it)
            if len(t) > 20: paras.append(t)
            if len(paras) >= n: break
    return pg.printed, paras


def build(book):
    pdf = pymupdf.open(book)
    bs = C.body_size(pdf, range(0, pdf.page_count, max(1, pdf.page_count // 40)))
    tmp = '/tmp/7ds-codex-img'; os.makedirs(tmp, exist_ok=True)
    toc = [(l, re.sub(r'\s+', ' ', t).strip(), p) for l, t, p in pdf.get_toc()]
    codex = []

    def add(kind, name, summary, page, status='', sort=0, extra=None):
        codex.append(dict(kind=kind, name=name[:160], summary=summary[:8000], status=status, sort=sort,
                          data=dict(source='adventure-book', page=page, **(extra or {}))))

    # Quests: the ten steps of the main voyage, then the optional expeditions.
    k = 0
    for l, t, p in toc:
        if re.match(r'^\d+\.\d+\s', t) and 13 <= p <= 52:
            page, paras = first_paras(pdf, p, bs, tmp)
            add('quest', t, clip(paras + [f'Adventure Book, page {page}.'], 1600), page, 'active' if k == 0 else 'rumor', k); k += 1
    exp = [(t, p) for l, t, p in toc if 54 <= p <= 80 and l == 2 and (re.match(r'^DS\d{2}\s', t) or p == 54)]
    for t, p in exp:
        name = t if t.startswith('DS') else 'DS01 ' + t
        page, paras = first_paras(pdf, p, bs, tmp)
        add('quest', name, clip(paras + [f'Optional expedition. Adventure Book, page {page}.'], 1600), page, 'rumor', k); k += 1

    # People: "Name / 001" entries in People of the Dawning Sea.
    start = next(p for l, t, p in toc if t == 'People of the Dawning Sea')
    end = next(p for l, t, p in toc if t == 'Combat profiles')
    for i, e in enumerate(entries(pdf, range(start, end), bs, tmp, lambda h: re.match(r'^(.+?)\s+/\s+(\d{3})$', h))):
        add('npc', e['m'].group(1), clip(e['paras'], 1800), e['page'], '', i, dict(ref=e['m'].group(2)))

    # Factions and the living calendar.
    fpage = next(i + 1 for i in range(pdf.page_count) if 'What Each Faction Wants' in pdf[i].get_text())
    for i, e in enumerate(entries(pdf, [fpage], bs, tmp, lambda h: h if h not in ('Relationship Procedure', 'What Each Faction Wants') else None)):
        m = SPLIT.match(e['head'])
        name, lead = (m.group(1), m.group(2)) if m else (e['head'], '')
        add('faction', name, clip(([f'Who speaks for it: {lead}.'] if lead else []) + e['paras'], 1800), e['page'], 'neutral', i)
    for i, e in enumerate(entries(pdf, [fpage + 1], bs, tmp, lambda h: SPLIT.match(h) if h.startswith('Thread') else None)):
        add('event', e['m'].group(2), clip(e['paras'], 1800), e['page'], 'upcoming', i, dict(thread=e['m'].group(1)))

    # Places: the islands.
    for i, (t, p) in enumerate([(t, p) for l, t, p in toc if 90 <= p <= 117 and l == 2]):
        page, paras = first_paras(pdf, p, bs, tmp, n=4)
        add('location', t, clip(paras + [f'Adventure Book, page {page}.'], 1600), page, 'unvisited', i)

    # Relics the voyage turns up.
    for i, (t, p) in enumerate([(t, p) for l, t, p in toc if t in ('The Hook of Returning', 'The Crooked Coin')]):
        page, paras = first_paras(pdf, p, bs, tmp, n=2)
        add('item', t, clip(paras + [f'Adventure Book, page {page}.'], 1200), page, '', i)
    return codex


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--book', required=True)
    ap.add_argument('--bundle', required=True)
    a = ap.parse_args()
    codex = build(a.book)
    b = json.load(open(a.bundle))
    root = next(n for n in b['adventure'] if n['parent'] is None)
    root['content']['codex'] = codex
    json.dump(b, open(a.bundle, 'w'), ensure_ascii=False)
    from collections import Counter
    print(Counter(c['kind'] for c in codex), file=sys.stderr)


if __name__ == '__main__':
    main()
