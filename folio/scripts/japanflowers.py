"""Flowers and tall grass for the edges of the road of Japan, painted from nothing. <python with numpy, scipy, pillow> scripts/japanflowers.py [picture to look at]
Four tufts beside each other, their feet at the bottom: daisies, cosmos, long grass, small yellow and blue ones. Writes world/japan/flowers.webp, 1024 points, and a small one"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt as edt
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/japan'; S = 2048; r = np.random.default_rng(9); PI = np.pi
def hexa(h, light=1): return tuple(int(np.clip(int(h[i:i + 2], 16) * light, 0, 255)) for i in (1, 3, 5)) + (255,)
class Sheet:
    def __init__(self): self.i = Image.new('RGBA', (S, S), (0, 0, 0, 0)); self.d = ImageDraw.Draw(self.i)
    def blade(self, x, y, a, long, wide, dark, bright, bend):
        """A leaf that rises and hangs over, dark at its foot, one half lighter"""
        n = 16; t = np.linspace(0, 1, n); q = a + bend * t ** 1.6; px = x + np.r_[0, np.cumsum(np.cos(q[1:]))] * long / n; py = y - np.r_[0, np.cumsum(np.sin(q[1:]))] * long / n; w = wide / 2 * (1 - t ** 2.2) * (.55 + .45 * np.minimum(1, t * 4)); nx, ny = np.sin(q), np.cos(q)
        for i in range(n - 1):
            k = np.clip(t[i] * 1.25 - .05, 0, 1); c = [int(p * (1 - k) + e * k) for p, e in zip(hexa(dark), hexa(bright))]
            for side, l in ((1, 1.08), (-1, .84)): self.d.polygon([(px[i], py[i]), (px[i] + nx[i] * w[i] * side, py[i] + ny[i] * w[i] * side), (px[i + 1] + nx[i + 1] * w[i + 1] * side, py[i + 1] + ny[i + 1] * w[i + 1] * side), (px[i + 1], py[i + 1])], fill=tuple(int(min(255, v * l)) for v in c[:3]) + (255,))
    def stalk(self, x0, x1, y1, wide, colour):
        p = [(x0 + (x1 - x0) * t ** 1.5, S - (S - y1) * t) for t in np.linspace(0, 1, 12)]; self.d.line(p, fill=hexa(colour), width=wide, joint='curve')
    def flower(self, x, y, size, petals, tones, middle, flat, turn, broad, notch=False):
        """Seen from the side and above: petals around an oval, the far ones in the shade of the near ones"""
        f = lambda a, l: (x + np.cos(a + turn) * l, y + np.sin(a + turn) * l * flat)
        for k in sorted(range(petals), key=lambda k: np.sin(k / petals * 2 * PI + turn)):
            a = k / petals * 2 * PI + r.uniform(-.06, .06); l = size * r.uniform(.9, 1.06); near = np.sin(a + turn) * .5 + .5; tone = hexa(tones[k % len(tones)], .82 + .2 * (1 - near)); out = [(.12, 0), (.45, .7), (.78, 1), (.95, .72)] + ([(1, .4), (.93, .14)] if notch else [(1.02, .3)])
            half = lambda s: [f(a + s * w * broad / max(u, .3) * .5, l * u) for u, w in out]
            self.d.polygon(half(-1) + half(1)[::-1], fill=tone); self.d.polygon(half(1) + [f(a, l * .95), f(a, l * .12)], fill=hexa(tones[k % len(tones)], .74 + .2 * (1 - near)))
            for s in (-.3, .3): self.d.line([f(a + s * broad * .4, l * .3), f(a + s * broad * .5, l * .8)], fill=hexa(tones[k % len(tones)], .78), width=3)
        for l, u, v in ((.24, .72, 0), (.2, 1, -.03), (.1, 1.2, -.07)): w = size * l; self.d.ellipse([x - w, y + v * size - w * max(.6, flat), x + w, y + v * size + w * max(.6, flat)], fill=hexa(middle, u))
    def tuft(self, count, high, wide=30, tones=(('#1c6a3c', '#7cc83c'), ('#145a42', '#4aa63c'), ('#2a7a38', '#b4e452'))):
        for k in range(count): x = S / 2 + r.normal(0, S * .15); a = PI / 2 - (x - S / 2) / S * 1.7 + r.normal(0, .16); d, b = tones[k % len(tones)]; self.blade(x, S, a, S * high * r.uniform(.6, 1), wide * r.uniform(.7, 1.3), d, b, np.sign(np.cos(a) + r.normal(0, .2)) * -r.uniform(.2, 1.1))
def bunch(count, heads, top, spread, stem):
    """Places of the heads, those behind first"""
    out = []
    while len(out) < count:
        x, y = S / 2 + r.uniform(-1, 1) * S * spread, S * r.uniform(*top)
        if all(np.hypot(x - a, (y - b) * 1.3) > heads for a, b in out): out.append((x, y))
    return sorted(out, key=lambda p: p[1])
def daisies():
    s = Sheet(); s.tuft(46, .5); at = bunch(13, S * .15, (.13, .62), .39, 0)
    for x, y in at: s.stalk(S / 2 + (x - S / 2) * .45, x, y, 12, '#3f9440')
    s.tuft(24, .36)
    for x, y in at: s.flower(x, y, S * r.uniform(.075, .098), 13, ['#ffffff', '#f4f8ff', '#ffffff'], '#ffc21c', r.uniform(.5, .85), r.uniform(0, 1), .3)
    return s
def cosmos():
    s = Sheet(); s.tuft(40, .6, 17); at = bunch(9, S * .2, (.13, .6), .36, 0)
    for x, y in at: s.stalk(S / 2 + (x - S / 2) * .4, x, y, 12, '#4a9c40')
    s.tuft(20, .38, 22)
    for x, y in at: t = [['#ff7cbc', '#ff94cb'], ['#f754a4', '#ff70b4'], ['#ffb4dc', '#ffc8e6']][r.integers(3)]; s.flower(x, y, S * r.uniform(.105, .135), 8, t, '#ffd23c', r.uniform(.5, .85), r.uniform(0, 1), .56, True)
    return s
def grass(): s = Sheet(); s.tuft(64, .95, 34); s.tuft(30, .55, 34); return s
def small():
    s = Sheet(); s.tuft(44, .56, 26); at = bunch(20, S * .11, (.18, .66), .4, 0)
    for x, y in at: s.stalk(S / 2 + (x - S / 2) * .5, x, y, 9, '#4a9c40')
    s.tuft(22, .36, 26)
    for i, (x, y) in enumerate(at): s.flower(x, y, S * r.uniform(.045, .06), 5, ['#ffe03c', '#ffd020'] if i % 5 else ['#8f8cff', '#a8a4ff'], '#ffb000' if i % 5 else '#ffffff', r.uniform(.55, .85), r.uniform(0, 1), .75)
    return s
if __name__ == '__main__':
    out = np.zeros((1024, 1024, 4), 'u1')
    for k, make in enumerate((daisies, cosmos, grass, small)):
        a = np.array(make().i.resize((496, 496), Image.LANCZOS)); _, (j, i) = edt(a[..., 3] < 200, return_indices=True); a[..., :3] = a[j, i][..., :3]      # Colours go on beyond the edges
        y, x = divmod(k, 2); cell = np.pad(a, ((8, 8), (8, 8), (0, 0)), mode='edge'); cell[:8, :, 3] = 0; cell[:, :8, 3] = 0; cell[:, -8:, 3] = 0; out[y * 512:y * 512 + 512, x * 512:x * 512 + 512] = cell
    im = Image.fromarray(out)
    for size, end in ((1024, ''), (512, '-small')): im.resize((size, size), Image.LANCZOS).save(f'{OUT}/flowers{end}.webp', quality=88, method=6, exact=True); print(os.path.getsize(f'{OUT}/flowers{end}.webp') >> 10, 'KB')
    if len(sys.argv) > 1: b = Image.new('RGBA', im.size, (70, 130, 60, 255)); b.alpha_composite(im); b.convert('RGB').save(sys.argv[1])
