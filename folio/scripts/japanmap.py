"""The Japan Expedition on the big map: world/ui/map/japan-day.webp, japan-night.webp and japan-heights.png, the ring with 40 metres around it. North is up as on
whole-day.webp, which shows through where the ring is open: the border runs through the middle of the channel. Run it after scripts/japan.py

    python scripts/japanmap.py          needs numpy, scipy and Pillow
"""
import json, os, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, distance_transform_edt
HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'; MAP = f'{WORLD}/ui/map'; N, HALF, WIDE, K = 2048, 1290., 1330., 2; BACK = np.array([20, 30, 47.])
data = json.load(open(f'{HERE}/../sources/data/japan.json')); smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def noise(scale, seed): r = np.random.default_rng(seed); n = int(N / scale) + 3; return np.array(Image.fromarray(r.random((n, n)).astype('f4')).resize((N, N), Image.BICUBIC))
# The lands are turned by half a circle in the game
raw = (np.fromfile(f'{WORLD}/japan/heights.bin', '<u2').reshape(1291, 1291) / 500 - 10)[::-1, ::-1].astype('f4'); rim = (WIDE - HALF) / 2; own = 2 * WIDE / N / 2
spread = lambda a, how=Image.BICUBIC: np.array(Image.fromarray(a).transform((N, N), Image.AFFINE, (own, 0, -rim, 0, own, -rim), how))
h = spread(np.pad(raw, 0)); inner = np.abs(np.linspace(-WIDE, WIDE, N)) < HALF - 2; h = np.where(inner[:, None] & inner[None], h, 0); soils = np.dstack([spread(v.astype('f4')) for v in np.moveaxis(np.array(Image.open(f'{WORLD}/japan/soils.png').convert('RGB').resize((1291, 1291), Image.BILINEAR))[::-1, ::-1], 2, 0)]).clip(0, 255) / 255.
at = lambda x, z: ((WIDE - x) / (2 * WIDE) * N, (WIDE - z) / (2 * WIDE) * N)
land = h > 3.05; inside = distance_transform_edt(land); outside = distance_transform_edt(~land); gz, gx = np.gradient(gaussian_filter(h, 1.1)); shade = np.clip(1.02 - gx * .17 - gz * .12, .55, 1.5)[..., None]; c = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float)
wide = (noise(70, 3) * .6 + noise(24, 5) * .4)[..., None]; fine = noise(3, 1)[..., None]; high = smooth(70, 100, h)[..., None]
im = c('#3f5b2e') * (1 - wide) + c('#64793a') * wide; im = im * (1 - .5 * high) + c('#a9a06a') * .5 * high; im = im * (1 - soils[..., :1] * .75) + c('#8b8d88') * soils[..., :1] * .75; im *= .88 + fine * .22
big = Image.new('RGBA', (N * K, N * K)); dark = Image.new('L', (N * K, N * K)); d, ds = ImageDraw.Draw(big), ImageDraw.Draw(dark); rand = np.random.default_rng(4)
TREES = {'cedar': (['#26452f', '#2f5236'], 3.6), 'broadleaf': (['#4c6f34', '#5b7f3a'], 4), 'grove': (['#8ea548', '#7d9840'], 4), 'maple': (['#c4532a', '#d87a2e', '#b53d2a'], 4), 'lowpine': (['#33523f', '#3f6048'], 3.2), 'azalea': (['#c65f7c'], 1.6)}
for kind, (tones, r) in TREES.items():
    for x, z, _, s in data['plants'][kind]:
        X, Y = (v * K for v in at(x, z)); q = r * s * K / 2 * 1.25; ds.ellipse([X - q + 2, Y - q + 3, X + q + 3, Y + q + 4], fill=120); t = c(tones[rand.integers(len(tones))]); d.ellipse([X - q, Y - q, X + q, Y + q], fill=(*[int(v * .82) for v in t], 255)); d.ellipse([X - q * .75, Y - q * .85, X + q * .55, Y + q * .45], fill=(*[int(min(255, v * 1.12)) for v in t], 255))
im = im * shade * (1 - np.array(dark.resize((N, N), Image.BOX))[..., None] / 255 * .5)
top = np.array(big.resize((N, N), Image.BOX)).astype(float); a = top[..., 3:] / 255; im = im * (1 - a) + top[..., :3] * a
sheet = Image.fromarray(np.clip(im, 0, 255).astype('u1')).resize((N * K, N * K), Image.BICUBIC); pen = ImageDraw.Draw(sheet)
def line(points, width, tone):
    q = [tuple(v * K for v in at(x, z)) for x, z in points]; r = width * K / 2; pen.line(q, fill=tone, width=int(width * K), joint='curve')
    for p in (q[0], q[-1]): pen.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=tone)
xz = lambda list_: [p[:2] for p in list_]
line(xz(data['river']), 5.5, '#3a9fb0'); fall = data['fall']; line([(fall[0] + fall[5] * k, fall[1] + fall[6] * k) for k in (-5, 9)], 7, '#d8eef0')
for w in [*[v['points'] for v in data['ways']], data['link']]: line(xz(w), 4.4, '#7b4a2c'); line(xz(w), 2.6, '#d9b98a')
P = xz(data['points']); line(P, 6.2, '#6d3a22'); line(P, 3.8, '#ffe9c4')
# Below the hill the way is a row of dashes
for t in data['tunnels']:
    part = P[t['from'] // 3:t['to'] // 3 + 1]; line(part, 6.4, '#2c211c')
    for i in range(0, len(part) - 2, 5): line(part[i:i + 3], 2.4, '#ffe9c4')
im = np.array(sheet.resize((N, N), Image.LANCZOS)).astype(float); im = im * (1 - smooth(5, 0, inside)[..., None] * .35)
glow = np.exp(-np.maximum(0, outside - 1.5) / 5)[..., None]; sea = BACK * (1 - glow * .8) + c('#58b3a7') * glow * .8
# Open where the other lands are: half of the channel belongs to them
coast = [int(v) for v in open(f'{HERE}/../sources/data/japanCoast.js').read().split('COAST = [')[1].split(']')[0].split(',')]; q = np.linspace(-WIDE, WIDE, N); gx_, gz_ = np.meshgrid(q, q); turn = np.degrees(np.arctan2(gz_, gx_)) % 360
hole = smooth(-5, 3, np.hypot(gx_, gz_) - np.interp(turn, np.arange(0, 361, 5), coast + coast[:1])); hole = np.where((np.abs(gx_ - 25) < 6) & (gz_ > 650) & (gz_ < 760), 1, hole); hole = Image.fromarray((hole * 255).astype('u1'))
night_tone = np.array([.42, .44, .7])
for name in ('day', 'night'):
    BACK = np.array([20, 30, 47.] if name == 'day' else [2, 11, 49.]); own = im if name == 'day' else im * night_tone; water = sea if name == 'day' else BACK * (1 - glow * .5) + c('#3b6f86') * glow * .5; edge = np.clip(gaussian_filter(land.astype('f4'), .7), 0, 1)[..., None]
    whole = Image.open(f'{MAP}/whole-{name}.webp').convert('RGB'); W = whole.width / 1830; back = np.array(whole.transform((N, N), Image.AFFINE, (2 * WIDE / N * W, 0, (915 - WIDE) * W, 0, 2 * WIDE / N * W, (915 - WIDE) * W), Image.BICUBIC, fillcolor=tuple(int(v) for v in BACK))).astype(float)
    out = Image.fromarray(np.clip(np.maximum(water, back) * (1 - edge) + own * edge, 0, 255).astype('u1')).resize((N * K, N * K), Image.BICUBIC)
    pen = ImageDraw.Draw(out); a, b = (tuple(v * K for v in at(-25, -z)) for z in (656, 745)); tones = ('#4a1f16', '#d9785a') if name == 'day' else ('#1c1420', '#7a5570')
    pen.line([a, b], fill=tones[0], width=7 * K); pen.line([a, b], fill=tones[1], width=4 * K)
    out = out.resize((N, N), Image.LANCZOS); out.putalpha(hole)
    out.save(f'{MAP}/japan-{name}.webp', quality=82, method=6); print(name, os.path.getsize(f'{MAP}/japan-{name}.webp') // 1024, 'KB')
Image.fromarray(np.clip((np.where(h > 3.05, h - 3, -1) + 1) / .47, 0, 255).astype('u1')).resize((229, 229), Image.BOX).save(f'{MAP}/japan-heights.png', optimize=True)
