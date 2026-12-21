#!/usr/bin/env python3
"""Add the Adventure Book's player handouts and player maps to the adventure bundles.

Each handout page is rendered to an image (images/adventure-book/img/h####.jpg) and listed in the
adventure's root content as content.handouts. A DM loads them into a campaign's Handouts page,
where they start GM-only until revealed. GM-only pages (trackers, private ledgers, GM maps) are
never included.

    python3 tools/books/handouts.py --book /path/7DS_Adventure_Book.pdf --out /private/library-out

Like convert.py, the output must never be committed.
"""
import argparse, json, os, re
import pymupdf

# Printed handout pages are identified by PDF page number (1-based) from the book's contents.
PORTRAITS = [191, 192, 193, 194, 248, 249, 250, 251]
PACK = list(range(208, 245))           # handout pack, ends before a GM-only tracker page
GM_ONLY_MARKERS = ('GAME MASTER', 'GM ONLY', 'PRIVATE GM')
PROPS = list(range(394, 404))          # The Last Lantern props


def lines_of(page):
    return [l.strip() for l in page.get_text().split('\n') if l.strip()]


def title_of(L):
    if len(L) >= 2 and re.sub(r'\s+', '', L[1]).upper().startswith('GODSHARD'):
        return f'Godshard card: {L[0]}'
    if L and 'CARTOGRAPHER' in L[0].upper() and len(L) >= 4:
        return f'{L[2]} · {L[3]}'
    if L and L[0].upper().startswith('7 DEADLY SEAS') and len(L) >= 2:
        t = L[1]
        return f'{t} · {L[2]}' if re.match(r'^PH-\d+', t) and len(L) > 2 else t
    if len(L) >= 2 and 'HARBOR NOTICE' in re.sub(r'\s+', ' ', L[1]).replace(' ', '').upper().replace('HARBORNOTICE', 'HARBOR NOTICE'):
        return f'Harbor notice: {L[0]}' + (f' · {L[2]}' if len(L) > 2 else '')
    return L[0] if L else 'Handout'


def is_gm_only(L):
    head = ' '.join(L[:3]).upper()
    return any(m in head for m in GM_ONLY_MARKERS) and 'PLAYER' not in head


def render(page, path, zoom=1.6):
    if not os.path.exists(path):
        page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).save(path, jpg_quality=72)


def render_upright(page, path, long_side=1800):
    # Landscape maps are stored turned a quarter (/Rotate 90) so they print on portrait paper.
    # Render them without that turn, so they lie the right way up on the virtual tabletop.
    # Always re-rendered, so running this again never turns a picture twice.
    turn = page.rotation
    page.set_rotation(0)
    try:
        zoom = long_side / max(page.rect.width, page.rect.height)
        page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).save(path, jpg_quality=75)
    finally:
        page.set_rotation(turn)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--book', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    pdf = pymupdf.open(a.book)
    img_dir = os.path.join(a.out, 'images', 'adventure-book', 'img')
    os.makedirs(img_dir, exist_ok=True)
    have = set(os.listdir(img_dir))
    turned = []

    def entry(pno, kind, group):
        page = pdf[pno - 1]
        L = lines_of(page)
        if is_gm_only(L): return None
        name = f'h{pno:04d}.jpg'
        if kind == 'map' and f'p{pno:04d}.jpg' in have: name = f'p{pno:04d}.jpg'
        if kind == 'map' and page.rotation: render_upright(page, os.path.join(img_dir, name)); turned.append(name)
        else: render(page, os.path.join(img_dir, name))
        title = re.sub(r'\s*·\s*Player handout.*$', '', re.sub(r'\s+', ' ', title_of(L))).strip()[:150]
        return dict(title=title, kind=kind, group=group, library_path=f'adventure-book/img/{name}', page=pno + 1)

    def maps(first, last):
        out = []
        for p in range(first, last + 1):
            L = lines_of(pdf[p - 1])
            if L and 'CARTOGRAPHER' in L[0].upper() and len(L) > 1 and L[1].upper() == 'PLAYER REVEAL':
                e = entry(p, 'map', 'Player maps')
                if e: out.append(e)
        return out

    toc = [(l, re.sub(r'\s+', ' ', t).strip(), p) for l, t, p in pdf.get_toc()]
    pl_start = next(p for l, t, p in toc if t == 'Player reveal maps')
    pl_end = next(p for l, t, p in toc if t.startswith('The Last Lantern'))

    ds = [e for e in (entry(p, 'image', 'Portraits and records') for p in PORTRAITS) if e]
    ds += [e for e in (entry(p, 'map' if 'CARTOGRAPHER' in (lines_of(pdf[p - 1]) or [''])[0].upper() else 'image', 'Handout pack') for p in PACK) if e]
    ds += maps(202, 207) + maps(pl_start + 1, pl_end - 1)
    ll = [e for e in (entry(p, 'image', 'Props') for p in PROPS) if e] + maps(202, 204)

    for doc, items in (('dawning-sea', ds), ('last-lantern', ll)):
        path = os.path.join(a.out, doc + '.json')
        b = json.load(open(path))
        root = next(n for n in b['adventure'] if n['parent'] is None)
        root['content']['handouts'] = items
        json.dump(b, open(path, 'w'), ensure_ascii=False)
        print(doc, len(items), 'handouts')
    print(len(set(turned)), 'maps turned the right way up')


if __name__ == '__main__':
    main()
