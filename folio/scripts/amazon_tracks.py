"""Makes the technical places of the Amazon: six climbs and five descents, in the ground itself.

    python3 folio/scripts/amazon_tracks.py          needs numpy and scipy

Run it once after amazon.py. It reads and writes world/amazon/heights.bin and the heights of the trail in sources/data/amazon.json, and changes
nothing beyond some metres of the trail or outside of the places below. The stones and roots on it are in sources/data/tracks.js.
"""
import hashlib, json, os, sys
import numpy as np
from scipy.interpolate import PchipInterpolator

HERE = os.path.dirname(os.path.abspath(__file__)); BIN = f'{HERE}/../../world/amazon/heights.bin'; DATA = f'{HERE}/../sources/data/amazon.json'
BASE = 'e9a9d324bc589ddd302b1c136d7dccd7b5aff20bb6ccc6b6b102b786a77392cb'         # What amazon.py leaves: on anything else the places would be cut twice
R, CELL, HALF = 561, 1.5, 420

# Metres from the start, height. The first and the last of each lie on the ground as it was
WAYS = {
    'Clay dip': [(588, None), (596, 15.95), (604, 14.35), (611, 12.75), (619, 11.55), (626, 11.2), (632, 11.3), (641, None)],
    'Clay exit': [(358, None), (363.5, 8.0), (374.5, 12.3), (379, 12.45), (386, 12.75), (394, None)],
    'Root shelf': [(1138, None), (1143.5, 29.3), (1154.5, 33.75), (1159, 33.95), (1164, 34.4), (1170, None)],
    'Root chute': [(1171, None), (1180, 33.2), (1187, 31.75), (1194, 30.15), (1200, 29.05), (1206, None)],
    'Twin steps': [(1702, None), (1706.5, 31.1), (1716, 34.95), (1718, 35.2), (1726, 35.3), (1734.5, 38.7), (1737, 38.85), (1743, None)],
    'Stepped descent': [(1743, None), (1751, 37.6), (1757, 36.15), (1761, 35.8), (1768, 34.2), (1772, 33.4), (1776, 33.15), (1783, 31.6), (1789, 30.95), (1797, None)],
    'Spillway crest': [(2143, None), (2149, 25.75), (2155, 27.75), (2160, 29.75), (2165, 31.5), (2169, 32.2), (2176, 32.15), (2183, 30.1), (2190, None)],
    'Temple ridge': [(2813, None), (2819, 11.0), (2825, 13.15), (2829, 14.95), (2833, 16.45), (2838, 18.45), (2842, 19.85), (2846, 20.3), (2850, None)],
    'Stone descent': [(2852, None), (2859, 19.0), (2867, 17.2), (2875, 15.35), (2883, 13.7), (2891, 12.1), (2898, 10.75), (2904, None)],
    'Broken stairs': [(2997, None), (3000, 4.45), (3007.5, 7.45), (3009, 7.7), (3015, 7.75), (3022.5, 10.75), (3024, 11.0), (3031, 10.95), (3037, 9.6), (3041, 9.3), (3047, 7.4), (3051, 6.9), (3060, 5.0), (3069, None)]
}
# Where the rain runs off: [ from, side ], [ to, side ], depth and half width in metres. Beside the firm shoulder, never across all of it
RUTS = [
    ((361, 2.1), (380, -.6), .42, 1.0),
    ((1142, -1.9), (1154, -.7), .3, 1.0),
    ((1708, 1.7), (1717, 1.4), .34, 1.0), ((1726, -1.7), (1735, -1.4), .34, 1.0),
    ((2147, 1.9), (2166, 1.5), .45, 1.0),
    ((2817, -1.8), (2840, 1.2), .34, 1.0),
    ((1172, 1.8), (1194, 1.4), .24, 1.0),
]
# Ground that leans in a bend: from, to, metres a metre to the right
LEANS = [(594, 612, .09), (612, 630, -.09), (2163, 2176, .05)]
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

raw = open(BIN, 'rb').read(); name = hashlib.sha256(raw).hexdigest()
if BASE != name and '--force' not in sys.argv: sys.exit(f'Not the ground that amazon.py makes ({name[:12]}): run that first')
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
            G[j, i] = H[j, i] + lift * (1 - smooth(3.4, reach, d))
H = G
((H + 10) * 500 + .5).astype('<u2').tofile(BIN)
for i, p in enumerate(data['points']):
    if any(w[0][0] - 3 <= i * 3 <= w[-1][0] + 3 for w in WAYS.values()): p[2] = round(p[2] + float(at(P[i, 0], P[i, 1])) - float(np.interp(i * 3, M, old)), 2)
json.dump(data, open(DATA, 'w'), separators=(',', ':'))
for title, points in WAYS.items():
    a, b = points[0][0], points[-1][0]; on = (M >= a) & (M <= b); y = at(X[on], Z[on]); s = np.degrees(np.arctan((y[8:] - y[:-8]) / 2)); print(f'{title:16} {a}-{b} m  rise {y[-1] - y[0]:+.1f}  steepest {s.max():+.0f} / {s.min():+.0f} degrees')
