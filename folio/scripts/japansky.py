"""The painted distance of Japan: ranges one behind the other with mist between them, and tall white clouds. All of it is worked out here, no picture was used.
<python with numpy, scipy, pillow> scripts/japansky.py [far] [clouds]. Both go once around half of the horizon and on at their edges.
Writes world/japan/{far,clouds}.webp and the smaller ones for phones. far: colour, and what is not sky. clouds: red = how much light is on it, green = where it is, blue = the thin veil"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates, uniform_filter
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/japan'
W, H = 4096, 1024
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def rgb(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], 'f4') / 255; return c
def field(w, h, size, seed, fall=2.2, wide=1.):
    """Soft noise that goes on at every edge, 0..1. size: points of its largest spots, wide: how much longer than high"""
    r = np.random.default_rng(seed); fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]; k = np.hypot(fx * wide, fy) * size + 1e-6
    a = np.fft.irfft2(np.fft.rfft2(r.normal(size=(h, w))) * np.where(k < 1, k ** 2, k ** -fall), (h, w)); lo, hi = np.quantile(a, (.01, .99)); return np.clip((a - lo) / (hi - lo), 0, 1).astype('f4')
def ridged(w, h, size, seed, octaves=6, wide=1., keep=.55):
    """Sharp backs with gullies running down from them, each finer one strongest on the backs of the larger"""
    out = np.zeros((h, w), 'f4'); weight = 1.; amp = 1.; total = 0
    for o in range(octaves):
        n = field(w, h, size / 2 ** o, seed + o * 7, 5., wide) * 2 - 1; n = (1 - np.abs(n) * 1.7).clip(0, 1) ** 1.7; out += n * weight * amp; weight = (n * 1.5).clip(.15, 1); total += amp; amp *= keep
    return out / total
def tones(t, soft=.05):
    """Three soft steps, as with a broad brush"""
    return .34 * smooth(.3 - soft, .3 + soft, t) + .33 * smooth(.52 - soft, .52 + soft, t) + .33 * smooth(.74 - soft, .74 + soft, t)
def ramp(t, colours):
    c = np.array([rgb(c) for c in colours]); x = np.clip(t, 0, 1) * (len(c) - 1); i = np.minimum(x.astype(int), len(c) - 2); f = (x - i)[..., None]; return c[i] * (1 - f) + c[i + 1] * f
def daub(a, r=3):
    """Flat dabs with firm edges: of four squares around a point the calmest gives the colour"""
    best = None; low = None; g = a @ np.array([.3, .6, .1], 'f4')
    for dy in (-1, 1):
        for dx in (-1, 1):
            s = (dy * (r // 2 + 1), dx * (r // 2 + 1)); m = np.roll(uniform_filter(g, r + 1, mode='wrap'), s, (0, 1)); v = np.roll(uniform_filter(g * g, r + 1, mode='wrap'), s, (0, 1)) - m * m; c = np.roll(uniform_filter(a, (r + 1, r + 1, 1), mode='wrap'), s, (0, 1))
            if low is None: low, best = v.copy(), c
            else: k = v < low; low = np.where(k, v, low); best = np.where(k[..., None], c, best)
    return best

# From where to where in degrees over the horizon. The game knows the same two numbers, see japanLook.js
LOW, HIGH = -9., 24.
row = lambda degrees: (HIGH - degrees) / (HIGH - LOW) * H

def mountains(img, cover, seed, base, high, deep, size, where, colours, snow=None, wood=0., rock=None, sharp=1.6, gully=.3, light=(-.62, -.35), mist=None, veil=0., tall=1.):
    """One range, from its foot at "base" degrees up to "high" more. "where": share of the height along the way, colours: from the shade to the light"""
    D = 420; w = W // 2; h = ridged(w, D, size, seed, 6, 1. / tall) ; h = gaussian_filter(h, .7, mode='wrap'); big = field(w, D, size * 2.6, seed + 90, 3.) ; v = np.linspace(0, 1, D)[:, None]; k = np.interp(np.arange(w) / w, np.linspace(0, 1, len(where) + 1), [*where, where[0]]); k = gaussian_filter1d(k, 34, mode='wrap')[None]
    fold = ridged(w, D, size / 2.6, seed + 55, 5, .8 / tall, .62) - .3
    # A back in the middle of the strip, and lower hills in front of it
    body = np.exp(-((v - .62) / .3) ** 2); h = (h * .72 + big * .5 + fold * gully * .16) * body * k; h = np.maximum(h, 0) / np.quantile(h, .9995); up = h ** sharp * high
    if wood: up = up + (field(w, D, 9, seed + 40, 1.2) - .5) * .30 * wood * (1 if snow is None else smooth(.75, .45, h))
    gy, gx = np.gradient((up + fold * gully * high * .34 * np.clip(h * 1.6, 0, 1)) * 7.);          # The gullies are in the light more than in the outline
    lit = (gx * light[0] - gy * light[1]) / np.sqrt(1 + gx * gx + gy * gy); steep = np.hypot(gx, gy); lit = lit * .8 + gaussian_filter(lit, 9, mode='wrap') * .28; back = np.clip((h - gaussian_filter(h, 5, mode='wrap')) * 26, -1, 1)
    far = np.linspace(0, deep, D); H2 = H; y = base + far[:, None] + up; at = np.interp(y, np.linspace(LOW, HIGH, H2), np.arange(H2)[::-1])
    # From the front to the back, each hides what is behind it
    rows = np.arange(H2)[:, None]; out_d = np.full((H2, w), -1, 'i4'); reach = np.full(w, H2, 'f4')
    for d in range(D):
        a = at[d]; k_ = (rows >= a) & (rows < reach) & (out_d < 0); out_d[k_] = d; reach = np.minimum(reach, a)
    seen = out_d >= 0; d = np.maximum(out_d, 0); i = np.arange(w)[None].repeat(H2, 0); pick = lambda a: a[d, i]
    t = pick(lit); lo, hi = np.quantile(t[seen], (.06, .9)); t = (t - lo) / (hi - lo) * .92; t = t + (field(w, H2, 26, seed + 3, 1.6, .6) - .5) * .16; s = pick(steep); hh = pick(h)
    c = ramp(tones(t, .07), colours)
    if rock is not None: m = smooth(.74, 1.02, s / np.quantile(s[seen], .9) + (field(w, H2, 60, seed + 5) - .5) * .7) * rock[1]; c = c * (1 - m[..., None]) + ramp(tones(t + (field(w, H2, 22, seed + 6, 1.4, .3) - .5) * .5, .05), rock[0]) * m[..., None]
    if snow is not None:
        line, much = snow; m = smooth(line - .03, line + .05, hh + (field(w, H2, 34, seed + 8, 1.5, .45) - .5) * .3 - .16 * pick(back) - .13 * smooth(.45, .2, t)) * much; c = c * (1 - m[..., None]) + ramp(tones(t + .06, .06), ['#6ea6dc', '#a5cdee', '#e6f3fc', '#ffffff']) * m[..., None]
    # Air: more of it the further down, and the mist that lies at the foot
    deg = HIGH - (rows + .5) / H2 * (HIGH - LOW); low = smooth(base + high * .62, base + high * .02, deg + (field(w, H2, 120, seed + 9, 2., 3.) - .5) * high * .8)
    if mist is not None: m = np.clip(low * mist[1] + veil, 0, 1); c = c * (1 - m[..., None]) + rgb(mist[0]) * m[..., None]
    c = daub(c.astype('f4'), 3); big_ = lambda a: np.array(Image.fromarray(a).resize((W, H), Image.LANCZOS)) if a.ndim == 2 else np.dstack([big_(a[..., q]) for q in range(a.shape[2])])
    over = np.clip(big_(seen.astype('f4')), 0, 1)[..., None]; c = big_(c.astype('f4')); img[:] = img * (1 - over) + c * over; cover[:] = np.maximum(cover, over[..., 0])

def cloudlet(img, cover, seed, base, high, much, colour='#f6fbff', shade='#a9cfee', wide=2.6):
    """Torn mist that lies between two ranges, bright on top"""
    n = field(W, H, 210, seed, 1.9, wide); deg = HIGH - (np.arange(H)[:, None] + .5) / H * (HIGH - LOW); band = np.exp(-((deg - base) / high) ** 2); a = smooth(.5, .78, n * .75 + band * .42) * band ** .5 * much
    up = np.clip((n - np.roll(n, -14, 0)) * 5 + .55, 0, 1); c = ramp(up, [shade, '#d4e8f8', colour]); img[:] = img * (1 - a[..., None]) + c * a[..., None]; cover[:] = np.maximum(cover, a)

def far():
    img = np.zeros((H, W, 3), 'f4') + rgb('#a7d3f2'); cover = np.zeros((H, W), 'f4')
    # The windows between the close hills are where the high ones stand
    mountains(img, cover, 11, .2, 9., 1.2, 380, [.8, .55, .9, .6, 1., .7, .5, .85], ['#3f82c9', '#5b9ad8', '#82b6e6', '#a9d0f0'], snow=(.42, .95), sharp=1.05, mist=('#b9dcf5', .85), veil=.12, gully=.42)
    cloudlet(img, cover, 201, 1.2, 1.1, .85)
    mountains(img, cover, 23, -.4, 13., 1.6, 620, [.5, 1., .6, .45, .85, 1., .45, .7], ['#1f5fae', '#2f76c2', '#4c92d3', '#7db4e4'], snow=(.5, .97), gully=.5, sharp=1.1, mist=('#a6d0ef', .92))
    cloudlet(img, cover, 202, .6, 1.3, .95)
    mountains(img, cover, 37, -1.2, 7.6, 1.5, 420, [.9, .35, .45, .9, .4, .3, .85, .7], ['#1f5f9e', '#2f79b4', '#4c97c2', '#7fbccb'], wood=.7, gully=.4, sharp=1.0, mist=('#9ccbe8', .9), veil=.05)
    cloudlet(img, cover, 203, -.4, 1.2, .9)
    mountains(img, cover, 53, -2.6, 17., 2.2, 640, [1., .7, .12, .55, .95, .8, .1, .6], ['#0f4470', '#17638a', '#2b8590', '#5fb084'], wood=1.2, rock=(['#1c4a7c', '#2c68a0', '#4f8ebc', '#8cbad4'], .5), gully=.3, sharp=.8, mist=('#a4d2ee', .8))
    cloudlet(img, cover, 204, -1.9, 1.1, .8)
    mountains(img, cover, 71, -5., 9.5, 2.6, 360, [.9, 1., .4, .5, .8, 1., .45, .55], ['#0f4c62', '#1a6e68', '#34905c', '#7dbd58'], wood=1.8, sharp=.8, mist=('#8fcbd0', .5))
    # Below everything: the haze of the valley
    deg = HIGH - (np.arange(H)[:, None] + .5) / H * (HIGH - LOW); m = smooth(-2.2, -5.4, deg)[..., None]; img = img * (1 - m) + rgb('#8cc3dd') * m; cover = np.maximum(cover, smooth(1.5, -.5, deg))
    return img, cover

def clouds():
    """Heaps of round tops, small ones on the backs of large ones, each lit from one side, with a flat foot"""
    CW, CH = W, H; light = np.zeros((CH, CW), 'f4'); cover = np.zeros((CH, CW), 'f4'); r = np.random.default_rng(5); sun = np.array([-.5, -.8]); sun /= np.linalg.norm(sun)
    rough = [field(CW, CH, s, 300 + k, 1.7) - .5 for k, s in enumerate((90, 34, 13))]
    def puff(x, y, s, tone, foot, body):
        n = int(s * 1.35) + 2; X, Y = int(x), int(y); j, i = np.mgrid[-n:n + 1, -n:n + 1]; J, I = j + Y, (i + X) % CW; ok = (J >= 0) & (J < CH); J = J.clip(0, CH - 1); w = rough[0][J, I] * .34 + rough[1][J, I] * .34 + rough[2][J, I] * .2
        d = np.hypot(i, j * 1.06) / s + w * .85; a = smooth(1., .9, d) * ok; z = np.sqrt(np.clip(1 - d * d, 0, 1)); l = (i / s * sun[0] + j / s * sun[1]) * .62 + z * .3 + .28 + w * .5
        # Towards the foot of the cloud it is blue
        l = l * tone * .74 + body[0] + (X + i - body[1]) / body[2] * -.16 + (body[3] - Y - j) / body[4] * .3; keep = a * smooth(foot + 6, foot - 12, Y + j + rough[1][J, I] * 60); light[J, I] = light[J, I] * (1 - keep) + l * keep; cover[J, I] = np.maximum(cover[J, I], keep)
    def heap(x, foot, wide, high, count):
        """A cloud: first the tops far behind, then rows in front of them, lower and lower"""
        body = (.1, x, wide * .5, foot - high * .3, high)
        for k in range(count):
            t = k / count; u = r.normal(0, .36); top = high * np.exp(-(u / .5) ** 2) * (1 - t * .82); s = (wide * .12 + high * .06) * r.uniform(.4, 1.4) * (1.1 - .5 * t); px, py = x + u * wide, foot - top * r.uniform(.6, 1.)
            puff(px, py, s, r.uniform(.92, 1.08), foot, body)
            # Knobs on its sunny side
            for _ in range(int(3 + s / 14)): a = r.normal(-1.95, .75); q = s * r.uniform(.24, .46); puff(px + np.cos(a) * s * .82, py + np.sin(a) * s * .82, q, r.uniform(.98, 1.12), foot, body)
    # deg(0..40) from the bottom to the top of the picture. A bank along the horizon, towers over it, small ones high up
    for x in np.arange(0, CW, 150): heap(x + r.uniform(-60, 60), CH - r.uniform(8, 60), r.uniform(150, 330), r.uniform(26, 90), 16)
    for x, w, h, foot in ((400, 620, 430, 170), (1060, 300, 190, 250), (1640, 380, 240, 210), (2350, 760, 560, 160), (3080, 330, 200, 280), (3600, 420, 300, 190)): heap(x, CH - foot, w, h, 74)
    for _ in range(30): x = r.uniform(0, CW); heap(x, r.uniform(150, CH - 330), r.uniform(50, 190), r.uniform(16, 60), 9)
    # Brushed edges
    j, i = np.mgrid[0:CH, 0:CW].astype('f4'); w1, w2 = [(field(CW, CH, 22, 340 + k, 1.4) - .5) * 15 for k in (0, 1)]; light, cover = [map_coordinates(a, [np.clip(j + w1, 0, CH - 1), (i + w2) % CW], order=1, mode='grid-wrap') for a in (light, cover)]
    l = tones(light, .09) * .72 + np.clip(light, 0, 1) * .28; l = daub(np.dstack([l, cover, cover]), 4); veil = smooth(.52, .85, field(CW, CH, 200, 390, 1.8, 3.5) * .8 + field(CW, CH, 30, 391, 1.5, 4.) * .3) * smooth(CH * .92, CH * .5, np.arange(CH)[:, None])
    return np.dstack([l[..., 0], np.clip(l[..., 1], 0, 1), veil * .9])

def save(name, a, small, q=86):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')); im = im.resize((2048, 512), Image.LANCZOS) if name == 'far' else im; im.save(f'{OUT}/{name}.webp', quality=q, method=6, alpha_quality=90, exact=True); im.resize(small, Image.LANCZOS).save(f'{OUT}/{name}-small.webp', quality=q - 2, method=6, alpha_quality=88, exact=True)
    print(name, im.size, os.path.getsize(f'{OUT}/{name}.webp') >> 10, os.path.getsize(f'{OUT}/{name}-small.webp') >> 10, 'KB')
if __name__ == '__main__':
    want = [a for a in sys.argv[1:] if not a.startswith('-')] or ['far', 'clouds']
    if 'far' in want: c, k = far(); save('far', np.dstack([c, k]), (1024, 256))
    if 'clouds' in want: save('clouds', clouds(), (2048, 512))
