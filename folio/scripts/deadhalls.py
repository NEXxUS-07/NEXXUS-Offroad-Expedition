"""The halls that stand over the road of the Dead Zone: a winch holds on to their pillars there, and no tree grows inside. Called by deadzone.py, and by hand after a change of HALLS"""
import json, math, os, sys
HALLS = [[12416, 6], [15538, 8]]        # From there so many pieces of 12 metres, see getCliffs() of World/Landmarks.js
def setHalls(data):
    P = data['points']
    def place(metre, side):
        t = metre / 3; i = int(t); a, b = P[i], P[i + 1]; k = t - i; x, z = b[0] - a[0], b[1] - a[1]; n = math.hypot(x, z)
        return a[0] + x * k - z / n * side, a[1] + z * k + x / n * side
    data['halls'] = HALLS; moved = 0
    for start, count in HALLS:
        pillars = [(start + i * 12, *place(start + i * 12, s * 7.3)) for i in range(count) for s in (-1, 1)]; line = [place(start - 6 + i * 2, 0) for i in range(count * 6 + 1)]
        inside = lambda x, z, room=10.5: min(math.hypot(x - a, z - b) for a, b in line) < room
        kept = []
        for anchor in data['anchors']:
            m, x, z = anchor[:3]
            if start - 40 < m < start + count * 12 + 40 and inside(x, z): moved += 1
            else: kept.append(anchor)
        data['anchors'] = sorted([*kept, *([m, round(x, 1), round(z, 1)] for m, x, z in pillars)], key=lambda a: a[0])
        for kind in ('pine', 'fir', 'birch', 'snag', 'sapling', 'boulder', 'mossy', 'stump', 'fallen', 'log'):
            data['plants'][kind] = [p for p in data['plants'][kind] if not inside(p[0], p[1])]
    print('halls: anchors', moved, 'became', sum(c for _, c in HALLS) * 2)
if __name__ == '__main__':
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../sources/data/deadzone.json'); data = json.load(open(path)); setHalls(data); json.dump(data, open(path, 'w'), separators=(',', ':'))
