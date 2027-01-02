"""Lays mist on the picture of deadhorizon.py and writes what the game loads.  python scripts/deadhorizonpicture.py <raw folder>"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/terrain'; RAW = sys.argv[1]; LOW, HIGH = -14., 30.
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
light, far = np.load(f'{RAW}/horizon-light.npy'), np.load(f'{RAW}/horizon-far.npy'); cover = np.clip(light[..., 3], 0, 1); c = light[..., :3] / np.maximum(cover, .02)[..., None]; d = np.where(far[..., 3] > .01, far[..., 0] / np.maximum(far[..., 3], .01), 4000); h, w = d.shape
az = np.abs((np.arange(w) + .5) / w * 360 - 180)[None]; ahead = 1 - smooth(20, 48, az); up = np.radians(HIGH - (np.arange(h) + .5) / h * (HIGH - LOW))[:, None]; high = 62 + np.sin(up) * d
# Thin air everywhere, thick mist on the floor of the valley with an uneven upper edge. 1 is the colour of the mist of the game
r = np.random.default_rng(4); f = np.fft.rfft2(r.standard_normal((h, w))); k = np.hypot(np.fft.rfftfreq(w)[None] * w / 60, np.fft.fftfreq(h)[:, None] * h / 9); n = np.fft.irfft2(f * np.exp(-k * k) * (k > 0) / np.maximum(k, .2), s=(h, w)); n /= n.std()
air = 1 - np.exp(-np.maximum(0, d - 180) / 1500); floor = smooth(74 - 46 * ahead + 20 * n * (1 - .5 * ahead), -10 - 22 * ahead + 12 * n, high) * smooth(180, 420, d) * .93; drift = smooth(.6, 2.2, n) * smooth(300, 700, d) * smooth(210, 90, high) * (.5 - .22 * ahead); mist = 1 - (1 - air) * (1 - floor) * (1 - drift)
warm = np.maximum(0, c[..., 0] - c[..., 2] * .9); hot = np.minimum(c, 6) * np.array([1, .62, .36]) * (warm > .5)[..., None]; glow = sum(np.stack([gaussian_filter(hot[..., i], s, mode=('nearest', 'wrap')) for i in range(3)], -1) * k_ for s, k_ in ((w / 2400, .5), (w / 700, .7), (w / 260, .6))); base = np.stack([.0335, .057, .0855], -1) * 1.05
c = c * float(os.environ.get('GAIN', .62)); out = c * (1 - mist[..., None]) + base * mist[..., None] * (1 + .12 * smooth(-6, 10, np.degrees(up)))[..., None]; out = np.minimum(out, [.5, .36, .2]) + glow * .36
save = np.clip(out / .5, 0, 1) ** (1 / 2.2); im = Image.fromarray((np.dstack([save, np.clip(cover, 0, 1)]) * 255 + .5).astype('u1')); print(im.size, 'mean', save[cover > .5].mean(0))
for size, end in ((min(w, 8192), ''), (min(w, 4096), '-small')): p = f'{OUT}/dead-horizon{end}.webp'; im.resize((size, round(size * h / w)), Image.LANCZOS).save(p, quality=84, method=5); print(p.split('/')[-1], os.path.getsize(p) // 1024, 'KB')
sky = np.array([.05, .085, .13]) * (1.5 - .9 * smooth(-5, 30, np.degrees(up)))[..., None]; show = (out * cover[..., None] + sky * (1 - cover[..., None])); Image.fromarray((np.clip(show / .5, 0, 1) ** (1 / 2.2) * 255).astype('u1')).save(f'{RAW}/horizon-show.png')
