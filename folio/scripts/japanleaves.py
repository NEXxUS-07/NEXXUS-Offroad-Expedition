"""Leaves of Japan: sprays of bamboo, maple, cedar, beech, ferns, ivy, grass of the ridge and moss. <python with numpy, pillow> scripts/japanleaves.py
Red = where a leaf is, green = how light it is, blue = which of its two colours a leaf has. Writes world/japan/leaves.webp, read by World/Wild.js"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/japan/leaves.webp'
S = 1536; C = 512; r = np.random.default_rng(23); PI = np.pi
clip = lambda v: int(np.clip(v, 0, 255))

class Sheet:
    def __init__(self):
        self.i = [Image.new('L', (S, S), v) for v in (0, 90, 128)]; self.d = [ImageDraw.Draw(i) for i in self.i]
    def shape(self, points, light, hue):
        p = [tuple(q) for q in points]; self.d[0].polygon(p, fill=255); self.d[1].polygon(p, fill=clip(light)); self.d[2].polygon(p, fill=clip(hue))
    def line(self, points, width, light=None, solid=True, hue=None):
        p = [tuple(q) for q in points]
        if solid: self.d[0].line(p, fill=255, width=int(width), joint='curve')
        if light is not None: self.d[1].line(p, fill=clip(light), width=int(width), joint='curve')
        if hue is not None: self.d[2].line(p, fill=clip(hue), width=int(width))
    def shadow(self, points, by=9, much=.72):
        """What lies on top darkens what is under it"""
        x = Image.new('L', (S, S), 0); ImageDraw.Draw(x).polygon([(a + by * .5, b + by) for a, b in points], fill=255); x = x.filter(ImageFilter.GaussianBlur(by * .6))
        g = np.array(self.i[1], 'f4'); g *= 1 - np.array(x, 'f4') / 255 * (1 - much); self.i[1] = Image.fromarray(g.astype('u1')); self.d[1] = ImageDraw.Draw(self.i[1])
    def blade(self, x, y, angle, long, wide, light, hue, bend=.12, peak=.32, rib=True, shade=False):
        """A narrow leaf: widest near its foot, drawn out to a point, one half lighter than the other"""
        t = np.linspace(0, 1, 18); w = np.where(t < peak, np.sin(np.minimum(t, peak) / peak * PI / 2) ** .8, np.abs(np.cos(np.maximum(t - peak, 0) / (1 - peak) * PI / 2)) ** 1.15) * wide / 2; a = angle + bend * t * 1.6
        mx = x + np.concatenate([[0], np.cumsum(np.cos(a[1:]) * long / 17)]); my = y + np.concatenate([[0], np.cumsum(np.sin(a[1:]) * long / 17)]); n = np.stack([-np.sin(a), np.cos(a)], 1); m = np.stack([mx, my], 1)
        one, two = m + n * w[:, None], m - n * w[:, None]; whole = np.concatenate([one, two[::-1]])
        if shade: self.shadow(whole)
        self.shape(np.concatenate([one, m[::-1]]), light * 1.1, hue); self.shape(np.concatenate([m, two[::-1]]), light * .84, hue)
        if rib: self.line(m[:-2], max(2, wide * .05), light * 1.38, False)
        return m
    def star(self, x, y, angle, size, light, hue, lobes=7):
        """The leaf of a Japanese maple: seven fingers, the middle one longest, each with teeth and a rib"""
        spread = np.linspace(-2.05, 2.05, lobes); long = size * (1 - .52 * (np.abs(spread) / 2.05) ** 1.5) * r.uniform(.94, 1.06, lobes); outline = []; tips = []
        for k, (a, l) in enumerate(zip(spread, long)):
            d = np.array([np.cos(angle + a), np.sin(angle + a)]); s = np.array([-d[1], d[0]]); tips.append((d, l)); half = l * .145
            left, right = [], []
            for t, w in ((.34, .62), (.46, .95), (.52, .84), (.6, .95), (.66, .72), (.74, .74), (.79, .5), (.87, .44), (1, 0)): left.append(d * l * t - s * half * w); right.append(d * l * t + s * half * w)
            outline += left + right[::-1][1:]
            if k < lobes - 1: b = angle + (a + spread[k + 1]) / 2; outline.append(np.array([np.cos(b), np.sin(b)]) * min(l, long[k + 1]) * .27)
        outline.append(np.array([np.cos(angle + PI), np.sin(angle + PI)]) * size * .05); p = np.array(outline) + (x, y); self.shadow(p, size * .05, .66); self.shape(p, light, hue)
        for k, (d, l) in enumerate(tips):
            s = np.array([-d[1], d[0]]); m = np.array([x, y]); self.shape([m, m + d * l * .5 + s * l * .12, m + d * l * .97], light * (1.16 if (k + (d[1] < 0)) % 2 else .86), hue + (22 if k % 2 else -14))
            self.line([m, m + d * l * .93], max(2, size * .017), light * 1.42, False)
            for t in (.36, .5, .64):
                for q in (-1, 1): self.line([m + d * l * t, m + d * l * (t + .13) + s * q * l * .085], max(1, size * .008), light * 1.25, False)
        return p
    def out(self):
        a, b, c = [np.array(i.resize((C - 12, C - 12), Image.LANCZOS)) for i in self.i]; q = Image.merge('RGB', [Image.fromarray(v) for v in (a, b, c)])
        # The colours go on beyond the edge of a leaf, so that no dark line is around it from far away
        solid = np.array(self.i[0].resize((C - 12, C - 12), Image.BOX)) > 128; from scipy.ndimage import distance_transform_edt as edt
        _, (j, i) = edt(~solid, return_indices=True); arr = np.array(q); arr[..., 1:] = arr[j, i][..., 1:]; arr[..., 0] = a; return Image.fromarray(arr)

def bamboo():
    # Along x: a twig that hangs, its leaves in fans of three to five
    s = Sheet(); m = S / 2; twig = lambda u: (u * S * .78, m - np.sin(u * 2.6) * S * .1 + u * u * S * .1); s.line([twig(u) for u in np.linspace(0, .9, 14)], 12, 120, hue=60)
    for k in range(15):
        u = .08 + k / 15 * .8; x, y = twig(u); side = 1 if k % 2 else -1; a = side * r.uniform(.5, .95); l = S * r.uniform(.07, .13); q = (x + np.cos(a) * l, y + np.sin(a) * l); s.line([(x, y), q], 6, 110)
        for i in range(int(r.integers(3, 6))): s.blade(*q, a * .6 + (i - 1.8) * .4 + .22 + r.uniform(-.12, .12), S * r.uniform(.19, .29) * (1.1 - u * .35), S * r.uniform(.034, .05), r.uniform(96, 190), r.uniform(20, 235), r.uniform(-.1, .28), .24, shade=i % 2 == 0)
    for i in range(4): s.blade(*twig(.9), (i - 1.5) * .42 + .15, S * .17, S * .04, 185, 120, .1, .24)
    return s
def maple():
    # Flat layers of leaves around the end of a twig
    s = Sheet(); m = S / 2
    for k in range(6): a = k / 6 * 2 * PI + .3; s.line([(m, m), (m + np.cos(a) * S * .36, m + np.sin(a) * S * .36)], 10, 60, hue=128)
    for k in range(52):
        f = np.sqrt((k + .6) / 52); a = k * 2.39996 + r.uniform(-.2, .2); far = f * S * .43; s.star(m + np.cos(a) * far, m + np.sin(a) * far, a + r.uniform(-.7, .7), S * r.uniform(.068, .1), r.uniform(84, 200), r.uniform(10, 245))
    return s
def cedar():
    # Along x: sugi, cords of short curved needles that hang from a flat branch
    s = Sheet(); m = S / 2
    def cord(x, y, a, long, thick):
        n = int(long / 11); bend = r.uniform(-.3, .3); tone = r.uniform(-22, 22); hue = r.uniform(30, 220)
        for i in range(n):
            u = i / n; b = a + bend * u; x += np.cos(b) * 11; y += np.sin(b) * 11
            for q in (-1, 1): e = b + q * (.62 - .3 * u); l = thick * (1.05 - .5 * u) * r.uniform(.85, 1.15); s.line([(x, y), (x + np.cos(e) * l * .6, y + np.sin(e) * l * .6), (x + np.cos(e - q * .3) * l, y + np.sin(e - q * .3) * l)], 7, 92 + tone + u * 74 + (16 if q < 0 else -12), hue=hue)
        s.line([(x, y), (x + np.cos(a) * 16, y + np.sin(a) * 16)], 7, 190)
    s.line([(0, m), (S * .84, m)], 22, 70, hue=128)
    for layer in range(2):
        for k in range(17):
            u = .03 + (k + layer * .5) / 17 * .86; side = 1 if (k + layer) % 2 else -1; a = side * (1.12 - u * .75) + r.uniform(-.1, .1); long = S * (.46 * np.sin(PI * min(1, u * .8 + .2)) ** .8 + .04) * (1 - max(0, u - .4) * .9) * r.uniform(.8, 1); x, y = u * S, m
            cord(x, y, a, long, 46)
            for v in np.linspace(.22, .8, 5): q = 1 if r.random() < .5 else -1; cord(x + np.cos(a) * long * v, y + np.sin(a) * long * v, a + q * .5, long * (.42 - v * .22), 38)
    cord(S * .82, m, 0, S * .1, 42); return s
def beech():
    s = Sheet(); m = S / 2
    for k in range(13):
        a = k / 13 * 2 * PI + r.uniform(-.2, .2); l = S * r.uniform(.3, .42); e = np.array([m + np.cos(a) * l, m + np.sin(a) * l]); s.line([(m, m), e], 9, 58, hue=128)
        for i in range(9): u = .25 + i / 9 * .8; q = np.array([m, m]) + (e - m) * u; s.blade(*q, a + (1 if i % 2 else -1) * r.uniform(.5, 1.0), S * r.uniform(.07, .11), S * r.uniform(.036, .05), r.uniform(80, 204), r.uniform(15, 240), r.uniform(-.1, .2), .45, shade=i % 3 == 0)
        s.blade(*e, a, S * .1, S * .048, 192, r.uniform(40, 200), .05, .45)
    return s
def fern():
    # Along x: a frond of a fern, twice divided
    s = Sheet(); m = S / 2; s.line([(0, m), (S * .93, m)], 13, 130, hue=60)
    for k in range(21):
        u = .05 + k / 21 * .86; n = S * .4 * np.sin(PI * (u * .8 + .18)) ** .9
        for q in (-1, 1):
            a = q * (1.3 - u * .62); x, y = u * S, m; tone = 112 + u * 40 + r.uniform(-20, 20); hue = 60 + r.uniform(-40, 90); s.line([(x, y), (x + np.cos(a) * n, y + np.sin(a) * n)], 5, tone * .8, hue=hue)
            for i in range(11):
                v = .06 + i / 11 * .92; l = S * .034 * (1.05 - v * .72)
                for z in (-1, 1): s.blade(x + np.cos(a) * n * v, y + np.sin(a) * n * v, a + z * 1.05, l * 1.5, S * .03, tone * (1.12 if z > 0 else .92), hue, 0, .4, False)
    return s
def ivy():
    # Climbs and hangs: a full mat of small lobed leaves, thinner to its lower end (u = 1)
    s = Sheet(); 
    for k in range(9): x0 = S * (.08 + k * .105); s.line([(u * S * r.uniform(.8, .97), x0 + np.sin(u * 7 + k) * S * .03) for u in np.linspace(0, 1, 9)], 7, 70, hue=128)
    order = sorted([(r.random() ** 1.5 * .97, r.uniform(.05, .95)) for _ in range(430)], reverse=True)
    for u, v in order:
        x, y = (.05 + u * .87) * S, v * S; size = S * r.uniform(.034, .058); a = r.uniform(-.8, .8); light = r.uniform(92, 200); hue = r.uniform(10, 245)
        p = np.array([(np.cos(a + w) * size * l + x, np.sin(a + w) * size * l + y) for w, l in ((PI, .3), (-2.2, .72), (-1.5, .55), (-1.05, .96), (-.5, .62), (0, 1.25), (.5, .62), (1.05, .96), (1.5, .55), (2.2, .72))]); s.shape(p, light, hue)
        s.shape([(x, y), p[5], p[6], p[7], p[8]], light * .84, hue)
        for w, l in ((0, 1.1), (1.05, .8), (-1.05, .8)): s.line([(x, y), (x + np.cos(a + w) * size * l, y + np.sin(a + w) * size * l)], 3, light * 1.35, False)
    return s
def plume():
    # Along x: the silver plume of pampas grass on its stalk
    s = Sheet(); m = S / 2; s.line([(0, m), (S * .5, m - 8)], 13, 120, hue=220)
    for k in range(34):
        u = .34 + k / 34 * .42; q = 1 if k % 2 else -1; a = q * r.uniform(.12, .42); l = S * r.uniform(.2, .32) * (1.2 - u * .75); x, y = u * S, m; tone = r.uniform(140, 235)
        for i in range(30): v = i / 30; b = a * (1 + v * .7); px, py = x + np.cos(b) * l * v, y + np.sin(b) * l * v + v * v * 30; [s.line([(px, py), (px + np.cos(b + z * .5) * 34, py + np.sin(b + z * .5) * 34)], 4, tone * r.uniform(.85, 1.15), hue=r.uniform(60, 200)) for z in (-1, 1)]
    return s
def sedge():
    # Upright, foot at u = 0: a tuft of blades with some dry ones, and small round leaves between them
    s = Sheet(); m = S / 2
    for k in range(46): a = r.normal(0, .26); s.blade(0, m + r.normal(0, S * .11), a, S * r.uniform(.45, .95) * (1 - abs(a) * .55), S * r.uniform(.019, .03), r.uniform(80, 200), r.uniform(0, 255), r.uniform(-.5, .5), .3, shade=k % 4 == 0)
    return s
if __name__ == '__main__':
    out = Image.new('RGB', (C * 4, C * 2), (0, 90, 128))
    for k, make in enumerate((bamboo, maple, cedar, beech, fern, ivy, plume, sedge)): out.paste(make().out(), (k % 4 * C + 6, k // 4 * C + 6))
    out.save(OUT, quality=90, method=6); print(os.path.getsize(OUT) // 1024, 'KB', out.size)
    import sys
    if len(sys.argv) > 1:
        a = np.array(out, 'f4') / 255; g = a[..., 1:2] * 1.5 + .16; h = a[..., 2:3]; tones = [((60, 104, 26), (150, 172, 52)), ((150, 24, 18), (226, 96, 30)), ((34, 66, 32), (70, 104, 46)), ((74, 104, 40), (168, 148, 44)), ((44, 92, 34), (112, 140, 52)), ((44, 84, 34), (96, 132, 50)), ((190, 172, 140), (240, 228, 206)), ((70, 104, 34), (164, 156, 74))]; view = np.zeros_like(a)
        for k, (p, q) in enumerate(tones): j, i = k // 4 * C, k % 4 * C; c = np.array(p) / 255 * (1 - h[j:j + C, i:i + C]) + np.array(q) / 255 * h[j:j + C, i:i + C]; m = a[j:j + C, i:i + C, :1]; view[j:j + C, i:i + C] = c * g[j:j + C, i:i + C] * m + .82 * (1 - m)
        Image.fromarray((view.clip(0, 1) * 255).astype('u1')).save(sys.argv[1])
