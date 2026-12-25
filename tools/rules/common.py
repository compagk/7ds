"""What the converters share: ids, writing a game's files, and turning HTML into the light text the site draws
(blank line = new paragraph, "- " = list, "### " = heading, **bold**, *italic*, | a | b | = table row)."""
import html, json, os, re

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'characters', 'rules')
slug = lambda s: re.sub(r'[^a-z0-9]+', '_', s.lower().replace("'", '').replace('’', '')).strip('_')
load = lambda p: json.load(open(p, encoding='utf-8'))

def write(game, core, **files):
    folder = os.path.join(OUT, game); os.makedirs(folder, exist_ok=True)
    core['files'] = {k: f'{k}.json' for k in files}
    for name, data in [('core', core), *files.items()]:
        with open(os.path.join(folder, f'{name}.json'), 'w', encoding='utf-8') as f: json.dump(clean(data), f, ensure_ascii=False, separators=(',', ':'))
    print(game, {n: os.path.getsize(os.path.join(folder, f'{n}.json')) // 1024 for n in ['core', *files]}, 'KB')

def clean(x):
    """Leaves out empty values, so the files stay small."""
    if isinstance(x, dict): return {k: clean(v) for k, v in x.items() if v not in (None, '', [], {})}
    if isinstance(x, list): return [clean(v) for v in x]
    return x

def table(m):
    rows = []
    for r in re.findall(r'<tr[^>]*>(.*?)</tr>', m[0], re.S):
        cells = [re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', c)).strip().replace('|', '/') for c in re.findall(r'<t[hd][^>]*>(.*?)</t[hd]>', r, re.S)]
        if any(cells): rows.append('| ' + ' | '.join(cells) + ' |')
    return '\n\n' + '\n'.join(rows) + '\n\n'

def text(h):
    h = re.sub(r'<table.*?</table>', table, h or '', flags=re.S)
    h = re.sub(r'\s*\n\s*', ' ', re.sub(r'(\n\|[^\n]*)', lambda m: m[0].replace('\n', '\x00'), h))
    h = h.replace('\x00', '\n')
    h = re.sub(r'<h[1-6][^>]*>(.*?)</h[1-6]>', r'\n\n### \1\n\n', h)
    h = re.sub(r'<(strong|b)>\s*(.*?)\s*</\1>', r'**\2** ', h); h = re.sub(r'<(em|i)>\s*(.*?)\s*</\1>', r'*\2* ', h)
    h = re.sub(r'<li[^>]*>\s*(<p>)?', '\n- ', h); h = re.sub(r'</?(p|ul|ol|div|section|blockquote|dl|dt|dd)[^>]*>|<hr\s*/?>', '\n\n', h); h = re.sub(r'<br\s*/?>', '\n', h)
    h = html.unescape(re.sub(r'<[^>]+>', '', h)).replace('\xa0', ' ')
    h = re.sub(r'[ \t]+', ' ', h); h = re.sub(r' ([,.;:)])', r'\1', h); h = re.sub(r'\n[ \t]+', '\n', h); h = re.sub(r'(\n- [^\n]*)\n\n(?=- )', r'\1\n', h)
    return re.sub(r'\n{3,}', '\n\n', h).strip()
