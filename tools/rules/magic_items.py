#!/usr/bin/env python3
"""Builds characters/rules/dnd5e-2014/magic.json and dnd5e-2024/magic.json: the magic items of the System
Reference Documents 5.1 and 5.2.1, for the DM's Award rewards window.
    python3 -I tools/rules/magic_items.py <5e-srd-5.1 package> <5e-srd-5.2 package>
The two folders are the unpacked npm packages @opencharacter/5e-srd-5.1 and @opencharacter/5e-srd-5.2 (0.4.1),
which hold only the text Wizards of the Coast released under CC-BY-4.0.
An entry: name ("{base} +1" when it goes on a weapon, armor or shield named in "of"), kind, rarity, attune, text,
and only the numbers that always count while it is worn: ac, save, bonus (to hit and damage)."""
import json, os, re, sys
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'characters', 'rules')
KIND = {'wondrous-item': 'Wondrous item', 'potion': 'Potion', 'ring': 'Ring', 'wand': 'Wand', 'scroll': 'Scroll', 'rod': 'Rod'}
RARE = {'common': 'Common', 'uncommon': 'Uncommon', 'rare': 'Rare', 'very-rare': 'Very rare', 'legendary': 'Legendary', 'artifact': 'Legendary'}

def plain(t):
    """No marks, because the sheet shows this text as it is. Tables become one line for each row."""
    out = []
    for block in re.split(r'\n{2,}', t.strip()):
        rows = block.split('\n')
        if rows[0].startswith('|'):
            rows = [[c.strip() for c in r.strip().strip('|').split('|')] for r in rows if not re.fullmatch(r'\|[\s:|-]+\|', r.strip())]
            block = '\n'.join(': '.join(c for c in r if c) for r in rows)
        out.append(block)
    t = '\n\n'.join(out)
    t = re.sub(r'\*\*(.+?)\*\*', r'\1', t, flags=re.S); t = re.sub(r'\*([^*\n]+)\*', r'\1', t)
    return re.sub(r'^#+ ', '', t, flags=re.M).strip()

def bases(rule, content):
    """The things a magic item of this sort can be: the few comparisons the packages use, worked out."""
    kind, where = rule['type'], rule.get('where', '')
    def fits(c):
        f = c.get('fields', {}); tests = []
        for part in re.split(r'\s*\|\|\s*', where) if where else ['']:
            good = True
            for x in filter(None, re.split(r'\s*&&\s*', part)):
                x = x.strip()
                if m := re.fullmatch(r"'([\w-]+)' in item\.tags", x): good &= m[1] in c.get('tags', [])
                elif m := re.fullmatch(r"item\.id (==|!=) @([\w.-]+)", x): good &= (c['id'] == m[2]) == (m[1] == '==')
                elif m := re.fullmatch(r"item\.id in \[(.*)\]", x): good &= c['id'] in [i.strip().lstrip('@') for i in m[1].split(',')]
                elif m := re.fullmatch(r"item\.(\w+) (==|!=) '([\w-]+)'", x): good &= (f.get(m[1]) == m[3]) == (m[2] == '==')
                elif m := re.fullmatch(r"item\.(\w+) in \[(.*)\]", x): good &= f.get(m[1]) in [i.strip(" '") for i in m[2].split(',')]
                else: sys.exit('A rule this script does not know: ' + x)
            tests.append(good)
        return any(tests)
    return [c for c in content if c['type'] == kind and fits(c)]

for v, folder in (('2014', sys.argv[1]), ('2024', sys.argv[2])):
    content = json.load(open(f'{folder}/dist/release.json', encoding='utf-8'))['content']; words = json.load(open(f'{folder}/dist/i18n/en.json', encoding='utf-8'))
    words = words.get('strings', words); say = lambda c, k: words.get(f"{c['id']}.{k}", '')
    out = []
    for c in content:
        if not c['id'].startswith('magic-items.') or c['type'] == 'storedSpell': continue
        f = c.get('fields', {}); name = say(c, 'name'); text = plain(say(c, 'description'))
        o = {'id': c['id'].split('.', 1)[1].replace('-', '_'), 'name': name, 'rarity': RARE.get(f.get('rarity'), ''), 'attune': bool(f.get('requiresAttunement')), 'text': text}
        if c['type'] == 'template':
            on = bases(c['appliesTo'], content); t = c['appliesTo']['type']; w = c['appliesTo'].get('where', '')
            if '(Oil of Sharpness)' in name: o.update(name='Oil of Sharpness', kind='Potion', rarity='Very rare')
            else:
                o['kind'] = {'mount': 'Wondrous item', 'gear': 'Ammunition', 'weapon': 'Staff' if 'quarterstaff' in w else 'Weapon', 'armor': 'Shield' if "== 'shield'" in w else 'Armor'}[t]
                names = [say(b, 'name') for b in on]
                if '{base}' in name:
                    if len(names) == 1: o['name'] = name.replace('{base}', names[0])
                    else: o['of'] = names
                if t in ('weapon', 'armor') and len(names) == 1: o['as'] = names[0]
        else: o['kind'] = KIND[f['category']]
        if f.get('cost'): o['cost'] = f"{f['cost']} gp"
        if f.get('weight'): o['weight'] = f['weight']
        if f.get('attackBonus') and f.get('attackBonus') == f.get('damageBonus'): o['bonus'] = f['attackBonus']
        if f.get('acBonus'): o['ac'] = f['acBonus']
        if c.get('effectsWhen') in (None, 'self.attuned', 'self.equipped'):
            for e in c.get('effects', []):
                if e.get('when') not in (None, 'self.equipped') or e['op'] != 'add' or not isinstance(e['value'], int): continue
                if e['target'] == 'combat.ac': o['ac'] = o.get('ac', 0) + e['value']
                elif e['target'] == {'rolls': ['save']}: o['save'] = e['value']
                elif isinstance(e['target'], dict) and e['target'].get('fields', {}) == {'where': "'save' in item.tags"}: o['save'] = e['value']
        if o['kind'] in ('Potion', 'Ammunition') or c['id'].endswith('rod-of-alertness'): # used up, or only for a while
            for k in ('ac', 'save', 'bonus'): o.pop(k, None)
        if not name or not text or '{' in o['name'].replace('{base}', ''): sys.exit('Incomplete: ' + c['id'])
        out.append({k: x for k, x in o.items() if x not in (None, '', [], False)})
    out.sort(key=lambda o: o['name'].replace('{base} ', '').lower())
    p = os.path.join(OUT, f'dnd5e-{v}', 'magic.json'); json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); print(v, len(out), os.path.getsize(p) // 1024, 'KB')
