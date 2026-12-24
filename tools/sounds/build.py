#!/usr/bin/env python3
"""Builds the soundboard's files (campaigns/sounds/*.mp3) and its catalogue (campaigns/js/soundlist.js).

    python3 tools/sounds/build.py RAW_FOLDER [id ...]     (needs ffmpeg and numpy)

RAW_FOLDER holds the originals as <repository>/<path>, fetched from the CC0 mirror repositories
github.com/zuujis-cc0/<repository> (which copy opengameart.org) and, under "blanket/", from
github.com/rafaelmardojai/blanket data/resources/sounds. Only use material whose own page says CC0 or
public domain: the game may be sold. Every source is listed in campaigns/sounds/CREDITS.md.

Loops: a file marked "loop" holds one period of the sound with 0.2 s of itself added at both ends, and
the player loops from 0.1 s to 0.1 s + the period. MP3 adds a little silence at the start that differs
between browsers; because the sound is periodic there, the loop has no gap or click whatever that is.
"""
import glob, json, os, subprocess, sys
import numpy as np

SR = 44100
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'campaigns', 'sounds')
RAW = sys.argv[1] if len(sys.argv) > 1 else '.'
ONLY = set(sys.argv[2:])
PAD = 0.2
rng = np.random.default_rng(7)

# ------------------------------------------------------------------ reading, writing, measuring
def load(path, start=0, dur=None, speed=1):
    hits = glob.glob(os.path.join(RAW, path)) or glob.glob(os.path.join(RAW, glob.escape(path)))
    if len(hits) != 1: raise SystemExit(f'{len(hits)} files for {path}')
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(start)] + (['-t', str(dur)] if dur else []) + ['-i', hits[0]]
    if speed != 1: cmd += ['-af', f'aresample={SR},asetrate={int(SR * speed)},aresample={SR}']
    raw = subprocess.run(cmd + ['-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4').reshape(-1, 2).astype(np.float64)

def loudness(x):
    """Integrated loudness (LUFS)."""
    r = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'ebur128', '-f', 'null', '-'],
                       input=x.astype('<f4').tobytes(), capture_output=True).stderr.decode()
    return float(r.rsplit('I:', 1)[1].split('LUFS')[0])

def limit(x, top=0.9):
    """Soft limiter: gain follows the peaks of 5 ms blocks, smoothed so that it doesn't distort."""
    n = 220; m = int(np.ceil(len(x) / n)); pk = np.array([np.abs(x[i * n:(i + 1) * n]).max(initial=0) for i in range(m)])
    g = np.minimum(1, top / np.maximum(pk, 1e-9))
    g = np.array([g[max(0, i - 4):i + 5].min() for i in range(m)])
    g = np.convolve(np.pad(g, 4, mode='edge'), np.ones(9) / 9, 'valid')
    return np.clip(x * np.interp(np.arange(len(x)), np.arange(m) * n + n / 2, g)[:, None], -top, top)

def level(x, lufs): return limit(x * 10 ** ((lufs - loudness(x)) / 20))
def peak(x, p=0.89): return x * p / max(1e-9, np.abs(x).max())

def write(name, x, loop=False, q=5, mono=False):
    if loop: n = int(PAD * SR); x = np.concatenate([x[-n:], x, x[:n]])
    f = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1'] + (['-ac', '1'] if mono else []) +
                   ['-c:a', 'libmp3lame', '-q:a', str(q), f], input=x.astype('<f4').tobytes(), check=True)

# ------------------------------------------------------------------ small tools
def fade(x, a=0.005, b=0.05):
    x = x.copy(); n = int(a * SR); m = int(b * SR)
    if n: x[:n] *= np.linspace(0, 1, n)[:, None]
    if m: x[-m:] *= np.linspace(1, 0, m)[:, None] ** 1.5
    return x
def trim(x, db=-48):
    """Cuts silence off both ends."""
    e = np.abs(x).max(1); on = np.nonzero(e > e.max() * 10 ** (db / 20))[0]
    return x[max(0, on[0] - 200):on[-1] + 400]
def loopify(x, cross=2.0):
    """Joins the end to the start with an even-power crossfade."""
    n = int(cross * SR); t = np.linspace(0, np.pi / 2, n)[:, None]; y = x[:-n].copy()
    y[:n] = x[:n] * np.sin(t) + x[-n:] * np.cos(t); return y
def put(bed, x, at, gain=1, pan=0):
    """Adds a sound to a loop at a time (seconds); what runs past the end carries on from the start."""
    i = (int(at * SR) + np.arange(len(x))) % len(bed)
    np.add.at(bed, i, x * gain * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414)
def band(x, lo=None, hi=None, slope=2):
    """Filter (circular, so a loop stays a loop)."""
    F = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones(len(f))
    if hi: g /= np.sqrt(1 + (f / hi) ** (2 * slope))
    if lo: g *= (f / lo) ** slope / np.sqrt(1 + (f / lo) ** (2 * slope))
    return np.fft.irfft(F * g[:, None], len(x), axis=0)
def noise(sec, tilt=1.0):
    """Looping stereo noise; tilt 0 = white, 1 = pink, 2 = brown."""
    n = int(sec * SR); f = np.fft.rfftfreq(n, 1 / SR); f[0] = f[1]
    F = (rng.normal(size=(len(f), 2)) + 1j * rng.normal(size=(len(f), 2))) / f[:, None] ** (tilt / 2); F[0] = 0
    x = np.fft.irfft(F, n, axis=0); return x / x.std()
def swell(sec, parts, lo=0.2):
    """A slow looping up-and-down curve between lo and 1."""
    t = np.arange(int(sec * SR)) / (sec * SR); y = sum(a * np.sin(2 * np.pi * (k * t + p)) for k, a, p in parts)
    y = (y - y.min()) / (y.max() - y.min()); return (lo + (1 - lo) * y)[:, None]
def room(x, sec=1.8, wet=0.35, dark=3500, wrap=False):
    """Echo of a large space."""
    n = int(sec * SR); t = np.arange(n) / SR; ir = rng.normal(size=(n, 2)) * np.exp(-6.9 * t / sec)[:, None]; ir = band(ir, 120, dark); ir /= np.sqrt((ir ** 2).sum(0))
    m = len(x) if wrap else len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m, axis=0) * np.fft.rfft(ir if m >= n else ir[:m], m, axis=0), m, axis=0) * wet
    y[:len(x)] += x; return y
def bell(f0, sec, parts=((0.5, .5, 1), (1, 1, 1), (1.19, .7, .8), (1.5, .4, .6), (2, .8, .6), (2.74, .5, .4), (3.76, .35, .3), (5.4, .25, .16))):
    t = np.arange(int(sec * SR)) / SR; y = np.zeros((len(t), 2))
    for r, a, d in parts:
        for ch, det in ((0, 1), (1, 1.0009)): y[:, ch] += a * np.sin(2 * np.pi * f0 * r * det * t) * np.exp(-t / (sec * .28 * d))
    y += (band(noise(sec, 0), 1500, 7000) * .4) * np.exp(-t / .012)[:, None]
    return fade(peak(y), .001, .3)

OGA = 'https://opengameart.org/content/'
def oga(slug, who): return (who, OGA + slug)
MADE = ('Made for 7 Deadly Seas', '')
L = 'opengameart-music-13/chasing-the-leviathan-adventure-world-music-album/'
JO = oga('chasing-the-leviathan-adventure-world-music-album', 'jomusic')

# ------------------------------------------------------------------ music: id, name, mood, original, credit, loop
MUSIC = [
    ('dawning-sea', '⭐ The Dawning Sea (theme song)', 'epic', 'theme/dawning-sea.wav', MADE, 0),       # made by theme/compose.py
    ('determined-pursuit', 'Determined pursuit', 'epic', 'opengameart-music-73/determined-pursuit-epic-orchestra-loop/*.wav', oga('determined-pursuit-epic-orchestra-loop', 'Emma_MA'), 1),
    ('great-battle', 'The great battle', 'epic', 'opengameart-music-78/qazijamjam-orchestral-battle-theme/*.wav', oga('qazijamjam-orchestral-battle-theme', 'Emma_MA'), 0),
    ('ancient-legend', 'The ancient legend', 'epic', 'opengameart-music-42/the-ancient-legend/the_ancient_legend_2.mp3', oga('the-ancient-legend', 'vitalezzz'), 0),
    ('hero-anthem', "Heroes' anthem", 'epic', 'opengameart-music-74/jrpg-trailer-theme/*.ogg', oga('jrpg-trailer-theme', 'Juhani Junkala (SubspaceAudio)'), 1),
    ('boss-battle', 'Boss battle (rock and orchestra)', 'epic', 'opengameart-music-77/boss-battle-theme/*Theme_1.mp3', oga('boss-battle-theme', 'Cleyton Kauffman'), 0),
    ('honor', 'Honor and drums', 'epic', 'opengameart-music-68/epic-main-menu-theme-loop/*.wav', oga('epic-main-menu-theme-loop', 'Cleyton Kauffman'), 1),
    ('battlegrounds', 'Battlegrounds', 'epic', 'opengameart-music-58/fantasy-battlegrounds/battleground_remastered_0.mp3', oga('fantasy-battlegrounds', 'Doge'), 0),
    ('final-stand', 'Final stand', 'epic', 'opengameart-music-34/final-stand/final_stand_0.mp3', oga('final-stand', 'iamoneabe'), 1),
    ('against-all-odds', 'Against all odds', 'epic', 'opengameart-music-68/epic-transformation-124/*.ogg', oga('epic-transformation-124', 'Dizzy Crow'), 0),
    ('war-march', 'War march', 'epic', 'opengameart-music-33/epic-march-loop/*.wav', oga('epic-march-loop', 'Eldritch Grim'), 1),
    ('army-advances', 'The army advances', 'epic', 'opengameart-music-19/march-of-manganda/*.wav', oga('march-of-manganda', 'Eldritch Grim'), 1),
    ('raiders-march', "Raiders' march", 'epic', 'opengameart-music-7/raiders-march/raiders_march_-_loop.ogg', oga('raiders-march', 'Bobjt'), 1),
    ('death-to-the-king', 'Death to the king', 'epic', 'opengameart-music-33/death-to-the-king/*.wav', oga('death-to-the-king', 'Eldritch Grim'), 1),
    ('longships', 'Longships at the shore', 'epic', 'opengameart-music-25/viking-tales/vikings_at_shore.wav', oga('viking-tales', 'Eldritch Grim'), 1),
    ('sailors-chant', "A sailor's chant", 'sea', 'opengameart-music-45/a-sailors-chant/oga_jam_menu_music_loopable_0.ogg', oga('a-sailors-chant', 'Thimras'), 1),
    ('sea-salt', 'Merchants and sea salt', 'sea', 'opengameart-music-20/merchants-and-sea-salt/merchants_and_sea_salt.wav', oga('merchants-and-sea-salt', 'NBJDLukasAbsolute'), 0),
    ('lake-aria', 'Lake aria', 'sea', L + '01-*.ogg', JO, 0),
    ('leviathan-city', 'City of the Leviathan', 'sea', L + '08-*.ogg', JO, 0),
    ('old-tower-inn', 'The Old Tower Inn', 'town', 'opengameart-music-69/medieval-the-old-tower-inn/The_Old_Tower_Inn.mp3', oga('medieval-the-old-tower-inn', 'RandomMind'), 0),
    ('kings-feast', "King's feast", 'town', 'opengameart-music-69/medieval-kings-feast/Kings_Feast_0.mp3', oga('medieval-kings-feast', 'RandomMind'), 0),
    ('bards-tale', "The bard's tale", 'town', 'opengameart-music-69/medieval-the-bards-tale/The_Bards_Tale.mp3', oga('medieval-the-bards-tale', 'RandomMind'), 0),
    ('quiet-tavern', 'Quiet tavern', 'town', 'opengameart-music-81/tavern-0/Tavern_0.ogg', oga('tavern-0', 'yd'), 0),
    ('peaceful-town', 'Peaceful town', 'town', 'opengameart-music-80/town-theme-rpg/TownTheme.mp3', oga('town-theme-rpg', 'cynicmusic'), 0),
    ('harp-arrival', 'A new town (harp)', 'town', 'opengameart-music-72/a-new-town-rpg-theme/025_A_New_Town.mp3', oga('a-new-town-rpg-theme', 'cynicmusic'), 0),
    ('sun-cave-village', 'Sun cave village', 'town', L + '03-*.ogg', JO, 0),
    ('exploration', 'Setting out', 'explore', 'opengameart-music-59/medieval-exploration/Exploration_0.mp3', oga('medieval-exploration', 'RandomMind'), 0),
    ('rachels-weave', "Rachel's weave", 'explore', L + '02-*.ogg', JO, 0),
    ('skypole-gorge', 'Skypole gorge', 'explore', L + '04-*.ogg', JO, 0),
    ('forest-shrine', 'Forgotten shrine in the forest', 'explore', L + '07-*.ogg', JO, 0),
    ('ship-approaching', 'Enemy ship approaching', 'battle', 'opengameart-music-80/enemy-ship-approaching/esa_0.ogg', oga('enemy-ship-approaching', 'yd'), 1),
    ('battle-theme', 'Battle theme (orchestra)', 'battle', 'opengameart-music-80/battle-theme-0/Battle.mp3', oga('battle-theme-0', 'Wolfgang_'), 0),
    ('pirate-battle', 'Pirate battle', 'battle', 'opengameart-music-22/pirate-indenture/pirate_indenture.wav', oga('pirate-indenture', 'Eldritch Grim'), 0),
    ('massive-battle', 'Massive battle', 'battle', 'opengameart-music-19/massive-battle/massive_hunt.wav', oga('massive-battle', 'Eldritch Grim'), 0),
    ('call-to-battle', 'Call to battle', 'battle', 'opengameart-music-13/call-to-battle/*.wav', oga('call-to-battle', 'Eldritch Grim'), 0),
    ('storm-chasers', 'Storm chasers (boss)', 'battle', 'opengameart-music-24/storm-chasers/the_storm_chasers.wav', oga('storm-chasers', 'Eldritch Grim'), 0),
    ('pirates-incoming', 'Pirates incoming (drums)', 'battle', 'opengameart-music-22/pirates-incoming/pirates_incoming_loop.wav', oga('pirates-incoming', 'Eldritch Grim'), 1),
    ('war-drums', 'War drums', 'battle', 'opengameart-sound-effect-3/horde-war-drums-loop/*.wav', oga('horde-war-drums-loop', 'William Hector'), 1),
    ('moon-cave', 'Moon cave', 'dark', L + '05-*.ogg', JO, 0),
    ('dark-shrine', 'Dark shrine', 'dark', 'opengameart-music-80/dark-shrine-loop/*.ogg', oga('dark-shrine-loop', 'qubodup and yd'), 0),
    ('unsolved', 'Something is wrong here', 'dark', 'opengameart-music-72/unsolved-investigation/*.ogg', oga('unsolved-investigation', 'isaiah658'), 1),
    ('forest-cathedral', 'Bells in the dark', 'dark', 'opengameart-music-30/cathedral-in-the-forest-ambient-loop/forest_2_0.ogg', oga('cathedral-in-the-forest-ambient-loop', 'congusbongus'), 1),
    ('victory', 'Victory', 'endings', 'opengameart-music-51/medieval-victory-theme/victory_0.mp3', oga('medieval-victory-theme', 'RandomMind'), 0),
    ('defeat', 'Defeat', 'endings', 'opengameart-music-59/medieval-defeat-theme/defeat_0.mp3', oga('medieval-defeat-theme', 'RandomMind'), 0),
    ('lament', "Lament for a warrior's soul", 'endings', 'opengameart-music-69/fantasy-lament-for-a-warriors-soul/*REUPLOAD.mp3', oga('fantasy-lament-for-a-warriors-soul', 'RandomMind'), 0),
    ('fallen-hero', 'A hero has fallen', 'endings', 'opengameart-music-17/gladiators-lament-epic-tragic-music/*.mp3', oga('gladiators-lament-epic-tragic-music', 'Sorth'), 0),
]
ONCE = {'dawning-sea'}      # played once when chosen, and never as 'the next piece'
MOODS = [('epic', 'Epic'), ('sea', 'At sea'), ('town', 'Taverns & towns'), ('explore', 'Exploring'), ('battle', 'Battle'), ('dark', 'Dark & mysterious'), ('endings', 'Endings')]

# ------------------------------------------------------------------ parts used by the scenes and effects below
BLANKET = 'blanket/'
NAVY = 'opengameart-sound-effect-9/battle-at-sea/'
SWORD = 'opengameart-sound-effect-9/20-sword-sound-effects-attacks-and-clashes/'
BANG = 'opengameart-sound-effect-9/25-cc0-bang-firework-sfx/25-CC0-bang-sfx/'
SFX = 'opengameart-sound-effect-10/100-cc0-sfx/100-CC0-SFX_0/'
RPG = 'opengameart-sound-effect-10/80-cc0-rpg-sfx/80-CC0-RPG-SFX_0/'
WET = 'opengameart-sound-effect-10/40-cc0-water-splash-slime-sfx/water-splash-slime-sfx/'
BFH = 'opengameart-sound-effect-10/75-cc0-breaking-falling-hit-sfx/sfx_breaking_and_falling/'
EERIE = 'opengameart-sound-effect-12/4-atmospheric-ghostly-loops/independent_nu_ljudbank-atmosphere_moody/atmosmoody/'
C_NAVY = oga('battle-at-sea', 'Thimras'); C_SWORD = oga('20-sword-sound-effects-attacks-and-clashes', 'StarNinjas'); C_BANG = oga('25-cc0-bang-firework-sfx', 'rubberduck')
C_SFX = oga('100-cc0-sfx', 'rubberduck'); C_RPG = oga('80-cc0-rpg-sfx', 'rubberduck'); C_WET = oga('40-cc0-water-splash-slime-sfx', 'rubberduck'); C_BFH = oga('75-cc0-breaking-falling-hit-sfx', 'rubberduck')
C_BOAT = ('Falcet', 'https://freesound.org/people/Falcet/sounds/439365/'); C_WIND = ('felix.blume', 'https://freesound.org/people/felix.blume/sounds/217506/')
C_SEA = oga('enemy-ship-approaching', 'yd (ocean waves)'); C_THUNDER = oga('rain-long-thunder', 'WuxiaScrub'); C_RAIN = oga('amb-rain-loop-2', 'Kresiek The Furry')
SEA = 'opengameart-music-80/enemy-ship-approaching/oceanwaves/oceanwaves.ogg'
clash = lambda i: trim(load(f'{SWORD}sword_clash_*/sword_clash.{i}.ogg'))
def gale(sec, seed_parts=((2, 1, .1), (5, .7, .4), (9, .5, .7), (17, .25, .2))):
    a = swell(sec, seed_parts, .25); w = noise(sec, 1.2)
    return peak(band(w, 90, 500) * a + band(noise(sec, .6), 500, 1500) * a ** 2.5 * .55 + band(noise(sec, 0), 900, 1300, 4) * swell(sec, ((3, 1, .6), (7, .8, .1), (13, .5, .5)), 0) ** 3 * .25, .7)

def a_sea(): return loopify(load(SEA, 4, 74), 4)
def hits(sec, at, one, seed=3):
    """Many feet or fists landing not quite together."""
    x = np.zeros((int(sec * SR), 2)); g = np.random.default_rng(seed)
    for t in at:
        for _ in range(9): put(x, one, max(0, t + g.normal(0, .018)), g.uniform(.25, .5), g.uniform(-.9, .9))
    return x
def stomp():
    t = np.arange(int(.35 * SR)) / SR; w = band(noise(.35, 1), 60, 700)[:len(t)] * np.exp(-t / .045)[:, None]; b = np.sin(2 * np.pi * (52 * t + 1.2 * (1 - np.exp(-t / .02)))) * np.exp(-t / .07); return fade(peak(w + b[:, None] * .8), .001, .1)
def a_march(): # an army on the move: 20 bars of two steps, armor, and a drum
    sec = 40; bed = peak(room(hits(sec, [i * .5 for i in range(80)], stomp()), 1.2, .3, 2000, True), .6)
    for i in range(80): put(bed, trim(load(f'{RPG}chain_0{1 + i % 3}.ogg')), i * .5 + .06 + (i * 7 % 5) / 60, .05, .8 * np.sin(i * 2.3))
    d = drum()
    for i in range(20):
        for j, g in ((0, .5), (1, .28), (1.5, .28)): put(bed, d, i * 2 + j, g, -.2)
    return bed + band(noise(sec, 1.4), 60, 400) * swell(sec, ((2, 1, 0), (5, .5, .3)), .5) * .02
def a_inferno(): # a great fire: the hearth, slowed down and deepened, over a roar
    a = loopify(load(BLANKET + 'fireplace.ogg', speed=.55), 2); sec = min(45, len(a) / SR); a = loopify(a[:int(sec * SR)], 2); sec = len(a) / SR
    n = band(noise(sec, 1.5), 40, 900); n = np.resize(n, a.shape); return peak(band(a, None, 5000), .4) + n * np.resize(swell(sec, ((5, 1, 0), (13, .6, .3), (31, .4, .6)), .45), (len(a), 1)) * .22
def a_doom(): # something is coming: low strings that lean on each other, and a slow pulse
    sec = 48; t = np.arange(sec * SR) / SR; y = np.zeros((len(t), 2))
    for k, (f, g) in enumerate(((36.75, 1), (55, .7), (73.5, .7), (77.875, .35), (110, .25), (116.5, .16))):
        for ch in (0, 1):
            for det in (-3, 2): # (whole turns over the loop, so it joins up)
                p = 2 * np.pi * (round(f * sec) + det + ch) / sec * t; y[:, ch] += g * sum(np.sin(h * p + k + h) / h ** 1.05 for h in range(1, 17)) * swell(sec, ((2 + k % 3, 1, k * .17), (5, .4, k * .4)), .15)[:, 0]
    y = band(y / np.abs(y).max(), 30, 1600) + band(noise(sec, 1.5), 40, 300) * .03; d = drum()
    for i in range(12): put(y, d, i * 4, .35); put(y, d, i * 4 + .55, .2)
    return room(y, 3, .3, 2000, True)
def a_shore():
    bed = np.zeros((52 * SR, 2)); f = sorted(glob.glob(os.path.join(RAW, 'opengameart-sound-effect-11/beach-ocean-waves/*.flac'))); at = 0
    for i in range(20): put(bed, fade(peak(load(os.path.relpath(f[(i * 3) % 4], RAW), speed=.8 + .1 * (i % 3)), .5), .5, 1.2), i * 2.6, .7 + .3 * ((i * 7) % 5) / 4, .5 * np.sin(i * 2.1))
    return bed + peak(loopify(load(SEA, 30, 54), 2)[:len(bed)], .25)
def a_ropes(): return loopify(load(BLANKET + 'boat.ogg'), 1.5)
def a_harbor():
    bed = peak(loopify(load(SEA, 60, 64), 4), .32); n = len(bed); f = sorted(glob.glob(os.path.join(RAW, 'opengameart-sound-effect-12/water-waves/*.flac')))
    for i in range(12): put(bed, fade(peak(band(load(os.path.relpath(f[i % 4], RAW)), None, 2500), .4), .2, .8), i * 5 + (i * 37 % 10) / 5, .6, .6 * np.sin(i * 1.7))
    r = peak(loopify(load(BLANKET + 'boat.ogg'), 1.5), .4); put(bed, r, 3, .8)
    for t in (11, 12.2, 41): put(bed, band(bell(620, 4), None, 2200), t, .06, .4)
    return bed
def a_rain(): return loopify(load('opengameart-sound-effect/amb-rain-loop-2/amb_rain2.ogg', 40, 48), 3)
def a_storm():
    sec = 70; bed = peak(band(loopify(load('opengameart-sound-effect/amb-rain-loop-2/amb_rain2.ogg', 90, sec + 3), 3), 150), .3) + gale(sec) * .35 + peak(loopify(load(SEA, 8, sec + 3), 3), .3)
    th = peak(fade(load('opengameart-sound-effect-9/rain-long-thunder/rain-thunder.ogg', 19.5, 16), .6, 5), .75)
    put(bed, th, 6, 1); put(bed, band(th, None, 500), 33, .8, -.5); put(bed, band(th, None, 900)[::1], 52, .7, .5)
    return bed
def a_wind(): return peak(loopify(load(BLANKET + 'wind.ogg'), 1.5), .5)
def a_gale(): return gale(47)
def a_tavern():
    x = loopify(load(BLANKET + 'coffee-shop.ogg'), 1.5); n = len(x); bed = np.tile(x, (3, 1)); bed = bed * .8 + np.roll(bed[:, ::-1], int(6.3 * SR), 0) * .5; bed = peak(bed, .5)
    for i in range(9): put(bed, trim(load(f'{SFX}dishes_0{1 + i % 4}.ogg')), i * 5.1 + (i * 13 % 7) / 3, .10, .8 * np.sin(i * 2.4))
    return bed
def a_fire(): return loopify(load(BLANKET + 'fireplace.ogg'), 1.5)
def a_night(): return loopify(load(BLANKET + 'summer-night.ogg'), 2)
def a_birds(): return loopify(load('opengameart-sound-effect-10/ambient-bird-sounds/birds-isaiah658_0.ogg'), 1.5)
def a_river(): return loopify(load('opengameart-sound-effect-8/park-ambiences/park_ambience_river.wav', 60, 48), 3)
def a_cave():
    sec = 41; bed = np.zeros((sec * SR, 2)); f0 = rng.uniform(700, 1700, 34)
    for i, f in enumerate(f0): # water drops: a short tone that rises as the bubble closes
        t = np.arange(int(.09 * SR)) / SR; d = np.sin(2 * np.pi * (f * t + f * 3.2 * t ** 2)) * np.exp(-t / .017); put(bed, fade(np.stack([d, d], 1), .001, .02), rng.uniform(0, sec), rng.uniform(.15, .8), rng.uniform(-.9, .9))
    return room(bed, 3.2, .9, 4200, True) + band(noise(sec, 2), 35, 170) * .012 * swell(sec, ((2, 1, 0), (3, .6, .3)), .4)
def a_haunted():
    a, b = (loopify(load(EERIE + f'atmoseerie0{i}.mp3.flac'), 2) for i in (3, 2)); n = 54 * SR; i = np.arange(n)
    x = np.tile(a, (3, 1))[:n]; y = np.tile(b, (3, 1))[:n]; return x[: 3 * len(a)] + y * swell(54, ((1, 1, 0), (4, .5, .2)), .1) * .8
def a_deep(): return loopify(load(EERIE + 'atmoseerie04.mp3.flac'), 2)
def a_underwater():
    sec = 37; bed = band(noise(sec, 2), 40, 260) * .16 * swell(sec, ((2, 1, .2), (5, .6, .5)), .45)
    for i in range(7): put(bed, band(fade(load(WET + ('loop_bubbles_1.ogg' if i % 2 else 'loop_bubbles_02.ogg'), speed=.6), .4, .8), None, 900), i * 5.3 + (i * 5 % 3), .8, .7 * np.sin(i * 2))
    return bed
def a_melee():
    sec = 43; bed = np.zeros((sec * SR, 2)); c = [clash(i) for i in range(1, 11)]; g = [trim(load(f'{BFH}bfh1_hit_{i:02d}.ogg')) for i in (2, 7, 12)]
    for i in range(62): far = rng.uniform(0, 1); put(bed, band(c[rng.integers(10)], None, 7000 - 5000 * far), rng.uniform(0, sec), .75 - .55 * far, rng.uniform(-.9, .9))
    for i in range(26): put(bed, g[rng.integers(3)], rng.uniform(0, sec), rng.uniform(.2, .5), rng.uniform(-.8, .8))
    shout = peak(loopify(load(BLANKET + 'coffee-shop.ogg', speed=.86), 1.5), .5); n = len(bed); s = np.tile(shout, (4, 1))[:n]; m = int(1.5 * SR); t = np.linspace(0, 1, m)[:, None]; s[:m] = s[:m] * t + np.tile(shout, (4, 1))[n:n + m] * (1 - t)
    return room(bed, .9, .4, 5000, True) + s * .35
def a_cannonade():
    sec = 57; bed = peak(loopify(load(SEA, 20, sec + 3), 3), .22); f = trim(load(NAVY + 'cannon_fire_1.ogg'))
    for i in range(17): far = rng.uniform(.2, 1); put(bed, room(band(f, None, 2600 - 2100 * far), 2.6, .5, 900), rng.uniform(0, sec), .75 - .5 * far, rng.uniform(-.9, .9))
    return bed

# id, icon, name, builder, credits, loudness
SCENES = [
    ('open-sea', '🌊', 'Open sea', a_sea, [C_SEA], -25), ('shore', '🏖', 'Waves on a beach', a_shore, [oga('beach-ocean-waves', 'jasinski'), C_SEA], -25),
    ('ropes', '⛵', 'Creaking ropes', a_ropes, [C_BOAT], -27), ('harbor', '⚓', 'Harbor', a_harbor, [C_SEA, oga('water-waves', 'transitking'), C_BOAT], -25),
    ('rain', '🌧', 'Rain', a_rain, [C_RAIN], -26), ('storm', '⛈', 'Storm at sea', a_storm, [C_RAIN, C_THUNDER, C_SEA], -22),
    ('wind', '🍃', 'Wind', a_wind, [C_WIND], -27), ('gale', '🌬', 'Howling gale', a_gale, [MADE], -25),
    ('tavern', '🍺', 'Tavern crowd', a_tavern, [('stephan', 'https://soundbible.com/1664-Restaurant-Ambiance.html'), C_SFX], -25),
    ('fire', '🔥', 'Fire crackling', a_fire, [('ezwa', 'https://soundbible.com/1543-Fireplace.html')], -28),
    ('night', '🌙', 'Night crickets', a_night, [('Lisa Redfern', 'https://soundbible.com/2083-Crickets-Chirping-At-Night.html')], -29),
    ('birds', '🐦', 'Birdsong', a_birds, [oga('ambient-bird-sounds', 'isaiah658')], -28), ('river', '💧', 'Running water', a_river, [oga('park-ambiences', 'Thimras')], -27),
    ('cave', '🕳', 'Dripping cave', a_cave, [MADE], -28), ('haunted', '👻', 'Haunted ruin', a_haunted, [oga('4-atmospheric-ghostly-loops', 'Independent.nu')], -25),
    ('deep', '🌀', 'Dread from the deep', a_deep, [oga('4-atmospheric-ghostly-loops', 'Independent.nu')], -23),
    ('underwater', '🫧', 'Underwater', a_underwater, [C_WET], -25), ('melee', '⚔️', 'Fighting all around', a_melee, [C_SWORD, C_BFH, ('stephan', 'https://soundbible.com/1664-Restaurant-Ambiance.html')], -23),
    ('cannonade', '💥', 'Distant cannon fire', a_cannonade, [C_NAVY, C_SEA], -23),
    ('march', '🥾', 'Army marching', a_march, [C_RPG], -21),
    ('inferno', '🌋', 'Raging fire', a_inferno, [('ezwa', 'https://soundbible.com/1543-Fireplace.html')], -22),
    ('doom', '⏳', 'Something is coming', a_doom, [MADE], -22),
]

# ------------------------------------------------------------------ effects
def clip(path, a=0, d=None, speed=1, b=.05): return lambda: fade(trim(load(path, a, d, speed)), .003, b)
def whistle(): # a boatswain's pipe: low, up to high with a trill, down
    t = np.arange(int(2.3 * SR)) / SR; f = np.interp(t, [0, .5, .62, 1.55, 1.7, 2.3], [2050, 2080, 2750, 2790, 2100, 2040]); f = f + np.where((t > .75) & (t < 1.5), 90 * np.sign(np.sin(2 * np.pi * 17 * t)), 0)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) + band(noise(2.3, 0), 1800, 3400)[:len(t), 0] * .12; y *= np.interp(t, [0, .04, .5, .56, .62, 2.1, 2.3], [0, 1, 1, .5, 1, .9, 0]); return room(np.stack([y, y], 1) * .5, 1, .2)
def twice(b, gap): x = np.zeros((int((gap + 5) * SR), 2)); put(x, b, 0); put(x, b, gap, .95); return x
def alarm(): x = np.zeros((int(6.5 * SR), 2)); b = bell(700, 2); [put(x, b, i * .27, .8 + .2 * (i % 2)) for i in range(15)]; return x
def horn():
    t = np.arange(int(4.2 * SR)) / SR; f = np.interp(t, [0, .25, 4.2], [92, 98, 97]) * (1 + .004 * np.sin(2 * np.pi * 5 * t)); p = 2 * np.pi * np.cumsum(f) / SR; b = np.interp(t, [0, .5, 3.4, 4.2], [0, 1, .85, 0])
    y = sum(np.sin(k * p) / k ** (2.1 - b) for k in range(1, 26)) * b; return room(np.stack([y, y], 1), 2.6, .6, 1800)
def heart():
    x = np.zeros((int(5.4 * SR), 2)); t = np.arange(int(.22 * SR)) / SR; d = np.sin(2 * np.pi * (46 * t + 5 * np.exp(-t / .02) * .12)) * np.exp(-t / .055); d = fade(np.stack([d, d], 1), .004, .05); [put(x, d, i * .9 + j, g) for i in range(6) for j, g in ((0, 1), (.28, .7))]; return x
def shimmer():
    x = np.zeros((int(4 * SR), 2)); s = [0, 2, 4, 7, 9]
    for i in range(26): f = 880 * 2 ** ((s[i % 5] + 12 * (i // 9)) / 12); t = np.arange(int(1.2 * SR)) / SR; y = np.sin(2 * np.pi * f * t) * np.exp(-t / .25); put(x, fade(np.stack([y, y], 1), .003, .1), i * .06, .3, np.sin(i * 1.9) * .8)
    return room(x, 2.5, .5, 8000)
def curse():
    t = np.arange(int(3 * SR)) / SR; f = 70 + 260 * np.exp(-t / .7); p = 2 * np.pi * np.cumsum(f) / SR; y = (np.sin(p) + .6 * np.sin(1.414 * p) + .4 * np.sin(2.11 * p)) * np.exp(-t / .9) * np.minimum(1, t / .05); w = band(noise(3, 1), 200, 1200)[:len(t)] * (np.exp(-((t - .35) / .3) ** 2))[:, None] * .3
    return room(fade(np.stack([y, y], 1) + w, .002, .4), 2.8, .6, 1500)
def ghost():
    t = np.arange(int(4 * SR)) / SR; w = noise(4, .5)[:len(t)]; y = band(w, 380, 460, 6) * 3 + band(w, 900, 1000, 6) * 1.6; e = (np.sin(np.pi * t / 4) ** 1.5 * (.7 + .3 * np.sin(2 * np.pi * 1.1 * t)))[:, None]; return room(y * e, 3, .8, 3000)
def surge(): x = loopify(load(SEA, 30, 9), .5); t = np.linspace(0, 1, len(x)); return band(x, 60, 3000) * (np.interp(t, [0, .35, .45, 1], [0, .8, 1, 0]) ** 1.6)[:, None]
def drum():
    t = np.arange(int(1.6 * SR)) / SR; y = np.sin(2 * np.pi * (58 * t + 3 * (1 - np.exp(-t / .03)))) * np.exp(-t / .35) + band(noise(1.6, 1), 100, 900)[:len(t), 0] * np.exp(-t / .03) * .5; return room(np.stack([y, y], 1), 2, .45, 900)
def coins(): x = np.zeros((int(1.9 * SR), 2)); [put(x, trim(load(f'{RPG}item_coins_0{1 + i % 4}.ogg')), i * .17, .8, .3 * np.sin(i)) for i in range(6)]; return fade(x, .001, .2)
def chain(): x = np.zeros((int(3.6 * SR), 2)); [put(x, trim(load(f'{RPG}chain_0{1 + i % 3}.ogg', speed=.7)), i * .3, .8, .2) for i in range(9)]; put(x, trim(load(WET + 'splash_04.ogg', speed=.6)), 2.5, .8); return x
def big(p, speed=1, sec=1.6): return lambda: room(clip(p, speed=speed)(), sec, .35, 2500)
def swords(): x = np.zeros((int(2.2 * SR), 2)); [put(x, clash(i), t, .9, p) for i, t, p in ((1, 0, -.2), (4, .42, .3), (7, .78, 0), (2, 1.3, .2))]; return x

# ---- the big moments of a film trailer. Most are made here from oscillators and noise, some with a CC0 recording inside.
def tone(sec): return np.arange(int(sec * SR)) / SR
def boom(sec=5, f=34, drop=60):
    t = tone(sec); s = np.tanh(2.2 * np.sin(2 * np.pi * (f * t + drop * .16 * (1 - np.exp(-t / .16)))) * np.exp(-t / (sec * .24)))
    w = band(noise(sec, .8), 40, 2600)[:len(t)] * (np.exp(-t / .09) + .12 * np.exp(-t / 1.1))[:, None] * .5; return room(fade(s[:, None] * .9 + w, .001, .8), 3.5, .5, 1600)
def braam(f=55, sec=4.6, bite=1.0):
    t = tone(sec); e = np.interp(t, [0, .05, .5, sec * .55, sec], [0, 1, .85, .6, 0]); y = np.zeros((len(t), 2))
    for r, g in ((1, 1), (1.5, .55), (2, .6), (.5, .8), (3, .22)):
        for k, det in enumerate((-.006, -.002, .003, .007)):
            p = 2 * np.pi * f * r * (1 + det) * t; o = sum(np.sin(h * p + k * h) / h * np.exp(-h * (.05 + .16 * (1 - e)) / bite) for h in range(1, 22)); y[:, k % 2] += g * o; y[:, 1 - k % 2] += g * o * .5
    y = np.tanh(1.8 * y / np.abs(y).max()) * e[:, None]; return room(peak(band(y, 28, 3200)), 3.2, .5, 2200)
def braam_boom(f): x = np.zeros((int(8 * SR), 2)); put(x, braam(f), 0, .8); put(x, boom(4.5), 0, .7); return x
def riser():
    sec = 6; t = tone(sec); u = t / sec; f = 70 * 2 ** (3.2 * u ** 1.6); p = 2 * np.pi * np.cumsum(f) / SR; y = sum(np.sin(p * r) * g for r, g in ((1, 1), (1.006, 1), (1.498, .5), (2.01, .4)))
    w = noise(sec, .4)[:len(t)]; n = 24; step = len(t) // n; b = np.zeros_like(w)
    for i in range(n): # noise whose pitch climbs, in overlapping slices
        c = 250 * 2 ** (4.6 * i / n); a, z = max(0, (i - 1) * step), min(len(t), (i + 2) * step); b[a:z] += band(w[a:z], c * .7, c * 1.4) * np.hanning(z - a)[:, None]
    x = (y[:, None] * .25 + b * .5) * (u ** 2.4 * (1 + .25 * np.sin(2 * np.pi * np.cumsum(4 + 14 * u) / SR)))[:, None]; x = peak(fade(x, .05, .02), .7); o = np.zeros((int(11 * SR), 2)); put(o, x, 0); put(o, boom(4.5), 6, 1); return o
def taiko(f=62, sec=1.8):
    t = tone(sec); y = np.sin(2 * np.pi * (f * t + 2.2 * (1 - np.exp(-t / .025)))) * np.exp(-t / .28) + .4 * np.sin(2 * np.pi * f * 1.59 * t) * np.exp(-t / .12); return fade(y[:, None] + band(noise(sec, .5), 200, 3500)[:len(t)] * np.exp(-t / .012)[:, None] * .35, .001, .2)
def taikos(at): # drummers in a hall
    def f():
        x = np.zeros((int((at[-1][0] + 3) * SR), 2)); g = np.random.default_rng(5); lo, hi = taiko(54), taiko(84, 1.2)
        for t, v, b in at:
            for _ in range(4): put(x, lo if b else hi, max(0, t + g.normal(0, .008)), v * .4, g.uniform(-.8, .8))
        return room(np.tanh(x), 2.4, .4, 2500)
    return f
ROLL = [(i * .125, .3 + .7 * i / 16, 0) for i in range(16)] + [(2, 1.2, 1), (2.5, 1.2, 1), (2.75, .8, 0), (3, 1.4, 1)]
BEAT = [(b * 1.5 + t, v, k) for b in range(3) for t, v, k in ((0, 1.2, 1), (.375, .6, 0), (.5625, .6, 0), (.75, 1, 1), (1.125, .8, 0), (1.3125, .7, 0))] + [(4.5, 1.5, 1)]
def brass(notes, sec, bright=1.0): # notes: (start, length, frequency)
    x = np.zeros((int(sec * SR), 2)); g = np.random.default_rng(9)
    for a, d, f in notes:
        t = tone(d + .25); e = np.interp(t, [0, .06, .2, d, d + .25], [0, 1, .8, .75, 0])
        for k in range(3):
            q = 2 * np.pi * np.cumsum(f * (1 + g.normal(0, .002)) * (1 + .004 * np.sin(2 * np.pi * 5.2 * t + k)) * (1 - .02 * np.exp(-t / .03))) / SR; y = sum(np.sin(h * q) / h ** (2.3 - 1.2 * e * bright) for h in range(1, 19) if h * f < 9000) * e; put(x, np.stack([y, y], 1), a, .3, (k - 1) * .6)
    return room(band(peak(x), 80, 5000), 2.8, .5, 3000)
A2, D3, E3, F3, A3, D4, E4, FS4, A4, D5 = 110, 146.83, 164.81, 174.61, 220, 293.66, 329.63, 369.99, 440, 587.33
def fanfare(): x = np.zeros((int(9 * SR), 2)); put(x, brass([(0, .35, D3), (0, .35, A3), (.5, .14, D3), (.5, .14, A3), (.68, .14, D3), (.68, .14, A3), (.86, .8, A3), (.86, .8, D4), (.86, .8, FS4), (1.8, .4, D4), (1.8, .4, A4), (2.3, 2.4, D3), (2.3, 2.4, A3), (2.3, 2.4, D4), (2.3, 2.4, FS4), (2.3, 2.4, A4), (2.3, 2.4, D5)], 5.2), 0); [put(x, taiko(60), t, .35) for t in (0, .86, 2.3)]; return x
def war_horns(): return brass([(0, 2.2, D3), (.05, 2.2, D3 / 2), (2.5, 3.2, D3 / 2), (2.5, 3.2, A2), (2.55, 3.2, D3)], 6.2, .95)
def choir(chord, sec=4.5): # many voices on "ah"
    t = tone(sec); g = np.random.default_rng(4); x = np.zeros((len(t), 2)); e = np.interp(t, [0, .12, sec * .5, sec], [0, 1, .85, 0])
    for f in chord:
        for k in range(6):
            q = 2 * np.pi * np.cumsum(f * (1 + g.normal(0, .004)) * (1 + .009 * np.sin(2 * np.pi * g.uniform(4.6, 6) * t + k))) / SR; y = np.zeros(len(t))
            for h in range(1, int(5200 / f)): c = h * f; y += np.sin(h * q + g.uniform(0, 6)) * (np.exp(-((c - 650) / 170) ** 2) + .55 * np.exp(-((c - 1080) / 190) ** 2) + .25 * np.exp(-((c - 2650) / 350) ** 2) + .06) / h ** .35
            pan = g.uniform(-.8, .8); x += (y * e)[:, None] * [1 - pan, 1 + pan]
    return room(peak(x + band(noise(sec, .5), 900, 5000)[:len(t)] * e[:, None] * np.abs(x).max() * .01), 3.6, .7, 4000)
def choir_hit(chord): x = np.zeros((int(8 * SR), 2)); put(x, choir(chord), 0, .9); put(x, boom(4), 0, .55); return x
def flame(sec=3.2): t = tone(sec); return (band(noise(sec, .9), 70, 2600)[:len(t)] * (np.interp(t, [0, .25, sec * .6, sec], [0, 1, .8, 0]) * (1 + .35 * np.sin(2 * np.pi * 13 * t) * np.sin(2 * np.pi * 3.7 * t)))[:, None])
ROAR = 'opengameart-sound-effect-9/cc0-deep-monster-roar/monster_roar.wav'
def dragon():
    x = np.zeros((int(9 * SR), 2)); r = trim(load(ROAR, speed=.8)); put(x, fade(peak(r), .01, .4), 0, .9); at = min(3, len(r) / SR * .75); put(x, peak(flame()), at, .75); put(x, boom(3), at, .35); return room(x, 2.4, .3, 2200)
def titan(): x = np.zeros((int(10 * SR), 2)); put(x, fade(peak(trim(load(ROAR, speed=.5))), .02, .8), .4, 1); put(x, peak(fade(load(QUAKE, speed=.6), .5, 2)), 0, .4); return room(x, 3.5, .55, 1200)
QUAKE = 'opengameart-sound-effect-11/earthquake-and-open-sesame/shake.flac'
def fleet():
    x = np.zeros((int(9 * SR), 2)); f = [fade(trim(load(NAVY + 'cannon_fire_1.ogg', speed=v)), .002, .4) for v in (1, .85, .72)]; g = np.random.default_rng(2)
    for i in range(22): put(x, f[i % 3], .16 * i + g.uniform(0, .12), g.uniform(.45, 1), -.95 + 1.9 * i / 21)
    return room(np.tanh(x * .8), 3, .35, 1400)
def powder(): x = np.zeros((int(9 * SR), 2)); put(x, clip(BANG + 'bang_03.ogg', speed=.4)(), 0, 1); put(x, boom(5.5, 30, 90), 0, .9); put(x, clip(BANG + 'bang_09.ogg', speed=.45)(), .35, .7, .4); put(x, clip(BFH + 'bfh1_breaking_01.ogg', speed=.6)(), 1.2, .4, -.5); put(x, clip(BFH + 'bfh1_breaking_03.ogg', speed=.55)(), 1.9, .35, .5); return room(np.tanh(x), 3.2, .4, 1800)
HORN = 'opengameart-sound-effect-11/their-coming-generic-horn-sound/'
C_HORN = oga('their-coming-generic-horn-sound', 'StumpyStrust'); C_QUAKE = oga('earthquake-and-open-sesame', 'mieki256'); C_ROAR = oga('cc0-deep-monster-roar', 'trazzz123')

TROLL = 'opengameart-sound-effect-10/big-scary-troll-sounds/'
C_TROLL = oga('big-scary-troll-sounds', 'Darsycho'); C_CR = oga('80-cc0-creature-sfx', 'rubberduck')
# id, icon, name, group, versions (one is picked at random each time), credits, version levels
EFFECTS = [
    ('braam', '🎬', 'Braam', 'epic', [lambda: braam_boom(55), lambda: braam_boom(49), lambda: braam_boom(41.2)], [MADE]),
    ('titan-horn', '📣', 'Horn of doom', 'epic', [clip(HORN + 'theircoming3_0.ogg', b=.6), clip(HORN + 'theircoming_0.ogg', b=1)], [C_HORN]),
    ('boom', '💢', 'Deep boom', 'epic', [boom], [MADE]),
    ('riser', '📈', 'Rise and hit', 'epic', [riser], [MADE]),
    ('taiko', '🪘', 'Great drums', 'epic', [taikos(BEAT), taikos(ROLL)], [MADE]),
    ('war-horns', '📯', 'War horns', 'epic', [war_horns], [MADE]),
    ('fanfare', '🎺', "Heroes' fanfare", 'epic', [fanfare], [MADE]),
    ('choir', '👼', 'Choir strikes', 'epic', [lambda: choir_hit((D3, A3, D4, F3 * 2, A4)), lambda: choir_hit((D3, D4, FS4, A4, D5))], [MADE]),
    ('dragon', '🐲', 'Dragon attack', 'epic', [dragon], [C_ROAR]),
    ('titan', '🗿', 'A titan wakes', 'epic', [titan], [C_ROAR, C_QUAKE]),
    ('quake', '🌍', 'Earthquake', 'epic', [lambda: room(fade(load(QUAKE), .05, 1), 2, .3, 1500)], [C_QUAKE]),
    ('fleet', '🎆', 'The whole fleet fires', 'epic', [fleet], [C_NAVY]),
    ('powder', '🧨', 'Powder room explodes', 'epic', [powder], [C_BANG, C_BFH]),
    ('cannon', '💣', 'Cannon', 'battle', [clip(NAVY + 'cannon_fire_1.ogg', b=.4), big(BANG + 'cannon_01.ogg', .8), big(BANG + 'cannon_04.ogg', .7)], [C_NAVY, C_BANG]),
    ('broadside', '🚢', 'Broadside', 'battle', [lambda: (lambda x, f: ([put(x, f, t, g, p) for t, g, p in ((0, .9, -.7), (.35, .8, -.3), (.62, 1, .1), (1.05, .85, .4), (1.4, .9, .8))], x)[1])(np.zeros((int(5.6 * SR), 2)), fade(trim(load(NAVY + 'cannon_fire_1.ogg')), .002, .4))], [C_NAVY]),
    ('ship-hit', '🪵', 'Ship is hit', 'battle', [clip(NAVY + 'cannon_hit_1.ogg', b=.4), clip(NAVY + 'cannon_hit_ship_short.ogg', b=.3)], [C_NAVY]),
    ('wall-hit', '🧱', 'Cannon hits stone', 'battle', [clip(NAVY + 'cannon_hit_wall_no_splash.ogg', b=.2)], [C_NAVY]),
    ('ball-miss', '💦', 'Cannon misses', 'battle', [clip(NAVY + 'cannon_miss_1.ogg', b=.3)], [C_NAVY]),
    ('ram', '🛥', 'Ships collide', 'battle', [clip(NAVY + 'ship_ram_ship_1.ogg', b=.6)], [C_NAVY]),
    ('wreck', '☠️', 'Ship breaks up', 'battle', [clip(NAVY + 'ship_destroyed_1.ogg', b=2)], [C_NAVY]),
    ('musket', '🔫', 'Gunshot', 'battle', [big(BANG + 'shot_01.ogg', .8, .9), big(BANG + 'shot_03.ogg', .75, .9), big(BANG + 'bang_07.ogg', 1, .9)], [C_BANG]),
    ('explosion', '💥', 'Explosion', 'battle', [big(BANG + 'bang_03.ogg', .55, 2.4), big(BANG + 'bang_09.ogg', .5, 2.4)], [C_BANG]),
    ('clash', '⚔️', 'Swords clash', 'battle', [lambda i=i: clash(i) for i in (1, 3, 6, 8)], [C_SWORD]),
    ('duel', '🤺', 'Quick duel', 'battle', [swords], [C_SWORD]),
    ('swing', '🗡', 'Blade swing', 'battle', [lambda i=i: trim(load(f'{SWORD}sword_-*/*/sword.{i}.ogg')) for i in (1, 4, 7)], [C_SWORD]),
    ('blow', '👊', 'Heavy blow', 'battle', [clip(BFH + 'bfh1_hit_02.ogg'), clip(BFH + 'bfh1_hit_07.ogg')], [C_BFH]),
    ('war-drum', '🥁', 'War drum', 'battle', [drum], [MADE]),
    ('bell', '🔔', "Ship's bell", 'sea', [lambda: twice(bell(760, 4.5), .55)], [MADE]),
    ('alarm', '🚨', 'Alarm bell', 'sea', [alarm], [MADE]),
    ('pipe', '🎵', "Bosun's pipe", 'sea', [whistle], [MADE]),
    ('horn', '📯', 'Horn', 'sea', [horn], [MADE]),
    ('splash', '💧', 'Splash', 'sea', [clip(WET + 'splash_04.ogg'), clip(WET + 'splash_07.ogg'), clip(WET + 'splash_02.ogg', speed=.8)], [C_WET]),
    ('surge', '🌊', 'Great wave', 'sea', [surge], [C_SEA]),
    ('anchor', '⛓', 'Anchor drops', 'sea', [chain], [C_RPG, C_WET]),
    ('thunder', '⚡', 'Thunder', 'sea', [lambda: band(fade(load('opengameart-sound-effect-9/rain-long-thunder/rain-thunder.ogg', 19.7, 12), .15, 4), None, 1800)], [C_THUNDER]),
    ('leviathan', '🐉', 'Huge roar', 'creatures', [lambda: room(fade(trim(load('opengameart-sound-effect-9/cc0-deep-monster-roar/monster_roar.wav')), .01, .5), 2.5, .4, 1500)], [oga('cc0-deep-monster-roar', 'trazzz123')]),
    ('roar', '👹', 'Monster roar', 'creatures', [big(RPG + 'creature_roar_03.ogg', .7), big(RPG + 'creature_roar_01.ogg', .8), big(RPG + 'creature_roar_02.ogg', .75)], [C_RPG]),
    ('snarl', '🐺', 'Snarl', 'creatures', [clip(RPG + 'creature_monster_0%d.ogg' % i, speed=.8) for i in (1, 3, 4)], [C_RPG]),
    ('beast-hurt', '🩸', 'Creature hurt', 'creatures', [clip(RPG + 'creature_hurt_01.ogg'), clip(RPG + 'creature_hurt_02.ogg'), clip(RPG + 'creature_die_01.ogg')], [C_RPG]),
    ('slime', '🐙', 'Slithering', 'creatures', [clip(RPG + 'creature_slime_0%d.ogg' % i, speed=.8) for i in (1, 2, 4)], [C_RPG]),
    ('wings', '🪽', 'Great wings', 'creatures', [clip('opengameart-sound-effect-9/large-wings-flap/wings_flap_large/wings_flap_large.ogg')], [oga('large-wings-flap', 'AntumDeluge')]),
    ('door', '🚪', 'Door creaks open', 'places', [clip(SFX + 'door_01.ogg'), clip(SFX + 'door_02.ogg')], [C_SFX]),
    ('slam', '🔨', 'Door slams', 'places', [clip(SFX + 'door_close_03.ogg'), clip(SFX + 'door_close_04.ogg')], [C_SFX]),
    ('unlock', '🗝', 'Lock opens', 'places', [clip(SFX + 'key_open_01.ogg'), clip(SFX + 'key_open_02.ogg')], [C_SFX]),
    ('break', '🪓', 'Wood breaks', 'places', [clip(BFH + 'bfh1_breaking_0%d.ogg' % i) for i in (1, 2, 3)], [C_BFH]),
    ('glass', '🍾', 'Glass smashes', 'places', [clip(BFH + 'bfh1_glass_breaking_0%d.ogg' % i) for i in (1, 3, 5)], [C_BFH]),
    ('cave-in', '🪨', 'Cave-in', 'places', [clip('opengameart-sound-effect-9/cave-in/*.ogg', b=.4)], [oga('cave-in', 'StarNinjas')]),
    ('coins', '🪙', 'Coins', 'places', [coins], [C_RPG]),
    ('gong', '🛎', 'Gong', 'places', [big(SFX + 'gong_01.ogg', .6, 3), big(SFX + 'gong_02.ogg', .7, 3)], [C_SFX]),
    ('hooves', '🐎', 'Hooves', 'places', [clip('opengameart-sound-effect-10/horse-trotting/Trot.ogg', 0, 6, b=1)], [oga('horse-trotting', 'EZduzziteh')]),
    ('page', '📖', 'Page turns', 'places', [clip(RPG + 'book_0%d.ogg' % i) for i in (1, 3)], [C_RPG]),
    ('spell', '✨', 'Magic shimmer', 'magic', [shimmer], [MADE]),
    ('blast', '☄️', 'Spell strikes', 'magic', [big(RPG + 'spell_01.ogg', .8), big(RPG + 'spell_02.ogg', .8)], [C_RPG]),
    ('curse', '🟣', 'Dark magic', 'magic', [curse], [MADE]),
    ('ghost', '👻', 'Ghostly breath', 'magic', [ghost], [MADE]),
    ('heart', '🫀', 'Heartbeat', 'magic', [heart], [MADE]),
    ('laugh', '😈', 'Evil laugh', 'magic', [clip('opengameart-sound-effect-10/evil-laugh/laugh-evil-1_0.ogg')], [oga('evil-laugh', 'AntumDeluge')]),
]
GROUPS = [('epic', 'Epic moments'), ('battle', 'Battle'), ('sea', 'Ship & sea'), ('creatures', 'Creatures'), ('places', 'Doors & things'), ('magic', 'Magic & dread')]

# Ready-made mixes: a piece of music (or none) and scene sounds with their levels.
MIXES = [
    ('boss-fight', '🐲', 'Boss fight', 'boss-battle', {'doom': .5}), ('epic-fleet', '🎆', 'Clash of fleets', 'great-battle', {'cannonade': .6, 'open-sea': .5}),
    ('army', '🥾', 'Army at the gates', 'war-march', {'march': .8}), ('last-stand', '🛡', 'Last stand', 'final-stand', {'melee': .5, 'inferno': .5}), ('doom', '⏳', 'Doom approaches', '', {'doom': 1, 'gale': .4}),
    ('calm-sea', '⛵', 'Fair sailing', 'lake-aria', {'open-sea': .8, 'ropes': .7}), ('storm-sea', '⛈', 'Storm at sea', '', {'storm': 1, 'ropes': .8, 'gale': .5}),
    ('port', '⚓', 'In port', 'sea-salt', {'harbor': .9}), ('inn', '🍺', 'At the tavern', 'old-tower-inn', {'tavern': .8, 'fire': .6}),
    ('approach', '🔭', 'Sails sighted', 'ship-approaching', {'open-sea': .7}), ('ship-battle', '💥', 'Ship battle', 'pirate-battle', {'cannonade': .9, 'open-sea': .4}),
    ('land-battle', '⚔️', 'Battle on deck', 'battle-theme', {'melee': .8}), ('camp', '🔥', 'Night camp', '', {'night': .9, 'fire': .9, 'shore': .4}),
    ('island', '🏝', 'New island', 'exploration', {'birds': .8, 'shore': .5}), ('ruin', '🏛', 'Sunken ruin', 'moon-cave', {'cave': .9, 'underwater': .4}),
    ('ghost-ship', '👻', 'Ghost ship', '', {'haunted': .9, 'ropes': 1, 'wind': .5}), ('deep', '🐙', 'It wakes below', 'unsolved', {'deep': .8, 'underwater': .6}),
]

def main():
    os.makedirs(OUT, exist_ok=True); sizes = {}
    old = {}
    try: old = json.loads(open(os.path.join(ROOT, 'campaigns/js/soundlist.js')).read().split('/*data*/')[1])['len']
    except Exception: pass
    lens = dict(old)
    want = lambda i: not ONLY or i in ONLY
    for i, n, m, src, cr, loop in MUSIC:
        if want(i):
            x = load(src)
            if not loop: x = fade(trim(x, -60), .01, .4)
            x = level(x, -18); write('m-' + i, x, loop, 4 if i in ONCE else 6); lens['m-' + i] = round(len(x) / SR, 4); print('music', i, lens['m-' + i], flush=True)
    for i, ic, n, f, cr, lu in SCENES:
        if want(i): x = level(f(), lu); write('a-' + i, x, True, 6); lens['a-' + i] = round(len(x) / SR, 4); print('scene', i, lens['a-' + i], flush=True)
    for i, ic, n, g, vs, cr in EFFECTS:
        if want(i):
            for k, f in enumerate(vs, 1): x = trim(peak(f()), -50); write(f'e-{i}-{k}', fade(limit(x * 1.4, .89), .001, .03), False, 5, g != 'epic' and i not in ('broadside', 'duel', 'spell')); lens[f'e-{i}-{k}'] = round(len(x) / SR, 2)
            print('effect', i, flush=True)
    data = {
        'moods': [list(m) for m in MOODS], 'groups': [list(g) for g in GROUPS],
        'music': [dict(id=i, name=n, mood=m, by=cr[0], url=cr[1], **({'loop': 1} if loop else {}), **({'once': 1} if i in ONCE else {})) for i, n, m, s, cr, loop in MUSIC],
        'scenes': [dict(id=i, icon=ic, name=n, by=[list(c) for c in cr]) for i, ic, n, f, cr, lu in SCENES],
        'effects': [dict(id=i, icon=ic, name=n, group=g, n=len(vs), by=[list(c) for c in cr]) for i, ic, n, g, vs, cr in EFFECTS],
        'mixes': [dict(id=i, icon=ic, name=n, music=m, scenes=s) for i, ic, n, m, s in MIXES],
        'len': {k: lens[k] for k in sorted(lens)},
    }
    lst = lambda k: '[\n  ' + ',\n  '.join(json.dumps(x, ensure_ascii=False) for x in data[k]) + ']'
    body = '{\n' + ',\n'.join(f'"{k}": ' + (lst(k) if k != 'len' else json.dumps(data[k])) for k in data) + '\n}'
    with open(os.path.join(ROOT, 'campaigns/js/soundlist.js'), 'w') as f:
        f.write('// Made by tools/sounds/build.py: change it there. Files: ../sounds/m-<music>.mp3, a-<scene>.mp3, e-<effect>-<version>.mp3.\n// len = seconds; for loops the period (see build.py).\nexport default /*data*/' + body + '/*data*/;\n')
    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as f:
        f.write('# Where the sounds come from\n\nWhat says "Made for 7 Deadly Seas" was made for this game, the theme song from instrument recordings listed in\n`tools/sounds/theme/compose.py`. Everything else is dedicated to the public domain by its maker (CC0 1.0, or "Public\nDomain" on SoundBible), so it may be played, changed and sold with the game, and no credit is required. The makers are named anyway, with thanks. Files were cut,\nmixed, looped and leveled by `tools/sounds/build.py`. Pages were checked on 2026-12-23.\n')
        for head, rows in (('Music', [(m['name'], [[m['by'], m['url']]]) for m in data['music']]), ('Scene sounds', [(s['name'], s['by']) for s in data['scenes']]), ('Effects', [(e['name'], e['by']) for e in data['effects']])):
            f.write(f'\n## {head}\n\n' + ''.join(f'- {n}: ' + ', '.join(f'[{w}]({u})' if u else w for w, u in by) + '\n' for n, by in rows))
if __name__ == '__main__': main()
