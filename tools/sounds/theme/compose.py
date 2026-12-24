#!/usr/bin/env python3
"""The theme of The Dawning Sea: the score, the players and the mix, all in this one file.

    python3 tools/sounds/theme/compose.py SAMPLES OUT.wav       (needs numpy, scipy, soundfile; pyworld for the voices)

Written for this game. Nothing is taken from any other piece. The instruments are recordings that their
makers gave to the public domain (CC0), unpacked from GitHub into SAMPLES as:
    vsco/    sgossner/VSCO-2-CE (master)                          orchestra and orchestral drums
    emily/   sfzinstruments/karoryfer.emilyguitar (master)        electric guitar
    growly/  sfzinstruments/karoryfer.growlybass (master)         bass guitar
    rusty/   sfzinstruments/karoryfer.big-rusty-drums (main)      drum kit
    vocal/   sfzinstruments/legato_vocal_tutorial (master)        one singer; the solo voice and choir are made from it
The sea, bell and thunder come from campaigns/sounds.

160 beats a minute, so one beat is exactly 9 frames of the 24-frame intro film, and one bar 1.5 seconds.
D minor; the last chorus is a tone higher and ends in the major. The call of the seven seas is the seven
notes D F A G F G E: a lone voice sings it first, the chorus is built on it, and horns end on it in major.
"""
import glob, multiprocessing, os, re, subprocess, sys
import numpy as np, soundfile as sf, pyworld
from scipy.signal import butter, sosfilt, sosfiltfilt, oaconvolve, resample_poly, lfilter

LIB, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__)); SOUNDS = os.path.join(HERE, '..', '..', '..', 'campaigns', 'sounds')
SR = 44100; S16 = .09375; BAR = 16; BARS = 64; TAIL = 7.0
N = int((BARS * BAR * S16 + TAIL) * SR)
rng = np.random.default_rng(77)
at = lambda bar, s=0: (bar * BAR + s) * S16

# ================================================================== the score
NOTE = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
CH = {'Dm': (2, 5, 9), 'Bb': (10, 2, 5), 'C': (0, 4, 7), 'F': (5, 9, 0), 'Gm': (7, 10, 2), 'A': (9, 1, 4), 'Am': (9, 0, 4), 'D': (2, 6, 9), 'B': (11, 3, 6)}
INTRO, HOOK, VERSE, PRE, CHORUS, BREAK, FINAL, END = 0, 8, 16, 24, 32, 48, 52, 64
CHORDS = ('Dm Dm Bb Bb C C Gm A ' 'Dm Bb F C Dm Bb Gm A ' 'Dm Dm Bb C Dm F Gm A ' 'Gm Am Bb C Gm Am Bb A '
          'Bb C Am Dm Bb C F A ' 'Bb C Am Dm Bb C Dm C ' 'Bb C Am B ' 'Bb C Am Dm Bb C Am Dm Bb C D D ' 'D').split()
up = lambda bar: 2 if bar >= FINAL else 0      # the last chorus is a tone higher
def chord(bar): return [(p + up(bar)) % 12 for p in CH[CHORDS[min(bar, END)]]]

def tune(text):
    """'D5:6 .:2' -> [(start, length, note)] in sixteenths; | is only for the eye."""
    out, t = [], 0
    for w in text.replace('|', ' ').split():
        n, l = w.split(':'); l = int(l)
        if n != '.': m = re.match(r'([A-G])([#b]?)(\d)', n); out.append((t, l, NOTE[m[1]] + (m[2] == '#') - (m[2] == 'b') + 12 * (int(m[3]) + 1)))
        t += l
    return out
T_INTRO = tune('.:16 | .:16 | D4:8 F4:8 | A4:16 | G4:12 F4:4 | G4:8 E4:8 | D4:14 .:2 | C#4:6 E4:10')
T_HOOK = tune('D5:6 A5:6 G5:2 A5:2 | F5:6 D5:6 F5:4 | C5:6 A5:6 G5:2 F5:2 | G5:6 E5:6 C5:4 | D5:6 A5:6 Bb5:2 C6:2 | D6:6 Bb5:6 F5:4 | G5:4 A5:4 Bb5:4 D6:4 | C#6:6 A5:6 .:4')
T_VERSE = tune('.:4 D5:2 E5:2 F5:4 E5:2 D5:2 | A4:12 A4:2 C5:2 | D5:6 C5:2 Bb4:4 D5:4 | E5:6 D5:2 C5:8 | .:4 D5:2 E5:2 F5:4 G5:2 A5:2 | A5:8 F5:4 C5:4 | Bb5:6 A5:2 G5:4 D5:4 | E5:6 F5:2 E5:4 C#5:4')
T_PRE = tune('D5:8 G5:8 | E5:8 C5:8 | F5:8 D5:8 | G5:8 E5:8 | Bb4:4 D5:4 G5:8 | A5:8 E5:8 | D5:4 F5:4 Bb5:8 | A5:12 .:4')
A8 = 'D5:6 F5:6 A5:4 | G5:8 F5:2 G5:6 | E5:10 C5:2 D5:2 E5:2 | F5:4 E5:4 D5:8 | '
T_CHORUS = tune(A8 + 'D5:6 F5:6 Bb5:4 | C6:8 Bb5:2 A5:2 G5:4 | A5:12 F5:4 | A5:6 G5:6 E5:4 | ' + A8.split('E5:10')[0] + 'E5:6 A5:6 C6:4 | D6:12 C6:4 | Bb5:6 A5:6 G5:4 | G5:6 A5:6 E5:4 | D5:16 | .:16')
T_BREAK = tune('D5:12 F5:4 | G5:12 E5:4 | E5:8 A5:8 | F#5:8 B5:8')
T_FINAL = tune(A8 + A8.split('E5:10')[0] + 'E5:6 A5:6 C6:4 | D6:12 C6:4 | Bb5:6 A5:6 Bb5:4 | C6:6 Bb5:6 C6:4 | D6:28 .:4')
CALL_END = tune('D4:4 F#4:4 A4:8 | G4:4 F#4:4 G4:4 A4:4')          # the call once more, in the major
def play(t, bar): return [(bar * BAR + s, l, n + up(bar)) for s, l, n in t]
def near(pc, m): return min((pc + 12 * o for o in range(1, 9)), key=lambda x: abs(x - m))
def under(m, bar, gap=3): return max(p + 12 * o for p in chord(bar) for o in range(1, 9) if p + 12 * o <= m - gap)
def voicing(bar, lo, n):
    v = sorted(p + 12 * o for p in chord(bar) for o in range(0, 9) if p + 12 * o >= lo); return v[:n]
def root(bar, lo): r = chord(bar)[0]; return next(r + 12 * o for o in range(9) if r + 12 * o >= lo)

# ================================================================== the players (samples)
def sos(x, kind, f, order=2): return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output='sos'), x, axis=0)
def read(f):
    x, sr = sf.read(f, always_2d=True); x = x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, 1)
    return x if sr == SR else resample_poly(x, SR // 100, sr // 100, axis=0)
def env(x, n=441): p = (x ** 2).mean(1); k = len(p) // n; return np.sqrt(p[:k * n].reshape(k, n).mean(1) + 1e-12)
VN = lambda f, i: (lambda m: NOTE[m[1]] + 12 * (int(m[3]) + i) + (m[2] == '#'))(re.search(r'_([A-G])(#?)(-?\d)_', os.path.basename(f)))
class Inst:
    """Recordings by pitch. Each is trimmed, brought to one loudness, and knows how long it takes to speak."""
    def __init__(s, pattern, short=False, octave=2, name=None, cut=6.0):
        s.z = {}; s.short = short; s.c = {}; s.k = 0
        for f in sorted(glob.glob(os.path.join(LIB, pattern))):
            m = name(f) if name else VN(f, octave)
            x = read(f)[:int((cut + 1) * SR)]; e = env(x); top = np.sort(e)[-max(3, len(e) // 20):].mean()
            i = int(np.argmax(e > top * .05)) * 441; x = x[max(0, i - 200):]; e = env(x)
            if short: lv = np.convolve(e, np.ones(5) / 5, 'same').max(); on = int(np.argmax(e > lv * .5)) * 441
            else: lv = np.sqrt((e[20:120] ** 2).mean()); on = int(np.argmax(e > lv * .45)) * 441
            s.z.setdefault(m, []).append((x * .1 / lv, min(on, int(.12 * SR))))
        if not s.z: raise SystemExit('no recordings: ' + pattern)
    def get(s, m, want=0, det=0.):
        """want: use the recording this many steps away (a different player), det: cents."""
        ks = sorted(s.z, key=lambda k: abs(k - m)); k = ks[min(want, len(ks) - 1)]; v = s.z[k]; s.k += 1; j = s.k % len(v)
        key = (m, k, j, round(det))
        if key not in s.c:
            x, on = v[j]; r = 2 ** ((m - k + det / 100) / 12)
            if abs(r - 1) < 1e-4: y = x
            else:
                p = np.arange(0, len(x) - 2, r); i = p.astype(int); a = (p - i)[:, None]; i0 = np.maximum(i - 1, 0); i3 = np.minimum(i + 2, len(x) - 1)
                y0, y1, y2, y3 = x[i0], x[i], x[i + 1], x[i3]
                y = y1 + .5 * a * (y2 - y0 + a * (2 * y0 - 5 * y1 + 4 * y2 - y3 + a * (3 * (y1 - y2) + y3 - y0)))
            s.c[key] = (y, int(on / r))
        return s.c[key]
stems = {}
def put(stem, t, x):
    b = stems.setdefault(stem, np.zeros((N, 2))); i = int(round(t * SR))
    if i < 0: x = x[-i:]; i = 0
    x = x[:N - i]; b[i:i + len(x)] += x
def pan(x, p): return x * np.array([np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)]) * 1.414
def strike(stem, inst, s, l, m, v=1., p=0., want=0, det=0., rel=.12, swell=None, late=.004, gate=None):
    """One note: s, l in sixteenths."""
    x, on = inst.get(m, want, det); t = s * S16 + rng.normal(0, late); n = min(len(x), int((l * S16 + rel) * SR) + on)
    if inst.short and gate is None: n = min(len(x), int(.9 * SR))
    x = x[:n].copy(); f = min(n, int(rel * SR)); x[-f:] *= np.cos(np.linspace(0, np.pi / 2, f))[:, None] ** 2
    if swell: x *= np.interp(np.arange(n), [on, n * .8], swell)[:, None]
    put(stem, t - on / SR, pan(x, p) * v * (1 + rng.normal(0, .04)))
print('loading', flush=True)
if 'mix' in sys.argv[3:]: Inst.__init__ = lambda *a, **k: None
V = 'vsco/'; ST = V + 'Strings/'; BR = V + 'Brass/'
vln = Inst(ST + 'Violin Section/susVib/*_v2.wav', octave=2); vlnS = Inst(ST + 'Violin Section/Spic/*_v2_*.wav', True, 2); vlnT = Inst(ST + 'Violin Section/Trem/*_v2.wav', octave=2)
vla = Inst(ST + 'Viola Section/susvib/*_v2_*.wav', octave=2); vlaS = Inst(ST + 'Viola Section/spic/*_v2_*.wav', True, 2)
vlc = Inst(ST + 'Cello Section/susvib/*_v3_*.wav', octave=2); vlcS = Inst(ST + 'Cello Section/spic/*_v2_*.wav', True, 2)
cb = Inst(ST + 'Solo Contrabass/SusVib/*_v3_*.wav', octave=2)
solo = Inst(ST + 'Solo Violin/Arco Vib/*_f.wav', name=lambda f: VN(f, 1))
tpt = Inst(BR + 'Trumpet/sus/*_v3_*.wav', octave=2); tptS = Inst(BR + 'Trumpet/stac/*_v3_*.wav', True, 2)
hn = Inst(BR + 'F Horn/sus/*_v[34]_*.wav', octave=2); tbn = Inst(BR + 'Tenor Trombone/sus/*_v3_*.wav', octave=2); tbnS = Inst(BR + 'Tenor Trombone/stac/*_v4_*.wav', True, 2); tba = Inst(BR + 'Tuba/sus/*_v3_*.wav', octave=2)
flt = Inst(V + 'Woodwinds/Flute/susvib/*.wav', octave=2)
harp = Inst(V + 'Strings/Harp/*_m[fp].wav', True, 1); glock = Inst(V + 'Percussion/Glock/*.wav', True, name=lambda f: NOTE[f[-6]] + 12 * (int(f[-5]) + 2))
pno = Inst(V + 'Keys/Upright Piano/Player_dyn3_rr1_*.wav', True, name=lambda f: 21 + 4 * (int(f[-7:-4]) // 2))
gname = lambda f: (lambda m: NOTE[m[1].upper()] - (m[2] == 'b') + 12 * (int(m[3]) + 1))(re.match(r'([a-g])(b?)(\d)_', os.path.basename(f)))
gtr = Inst('emily/notes/*_f_rr*.wav', name=gname, cut=4.3); bass = Inst('growly/sustain/*_f_rr*.wav', name=lambda f: gname(f) - 12 + (.21 if '/e2_' in f else 0), cut=5)      # (its low E is a little sharp)

def drum(path, mics, take=2.5):
    """All takes of one drum, as a mix of its microphones."""
    out = []
    for f in sorted(glob.glob(os.path.join(LIB, 'rusty/Samples', path.split(' ')[0], mics[0][0], path.split(' ')[1]))):
        x = 0
        for mic, g in mics:
            y = read(os.path.join(LIB, 'rusty/Samples', path.split(' ')[0], mic, os.path.basename(f)))[:int(take * SR)]
            if isinstance(x, int): x = np.zeros((int(take * SR), 2))
            x[:len(y)] += y * g
        out.append(x)
    if not out: raise SystemExit('no drum ' + path)
    k = max(np.abs(x).max() for x in out); return [x / k * .8 for x in out]
kick = drum('kick_24/kick *vl12_*', [('kick', 1), ('oh', .35)], 1.0); snare = drum('snare_14/rimshot *vl5_*', [('top', 1), ('btm', .4), ('oh', .9)], 1.3); soft = drum('snare_14/center *vl6_*', [('top', 1), ('btm', .4), ('oh', .8)], 1.0)
toms = [drum(f'tom_{k}/center *vl6_*', [('cl', 1), ('oh', .6)], 1.8) for k in (14, 15, 18, 22)]
hat = drum('hihat_14/tc_s *vl7_*', [('oh', 1), ('cl', .5)], .5); hatO = drum('hihat_14/ho *vl4_*', [('oh', 1), ('cl', .5)], .8)
crash = drum('crash_17/cr *vl5_*', [('oh', 1), ('cl', .4)], 4); crash2 = drum('crash_sizzle_17/cr *vl6_*', [('oh', 1), ('cl', .4)], 4.5); china = drum('china_18/cn *vl5_*', [('oh', 1)], 3); bell = drum('ride_22/bl *vl4_*', [('oh', 1), ('cl', .6)], 1.6)
one = lambda p, cut=8: (lambda x: x / np.abs(x).max() * .8)(read(os.path.join(LIB, 'vsco', p))[:int(cut * SR)])
P1 = 'VSCO 1 Percussion/'
big = [one(P1 + f'drums/bass/bdrum_fff_{i}.wav') for i in (1, 2)]; ten = [one(P1 + f'drums/tenor/tenor_lower/tenor_fff_{i}.wav') for i in (1, 2, 3, 4)]
swellC = one(P1 + 'varMetal/Cymbals/susp/susp_hit_softmall_roll2_cresc.wav', 12); clash = one(P1 + 'varMetal/Cymbals/clash/crash_hit_fff_loose.wav'); gong = one(P1 + 'varMetal/Gong/gong_hit_fff.wav', 12)
TIMP = {m: one(f'Percussion/Timpani/Timpani{k}_Hit_v{v}_rr1_Sum.wav') for m, k, v in ((41.5, 1, 3), (46.6, 2, 4), (49.5, 3, 4), (52.4, 4, 4))}
roll = one('Percussion/Timpani/Rolls/Timpani3_Roll_v5_rr1_Sum.wav', 12)
def stretch(x, r): p = np.arange(0, len(x) - 1, r); i = p.astype(int); a = (p - i)[:, None]; return x[i] * (1 - a) + x[i + 1] * a
hits = {}
def hit(stem, takes, s, v=1., p=0., r=1., jit=.002):
    k = hits[id(takes)] = hits.get(id(takes), 0) + 1; x = takes[k % len(takes)] if isinstance(takes, list) else takes
    put(stem, s * S16 + rng.normal(0, jit), pan(stretch(x, r) if r != 1 else x, p) * v * (1 + rng.normal(0, .03)))
def rise_to(stem, x, s, v, length):
    """A roll or swell whose loudest moment lands on s."""
    e = env(x); i = int(np.argmax(e)) * 441; a = max(0, i - int(length * SR)); y = x[a:i + int(.35 * SR)].copy(); n = len(y); y *= np.interp(np.arange(n), [0, i - a, n], [.0, 1, 0])[:, None]; put(stem, s * S16 - (i - a) / SR, y * v)

# ------------------------------------------------------------------ parts
E = END * BAR
A332 = (0, 3, 6, 8, 11, 14); PUSH = (0, 6, 12)
LOUD = [b for b in range(HOOK, END) if HOOK <= b < VERSE or CHORUS <= b < BREAK or b >= FINAL]
def section(stem, inst, spic, notes, v=1., p=0., voices=2, attack=.8):
    """A melody: the section, thickened by more players, with short bows on top so quick notes speak."""
    for s, l, m in notes:
        for w in range(voices): strike(stem, inst, s, l, m, v / voices ** .5, p + (w - (voices - 1) / 2) * .3, w, rng.normal(0, 5), rel=.16, late=.008)
        if spic: strike(stem, spic, s, l, m, v * attack, p)
def brass(stem, inst, notes, v=1., p=0., voices=3, rel=.14, swell=None):
    for s, l, m in notes:
        for w in range(voices): strike(stem, inst, s, l, m, v / voices ** .5, p + (w - (voices - 1) / 2) * .28, w, rng.normal(0, 6), rel=rel, late=.007, swell=swell)
def harmony(notes, gap=3): return [(s, l, under(m, s // BAR, gap)) for s, l, m in notes]
def low(notes, d=12): return [(s, l, m - d) for s, l, m in notes]

hook, verse, pre, chorus, brk, final = play(T_HOOK, HOOK), play(T_VERSE, VERSE), play(T_PRE, PRE), play(T_CHORUS, CHORUS), play(T_BREAK, BREAK), play(T_FINAL, FINAL)
ending = [(FINAL * BAR + (END - 2 - FINAL) * BAR + s, l, m + 2) for s, l, m in CALL_END]
chorus2 = [n for n in chorus if n[0] >= (CHORUS + 8) * BAR]
def melodies():
    for part in (hook, chorus, final): section('violins', vln, vlnS, part, 1, -.3); section('violins', vla, vlaS, low(part), .7, .25)
    section('violins', vln, None, pre, .8, -.3); section('violins', vln, None, brk, .8, -.3)
    for part in (chorus2, final): section('violins', vln, vlnS, [(s, l, m + 12) for s, l, m in part if m + 12 <= 91], .45, -.4, 1)
    for part in (hook, chorus, final): brass('trumpets', tpt, part, 1, .18, 3); brass('trumpets', tpt, harmony(part), .6, .4, 2)
    for part in (hook, chorus2, final): brass('horns', hn, low(part), .9, -.35, 4)
    brass('horns', hn, ending, 1.4, -.2, 4); brass('horns', tbn, low(ending), .8, .3, 2)
    brass('horns', hn, play(tune('.:16 | .:16 | .:16 | .:8 F3:4 G3:4 | E3:16 | G3:8 C4:8 | Bb3:12 A3:4 | A3:14 .:2'), 0), .55, -.3, 2, .4)     # answers the lone voice
    brass('horns', hn, play(tune('D4:12 F4:4 | E4:12 G4:4 | A4:12 G4:4 | F4:12 A4:4 | Bb4:12 A4:4 | G4:16 | A4:8 C5:8 | A4:16'), CHORUS), .8, -.35, 3)    # a second tune under the chorus
    for s, l, m in verse: strike('solo', solo, s, l, m, 1, -.1, 0, 0, .14); strike('solo', solo, s, l, m, .5, .2, 1, 6, .14)
    for s, l, m in verse:
        if s >= (VERSE + 4) * BAR: strike('solo', flt, s, l, m + 12 if m < 80 else m, .5, .35)

def engine():
    for b in range(BARS):
        q = b * BAR; c = chord(b); r2 = root(b, 36)
        # held chords
        if b < HOOK or PRE <= b: 
            for i, m in enumerate(voicing(b, 53, 3)): strike('pads', vla, q, 16, m, .5 if b < HOOK else .8, .2 * i - .1, rel=.4)
            strike('pads', vlc, q, 16, root(b, 43), .9, .3, rel=.4); strike('pads', cb, q, 16, r2, .8, .1, rel=.4)
        if 5 <= b < HOOK or PRE + 4 <= b < CHORUS or b in (BREAK + 2, BREAK + 3):
            for i, m in enumerate(voicing(b, 64, 3)): strike('pads', vlnT, q, 16, m, .5, .3 * i - .3, rel=.2, swell=(.5, 1.1))
        # the engine: strings in sixteenths
        if HOOK <= b < PRE or CHORUS <= b < BREAK or b >= FINAL or b >= PRE:
            v = voicing(b, 50, 5); pat = [0, 2, 3, 2, 1, 2, 3, 2, 0, 2, 4, 2, 1, 2, 3, 2]
            for i in range(16):
                if b == CHORUS - 1 and i >= 8: break
                a = 1 if i in A332 else .55
                strike('engine', vlaS, q + i, 1, v[pat[i]], a, .3)
                if b not in range(VERSE, VERSE + 4): strike('engine', vlnS, q + i, 1, v[pat[i]] + 12, a * .7, -.35)
                if i in A332 or i % 2 == 0: strike('engine', vlcS, q + i, 1, root(b, 38), a * 1.1, .4)
        # low brass
        if b in LOUD:
            for s in A332: strike('lowbrass', tbnS, q + s, 2, root(b, 41), 1, .3); strike('lowbrass', tbnS, q + s, 2, root(b, 41) + 7, .7, -.3)
            for i, m in enumerate([r2 if r2 >= 34 else r2 + 12] + voicing(b, 48, 3)): strike('lowbrass', tba if not i else tbn, q, 15, m, .7, .2 * i - .3, rel=.15)
        if BREAK <= b < FINAL or PRE + 4 <= b < CHORUS - 1:
            for i, m in enumerate([r2 if r2 >= 34 else r2 + 12] + voicing(b, 46, 3)): strike('lowbrass', tba if not i else tbn, q, 15, m, .8, .2 * i - .3, rel=.2, swell=(.4, 1.2))
        # harp and piano
        if b < HOOK:
            v = voicing(b, 50, 6)
            for i, k in enumerate([0, 1, 2, 3, 4, 3, 2, 1] if b % 2 == 0 else [0, 2, 3, 4, 5, 4, 3, 2]):
                strike('keys', pno, q + 2 * i, 2, v[k], .8 + .3 * (i == 0), -.2, rel=.5); strike('keys', harp, q + 2 * i, 2, v[k] + 12, .7, .3)
            strike('keys', pno, q, 16, root(b, 33), .8, -.2)
        if VERSE <= b < PRE or CHORUS <= b < BREAK or b >= FINAL:
            for i in (0, 6, 12) if b < PRE else (0, 4, 8, 12): strike('keys', pno, q + i, 2, voicing(b, 72, 4)[(i // 2) % 4], .7, -.4); strike('keys', glock, q + i, 2, voicing(b, 79, 3)[(i // 4) % 3], .35, .4)
    # runs up into the big moments
    for b, n0 in ((HOOK + 7, 69), (CHORUS + 7, 69), (CHORUS + 15, 67), (BREAK + 3, 71)):
        sc = [m for m in range(n0, n0 + 40) if (m % 12) in ({9, 11, 1, 2, 4, 5, 7} if b != BREAK + 3 else {11, 1, 3, 4, 6, 8, 9})]
        for i in range(8): strike('violins', vlnS, b * BAR + 8 + i, 1, sc[i], .9 + .08 * i, -.3); strike('violins', flt, b * BAR + 8 + i, 1, sc[i] + 12, .35, .3, rel=.05)

def singer(name):
    x, sr = sf.read(os.path.join(LIB, 'vocal/Samples/vowel_sustain/a', f'vowel_a_{name}.wav')); x = np.ascontiguousarray(x.mean(1))
    f0, t = pyworld.harvest(x, sr, f0_floor=60, f0_ceil=400); f0 = pyworld.stonemask(x, f0, t, sr); sp = pyworld.cheaptrick(x, f0, t, sr); ap = pyworld.d4c(x, f0, t, sr)
    ok = np.arange(100, len(f0) - 120); ok = ok[f0[ok] > 60]; return sp[ok], ap[ok]
SING = {}
def sing(notes, form=1.17, sample='g4', cents=0., vib=(5.6, 32), breath=1., drift=6., glide=.07, soft_=.05):
    """One singer with a steady 'ah': the notes are joined, with a slide and a vibrato that grows."""
    sp, ap = SING[sample]; out = np.zeros(N); nb = sp.shape[1]
    phrases, cur = [], []
    for n in sorted(notes):
        if cur and n[0] > cur[-1][0] + cur[-1][1] + .01: phrases.append(cur); cur = []
        cur.append(n)
    phrases.append(cur); src = np.minimum(np.arange(nb) / form, nb - 1); lo = src.astype(int); fr = src - lo; hi = np.minimum(lo + 1, nb - 1)
    rate, wide = vib[0] * rng.uniform(.94, 1.06), vib[1]
    for ph in phrases:
        t0 = ph[0][0] * S16 + rng.normal(0, .012); n = int(((ph[-1][0] + ph[-1][1]) * S16 - ph[0][0] * S16 + .18) / .005); tt = np.arange(n) * .005
        mid = np.zeros(n); since = np.zeros(n); amp = np.zeros(n)
        for s, l, m in ph:
            a = (s - ph[0][0]) * S16; k = tt >= a; mid[k] = m; since[k] = tt[k] - a; amp[k] = 1
        w = max(3, int(glide / .005)); ker = np.hanning(w + 2)[1:-1]; ker /= ker.sum(); mid = np.convolve(np.pad(mid, (w, w), 'edge'), ker, 'same')[w:-w]
        wob = np.convolve(rng.normal(0, 1, n + 80), np.hanning(80) / 8, 'valid')[:n] * drift / 3
        f = 440 * 2 ** ((mid - 69 + (cents + wob + wide * np.clip((since - .18) / .35, 0, 1) * np.sin(2 * np.pi * rate * tt + rng.uniform(0, 6))) / 100) / 12)
        # forward and back through the steady part of the recording, so it never repeats audibly
        j = int(rng.integers(0, len(sp))); path = (np.arange(n) + j) % (2 * len(sp) - 2); path = np.where(path >= len(sp), 2 * len(sp) - 2 - path, path)
        P = sp[path]; A = ap[path]; P = np.ascontiguousarray(P[:, lo] * (1 - fr) + P[:, hi] * fr); A = np.ascontiguousarray(np.clip((A[:, lo] * (1 - fr) + A[:, hi] * fr) * breath, 1e-6, 1))
        y = pyworld.synthesize(f, P, A, SR, 5.0); e = np.interp(np.arange(len(y)) / SR, [0, soft_, soft_ + .25, max(soft_ + .3, n * .005 - .2), n * .005], [0, .85, 1, .95, 0])
        dip = np.interp(np.arange(len(y)) / SR, tt, 1 - .22 * np.exp(-(since / .05) ** 2) * (np.arange(n) > 20)); y = y * e * dip; i = int(t0 * SR); y = y[:N - i]; out[i:i + len(y)] += y
    return out / (np.sqrt((out[np.abs(out) > 1e-4] ** 2).mean()) + 1e-9) * .1
def lead(stem, notes, v=1.):
    a = sing(notes, 1.17, 'g4'); b = sing(notes, 1.19, 'a3', 5, drift=9); put(stem, 0, np.stack([a + .25 * b, a * .97 + .3 * np.roll(b, 500)], 1) * v)
def choir(stem, notes, women=4, men=3, v=1.):
    for k in range(women): put(stem, 0, pan(np.repeat(sing(notes, rng.uniform(1.12, 1.24), ('g4', 'd4', 'bb4', 'a3')[k % 4], rng.normal(0, 9), (rng.uniform(5, 6.2), 26), 1.6, 12, .09, .08)[:, None], 2, 1), -.8 + 1.6 * k / max(1, women - 1)) * v / women ** .5)
    for k in range(men): put(stem, 0, pan(np.repeat(sing(low(notes), rng.uniform(.96, 1.04), ('a3', 'e3', 'd4')[k % 3], rng.normal(0, 9), (rng.uniform(4.6, 5.6), 24), 1.4, 12, .09, .08)[:, None], 2, 1), .7 - 1.4 * k / max(1, men - 1)) * v / men ** .5)
def solo_voice():
    SING.update({n: singer(n) for n in ('a3', 'g4')})
    lead('voice', play(T_INTRO, INTRO), .8); lead('voice', [n for n in pre if n[0] >= (PRE + 4) * BAR] , .8); lead('voice', [(s, l, m) for s, l, m in brk], 1.); lead('voice', final[-1:], .7)

def chords_for(bars, voices, lo=60):
    out = [[] for _ in range(voices)]
    for b, s, l in bars:
        for i, m in enumerate(voicing(b, lo, voices)): out[i].append((b * BAR + s, l, m))
    return out
ALL = ('e3', 'a3', 'd4', 'g4', 'bb4')
def choir_tune():
    SING.update({n: singer(n) for n in ALL})
    for part in (chorus, final): choir('choir', part, 4, 3); choir('choir', harmony(part), 3, 2, .7)
def choir_chords():
    SING.update({n: singer(n) for n in ALL})
    for i, line in enumerate(chords_for([(b, 0, 16) for b in list(range(BREAK, FINAL)) + list(range(PRE + 4, CHORUS - 1))] + [(CHORUS - 1, 0, 8)], 3, 57)): choir('choir', line, 3, 3, .7)
    for i, line in enumerate(chords_for([(b, s, 5 if s < 12 else 4) for b in range(HOOK, HOOK + 7) for s in PUSH], 3, 60)): choir('choir', line, 2, 3, .55)
    for i, line in enumerate(chords_for([(END, 0, 24)], 4, 61)): choir('choir', line, 3, 3, .8)

def power(b, lo=38): r = root(b, lo); return (r, r + 7, r + 12)
def band():
    for side, stem in ((-1, 'gtrL'), (1, 'gtrR')):
        for b in range(HOOK, END + 1):
            q = b * BAR; w = 0 if side < 0 else 1
            if b == END:
                for m in power(b): strike(stem, gtr, q, 40, m, 1, 0, w, side * 4, rel=1.5)
            elif VERSE <= b < PRE or PRE + 4 <= b < CHORUS:         # muted eighths, open on the accents
                for i in range(0, 16, 2 if b < CHORUS - 2 else 1):
                    if b == CHORUS - 1 and i >= 8: break
                    op = i in (0, 6, 12) and b >= VERSE + 4
                    for m in power(b)[: 3 if op else 2]: strike(stem, gtr, q + i, 2 if op else .7, m, 1 if op else .8, 0, w, side * 4, rel=.03)
            elif b in LOUD:
                full = b >= CHORUS
                for i, l in ((0, 6), (6, 6), (12, 4)) if full and b % 2 == 0 else ((0, 3), (3, 3), (6, 2), (8, 3), (11, 3), (14, 2)):
                    for m in power(b): strike(stem, gtr, q + i, l - .3, m, 1, 0, w, side * 4, rel=.03)
            elif BREAK <= b < FINAL or PRE <= b < PRE + 4:
                for m in power(b): strike(stem, gtr, q, 15.5, m, .9 if b >= BREAK else .5, 0, w, side * 4, rel=.1)
    for part in (hook, [n for n in final if n[0] >= (FINAL + 4) * BAR]):
        for s, l, m in part: strike('lead', gtr, s, l, m, 1, 0, 0, 0, rel=.05); strike('lead', gtr, s, l, under(m, s // BAR), .6, 0, 1, 3, rel=.05)
    for b in range(HOOK, END + 1):
        q = b * BAR; r = root(b, 26)
        if b == END: strike('bass', bass, q, 40, r, 1, rel=1.5)
        elif PRE <= b < PRE + 4 or BREAK <= b < FINAL: strike('bass', bass, q, 15.5, r, .9)
        else:
            for i in range(0, 16, 2):
                if b == CHORUS - 1 and i >= 8: break
                strike('bass', bass, q + i, 1.8, r + (12 if i == 14 and b % 2 else 0), 1 if i in (0, 6, 12) else .8, rel=.03)

def fill(q, a=0):
    for i in range(a, 16): hit('kit', toms[min(3, (i - a) * 4 // (16 - a))] if i % 4 != 0 else snare, q + i, .75 + .02 * i, -.5 + (i - a) / (16 - a))
def kit():
    for b in range(HOOK, END):
        q = b * BAR
        if b in LOUD:
            double = b >= FINAL and b % 2 or b in (CHORUS + 11, CHORUS + 13)
            filling = b in (HOOK + 7, CHORUS + 7, CHORUS + 15)
            for i in (range(0, 16) if double else (0, 3, 6, 8, 10, 14)):
                if not (filling and i >= 8): hit('kick', kick, q + i, .8 if double and i % 2 else 1)
            for i in (4, 12): 
                if not (filling and i >= 8): hit('snare', snare, q + i, 1, 0)
            if b % 4 == 0: hit('cymbals', crash, q, 1, -.5); hit('cymbals', crash2, q, .8, .5)
            for i in range(0, 16, 4): 
                if not (filling and i >= 8): hit('cymbals', bell if b % 4 == 3 or b < VERSE else crash2, q + i, .55, .45); hit('cymbals', hatO, q + i + 2, .3, -.4)
            if filling: fill(q, 8)
            elif b % 4 == 3: hit('snare', soft, q + 14, .7); hit('snare', soft, q + 15, .8)
            for i, v in ((0, 1), (6, .7), (12, .7)): hit('war', big, q + i, v); hit('war', ten, q + i, v * .6, -.4, .8)
        elif b < PRE:
            for i in (0, 6, 8) if b % 2 == 0 else (0, 6, 10): hit('kick', kick, q + i, .9)
            for i in (4, 12): hit('snare', snare, q + i, .85)
            for i in range(0, 16, 2): hit('cymbals', hat, q + i, .55 if i % 4 else .75, -.4)
            if b == PRE - 1: fill(q, 10)
            if b == VERSE: hit('cymbals', crash, q, .9, -.5)
        elif b < CHORUS:
            k = b - PRE
            for i in (0, 6, 12) if k < 4 else range(0, 16, 4): 
                if not (k == 7 and i >= 8): hit('war', big, q + i, .8); hit('war', ten, q + i, .5, .4, .8); hit('kick', kick, q + i, .8)
            if k < 4:
                for i in (3, 9, 14, 15): hit('kit', toms[3 if i % 2 else 2], q + i, .6, .3)
            else:
                for i in range(0, 16 if k < 7 else 8, {4: 4, 5: 2, 6: 1, 7: 1}[k]): hit('snare', soft, q + i, .4 + .08 * (k - 4) + i * .012)
            if k in (0, 4): hit('cymbals', crash, q, .8, -.5)
        else:
            k = b - BREAK
            for i in (0, 3, 6, 10, 12) if k < 3 else (0, 2, 4, 6, 8, 10, 12, 14): hit('war', big, q + i, 1 if i in (0, 8) else .75); hit('war', ten, q + i, .6, -.4 + .8 * (i % 4 > 1), .75)
            if k < 3: hit('snare', snare, q + 8, .9)
            if k >= 2:
                for i in range(0, 16, 2 if k == 2 else 1): hit('snare', soft, q + i, .4 + (k - 2) * .2 + i * .015)
            hit('cymbals', china if k % 2 else crash, q, .8, -.4)

    # (kettle drums, swells and the last hit)
    def timp(s, m, v=1.): k = min(TIMP, key=lambda x: abs(x - m)); hit('war', TIMP[k], s, v, .2, 2 ** ((m - k) / 12))
    for b in LOUD + list(range(BREAK, FINAL)): timp(b * BAR, root(b, 41), .8); timp(b * BAR + 12, root(b, 41), .5)
    for b in (HOOK, VERSE, PRE + 4, CHORUS, CHORUS + 8, BREAK, FINAL, FINAL + 8, END):
        rise_to('swells', swellC, b * BAR, .9 if b != VERSE else .4, 2.8)
    for b in (HOOK, CHORUS, FINAL, END): hit('cymbals', clash, b * BAR, 1.1); hit('war', gong, b * BAR, .8 if b != CHORUS else .4)
    rise_to('swells', roll, HOOK * BAR, .8, 3); rise_to('swells', roll, END * BAR, .9, 3)
    for where, x, g, r in (('war', big, 1.2, .9), ('war', ten, .8, .7), ('kick', kick, 1, 1), ('snare', snare, .9, .9), ('cymbals', crash, 1.1, 1), ('cymbals', crash2, 1, 1)): hit(where, x, E, g, 0, r)
    timp(E, 40, 1.2)

def last():
    # the last chord, all together
    for i, m in enumerate(voicing(END, 52, 8)):
        strike('violins' if m > 66 else 'pads', vln if m > 66 else vla, E, 26, m, .9, .15 * i - .5, rel=1.8); strike('trumpets' if m > 64 else 'horns', tpt if m > 64 else hn, E, 22, m, .8, .5 - .15 * i, rel=1.2)
    strike('lowbrass', tba, E, 22, 40, 1, 0, rel=1.2); strike('lowbrass', tbn, E, 22, 47, 1, .2, rel=1.2); strike('pads', cb, E, 30, 28, 1.2, 0, rel=1.8); strike('pads', vlc, E, 30, 40, 1.2, .2, rel=1.8)

    # the sea, a bell far off, thunder
    def ff(name, start=0, dur=60): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-t', str(dur), '-i', os.path.join(SOUNDS, name + '.mp3'), '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, '<f4').reshape(-1, 2).astype(float)
    sea = ff('a-open-sea', 1, 16); sea = sea / np.sqrt((sea ** 2).mean()) * .1; n = len(sea); sea = sea * np.interp(np.arange(n), [0, 1.2 * SR, 9 * SR, 12.4 * SR, n], [0, 1, .8, 0, 0])[:, None]; put('sea', 0, sea)
    s2 = sea[SR:7 * SR] * np.interp(np.arange(6 * SR), [0, 1.5 * SR, 4 * SR, 6 * SR], [0, .8, .6, 0])[:, None]; put('sea', at(END) + .9, s2)
    b_ = ff('e-bell-1'); b_ = b_ / np.abs(b_).max() * .5; put('sea', .6, b_)
    th = ff('e-thunder-1'); th = th / np.abs(th).max() * .8; put('sea', at(BREAK) - .1, th * .9)

# Each part is played by its own process; the raw recordings are kept beside OUT, so that
# 'compose.py SAMPLES OUT.wav mix' only mixes again.
PARTS = [choir_tune, choir_chords, engine, melodies, band, kit, solo_voice, last]
def perform(i):
    rng.bit_generator.state = np.random.default_rng(100 + i).bit_generator.state; stems.clear(); hits.clear(); PARTS[i]()
    for k, v in stems.items(): np.save(f'{OUT}.{i}.{k}.npy', v.astype('f4'))
if 'mix' not in sys.argv[3:]:
    print('playing', flush=True); which = [i for i, f in enumerate(PARTS) if len(sys.argv) < 4 or f.__name__ in sys.argv[3:]]
    for i in which:
        for f in glob.glob(f'{OUT}.{i}.*.npy'): os.remove(f)
    with multiprocessing.get_context('fork').Pool(4) as pool: pool.map(perform, which, 1)
for f in sorted(glob.glob(OUT + '.[0-9].*.npy')): k = f.split('.')[-2]; stems[k] = stems.get(k, 0) + np.load(f).astype(float)

# ================================================================== the mix
print('mix', flush=True)
def peak_eq(x, f, db, q=1.):
    a = 10 ** (db / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / 2 / q; c = np.cos(w); return lfilter(np.array([1 + al * a, -2 * c, 1 - al * a]) / (1 + al / a), np.array([1, -2 * c / (1 + al / a), (1 - al / a) / (1 + al / a)]), x, axis=0)
def shelf(x, f, db): lo = sos(x, 'low', f, 1); return lo + (x - lo) * 10 ** (db / 20)      # highs up or down
def amp(x, drive, dark=5200):
    """A guitar amplifier: tight lows in, two stages of overdrive at four times the rate, a closed speaker box."""
    m = sos(x.mean(1), 'high', 110); m = peak_eq(m[:, None], 800, 5, .7)[:, 0]; m /= np.sqrt((m[np.abs(m) > 1e-4] ** 2).mean()) + 1e-9
    y = resample_poly(m, 4, 1); y = np.tanh(y * drive + .15); y = y - lfilter([.0005], [1, -.9995], y); y = np.tanh(y * drive * .5); y = resample_poly(y, 1, 4)[:len(m)][:, None]
    y = sos(sos(y, 'high', 85), 'low', dark, 4); y = peak_eq(y, 120, 3, 1.1); y = peak_eq(y, 420, -3.5, .9); y = peak_eq(y, 2400, 3, 1.); return np.repeat(y, 2, 1)
def squash(x, thr, ratio, att=.006, rel=.12, key=None):
    """Compressor. thr in dB of the short-term level."""
    k = env(x if key is None else key, 64); d = 20 * np.log10(k + 1e-9) - thr; g = -np.maximum(d, 0) * (1 - 1 / ratio); a, r = np.exp(-64 / SR / att), np.exp(-64 / SR / rel); o = np.empty_like(g); s = 0.
    for i, v in enumerate(g): c = a if v < s else r; s = c * s + (1 - c) * v; o[i] = s
    return x * (10 ** (np.interp(np.arange(len(x)), np.arange(len(o)) * 64 + 32, o) / 20))[:, None]
def loud(x):
    """Loudness of the parts where it plays (K-weighted, dB)."""
    y = sos(shelf(x, 1500, 4), 'high', 60); p = (y ** 2).mean(1); k = len(p) // 17640; p = p[:k * 17640].reshape(k, -1).mean(1) + 1e-14; p = p[p > p.max() * .01]; return 10 * np.log10(p.mean())
def hall(sec, bright, pre):
    n = int(sec * 1.3 * SR); t = np.arange(n) / SR; h = np.zeros((n, 2))
    for lo, hi, k in ((60, 250, 1.1), (250, 1000, 1.), (1000, 3500, .8), (3500, 9000, .5 * bright)):
        h += sosfilt(butter(2, [lo / (SR / 2), hi / (SR / 2)], 'band', output='sos'), rng.normal(0, 1, (n, 2)), axis=0) * np.exp(-6.9 * t / (sec * k))[:, None] * (1 if hi < 3500 else bright)
    h *= np.minimum(1, t / .012)[:, None]; h = np.concatenate([np.zeros((int(pre * SR), 2)), h]); return h / np.sqrt((h ** 2).sum(0).mean())
HALL, ROOM = hall(2.6, .7, .028), hall(.7, .9, .006)
stems['gtrL'] = pan(amp(stems['gtrL'], 5.5), -.85); stems['gtrR'] = pan(amp(stems['gtrR'], 5.0, 4900), .85)
x = amp(stems['lead'], 4, 5600); d = int(3 * S16 * SR); x[d:, 0] += x[:-d, 1] * .22; x[2 * d:, 1] += x[:-2 * d, 0] * .15; stems['lead'] = x
m = stems['bass']; dirty = amp(m, 3, 3500); stems['bass'] = sos(np.repeat(m.mean(1)[:, None], 2, 1), 'low', 300) * 1. + dirty * .035
#          loudness, low cut, hall, room, bright
MIX = {
    'violins': (-19.0, 180, .34, 0, 1.5), 'trumpets': (-19.5, 160, .30, 0, 0), 'horns': (-21.5, 90, .36, 0, 0), 'solo': (-18.5, 180, .30, 0, 0), 'pads': (-25, 45, .34, 0, 0), 'engine': (-23, 110, .22, 0, 2.5),
    'lowbrass': (-23, 45, .25, 0, 1), 'keys': (-24, 60, .32, 0, 1), 'voice': (-18.5, 170, .42, 0, 1.5), 'choir': (-21.0, 130, .42, 0, 2), 'gtrL': (-24.0, 90, .03, .08, 0), 'gtrR': (-24.0, 90, .03, .08, 0), 'lead': (-23.0, 200, .16, .05, 0),
    'bass': (-20.0, 32, 0, .02, 0), 'kick': (-19.5, 32, .02, .08, 1), 'snare': (-20.5, 120, .10, .22, 1), 'kit': (-20.5, 55, .1, .2, 1), 'cymbals': (-26.0, 280, .06, .08, 0), 'war': (-20.0, 28, .30, .05, 1), 'swells': (-24, 90, .15, 0, 0), 'sea': (-28, 60, .12, 0, 0),
}
dry = np.zeros((N, 2)); toH = np.zeros((N, 2)); toR = np.zeros((N, 2)); tunes = 0
kk = stems['kick']
for name, (lv, lc, hs, rs, br) in MIX.items():
    x = sos(stems[name], 'high', lc)
    if br: x = shelf(x, 3500, br)
    if name in ('violins', 'trumpets', 'horns', 'voice', 'choir', 'solo', 'lowbrass', 'bass'): l = loud(x); x = squash(x * 10 ** ((-20 - l) / 20), -20, 2.2, .015, .18)
    if name == 'kick': x = peak_eq(peak_eq(x, 62, 4), 3800, 5)
    if name == 'snare': x = peak_eq(peak_eq(x, 200, 3), 5000, 3)
    if name in ('gtrL', 'gtrR'): x = peak_eq(x, 1700, -3, .8)                                        # room for the tune
    if name == 'bass': x = squash(x, -30, 2.5, .003, .09, key=kk * .5)
    x = x * 10 ** ((lv - loud(x)) / 20); stems[name] = x; dry += x; toH += x * hs; toR += x * rs
    print(f'  {name:9} {loud(x):6.1f}', flush=True)
wet = oaconvolve(sos(toH, 'high', 160), HALL, axes=0)[:N] + oaconvolve(toR, ROOM, axes=0)[:N]
mix = sos(dry + wet, 'high', 28)

# the master: a quieter opening that grows, a little less middle and more air, one soft compressor, a limiter
T = lambda pts: np.interp(np.arange(N) / SR, [at(b) for b, _ in pts], [10 ** (g / 20) for _, g in pts])[:, None]
mix *= T([(0, -6), (4, -5), (HOOK - .05, -3), (HOOK, 0), (VERSE, 0), (VERSE + .1, -.5), (PRE, -1.5), (CHORUS - .55, -.5), (CHORUS, .3), (BREAK, -1.5), (FINAL - .05, -.5), (FINAL, 1), (END, 1.5)])
mix = shelf(peak_eq(peak_eq(mix, 720, -3, .6), 300, -1, 1), 5000, 2.5)
mix *= 10 ** ((-14 - loud(mix)) / 20); mix = squash(mix, -15, 1.8, .025, .2); mix = np.tanh(mix * 1.15) / 1.15
def limit(x, top):
    n = 64; m = len(x) // n + 1; pk = np.array([np.abs(x[i * n:(i + 1) * n]).max(initial=0) for i in range(m)]); g = np.minimum(1, top / np.maximum(pk, 1e-9)); w = 5
    g = np.array([g[max(0, i - w):i + w + 1].min() for i in range(m)]); r = np.exp(-n / SR / .08); o = g.copy()
    for i in range(1, m): o[i] = min(g[i], 1 - (1 - o[i - 1]) * r)
    o = np.convolve(np.pad(o, w, 'edge'), np.ones(2 * w + 1) / (2 * w + 1), 'valid'); return np.clip(x * np.interp(np.arange(len(x)), np.arange(m) * n + n / 2, o)[:, None], -top, top)
def lufs(x): return float(subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'ebur128', '-f', 'null', '-'], input=x.astype('<f4').tobytes(), capture_output=True).stderr.decode().rsplit('I:', 1)[1].split('LUFS')[0])
gain = 1.
for _ in range(3): y = limit(mix * gain, .87); gain *= 10 ** ((-13 - lufs(y)) / 20)
y = limit(mix * gain, .87); n = int(4 * SR); y[-n:] *= np.cos(np.linspace(0, np.pi / 2, n))[:, None] ** 1.5
sf.write(OUT, y, SR, subtype='PCM_24'); print('done', round(len(y) / SR, 2), 's', lufs(y), 'LUFS')
if os.environ.get('STEMS'): np.savez(OUT + '.stems.npz', **{k: v.astype('f4') for k, v in stems.items()})
