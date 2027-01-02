"""Builds Dead Zone, the sixth map of the off-road game: seventeen kilometres through Veyra, a made-up valley that was left one night sixteen years ago.
From the weighbridge on the rim down through a black wood, under a broken railway, through a flooded town and up a canyon to the last bus stop.
It is the next ring of the map, around Japan as that lies around Red Rock, with a narrow channel between the two and an old railway bridge over it, see
VIADUCT in sources/data/lands.js. The road goes round on the inner side and comes back on the outer one. No real place looks like this and none is meant.

    python scripts/deadzone.py [--show <folder>]          needs numpy, scipy and Pillow

Writes world/deadzone/heights.bin (1801 x 1801 uint16, row = z, height + 10 metres, x 220), trail.png, soils.png, sources/data/deadzone.json and
deadzoneTrail.json. x and z are turned round in the game, like those of the other lands. "ways" have as many points as the part of the trail they go around.
"""
import json, os, re, sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates, maximum_filter1d, zoom
from scipy.interpolate import CubicSpline, RBFInterpolator
from offroad import Shape, smooth, width

HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world/deadzone'; DATA = f'{HERE}/../sources/data'
LONG, SIZE, R, UNIT = 17000, 3600., 1801, 220
N = 3600; PX = N / SIZE; HALF = SIZE / 2
line_ = ((np.arange(N) + .5) / PX - HALF).astype('f4'); X, Z = np.meshgrid(line_, line_)
def noise(cell, seed, n=N):
    r = np.random.default_rng(seed); k = int(SIZE / cell) + 4
    return np.clip(zoom(r.random((k, k)).astype('f4'), n / (k - 3), order=3)[:n, :n], 0, 1)
def value_at(a, x, z): return float(a[int(np.clip((z + HALF) * PX, 0, N - 1)), int(np.clip((x + HALF) * PX, 0, N - 1))])

# ---------------------------------------------------------------------------------------------------------------------------------- The way
# The outer coast of Japan, as the game knows it. In this file x and z are turned round, so its angles are too
SHORE = np.array(json.loads(re.search(r'SHORE = (\[.*?\])', open(f'{DATA}/japanCoast.js').read()).group(1)), float)
def shore(a): k = (np.degrees(a) + 180) / 5 % 72; i = np.floor(k).astype(int) % 72; return SHORE[i] * (1 - k % 1) + SHORE[(i + 1) % 72] * (k % 1)
CHANNEL, INNER, OUTER, WIDE = 45, 112, 352, 528         # Metres from there to its own coast, to the two halves of the road, and to the other coast
DOOR = (-36., 1240., 50.5)                                # Where the bridge ends
FIRST, TURN, BACK = 98., 385., 110.                       # Degrees where the road begins, where it turns, and where it ends
calm_shore = gaussian_filter1d(shore(np.radians(np.arange(0, 360, .5))), 20, mode='wrap')
def round_(deg, far): a = np.radians(deg); r = np.interp(deg % 360, np.arange(0, 360, .5), calm_shore) + CHANNEL + far; return np.array([np.cos(a) * r, np.sin(a) * r])
def walk(seed=7):
    """Out on the inner side, back on the outer one. No two bends alike"""
    r = np.random.default_rng(seed); out = []; side = 1
    for far, a, b in ((INNER, FIRST, TURN), (OUTER, TURN, BACK)):
        way = np.sign(b - a); q = a; out.append(tuple(round_(q, far))); q += way * 4.5
        while (b - q) * way > 5: out.append(tuple(round_(q, far + side * r.choice([12, 24, 36, 46], p=[.2, .3, .3, .2])))); side = -side; q += way * np.degrees(r.uniform(112, 185) / (1180 + CHANNEL + far))
        out.append(tuple(round_(b, far)))
        if far == INNER: out += [tuple(round_(TURN + d, INNER + (OUTER - INNER) * k)) for d, k in ((3.2, .12), (5.1, .36), (5.1, .64), (3.2, .88))]
    return out
p = np.array(walk(), float); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); q_ = CubicSpline(s, p)(np.arange(0, s[-1], .5)); s_ = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q_, axis=0).T))])
# Its bends grow until it is exactly as long as it says
middle_ = gaussian_filter1d(q_, 210, axis=0, mode='nearest')
def pushed(k):
    ends = smooth(80, 260, s_) * (1 - smooth(s_[-1] - 260, s_[-1] - 80, s_)); w = np.sin(s_ / 43) * 3.4 * ends; t = np.gradient(q_, axis=0); t /= np.hypot(*t.T)[:, None]
    p = q_ + (q_ - middle_) * (k * ends)[:, None] + np.column_stack([-t[:, 1], t[:, 0]]) * w[:, None]; p = gaussian_filter1d(p, 13, axis=0, mode='nearest'); return np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]), p
lo, hi = 0., 5.
for _ in range(40):
    k = (lo + hi) / 2; s, p = pushed(k); lo, hi = (k, hi) if s[-1] < LONG + 6 else (lo, k)
print('plan', round(s_[-1]), 'push', round(k, 2), 'long', round(s[-1], 1), 'reaches', np.abs(p).max().round())
m = np.arange(0, LONG, .5); M = len(m); flat = np.column_stack([np.interp(m, s, p[:, i]) for i in range(2)])
tangent = np.gradient(flat, axis=0); tangent /= np.hypot(*tangent.T)[:, None]; across = np.column_stack([-tangent[:, 1], tangent[:, 0]])
bend = np.abs(np.gradient(np.unwrap(np.arctan2(tangent[:, 1], tangent[:, 0])), .5)); print('tightest bend, metres', round(1 / gaussian_filter1d(bend, 4).max(), 1))

STAGES = [('Gate Seven', 0, 2001), ('Blackwater Wood', 2001, 5001), ('The Suspended Line', 5001, 8001), ('Drowned District', 8001, 11001), ('Reactor Canyon', 11001, 14001), ('Platform 17', 14001, LONG - 1)]
borders = [b for _, _, b in STAGES[:-1]]
# Where the longer road leaves and comes back: [from, to, how far aside, which side, how high above the direct one]
WAYS = [('High fork', 3510, 3714, 16, 1, 4.2), ('Mill lane', 8448, 8676, 18, 1, 3.4), ('Rail bank', 8997, 9228, 15, -1, 1.9), ('Wall lane', 10548, 10713, 15, 1, 3.2)]
CULVERT = 3610
PARTS = [
    ('Broken road', 30, 560), ('Cracked slabs', 640, 676), ('Broken road', 700, 1180), ('Rubble', 1240, 1280), ('Broken road', 1300, 1650), ('Creek', 1662, 1678), ('Broken road', 1690, 1960),
    ('Leaf track', 2060, 2180), ('Washed road', 2270, 2320), ('Creek', 2431, 2449), ('Roots', 2480, 2524), ('Clay', 2640, 2684), ('Leaf track', 2760, 2880), ('Wet roots', 2990, 3034), ('Clay hole', 3150, 3186),
    ('Broken road', 3300, 3440), ('Leaf track', 3460, 3560), ('Culvert', 3600, 3611), ('Washed bank', 3611, 3626), ('Broken road', 3650, 3760), ('Wet roots', 3810, 3850), ('Leaf track', 3870, 3960),
    ('Clay', 4100, 4144), ('Creek', 4190, 4210), ('Washed bank', 4212, 4228), ('Roots', 4260, 4300), ('Wet roots', 4520, 4560), ('Leaf track', 4700, 4730), ('Flooded track', 4736, 4784), ('Leaf track', 4790, 4820),
    ('Old ballast', 5040, 5200), ('Rubble', 5222, 5262), ('Old ballast', 5300, 5700), ('Clay', 5860, 5900), ('River', 5916, 5948), ('Clay', 5952, 5980), ('Old ballast', 6000, 6900), ('Logs', 7060, 7092), ('Old ballast', 7200, 7332), ('Creek', 7343, 7361), ('Old ballast', 7374, 7480), ('Cracked slabs', 7570, 7612), ('Old ballast', 7700, 7960),
    ('Broken road', 8040, 8120), ('Flooded street', 8126, 8168), ('Broken road', 8200, 8520), ('River', 8538, 8582), ('Broken road', 8600, 8860), ('Cracked slabs', 8900, 8944), ('Flooded street', 9040, 9180), ('Broken road', 9240, 9620), ('Flooded street', 9760, 9880), ('Broken road', 9960, 10560), ('Washed road', 10596, 10618), ('Creek', 10622, 10638), ('Washed bank', 10639, 10654), ('Broken road', 10700, 10940),
    ('Cracked slabs', 11220, 11262), ('Broken road', 11300, 11700), ('Rubble', 11890, 11930), ('Broken road', 12000, 12430), ('Creek', 12442, 12462), ('Broken road', 12476, 12600), ('Rubble', 12780, 12820), ('Broken road', 12900, 13160), ('Cracked slabs', 13204, 13236), ('Side slope', 13500, 13540), ('Rubble', 13860, 13896),
    ('Broken road', 14060, 14380), ('Rubble', 14434, 14470), ('Broken road', 14540, 15060), ('Flooded street', 15110, 15150), ('Broken road', 15200, 15740), ('Cracked slabs', 15784, 15820), ('Broken road', 15900, 16440), ('Cracked slabs', 16504, 16536), ('Broken road', 16600, 16980)]
CHECKS = [501, 1002, 1560, 2001, 2580, 3096, 3450, 3900, 4422, 5001, 5544, 6102, 6660, 7152, 7650, 8001, 8616, 8940, 9690, 10200, 10800, 11001, 11550, 12150, 12720, 13350, 14001, 14520, 15060, 15660, 16260]
CAMPS = borders
EXTRAS = [['Cross axle', 600, 620], ['Crest', 1196, 1216], ['Cross axle', 2380, 2400], ['Rock slabs', 2920, 2940], ['Cross axle', 4010, 4030], ['Crest', 4620, 4640], ['Rock slabs', 5760, 5780], ['Cross axle', 6960, 6980], ['Crest', 7860, 7880], ['Cross axle', 11100, 11120], ['Rock slabs', 11780, 11800], ['Crest', 12600, 12620], ['Cross axle', 13700, 13720], ['Crest', 15000, 15020]]
# What runs over the road: [name, metre, from which side it comes, half as wide, metres deep on the road, metres per second of the physics, how far it falls beside the road, a bank of concrete under the road]
STREAMS = [('Gate brook', 1670, 1, 2.6, .34, 1.1, 1.2, 0), ('Cut stream', 2440, -1, 2.8, .46, 1.6, 2.6, 0), ('Veil stream', 4200, 1, 3.2, .52, 1.9, 5.5, 0), ('Trestle river', 5932, -1, 6.2, .66, 1.6, 1.6, 0),
    ('Siding brook', 7352, 1, 2.6, .48, 1.5, 1.8, 0), ('Low bridge', 8560, 1, 8.5, .44, 1.5, 0, 1), ('Outfall', 10630, 1, 2.6, .42, 2.3, 3.4, 0), ('Canyon stream', 12452, -1, 3.4, .55, 2.1, 9, 0)]
# The names of Shape for the same thing
SAME = {'Clay': 'Mud', 'Clay hole': 'Mud hole', 'Cracked slabs': 'Rock steps'}
LEVELS = [(0, 57), (700, 70), (1400, 58), (1700, 64), (2000, 72), (2800, 58), (3400, 34), (3610, 27), (3760, 33), (4300, 66), (5000, 93), (5500, 64), (5880, 45), (6400, 60), (7200, 54), (8000, 38), (8500, 19), (8920, 6.2), (9200, 6.4), (9700, 9), (9880, 8), (10600, 38), (11000, 61), (11900, 92), (12800, 123), (14000, 166), (14450, 142), (15100, 151), (15800, 163), (16520, 171), (17000, 172)]
way = np.interp(m, *np.array(LEVELS, float).T); way = gaussian_filter1d(way, 90, mode='nearest')
def span(a, b, soft=6): return smooth(a - soft, a, m) * (1 - smooth(b, b + soft, m))
calm = np.max([span(a, b, 40) for a, b in [(0, 60), (3450, 3760), (8880, 9900), (16880, LONG)]], axis=0); way += (1 - calm) * (1.6 * np.sin(m / 61) + 1. * np.sin(m / 23 + 1))
# Steep pitches where nothing else asks for attention: [middle, half as long, metres up or down]. The road leans against them before and after, so the whole of it stays as high
PITCHES = [(2215, 24, -9), (5360, 36, -14), (12985, 35, 14), (14160, 36, -14), (16130, 36, 14)]
for c, half, up in PITCHES: way += up * (smooth(c - half, c + half, m) - .5) * span(c - half, c + half, 110)
shape = Shape([[SAME.get(n, n), a / LONG, b / LONG] for n, a, b in PARTS], [c / LONG for c in CAMPS], LONG, M, [.4, .5])
level, cut = shape.lift(way); within = shape.within
# The washed out edge: runoff took the fill below the tar away, two soft waves with a lip behind them
for a, b in shape.part('Washed road'): level -= .85 * np.sin(np.pi * np.clip((m - a) / (b - a), 0, 1)) ** 2 * (1 + .35 * np.sin(m / 2.6))
for a, b in shape.part('Rubble'): level += within('Rubble', 3) * .16 * np.sin(m / 1.9) * span(a, b, 3)
level = gaussian_filter1d(level, 2.2, mode='nearest')
most = np.interp(m, [0, *borders, LONG], [.38, .42, .46, .46, .5, .55, .55]) / 2
for i in range(1, M): level[i] = min(level[i], level[i - 1] + most[i])
for i in range(M - 2, -1, -1): level[i] = min(level[i], level[i + 1] + most[i] * 1.1)
# The blocked culvert: the stream goes over the road and has cut a gully into it. Down over broken slabs, up a bank of wet fill
even = level[int((CULVERT - 30) * 2)] + (level[int((CULVERT + 34) * 2)] - level[int((CULVERT - 30) * 2)]) * np.clip((m - CULVERT + 30) / 64, 0, 1); k = span(CULVERT - 24, CULVERT + 26, 6); level = level * (1 - k) + even * k
DEEP = 2.05; level -= DEEP * smooth(CULVERT - 9, CULVERT - 1.5, m) * (1 - smooth(CULVERT + 2, CULVERT + 10.5, m))
level = gaussian_filter1d(level, 1.5, mode='nearest'); level[m > LONG - 54] = level[int((LONG - 54) * 2)]

for name, q, _, half, deep, _, _, bank in STREAMS:
    far = half + 15; i, j = int((q - far) * 2), int((q + far) * 2); even = level[i] + (level[j] - level[i]) * np.clip((m - q + far) / far / 2, 0, 1); k = span(q - far + 6, q + far - 6, 6); level = level * (1 - k) + even * k
    low = level[int(q * 2)] - (1.0 if half < 4 else 1.35); a = span(q - half - .6, q + half + .6, 10.5); level = level * (1 - a) + low * a
    # Where the road comes from below, it first climbs over the edge of the water
    edge_ = np.abs(m - q); level = np.maximum(level, np.where(edge_ > half + 4.5, low + deep + .22 - .13 * np.maximum(0, edge_ - half - 9), -99))
level = gaussian_filter1d(level, 1.5, mode='nearest'); level[m > LONG - 54] = level[int((LONG - 54) * 2)]

ways = []
for name, a, b, far, side, high in WAYS:
    i, j = a * 2, b * 2; t = np.linspace(0, 1, j - i + 1); out = far * smooth(0, .24, t) * (1 - smooth(.76, 1, t)); middle = gaussian_filter1d(flat, 26, axis=0, mode='nearest')[i:j + 1]
    n = gaussian_filter1d(across, 40, axis=0, mode='nearest')[i:j + 1]; k = smooth(0, .1, t) * (1 - smooth(.9, 1, t)); q = flat[i:j + 1] * (1 - k[:, None]) + middle * k[:, None] + n * (out * side)[:, None]
    q = gaussian_filter1d(q, 12, axis=0, mode='nearest'); f = smooth(0, .02, t) * (1 - smooth(.98, 1, t)); q = flat[i:j + 1] * (1 - f[:, None]) + q * f[:, None]
    y = level[i] + (level[j] - level[i]) * smooth(0, 1, t) + high * smooth(.05, .42, t) * (1 - smooth(.58, .95, t)); f = smooth(0, .05, t) * (1 - smooth(.95, 1, t)); y = level[i:j + 1] * (1 - f) + y * f
    ways.append(dict(name=name, a=a, b=b, q=q, y=gaussian_filter1d(y, 6, mode='nearest'), side=side)); print(name, 'aside', round(max(float(np.hypot(*(flat - p).T).min()) for p in q[::40]), 1), 'long', round(np.hypot(*np.diff(q, axis=0).T).sum()), 'instead of', b - a, 'steepest', round(float(np.abs(np.gradient(y) / np.hypot(*np.gradient(q, axis=0).T)).max()), 2))

# The road from the bridge to the first metre
q = np.array(DOOR[:2]); n = np.array([0., 1.]); way = flat[2] - flat[0]; way /= np.hypot(*way); k = np.linspace(0, 1, 900)[:, None]; q = q * (1 - k) ** 3 + (q + n * 66) * 3 * k * (1 - k) ** 2 + (flat[0] - way * 82) * 3 * k * k * (1 - k) + flat[0] * k ** 3; s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
q = np.column_stack([np.interp(np.arange(0, s[-1], .5), s, c) for c in q.T]); t = np.linspace(0, 1, len(q)); link = dict(q=q, y=DOOR[2] + (level[0] - DOOR[2]) * smooth(.06, .96, t)); g = np.gradient(q, axis=0); g = np.abs(np.gradient(np.unwrap(np.arctan2(g[:, 1], g[:, 0])), .5))
print('link', round(s[-1]), 'metres, tightest', round(1 / gaussian_filter1d(g, 4).max(), 1), 'steepest', round(float(np.abs(np.gradient(link['y'], .5)).max()), 2))

# ------------------------------------------------------------------------------------------------------------------------------- The land
def nearest(q):
    grid = np.zeros((N, N), bool); i, j = ((q + HALF) * PX).astype(int).clip(0, N - 1).T; grid[j, i] = True; index = np.zeros((N, N), 'i4'); index[j, i] = np.arange(len(q))
    away, (nj, ni) = distance_transform_edt(~grid, return_indices=True); return (away / PX).astype('f4'), index[nj, ni]
main, near = nearest(flat); everything = np.concatenate([flat, *[w['q'] for w in ways], link['q']]); road_y = np.concatenate([level, *[w['y'] for w in ways], link['y']]); trail, which = nearest(everything); on_way = which >= M; y_at = road_y[which]
aside = (X - flat[near, 0]) * across[near, 0] + (Z - flat[near, 1]) * across[near, 1]; metre = near / 2.
smoothed = gaussian_filter1d(level, 24, mode='nearest')
known = np.concatenate([flat[::36], *[w['q'][120:-120:36] for w in ways], link['q'][::36]]); known_y = np.concatenate([smoothed[::36], *[w['y'][120:-120:36] for w in ways], link['y'][::36]])
grid_ = np.arange(-HALF, HALF + 10, 10.); cells = np.meshgrid(grid_, grid_)
body = RBFInterpolator(known, known_y, kernel='linear', neighbors=24)(np.column_stack([c.ravel() for c in cells])).reshape(cells[0].shape)
body = map_coordinates(gaussian_filter(body, 2.6), [(Z + HALF) / 10, (X + HALF) / 10], order=1, mode='nearest').astype('f4')
wild = smooth(5.2, 19, trail); in_ = lambda a, b, soft=60: smooth(a - soft, a + soft, metre) * (1 - smooth(b - soft, b + soft, metre))
town = gaussian_filter(((metre > 8250) & (metre < 10500) & (trail < 120)).astype('f4'), 16); canyon = gaussian_filter(((metre > 11100) & (metre < 14400)).astype('f4'), 24)
ridge = np.abs(np.sin(np.pi * (X / 139 + Z / 181 + 2.6 * noise(200, 11)))) ** .8; knoll = smooth(.35, .85, noise(66, 9)); gully = np.abs(noise(48, 5) - .5) * 2
rise = (13 * ridge * smooth(12, 62, trail) + 7 * knoll * smooth(8, 34, trail) - 3.4 * (1 - gully) * smooth(8, 26, trail)) * (1 - .88 * town) * (1 + .5 * canyon)
h = body + wild * (rise + 1.3 * noise(11, 13) - .65)
# The road is cut into the mountain: a wall of rock on one side and a ravine on the other. [from, to, side of the wall, metres up, metres down]. Level again at every cache,
# ford, fork and place to wait, so that nobody loses the ground he needs there
CUTS = [(140, 480, 1, 9, 12), (700, 985, -1, 13, 17), (1020, 1200, 1, 12, 16), (1285, 1390, 1, 12, 15), (1412, 1540, -1, 14, 18), (1710, 1960, 1, 13, 18), (2060, 2380, -1, 12, 15), (2480, 2560, 1, 9, 12), (2600, 2860, 1, 12, 16), (2880, 3070, -1, 11, 15), (3120, 3290, 1, 12, 17),
    (3970, 4160, -1, 12, 15), (4250, 4400, 1, 13, 19), (4450, 4700, -1, 13, 20), (4810, 4975, 1, 12, 18), (5030, 5330, 1, 13, 21), (5380, 5520, -1, 14, 20), (5570, 5800, 1, 11, 15), (6000, 6085, -1, 10, 13), (6125, 6370, 1, 12, 20), (6440, 6560, -1, 11, 16), (6920, 7130, 1, 13, 20), (7180, 7320, -1, 12, 18), (7390, 7630, -1, 14, 21), (7680, 7980, 1, 13, 19),
    (10500, 10535, -1, 10, 12), (10735, 10785, 1, 11, 14), (10820, 10985, -1, 13, 17), (11030, 11270, 1, 17, 24), (11290, 11535, -1, 22, 30), (11570, 11890, 1, 24, 32), (11930, 12130, -1, 20, 28), (12170, 12410, 1, 23, 33), (12490, 12700, -1, 22, 32), (12860, 13180, 1, 24, 34), (13200, 13330, -1, 20, 28), (13440, 13690, 1, 21, 32), (13720, 13980, -1, 23, 34),
    (14080, 14260, 1, 18, 28), (14290, 14500, -1, 17, 25), (14545, 14850, 1, 15, 22), (14880, 15040, -1, 14, 20), (15200, 15500, 1, 12, 17), (15830, 16100, 1, 14, 22), (16290, 16480, -1, 13, 20), (16560, 16800, 1, 10, 15)]
wall_, up_m, down_m = np.zeros(M, 'f4'), np.zeros(M, 'f4'), np.zeros(M, 'f4')
for a, b, s_, u, d in CUTS: k = smooth(a - 6, a + 26, m) * (1 - smooth(b - 26, b + 6, m)); wall_ += s_ * k; up_m += u * k; down_m += d * k
for c in [*CHECKS, 1400, 6400, 9700, 12800, 13387]: k = 1 - smooth(13, 30, np.abs(m - c)); wall_ *= 1 - k
for _, c, _, half, *_ in STREAMS: k = 1 - smooth(half + 16, half + 36, np.abs(m - c)); wall_ *= 1 - k
for _, a, b, *_ in WAYS: wall_ *= 1 - smooth(a - 40, a - 12, m) * (1 - smooth(b + 12, b + 40, m))
spur = 1 + .55 * gaussian_filter1d(np.random.default_rng(77).standard_normal(M), 26) * 9.6 * .9; spur = np.clip(spur, .35, 1.6); cutting = np.clip(wall_[near] * np.sign(aside), -1, 1); d_ = trail + 1.9 * (noise(7, 61) - .5) + 3.4 * (noise(19, 62) - .5) * smooth(7, 12, trail)
W_, D_ = up_m[near] * spur[near], down_m[near] * np.clip(1.5 - .5 * spur[near], .6, 1.3); fade = 1 - smooth(62, 112, trail)
# The wall rises in steps, each with a ledge of rubble, and runs out into the slope of the mountain. The ravine falls below the edge of the road to a floor of scree, and climbs again behind it
t = np.clip((d_ - 6.7) / np.maximum(1, W_ * .5), 0, 1); steps_ = np.clip(W_ / 6.5, 1, 4); q_ = t * steps_; face = (np.floor(q_) + smooth(.0, .62, q_ % 1)) / steps_; up_side = W_ * np.where(t < 1, .25 * t + .75 * face, 1) + np.maximum(0, d_ - 6.7 - W_ * .5) * .42
t = np.clip((d_ - 7.9) / np.maximum(1, D_ * .62), 0, 1); q_ = t * steps_; face = (np.floor(q_) + smooth(.1, .8, q_ % 1)) / steps_; down_side = -D_ * (.35 * t + .65 * face) * np.where(t < 1, 1, 1) + np.maximum(0, d_ - 40) * .5 - 1.6 * smooth(24, 34, d_) * (1 - smooth(34, 46, d_))
cliff = np.abs(cutting) * fade; shape_ = np.where(cutting > 0, up_side, down_side) + (2.6 * noise(23, 15) - 1.3) * smooth(9, 20, trail); h = h * (1 - cliff) + (smoothed[near] + shape_) * cliff
# Grey beds of rock where it is steep, tall ones in the canyon
beds = 6.; bent = h + 3.5 * noise(84, 14); t = bent / beds; stepped = beds * (np.floor(t) + smooth(.2, .8, t % 1)) - (bent - h); crag = np.maximum(smooth(.62, .8, noise(74, 21)), .85 * canyon) * wild * smooth(14, 38, trail) * (1 - .8 * cliff); h += (stepped - h) * crag * .8
# Two coasts: cliffs over the channel to Japan, and a high rim towards the open sea. Nobody sees from the road where the land ends
RAD = np.hypot(X, Z); border = shore(np.arctan2(Z, X)).astype('f4'); landing = np.exp(-(np.hypot(X - DOOR[0], Z - DOOR[1]) / 30) ** 4); rag = 20 * (noise(44, 31) - .5)
inland = RAD - border - CHANNEL + rag * (1 - landing); outland = border + CHANNEL + WIDE - RAD + 1.6 * rag
h += 30 * np.exp(-((outland - 88) / 44) ** 2) * smooth(26, 70, trail) + 9 * np.exp(-((inland - 52) / 22) ** 2) * smooth(14, 44, trail) * (1 - np.exp(-(np.hypot(X - DOOR[0], Z - DOOR[1]) / 110) ** 4)); coast = np.minimum(inland, outland)

# The stream: from a pond that leaves and branches hold back, through the gully, over a fan of gravel into the wood
def beside(q, side=0): k = int(np.clip(q * 2, 0, M - 1)); return flat[k, 0] + across[k, 0] * side, flat[k, 1] + across[k, 1] * side, float(np.arctan2(-tangent[k, 1], tangent[k, 0]))
w = ways[0]; up = w['side']; low = float(level[CULVERT * 2]); wy = float(w['y'][int((CULVERT - w['a']) * 2)])
RUN = [(CULVERT + 14, up * 74, low + 4.6), (CULVERT + 6, up * 52, low + 3.9), (CULVERT + 2, up * 30, low + 3.0), (CULVERT + 1, up * 16, low + 2.3), (CULVERT, up * 8.6, low + 1.5), (CULVERT, up * 4.5, low + .6), (CULVERT, 0, low + .22), (CULVERT - 1, -up * 7, low - .25), (CULVERT - 6, -up * 20, low - 1.6), (CULVERT - 3, -up * 40, low - 3.4), (CULVERT - 14, -up * 66, low - 5.4), (CULVERT - 8, -up * 92, low - 7)]
p = np.array([beside(a, b)[:2] for a, b, _ in RUN]); sr = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); rs = np.arange(0, sr[-1], 1.5); river = gaussian_filter1d(CubicSpline(sr, p)(rs), 1.5, axis=0, mode='nearest'); ry = np.minimum.accumulate(gaussian_filter1d(np.interp(rs, sr, [y for _, _, y in RUN]), 1., mode='nearest'))
r_away, r_near = nearest(river); rw = 2.1 + .8 * noise(14, 71); bed = np.where(r_away < rw, ry[r_near] - .6 * smooth(rw, rw - 1.6, r_away) - .06, np.minimum(h, ry[r_near] + .2 + .5 * np.maximum(0, r_away - rw) ** 1.1))
k = smooth(rw + 18, rw + 4, r_away) * smooth(4.4, 7.5, trail); h = h * (1 - k) + bed * k; water = r_away - rw
POOLS = []
def pond(x, z, y, r, deep=.9):
    global h, water
    POOLS.append([x, z, y, r]); far = np.hypot(X - x, Z - z) + 1.6 * (noise(9, 91) - .5); k = smooth(r + .4, r - 2.6, far) * smooth(3.6, 6, trail); h = h * (1 - k) + np.minimum(h, y - deep) * k; k = smooth(r - .4, r + 1.2, far) * smooth(r + 9, r + 4, far) * smooth(4, 7, trail) * smooth(1, 3, r_away - rw); h = np.maximum(h, (y + .3) * k + h * (1 - k)); water = np.minimum(water, far - r)
pond(*beside(CULVERT, up * 8.8)[:2], low + 1.55, 3.4, .7); pond(*river[0], float(ry[0]) + .02, 8)
# The other streams: down the slope of the land to the sea that is nearer, over a ledge beside the road, through the dip in it and on into the wood
streams = [dict(name='Culvert', metre=CULVERT, half=2.6, speed=1.2, q=river[::2], y=ry[::2])]; FALLS = []
for name, q, come, half, deep, speed, drop, bank in STREAMS:
    k = int(q * 2); c = flat[k]; out_ = across[k] * come; radial = c / np.hypot(*c); radial = radial * np.sign(radial @ out_); low = float(level[k - int(half):k + int(half) + 1].min()); y0 = low + deep; halves = []
    for way in (1, -1):
        d = np.array(out_ * way); goal = radial * way; x = np.array(c); got = [c.copy()]; 
        for t in np.arange(1.5, 84, 1.5):
            w = smooth(13, 40, t); v = d * (1 - w) + goal * w; v /= np.hypot(*v); n = np.array([-v[1], v[0]]); x = x + v * 1.5 + n * .42 * np.sin(t / 8.5 + q) * smooth(9, 22, t) * 1.5; got.append(x.copy())
        halves.append(np.array(got))
    far = np.arange(len(halves[0])) * 1.5; land = lambda p: np.array([value_at(h, *v) for v in p])
    up_ = y0 + np.maximum(0, far - 4.5) * .035 + drop * (smooth(13.5, 15.5, far) if drop > 2 else smooth(8, 16, far)) * (1 if drop else 0); over = np.maximum(0, land(halves[0]) - 1.2 - up_) * smooth(18, 50, far); up_ = np.maximum.accumulate(up_ + np.minimum(over, np.maximum(0, far - 18) * .22))
    down = np.minimum.accumulate(np.minimum(y0 - np.maximum(0, far - 4.5) * .03 - (0 if bank else .5) * smooth(6, 14, far), y0 + np.clip(land(halves[1]) - .9 - y0, -np.maximum(0, far - 9) * .3, 0)))
    p = np.concatenate([halves[0][::-1], halves[1][1:]]); y = np.concatenate([up_[::-1], down[1:]]); sheer = gaussian_filter1d(np.clip(np.abs(np.gradient(y, 1.5)) - .4, 0, 1.4), 1.2); mid = len(halves[0]) - 1
    near_ = np.array([min(float(np.hypot(*(flat[::4] - v).T)[np.abs(m[::4] - q) > 60].min()) for v in p[::3])]).min(); print(name, 'at', q, 'water', round(y0, 1), 'from', round(float(y[0]), 1), 'to', round(float(y[-1]), 1), 'another road', round(near_, 1), 'm away')
    away_, n_ = nearest(p); w_ = half - .6 + .9 * noise(14, 71 + q % 7); yy = y[n_]; deeper = (1.5 if bank else .75) if half > 4 else .6; side_ = np.abs(n_ - mid) * 1.5
    bed_ = np.where(away_ < w_, yy - deeper * smooth(w_, w_ - 2.4, away_) - .05 - 1.5 * sheer[n_] * smooth(w_ + .5, w_ - 1.5, away_), np.minimum(h, yy + .25 + .55 * np.maximum(0, away_ - w_) ** 1.1)); bed_ = np.where((away_ >= w_) & (away_ < w_ + 9), np.maximum(bed_, yy + .32 * smooth(w_, w_ + 1.5, away_)), bed_)
    k_ = smooth(half + 20, half + 5, away_) * smooth(3.5 if bank else 4.4, 5.6 if bank else 7.5, trail); h = h * (1 - k_) + bed_ * k_; water = np.minimum(water, away_ - w_)
    if drop > 2: a = halves[0][9]; b = halves[0][10]; FALLS.append([float(a[0]), float(a[1]), float(up_[9]), float(up_[11]), float(half), float(q)])
    streams.append(dict(name=name, metre=q, half=half, speed=speed, q=p, y=y))

# Streets under water. What stands higher than that is dry
FLOOD = [beside(q, s)[:2] + (6.0, r) for q, s, r in ((9110, 0, 46), (9050, 34, 40), (9170, -36, 44), (9820, 0, 52), (9790, 36, 42), (9880, -34, 38), (9420, 48, 34), (9560, -50, 34))]
WET_ROADS = [('Bus loop', 8147, 24, .36), ('Flooded track', 4760, 27, .32), ('Garage trench', 15130, 23, .5)]
for x, z, y, r in FLOOD:
    far = np.hypot(X - x, Z - z) + 9 * (noise(21, 92) - .5); k = smooth(r + 3, r - 12, far) * smooth(6, 13, trail); h = h * (1 - k) + np.minimum(h, 4.7) * k; water = np.minimum(water, np.where(h < y, -1, far - r)); POOLS.append([x, z, y, r])
for a, b in ((9040, 9180), (9760, 9880)): k = span(a + 8, b - 8, 14); y_at = np.where(on_way, y_at, y_at * (1 - k[near]) + 5.55 * k[near]); level = level * (1 - k) + 5.55 * k

# Low places where the rain stands on the road. The land around them is higher, so that it can
for name, q, r_, deep in WET_ROADS:
    low = float(level[int((q - 14) * 2):int((q + 14) * 2)].min()) - .25; k = span(q - 15, q + 15, 14); level = level * (1 - k) + low * k; y_at = np.where(on_way, y_at, y_at * (1 - k[near]) + low * k[near]); y = low + deep; x, z, _ = beside(q)
    # The road goes down into it and comes up out of it again, at most one metre on ten
    climb = lambda far: y + .22 - .1 * np.maximum(0, r_ - 1 - far) - .1 * np.maximum(0, far - r_ - 4); edge_ = np.abs(m - q); level = np.where(edge_ < r_ + 40, np.maximum(level, climb(edge_)), level); y_at = np.where(on_way | (edge_[near] > r_ + 40), y_at, np.maximum(y_at, climb(edge_[near])))
    far = np.hypot(X - x, Z - z) + 5 * (noise(17, 93) - .5); k = smooth(r_ + 2, r_ - 7, far) * smooth(5, 11, trail); h = h * (1 - k) + np.minimum(h, y - .7) * k; k = smooth(r_ - .5, r_ + 2, far) * smooth(r_ + 14, r_ + 6, far) * smooth(5, 9, trail); h = np.maximum(h, (y + .5) * k + h * (1 - k)); water = np.minimum(water, np.where((h < y) & (far < r_ + 2), -1, np.maximum(far - r_, .1))); POOLS.append([x, z, y, r_])

# The bed of the roads
WET = [(s['metre'], s['half'] + 5) for s in streams[1:]] + [(w[1], 24) for w in WET_ROADS] + [(9110, 70), (9820, 60)]
camp = shape.camp; broad = np.where(on_way, 3.3, 3.5 + 4.4 * camp[near] + .7 * town); on = 1 - smooth(broad, broad + 2.7, trail)
slab = within('Broken road', 8)[near] * (~on_way); tilt = -within('Side slope', 8)[near] * .24 * aside; target = y_at + np.where(on_way, 0, np.clip(tilt, -1.5, 1.5))
# One edge of the tar has broken away, now on this side and then on the other
drop = np.sign(gaussian_filter1d(np.sin(m / 173.), 40))[near]; target -= slab * .32 * smooth(2.3, 3.3, aside * drop) * smooth(.45, .6, noise(17, 77))
h = h * (1 - on) + target * on
h += .36 * np.exp(-((trail - 4.4) / 1.1) ** 2) * np.where(on_way, .5, ((1 - camp) * (1 - span(CULVERT - 14, CULVERT + 14, 6)) * np.prod([1 - span(q - far, q + far, 4) for q, far in WET], axis=0))[near]) * (1 - town)
# The concrete of the culvert: the road above it is a wall on both sides of the gap
END = flat[int((LONG - 30) * 2)]; top = float(level[-1]); e = np.hypot(X - END[0], Z - END[1]); k = 1 - smooth(20, 29, e); h = h * (1 - k) + top * k
START = flat[14]; k = 1 - smooth(10, 17, np.hypot(X - START[0], Z - START[1])); h = h * (1 - k) + level[14] * k
for c in CHECKS:
    x, z, _ = beside(c, 0); k = (1 - smooth(5.6, 9, np.hypot(X - x, Z - z))) * smooth(3.4, 4.6, trail); h = h * (1 - k) + (level[int(c * 2)] + .1) * k
# Where two cars wait: level places before and behind the culvert, and above it
for q, s in ((3566, -6.4), (3668, 6.4)):
    x, z, _ = beside(q, s); k = (1 - smooth(4.4, 8, np.hypot(X - x, Z - z))) * smooth(3, 4.4, trail); h = h * (1 - k) + (level[int(q * 2)] + .05) * k
x, z, _ = beside(13387, -6.2); k = (1 - smooth(5.5, 10, np.hypot(X - x, Z - z))) * smooth(3, 4.4, trail); h = h * (1 - k) + (level[13387 * 2] + .05) * k
# The flooded street is a canal: its banks stand behind walls, 'drainwall' of scripts/landmarks.py, six metres from the middle
k = (span(9777, 9863, 7)[near] * (~on_way)) * smooth(13, 10, trail); h = h * (1 - k) + (y_at + (np.maximum(h, y_at + 1.9) - y_at) * smooth(6.1, 7.7, trail)) * k
# What people built here: level ground for each, moved along the road until it stands clear of every road, of the water and of the next one.
# name: half as wide, metres to the back and to the front. Made by scripts/landmarks.py
SIZES = dict(booth=(2, 1.8, 2), bus=(5.6, 1.6, 1.6), van=(3, 1.6, 1.6), wreck=(2.2, 1.1, 1.1), rails=(3, 1.4, 1.4), signalbox=(3.4, 4.4, 1.4), trolley=(2, 1.2, 1.2), flats=(11.5, 9.6, 2.2), laundry=(7, 8.6, 2.6), hospital=(21.6, 11.6, 6.4), ambulance=(3, 1.6, 1.6), school=(13.6, 10, 3.4), playground=(6.6, 2, 2.6), ferris=(7, 4.4, 4.4),
    fair=(7.4, 5.4, 5.4), digger=(3.4, 1.8, 1.8), crane=(9.6, 2.6, 2.6), tank=(9.2, 3.4, 4.2), works=(12.6, 12.6, 2.4), tents=(7, 4.4, 3.4), stall=(10.4, 6, 7), garage=(8, 9.6, 2.4), pylon=(2.8, 2.8, 2.8), pier=(1.2, 1.2, 1.2), eye=(.9, .9, .6), sign=(.4, .4, .4))
# [part, metre, side, turn]: the side is that of its front
SITES = [('booth', 62, 7.6, 0), ('bus', 168, -9, 0), ('tents', 470, 13, 0), ('ambulance', 452, 9, 0), ('pylon', 255, 34, .3), ('pylon', 545, 36, .2), ('pylon', 845, 36, 0), ('pylon', 1145, 36, 0), ('pylon', 1445, 36, 0),
    *[('wreck', q, s_, t) for q, s_, t in ((318, 6.9, .2), (742, -6.9, 0), (768, -7, .3), (792, -6.8, -.15), (830, 7.2, .5), (872, -7, .1), (884, -9.6, .7), (906, -6.9, 0), (1010, 7, -.2), (1075, -7.2, .4), (1340, 7, .1), (1364, 7.2, -.4), (1502, -7, 0), (5320, 8, 1), (8060, -7, .2), (8240, 7.2, .1), (8700, -7.2, .3), (8848, 7, -.2), (9260, 7.4, .5), (9930, -7.2, .1), (10010, 7, .2), (10150, -7.1, 0), (15260, -7.2, .3), (15420, 7.1, .1), (16620, -7, .2))], ('bus', 1120, 9, .25), ('signalbox', 6362, 12.6, 0), *[('rails', q, 9.2, 0) for q in (6376, 6382, 6388, 6394, 6400, 6406, 6412, 6418, 6424, 6430, 6436, 6442, 6448)], *[('rails', q, -9, 0) for q in range(5420, 5500, 6)],
    ('works', 6770, 24, 0), ('crane', 6706, 14, 0), ('digger', 6640, 11, .3), ('tank', 6846, 16, 0), ('digger', 6800, 12, 2.2),
    ('flats', 8040, 18, 0), ('flats', 8075, -18, 0), ('flats', 8250, -18, 0), ('flats', 8330, 18, 0), ('flats', 8400, -20, 0), ('flats', 8740, 19, 0), ('flats', 8800, -19, 0), ('school', 8896, -26, 0), ('playground', 8880, -11, 0), ('flats', 9010, 20, 0), ('flats', 9110, 22, 0), ('flats', 9300, 19, 0), ('flats', 9350, -19, 0), ('flats', 9450, 20, 0), ('hospital', 9570, 21, 0), ('ambulance', 9592, 10.5, .3),
    ('laundry', 9815, 15, 0), ('flats', 9900, -19, 0), ('flats', 9990, 19, 0), ('flats', 10060, -19, 0), ('ferris', 10250, 18, 0), ('fair', 10290, 15, 0), ('bus', 8147, 12.5, .1), *[('pier', q, s_, 1.5708) for q in (9636, 9660, 9684, 9708) for s_ in (7.4, -7.4)],
    ('garage', 15150, 14, 0), ('works', 15520, -26, 0), ('tank', 15600, -18, 0), ('pylon', 14900, -30, 0), ('pylon', 15300, -34, 0), ('pylon', 15720, -34, 0), ('pylon', 16060, -34, 0), ('pylon', 16420, -34, 0), ('works', 16200, 26, 0), ('crane', 16280, 15, 0), ('tents', 15690, 13, 0), ('stall', 16972, 19, 0), ('bus', 16946, -11, .2), *[('eye', q, s_, 0) for q, s_ in ((2300, 6.4), (3596, 6.2), (4552, -6.2), (5256, 6.2), (5888, -6.4), (7596, 6.2), (8124, 6.4), (8912, -6.2), (10646, 6.2), (11246, 6.2), (11902, -6.2), (12806, 6.2), (13226, -6.2), (13888, 6.2), (14444, -6.2), (15136, -6.4), (15806, 6.2), (16526, 6.2), (1688, 6.2), (2458, -6.2), (4220, 6.2), (4782, -6.2), (5952, 6.4), (8582, 6.2), (9140, -6.2), (12472, 6.2))], *[('sign', q, s_, 1.45 if s_ > 0 else -1.45) for q, s_ in ((92, 6.2), (1236, 6.2), (2262, -6.2), (3290, 6.2), (5218, -6.2), (8100, 6.2), (11210, 6.2), (13360, -6.2), (14426, 6.2))]]
roads_ = np.concatenate([flat[::2], *[w['q'][::2] for w in ways], link['q'][::2]]); places = []; stands = []; built = np.zeros((N, N), bool)
def ground_of(part, q, s):
    """Its corners and what lies between them"""
    w_, back, front = SIZES[part]; x, z, _ = beside(q, s); k = int(np.clip(q * 2, 0, M - 1)); u = tangent[k]; v = across[k] * np.sign(s); a = np.linspace(-w_, w_, max(3, int(w_)) + 1); b = np.linspace(-front, back, max(3, int(back + front) // 2) + 1)
    return np.array([(x, z) + u * i + v * j for i in a for j in b])
for part_, q0, s0, turn_ in SITES:
    small_ = part_ in ('wreck', 'sign', 'eye', 'rails', 'trolley', 'pier'); best = None
    for off in sorted(range(-60, 61, 3), key=abs) if not small_ else (0,):
        for more in (0, 3, 6, 10, 15):
            s_ = s0 + np.sign(s0) * more; p_ = ground_of(part_, q0 + off, s_); far = min(float(np.hypot(*(roads_ - v).T).min()) for v in p_); free = not any(np.hypot(*(np.mean(p_, 0) - c)) < r_ + np.hypot(*(p_ - p_.mean(0)).T).max() * .8 for c, r_ in stands) or small_
            wet = min(value_at(water, *v) for v in p_); lies = wet > 1.5 or 8000 < q0 < 10100 or small_
            if far > (4.9 if small_ else 5.4) and free and lies and min(value_at(coast, *v) for v in p_) > 24: best = (q0 + off, s_, p_); break
            if small_ and far <= 4.9: continue
        if best: break
    if not best: print('NO ROOM', part_, q0, s0); continue
    q, s_, p_ = best; w_, back, front = SIZES[part_]; k_ = int(q * 2); u = tangent[k_]; v = across[k_] * np.sign(s_); x, z, _ = beside(q, s_); a = np.abs((X - x) * u[0] + (Z - z) * u[1]) - w_; b = (X - x) * v[0] + (Z - z) * v[1]; out_ = np.hypot(np.maximum(a, 0), np.maximum(np.maximum(b - back, -front - b), 0))
    here = out_ < 16; off_ = {'pylon': None, 'pier': None, 'eye': None, 'sign': None}.get(part_, .06)
    if off_ is not None: y_ = float(level[k_]) + off_; soft = 3 if small_ else 11; k = (1 - smooth(.8, soft, out_)) * smooth(4.2, 6.4, trail); h = h * (1 - k) + y_ * k
    built |= out_ < (1.2 if small_ else 3.2); places.append([part_, float(q), round(float(s_), 1), turn_, 'middle' if off_ is not None else 'low'])
    if not small_: stands.append((p_.mean(0), np.hypot(*(p_ - p_.mean(0)).T).max() * .8))
# The line of the railway crosses the road on legs of steel. Its middle has fallen into the river
for s_ in (-13, -25, -37, 13, 25, 37, 49): places.append(['trestle', 5902., s_, 1.5708, 0])
# And no water ends in the air: a low bank where the ground outside is lower
for x, z, y, r_ in POOLS[2:]:
    far = np.hypot(X - x, Z - z); inside = np.min([np.hypot(X - a, Z - b) - c for a, b, v, c in POOLS if (a, b) != (x, z) and abs(v - y) < .3] + [far * 0 + 9], axis=0); k = smooth(r_ - .6, r_ + .8, far) * smooth(r_ + 7, r_ + 3, far) * smooth(-.5, 1.5, inside) * smooth(5, 8, trail) * (~built); h = np.maximum(h, h * (1 - k) + np.maximum(h, y + .2) * k)
# Into the sea: first rock, then a strip of stones
h = h.clip(3.2, 280); k = smooth(1, 26, coast) ** .7; h = np.where(coast < 26, 2.9 * smooth(-9, 1, coast) + (h - 2.9) * k, h); k = (1 - smooth(6.5, 13, np.hypot(X - DOOR[0], Z - DOOR[1]))) * (RAD > np.hypot(*DOOR[:2]) - 3); h = h * (1 - k) + DOOR[2] * k
h = gaussian_filter(h, .62).clip(0, 280)
# How far each water reaches: to where the ground comes out of it, with a little to spare for when it rises. Where a stream crosses the road that is wider than its bed
def reach(p, y, half):
    t = np.gradient(p, axis=0); t /= np.hypot(*t.T)[:, None]; n = np.stack([-t[:, 1], t[:, 0]], 1); out = []
    for (x, v), c, high in zip(p, n, y):
        wide = []
        for s_ in (-1, 1):
            steps = np.arange(half + 1.1, half + 8.3, .3); land = np.array([value_at(h, x + c[0] * s_ * w, v + c[1] * s_ * w) for w in steps]) - high; dry = np.flatnonzero(land > .3); dry = dry if len(dry) else np.flatnonzero(land > .02); wide.append(steps[dry[0]] if len(dry) else half + 2.3)
        out.append(max(half + 2.3, *wide))
    return gaussian_filter1d(maximum_filter1d(np.array(out), 3), .8, mode='nearest')
for s in streams: s['wide'] = reach(np.asarray(s['q'], float), s['y'], s['half'])

# ------------------------------------------------------------------------------------------------------------------------------- Files
os.makedirs(WORLD, exist_ok=True)
gj, gi = np.meshgrid((np.arange(R) * 2.) * PX - .5, (np.arange(R) * 2.) * PX - .5, indexing='ij'); small = lambda a: map_coordinates(np.asarray(a, 'f4'), [gj, gi], order=1, mode='nearest')
H = small(h); ((H + 10) * UNIT + .5).clip(0, 65535).astype('<u2').tofile(f'{WORLD}/heights.bin')
gy, gx = np.gradient(gaussian_filter(h, 1.2) * PX); steep = np.hypot(gx, gy); narrow = width(m, borders)[near]
# Red: bare rock. Green: gravel and earth without plants. Blue: damp moss below trees and at the water
rock = np.maximum(smooth(.85, 1.25, steep), crag * smooth(.5, .9, steep)); earth = np.maximum(smooth(6.8, 4.8, trail), smooth(2.5, .5, water)); earth = np.maximum(earth, town * .75); damp = np.clip(smooth(.3, .7, noise(38, 22)) + smooth(16, 3, water), 0, 1)
half = lambda a: np.clip(a * 255, 0, 255).astype('u1'); Image.fromarray(np.dstack([half(small(v)) for v in (rock, earth, damp)])).save(f'{WORLD}/soils.png', optimize=True)
Image.fromarray(half(gaussian_filter(trail / np.where(on_way, 1, narrow), .55) / 8)).resize((2560, 2560), Image.BILINEAR).save(f'{WORLD}/trail.png', optimize=True)

# ------------------------------------------------------------------------------------------------------------------------------- Plants
wood = np.random.default_rng(45); taken = built.copy(); plants = {}; camp_room = camp[near] * (trail < 10); one = np.ones((N, N), 'f4')
def put(kind, x, z, rot, scale): plants.setdefault(kind, []).append([round(float(x), 1), round(float(z), 1), round(float(rot) % 6.283, 2), round(float(scale), 2)])
waits = [beside(q, s)[:2] for q, s in ((3566, -6.4), (3668, 6.4))]
def forest(kind, count, gap, clear, lo, hi, where, most=1.1, far=99, dry=1.2, belt=0., kin=.6, wide=90, start=0):
    done = tries = 0; r = int(gap * PX); mine = []
    while done < count and tries < count * 70:
        tries += 1; k = int(wood.integers(16, len(everything) - 60)); a = wood.uniform(0, 6.283); d = wood.uniform(clear, clear + 9) if wood.random() < belt else wood.uniform(clear + start, wide); x, z = everything[k] + np.array([np.cos(a), np.sin(a)]) * d
        if mine and wood.random() < kin: d = gap * wood.uniform(1.02, 2.3); x, z = np.array(mine[int(wood.integers(max(0, len(mine) - 60), len(mine)))]) + np.array([np.cos(a), np.sin(a)]) * d
        if max(abs(x), abs(z)) > HALF - 9 or value_at(coast, x, z) < 20 or np.hypot(x - DOOR[0], z - DOOR[1]) < 15: continue
        t = value_at(trail, x, z)
        if t < clear or t > far or wood.random() > value_at(where, x, z) or value_at(water, x, z) < dry or value_at(steep, x, z) > most or value_at(camp_room, x, z) > .3 or np.hypot(x - END[0], z - END[1]) < 24 or np.hypot(x - START[0], z - START[1]) < 12 or any(np.hypot(x - u, z - v) < 5.5 for u, v in waits): continue
        i, j = int((x + HALF) * PX), int((z + HALF) * PX)
        if taken[max(0, j - r):j + r + 1, max(0, i - r):i + r + 1].any(): continue
        taken[j, i] = True; mine.append((x, z)); put(kind if isinstance(kind, str) else kind[int(wood.integers(len(kind)))], x, z, wood.uniform(0, 6.28), wood.uniform(lo, hi)); done += 1
    return done
black = in_(1900, 5050); line = in_(5000, 8050); high_ = in_(11000, 17200); rim = in_(-100, 2050); open_ = 1 - .9 * town; patch = smooth(.4, .65, noise(30, 33)); part = lambda *a: np.clip(sum(a), 0, 1) * open_
print([(k, forest(k, *q)) for k, q in (
    (('fir', 'pine'), (2900, 3.2, 5.6, .8, 1.5, part(.95 * black, .5 * line, .35 * rim, .2 * high_), 1.1, 62, 1.6, .6, .5)), (('birch',), (1500, 2.9, 5.4, .75, 1.3, part(.7 * black * patch, .45 * line * patch, .4 * rim, .06), 1.0, 46, 1.2, .7, .55)),
    ('snag', (420, 4.2, 5.4, .8, 1.4, part(.35 * one, .4 * high_), 1.1, 50, 1, .5, .2)), ('boulder', (700, 2.6, 5.1, .5, 1.5, part(.25 * one, .8 * high_), 1.6, 60, .5, .5, .5)), ('mossy', (700, 1.8, 4.8, .5, 1.4, part(black, .3 * line), 1.4, 40, -.4, .8, .65)),
    ('fallen', (150, 5, 6.4, .8, 1.2, black * open_, .7, 30, 2, .6, .1)), ('stump', (110, 3, 5.4, .8, 1.2, part(black, .5 * line), .8, 30, 2, .6, .2)),
    ('fern', (3300, 1.05, 4.2, .7, 1.4, part(black, .35 * line), 1.2, 20, .2, .95, .7)), ('sapling', (500, 2.2, 5.2, .5, .9, part(.5 * black, .5 * line, .3 * rim), 1.1, 30, .8, .7, .5)), ('heath', (1900, 1.2, 4.4, .6, 1.2, part(.6 * rim, .7 * line, .5 * high_), 1.1, 24, .3, .9, .7)),
    ('pebbles', (900, 1, 3.9, .8, 1.5, one, 1.3, 16, -.5, .85, .4)), ('scree', (420, 2, 5, .6, 1.2, part(.2 * one, high_), 1.5, 26, 0, .8, .5)),
    (('fir', 'pine', 'snag'), (2300, 4.6, 40, 1.0, 1.7, part(black, .7 * line, .5 * rim, .25 * high_), 1.5, 215, 3, 0, .7, 215, 6)))])
def lay(kind, q, side=0, turn=0, scale=1): x, z, a = beside(q, side); put(kind, x, z, a + turn, scale)
u_ = wood.uniform
for n, a, b in PARTS:
    if n == 'Rubble':
        for q in np.arange(a, b, 2.6): s_ = u_(-2.8, 2.8); lay('stone', q, s_, u_(0, 6), u_(.5, .85)); lay('stone', q + 1.2, -s_ * .8 + u_(-.7, .7), u_(0, 6), u_(.35, .7))
    if n == 'Logs':
        for q in np.arange(a + 2, b - 1, 5.2): lay('log', q, u_(-.4, .4), u_(-.12, .12), u_(.72, .95))
    if n == 'Cracked slabs':
        for q in np.arange(a + 2, b - 5, 8.5):
            for s_ in (-2.7, .8, 2.5): lay('stone', q + 1.4 + u_(-.5, .5), s_ + u_(-.4, .4), u_(0, 6), u_(.25, .45))
# The fan of gravel below the gully, and what the stream has left in it
for _ in range(26):
    a, b = u_(-1, 1), u_(5, 19); x, z, _ = beside(CULVERT - 3 + a * (2 + b * .35), -up * b)
    if value_at(trail, x, z) > 4.2: put('stone' if u_() < .5 else 'pebbles', x, z, u_(0, 6), u_(.35, .8))
for q, s_, k in ((3606.6, -2.1, .42), (3608.4, 1.9, .5), (3611.2, -1.1, .34), (3612.6, 2.5, .4)): lay('stone', q, s_, u_(0, 6), k)
# Beside every water: posts that show how deep it stands on the road, one before it and one behind it, and stones that the current has left
for q, far in [(CULVERT, 2), *[(s['metre'], s['half'] * .6) for s in streams[1:]], *[(w[1], 9) for w in WET_ROADS], (9110, 40), (9820, 34)]: lay('gauge', q - far, 3.75, np.pi); lay('gauge', q + far, -3.75)
for s in streams[1:]:
    for _ in range(7): a = u_(-1, 1); lay('stone', s['metre'] + a * s['half'] * .8, u_(-2.9, 2.9), u_(0, 6), u_(.28, .5))
    for _ in range(9): i = int(u_(5, 34)); x, z = s['q'][int(len(s['q']) / 2) - i] + np.array([u_(-1, 1), u_(-1, 1)]) * s['half'] * .8; put('boulder' if u_() < .6 else 'stone', x, z, u_(0, 6), u_(.5, 1.1))
for q in CHECKS: lay('fuelCache', q + 4)
# What a winch can hold on to: trees, large stones, and iron eyes in the gaps
anchors = []; two = lambda v: round(float(v), 2)
POSTS = [(3626, 2.95), (3638, -2.95)] + [(round(s['metre'] + way * (s['half'] + 9)), way * 3.5) for s in streams[1:] for way in (-1, 1)]
# Who comes up the last metres sees the shelter of Platform 17, and no tree in front of it
view = np.array([beside(q, v)[:2] for q in range(16912, 16966, 6) for v in (8, 13, 18)])
for kind in ('fir', 'pine', 'birch', 'snag', 'sapling'): plants[kind] = [p for p in plants.get(kind, []) if np.hypot(*(view - (p[0], p[1])).T).min() > 5]
for kind in ('fir', 'pine', 'birch', 'snag', 'mossy', 'boulder'):
    for x, z, _, k in plants.get(kind, []):
        if 3.4 < value_at(trail, x, z) < 10.2 and (kind not in ('boulder', 'mossy') or k > .85): anchors.append([round(value_at(metre, x, z), 1), x, z])
for q, s_ in POSTS: x, z, t = beside(q, s_); put('ring', x, z, t, 1); anchors.append([round(float(q), 1), round(float(x), 1), round(float(z), 1)])
anchors.sort(); holes = [0, *[a[0] for a in anchors], LONG]
for a, b in zip(holes, holes[1:]):
    for q in np.arange(a + 13, b - 11, 14):
        if q < LONG - 46 and min(abs(q - c) for c in CHECKS) > 5 and abs(q - CULVERT) > 12: x, z, t = beside(q, 3.95 * wood.choice([-1, 1])); put('ring', x, z, t, 1); anchors.append([round(float(q), 1), round(float(x), 1), round(float(z), 1)])
# Rails where the ground falls away beside the tar, lamps of the old road, plates that have broken off
kit = []; pick = np.random.default_rng(71); gone = noise(38, 55); PAVED = [(a, b) for n, a, b in PARTS if n in ('Broken road', 'Cracked slabs')]; paved = lambda q: any(a <= q <= b for a, b in PAVED)
# The old road goes on between the parts that have a name, in the towns and in the canyon. In the wood and along the railway it is gone
tar = lambda q: paved(q) or (q < 1950 or q > 8040) and not any(a <= q <= b for _, a, b in PARTS)
forks = np.concatenate([w['q'][::3] for w in ways] + [link['q'][::3]]); hold = [q for q, _ in POSTS] + [3566, 3668, 13387] + [q for q, far in WET]
def stand(part, q, s_, room, lean=False, sunk=.06, step=4):
    """Where there is room for it: [part, x, z, y, angle, lean]"""
    x, z, a = beside(q, s_)
    if np.hypot(*(forks - (x, z)).T).min() < room or value_at(trail, x, z) < room - .4 or built[int((z + HALF) * PX), int((x + HALF) * PX)] or value_at(water, x, z) < 1 and not 8000 < q < 10100: return False
    u = np.array([np.cos(a), -np.sin(a)]); y0, y1 = (value_at(h, *(np.array([x, z]) + u * t)) for t in (-step / 2, step / 2)); flip = s_ > 0; l = np.arctan2(y1 - y0, step) if lean else 0
    if abs(l) > .42 or abs((y0 + y1) / 2 - float(level[int(q * 2)])) > 1.8: return False
    kit.append([part, two(x), two(z), two((y0 + y1) / 2 - sunk), two(a + (np.pi if flip else 0)), two(-l if flip else l)]); return True
for s_ in (5.7, -5.7):
    for q in np.arange(24, LONG - 60, 3.98):
        x, z, _ = beside(q, np.sign(s_) * 12); drop_ = float(level[int(q * 2)]) - value_at(h, x, z); x, z, _ = beside(q, s_)
        if (tar(q) or 3280 < q < 3980) and (drop_ > .9 or (11100 < q < 14300 or q < 1950 or 3280 < q < 3980) and drop_ > .25) and value_at(gone, x, z) > .33 and min(abs(q - c) for c in CHECKS) > 9 and min(abs(q - c) for c in hold) > 11: stand('rail_b' if pick.random() < .16 else 'rail_a', q, s_, 5.2, True)
for a, b in PAVED:
    for q in np.arange(a + 3, b - 2, 8):
        if value_at(gone, *beside(q)[:2]) > .3 and min(abs(q - c) for c in hold) > 7:
            x, z, t = beside(q); y0, y1 = (value_at(h, *beside(q + d)[:2]) for d in (-1.5, 1.5)); kit.append(['streetdash', two(x), two(z), two((y0 + y1) / 2 + .045), two(t), two(np.arctan2(y1 - y0, 3))])
LAMPS = [(40, 560, 40, .6), (700, 1180, 46, .35), (1300, 1640, 48, .3), (3310, 3440, 44, .5), (3655, 3960, 42, .6), (6240, 6560, 44, .5), (6600, 6900, 42, .6), (8030, 8520, 38, .6), (8600, 9030, 38, .6), (9190, 9760, 38, .65), (9890, 10460, 40, .6), (11040, 11280, 40, .7), (11300, 11900, 34, .85), (11940, 12400, 38, .75), (12500, 12700, 40, .6), (12840, 13200, 40, .7), (13450, 13700, 44, .6), (14060, 14380, 42, .6), (14560, 15080, 46, .5), (15200, 15740, 44, .55), (15840, 16500, 44, .6), (16560, 16900, 36, .8), (16920, 16996, 34, 1)]
for a, b, gap, lit in LAMPS:
    side_ = 1 if pick.random() < .5 else -1
    for i, q in enumerate(np.arange(a, b, gap)): stand('streetlamp' if pick.random() < lit else 'streetdead', q, 6.9 * side_, 6.2) or stand('streetlamp' if pick.random() < lit else 'streetdead', q, -6.9 * side_, 6.2)
for a, b in [(10, 1950), (3290, 3980), (8040, LONG - 70)]:
    for q in np.arange(a + 6, b - 4, 13): (tar(q) or q < 4000) and stand('slab_' + 'abc'[int(pick.integers(3))], q + pick.uniform(-5, 5), pick.choice([-1, 1]) * pick.uniform(7.2, 9), 6.6, False, .22, 2)
from collections import Counter; print(Counter(k[0] for k in kit), len(places), 'places')
anchors.sort(); idx = np.arange(0, M, 6)
data = {'points': [[two(flat[i, 0]), two(flat[i, 1]), two(level[i])] for i in idx], 'length': LONG - 1, 'parts': [[n, a, b] for n, a, b in PARTS], 'extras': EXTRAS, 'camps': CAMPS, 'checks': CHECKS, 'stages': [[n, a, b] for n, a, b in STAGES], 'places': places, 'kit': kit,
    'ways': [{'name': w['name'], 'from': w['a'], 'to': w['b'], 'points': [[two(w['q'][i, 0]), two(w['q'][i, 1]), two(w['y'][i])] for i in range(0, len(w['q']), 6)]} for w in ways],
    'link': [[two(link['q'][i, 0]), two(link['q'][i, 1]), two(link['y'][i])] for i in [*range(0, len(link['q']) - 6, 12), -1]], 'pools': [[two(v) for v in p] for p in POOLS], 'waters': [{'name': s['name'], 'metre': s['metre'], 'half': s['half'], 'speed': s['speed'], 'points': [[two(x), two(z), two(y), *([two(w)] if w > s['half'] + 2.35 else [])] for (x, z), y, w in zip(s['q'], s['y'], s['wide'])], 'pools': [0, 1] if s['name'] == 'Culvert' else []} for s in streams] + [{'name': n, 'metre': q, 'pools': p} for n, q, p in (('Low street', 9110, [2, 3, 4]), ('Laundry street', 9820, [5, 6, 7, 8, 9]), *[(w[0], w[1], [10 + i]) for i, w in enumerate(WET_ROADS)])], 'falls': [[two(v) for v in f] for f in FALLS], 'culvert': [CULVERT, up], 'wide': 4.4, 'end': [two(END[0]), two(END[1]), two(top)], 'anchors': anchors, 'plants': plants}
json.dump({'stages': data['stages'], 'extras': EXTRAS}, open(f'{DATA}/deadzoneTrail.json', 'w'), separators=(',', ':')); data['cuts'] = CUTS; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from deadhalls import setHalls; setHalls(data); json.dump(data, open(f'{DATA}/deadzone.json', 'w'), separators=(',', ':'))
g = np.gradient(level, .5); print('steepest per stage', [round(float(g[a * 2:b * 2].max()), 2) for _, a, b in STAGES], 'down', [round(float(g[a * 2:b * 2].min()), 2) for _, a, b in STAGES]); print('height', level.min().round(1), level.max().round(1), float(h.max()), 'anchors', len(anchors), 'gap', round(max(np.diff([a[0] for a in anchors])), 1), 'plants', sum(map(len, plants.values())), 'KB', os.path.getsize(f'{DATA}/deadzone.json') // 1024, os.path.getsize(f'{WORLD}/trail.png') // 1024, os.path.getsize(f'{WORLD}/soils.png') // 1024)
c = flat[::12]; print('two bends are at least', round(min(float(np.hypot(*(c[i + 12:] - c[i]).T).min()) for i in range(0, len(c) - 13)), 1), 'metres apart')
i = np.arange(3590, 3636, 3) * 2; print('culvert', [(int(k / 2), round(float(level[k]), 2), round(value_at(h, *flat[k]), 2)) for k in i], 'fork above it', round(wy, 1))
if '--show' in sys.argv:
    where = sys.argv[sys.argv.index('--show') + 1]; light = np.clip(.62 + (gx + gy) * .32, .2, 1.1)[..., None]; tone = np.clip(h / 270, 0, 1)[..., None]; col = np.array([62, 78, 70]) * (1 - tone) + np.array([170, 160, 150]) * tone
    out = col * light; out[water < 0] = (60, 130, 170); out[h < 2.6] = (24, 40, 56); out[trail < 4] = (240, 190, 90); out[(trail < 4) & on_way] = (240, 240, 230)
    for q in CHECKS: x, z, _ = beside(q); i, j = int((x + HALF) * PX), int((z + HALF) * PX); out[j - 8:j + 8, i - 8:i + 8] = (230, 60, 40)
    img = Image.fromarray(np.clip(out, 0, 255).astype('u1')); img.resize((1200, 1200), Image.LANCZOS).save(f'{where}/deadzone-map.png'); x, z, _ = beside(CULVERT); x, z = x + HALF, z + HALF; img.crop((int(x - 180), int(z - 180), int(x + 180), int(z + 180))).resize((1080, 1080)).save(f'{where}/deadzone-slice.png')
