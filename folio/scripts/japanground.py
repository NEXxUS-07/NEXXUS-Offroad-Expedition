"""The painted ground of Japan: a road of trodden earth with flat stones in it, a meadow, old paving and a cliff, all with their light laid on in three tones.
<python with numpy, scipy, pillow> scripts/japanground.py [--draft] [road floor paving cliff]. Each picture is 5.6 metres wide and goes on at its edges. The masters are
4096 points wide, what the game loads is a half of that, a quarter for phones. Writes world/japan/{road,floor,paving,cliff}.webp. The fourth channel of the road is its height"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, uniform_filter
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/japan'
N = 2048 if '--draft' in sys.argv else 4096; WIDE = 5.6; M = N / WIDE; r = np.random.default_rng(77); PI = np.pi
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
hexa = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], 'f4') / 255
K = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None]) * M + 1e-6          # Waves in a metre
def noise(size, seed, fall=1.6, long=(1, 1)):
    """Like a cloud, goes on at the edges. size: metres of the largest spots, fall: how soft"""
    k = K if long == (1, 1) else np.hypot(np.fft.fftfreq(N)[:, None] * long[1], np.fft.rfftfreq(N)[None] * long[0]) * M + 1e-6
    # The same picture at every size of the master
    q = np.random.default_rng(seed); a = np.fft.rfft2(q.normal(size=(1024, 1024))); b = np.zeros((N, N // 2 + 1), 'c16'); b[:512, :513] = a[:512]; b[-512:, :513] = a[-512:]
    a = np.fft.irfft2(b * np.where(k < 1 / size, (k * size) ** 2, (k * size) ** -fall), (N, N)); lo, hi = np.quantile(a[::4, ::4], (.02, .98)); return np.clip((a - lo) / (hi - lo), 0, 1).astype('f4')
def tones(t, soft=.06): return .34 * smooth(.3 - soft, .3 + soft, t) + .33 * smooth(.52 - soft, .52 + soft, t) + .33 * smooth(.74 - soft, .74 + soft, t)
def daub(a, size):
    """Flat dabs with firm edges, as in japansky.py"""
    q = max(1, int(size * M)); best = low = None; g = a[..., :3] @ np.array([.3, .6, .1], 'f4')
    for dy in (-1, 1):
        for dx in (-1, 1):
            s = (dy * (q // 2 + 1), dx * (q // 2 + 1)); m = np.roll(uniform_filter(g, q + 1, mode='wrap'), s, (0, 1)); v = np.roll(uniform_filter(g * g, q + 1, mode='wrap'), s, (0, 1)) - m * m; c = np.roll(uniform_filter(a, (q + 1, q + 1, 1), mode='wrap'), s, (0, 1))
            if low is None: low, best = v, c
            else: k = v < low; low = np.where(k, v, low); best = np.where(k[..., None], c, best)
    return best
def lit(h, steep, soft=.0015):
    """Light from the upper left, 0..1, and the dark of the joints"""
    h = gaussian_filter(h, soft * M, mode='wrap'); gx, gy = [(np.roll(h, -1, k) - np.roll(h, 1, k)) * M / 2 for k in (1, 0)]; l = (gx * .62 + gy * .7) * steep; l = .56 + l / np.sqrt(1 + (gx * gx + gy * gy) * steep * steep) * .62
    deep = sum(w * np.clip((gaussian_filter(h, s * M, mode='wrap') - h) / (s * .8), 0, 1) for s, w in ((.006, .5), (.02, .6), (.06, .5))); return l, np.clip(deep, 0, 1)
class Layer:
    """Height in metres and a colour"""
    def __init__(self, colour): self.h = np.zeros((N, N), 'f4'); self.c = np.broadcast_to(np.asarray(colour, 'f4'), (N, N, 3)).copy()
    def stamp(self, x, y, size, make):
        """make(u, v) with u, v in metres from the middle -> (height, cover 0..1, colour)"""
        n = int(size * M) + 2; j, i = np.mgrid[-n:n + 1, -n:n + 1]; cx, cy = int(x * M), int(y * M); h, k, c = make(i / M, j / M); J, I = (j + cy) % N, (i + cx) % N; old = self.h[J, I]; win = k * smooth(-.002, .002, h - old + .001); self.h[J, I] = old * (1 - win) + h * win; self.c[J, I] = self.c[J, I] * (1 - win[..., None]) + c * win[..., None]
    def scatter(self, count, make, reach):
        for _ in range(count): self.stamp(r.uniform(0, WIDE), r.uniform(0, WIDE), reach, make())
GRAIN = [noise(.09, 91, 2.8), noise(.3, 92, 3.)]
STONES = ['#8e97a3', '#a3a7a9', '#7a8594', '#a89f93', '#8a8f8c', '#96a3ab']
def stone(size, flat, colours=STONES, up=0., mossy=0., many=(6, 10)):
    """A stone in the ground: a crooked outline, a worn top that is nearly flat, a round edge"""
    n = r.integers(*many); a0 = np.sort(r.uniform(0, 2 * PI, n)); rad = r.uniform(.78, 1.12, n); turn = r.uniform(0, PI); long = r.uniform(.6, 1.); base = hexa(colours[r.integers(len(colours))]) * r.uniform(.88, 1.12); tilt = r.uniform(-.09, .09, 2); ox, oy = r.integers(0, N, 2)
    def make(u, v):
        J, I = ((v * M).astype(int) + oy) % N, ((u * M).astype(int) + ox) % N; g0, g1 = (q[J, I] - .5 for q in GRAIN); x, y = u * np.cos(turn) + v * np.sin(turn), (-u * np.sin(turn) + v * np.cos(turn)) / long; a = np.arctan2(y, x) % (2 * PI); d = np.hypot(x, y) / (np.interp(a, np.r_[a0 - 2 * PI, a0, a0 + 2 * PI], np.tile(rad, 3)) * size) + g0 * .06
        edge = np.clip(1 - d, 0, 1); h = size * flat * np.minimum(1, edge / .26) ** .55 * (1 + g1 * .45 + g0 * .16) + u * tilt[0] + v * tilt[1] + up; c = base * (1 + g1 * .22)[..., None]
        if mossy: m = smooth(-.06, .1, g1 + .1 * (1 - np.minimum(1, edge / .3))) * mossy; c = c * (1 - m[..., None]) + hexa('#7ea83a') * m[..., None]; h = h + m * .008
        return h, smooth(1.0, .97, d), c
    return make
def sheet_leaf(kind):
    """One fallen leaf as a small picture: cover, light"""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from japanleaves import Sheet, S
    s = Sheet()
    if kind == 'maple': s.star(S * .5, S * .56, -PI / 2, S * .44, 150, 128); s.line([(S * .5, S * .56), (S * .52, S * .86)], 14, 110)
    else: s.blade(S * .12, S * .5, 0, S * .74, S * .36, 150, 128, .05, .45)
    return [np.array(i.resize((192, 192), Image.LANCZOS), 'f4') / 255 for i in s.i[:2]]
LEAVES = {k: sheet_leaf(k) for k in ('maple', 'beech')}
def leaf(kind, size, colour, up):
    cover, light = LEAVES[kind]; turn = r.uniform(0, 2 * PI); c = hexa(colour) * r.uniform(.85, 1.15)
    def make(u, v): x, y = (u * np.cos(turn) + v * np.sin(turn)) / size, (-u * np.sin(turn) + v * np.cos(turn)) / size; q = [(y + .5) * 191, (x + .5) * 191]; return up + size * .1 * (x * x + y * y), smooth(.4, .6, map_coordinates(cover, q, order=1)), c * (.62 + .62 * map_coordinates(light, q, order=1))[..., None]
    return make
RED = ['#e0301f', '#f0512c', '#c92420', '#f27a35']

def road():
    """Warm mud with the tracks of a thousand carts, and large flat stones that look out of it"""
    big, mid, fine = noise(1.5, 1, 3.), noise(.4, 2, 2.8), noise(.09, 3, 2.6); c = hexa('#5c4a3e') * (1 - big[..., None]) + hexa('#8f7760') * big[..., None]; c = c * (.86 + .26 * mid + .08 * fine)[..., None]; a = Layer(c); a.h = big * .05 + mid * .04 + fine * .012
    a.scatter(58, lambda: stone(r.uniform(.2, .44), .13, up=.035), .52); a.scatter(60, lambda: stone(r.uniform(.07, .15), .26, up=.035), .19); a.scatter(110, lambda: stone(r.uniform(.02, .05), .45, up=.05), .06)
    a.scatter(16, lambda: leaf('maple', r.uniform(.09, .15), RED[r.integers(4)], .115), .11); l, deep = lit(a.h, 1.7); return a, l, deep, 1.2
def paving():
    """Round-worn stones, one beside the other, with mud and moss in the joints"""
    from scipy.spatial import cKDTree
    pts = []
    while len(pts) < 118:
        q = r.uniform(0, WIDE, 2)
        if all(np.hypot(*((q - o + WIDE / 2) % WIDE - WIDE / 2)) > .4 for o in pts): pts.append(q)
    pts = np.array(pts); every = np.concatenate([pts + (i, j) for i in (-WIDE, 0, WIDE) for j in (-WIDE, 0, WIDE)]); y, x = np.mgrid[0:N, 0:N] / M; bend = [(noise(.45, s, 3.) - .5) * .13 for s in (31, 32)]
    d, i = cKDTree(every).query(np.stack([(x + bend[0]).ravel(), (y + bend[1]).ravel()], 1), k=2); gap = ((d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.linalg.norm(every[i[:, 1]] - every[i[:, 0]], axis=1))).reshape(N, N); who = i[:, 0].reshape(N, N) % len(pts)
    base = np.array([hexa(STONES[k % 6]) * v for k, v in zip(r.integers(0, 6, len(pts)), r.uniform(.88, 1.14, len(pts)))])[who]; fine, mid = noise(.07, 33, 2.6), noise(.22, 34, 2.8); up = r.uniform(-.012, .014, len(pts))[who]; k = smooth(.02, .085, gap)
    joint = (hexa('#6a4a34') * (1 - mid[..., None]) + hexa('#6f9436') * mid[..., None]) * (.8 + .3 * fine[..., None]); green = (1 - smooth(.022, .034, gap))[..., None]; a = Layer(base * (.9 + .22 * mid)[..., None] * (1 - green) + joint * green); a.h = k ** .6 * .05 + up * k + fine * .004 + mid * .034 * k
    a.scatter(14, lambda: leaf('maple', r.uniform(.09, .15), RED[r.integers(4)], .1), .11); l, deep = lit(a.h, 1.7); return a, l, deep, 1.1
def floor():
    """A meadow from above: thousands of short strokes, dark below, bright on top"""
    from PIL import ImageFilter
    big, mid = noise(1.8, 11), noise(.5, 12, 1.5); base = hexa('#2c7a34') * (1 - mid[..., None]) + hexa('#4a9c33') * mid[..., None]; im = Image.fromarray((base * 255).astype('u1')); d = ImageDraw.Draw(im); q = np.random.default_rng(5); tuft = q.uniform(0, WIDE, (2300, 2)); lean = q.uniform(0, 2 * PI, 2300)
    look = lambda a, x, y: a[int(y * M) % N, int(x * M) % N]
    for step, (count, colours, lo, hi, thick) in enumerate(((9000, ['#2f8433', '#3b9333', '#24704a'], .07, .15, .013), (11000, ['#55aa34', '#6abb38', '#459c36'], .06, .14, .011), (8000, ['#8fd03c', '#a6dd45', '#79c43a'], .05, .12, .009), (1700, ['#c8ea62', '#b8e552'], .04, .09, .007))):
        for _ in range(count):
            k = q.integers(2300); x, y = tuft[k] + q.normal(0, .06, 2); a = lean[k] + q.normal(0, .55); l = q.uniform(lo, hi)
            if step > 1 and look(big, x, y) * .6 + look(mid, x, y) * .5 < q.uniform(.2, .75): continue
            c = tuple(int(v * 255) for v in (hexa(colours[q.integers(len(colours))]) * q.uniform(.92, 1.08)).clip(0, 1)); e = a + q.uniform(-.5, .5); w = q.uniform(.7, 1.2) * thick; m = (x + np.cos(a) * l * .55, y + np.sin(a) * l * .55); t = (m[0] + np.cos(e) * l * .45, m[1] + np.sin(e) * l * .45); s = (-np.sin(a) * w / 2, np.cos(a) * w / 2)
            for dx in (-WIDE, 0, WIDE):
                for dy in (-WIDE, 0, WIDE):
                    if -.2 < x + dx < WIDE + .2 and -.2 < y + dy < WIDE + .2: d.polygon([((px + dx) * M, (py + dy) * M) for px, py in ((x - s[0], y - s[1]), (m[0] - s[0], m[1] - s[1]), t, (m[0] + s[0], m[1] + s[1]), (x + s[0], y + s[1]))], fill=c)
    a = Layer(np.array(im, 'f4') / 255); g = a.c @ np.array([.3, .6, .1], 'f4'); a.h = g * .05
    a.scatter(10, lambda: leaf('maple', r.uniform(.08, .13), RED[r.integers(4)], .1), .1); return a, np.full((N, N), .62, 'f4') + (g - g.mean()) * .5, np.zeros((N, N), 'f4'), 1.
def cliff():
    """Large broken faces one over the other with grass on every ledge. Up is up in this one"""
    wide, tall = noise(2.4, 51, 3., (1., 1.3)), noise(1.1, 52, 3., (1.9, .8)); face = noise(.62, 53, 3., (1.6, .7)); fine = noise(.12, 54, 2.4); h = wide * .5 + tall * .3; steps = 5; t = h / h.max() * steps; f = t % 1; bed = (np.floor(t) + smooth(.12, .5, f)) / steps; crack = np.abs(noise(1.1, 55, 2.6, (1.8, .6)) - .5); a_h = bed * .5 + face * .3 + fine * .012 - .07 * smooth(.035, .0, crack)
    big = noise(2.4, 56)[..., None]; c = (hexa('#5f7788') * (1 - big) + hexa('#93a0a0') * big) * (.86 + .28 * face)[..., None]; a = Layer(c); a.h = a_h; l, deep = lit(a.h, .9, .004)
    up = (np.roll(gaussian_filter(a.h, .012 * M, mode='wrap'), -int(.03 * M), 0) - np.roll(gaussian_filter(a.h, .012 * M, mode='wrap'), int(.03 * M), 0)); m = smooth(.02, .05, up + (fine - .5) * .04 + (tall - .5) * .05); grass = (hexa('#2f8040') * (1 - fine[..., None]) + hexa('#a3d046') * fine[..., None]); a.c = a.c * (1 - m[..., None]) + grass * m[..., None]; return a, l + m * .12, deep, 1.05
SMALL = ('cliff', 'paving')         # Seen on a few places only
def save(name, a, light, deep, bright):
    t = tones(light, .1)[..., None]; c = a.c * (np.array([.5, .56, .68], 'f4') * (1 - t) + np.array([1.12, 1.07, .96], 'f4') * t) * (1 - deep[..., None] * np.array([.62, .58, .48], 'f4')) * bright; c = daub(np.clip(c, 0, 1).astype('f4'), .008 if name != 'floor' else .002)
    if name == 'road': lo, hi = np.quantile(a.h[::4, ::4], (.01, .995)); c = np.dstack([c, .02 + .98 * np.clip((gaussian_filter(a.h, .004 * M, mode='wrap') - lo) / (hi - lo), 0, 1)])
    im = Image.fromarray((np.clip(c, 0, 1) * 255 + .5).astype('u1')); sizes = []
    for size, end, q in ((1024 if name in SMALL else 2048, '', 82), (512 if name in SMALL else 1024, '-small', 80)): im.resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}{end}.webp', quality=q, method=6, exact=True); sizes.append(os.path.getsize(f'{OUT}/{name}{end}.webp') >> 10)
    print(name, 'master', im.size, 'files', sizes, 'KB', flush=True)
if __name__ == '__main__':
    want = [a for a in sys.argv[1:] if not a.startswith('-')] or ['road', 'floor', 'paving', 'cliff']
    for name in want: save(name, *globals()[name]())
