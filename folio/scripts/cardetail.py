"""
What is modelled here for the four cars, on top of the bodies that models.py reads: tyres, rims and hubs, brakes, glass with the cabin
behind it, lamps, seams and small parts, and dried mud. Everything is a "soup": corners of triangles with their normal, ink and look.
Metres, x to the front, y to the left, z up. A wheel has its hub in the origin and its outer side to - y. "lod" is 2 for the garage, 1 for
the ride and 0 for the others.
"""
import bpy, math
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

R = .46                     # As in the physics and in Cars.js
TAU = math.tau
#          colour paint gloss metal light
STUFF = {
    'paint': ('#ffffff', 1, .92, 0, 0), 'rubber': ('#232323', 0, .14, 0, 0), 'worn': ('#343331', 0, .1, 0, 0), 'letter': ('#3d3c3a', 0, .18, 0, 0), 'groove': ('#473a2d', 0, .05, 0, 0), 'seal': ('#101113', 0, .3, 0, 0), 'gap': ('#0a0a0b', 0, .1, 0, 0),
    'black': ('#1b1d20', 0, .62, .2, 0), 'satin': ('#26282b', 0, .5, .3, 0), 'steel': ('#8b8f93', 0, .72, .85, 0), 'bright': ('#d5d8da', 0, .86, 1, 0), 'bronze': ('#957553', 0, .7, .9, 0), 'silver': ('#a9adb0', 0, .72, .8, 0), 'cast': ('#4b4a48', 0, .35, .35, 0),
    'disc': ('#8f9296', 0, .74, .9, 0), 'rust': ('#5f3f2b', 0, .12, .1, 0), 'red': ('#b8171f', 0, .8, .1, 0), 'amber': ('#ff9a12', 0, .85, .1, .2), 'lens': ('#e6edf2', 0, .93, .3, .3), 'chrome': ('#e6e8ea', 0, .93, 1, 0), 'mud': ('#6f5a43', 0, .05, 0, 0),
    'spot': ('#e9eef2', 0, .93, .3, .1), 'wheel': ('#8a6a3e', 0, .6, .8, 0), 'dusk': ('#6b5236', 0, .6, .75, 0), 'wood': ('#8a5a33', 0, .34, 0, 0), 'canvas': ('#77705c', 0, .12, 0, 0), 'webbing': ('#1c1d1e', 0, .16, 0, 0), 'spring': ('#c9cbc8', 0, .72, .6, 0), 'damper': ('#d99a2e', 0, .75, .2, 0)
}

def look(name):
    c, paint, gloss, metal, light = STUFF[name]; return [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)] + [paint, gloss, metal, light]

class Soup:
    """ p and n: (count, 3, 3), c: (count, 3, 7), red green blue paint gloss metal light """
    def __init__(self): self.p, self.n, self.c = [], [], []
    def add(self, p, stuff, n=None):
        p = np.asarray(p, float).reshape(-1, 3, 3); flat = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); size = np.linalg.norm(flat, axis=1); good = size > 1e-10
        flat = flat / np.maximum(size, 1e-12)[:, None]; n = np.repeat(flat[:, None], 3, 1) if n is None else np.asarray(n, float).reshape(-1, 3, 3)
        c = np.tile(np.array(look(stuff)), (len(p), 3, 1)) if isinstance(stuff, str) else np.asarray(stuff, float).reshape(-1, 3, 7)
        # The front of a triangle is where its normals look
        turned = (flat * n.sum(1)).sum(1) < 0; q, m, k = p.copy(), n.copy(), c.copy()
        for a in (q, m, k): a[turned] = a[turned][:, ::-1]
        self.p.append(q[good]); self.n.append((m / np.maximum(1e-9, np.linalg.norm(m, axis=2))[:, :, None])[good]); self.c.append(k[good]); return self
    def quads(self, a, b, c, d, stuff, n=None):
        """ Many at once. "n" are the normals of the four corners """
        tris = lambda a, b, c, d: np.stack([np.stack([a, b, c], 1), np.stack([a, c, d], 1)], 1).reshape(-1, 3, a.shape[-1])
        return self.add(tris(a, b, c, d), stuff if isinstance(stuff, str) else tris(*stuff), None if n is None else tris(*n))
    def put(self, other, m):
        """ Another soup, moved by a matrix """
        p, n, c = other.get(); w = np.array(m); t = np.array(m.to_3x3().inverted_safe().transposed()); return self.add(p @ w[:3, :3].T + w[:3, 3], c, n @ t.T)
    def get(self): return tuple(np.concatenate(x) if x else np.zeros((0, 3, w)) for x, w in ((self.p, 3), (self.n, 3), (self.c, 7)))
    def __len__(self): return sum(len(p) for p in self.p)

# ---- Simple shapes
def box(s, stuff, c, size, m=None, bevel=0):
    """ Its middle and its size. A bevel is flat and goes all around """
    h = np.array(size) / 2; m = np.array(m.to_3x3()) if m else np.eye(3); e = min(bevel, *(h * .9)); done = lambda q: np.array(q) @ m.T + np.array(c)
    for k in range(3):
        i, j = (k + 1) % 3, (k + 2) % 3
        for w in (1, -1):
            q = np.zeros((4, 3)); q[:, k] = w * h[k]; q[:, i] = np.array([-1, 1, 1, -1]) * w * (h[i] - e); q[:, j] = np.array([-1, -1, 1, 1]) * (h[j] - e); q = done(q); s.add([q[0], q[1], q[2], q[0], q[2], q[3]], stuff, np.tile(m[:, k] * w, (6, 1)))
        if e:                                           # The four edges along k
            for a in (1, -1):
                for b in (1, -1):
                    q = np.zeros((4, 3)); q[:, k] = np.array([-1, 1, 1, -1]) * (h[k] - e); q[:, i] = a * np.array([h[i], h[i], h[i] - e, h[i] - e]); q[:, j] = b * np.array([h[j] - e, h[j] - e, h[j], h[j]]); n = np.zeros(3); n[i], n[j] = a, b; q = done(q); s.add([q[0], q[1], q[2], q[0], q[2], q[3]], stuff, np.tile(m @ n, (6, 1)))
    if e:
        for a in np.ndindex(2, 2, 2):
            v = np.array(a) * 2 - 1; q = np.array([v * (h - e * (np.arange(3) != k)) for k in range(3)]); s.add(done(q), stuff, np.tile(m @ v, (3, 1)))
    return s

def frame(a, b):
    """ Turns the x axis to the way from a to b, and stands in a """
    a, b = Vector(a), Vector(b); return Matrix.Translation(a) @ (b - a).to_track_quat('X', 'Z').to_matrix().to_4x4()

def lathe(s, stuff, profile, count, m=None, smooth=.7, turn=0, ends=False):
    """ "profile": (along, radius), the outside is left of its way with the radius to the top. It turns around x, or what m makes of it. "stuff" may be one for each band """
    q = np.array(profile, float); d = np.diff(q, axis=0); d /= np.maximum(1e-9, np.linalg.norm(d, axis=1))[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1); a = np.arange(count + 1) / count * TAU + turn; cs = np.stack([np.cos(a), np.sin(a)], 1); w = Soup()
    ring = lambda v: np.concatenate([np.full((count + 1, 1), v[0]), cs * v[1]], 1)
    for i in range(len(d)):
        n0 = n[i] + n[i - 1] if i and n[i] @ n[i - 1] > math.cos(smooth) else n[i]; n1 = n[i] + n[i + 1] if i + 1 < len(d) and n[i] @ n[i + 1] > math.cos(smooth) else n[i]
        a0, a1, m0, m1 = ring(q[i]), ring(q[i + 1]), ring(n0), ring(n1); w.quads(a0[:-1], a1[:-1], a1[1:], a0[1:], stuff if isinstance(stuff, str) else stuff[i], (m0[:-1], m1[:-1], m1[1:], m0[1:]))
    if ends:
        for i, way in ((0, -1), (-1, 1)): e = ring(q[i]); mid = np.tile([[q[i][0], 0, 0]], (count, 1)); w.add(np.stack([mid, e[:-1], e[1:]], 1), stuff if isinstance(stuff, str) else stuff[i], np.tile([way, 0, 0], (count * 3, 1)))
    return s.put(w, m or Matrix.Identity(4))

def rod(s, stuff, a, b, r, count=10, r2=None, ends=True):
    return lathe(s, stuff, [(0, r), ((Vector(b) - Vector(a)).length, r if r2 is None else r2)], count, frame(a, b), ends=ends)

def tube(s, stuff, points, r, count=6, ends=True):
    """ Along a line, without a twist """
    p = np.array(points, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; u = np.cross(d[0], [0, 0, 1] if abs(d[0][2]) < .9 else [1, 0, 0]); a = np.arange(count + 1) / count * TAU; rings, ways = [], []
    for q, t in zip(p, d): u = u - t * (u @ t); u /= np.linalg.norm(u); v = np.cross(t, u); way = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v; rings.append(q + way * r); ways.append(way)
    for i in range(len(p) - 1): s.quads(rings[i][:-1], rings[i + 1][:-1], rings[i + 1][1:], rings[i][1:], stuff, (ways[i][:-1], ways[i + 1][:-1], ways[i + 1][1:], ways[i][1:]))
    if ends:
        for i, w in ((0, -1), (-1, 1)): s.add(np.stack([np.tile(p[i], (count, 1)), rings[i][:-1], rings[i][1:]], 1), stuff, np.tile(d[i] * w, (count * 3, 1)))
    return s

# ---- Tyres
def curve(points, count):
    """ A soft line through the points, evenly spaced """
    p = np.array(points, float); q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]); t = np.linspace(0, 1, 24)[:, None]; out = []
    for i in range(1, len(q) - 2): a, b, c, d = q[i - 1:i + 3]; out.append((.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))[:-1])
    out = np.concatenate(out + [p[-1:]]); far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]); at = np.linspace(0, far[-1], count); return np.stack([np.interp(at, far, out[:, k]) for k in (0, 1)], 1), at

class Tyre:
    """ The carcass is a line from the inner bead over the tread to the outer one. "q" is the way on it from the middle of the tread in metres, "s" the way around at the radius R """
    def __init__(self, s, lod, half, tread, deep, count):
        self.s, self.lod, self.half, self.tread, self.deep, self.count = s, lod, half, tread, deep, count; f = R - deep
        side = [(tread * .55, f - .001), (tread * .93, f - .007), (tread + (half - tread) * .55, f - .034), (half - .009, .392), (half - .005, .352), (half - .012, .312), (half - .028, .274), (half - .04, .25), (half - .043, .236)]
        self.line, at = curve([(-x, r) for x, r in side[::-1]] + [(0, f)] + side, 1200); self.q = at - at[-1] / 2; d = np.gradient(self.line, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; self.way = np.stack([-d[:, 1], d[:, 0]], 1)
    def of(self, r): h = self.line[600:]; return float(np.interp(-r, -h[:, 1], self.q[600:]))      # q of a radius on the outer side
    def at(self, q, s, h):
        """ Points: along, around, and out of the carcass """
        q, s, h = np.broadcast_arrays(np.asarray(q, float), np.asarray(s, float), np.asarray(h, float)); p, n = (np.stack([np.interp(q, self.q, v[:, k]) for k in (0, 1)], -1) for v in (self.line, self.way)); p = p + n * h[..., None]; a = s / R
        return np.stack([p[..., 0], p[..., 1] * np.cos(a), p[..., 1] * np.sin(a)], -1), np.stack([n[..., 0], n[..., 1] * np.cos(a), n[..., 1] * np.sin(a)], -1)
    def carcass(self, rows, ribs=()):
        """ "rows": radii on the sides, "ribs": radius, height and half width of rings that stand proud """
        inner, outer = rows; t = self.tread; top = [-t, -t * .5, 0, t * .5, t] if self.lod > 1 else [-t, 0, t]
        q = [(-self.of(r), 0) for r in inner] + [(x, 0) for x in top] + [(self.of(r), 0) for r in outer]
        for r, h, w in ribs: q += [(self.of(r + w + abs(h) * .6), 0), (self.of(r + w), h), (self.of(r - w), h), (self.of(r - w - abs(h) * .6), 0)]
        q = np.array(sorted(q)); s = np.arange(self.count + 1) / self.count * TAU * R; p, n = self.at(q[:, :1], s[None], q[:, 1:])
        d = np.diff(q[:, 1]) / np.maximum(1e-6, np.diff(q[:, 0])); names = ['groove' if abs(q[i, 0] + q[i + 1, 0]) / 2 < t * 1.04 else 'rubber' for i in range(len(q) - 1)]
        for i, stuff in enumerate(names):
            a, b, c, e = p[i, :-1], p[i + 1, :-1], p[i + 1, 1:], p[i, 1:]; ways = (n[i, :-1], n[i + 1, :-1], n[i + 1, 1:], n[i, 1:])
            if abs(d[i]) > .05: g = np.cross(b - a, e - a); g *= np.sign((g * ways[0]).sum(1))[:, None]; ways = (g,) * 4      # The slope of a rib has its own normal
            self.s.quads(a, b, c, e, stuff, ways)
    def lug(self, q, a, b, h, top='worn', side='rubber', draft=.0025, chamfer=.0016, count=1, turn=0):
        """ A block along the stations q, between a and b around the tyre. "count" of them around """
        q, a, b, h = (np.broadcast_to(np.asarray(v, float), np.shape(q)).copy() for v in (q, a, b, h)); fine = chamfer and self.lod > 1
        if fine:
            c = chamfer; mix = lambda v, i, j, t: v[i] + (v[j] - v[i]) * t; t0, t1 = c / (q[1] - q[0]), c / (q[-1] - q[-2])
            q, a, b, h = (np.concatenate([[v[0]], [mix(v, 0, 1, t0)], v[1:-1], [mix(v, -1, -2, t1)], [v[-1]]]) for v in (q, a, b, h)); h[[0, -1]] -= c
            places = [(a - draft, h * 0 - .003), (a, h - c), (a + c, h), (b - c, h), (b, h - c), (b + draft, h * 0 - .003)]
        else: places = [(a - draft, h * 0 - .003), (a, h), (b, h), (b + draft, h * 0 - .003)]
        turns = turn + np.arange(count) * TAU * R / count; P, N = zip(*(self.at(q[None], s[None] + turns[:, None], np.broadcast_to(z, (count, len(q)))) for s, z in places)); last = len(places) - 1; crest = last // 2
        for i in range(last):
            for k in range(len(q) - 1):
                n = (N[i][:, k], N[i + 1][:, k], N[i + 1][:, k + 1], N[i][:, k + 1]) if i == crest else None; f = (P[i][:, k], P[i + 1][:, k], P[i + 1][:, k + 1], P[i][:, k + 1])
                if n is None: g = np.cross(f[1] - f[0], f[3] - f[0]) + np.cross(f[2] - f[1], f[3] - f[2]); mid = (sum(P)[:, k] + sum(P)[:, k + 1]) / 2 / len(P); g *= np.sign((g * (sum(f) / 4 - mid)).sum(1))[:, None]; n = (g,) * 4
                self.s.quads(*f, top if i == crest else side, n)
        whole = sum(x.mean(1) for x in P) / len(P)
        for k in (0, -1):                                   # Both ends
            g = np.cross(P[0][:, k] - P[-1][:, k], P[crest][:, k] - P[-1][:, k]); g *= np.sign((g * (sum(x[:, k] for x in P) / len(P) - whole)).sum(1))[:, None]
            for i in range(1, last): self.s.add(np.stack([P[0][:, k], P[i][:, k], P[i + 1][:, k]], 1), side, np.repeat(g[:, None], 3, 1))
    def block(self, q, a, b, h, sipes=0, count=1, turn=0, zig=.003, **more):
        """ A block of the tread. In the garage thin cuts go across it, with a zigzag """
        q, a, b = (np.asarray(v, float) for v in (q, a, b)); a, b = np.broadcast_to(a, q.shape), np.broadcast_to(b, q.shape)
        if self.lod < 2 or not sipes: return self.lug(q, a, b, h, count=count, turn=turn, **more)
        fine = np.linspace(q[0], q[-1], 5); a, b, h = (np.interp(fine, q, np.broadcast_to(v, q.shape)) for v in (a, b, h)); z = np.array([0, 1, -1, 1, 0]) * zig; g = .0011
        self.lug(fine[[0, 2, 4]], a[[0, 2, 4]] + .002, b[[0, 2, 4]] - .002, h[[0, 2, 4]] - .0055, top='groove', count=count, turn=turn, chamfer=0)
        for i in range(sipes + 1):
            t0, t1 = i / (sipes + 1), (i + 1) / (sipes + 1); self.lug(fine, a + (b - a) * t0 + (z + g if i else 0), a + (b - a) * t1 + (z - g if i < sipes else 0), h, count=count, turn=turn, chamfer=.0011, **more)
    def letters(self, r0, r1, spans, high=.0016, lean=.004, top='letter'):
        """ Raised blank blocks where the name of a maker would be. "spans": from and to, in degrees """
        q = [self.of(r1), self.of(r0)]
        # A long one bends with the tyre
        cut = [(a + (b - a) * i / k, a + (b - a) * (i + 1) / k) for a, b in spans for k in (math.ceil((b - a) / 7.5),) for i in range(k)]
        for a, b in cut: self.lug(q, [math.radians(a) * R - lean, math.radians(a) * R + lean], [math.radians(b) * R - lean, math.radians(b) * R + lean], high, top=top, side='rubber', draft=.0008, chamfer=0)

def words(middle, widths, gap=1.6):
    """ Spans of blocks of these widths, around a middle, in degrees """
    whole = sum(widths) + gap * (len(widths) - 1); a = middle - whole / 2; out = []
    for w in widths: out.append((a, a + w)); a += w + gap
    return out

def tyre(car, lod):
    """ Four of them, each for another ground """
    s = Soup(); n = TAU * R; many = (24, 40, 96)[lod]; full = ([.29, .37, .418], [.276, .35, .392, .418], [.25, .274, .31, .352, .392, .418])[lod]; back = ([.37], [.41, .33], [.418, .352, .274])[lod]; ends = lambda rows: sorted({.236, *rows})
    if car == 'ridge':          # Mud: few big hooks, wide voids that throw the clay out, teeth down the side
        t = Tyre(s, lod, .1712, .128, .019, many); c = 20; S = n / c; h = .019; t.carcass((ends(back), ends(full)), [(.262, .003, .003), (.305, .0022, .0018), (.367, .002, .0016)] if lod > 1 else [(.264, .003, .004)] if lod else ())
        for w, turn in ((1, 0), (-1, S / 2)):
            t.block([w * x for x in (-.014, .022, .062)], [-.034, -.024, .002], [.02, .032, .038], h, 1, c, turn, zig=.002)
            if lod: t.lug([w * x for x in (-.050, -.022)], [-.004, .0], [.017, .02], h * .93, count=c, turn=turn + S * .5)
            e = t.of(.4) if lod else t.of(.42); long = [w * x for x in ((.078, .112, .14, (e + .14) / 2, e) if lod > 1 else (.078, .112, .145, e) if lod and w > 0 else (.078, .125, e))]; k = len(long)
            t.lug(long, np.linspace(-.012, -.026, k), np.linspace(.034, .026, k), [h] * (k - 2) + [h * .62, .006], count=c, turn=turn + S * .30)
            if lod: t.lug([w * x for x in ((.084, .113, .142) if lod > 1 else (.084, .138))], [.0, -.004, -.004][:lod + 1], [.03, .031, .029][:lod + 1], [h, h, h * .6][-lod - 1:], count=c, turn=turn + S * .80)
            # The side biters, one between two others
            if lod > 1: t.lug([w * t.of(r) for r in (.414, .398, .378)], [-.012, -.013, -.008], [.012, .013, .008], [.0065, .007, .004], count=c, turn=turn + S * .82)
        if lod > 1: t.lug([-.004, .004], -.004, .004, .005, side='groove', top='rubber', count=c * 2, turn=S * .27, chamfer=0)
        if lod: t.letters(.322, .352, words(90, (7, 7, 4, 7, 7)) + words(-90, (7, 7, 4, 7, 7)))
        if lod > 1: t.letters(.312, .316, [(20, 48), (132, 160), (200, 228), (312, 340)], .0012, 0)
    elif car == 'runner':       # All roads: five rows that lock into each other, cut by fine sipes
        t = Tyre(s, lod, .1536, .122, .014, many); c = 28 if lod else 22; S = n / c; h = .014; t.carcass((ends(back), ends(full)), [(.262, .0028, .003), (.298, .002, .0012), (.304, .002, .0012), (.372, .0022, .003)] if lod > 1 else [(.372, .0022, .004)] if lod else ())
        t.block((-.02, 0, .02) if lod else (-.02, .02), [-.038, -.026, -.038] if lod else -.036, [.028, .04, .028] if lod else .034, h, 2, c)
        for w, turn in ((1, 0), (-1, S / 2)):
            t.block([w * x for x in ((.027, .045, .066) if lod else (.027, .066))], [-.034, -.024, -.036] if lod else -.03, [.03, .042, .032] if lod else .036, h, 3, c, turn + S * .5)
            e = t.of(.418); q = [w * x for x in ((.074, .1, .122, (.122 + e) / 2, e) if lod > 1 else (.074, .115, e))]; k = len(q)
            t.block(q[:3] if lod > 1 else q, np.array([-.03, -.034, -.034]), np.array([.034, .031, .029]), [h, h, h * .93] if lod > 1 else [h, h, .0045], 2, c, turn)
            if lod > 1: t.lug(q[2:], [-.034, -.031, -.027], [.029, .027, .022], [h * .9, h * .7, .004], count=c, turn=turn); t.lug([w * t.of(r) for r in (.409, .394)], [-.007, -.005], [.007, .005], .003, count=c, turn=turn + S / 2, chamfer=0)
        if lod: t.letters(.318, .35, words(90, (7, 7, 7, 4, 7, 7, 7), 1.4) + words(-90, (7, 4, 7, 7), 1.4), .0017, .0015)
        if lod > 1: t.letters(.31, .357, [(90 + a, 91 + a) for a in (-31, 30, 150, 209)], .0015, 0)
    elif car == 's70':          # A classic for loads: bars from the middle to the shoulder, a rib between them, steps in the side
        t = Tyre(s, lod, .1585, .098, .017, many); c = 26 if lod else 22; S = n / c; h = .017; t.carcass((ends(back), ends(full)), [(.262, .003, .003), (.292, .003, .004), (.315, .003, .004), (.38, .003, .004), (.4, .0036, .003)] if lod > 1 else [(.315, .003, .005), (.39, .0035, .006)] if lod else ())
        t.block((-.009, .009), 0, S / 2 + .001, h, 0, c * 2, chamfer=0)
        for w, turn in ((1, 0), (-1, S / 2)):
            e = t.of(.412) if lod else t.of(.42); q = [w * x for x in ((.015, .05, .085, .108, (.108 + e) / 2, e) if lod > 1 else (.015, .06, .1, e) if lod and w > 0 else (.015, .09, e))]; k = len(q)
            t.lug(q, np.linspace(-.038, -.026, k), np.linspace(.018, .03, k), [h] * (k - 2) + [h * .8, .005], count=c, turn=turn)
            if lod > 1 or lod and w > 0: t.lug([w * x for x in (.066, .1)], [-.006, -.007], [.009, .01], h * .55, count=c, turn=turn + S / 2, top='rubber')
        if lod: t.letters(.332, .36, words(0, (6, 6, 6, 6), 2) + words(180, (6, 6, 6, 6), 2) + words(90, (14,), 2) + words(-90, (14,), 2), .0017, 0)
    else:                       # Between mud and stone: Z blocks in the middle, shoulders long and short
        t = Tyre(s, lod, .1558, .118, .0165, many); c = (20, 20, 22)[lod]; S = n / c; h = .0165; t.carcass((ends(back), ends(full)), [(.262, .0028, .003), (.3, .0024, .005), (.376, .0022, .0014)] if lod > 1 else [(.3, .0024, .006)] if lod else ())
        for w, turn in ((1, 0), (-1, S / 2)):
            t.block([w * x for x in ((.004, .026, .032, .062) if lod else (.004, .062))], [-.05, -.044, -.024, -.018] if lod else [-.046, -.022], [.012, .018, .04, .046] if lod else [.012, .044], h, 1, c, turn)
            long, short = t.of(.402), t.of(.426)
            for e, a, b, on, low in ((long, -.024, .025, .13, .006), (short, -.024, .021, .62, .006)):
                q = [w * x for x in ((.07, .1, .125, (.125 + e) / 2, e) if lod > 1 else (.07, .118, e) if w > 0 or not lod else (.07, e))]; k = len(q); t.lug(q, np.linspace(a - .004, a + .002, k), np.linspace(b + .003, b - .003, k), ([h] * (k - 2) + [h * .75 if lod > 1 else h * .95, low])[-k:], count=c, turn=turn + S * on)
            if lod > 1: t.lug([w * t.of(r) for r in (.41, .392)], [-.014, -.004], [.014, .004], [.004, .003], count=c, turn=turn + S * .62, chamfer=0)
        if lod: t.letters(.324, .356, words(60, (7, 7, 4, 7, 7), 1.8) + words(240, (7, 7, 7, 7), 1.8), .0017, -.003)
        if lod > 1: t.letters(.33, .35, words(150, (3, 3, 10), 1.5) + words(330, (3, 3, 10), 1.5), .0013, 0)
    return s

# ---- Rims. Here x looks out of the wheel
def spokes(s, stuff, count, stations, turn=0, edge=.3):
    """ "stations": radius, half width, front and back. The front has slanted flanks """
    for i in range(count):
        a = turn + i * TAU / count; c, d = math.cos(a), math.sin(a); rings = []
        for r, w, x0, x1 in stations: rings.append(np.array([[x, r * c - y * d, r * d + y * c] for x, y in ((x1, -w), (x0 - w * edge, -w), (x0, -w * .62), (x0, w * .62), (x0 - w * edge, w), (x1, w))]))
        for p, q in zip(rings, rings[1:]):
            mid = (p.mean(0) + q.mean(0)) / 2
            for j in range(6): k = (j + 1) % 6; f = np.array([p[j], q[j], q[k], p[k]]); g = np.cross(f[1] - f[0], f[3] - f[0]) + np.cross(f[2] - f[1], f[3] - f[2]); g *= np.sign(g @ (f.mean(0) - mid)); s.add([f[0], f[1], f[2], f[0], f[2], f[3]], stuff, np.tile(g, (6, 1)))

def nuts(s, stuff, count, r, x, size, high, turn=0, sides=6, washer=None):
    for i in range(count):
        a = turn + i * TAU / count; m = Matrix.Translation((x, r * math.cos(a), r * math.sin(a)))
        lathe(s, stuff, [(0, size), (high * .8, size), (high, size * .72), (high, 0)] if sides > 4 else [(0, size), (high, size * .7), (high, 0)], sides, m, smooth=.1, turn=a)
        if washer: lathe(s, washer, [(-.001, size * 1.35), (high * .22, size * 1.2), (high * .22, 0)], sides * 2, m, smooth=.1)

def rim(car, lod):
    s = Soup(); many = (16, 36, 88)[lod]; small = (6, 12, 32)[lod]; fine = lod > 1; half = {'ridge': .1754, 'runner': .1561, 's70': .1605, 's79': .1583}[car]; lip = half - .036; inner = -half + .036
    metal = {'ridge': 'bronze', 'runner': 'black', 's70': 'wheel', 's79': 'dusk'}[car]; low = {'ridge': .204, 'runner': .2, 's70': .196, 's79': .206}[car]
    # The barrel, seen from outside through the spokes and from below the car. Under the tyre it is open
    well = [(lip - .014, .2395), (lip - .001, .2395), (lip + .003, .236), (lip + .002, .228), (lip - .006, .222), (lip - .02, .214), (lip - .045, low + .003), (-.02, low), (inner + .02, low + .012), (inner - .002, .228), (inner - .003, .236), (inner + .012, .2395)]
    if not fine: well = [well[i] for i in ((1, 3, 5, 6, 8, 10) if lod else (1, 4, 6, 10))]
    lathe(s, metal, well, many, smooth=.75)
    if car == 'ridge':          # Twelve thin spokes, a black ring that holds the bead with its bolts, a hub that locks
        x = lip; lathe(s, 'satin', [(x - .012, .24), (x + .006, .2385), (x + .010, .234), (x + .010, .215), (x + .006, .211), (x - .01, .2095)] if lod else [(x - .012, .24), (x + .01, .236), (x + .01, .212), (x - .01, .2095)], many, smooth=.5); lod and nuts(s, 'steel', 24, .2245, x + .0095, .0052, .0052, .13, 6 if fine else 4, None)
        spokes(s, 'bronze', 12, [(.06, .0155, .078, .03), (.105, .0125, .082, .035), (.16, .0125, .094, .045), (.212, .017, .112, .055)] if fine else [(.06, .0155, .078, .03), (.12, .0125, .084, .04), (.212, .016, .112, .055)] if lod else [(.06, .015, .078, .04), (.212, .015, .11, .055)])
        lathe(s, 'bronze', [(.02, .082), (.074, .082), (.084, .076), (.087, .062), (.087, 0)], small, smooth=.6); nuts(s, 'bright', 6, .0615, .086, .0088, .014, .3, 6 if lod else 4, 'steel' if fine else None)
        lathe(s, 'satin', [(.084, .041), (.108, .04), (.112, .0365), (.112, 0)], small, smooth=.4); lathe(s, 'bronze', [(.111, .029), (.121, .0275), (.123, .025), (.123, 0)], small, smooth=.4)
        if lod: box(s, 'satin', (.1235, 0, 0), (.007, .040, .009), Matrix.Rotation(.5, 4, 'X'), .001 if fine else 0)
        if fine: nuts(s, 'steel', 6, .0345, .1115, .0026, .002, .3)
    elif car == 'runner':       # Six straight arms, deep, a ring with many small bolts, a silver band around the cap
        x = lip; lathe(s, 'black', [(x - .012, .24), (x + .005, .2385), (x + .009, .234), (x + .008, .212), (x + .002, .207), (x - .02, .204)] if lod else [(x - .012, .24), (x + .009, .235), (x - .02, .204)], many, smooth=.5); lod and nuts(s, 'bright', 36 if fine else 24, .2235, x + .008, .0038, .004, .05, 6 if fine else 4)
        spokes(s, 'satin', 6, [(.05, .024, .052, .012), (.1, .018, .053, .015), (.15, .0165, .06, .02), (.206, .021, .086, .03)] if lod else [(.05, .02, .052, .02), (.206, .02, .084, .03)], .26, .4)
        if fine: spokes(s, 'cast', 6, [(.09, .0045, .0545, .05), (.15, .0045, .0615, .055), (.196, .0055, .083, .07)], .26)
        lathe(s, 'black', [(0, .076), (.048, .076), (.056, .07), (.058, .058), (.058, 0)], small, smooth=.6); nuts(s, 'bright', 6, .0575, .057, .0088, .015, .26 + TAU / 12, 6 if lod else 4, 'steel' if fine else None)
        lathe(s, 'bright', [(.056, .043), (.082, .042), (.086, .0385), (.086, .035)], small, smooth=.5); lathe(s, 'gap', [(.084, .036), (.094, .034), (.098, .028), (.099, 0)], small, smooth=.7)
        if fine: lathe(s, 'red', [(.0975, .021), (.0995, .0205), (.0995, .017), (.0975, .0165)], small, smooth=.2)
    elif car == 's70':          # Pressed steel with six slots, and the big chrome hub of an old work car
        cells = 60 if fine else 36 if lod else 18; bands = [(.074, .060), (.092, .056), (.108, .046), (.122, .037), (.144, .032), (.169, .039), (.184, .052), (.199, .072)] if fine else [(.074, .060), (.1, .053), (.122, .037), (.144, .032), (.169, .039), (.199, .072)] if lod else [(.074, .060), (.124, .036), (.199, .072)]
        r = np.array(bands); d = np.gradient(r, axis=0); n = np.stack([d[:, 0], -d[:, 1]], 1); a = np.arange(cells + 1) / cells * TAU; ring = lambda v, x=0: np.stack([np.full(cells + 1, v[1] + x), v[0] * np.cos(a), v[0] * np.sin(a)], 1); way = lambda v: np.stack([np.full(cells + 1, v[0]), v[1] * np.cos(a), v[1] * np.sin(a)], 1)
        for i in range(len(bands) - 1):
            open_ = (np.arange(cells) % (cells // 6) < cells // 6 * .42) if lod and bands[i][0] == .144 else np.zeros(cells, bool); p, q, u, v = ring(bands[i]), ring(bands[i + 1]), way(n[i]), way(n[i + 1]); f = [x[k] for x, k in ((p, slice(0, -1)), (q, slice(0, -1)), (q, slice(1, None)), (p, slice(1, None)))]; g = [x[k] for x, k in ((u, slice(0, -1)), (v, slice(0, -1)), (v, slice(1, None)), (u, slice(1, None)))]
            s.quads(*(x[~open_] for x in f), 'wheel', [x[~open_] for x in g])
            if open_.any():     # The edge of each slot, as thick as the steel
                b = [x - np.array([.012, 0, 0]) for x in f]; mid = np.arange(cells); start, stop = open_ & ~np.roll(open_, 1), open_ & ~np.roll(open_, -1); radial = lambda k: np.stack([0 * a[k], np.cos(a[k]), np.sin(a[k])], 1); around = lambda k: np.stack([0 * a[k], -np.sin(a[k]), np.cos(a[k])], 1)
                for A, B, on, m in ((0, 3, open_, radial(mid)), (1, 2, open_, -radial(mid)), (0, 1, start, around(mid)), (3, 2, stop, -around(mid + 1))): s.quads(f[A][on], f[B][on], b[B][on], b[A][on], 'cast', (m[on],) * 4)
        lathe(s, 'cast', [(.045, .08), (.022, .12), (.024, .16), (bands[-1][1] - .012, .199)], many, smooth=.9)      # Its back, for who looks from below
        nuts(s, 'bright', 6, .0885 if lod else .088, .0535, .0095, .016, .5, 6 if lod else 4, 'steel' if fine else None)
        lathe(s, 'wheel', [(.05, .075), (.066, .0735), (.072, .068), (.073, .058)], small, smooth=.8); lathe(s, 'chrome', [(.06, .0585), (.096, .057), (.103, .052), (.105, .045), (.105, 0)] if lod else [(.06, .0585), (.103, .054), (.105, 0)], small, smooth=.6)
        if lod: lathe(s, 'gap', [(.104, .04), (.1125, .0385), (.1135, .036), (.1135, 0)], small, smooth=.4); lathe(s, 'red' if fine else 'chrome', [(.1125, .024), (.119, .0228), (.1205, .02), (.1205, 0)], small, smooth=.4); box(s, 'chrome' if fine else 'gap', (.1215, 0, 0), (.005, .036, .008), Matrix.Rotation(.9, 4, 'X'), .001 if fine else 0)
        if fine: nuts(s, 'steel', 6, .0485, .1045, .0032, .0025, .2); lathe(s, 'gap', [(lip + .0005, .2235), (lip + .0008, .2215)], many)
    else:                       # Twelve narrow arms in dark bronze, a machined edge and a hub with a dial
        lathe(s, 'dusk', [(lip - .012, .24), (lip + .004, .2385), (lip + .007, .234), (lip + .005, .22), (lip - .006, .212), (lip - .03, .207)] if lod else [(lip - .012, .24), (lip + .007, .235), (lip - .03, .207)], many, smooth=.6)
        if lod: lathe(s, 'steel', [(lip + .0062, .2325), (lip + .0075, .2315), (lip + .0068, .2255), (lip + .0052, .2245)], many, smooth=.2)
        spokes(s, 'dusk', 12, [(.058, .0145, .066, .025), (.1, .0095, .068, .03), (.16, .009, .078, .035), (.209, .013, .096, .04)] if fine else [(.058, .0145, .066, .025), (.12, .0095, .07, .03), (.209, .012, .096, .04)] if lod else [(.058, .013, .066, .035), (.209, .012, .096, .05)], .13, .5)
        if fine: spokes(s, 'steel', 12, [(.09, .0022, .0686, .06), (.16, .0022, .0788, .07), (.2, .003, .0935, .08)], .13, .1); nuts(s, 'steel', 12, .2145, lip - .003, .0032, .004, .13 + TAU / 24)
        lathe(s, 'dusk', [(.01, .078), (.064, .078), (.072, .072), (.074, .06), (.074, 0)], small, smooth=.6); nuts(s, 'bright', 6, .0585, .073, .0088, .015, .13, 6 if lod else 4, 'steel' if fine else None)
        lathe(s, 'cast', [(.072, .042), (.098, .041), (.103, .036), (.103, 0)], small, smooth=.5); lathe(s, 'steel', [(.102, .029), (.111, .0275), (.112, .025), (.112, 0)], small, smooth=.4)
        if lod: box(s, 'black', (.1125, 0, 0), (.007, .042, .009), Matrix.Rotation(1.2, 4, 'X'), .001 if fine else 0)
        if fine: nuts(s, 'steel', 8, .0355, .1025, .0026, .002)
    if not lod: lathe(s, 'cast', [(.015, 0), (.015, .08)], 8)          # The far ones have no disc behind
    if lod:                     # The valve, in its hole at the edge
        a = 1.05 if car != 's70' else .35; r = low + .004; q = np.array([lip - .046, r * math.cos(a), r * math.sin(a)]); w = np.array([.03, -math.cos(a) * .012, -math.sin(a) * .012]); rod(s, 'seal', q, q + w * .55, .0052, 6 if not fine else 10); rod(s, 'steel', q + w * .5, q + w, .0036, 5 if not fine else 8)
    return s

def wheel(car, lod, hasBrake=True):
    """ Rubber and metal in one, its outer side to - y """
    half = {'ridge': .1754, 'runner': .1561, 's70': .1605, 's79': .1583}[car]; rubber, out = tyre(car, lod), Soup(); p, n, c = rubber.get(); far = np.linalg.norm(p[..., 1:], axis=2); i = np.argmax(far); a = -math.atan2(p[..., 2].flat[i], p[..., 1].flat[i])
    # Exactly as big as the physics has it, and a corner of the tread lies on the axis
    p = p * np.stack([half / np.where(p[..., 0] > 0, p[..., 0].max(), -p[..., 0].min()), 1 + 0 * far, 1 + 0 * far], -1); big = R / far.max(); p[..., 1:] *= 1 + (big - 1) * np.clip((far - .3) / .1, 0, 1)[..., None]; whole = Soup(); whole.put(rubber, Matrix.Identity(4)); whole.p, whole.n, whole.c = [p], [n], [c]
    turn = Matrix(((0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))); out.put(whole, turn @ Matrix.Rotation(a, 4, 'X')); out.put(rim(car, lod), turn)
    if hasBrake: behind = Soup(); disc(behind, lod); out.put(behind, turn)
    return out

# ---- What is there already
def islands(p, digits=4):
    """ The first corner of the piece that each triangle hangs together with """
    _, ids = np.unique(np.round(p.reshape(-1, 3), digits), axis=0, return_inverse=True); ids = ids.reshape(-1, 3); parent = np.arange(ids.max() + 1)
    while True:
        low = parent[ids].min(1); new = parent.copy(); np.minimum.at(new, ids.reshape(-1), np.repeat(low, 3)); new = new[new]
        if (new == parent).all(): return parent[ids[:, 0]]
        parent = new

def boxes(p, group):
    """ For each triangle the box of its island """
    _, i = np.unique(group, return_inverse=True); lo = np.full((i.max() + 1, 3), 99.); hi = -lo; np.minimum.at(lo, i, p.min(1)); np.maximum.at(hi, i, p.max(1)); return lo[i], hi[i]

def outwards(p, n, c, o):
    """ Closed pieces that were drawn inside out, as axles and some windows are: their front comes to the front """
    _, i = np.unique(islands(p), return_inverse=True); g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); size = np.bincount(i, np.linalg.norm(g, axis=1)); mid = np.stack([np.bincount(i, p.mean(1)[:, k]) for k in range(3)], 1) / np.bincount(i)[:, None]; volume = np.bincount(i, ((p.mean(1) - mid[i]) * g).sum(1)); rest = np.linalg.norm(np.stack([np.bincount(i, g[:, k]) for k in range(3)], 1), axis=1)
    turned = ((volume < 0) & (rest < .06 * size))[i]; p, n, c, o = (a.copy() for a in (p, n, c, o))
    for a in (p, n, c, o): a[turned] = a[turned][:, ::-1]
    n[turned] *= -1; print('  turned', turned.sum()); return p, n, c, o

def limbs(p, x):
    """ As World/CarBody.js has it: which triangles are simple axles and springs, and which hang on an axle at all """
    lo, hi = boxes(p, islands(p, 3)); x0, y0, z0, x1, y1, z1 = lo[:, 0], lo[:, 2], -hi[:, 1], hi[:, 0], hi[:, 2], -lo[:, 1]; near = np.minimum.reduce([abs(x0 - x), abs(x1 - x), abs(x0 + x), abs(x1 + x), np.where((x0 < x) & (x1 > x) | (x0 < -x) & (x1 > -x), 0, 9)])
    simple = (y0 < .69) & (y1 < 1.13) & (np.maximum(-z0, z1) < .83) & (near < .24) & (x1 - x0 < 1.6) & (abs(x0) < x + .8) & (abs(x1) < x + .8) & ((y0 < .53) | (y1 > .88) & (z1 - z0 < .2) | (y1 - y0 < .1) & (z1 - z0 < .45))
    middle = (x0 + x1) / 2; way = np.where(middle > 0, 1, -1); return simple, ~((abs(middle * way - x) > .55) | (y0 > .52) | (y1 > .95) | (x0 * way < 0) | (x1 * way > x + .85))

class Surface:
    """ The metal as it is: asks where a line from outside meets it """
    def __init__(self, p): self.tree = BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(len(p) * 3).reshape(-1, 3).tolist())
    def ask(self, a, d):
        at, n, i, _ = self.tree.ray_cast(Vector(a), Vector(d), 6)
        if at is None: return None
        n = np.array(n); n *= -np.sign(n @ np.array(d)) or 1; return np.array(at), n, i
    def side(self, x, z, s): return self.ask((x, s * 1.6, z), (0, -s, 0))
    def top(self, x, y): return self.ask((x, y, 1.42), (0, 0, -1))
    def front(self, y, z, s=1): return self.ask((s * 3, y, z), (-s, 0, 0))

def simpler(points, room):
    """ A line of points without those that lie nearer to it than "room" """
    p = np.asarray(points, float)
    if len(p) < 3: return list(range(len(p)))
    keep = {0, len(p) - 1}; todo = [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2: continue
        d = p[b] - p[a]; size = np.linalg.norm(d); q = p[a + 1:b] - p[a]; off = np.linalg.norm(q - np.outer(q @ d, d) / size ** 2, axis=1) if size > 1e-9 else np.linalg.norm(q, axis=1); i = int(np.argmax(off))
        if off[i] > room: keep.add(a + 1 + i); todo += [(a, a + 1 + i), (a + 1 + i, b)]
    return sorted(keep)

def strip(s, stuff, points, ways, profile, closed=False):
    """ "profile": (to the side, out of the surface), along the points. "ways" is out of the surface """
    p, n = np.array(points, float), np.array(ways, float); d = np.roll(p, -1, 0) - p; d /= np.maximum(1e-9, np.linalg.norm(d, axis=1))[:, None]; back = np.roll(d, 1, 0)
    if not closed: back[0], d[-1] = d[0], back[-1]
    t = d + back; t /= np.maximum(1e-9, np.linalg.norm(t, axis=1))[:, None]; n = n - (n * t).sum(1)[:, None] * t; n /= np.linalg.norm(n, axis=1)[:, None]; b = np.cross(t, n)
    # A corner is as wide as the line itself
    wide = 1 / np.maximum(.5, (d * t).sum(1)); rows = [p + b * (u * wide)[:, None] + n * h for u, h in profile]
    if closed: rows = [np.concatenate([r, r[:1]]) for r in rows]
    for r, q in zip(rows, rows[1:]):
        f = (r[:-1], q[:-1], q[1:], r[1:]); g = np.cross(f[1] - f[0], f[3] - f[0]) + np.cross(f[2] - f[1], f[3] - f[2]); mid = (rows[0][:-1] + rows[0][1:] + rows[-1][:-1] + rows[-1][1:]) / 4; g *= np.sign((g * (sum(f) / 4 - mid)).sum(1))[:, None]; s.quads(*f, stuff, (g,) * 4)

def seam(s, lod, asks, wide=.0045, proud=.0022, stuff='gap', step=.35):
    """ A dark line where two panels meet, laid on what the asks found. Where the metal jumps, the line ends """
    found, part = [], []
    for a in asks:
        if a is None or part and np.linalg.norm(a[0] - part[-1][0]) > max(.05, step * .2): found.append(part); part = []
        if a is not None: part.append(a)
    for part in found + [part]:
        if len(part) < 2: continue
        p, n = np.array([a[0] for a in part]), np.array([a[1] for a in part]); keep = simpler(p, .0012 if lod > 1 else .004); w = wide / 2 * (1 if lod > 1 else 1.3); strip(s, stuff, p[keep], n[keep], [(-w - .0006, -.004), (-w, proud), (w, proud), (w + .0006, -.004)])

# ---- The glass, and what one sees through it
#        eye of the driver, foot and top of the windscreen, half width, roof, floor, rear wall, doors, height of the dashboard, second row: as in interiors.py
CABINS = {
    's79': dict(eye=(-.06, .33, 1.60), foot=.735, wide=.655, roof=1.775, floor=.76, rear=-.86, door=.625, cowl=1.335, back=True), 'ridge': dict(eye=(-.03, .345, 1.64), foot=.855, wide=.71, roof=1.795, floor=.76, rear=-.34, door=.69, cowl=1.385, back=False),
    's70': dict(eye=(-.05, .33, 1.605), foot=.735, wide=.65, roof=1.775, floor=.76, rear=-.36, door=.63, cowl=1.345, back=False), 'runner': dict(eye=(0, .37, 1.65), foot=.85, wide=.765, roof=1.765, floor=.78, rear=-1.92, door=.72, cowl=1.41, back=True)
}
#        seats, their edge, dashboard, its upper side, pillars and doors, something bright on the wheel
CLOTH = {'s79': ('#74706a', '#6e5038', '#4c4a47', '#3a3938', '#55524e', '#a9acae'), 'ridge': ('#8a4540', '#5c2c28', '#5a3a26', '#3d2a26', '#6b4640', '#c9ccce'), 's70': ('#a88a62', '#7d6545', '#8d7350', '#5d5142', '#80705a', '#8b8e92'), 'runner': ('#6c6d70', '#7a4f30', '#46474a', '#333437', '#5a5b5d', '#9a9da0')}
OUTSIDE = '#8796a2'
rgb = lambda c: np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)])

def cabin(car, lod):
    """ Pieces of the cabin, only to look at: (triangles, colour, outlines). Each is as simple as its outline allows """
    c = CABINS[car]; ex, ey, ez = c['eye']; seat, edge, dash, top, trim, bright = CLOTH[car]; out = []
    def piece(at, size, colour, tilt=0, faces=True):
        s = Soup(); m = Matrix.Rotation(math.radians(tilt), 4, 'Y'); box(s, 'gap', at, size, m); p = s.get()[0]; out.append((p, rgb(colour), [np.array([p[i, 0], p[i, 1], p[i, 2], p[i + 1, 2]]) for i in range(0, 12, 2)] if faces and lod > 1 else [p.reshape(-1, 3)]))
    def ring(at, r, thick, colour, tilt, flat=False):
        k = 20 if lod > 1 else 12; m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(tilt), 4, 'Y'); a = np.arange(k) / k * TAU; line = lambda q: np.array([m @ Vector((0, q * math.cos(b), q * math.sin(b))) for b in a]); o, i = line(r), line(r - thick)
        if flat: out.append((np.stack([np.tile(o.mean(0), (k, 1)), o, np.roll(o, -1, 0)], 1), rgb(colour), [o])); return
        o2, i2 = np.roll(o, -1, 0), np.roll(i, -1, 0); out.append((np.concatenate([np.stack([o, o2, i2], 1), np.stack([o, i2, i], 1)]), rgb(colour), [('line', o), ('line', i)]))
    for y in (ey, -ey):
        piece((ex + .12, y, c['floor'] + .33), (.5, .5, .15), seat, -4); piece((ex - .1, y, c['floor'] + .6), (.13, .5, .56), seat, -12); piece((ex - .18, y, ez + .0), (.09, .27, .17), seat, -12)
        if lod > 1:
            for k in (.21, -.21): piece((ex - .09, y + k, c['floor'] + .6), (.15, .07, .5), edge, -12, False)
            for k in (.06, -.06): piece((ex - .162, y + k, ez - .1), (.012, .012, .09), bright, -12, False)
    if c['back']:
        x = max(c['rear'], -.95) + .12; piece((x, 0, c['floor'] + .6), (.13, 1.14, .5), seat, -14)
        for y in (.36, -.36): piece((x - .07, y, ez - .1), (.08, .25, .14), seat, -14)
    front = ex + .60; low = c['cowl'] - .035
    piece(((front + c['foot']) / 2, 0, low - .02), (c['foot'] - front + .06, c['wide'] * 2 - .06, .04), top); piece((front + .06, 0, low - .19), (.12, c['wide'] * 2 - .06, .3), dash)
    piece((front + .05, ey, low + .035), (.16, .38, .07), top)
    # The wheel with its spokes, and the dials behind it
    at = (ex + .44, ey, ez - .318); ring(at, .188, .03 if lod > 1 else .036, '#2a2b2d' if car != 'ridge' else '#7a4a2a', 24); ring(at, .062, 0, bright if car == 'ridge' else '#38393b', 24, True)
    if lod > 1:
        for a in ((90, 210, 330) if car != 's70' else (90, 270)): b = math.radians(a); m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(24), 4, 'Y'); p, q = (m @ Vector((0, r * math.sin(b), r * math.cos(b))) for r in (.05, .165)); s = Soup(); rod(s, 'gap', p, q, .013, 4); t = s.get()[0]; out.append((t, rgb(bright), [t.reshape(-1, 3)]))
        for y in (.075, -.075): ring((front - .008, ey + y, low + .02), .05, 0, '#b9bdb8', 0, True); ring((front - .010, ey + y, low + .02), .039, 0, '#1d1f22', 0, True)
        # In the middle: a screen or a radio, two rows of switches, knobs, and a grip for who sits beside
        piece((front - .006, 0, low - .07), (.012, .26, .1), '#17191c', 0, False); piece((front - .013, 0, low - .07), (.004, .22, .075), '#3f6f86' if car == 'runner' else '#59615f', 0, False)
        for i in range(6): piece((front - .012, (i - 2.5) * .04, low - .15), (.02, .024, .034), ('#c9ccc8', '#d9610f', '#c9ccc8', '#c8281e', '#c9ccc8', '#5fa04a')[i], 0, False)
        for i in range(3): ring((front - .016, (i - 1) * .075, low - .21), .02, 0, bright, 0, True)
        piece((front - .02, -ey, low - .06), (.03, .26, .025), bright, 0, False)
        for y in (.5, -.5): piece((front - .006, y * c['wide'] * 1.72, low - .05), (.01, .12, .07), '#17181a', 0, False)
        piece((c['foot'] - .42, 0, c['roof'] - .075), (.02, .23, .06), '#26282b', 0, False)
        for y in (ey, -ey): piece((c['foot'] - .38, y, c['roof'] - .035), (.12, .4, .015), '#b0aa9f', 28, False)
    # Room around it
    x0, x1 = c['rear'], c['foot'] + .06; w = c['door'] + .0; mid = lambda a, b: (a + b) / 2; s = Soup(); box(s, 'gap', (mid(x0, x1), 0, mid(c['floor'], c['roof'])), (x1 - x0, 2 * w, c['roof'] - c['floor'])); p = s.get()[0]
    for i in range(0, 12, 2): n = np.cross(p[i, 1] - p[i, 0], p[i, 2] - p[i, 0]); out.append((p[i:i + 2], rgb('#8c877d') if n[2] > 1e-6 and p[i, 0, 2] > 1.5 else rgb('#1c1b1a') if abs(n[2]) > 1e-6 else rgb(trim), [np.array([p[i, 0], p[i, 1], p[i, 2], p[i + 1, 2]])]))
    return out

def hull(p):
    """ Around the points, in two directions """
    p = sorted(set(map(tuple, np.round(p, 6).tolist()))); out = []
    for q in (p, p[::-1]):
        half = []
        for a in q:
            while len(half) > 1 and (half[-1][0] - half[-2][0]) * (a[1] - half[-2][1]) - (half[-1][1] - half[-2][1]) * (a[0] - half[-2][0]) <= 0: half.pop()
            half.append(a)
        out += half[:-1]
    return np.array(out)

def panes(p, n, c, o):
    """ The windows of the garage model: their outer side with its outline, and which triangles they are """
    isGlass = (c[..., 3].max(1) < .5) & (c[..., 4].min(1) > .78) & (c[..., :3].max((1, 2)) < .24) & (p[..., 2].min(1) > 1.29); at = np.flatnonzero(isGlass); found = []; gone = np.zeros(len(p), bool)
    if not len(at): return found, gone
    group = islands(p[at])
    for u in np.unique(group):
        i = at[group == u]; q = p[i]; g = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); size = np.linalg.norm(g, axis=1); span = np.ptp(q.reshape(-1, 3), axis=0)
        if sorted(span)[1] < .25: continue
        gone[i] = True; mid = q.reshape(-1, 3).mean(0); w = g[np.argmax(size)] / size.max(); w *= np.sign(w @ (mid - np.array([-.1 if mid[0] > -1.2 else -1, 0, 1.45])))
        if abs(w[1]) < .5: w[1] = 0; w = (g * np.sign(g @ w)[:, None]).sum(0) * [1, 0, 1]; w /= np.linalg.norm(w)
        front = np.abs(g @ w) / np.maximum(1e-12, size) > .35; q, m, k = q[front], n[i][front], o[i][front]; m = m * np.where((m.sum(1) @ w) < 0, -1, 1)[:, None, None]
        # Only the outer one of two layers. Some panes were drawn inside out
        tree = Surface(q); top = np.array([tree.ask(a.mean(0) + w * .3, -w) is not None and np.linalg.norm(tree.ask(a.mean(0) + w * .3, -w)[0] - a.mean(0)) < .003 for a in q]); q, m, k = q[top], m[top], k[top]
        up = np.array([0, 0, 1.]) - w * w[2]; up /= np.linalg.norm(up); found.append(dict(p=q, n=m, w=w, u=np.cross(up, w), v=up, mid=mid, open=float(np.median(k)), flat=float(np.ptp(q.reshape(-1, 3) @ w))))
    return found, gone

def outline(pane, room):
    """ All these windows bend outwards only: their hull is their edge """
    q = pane['p'].reshape(-1, 3) - pane['mid']; x = hull(np.stack([q @ pane['u'], q @ pane['v']], 1)); y = np.roll(x, -1, 0); g = np.cross(pane['p'][:, 1] - pane['p'][:, 0], pane['p'][:, 2] - pane['p'][:, 0]) / 2; is_, was = (x[:, 0] * y[:, 1] - x[:, 1] * y[:, 0]).sum() / 2, np.abs(g @ pane['w']).sum()
    if abs(is_ / was - 1) > .07: print('  the edge of a window is not known well:', pane['mid'].round(2), is_, was)
    far = int(np.argmax(((x - x[0]) ** 2).sum(1))); one, two = simpler(x[:far + 1], room), simpler(np.concatenate([x[far:], x[:1]]), room); return x[[*one[:-1], *(far + np.array(two[:-1]))]]

def within(x, line):
    """ Which points lie inside of a closed line """
    a, b = line, np.roll(line, -1, 0); y = x[:, None]; cross = (a[None, :, 1] > y[..., 1]) != (b[None, :, 1] > y[..., 1]); at = (b[None, :, 0] - a[None, :, 0]) * (y[..., 1] - a[None, :, 1]) / np.where(b[:, 1] == a[:, 1], 1e-9, b[:, 1] - a[:, 1])[None] + a[None, :, 0]; return (cross & (y[..., 0] < at)).sum(1) % 2 == 1

def glaze(s, car, lod, found):
    """
    The glass is not transparent in the game: one material, one draw. So the cabin is drawn into each pane, cut along the outlines of what
    stands behind it, as it looks from where one usually stands. No picture, sharp at any distance
    """
    scene = cabin(car, lod); room = (.012, .003, .0015)[lod]
    for pane in found: pane['line'] = outline(pane, room)
    place = lambda pane, x: pane['mid'] + x[:, :1] * pane['u'] + x[:, 1:] * pane['v']
    for pane in found:
        w, u, v, mid = (pane[k] for k in 'w u v mid'.split()); isSide = abs(w[1]) > .5
        eye = np.array([mid[0] - .7, np.sign(w[1]) * 4, 2.05]) if isSide else mid + np.array([np.sign(w[0]) * 3.6, 0, .95])
        k = CABINS[car]; inner_ = lambda q: np.clip(q, [k['rear'] + .02, -k['door'] + .02, 0], [k['foot'] + .04, k['door'] - .02, 9]); others = [(inner_(a['p'] - a['w'] * .03), rgb(OUTSIDE), [inner_(place(a, a['line']) - a['w'] * .03)]) for a in found if a is not pane]; whole = scene + others
        tris = np.concatenate([a for a, _, _ in whole]); who = np.concatenate([np.full(len(a), i) for i, (a, _, _) in enumerate(whole)]); tree = BVHTree.FromPolygons(tris.reshape(-1, 3).tolist(), np.arange(len(tris) * 3).reshape(-1, 3).tolist())
        def onto(q): d = q - eye; t = ((mid - eye) @ w) / (d @ w); h = eye + d * t[:, None] - mid; return np.stack([h @ u, h @ v], 1)
        points = [*pane['line']]; k = len(points); edges = [(i, (i + 1) % k) for i in range(k)]; lo, hi = pane['line'].min(0), pane['line'].max(0)
        def draw(x):
            if not np.isfinite(x).all() or (x.max(0) < lo).any() or (x.min(0) > hi).any(): return
            a = len(points); points.extend(x); edges.extend((a + i, a + (i + 1) % len(x)) for i in range(len(x)))
        for i, (_, _, lines) in enumerate(whole):
            for line in lines:
                if isinstance(line, tuple): draw(onto(line[1]))
                elif i >= len(scene): draw(onto(line))
                else: draw(hull(onto(line)))
        if pane['flat'] > .012 or lod > 1:
            step = .1 if lod > 1 else .26 if pane['flat'] < .05 else .2; g = np.stack(np.meshgrid(np.arange(lo[0] + step / 2, hi[0], step), np.arange(lo[1] + step / 2, hi[1], step)), -1).reshape(-1, 2); points.extend(g[within(g, pane['line'])])
        verts, _, faces, *_ = delaunay_2d_cdt([Vector(x) for x in points], edges, [], 0, 2e-3 if lod < 2 else 6e-4); x = np.array([tuple(a) for a in verts]); f = np.array([a for a in faces if len(a) == 3]); middle = x[f].mean(1); f = f[within(middle, pane['line'])]; middle = x[f].mean(1)
        # Each corner lies on the old glass
        old = Surface(pane['p']); flat = place(pane, x); normals = pane['n']; at, ways = flat.copy(), np.tile(w, (len(x), 1)); inner = x + (x.mean(0) - x) * .004
        for i in np.unique(f):
            h = old.ask(place(pane, x[i:i + 1])[0] + w * .3, -w) or old.ask(place(pane, inner[i:i + 1])[0] + w * .3, -w)
            if h: at[i] += w * ((h[0] - flat[i]) @ w); m = normals[h[2]].mean(0); ways[i] = m if m @ w > .5 else w
        colours = np.zeros((len(f), 7)); glass = np.array(rgb('#0b1016')); order = place(pane, middle)
        for i, q in enumerate(order):
            d = q - eye; d /= np.linalg.norm(d); o = q + d * .002; ink = rgb('#141414')
            for _ in range(8):                              # Not the outside of the room, nor the pane itself
                h = tree.ray_cast(Vector(o), Vector(d))
                if h[0] is None or not (len(scene) - 6 <= who[h[2]] < len(scene) and np.cross(tris[h[2]][1] - tris[h[2]][0], tris[h[2]][2] - tris[h[2]][0]) @ d < 0 or who[h[2]] >= len(scene) and np.linalg.norm(np.array(h[0]) - q) < .2): break
                o = np.array(h[0]) + d * .001
            if h[0]:
                m = np.array(h[1]); m *= -np.sign(m @ d); ink = whole[who[h[2]]][1]; deep = np.linalg.norm(np.array(h[0]) - q)
                ink = ink * (.40 + .34 * max(0, m[2]) + .22 * abs(m[1]) * .8 + .2 * abs(m @ d)) * (.62 + .38 * math.exp(-deep * .9)) if who[h[2]] < len(scene) else ink * .8
            colours[i] = [*(ink * .72 + glass * .28), 0, 1, .12, 0]
        # Next to each other and the same: that is one, for the eye and for the file
        colours[:, :3] = np.round(colours[:, :3] * 64) / 64 if lod < 2 else colours[:, :3]; tri = at[f]; k = len(s.p); s.add(tri + w * .0008, np.repeat(colours[:, None], 3, 1), ways[f]); s.isGlass = getattr(s, 'isGlass', []) + [(k, pane['open'])]
        # Rubber all around, over the edge of the old pane
        line = simpler(np.concatenate([pane['line'], pane['line'][:1]]), .002 if lod > 1 else .006)[:-1] if len(pane['line']) > 8 else range(len(pane['line'])); q = pane['line'][list(line)]; q3 = place(pane, q); up = []
        for i in range(len(q3)):
            h = old.ask(place(pane, (q[i] + (x.mean(0) - q[i]) * .012)[None])[0] + w * .3, -w)
            if h: q3[i] += w * ((h[0] - q3[i]) @ w)
            up.append(w if h is None else normals[h[2]].mean(0))
        if lod: strip(s, 'seal', q3, up, [(-.006, .0004), (-.003, .0042), (.006, .0042), (.0105, .0015), (.0115, -.014)] if lod > 1 else [(-.006, .0004), (-.001, .0045), (.0095, .003), (.011, -.014)], True)

# ---- Behind the wheels
def disc(s, lod):
    """ Rolls with the wheel. A little smaller than the one of Underbody.js, which covers it where the car is seen from below """
    many = 40 if lod > 1 else 20
    if lod > 1:
        lathe(s, ['cast', 'cast', 'disc', 'disc', 'rust', 'disc', 'disc'], [(-.093, 0), (-.093, .07), (-.091, .072), (-.091, .15), (-.0875, .151), (-.0815, .151), (-.078, .15), (-.078, .07)], many, smooth=.2); lathe(s, 'cast', [(-.08, .076), (-.04, .074), (-.032, .066), (-.032, 0)], many, smooth=.4)
        for k in range(24): q = k * TAU / 24; r = (.096, .113, .13)[k % 3]; lathe(s, 'gap', [(-.0785, .0042), (-.0772, .004), (-.0772, 0)], 6, Matrix.Translation((0, r * math.cos(q), r * math.sin(q))))
    elif lod: lathe(s, ['disc', 'rust', 'disc', 'cast', 'cast'], [(-.091, 0), (-.091, .15), (-.078, .15), (-.078, .076), (-.034, .07), (-.034, 0)], many, smooth=.2)

def brakes(s, car, x, z, lod):
    """ The calipers hang on the axle, see setLimbs in World/CarBody.js, and don't roll. At the back of the disc, where a wheel that steers leaves them room """
    colour = {'ridge': 'cast', 'runner': 'red', 's70': 'cast', 's79': 'damper'}[car]; m = Matrix.Rotation(math.radians(148), 4, 'X')
    for a in (1, -1):
        for b in (1, -1):
            w = Soup(); box(w, colour, m @ Vector((-.086, .125, 0)), (.056, .06, .116), m, .007 if lod > 1 else .009)
            if lod > 1:
                box(w, colour, m @ Vector((-.056, .125, 0)), (.014, .042, .082), m, .004)
                for k in (.03, -.03): rod(w, 'steel', m @ Vector((-.05, .125, k)), m @ Vector((-.045, .125, k)), .009, 8)
            s.put(w, Matrix.Translation((a * x, b * z, R)) @ Matrix(((0, 1, 0, 0), (b, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))))

def named(v):
    """ A colour that is there already gets a name """
    name = 'as ' + ','.join('%d' % round(x * 255) for x in v); STUFF[name] = ('#' + ''.join('%02x' % int(round(x * 255)) for x in v[:3]), v[3], v[4], v[5], v[6]); return name

def coils(s, p, c, lod):
    """ The springs of three cars were wound finer than anything else on them: again, with fewer sides. Returns which triangles they were """
    group = islands(p); names, i, count = np.unique(group, return_inverse=True, return_counts=True); gone = np.zeros(len(p), bool)
    for j in np.flatnonzero(count > 20000):
        on = i == j; q = p[on].reshape(-1, 3); lo, hi = q.min(0), q.max(0); mid = (lo + hi) / 2; r = (hi[0] - lo[0]) / 2; wire = .0088; turns = 7.5; k = int(turns * 18) + 1; a = np.linspace(0, turns * TAU, k); t = np.linspace(0, 1, k); low, high = lo[2] + wire, hi[2] - wire
        # Closed at both ends
        up = np.interp(t, [0, 1 / turns, 1 - 1 / turns, 1], [0, .035, .965, 1]); tube(s, named(c[on][0, 0]), np.stack([mid[0] + (r - wire) * np.cos(a), mid[1] + (r - wire) * np.sin(a), low + (high - low) * up], 1), wire, 8); gone |= on
        for z, w in ((lo[2] - .002, 1), (hi[2] + .002, -1)): lathe(s, 'satin', [(-.004, r * .4), (-.004, r + .006), (.004, r + .006), (.004, r * .4)], 24, Matrix.Translation((mid[0], mid[1], z)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'), smooth=.2)
    return gone
# ---- Small things on the metal
def noise(p, size):
    q = np.asarray(p) / size; x, y, z = q[..., 0], q[..., 1], q[..., 2]; return .5 + (np.sin(x * 1.9 + 1.3 * np.sin(y * 1.3 + z)) + np.sin(y * 2.3 + 1.7 * np.sin(z * 1.7 - x)) + np.sin(z * 2.1 + 1.1 * np.sin(x * 1.1 + y * .7))) / 6

def mud(p, n, c, x):
    """ What dried there: only in the arches, below the sills and on the axles, never on the paint of the player nor on glass, lamps and metal that shines """
    out = c.copy(); q = p; near = np.minimum(np.hypot(q[..., 0] - x, q[..., 2] - .5), np.hypot(q[..., 0] + x, q[..., 2] - .5)); towards = np.stack([np.where(q[..., 0] > 0, x, -x) - q[..., 0], np.zeros(q.shape[:2]), .5 - q[..., 2]], -1); towards /= np.maximum(1e-9, np.linalg.norm(towards, axis=-1))[..., None]
    step = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1); inside = step(.95, .62, near) * step(1.25, .95, q[..., 2]) * step(.1, .7, (towards * n).sum(-1)) * step(.9, .84, np.abs(q[..., 1])); below = step(.85, .6, q[..., 2]) * step(-.05, -.6, n[..., 2]); axle = step(.62, .5, q[..., 2]) * step(.8, .5, near)
    amount = np.maximum(np.maximum(inside * .85, below * .6), axle * .5) * step(.3, .72, noise(q, .09) * .6 + noise(q, .031) * .4); can = (c[..., 3] < .5) & (c[..., 4] < .85) & (c[..., 6] < .05); amount = np.where(can, amount, 0) * .75
    brown = rgb('#6a5641') * (.75 + .4 * noise(q, .05))[..., None]; out[..., :3] = c[..., :3] + (brown - c[..., :3]) * amount[..., None]; out[..., 4] = c[..., 4] * (1 - amount * .75); out[..., 5] = c[..., 5] * (1 - amount * .8); return out

# The front doors as in World/CarName.js: from, to and the lower edge
DOORS = {'ridge': (-.16, .78, .79), 's70': (-.19, .71, .77), 'runner': (-.28, .72, .68), 's79': (-.15, .75, .74)}
def lamp_rims(s, p, c, lod, limits):
    """ A frame around each lens, and rings of the reflector in the round ones """
    on = np.flatnonzero((c[:, 0, 6] > .05) & (c[:, 0, 3] < .5))
    if not len(on): return
    group = islands(p[on])
    for u in np.unique(group):
        q = p[on[group == u]].reshape(-1, 3); lo, hi = q.min(0), q.max(0); size = hi - lo; ink = c[on[group == u][0], 0]
        if size[0] > .08 or min(size[1:]) < .03 or max(size[1:]) > .32 or lo[1] < 0 < hi[1] or lo[2] > 1.35: continue
        w = 1 if lo[0] > 0 else -1; x = hi[0] if w > 0 else lo[0]; mid = (lo + hi) / 2; isRound = (group == u).sum() == 188; proud = min(.007, abs(limits[w > 0][0] - x) - .002)
        if proud < .002: continue
        if isRound:
            r = size[2] / 2; m = Matrix.Translation((x, mid[1], mid[2])) @ (Matrix.Identity(4) if w > 0 else Matrix.Rotation(math.pi, 4, 'Z')); lathe(s, 'chrome', [(-.012, r + .008), (proud, r + .006), (proud + .001, r), (-.002, r - .004)], 40 if lod > 1 else 18, m, smooth=.9)
            if lod > 1 and r > .05: [lathe(s, 'steel', [(.0004, k), (.0016, k - .001), (.0016, k - .003), (.0004, k - .004)], 32, m) for k in (r * .72, r * .5)]
        else:
            stuff = 'chrome' if ink[0] > .75 and ink[2] > .5 else 'satin'; t = .006; y, z = mid[1], mid[2]; a, b = size[1] / 2, size[2] / 2; line = np.array([[x, y + i * a, z + j * b] for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]); strip(s, stuff, line if w > 0 else line[::-1], np.tile([w, 0, 0], (4, 1)), [(-.002, .0003), (-.001, proud * .8), (t * .7, proud), (t, -.012)], True)
            if lod > 1 and ink[2] > .5 and b > .05:         # The reflector behind a square lens, seen as its inner frame and the bulb
                lathe(s, 'chrome', [(.0004, b * .62), (.0022, b * .58), (.0022, b * .5), (.0004, b * .46)], 28, Matrix.Translation((x, y, z)) @ (Matrix.Identity(4) if w > 0 else Matrix.Rotation(math.pi, 4, 'Z')))

def furnish(s, car, x, p, c, lod, metal):
    """ Seams, hinges, nozzles, wipers and lamps: what the metal lacks """
    from_, to, low = DOORS[car]; fine = lod > 1; step = .02 if fine else .06; line = lambda a, b: a + (b - a) * np.linspace(0, 1, max(2, int(np.linalg.norm(np.subtract(b, a)) / step) + 1))[:, None]; limits = p.reshape(-1, 3).min(0), p.reshape(-1, 3).max(0)
    along = lambda pts: np.concatenate([line(np.array(a, float), np.array(b, float))[:None if i == len(pts) - 2 else -1] for i, (a, b) in enumerate(zip(pts, pts[1:]))])
    side = lambda pts, w, **more: seam(s, lod, [metal.side(*q, w) for q in along(pts)], step=step, **more)
    top = lambda pts, **more: [seam(s, lod, [metal.top(q[0], w * q[1]) for q in along(pts)], step=step, **more) for w in (1, -1)]
    def hinge(q, w):
        a = metal.side(*q, w)
        if a is None: return
        at = a[0]; box(s, 'paint', at + [-.032, w * .003, 0], (.055, .008, .04), None, .0015 if fine else 0); rod(s, 'paint', at + [0, w * .008, -.03], at + [0, w * .008, .03], .0085, 10 if fine else 6)
        if fine: [rod(s, 'steel', at + [-.04, w * .006, k], at + [-.04, w * .010, k], .0045, 6) for k in (.011, -.011)]
    def nozzle(q):
        a = metal.top(*q)
        if a: box(s, 'satin', a[0] + [0, 0, .004], (.022, .016, .012), None, .003 if fine else 0); fine and rod(s, 'gap', a[0] + [-.012, 0, .006], a[0] + [-.008, 0, .006], .0025, 6)
    for w in (1, -1):
        if car == 'ridge': side([(to + .012, 1.27), (to + .012, 1.24)], w)
        if car == 's70': side([(from_ + .02, .795), (.645, .785)], w)
        if car == 's79': side([(-.82, .765), (.735, .752)], w)
        if car == 'runner': side([(-.27, 1.0), (-.255, .70), (.70, .70)], w)
        for z in {'ridge': (1.22, .875), 's70': (1.18, .86), 's79': (1.17, .84)}.get(car, ()): hinge(({'ridge': .765, 's70': .64, 's79': .705}[car], z), w)
        # The lock of the door, and on one side the flap of the tank
        a = metal.side({'ridge': -.08, 's70': -.115, 'runner': -.13, 's79': -.08}[car], {'ridge': 1.155, 's70': 1.135, 'runner': 1.16, 's79': 1.14}[car], w)
        if a: rod(s, 'steel', a[0] - a[1] * .002, a[0] + a[1] * .003, .0085, 14 if fine else 7)
    if car == 'runner': flap = [(-1.55, 1.13), (-1.40, 1.13), (-1.40, 1.27), (-1.55, 1.27), (-1.55, 1.13)]
    elif car == 's70': flap = [(-.78, 1.0), (-.64, 1.0), (-.64, 1.12), (-.78, 1.12), (-.78, 1.0)]
    else: flap = None
    if flap: side(flap, 1, wide=.0035)
    # Where the bonnet meets the wings, and its front edge
    if car == 's70': top([(.80, .60), (1.70, .585)])
    if car == 's79': top([(.80, .60), (1.70, .575)])
    if car == 'runner': top([(.92, .66), (1.50, .645), (1.78, .60)])
    if car == 'ridge': top([(.90, .665), (1.98, .655)], wide=.0035)
    for w in (1, -1): nozzle(({'ridge': .97, 's70': .86, 's79': .9, 'runner': .95}[car], w * .26))
    if fine: lamp_rims(s, p, c, lod, limits)
    if car == 'runner':         # Two wipers at the foot of the windscreen
        for y0, y1 in ((-.08, -.56), (.52, .04)):
            q = [metal.ask((x_, y, 2.2), (0, 0, -1)) for x_, y in ((.785, y0), (.765, (y0 + y1) / 2), (.735, y1))]
            if all(q): up = [a[1] for a in q]; pts = [a[0] + a[1] * .009 for a in q]; tube(s, 'satin', pts, .0045, 6 if fine else 4); strip(s, 'seal', [a[0] for a in q], up, [(-.004, .001), (-.003, .009), (.003, .009), (.004, .001)]); tube(s, 'satin', [pts[1], pts[1] + np.array([.03, -.03, .012]), pts[0] + np.array([.05, -.10, .0])], .004, 5)

# ---- The same pieces, of what they are really made
def dress(s, car, part, p, n, c, lod):
    """ The bed of the S70 carries wooden rails and a canvas roll with its straps. Returns the colours, and adds the straps and the folds to "s" """
    if car == 's70' and part in ('bar', 'body'):
        # Round glass with a rim: on the four spots, which had their covers on, and on the headlamps
        group = islands(p, 3); lo, hi = boxes(p, group); c = c.copy(); size = hi - lo; spot = (lo[:, 0] > 1.91) & (hi[:, 0] < 1.95) & (size[:, 1] > .17) & (size[:, 2] > .17) & (size[:, 1] < .24) & (size[:, 2] < .24) if part == 'bar' else np.zeros(len(p), bool); c[spot] = look('satin')
        places = [(hi[i], lo[i], 'spot') for i in (np.flatnonzero(group == g)[0] for g in np.unique(group[spot]))] if part == 'bar' else [(np.array([1.861, y + .078, 1.168]), np.array([1.84, y - .078, 1.012]), 'lens') for y in (-.465, .465)]
        for b, a, glass in places if lod else []:
            many, k = (48, (b[2] - a[2]) / 2) if lod > 1 else (24, (b[2] - a[2]) / 2); m = Matrix.Translation((b[0], (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))
            lathe(s, 'satin' if part == 'bar' else 'chrome', [(-.024, k + .004), (.022, k + .003), (.024, k - .002), (.014, k - .008)], many, m, smooth=.9)
            lathe(s, glass, [(.014, k - .007), (.019, k * .74), (.0225, k * .42), (.024, 0)], many, m, smooth=1.2)
        if not lod and part == 'bar': c[spot] = look('spot')
        return c
    if car != 's70' or part != 'load': return c
    lo, hi = boxes(p, islands(p, 3)); long = hi[:, 0] - lo[:, 0] > .9; c = c.copy()
    c[long & (lo[:, 2] > 1.36) & (hi[:, 2] < 1.52) & (np.abs(lo[:, 1]) > .5)] = look('wood')
    roll = long & (lo[:, 1] > .6) & (lo[:, 2] > 1.6) & (hi[:, 2] < 1.8); c[roll] = look('canvas')
    if roll.any() and lod:
        a, b = lo[roll].min(0), hi[roll].max(0); y, z, r = (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, (b[1] - a[1]) / 2; many = 24 if lod > 1 else 12; t = np.arange(many + 1) / many * TAU
        for x in (.18, .5, .82):        # Three straps with their buckles
            x = a[0] + (b[0] - a[0]) * x; ring = lambda x, r: np.stack([np.full(many + 1, x), y + r * np.cos(t), z + r * np.sin(t)], 1); way = np.stack([0 * t, np.cos(t), np.sin(t)], 1); q, w = ring(x - .018, r + .003), ring(x + .018, r + .003)
            s.quads(q[:-1], w[:-1], w[1:], q[1:], 'webbing', (way[:-1], way[:-1], way[1:], way[1:])); box(s, 'steel', (x, y + r + .005, z + .012), (.044, .006, .03), None, .002 if lod > 1 else 0)
        for x, w in ((a[0], -1), (b[0], 1)):        # How it is rolled up, at both ends
            k = np.linspace(0, 3.4 * TAU, 84 if lod > 1 else 34); d = r * (.14 + .80 * k / k[-1]); tube(s, 'gap', np.stack([np.full(len(k), x + w * .0015), y + d * np.cos(k), z + d * np.sin(k)], 1), .0028, 4)
    return c

def cover(room, body, away=.0045):
    """ What the cabin shows to the outside where no metal and no glass is in front of it: the pillars and the frames around the panes get their outer skin """
    p, n = room; g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); g /= np.maximum(1e-12, np.linalg.norm(g, axis=1))[:, None]; mid = p.mean(1); tree = BVHTree.FromPolygons(body.reshape(-1, 3).tolist(), np.arange(len(body) * 3).reshape(-1, 3).tolist())
    out = (mid[:, 2] > 1.2) & (np.maximum(g[:, 1] * np.sign(mid[:, 1]) * (np.abs(mid[:, 1]) > .5), np.maximum(g[:, 0], g[:, 2])) > .25); free = np.zeros(len(p), bool)
    for i in np.flatnonzero(out): o = Vector(mid[i] + g[i] * .001); free[i] = all(tree.ray_cast(o, Vector(d), 1.5)[0] is None for d in (g[i], (g[i] + [0, 0, .25]) / np.linalg.norm(g[i] + [0, 0, .25])))
    # As one skin: a corner goes the middle way of all the sides that meet there
    q, v = p[free], g[free]; _, ids = np.unique(np.round(q.reshape(-1, 3), 4), axis=0, return_inverse=True); ids = ids.reshape(-1); way = np.zeros((ids.max() + 1 if len(ids) else 0, 3)); np.add.at(way, ids, np.repeat(v, 3, 0)); way /= np.maximum(1e-9, np.linalg.norm(way, axis=1))[:, None]
    return q + way[ids].reshape(-1, 3, 3) * away, n[free]

# ---- Together
def openness(p, n, around, count=24, reach=.7, away=.002):
    """ How open each corner is to the sky and the sides, as shade() in cars.py """
    soup = np.concatenate([around, np.array([[[-9, -9, 0], [9, -9, 0], [9, 9, 0]], [[-9, -9, 0], [9, 9, 0], [-9, 9, 0]]], float)]); tree = BVHTree.FromPolygons(soup.reshape(-1, 3).tolist(), np.arange(len(soup) * 3).reshape(-1, 3).tolist()); k = np.arange(count) + .5; z = np.sqrt(1 - k / count); a = k * 2.39996; rays = np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1)
    q, v = p.reshape(-1, 3), n.reshape(-1, 3); _, first, back = np.unique(np.concatenate([np.round(q, 3), np.round(v, 1)], 1), axis=0, return_index=True, return_inverse=True); values = np.empty(len(first))
    for i, f in enumerate(first):
        w = v[f]; t = np.cross(w, (1, 0, 0) if abs(w[0]) < .8 else (0, 1, 0)); t /= max(1e-9, np.linalg.norm(t)); b = np.cross(w, t); o = Vector(q[f] + w * away); free = 0
        for x in rays[:, :1] * t + rays[:, 1:2] * b + rays[:, 2:] * w: hit = tree.ray_cast(o, Vector(x), reach)[3]; free += 1 if hit is None else min(1, hit / reach) ** .6 * .85
        values[i] = free / count
    return values[back.reshape(-1)].reshape(-1, 3)

def hidden(p, x, door):
    """ Triangles that nobody can see from outside, as long as each piece keeps the axle it hangs on. Not behind the door that opens, see World/Repair.js """
    k = np.arange(160) + .5; z = 1 - 2 * k / 160; a = k * 2.39996; rays = np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1); tree = BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(len(p) * 3).reshape(-1, 3).tolist()); g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); g /= np.maximum(1e-12, np.linalg.norm(g, axis=1))[:, None]; simple, hung = limbs(p, x); gone = ~(simple | hung); mid = p.mean(1)
    gone &= ~((mid[:, 0] > door[0] - .1) & (mid[:, 0] < door[1] + .1) & (mid[:, 1] > .45) & (mid[:, 2] > door[2] - .1))
    for i in np.flatnonzero(gone):
        for w in ((1/3, 1/3, 1/3), (.9, .05, .05), (.05, .9, .05), (.05, .05, .9), (.48, .48, .04), (.04, .48, .48), (.48, .04, .48)):
            o = Vector(np.array(w) @ p[i] + g[i] * .0008)
            if any(tree.ray_cast(o, Vector(d))[0] is None for d in rays[rays @ g[i] > .02]): gone[i] = False; break
    # What is left must not be taken for another part of the car
    group = islands(p, 3)
    for _ in range(4):
        keep = np.flatnonzero(~gone); now = limbs(p[keep], x); wrong = keep[(now[0] != simple[keep]) | (now[1] != hung[keep])]
        if not len(wrong): break
        gone &= ~np.isin(group, group[wrong])
    return gone

def spares(s, car, lod, p, c, wheels):
    """ The wheels that are carried along become the new ones, at their places. Returns which triangles they were """
    rubber = (np.abs(c[:, 0, 0] - c[:, 0, 2]) < .01) & (c[:, 0, 0] < .17) & (np.abs(c[:, 0, 4] - .14) < .02); gone = np.zeros(len(p), bool); two = np.ptp(p[rubber].reshape(-1, 3)[:, 1]) > 1; mid = p.mean(1)
    for w in (1, -1) if two else (0,):
        q = p[rubber & ((mid[:, 1] * w > 0) if w else True)].reshape(-1, 3); v = np.linalg.eigh(np.cov((q - q.mean(0)).T))[1][:, 0]
        # Its outer side looks up from the roof and back from the tail
        v *= np.sign(v @ np.array([-1, 0, .5 if car != 'ridge' else 4])); h = q @ v; mid0 = (q.max(0) + q.min(0)) / 2; at = mid0 + v * ((h.max() + h.min()) / 2 - mid0 @ v); far = q - at; r = np.linalg.norm(far - np.outer(far @ v, v), axis=1).max(); k = r / R; deep = np.ptp(h) / 2
        d = mid - at; high = d @ v; gone |= (np.linalg.norm(d - np.outer(high, v), axis=1) < r * 1.001) & (np.abs(high) < deep * 1.12); m = Matrix.Translation(at) @ Vector((0, -1, 0)).rotation_difference(Vector(v)).to_matrix().to_4x4() @ Matrix.Scale(k, 4); s.put(wheels, m); print('  spare at', at.round(3), 'radius', round(r, 3), 'axis', v.round(2))
    return gone
