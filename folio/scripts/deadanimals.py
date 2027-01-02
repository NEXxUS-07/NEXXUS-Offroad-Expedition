"""The animals of the Dead Zone: fox, deer, boar and owl as they live in Japan, and the coyote of Red Rock as a grey wolf. Darker coats, mud on
the legs, and for some of them a patch of ochre on one flank, where they lie at the runoff of the freight yard. Healthy animals, nothing grows wrong.

    python3 folio/scripts/deadanimals.py          needs numpy; reads world/terrain/animals-japan.bin and animals-redrock.bin

Writes world/terrain/animals-deadzone.bin
"""
import json, os, struct
import numpy as np
AT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/terrain/animals-%s.bin')
FROM = dict(fox=('japan', 'fox', (.8, .74, .74), 1), sika=('japan', 'sika', (.72, .74, .78), 1), boar=('japan', 'boar', (.82, .8, .8), 1), owl=('japan', 'owl', (.9, .9, .92), 0), wolf=('redrock', 'coyote', (.62, .68, .8), 0))
OCHRE = np.array([150, 104, 38.])
def read(land):
    data = open(AT % land, 'rb').read(); n = struct.unpack('<I', data[:4])[0]; return json.loads(data[4:4 + n]), data[4 + n:]
files = {land: read(land) for land in ('japan', 'redrock')}; head, out = {}, bytearray()
SIZES = dict(position=6, normal=3, color=3, swing=2, open=2, mark=2)
for name, (land, kind, tint, stain) in FROM.items():
    levels, data = files[land]; head[name] = {}
    for level, item in levels[kind].items():
        new = dict(item); n = item['count']
        for part, size in [*((k, v) for k, v in SIZES.items() if k in item), ('index', None)]:
            long = item['triangles'] * 6 if part == 'index' else n * size; piece = data[item[part]:item[part] + long]
            if part == 'color':
                p = np.frombuffer(data, '<u2', n * 3, item['position']).reshape(-1, 3) / 65535 * item['span'] + item['low']
                c = np.frombuffer(piece, 'u1').reshape(-1, 3).astype(float); grey = c.mean(1, keepdims=True); k = .55 if name == 'wolf' else .18
                c = (c + (grey - c) * k) * tint; top = p[:, 1].max(); mud = np.clip(1 - p[:, 1] / (top * .36), 0, 1)[:, None] if name != 'owl' else 0
                c = c * (1 - .55 * mud) + np.array([38, 31, 25]) * .55 * mud
                if stain:                                          # Only on the left flank, with a broken edge
                    edge = .5 + .5 * np.sin(p[:, 0] * 31 + 1.7) * np.sin(p[:, 1] * 27); x = (p[:, 0] - p[:, 0].mean()) / np.ptp(p[:, 0]); y = p[:, 1] / top
                    s = np.clip(1.5 - np.hypot(x / .2, (y - .56) / .17) + (edge - .5), 0, 1) * (p[:, 2] > .03); c += (OCHRE - c) * (s * .62)[:, None]
                piece = np.clip(c, 0, 255).round().astype('u1').tobytes()
            new[part] = len(out); out += piece; out += b'\0' * (-len(out) % 4)
        head[name][level] = new
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
open(AT % 'deadzone', 'wb').write(struct.pack('<I', len(text)) + text + out); print('deadzone', 4 + len(text) + len(out), list(head))
