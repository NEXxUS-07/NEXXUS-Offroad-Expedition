"""The Dead Zone on the big map: world/ui/map/deadzone-day.webp, deadzone-night.webp and deadzone-heights.png, the last ring, open where Japan lies. North is up as on
whole-day.webp. The border runs through the middle of the channel. Run it after scripts/deadzone.py

    python scripts/deadzonemap.py          needs numpy, scipy and Pillow
"""
import json, os, numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt
HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'; MAP = f'{WORLD}/ui/map'; N, WIDE, K, SEA = 2048, 1800., 2, 2.9
data = json.load(open(f'{HERE}/../sources/data/deadzone.json')); smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); c = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float)
def noise(scale, seed): r = np.random.default_rng(seed); n = int(N / scale) + 3; return np.array(Image.fromarray(r.random((n, n)).astype('f4')).resize((N, N), Image.BICUBIC))
# The lands are turned by half a circle in the game
size = lambda a: np.array(Image.fromarray(a[::-1, ::-1].astype('f4')).resize((N, N), Image.BICUBIC))
h = size(np.fromfile(f'{WORLD}/deadzone/heights.bin', '<u2').reshape(1801, 1801) / 220 - 10); soils = np.dstack([size(v) / 255 for v in np.moveaxis(np.array(Image.open(f'{WORLD}/deadzone/soils.png').convert('RGB')), 2, 0)])
at = lambda x, z: ((WIDE - x) / (2 * WIDE) * N, (WIDE - z) / (2 * WIDE) * N)
land = h > SEA; inside = distance_transform_edt(land); outside = distance_transform_edt(~land); gz, gx = np.gradient(gaussian_filter(h, 1)); shade = np.clip(1.02 - gx * .1 - gz * .075, .5, 1.55)[..., None]
wide = (noise(70, 3) * .6 + noise(24, 5) * .4)[..., None]; fine = noise(3, 1)[..., None]; high = smooth(70, 150, h)[..., None]
im = c('#3c4a3a') * (1 - wide) + c('#5b5c40') * wide; im = im * (1 - .6 * high) + c('#6e6f68') * .6 * high; im = im * (1 - soils[..., :1] * .7) + c('#7c8488') * soils[..., :1] * .7; im *= .86 + fine * .24
big = Image.new('RGBA', (N * K, N * K)); dark = Image.new('L', (N * K, N * K)); d, ds = ImageDraw.Draw(big), ImageDraw.Draw(dark); rand = np.random.default_rng(4)
for kind, (tones, r) in {'fir': (['#2c3b33', '#33443a'], 3.4), 'pine': (['#34453a', '#3d4f42'], 3.4), 'birch': (['#a98a45', '#8c8048', '#b0793a'], 3), 'snag': (['#5c5750'], 2)}.items():
    for x, z, _, s in data['plants'][kind]:
        X, Y = (v * K for v in at(x, z)); q = r * s * N / WIDE * K / 4; ds.ellipse([X - q + 2, Y - q + 3, X + q + 3, Y + q + 4], fill=120); t = c(tones[rand.integers(len(tones))]); d.ellipse([X - q, Y - q, X + q, Y + q], fill=(*[int(v * .82) for v in t], 255)); d.ellipse([X - q * .7, Y - q * .8, X + q * .5, Y + q * .4], fill=(*[int(v) for v in t], 255))
im = im * shade * (1 - np.array(dark.resize((N, N), Image.BOX))[..., None] / 255 * .5); top = np.array(big.resize((N, N), Image.BOX)).astype(float); a = top[..., 3:] / 255; im = im * (1 - a) + top[..., :3] * a
sheet = Image.fromarray(np.clip(im, 0, 255).astype('u1')).resize((N * K, N * K), Image.BICUBIC); pen = ImageDraw.Draw(sheet)
def line(points, width, tone, sheet=pen):
    q = [tuple(v * K for v in at(x, z)) for x, z in points]; r = width * K / 2; sheet.line(q, fill=tone, width=int(width * K), joint='curve')
    for p in (q[0], q[-1]): sheet.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=tone)
xz = lambda list_: [p[:2] for p in list_]
for r in [w for w in data['waters'] if w.get('points')]: line(xz(r['points']), 4, '#4b8b9c')
for x, z, _, r in data['pools']: X, Y = (v * K for v in at(x, z)); q = r * N / WIDE / 2 * K; pen.ellipse([X - q, Y - q, X + q, Y + q], fill='#47808f')
for w in [*[v['points'] for v in data['ways']], data['link']]: line(xz(w), 3.6, '#3c2c22'); line(xz(w), 2, '#b9a284')
P = xz(data['points']); line(P, 5, '#2a201b'); line(P, 3, '#ffb469')
im = np.array(sheet.resize((N, N), Image.LANCZOS)).astype(float); im = im * (1 - smooth(5, 0, inside)[..., None] * .35)
# Open where Japan is: half of the channel belongs to it
shore = [int(v) for v in open(f'{HERE}/../sources/data/japanCoast.js').read().split('SHORE = [')[1].split(']')[0].split(',')]; q = np.linspace(-WIDE, WIDE, N); gx_, gz_ = np.meshgrid(q, q); turn = np.degrees(np.arctan2(gz_, gx_)) % 360
hole = smooth(-5, 3, np.hypot(gx_, gz_) - 22 - np.interp(turn, np.arange(0, 361, 5), shore + shore[:1])); hole = np.where((np.abs(gx_ - 36) < 6) & (gz_ < -1146) & (gz_ > -1242), 1, hole); hole = Image.fromarray((hole * 255).astype('u1'))
glow = np.exp(-np.maximum(0, outside - 1.5) / 5)[..., None]; edge = np.clip(gaussian_filter(land.astype('f4'), .7), 0, 1)[..., None]
for name in ('day', 'night'):
    isDay = name == 'day'; back = np.array([20, 30, 47.] if isDay else [2, 11, 49.]); sea = back * (1 - glow * (.7 if isDay else .5)) + c('#4b8f94' if isDay else '#3b6f86') * glow * (.7 if isDay else .5); own = im if isDay else im * np.array([.46, .5, .78])
    out = Image.fromarray(np.clip(sea * (1 - edge) + own * edge, 0, 255).astype('u1')).resize((N * K, N * K), Image.BICUBIC); pen = ImageDraw.Draw(out); a, b = (tuple(v * K for v in at(-36, -z)) for z in (-1148, -1240)); tones = ('#2b1f1b', '#b08a6c') if isDay else ('#1c1420', '#6b5f74')
    pen.line([a, b], fill=tones[0], width=6 * K); pen.line([a, b], fill=tones[1], width=3 * K); out = out.resize((N, N), Image.LANCZOS); out.putalpha(hole); out.save(f'{MAP}/deadzone-{name}.webp', quality=80, method=6); print(name, os.path.getsize(f'{MAP}/deadzone-{name}.webp') // 1024, 'KB')
Image.fromarray(np.clip((np.where(h > SEA + .1, h - 3, -1) + 1) / .9, 0, 255).astype('u1')).resize((229, 229), Image.BOX).save(f'{MAP}/deadzone-heights.png', optimize=True)
