#!/usr/bin/env python3
"""Lists, in campaigns/index.html, the scripts each page of the campaign site needs, so the browser asks
for them all at once instead of finding them one inside another. Run it after changing which script
imports which:  python3 tools/preload.py        (--check only says whether the list is up to date)
A list that is out of date does no harm; pages then just open a little slower."""
import json, os, re, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'campaigns'))
IMPORT = re.compile(r"^\s*(?:import|export)\b[^;'\"(]*?from\s*'(\.[^']+)'|^import\s*'(\.[^']+)'", re.M)

def needs(first, but=()):
    seen, todo = [], [first]
    while todo:
        f = todo.pop(0)
        if f in seen or f in but: continue
        seen.append(f); src = open(f).read()
        todo += [os.path.normpath(os.path.join(os.path.dirname(f), a or b)) for a, b in IMPORT.findall(src)]
    return sorted(seen)

name = lambda f: re.sub(r'^js/|\.js$', '', f)
main = needs('js/main.js')
always = sorted(set(main) | set(needs('js/campaign.js')))
code = open('js/campaign.js').read()
pages = dict(re.findall(r"(\w+): \(\) => import\('\./(\w+)\.js'\)", re.search(r'const CODE = \{.*?\};', code, re.S)[0]))
lists = {'': [name(f) for f in always if f != 'js/main.js']}
for f in sorted(set(pages.values())): lists[f] = [name(x) for x in needs(f'js/{f}.js', always)]
lists['3d'] = [name(x) for x in needs('js/table3d.js', always + needs('js/tabletop.js')) + ['js/gametable.js']]
data = json.dumps({'of': pages, 'js': lists}, separators=(',', ':'), sort_keys=True)
html = open('index.html').read()
new, n = re.subn(r'(/\*lists\*/).*?(/\*end\*/)', lambda m: m[1] + data + m[2], html, flags=re.S)
if n != 1: sys.exit('index.html has no place for the lists')
if '--check' in sys.argv: sys.exit(0 if new == html else 'campaigns/index.html is out of date: run python3 tools/preload.py')
open('index.html', 'w').write(new)
