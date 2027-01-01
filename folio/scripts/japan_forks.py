"""Where a second road of Japan leaves the main one, the main one keeps its whole width.

    python3 folio/scripts/japan_forks.py          needs numpy and scipy

Run it once after japan.py. The gravel lane lay three metres lower as soon as it was two metres aside, and took the right edge of the main road with it:
25 degrees across the line that everybody drives, where a side slope that is meant to be one has 16. Now the lane stays level with the main road until
there is room for a bank between them, and then goes down. It reads and writes world/japan/heights.bin and the heights of the lane in sources/data/japan.json.
"""
import hashlib, json, os, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d

HERE = os.path.dirname(os.path.abspath(__file__)); BIN = f'{HERE}/../../world/japan/heights.bin'; DATA = f'{HERE}/../sources/data/japan.json'
BASE = '29d0ba879417b30f85ecd37dc82da7118c877d9cef14d9d85e003a767e5b4372'         # What japan.py leaves
R, CELL, HALF = 1291, 2., 1290.
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

raw = open(BIN, 'rb').read(); name = hashlib.sha256(raw).hexdigest()
if BASE != name and '--force' not in sys.argv: sys.exit(f'Not the ground that japan.py makes ({name[:12]}): run that first')
H = np.frombuffer(raw, '<u2').reshape(R, R) / 500 - 10.; data = json.load(open(DATA)); P = np.array(data['points'], float); way = next(w for w in data['ways'] if w['name'] == 'Gravel lane')
fine = lambda q: np.column_stack([np.interp(np.arange(0, len(q) - 1, 1 / 12), np.arange(len(q)), q[:, k]) for k in range(3)])
first = way['from'] // 3; main, lane = fine(P[first:first + 60]), fine(np.array(way['points'], float)[:60])
step = np.gradient(main[:, :2], axis=0); step /= np.hypot(*step.T)[:, None]; across = np.column_stack([-step[:, 1], step[:, 0]])

# The lane beside the main road: how far, and how much lower it was and is now. Right is positive
near = np.array([np.hypot(*(main[:, :2] - q[:2]).T).argmin() for q in lane]); side = ((lane[:, :2] - main[near, :2]) * across[near]).sum(1)
was = main[near, 2] - lane[:, 2]; now = gaussian_filter1d(was * smooth(4.6, 13, side), 12, mode='nearest'); now = np.minimum(now, was); rise = was - now
G = H.copy(); x0, z0 = np.minimum(main.min(0), lane.min(0))[:2] - 14; x1, z1 = np.maximum(main.max(0), lane.max(0))[:2] + 14
for j in range(int((z0 + HALF) / CELL), int((z1 + HALF) / CELL) + 1):
    for i in range(int((x0 + HALF) / CELL), int((x1 + HALF) / CELL) + 1):
        q = np.array([i * CELL - HALF, j * CELL - HALF]); a = np.hypot(*(main[:, :2] - q).T).argmin(); b = np.hypot(*(lane[:, :2] - q).T).argmin()
        if a in (0, len(main) - 1) or b in (0, len(lane) - 1) or rise[b] < .01: continue
        c = ((q - main[a, :2]) * across[a]).sum(); w = side[b]; lower = H[j, i]
        if c <= 0: continue
        if c < w: G[j, i] = max(lower, main[a, 2] - now[b] * smooth(min(2.4, w * .5), max(w - 1.6, 3), c))
        else: G[j, i] = lower + rise[b] * (1 - smooth(w + 2, w + 8, c))
((G + 10) * 500 + .5).clip(0, 65535).astype('<u2').tofile(BIN)
for k, p in enumerate(way['points'][:59]): p[2] = round(p[2] + float(rise[min(k * 12, len(rise) - 1)]), 2)
json.dump(data, open(DATA, 'w'), separators=(',', ':'))
y = lane[:, 2] + rise; print('cells', int((np.abs(G - H) > .002).sum()), 'highest', round(float((G - H).max()), 2), 'lane steepest', round(float(np.degrees(np.arctan(np.gradient(y) / np.hypot(*np.gradient(lane[:, :2], axis=0).T))).min()), 1), 'degrees')
