"""Makes the technical places of Red Rock: eleven climbs and eight descents, in the ground itself. And one side slope made even.

    python3 folio/scripts/redrock_tracks.py          needs numpy and scipy

Run it once after redrock.py. It reads and writes world/redrock/heights.bin and the heights of the trail in sources/data/redrock.json, and changes
nothing beyond some metres of the trail or outside of the places below. The ledges and the blown sand on it are in sources/data/tracks.js.
"""
import hashlib, json, os, sys
import numpy as np
from scipy.interpolate import PchipInterpolator

HERE = os.path.dirname(os.path.abspath(__file__)); BIN = f'{HERE}/../../world/redrock/heights.bin'; DATA = f'{HERE}/../sources/data/redrock.json'
BASE = 'aca5befcc09722b0f05c1ea9bc64a4df789a546b238cfd3e0eb90cc9937ff1a2'         # What redrock.py leaves: on anything else the places would be cut twice
R, CELL, HALF = 1191, 1.5, 892.5

# Metres from the start, height. The first and the last of each lie on the ground as it was
WAYS = {
    'Sandstone staircase': [(243, None), (250, 10.7), (256.5, 14.5), (259, 14.7), (262, 14.7), (268.5, 18.5), (271, 18.7), (276, 18.6), (288, None)],
    'Broken shelf': [(1134, None), (1139, 24.7), (1145.5, 28.6), (1148, 28.8), (1154, 28.8), (1158, 29.2), (1164, 30.7), (1168, 31.1), (1176, None)],
    'Fin descent': [(1319, None), (1327, 26.5), (1337, 23.7), (1342, 23.45), (1353, 20.65), (1360, 20.5), (1380, None)],
    'Devil spine': [(1632, None), (1638, 28.6), (1644.5, 32.5), (1648, 33.0), (1654, 33.8), (1660, 34.2), (1668, None)],
    'Split ledges': [(2433, None), (2439, 34.8), (2445.5, 38.7), (2448, 38.9), (2456, 38.8), (2465, 37.0), (2478, None)],
    'Long stairs down': [(2486, None), (2493, 35.3), (2502, 32.6), (2506, 32.3), (2516, 29.35), (2520, 29.05), (2529, 27.1), (2536, 26.9), (2547, None)],
    'Drop to the canyon': [(3638, None), (3647, 36.1), (3656, 33.6), (3661, 33.4), (3669, 31.95), (3676, 31.8), (3683, None)],
    'Canyon steps': [(3684, None), (3691, 31.2), (3697.5, 35.1), (3700, 35.3), (3707, 35.2), (3713, 35.2), (3719.5, 39.1), (3722, 39.3), (3730, 38.6), (3746, None)],
    'Razorback': [(4321, None), (4328, 27.3), (4334.5, 31.2), (4338, 31.5), (4344, 31.7), (4351, 35.3), (4353, 35.6), (4360, None)],
    'Off the razorback': [(4371, None), (4380, 30.0), (4390, 26.7), (4394, 26.3), (4404, 22.9), (4408, 22.5), (4416, 19.7), (4421, 17.95), (4432, None)],
    'Fractured rock': [(5374, None), (5381, 12.7), (5387.5, 16.6), (5390, 16.8), (5397, 16.6), (5404, 15.5), (5412, 15.4), (5423, None)],
    'Basin rim': [(5516, None), (5524, 13.1), (5533, 10.55), (5538, 10.35), (5548, 8.65), (5556, 8.45), (5571, None)],
    'Hell wall': [(6471, None), (6478, 14.7), (6484.5, 18.6), (6487, 18.8), (6493, 18.8), (6498, 21.8), (6500, 22.2), (6506, 24.2), (6512, 27.6), (6521, None)],
    'Behind the wall': [(6527, None), (6536, 27.1), (6546, 24.2), (6550, 23.95), (6560, 21.3), (6566, 21.1), (6582, None)],
    'Widow ridge': [(7037, None), (7044, 34.5), (7050.5, 38.4), (7053, 38.7), (7058, 38.8), (7069, 43.9), (7072, 44.8), (7081, None)],
    'Widow stairs': [(7089, None), (7096, 42.9), (7106, 39.6), (7110, 39.2), (7121, 35.6), (7125, 35.2), (7134, 32.2), (7139, 31.4), (7151, None)],
    'Escalator': [(7463, None), (7471, 39.9), (7477.5, 43.6), (7480, 43.8), (7486, 43.7), (7492.5, 47.4), (7495, 47.6), (7502, 47.3), (7512, 45.0), (7522, 43.3), (7536, None)],
    'Down to the rim': [(7927, None), (7937, 52.2), (7947, 49.25), (7951, 48.95), (7961, 45.95), (7966, 45.6), (7976, 44.6), (7988, None)],
    'Final shelf': [(8240, None), (8248, 51.3), (8254.5, 55.2), (8257, 55.4), (8264, 55.2), (8274, 53.6), (8286, None)]
}
# Channels that water cut: [ from, side ], [ to, side ], depth and half width in metres
RUTS = [
    ((250, 1.6), (270, .9), .3, 1.0), ((1139, -1.8), (1148, -1.0), .3, 1.0), ((2439, 1.7), (2448, 1.0), .3, 1.0),
    # A channel in the shape of a V, right in the middle: tyres on its flanks, or low in it
    ((3700, 0), (3722, 0), .42, 1.1),
    ((5381, -1.7), (5390, -1.1), .32, 1.0), ((7471, 1.8), (7494, 1.2), .3, 1.0), ((8248, -1.7), (8256, -1.2), .3, 1.0),
    ((2494, 1.7), (2526, 1.4), .22, 1.0), ((7098, -1.7), (7132, -1.4), .22, 1.0)
]
# Ground that leans: from, to, metres a metre to the right
LEANS = [(1326, 1342, .07), (1342, 1356, -.07), (5394, 5412, .07), (6538, 6562, -.06)]
# Narrow backs: from, to, half as wide as they are flat, and how far the ground falls beside them
SPINES = [(1646, 1664, 2.8, .9), (4337, 4356, 2.8, .9), (7052, 7080, 2.8, .8)]
# Where redrock.py turns a side slope to the other side within three metres, in the middle of an ordinary way: a tall car falls over there at 9 km/h.
# From, to: the lean goes over from one to the other along all of it
EASED = [(726, 758)]
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

raw = open(BIN, 'rb').read(); name = hashlib.sha256(raw).hexdigest()
if BASE != name and '--force' not in sys.argv: sys.exit(f'Not the ground that redrock.py makes ({name[:12]}): run that first')
H = np.frombuffer(raw, '<u2').reshape(R, R) / 500 - 10.; data = json.load(open(DATA)); P = np.array(data['points'], float)
def at(x, z):
    i, j = (np.asarray(x) + HALF) / CELL, (np.asarray(z) + HALF) / CELL; a, b = i.astype(int), j.astype(int); u, v = i - a, j - b
    return (H[b, a] * (1 - u) + H[b, a + 1] * u) * (1 - v) + (H[b + 1, a] * (1 - u) + H[b + 1, a + 1] * u) * v
M = np.arange(0, (len(P) - 1) * 3 + .01, .25); X, Z = (np.interp(M / 3, np.arange(len(P)), P[:, k]) for k in (0, 1)); old = at(X, Z)
new = old.copy()
for points in WAYS.values():
    m = [p[0] for p in points]; h = [p[1] if p[1] is not None else float(np.interp(p[0], M, old)) for p in points]; on = (M >= m[0]) & (M <= m[-1])
    # Out of the ground as it was, and into it again
    new[on] = PchipInterpolator(m, h)(M[on])
dx, dz = np.gradient(X), np.gradient(Z); n = np.hypot(dx, dz); dx, dz = dx / n, dz / n
G = H.copy(); most = 0
for points in WAYS.values():
    a, b = points[0][0], points[-1][0]; k = np.where((M >= a - .01) & (M <= b + .01))[0]
    for j in range(int((Z[k].min() + HALF - 16) / CELL), int((Z[k].max() + HALF + 16) / CELL) + 2):
        for i in range(int((X[k].min() + HALF - 16) / CELL), int((X[k].max() + HALF + 16) / CELL) + 2):
            x, z = i * CELL - HALF, j * CELL - HALF; away = np.hypot(X[k] - x, Z[k] - z); q = k[away.argmin()]; d = away.min(); reach = 7 + 1.1 * max(0, abs(new[q] - old[q]) - .8)
            if d > reach or q in (k[0], k[-1]) and abs((x - X[q]) * dx[q] + (z - Z[q]) * dz[q]) > .2: continue
            side = (x - X[q]) * -dz[q] + (z - Z[q]) * dx[q]; lift = new[q] - old[q]; mid = M[q]
            for (m0, s0), (m1, s1), deep, half in RUTS:
                if m0 - 2 < mid < m1 + 2: lift -= deep * np.exp(-((side - np.interp(mid, (m0, m1), (s0, s1))) / half) ** 2) * smooth(m0 - 2, m0 + 2, mid) * (1 - smooth(m1 - 2, m1 + 2, mid))
            for m0, m1, lean in LEANS: lift += lean * side * smooth(m0, m0 + 4, mid) * (1 - smooth(m1 - 4, m1, mid))
            for m0, m1, flat, drop in SPINES: lift -= drop * smooth(flat, flat + 2.6, abs(side)) * smooth(m0 - 3, m0 + 3, mid) * (1 - smooth(m1 - 3, m1 + 3, mid))
            G[j, i] = H[j, i] + lift * (1 - smooth(3.4, reach, d))
lean = (at(X - 1.2 * dz, Z + 1.2 * dx) - at(X + 1.2 * dz, Z - 1.2 * dx)) / 2.4
for a, b in EASED:
    k = np.where((M >= a) & (M <= b))[0]; more = lean[k[0]] + (lean[k[-1]] - lean[k[0]]) * smooth(a, b, M[k]) - lean[k]
    for j in range(int((Z[k].min() + HALF - 16) / CELL), int((Z[k].max() + HALF + 16) / CELL) + 2):
        for i in range(int((X[k].min() + HALF - 16) / CELL), int((X[k].max() + HALF + 16) / CELL) + 2):
            x, z = i * CELL - HALF, j * CELL - HALF; away = np.hypot(X[k] - x, Z[k] - z); q = away.argmin(); d = away.min()
            if d < 9 and 0 < q < len(k) - 1: G[j, i] += more[q] * ((x - X[k[q]]) * -dz[k[q]] + (z - Z[k[q]]) * dx[k[q]]) * (1 - smooth(4, 9, d))
H = G
((H + 10) * 500 + .5).astype('<u2').tofile(BIN)
for i, p in enumerate(data['points']):
    if any(w[0][0] - 3 <= i * 3 <= w[-1][0] + 3 for w in WAYS.values()): p[2] = round(p[2] + float(at(P[i, 0], P[i, 1])) - float(np.interp(i * 3, M, old)), 2)
json.dump(data, open(DATA, 'w'), separators=(',', ':'))
for title, points in WAYS.items():
    a, b = points[0][0], points[-1][0]; on = (M >= a) & (M <= b); y = at(X[on], Z[on]); s = np.degrees(np.arctan((y[8:] - y[:-8]) / 2)); print(f'{title:16} {a}-{b} m  rise {y[-1] - y[0]:+.1f}  steepest {s.max():+.0f} / {s.min():+.0f} degrees')
