#!/usr/bin/env python3
"""Builds characters/rules/<id>/book/: the rules a publisher released for anyone to use, for the "Rules" pages of
characters/js/play.js. For the games whose books are not free, see play.md in their folders (our own words).
    python3 tools/rules/books.py <folder with the sources> [game ...]
The folder holds checkouts of open5e/open5e-api (open5e), foundryvtt/pf2e (pf2e), fate-srd/fate-srd-content (fate),
amazingrando/blades-in-the-dark-srd-content (blades) and yochaigal/cairn (cairn). The 2024 rules are read from the PDF
that Wizards of the Coast publishes (inside open5e), which needs `pip install pymupdf`.

index.json lists the parts: {id, name, gm: for the game master, file, list: what a searchable list holds, by: its filter}.
A text part is Markdown with "## " sections. A list part is [{n: name, l: level, k: kind, t: text}]."""
import glob, html, json, os, re, shutil, sys
from collections import defaultdict
from functools import reduce
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import OUT, load, slug

SRC = os.path.abspath(sys.argv[1]); ONLY = sys.argv[2:]
read = lambda *p: open(os.path.join(SRC, *p), encoding='utf-8').read()

# ---------- Markdown the site can draw ----------
def md(t):
    t = re.sub(r'\A---\n.*?\n---\n', '', t, flags=re.S)
    t = re.sub(r'\[!\[[^\]]*\]\([^)]*\)[^\n]*|!\[[^\]]*\]\([^)]*\)(\{[^}]*\})?|\{:[^}]*\}', '', t)
    t = re.sub(r'<br\s*/?>', ' ', t); t = re.sub(r'</?(?:strong|b)>', '**', t); t = re.sub(r'</?(?:em|i)>', '*', t); t = re.sub(r'<[^>\n]+>', '', t)
    t = re.sub(r'\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)', r'\1', t); t = re.sub(r'(?<=[^\s|:-])---?(?=[^\s|:-])', '—', html.unescape(t).replace('\xa0', ' ')); t = re.sub(r'\\([^\w\s])', r'\1', t); t = re.sub(r' ?\(\**(?:see )?page XX\**\)|\**,? ?(?:on )?page XX\**', '', t)
    t = re.sub(r'(?<![\w*])__(.+?)__(?!\w)', r'**\1**', t); t = re.sub(r'(?<!\w)_([^_\n]+)_(?!\w)', r'*\1*', t)
    t = re.sub(r'\*{2}\s*\*{2}|(?<!\*)\*\*(?=\s*$)', '', t)
    out = []
    for l in t.split('\n'):
        l = l.rstrip()
        if re.fullmatch(r'\s*([-*_]\s*){3,}|\\newpage|\s*#+\s*', l): l = ''
        l = re.sub(r'^\s*>\s?', '', l); l = re.sub(r'^\s*[-*+•]\s+', '- ', l); l = re.sub(r'^\s+', '', l)
        if l.startswith('|'): l = re.sub(r'\s{2,}', ' ', l)
        if l.count('**') % 2: l = l.replace('**', '') # a pair that was never closed
        out.append(l)
    t = '\n'.join(out)
    t = re.sub(r'([^\n])\n(\|)', lambda m: m[0], t)
    t = re.sub(r'(?m)^(?!\|)(.+)\n(?=\|)', r'\1\n\n', t); t = re.sub(r'(?m)^(\|.*)\n(?!\||\n|\Z)', r'\1\n\n', t) # tables stand alone
    t = re.sub(r'(?m)^(#{1,6} .*)\n(?!\n)', r'\1\n\n', t); t = re.sub(r'(?m)^(- .*)\n\n+(?=- )', r'\1\n', t)
    return re.sub(r'\n{3,}', '\n\n', t).strip()

def chapters(t):
    """[(chapter, [(section, text)])]: "# " and "## " headings; what stands before the first section keeps the chapter's name."""
    out = []
    for c in re.split(r'(?m)^# ', '\n' + t)[1:]:
        name, _, body = c.partition('\n'); bits = re.split(r'(?m)^## ', body); secs = [(name.strip(), bits[0].strip())] if bits[0].strip() else []
        for s in bits[1:]:
            n, _, b = s.partition('\n'); secs.append((n.strip(' *'), b.strip()))
        out.append((name.strip(' *'), secs))
    return out
whole = lambda secs: '\n\n'.join(t if i == 0 and n is None else f'### {n}\n\n{t}' for i, (n, t) in enumerate(secs))

class Book:
    def __init__(self, game): self.game, self.parts = game, []
    def text(self, id, name, secs, gm=False):
        secs = [(n, re.sub(r'(?m)^#{1,2} ', '### ', t)) for n, t in secs if t.strip()]
        self.parts.append((dict(id=id, name=name, gm=gm, file=f'{id}.md'), '\n\n'.join(f'## {n}\n\n{t}' for n, t in secs) + '\n'))
    def list(self, id, name, rows, what, by=None, gm=False):
        self.parts.append((dict(id=id, name=name, gm=gm, file=f'{id}.json', list=what, by=by, count=len(rows)), rows))
    def write(self, credit, fix=lambda s: s):
        folder = os.path.join(OUT, self.game, 'book'); shutil.rmtree(folder, ignore_errors=True); os.makedirs(folder); total = 0
        for p, data in list(self.parts):
            if not isinstance(data, str) and sum(len(r['t']) for r in data) > 600000: # a long list keeps its texts in pieces, each fetched when it is opened
                p['pieces'] = 60; size = p['pieces']
                for i in range(0, len(data), size):
                    f = json.dumps([fix(r['t']) for r in data[i:i + size]], ensure_ascii=False, separators=(',', ':')); total += len(f.encode()); open(os.path.join(folder, f"{p['id']}-{i // size}.json"), 'w', encoding='utf-8').write(f)
                data = [{k: v for k, v in r.items() if k != 't'} for r in data]
            s = re.sub(r'[ \t]+\n', '\n', fix(data)) if isinstance(data, str) else json.dumps([{k: fix(v) if isinstance(v, str) else v for k, v in r.items() if v not in (None, '')} for r in data], ensure_ascii=False, separators=(',', ':'))
            s = s.replace('],[', '],\n[') if not isinstance(data, str) else s
            open(os.path.join(folder, p['file']), 'w', encoding='utf-8').write(s); total += len(s.encode())
            print(f"  {self.game}/{p['file']}: {len(s.encode()) // 1024} KB", f"{len(data)} rows" if not isinstance(data, str) else f"{s.count(chr(10) + '## ') + 1} sections")
        json.dump({'credit': credit, 'parts': [{k: v for k, v in p.items() if v} for p, _ in self.parts]}, open(os.path.join(folder, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(self.game, total // 1024, 'KB')

# ---------- Fate ----------
def fate():
    t = read('fate', 'docs', 'markdown', 'Fate-Condensed-SRD-CC-BY.md'); C = dict(chapters(md(t))); B = Book('fate')
    B.text('start', 'Making characters', C['Introduction'] + C['Getting Started'])
    B.text('dice', 'Taking action', C['Taking Action, Rolling the Dice']); B.text('aspects', 'Aspects and fate points', C['Aspects and Fate Points'])
    B.text('scenes', 'Challenges, contests, conflicts', C['Challenges, Conflicts, and Contests']); B.text('growing', 'Advancement', C['Advancement'])
    B.text('gm', 'Being the game master', C['Being the Game Master'], True); B.text('options', 'Optional rules', C['Optional Rules'], True)
    k = read('fate', 'docs', 'markdown', 'fate-system-toolkit-SRD.md'); k = k[k.index('#>1:') if '#>1:' in k else k.index('#>'):]
    k = re.sub(r'(?m)^\s*(#+)>(.*?)</h\d>\s*$', r'\1 \2', k)
    kit = [(re.sub(r'^\d+: ', '', n), s) for n, s in chapters(md(k)) if s and not re.search(r'Foreword|License|Index|Veterans', n)]
    B.list('toolkit', 'Toolkit: bend the rules', [dict(n=sn if sn[:2] != n[:2] or sn in n else sn, k=n, t=t) for n, s in kit for sn, t in ((re.sub(r'^\d+: ', '', a), b) for a, b in s) if len(t) > 80], 'ideas', 'kind', True)
    B.write('This work is based on Fate Condensed (found at http://www.faterpg.com/), a product of Evil Hat Productions, LLC, developed, authored, and edited by PK Sullivan, Ed Turner, Leonard Balsera, Fred Hicks, Richard Bellingham, Robert Hanz, Ryan Macklin, and Sophie Lagacé, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/). This work is based on the Fate System Toolkit (found at http://www.faterpg.com/), a product of Evil Hat Productions, LLC, developed, authored, and edited by Robert Donoghue, Brian Engard, Brennan Taylor, Mike Olson, Mark Diaz Truman, Fred Hicks, and Matthew Gandy, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/).')

# ---------- Forged in the Dark ----------
def fitd():
    C = dict(chapters(md(read('blades', 'Blades-in-the-Dark-SRD.md').replace('&#x25CF;', '●').replace('&#x25CB;', '○')))); B = Book('fitd'); print('  chapters', [(k, len(v)) for k, v in C.items()])
    left = set(C); pick = lambda *names: [s for n in names for s in (left.discard(n) or C[n])]
    B.text('basics', 'The basics', pick('The Basics', 'The Core System')); B.text('actions', 'Actions and stress', pick('Actions & Attributes', 'Stress & Trauma', 'Action Roll', 'Effect', 'Setting Position & Effect'))
    B.text('trouble', 'Consequences and harm', pick('Consequences and Harm', 'Resistance and Armor', 'Fortune Roll', 'Gathering Information', 'Progress clocks'))
    B.text('people', 'Characters and crews', pick('Characters', 'Character creation', 'Character playbook', 'Crew creation', 'Crew playbook', 'Advancement', 'Coin and Stash'))
    B.text('score', 'The score', pick('The Score', 'Planning & engagement', 'Teamwork')); B.text('downtime', 'Downtime', pick('Downtime', 'Payoff', 'Heat', 'Entanglements', 'Downtime activities'))
    rest = [n for n in C if n in left]
    B.text('gm', 'Running the game', pick(*rest), True); print('  gm part:', rest)
    B.write('From the Blades in the Dark System Reference Document © One Seven Design, licensed under Creative Commons Attribution 3.0.')

# ---------- Cairn ----------
def cairn():
    P = lambda n: (chapters(md(read('cairn', 'second-edition', 'players-guide', n + '.md'))) or [('', [])])[0][1]; W = lambda n: (chapters(md(read('cairn', 'second-edition', 'wardens-guide', n + '.md'))) or [('', [])])[0][1]
    B = Book('cairn2e')
    B.text('start', 'Overview and principles', P('overview-and-principles')); B.text('rules', 'Core rules', P('core-rules')); B.text('exploring', 'Exploring and travel', P('procedures')); B.text('market', 'Marketplace', P('marketplace'))
    B.text('warden', 'Running the game', [s for n in ('saves', 'variable-difficulty', 'knowledge-and-perception', 'combat', 'detachments', 'growth', 'bonds-and-omens') for s in W(n)], True)
    B.text('places', 'Making places', [s for n in ('dungeon-exploration', 'wilderness-exploration', 'pointcrawls') for s in W(n)] + [(t, whole([(None, s[0][1])] + s[1:] if s[0][0] == t else s)) for t, s in (chapters(md(read('cairn', 'second-edition', 'wardens-guide', f + '.md')))[0] for f in ('dungeon-seeds', 'forest-seeds', 'setting-seeds'))], True)
    B.text('people', 'People and names', W('npc-tables') + W('naming-procedures') + W('creating-backgrounds'), True)
    row = lambda s, k=None: [dict(n=n, k=k, t=t) for n, t in s if t]
    group = {}
    for l in md(read('cairn', 'second-edition', 'wardens-guide', 'bestiary.md')).split('\n'):
        c = [x.strip(' *') for x in l.strip('|').split('|')]
        if l.startswith('|') and len(c) == 3 and c[0].isdigit(): group.update({n.strip(): c[1] for n in c[2].split(',')})
    B.list('monsters', 'Monsters', [dict(n=n, k=group.get(n), t=t) for n, t in W('bestiary') if n not in ('Monster Categories', 'Bestiary')], 'monsters', 'kind', True)
    B.text('making-monsters', 'Making monsters', W('creating-monsters'), True)
    B.list('relics', 'Relics', row([s for s in W('reliquary') if s[0] != 'Reliquary']), 'relics', None, True)
    rows = [[c.strip() for c in l.strip('|').split('|')] for _, t in W('spellbooks') for l in t.split('\n') if re.match(r'\| \**\d', l)]
    B.list('spellbooks', 'Spellbooks', [dict(n=r[1].strip('* '), t=r[2]) for r in rows], 'spellbooks')
    B.write('From Cairn, second edition, by Yochai Gal (cairnrpg.com), licensed under CC BY-SA 4.0. This adapted text is shared under the same license.')

# ---------- fifth edition ----------
XP = {'0': '0 or 10', '1/8': '25', '1/4': '50', '1/2': '100', '1': '200', '2': '450', '3': '700', '4': '1,100', '5': '1,800', '6': '2,300', '7': '2,900', '8': '3,900', '9': '5,000', '10': '5,900', '11': '7,200', '12': '8,400', '13': '10,000', '14': '11,500', '15': '13,000', '16': '15,000', '17': '18,000', '18': '20,000', '19': '22,000', '20': '25,000', '21': '33,000', '22': '41,000', '23': '50,000', '24': '62,000', '25': '75,000', '26': '90,000', '27': '105,000', '28': '120,000', '29': '135,000', '30': '155,000'}
AB6 = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']; sign = lambda n: f'+{n}' if n >= 0 else f'−{-n}'
def monsters5e(v):
    D = os.path.join(SRC, 'open5e', 'data', 'v2', 'wizards-of-the-coast', v); by = lambda f: (lambda d: [d[x['fields']['parent']].append(x['fields']) for x in load(os.path.join(D, f))] and d)(defaultdict(list))
    traits, acts = by('CreatureTrait.json'), by('CreatureAction.json'); out = []; new = v == 'srd-2024'
    for c in load(os.path.join(D, 'Creature.json')):
        f = c['fields']; cr = {'0.125': '1/8', '0.250': '1/4', '0.500': '1/2'}.get(f['challenge_rating'], str(int(float(f['challenge_rating'])))); mod = {a: (f['ability_score_' + a] - 10) // 2 for a in AB6}
        sp = ', '.join([f"{int(f['walk'] or 0)} ft."] + [f"{k} {int(f[k])} ft." + (' (hover)' if k == 'fly' and f.get('hover') else '') for k in ('burrow', 'climb', 'fly', 'swim') if f.get(k)])
        senses = ', '.join([f"{k} {int(f[k + '_range'])} ft." for k in ('blindsight', 'darkvision', 'tremorsense', 'truesight') if f.get(k + '_range')] + [f"passive Perception {f['passive_perception']}"])
        skills = ', '.join(f"{k[12:].replace('_', ' ').title().replace(' Of ', ' of ')} {sign(n)}" for k, n in f.items() if k.startswith('skill_bonus_') and n is not None)
        saves = ', '.join(f"{a[:3].title()} {sign(f['saving_throw_' + a])}" for a in AB6 if f.get('saving_throw_' + a) is not None and f['saving_throw_' + a] != mod[a])
        line = lambda k, x: f'**{k}** {x}' if x else ''
        head = [f"*{f['size'].title()} {f['type'].replace('-', ' ')}{', ' + f['alignment'] if f['alignment'] else ''}*",
                '\n'.join(filter(None, [f"**Armor Class** {f['armor_class']}" + (f" ({f['armor_detail']})" if f['armor_detail'] and not new else ''), f"**Hit Points** {f['hit_points']} ({f['hit_dice']})", f'**Speed** {sp}', line('Initiative', sign(f['initiative_bonus']) if f.get('initiative_bonus') is not None else '')])),
                '| ' + ' | '.join(a[:3].upper() for a in AB6) + ' |\n| ' + ' | '.join(f"{f['ability_score_' + a]} ({sign(mod[a])})" for a in AB6) + ' |',
                '\n'.join(filter(None, [line('Saving throws', saves), line('Skills', skills), line('Vulnerable to', f['damage_vulnerabilities_display']), line('Resistant to', f['damage_resistances_display']), line('Immune to', '; '.join(filter(None, [f['damage_immunities_display'], f['condition_immunities_display']]))),
                    line('Senses', senses), line('Languages', f['languages_desc'] or 'None'), f'**Challenge** {cr} ({XP[cr]} XP)']))]
        put = lambda xs: '\n\n'.join(f"**{x['name'].strip()}{uses(x)}.** {clean5(x['desc'])}" for x in xs)
        body = put(traits[c['pk']])
        for kind, name in (('ACTION', 'Actions'), ('BONUS_ACTION', 'Bonus actions'), ('REACTION', 'Reactions'), ('LEGENDARY_ACTION', 'Legendary actions'), ('LAIR_ACTION', 'Lair actions')):
            xs = sorted([a for a in acts[c['pk']] if a['action_type'] == kind], key=lambda a: (a['order_in_statblock'] is None, a['order_in_statblock']))
            if xs: body += f'\n\n### {name}\n\n' + put(xs)
        out.append(dict(n=f['name'], l=cr, k=f['type'].replace('-', ' ').capitalize(), t='\n\n'.join(filter(None, head + [body.strip()]))))
    return sorted(out, key=lambda r: r['n'])
def uses(x):
    a, n = x.get('uses_type'), x.get('uses_param')
    if (x.get('legendary_action_cost') or 1) > 1: return f" (costs {x['legendary_action_cost']})"
    if '(' in x['name'] or not a: return ''
    return {'PER_DAY': f' ({n}/Day)', 'RECHARGE_ON_ROLL': f" (Recharge {n}{'–6' if str(n) != '6' else ''})", 'RECHARGE_AFTER_REST': ' (Recharges after a rest)'}.get(a, '')
clean5 = lambda t: re.sub(r'\n{3,}', '\n\n', re.sub(r'(?m)^\s*[*•]\s+', '- ', (t or '').replace('\r', ''))).strip()
def magic(v): return [dict(n=re.sub(r'\{base\} ?', '', m['name']).strip(), k=m['rarity'], t=f"*{m.get('kind', 'Item')}, {m['rarity'].lower()}{', requires attunement' + (' ' + m['attune'] if isinstance(m.get('attune'), str) else '') if m.get('attune') else ''}*\n\n{m['text']}") for m in load(os.path.join(OUT, v, 'magic.json')) if '{' not in re.sub(r'\{base\}', '', m['name'])]
CC5 = 'This work includes material from the System Reference Document {v} (“SRD {v}”) by Wizards of the Coast LLC, available at {u}. The SRD {v} is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.'

def srd2014():
    D = os.path.join(SRC, 'open5e', 'data', 'v2', 'wizards-of-the-coast', 'srd-2014'); R = defaultdict(list); sets = {s['pk']: s['fields'] for s in load(os.path.join(D, 'RuleSet.json'))}; names = {k: v['name'] for k, v in sets.items()}
    for r in load(os.path.join(D, 'Rule.json')): R[r['fields']['ruleset']].append(r['fields'])
    used = set()
    def pick(*ids):
        out = []
        for i in ids:
            used.add('srd_' + i); rs = sorted(R['srd_' + i], key=lambda f: (f.get('index') or 0)); rs = [f for f in rs if f['name'] != 'Contents']
            out.append((names['srd_' + i], (re.sub(r'(?m)^#+ ', '### ', re.sub(r'\A#+ .*\n', '', md(sets['srd_' + i].get('desc') or ''))) + '\n\n' if len(rs) == 0 or len(sets['srd_' + i].get('desc') or '') < 1500 else '') + '\n\n'.join(('' if f['name'] == names['srd_' + i] else f"### {f['name']}\n\n") + re.sub(r'(?m)^#+ ', '### ', re.sub(r'\A#+ ' + re.escape(f['name']) + r'\s*\n', '', md(f['desc']))) for f in rs)))
        return out
    B = Book('dnd5e-2014')
    B.text('abilities', 'Abilities and checks', pick('abilities', 'saving-throws', 'inspiration'))
    B.text('combat', 'Combat', pick('combat-sequence', 'actions-in-combat', 'attacking', 'movement-and-position', 'cover', 'damage-and-healing', 'mounted-combat', 'underwater-combat'))
    B.text('adventuring', 'Adventuring', pick('movement', 'time', 'environment', 'resting', 'between-adventures', 'expenses'))
    B.text('magic', 'Spellcasting', pick('spellcasting')); B.text('growing', 'Characters and gear', pick('leveling-up', 'multiclassing', 'alignment', 'languages', 'coins', 'equipment-packs', 'tools', 'mounts-and-vehicles', 'trade-goods', 'selling-treasure'))
    B.text('gm', 'Running the game', pick('monsters', 'nonplayer-characters', 'objects', 'traps', 'poisons', 'diseases', 'madness', 'planes', 'magic-items'), True)
    print('  not used:', [k for k in R if k not in used])
    B.list('monsters', 'Monsters', monsters5e('srd-2014'), 'monsters', 'cr', True); B.list('treasure', 'Magic items', magic('dnd5e-2014'), 'magic items', 'rarity', True)
    B.write(CC5.format(v='5.1', u='https://www.dndbeyond.com/srd'))

def srd2024():
    import pymupdf
    doc = pymupdf.open(os.path.join(SRC, 'open5e', 'data', 'raw_sources', 'srd_5_2', 'SRD_CC_v5.2.1.pdf')); toc = doc.get_toc(); start = {t: p for lv, t, p in toc if lv == 2}; order = sorted(start.values())
    flat = ' '.join(p.get_text() for p in doc).lower(); vocab = set(re.findall(r'[a-z]+', re.sub(r'\S+-\s*\n\s*\S+', ' ', flat))); hyphened = set(re.findall(r'[a-z]+-[a-z]+', flat))
    def lines(a, b):
        """Every line of the pages in reading order: (page and column, y, x, [(text, font, size, x)])."""
        for n in range(a, b + 1):
            pg = doc[n - 1]; mid = pg.rect.width / 2; rows = defaultdict(list)
            spans = [s for bl in pg.get_text('dict')['blocks'] for l in bl.get('lines', []) for s in l['spans'] if s['text'].strip() and s['origin'][1] < 745 and s['size'] > 6.5]
            for s in spans:
                c = 0 if s['bbox'][0] < mid - 4 else 1; y = s['origin'][1]; k = next((k for k in rows if k[0] == c and abs(k[1] - y) < 2.6), (c, y)); rows[k].append((s['text'].replace('*', '∗') if 'Gill' in s['font'] else s['text'], s['font'], round(s['size'], 1), s['bbox'][0], s['bbox'][2]))
            small = lambda sp: all('Gill' in s[1] and s[2] <= 9.6 for s in sp); a, z = [sorted(y for (c, y), sp in rows.items() if c == side and small(sp)) for side in (0, 1)]
            both = [(y, w) for y in a for w in z if abs(y - w) < 2.6]
            if len(both) > 3 and len(both) > .75 * len(z) and not any(c == 1 and sp[0][2] == 10.5 and both[0][1] - 40 < y < both[-1][1] for (c, y), sp in rows.items()): # one table over both columns
                for y, w in both: rows[(0, y)] += rows.pop((1, w))
            for (c, y), sp in sorted(rows.items(), key=lambda r: r[0]): yield (n, c), y, sorted(sp, key=lambda s: s[3])
    def style(s):
        t = s[0]; b, i = 'Bold' in s[1] and 'Cambria' in s[1] or 'Optima-Bold' in s[1], 'Italic' in s[1]
        return re.sub(r'^(\s*)(.*?)(\s*)$', lambda m: m[1] + ('**' if b else '') + ('*' if i and not b else '') + m[2] + ('*' if i and not b else '') + ('**' if b else '') + m[3], t) if t.strip() and (b or i) else t
    def join(a, b):
        if a.endswith('-') and re.search(r'[a-z]-$', a) and re.match(r'\**[a-z]', b):
            w = re.search(r'([A-Za-z]+)-$', a)[1] + re.match(r'\**([a-z]+)', b)[1]; h = re.search(r'([A-Za-z]+-)$', a)[1].lower() + re.match(r'\**([a-z]+)', b)[1]; two = h.split('-'); return (a if w.lower() not in vocab and (h in hyphened or set(two) <= vocab and min(map(len, two)) > 2) else a[:-1]) + b
        return a.rstrip() + ' ' + b.lstrip()
    def convert(a, b, first, last):
        """The chapter between its big title and the next one, as Markdown: 18 pt = ##, 14 = ###, 12 = ####."""
        out, on, para, tab, was, title, edge = [], False, '', None, None, '', {}
        def flush():
            nonlocal para, tab
            if para: out.append(re.sub(r'\*\*(\s*)\*\*', r'\1', re.sub(r'\s+', ' ', para)).strip()); para = ''
            if tab:
                rows = [r for r in tab['rows']]; title, cols = tab['title'], tab['cols']
                if title: out.append(f'**{title}**')
                grid = []
                for y, sp in rows:
                    cells = [''] * max(1, len(cols))
                    for s in sp:
                        k = 0; mid = (s[3] + s[4]) / 2
                        for i, c in enumerate(cols):
                            if s[3] >= c[0] - 6 or (mid >= c[0] and mid <= c[1] + 4): k = i
                        cells[k] = join(cells[k], s[0].strip()).strip() if cells[k] else s[0].strip()
                    if grid and (not cells[0] or y - tab_y < 13.4 and sum(map(bool, cells)) < len(cells)) and len(cols) > 1 and len(grid) > 1: grid[-1] = [join(p, c).strip() if p and c else p or c for p, c in zip(grid[-1], cells)]
                    else: grid.append(cells)
                    tab_y = y
                if len(cols) < 2 and grid: out.append(re.sub(r'\s+', ' ', reduce(join, (g[0] for g in grid)))) # a note in a box, not a table
                elif grid: out.append('\n'.join('| ' + ' | '.join(c.replace('|', '/') for c in r) + ' |' for r in grid))
                tab = None
        page = list(lines(a, b))
        for col, y, sp in page:
            if 'Cambria' in sp[0][1] or 'Optima' in sp[0][1]: edge[col] = min(edge.get(col, 999), sp[0][3])
        for col, y, sp in page:
            big = max(sp, key=lambda s: s[2]); text = ''.join(s[0] for s in sp).strip()
            if big[2] >= 24:
                title = (title + ' ' + text).strip(); flush()
                if title == last: break
                on = title == first or on; continue
            title = ''
            if not on: continue
            gill = all('Gill' in s[1] for s in sp); head = {18.0: '##', 14.0: '###', 14.8: '###', 12.0: '####'}.get(big[2]) if gill and 'SemiBold' in big[1] else None
            if 'SC700' in big[1] and big[2] > 9.6: flush(); out.append('### ' + ' '.join(x[0].strip() for x in sp)); continue
            if head:
                if out and was == (head, col) and not para and not tab and y - yy < big[2] * 1.45: out[-1] = join(out[-1], text)
                else: flush(); out.append(f'{head} {text}')
                was, yy = (head, col), y; continue
            was = None
            if gill and big[2] == 10.5 and 'SemiBold' in big[1]: flush(); tab = {'title': text, 'cols': [], 'rows': []}; continue
            if gill and big[2] <= 9.6 and big[2] > 8.4:
                if '———' in text: continue
                if not tab: flush() if para else None; tab = tab or {'title': '', 'cols': [], 'rows': []}
                if big[2] == 9.2 or not tab['rows'] or tab.get('head') and y - tab['hy'] < 2.6:
                    if tab['rows'] and big[2] == 9.2 and tab.get('data'): flush(); tab = {'title': '', 'cols': [], 'rows': []}
                    for s in sp:
                        near = next((c for c in tab['cols'] if s[3] < c[1] + 3 and s[4] > c[0] - 3), None)
                        if near: near[0], near[1], near[2] = min(near[0], s[3]), max(near[1], s[4]), join(near[2], s[0].strip())
                        else: tab['cols'].append([s[3], s[4], s[0].strip()])
                    tab['cols'].sort(); tab['hy'] = y; tab['head'] = True
                    tab['rows'] = [(y, [(c[2], '', 9.5, c[0], c[1]) for c in tab['cols']])]; continue
                tab['data'] = True; tab['rows'].append((y, sp)); continue
            if big[2] == 8.0 or (gill and big[2] <= 8.4): flush(); out.append(f'*{text}*') if text else None; continue
            if tab: flush()
            line = ''.join(style(s) for s in sp); x = sp[0][3]; left = edge[col] if col in edge else x
            bullet = re.match(r'\s*\**•\**\s*', line)
            new = x < left + 4 and ('Bold' in sp[0][1] or y - yp > 14.5) or (x > left + 4 and para and not hang) or bullet or 'Optima' in sp[0][1] and 'Bold' in sp[0][1] if para else True
            if bullet: line = '- ' + line[bullet.end():]
            if para and not new: para = join(para, line)
            else:
                flush(); para = line
            hang = x > left + 4 or 'Bold' in sp[0][1] or line.startswith('- ') or (hang if not new and para else False); yp = y
        flush(); return '\n\n'.join(out)
    names = [t for lv, t, p in toc if lv == 2]
    def chapter(name):
        i = names.index(name); nxt = names[i + 1] if i + 1 < len(names) else None
        t = convert(start[name], start[nxt] if nxt else len(doc), name, nxt); t = re.sub(r'(?m)^(- .*)\n\n+(?=- )', r'\1\n', t); t = t.replace('** **', ' ').replace('* *', ' ')
        bits = re.split(r'(?m)^## ', t); return ([(name, bits[0].strip())] if bits[0].strip() else []) + [tuple(x.strip() for x in b.partition('\n')[::2]) for b in bits[1:]]
    B = Book('dnd5e-2024'); up = lambda secs: [(n, re.sub(r'(?m)^#{3,4} ', '### ', t)) for n, t in secs]
    B.text('playing', 'Playing the game', up(chapter('Playing the Game')))
    B.text('characters', 'Characters and levels', up(chapter('Character Creation')))
    B.text('magic', 'Spellcasting', up([s for s in chapter('Spells') if s[0] != 'Spell Descriptions']))
    gl = chapter('Rules Glossary'); full = '\n\n'.join((f'## {n}\n\n' if i else '') + t for i, (n, t) in enumerate(gl))
    glossary = [dict(n=re.sub(r'\s*\[.*?\]$', '', n.strip()), k=(re.search(r'\[(.*?)\]$', n.strip()) or [0, 'Rule'])[1], t=re.sub(r'(?m)^#{3,4} ', '### ', t.strip())) for n, _, t in (e.partition('\n') for e in re.split(r'(?m)^#### ', full)[1:])]
    B.list('glossary', 'Rules glossary', glossary, 'rules', 'kind')
    B.text('gm', 'Game master’s toolbox', up(chapter('Gameplay Toolbox')), True)
    B.text('running-monsters', 'Running monsters', up(chapter('Monsters')), True)
    B.list('monsters', 'Monsters', monsters5e('srd-2024'), 'monsters', 'cr', True)
    B.text('about-treasure', 'Magic item rules', up([s for s in chapter('Magic Items') if not s[0].startswith('Magic Items A')]), True); B.list('treasure', 'Magic items', magic('dnd5e-2024'), 'magic items', 'rarity', True)
    B.write(CC5.format(v='5.2.1', u='https://www.dndbeyond.com/srd'))

# ---------- the two games under the ORC License ----------
# Names of the publisher's setting that pf2e.py and neutral.py don't know: a sentence with one goes, and so does an entry named after one.
SETTING = re.compile(r'\b(?:Corpse Fleet|[Rr]unelords?|Free Captains?|Akashic Records?|[Aa]eon [Gg]uards?|Eoxian|Azlanti|Thassilon\w*|Pharasm\w*|Pact Worlds?|Aballonian|Mwangi|Gozre\w*|Aspis|Asmode\w*|Alkenstar|Pathfinder|Starfinder)\b')
def orc():
    argv = sys.argv; sys.argv = ['pf2e.py', os.path.join(SRC, 'pf2e')]; import neutral, pf2e as P; sys.argv = argv
    tree, BAD = P.tree, P.BAD; lang = load(os.path.join(SRC, 'pf2e', 'static', 'lang', 'en.json')); 
    def said(m): x = lang; [x := x.get(k, '') if isinstance(x, dict) else '' for k in m[1].split('.')]; return x if isinstance(x, str) else ''
    def words(h): t = P.words(re.sub(r'\[\[/\w+ (\d+d\d+)\[\w+\][^\]]*\]\]', r'\1', re.sub(r'@Localize\[([\w.]+)\]', said, h or ''))); t = re.sub(r'\b(damage|save|check)( \1)+\b', r'\1', t); t = re.sub(r'(\dd\d+(?:[+-]\d+)?)\) (?=[a-z]+ damage)', r'\1 ', t); return re.sub(r'\bDC (\d+) Flat check', r'DC \1 flat check', t)
    cost = lambda i: {'action': {1: ' (1 action)', 2: ' (2 actions)', 3: ' (3 actions)'}.get(i['system']['actions']['value'], ''), 'reaction': ' (reaction)', 'free': ' (free action)'}.get(i['system']['actionType']['value'], '')
    t_ = lambda s: re.sub(r'[-_]', ' ', s); BOOKS = {'pf2e': ['Pathfinder Player Core', 'Pathfinder Player Core 2', 'Pathfinder GM Core', 'Pathfinder Monster Core', 'Pathfinder Monster Core 2', 'Pathfinder NPC Core'], 'sf2e': ['Starfinder Player Core', 'Starfinder GM Core', 'Starfinder Alien Core', 'Starfinder Tech Core']}
    OLD = re.compile(r'Pathfinder (?:Core Rulebook|Gamemastery Guide|Advanced Player|Secrets of Magic|Bestiary|Book of the Dead|Guns)[^<]*pg')
    ok = lambda d, g: (lambda p: p.get('license') == 'ORC' and p.get('title') in BOOKS[g])(d['system'].get('publication') or d['system'].get('details', {}).get('publication') or {})
    def seen(xs): return ', '.join(t_(x['type']) + (f" {x['value']}" if x.get('value') else '') + (f" (except {', '.join(t_(e) if isinstance(e, str) else e.get('label', '') for e in x['exceptions'])})" if x.get('exceptions') else '') for x in xs or [])
    def ability(i):
        d = words(re.sub(r'<p>@Localize\[[^\]]*\]</p>|@Localize\[[^\]]*\]', '', i['system']['description']['value'])); tr = [t_(x) for x in i['system'].get('traits', {}).get('value', [])]
        return f"**{i['name']}**{cost(i)}" + (f" ({', '.join(tr)})" if tr else '') + (' ' + d if d else '')
    def spells(e, items):
        s = e['system']; rows = defaultdict(list)
        for i in items:
            if i['type'] == 'spell' and i['system'].get('location', {}).get('value') == e['_id']: rows[0 if 'cantrip' in i['system']['traits']['value'] else i['system']['location'].get('heightenedLevel') or i['system']['level']['value']].append(i['name'])
        dc = s['spelldc']; label = f"**{e['name']}**" + (f" DC {dc['dc']}" if dc.get('dc') else '') + (f", attack {sign(dc['value'])}" if dc.get('value') else '')
        return label + ': ' + '; '.join(f"{'Cantrips' if r == 0 else f'rank {r}'} *{', '.join(n)}*" for r, n in sorted(rows.items(), key=lambda r: (r[0] == 0, -r[0]))) if rows else ''
    def creature(d):
        s, items = d['system'], d['items']; a = s['attributes']; A = s['abilities']; L = [f"*{', '.join(x for x in [s['traits'].get('rarity') if s['traits'].get('rarity') != 'common' else '', {'med': 'medium', 'sm': 'small', 'lg': 'large', 'grg': 'gargantuan'}.get(s['traits']['size']['value'], s['traits']['size']['value'])] + [t_(x) for x in s['traits']['value']] if x)}*"]
        sen = '; '.join(filter(None, [', '.join(t_(x['type']) + (f" ({x['acuity']})" if x.get('acuity') and x['acuity'] != 'precise' else '') + (f" {x['range']} feet" if x.get('range') else '') for x in s['perception'].get('senses', [])), s['perception'].get('details')]))
        skills = ', '.join([f"{t_(k).title()} {sign(v['base'])}" for k, v in s.get('skills', {}).items() if v.get('base') is not None] + [f"{i['name']} {sign(i['system']['mod']['value'])}" for i in items if i['type'] == 'lore'])
        lang = s['details']['languages']; gear = ', '.join(i['name'] for i in items if i['type'] in ('weapon', 'armor', 'shield', 'equipment', 'consumable', 'treasure', 'ammo', 'backpack'))
        L.append('\n'.join(filter(None, [f"**Perception** {sign(s['perception']['mod'])}" + (f'; {sen}' if sen else ''), f"**Languages** {'; '.join(filter(None, [', '.join(t_(x).title() for x in lang['value']), lang['details']]))}" if lang['value'] or lang['details'] else '', f'**Skills** {skills}' if skills else '', '**Attributes** ' + ', '.join(f"{k.title()} {sign(A[k]['mod'])}" for k in ('str', 'dex', 'con', 'int', 'wis', 'cha')), f'**Items** {gear}' if gear else ''])))
        sv = s['saves']; hp = a['hp']; sp = a['speed']
        L.append('\n'.join(filter(None, [f"**AC** {a['ac']['value']}" + (f" ({a['ac']['details'].strip('() ')})" if a['ac'].get('details') else '') + f"; **Fortitude** {sign(sv['fortitude']['value'])}, **Reflex** {sign(sv['reflex']['value'])}, **Will** {sign(sv['will']['value'])}" + (f"; {a['allSaves']['value']}" if a.get('allSaves', {}).get('value') else ''),
            f"**HP** {hp['max']}" + (f" ({hp['details'].strip('() ')})" if hp.get('details') else '') + ''.join(f'; **{n}** {seen(a.get(k))}' for n, k in (('Immunities', 'immunities'), ('Weaknesses', 'weaknesses'), ('Resistances', 'resistances')) if a.get(k)),
            f"**Speed** {', '.join([str(sp.get('value') or 0) + ' feet'] + [t_(x['type']) + ' ' + str(x['value']) + ' feet' for x in sp.get('otherSpeeds', [])])}" + (f"; {sp['details']}" if sp.get('details') else '')])))
        for i in sorted([i for i in items if i['type'] == 'melee'], key=lambda i: i.get('sort', 0)):
            w = i['system']; far = any(x.startswith(('range', 'thrown')) for x in w['traits']['value']) or w.get('range')
            dm = ' plus '.join(f"{x['damage']} {t_(x.get('damageType', ''))}" + (f" ({x['category']})" if x.get('category') else '') for x in w['damageRolls'].values()); fx = ', '.join(t_(e).title() for e in w.get('attackEffects', {}).get('value', []))
            tr = [t_(x) for x in w['traits']['value']] + ([f"range {w['range'].get('increment') or w['range'].get('max')} feet"] if isinstance(w.get('range'), dict) else []); more = words(w['description']['value'])
            L.append(f"**{'Ranged' if far else 'Melee'}** (1 action) {i['name'].lower()} {sign(w['bonus']['value'])}" + (f" ({', '.join(tr)})" if tr else '') + (f', **Damage** {dm}' if dm else '') + (f' plus {fx}' if fx else '') + (f'. {more}' if more else ''))
        L += [x for x in (spells(e, items) for e in items if e['type'] == 'spellcastingEntry') if x]
        L += [ability(i) for i in sorted([i for i in items if i['type'] == 'action'], key=lambda i: ({'interaction': 0, 'defensive': 1}.get(i['system'].get('category'), 2), i.get('sort', 0)))]
        about = words(s['details'].get('publicNotes', '')); return dict(n=d['name'], l=str(s['details']['level']['value']), k=next((t_(x).capitalize() for x in s['traits']['value'] if x in KIND), 'Other'), t='\n\n'.join(L + ([f'### About\n\n{about}'] if about else [])))
    KIND = {'aberration', 'animal', 'astral', 'beast', 'celestial', 'construct', 'dragon', 'dream', 'elemental', 'ethereal', 'fey', 'fiend', 'fungus', 'giant', 'humanoid', 'monitor', 'ooze', 'plant', 'robot', 'shadow', 'spirit', 'time', 'undead', 'hologram'}
    def hazard(d):
        s = d['system']; a, D = s['attributes'], s['details']; w = lambda k: words(D.get(k) or ''); st = a.get('stealth') or {}
        L = [f"*{'Complex hazard' if D['isComplex'] else 'Hazard'}{''.join(', ' + t_(x) for x in s['traits']['value'])}*", f"**Stealth** {('DC ' + str((st.get('value') or 0) + 10)) if not D['isComplex'] else sign(st.get('value') or 0)} {words(st.get('details') or '')}".strip(), '**Description** ' + w('description'), f"**Disable** {w('disable')}" if w('disable') else '']
        if a.get('hasHealth'): L.append(f"**AC** {a['ac']['value']}" + ''.join(f"; **{n}** {sign(v['value'])}" for n, v in (('Fortitude', s['saves']['fortitude']), ('Reflex', s['saves']['reflex'])) if v.get('value')) + (f"; **Hardness** {a['hardness']}" if a.get('hardness') else '') + f"; **HP** {a['hp']['max']}" + (f"; **Immunities** {seen(a.get('immunities'))}" if a.get('immunities') else ''))
        L += [f"**{i['name']}** {sign(i['system']['bonus']['value'])}, **Damage** " + ' plus '.join(f"{x['damage']} {x.get('damageType', '')}" for x in i['system']['damageRolls'].values()) for i in d['items'] if i['type'] == 'melee'] + [ability(i) for i in d['items'] if i['type'] == 'action'] + [f"**Routine** {w('routine')}" if w('routine') else '', f"**Reset** {w('reset')}" if w('reset') else '']
        return dict(n=d['name'], l=str(D['level']['value']), k='Complex' if D['isComplex'] else 'Simple', t='\n\n'.join(x for x in L if x))
    def item(d):
        s = d['system']; pr = s.get('price', {}).get('value', {}); return dict(n=d['name'], l=str(s['level']['value']), k={'consumable': 'Used up', 'weapon': 'Weapon', 'armor': 'Armor', 'shield': 'Shield', 'treasure': 'Valuables', 'ammo': 'Ammunition'}.get(d['type'], 'Item'), t='\n\n'.join(filter(None, [f"*{', '.join([x for x in [s['traits'].get('rarity') if s['traits'].get('rarity') != 'common' else ''] if x] + [t_(x) for x in s['traits'].get('value', [])])}*".replace('**', ''), '**Price** ' + ', '.join(f'{v:,} {k}' for k, v in pr.items() if k != 'per') if any(v for k, v in pr.items() if k != 'per' and isinstance(v, int)) else '', words(s['description']['value'])])))
    PLAY = ['Playing the Game', 'Bonuses and Penalties', 'Basic Actions', 'Skill Actions', 'Death, Dying and Unconscious', 'Treat Wounds', 'Resting', 'Hero Points', 'Terrain and Cover', 'Size and Reach', 'Falling', 'Light', 'Senses', 'Detecting Creatures', 'Detecting and Stealth with Other Senses', 'Travel Speed', 'Exploration Activities', 'Bulk and Encumbered', 'Counteracting', 'Rituals', 'Earn Income Tasks', 'Cost of Living', 'Summon Trait']
    SKIP = {'Conditions', 'GM Screen', 'Player Screen', 'Running the Game', 'Subsystems and Variant Rules', 'Playing the Game', 'Traits', 'Index'}
    SUB = ['Victory Points', 'Influence', 'Research', 'Chases', 'Infiltration', 'Reputation', 'Duels', 'Leadership', 'Hexploration', 'Special Battles', 'Mythic Characters', 'Automatic Bonus Progression', 'Free Archetype', 'Gradual Attribute Boosts', 'Proficiency without Level', 'Ancestry Paragon', 'Stamina', 'Level 0 Characters']
    for g in ('pf2e', 'sf2e'):
        if ONLY and g not in ONLY: continue
        B = Book(g); pages = {}
        for p in load(os.path.join(SRC, 'pf2e', 'packs', g, 'journals', 'gm-screen.json'))['pages']:
            h = (p.get('text') or {}).get('content') or ''
            if p['name'] in SKIP or not h: continue
            if OLD.search(h) or not re.search(r'(?:Pathfinder|Starfinder) (?:Player|GM|Monster|Alien) Core', h): print('  left out:', p['name'], re.findall(r'(?:Path|Star)finder[^<]*', h)[-1:]); continue
            h = re.sub(r'<p><em>Section:.*?</p>|<span style="float:right">.*?</span>|<p[^>]*>\s*<em>(?:Path|Star)finder [^<]*pg\.[^<]*</em>\s*</p>', '', h, flags=re.S); pages[p['name']] = re.sub(r'(?m)^.*(?:Path|Star)finder [A-Z][^\n]*pg\.[^\n]*$', '', words(h)).strip()
        got = lambda names: [(n, pages[n]) for n in names if pages.get(n)]
        B.text('playing', 'Playing the game', got(PLAY))
        acts = [d for d in tree(f'{g}/actions') if ok(d, g) and not BAD.search(d['name']) and not SETTING.search(d['name'])]; B.list('actions', 'Actions', sorted([dict(n=d['name'], k=(d['system'].get('category') or 'other').capitalize(), t=(f"*{(cost(d).strip(' ()') or 'passive').capitalize()}{''.join(', ' + t_(x) for x in d['system']['traits']['value'])}*\n\n" + words(d['system']['description']['value']))) for d in acts], key=lambda r: r['n']), 'actions')
        cond = {d['name']: d for d in tree('pf2e/conditions') if d['system']['publication']['license'] == 'ORC'}; B.list('conditions', 'Conditions', [dict(n=n, t=words(d['system']['description']['value'])) for n, d in sorted(cond.items())], 'conditions')
        B.text('gm', 'Running the game', got([n for n in pages if n not in PLAY and n not in SUB]), True); B.text('subsystems', 'Subsystems and variants', got(SUB), True)
        beasts = [d for k in (['pathfinder-monster-core', 'pathfinder-monster-core-2', 'pathfinder-npc-core'] if g == 'pf2e' else ['alien-core-bestiary', 'rulebook-bestiaries']) for d in tree(f'{g}/{k}') if ok(d, g)]
        name = lambda d: not any(x.search(d['name']) for x in (BAD, neutral.LEFT, SETTING)); B.list('monsters', 'Monsters and people', sorted([creature(d) for d in beasts if d['type'] == 'npc' and name(d)], key=lambda r: r['n']), 'creatures', 'level', True); print('  names of the setting:', [d['name'] for d in beasts if not name(d)])
        glos = [d for d in tree('pf2e/bestiary-ability-glossary-srd') if d['system'].get('publication', {}).get('license') == 'ORC']; B.list('abilities', 'Monster abilities', sorted([dict(n=d['name'], t=t) for d in glos if (t := words(d['system']['description']['value']))], key=lambda r: r['n']), 'abilities', None, True)
        hz = [d for d in beasts + tree(f'{g}/hazards') if d['type'] == 'hazard' and ok(d, g) and name(d)]; B.list('hazards', 'Hazards and traps', sorted([hazard(d) for d in hz], key=lambda r: r['n']), 'hazards', 'level', True)
        inb = {'Pathfinder GM Core', 'Starfinder GM Core', 'Starfinder Tech Core'}; B.list('treasure', 'Treasure', sorted([item(d) for d in tree(f'{g}/equipment') if ok(d, g) and d['system']['publication']['title'] in inb and name(d)], key=lambda r: r['n']), 'items', 'level', True)
        tongue = r'(?:Eoxian|Azlanti|Thassilonian|Aballonian|Akitonian|Castrovelian|Pharasmin)'; rules = [(r'(?<=, )' + tongue + r'(?:, |(?=\n))', ''), (r'(?<=\*\* )' + tongue + ', ', ''), (r'\bthe Darklands\b', 'the deep underground'), (r'\bDarklands\b', 'underground')] + neutral.BOTH + (neutral.SPACE if g == 'sf2e' else []); bad = set()
        def fix(s):
            s = neutral.clean(s, rules); s = '\n'.join(' '.join(x for x in re.split(r'(?<=[.!?]) ', l) if not neutral.LEFT.search(x) and not SETTING.search(x)) for l in s.split('\n')) if neutral.LEFT.search(s) or SETTING.search(s) else s; bad.update(m[0] for m in neutral.LEFT.finditer(s)); return s
        B.write('Licensed under the ORC License (Library of Congress TX 9-307-067). Based on ' + ', '.join(b for b in BOOKS[g]) + ' © Paizo Inc. Names and stories of the publisher’s settings are reserved by Paizo and left out.', fix); print('  left:', bad)

ALL = {'fate': fate, 'fitd': fitd, 'cairn2e': cairn, 'dnd5e-2014': srd2014, 'dnd5e-2024': srd2024}
for id, f in ALL.items():
    if not ONLY or id in ONLY: f()
if not ONLY or {'pf2e', 'sf2e'} & set(ONLY): orc()
