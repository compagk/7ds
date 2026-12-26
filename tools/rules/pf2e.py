#!/usr/bin/env python3
"""Builds characters/rules/pf2e and sf2e: the second-edition fantasy and science-fantasy games released under the
ORC License (Player Core, Player Core 2 and Starfinder Player Core).
    python3 tools/rules/pf2e.py <foundryvtt/pf2e checkout>
Only entries that name one of those books and the ORC licence are taken. Sentences that name gods, places or
people of the publisher's setting are Reserved Material, so they are left out."""
import glob, json, os, re, sys
from collections import Counter
from common import load, slug, text, write
import neutral

SRC = os.path.join(sys.argv[1], 'packs')
AB = ['str', 'dex', 'con', 'int', 'wis', 'cha']; ABN = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
PF_SKILL = {'Acrobatics': 'DEX', 'Arcana': 'INT', 'Athletics': 'STR', 'Crafting': 'INT', 'Deception': 'CHA', 'Diplomacy': 'CHA', 'Intimidation': 'CHA', 'Medicine': 'WIS', 'Nature': 'WIS', 'Occultism': 'INT', 'Performance': 'CHA', 'Religion': 'WIS', 'Society': 'INT', 'Stealth': 'DEX', 'Survival': 'WIS', 'Thievery': 'DEX'}
SAVE = {'fortitude': 'save.CON', 'reflex': 'save.DEX', 'will': 'save.WIS'}
RESERVED = {'Golarion', 'Absalom', 'Varisia', 'Varisian', 'Cheliax', 'Chelish', 'Andoran', 'Osirion', 'Osirian', 'Taldor', 'Taldan', 'Ustalav', 'Kyonin', 'Mwangi', 'Tian Xia', 'Avistan', 'Garund', 'Lastwall', 'Geb', 'Nex', 'Nidal', 'Numeria', 'Qadira', 'Magaambya', 'Pathfinder Society', 'Starfinder Society', 'Inner Sea',
            'Akashic Record', 'Absalom Station', 'Pact Worlds', 'Veskarium', 'Vesk Prime', 'Castrovel', 'Aballon', 'Akiton', 'Verces', 'Eox', 'Triaxus', 'Liavara', 'Bretheda', 'Apostae', 'Aucturn', 'Azlanti', 'Azlant', 'Near Space', 'the Vast', 'the Gap', 'AbadarCorp', 'Hellknight', 'Hellknights', 'Red Mantis', 'Knights of Lastwall', 'Starstone', 'Triune', 'Drift Crisis', 'Kalo-Mahoi', 'Pulonis', 'Izalguun', 'the Drift', 'The Drift'}

def tree(kind):
    out = []
    for f in sorted(glob.glob(f'{SRC}/{kind}/**/*.json', recursive=True)):
        d = load(f)
        if isinstance(d, dict) and 'system' in d: out.append(d)
    return out

for g in ('pf2e', 'sf2e'): RESERVED |= {d['name'] for d in tree(f'{g}/deities') if ' ' not in d['name'] and len(d['name']) > 3 and d['name'] not in ('Green', 'Faith', 'Chaos', 'Atheism', 'Oracle', 'Stars', 'Winter', 'Black', 'Ruin', 'Nature', 'Justice', 'Truth', 'Eternal', 'Void', 'Pharasma\'s', 'Lady', 'Magic', 'Desire', 'Thieves')}
BAD = re.compile(r'\b(' + '|'.join(sorted(map(re.escape, RESERVED), key=len, reverse=True)) + r')\b')

def words(h, short=0):
    h = h or ''
    h = re.sub(r'<p>@Embed.*?</p>|@Embed\[[^\]]*\](\{[^}]*\})?', '', h)
    h = re.sub(r'@(?:UUID|Compendium)\[[^\]]*\]\{([^}]*)\}', r'\1', h); h = re.sub(r'@UUID\[([^\]]*)\]', lambda m: m[1].split('.')[-1], h)
    h = re.sub(r'@Check\[([^\]]*)\]\{([^}]*)\}', r'\2', h)
    def chk(m):
        p = m[1].split('|'); dc = next((x[3:] for x in p if x.startswith('dc:')), ''); name = p[0].replace('type:', '').split(',')[0].title(); return (('basic ' if 'basic' in m[1] else '') + (f'DC {dc} ' if dc.isdigit() else '') + name + (' save' if name in ('Fortitude', 'Reflex', 'Will') else ' check'))
    h = re.sub(r'@Check\[([^\]]*)\]', chk, h); h = re.sub(r'@(?:Damage|Template)\[(?:[^\[\]]|\[[^\]]*\])*\]\{([^}]*)\}', r'\1', h)
    def dmg(m):
        t = m[1]; t = re.split(r'\|', t)[0]
        t = re.sub(r'\[([^\]]*)\]', lambda k: ' ' + ' '.join(k[1].split(',')), t); return re.sub(r'@item\.\w+|@actor\.\w+', 'level', t).strip('()') + ' damage'
    h = re.sub(r'@Damage\[((?:[^\[\]]|\[[^\]]*\])*)\]', dmg, h)
    h = re.sub(r'@Template\[([^\]]*)\]', lambda m: (lambda p: f"{next((x.split(':')[1] for x in p if x.startswith('distance:')), '')}-foot {p[0].replace('type:', '')}")(m[1].split('|')), h)
    h = re.sub(r'\[\[/\w+ ([^\]]*)\]\](?:\{([^}]*)\})?', lambda m: m[2] or re.split(r'[#{ ]', m[1])[0], h)
    h = re.sub(r'<span class="action-glyph">\s*(.*?)\s*</span>', lambda m: {'1': '(1 action)', '2': '(2 actions)', '3': '(3 actions)', 'r': '(reaction)', 'R': '(reaction)', 'f': '(free action)', 'F': '(free action)', 'A': '(1 action)', 'D': '(2 actions)', 'T': '(3 actions)'}.get(m[1], ''), h)
    t = re.sub(r'@Localize\[[^\]]*\]|@\w+\[[^\]]*\](\{[^}]*\})?', '', text(h))
    t = '\n'.join(' '.join(s for s in re.split(r'(?<=[.!?])\s+', line) if not BAD.search(s)) for line in t.split('\n'))
    t = re.sub(r' ?\([^()]*(?:\([^()]*@actor[^()]*\)|@actor)[^()]*\)', '', t) # a sum left over beside its own words
    t = re.sub(r'\n{3,}', '\n\n', t).strip()
    return t

GAMES = {'pf2e': {'books': ['Pathfinder Player Core', 'Pathfinder Player Core 2'], 'folders': ['pf2e']}, 'sf2e': {'books': ['Starfinder Player Core'], 'folders': ['sf2e']}}

def granted(x):
    if isinstance(x, dict): return [n for s in x.get('spells') or [] for n in s['spells']] + [n for v in x.values() if isinstance(v, (dict, list)) for n in granted(v)] if not {'level', 'spells'} >= set(x) else []
    return [n for v in x for n in granted(v)] if isinstance(x, list) else []

def build(g):
    G = GAMES[g]; sf = g == 'sf2e'; books = G['books']
    ok = lambda d, more=(): d['system'].get('publication', {}).get('license') == 'ORC' and d['system']['publication'].get('title') in (*books, *more)
    pack = lambda kind: [d for d in tree(f'{g}/{kind}') if ok(d)]
    uid = {}; allf = {}
    for kind in ('class-features', 'feats', 'ancestry-features', 'spells', 'actions'):
        for d in tree(f'{g}/{kind}'):
            if d['system'].get('publication', {}).get('license') == 'ORC': allf.setdefault(kind, {})[d['name']] = d; uid[d['_id']] = d
    shared = {d['name']: d for d in tree(f'{g}/class-features')}
    skills = dict(PF_SKILL)
    if sf: skills = {**{k: v for k, v in PF_SKILL.items()}, 'Computers': 'INT', 'Piloting': 'DEX'}
    sid = {slug(s): s for s in skills}
    traits = lambda d: d['system']['traits'].get('value', [])
    tname = lambda t: t.replace('-', ' ')
    feats_raw = [d for d in pack('feats') if d['system']['category'] in ('ancestry', 'class', 'skill', 'general', 'bonus')]
    fid = {d['name']: slug(d['name']) for d in feats_raw}

    def key_of(k, cls=''):
        return SAVE.get(k) or {'perception': 'perception', 'spellcasting': 'cast', 'unarmored': 'armor.none', 'light': 'armor.light', 'medium': 'armor.medium', 'heavy': 'armor.heavy', 'unarmed': 'weapon.unarmed', 'simple': 'weapon.simple', 'martial': 'weapon.martial', 'advanced': 'weapon.advanced'}.get(k) or ('classdc' if k == slug(cls) or k == cls else None)

    def effects(d, cls=''):
        """What the sheet can work out by itself from the entry's rules."""
        o = {'prof': {}, 'add': {}, 'picks': [], 'words': {}}; s = d['system']
        for k, v in ((s.get('subfeatures') or {}).get('proficiencies') or {}).items():
            key = key_of(k, cls)
            if key: o['prof'][key] = max(o['prof'].get(key, 0), v['rank'])
        for r in s.get('rules', []):
            pred = [p for p in r.get('predicate', []) if 'parent:granter' not in json.dumps(p)]
            if r['key'] == 'ActiveEffectLike' and isinstance(r.get('value'), int) and not pred:
                m = re.fullmatch(r'system\.(?:skills\.([a-z]+)|saves\.([a-z]+)|(perception)|proficiencies\.(?:defenses|attacks)\.([a-z]+))\.rank', r.get('path', ''))
                if m:
                    key = f'skill.{m[1]}' if m[1] in sid else key_of(m[2] or m[3] or m[4] or '')
                    if key: o['prof'][key] = max(o['prof'].get(key, 0), r['value'])
            if r['key'] == 'ActiveEffectLike' and r.get('value') in ('arcane', 'divine', 'occult', 'primal') and ('proficiencies.aliases' in r.get('path', '') or r.get('path', '').endswith('.tradition')): o['words']['tradition'] = r['value']
            if r['key'] == 'FlatModifier' and not pred:
                v = r.get('value'); sel = r.get('selector')
                if sel == 'hp' and v in ('@actor.level', 'max(3,@actor.level)'): o['add']['hp'] = 'level'
                if sel in ('land-speed', 'speed') and isinstance(v, int): o['add']['speed'] = str(v)
            if r['key'] == 'GrantItem' and isinstance(r.get('uuid'), str) and not pred:
                n = r['uuid'].split('.')[-1]; n = uid[n]['name'] if n in uid else n
                if n in fid: o['picks'].append({'from': 'feats', 'id': fid[n]})
        if d['name'].startswith(('Weapon Specialization', 'Greater Weapon Specialization')): o['add']['wspec'] = '1'
        return {k: v for k, v in o.items() if v}

    def config(d, cls, step='class'):
        out = []; n = 0
        for r in d['system'].get('rules', []):
            if r['key'] != 'ChoiceSet': continue
            n += 1; r = {'flag': f'pick{n}', **r}
            c = r.get('choices'); tags = re.findall(r'item:tag:([\w-]+)', json.dumps(c)); label = d['name']
            if r.get('choices') == 'weaponGroups' or d['name'].startswith(('Fighter Weapon Mastery', 'Weapon Legend')): out.append({'id': slug(r['flag']), 'step': step, 'label': label + ': weapon group', 'as': 'text'}); continue
            if 'deity' in json.dumps(c) and isinstance(c, dict): out.append({'id': 'deity', 'step': step, 'label': 'Deity or faith', 'as': 'text'}); continue
            if tags and isinstance(c, dict):
                t = next((t for t in tags if t not in ('holy', 'unholy')), None); opts = [x for x in allf['class-features'].values() if t in (x['system']['traits'].get('otherTags') or []) and ok(x)]
                if opts: out.append({'id': slug(r['flag']), 'step': step, 'label': label, 'from': [feature(x, cls) for x in sorted(opts, key=lambda x: x['name'])]}); continue
            if isinstance(c, list) and c and all(str(x.get('value')) in sid for x in c): out.append({'id': slug(r['flag']), 'step': 'skills', 'label': label + ': skill', 'as': 'prof', 'prefix': 'skill.', 'from': 'skills', 'only': [x['value'] for x in c]}); continue
            if isinstance(c, list) and c and all('system.skills.' in str(x.get('value')) for x in c): out.append({'id': slug(r['flag']), 'step': 'skills', 'label': label + ': skill', 'as': 'prof', 'prefix': 'skill.', 'from': 'skills', 'only': [x['value'].split('.')[2] for x in c]}); continue
            if isinstance(c, list) and c and all(str(x.get('value', '')).startswith('Compendium') for x in c):
                names = [x['value'].split('.')[-1] for x in c]; ids = [fid[n] for n in names if n in fid]
                if ids: out.append({'id': slug(r['flag']), 'step': 'feats', 'label': label + ': feat', 'from': 'feats', 'only': ids}); continue
            if isinstance(c, dict) and 'feat' in json.dumps(c):
                j = json.dumps(c); cat = 'skill' if 'item:category:skill' in j else 'class' if 'class' in j or 'item:trait' in j else 'general'
                w = {'cat': cat, 'level': {'max': 1}}; tr = [t for t in re.findall(r'item:trait:([\w-]+)', j) if t == cls or t in ('spellshape',)]
                if tr: w['traits'] = [tr[-1] if cls not in tr else ('spellshape' if 'spellshape' in tr else cls)]
                elif cat == 'class': w['traits'] = [cls]
                out.append({'id': slug(r['flag']), 'step': 'feats', 'label': label + ': level 1 feat', 'from': 'feats', 'where': w}); continue
            if d['name'].endswith('Path to Perfection'):
                rank = 4 if d['name'].startswith('Third') else 3
                out.append({'id': 'save', 'step': step, 'label': d['name'], 'as': 'prof', 'rank': rank, 'from': [{'id': k, 'name': n} for k, n in (('save.CON', 'Fortitude'), ('save.DEX', 'Reflex'), ('save.WIS', 'Will'))], **({'has': 3} if rank == 4 else {})}); continue
            if d['name'].startswith('Bloodline: Draconic'): out.append({'id': 'dragon', 'step': step, 'label': 'Kind of magic', 'from': [{'id': x['value']['slug'], 'name': x['value']['slug'].title(), 'words': {'tradition': x['value']['tradition']}, 'prof': {f"skill.{x['value']['skill']}": 1}} for x in c]}); continue
            if isinstance(c, list) and d['name'].startswith('Divine Font'): out.append({'id': 'font', 'step': step, 'label': 'Divine font', 'from': [{'id': 'heal', 'name': 'Healing font', 'text': 'Four extra heal spells a day (five from level 5, six from level 15).'}, {'id': 'harm', 'name': 'Harmful font', 'text': 'Four extra harm spells a day (five from level 5, six from level 15).'}]}); continue
            if isinstance(c, list):
                lab = [re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', str(x.get('label') or x.get('value')).split('.')[-1]).replace('Trait', '').strip() for x in c]
                out.append({'id': slug(r['flag']), 'step': step, 'label': label if not any(l in ('Holy', 'Unholy') for l in lab) else 'Holy or unholy (if your faith allows it)', 'from': [{'id': slug(l), 'name': l} for l in lab], 'optional': 1 if 'Holy' in lab else None})
        seen = set(); return [c for c in out if not (c['id'] in seen or seen.add(c['id']))]

    def feature(d, cls, level=None):
        t = words(d['system']['description']['value']); e = effects(d, cls); o = {'id': slug(d['name']), 'name': re.sub(r' \((Level \d+|Cleric|Champion|' + cls.title() + r')\)$|^Bloodline: ', '', d['name']), 'level': level, 'text': t, **e, 'choices': config(d, cls)}
        m = re.search(r'\*\*(?:Spell List|Tradition)\*\* (arcane|divine|occult|primal)', t)
        if m: o['words'] = {'tradition': m[1]}
        gs = re.search(r'\*\*(?:Granted|Connection|Anchor|Paradox|Mystery|Curriculum)[^*]*Spells?\*\* ([^\n]+)', t)
        if gs and ('cantrip' in gs[1] or '1st' in gs[1]):
            sp = []
            for part in re.split(r'[,;] (?=\d+(?:st|nd|rd|th))', re.sub(r'\bcantrips?:?', '0th:', gs[1])):
                m = re.match(r'(\d+)(?:st|nd|rd|th):? (.*)', part)
                if m: sp.append({'level': max(1, int(m[1]) * 2 - 1), 'spells': [n.strip(' .*†').title() for n in re.split(r', | and ', m[2])]})
            o['spells'] = sp
        if cls == 'cleric' and d['name'] in ('Cloistered Cleric', 'Warpriest', 'Battle Creed'):
            D = {'Cloistered Cleric': [(1, None), (3, {'save.CON': 2}), (7, {'cast': 2}), (11, {'weapon.simple': 2, 'weapon.unarmed': 2}), (15, {'cast': 3}), (19, {'cast': 4})],
                 'Warpriest': [(1, {'armor.light': 1, 'armor.medium': 1, 'save.CON': 2}), (3, {'weapon.martial': 1}), (7, {'weapon.simple': 2, 'weapon.martial': 2, 'weapon.unarmed': 2}), (11, {'cast': 2}), (15, {'save.CON': 3}), (19, {'cast': 3, 'weapon.simple': 3, 'weapon.martial': 3, 'weapon.unarmed': 3})]}.get(d['name'], [])
            names = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Final']; o['features'] = [{'id': slug(names[i]), 'name': f'{names[i]} Doctrine', 'level': l, 'prof': p, 'text': (re.search(rf'\*\*{names[i]} Doctrine[^*]*\*\*:? ?([^\n]*)', t) or ['', ''])[1]} for i, (l, p) in enumerate(D)]
            if d['name'] == 'Cloistered Cleric': o['picks'] = [{'from': 'feats', 'id': fid['Domain Initiate']}]
        return o

    # ---- classes
    CAST = {'bard': ('CHA', 'occult', 0, 1), 'cleric': ('WIS', 'divine', 0, 0), 'druid': ('WIS', 'primal', 0, 0), 'oracle': ('CHA', 'divine', 1, 1), 'sorcerer': ('CHA', '$tradition', 1, 1), 'witch': ('INT', '$tradition', 0, 0), 'wizard': ('INT', 'arcane', 0, 0), 'mystic': ('WIS', '$tradition', 1, 1), 'witchwarper': ('', '$tradition', 1, 1)}
    def slots(extra):
        return [[(2 + extra + (L >= 2 * r) if L >= 2 * r - 1 else 0) if r < 10 else int(L >= 19) for r in range(1, 11 if L >= 19 else max(1, (L + 1) // 2) + 1)] for L in range(1, 21)]
    classes = []
    for d in pack('classes'):
        s = d['system']; cls = slug(d['name']); keys = [k.upper() for k in s['keyAbility']['value']]
        P = {'perception': s['perception'], 'classdc': 1, **{SAVE[k]: v for k, v in s['savingThrows'].items()}}
        for k, v in {**s['attacks'], **s['defenses']}.items():
            if k != 'other' and v: P[key_of('unarmored' if k == 'unarmored' else k)] = v
        for k in s['trainedSkills']['value']: P[f'skill.{k}'] = 1
        o = {'id': cls, 'name': d['name'], 'text': words(s['description']['value']), 'facts': [['Hit points', f"{s['hp']} + Constitution each level"], ['Main ability', ' or '.join(ABN[AB.index(k.lower())] for k in keys)]], 'set': {'classhp': s['hp']}, 'prof': P, 'tags': [cls], 'choices': [], 'features': []}
        o['tag'] = re.split(r'(?<=[.!])\s', o['text'].replace('*', ''))[0][:170]
        if len(keys) == 1: o['boost'] = {keys[0]: 1}; o['words'] = {'key': keys[0]}
        else: o['choices'].append({'id': 'key', 'step': 'abilities', 'label': 'Main ability', 'from': [{'id': k, 'name': ABN[AB.index(k.lower())], 'boost': {k: 1}, 'words': {'key': k}} for k in keys]})
        o['choices'].append({'id': 'skills', 'step': 'skills', 'label': 'Class skills', 'count': f"max(0, {s['trainedSkills']['additional']} + INT)", 'as': 'prof', 'prefix': 'skill.', 'from': 'skills'})
        for it in sorted(s['items'].values(), key=lambda i: (i['level'], i['name'])):
            n = it['uuid'].split('.')[-1]; x = allf['class-features'].get(n) or uid.get(n) or allf['class-features'].get(it['name'])
            if not x:   # a shared entry filed under a book we don't take text from: keep the rank, in our own words
                y = shared.get(n)
                if not y: print('  no feature', d['name'], n); continue
                x = {**y, 'system': {**y['system'], 'description': {'value': f"<p>Your training improves: {n.lower().replace(' expertise', ' becomes expert').replace(' mastery', ' becomes master')}.</p>"}}}
            if re.search(r' Doctrine$', x['name']): continue
            e = feature(x, cls, it['level'])
            if any(f['id'] == e['id'] for f in o['features']): e['id'] += str(it['level'])
            if e['name'] == 'Spell Repertoire': e['text'] = 'The spells you know. Pick them under Spells. You can cast them with any slot of the right rank.'
            o['features'].append(e)
        if cls in CAST:
            a, tr, extra, spont = CAST[cls]; prof = 1
            o['prof']['cast'] = max(1, s.get('spellcasting') or 1)
            o['cast'] = {'id': cls, 'extra': -1 if extra and cls != 'oracle' else None, 'name': d['name'] + ' spells', 'ability': a or 'key', 'from': 'spells', 'where': {'lists': tr}, 'cantrips': '4' if extra and cls != 'oracle' else '5', 'slots': slots(extra), 'reset': 'long', 'perRank': 1,
                         'hint': 'The spells in your repertoire. You can cast them with your slots of that rank.' if spont else 'The spells you prepare in your slots each day. You can change them when you prepare again.'}
            if cls == 'wizard': o['cast']['hint'] += ' You also get one extra spell of each rank from your school; write those in your notes.'
        for name, lv, cat, step in (('class', s['classFeatLevels'], 'class', 'feats'), ('skill', s['skillFeatLevels'], 'skill', 'feats'), ('general', s['generalFeatLevels'], 'general', 'feats'), ('ancestry', s['ancestryFeatLevels'], 'ancestry', 'feats')):
            for L in lv['value']:
                w = {'class': {'cat': 'class', 'traits': [cls, 'archetype'] if L > 1 else cls}, 'skill': {'cat': 'skill'}, 'general': {'cat': ['general', 'skill']}, 'ancestry': {'cat': 'ancestry', 'traits': '$tags'}}[cat]
                o['choices'].append({'id': f'{cat}{L}', 'level': L, 'step': 'feats', 'label': f'{cat.title()} feat at level {L}', 'from': 'feats', 'where': w, 'upto': str(L)})
        for L in s['skillIncreaseLevels']['value']: o['choices'].append({'id': f'raise{L}', 'level': L, 'step': 'skills', 'label': f'Skill increase at level {L}', 'as': 'raise', 'prefix': 'skill.', 'cap': 'if(level>=15, 4, if(level>=7, 3, 2))', 'from': 'skills'})
        classes.append(o)

    # ---- ancestries and heritages
    def boosts(s, group):
        fixed, frees = {}, []
        for b in s['boosts'].values():
            v = b['value']
            if len(v) == 1: fixed[v[0].upper()] = 1
            elif v: frees.append([x.upper() for x in v])
        return fixed, frees
    her = pack('heritages'); ancs = []
    versatile = [h for h in her if not h['system'].get('ancestry')]
    hopt = lambda h: {'id': slug(h['name']), 'name': h['name'], 'text': words(h['system']['description']['value']), 'tags': [slug(h['name']).replace('_', '-')] if not h['system'].get('ancestry') else [], **effects(h), 'choices': config(h, '', 'species')}
    for a in pack('ancestries'):
        s = a['system']; n = slug(a['name']); fixed, frees = boosts(s, n); flaw = {f['value'][0].upper(): -1 for f in s['flaws'].values() if f['value']}; k = len(frees)
        listed = ', '.join([ABN[AB.index(x.lower())] for x in fixed] + (['one free'] if k == 1 else [f'{k} free'] if k else [])) + (f'; flaw in {ABN[AB.index(next(iter(flaw)).lower())]}' if flaw else '')
        ff = [x for x in (uid.get(i['uuid'].split('.')[-1]) or allf.get('ancestry-features', {}).get(i['uuid'].split('.')[-1]) for i in (s['items'] or {}).values()) if x]
        o = {'id': n, 'name': a['name'], 'text': words(s['description']['value']), 'facts': [['Hit points', s['hp']], ['Speed', f"{s['speed']} ft"], ['Size', {'med': 'Medium', 'sm': 'Small', 'lg': 'Large', 'tiny': 'Tiny'}.get(s['size'], s['size'])], ['Attributes', listed], ['Senses', {'normal': '', 'low-light-vision': 'Low-light vision', 'darkvision': 'Darkvision'}.get(s['vision'], s['vision'])]],
             'set': {'ancestryhp': s['hp'], 'speed': s['speed']}, 'tags': [t for t in traits(a) if t != 'humanoid'], 'languages': [x.title() for x in s['languages']['value']], 'features': [{'id': slug(x['name']), 'name': x['name'], 'text': words(x['system']['description']['value']), **effects(x)} for x in ff], 'choices': []}
        o['tag'] = f"{s['hp']} HP · {listed}"
        free = lambda c, only=None: {'id': 'free', 'step': 'abilities', 'label': 'Free boost' + ('s' if c > 1 else '') + f' from being {a["name"].lower()}', 'count': c, 'as': 'boost', 'from': 'abilities', 'only': only}
        alt = [{'id': 'listed', 'name': listed[0].upper() + listed[1:], 'boost': {**fixed, **flaw}, 'choices': [free(k, [x for x in map(str.upper, AB) if x not in fixed])] if k else []}, {'id': 'two', 'name': 'Two free boosts, no flaw', 'choices': [free(2)]}]
        if fixed: o['choices'].append({'id': 'boosts', 'step': 'abilities', 'label': f'{a["name"]} boosts', 'from': alt})
        else: o['choices'].append(free(k or 2))
        o['choices'].append({'id': 'heritage', 'step': 'species', 'label': 'Heritage', 'from': [hopt(h) for h in her if (h['system'].get('ancestry') or {}).get('slug') == n or (h['system'].get('ancestry') or {}).get('name') == a['name']] + [{**hopt(h), 'tag': 'Any ancestry can have this heritage'} for h in versatile]})
        ancs.append(o)
    # ---- backgrounds
    backs = []
    for b in pack('backgrounds'):
        s = b['system']; fixed, frees = boosts(s, ''); two = next((f for f in frees if len(f) < 6), None); sk = s['trainedSkills']
        o = {'id': slug(b['name']), 'name': b['name'], 'text': words(s['description']['value']), 'prof': {f'skill.{k}': 1 for k in sk['value'] if k in sid}, 'picks': [{'from': 'feats', 'id': fid[i['name']]} for i in (s['items'] or {}).values() if i['name'] in fid], 'words': {'lore': sk['lore'][0]} if sk.get('lore') else {}, 'choices': [*config(b, '', 'background')],
             'facts': [['Skills', ', '.join([sid[k] for k in sk['value'] if k in sid] + sk.get('lore', []))], ['Feat', ', '.join(i['name'] for i in (s['items'] or {}).values())]]}
        if two: o['choices'].append({'id': 'boost', 'step': 'abilities', 'label': 'Background boost', 'as': 'boost', 'from': 'abilities', 'only': two})
        o['choices'].append({'id': 'free', 'step': 'abilities', 'label': 'Free boost from your background', 'as': 'boost', 'from': 'abilities', 'count': 1 if two else max(1, len(frees))})
        o['tag'] = o['facts'][0][1]; backs.append(o)
    # ---- feats
    feats = []
    for d in feats_raw:
        s = d['system']; act = {'action': {1: '1 action', 2: '2 actions', 3: '3 actions'}.get(s['actions'].get('value')), 'reaction': 'Reaction', 'free': 'Free action'}.get(s['actionType']['value'])
        feats.append({'id': fid[d['name']], 'name': d['name'], 'cat': s['category'], 'level': s['level']['value'], 'traits': traits(d), 'tag': ' · '.join(x for x in [act, s['traits']['rarity'] if s['traits']['rarity'] != 'common' else ''] if x), 'req': ', '.join(p['value'] for p in s['prerequisites']['value']), 'text': words(s['description']['value']), 'repeat': bool(s.get('maxTakable', 1) != 1) or None, **effects(d),
                      'choices': [c for c in config(d, '', 'feats') if c.get('from') == 'skills']})
    # ---- spells
    spells = []
    need = {n.lower() for n in granted(classes)} if sf else set()   # classic spells the book reprints
    for d in tree(f'{g}/spells') + (tree('pf2e/spells') if sf else []):
        if not ok(d) and not (sf and d['system'].get('publication', {}).get('title') == 'Pathfinder Player Core' and d['name'].lower() in need) or '/ritual' in d.get('_path', '') or d['system'].get('ritual'): continue
        s = d['system']; tr = traits(d); focus = 'focus' in tr; t = s['time']['value']
        spells.append({'id': slug(d['name']), 'name': d['name'], 'kind': 'spell', 'rank': 0 if 'cantrip' in tr else s['level']['value'], 'lists': [] if focus else s['traits'].get('traditions', []), 'traits': tr, 'tag': ' · '.join([*(['focus'] if focus else []), *map(tname, [x for x in tr if x not in ('focus', 'cantrip')])]),
                       'facts': [['Cast', {'1': '1 action', '2': '2 actions', '3': '3 actions'}.get(t, t)], ['Range', s['range']['value']], ['Area', f"{s['area']['value']}-foot {s['area']['type']}" if s.get('area') and s['area'].get('value') else ''], ['Targets', s['target']['value']], ['Defense', (('basic ' if s['defense']['save']['basic'] else '') + s['defense']['save']['statistic'].title()) if (s.get('defense') or {}).get('save') else ''], ['Duration', s['duration']['value'] or ('sustained' if s['duration'].get('sustained') else '')]], 'text': words(s['description']['value'])})
    # ---- gear
    gear = []
    for d in tree(f'{g}/equipment'):
        if not ok(d) or d['type'] not in ('weapon', 'armor', 'shield', 'equipment', 'consumable', 'backpack', 'ammo', 'augmentation', 'kit'): continue
        s = d['system']; pr = (s.get('price') or {}).get('value') or {}; tr = traits(d); lv = s.get('level', {}).get('value', 0)
        o = {'id': slug(d['name']), 'name': d['name'], 'cost': ' '.join(f"{v} {'credits' if k == 'credits' else k}" for k, v in pr.items() if isinstance(v, (int, float)) and v), 'weight': s.get('bulk', {}).get('value') or None, 'lv': lv or None, 'text': words(s['description']['value']), 'cat': {'weapon': 'Weapons', 'armor': 'Armor', 'shield': 'Armor', 'consumable': 'Consumables', 'ammo': 'Ammunition', 'augmentation': 'Augmentations'}.get(d['type'], 'Adventuring gear')}
        if d['type'] == 'weapon':
            dm = s['damage']; rng = s.get('range'); thrown = next((t for t in tr if t.startswith('thrown')), None); fin = 'finesse' in tr; run = s.get('runes') or {}
            o['weapon'] = {'dice': f"{dm['dice'] + (run.get('striking') or 0)}{dm['die']}" if dm.get('die') else '1', 'type': dm.get('damageType'), 'group': s['category'], 'ability': 'DEX' if rng else 'best' if fin else 'STR', 'damage': 'half' if 'propulsive' in tr else '' if rng and not thrown else 'STR', 'ranged': bool(rng), 'range': f"{rng} ft" if isinstance(rng, int) else (f"thrown {thrown.split('-')[1]} ft" if thrown and '-' in thrown else ''), 'props': [tname(t) for t in tr]}
            if o['weapon']['damage'] == '': o['weapon']['damage'] = 'none'
        elif d['type'] == 'armor': o['armor'] = {'base': s['acBonus'], 'dex': s['dexCap'], 'group': 'none' if s['category'] == 'unarmored' else s['category'], 'str': s.get('strength'), 'slow': -(s.get('speedPenalty') or 0), 'check': s.get('checkPenalty')}
        elif d['type'] == 'shield': o['shield'] = {'ac': s['acBonus']}; o['text'] = f"Raise it to gain +{s['acBonus']} AC until your next turn. Hardness {s['hardness']}, {s['hp']['max']} hit points.\n\n" + o['text']
        gear.append(o)
    dup = Counter(o['id'] for o in gear); print('  doubled gear ids', [k for k, n in dup.items() if n > 1][:9])
    conds = [[d['name'], words(d['system']['description']['value']).split('\n\n')[0][:500]] for d in tree('pf2e/conditions') if d['system']['publication']['title'] in GAMES['pf2e']['books'] + books]
    M = [x.upper() for x in AB]
    core = {'format': 'character-rules-1', 'id': g, 'level': {'min': 1, 'max': 20}, 'check': {'dice': '1d20'}, 'people': ['species', 'class'],
        'abilities': {'style': 'modifier', 'half': 4, 'fixed': 1, 'base': 0, 'label': 'Attributes', 'list': [{'id': a, 'name': b} for a, b in zip(M, ABN)]},
        'skills': [{'id': slug(s), 'name': s, 'ability': a} for s, a in sorted(skills.items())], 'ranks': {'names': ['', 'Trained', 'Expert', 'Master', 'Legendary'], 'value': 'if(rank>0, rank*2+level, 0)'},
        'vars': {'speed': '25', 'classhp': '8', 'ancestryhp': '8', 'hpMax': 'ancestryhp + (classhp+CON)*level + bonus.hp', 'ac': '10 + if(armor.worn, min(DEX, armor.dex), DEX) + armor.base + armor.prof + bonus.ac', 'perception': 'WIS + trained.perception + bonus.perception', 'move': 'speed + bonus.speed - if(STR >= armor.str, max(0, armor.slow-5), armor.slow)', 'dc': '10 + key + trained.classdc'},
        'saves': [{'id': 'save.CON', 'name': 'Fortitude', 'ability': 'CON'}, {'id': 'save.DEX', 'name': 'Reflex', 'ability': 'DEX'}, {'id': 'save.WIS', 'name': 'Will', 'ability': 'WIS'}],
        'attack': {'hit': 'wmod + value + wbonus', 'dmg': 'dmod + if(wrank>=2, wrank, 0)*bonus.wspec', 'unarmed': {'name': 'Fist', 'dice': '1d4', 'hit': 'max(STR, DEX) + trained.weapon.unarmed', 'dmg': 'STR + if(rank.weapon.unarmed>=2, rank.weapon.unarmed, 0)*bonus.wspec', 'type': 'bludgeoning', 'props': ['agile', 'finesse', 'nonlethal']}},
        'cast': {'attack': 'castmod + castprof', 'dc': '10 + castmod + castprof', 'level': 'Rank', 'cantrip': 'Cantrips'},
        'stats': [{'id': 'ac', 'label': 'Armor Class', 'value': 'ac'}, {'id': 'init', 'label': 'Perception', 'value': 'perception', 'roll': True}, {'id': 'speed', 'label': 'Speed', 'value': 'move', 'unit': 'ft'}, {'id': 'classdc', 'label': 'Class DC', 'value': 'dc'}, {'id': 'passive', 'label': 'Perception DC', 'value': '10 + perception'}],
        'hp': {'label': 'Hit points', 'max': 'hpMax'}, 'tracks': [{'id': 'hero', 'label': 'Hero Points', 'max': '3', 'kind': 'pips', 'start': 1}, {'id': 'focus', 'label': 'Focus Points', 'max': 'min(3, bonus.focus)', 'kind': 'pips', 'reset': 'long'}, {'id': 'dying', 'label': 'Dying', 'max': '4', 'kind': 'pips', 'up': True}],
        'rests': [{'id': 'long', 'label': 'Rest for the night', 'reset': ['short', 'long'], 'hpGain': 'max(1, CON)*level'}],
        'steps': [{'id': 'species', 'label': 'Ancestry', 'help': 'The people your character comes from, and their heritage.', 'main': {'from': 'species', 'label': 'Ancestry'}}, {'id': 'background', 'label': 'Background', 'help': 'What your character did before adventuring.', 'main': {'from': 'backgrounds', 'label': 'Background'}}, {'id': 'class', 'label': 'Class', 'help': 'What your character does best.', 'main': {'from': 'classes', 'label': 'Class'}},
                  {'id': 'abilities', 'label': 'Attributes', 'kind': 'abilities', 'help': 'Every attribute starts at 0. Each boost raises one by 1; above +4 it takes two boosts to go up.', 'choices': [{'id': f'boost{L}', 'level': L, 'label': 'Four free boosts' if L == 1 else f'Four boosts at level {L}', 'count': 4, 'as': 'boost', 'from': 'abilities'} for L in (1, 5, 10, 15, 20)]},
                  {'id': 'skills', 'label': 'Skills', 'choices': [{'id': 'again', 'label': 'Replace a skill you were given twice', 'count': 'dups', 'as': 'prof', 'prefix': 'skill.', 'from': 'skills'}]}, {'id': 'feats', 'label': 'Feats'}, {'id': 'spells', 'label': 'Spells'}, {'id': 'gear', 'label': 'Equipment', 'kind': 'gear'}, {'id': 'details', 'label': 'Details', 'kind': 'details'}],
        'fields': [{'id': 'lore', 'label': 'Lore skills'}, {'id': 'languages', 'label': 'Languages'}, {'id': 'faith', 'label': 'Faith, edicts and anathema', 'rows': 2}, {'id': 'looks', 'label': 'Appearance', 'rows': 2}, {'id': 'traits', 'label': 'Personality', 'rows': 2}, {'id': 'story', 'label': 'Backstory', 'rows': 6}],
        'conditions': conds, 'coins': [['cr', 'Credits']] if sf else [['cp', 'Copper'], ['sp', 'Silver'], ['gp', 'Gold'], ['pp', 'Platinum']], 'lists': {'classes': classes, 'species': ancs, 'backgrounds': backs}}
    core['startCoins'] = {'cr': 150} if sf else {'gp': 15}
    FOCUS = {'bard': 1, 'champion': 1, 'druid': 1, 'oracle': 2, 'sorcerer': 1, 'witch': 1, 'wizard': 1, 'witchwarper': 1}
    for c in classes:
        if c['id'] in FOCUS: c['add'] = {'focus': str(FOCUS[c['id']])}
    write(g, core, feats=feats, spells=spells, gear=gear); neutral.run(g)
    print(len(feats), 'feats', len(spells), 'spells', len(gear), 'gear', [a['name'] for a in ancs], [c['name'] for c in classes])

if __name__ == '__main__':
    for g in GAMES: build(g)
