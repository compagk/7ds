#!/usr/bin/env python3
"""The intro film of The Dawning Sea, cut to its theme (tools/sounds/theme/compose.py).

    python3 tools/intro/film.py ART FONTS OUT.mp4 THEME.wav          the whole film (needs opencv, numpy, Pillow, ffmpeg)
    python3 tools/intro/film.py ART FONTS OUT.jpg 12.5 40 ...        a sheet of stills at these beats

ART holds the pictures of the Player Handbook (pdfimages -all HANDBOOK.pdf ART/i) and ART/cut the cut-out
figures (3d-model-art/transparent). Only pictures from books that players own are used, and no person or
creature is named, so the film gives nothing of the story away. FONTS holds Cinzel[wght].ttf (OFL).

24 frames a second at 160 beats a minute: one beat is exactly 9 frames. White flashes and lightning stay at
or under three a second, for people who are sensitive to flicker. The shots are the list at the end.
"""
import glob, os, subprocess, sys
from multiprocessing import get_context
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
cv2.setNumThreads(1)
ART, FONTS, OUT = sys.argv[1:4]
W, H, FPS, FPB = 1920, 1080, 24, 9
SEC = 103.0; FRAMES = int(SEC * FPS)
GOLD, INK, RED = (106, 194, 233), (40, 22, 10), (52, 42, 190)       # (blue, green, red)

# ------------------------------------------------------------------ pictures
_c = {}
def keep(k, f):
    if k not in _c: _c[k] = f()
    return _c[k]
def plate(k):
    """A picture of the book by its number, sharpened a little and at least as wide as the film."""
    def f():
        x = cv2.imread(glob.glob(f'{ART}/i-{k:03d}.*')[0]); return grow(x)
    return keep(k, f)
def grow(x, w=2300):
    r = max(1, w / x.shape[1]); r = min(r, 2.7)
    if r > 1: x = cv2.resize(x, None, fx=r, fy=r, interpolation=cv2.INTER_CUBIC)
    b = cv2.GaussianBlur(x, (0, 0), 1.6 * max(1, r * .8)); return cv2.addWeighted(x, 1.55, b, -.55, 0)
def part(k, box): # a piece of a picture (left, top, right, bottom as shares)
    def f(): x = cv2.imread(glob.glob(f'{ART}/i-{k:03d}.*')[0]); h, w = x.shape[:2]; return grow(x[int(box[1] * h):int(box[3] * h), int(box[0] * w):int(box[2] * w)])
    return keep((k, box), f)
def strip(a, box, top=True): # facing pages carry one wide painting: join them and take a piece, in pixels
    def f():
        A, B = (cv2.imread(glob.glob(f'{ART}/i-{k:03d}.*')[0]) for k in (a, a + 1)); o = 0 if top else A.shape[0] - 560
        return grow(np.hstack([A[o:o + 560], B[o:o + 560]])[box[1]:box[3], box[0]:box[2]])
    return keep(('s', a, box), f)
def cut(name):
    def f():
        x = cv2.imread(f'{ART}/cut/{name}.png', cv2.IMREAD_UNCHANGED); a = x[..., 3:].astype(np.float32) / 255; ys, xs = np.where(a[..., 0] > .03)
        x = x[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; a = x[..., 3:].astype(np.float32) / 255
        return np.dstack([(x[..., :3] * a).astype(np.uint8), x[..., 3]])       # colours already multiplied by the cover
    return keep(('c', name), f)
def blurred(key, x, dark=.45): return keep(('b', key, dark), lambda: cv2.resize(cv2.GaussianBlur(cv2.resize(x, (480, 270), interpolation=cv2.INTER_AREA), (0, 0), 9), (W, H), interpolation=cv2.INTER_CUBIC) * dark).astype(np.uint8)

# ------------------------------------------------------------------ moving, laying over
clamp = lambda v, a=0., b=1.: max(a, min(b, v))
def out(p, k=3): return 1 - (1 - clamp(p)) ** k           # fast, then slow
def io(p): p = clamp(p); return p * p * (3 - 2 * p)
mix = lambda a, b, p: a + (b - a) * p
def cam(x, z=1., cx=.5, cy=.5, rot=0., size=(W, H), dx=0, dy=0):
    """The picture fills the frame at z = 1; cx, cy say which point of it is in the middle."""
    h, w = x.shape[:2]; s = max(size[0] / w, size[1] / h) * z; vw, vh = size[0] / s / w, size[1] / s / h
    cx = clamp(cx, vw / 2, 1 - vw / 2); cy = clamp(cy, vh / 2, 1 - vh / 2)
    M = cv2.getRotationMatrix2D((cx * w, cy * h), rot, s); M[:, 2] += (size[0] / 2 - cx * w + dx, size[1] / 2 - cy * h + dy)
    return cv2.warpAffine(x, M, size, flags=cv2.INTER_LINEAR if s > .6 else cv2.INTER_AREA, borderMode=cv2.BORDER_REFLECT_101)
def seen(x, z, cx, cy, px, py):
    """Where a point of the picture is on the screen, for the same camera."""
    h, w = x.shape[:2]; s = max(W / w, H / h) * z; vw, vh = W / s / w, H / s / h; cx = clamp(cx, vw / 2, 1 - vw / 2); cy = clamp(cy, vh / 2, 1 - vh / 2); return W / 2 + (px - cx) * w * s, H / 2 + (py - cy) * h * s
def lay(f, x, cx, cy, h, rot=0., alpha=1., tint=None, flip=False):
    """Lays a cut-out (or words) over the frame, its middle at cx, cy (pixels), h pixels high."""
    s = h / x.shape[0]; M = cv2.getRotationMatrix2D((x.shape[1] / 2, x.shape[0] / 2), rot, s); M[:, 2] += (cx - x.shape[1] / 2, cy - x.shape[0] / 2)
    if flip: x = x[:, ::-1]
    r = (x.shape[1] + x.shape[0]) * s / 2 + 4 if rot else 0; hw, hh = max(r, x.shape[1] * s / 2 + 2), max(r, h / 2 + 2)
    x0, x1, y0, y1 = int(max(0, cx - hw)), int(min(W, cx + hw)), int(max(0, cy - hh)), int(min(H, cy + hh))
    if x1 <= x0 or y1 <= y0: return f
    M[:, 2] -= (x0, y0); y = cv2.warpAffine(x, M, (x1 - x0, y1 - y0), flags=cv2.INTER_AREA if s < .5 else cv2.INTER_LINEAR)
    a = y[..., 3:].astype(np.uint16); c = y[..., :3].astype(np.uint16)
    if tint is not None: c = (a * np.array(tint, np.uint16)) // 255
    if alpha < 1: k = int(alpha * 256); a = (a * k) >> 8; c = (c * k) >> 8
    g = f[y0:y1, x0:x1]; f[y0:y1, x0:x1] = np.minimum(255, c + g * (255 - a) // 255).astype(np.uint8); return f
def light(f, x): return cv2.add(f, x)
def dim(f, k): return cv2.convertScaleAbs(f, alpha=k)
def flash(f, k, c=(255, 255, 255)): return f if k <= 0 else cv2.addWeighted(f, 1 - k, np.full_like(f, c), k, 0)
def shake(f, k, t):
    if k < .5: return f
    r = np.random.default_rng(int(t * FPS)); dx, dy = r.uniform(-k, k, 2); M = np.float32([[1.03, 0, -W * .015 + dx], [0, 1.03, -H * .015 + dy]]); return cv2.warpAffine(f, M, (W, H), borderMode=cv2.BORDER_REFLECT_101)
def split(f, k): # colours come apart for a moment on a hit
    k = int(k)
    if k < 1: return f
    g = f.copy(); g[:, k:, 2] = f[:, :-k, 2]; g[:, :-k, 0] = f[:, k:, 0]; return g
def bars(f, h):
    if h > 0: f[:int(h)] = 0; f[H - int(h):] = 0
    return f
def grade(f, name):
    if name == 'ink': # black, white and red: the stormy break
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY); g = keep('ink', lambda: np.clip((np.arange(256) - 40) * 1.55, 0, 255).astype(np.uint8))[g]; o = cv2.merge([g, g, g]); warm = cv2.subtract(f[..., 2], f[..., 0]); warm = cv2.convertScaleAbs(warm, alpha=2.2)[..., None].astype(np.uint16)
        return (o * (255 - warm) // 255 + warm * np.array(RED, np.uint16) // 255).astype(np.uint8)
    lut = keep('lut' + name, lambda: [np.clip(np.interp(np.arange(256), [0, 64, 128, 192, 255], v), 0, 255).astype(np.uint8) for v in {'day': ([4, 58, 128, 198, 255], [0, 56, 130, 204, 255], [0, 58, 138, 214, 255]), 'gold': ([8, 48, 104, 166, 230], [0, 54, 126, 204, 255], [6, 72, 158, 228, 255]), 'night': ([14, 74, 142, 206, 255], [2, 54, 122, 196, 255], [0, 46, 114, 192, 255])}[name]])
    return cv2.merge([cv2.LUT(f[..., i], lut[i]) for i in range(3)])
VIG = keep('vig', lambda: (lambda y, x: np.clip(1.12 - .38 * ((x / W * 2 - 1) ** 2 * .8 + (y / H * 2 - 1) ** 2), 0, 1))(*np.mgrid[0:H, 0:W].astype(np.float32)))
VIG8 = (VIG * 255).astype(np.uint8)[..., None].repeat(3, 2)
def vignette(f): return cv2.multiply(f, VIG8, scale=1 / 255)

# ------------------------------------------------------------------ drawn effects
def speed(kind, i, cx=.5, cy=.5, inner=.42):
    """Speed lines: four drawings, changed every second frame like hand-drawn ones."""
    def f():
        r = np.random.default_rng(i * 7 + (kind == 'side')); im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
        if kind == 'side':
            for _ in range(70): y = r.uniform(0, H); x = r.uniform(-400, W); l = r.uniform(300, 1300); t = r.uniform(1, 5); d.polygon([(x, y), (x + l, y - t), (x + l * 1.05, y), (x + l, y + t)], fill=int(r.uniform(60, 200)))
        else:
            for _ in range(150): a = r.uniform(0, 2 * np.pi); w = r.uniform(.002, .012); q = r.uniform(inner, inner + .4) * W / 2; R = W; d.polygon([(cx * W + np.cos(a) * q, cy * H + np.sin(a) * q * .7), (cx * W + np.cos(a - w) * R, cy * H + np.sin(a - w) * R), (cx * W + np.cos(a + w) * R, cy * H + np.sin(a + w) * R)], fill=int(r.uniform(90, 230)))
        g = np.asarray(im.filter(ImageFilter.GaussianBlur(.8))); return cv2.merge([g, g, g])
    return keep(('speed', kind, i, cx, cy, inner), f)
def lines(f, t, k=.5, kind='burst', cx=.5, cy=.5, inner=.42): return cv2.scaleAdd(speed(kind, int(t * 12) % 4, cx, cy, inner), k, f)
EMB = np.random.default_rng(3).uniform(0, 1, (150, 6)); 
def soft_dot(r): return keep(('dot', r), lambda: (lambda y, x: np.clip(1 - np.hypot(x - r * 2, y - r * 2) / (r * 2), 0, 1) ** 2.2)(*np.mgrid[0:r * 4 + 1, 0:r * 4 + 1].astype(np.float32)))
def embers(f, t, k=1., colour=(70, 170, 255), up=1., wind=.12, n=90):
    for a in EMB[:n]:
        r = int(2 + a[2] ** 3 * 9); life = (a[0] + t * (.08 + .2 * a[3])) % 1; x = int(((a[1] + wind * t * (.4 + a[4]) + .02 * np.sin(t * 2 + a[5] * 9)) % 1.1 - .05) * W); y = int((1.05 - life * 1.15 if up > 0 else -.05 + life * 1.15) * H)
        d = soft_dot(r); s = d.shape[0]; x0, y0 = x - s // 2, y - s // 2
        if x0 < 0 or y0 < 0 or x0 + s > W or y0 + s > H: continue
        g = f[y0:y0 + s, x0:x0 + s]; v = d[..., None] * np.array(colour) * k * (.5 + .5 * np.sin(t * 7 + a[5] * 30)) * np.sin(np.pi * life); f[y0:y0 + s, x0:x0 + s] = np.minimum(255, g + v).astype(np.uint8)
    return f
def rain(f, t, k=.35):
    def g(i):
        r = np.random.default_rng(40 + i); im = Image.new('L', (W, H)); d = ImageDraw.Draw(im)
        for _ in range(420): x, y, l = r.uniform(-100, W + 200), r.uniform(-50, H), r.uniform(30, 110); d.line([(x, y), (x - l * .28, y + l)], fill=int(r.uniform(70, 210)), width=int(r.uniform(1, 3)))
        a = np.asarray(im); return cv2.merge([a, a, a])
    return cv2.scaleAdd(keep(('rain', int(t * FPS) % 5), lambda: g(int(t * FPS) % 5)), k, f)
def rays(f, cx, cy, t, k=.6, colour=(110, 190, 255)):
    """Sunbeams from a point, turning slowly."""
    y, x = keep('grid', lambda: np.mgrid[0:H // 6, 0:W // 6].astype(np.float32)); a = np.arctan2(y - cy / 6, x - cx / 6); d = np.hypot(y - cy / 6, x - cx / 6)
    b = (.5 + .5 * np.sin(a * 14 + t * .5)) * (.5 + .5 * np.sin(a * 23 - t * .8 + 1)) ; b = (b * .8 + .15) * np.exp(-d / 150) + np.exp(-(d / 22) ** 2) * .9
    return cv2.add(f, cv2.resize(np.clip(b[..., None] * np.array(colour, np.float32) * k, 0, 255).astype(np.uint8), (W, H), interpolation=cv2.INTER_LINEAR))
def bolt(f, i, x=.5):
    def g():
        r = np.random.default_rng(90 + i); im = Image.new('L', (W, H)); d = ImageDraw.Draw(im)
        def arm(px, py, w, n):
            while py < H * .75 and n:
                qx, qy = px + r.uniform(-70, 70), py + r.uniform(30, 90); d.line([(px, py), (qx, qy)], fill=255, width=int(w)); 
                if r.random() < .22 and w > 3: arm(qx, qy, w * .45, 6)
                px, py, n = qx, qy, n - 1; w = max(1.5, w * .95)
        arm(x * W, -10, 11, 30); a = np.asarray(im); b = cv2.GaussianBlur(a, (0, 0), 22); z = np.zeros((H, W, 3), np.uint8); z[..., 0] = np.clip(a + b * 2.6, 0, 255); z[..., 1] = np.clip(a + b * 1.7, 0, 255); z[..., 2] = np.clip(a + b * 1.4, 0, 255); return z
    return cv2.add(f, keep(('bolt', i, x), g))

# ------------------------------------------------------------------ words
def font(size, weight=900): f = ImageFont.truetype(glob.glob(f'{FONTS}/Cinzel*wght*.ttf')[0], size); f.set_variation_by_axes([weight]); return f
def words(text, size=150, weight=900, space=0, look='gold'):
    """Letters as a cut-out: gold with a dark edge, or plain."""
    def g():
        f = font(size, weight); wd = [f.getlength(c) + space for c in text]; w, h = int(sum(wd) - space), int(size * 1.35); p = int(size * .35); M = Image.new('L', (w + 2 * p, h + 2 * p)); d = ImageDraw.Draw(M); x = p
        for c, l in zip(text, wd): d.text((x, p), c, font=f, fill=255); x += l
        m = np.asarray(M).astype(np.float32) / 255; hh, ww = m.shape; e = max(2, size // 34)
        edge = cv2.GaussianBlur(cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * e + 1, 2 * e + 1))), (0, 0), .8); glow = np.clip(cv2.GaussianBlur(edge, (0, 0), size * .09) * 1.1, 0, .8)
        if look == 'plain': c = np.full((hh, ww, 3), (235, 246, 255), np.float32); edge = m * 0
        else:
            y = np.clip((np.arange(hh) - p - size * .28) / (size * .75), 0, 1); c = np.stack([np.interp(y, [0, .45, .5, 1], v) for v in ([225, 120, 60, 150], [250, 208, 150, 232], [255, 246, 206, 255])], 1)[:, None, :].repeat(ww, 1).astype(np.float32)
            s = np.clip(cv2.Sobel(cv2.GaussianBlur(m, (0, 0), size / 90), cv2.CV_32F, 0, 1) * .5 + cv2.Sobel(cv2.GaussianBlur(m, (0, 0), size / 90), cv2.CV_32F, 1, 0) * .3, -1, 1); c = np.clip(c + s[..., None] * 95, 0, 255)
        a = np.clip(m + (1 - m) * np.maximum(edge, glow), 0, 1); return np.dstack([c * m[..., None] + (1 - m[..., None]) * edge[..., None] * np.array([24, 12, 6]), a * 255]).clip(0, 255).astype(np.uint8)
    return keep(('w', text, size, weight, space, look), g)
def title(text, small=False): return words(text, 150, 900, 4)
def caption(f, text, p, y=H - 210, size=64):
    a = clamp(p / .15) * clamp((1 - p) / .15); return lay(f, words(text, size, 700, 10, 'plain'), W / 2, y, size * 2.05, alpha=io(a)) if a > 0 else f

# ------------------------------------------------------------------ kinds of shot: f(p, b, n) -> frame.  p: 0 to 1 through the shot, b: beats since it began, n: its length
def push(x, z=(1.05, 1.18), a=(.5, .5), b_=(.5, .5), tone='day', fx=None, hit=.0, slam=True, rot=(0, 0)):
    def f(p, b, n):
        q = io(p) if not slam else mix(p, out(p, 4), .55); f = cam(x(), mix(*z, q) * (1 + .25 * hit * (1 - out(b / .7, 3))), mix(a[0], b_[0], q), mix(a[1], b_[1], q), mix(*rot, q)); f = grade(f, tone); return fx(f, p, b) if fx else f
    return f
def figure(back, name, h, x, y, tone='day', enter=(0, 0), fx=None, flip=False, dark=.8, grow_=.1, rot=(0, 0), lines_=.35):
    """A cut-out figure in front of a softened picture; they move at different speeds, which gives depth."""
    def f(p, b, n):
        e = out(b / .9, 4); g = keep(('soft', id(back), dark), lambda: cv2.convertScaleAbs(cv2.GaussianBlur(cam(back(), 1.25), (0, 0), 5), alpha=dark)); f = cam(g, 1.02 + .1 * p, .5 - .03 * p, .5)
        if lines_: f = lines(f, b, lines_ * (1.4 - e), cx=x, cy=y)
        c = cut(name); f = lay(f, c, x * W + enter[0] * (1 - e) - 18 * p * np.sign(enter[0] or 1), y * H + enter[1] * (1 - e), h * H * (1 + grow_ * p), mix(*rot, e), flip=flip); f = grade(f, tone); return fx(f, p, b) if fx else f
    return f
def band(x, name='', side=1, tone='day', h=.62, cy=.5):
    """The cut-in: a slanted window with the painting, its colours blurred behind, a name slamming in."""
    def f(p, b, n):
        e = out(b / .45, 4); X = x(); hh = int(H * h); f = blurred(id(x), X, .42).copy(); f = lines(f, b, .45, 'side'); y0 = (H - hh) // 2
        s, o = 46 * side, (1 - e) * hh / 2; q = np.array([[0, y0 + s + o], [W, y0 - s + o], [W, y0 + hh - s - o], [0, y0 + hh + s - o]], np.int32); tall = tall_fit(X, p, side, hh + 2 * abs(s), cy)
        m = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(m, q, 255, cv2.LINE_AA); cv2.copyTo(tall, m, f); 
        for i in (0, 2): cv2.line(f, tuple(int(v) for v in q[i]), tuple(int(v) for v in q[i + 1 if i == 0 else 3]), GOLD, 7, cv2.LINE_AA)
        f = grade(f, tone)
        if name:
            k = out((b - .12) / .35, 3); t = title(name); hgt = 215; ww = t.shape[1] * hgt / t.shape[0]; ex = (W * .04 + ww / 2) if side < 0 else W * .96 - ww / 2
            if b > .1: f = lay(f, t, ex + side * (1 - k) * 900 - side * 14 * p, H * .84 + (0 if side > 0 else 0), hgt * (1 + .5 * (1 - k)), 2.7 * side)
        return f
    return f
def tall_fit(X, p, side, hh, cy):
    f = np.zeros((H, W, 3), np.uint8); y0 = (H - hh) // 2; f[y0:y0 + hh] = cam(X, 1.03 + .09 * p, .5 + side * (.04 - .08 * p), cy, size=(W, hh)); return f
def island(x, name, side):
    """An island flying past, its name beside it."""
    def f(p, b, n):
        q = mix(p, out(p, 4), .6); f = cam(x(), 1.32 - .2 * q, .5 + side * (.10 - .16 * q), .52 - .05 * q, side * (1.6 - 1.6 * q)); f = grade(f, 'day')
        k = out(b / .4, 3); g = keep('lower', lambda: (np.clip((np.arange(H) - H * .55) / (H * .45), 0, 1) ** 1.3 * 175).astype(np.uint8)[:, None, None].repeat(W, 1).repeat(3, 2)); f = cv2.subtract(f, g)
        t = words(name.upper(), 130, 900, 10); hg = 190; ww = t.shape[1] * hg / t.shape[0]; return lay(f, t, (W * .05 + ww / 2 if side > 0 else W * .95 - ww / 2) - side * (1 - k) * 500 + side * 26 * p, H * .86, hg, alpha=clamp(k * 1.4))
    return f
def panels(items, step=1., tone='day'):
    """The crew: slanted panels that drop in one after the other, on the beat."""
    N_ = len(items)
    def f(p, b, n):
        f = np.zeros((H, W, 3), np.uint8); f[:] = INK; s = 110
        for i, (x, cx, cy, z) in enumerate(items):
            e = out((b - i * step) / .5, 4)
            if b < i * step: continue
            w = W / N_; q = np.array([[i * w + s / 2, 0], [(i + 1) * w + s / 2, 0], [(i + 1) * w - s / 2, H], [i * w - s / 2, H]], np.float32)
            if i == 0: q[0, 0] = -s; q[3, 0] = -s
            if i == N_ - 1: q[1, 0] = W + s; q[2, 0] = W + s
            dy = (-1 if i % 2 else 1) * H * (1 - e); x0, x1 = int(max(0, q[:, 0].min())), int(min(W, q[:, 0].max())); y = cam(x(), z * (1 + .05 * p), cx, cy, size=(x1 - x0, H)); m = np.zeros((H, x1 - x0), np.uint8); r = q.copy(); r[:, 0] -= x0; r[:, 1] += dy
            cv2.fillConvexPoly(m, r.astype(np.int32), 255, cv2.LINE_AA); y = np.roll(y, int(dy * .3), 0) if dy else y; cv2.copyTo(y, m, f[:, x0:x1])
            if i: cv2.line(f, (int(q[0, 0]), int(q[0, 1] + dy)), (int(q[3, 0]), int(q[3, 1] + dy)), GOLD, 9, cv2.LINE_AA)
        return grade(f, tone)
    return f

# ------------------------------------------------------------------ the pictures by what they show
P = lambda k: (lambda: plate(k)); S = lambda a, box, top=True: (lambda: strip(a, box, top)); Q = lambda k, box: (lambda: part(k, box))
wide, storm, boat, hush, tower, sunrise = P(2), P(136), P(74), P(155), P(184), S(117, (1400, 0, 2754, 478))
mara, hook_man, blade, masked, strong, scout, serpent, maker = S(19, (150, 0, 1350, 470)), S(19, (1850, 0, 2754, 420)), S(37, (0, 0, 1330, 400)), S(37, (1850, 0, 2754, 400)), S(39, (0, 0, 1300, 470)), S(45, (0, 0, 860, 350)), S(45, (700, 0, 2050, 330)), S(45, (1850, 0, 2754, 440))
hands, shade, healer, whale, falcon, boy, duel = S(57, (0, 0, 1150, 480)), S(57, (1950, 0, 2754, 340)), S(51, (1560, 0, 2754, 320)), S(117, (0, 0, 1420, 360)), S(71, (120, 100, 1250, 560), False), S(71, (1480, 100, 2754, 560), False), S(37, (0, 0, 2754, 390))
ships, plan, hook_boss, old_salt = (Q(94, (0, i / 4 + .004, 1, (i + 1) / 4 - .004)) for i in range(4)); captain, eye, cove, gate = (Q(120, (0, i / 4 + .004, 1, (i + 1) / 4 - .004)) for i in range(4))
archer = lambda: keep('archer', lambda: grow(cv2.imread(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/art/d-deadeye.jpg'))))
lieutenant, veteran, rogue, keeper = P(68), P(104), P(70), P(50)
ISLES = [(P(0), 'Bellhaven'), (P(142), 'Havenreach'), (P(28), 'Gatewatch'), (P(44), 'Stormbreak'), (P(144), 'Old Meridian'), (P(114), 'Ironharbor'), (P(60), 'Blackfin Isle'), (P(171), 'Driftwood Cay'), (P(24), 'Goldleaf'), (P(62), 'Windmill Isle'), (P(112), 'Firstlight'), (P(34), 'Whispering Isle'), (P(32), 'Hollowstone'), (P(182), 'Turtleback'), (P(100), 'Lantern Isle')]
isle = {n: x for x, n in ISLES}

# ------------------------------------------------------------------ special shots
def logo(f, k, y=.44, sub=1., alpha=1.):
    """The name of the game, k = its size."""
    seven, name = words('7', 330, 900), words('DEADLY SEAS', 210, 900, 8); h7, hn = 700 * k, 330 * k; gap = -70 * k; w7, wn = seven.shape[1] * h7 / seven.shape[0], name.shape[1] * hn / name.shape[0]; x = W / 2 - (w7 + wn + gap) / 2
    f = lay(f, seven, x + w7 / 2, H * y - 18 * k, h7, alpha=alpha); f = lay(f, name, x + w7 + gap + wn / 2, H * y, hn, alpha=alpha)
    if sub > 0:
        a = io(sub); f = lay(f, words('THE DAWNING SEA', 80, 700, 34, 'plain'), W / 2, H * y + 235 * k, 155 * k, alpha=a * alpha); l = int(430 * out(sub) * k)
        if alpha > .8:
            for s in (-1, 1): cv2.line(f, (W // 2, int(H * y + 160 * k)), (W // 2 + s * l, int(H * y + 160 * k)), GOLD, 3, cv2.LINE_AA)
    return f
def title_shot(p, b, n):
    f = cam(storm(), 1.35 - .22 * out(b / 3, 2) + .02 * p, .42, .5); f = rain(grade(f, 'night'), b * .375, .3); f = dim(f, .62); f = lines(f, b, .8 * (1 - out(b / 2)) + .12, inner=.6)
    if int(b * 9) in (13, 14, 37, 38): f = bolt(f, int(b * 9) // 13 % 3, (.2, .84, .7)[int(b * 9) // 13 % 3])
    pulse = .035 * max(0, 1 - (b % 1) * 3); k = 1 + 3.2 * (1 - out(b / .55, 3)) + pulse + .035 * p; f = logo(f, k, .46, (b - 2) / 1.2, clamp(b / .2)); f = embers(f, b * .375, .9); return shake(split(f, 22 * (1 - out(b / .9))), 26 * (1 - out(b / 1.4)), b)
def eye_opens(p, b, n):
    """The music stops. Black; then something opens its eye."""
    f = cam(eye(), 1.75 + .4 * p, .66, .36); o = io((b - .35) / .9); y, x = keep('grid1', lambda: np.mgrid[0:H, 0:W].astype(np.float32)); lid = np.abs(y - H * .5) < (H * .62 * o) * np.sqrt(np.clip(1 - ((x - W / 2) / (W * .56)) ** 2, 0, 1)) if o > 0 else np.zeros((H, W), bool)
    m = cv2.GaussianBlur(lid.astype(np.uint8) * 255, (0, 0), 9); return cv2.multiply(f, cv2.merge([m, m, m]), scale=1 / 255)
SUN = (.346, .652)         # where the sun stands in the painting
def sea_view(z, cx, cy, t, k): x = sunrise(); return rays(grade(cam(x, z, cx, cy), 'gold'), *seen(x, z, cx, cy, *SUN), t, k)
def at_sea(k): return lambda p, b, n: sea_view(1.05 + .12 * p, .42, .7, b * .4, k)
def dawn(p, b, n):
    """The captain looks out over the sea as the sun comes up."""
    f = sea_view(1.08 + .1 * p, .42, .7, b * .4, .55 + .5 * p); x = sunrise(); hx, hy = seen(x, 1.08 + .1 * p, .42, .7, .80 - .03 * p, .80); hh = H * (.30 + .05 * p); f = lay(f, cut('ship-striped-sail-three-master'), hx, hy - hh * .40, hh)
    f = lay(f, cut('character-cover-captain-back-view'), W * (.25 - .01 * p), H * (.80 - .03 * io(p)), H * (1.12 + .06 * p)); return embers(f, b * .375, .9)
def voyage(p, b, n):
    f = cam(gate(), 1.05 + .5 * io(p), .5, .6); f = grade(f, 'gold'); f = rays(f, W * .5, H * .52, b * .5, .7); return embers(f, b * .375, .8)
def ending(p, b, n):
    s = b * .375; f = dim(sea_view(1.22 + .05 * p, .346, .7, s * .8, .7 + .4 * np.exp(-s)), .62 + .2 * np.exp(-s)); f = lines(f, b, .8 * (1 - out(b / 3)), inner=.6); k = .98 + 1.4 * (1 - out(b / .6, 3)) + .02 * s / 7
    f = logo(f, k, .44, (b - 1.5) / 2, clamp(b / .15)); f = embers(f, s, 1); f = caption(f, 'YOUR VOYAGE BEGINS', clamp((s - 3.0) / 3.7), H - 170, 52) if s > 3 else f; f = shake(split(f, 20 * (1 - out(b / .9))), 22 * (1 - out(b / 2)), b); return dim(f, 1 - io((s - 5.4) / 1.5))
def with_words(shot, text, a=0., z=1.): return lambda p, b, n: caption(bars(shot(p, b, n), 118), text, (p - a) / (z - a))
ink = lambda i, x=.5: (lambda f, p, b: bolt(f, i, x) if int(b * 9) in (1, 2) or (b > 2 and int(b * 9) in (19, 20)) else f)
wet = lambda f, p, b: rain(f, b * .375, .35)
hot = lambda f, p, b: embers(f, b * .375, .9)
sun = lambda x, y, k=.6: (lambda f, p, b: rays(f, x * W, y * H, b * .4, k))
rush = lambda k=.4, x=.5, y=.5: (lambda f, p, b: lines(f, b, k, cx=x, cy=y))

# ------------------------------------------------------------------ the film: beats and a shot.  Bars of four beats; see compose.py for the music
SHOTS = [
    # a lone voice (letterbox)
    (8, with_words(push(wide, (1.02, 1.10), (.30, .5), (.62, .5), 'night', slam=False), 'SEVEN SEAS', .45, 1)),
    (8, with_words(at_sea(.4), 'ONE HORIZON', .2, 1)),
    (4, with_words(push(boat, (1.0, 1.1), (.5, .75), (.55, .30), 'night', hot, slam=False), '', 0)), (4, with_words(push(hush, (1.05, 1.18), (.4, .5), (.58, .45), 'night', slam=False), '', 0)),
    (4, with_words(figure(isle['Hollowstone'], 'character-lantern-pilgrim', 1.0, .60, .56, 'night', fx=hot, dark=.6, lines_=0), 'NO SAILOR STANDS ALONE', .1, 1)),
    (4, lambda p, b, n: flash(bars(rays(cam(tower(), 1.1 + .7 * p ** 2, .72, .28), W * .5, H * .42, b, .3 + 1.2 * p ** 2), 118 * (1 - io(p * 1.2 - .2))), clamp((b - 3.2) / .8) ** 2)),
    # the band comes in
    (8, title_shot),
    (4, push(captain, (1.6, 1.25), (.2, .4), (.32, .45), hit=.6, fx=rush(.35, .3, .4))), (2, push(ships, (1.2, 1.35), (.35, .5), (.45, .5), hit=.5, fx=wet)),
    (2, figure(isle['Blackfin Isle'], 'creature-reefstalker', 1.12, .52, .52, 'night', (700, -420), wet, rot=(14, 0))), (4, push(lieutenant, (1.55, 1.2), (.35, .3), (.55, .35), hit=.5, fx=rush(.3, .7, .3), tone='night')),
    (2, figure(isle['Stormbreak'], 'creature-remembrance-weaver', 1.15, .5, .55, 'night', (0, 500), wet)), (2, push(P(66), (1.0, 1.12), (.5, .75), (.5, .42), hit=.4, fx=wet)),
    (2, band(whale, h=.5)), (2, push(isle['Bellhaven'], (1.5, 1.15), (.3, .7), (.5, .5), hit=.3)), (2, push(gate, (1.0, 1.3), (.5, .5), (.5, .6), 'gold', sun(.5, .55), hit=.3)),
    (1, push(eye, (1.0, 1.1), hit=.3)), (1, push(eye, (1.7, 1.85), (.66, .38), (.66, .38), hit=.3, fx=rush(.5, .6))),
    # twelve disciplines
    (2, band(blade, 'BLADE MASTERY', 1)), (2, band(archer, 'DEADEYE', -1, cy=.3)), (2, band(strong, 'IRON BODY', 1)), (2, band(shade, 'SHADOW ARTS', -1, 'night')), (2, band(hands, 'HAND-TO-HAND', 1)), (2, band(scout, 'CREATURE HUNTER', -1, 'night')),
    (2, band(maker, 'INVENTOR', 1)), (2, band(healer, 'MEDICINE', -1)), (2, band(falcon, 'BEAST BOND', 1)), (2, band(Q(62, (.45, .5, 1, 1)), 'ACROBATICS', -1, cy=.36)), (2, band(Q(124, (.05, .0, 1, .6)), 'SPIRIT DISCIPLINE', 1, 'night', cy=.3)), (2, band(lieutenant, 'COMMAND', -1, cy=.3)),
    (8, panels([(rogue, .46, .3, 1.35), (lieutenant, .30, .30, 1.45), (veteran, .56, .30, 1.35), (keeper, .52, .3, 1.35)], 1.)),
    # the climb
    (4, push(isle['Firstlight'], (1.02, 1.16), (.35, .5), (.65, .4), 'gold', sun(.80, .27, .5), slam=False)), (4, push(isle['Hollowstone'], (1.02, 1.16), (.65, .5), (.4, .5), slam=False)),
    (4, push(P(138), (1.05, 1.35), (.5, .5), (.27, .35), 'night', hot, slam=False)), (4, push(P(140), (1.1, 1.3), (.45, .6), (.5, .35), 'gold', hot, slam=False)),
    (2, push(plan, (1.05, 1.15))), (2, push(old_salt, (1.15, 1.05))), (2, push(hook_boss, (1.05, 1.25), (.5, .5), (.45, .4), 'night')), (2, push(cove, (1.05, 1.2), tone='night')),
    (1, push(mara, (1.1, 1.2), (.35, .5), (.4, .5), hit=.2)), (1, push(hook_man, (1.1, 1.2), hit=.2)), (1, push(blade, (1.3, 1.5), (.45, .4), (.45, .4), hit=.2)), (1, push(masked, (1.1, 1.3), (.6, .5), (.6, .5), hit=.2)),
    (.5, push(shade, (1.3, 1.4), (.35, .4), (.35, .4))), (.5, push(strong, (1.4, 1.5), (.45, .3), (.45, .3))), (.5, push(hands, (1.4, 1.5), (.5, .25), (.5, .25))), (.5, push(scout, (1.3, 1.4), (.6, .4), (.6, .4))),
    (2, eye_opens),
    # the chorus: fifteen islands
    *[(2, island(x, n, 1 if i % 2 == 0 else -1)) for i, (x, n) in enumerate(ISLES)], (2, push(wide, (1.6, 1.1), (.5, .5), (.5, .5), 'gold', rush(.4), hit=.4)),
    (2, push(captain, (1.35, 1.15), (.25, .4), (.35, .4), hit=.5, fx=rush(.35, .3, .4))), (2, figure(sunrise, 'ship-striped-sail-three-master', 1.05, .52, .5, 'gold', (-600, 60), hot)), (2, push(rogue, (1.5, 1.2), (.6, .15), (.5, .3), hit=.4)), (2, push(boy, (1.2, 1.03), (.6, .5), (.45, .5), hit=.4)),
    (2, push(duel, (1.0, 1.25), (.2, .5), (.6, .5), hit=.4, fx=rush(.4))), (2, push(serpent, (1.2, 1.02), (.7, .5), (.5, .5), 'night', hit=.4, fx=wet)), (2, push(archer, (1.35, 1.1), (.4, .4), (.5, .5), hit=.4)), (2, push(Q(62, (.4, .3, 1, 1)), (1.05, 1.3), (.5, .5), (.6, .6), hit=.4, fx=rush(.3))),
    (2, push(strong, (1.3, 1.05), (.4, .4), (.5, .5), hit=.5, fx=rush(.4))), (2, push(shade, (1.25, 1.05), (.4, .5), (.5, .5), 'night', hit=.4)), (2, push(P(66), (1.25, 1.02), (.7, .4), (.5, .45), 'night', hit=.4, fx=wet)), (2, band(whale, '', -1, 'gold', h=.5)),
    (2, figure(isle['Whispering Isle'], 'creature-reefstalker', 1.2, .5, .54, 'night', (-700, -300), wet, True, rot=(-14, 0))), (2, push(hands, (1.3, 1.08), (.7, .4), (.5, .45), hit=.5, fx=rush(.5, .6, .4))), (2, push(lieutenant, (1.7, 1.4), (.35, .25), (.45, .3), hit=.4, tone='night')), (2, push(storm, (1.1, 1.4), (.4, .5), (.5, .45), hit=.4, fx=wet)),
    # the storm
    (4, push(storm, (1.05, 1.25), (.3, .5), (.6, .5), 'ink', lambda f, p, b: ink(0, .75)(wet(f, p, b), p, b), hit=.6)), (4, push(serpent, (1.05, 1.3), (.5, .5), (.75, .5), 'ink', lambda f, p, b: ink(1, .3)(wet(f, p, b), p, b), hit=.6)),
    (4, push(eye, (1.0, 1.8), (.45, .5), (.66, .38), 'ink', ink(2, .2), hit=.5)), (4, lambda p, b, n: flash(push(isle['Stormbreak'], (1.0, 1.6), (.4, .5), (.6, .25), 'ink', lambda f, p, b: ink(0, .5)(wet(f, p, b), p, b), hit=.4)(p, b, n), clamp((b - 3) / 1) ** 2)),
    # the last chorus: everyone, one to a beat
    *[(1, push(x, (1.28, 1.12), (cx, cy), (cx, cy), 'gold' if i % 2 else 'day', rush(.45, cx, cy), hit=.45)) for i, (x, cx, cy) in enumerate([(blade, .55, .4), (strong, .5, .4), (shade, .32, .4), (hands, .6, .4), (maker, .5, .4), (scout, .6, .4), (boy, .38, .5), (falcon, .5, .5), (mara, .4, .4), (rogue, .5, .22), (lieutenant, .4, .25), (veteran, .5, .25), (archer, .4, .4), (healer, .5, .5), (keeper, .5, .25), (captain, .3, .4)])],
    (4, panels([(blade, .51, .4, 1.02), (strong, .54, .4, 1.02), (shade, .27, .4, 1.02), (hands, .45, .3, 1.02), (maker, .57, .4, 1.02)], .5, 'gold')), (4, panels([(archer, .36, .3, 1.15), (boy, .27, .5, 1.02), (mara, .43, .3, 1.02), (lieutenant, .36, .25, 1.35), (scout, .57, .5, 1.02)], .5, 'gold')),
    (2, push(ships, (1.3, 1.1), (.6, .5), (.4, .5), 'gold', hit=.4)), (2, push(isle['Gatewatch'], (1.6, 1.3), (.75, .7), (.6, .6), 'gold', hit=.3)), (4, figure(isle['Old Meridian'], 'ship-striped-sail-three-master', 1.12, .55, .52, 'gold', (900, 40), hot)),
    (8, voyage), (8, dawn),
    (99, ending),
]
def frame(i):
    b = i / FPB; s = 0
    for n, f in SHOTS:
        if b < s + n - 1e-9: break
        s += n
    n = min(n, SEC * FPS / FPB - s); f_ = f((b - s) / n, b - s, n)
    if s >= 32 and b - s < .34 and s not in (126,) and 1 <= n < 90: f_ = flash(f_, (.5 if s in (32, 64, 128, 160, 192, 208, 256) else .16) * (1 - (b - s) / .34)); f_ = split(f_, 9 * (1 - (b - s) / .34)); 
    if s in (32, 128, 208, 256): f_ = flash(f_, 1 - out((b - s) / .8, 2))
    f_ = vignette(f_); return flash(f_, 1 - clamp(i / 40), (0, 0, 0)) if i < 40 else f_
def chunk(a):
    k, i0, i1 = a; f = f'{OUT}.{k:03d}.mkv'; pr = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '12', '-threads', '1', f], stdin=subprocess.PIPE)
    for i in range(i0, i1): pr.stdin.write(frame(i).tobytes())
    pr.stdin.close(); pr.wait(); 
    if len(_c) > 90: 
        for q in [q for q in _c if isinstance(q, (int, tuple)) and (isinstance(q, int) or q[0] in ('s', 'c', 'b', 'soft'))]: del _c[q]
    return f
if __name__ == '__main__':
    if OUT.endswith('.jpg'):
        beats = [float(x) for x in sys.argv[4:]]
        with get_context('fork').Pool(4) as pool: fs = pool.map(frame, [int(round(b * FPB)) for b in beats])
        c = 5; th = [cv2.resize(f, (480, 270), interpolation=cv2.INTER_AREA) for f in fs]
        for t, b in zip(th, beats): cv2.putText(t, f'{b:g}', (6, 20), 0, .6, (0, 255, 255), 2)
        th += [np.zeros((270, 480, 3), np.uint8)] * (-len(th) % c); cv2.imwrite(OUT, np.vstack([np.hstack(th[i:i + c]) for i in range(0, len(th), c)]))
    else:
        cuts = list(range(0, FRAMES, 72)) + [FRAMES]; jobs = [(k, a, b) for k, (a, b) in enumerate(zip(cuts, cuts[1:]))]
        with get_context('fork').Pool(4) as pool: fs = pool.map(chunk, jobs, 1)
        open(OUT + '.txt', 'w').write(''.join(f"file '{f}'\n" for f in fs))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', OUT + '.txt', '-c', 'copy', OUT + '.master.mkv'], check=True)
        for f in fs + [OUT + '.txt']: os.remove(f)
        print('now encode', OUT + '.master.mkv with', sys.argv[4])
