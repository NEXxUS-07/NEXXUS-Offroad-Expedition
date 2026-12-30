"""The ground of Japan close by: a road of trodden earth with stones in it, and the floor of the forest with moss, needles and maple leaves.
<python with numpy, scipy, pillow> scripts/japanground.py [picture]. Each picture is four metres wide and goes on at its edges.
Writes world/japan/{road,floor,paving,relief}.webp and the half as large ones for phones. relief: red, green = slope of the road, blue = height of the road"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, sobel
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/japan'
N = 2048; M = N / 4; r = np.random.default_rng(77); PI = np.pi
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
hexa = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], 'f4') / 255
K = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None]) * N / 4 + 1e-6          # Waves in a metre
def noise(size, seed, fall=1.6):
    """Like a cloud, goes on at the edges. size: metres of the largest spots, fall: how soft"""
    q = np.random.default_rng(seed).normal(size=(N, N)); a = np.fft.irfft2(np.fft.rfft2(q) * np.where(K < 1 / size, (K * size) ** 2, (K * size) ** -fall), (N, N)); lo, hi = np.quantile(a, (.02, .98)); return np.clip((a - lo) / (hi - lo), 0, 1).astype('f4')
GRAIN = [noise(.05, 91, 1.3), noise(.16, 92, 1.5), noise(.012, 93, .8)]
class Layer:
    """Height in metres and a colour"""
    def __init__(self, colour): self.h = np.zeros((N, N), 'f4'); self.c = colour
    def stamp(self, x, y, size, make):
        """make(u, v) with u, v in metres from the middle -> (height, cover 0..1, colour)"""
        n = int(size * M) + 2; j, i = np.mgrid[-n:n + 1, -n:n + 1]; cx, cy = int(x * M), int(y * M); h, k, c = make(i / M, j / M); J, I = (j + cy) % N, (i + cx) % N; old = self.h[J, I]; win = k * smooth(-.002, .002, h - old + .001); self.h[J, I] = old * (1 - win) + h * win; self.c[J, I] = self.c[J, I] * (1 - win[..., None]) + c * win[..., None]
def stone(size, flat, colours, sunk, mossy=0):
    """A stone in the ground: a crooked outline, worn edges, layers and grains in it"""
    n = r.integers(6, 10); a0 = np.sort(r.uniform(0, 2 * PI, n)); rad = r.uniform(.78, 1.12, n); turn = r.uniform(0, PI); long = r.uniform(.62, 1.); base = hexa(colours[r.integers(len(colours))]) * r.uniform(.8, 1.15); f = r.uniform(3, 9, 2); s = r.uniform(0, 9, 4); tilt = r.uniform(-.12, .12, 2)
    ox, oy = r.integers(0, N, 2)
    def make(u, v):
        J, I = ((u * M).astype(int) + ox) % N, ((v * M).astype(int) + oy) % N; g0, g1, g2 = (q[I, J] - .5 for q in GRAIN); x, y = u * np.cos(turn) + v * np.sin(turn), (-u * np.sin(turn) + v * np.cos(turn)) / long; a = np.arctan2(y, x) % (2 * PI); R = np.interp(a, np.r_[a0 - 2 * PI, a0, a0 + 2 * PI], np.tile(rad, 3)) * size; d = np.hypot(x, y) / R
        edge = np.clip(1 - d, 0, 1); q = g1 + g0 * .6; h = size * flat * np.minimum(1, (edge / .3)) ** .6 * (1 + q * .3) + (u * tilt[0] + v * tilt[1]) - sunk * size
        lit = .84 + .3 * g2 + .42 * q + .14 * smooth(.0, .4, edge); c = base * lit[..., None]
        if mossy: m = smooth(-.08, .16, g1 + g0 * .5) * mossy; c = c * (1 - m[..., None]) + np.array([.24, .33, .1]) * m[..., None]
        return h, (d < 1).astype('f4'), c
    return make
def sheet_leaf(kind):
    """One fallen leaf as a small picture: cover, light"""
    from japanleaves import Sheet, S
    s = Sheet()
    if kind == 'maple': s.star(S * .5, S * .56, -PI / 2, S * .44, 150, 128); s.line([(S * .5, S * .56), (S * .52, S * .86)], 14, 110)
    elif kind == 'bamboo': s.blade(S * .06, S * .5, 0, S * .88, S * .13, 160, 128, .06, .24)
    else: s.blade(S * .12, S * .5, 0, S * .74, S * .36, 150, 128, .05, .45)
    return [np.array(i.resize((160, 160), Image.LANCZOS), 'f4') / 255 for i in s.i[:2]]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); LEAVES = {k: sheet_leaf(k) for k in ('maple', 'bamboo', 'beech')}
def leaf(kind, size, colour, up):
    cover, light = LEAVES[kind]; turn = r.uniform(0, 2 * PI); curl = r.uniform(.05, .3); c = hexa(colour) * r.uniform(.72, 1.18)
    def make(u, v):
        x, y = (u * np.cos(turn) + v * np.sin(turn)) / size, (-u * np.sin(turn) + v * np.cos(turn)) / size; q = [(y + .5) * 159, (x + .5) * 159]; k = map_coordinates(cover, q, order=1); l = map_coordinates(light, q, order=1); rot = .8 + .3 * np.sin(x * 9 + turn) * np.sin(y * 7)
        return up + size * curl * (x * x + y * y) * 1.2, smooth(.4, .6, k), c * ((l * 1.35 + .1) * rot)[..., None]
    return make
def place(layer, count, make, reach):
    for _ in range(count): layer.stamp(r.uniform(0, 4), r.uniform(0, 4), reach, make())
def occlusion(h):
    """What lies low between other things is dark"""
    out = np.zeros_like(h)
    for s, w in ((3, 1.), (9, 1.), (26, .8)): out += w * np.clip((gaussian_filter(h, s, mode='wrap') - h) / (s / M * .55), -.5, 1)
    return np.clip(1 - out * .42, .28, 1.12)
RED, OLD = ['#b8301e', '#d24a22', '#a5261c', '#e0762e', '#c43a20'], ['#8a5630', '#6d4428', '#a87a3e', '#7a5a34']
GREY = ['#77736a', '#8b867b', '#66645e', '#948a7a', '#5c5d5a']

def road():
    big, mid, fine = noise(1.6, 1), noise(.4, 2, 1.4), noise(.05, 3, .9); c = hexa('#5a3a26') * (1 - big[..., None]) + hexa('#7d5638') * big[..., None]; c = c * (.72 + .34 * mid + .26 * fine)[..., None]; a = Layer(c); a.h = big * .05 + mid * .026 + fine * .008
    # Clods, thrown out by tyres and dried
    for n, lo, hi in ((900, .006, .015), (90, .015, .034)):
        def clod():
            s = r.uniform(lo, hi); p, w = r.uniform(0, 7, 4), r.uniform(.05, .16, 4); long = r.uniform(.6, 1); b = hexa(['#6a472f', '#744f35', '#583824'][r.integers(3)]) * r.uniform(.85, 1.12)
            def make(u, v): g = np.arctan2(v, u); d = np.hypot(u, v / long) / s * (1 + sum(w[n] * np.sin(g * (n + 1) + p[n]) for n in range(4))); q = np.clip(1 - d * d, 0, 1); return .052 + s * .45 * np.sqrt(q), smooth(1, .8, d), b * (.84 + .22 * q)[..., None]
            return make
        place(a, n, clod, hi * 1.3)
    def small(): s = r.uniform(.006, .022); return lift(stone(s, .7, GREY, .1), .058)
    def lift(make, up): return lambda u, v: (lambda h, k, c: (h + up, k, c))(*make(u, v))
    place(a, 1500, small, .03); place(a, 70, lambda: lift(stone(r.uniform(.03, .06), .42, GREY, .12), .05), .07); place(a, 15, lambda: lift(stone(r.uniform(.09, .19), .2, GREY, .06, .25), .05), .22)
    place(a, 80, lambda: leaf('maple', r.uniform(.07, .115), RED[r.integers(5)], .088), .08); place(a, 60, lambda: leaf(['beech', 'bamboo'][r.integers(2)], r.uniform(.06, .12), OLD[r.integers(4)], .084), .08)
    return a
def floor():
    big, mid, fine = noise(1.4, 11), noise(.3, 12, 1.3), noise(.03, 13, .8); m = smooth(.42, .6, big * .7 + mid * .4)[..., None]; earth = (hexa('#3b2a1c') * (1 - mid[..., None]) + hexa('#5e452c') * mid[..., None]) * (.7 + .5 * fine[..., None]); moss = (hexa('#3c5420') * (1 - mid[..., None]) + hexa('#6f8530') * mid[..., None]) * (.6 + .5 * fine[..., None])
    a = Layer(earth * (1 - m) + moss * m); a.h = big * .06 + mid * .02 + fine * .009 + m[..., 0] * (.02 + fine * .006)
    # Needles and thin twigs, then leaves one over the other
    im = Image.new('L', (N, N), 0); d = ImageDraw.Draw(im); t = Image.new('L', (N, N), 0); e = ImageDraw.Draw(t)
    for _ in range(9000):
        x, y, g, l, b = r.uniform(0, N), r.uniform(0, N), r.uniform(0, 2 * PI), r.uniform(12, 46), int(r.uniform(90, 255))
        for dx in (-N, 0, N):
            for dy in (-N, 0, N):
                if -60 < x + dx < N + 60 and -60 < y + dy < N + 60: e.line([(x + dx, y + dy), (x + dx + np.cos(g) * l, y + dy + np.sin(g) * l)], fill=b, width=1 if l < 34 else 2 if l < 44 else 4)
    k = np.array(t, 'f4') / 255; on = (k > .2)[..., None]; a.c = np.where(on, (hexa('#5a3420') + (hexa('#b08a58') - hexa('#5a3420')) * k[..., None]), a.c); a.h += np.where(k > .2, .008, 0)
    place(a, 60, lambda: stone(r.uniform(.025, .08), .55, GREY, -.6, .8), .1); place(a, 330, lambda: leaf(['beech', 'bamboo'][r.integers(2)], r.uniform(.06, .12), OLD[r.integers(4)], .092), .08); place(a, 260, lambda: leaf('maple', r.uniform(.07, .115), (RED + OLD)[r.integers(9)], .1), .08); return a
def paving():
    """Fitted stones with moss in the joints: old streets, wet rock and cut banks"""
    from scipy.spatial import cKDTree
    pts = []
    while len(pts) < 74:
        q = r.uniform(0, 4, 2)
        if all(np.hypot(*((q - o + 2) % 4 - 2)) > .36 for o in pts): pts.append(q)
    pts = np.array(pts); every = np.concatenate([pts + (i, j) for i in (-4, 0, 4) for j in (-4, 0, 4)]); y, x = np.mgrid[0:N, 0:N] / M; bend = [(noise(.5, s, 1.5) - .5) * .17 for s in (31, 32)]
    d, i = cKDTree(every).query(np.stack([(x + bend[0]).ravel(), (y + bend[1]).ravel()], 1), k=2); gap = ((d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.linalg.norm(every[i[:, 1]] - every[i[:, 0]], axis=1))).reshape(N, N); who = i[:, 0].reshape(N, N) % len(pts)
    base = np.array([hexa(GREY[k % 5]) * v for k, v in zip(r.integers(0, 5, len(pts)), r.uniform(.75, 1.2, len(pts)))])[who]; fine, mid = noise(.03, 33, .9), noise(.25, 34, 1.3); up = r.uniform(-.012, .014, len(pts))[who]; k = smooth(.008, .05, gap)
    stone_ = base * (.62 + .36 * fine + .34 * mid)[..., None]; moss = (hexa('#36491d') * (1 - mid[..., None]) + hexa('#75893a') * mid[..., None]) * (.6 + .55 * fine[..., None]); green = np.clip(1 - k + smooth(.62, .82, mid) * .8, 0, 1)[..., None]
    a = Layer(stone_ * (1 - green) + moss * green); a.h = k * .045 + up * k + fine * .006 + mid * .012
    place(a, 26, lambda: leaf('maple', r.uniform(.07, .115), RED[r.integers(5)], .085), .08); place(a, 40, lambda: leaf(['beech', 'bamboo'][r.integers(2)], r.uniform(.06, .12), OLD[r.integers(4)], .08), .08); return a
def save(name, rgb, q=80):
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype('u1')); im.save(f'{OUT}/{name}.webp', quality=q, method=6); im.resize((N // 2, N // 2), Image.LANCZOS).save(f'{OUT}/{name}-small.webp', quality=q - 4, method=6); print(name, os.path.getsize(f'{OUT}/{name}.webp') >> 10, os.path.getsize(f'{OUT}/{name}-small.webp') >> 10, 'KB')
slope = lambda h: [np.clip(sobel(h, axis, mode='wrap') / 8 * M * .34 + .5, 0, 1) for axis in (1, 0)]
if __name__ == '__main__':
    a, b = road(), floor(); ca, cb = (np.clip(x.c * occlusion(x.h)[..., None], 0, 1) for x in (a, b)); save('road', ca); save('floor', cb)
    c = paving(); save('paving', np.clip(c.c * occlusion(c.h)[..., None], 0, 1))
    lo, hi = np.quantile(a.h, (.01, .995)); save('relief', np.dstack([*slope(gaussian_filter(a.h, .8, mode='wrap')), (a.h - lo) / (hi - lo)]), 84)
    if len(sys.argv) > 1:
        out = []
        for x, c in ((c, c.c), (b, cb)):
            gx, gy = [sobel(x.h, k, mode='wrap') / 8 * M for k in (1, 0)]; n = np.dstack([-gx, -gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2)[..., None]; l = np.clip(n @ (np.array([-.6, -.45, .66]) / 1.0), 0, 1); out.append(np.clip(c * (l * 1.5 + .28)[..., None], 0, 1))
        Image.fromarray((np.hstack(out) * 255).astype('u1')).resize((2048, 1024), Image.LANCZOS).save(sys.argv[1])
