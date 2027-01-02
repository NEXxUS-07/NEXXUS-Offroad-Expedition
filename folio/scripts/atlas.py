"""
The six illustrated maps of the atlas: each land seen from high above and a little from the south, in ink and flat colours, from the ground,
the water and the trails of the game itself. Animals are the models of the game, drawn from the side.
    python folio/scripts/atlas.py <folder with world-<map>.json> [peak amazon safari redrock japan deadzone]
The json files are written by scripts/atlas.mjs. Writes world/ui/map/atlas-<map>.webp and sources/data/atlas.json: where the trail runs on
each picture, stage by stage, in parts of 1000 from the upper left corner.
"""
import fcntl, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = f'{HERE}/../..'
W, K = 1000, 2                                  # Size of a picture, and how much bigger it is drawn
INK = (58, 38, 26)
EAST = 120                                      # The middle of all lands, see Terrain.js
# tilt: how flat one looks at it. lift: how high the hills stand. out, inn: the land between these two metres from the middle of the world
LANDS = {
    'peak': dict(tilt=.8, lift=.8, drop=.1, paper=(233, 214, 184), sea=(121, 178, 178), low=(163, 178, 110), high=(158, 132, 116), top=(248, 248, 246)),
    'amazon': dict(tilt=.88, lift=1.1, drop=.02, paper=(232, 220, 180), sea=(112, 182, 176), low=(126, 160, 78), high=(92, 134, 66), top=(150, 170, 96)),
    'safari': dict(tilt=.88, lift=1.0, drop=.02, paper=(243, 220, 164), sea=(116, 186, 184), low=(236, 190, 92), high=(214, 146, 74), top=(192, 116, 66)),
    'redrock': dict(tilt=.88, lift=1.1, drop=.02, paper=(240, 212, 172), sea=(108, 176, 182), low=(226, 142, 88), high=(200, 96, 58), top=(236, 168, 116)),
    'japan': dict(tilt=.88, lift=.7, drop=.02, paper=(236, 224, 190), sea=(108, 176, 182), low=(112, 150, 84), high=(86, 124, 74), top=(176, 172, 116)),
    'deadzone': dict(tilt=.88, lift=.6, drop=.02, paper=(196, 196, 182), sea=(84, 118, 128), low=(112, 120, 88), high=(92, 104, 86), top=(150, 140, 104))
}
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
mix = lambda a, b, t: tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
tone = lambda c, k: tuple(int(max(0, min(255, v * k))) for v in c)

class Sheet:
    def __init__(self, name, data):
        self.name, self.data, self.land = name, data, LANDS[name]; self.rand = np.random.default_rng(7)
        # Finer than it was read, for even borders
        self.N = 840; h = Image.fromarray(np.array(data['h'], 'f4').reshape(data['N'], data['N'])); self.h = np.array(h.resize((self.N, self.N), Image.BICUBIC)); self.cx, self.cz, self.half = data['cx'], data['cz'], data['half']
        self.s = W / 2 / self.half; self.points = np.array(data['points'], float); self.base = np.percentile(self.points[:, 2], 2)
        self.image = Image.new('RGB', (W * K, W * K), self.land['sea' if name in ('redrock', 'japan', 'deadzone') else 'paper']); self.d = ImageDraw.Draw(self.image)
        self.route = np.array([self.at(x, z, h) for x, z, h in self.points])
    # As on the big map of the game: + x is right, + z is down
    def at(self, x, z, h=None):
        if h is None: h = self.ground(x, z)
        return W / 2 + (x - self.cx) * self.s, W * (.5 + self.land['drop']) + (z - self.cz) * self.s * self.land['tilt'] - (h - self.base) * self.s * self.land['lift']
    def ground(self, x, z):
        i, j = ((v / self.half + 1) / 2 * (self.N - 1) for v in (x - self.cx, z - self.cz)); return self.h[int(np.clip(round(j), 0, self.N - 1)), int(np.clip(round(i), 0, self.N - 1))]
    def poly(self, points, fill, line=0, ink=INK):
        p = [(x * K, y * K) for x, y in points]; self.d.polygon(p, fill=fill)
        if line: self.d.line(p + [p[0], p[1]], fill=ink, width=max(1, round(line * K)), joint='curve')
    def oval(self, x, y, a, b, fill, line=0): self.d.ellipse([(x - a) * K, (y - b) * K, (x + a) * K, (y + b) * K], fill=fill, outline=INK if line else None, width=max(1, round(line * K)))
    def line(self, points, fill=INK, wide=1): self.d.line([(x * K, y * K) for x, y in points], fill=fill, width=max(1, round(wide * K)), joint='curve')

def colours(sheet, water):
    """ Flat colours in steps, lighter towards the light, with a rough edge between them """
    n, h, land, r = sheet.N, sheet.h, sheet.land, sheet.rand
    def noise(size, seed): q = np.random.default_rng(seed); return np.array(Image.fromarray(q.random((int(n / size) + 2,) * 2).astype('f4')).resize((n, n), Image.BICUBIC))
    step = 2 * sheet.half / (n - 1); gz, gx = np.gradient(h, step); rough = noise(9, 1) * .6 + noise(23, 2) * .4
    a, b = np.percentile(sheet.points[:, 2], [5, 97]); up = np.clip((h - a) / max(8, b - a), 0, 1.2) + (rough - .5) * .35; up = np.floor(np.clip(up, 0, .999) * 5) / 4
    c = np.zeros((n, n, 3)); low, high, top = (np.array(land[k], float) for k in ('low', 'high', 'top')); t = up[..., None]
    c[:] = np.where(t < .7, low + (high - low) * t / .7, high + (top - high) * (t - .7) / .3)
    if sheet.name == 'peak': c = np.where((h > 41 + (rough[..., None] - .5)[..., 0] * 12)[..., None], np.array([246, 247, 248.]), c)
    light = np.clip(gx * .75 - gz * .55, -1, 1); light = np.floor((light * .5 + .5) * 5 + .5) / 5; c *= (.80 + light * .36)[..., None]; c *= (.97 + noise(3, 5) * .06)[..., None]
    x = np.linspace(-1, 1, n) * sheet.half + sheet.cx; z = np.linspace(-1, 1, n) * sheet.half + sheet.cz; X, Z = np.meshgrid(x, z); far = np.hypot(X - EAST, Z)
    # What belongs to other lands stays paper
    p = sheet.points; own = np.full((n, n), 1e9)
    for q in p[::3]: own = np.minimum(own, (X - q[0]) ** 2 + (Z - q[1]) ** 2)
    own = np.sqrt(own); reach = {'peak': 34, 'amazon': 62, 'safari': 62, 'redrock': 90, 'japan': 150, 'deadzone': 190}[sheet.name]; angle = np.arctan2(Z, X - EAST); inner = far < np.interp(angle, *ring(p, reach)) if sheet.name != 'peak' else np.zeros((n, n), bool)
    sea = water & ~inner if sheet.name in ('redrock', 'japan', 'deadzone') else np.zeros((n, n), bool); other = (inner | (own > reach + (rough - .5) * 26)) & ~sea; water = water & ~other
    paper = np.array(land['paper'], float) * (.97 + rough[..., None] * .05); c = np.where(other[..., None], paper, c)
    c = np.where(water[..., None], np.array(land['sea'], float) * (1.02 + (noise(5, 9)[..., None] - .5) * .05), c); return c, other, own, X, Z, water

def ring(points, reach):
    """ How far from the middle of the world the land begins, by direction """
    a = np.arctan2(points[:, 1], points[:, 0] - EAST); r = np.hypot(points[:, 0] - EAST, points[:, 1]); steps = np.linspace(-np.pi, np.pi, 181); near = []
    for s in steps: d = np.abs((a - s + np.pi) % (2 * np.pi) - np.pi); near.append(r[d < .16].min() if (d < .16).any() else np.nan)
    near = np.array(near); good = ~np.isnan(near); near = np.interp(steps, steps[good], near[good], period=2 * np.pi); near = np.convolve(np.concatenate([near[-6:], near, near[:6]]), np.ones(7) / 7, 'same')[6:-6]; return steps, near - reach * .62

def relief(sheet, c):
    n = sheet.N; x = np.linspace(-1, 1, n) * sheet.half + sheet.cx; z = np.linspace(-1, 1, n) * sheet.half + sheet.cz; h = np.maximum(sheet.h, sheet.base - 12); land = sheet.land
    P = np.stack([(W / 2 + (x[None] - sheet.cx) * sheet.s).repeat(n, 0), W * (.5 + land['drop']) + (z[:, None] - sheet.cz) * sheet.s * land['tilt'] - (h - sheet.base) * sheet.s * land['lift']], 2) * K
    q = np.clip(c, 0, 255).astype(int)
    for j in range(n - 1):                      # From the back to the front
        for i in range(n - 1): sheet.d.polygon([tuple(P[j, i]), tuple(P[j, i + 1]), tuple(P[j + 1, i + 1]), tuple(P[j + 1, i])], fill=tuple(q[j, i]))

def edges(sheet, mask, fill, wide):
    """ An ink line along the border of a mask of the ground """
    n = sheet.N; m = mask.astype(int); x = lambda i: (i / (n - 1) * 2 - 1) * sheet.half + sheet.cx; z = lambda j: (j / (n - 1) * 2 - 1) * sheet.half + sheet.cz
    for j, i in zip(*np.nonzero(m[:, 1:] != m[:, :-1])): sheet.line([sheet.at(x(i + .5), z(j - .6)), sheet.at(x(i + .5), z(j + .6))], fill, wide)
    for j, i in zip(*np.nonzero(m[1:] != m[:-1])): sheet.line([sheet.at(x(i - .6), z(j + .5)), sheet.at(x(i + .6), z(j + .5))], fill, wide)

# ---- What stands on it. (x, y) is its foot, s its height
def blob(sheet, x, y, r, c, n=9, flat=.8):
    q = sheet.rand; turn = q.random() * 6; p = []
    for i in range(n * 4): a = i / (n * 4) * math.tau; k = r * (.88 + .12 * abs(math.sin(a * n / 2 + turn))); p.append((x + math.cos(a) * k, y + math.sin(a) * k * flat))
    sheet.poly(p, c, .9)
def acacia(sheet, x, y, s):
    g = [(112, 132, 52), (128, 146, 58), (98, 120, 50)][sheet.rand.integers(3)]
    for a in (-.42, .1, .45): sheet.line([(x, y), (x + a * s * .25, y - s * .45), (x + a * s, y - s * .74)], (92, 60, 38), s * .055)
    for a, b, r in ((-.42, .74, .3), (.45, .78, .28), (0, .88, .42)): blob(sheet, x + a * s, y - b * s, r * s, tone(g, .82 + .2 * (b > .8)), 11, .42)
    sheet.d.arc([(x - .3 * s) * K, (y - 1.05 * s) * K, (x + .22 * s) * K, (y - .78 * s) * K], 190, 320, fill=tone(g, 1.3), width=K)
def leafy(sheet, x, y, s):
    g = [(58, 112, 58), (76, 128, 60), (48, 98, 62)][sheet.rand.integers(3)]; sheet.poly([(x - s * .07, y - s * .5), (x - s * .1, y), (x + s * .1, y), (x + s * .07, y - s * .5)], (104, 70, 46), .7)
    for a, b, r in ((-.24, .55, .26), (.25, .57, .25), (0, .78, .32)): blob(sheet, x + a * s, y - b * s, r * s, tone(g, .85 + .22 * (b > .7)), 8, .86)
def palm(sheet, x, y, s):
    sheet.line([(x, y), (x + s * .06, y - s * .4), (x + s * .02, y - s * .8)], (128, 92, 58), s * .06)
    for a in np.linspace(-.35, math.pi + .35, 7): e = (x + s * .02 + math.cos(a) * s * .38, y - s * .8 - math.sin(a) * s * .2 + abs(math.cos(a)) * s * .1); sheet.poly([(x + s * .02, y - s * .82), ((x + e[0]) / 2, (y - s * .8 + e[1]) / 2 - s * .13), e, ((x + e[0]) / 2, (y - s * .8 + e[1]) / 2 - s * .02)], (86, 142, 60), .6)
def pine(sheet, x, y, s, snow=False):
    g = [(52, 92, 74), (62, 104, 80), (44, 82, 68)][sheet.rand.integers(3)]; sheet.line([(x, y), (x, y - s * .3)], (96, 66, 46), s * .09)
    for k in range(3): b, r = .16 + k * .25, .3 - k * .075; sheet.poly([(x - r * s, y - b * s), (x, y - (b + .4) * s), (x + r * s, y - b * s), (x, y - (b - .05) * s)], tone(g, .9 + k * .1), .7); snow and sheet.poly([(x - r * s * .5, y - (b + .2) * s), (x, y - (b + .4) * s), (x + r * s * .5, y - (b + .2) * s), (x, y - (b + .15) * s)], (246, 248, 250))
def rock(sheet, x, y, s, c=(158, 140, 122)):
    q = sheet.rand.random(4) * .16; p = [(x - s * .6, y), (x - s * (.5 + q[0]), y - s * .32), (x - s * .15, y - s * (.55 + q[1])), (x + s * .25, y - s * (.48 + q[2])), (x + s * (.55 + q[3]), y - s * .2), (x + s * .6, y)]
    sheet.poly(p, c, .9); sheet.poly([p[1], p[2], (x - s * .02, y - s * .2), (x - s * .3, y - s * .08)], tone(c, 1.2)); sheet.line([(x - s * .02, y - s * .2), (x + s * .12, y)], wide=.6)
def butte(sheet, x, y, s):
    c = (206, 98, 58); sheet.poly([(x - s * .75, y), (x - s * .42, y - s * .38), (x - s * .36, y - s * .95), (x + s * .3, y - s), (x + s * .4, y - s * .36), (x + s * .8, y)], c, 1); sheet.poly([(x + s * .05, y - s * .98), (x + s * .3, y - s), (x + s * .4, y - s * .36), (x + s * .8, y), (x + s * .2, y)], tone(c, .78))
    for k in (.52, .68, .82): sheet.line([(x - s * .38, y - s * k), (x - s * .05, y - s * (k - .03)), (x + s * .32, y - s * (k + .01))], tone(c, .62), .9)
def arch(sheet, x, y, s):
    c = (214, 108, 64); t = np.linspace(0, math.pi, 14); p = [(x - math.cos(a) * s * .8, y - math.sin(a) * s * .95) for a in t] + [(x + math.cos(a) * s * .42, y - math.sin(a) * s * .62) for a in t]; sheet.poly(p, c, 1); sheet.line([(x - math.cos(a) * s * .62, y - math.sin(a) * s * .8) for a in t[2:-2]], tone(c, .7), .9)
def cedar(sheet, x, y, s):
    g = [(46, 88, 62), (56, 102, 68), (40, 78, 58)][sheet.rand.integers(3)]; sheet.line([(x, y), (x, y - s * .3)], (112, 70, 48), s * .1)
    for k in range(4): b, r = .14 + k * .2, .22 - k * .042; sheet.poly([(x - r * s, y - b * s), (x - r * s * .5, y - (b + .2) * s), (x, y - (b + .34) * s), (x + r * s * .5, y - (b + .2) * s), (x + r * s, y - b * s), (x, y - (b - .05) * s)], tone(g, .88 + k * .09), .6)
def maple(sheet, x, y, s):
    g = [(214, 88, 44), (228, 134, 48), (194, 62, 44)][sheet.rand.integers(3)]; sheet.line([(x, y), (x, y - s * .5)], (92, 62, 46), s * .08)
    for a, b, r in ((-.24, .52, .24), (.25, .54, .23), (0, .74, .29)): blob(sheet, x + a * s, y - b * s, r * s, tone(g, .86 + .22 * (b > .7)), 11, .8)
def bamboo(sheet, x, y, s):
    for a, b in ((-.2, .84), (0, 1.), (.2, .88)): e = (x + a * s + s * .08, y - b * s); sheet.line([(x + a * s * .8, y), (x + a * s, y - b * s * .7), e], (122, 146, 62), s * .05); [sheet.poly([(e[0], e[1] + k * s * .16), (e[0] + d * s * .2, e[1] + k * s * .16 + s * .07), (e[0] + d * s * .05, e[1] + k * s * .16 + s * .06)], (150, 178, 74), .4) for k in range(3) for d in (-1, 1)]
def birch(sheet, x, y, s):
    sheet.line([(x, y), (x + s * .03, y - s * .8)], (222, 220, 208), s * .08); [sheet.line([(x - s * .04, y - s * k), (x + s * .03, y - s * k)], (70, 64, 58), s * .025) for k in (.15, .3, .42)]
    g = [(176, 142, 62), (158, 126, 58), (190, 152, 74)][sheet.rand.integers(3)]; [blob(sheet, x + a * s, y - b * s, r * s, tone(g, .84 + .2 * (b > .7)), 8, 1.1) for a, b, r in ((-.16, .55, .17), (.17, .6, .17), (.02, .8, .2))]
def flats(sheet, x, y, s):
    sheet.poly([(x - s * .5, y), (x - s * .5, y - s), (x + s * .36, y - s), (x + s * .36, y)], (170, 166, 154), .9); sheet.poly([(x + s * .36, y), (x + s * .36, y - s), (x + s * .56, y - s * .88), (x + s * .56, y - s * .06)], (126, 126, 120), .9)
    for k in range(4):
        for a in (-.38, -.18, .02, .2): sheet.poly([(x + a * s, y - s * (.14 + k * .22)), (x + a * s, y - s * (.26 + k * .22)), (x + (a + .1) * s, y - s * (.26 + k * .22)), (x + (a + .1) * s, y - s * (.14 + k * .22))], (244, 176, 78) if sheet.rand.random() < .1 else (72, 82, 86))
def tower(sheet, x, y, s):
    t = np.linspace(0, 1, 12); w = lambda k: s * (.42 - .36 * k + .24 * k * k); p = [(x - w(k), y - k * s) for k in t] + [(x + w(k), y - k * s) for k in t[::-1]]; sheet.poly(p, (176, 174, 164), 1)
    sheet.poly([(x + w(k) * .35, y - k * s) for k in t] + [(x + w(k), y - k * s) for k in t[::-1]], (138, 140, 136)); sheet.oval(x, y - s, w(1), s * .06, (84, 88, 88), .8); sheet.line([(x - w(.5), y - s * .5), (x + w(.5), y - s * .5)], (196, 96, 52), 1.4)
def bus(sheet, x, y, s):
    sheet.poly([(x - s * .5, y - s * .08), (x - s * .5, y - s * .44), (x + s * .46, y - s * .44), (x + s * .52, y - s * .3), (x + s * .52, y - s * .08)], (204, 120, 48), 1)
    for a in (-.42, -.24, -.06, .12, .3): sheet.poly([(x + a * s, y - s * .24), (x + a * s, y - s * .38), (x + (a + .13) * s, y - s * .38), (x + (a + .13) * s, y - s * .24)], (58, 70, 76), .5)
    [sheet.oval(x + a * s, y - s * .07, s * .08, s * .08, (48, 44, 42), .8) for a in (-.3, .32)]
def farmhouse(sheet, x, y, s):
    sheet.poly([(x - s * .46, y), (x - s * .46, y - s * .3), (x + s * .46, y - s * .3), (x + s * .46, y)], (232, 218, 186), .9); [sheet.line([(x + a * s, y), (x + a * s, y - s * .3)], (96, 62, 42), 1.4) for a in (-.3, -.1, .1, .3)]
    sheet.poly([(x - s * .68, y - s * .26), (x - s * .4, y - s * .46), (x - s * .24, y - s * .78), (x + s * .24, y - s * .78), (x + s * .4, y - s * .46), (x + s * .68, y - s * .26)], (82, 86, 92), 1); sheet.line([(x - s * .27, y - s * .79), (x + s * .27, y - s * .79)], (58, 60, 66), s * .07); [sheet.line([(x + a * s, y - s * .74), (x + a * 2.1 * s, y - s * .3)], (112, 116, 122), .7) for a in (-.2, -.1, 0, .1, .2)]
def lodge(sheet, x, y, s, c=(150, 98, 60), roof=(92, 62, 48), stilts=False):
    y0 = y - (s * .3 if stilts else 0)
    if stilts: [sheet.line([(x + a * s, y), (x + a * s, y0)], wide=1.4) for a in (-.42, -.1, .2, .5)]
    sheet.poly([(x - s * .5, y0), (x - s * .5, y0 - s * .38), (x + s * .5, y0 - s * .38), (x + s * .5, y0)], c, .9); sheet.poly([(x - s * .66, y0 - s * .34), (x - s * .34, y0 - s * .8), (x + s * .34, y0 - s * .8), (x + s * .66, y0 - s * .34)], roof, .9); sheet.poly([(x - s * .1, y0), (x - s * .1, y0 - s * .26), (x + s * .1, y0 - s * .26), (x + s * .1, y0)], (70, 44, 32)); sheet.poly([(x + s * .22, y0 - s * .14), (x + s * .22, y0 - s * .28), (x + s * .38, y0 - s * .28), (x + s * .38, y0 - s * .14)], (255, 214, 120), .5)
def boat(sheet, x, y, s):
    sheet.poly([(x - s * .5, y - s * .16), (x + s * .55, y - s * .2), (x + s * .36, y), (x - s * .34, y)], (150, 88, 50), .9); sheet.line([(x, y - s * .16), (x, y - s * 1.05)], wide=1.3); sheet.poly([(x + s * .04, y - s * 1.02), (x + s * .46, y - s * .28), (x + s * .04, y - s * .24)], (250, 240, 214), .8); sheet.poly([(x - s * .04, y - s * .9), (x - s * .34, y - s * .26), (x - s * .04, y - s * .24)], (240, 226, 196), .8)
def waves(sheet, x, y, s): [sheet.d.arc([(x + k * s * .5 - s * .25) * K, (y - s * .12) * K, (x + k * s * .5 + s * .25) * K, (y + s * .16) * K], 200, 340, fill=(232, 246, 240), width=K) for k in (-1, 0, 1)]
def compass(sheet, x, y, s):
    sheet.oval(x, y, s * .72, s * .72, None, 1.1); sheet.oval(x, y, s * .66, s * .66, None, .6)
    for k in range(8):
        # North is up, as on the map of the game
        a = k * math.pi / 4 - math.pi / 2; r = s * (1 if k % 2 == 0 else .55); tip = (x + math.cos(a) * r, y + math.sin(a) * r)
        for side, c in ((.4, (150, 92, 58)), (-.4, (250, 238, 210))): sheet.poly([(x, y), (x + math.cos(a + side) * s * .2, y + math.sin(a + side) * s * .2), tip], c if k else ((214, 84, 30) if side > 0 else (255, 178, 110)), .6)

def marked(name, im, flip):
    """ Stripes, patches and spots, which the game paints in its shader """
    if name not in ('zebra', 'giraffe', 'jaguar', 'cheetah'): return im
    a = np.array(im).astype(float); h, w = a.shape[:2]; y, x = np.mgrid[:h, :w]; x = (w - x if flip else x) / h; y = y / h; q = np.random.default_rng(2)
    if name == 'zebra': dark = np.sin(x * 62 + np.sin(y * 9) * 1.6 + y * 14) > .05; ink = np.array([44, 36, 34.])
    else:
        dots = q.random((420 if name == 'giraffe' else 900, 2)) * [w / h, 1]; near = np.full((h, w), 9.); second = near.copy()
        for u, v in dots: d = np.hypot(x - u, y - v); second = np.where(d < near, near, np.minimum(second, d)); near = np.minimum(near, d)
        dark = second - near > .012 if name == 'giraffe' else near < .0085; ink = np.array([166, 96, 44.]) if name == 'giraffe' else np.array([62, 40, 26.])
    lum = a[..., :3].mean(2, keepdims=True) / 200; k = dark & (a[..., 3] > 0) & (a[..., :3].mean(2) > 84); a[k, :3] = (ink * np.clip(lum, .7, 1.2))[k]; return Image.fromarray(np.clip(a, 0, 255).astype('u1'))

def animal(sheet, name, x, y, size, flip=False, angle=.16):
    """ The model of the game from the side: flat colours, one shade, an ink line around """
    a = sheet.data['animals'].get(name)
    if not a: return print('  no', name)
    p, c = np.array(a['p'], float).reshape(-1, 3), np.array(a['c'], float).reshape(-1, 3); f = np.array(a['i']).reshape(-1, 3) if a['i'] else np.arange(len(p)).reshape(-1, 3)
    p = p @ np.array([[math.cos(angle * 2), 0, math.sin(angle * 2)], [0, 1, 0], [-math.sin(angle * 2), 0, math.cos(angle * 2)]]); q = np.stack([p[:, 0] * (-1 if flip else 1), -p[:, 1] - p[:, 2] * angle * .4], 1); lo, hi = q.min(0), q.max(0); big = 8; m = size * K * big / (hi - lo).max() / 2; w, t = (int(v) + 24 for v in (hi - lo) * m); im = Image.new('RGBA', (w, t)); d = ImageDraw.Draw(im); q = (q - lo) * m + 12
    tri = p[f]; n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); n /= np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]; light = np.where(n[:, 1] * .8 + n[:, 2] * .3 > -.12, 1.08, .74); col = np.clip(c[f].mean(1), 0, 1) ** (1 / 2.2) * 255 * light[:, None]
    for k in np.argsort(tri[:, :, 2].mean(1)): d.polygon([tuple(q[v]) for v in f[k]], fill=tuple(int(v) for v in np.clip(col[k], 0, 255)) + (255,))
    im = marked(name, im, flip)
    im = im.resize((max(1, w * 2 // big), max(1, t * 2 // big)), Image.LANCZOS); edge = Image.new('L', (im.width + 8, im.height + 8)); edge.paste(im.getchannel('A'), (4, 4)); fat = edge.filter(ImageFilter.MaxFilter(5)); at = (int(x * K - im.width / 2), int(y * K - im.height)); sheet.image.paste(INK, (at[0] - 4, at[1] - 4), fat); sheet.image.paste(im, at, im); sheet.d = ImageDraw.Draw(sheet.image)

def draw(name, data, whole):
    sheet = Sheet(name, data); n = sheet.N; big, size = whole; x = np.linspace(-1, 1, n) * sheet.half + sheet.cx; z = np.linspace(-1, 1, n) * sheet.half + sheet.cz; X, Z = np.meshgrid(x, z)
    px = np.clip(((.5 + (X - EAST) / size) * big.shape[1]).astype(int), 0, big.shape[1] - 1); py = np.clip(((.5 + Z / size) * big.shape[0]).astype(int), 0, big.shape[0] - 1); c = big[py, px].astype(int); r, g, b = c[..., 0], c[..., 1], c[..., 2]
    water = (g > r + 45) & (b > r + 45) | (r < 40) & (g < 60) & (b > g + 8)
    water = np.array(Image.fromarray((water * 255).astype('u1')).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(2.2))) > 120
    c, other, own, X, Z, water = colours(sheet, water); relief(sheet, c); edges(sheet, water, (62, 92, 92), 1.1)
    edges(sheet, other & ~water, (150, 116, 84), .9)
    route = sheet.route; free = []; rand = sheet.rand
    def clear(q, y0, room, among=True): return np.hypot(route[:, 0] - q, route[:, 1] - y0).min() > room and (not among or all(math.hypot(q - a, y0 - b) > (room + r) * .62 for a, b, r in free)) and 22 < q < W - 22 and 30 < y0 < W - 14
    things = []; own_land = ~other & ~water & (own < {'peak': 46, 'amazon': 60, 'safari': 60, 'redrock': 80, 'japan': 120, 'deadzone': 150}[name]); js, is_ = np.nonzero(own_land)
    def spread(count, room, make, where=None, tries=9000):
        done = 0
        for _ in range(tries):
            k = rand.integers(len(js)); j, i = js[k], is_[k]; h = sheet.h[j, i]
            if where is not None and not where(h, X[j, i], Z[j, i]): continue
            q, y0 = sheet.at(X[j, i], Z[j, i], h)
            if clear(q, y0 - room * .3, room): free.append((q, y0 - room * .3, room)); things.append((y0, make, q, h)); done += 1
            if done == count: break
    stage = lambda k: route[min(len(route) - 1, int(data['stages'][k]['to'] / 3))]
    if name == 'peak':
        spread(230, 12, lambda q, y, h: pine(sheet, q, y, 30 if h < 36 else 24, h > 34)); spread(50, 10, lambda q, y, h: rock(sheet, q, y, 13, (168, 160, 158) if h > 36 else (160, 136, 118)))
        top = route[-1]; things.append((top[1] + 26, lambda q, y, h: lodge(sheet, q, y, 54), top[0] + 58, 0))
    if name == 'amazon':
        spread(4, 20, lambda q, y, h: lodge(sheet, q, y, 34, (176, 128, 78), (150, 120, 60), True)); spread(170, 14, lambda q, y, h: leafy(sheet, q, y, 33)); spread(70, 12, lambda q, y, h: palm(sheet, q, y, 30))
    if name == 'safari': spread(64, 15, lambda q, y, h: acacia(sheet, q, y, 31)); spread(60, 10, lambda q, y, h: rock(sheet, q, y, 13, (190, 142, 96)))
    if name == 'redrock': spread(5, 21, lambda q, y, h: arch(sheet, q, y, 30)); spread(30, 17, lambda q, y, h: butte(sheet, q, y, 28)); spread(60, 9, lambda q, y, h: rock(sheet, q, y, 13, (204, 112, 74)))
    if name == 'japan':
        first, last = route[60], route[-1]; [things.append((first[1] + b, lambda q, y, h: farmhouse(sheet, q, y, 44), first[0] + a, 0)) for a, b in ((-34, 44), (26, 50))]; things.append((last[1] + 34, lambda q, y, h: farmhouse(sheet, q, y, 40), last[0] + 46, 0))
        metre = lambda x, z: 3 * int(np.hypot(sheet.points[:, 0] - x, sheet.points[:, 1] - z).argmin()); part = lambda a, b: lambda h, x, z: a <= metre(x, z) <= b
        spread(70, 13, lambda q, y, h: bamboo(sheet, q, y, 27), part(1500, 3700)); spread(120, 12, lambda q, y, h: cedar(sheet, q, y, 32), part(6900, 10200)); spread(34, 13, lambda q, y, h: maple(sheet, q, y, 27)); spread(60, 13, lambda q, y, h: leafy(sheet, q, y, 27), part(0, 7000)); spread(40, 12, lambda q, y, h: pine(sheet, q, y, 27), part(9900, 12000)); spread(30, 9, lambda q, y, h: rock(sheet, q, y, 12, (150, 150, 144)))
    if name == 'deadzone':
        metre = lambda x, z: 3 * int(np.hypot(sheet.points[:, 0] - x, sheet.points[:, 1] - z).argmin()); part = lambda *all_: lambda h, x, z: any(a <= metre(x, z) <= b for a, b in all_)
        for m, a, b in ((8900, -34, 8), (9350, 36, 10), (9700, -30, 26), (10100, 34, 24)): q = route[m // 3]; things.append((q[1] + b, lambda q, y, h: flats(sheet, q, y, 38), q[0] + a, 0)); free.append((q[0] + a, q[1] + b - 16, 26))
        for m, a, b in ((11500, 46, 30), (11900, 62, -12), (12300, 50, 40)): q = route[m // 3]; things.append((q[1] + b, lambda q, y, h: tower(sheet, q, y, 64), q[0] + a, 0)); free.append((q[0] + a, q[1] + b - 26, 34))
        for m, b in ((150, 36), (16990, 40)): q = route[min(len(route) - 1, m // 3)]; things.append((q[1] + b, lambda q, y, h: bus(sheet, q, y, 46), q[0] + 8, 0)); free.append((q[0] + 8, q[1] + b - 10, 30))
        spread(150, 11, lambda q, y, h: pine(sheet, q, y, 25)); spread(90, 11, lambda q, y, h: birch(sheet, q, y, 27)); spread(36, 9, lambda q, y, h: rock(sheet, q, y, 12, (140, 138, 130)))
    for y, make, q, h in sorted(things, key=lambda t: t[0]): make(q, y, h)
    # In the middle, where the other lands are: who lives here. In the sea a boat
    mx, my = sheet.at(sheet.cx - (25 if name == 'amazon' else 0), sheet.cz, sheet.base); my -= {'safari': 24, 'redrock': 6}.get(name, 0)
    if name == 'amazon': compass(sheet, mx, my + 8, 62); [animal(sheet, *a) for a in (('jaguar', mx - 100, my - 62, 128), ('macaw', mx + 108, my - 78, 96, True), ('capybara', mx + 118, my + 118, 92, True), ('monkey', mx - 122, my + 118, 78), ('toucan', mx + 6, my - 108, 62))]
    if name == 'safari': compass(sheet, mx, my + 6, 72); [animal(sheet, *a) for a in (('elephant', mx - 142, my - 22, 170), ('giraffe', mx + 150, my + 8, 168, True), ('zebra', mx + 20, my - 104, 104), ('rhino', mx - 128, my + 132, 128), ('lion', mx + 12, my + 186, 122, True), ('buffalo', mx + 152, my + 128, 118, True), ('ostrich', mx - 70, my - 112, 84))]
    if name == 'redrock': compass(sheet, mx, my + 6, 72); [animal(sheet, *a) for a in (('ram', mx - 138, my - 26, 122), ('coyote', mx + 140, my + 124, 124, True), ('lizard', mx + 128, my - 84, 104, True))]; [butte(sheet, mx + a, my + b, s) for a, b, s in ((-128, 128, 74), (-52, -92, 52))]; arch(sheet, mx + 8, my + 168, 62)
    if name == 'japan': compass(sheet, mx, my + 6, 76); [animal(sheet, *a) for a in (('macaque', mx - 150, my + 34, 132), ('sika', mx + 154, my + 30, 176, True), ('heron', mx - 66, my + 214, 150), ('wagtail', mx + 92, my + 176, 92, True), ('kite', mx + 10, my - 128, 120))]
    if name == 'deadzone': compass(sheet, mx, my + 6, 80); [animal(sheet, *a) for a in (('fox', mx - 160, my + 30, 130), ('sika', mx + 166, my + 26, 184, True), ('wolf', mx - 60, my + 236, 156), ('owl', mx + 110, my + 196, 92, True), ('boar', mx + 10, my - 140, 132))]
    for q, y0, s in {'deadzone': ((60, 950, 40), (950, 950, 40)), 'japan': ((70, 938, 52), (940, 940, 44), (930, 90, 36)), 'redrock': ((78, 930, 62), (930, 940, 44))}.get(name, ()): boat(sheet, q, y0, s)
    if name == 'peak': compass(sheet, 84, 84, 50)
    for _ in range(26):
        q, y0 = rand.random(2) * W; k = sheet.image.getpixel((int(q * K), int(y0 * K)))
        if abs(k[0] - sheet.land['sea'][0]) < 14 and abs(k[2] - sheet.land['sea'][2]) < 14: waves(sheet, q, y0, 22)
    # Paper: a little grain, darker at the edges
    im = np.array(sheet.image.resize((W, W), Image.LANCZOS)).astype(float); q = np.random.default_rng(3); im *= (.965 + np.array(Image.fromarray(q.random((250, 250)).astype('f4')).resize((W, W), Image.BICUBIC)) * .06 + q.random((W, W)) * .02)[..., None]
    e = np.minimum.reduce([*np.meshgrid(*(np.minimum(np.arange(W), W - 1 - np.arange(W)),) * 2)]); im *= (.84 + .16 * smooth(0, 70, e))[..., None]; im = im * np.array([1.0, .985, .95])
    out = f'{ROOT}/world/ui/map/atlas-{name}.webp'; Image.fromarray(np.clip(im, 0, 255).astype('u1')).save(out, quality=78, method=6); Image.fromarray(np.clip(im, 0, 255).astype('u1')).resize((220, 220), Image.LANCZOS).save(out.replace('atlas-', 'atlas-small-'), quality=76, method=6); print(name, os.path.getsize(out) // 1024, 'KB'); return sheet

def simple(p, away):
    """ Fewer points, nowhere further than this from the real line """
    if len(p) < 3: return p.tolist()
    a, b = p[0], p[-1]; d = b - a; n = np.hypot(*d) or 1; off = np.abs(d[0] * (p[:, 1] - a[1]) - d[1] * (p[:, 0] - a[0])) / n if np.hypot(*d) > .01 else np.hypot(*(p - a).T); k = int(off.argmax())
    return [a.tolist(), b.tolist()] if off[k] < away else simple(p[:k + 1], away)[:-1] + simple(p[k:], away)

if __name__ == '__main__':
    folder = sys.argv[1]; names = sys.argv[2:] or list(LANDS); file = f'{HERE}/../sources/data/atlas.json'; Image.MAX_IMAGE_PIXELS = None; big = np.array(Image.open(f'{ROOT}/world/ui/map/whole-day.webp').convert('RGB')); done = {}
    # With the ring around it, laid as in style/map.styl
    if 'japan' in names:
        ring_ = Image.new('RGB', (2700, 2700), (20, 30, 47)); ring_.paste(Image.fromarray(big).resize((1830, 1830)), (435, 435)); own = Image.open(f'{ROOT}/world/ui/map/japan-day.webp').convert('RGBA').resize((2660, 2660)); ring_.paste(own, (20, 20), own); ring_ = np.array(ring_)
    if 'deadzone' in names: far_ = Image.new('RGB', (3640, 3640), (20, 30, 47)); own = Image.open(f'{ROOT}/world/ui/map/deadzone-day.webp').convert('RGBA').resize((3600, 3600)); far_.paste(own, (20, 20), own); far_ = np.array(far_)
    for name in names:
        data = json.load(open(f'{folder}/world-{name}.json')); sheet = draw(name, data, (far_, 3640) if name == 'deadzone' else (ring_, 2700) if name == 'japan' else (big, data['size'])); land = sheet.land
        stages = [simple(sheet.route[int(s['from'] / 3):int(s['to'] / 3) + 2], .7) for s in data['stages']]; checks = [sheet.route[min(len(sheet.route) - 1, int(m / 3 + .5))] for m in data['checks']]
        flat = lambda list_: [round(v, 1) for p in list_ for v in p]
        done[name] = {'at': [round(v, 4) for v in (sheet.cx, sheet.cz, sheet.s, sheet.base, land['tilt'], land['lift'], land['drop'])], 'stages': [flat(s) for s in stages], 'checks': flat(checks)}
    # Several can be drawn at once
    with open(file, 'a+') as f: fcntl.flock(f, fcntl.LOCK_EX); f.seek(0); out = json.loads(f.read() or '{}') | done; f.truncate(0); f.write(json.dumps({k: out[k] for k in LANDS if k in out}, separators=(',', ':')))
    print(os.path.getsize(file) // 1024, 'KB of trails')
