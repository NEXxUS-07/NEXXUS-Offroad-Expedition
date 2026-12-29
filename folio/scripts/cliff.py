"""The sandstone of the carved cliff in Red Rock: a square of twelve metres that repeats, drawn at 4096 pixels and written smaller for the game.

    python folio/scripts/cliff.py [--master <folder>]          needs numpy and pillow

Red and green: how the surface leans across and upwards. Blue: how bright it is. Beds of sand that the wind laid down, cracks along and
across them, pits where salt broke the grain, and runs of water. Everything here comes from numbers, nothing from a picture
"""
import os, sys
import numpy as np
from PIL import Image
N = 4096; HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/../../world/landmarks'
r = np.random.default_rng(309); f = np.fft.fftfreq(N) * N; KX, KY = np.meshgrid(f.astype('f4'), f.astype('f4')); smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def noise(kx, ky, power=1.):
    """Repeats at all sides. Up to kx waves across and ky upwards"""
    k = np.hypot(KX / kx, KY / ky); a = np.fft.ifft2(np.fft.fft2(r.standard_normal((N, N)).astype('f4')) * np.exp(-k * k) * (k > 0) / np.maximum(k, .1) ** power).real.astype('f4'); return (a - a.mean()) / a.std()
y = (np.arange(N, dtype='f4')[:, None] / N) * np.ones((1, N), 'f4')
warp = noise(3, 2) * .012 + noise(14, 10) * .0022
def beds(count, seed):
    """Hard and soft layers, thin and thick: how far each stands out, and its tone"""
    q = np.random.default_rng(seed); edge = np.sort(q.random(count)); i = np.searchsorted(edge, (y + warp) % 1.) % count; far = np.minimum((((y + warp) % 1.) - edge[i - 1]) % 1., (edge[i] - (y + warp)) % 1.); return q.uniform(-1, 1, count).astype('f4')[i], far
big, far = beds(17, 5); thin, fine = beds(120, 9)
grain = noise(900, 900, .3); lump = noise(26, 40, .9); jag = .075 * noise(70, 70, .9) + .02 * noise(300, 300, .5); fault = np.abs(noise(11, 4, 1.4) + jag); split = np.abs(noise(5, 16, 1.4) + jag)
crack = np.clip(1 - fault / .03, 0, 1) * smooth(-.2, .9, noise(5, 5)) + .7 * np.clip(1 - split / .022, 0, 1) * smooth(.1, 1., noise(6, 6)); pits = smooth(1.35, 2.3, noise(150, 120, .4)) * smooth(-.1, 1., noise(8, 5)); run = smooth(.3, 1.8, noise(26, 1.6, .5))
high = .9 * big + .34 * thin - .8 * np.exp(-(far / .0016) ** 2) - .3 * np.exp(-(fine / .0007) ** 2) + .55 * lump + .06 * grain - 2.4 * crack - 1.3 * pits + .10 * noise(300, 200, .4)
# In metres over twelve, so that the lean is that of the stone
high *= .034; step = 12 / N; dx = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) / (2 * step); dy = (np.roll(high, 1, 0) - np.roll(high, -1, 0)) / (2 * step)
bright = .60 + .075 * big + .045 * thin + .035 * lump + .016 * grain - .34 * crack - .16 * pits - .10 * run
image = Image.fromarray((np.clip(np.stack([.5 + .5 * np.tanh(dx * .55), .5 + .5 * np.tanh(dy * .55), bright], -1), 0, 1) * 255 + .5).astype('u1'))
if '--master' in sys.argv: folder = sys.argv[sys.argv.index('--master') + 1]; os.makedirs(folder, exist_ok=True); image.save(f'{folder}/cliff-4096.png')
for size, name, quality in ((2048, 'cliff', 58), (1024, 'cliff-small', 62)): image.resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}.webp', quality=quality, method=6)
