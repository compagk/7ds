#!/usr/bin/env python3
"""Builds characters/rules/dnd5e-2024 and dnd5e-2014 from the System Reference Documents 5.2.1 and 5.1.
    python3 tools/rules/dnd5e.py <5e-bits/5e-database> <open5e/open5e-api>
Both are public GitHub repositories holding only the text Wizards of the Coast released under CC-BY-4.0.
What a class lets a player choose is written out here, because the source only describes it in words."""
import re, sys
from common import load, slug, write

DB, OPEN = sys.argv[1:3]
AB = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']
ABN = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
SKILL = {'Acrobatics': 'DEX', 'Animal Handling': 'WIS', 'Arcana': 'INT', 'Athletics': 'STR', 'Deception': 'CHA', 'History': 'INT', 'Insight': 'WIS', 'Intimidation': 'CHA', 'Investigation': 'INT',
         'Medicine': 'WIS', 'Nature': 'INT', 'Perception': 'WIS', 'Performance': 'CHA', 'Persuasion': 'CHA', 'Religion': 'INT', 'Sleight of Hand': 'DEX', 'Stealth': 'DEX', 'Survival': 'WIS'}
BLURB = {'Barbarian': 'A fierce warrior who fights with rage.', 'Bard': 'A performer whose music and words are magic.', 'Cleric': 'A champion of a higher power, with healing and holy magic.', 'Druid': 'A keeper of nature who casts its magic and takes animal shape.',
         'Fighter': 'A master of weapons and armor.', 'Monk': 'A martial artist who turns inner focus into speed and power.', 'Paladin': 'A holy warrior bound by an oath.', 'Ranger': 'A hunter and scout with a touch of nature magic.',
         'Rogue': 'A quick, sly expert who strikes where it hurts.', 'Sorcerer': 'A caster born with magic.', 'Warlock': 'A caster whose power comes from a pact.', 'Wizard': 'A scholar with the widest choice of spells.'}
SUBNAME = {'Barbarian': 'Path', 'Bard': 'College', 'Cleric': 'Domain', 'Druid': 'Circle', 'Fighter': 'Archetype', 'Monk': 'Tradition', 'Paladin': 'Oath', 'Ranger': 'Archetype', 'Rogue': 'Archetype', 'Sorcerer': 'Origin', 'Warlock': 'Patron', 'Wizard': 'School'}

MAIN = {'Barbarian': 'Strength', 'Bard': 'Charisma', 'Cleric': 'Wisdom', 'Druid': 'Wisdom', 'Fighter': 'Strength or Dexterity', 'Monk': 'Dexterity and Wisdom', 'Paladin': 'Strength and Charisma', 'Ranger': 'Dexterity and Wisdom', 'Rogue': 'Dexterity', 'Sorcerer': 'Charisma', 'Warlock': 'Charisma', 'Wizard': 'Intelligence'}

def words(d):
    if isinstance(d, list): d = '\n\n'.join(d)
    d = (d or '').replace('â€™', '’').replace('lev- els', 'levels')
    d = re.sub(r'\n(?![-|#\n])\s*', '\n\n', d)
    d = re.sub(r'(^|\n\n)([A-Z][A-Za-z’\' ,+0-9/-]{2,48})\. (?=[A-Z])', lambda m: m[0] if m[2].count(' ') > 6 else f'{m[1]}**{m[2]}.** ', d) if '**' not in d else d
    return re.sub(r'\n{3,}', '\n\n', d).strip()

def skills_choice(desc, n=None):
    names = [s for s in SKILL if s in desc]
    n = n or next((int(x) for x in re.findall(r'\d', desc)), None) or next((i for i, w in enumerate(['', 'one', 'two', 'three', 'four']) if w and w in desc), 2)
    return {'id': 'skills', 'step': 'skills', 'label': 'Skills', 'count': n, 'as': 'prof', 'prefix': 'skill.', 'from': 'skills', **({'only': [slug(s) for s in names]} if names else {})}

def spell_table(d):
    """'3 | Aid, Bless' and '3 / Blur, Web' lines: spells that come with a subclass, by level."""
    out = []
    for m in re.finditer(r'(?:^|\s)(\d+) [|/] ([A-Z][^|\n]*?)(?=\s\d+ \||\n|$)', d): out += [{'level': int(m[1]), 'spells': [s.strip().replace('’', "'").replace('Shielf', 'Shield') for s in m[2].split(',')]}]
    return out

def class_tables():
    """The numbers in the official 5.2.1 class tables. The JSON copy has a few typing mistakes, so these win."""
    md = open(f'{OPEN}/data/raw_sources/srd_5_2/sections/04_classes.md', encoding='utf-8').read(); out = {}
    for m in re.finditer(r'Table: (\w+) Features.*?\n\n((?:\|.*\n)+)', md):
        rows = [[c.strip() for c in r.strip('|\n').split('|')] for r in m[2].strip().split('\n')]; num = lambda c: int(re.sub(r'\D', '', c) or 0)
        out[m[1]] = {h: [num(r[i]) for r in rows[2:]] for i, h in enumerate(rows[0]) if h not in ('Class Features',) and len(rows) == 22}
    return out

def gear(v):
    out = []; NEED = {'STR'}
    for e in load(f'{DB}/src/{v}/en/5e-SRD-Equipment.json'):
        cats = [c['name'] for c in e.get('equipment_categories', [])] or [e['equipment_category']['name'], e.get('weapon_category', '') + ' Weapons', (e.get('weapon_range') or '') + ' Weapons', (e.get('gear_category') or {}).get('name', ''), e.get('vehicle_category', ''), e.get('tool_category', '')]
        o = {'id': slug(e['name']), 'name': e['name'], 'text': words(e.get('description') or e.get('desc')), 'cost': f"{e['cost']['quantity']} {e['cost']['unit']}" if e.get('cost') else '', 'weight': e.get('weight')}
        props = [p['name'] for p in e.get('properties', [])]
        if e.get('damage') and e['damage'].get('damage_dice') and any('Weapon' in c for c in cats):
            ranged = any('Ranged' in c for c in cats); r = e.get('throw_range') or (e.get('range') if ranged else None)
            two = e.get('two_handed_damage', {}).get('damage_dice')
            o['weapon'] = {'dice': e['damage']['damage_dice'], 'type': e['damage']['damage_type']['name'].lower(), 'group': 'martial' if any('Martial' in c for c in cats) else 'simple', 'ability': 'best' if 'Finesse' in props else 'DEX' if ranged else 'STR',
                           'range': f"{r['normal']}/{r.get('long', r['normal'])} ft" if r else '', 'props': props + ([f'Mastery: {e["mastery"]["name"]}'] if e.get('mastery') else []), 'two': two, 'ranged': ranged}
            o['cat'] = 'Weapons'
        elif e.get('armor_class'):
            a = e['armor_class']
            if e['name'] == 'Shield': o['shield'] = {'ac': 2}
            else:
                o['armor'] = {'base': a['base'], 'dex': (a.get('max_bonus') if a.get('max_bonus') is not None else 99) if a['dex_bonus'] else 0, 'group': next((g for g in ('light', 'medium', 'heavy') if any(g in c.lower() for c in cats + [e.get('armor_category', '')])), ''), 'str': e.get('str_minimum') or None, 'noisy': e.get('stealth_disadvantage') or None}
            o['cat'] = 'Armor'
        else: o['cat'] = next((c for c in cats if c in ('Tools', 'Ammunition', 'Mounts and Vehicles', 'Mounts and Other Animals')), None) or ('Tools' if any('Tools' in c or 'Instrument' in c or 'Gaming' in c for c in cats) else 'Adventuring gear')
        if e.get('contents'): o['contents'] = [[c['item']['name'], c['quantity']] for c in e['contents']]
        out.append(o)
    seen = set(); return [o for o in out if not (o['id'] in seen or seen.add(o['id']))]

def spells(v):
    out = []
    for s in load(f'{DB}/src/{v}/en/5e-SRD-Spells.json'):
        t = words(s.get('description') or s.get('desc')); hi = s.get('higher_level')
        if hi: t += '\n\n**At higher levels.** ' + (' '.join(hi) if isinstance(hi, list) else hi)
        comp = ', '.join(s['components']) + (f" ({s['material'].rstrip('.')})" if s.get('material') else '')
        out.append({'id': slug(s['name']), 'name': s['name'], 'kind': 'spell', 'rank': s['level'], 'lists': [c['name'] for c in s['classes']], 'tag': s['school']['name'] + (' · ritual' if s['ritual'] else '') + (' · concentration' if s['concentration'] else ''),
                    'facts': [['Casting time', s['casting_time']], ['Range', s['range']], ['Components', comp], ['Duration', s['duration']]], 'text': t})
    return out

def kits(options, names):
    """Starting equipment, as ready packages where the source lists them."""
    out = []
    for i, o in enumerate(options):
        items, gp = [], 0
        for x in o.get('items', [o]):
            if x['option_type'] == 'counted_reference': items.append([x['of']['name'], x['count']])
            elif x['option_type'] == 'money': gp += x['count']
            elif x['option_type'] == 'choice': 
                d = x['choice'].get('desc') or 'a ' + x['choice']['from'].get('equipment_category', {}).get('name', 'gaming set').lower().rstrip('s') + ' of your choice'; items.append([d[0].upper() + d[1:], 1])
        out.append({'name': f'Package {"ABCD"[i]}' if items else f'{gp} GP to spend', 'items': items, 'coins': {'gp': gp}})
    return out

def expertise(level, n=2, only=None, key='expertise'):
    return {'id': f'{key}{level}', 'level': level, 'step': 'skills', 'label': 'Expertise', 'count': n, 'as': 'prof', 'prefix': 'skill.', 'rank': 2, 'from': 'skills', 'has': 1, 'only': only, 'hint': 'Double your proficiency bonus with these. Pick skills you are proficient in.'}

RESET = {'Rage': 'long', 'Bardic Inspiration': 'long', 'Second Wind': 'short', 'Action Surge': 'short', 'Focus Points': 'short', 'Ki Points': 'short', 'Channel Divinity': 'short', 'Wild Shape': 'short', 'Sorcery Points': 'long', 'Lay on Hands': 'long', 'Indomitable': 'long', "Favored Enemy": 'long', 'Innate Sorcery': 'long', 'Arcane Recovery': 'long'}
def tracks(cls, rows, new):
    col = lambda k: [int((r.get('class_specific') or {}).get(k) or 0) for r in rows]
    T = lambda name, mx, reset=None, kind='pips', **k: {'id': slug(name), 'label': name, 'max': mx, 'reset': reset or RESET[name], 'kind': kind, **k}
    tb, tr = {}, []
    if cls == 'Barbarian': tb['rages'] = [min(x, 6) if x < 99 else 99 for x in col('rage_count')]; tb['ragedmg'] = col('rage_damage_bonus'); tr = [T('Rage', 'rages')]
    if cls == 'Bard': tr = [T('Bardic Inspiration', 'max(1, CHA)')]
    if cls in ('Cleric', 'Paladin'):
        tb['channels'] = col('channel_divinity_charges') if new or cls == 'Cleric' else [int(l >= 3) for l in range(1, 21)]; tr = [T('Channel Divinity', 'channels')]
        if cls == 'Paladin': tr.append(T('Lay on Hands', 'level*5', kind='num'))
    if cls == 'Druid': tb['shapes'] = col('wild_shape_uses') if new else [2 * (l >= 2) for l in range(1, 21)]; tr = [T('Wild Shape', 'shapes')]
    if cls == 'Fighter':
        tb['winds'] = col('second_wind_uses') if new else [1] * 20; tb['surges'] = [0 if l < 2 else 1 if l < 17 else 2 for l in range(1, 21)]; tb['indom'] = [0 if l < 9 else 1 if l < 13 else 2 if l < 17 else 3 for l in range(1, 21)]
        tr = [T('Second Wind', 'winds'), T('Action Surge', 'surges'), T('Indomitable', 'indom')]
    if cls == 'Monk': tr = [T('Focus Points' if new else 'Ki Points', 'if(level>=2, level, 0)', kind='num')]
    if cls == 'Sorcerer': tr = [T('Sorcery Points', 'if(level>=2, level, 0)', kind='num')] + ([T('Innate Sorcery', '2')] if new else [])
    if cls == 'Ranger' and new: tb['enemies'] = col('favored_enemies'); tr = [T('Favored Enemy', 'enemies')]
    if cls == 'Wizard': tr = [T('Arcane Recovery', '1')]
    return tb, tr

def feature_effects(cls, name, new):
    """The parts of a feature the sheet can work out by itself."""
    k = {('Barbarian', 'Unarmored Defense'): {'set': {'bare': '10+DEX+CON'}}, ('Monk', 'Unarmored Defense'): {'set': {'bare': 'if(shield.ac, 0, 10+DEX+WIS)'}},
         ('Barbarian', 'Fast Movement'): {'add': {'speed': "if(armor.heavy, 0, 10)"}}, ('Bard', 'Jack of All Trades'): {'set': {'half': '1'}}, ('Monk', 'Unarmored Movement'): {'add': {'speed': 'if(armor.worn, 0, at(level, 0,10,10,10,10,15,15,15,15,20,20,20,20,25,25,25,25,30,30,30))'}},
         ('Barbarian', 'Primal Champion'): {'boost': {'STR': 4, 'CON': 4}, 'cap': 25 if new else 24}, ('Monk', 'Body and Mind'): {'boost': {'DEX': 4, 'WIS': 4}, 'cap': 25},
         ('Rogue', 'Slippery Mind'): {'prof': {'save.WIS': 1, **({'save.CHA': 1} if new else {})}}, ('Monk', 'Diamond Soul'): {'prof': {f'save.{a}': 1 for a in AB}}, ('Monk', 'Disciplined Survivor'): {'prof': {f'save.{a}': 1 for a in AB}},
         ('Paladin', 'Aura of Protection'): {'add': {'saves': 'max(1, CHA)'}}, ('Ranger', 'Roving'): {'add': {'speed': 'if(armor.heavy, 0, 10)'}},
         ('Sorcerer', 'Draconic Resilience'): {'set': {'bare': '10+DEX+CHA' if new else '13+DEX'}, 'add': {'hp': 'level'}}, ('Bard', 'Bonus Proficiencies'): {'choices': [{'id': 'lore', 'step': 'skills', 'label': 'College of Lore skills', 'count': 3, 'as': 'prof', 'prefix': 'skill.', 'from': 'skills'}]},
         ('Cleric', 'Bonus Proficiency'): {'prof': {'armor.heavy': 1}}}
    mdie = 'at(level,6,6,6,6,8,8,8,8,8,8,10,10,10,10,10,10,12,12,12,12)' if new else 'at(level,4,4,4,4,6,6,6,6,6,6,8,8,8,8,8,8,10,10,10,10)'
    k |= {('Rogue', 'Sneak Attack'): {'now': '{ceil(level/2)}d6 extra damage'}, ('Barbarian', 'Rage'): {'now': '+{ragedmg} damage while raging'}, ('Bard', 'Bardic Inspiration'): {'now': 'd{at(level,6,6,6,6,8,8,8,8,8,10,10,10,10,10,12,12,12,12,12,12)}'},
          ('Monk', 'Martial Arts'): {'now': f'd{{{mdie}}} martial arts die', 'unarmed': {'dice': f'1d{{{mdie}}}', 'hit': 'max(STR, DEX) + prof', 'dmg': 'max(STR, DEX)'}}}
    if new:
        k |= {(c, f): {'spells': [{'level': 1, 'spells': [s]}]} for c, f, s in (('Druid', 'Druidic', 'Speak with Animals'), ('Ranger', 'Favored Enemy', "Hunter's Mark"), ('Paladin', "Paladin's Smite", 'Divine Smite'), ('Paladin', 'Faithful Steed', 'Find Steed'), ('Warlock', 'Contact Patron', 'Contact Other Plane'))}
        k[('Bard', 'Magical Secrets')] = {'castLists': ['Cleric', 'Druid', 'Wizard']}
        k[('Bard', 'Magical Discoveries')] = {'choices': [{'id': 'extra', 'step': 'spells', 'label': 'Magical Discoveries', 'count': 2, 'from': 'spells', 'where': {'lists': ['Cleric', 'Druid', 'Wizard'], 'rank': {'max': 'max(1, ceil(level/2))'}}}]}
    else:
        k[('Bard', 'Magical Secrets')] = {'castLists': ['Cleric', 'Druid', 'Wizard', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock']}
        k[('Bard', 'Additional Magical Secrets')] = {'choices': [{'id': 'extra', 'step': 'spells', 'label': 'Additional Magical Secrets', 'count': 2, 'from': 'spells', 'where': {'rank': {'max': 'ceil(level/2)'}}}]}
    return k.get((cls, re.split(r':| \(', name)[0].strip()), {})

def build(v):
    new = v == '2024'; L = lambda n: load(f'{DB}/src/{v}/en/5e-SRD-{n}.json'); G = gear(v); SP = spells(v); by = {s['name'].lower(): s['name'] for s in SP}
    known = lambda names: [by[n.lower()] for n in names if n.lower() in by]
    F = {}
    for f in L('Features'):
        lv = f['level'] if isinstance(f['level'], int) else int(f['level']['index'].split('-')[-1])
        F[f['index']] = {'id': f['index'], 'name': f['name'], 'level': lv, 'text': words(f.get('description') or f.get('desc')), 'cls': f['class']['name'], 'sub': (f.get('subclass') or {}).get('name'), 'parent': (f.get('parent') or {}).get('index'), 'req': [p for p in f.get('prerequisites', [])]}
    kids = lambda pid: [f for f in F.values() if f['parent'] == pid]
    opt = lambda f, strip='': {'id': slug(f['name'].split(': ', 1)[-1]), 'name': f['name'].split(': ', 1)[-1], 'text': f['text']}
    boost = lambda n, count=1, id='boost', from_=None: {'id': id, 'step': 'abilities', 'label': f'+{n} to an ability' if count == 1 else f'+{n} to {count} abilities', 'count': count, 'as': 'boost', 'amount': n, 'from': 'abilities', 'only': from_}
    asi = {'id': 'ability_score_improvement', 'name': 'Ability Score Improvement', 'cat': 'general', 'level': 4, 'text': 'Increase one ability score by 2, or two ability scores by 1. This can’t take a score above 20.', 'repeat': True,
           'choices': [{'id': 'how', 'label': 'How to raise them', 'from': [{'id': 'two', 'name': '+2 to one', 'choices': [boost(2)]}, {'id': 'ones', 'name': '+1 to two', 'choices': [boost(1, 2)]}]}]}
    # ---- feats and fighting styles
    feats, styles = [asi], []
    if new:
        for f in L('Feats'):
            if f['index'] == 'ability-score-improvement': continue
            o = {'id': slug(f['name']), 'name': f['name'], 'cat': f['type'], 'level': f.get('prerequisites', {}).get('minimum_level'), 'req': (f.get('prerequisite_options') or {}).get('desc'), 'text': words(f['description']), 'repeat': bool(f.get('repeatable'))}
            if f['type'] == 'epic-boon': o['choices'] = [boost(1)]; o['cap'] = 30
            if o['id'] == 'grappler': o['choices'] = [boost(1, from_=['STR', 'DEX'])]
            if o['id'] == 'alert': o['add'] = {'init': 'prof'}
            if o['id'] == 'defense': o['add'] = {'ac': 'if(armor.worn, 1, 0)'}
            if o['id'] == 'archery': o['add'] = {'rangedhit': '2'}
            if o['id'] == 'skilled': o['choices'] = [{'id': 'skills', 'step': 'skills', 'label': 'Skilled', 'count': 3, 'as': 'prof', 'prefix': 'skill.', 'from': 'skills'}]
            if o['id'] == 'magic_initiate':
                o['choices'] = [{'id': 'list', 'step': 'spells', 'label': 'Magic Initiate spell list', 'from': [{'id': slug(c), 'name': c, 'choices': [
                    {'id': 'cantrips', 'step': 'spells', 'label': f'{c} cantrips (Magic Initiate)', 'count': 2, 'from': 'spells', 'where': {'lists': c, 'rank': 0}}, {'id': 'spell', 'step': 'spells', 'label': f'Level 1 {c} spell (Magic Initiate)', 'count': 1, 'from': 'spells', 'where': {'lists': c, 'rank': 1}}]} for c in ('Cleric', 'Druid', 'Wizard')]}]
            feats.append(o)
    else:
        feats += [{'id': slug(f['name']), 'name': f['name'], 'cat': 'general', 'text': words(f['desc']), 'req': ', '.join(f"{p['ability_score']['name']} {p['minimum_score']}" for p in f.get('prerequisites', []) if p.get('ability_score'))} for f in L('Feats')]
        for f in F.values():
            if f['name'].startswith('Fighting Style: '):
                o = opt(f); s = next((x for x in styles if x['id'] == o['id']), None)
                if s: s['classes'].append(f['cls'])
                else: styles.append({**o, 'classes': [f['cls']], **({'add': {'ac': 'if(armor.worn, 1, 0)'}} if o['id'] == 'defense' else {'add': {'rangedhit': '2'}} if o['id'] == 'archery' else {})})
    style = lambda cls, level, id='style': {'id': id, 'level': level, 'step': 'class', 'label': 'Fighting style', 'from': 'feats', 'where': {'cat': 'fighting-style'}} if new else {'id': id, 'level': level, 'step': 'class', 'label': 'Fighting style', 'from': 'styles', 'where': {'classes': cls}}
    invocations, metamagic = [], []
    if new:
        md = open(f'{OPEN}/data/raw_sources/srd_5_2/sections/04_classes.md', encoding='utf-8').read()
        for title, into in (('Eldritch Invocation Options', invocations), ('Metamagic Options', metamagic)):
            part = re.split(r'\n#{1,3} (?!#)', md.split(f'### {title}\n', 1)[1])[0]
            for m in re.finditer(r'#### (.+?)\n+(.*?)(?=\n#### |\Z)', part, re.S):
                t = m[2].strip(); p = re.match(r'\*(Prerequisite|Cost)s?:? ?(.*?)\*\s*', t); lv = re.search(r'Level (\d+)\+', p[2]) if p else None
                into.append({'id': slug(m[1]), 'name': m[1].strip().title().replace("'S", "'s").replace(' Of ', ' of ').replace(' The ', ' the '), 'level': int(lv[1]) if lv else None, 'req': p[2] if p and p[1] == 'Prerequisite' else None, 'tag': p[2] if p and p[1] == 'Cost' else None, 'repeat': 'Repeatable.' in t or None, 'text': t[p.end():] if p else t})
    else:
        invocations = [{**opt(f), 'level': f['level'], 'req': f'Level {f["level"]}' if f['level'] > 2 else None} for f in F.values() if f['name'].startswith('Eldritch Invocation: ')]
        metamagic = [opt(f) for f in F.values() if f['name'].startswith('Metamagic: ')]
    invocations.sort(key=lambda x: x['name']); metamagic.sort(key=lambda x: x['name'])
    # ---- classes
    martial_light = [w['id'] for w in G if w.get('weapon', {}).get('group') == 'martial' and ('Light' in w['weapon']['props'])]
    martial_fin = [w['id'] for w in G if w.get('weapon', {}).get('group') == 'martial' and ('Light' in w['weapon']['props'] or 'Finesse' in w['weapon']['props'])]
    levels = L('Levels'); classes = []; official = class_tables() if new else {}
    subs = L('Subclasses')
    for c in L('Classes'):
        n = c['name']; rows = sorted((l for l in levels if l['class']['name'] == n and not l.get('subclass') and '/subclasses/' not in l.get('url', '')), key=lambda l: l['level'])[:20]
        P = {f"save.{s['name']}": 1 for s in c['saving_throws']}; tools = []
        for p in (x['name'] for x in c['proficiencies']):
            if p.startswith('Saving'): continue
            q = p.lower()
            if q == 'all armor': P.update({'armor.light': 1, 'armor.medium': 1, 'armor.heavy': 1})
            elif q.endswith(' armor'): P['armor.' + q.split()[0]] = 1
            elif q == 'shields': P['armor.shield'] = 1
            elif q in ('simple weapons', 'martial weapons'): P['weapon.' + q.split()[0]] = 1
            elif not new and any(w['id'] in (slug(q[:-1]), slug(q), slug('crossbow, ' + re.sub(r'crossbows?|,|\s', '', q))) for w in G if w.get('weapon')): P['weapon.' + next(w['id'] for w in G if w.get('weapon') and w['id'] in (slug(q[:-1]), slug(q), slug('crossbow, ' + re.sub(r'crossbows?|,|\s', '', q))))] = 1
            elif not new or 'tool' in q or 'kit' in q: tools.append(p.replace('Tool: ', ''))
        if new and n == 'Rogue': P.update({f'weapon.{w}': 1 for w in martial_fin})
        if new and n == 'Monk': P.update({f'weapon.{w}': 1 for w in martial_light})
        tb, tr = tracks(n, rows, new)
        o = {'id': slug(n), 'name': n, 'tag': BLURB[n], 'facts': [['Hit die', f"d{c['hit_die']}"], ['Main ability', (c.get('primary_ability') or {}).get('desc') or MAIN[n]], ['Saving throws', ', '.join(ABN[AB.index(s['name'])] for s in c['saving_throws'])], ['Tools', ', '.join(tools)]],
             'set': {'hd': c['hit_die']}, 'prof': P, 'tools': tools, 'tables': tb, 'tracks': tr, 'features': [], 'choices': []}
        for i, pc in enumerate(c['proficiency_choices']):
            d = pc['desc'].replace('â€™', '’')
            if 'skill' in d.lower() or any(s in d for s in SKILL) or d.lower().startswith('choose any'): o['choices'].append(skills_choice('' if 'any' in d.lower() else d, pc['choose']))
            else: o['choices'].append({'id': f'tools{i}', 'step': 'skills', 'label': d.rstrip('.'), 'as': 'text'})
        so = c['starting_equipment_options']
        if new: o['kits'] = kits(so[0]['from']['options'], None)
        else: o['kitText'] = '\n'.join(['- ' + re.sub(r'^\w', lambda m: m[0].upper(), x['desc']) for x in so] + ['- ' + ', '.join((f"{e['quantity']} × " if e['quantity'] > 1 else '') + e['equipment']['name'] for e in c['starting_equipment'])] * bool(c['starting_equipment'])); o['kits'] = [{'name': 'The items every ' + n.lower() + ' gets', 'items': [[e['equipment']['name'], e['quantity']] for e in c['starting_equipment']]}] if c['starting_equipment'] else []
        subl = 3 if new else {'Cleric': 1, 'Sorcerer': 1, 'Warlock': 1, 'Druid': 2, 'Wizard': 2}.get(n, 3)
        # features: the "choose your subclass here" lines are the choices themselves
        skip = re.compile(r'Subclass$|feature$|^(Ability Score Improvement|Epic Boon|Domain Spells|Circle Spells|Oath Spells)$|^(Primal Path|Bard College|Divine Domain|Druid Circle|Martial Archetype|Monastic Tradition|Sacred Oath|Ranger Archetype|Roguish Archetype|Sorcerous Origin|Otherworldly Patron|Arcane Tradition)$')
        mine = sorted((f for f in F.values() if f['cls'] == n and not f['sub'] and not f['parent'] and not skip.search(f['name'])), key=lambda f: f['level'])
        for f in mine:
            if f['name'].startswith(('Metamagic: ', 'Fighting Style: ', 'Eldritch Invocation: ')): continue
            if n == 'Cleric' and f['name'] == 'Supreme Healing': f['sub'] = 'Life'; continue   # filed under the class by mistake
            again = any(x['name'].split(' (')[0] == f['name'].split(' (')[0] for x in o['features'])
            o['features'].append({'id': slug(f['id']), 'name': f['name'], 'level': f['level'], 'text': f['text'], **({} if again else feature_effects(n, f['name'], new))})
        sl = {}
        for s in subs:
            if s['class']['name'] != n: continue
            so2 = {'id': slug(s['name']), 'name': s['name'], 'tag': s.get('summary'), 'text': words(s.get('description') or s.get('desc')), 'features': [], 'choices': [], 'spells': []}
            fs = [f for f in F.values() if f['sub'] == s['name'] and f['cls'] == n]
            if n == 'Druid':
                lands = [f for f in fs if f['name'].startswith('Circle of the Land: ')]
                if new:
                    t = next(f['text'] for f in fs if f['name'] == 'Circle of the Land Spells')
                    so2['choices'].append({'id': 'land', 'step': 'class', 'label': 'Kind of land (you can change it after a long rest)', 'from': [{'id': slug(k), 'name': k, 'spells': [{'level': x['level'], 'spells': known(x['spells'])} for x in spell_table(b)]} for k, b in re.findall(r'(\w+) Land\n(.*?)(?=\n\w+ Land\n|\Z)', re.sub(r'\n\n', '\n', t) + '\n', re.S)]})
                else: so2['choices'].append({'id': 'land', 'step': 'class', 'label': 'Kind of land', 'from': [{'id': slug(f['name'][20:]), 'name': f['name'][20:], 'spells': [{'level': int(re.search(r'\d+', p['prerequisites'][0]['name'])[0]), 'spells': [p['spell']['name']]} for p in s.get('spells', []) if any(f['name'][20:].lower() in q['name'].lower() for q in p['prerequisites'][1:])]} for f in lands]})
            for f in sorted(fs, key=lambda f: f['level']):
                if f['parent'] or f['name'] in ('Domain Spells', 'Oath Spells', 'Circle Spells'): continue
                e = {'id': slug(f['id']), 'name': f['name'] if f['name'] != 'Circle of the Land' or not new else f['name'], 'level': f['level'], 'text': f['text'], **feature_effects(n, f['name'], new)}
                if new and 'Spells' in f['name'] and n != 'Druid': e['spells'] = [{'level': x['level'], 'spells': known(x['spells'])} for x in spell_table(f['text'])]
                ks = kids(f['id'])
                if ks and f['name'] != 'Circle of the Land': e['choices'] = [{'id': 'pick', 'level': f['level'], 'step': 'class', 'label': f['name'], 'from': [opt(k) for k in ks]}]
                if new and f['name'] in ("Hunter's Prey", 'Defensive Tactics'): e['choices'] = [{'id': 'pick', 'level': f['level'], 'step': 'class', 'label': f['name'], 'from': [{'id': slug(a), 'name': a, 'text': b.strip()} for a, b in re.findall(r"\*\*([A-Z][\w' ]+)\.\*\* (.*?)(?=\n\n\*\*|\Z)", f['text'], re.S)]}]
                if f['name'] == 'Additional Fighting Style': e['choices'] = [style(n, f['level'], 'style2')]
                so2['features'].append(e)
            if not new and n in ('Cleric', 'Paladin', 'Warlock') and s.get('spells') and n != 'Warlock':
                so2['spells'] = [{'level': int(re.search(r'\d+', p['prerequisites'][0]['name'])[0]), 'spells': [p['spell']['name']]} for p in s['spells']]
            if not new and n == 'Warlock': so2['expand'] = [p['spell']['name'] for p in s.get('spells', [])]
            sl[s['name']] = so2
        o['choices'].append({'id': 'subclass', 'level': subl, 'step': 'class', 'label': f'{n} subclass' if new else SUBNAME[n], 'from': list(sl.values())})
        # ---- choices each class makes
        X = o['choices'].append
        if n == 'Fighter': X(style(n, 1))
        if n in ('Paladin', 'Ranger'): X(style(n, 2))
        if new:
            if n in ('Barbarian', 'Fighter', 'Paladin', 'Ranger', 'Rogue'):
                o['tables']['masteries'] = [int((r.get('class_specific') or {}).get('weapon_mastery') or 2) for r in rows]
                X({'id': 'mastery', 'step': 'class', 'label': 'Weapon mastery', 'count': 'masteries', 'from': 'gear', 'where': {'cat': 'Weapons'}, 'as': 'note', 'hint': 'Kinds of weapon whose mastery property you can use. You can change them after a long rest.'})
            if n in ('Cleric', 'Druid'):
                a, b = ('Divine Order', [('Protector', {'weapon.martial': 1, 'armor.heavy': 1}), ('Thaumaturge', None)]) if n == 'Cleric' else ('Primal Order', [('Warden', {'weapon.martial': 1, 'armor.medium': 1}), ('Magician', None)])
                extra = lambda who: [{'id': 'cantrip', 'step': 'spells', 'label': f'Extra {who} cantrip', 'from': 'spells', 'where': {'lists': who, 'rank': 0}}]
                X({'id': 'order', 'step': 'class', 'label': a, 'from': [{'id': slug(k), 'name': k, 'prof': p, 'text': 'Trained for battle: Martial weapons and heavier armor.' if p else f'One extra {n} cantrip, and your Wisdom helps two knowledge skills.', 'choices': [] if p else extra(n)} for k, p in b]})
                X({'id': 'strikes', 'level': 7, 'step': 'class', 'label': 'Blessed Strikes' if n == 'Cleric' else 'Elemental Fury', 'from': [{'id': 'strike', 'name': 'Divine Strike' if n == 'Cleric' else 'Primal Strike', 'text': 'Extra damage once a turn when you hit with a weapon.'}, {'id': 'potent', 'name': 'Potent Spellcasting', 'text': 'Add your Wisdom modifier to cantrip damage.'}]})
            if n == 'Bard': X(expertise(2)); X(expertise(9))
            if n == 'Rogue': X(expertise(1)); X(expertise(6))
            if n == 'Ranger': X(expertise(2, 1)); X(expertise(9))
            if n == 'Wizard': X({**expertise(2, 1, [slug(s) for s in ('Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion')]), 'label': 'Scholar: expertise'})
            if n == 'Barbarian': X({'id': 'primal', 'level': 3, 'step': 'skills', 'label': 'Primal Knowledge: another skill', 'as': 'prof', 'prefix': 'skill.', 'from': 'skills', 'only': [slug(s) for s in ('Animal Handling', 'Athletics', 'Intimidation', 'Nature', 'Perception', 'Survival')]})
        else:
            if n == 'Bard': X(expertise(3)); X(expertise(10))
            if n == 'Rogue': X(expertise(1)); X(expertise(6))
            if n == 'Warlock': X({'id': 'pact', 'level': 3, 'step': 'class', 'label': 'Pact Boon', 'from': [opt(f) for f in F.values() if f['name'].startswith('Pact of the')]})
            if n == 'Ranger': X({'id': 'enemy', 'step': 'class', 'label': 'Favored enemies', 'as': 'text'}); X({'id': 'terrain', 'step': 'class', 'label': 'Favored terrain', 'as': 'text'})
            if n == 'Sorcerer':
                pass
        if n == 'Sorcerer': X({'id': 'metamagic', 'level': 2 if new else 3, 'step': 'class', 'label': 'Metamagic', 'count': 'at(level, 0,2,2,2,2,2,2,2,2,4,4,4,4,4,4,4,6,6,6,6)' if new else 'at(level, 0,0,2,2,2,2,2,2,2,3,3,3,3,3,3,3,4,4,4,4)', 'from': 'metamagic'})
        if n == 'Warlock':
            o['tables']['invs'] = [int((r.get('class_specific') or {}).get('eldritch_invocations' if new else 'invocations_known') or 0) for r in rows]
            X({'id': 'invocations', 'level': 1 if new else 2, 'step': 'class', 'label': 'Eldritch Invocations', 'count': 'invs', 'from': 'invocations', 'where': {'level': {'max': 'level'}}})
        for lv in sorted({4, 8, 12, 16} | ({19} if not new else set()) | ({6, 14} if n == 'Fighter' else set()) | ({10} if n == 'Rogue' else set())):
            X({'id': f'feat{lv}', 'level': lv, 'step': 'feats', 'label': f'Feat at level {lv}' if new else f'Ability score improvement or feat at level {lv}', 'from': 'feats', **({'where': {'cat': ['general', 'origin']}} if new else {})})
        if new: X({'id': 'boon', 'level': 19, 'step': 'feats', 'label': 'Epic boon at level 19', 'from': 'feats', 'where': {'cat': ['epic-boon', 'general', 'origin']}})
        sc = c.get('spellcasting')
        if sc:
            S = [r.get('spellcasting') or {} for r in rows]; slots = [[int(s.get(f'spell_slots_level_{i}') or 0) for i in range(1, 10)] for s in S]
            while slots and all(not r[-1] for r in slots): slots = [r[:-1] for r in slots]
            A = sc['spellcasting_ability']['name']; o['tables'].update({'cantrips': [int(s.get('cantrips_known') or 0) for s in S]})
            known_n = [int(s.get('prepared_spells') or s.get('spells_known') or 0) for s in S]
            if any(known_n): o['tables']['spellsn'] = known_n; cnt = 'spellsn'
            else: cnt = f'max(1, {A} + level)' if n in ('Cleric', 'Druid', 'Wizard') else f'if(level>=2, max(1, {A} + floor(level/2)), 0)'
            fixed = not new and n in ('Bard', 'Ranger', 'Sorcerer', 'Warlock')
            o['cast'] = {'id': slug(n), 'name': n + ' spells', 'ability': A, 'from': 'spells', 'where': {'lists': n}, 'cantrips': 'cantrips', 'spells': cnt, 'slots': slots, 'reset': 'short' if n == 'Warlock' else 'long', 'label': 'Spells known' if fixed else 'Prepared spells',
                         **({'high': 'at(level,1,1,2,2,3,3,4,4,5,5,5,5,5,5,5,5,5,5,5,5)'} if n == 'Warlock' else {}), **({'hint': 'These are the spells you have prepared. Keep the rest of your spellbook in your notes.'} if n == 'Wizard' else {})}
            if n == 'Warlock': X({'id': 'arcanum', 'level': 11, 'step': 'spells', 'label': 'Mystic Arcanum', 'count': 'at(level,0,0,0,0,0,0,0,0,0,0,1,1,2,2,3,3,4,4,4,4)', 'from': 'spells', 'where': {'lists': 'Warlock', 'rank': {'min': 6}}, 'hint': 'One spell each of level 6, 7, 8 and 9, as you reach levels 11, 13, 15 and 17.'})
        for col, key in (('Cantrips', 'cantrips'), ('Prepared Spells', 'spellsn'), ('Weapon Mastery', 'masteries'), ('Eldritch Invocations', 'invs'), ('Rages', 'rages'), ('Wild Shape', 'shapes'), ('Channel Divinity', 'channels'), ('Second Wind', 'winds'), ('Favored Enemy', 'enemies')):
            if col in official.get(n, {}) and key in o['tables']:
                if o['tables'][key] != official[n][col]: print('  corrected', n, key)
                o['tables'][key] = official[n][col]
        if not any(o['tables'].get('cantrips', [1])): del o['tables']['cantrips'], o['cast']['cantrips']
        if new and n in official and '1' in official[n] and o['cast']['slots'] != (t := [list(r) for r in zip(*[official[n][str(i)] for i in range(1, 10) if str(i) in official[n]])]): print('  corrected', n, 'slots'); o['cast']['slots'] = t
        classes.append(o)
    # ---- species / races
    species = []; T = {t['index']: t for t in L('Traits')}
    def trait(t, level=1, short=None):
        x = T[t['index']]; name = x['name']; txt = words(x.get('description') or x.get('desc')); e = {'id': slug(t['index']), 'name': short or name, 'level': level, 'text': txt}
        k = t['index']
        if k == 'dwarven-toughness': e['add'] = {'hp': 'level'}
        if k == 'keen-senses' and new: e['choices'] = [{'id': 'skill', 'step': 'skills', 'label': 'Keen Senses', 'as': 'prof', 'prefix': 'skill.', 'from': 'skills', 'only': ['insight', 'perception', 'survival']}]
        elif k == 'keen-senses': e['prof'] = {'skill.perception': 1}
        if k == 'menacing': e['prof'] = {'skill.intimidation': 1}
        if k in ('skillful', 'skill-versatility'): e['choices'] = [{'id': 'skill', 'step': 'skills', 'label': name, 'count': 2 if k == 'skill-versatility' else 1, 'as': 'prof', 'prefix': 'skill.', 'from': 'skills'}]
        if k == 'versatile': e['choices'] = [{'id': 'feat', 'step': 'feats', 'label': 'Origin feat from being human', 'from': 'feats', 'where': {'cat': 'origin'}}]
        if 'speed-increase' in k: e['add'] = {'speed': '5'}
        if k == 'high-elf-cantrip': e['choices'] = [{'id': 'cantrip', 'step': 'spells', 'label': 'High elf cantrip', 'from': 'spells', 'where': {'lists': 'Wizard', 'rank': 0}}]
        if k == 'dwarven-combat-training': e['prof'] = {f'weapon.{w}': 1 for w in ('battleaxe', 'handaxe', 'light_hammer', 'warhammer')}
        if k == 'elf-weapon-training': e['prof'] = {f'weapon.{w}': 1 for w in ('longsword', 'shortsword', 'shortbow', 'longbow')}
        sp = known([s['spell']['name'] for s in x['spells']]) if isinstance(x.get('spells'), list) else known([name])
        if sp: e['spells'] = [{'level': level, 'spells': sp}]
        if k == 'otherworldly-presence': e['spells'] = [{'level': 1, 'spells': ['Thaumaturgy']}]
        return e
    if new:
        S2 = {s['index']: s for s in L('Subspecies')}
        for s in L('Species'):
            o = {'id': slug(s['name']), 'name': s['name'], 'facts': [['Size', s.get('size') or 'Small or Medium'], ['Speed', f"{s['speed']} ft"]], 'set': {'speed': s['speed']}, 'features': [trait(t, 5 if t['index'] in ('draconic-flight', 'large-form') else 1) for t in s['traits']], 'choices': []}
            if s.get('subspecies'):
                head = S2[s['subspecies'][0]['index']]['name'].split(': ')[0]
                o['choices'].append({'id': 'lineage', 'step': 'species', 'label': head, 'from': [{'id': slug(S2[x['index']]['name'].split(': ')[1]), 'name': S2[x['index']]['name'].split(': ')[1], 'features': [trait(t, t['level']) for t in S2[x['index']]['traits']]} for x in s['subspecies']]})
            o['tag'] = ', '.join(f['name'] for f in o['features'][:4]); species.append(o)
    else:
        sr = L('Subraces')
        for s in L('Races'):
            fix = lambda b: {x['ability_score']['name']: x['bonus'] for x in b}
            o = {'id': slug(s['name']), 'name': s['name'], 'facts': [['Size', s['size']], ['Speed', f"{s['speed']} ft"], ['Abilities', ', '.join(f"{a} +{b}" for a, b in fix(s['ability_bonuses']).items())]], 'text': s['size_description'] + ' ' + s['age'], 'set': {'speed': s['speed']}, 'boost': fix(s['ability_bonuses']), 'languages': [l['name'] for l in s['languages']], 'features': [trait(t) for t in s['traits'] if t['index'] in T], 'choices': []}
            if s.get('ability_bonus_options'): o['choices'].append({**boost(1, 2), 'label': '+1 to two other abilities', 'only': [a for a in AB if a != 'CHA']})
            if s['name'] == 'Dragonborn':
                kinds = [t for t in L('Traits') if t['index'].startswith('draconic-ancestry-')]
                o['choices'].append({'id': 'dragon', 'step': 'species', 'label': 'Draconic ancestry', 'from': [{'id': slug(k['name'].split('(')[-1].strip(')')), 'name': k['name'].split('(')[-1].strip(')'), 'text': words(k['desc'])} for k in kinds]})
            mine = [x for x in sr if x['race']['name'] == s['name']]
            if mine: o['choices'].append({'id': 'subrace', 'step': 'species', 'label': 'Subrace', 'from': [{'id': slug(x['name']), 'name': x['name'], 'text': x['desc'] if isinstance(x['desc'], str) else ' '.join(x['desc']), 'boost': fix(x['ability_bonuses']), 'features': [trait(t) for t in x.get('racial_traits', []) if t['index'] in T]} for x in mine]})
            o['tag'] = o['facts'][2][1]; species.append(o)
    # ---- backgrounds
    backs = []
    for b in L('Backgrounds'):
        pr = [p['name'] for p in b.get('proficiencies', b.get('starting_proficiencies', []))]; sk = [p[7:] for p in pr if p.startswith('Skill')]
        o = {'id': slug(b['name']), 'name': b['name'], 'prof': {f'skill.{slug(s)}': 1 for s in sk}, 'tools': [p[6:] for p in pr if p.startswith('Tool')], 'choices': [], 'facts': [['Skills', ', '.join(sk)]]}
        if new:
            ab = [a['name'] for a in b['ability_scores']]; ft = b['feat']
            o['facts'] += [['Abilities', ', '.join(ABN[AB.index(a)] for a in ab)], ['Feat', ft['name'] + (f" ({ft['note']})" if ft.get('note') else '')]]
            o['picks'] = [{'from': 'feats', 'id': slug(ft['name'])}]; o['kits'] = kits(b['equipment_options'][0]['from']['options'], None)
            o['choices'].append({'id': 'raise', 'step': 'abilities', 'label': 'Ability increases from your background', 'from': [{'id': 'two_one', 'name': '+2 and +1', 'choices': [boost(2, from_=ab), {**boost(1, from_=ab, id='boost1')}]}, {'id': 'ones', 'name': '+1 to all three', 'boost': {a: 1 for a in ab}}]})
            if b.get('proficiency_choices'): o['choices'].append({'id': 'tool', 'step': 'skills', 'label': 'Kind of gaming set', 'as': 'text'})
        else:
            o['features'] = [{'id': 'feature', 'name': b['feature']['name'], 'text': words(b['feature']['desc'])}]
            o['kits'] = [{'name': f"What an {b['name'].lower()} starts with", 'items': [[e['equipment']['name'], e['quantity']] for e in b['starting_equipment']], 'coins': {'gp': b['starting_gold']['quantity']}}]
        o['tag'] = o['facts'][0][1]; backs.append(o)
    own = {'id': 'own', 'name': 'Make your own background', 'tag': 'Two skills of your choice, with your own story', 'choices': [{'id': 'name', 'step': 'background', 'label': 'What you did before', 'as': 'text'}, {'id': 'skills', 'step': 'skills', 'label': 'Background skills', 'count': 2, 'as': 'prof', 'prefix': 'skill.', 'from': 'skills'}]}
    if new: own['choices'] += [{'id': 'feat', 'step': 'feats', 'label': 'Origin feat', 'from': 'feats', 'where': {'cat': 'origin'}}, {'id': 'raise', 'step': 'abilities', 'label': 'Ability increases from your background', 'from': [{'id': 'two_one', 'name': '+2 and +1', 'choices': [boost(2), boost(1, id='boost1')]}, {'id': 'ones', 'name': '+1 to three', 'choices': [boost(1, 3)]}]}]; own['kits'] = [{'name': '50 GP to spend', 'coins': {'gp': 50}}]
    backs.append(own)
    conds = [[c['name'], re.sub(r'^\s*[-•]\s*', '', words(c.get('description') or c.get('desc'))).replace('\n\n', ' ').replace('- ', '')[:600]] for c in L('Conditions') if c['name'] != 'Exhaustion']
    doc = ('5.2.1', '“SRD 5.2.1”') if new else ('5.1', '“SRD 5.1”')
    credit = f'This work includes material from the System Reference Document {doc[0]} ({doc[1]}) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD {doc[0]} is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.' if new else \
        'This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.'
    spname = 'Species' if new else 'Race'
    core = {'format': 'character-rules-1', 'id': f'dnd5e-{v}', 'best': ['bare'], 'credits': credit + ' The text was shortened and rearranged for this builder. Compatible with fifth edition.',
        'level': {'min': 1, 'max': 20}, 'check': {'dice': '1d20'}, 'people': ['species', 'class'],
        'abilities': {'style': 'score', 'list': [{'id': a, 'name': b} for a, b in zip(AB, ABN)], 'base': 10, 'cap': 20, 'methods': [
            {'id': 'array', 'name': 'Standard set', 'values': [15, 14, 13, 12, 10, 8]}, {'id': 'points', 'name': 'Point buy', 'budget': 27, 'min': 8, 'max': 15, 'costs': {'8': 0, '9': 1, '10': 2, '11': 3, '12': 4, '13': 5, '14': 7, '15': 9}}, {'id': 'roll', 'name': 'Roll', 'dice': '4d6kh3'}, {'id': 'own', 'name': 'Type them in', 'min': 1, 'max': 20}]},
        'skills': [{'id': slug(s), 'name': s, 'ability': a} for s, a in SKILL.items()],
        'ranks': {'names': ['', 'Proficient', 'Expertise'], 'value': 'if(rank>=2, prof*2, if(rank>=1, prof, 0))', 'skill': 'if(rank>=1, 0, if(half, floor(prof/2), 0))'},
        'vars': {'prof': '2+floor((level-1)/4)', 'half': '0', 'bare': '10+DEX', 'hd': '8', 'speed': '30',
                 'hpMax': 'max(level, hd+CON + (level-1)*max(1, hd/2+1+CON)) + bonus.hp', 'ac': 'if(armor.worn, armor.base+min(DEX, armor.dex), bare) + shield.ac + bonus.ac', 'init': 'DEX + bonus.init' if new else 'DEX + bonus.init + if(half, floor(prof/2), 0)', 'move': 'speed + bonus.speed - if(armor.str > STR.score, 10, 0)', 'passive': '10 + skill.perception'},
        'saves': [{'id': f'save.{a}', 'name': b, 'ability': a, 'value': f'{a} + value + bonus.saves'} for a, b in zip(AB, ABN)],
        'attack': {'hit': 'wmod + value + wbonus + if(wranged, bonus.rangedhit, 0)', 'dmg': 'wmod + wbonus', 'unarmed': {'name': 'Unarmed strike', 'hit': 'STR + prof', 'dmg': '1+STR', 'type': 'bludgeoning'}},
        'cast': {'attack': 'prof + castmod', 'dc': '8 + prof + castmod', 'level': 'Level', 'cantrip': 'Cantrips'},
        'stats': [{'id': 'ac', 'label': 'Armor Class', 'value': 'ac'}, {'id': 'init', 'label': 'Initiative', 'value': 'init', 'roll': True}, {'id': 'speed', 'label': 'Speed', 'value': 'move', 'unit': 'ft'}, {'id': 'prof', 'label': 'Proficiency', 'value': 'prof', 'plus': True}, {'id': 'passive', 'label': 'Passive Perception', 'value': 'passive'}],
        'hp': {'label': 'Hit points', 'max': 'hpMax', 'death': True}, 'tracks': [{'id': 'hd', 'label': 'Hit Dice', 'max': 'level', 'reset': 'hd', 'kind': 'num', 'dice': '1d{hd}+{CON}'}] + ([{'id': 'inspiration', 'label': 'Heroic Inspiration' if new else 'Inspiration', 'max': '1', 'kind': 'pips', 'start': 0}]),
        'exhaustion': 6, 'rests': [{'id': 'short', 'label': 'Short rest', 'reset': ['short']}, {'id': 'long', 'label': 'Long rest', 'reset': ['short', 'long'], 'hp': True, 'hd': 'all' if new else 'half'}],
        'steps': [{'id': 'class', 'label': 'Class', 'help': 'What your character does best. This decides hit points, training and most features.', 'main': {'from': 'classes', 'label': 'Class'}},
                  {'id': 'background', 'label': 'Background', 'help': 'What your character did before adventuring.', 'main': {'from': 'backgrounds', 'label': 'Background'}},
                  {'id': 'species', 'label': spname, 'main': {'from': 'species', 'label': spname}}, {'id': 'abilities', 'label': 'Abilities', 'kind': 'abilities', 'help': 'Six scores say how strong, quick, tough, clever, wise and charming your character is. Put the high ones where your class needs them.'},
                  {'id': 'skills', 'label': 'Skills', 'choices': [{'id': 'again', 'label': 'Replace a skill you were given twice', 'count': 'dups', 'as': 'prof', 'prefix': 'skill.', 'from': 'skills'}]}, {'id': 'feats', 'label': 'Feats'}, {'id': 'spells', 'label': 'Spells'}, {'id': 'gear', 'label': 'Equipment', 'kind': 'gear'}, {'id': 'details', 'label': 'Details', 'kind': 'details'}],
        'fields': [{'id': 'alignment', 'label': 'Alignment'}, {'id': 'languages', 'label': 'Languages'}, {'id': 'looks', 'label': 'Appearance', 'rows': 2}, {'id': 'traits', 'label': 'Personality', 'rows': 2}, {'id': 'bonds', 'label': 'Ideals, bonds and flaws', 'rows': 3}, {'id': 'story', 'label': 'Backstory', 'rows': 6}],
        'conditions': conds, 'coins': [['cp', 'Copper'], ['sp', 'Silver'], ['ep', 'Electrum'], ['gp', 'Gold'], ['pp', 'Platinum']],
        'lists': {'classes': classes, 'backgrounds': backs, 'species': species, 'feats': feats, 'invocations': invocations, 'metamagic': metamagic, **({} if new else {'styles': styles})}}
    write(f'dnd5e-{v}', core, spells=SP, gear=G)
    print(len(invocations), 'invocations', len(metamagic), 'metamagic', len(feats), 'feats', [s['name'] for s in species])
    return core

if __name__ == '__main__':
    for v in ('2024', '2014'): build(v)
