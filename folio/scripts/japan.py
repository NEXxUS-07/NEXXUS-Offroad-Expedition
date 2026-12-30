"""Builds the Japan Expedition, the fifth map of the off-road game: twelve kilometres through a made-up mountain valley, from a mill village up to a
relay station. It is the next ring of the map, around Red Rock as that lies around the Safari, with a narrow channel
between the two, a bridge over it (see STRAIT) and a road from there to the first stage. The place is invented; no real road lies here.

    python scripts/japan.py [--show <folder>]          needs numpy, scipy and Pillow

Writes world/japan/heights.bin (1291 x 1291 uint16, row = z, height + 10 metres, x 500), trail.png, soils.png sources/data/japan.json and japanCoast.js. x and z are
turned round in the game, like those of the other lands. "ways" are the longer roads around a hard part: they have as many points as the part they
go around, so a metre of the trail is the same place in the race for everybody, whichever road he took.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates, zoom
from scipy.interpolate import CubicSpline, RBFInterpolator
from offroad import Shape, smooth, width

HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'
LONG, SIZE, R = 12000, 2580., 1291
N = 2580; PX = N / SIZE; HALF = SIZE / 2
line_ = ((np.arange(N) + .5) / PX - HALF).astype('f4'); X, Z = np.meshgrid(line_, line_)
def noise(cell, seed, n=N):
    r = np.random.default_rng(seed); k = int(SIZE / cell) + 4
    return np.clip(zoom(r.random((k, k)).astype('f4'), n / (k - 3), order=3)[:n, :n], 0, 1)
def value_at(a, x, z): return float(a[int(np.clip((z + HALF) * PX, 0, N - 1)), int(np.clip((x + HALF) * PX, 0, N - 1))])

# ---------------------------------------------------------------------------------------------------------------------------------- The way
# Once around Red Rock, in bends between the channel and the outer sea. Angles in degrees, as in these files: the bridge comes in at - 92
red = np.fromfile(f'{WORLD}/redrock/heights.bin', '<u2').reshape(1191, 1191) / 500. - 10; q = np.arange(1191) * 1.5 - 892.5; rx, rz = np.meshgrid(q, q); far = np.hypot(rx, rz); rock_ = (red > 2.9) & (far > 541)
turned = np.degrees(np.arctan2(rz, rx))[rock_].round().astype(int) % 360; edge_ = np.zeros(360); np.maximum.at(edge_, turned, far[rock_])
round_ = lambda a, s: gaussian_filter1d(a, s, mode='wrap')
STRAIT = (-25., -745., 26.); DOOR = float(np.degrees(np.arctan2(STRAIT[1], STRAIT[0]))); from_door = np.abs((np.arange(360) - DOOR + 180) % 360 - 180)
hull = np.max([np.roll(edge_, k) for k in range(-4, 5)], axis=0); inner_ = np.maximum(round_(hull, 4) + 24, hull + 13); k = np.exp(-(from_door / 5.) ** 4); inner_ = inner_ * (1 - k) + (np.hypot(*STRAIT[:2]) - 4) * k
wide_ = np.maximum(round_(np.max([np.roll(inner_, k) for k in range(-7, 8)], axis=0), 7), inner_); outer_ = np.minimum(round_(wide_, 5) + 352, 1262)
at_angle = lambda table, a: np.interp(np.asarray(a) % 360, np.arange(361), np.append(table, table[0]))
polar = lambda a, r: (float(np.cos(np.radians(a)) * r), float(np.sin(np.radians(a)) * r))
def between(a, u): i, o = at_angle(wide_, a) + 52, at_angle(outer_, a) - 56; return i + (o - i) * u
BOW = 1.3
def walk(seed=134):
    """From side to side all around. No two bends alike: long easy ones, short hooks, some nearly straight"""
    r = np.random.default_rng(seed); a = DOOR + 5; out = [polar(a + k * 5.2, between(a + k * 5.2, u)) for k, u in ((0, .16), (1, .24), (2, .3), (3, .28))]; a += 15.6; side = 1
    while a < DOOR + 341:
        a += r.uniform(6.4, 9); u = r.choice([.02, .1, .2, .3], p=[.36, .32, .2, .12]); u = 1 - u if side > 0 else u; b = between(a, u); out += [polar(a - BOW, b - side * 5), polar(a, b), polar(a + BOW, b - side * 5)]; side = -side
    return out + [polar(a + 4.6, between(a + 4.6, .62)), polar(a + 8.4, between(a + 8.4, .82))]
PLAN = walk()
def lay_out(points, metres, soft=5):
    p = np.array(points, float); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); f = CubicSpline(s, p); q = f(np.arange(0, s[-1], .5))
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); return s, q
s_, q_ = lay_out(PLAN, LONG); print('plan', round(s_[-1]))
# Its bends grow until it is exactly as long as it says
middle_ = gaussian_filter1d(q_, 190, axis=0, mode='nearest')
def pushed(k):
    ends = smooth(120, 300, s_) * (1 - smooth(s_[-1] - 260, s_[-1] - 60, s_)); w = np.sin(s_ / 41) * 3.2 * ends; t = np.gradient(q_, axis=0); t /= np.hypot(*t.T)[:, None]
    p = q_ + (q_ - middle_) * (k * ends)[:, None] + np.column_stack([-t[:, 1], t[:, 0]]) * w[:, None]; p = gaussian_filter1d(p, 11, axis=0, mode='nearest'); return np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]), p
lo, hi = 0., 4.
for _ in range(40):
    k = (lo + hi) / 2; s, p = pushed(k); lo, hi = (k, hi) if s[-1] < LONG + 6 else (lo, k)
print('push', round(k, 2), 'long', round(s[-1], 1))
m = np.arange(0, LONG, .5); M = len(m); flat = np.column_stack([np.interp(m, s, p[:, i]) for i in range(2)])
tangent = np.gradient(flat, axis=0); tangent /= np.hypot(*tangent.T)[:, None]; across = np.column_stack([-tangent[:, 1], tangent[:, 0]])
bend = np.abs(np.gradient(np.unwrap(np.arctan2(tangent[:, 1], tangent[:, 0])), .5)); print('tightest bend, metres', round(1 / gaussian_filter1d(bend, 4).max(), 1))

STAGES = [('Mill Village', 0, 1500), ('Bamboo Hollow', 1500, 3501), ('Lantern Falls', 3501, 5001), ('Old Railway', 5001, 7002), ('Cedar Washout', 7002, 10002), ('Cloud Observatory', 10002, LONG - 1)]
borders = [b for _, _, b in STAGES[:-1]]
# Where the longer road leaves and comes back: [from, to, how far aside, which side, how high above the direct one]
WAYS = [('Gravel lane', 1800, 2520, 30, 1, 3.), ('Upper bridge', 3951, 4161, 13, 1, 2.6), ('Forest road', 8241, 8541, 19, -1, 1.)]
TUNNELS = [('Old portal', 4422, 4503, 1), ('Short bore', 5400, 5511, 2), ('Long bore', 5700, 6012, 2)]
PARTS = [
    ('Stone street', 14, 322), ('Plank bridge', 366, 384), ('Old gravel', 420, 600), ('Steep climb', 640, 662), ('Roots', 760, 800), ('Clay', 930, 962), ('Side slope', 1090, 1124), ('Rock garden', 1240, 1268), ('Leaf track', 1330, 1400),
    ('Clay', 1840, 1892), ('Roots', 1930, 1980), ('Clay hole', 2016, 2050), ('Clay ruts', 2110, 2160), ('Swamp', 2204, 2246), ('Wet roots', 2286, 2330), ('Clay', 2376, 2424), ('Leaf track', 2640, 2730), ('Creek', 2836, 2858), ('Steep climb', 3020, 3043), ('Logs', 3140, 3172), ('Side slope', 3290, 3328), ('Plank bridge', 3423, 3441),
    ('Old gravel', 3560, 3680), ('Rock garden', 3740, 3772), ('Wet stone', 3850, 3946), ('Spillway', 4024, 4060), ('Wet stone', 4170, 4418), ('Tunnel', 4420, 4506), ('Old gravel', 4530, 4600), ('Rock steps', 4660, 4702), ('Roots', 4770, 4806), ('Side slope', 4870, 4910),
    ('Old ballast', 5060, 5290), ('Tunnel', 5398, 5514), ('Old ballast', 5520, 5690), ('Tunnel', 5698, 6016), ('Old ballast', 6040, 6250), ('Logs', 6340, 6372), ('Clay', 6480, 6520), ('Rock garden', 6640, 6680), ('Steep climb', 6790, 6814),
    ('Leaf track', 7080, 7190), ('Wet roots', 7290, 7340), ('Clay hole', 7430, 7470), ('Steep climb', 7590, 7615), ('Logs', 7730, 7768), ('Creek', 7900, 7922), ('Clay ruts', 8060, 8112), ('Washout', 8300, 8480), ('Leaf track', 8620, 8700), ('Rock steps', 8800, 8851), ('Swamp', 8960, 9004), ('Side slope', 9130, 9176), ('Clay hole', 9310, 9352), ('Steep climb', 9470, 9496), ('Roots', 9620, 9670),
    ('Ridge', 10160, 10330), ('Rock garden', 10440, 10490), ('Side slope', 10620, 10668), ('Rock steps', 10780, 10831), ('Steep climb', 10950, 10975), ('Ridge', 11080, 11290), ('Rock garden', 11390, 11430), ('Steep climb', 11540, 11563), ('Old gravel', 11640, 11900)]
CHECKS = [498, 1020, 1500, 1743, 2580, 3060 + 30, 3501, 3810, 4320, 5001, 5604, 6120, 6570, 7002, 7530, 8190, 8580, 9240, 9780, 10002, 10560, 11160, 11490]
CAMPS = borders
EXTRAS = [['Cross axle', 852, 872], ['Crest', 1180, 1200], ['Cross axle', 2766, 2786], ['Rock slabs', 3210, 3230], ['Crest', 4730, 4750], ['Rock slabs', 6420, 6440], ['Crest', 6900, 6920], ['Cross axle', 7380, 7400], ['Rock slabs', 7820, 7840], ['Crest', 8730, 8750], ['Cross axle', 9400, 9420], ['Rock slabs', 9560, 9580], ['Cross axle', 10520, 10540], ['Rock slabs', 10890, 10910]]
# Those of Shape have their own names for the same thing
SAME = {'Clay': 'Mud', 'Clay hole': 'Mud hole', 'Clay ruts': 'Ruts'}

level_plan = [(0, 18), (330, 18.4), (700, 19.5), (1500, 23), (1800, 24), (2520, 30), (3200, 37), (3500, 39), (3900, 40), (4042, 37.5), (4160, 40), (4420, 42.5), (4510, 43), (5000, 47), (5400, 49), (6012, 53), (6600, 57), (7000, 62), (7700, 66), (8300, 71), (8480, 74), (9000, 77), (10000, 84), (10500, 91), (11100, 89), (11600, 94), (12000, 95)]
way = np.interp(m, *np.array(level_plan, float).T); way = gaussian_filter1d(way, 70, mode='nearest')
calm = np.max([smooth(a - 30, a, m) * (1 - smooth(b, b + 30, m)) for a, b in [(0, 420), (3850, 4530), (5040, 6050), (8230, 8550), (11850, LONG)]], axis=0)
way += (1 - calm) * (1.9 * np.sin(m / 58) + 1.1 * np.sin(m / 21 + 1))
shape = Shape([[SAME.get(n, n), a / LONG, b / LONG] for n, a, b in PARTS], [c / LONG for c in CAMPS], LONG, M, [.3, .34, .42, .46, .5, .5, .54, .56, .58, .6])
level, cut = shape.lift(way); within = shape.within
def span(a, b, soft=6): return smooth(a - soft, a, m) * (1 - smooth(b, b + soft, m))
# The spillway: a flat ford, a hand deep. Creeks are deeper and short
for a, b, deep in ((4024, 4060, .55), (2836, 2858, .8), (7900, 7922, .8)):
    k = span(a, b, 9); low = level[int(a * 2) - 24:int(b * 2) + 24].min() - deep * .5; level = level * (1 - k) + low * k
# The washout climbs in two steps, and between them lies a bench as long as two cars
WASH = (8300, 8480); a, b = WASH; base, top_ = level[int((a - 20) * 2)], level[int((a - 20) * 2)] + 8.6
lift = 4.3 * smooth(a + 14, a + 44, m) + 4.3 * smooth(a + 96, a + 126, m); k = span(a - 20, b, 1); level = np.where((m >= a - 20) & (m <= b), base + lift, level)
after = m > b; level[after] += (level[int(b * 2) - 1] - level[int(b * 2) + 1]) * (1 - smooth(b, b + 160, m[after]))
# No step where two parts meet, and nothing steeper than a stage may have
level = gaussian_filter1d(level, 2.2, mode='nearest')
most = np.interp(m, [0, *borders, LONG], [.36, .42, .46, .46, .52, .55, .55]) / 2
for i in range(1, M): level[i] = min(level[i], level[i - 1] + most[i])
for i in range(M - 2, -1, -1): level[i] = min(level[i], level[i + 1] + most[i] * 1.1)
level = gaussian_filter1d(level, 1.5, mode='nearest'); level[m > LONG - 44] = level[int((LONG - 44) * 2)]

# The longer roads, half a metre in the direct one is a little more on them
ways = []
for name, a, b, far, side, high in WAYS:
    i, j = a * 2, b * 2; t = np.linspace(0, 1, j - i + 1); out = far * smooth(0, .2, t) * (1 - smooth(.8, 1, t)); middle = gaussian_filter1d(flat, 26, axis=0, mode='nearest')[i:j + 1]
    n = gaussian_filter1d(across, 40, axis=0, mode='nearest')[i:j + 1]; k = smooth(0, .1, t) * (1 - smooth(.9, 1, t)); q = flat[i:j + 1] * (1 - k[:, None]) + middle * k[:, None] + n * (out * side)[:, None]
    q = gaussian_filter1d(q, 12, axis=0, mode='nearest'); f = smooth(0, .02, t) * (1 - smooth(.98, 1, t)); q = flat[i:j + 1] * (1 - f[:, None]) + q * f[:, None]
    y = level[i] + (level[j] - level[i]) * smooth(0, 1, t) + high * np.sin(np.pi * t) ** 2; f = smooth(0, .05, t) * (1 - smooth(.95, 1, t)); y = level[i:j + 1] * (1 - f) + y * f
    ways.append(dict(name=name, a=a, b=b, q=q, y=gaussian_filter1d(y, 6, mode='nearest'))); print(name, 'aside', round(max(float(np.hypot(*(flat - p).T).min()) for p in q[::40]), 1), 'long', round(np.hypot(*np.diff(q, axis=0).T).sum()), 'instead of', b - a, 'steepest', round(float(np.abs(np.gradient(y) / np.hypot(*np.gradient(q, axis=0).T)).max()), 2))

# From the bridge over the strait down to the first stage. The bridge itself is in sources/Game/Worlds/Strait.js, its ends in sources/data/lands.js
foot = 0; to = flat[0]; out_ = np.array(STRAIT[:2]) / np.hypot(*STRAIT[:2])
f = CubicSpline([0, .16, .6, .86, 1], np.array([STRAIT[:2], np.array(STRAIT[:2]) + out_ * 17, np.array(STRAIT[:2]) + out_ * 58 + tangent[0] * 6, to - tangent[0] * 16 + across[0] * -3, to])); q = f(np.linspace(0, 1, 2000)); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
q = np.column_stack([np.interp(np.arange(0, s[-1], .5), s, c) for c in q.T]); t = np.linspace(0, 1, len(q)); link = dict(q=q.copy(), y=STRAIT[2] + (level[foot] - STRAIT[2]) * smooth(.06, .97, t)); print('road to the strait', round(s[-1]), 'm from metre', foot // 2, 'steepest', round(float(np.abs(np.diff(link['y'])).max() * 2), 2))

# ------------------------------------------------------------------------------------------------------------------------------- The land
def nearest(q):
    grid = np.zeros((N, N), bool); i, j = ((q + HALF) * PX).astype(int).clip(0, N - 1).T; grid[j, i] = True; index = np.zeros((N, N), 'i4'); index[j, i] = np.arange(len(q))
    away, (nj, ni) = distance_transform_edt(~grid, return_indices=True); return (away / PX).astype('f4'), index[nj, ni]
main, near = nearest(flat)
everything = np.concatenate([flat, *[w['q'] for w in ways], link['q']]); road_y = np.concatenate([level, *[w['y'] for w in ways], link['y']]); trail, which = nearest(everything); on_way = which >= M; y_at = road_y[which]
aside = (X - flat[near, 0]) * across[near, 0] + (Z - flat[near, 1]) * across[near, 1]
known = np.concatenate([flat[::36], *[w['q'][200:-200:36] for w in ways], link['q'][:-60:36]]); known_y = np.concatenate([level[::36], *[w['y'][200:-200:36] for w in ways], link['y'][:-60:36]])
grid_ = np.arange(-HALF, HALF + 9, 9.); cells = np.meshgrid(grid_, grid_)
body = RBFInterpolator(known, known_y, kernel='linear', neighbors=24)(np.column_stack([c.ravel() for c in cells])).reshape(cells[0].shape)
body = map_coordinates(gaussian_filter(body, .8), [(Z + HALF) / 9, (X + HALF) / 9], order=1, mode='nearest').astype('f4')
wild = smooth(5.2, 19, trail)
# Steep wooded hills with sharp backs between the bends, one side higher than the other, and long gullies
turn_ = 2.6 * noise(190, 11); ridge = np.abs(np.sin(np.pi * (X / 128 + Z / 171 + turn_))) ** .8; knoll = smooth(.35, .85, noise(62, 9)); gully = np.abs(noise(46, 5) - .5) * 2
village = gaussian_filter(((near < 700) & (trail < 80)).astype('f4'), 14)
rise = 15 * ridge * smooth(12, 58, trail) + 7.5 * knoll * smooth(8, 34, trail) - 3.2 * (1 - gully) * smooth(8, 26, trail)
top_end = gaussian_filter(smooth(9900, 10500, near / 2.).astype('f4'), 26); rise *= 1 - .45 * top_end; rise *= 1 - .82 * village * smooth(75, 40, trail)
h = body + wild * (rise + 1.2 * noise(11, 13) - .6)
# Rock looks out where it is steep: a few beds, not the tables of the desert
beds = 5.2; bent = h + 3.5 * noise(80, 14); t = bent / beds; stepped = beds * (np.floor(t) + smooth(.2, .8, t % 1)) - (bent - h); crag = smooth(.62, .8, noise(74, 21)) * wild * smooth(16, 40, trail); h += (stepped - h) * crag * .8
# The coast: cliffs down to a narrow beach. The sea stands at 3. Higher hills along it, but towards the bridge it is open
RAD = np.hypot(X, Z); ANG = np.degrees(np.arctan2(Z, X)); landing = np.exp(-(np.hypot(X - STRAIT[0], Z - STRAIT[1]) / 46) ** 4)
inland = np.minimum(RAD - at_angle(inner_, ANG) - 9 * (1 - landing) * (noise(23, 81) - .3), at_angle(outer_, ANG) + 30 * (noise(150, 85) - .5) + 24 * (noise(48, 86) - .5) + 9 * (noise(17, 82) - .5) - RAD); inland = np.maximum(inland, 30 - .55 * main).astype('f4')
h += 11 * np.exp(-((inland - 44) / 20) ** 2) * smooth(14, 44, trail) * (1 - np.exp(-(np.hypot(X - STRAIT[0], Z - STRAIT[1]) / 120) ** 4))
# The hanging valley beside the falls: a wall on the left, a pool below it
FALL = 4108; i = FALL * 2; side_ = -1; fx, fz = flat[i] + across[i] * side_ * 27; low = float(level[4042 * 2]) - 2.2; tall = 17.
u = (X - fx) * across[i, 0] * side_ + (Z - fz) * across[i, 1] * side_; v = (X - fx) * tangent[i, 0] + (Z - fz) * tangent[i, 1]
gap = np.exp(-(v / 34) ** 4) * smooth(60, 30, u) * smooth(-32, -15, u); behind = smooth(3.5, 7.5, u + 2.4 * (noise(9, 61) - .5)); k = gap * smooth(8, 13, trail)
h = h * (1 - k) + (low * (1 - behind) + np.maximum(h, low + tall + 3 * noise(20, 62)) * behind) * k
pool = np.hypot(u + 4.5, v); k = smooth(13, 8, pool) * smooth(6, 9, trail); h = h * (1 - k) + np.minimum(h, low - 1.3) * k
# The slot in the wall where the water comes over
k = np.exp(-(v / 3.1) ** 4) * smooth(3, 6, u) * smooth(46, 40, u); h = h * (1 - k) + np.minimum(h, low + tall - .8) * k
# The river: from the pool under the bend, over the spillway, along the way down and past the mill
BRIDGE = 3432
RIVER = [(fx, fz), tuple(flat[4078 * 2] + across[4078 * 2] * -13), tuple(flat[4042 * 2] + across[4042 * 2] * -7), tuple(flat[4042 * 2]), tuple(flat[4042 * 2] + across[4042 * 2] * 26)]
def beside(q, side=0): k = int(np.clip(q * 2, 0, M - 1)); return flat[k, 0] + across[k, 0] * side, flat[k, 1] + across[k, 1] * side, float(np.arctan2(-tangent[k, 1], tangent[k, 0]))
# The long way down to the village: on the inner side of the ring, across, and along the outer side. It keeps away from every bend
high_ = flat[BRIDGE * 2]; c = across[BRIDGE * 2]; every = np.concatenate([flat[::8], *[w['q'][::8] for w in ways]]); ea, er = np.degrees(np.arctan2(every[:, 1], every[:, 0])) % 360, np.hypot(*every.T)
def along(a, b, side):
    out = []
    for q in np.linspace(a, b, max(3, int(abs(b - a) / 3))):
        near_ = np.abs((ea - q + 180) % 360 - 180) < 3.4; r_ = er[near_].min() - 30 if side > 0 else er[near_].max() + 30; out.append((q, min(max(r_, at_angle(inner_, q) + 26), at_angle(outer_, q) - 40)))
    out = np.array(out); out[:, 1] = gaussian_filter1d(out[:, 1], 1., mode='nearest'); return [polar(q, r_) for q, r_ in out]
turn_at = lambda q: float(np.degrees(np.unwrap(np.arctan2(flat[:, 1], flat[:, 0])))[int(q * 2)])
down = along(turn_at(4042) - 3, turn_at(BRIDGE) + 3, 1) + [tuple(high_ + c * 24), tuple(high_), tuple(high_ - c * 24)] + along(turn_at(BRIDGE) - 3, turn_at(375) + 3, -1)
bridge = flat[375 * 2]; c = across[375 * 2]; a = turn_at(375); RIVER += down + [tuple(bridge - c * 26), tuple(bridge), tuple(bridge + c * 26), polar(a - .6, (at_angle(inner_, a) + np.hypot(*(bridge + c * 26))) / 2), polar(a - 1.4, at_angle(inner_, a - 1.4) - 5)]
p = np.array(RIVER, float); sr = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); f = CubicSpline(sr, p); river = f(np.arange(0, sr[-1], 1.5)); river = gaussian_filter1d(river, 2, axis=0, mode='nearest')
rs = np.arange(len(river)) * 1.5; ford = int(np.argmin(np.hypot(*(river - flat[4042 * 2]).T))); under = int(np.argmin(np.hypot(*(river - bridge).T))); second = int(np.argmin(np.hypot(*(river - high_).T)))
ry = np.interp(np.arange(len(river)), [0, ford - 6, ford + 10, second, under, len(river) - 1], [low - .15, float(level[4042 * 2]) + .28, float(level[4042 * 2]) - .4, float(level[BRIDGE * 2]) - 3.6, float(level[375 * 2]) - 3.4, 3.4])
ry = np.minimum.accumulate(np.maximum(ry, np.interp(np.arange(len(river)), [0, len(river) - 1], [0, 0]))); ry[:ford - 6] = float(level[4042 * 2]) + .28
r_away, r_near = nearest(river); rw = 3.6 + 1.2 * noise(26, 71); bed = ry[r_near] - 1.15 * smooth(rw, rw - 2.4, r_away) - .1
bank = ry[r_near] + .25 + .42 * np.maximum(0, r_away - rw) ** 1.12; bed = np.where(r_away < rw, bed, np.minimum(h, bank)); is_ford = np.exp(-(np.hypot(X - flat[4042 * 2, 0], Z - flat[4042 * 2, 1]) / 17) ** 6)
k = smooth(rw + 24, rw + 5, r_away) * np.where(np.minimum(np.hypot(X - bridge[0], Z - bridge[1]), np.hypot(X - high_[0], Z - high_[1])) < 12, 1, smooth(4.6, 9, trail)); h = h * (1 - k) + bed * k
water = r_away - rw
print('river', len(river), 'from', ry[0].round(1), 'to', ry[-1].round(1), 'crosses the trail at', [round(float(near[int((z + HALF) * PX), int((x + HALF) * PX)]) / 2) for x, z in river[::6] if value_at(main, x, z) < 3])

# Small brooks that stand in a hollow of the way
POOLS = []
for a, b in ((2836, 2858), (7900, 7922)):
    x, z, _ = (*flat[int((a + b))], 0); y = float(level[int(a + b)]) + .42; POOLS.append([x, z, y, 8.5]); far = np.hypot(X - x, Z - z); k = smooth(9, 5.5, far) * smooth(3.6, 6, trail); h = h * (1 - k) + (y - .5) * k; k = smooth(7.5, 9.5, far) * smooth(15, 12, far) * smooth(4, 6, trail); h = np.maximum(h, (y + .25) * k + h * (1 - k))
k = smooth(-3, 9, inland + 3 * (noise(7, 83) - .5)); shore_ = 3 - .22 * np.maximum(0, 6 - inland).clip(0, 14) + .1 * inland.clip(0, 9)
h = np.where(inland < 24, h * k + np.minimum(h, shore_) * (1 - k), np.maximum(h, 0)); water = np.minimum(water, inland - 5)
# The bed of the roads
camp = shape.camp; street = span(14, 322, 10)[near] * (~on_way); inside = np.max([span(a, b, 2) for _, a, b, _ in TUNNELS], axis=0)[near] * (~on_way); open_cut = np.max([span(a, b, 8) for a, b in ((5511, 5700), (4380, 4422), (5360, 5400), (6012, 6050))], axis=0)[near] * (~on_way)
broad = 3.3 + 4.6 * camp[near] + 2.6 * street + 1.4 * inside + 1.2 * open_cut + 3.2 * span(5580, 5612, 6)[near] * (aside > 0); broad = np.where(on_way, 3.6, broad); on = 1 - smooth(broad, broad + 2.8, trail)
sea_side = np.sign(gaussian_filter1d(np.sin(m / 210.), 40)); tilt = -within('Side slope', 8)[near] * (.2 + .1 * near / M) * aside * sea_side[near]
grade = np.where(on_way, 0, np.clip(tilt, -1.5, 1.5)); target = y_at + grade
# The washout: the direct lane hangs to one side and is broken
wash = span(8302, 8446, 6)[near] * (~on_way); target += wash * (.12 * np.clip(aside, -4, 4) + .22 * (noise(5, 77) - .5))
h = h * (1 - on) + target * on
wall = (1 - within('Side slope', 6)) * (1 - camp) * (1 - within('Spillway', 10)) * (1 - within('Creek', 8)) * (1 - span(0, 340)) * (1 - within('Ridge', 8)) * smooth(20, 40, m) * (1 - smooth(LONG - 80, LONG - 60, m)); narrow = width(m, borders)[near]
h += .42 * np.exp(-((trail - 4.3) / 1.1) ** 2) * np.where(on_way, .6, wall[near]) * (1 - inside)
# Below a roof the hill is a trench: scripts and game put the vault and the ground on top over it
side_wall = smooth(4.7, 6.6, main); k = inside * smooth(30, 16, main); h = h * (1 - k) + (y_at * (1 - side_wall) + np.maximum(h, y_at + 8.6) * side_wall) * k
k = open_cut * smooth(26, 12, trail); h = h * (1 - k) + (y_at * (1 - smooth(5.6, 11, trail)) + np.maximum(h, y_at + 5.4) * smooth(5.6, 11, trail)) * k
# The bridge over the river at the village: the ground goes down below it
for q in shape.bridges: k = np.exp(-((aside) / 40) ** 4) * np.exp(-(((near / 2.) - q) / 5.2) ** 4) * smooth(14, 9, main) * (~on_way); h = h * (1 - k) + np.minimum(h, float(level[int(q * 2)]) - 4.3) * k
up = ways[1]; UP = up['q'][int((4042 - up['a']) * 2)]; k = np.exp(-(np.hypot(X - UP[0], Z - UP[1]) / 6.2) ** 6); h = h * (1 - k) + np.minimum(h, float(ry[int(np.argmin(np.hypot(*(river - UP).T)))]) - .9) * k
# The street lies level, with room for the houses on both sides
k = village * smooth(330, 300, near / 2.) * smooth(24, 15, trail) * smooth(9, 12, water); h = h * (1 - k) + (y_at + .12) * k
# The end: a yard in front of the station, high over the valley
END = flat[int((LONG - 26) * 2)]; top = float(level[-1]); e = np.hypot(X - END[0], Z - END[1]); k = 1 - smooth(17, 25, e); h = h * (1 - k) + top * k
START = flat[14]; k = 1 - smooth(9, 15, np.hypot(X - START[0], Z - START[1])); h = h * (1 - k) + level[14] * k
# Every station has a level place beside the way, dry and large enough for the longest car
for c in CHECKS:
    x, z, _ = beside(c, 0); k = (1 - smooth(5.6, 9, np.hypot(X - x, Z - z))) * smooth(3.4, 4.6, trail); h = h * (1 - k) + (level[int(c * 2)] + .1) * k
h = gaussian_filter(h, .62); h = np.where(inland > 12, np.clip(h, np.where(r_away < 9, 2.2, 3.5), 118), h.clip(-.5, 118))

# ------------------------------------------------------------------------------------------------------------------------------- Files
os.makedirs(f'{WORLD}/japan', exist_ok=True)
gj, gi = np.meshgrid((np.arange(R) * 2.) * PX - .5, (np.arange(R) * 2.) * PX - .5, indexing='ij'); small = lambda a: map_coordinates(np.asarray(a, 'f4'), [gj, gi], order=1, mode='nearest')
H = small(h); ((H + 10) * 500 + .5).clip(0, 65535).astype('<u2').tofile(f'{WORLD}/japan/heights.bin')
gy, gx = np.gradient(gaussian_filter(h, 1.2) * PX); steep = np.hypot(gx, gy)
# Red: bare rock. Green: gravel and earth without plants. Blue: damp moss below trees and at the water
rock = np.maximum(smooth(.85, 1.25, steep), crag * smooth(.5, .9, steep)); earth = np.maximum(smooth(6.5, 4.6, trail), smooth(2.5, .5, water)); earth = np.maximum(earth, village * smooth(20, 12, trail) * (near / 2. < 330))
damp = np.clip(smooth(.35, .75, noise(38, 22)) + smooth(14, 3, water), 0, 1) * (1 - .8 * top_end)
half = lambda a: Image.fromarray(np.clip(a * 255, 0, 255).astype('u1')); Image.fromarray(np.dstack([np.array(half(small(v))) for v in (rock, earth, damp)])).save(f'{WORLD}/japan/soils.png', optimize=True)
Image.fromarray(np.clip(gaussian_filter(trail / np.where(on_way, 1, narrow), .55) / 8 * 255, 0, 255).astype('u1')).resize((2048, 2048), Image.BILINEAR).save(f'{WORLD}/japan/trail.png', optimize=True)

# ------------------------------------------------------------------------------------------------------------------------------- Plants
wood = np.random.default_rng(41); taken = np.zeros((N, N), bool); plants = {}; camp_room = camp[near] * (trail < 10)
metre = near / 2.; in_ = lambda a, b, soft=60: smooth(a - soft, a + soft, metre) * (1 - smooth(b - soft, b + soft, metre))
clear_view = np.ones((N, N), 'f4')
# One sees the falls from the bend before them, the village from its street and from the last yard
clear_view[(np.abs(v) < 26) & (u < 9) & (u > -32)] = 0; clear_view[(metre < 330) & (trail < 27) & (main < 40)] = 0
eye = END; away_ = np.hypot(X - eye[0], Z - eye[1]); look = np.arctan2(Z - eye[1], X - eye[0]); clear_view[(away_ < 75) & (np.abs(np.angle(np.exp(1j * (look - np.arctan2(flat[320, 1] - eye[1], flat[320, 0] - eye[0]))))) < .75)] = 0
roof = np.max([span(a, b, 1) for _, a, b, _ in TUNNELS], axis=0)[near] * (main < 9)
def put(kind, x, z, rot, scale): plants.setdefault(kind, []).append([round(float(x), 1), round(float(z), 1), round(float(rot) % 6.283, 2), round(float(scale), 2)])
def forest(kind, count, gap, clear, lo, hi, where, most=1.1, far=99, dry=1.2, belt=0., view=True, kin=.6, wide=90, start=0):
    # kin: how many stand beside another one of their sort, as they grow from its roots and seeds
    done = tries = 0; r = int(gap * PX); mine = []
    while done < count and tries < count * 70:
        tries += 1; k = int(wood.integers(16, len(everything) - 60)); n = across[min(k, M - 1)] if k < M else None
        a = wood.uniform(0, 6.283); d = wood.uniform(clear, clear + 9) if wood.random() < belt else wood.uniform(clear + start, wide); x, z = everything[k] + np.array([np.cos(a), np.sin(a)]) * d
        if mine and wood.random() < kin: d = gap * wood.uniform(1.02, 2.3); x, z = np.array(mine[int(wood.integers(max(0, len(mine) - 60), len(mine)))]) + np.array([np.cos(a), np.sin(a)]) * d
        if max(abs(x), abs(z)) > HALF - 9 or value_at(inland, x, z) < 15: continue
        t = value_at(trail, x, z)
        if t < clear or t > far or wood.random() > value_at(where, x, z) or value_at(water, x, z) < dry or value_at(steep, x, z) > most or value_at(camp_room, x, z) > .3 or value_at(roof, x, z) > .5 or view and not value_at(clear_view, x, z) or np.hypot(x - END[0], z - END[1]) < 19 or np.hypot(x - START[0], z - START[1]) < 11: continue
        i, j = int((x + HALF) * PX), int((z + HALF) * PX)
        if taken[max(0, j - r):j + r + 1, max(0, i - r):i + r + 1].any(): continue
        taken[j, i] = True; mine.append((x, z)); put(kind if isinstance(kind, str) else kind[int(wood.integers(len(kind)))], x, z, wood.uniform(0, 6.28), wood.uniform(lo, hi)); done += 1
    return done
one = np.ones((N, N), 'f4'); grove = np.maximum(in_(1620, 3420), in_(3560, 4180, 40) * .8); cedars = np.maximum(in_(7050, 9950), .35 * in_(4500, 7000)); high = in_(10150, 12100); low_ = np.maximum(in_(-100, 1560), in_(3400, 7000)); sunlit = smooth(.5, .7, noise(50, 31))
behind = np.where(clear_view > 0, 1., smooth(60, 90, trail)); soft_ = smooth(.42, .62, noise(26, 33)); part = lambda *a: np.clip(sum(a), 0, 1)
print([(k, forest(k, *q)) for k, q in (
    # Maples first: single ones that hang over the road and small groups. Then what stands thick
    (('maple', 'maple2'), (520, 4.6, 5.3, .8, 1.3, part(low_ * (.35 + .65 * sunlit), .3 * grove * sunlit, .22 * cedars * sunlit, .3 * high * sunlit), .95, 46, 1.2, .75, True, .45)),
    (('grove', 'grove2'), (3300, 2.1, 5.2, .75, 1.3, part(grove, .14 * low_ * soft_), 1.0, 34, .8, .85, True, .62)),
    (('cedar', 'cedar2'), (2300, 3.1, 5.6, .8, 1.45, part(cedars, .22 * low_ * (1 - sunlit)), 1.2, 60, 1.6, .65, True, .5)),
    ('broadleaf', (560, 4.6, 6.2, .8, 1.3, part(low_ * .7, .12 * grove), 1.0, 85, 2, .3, True, .4)), ('lowpine', (780, 3.6, 5.6, .8, 1.55, part(high, .05 * cedars, .06 * low_), 1.0, 90, 2, .4, True, .5)),
    ('mossRock', (900, 1.7, 4.7, .45, 1.45, part(one - .6 * high), 1.4, 46, -.6, .8, True, .72)), ('boulder', (420, 2.6, 5.1, .55, 1.5, part(.2 + high), 1.6, 60, .5, .5, True, .5)), ('stump', (90, 3, 5.2, .8, 1.2, cedars, .8, 30, 2, .6, True, .2)),
    ('azalea', (1300, 1.3, 4.7, .7, 1.3, part(low_ * .8, .3 * grove, .3 * cedars, .7 * high), 1.0, 26, .4, .85, True, .7)), ('sasa', (3300, 1.05, 4.1, .7, 1.35, part(grove, .7 * cedars, .5 * low_ * soft_), 1.1, 20, .3, .95, True, .75)),
    ('bracken', (3300, 1.05, 4.1, .7, 1.4, part(.95 * cedars, .5 * grove, .75 * low_, .4 * high), 1.2, 20, .2, .95, True, .7)), ('sedge', (2400, .8, 3.9, .7, 1.3, part(.8 * low_, .6 * high, .4 * cedars, .4 * grove), 1.1, 16, -.2, .97, False, .7)),
    ('pampas', (2100, 1.1, 4.4, .75, 1.35, part(high, .22 * low_ * sunlit), 1.0, 40, .3, .8, False, .8)), ('pebbles', (500, 1, 3.9, .8, 1.5, one, 1.3, 16, -.5, .85, True, .4)),
    # The slopes behind, up to where the mist begins: woods with a red crown here and there
    (('cedar', 'cedar2'), (1500, 4.4, 40, 1.0, 1.7, part(.25 * one, cedars, .35 * high), 1.5, 215, 3, 0, False, .72, 215, 6)), (('broadleaf', 'broadleaf', 'broadleaf', 'maple', 'maple2'), (1700, 4.8, 40, 1.0, 1.6, part(low_, .5 * grove, .12 * high), 1.4, 215, 3, 0, False, .7, 215, 6)),
    # Gardens between the houses
    (('azalea', 'sasa', 'sedge', 'bracken'), (520, .9, 7, .7, 1.3, in_(-40, 420, 20), 1.0, 34, .4, .3, False, .8, 40)), (('maple', 'maple2', 'broadleaf', 'lowpine'), (46, 5.5, 9, .65, .95, in_(-40, 420, 20), .9, 40, 1.4, .3, False, .1, 44)))])
def lay(kind, q, side=0, turn=0, scale=1): x, z, a = beside(q, side); put(kind, x, z, a + turn, scale)
u_ = wood.uniform
for n, a, b in PARTS:
    if n == 'Rock garden':
        for q in np.arange(a, b, 2.6): s_ = u_(-2.8, 2.8); lay('stone', q, s_, u_(0, 6), u_(.65, 1.0)); lay('stone', q + 1.2, -s_ * .8 + u_(-.7, .7), u_(0, 6), u_(.45, .85))
    if n == 'Rock steps':
        for q in np.arange(a + 2, b - 5, 8.5):
            for s_ in (-2.7, -.9, .8, 2.5): lay('stone', q + 1.4 + u_(-.5, .5), s_ + u_(-.4, .4), u_(0, 6), u_(.3, .55))
    if n in ('Creek',):
        for q in np.arange(a + 4, b - 3, 2.6): lay('stone', q, u_(-2.9, 2.9), u_(0, 6), u_(.3, .55))
    if n == 'Logs':
        for q in np.arange(a + 2, b - 1, 5.2): lay('log', q, u_(-.4, .4), u_(-.12, .12), u_(.72, .95))
    if n == 'Plank bridge': lay('bridge', (a + b) / 2)
    if n == 'Spillway': w = ways[1]; i = int((4042 - w['a']) * 2); d = w['q'][i + 4] - w['q'][i - 4]; put('bridge', *w['q'][i], np.arctan2(-d[1], d[0]), 1)
# River stones, thick in the bends
for i in range(8, len(river) - 6, 5):
    side = wood.choice([-1, 1]) * u_(2.2, 5.6); d = river[i + 2] - river[i - 2]; d /= np.hypot(*d); x, z = river[i] + np.array([-d[1], d[0]]) * side
    if value_at(trail, x, z) > 5.4 and value_at(inland, x, z) > 14: put('mossRock' if wood.random() < .6 else 'stone', x, z, u_(0, 6), u_(.45, 1.1))
for q in CHECKS: lay('fuelCache', q + 4)
for q in np.arange(30, LONG - 60, 26):
    if min(abs(q - c) for c in CHECKS) > 12 and not any(a - 6 < q < b + 6 for _, a, b, _ in TUNNELS) and not 14 < q < 330 and min(abs(q - 375), abs(q - BRIDGE)) > 14: lay('marker', q, 3.95 * (1 if int(q / 26) % 2 else -1))
# What a winch can hold on to: trees, large stones, and iron posts in the gaps
anchors = []
for kind in ('cedar', 'cedar2', 'broadleaf', 'maple', 'maple2', 'mossRock', 'boulder', 'lowpine'):
    for x, z, _, k in plants.get(kind, []):
        if 3.4 < value_at(trail, x, z) < 10.2 and (kind not in ('boulder', 'mossRock') or k > .85): anchors.append([round(value_at(metre, x, z), 1), x, z])
anchors.sort(); holes = [0, *[a[0] for a in anchors], LONG]
for a, b in zip(holes, holes[1:]):
    for q in np.arange(a + 13, b - 11, 14):
        if q < LONG - 40 and min(abs(q - 375), abs(q - BRIDGE)) > 11 and min(abs(q - c) for c in CHECKS) > 5: x, z, t = beside(q, 3.95 * wood.choice([-1, 1])); put('ring', x, z, t, 1); anchors.append([round(float(q), 1), round(float(x), 1), round(float(z), 1)])
anchors.sort()
idx = np.arange(0, M, 6); two = lambda v: round(float(v), 2)
data = {'points': [[two(flat[i, 0]), two(flat[i, 1]), two(level[i])] for i in idx], 'length': LONG - 1, 'parts': [[n, a, b] for n, a, b in PARTS], 'extras': EXTRAS, 'camps': CAMPS, 'checks': CHECKS, 'stages': [[n, a, b] for n, a, b in STAGES],
    'ways': [{'name': w['name'], 'from': w['a'], 'to': w['b'], 'points': [[two(w['q'][i, 0]), two(w['q'][i, 1]), two(w['y'][i])] for i in range(0, len(w['q']), 6)]} for w in ways],
    'tunnels': [{'name': n, 'from': a, 'to': b, 'kind': k} for n, a, b, k in TUNNELS], 'link': [[two(x), two(z), two(y)] for (x, z), y in zip(np.vstack([link['q'][:-6:12], flat[:1]]), np.append(link['y'][:-6:12], level[0]))], 'pools': [[two(v) for v in p] for p in POOLS], 'river': [[two(x), two(z), two(y)] for (x, z), y in zip(river[::2], ry[::2])], 'wide': 4.4,
    'fall': [two(fx), two(fz), two(low), 0, tall, round(float(across[FALL * 2, 0] * side_), 4), round(float(across[FALL * 2, 1] * side_), 4)], 'end': [two(END[0]), two(END[1]), two(top)], 'anchors': anchors, 'plants': plants}
DATA = f'{HERE}/../sources/data'
# The middle of the channel, a radius for every five degrees of the game, whose lands are turned by half a circle
open(f'{DATA}/japanCoast.js', 'w').write('// Written by scripts/japan.py: metres from the middle of the lands to the middle of the channel around Red Rock, every five degrees\nexport const COAST = [ ' + ', '.join(str(round(float(at_angle(inner_, k + 180)) - 9)) for k in range(0, 360, 5)) + ' ]\n// And to the outer coast\nexport const SHORE = [ ' + ', '.join(str(round(float(at_angle(outer_, k + 180)))) for k in range(0, 360, 5)) + ' ]\n')
json.dump({'stages': data['stages'], 'extras': EXTRAS, 'roofs': [[a, b] for name, a, b in data['parts'] if name == 'Tunnel']}, open(f'{DATA}/japanTrail.json', 'w'), separators=(',', ':')); json.dump(data, open(f'{DATA}/japan.json', 'w'), separators=(',', ':'))
g = np.gradient(level, .5); print('steepest per stage', [round(float(g[a * 2:b * 2].max()), 2) for _, a, b in STAGES], 'down', [round(float(g[a * 2:b * 2].min()), 2) for _, a, b in STAGES]); print('height', level.min().round(1), level.max().round(1), float(h.max()), 'anchors', len(anchors), 'gap', round(max(np.diff([a[0] for a in anchors])), 1), 'plants', sum(map(len, plants.values())), 'KB', os.path.getsize(f'{DATA}/japan.json') // 1024)
c = flat[::12]; close = min(float(np.hypot(*(c[i + 12:] - c[i]).T).min()) for i in range(0, len(c) - 13)); print('two bends are at least', round(close, 1), 'metres apart')
if '--show' in sys.argv:
    where = sys.argv[sys.argv.index('--show') + 1]; light = np.clip(.62 + (gx + gy) * .32, .2, 1.1)[..., None]; col = np.array([86, 122, 66]) * (1 - rock[..., None]) + np.array([142, 134, 120]) * rock[..., None]; col = col * (1 - .3 * grove[..., None]) + np.array([130, 170, 60]) * .3 * grove[..., None]
    out = col * light; out[water < 0] = (60, 150, 160); out[trail < 3] = (226, 196, 150); out[(trail < 3) & on_way] = (240, 240, 230); out[(inside > .5) & (main < 4)] = (60, 40, 40)
    for q in CHECKS: x, z, _ = beside(q); i, j = int((x + HALF) * PX), int((z + HALF) * PX); out[j - 6:j + 6, i - 6:i + 6] = (230, 60, 40)
    Image.fromarray(np.clip(out, 0, 255).astype('u1')).resize((1290, 1290), Image.LANCZOS).save(f'{where}/japan-map.png')
