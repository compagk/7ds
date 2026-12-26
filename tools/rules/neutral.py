"""Takes the publisher's trademarks and the names of its setting out of characters/rules/pf2e and sf2e. The ORC License
keeps those reserved, so they may only stand in the credits. pf2e.py runs this after building; alone it cleans the
files that are there:  python3 tools/rules/neutral.py
Ids stay as they are, because saved characters point to them."""
import glob, json, os, re
RULES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'characters', 'rules')
BOTH = [
    (r' Domains marked with an asterisk \(\*\) are found in Pathfinder Lost Omens Divine Mysteries\.', ''),
    (r'in Chapter 6 of the Pathfinder Player Core', 'in the equipment list'), (r'from Pathfinder Player Core', 'from the equipment list'),
    (r'outside the Pathfinder baseline', 'outside the usual baseline'), (r'- \*\*Cayden Cailean\*\* *\n+', ''),
    (r'\bthe First World\b', 'the fey realm'), (r'\bFirst World\b', 'Fey Realm'),
]
SPACE = [
    (r'\bthe Starfinder Society\b', 'an explorers’ society'), (r'\bStarfinder field agent\b', 'field agent'), (r'\bStarfinder Field Agent\b', 'Field Agent'), (r'\bStarfinder Provisions\b', 'Field Provisions'),
    (r'\bGolarion Survivor\b', 'Lost World Survivor'), (r'\bAkitonian Kasatha\b', 'Desert Kasatha'), (r'\bAkitonian Ysoki\b', 'Desert Ysoki'), (r'\bAkitonian revelers\b', 'Revelers'), (r'^Akitonian$', 'Desert Trade Tongue'), (r'^Castrovelian$', 'Lashunta'),
    (r'\bAbadarcorp Travel Suit\b', 'Corporate Travel Suit'), (r'\ban Abadarcorp travel suit\b', 'a corporate travel suit'), (r'\bVeskarium Imperial Plate\b', 'Imperial Plate'),
    (r'\bTriune\'s Chosen\b', 'Chosen of the Machine'), (r'\bDamoritosh\'s\b', 'Conqueror\'s'), (r'\bThe Gap shaped\b', 'A hole in history shaped'), (r'\bGap Influenced\b', 'Lost-Time Influenced'),
    (r'\bthe Drift\b', 'Hyperspace'), (r'\bDrift\b', 'Hyperspace'), (r'\bSwarm\b', 'Hive'),
]
# What may not be left anywhere (tests/characters.test.mjs looks for the same).
LEFT = re.compile(r'pathfinder|starfinder|paizo|golarion|lost omens|\bcayden|abadar|akiton|castrovel|veskarium|triune|damoritosh|\bDrift\b', re.I)

def clean(o, rules):
    if isinstance(o, dict): return {k: v if k == 'id' else clean(v, rules) for k, v in o.items()}
    if isinstance(o, list): return [clean(v, rules) for v in o]
    if isinstance(o, str):
        for a, b in rules: o = re.sub(a, b, o)
    return o

def left(o, where=''):
    if isinstance(o, dict): return [x for k, v in o.items() if k != 'id' for x in left(v, o.get('id', where))]
    if isinstance(o, list): return [x for v in o for x in left(v, where)]
    return [(where, m[0]) for m in LEFT.finditer(o) if '_' not in o] if isinstance(o, str) else []

def run(g):
    for f in sorted(glob.glob(os.path.join(RULES, g, '*.json'))):
        old = open(f, encoding='utf-8').read(); d = clean(json.loads(old), BOTH + (SPACE if g == 'sf2e' else []))
        new = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
        if new != old.rstrip('\n'): open(f, 'w', encoding='utf-8').write(new + ('\n' if old.endswith('\n') else ''))
        for x in left(d): print('left in', g, os.path.basename(f), x)

if __name__ == '__main__':
    for g in ('pf2e', 'sf2e'): run(g)
