"""The close surfaces of the Dead Zone: fractured asphalt, broken rock, old concrete and rusted steel. All worked out here, no picture comes from elsewhere.

    python scripts/deadtextures.py [road rock concrete steel] [--masters <folder>] [--show <folder>]          needs numpy, scipy and Pillow

Each is made at 4096 x 4096 and repeats on all sides. The game gets smaller ones, world/terrain/dead-<name>.webp for a computer and -small for a phone:
side by side the colour, and how the surface leans with how high it lies (red along x, green along y, blue the height).
"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/../../world/terrain'; N = 4096
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rgb(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], 'f4') ** 2.2
mix = lambda a, b, k: a + (b - a) * k[..., None]
soft = lambda a, s: gaussian_filter(a, s, mode='wrap')
Y, X = (np.mgrid[0:N, 0:N] / N).astype('f4')

def noise(seed, low, high, power=1.3, stretch=(1, 1)):
    """Periodic noise with waves from low to high per side. Middle 0, spread 1"""
    f = np.fft.rfft2(np.random.default_rng(seed).standard_normal((N, N)).astype('f4')); ky = np.fft.fftfreq(N)[:, None] * N * stretch[1]; kx = np.fft.rfftfreq(N)[None] * N * stretch[0]; k = np.hypot(kx, ky)
    a = np.fft.irfft2(f * np.where((k >= low * .5) & (k > 0), 1 / np.maximum(k, low) ** power, 0) * np.exp(-(k / high) ** 2), s=(N, N)).astype('f4'); return (a - a.mean()) / a.std()

def cells(seed, n, warp=None, stretch=1., size=N):
    """n pieces: metres of nothing, the distance to the crack between the nearest two in parts of a piece, which piece, and the way from its middle"""
    r = np.random.default_rng(seed); p = r.random((n, 2)); wide = 1 / np.sqrt(n); q = np.concatenate([p + (i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)]); q = q[(np.abs(q - .5) < .5 + 4 * wide).all(1)]; who = (q % 1 * 1e6).round().astype('i8'); keys = {tuple(v): i for i, v in enumerate((p % 1 * 1e6).round().astype('i8'))}
    who = np.array([keys.get(tuple(v), 0) for v in who]); g = np.stack([X, Y], -1).reshape(-1, 2) if size == N else np.stack(np.meshgrid(np.arange(size) / size, np.arange(size) / size), -1).reshape(-1, 2).astype('f4')
    if warp is not None: g = g + np.stack([w.ravel() for w in warp], -1)
    s = np.array([1, stretch]); d, i = cKDTree(q * s).query(g * s, k=2, workers=4); mid = q[i]; edge = (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.linalg.norm((mid[:, 1] - mid[:, 0]) * s, axis=1)) / wide
    return edge.reshape(size, size).astype('f4'), who[i[:, 0]].reshape(size, size), ((g - mid[:, 0]) / wide).reshape(size, size, 2).astype('f4')
def per(seed, who, lo=0., hi=1.): return np.random.default_rng(seed).uniform(lo, hi, who.max() + 1).astype('f4')[who]
def facets(seed, n, lean, warp=None, stretch=1.):
    """Broken faces: each piece is a plane that leans its own way"""
    edge, who, at = cells(seed, n, warp, stretch); return at[..., 0] * per(seed + 1, who, -lean, lean) + at[..., 1] * per(seed + 2, who, -lean, lean) + per(seed + 3, who, -lean, lean) * .6, edge, who

def slopes(h, metres, most):
    """h in metres. What leans by "most" fills the whole range"""
    d = metres / N; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 / d; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 / d; k = 1 / np.sqrt(1 + gx * gx + gy * gy); return .5 + .5 * np.clip(gx * k / most, -1, 1), .5 + .5 * np.clip(gy * k / most, -1, 1)
def shade(h, metres, size):
    """How deep a place lies between its surroundings"""
    return np.clip(1 + (h - soft(h, size / metres * N)) * 1., 0, 2)

def road():
    """14 metres of a road that was laid sixty years ago and left for sixteen: plates with open cracks, patches like the skin of an alligator, holes down to the gravel, stones that look out of the worn tar"""
    M = 14.; wa, wb = noise(1, 3, 90) * .006, noise(2, 3, 90) * .006; big, who, at = cells(3, 26, (wa, wb)); fine, piece, _ = cells(5, 1900, (wa * .35, wb * .35)); mid, part, _ = cells(8, 240, (wa * .7, wb * .7))
    tired = smooth(.35, 1.25, noise(11, 2, 7)); torn = smooth(-.1, .9, noise(12, 2, 9))
    plate = per(21, who, -.028, .028) + at[..., 0] * per(22, who, -.022, .022) + at[..., 1] * per(23, who, -.022, .022)
    gap = smooth(.035, .008, big * (1 + .5 * noise(13, 20, 300))); split = smooth(.05, .012, mid) * smooth(.3, .75, per(24, part) * .55 + torn * .6); skin = smooth(.11, .03, fine) * tired
    # A hole is where whole pieces of the skin have gone
    hole = (per(25, piece) < tired * .95 - .28).astype('f4'); hole = np.maximum(hole, (per(26, part) < torn * .5 - .33).astype('f4')); hole = smooth(.25, .75, soft(hole, 7)); stones_, which, _ = cells(31, 5200, size=1024); stones_ = np.tile(smooth(0, .42, stones_), (4, 4)); which = np.tile(which, (4, 4)); grit = noise(32, 200, 1500, .4)
    gravel, lump, _ = cells(33, 2600, size=1024); gravel = np.tile(np.sqrt(np.clip(gravel, 0, .6) / .6), (4, 4)); lump = np.tile(lump, (4, 4)); worn = smooth(-.8, .9, noise(14, 3, 30) + .4 * noise(15, 40, 300))
    tar = plate + .0045 * stones_ * (.35 + .65 * worn) + .0006 * grit - .05 * gap - .03 * split - .016 * skin + .012 * noise(16, 2, 10); low = plate - .065 + .024 * gravel * per(34, lump, .5, 1.1) + .004 * grit + .012 * noise(17, 6, 30); h = tar * (1 - hole) + low * hole
    c = mix(rgb('#3c4247')[None, None], rgb('#6a7073')[None, None], np.clip(.38 + .2 * noise(41, 3, 40), 0, 1)); tone = np.array([rgb(v) for v in ('#8b8f90', '#5f6568', '#a29c92', '#4b5055', '#777a78', '#8a7f72')])[per(42, which, 0, 5.99).astype(int)]
    c = mix(c, tone, stones_ * worn * .72); c *= (.92 + .05 * grit)[..., None]; c *= (1 - .78 * np.maximum(gap, np.maximum(split * .9, skin * .8)))[..., None]; seal = smooth(.1, .07, np.abs(big - .02)) * (per(43, who) < .3); c = mix(c, rgb('#1c2024')[None, None], seal * .75 * (1 - gap))
    earth = np.array([rgb(v) for v in ('#5b5148', '#716a62', '#83796b', '#4a433c', '#6b6a67')])[per(44, lump, 0, 4.99).astype(int)] * (.35 + .75 * gravel)[..., None]; c = mix(c, earth, hole)
    moss = smooth(.5, 1.3, noise(45, 3, 60)) * np.maximum(smooth(.16, .03, big), hole * .55) * smooth(-.6, .6, grit); c = mix(c, rgb('#4b5430') * (.75 + .25 * grit)[..., None], moss * .8); h += moss * .006
    dust = smooth(.3, 1.6, noise(46, 2, 20) + .5 * noise(47, 60, 400)); c = mix(c, rgb('#5d554b')[None, None], dust * .4 * (1 - hole)); edge = soft(hole, 12); c *= (1 - .35 * smooth(.1, .5, edge) * (1 - hole))[..., None]
    return c, h, M, .55, .07

def rock():
    """9 metres of a cut slope: dark blocks along the beds, split across, with water marks and moss in the joints"""
    M = 9.; wa, wb = noise(101, 2, 9) * .01 + noise(99, 20, 200) * .0012, noise(102, 2, 9) * .01 + noise(98, 20, 200) * .0012; a, e1, w1 = facets(103, 30, .62, (wa, wb), 1.9); b, e2, w2 = facets(107, 300, .2, (wa, wb), 1.7); c_, e3, w3 = facets(111, 3000, .045, (wa, wb), 1.5); rough = noise(115, 60, 700, 1.1)
    crack = smooth(.05, .0, e1); small = smooth(.05, .0, e2) * smooth(.45, .9, per(117, w2)); hair = smooth(.08, .01, e3) * smooth(.7, 1, per(118, w3))
    h = a + b + c_ + .003 * rough - .1 * crack - .03 * small - .005 * hair + .03 * noise(119, 3, 20); deep = h - soft(h, 90)
    tone = per(120, w1, -.5, .5) * .5 + per(121, w2, -.5, .5) * .55 + per(122, w3, -.5, .5) * .3 + .22 * noise(123, 4, 200) + deep * 1.4; c = mix(rgb('#3a4044')[None, None], rgb('#848a8a')[None, None], np.clip(.42 + .55 * tone, 0, 1)); c = mix(c, rgb('#6e5b48')[None, None], smooth(.7, 1.6, noise(124, 3, 60)) * .5)
    c *= (1 - .7 * np.maximum(crack, small * .8))[..., None] * (1 - .35 * hair)[..., None]; wet = smooth(.5, 1.5, noise(125, 5, 120, 1.1, (1, 6))); c *= (1 - .38 * wet)[..., None]
    moss = smooth(.35, 1.2, noise(126, 3, 90)) * smooth(-.02, .05, deep + .03 * crack) * smooth(-1, .4, rough); c = mix(c, rgb('#56602f') * (.8 + .2 * rough)[..., None], moss * .75); pale = smooth(1.1, 1.9, noise(127, 20, 300)); c = mix(c, rgb('#a3a79c')[None, None], pale * .4); return c, h, M, .85, .6

def concrete():
    """6 metres of a wall that was cast between boards: joints, holes of the ties, black streaks, rust from the steel inside, places where its skin has come off"""
    M = 6.; lift = np.abs((Y * 2.5 + .004 * noise(201, 2, 20)) % 1 - .5) * 2; board = np.abs(Y * 15 % 1 - .5) * 2; rows = (Y * 15).astype(int) % 15; bay = np.abs(X * 2 % 1 - .5) * 2; seam = np.maximum(smooth(.985, .998, lift), smooth(.992, .999, bay)); fine, grain = noise(202, 120, 1400, .5), noise(203, 20, 700, .8, (.12, 1))
    spall = smooth(1.45, 1.6, noise(204, 4, 60) + .5 * smooth(.9, 1, lift)); crack = smooth(.018, .003, cells(205, 14, (noise(206, 3, 160) * .02, noise(207, 3, 160) * .02))[0]) * smooth(-.2, .5, noise(208, 2, 8)); stone, which, _ = cells(209, 3000, size=1024); stone = np.tile(smooth(0, .5, stone), (4, 4)); which = np.tile(which, (4, 4))
    tie = np.zeros((N, N), 'f4')
    for i in range(4):
        for j in range(5): d = np.hypot((X - (i + .5) / 4 + .5) % 1 - .5, (Y - (j + .5) / 5 + .5) % 1 - .5) * M; tie = np.maximum(tie, smooth(.034, .026, d))
    pits = smooth(2.1, 2.5, noise(210, 90, 500, .4)); h = .004 * np.random.default_rng(3).uniform(-1, 1, 15).astype('f4')[rows] - .005 * smooth(.9, 1, board) - .014 * seam - .03 * tie + .0012 * fine + .002 * grain - .02 * crack - .006 * pits + .012 * noise(211, 2, 10); h = h * (1 - spall) + (-.045 + .02 * stone + .002 * fine) * spall
    c = mix(rgb('#7b807e')[None, None], rgb('#b1b0a6')[None, None], np.clip(.45 + .22 * noise(212, 2, 30) + .1 * grain + np.random.default_rng(4).uniform(-.16, .16, 15).astype('f4')[rows], 0, 1)); c *= (.95 + .05 * fine)[..., None]
    run = .75 * noise(213, 5, 70, 1.4, (1, 7)) + .6 * noise(217, 3, 90, 1.2); below = smooth(0, 1, 1 - (Y * 2.5 % 1)); dirty = smooth(.2, 1.9, run + below * 1.1 - .2); c = mix(c, rgb('#2f3331')[None, None], dirty * .55 * np.clip(.75 + .3 * noise(218, 20, 900, .7), .2, 1.2)); rust = smooth(1.3, 2.3, noise(214, 6, 90, 1.3, (1, 8)) + .9 * soft(spall, 30)); c = mix(c, rgb('#7d4a2a')[None, None], rust * .7)
    c = mix(c, np.array([rgb(v) for v in ('#8d8a82', '#6f6f6c', '#a79f92', '#5c5e5d')])[per(215, which, 0, 3.99).astype(int)] * (.4 + .6 * stone)[..., None], spall); bar = spall * smooth(.05, .03, np.abs((X * 8 + .01 * fine) % 1 - .5)); c = mix(c, rgb('#6b3a20')[None, None], bar); h += bar * .03
    c *= (1 - .6 * np.maximum(seam * .8, np.maximum(crack, tie)))[..., None] * (1 - .4 * pits)[..., None] * (1 - .3 * smooth(.93, 1, board))[..., None]; moss = smooth(1., 1.9, noise(216, 3, 80) + .5 * seam); c = mix(c, rgb('#4f5a34')[None, None], moss * .6); return c, h, M, .5, .05

def steel():
    """3 metres of steel that was painted once: blisters, flakes, rust that runs down. Grey: the game gives the paint its colour. What is rust says the height"""
    M = 3.; patch = noise(301, 3, 260, 1.15); flake, who, _ = cells(302, 1500, (noise(303, 5, 200) * .006, noise(304, 5, 200) * .006)); rust = smooth(.15, .5, patch + per(305, who, -.45, .45)); edge = smooth(.1, .5, soft(rust, 4)) * (1 - rust); run = smooth(.9, 2, noise(306, 10, 600, 1., (1, 16)) + .5 * soft(rust, 40)); pit, fine = noise(307, 60, 900, .6), noise(308, 200, 1800, .3)
    h = .0016 * (1 - rust) + rust * .0009 * pit + .0002 * fine + .0008 * edge; paint = np.clip(.62 + .07 * noise(309, 2, 20) + .02 * fine, 0, 1)[..., None] * np.ones(3, 'f4'); paint = mix(paint, rgb('#8a5a38')[None, None] * 1.4, run * .7); paint *= (1 - .3 * smooth(.8, 1.9, noise(310, 6, 300, 1., (1, 9))))[..., None]
    old = mix(rgb('#4c2a1b')[None, None], rgb('#9a5a30')[None, None], np.clip(.42 + .2 * pit + .16 * noise(311, 8, 120), 0, 1)); old = mix(old, rgb('#24201e')[None, None], smooth(.8, 1.9, noise(312, 12, 200)) * .7); c = mix(paint, old, rust); c *= (1 - .45 * edge)[..., None]; return c, h, M, .35, None, rust

ALL = dict(road=(road, 2048, 1024), rock=(rock, 1536, 768), concrete=(concrete, 1024, 512), steel=(steel, 1024, 512)); option = lambda name: sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None
if __name__ == '__main__':
    for name in [v for v in sys.argv[1:] if v in ALL] or ALL:
        make, large, small = ALL[name]; c, h, metres, most, span, *own = make(); u, v = slopes(h, metres, most); high = own[0] if own else np.clip(.5 + h / span / 2, 0, 1); c = np.clip(c, 0, 1) ** (1 / 2.2); lean = np.stack([u, v, high], -1); whole = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1'))
        if option('--masters'): os.makedirs(option('--masters'), exist_ok=True); whole(c).save(f"{option('--masters')}/{name}-colour-4096.png"); whole(lean).save(f"{option('--masters')}/{name}-relief-4096.png")
        for size, end in ((large, ''), (small, '-small')):
            for a, kind, q in ((c, 'colour', 86), (lean, 'relief', 80)): f = f'{OUT}/dead-{name}-{kind}{end}.webp'; whole(a).resize((size, size), Image.LANCZOS).save(f, quality=q, method=5); print(os.path.basename(f), os.path.getsize(f) // 1024, 'KB')
        if option('--show'):
            n = np.stack([(u - .5) * 2 * most, (v - .5) * 2 * most], -1); up = np.sqrt(np.clip(1 - (n ** 2).sum(-1), .05, 1)); light = np.clip(-n[..., 0] * .62 - n[..., 1] * .5 + up * .6, 0, 1.4); whole(c * light[..., None] * 1.25).resize((1400, 1400), Image.LANCZOS).save(f"{option('--show')}/{name}.png")
