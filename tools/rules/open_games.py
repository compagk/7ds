#!/usr/bin/env python3
"""Builds characters/rules/fate, cairn2e and fitd from the games' own open texts.
    python3 tools/rules/open_games.py <amazingrando/fate-srd> <yochaigal/cairn> <amazingrando/blades-in-the-dark-srd-content>
Fate Condensed and the Blades in the Dark SRD are CC-BY 3.0, Cairn is CC-BY-SA 4.0 (so characters/rules/cairn2e is too)."""
import re, sys
from common import slug, write

FATE, CAIRN, BLADES = sys.argv[1:4]
read = lambda p: open(p, encoding='utf-8').read()
def md(s): return re.sub(r'\n{3,}', '\n\n', re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', re.sub(r'<a [^>]*></a>', '', s)).replace('_', '*').replace('**page XX**', '').replace(' ()', '')).strip()

# ---------- Fate Condensed ----------
def fate():
    t = read(f'{FATE}/docs/markdown/Fate-Condensed-SRD-CC-BY.md'); names = re.findall(r'^\*\s+\*\*(\w+)\*\*$', t.split('#### Skill List')[1].split('####')[0], re.M)
    skills = []
    for n in names:
        m = re.search(rf'^\*\*{n}:\*\* (.*)$', t, re.M); skills.append({'id': slug(n), 'name': n, 'text': md(m[1])})
    row = lambda id, name, n, rank: {'id': id, 'label': name, 'count': n, 'as': 'prof', 'apart': 1, 'prefix': 'skill.', 'rank': rank, 'from': 'skills'}
    line = lambda id, label, hint='', opt=1: {'id': id, 'label': label, 'as': 'text', 'hint': hint, **({} if opt else {'optional': False})}
    write('fate', {'format': 'character-rules-1', 'id': 'fate', 'check': {'dice': '4d3-8'}, 'people': [], 'skills': skills,
        'ranks': {'names': ['', 'Average', 'Fair', 'Good', 'Great', 'Superb', 'Fantastic', 'Epic', 'Legendary'], 'value': 'rank'},
        'vars': {'physical': '3 + if(rank.skill.physique>=1, 1, 0) + if(rank.skill.physique>=3, 2, 0) + bonus.physical', 'mental': '3 + if(rank.skill.will>=1, 1, 0) + if(rank.skill.will>=3, 2, 0) + bonus.mental', 'refresh': '3 + bonus.refresh'},
        'stats': [{'id': 'init', 'label': 'Notice', 'value': 'skill.notice', 'roll': True}, {'id': 'refresh', 'label': 'Refresh', 'value': 'refresh'}],
        'hp': {'label': 'Physical stress left', 'max': 'physical'}, 'tracks': [{'id': 'mental', 'label': 'Mental stress left', 'max': 'mental', 'kind': 'pips', 'reset': 'scene'}, {'id': 'fate', 'label': 'Fate points', 'max': '10', 'start': 3, 'kind': 'num'}],
        'rests': [{'id': 'scene', 'label': 'Scene ends', 'reset': ['scene'], 'hp': True}],
        'steps': [{'id': 'aspects', 'label': 'Aspects', 'help': 'Short phrases that say who your character is. You can lean on them for a bonus, and they can get you in trouble.', 'choices': [line('concept', 'High concept', 'The one phrase that sums your character up, such as “Disgraced knight of the river court”.', 0), line('trouble', 'Trouble', 'What keeps making your life harder, such as “I can’t say no to a wager”.', 0), line('tie', 'Relationship', 'A tie to another player’s character.'), line('free1', 'Another aspect'), line('free2', 'Another aspect')]},
                  {'id': 'skills', 'label': 'Skills', 'help': 'Pick one skill you are Great at, two Good, three Fair and four Average. Everything else is Mediocre (+0).', 'choices': [row('great', 'Great (+4)', 1, 4), row('good', 'Good (+3)', 2, 3), row('fair', 'Fair (+2)', 3, 2), row('average', 'Average (+1)', 4, 1)]},
                  {'id': 'stunts', 'label': 'Stunts', 'help': 'Three special tricks, written by you. “Because I am a trained sniper, I get +2 when I use Shoot to attack when I have a target in my sights.” Or a trick that bends a rule, once a session.', 'choices': [line(f's{i}', f'Stunt {i}') for i in (1, 2, 3)]},
                  {'id': 'gear', 'label': 'Things you carry', 'kind': 'gear'}, {'id': 'details', 'label': 'Details', 'kind': 'details'}],
        'fields': [{'id': 'mild', 'label': 'Mild consequence (2)', 'play': 1}, {'id': 'moderate', 'label': 'Moderate consequence (4)', 'play': 1}, {'id': 'severe', 'label': 'Severe consequence (6)', 'play': 1}, {'id': 'looks', 'label': 'Appearance', 'rows': 2}, {'id': 'story', 'label': 'Backstory', 'rows': 6}],
        'lists': {},
        'credits': 'This work is based on Fate Condensed (found at http://www.faterpg.com/), a product of Evil Hat Productions, LLC, developed, authored, and edited by PK Sullivan, Ed Turner, Leonard Balsera, Fred Hicks, Richard Bellingham, Robert Hanz, Ryan Macklin, and Sophie Lagacé, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/).'})

# ---------- Cairn, second edition ----------
def cairn():
    B = f'{CAIRN}/second-edition'; cc = read(f'{B}/players-guide/character-creation.md'); mk = read(f'{B}/players-guide/marketplace.md'); cr = read(f'{B}/players-guide/core-rules.md')
    def rows(s): return [[c.strip() for c in l.strip().strip('|').split('|')] for l in s.split('\n') if l.startswith('| **') and re.match(r'\| \*\*\d', l)]
    def gear(s):
        """"Needle-knife (d6)" or "Chainmail (2 Armor, _bulky_)": an item with what the sheet needs."""
        name, _, note = s.partition('('); note = note.rstrip(')').replace('_', ''); x = {}
        d = re.search(r'\bd(\d+)(\s*\+\s*d\d+)?', note); a = re.search(r'\+?(\d) Armor', s)
        if d and 'STR' not in note and 'restor' not in note.lower(): x['weapon'] = {'dice': f'1d{d[1]}' + (re.sub(r'\s*\+\s*d', '+1d', d[2]) if d[2] else ''), 'props': [p.strip() for p in note.split(',') if not re.match(r'\s*d\d', p)]}
        if a: x['shield' if '+' in s.split('Armor')[0] else 'armor'] = {'ac': int(a[1])} if '+' in s.split('Armor')[0] else {'base': int(a[1]), 'group': 'light'}
        return name.replace('*', '').strip(), note, x
    items = []
    for sec, cat in (('Armor', 'Armor'), ('Weapons', 'Weapons'), ('Transport', 'Transport'), ('Gear', 'Gear')):
        for l in mk.split(f'## {sec}\n')[1].split('\n## ')[0].split('\n'):
            m = re.match(r'\| (.+?)\s*\| (\d+)\s*\|', l)
            if not m: continue
            name, note, x = gear(m[1]); parts = [p.strip() for p in name.split(',') if p.strip() and p.strip() != 'etc.'] if cat == 'Weapons' else [name]
            for n in parts: items.append({'id': slug(n), 'name': n, 'cost': m[2] + ' gp', 'text': note, 'cat': cat, **x})
    items.append({'id': 'rations', 'name': 'Rations', 'cost': '10 gp', 'text': '3 uses', 'cat': 'Gear'})
    seen = set(); items = [i for i in items if not (i['id'] in seen or seen.add(i['id']))]
    backs = []
    for f in re.findall(r'\| \[([^\]]+)\]\(/second-edition/backgrounds/([\w-]+)', cc):
        t = read(f'{B}/backgrounds/{f[1]}.md'); quote = re.search(r'^> (.*)$', t, re.M)[1].strip(); sg = t.split('## Starting Gear')[1].split('\n## ')[0]
        kit = []
        for l in re.findall(r'^- (.+(?:\n(?!-|\n|#).+)*)', sg, re.M):
            l = l.replace('\n', ' ').strip()
            if 'Gold Pieces' in l: continue
            n, note, x = gear(l); kit.append([n, 1, {'note': note, **x}])
        ch = []
        for i, (q, body) in enumerate(re.findall(r'^## (.+?) Roll 1d6:?\s*\n(.*?)(?=^## |\Z)', t, re.M | re.S)):
            opts = []
            for r in rows(body):
                n = re.sub(r'\D', '', r[0])
                if len(r) >= 3: opts.append({'id': f'r{n}', 'name': r[1].replace('*', ''), 'text': md(r[2]), 'kits': [{'name': r[1].replace('*', ''), 'items': [[r[1].replace('*', ''), 1, {'note': md(r[2])[:200], **gear(r[1] + ' (' + r[2] + ')')[2]}]]}]})
                else:
                    got = [g for g in re.findall(r'\*\*([^*]+)\*\*(?: \(([^)]*)\))?', r[1]) if g[0] not in ('Fatigue', 'HP', 'Attributes', 'Critical Damage', 'Recharge', 'Omens', 'STR', 'DEX', 'WIL')]
                    opts.append({'id': f'r{n}', 'name': re.split(r'(?<=[.!?)])\s', re.sub(r'[*_]', '', r[1]))[0][:90], 'text': md(r[1]), 'kits': [{'name': 'What this left you with', 'items': [[g[0], 1, {'note': g[1].replace('_', ''), **gear(f'{g[0]} ({g[1]})')[2]}] for g in got]}] if got else []})
            ch.append({'id': f'q{i + 1}', 'step': 'background', 'label': q.strip(), 'random': 1, 'from': opts})
        backs.append({'id': slug(f[0]), 'name': f[0], 'tag': md(quote), 'names': re.split(r',\s*', t.split('## Names')[1].split('\n## ')[0].strip()), 'kits': [{'name': f'What {"an" if f[0][0] in "AEIOU" else "a"} {f[0].lower()} starts with', 'items': kit, 'roll': {'gp': '3d6'}}], 'choices': ch})
    backs.sort(key=lambda b: b['name'])
    def trait(name):
        s = cc.split(f'### {name}\n')[1].split('\n#')[0]; found = []
        for r in rows(s): found += [r[1]] + ([r[3]] if len(r) > 3 else [])
        return {'id': slug(name), 'label': name, 'random': 1, 'optional': True, 'from': [{'id': slug(x), 'name': x} for x in found]}
    table = lambda h: [{'id': f'r{re.sub(chr(92) + "D", "", r[0])}', 'name': re.split(r'(?<=[.!?)])\s', re.sub(r'[*_]', '', r[1]))[0][:100], 'text': md(r[1])} for r in rows(cc.split(f'## {h}\n')[1].split('\n## ')[0])]
    write('cairn2e', {'format': 'character-rules-1', 'id': 'cairn2e', 'check': {'dice': '1d20', 'kind': 'under'}, 'people': ['background'], 'best': [],
        'abilities': {'style': 'plain', 'base': 10, 'label': 'Attributes', 'roll': '1d20', 'list': [{'id': 'STR', 'name': 'Strength'}, {'id': 'DEX', 'name': 'Dexterity'}, {'id': 'WIL', 'name': 'Willpower'}], 'methods': [{'id': 'roll', 'name': 'Roll', 'dice': '3d6', 'help': 'Roll 3d6 for each, in order. You may then swap two.'}, {'id': 'own', 'name': 'Type them in', 'min': 3, 'max': 18}]},
        'vars': {'hpbase': '3', 'armorval': 'min(3, armor.base + shield.ac + bonus.ac)'}, 'stats': [{'id': 'ac', 'label': 'Armor', 'value': 'armorval'}],
        'attack': {'hit': '0', 'dmg': '0', 'auto': 1, 'unarmed': {'name': 'Unarmed', 'dice': '1d4', 'hit': '0', 'dmg': '0'}},
        'hp': {'label': 'Hit protection', 'max': 'hpbase + bonus.hp'}, 'tracks': [{'id': 'fatigue', 'label': 'Fatigue', 'max': '10', 'up': True, 'kind': 'pips'}],
        'rests': [{'id': 'rest', 'label': 'A moment’s rest', 'hp': True, 'note': 'A few minutes with a drink of water gives back all hit protection. Fatigue and lost attributes need longer.'}],
        'steps': [{'id': 'background', 'label': 'Background', 'help': 'Who your character was before this. It gives you a name list, gear and two rolls.', 'main': {'from': 'backgrounds', 'label': 'Background', 'random': 1}},
                  {'id': 'abilities', 'label': 'Attributes', 'kind': 'abilities', 'help': 'To make a save, roll a d20 and get your score or lower.', 'choices': [{'id': 'hp', 'label': 'Hit protection (roll 1d6)', 'random': 1, 'from': [{'id': f'h{i}', 'name': str(i), 'set': {'hpbase': i}} for i in range(1, 7)]}]},
                  {'id': 'traits', 'label': 'Traits', 'help': 'Roll or choose.', 'choices': [trait(x) for x in ('Physique', 'Skin', 'Hair', 'Face', 'Speech', 'Clothing', 'Virtue', 'Vice')]},
                  {'id': 'bond', 'label': 'Bond', 'choices': [{'id': 'bond', 'label': 'Bond', 'random': 1, 'from': table('Bonds')}, {'id': 'omen', 'label': 'Omen (only the youngest character)', 'random': 1, 'optional': True, 'from': table('Omens')}]},
                  {'id': 'gear', 'label': 'Gear', 'kind': 'gear', 'help': 'You have ten slots. Bulky things take two, petty things none.'}, {'id': 'details', 'label': 'Details', 'kind': 'details'}],
        'fields': [{'id': 'age', 'label': 'Age (2d20+10)'}, {'id': 'scars', 'label': 'Scars', 'rows': 2, 'play': 1}, {'id': 'story', 'label': 'Notes on your past', 'rows': 5}], 'conditions': [['Deprived', 'You lack a crucial need, such as food or rest. You can’t recover hit protection, and a day of it adds fatigue.'], ['Critically wounded', 'You can only crawl, and die within the hour without help.']],
        'coins': [['gp', 'Gold']], 'lists': {'backgrounds': backs, 'gear': items},
        'credits': 'This is an adaptation of Cairn, second edition, by Yochai Gal (https://cairnrpg.com), licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). The text was shortened and rearranged for this builder. The adapted rules file is shared under the same licence.'})
    print(len(backs), 'backgrounds', len(items), 'items')

# ---------- Forged in the Dark ----------
def fitd():
    t = read(f'{BLADES}/Blades-in-the-Dark-SRD.md'); GROUP = {'Insight': ['Hunt', 'Study', 'Survey', 'Tinker'], 'Prowess': ['Finesse', 'Prowl', 'Skirmish', 'Wreck'], 'Resolve': ['Attune', 'Command', 'Consort', 'Sway']}
    skills = []
    for g, names in GROUP.items():
        for n in names:
            m = re.search(rf'^When you \*\*{n}\*\*, you (.*?)\n\n\*(.*?)\*$', t, re.M | re.S); skills.append({'id': slug(n), 'name': n, 'group': g, 'text': f'You {m[1]}\n\n{m[2]}'})
    abil = []
    for m in re.finditer(r'^#{2,3} (.+?)\n+(.*?)(?=^#{1,3} |\Z)', t.split('## Special abilities\n', 1)[1].split('## Character items')[0], re.M | re.S):
        abil.append({'id': slug(m[1]), 'name': m[1].strip(), 'text': md(re.sub(r'^> ?', '', m[2], flags=re.M))})
    arch = [('Brawler', 'Skirmish', 'Command', 'You win by getting close and hitting hard.'), ('Stalker', 'Hunt', 'Survey', 'You find anyone, and strike from far away.'), ('Tinkerer', 'Tinker', 'Wreck', 'You build, break and blow up.'), ('Prowler', 'Prowl', 'Finesse', 'You are in and out before anyone looks.'), ('Charmer', 'Sway', 'Consort', 'You talk your way into everything.'), ('Schemer', 'Consort', 'Study', 'You planned this weeks ago.'), ('Mystic', 'Attune', 'Study', 'You deal with what lies past the veil.')]
    vices = re.findall(r'^\* \*\*(\w+)\*\*: (.*)$', t.split('## Choose your vice')[1].split('\n## ')[0], re.M); trauma = re.findall(r'^\* \*\*(\w+)\*\*: (.*)$', t.split('### Trauma Conditions')[1].split('\n# ')[0], re.M)
    raise_ = lambda id, label, n, cap='2', **k: {'id': id, 'step': 'actions', 'label': label, 'count': n, 'as': 'raise', 'prefix': 'skill.', 'cap': cap, 'from': 'skills', **k}
    write('fitd', {'format': 'character-rules-1', 'id': 'fitd', 'check': {'kind': 'pool', 'dice': '1d6', 'skill': '{n}d6kh1', 'none': '2d6kl1'}, 'people': ['archetype'], 'skills': skills, 'ranks': {'names': ['', '1', '2', '3', '4'], 'value': 'rank'}, 'vars': {},
        'saves': [{'id': f'save.{g}', 'name': g, 'value': '+'.join(f'if(rank.skill.{slug(n)}>0, 1, 0)' for n in ns), 'roll': '{n}d6kh1'} for g, ns in GROUP.items()], 'saveLabel': 'Resistance', 'skillLabel': 'Actions',
        'hp': {'label': 'Stress left', 'max': '9 + bonus.hp'}, 'tracks': [{'id': 'trauma', 'label': 'Trauma', 'max': '4', 'up': True, 'kind': 'pips'}, {'id': 'armor', 'label': 'Armor', 'max': '1', 'kind': 'pips', 'reset': 'job'}, {'id': 'heavy', 'label': 'Heavy armor', 'max': '1', 'kind': 'pips', 'reset': 'job'}, {'id': 'special', 'label': 'Special armor', 'max': '1', 'kind': 'pips', 'reset': 'job'}, {'id': 'load', 'label': 'Load', 'max': '9', 'up': True, 'kind': 'pips', 'reset': 'job'}],
        'rests': [{'id': 'job', 'label': 'The job is over', 'reset': ['job'], 'note': 'Armor and load are fresh again. Indulge your vice to clear stress.'}],
        'steps': [{'id': 'archetype', 'label': 'Starting point', 'help': 'What your scoundrel is known for. It places your first three action dots.', 'main': {'from': 'archetypes', 'label': 'Starting point'}}, {'id': 'actions', 'label': 'Actions', 'help': 'Four more dots: one from your heritage, one from your background and two anywhere. No action may start above 2.', 'choices': [raise_('heritage', 'A dot from your heritage', 1), raise_('background', 'A dot from your background', 1), raise_('dots', 'Two more dots', 2)]},
                  {'id': 'ability', 'label': 'Special ability', 'main': {'from': 'abilities2', 'label': 'Special ability'}}, {'id': 'vice', 'label': 'Vice', 'help': 'How your scoundrel lets off steam between jobs.', 'main': {'from': 'vices', 'label': 'Vice'}},
                  {'id': 'more', 'label': 'Advances', 'help': 'What you earn later in play.', 'choices': [raise_('later', 'Action dots earned in play', 20, '4', optional=True), {'id': 'more', 'label': 'More special abilities', 'count': 10, 'from': 'abilities2', 'optional': True}]}, {'id': 'gear', 'label': 'Items', 'kind': 'gear'}, {'id': 'details', 'label': 'Details', 'kind': 'details'}],
        'fields': [{'id': 'alias', 'label': 'Alias'}, {'id': 'heritage', 'label': 'Heritage'}, {'id': 'background', 'label': 'Background'}, {'id': 'friend', 'label': 'Close friend'}, {'id': 'rival', 'label': 'Rival'}, {'id': 'harm3', 'label': 'Severe harm (3)', 'play': 1}, {'id': 'harm2', 'label': 'Moderate harm (2)', 'play': 1}, {'id': 'harm1', 'label': 'Lesser harm (1)', 'play': 1}, {'id': 'looks', 'label': 'Look', 'rows': 2}, {'id': 'story', 'label': 'Backstory', 'rows': 5}],
        'conditions': [[a, b] for a, b in trauma], 'coins': [['coin', 'Coin'], ['stash', 'Stash']],
        'lists': {'archetypes': [{'id': slug(n), 'name': n, 'tag': f'{a} 2, {b} 1', 'text': d, 'prof': {f'skill.{slug(a)}': 2, f'skill.{slug(b)}': 1}} for n, a, b, d in arch], 'abilities2': abil, 'vices': [{'id': slug(a), 'name': a, 'text': b} for a, b in vices]},
        'credits': 'This work is based on Blades in the Dark (found at http://www.bladesinthedark.com/), product of One Seven Design, developed and authored by John Harper, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/). The starting points are our own.'})
    print(len(skills), 'actions', [a['name'] for a in abil])

fate(); cairn(); fitd()
