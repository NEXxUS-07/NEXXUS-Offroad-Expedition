"""
What is under the bonnets: four engines, each in the bay of its own car, and the bonnet itself, cut out of the body that models.py made.

    python3 folio/scripts/enginebay.py ridge|s70|runner|s79 [--look folder] [--size 4096]

Reads world/vehicle/<car>-studio.glb, writes world/vehicle/engine/<car>.glb and its two pictures <car>.ktx, <car>-relief.ktx, "-low" for
phones. --look only renders the model from the front, without baking. --shape writes the shapes again and leaves the pictures. --keep folder also leaves the .blend and the 4096 px masters there.
Needs bpy, numpy, pillow and, on the PATH, toktx.

Metres, x to the front, y to the left, z up. The parts are "soups" as in cardetail.py. Each has a material (see MATS) and a share: 0 is
bolted to the body, 1 to the engine on its mounts, a hose goes from one to the other. The game moves them with it, see World/Bay.js.
Pictures: colour, with what it is in alpha (0 paint of the car, 0.5 anything else, 1 metal), and relief: slope, roughness, openness.
"""
import bpy, bmesh, json, math, os, struct, subprocess, sys, tempfile
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cars, cardetail
from cardetail import Soup, box, lathe, rod, tube, frame

TAU = math.tau
#        colour, metal, roughness, relief, grime
MATS = {
    'body': ('#b0b0b0', 0, .38, None, .5), 'under': ('#1a1a1b', 0, .8, 'grain', .5), 'iron': ('#3b3a38', .35, .72, 'cast', .9), 'teal': ('#1f4a50', .1, .55, 'cast', .9), 'alu': ('#a3a5a5', .85, .5, 'cast', .7), 'ribbed': ('#b9bbbb', .9, .38, 'cast', .45),
    'pipe': ('#c3c5c6', 1, .27, 'brushed', .25), 'steel': ('#8d8f90', .95, .38, 'brushed', .5), 'bright': ('#c6c6c2', 1, .28, None, .45), 'brass': ('#a27a30', .9, .4, 'grain', .75), 'plastic': ('#1d1e20', 0, .55, 'grain', .5), 'gloss': ('#121315', .1, .3, None, .5),
    'graphite': ('#2a2c2f', .05, .5, 'grain', .3), 'accent': ('#f0641a', 0, .4, None, .1), 'rubber': ('#161617', 0, .62, 'weave', .5), 'loom': ('#111112', 0, .55, None, .4), 'red': ('#b01c1c', 0, .4, None, .3), 'anodised': ('#9d1219', .75, .33, 'brushed', .25),
    'copper': ('#a4562c', .9, .4, 'wound', .3), 'bronze': ('#5e4a38', .7, .47, 'cast', .55), 'blue': ('#1b3a93', 0, .42, 'weave', .2), 'orange': ('#de4f16', 0, .42, 'weave', .2), 'bottle': ('#d6cfba', 0, .42, 'grain', .35), 'pink': ('#c9707f', 0, .35, None, .2),
    'green': ('#4d9a5a', 0, .35, None, .2), 'felt': ('#242322', 0, .97, 'felt', .25), 'core': ('#8f9293', .8, .5, 'fins', .5), 'foil': ('#b9bcbd', 1, .3, 'foil', .3), 'rust': ('#6b4636', .35, .85, 'cast', .7), 'yellow': ('#e0a80e', 0, .42, None, .2),
    'label': ('#c9c6ba', 0, .5, None, .3), 'filter': ('#4a1418', 0, .9, None, .4), 'hole': ('#050505', 0, 1, None, 0), 'belt': ('#131314', 0, .7, None, .2)
}
NAMES = list(MATS)
cardetail.STUFF.update({name: (f'#{i:02x}0000', 0, 0, 0, 0) for i, name in enumerate(NAMES)})

# "back" and "front" of the opening, half its width there, the wall behind the engine, "inner": from here in the arches leave room
CARS = {
    'ridge': dict(back=1.045, front=1.95, half=(.638, .632), wall=.93, inner=.40, open=61, name='ridge'),
    's70': dict(back=.80, front=1.745, half=(.592, .578), wall=.74, inner=.41, open=60, name='s70'),
    'runner': dict(back=.925, front=1.80, half=(.652, .594), mid=(1.5, .637), wall=.84, inner=.41, open=59, name='runner'),
    's79': dict(back=.80, front=1.735, half=(.592, .568), wall=.74, inner=.41, open=60, name='s79')
}

# ---- Shapes
def arr(*v): return np.array(v, float)
def spline(points, count):
    p = np.array(points, float)
    if len(p) == 2: return p[0] + (p[1] - p[0]) * np.linspace(0, 1, count)[:, None]
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]); t = np.linspace(0, 1, 20)[:, None]; out = []
    for i in range(1, len(q) - 2): a, b, c, d = q[i - 1:i + 3]; out.append((.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))[:-1])
    out = np.concatenate(out + [p[-1:]]); far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]); at = np.linspace(0, far[-1], count); return np.stack([np.interp(at, far, out[:, k]) for k in range(3)], 1)

def round_(points, r, n=3):
    """ The corners of a line around, each with an arc """
    p = [np.array(q, float) for q in points]; out = []; rs = r if hasattr(r, '__len__') else [r] * len(p)
    for i, q in enumerate(p):
        a, b = p[i - 1] - q, p[(i + 1) % len(p)] - q; la, lb = np.linalg.norm(a), np.linalg.norm(b); k = min(rs[i], la * .48, lb * .48)
        if k < 1e-5: out.append(q); continue
        for t in np.linspace(0, 1, n + 1): out.append((1 - t) ** 2 * (q + a / la * k) + 2 * t * (1 - t) * q + t * t * (q + b / lb * k))
    return np.array(out)
def rect(w, d, r=0, n=3, at=(0, 0)): return round_([(at[0] - w / 2, at[1] - d / 2), (at[0] + w / 2, at[1] - d / 2), (at[0] + w / 2, at[1] + d / 2), (at[0] - w / 2, at[1] + d / 2)], r, n) if r else arr((at[0] - w / 2, at[1] - d / 2), (at[0] + w / 2, at[1] - d / 2), (at[0] + w / 2, at[1] + d / 2), (at[0] - w / 2, at[1] + d / 2))
def ring(r, n=20): a = np.arange(n) / n * TAU; return np.stack([np.cos(a) * r, np.sin(a) * r], 1)

def slab(s, stuff, points, z0, z1, bevel=.004, m=None, seg=2, bottom=False, taper=0, top=None):
    """ A flat shape with a round edge above. "taper": how far the walls lean in, "m" turns z into another way """
    q = np.array(points, float); area = np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]); q = q if area > 0 else q[::-1]; n = len(q)
    d = np.roll(q, -1, 0) - q; d /= np.maximum(1e-9, np.linalg.norm(d, axis=1))[:, None]; side = np.stack([d[:, 1], -d[:, 0]], 1); before = np.roll(side, 1, 0); mid = side + before; mid /= np.maximum(1e-9, np.linalg.norm(mid, axis=1))[:, None]; miter = mid / np.maximum(.35, (mid * side).sum(1))[:, None]
    soft = (side * before).sum(1) > math.cos(.75); m = m or Matrix.Identity(4); w = Soup(); bevel = min(bevel, abs(z1 - z0) * .9)
    rows = [(0, z0, 0)] + [(taper + bevel * (1 - math.cos(a)), z1 - bevel + bevel * math.sin(a), a) for a in np.linspace(0, math.pi / 2, seg + 1)] if bevel else [(0, z0, 0), (taper, z1, 0)]
    P = [np.concatenate([q - miter * o, np.full((n, 1), z)], 1) for o, z, _ in rows]; nxt = lambda a: np.roll(a, -1, 0)
    for i in range(len(rows) - 1):
        a0, a1 = rows[i][2], rows[i + 1][2]; up = lambda v, a: np.concatenate([v * math.cos(a), np.full((n, 1), math.sin(a) + .0)], 1); n0 = np.where(soft[:, None], mid, side); n1 = np.where(nxt(soft)[:, None], nxt(mid), side)
        w.quads(P[i], nxt(P[i]), nxt(P[i + 1]), P[i + 1], stuff, (up(n0, a0), up(n1, a0), up(n1, a1), up(n0, a1)))
    for z, ringp, way, on in ((1, P[-1], 1, True), (0, P[0], -1, bottom)):
        if on: t = np.array(tessellate_polygon([[Vector(v) for v in ringp]])); w.add(ringp[t], top or stuff if way > 0 else stuff, np.tile([0, 0, way], (len(t) * 3, 1)))
    return s.put(w, m)

def to(at, way=(0, 0, 1), turn=(1, 0, 0)):
    """ z becomes "way", x the nearest to "turn" """
    z = Vector(way).normalized(); x = Vector(turn); x = (x - z * x.dot(z)); x = x.normalized() if x.length > 1e-4 else z.orthogonal().normalized(); y = z.cross(x); return Matrix.Translation(at) @ Matrix((x, y, z)).transposed().to_4x4()

def bolt(s, at, way=(0, 0, 1), r=.0055, stuff='bright'):
    m = to(at, way); slab(s, stuff, ring(r * 1.5, 12), 0, .0014, .0005, m, 1); slab(s, stuff, ring(r, 6), .0012, .0012 + r * .85, r * .18, m, 1)
def bolts(s, points, way=(0, 0, 1), r=.0055, stuff='bright'): [bolt(s, p, way, r, stuff) for p in points]
def clamp(s, at, way, r, stuff='bright', w=.009):
    f = frame(at, np.array(at) + np.array(way)); lathe(s, stuff, [(-w / 2, r), (-w / 2, r + .0022), (w / 2, r + .0022), (w / 2, r)], 24, f, smooth=.4); box(s, stuff, f @ Vector((0, 0, r + .005)), (w * .9, .013, .007), f, .0012)
def hose(s, points, r, stuff='rubber', ends=(1, 1), n=None, count=14, grip='bright', r2=None, corrugated=0):
    """ "ends": a clamp at each """
    long = np.linalg.norm(np.diff(np.array(points, float), axis=0), axis=1).sum(); p = spline(points, n or max(8, int(long / max(.012, r * .55)))); rs = np.interp(np.linspace(0, 1, len(p)), [0, 1], [r, r2 or r])
    if corrugated: rs = rs * (1 + corrugated * np.cos(np.arange(len(p)) * math.pi))
    d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; u = np.cross(d[0], [0, 0, 1] if abs(d[0][2]) < .9 else [1, 0, 0]); a = np.arange(count + 1) / count * TAU; R, N = [], []
    for q, t, k in zip(p, d, rs): u = u - t * (u @ t); u /= np.linalg.norm(u); v = np.cross(t, u); w = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v; R.append(q + w * k); N.append(w)
    R, N = np.array(R), np.array(N)
    s.quads(R[:-1, :-1].reshape(-1, 3), R[1:, :-1].reshape(-1, 3), R[1:, 1:].reshape(-1, 3), R[:-1, 1:].reshape(-1, 3), stuff, tuple(x.reshape(-1, 3) for x in (N[:-1, :-1], N[1:, :-1], N[1:, 1:], N[:-1, 1:])))
    for i, w, e in ((0, -1, 0), (-1, 1, 1)):
        s.add(np.stack([np.tile(p[i], (count, 1)), R[i][:-1], R[i][1:]], 1), stuff, np.tile(d[i] * w, (count * 3, 1)))
        if ends[e]: k = 1 if i == 0 else -2; clamp(s, p[k] if r < .02 else p[i] - d[i] * w * .012, d[i], rs[i], grip, .006 if r < .012 else .010)
def loom(s, points, r=.0085, clips=2, stuff='loom'):
    long = np.linalg.norm(np.diff(np.array(points, float), axis=0), axis=1).sum(); n = int(long / .0055) | 1; hose(s, points, r, stuff, (0, 0), n=n, count=8, corrugated=.09); p = spline(points, 60)
    for k in np.linspace(0, 1, clips + 2)[1:-1]: i = int(k * 58); clamp(s, p[i], p[i + 1] - p[i], r * 1.05, 'steel', .010)
def wire(s, points, r=.003, stuff='loom'): hose(s, points, r, stuff, (0, 0), count=6)
def cap(s, at, r, h, stuff='plastic', way=(0, 0, 1), n=18):
    a = np.arange(n * 2) / (n * 2) * TAU; k = np.where(np.arange(n * 2) % 2, r, r * .93); m = to(at, way); slab(s, stuff, np.stack([np.cos(a) * k, np.sin(a) * k], 1), 0, h, h * .16, m, 1); slab(s, stuff, rect(r * 1.25, r * .32, r * .1, 2), h, h * 1.22, .0015, m, 1)
def bottle(s, at, size, level, fluid, m_=None, lid=.021, neck=(0, 0), ribs=1):
    """ Milky: the fluid shines through up to its level """
    x, y, z = size; m = to(at, turn=m_ or (1, 0, 0)); p = rect(x, y, min(x, y) * .28, 5); h = z * level
    slab(s, fluid, p, 0, h, .0005, m, 1, bottom=True); slab(s, 'bottle', p, h, z, min(x, y) * .2, m, 4)
    slab(s, 'bottle', rect(x + .008, y + .008, min(x, y) * .3, 5), z * .56, z * .56 + .006, .002, m, 1, bottom=True)
    for k in range(ribs): t = (k + 1) / (ribs + 1) - .5; box(s, 'bottle', m @ Vector((t * x, 0, z * .5)), (.006, y + .006, z * .86), m, .002)
    n = m @ Vector((*neck, z)); slab(s, 'bottle', ring(lid * .85, 18), -.004, .012, .001, to(n), 1); cap(s, n + Vector((0, 0, .010)), lid, .022); box(s, 'steel', m @ Vector((-x / 2 - .006, 0, z * .3)), (.010, .03, .022), m, .002)
def battery(s, at, size=(.17, .23, .165), turn=(1, 0, 0), strap=True, red='red'):
    m = to(at, turn=turn); x, y, z = size; slab(s, 'plastic', rect(x, y, .008), 0, z * .82, .003, m); slab(s, 'gloss', rect(x + .006, y + .006, .009), z * .82, z, .005, m); box(s, 'label', m @ Vector((-.03, 0, z + .0005)), (.04, .09, .001), m)
    for k, c in ((1, red), (-1, 'plastic')): q = m @ Vector((x * .3, k * y * .36, z)); rod(s, 'steel', q, q + Vector((0, 0, .016)), .008, 12); slab(s, c, rect(.036, .03, .007), .004, .024, .005, to(q)); 
    for k in np.linspace(-.3, .3, 6): slab(s, 'plastic', ring(.0085, 12), z, z + .003, .001, m @ Matrix.Translation((-x * .28, k * y, 0)), 1)
    if strap: slab(s, 'gloss', rect(.024, y + .02, .004), z, z + .006, .002, m); [rod(s, 'bright', m @ Vector((0, k * (y / 2 + .012), .02)), m @ Vector((0, k * (y / 2 + .012), z + .018)), .003, 8) for k in (1, -1)]; [bolt(s, m @ Vector((0, k * (y / 2 + .004), z + .006))) for k in (1, -1)]
    return m
def booster(s, x, y, z, r=.115, reservoir=(.075, .06)):
    """ On the wall, with the cylinder of the brakes in front of it and its bottle above """
    f = frame((x, y, z), (x + 1, y, z)); lathe(s, 'gloss', [(0, r * .9), (.02, r), (.048, r), (.05, r * 1.035), (.058, r * 1.035), (.06, r * .99), (.085, r * .9), (.105, r * .62), (.112, r * .34), (.125, r * .3)], 40, f, smooth=.9, ends=True)
    lathe(s, 'alu', [(.12, .034), (.128, .034), (.13, .021), (.225, .020), (.229, .015)], 20, f, ends=True); q = (x + .165, y, z + .02); bottle(s, q, (.10, reservoir[0], .062), .55, 'bottle', lid=.022, ribs=0)
    for k in (.15, .20): rod(s, 'alu', (x + k, y, z), (x + k, y - .032, z), .0075, 8); wire(s, [(x + k, y - .03, z), (x + k + .01, y - .055, z - .01), (x + k + .02, y - .07, z - .09), (x + .02, y - .10, z - .15)], .0032, 'steel')
    [bolt(s, (x + .124, y + a, z + b), (1, 0, 0), .004) for a, b in ((.026, 0), (-.026, 0))]; hose(s, [(x + .05, y - r * .6, z + r * .7), (x + .06, y - r * .9, z + r), (x + .05, y - r * 1.8, z + r * .75)], .008, ends=(1, 0))

def grille(s, x, y0, y1, z0, z1, tank='brass', deep=.045, crossflow=False, lid=True, neck=True, cy=0):
    """ The radiator """
    mid, wide = (y0 + y1) / 2, y1 - y0; box(s, 'core', (x, mid, (z0 + z1) / 2), (deep * .7, wide - .03, z1 - z0 - .03))
    if tank == 'brass':
        w = Soup(); prof = round_([(-deep / 2, 0), (deep / 2, 0), (deep / 2, .035), (deep * .28, .056), (-deep * .28, .056), (-deep / 2, .035)], .012, 3); slab(w, tank, prof, 0, wide, .008, None, 2, bottom=True); s.put(w, Matrix.Translation((x, y0, z1 - .01)) @ Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
        for k in (.2, .5, .8): box(s, tank, (x, y0 + wide * k, z1 + .02), (deep + .004, .008, .05), None, .002)
        slab(s, tank, rect(deep + .014, wide + .006, .004), z1 - .016, z1 - .006, .002, Matrix.Translation((x, mid, 0)))
    else: slab(s, tank, rect(deep, wide, .008), z1 - .03, z1 + .024, .008, Matrix.Translation((x, mid, 0))); [box(s, tank, (x, y0 + wide * (k + .5) / 14, z1 + .003), (deep + .006, .007, .04), None, .002) for k in range(14)]
    if lid: q = (x, cy, z1 + (.045 if tank == 'brass' else .024)); lathe(s, 'steel', [(0, .02), (.012, .02)], 20, frame(q, (q[0], q[1], q[2] + 1)), ends=True); slab(s, 'steel', round_([(-.036, -.011), (-.02, -.024), (.02, -.024), (.036, -.011), (.036, .011), (.02, .024), (-.02, .024), (-.036, .011)], .008), .010, .017, .003, to(q, turn=(0, 1, 0))); slab(s, 'steel', ring(.013, 16), .017, .022, .002, to(q))
    for y in (y0, y1): w = 1 if y == y1 else -1; box(s, 'gloss', (x, y + w * .012, z1 - .06), (.05, .024, .12), None, .003); bolts(s, [(x, y + w * .024, z1 - .03), (x, y + w * .024, z1 - .09)], (0, w, 0))
def alternator(s, x, y, z, r=.062, long=.105):
    """ Its pulley is a part of its own. Air goes in between the ribs, there is copper behind """
    f = frame((x, y, z), (x + 1, y, z)); lathe(s, 'copper', [(-long * .75, r * .80), (-long * .1, r * .80)], 28, f)
    lathe(s, 'alu', [(-long, r * .4), (-long, r * .86), (-long * .93, r), (-long * .72, r), (-long * .7, r * .82)], 32, f, ends=True); lathe(s, 'alu', [(-long * .16, r * .82), (-long * .15, r), (-long * .05, r), (0, r * .9), (.004, r * .72), (.004, r * .3), (.018, r * .26)], 32, f, ends=True); lathe(s, 'iron', [(-long * .56, r * .82), (-long * .56, r * .97), (-long * .3, r * .97), (-long * .3, r * .82)], 32, f)
    for i in range(18): a = i / 18 * TAU; c, n = math.cos(a), math.sin(a); m = to((x, y + c * r * .92, z + n * r * .92), (0, c, n), (1, 0, 0)); box(s, 'alu', m @ Vector((-long * .64, 0, 0)), (long * .16, .006, r * .13), m); box(s, 'alu', m @ Vector((-long * .22, 0, 0)), (long * .16, .006, r * .13), m)
    for i in range(10): a = i / 10 * TAU + .2; c, n = math.cos(a), math.sin(a); m = to((x + .004, y + c * r * .55, z + n * r * .55), (1, 0, 0), (0, c, n)); slab(s, 'hole', rect(r * .26, r * .13, .003), 0, .0012, .0003, m, 1)
    for a in (.6, 3.4): c, n = math.cos(a), math.sin(a); box(s, 'alu', (x - .02, y + c * r * 1.14, z + n * r * 1.14), (.03, .026, .026), None, .005); bolt(s, (x - .004, y + c * r * 1.14, z + n * r * 1.14), (1, 0, 0), .006)
    rod(s, 'red', (x - long, y - .02, z + .02), (x - long - .012, y - .02, z + .02), .008, 10); wire(s, [(x - long - .01, y - .02, z + .02), (x - long - .05, y - .05, z + .05), (x - long - .10, y - .10, z + .02)], .005, 'red')
def pulley(s, r, wide=.024, grooves=5, stuff='gloss', holes=0, dish=.6):
    """ Around x, its middle in the origin """
    e = [(-wide / 2, r * .3), (-wide / 2, r), (-wide / 2 + .002, r + .002)]
    for i in range(grooves): a, b = (-wide / 2 + .003 + (wide - .006) * (i + k) / grooves for k in (0, .5)); e += [(a, r), (b, r - .0028)]
    e += [(wide / 2 - .003, r), (wide / 2 - .002, r + .002), (wide / 2, r), (wide / 2, r * .86), (wide / 2 - .008, r * .82), (wide / 2 - .008, r * .36), (wide / 2 + .004, r * .33), (wide / 2 + .004, .001)]
    lathe(s, stuff, e, 36, smooth=.45); bolt(s, (wide / 2 + .004, 0, 0), (1, 0, 0), min(.011, r * .3)); f = wide / 2 - .008
    for i in range(holes): a = i / holes * TAU; slab(s, 'hole', ring(r * .11, 12), 0, .0008, .0002, to((f, math.cos(a) * r * .6, math.sin(a) * r * .6), (1, 0, 0)), 1)
    # So that one sees it turn
    box(s, 'label', (f + .0006, 0, r * .72), (.0008, .004, r * .16))
def fan(s, r, blades=7, stuff='plastic', wide=.05, hub=.27):
    lathe(s, stuff, [(-.02, r * hub), (.014, r * hub), (.02, r * hub * .9), (.022, r * hub * .5), (.022, .001)], 30, smooth=.5); [box(s, stuff, (.02, math.cos(a) * r * hub * .72, math.sin(a) * r * hub * .72), (.008, .01, .01), Matrix.Rotation(a, 4, 'X'), .001) for a in np.arange(6) / 6 * TAU]
    for i in range(blades):
        t = np.linspace(0, 1, 9); a0 = i / blades * TAU; rows = []
        for k in t:
            rr = r * (hub * .96 + (1 - hub * .96) * k); w = .30 * r * (1 + .5 * k); lean = .75 - .33 * k; a = a0 + .30 * k ** 2; u = np.linspace(-.5, .5, 5); x = -np.sin(lean) * u * w * .7 + .10 * w * (4 * u * u - 1) * .5; b = a + np.cos(lean) * u * w / rr; rows.append(np.stack([x, np.cos(b) * rr, np.sin(b) * rr], 1))
        P = np.array(rows); du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0); N = np.cross(du, dv); N /= np.linalg.norm(N, axis=2)[..., None]
        for w in (1, -1): Q = P + N * w * .0014; q = lambda a: a.reshape(-1, 3); s.quads(q(Q[:-1, :-1]), q(Q[1:, :-1]), q(Q[1:, 1:]), q(Q[:-1, 1:]), stuff, tuple(q(N * w) for N in (N[:-1, :-1], N[1:, :-1], N[1:, 1:], N[:-1, 1:])))
def shroud(s, x, y, z, r, y0, y1, z0, z1, stuff='plastic', deep=.05):
    """ A plate with a round hole behind the radiator, and a ring around the fan """
    n = 48; a = np.arange(n + 1) / n * TAU; inner = np.stack([np.full(n + 1, x), y + np.cos(a) * r, z + np.sin(a) * r], 1); k = 1 / np.maximum(np.abs(np.cos(a)) / np.where(np.cos(a) > 0, y1 - y, y - y0), np.abs(np.sin(a)) / np.where(np.sin(a) > 0, z1 - z, z - z0)); outer = np.stack([np.full(n + 1, x + .02), y + np.cos(a) * k, z + np.sin(a) * k], 1)
    s.quads(inner[:-1], outer[:-1], outer[1:], inner[1:], stuff); s.quads(inner[:-1] - [.003, 0, 0], outer[:-1] - [.003, 0, 0], outer[1:] - [.003, 0, 0], inner[1:] - [.003, 0, 0], stuff, tuple(np.tile([-1., 0, 0], (n, 1)) for _ in range(4))); lathe(s, stuff, [(-deep, r + .003), (0, r + .003), (0, r), (-deep, r), (-deep, r + .003)], n, frame((x, y, z), (x + 1, y, z)), smooth=.3)
def belt(rounds, wide, thick=.004):
    """ A loop around the outside of pulleys [y, z, r, side], in their order against the clock. "side" -1: its back runs over that one. Gives the middle line and its way from the start """
    C = [np.array(q[:2], float) for q in rounds]; R = [q[2] + thick / 2 for q in rounds]; W = [q[3] for q in rounds]; n = len(C); line = []; ins, outs = [None] * n, [None] * n
    for i in range(n):
        j = (i + 1) % n; d = C[j] - C[i]; L = np.linalg.norm(d); d /= L; p = arr(d[1], -d[0]); k = (R[i] * W[i] - R[j] * W[j]) / L; c = math.sqrt(max(0, 1 - k * k)); v = d * k + p * c; outs[i] = C[i] + v * R[i] * W[i]; ins[j] = C[j] + v * R[j] * W[j]
    for i in range(n):
        a0, a1 = (math.atan2(*(q - C[i])[::-1]) for q in (ins[i], outs[i])); turn = (a1 - a0) * W[i] % TAU; line += [C[i] + R[i] * arr(math.cos(a0 + W[i] * turn * t), math.sin(a0 + W[i] * turn * t)) for t in np.linspace(0, 1, max(2, int(turn * 9)))]
        a, b = outs[i], ins[(i + 1) % n]; m = max(2, int(np.linalg.norm(b - a) / .03)); line += [a + (b - a) * t for t in np.linspace(0, 1, m + 1)[1:-1]]
    q = np.array(line + line[:1]); keep = np.concatenate([[True], np.linalg.norm(np.diff(q, axis=0), axis=1) > 1e-5]); q = q[keep]; return q, np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
def turbo(s, x, y, z, r=.062, heat=True, way=1):
    """ The cold side in front, the hot one behind it, both snails around x """
    def snail(at, k, stuff, r0, thin, out, turn):
        a = np.linspace(0, 1, 34); p = np.stack([np.full(34, at), y + way * np.cos(a * TAU * .97 + turn) * k * (1 + .12 * a), z + np.sin(a * TAU * .97 + turn) * k * (1 + .12 * a)], 1); hose(s, p, r0 * thin, stuff, (0, 0), n=34, count=14, r2=r0); return p
        
    f = frame((x, y, z), (x + 1, y, z)); p = snail(x, r * .82, 'alu', r * .40, .45, 0, -.4); lathe(s, 'alu', [(-r * .42, r * .5), (-r * .40, r * .8), (r * .30, r * .72), (r * .42, r * .52), (r * .8, r * .5), (r * .82, r * .44), (r * .3, r * .3), (0, r * .1)], 32, f, smooth=.8)
    lathe(s, 'iron', [(-r * 1.0, r * .32), (-r * .42, r * .36)], 20, f); lathe(s, 'steel', [(-r * .98, r * .86), (-r * .84, r * .86)], 28, f, ends=True); bolts(s, [(x - r * .40, y + math.cos(a) * r * .66, z + math.sin(a) * r * .66) for a in np.arange(6) / 6 * TAU], (1, 0, 0), .004)
    q = snail(x - r * 1.5, r * .74, 'rust', r * .42, .5, 0, 2.2); lathe(s, 'rust', [(-r * 1.95, r * .5), (-r * 1.9, r * .74), (-r * 1.05, r * .74), (-r * 1.0, r * .5)], 28, f, ends=True); lathe(s, 'rust', [(-r * 2.3, r * .45), (-r * 1.9, r * .5)], 24, f, ends=True)
    # The little can that opens the gate
    c = (x - r * .2, y + way * r * 1.35, z + r * .2); lathe(s, 'steel', [(0, .020), (.004, .023), (.012, .023), (.013, .025), (.016, .025), (.017, .021), (.026, .015)], 22, frame(c, (c[0] + 1, c[1], c[2])), ends=True); rod(s, 'bright', c, (c[0] - r * 1.3, c[1], c[2] - .01), .003, 8)
    return p[-1], q[-1]
def cover(s, stuff, x0, x1, y, z, wide, high, ribs=5, bevel=.016, cap_at=None, bolts_=4, flange=.012, seams=0):
    """ Of the valves: a pan upside down with ribs along it """
    mid, long = (x0 + x1) / 2, x1 - x0; m = Matrix.Translation((mid, y, z)); slab(s, stuff, rect(long + flange * 2, wide + flange * 2, .022, 5), 0, .008, .003, m); slab(s, stuff, rect(long, wide, .024, 6), .006, high, bevel, m, 4, taper=.006)
    for k in range(ribs): slab(s, stuff, rect(long - .06, wide * .068, wide * .03, 3), high - .001, high + .0045, .002, m @ Matrix.Translation((0, (k - (ribs - 1) / 2) * wide * .125, 0)), 2)
    for k in range(seams): slab(s, stuff, rect(.012, wide * .30, .005), high * .35, high + .002, .003, m @ Matrix.Translation(((k + .5) / seams * long - long / 2, wide * .33, 0)))
    for k in np.linspace(-1, 1, bolts_):
        for w in (1, -1): bolt(s, m @ Vector((k * (long / 2 - .012), w * (wide / 2 + flange * .45), .008)), r=.0055)
    if cap_at is not None: q = m @ Vector((cap_at, 0, high)); lathe(s, stuff, [(0, .032), (.009, .029)], 24, to(q) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'), ends=True); cap(s, q + Vector((0, 0, .007)), .029, .018)
def block(s, stuff, head, x0, x1, y, wide, z0, z1, z2, cylinders):
    """ The cast block, the head on it, the sump, plugs and webs on both sides, all with the mounts it stands on """
    mid, long = (x0 + x1) / 2, x1 - x0; m = Matrix.Translation((mid, y, 0)); slab(s, stuff, rect(long, wide, .02), z0, z1, .008, m); slab(s, head, rect(long + .006, wide * .86, .016), z1, z2, .006, m); slab(s, 'steel', rect(long + .01, wide * .9, .014), z1 - .001, z1 + .003, .0005, m, 1)
    slab(s, 'gloss', rect(long * .96, wide * .92, .03), z0 - .10, z0, .004, m)
    for w in (1, -1):
        for i in range(cylinders):
            x = x0 + (i + .5) / cylinders * long; slab(s, stuff, ring(.021, 20), 0, .005, .002, to((x, y + w * wide / 2, z1 - .06), (0, w, 0))); slab(s, 'steel', ring(.014, 18), .004, .0055, .001, to((x, y + w * wide / 2, z1 - .06), (0, w, 0)), 1)
            box(s, stuff, (x + long / cylinders / 2 - .001, y + w * (wide / 2 + .003), (z0 + z1) / 2), (.012, .012, (z1 - z0) * .86), None, .004) if i < cylinders - 1 else None; bolt(s, (x, y + w * (wide * .43 - .009), z2 - .0005))
        # Rubber between a bracket on the block and one on the frame
        q = arr(mid - .02, y + w * (wide / 2 + .045), z0 + .05); box(s, 'iron', q - [0, w * .025, -.02], (.09, .06, .014), Matrix.Rotation(w * -.35, 4, 'X'), .003); slab(s, 'rubber', ring(.03, 20), -.045, 0, .008, to(q)); slab(s, 'gloss', rect(.10, .075, .01), -.055, -.045, .002, to(q)); bolt(s, q + [0, 0, .012], r=.008)
def injectors(s, x0, x1, count, y, z, side, pump=None, rail=None, tall=.045):
    """ One in each cylinder with its own formed line, to a pump or to a rail """
    for i in range(count):
        x = x0 + (i + .5) / count * (x1 - x0); lathe(s, 'steel', [(0, .010), (.012, .010), (.013, .0075), (tall - .012, .0075), (tall - .011, .0095), (tall, .0095)], 14, to((x, y, z)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'), ends=True); slab(s, 'bright', ring(.0095, 6), tall * .5, tall * .72, .001, to((x, y, z)), 1); top = arr(x, y, z + tall)
        if pump is not None:
            e = arr(pump[0] + (i - (count - 1) / 2) * .021, pump[1], pump[2]); b = top + [0, side * .012, .022 + .006 * (i % 2)]; wire(s, [top, top + [0, side * .002, .014], b, (b + e) / 2 + [.012 * (i % 2), 0, .028], e + [0, 0, .035], e], .0032, 'bright'); slab(s, 'bright', ring(.0068, 6), -.006, .010, .001, to(e), 1); slab(s, 'bright', ring(.0068, 6), -.004, .008, .001, to(top), 1)
        if rail is not None:
            e = arr(x + .012, rail[0], rail[1]); wire(s, [top, top + [0, side * .004, .013], (top + e) / 2 + [.008, 0, .022], e + [0, 0, .018], e], .0032, 'bright'); [slab(s, 'bright', ring(.0068, 6), -.004, .008, .001, to(v), 1) for v in (e, top)]
    if rail is not None: rod(s, 'steel', (x0 - .01, rail[0], rail[1] - .008), (x1 + .02, rail[0], rail[1] - .008), .011, 16); [slab(s, 'bright', ring(.013, 6), 0, .014, .002, to((x, rail[0], rail[1] - .008), (w, 0, 0))) for x, w in ((x0 - .012, -1), (x1 + .018, 1))]
def core(s, m, long, wide, high, stuff='core', rows=11):
    """ Of an intercooler: rows of tubes with air between them """
    box(s, 'hole', m @ Vector((0, 0, high / 2)), (long * .98, wide * .98, high * .8), m)
    for i in range(rows): w = (i + .5) / rows - .5; box(s, 'steel', m @ Vector((0, w * wide, high / 2)), (long, wide / rows * .42, high), m, .001); 
    for i in range(rows - 1): w = (i + 1) / rows - .5; box(s, 'core', m @ Vector((0, w * wide, high / 2 - .004)), (long, wide / rows * .5, high * .86), m)

# ---- The bonnet, out of the body
def seen_top(skin, a): q = skin[..., :3].reshape(-1, 3); return float(np.median(q[(q[:, 0] < a + .05) & (np.abs(q[:, 1]) < .4), 2]))
class Bonnet:
    def __init__(self, car):
        body = cars.load(f'{cars.ROOT}/world/vehicle/{car}-studio.glb')['body']; o = np.asarray(body[3]).reshape(-1, 3); self.k = k = CARS[car]
        rows = np.concatenate([body[0], body[1], body[2], o[..., None]], 2); a, b = k['back'], k['front']; h0, h1 = k['half']; mid = [k['mid']] if 'mid' in k else []; right = [(a, h0), *mid, (b, h1)]
        self.line = np.array([(x, -y) for x, y in right] + [(x, y) for x, y in right[::-1]]); self.half = lambda x: np.interp(x, [q[0] for q in right], [q[1] for q in right])
        inside, outside = rows, []
        for i in range(len(self.line)):
            p, q = self.line[i], self.line[(i + 1) % len(self.line)]; d = q - p; n = arr(-d[1], d[0]) / np.linalg.norm(d); inside, out = self.cut(inside, n, n @ p); outside.append(out)
        tree = BVHTree.FromPolygons(rows[..., :3].reshape(-1, 3).tolist(), np.arange(len(rows) * 3).reshape(-1, 3).tolist()); mid = inside[..., :3].mean(1); way = inside[..., 3:6].mean(1); way /= np.maximum(1e-9, np.linalg.norm(way, axis=1))[:, None]; seen = np.zeros(len(inside), bool)
        for i in range(len(inside)):
            if mid[i, 2] < 1.1: continue
            for d in ((0, 0, 1), (.7, 0, .7), (-.7, 0, .7), (0, .7, .7), (0, -.7, .7)):
                if np.dot(d, way[i]) > .02 and tree.ray_cast(Vector(mid[i] + way[i] * .002), Vector(d))[0] is None: seen[i] = True; break
        self.skin = inside[seen]; low = inside[~seen]; self.shell = np.concatenate(outside + [low[low[..., 2].max(1) < .6]])
        # What stood under the cowl, where one now looks in
        m = self.shell[..., :3].mean(1); self.shell = self.shell[~((m[:, 0] > k['wall'] - .02) & (m[:, 0] < a + .004) & (np.abs(m[:, 1]) < h0 - .02) & (m[:, 2] > .46) & (m[:, 2] < seen_top(self.skin, a) + .02))]
        self.tree = BVHTree.FromPolygons(self.skin[..., :3].reshape(-1, 3).tolist(), np.arange(len(self.skin) * 3).reshape(-1, 3).tolist())
        # The sheet without the scoops on it: from its edges, as a soft bow
        pts = [(x, y) for x in np.linspace(a + .02, b - .02, 24) for y in (-self.half(x) + .03, -self.half(x) + .08, self.half(x) - .08, self.half(x) - .03)] + [(x, y) for x in (a + .02, a + .05, b - .03) for y in np.linspace(-.5, .5, 15)]
        q = np.array([(x, y, z) for x, y in pts for z in [self.top(x, y)] if z]); f = lambda x, y: np.stack([np.ones_like(x), x, y * y, x * x, x * y * y, x ** 3], -1); c = np.linalg.lstsq(f(q[:, 0], q[:, 1]), q[:, 2], rcond=None)[0]; self.sheet = lambda x, y: f(np.asarray(x, float), np.asarray(y, float)) @ c
        self.hinge = arr(a + .015, 0, float(self.sheet(a + .02, .4)) - .035)
    @staticmethod
    def cut(rows, n, d):
        """ Triangles on the side of a wall where n looks, and the others. Those on it are divided """
        far = rows[..., 0] * n[0] + rows[..., 1] * n[1] - d; all_in, all_out = (far >= -1e-6).all(1), (far <= 1e-6).all(1) & ~(far >= -1e-6).all(1); ins, outs = [], []
        for t, f in zip(rows[~all_in & ~all_out], far[~all_in & ~all_out]):
            A, B = [], []
            for i in range(3):
                j = (i + 1) % 3; (A if f[i] >= 0 else B).append(t[i])
                if (f[i] >= 0) != (f[j] >= 0): m = t[i] + (t[j] - t[i]) * f[i] / (f[i] - f[j]); A.append(m); B.append(m)
            for poly, out in ((A, ins), (B, outs)): out += [np.stack([poly[0], poly[i], poly[i + 1]]) for i in range(1, len(poly) - 1)]
        pack = lambda whole, parts: np.concatenate([whole, np.array(parts)]) if parts else whole
        return pack(rows[all_in], ins), pack(rows[all_out], outs)
    def top(self, x, y): h = self.tree.ray_cast(Vector((x, y, 2.5)), Vector((0, 0, -1)))[0]; return h.z if h else None
    def under(self, x, y, d):
        """ Below the sheet, and never through it """
        z = float(self.sheet(x, y)) - d; t = self.top(x, y); return min(z, t - .006) if t else z
    def edge(self, n=40):
        """ Around the opening """
        out = []; L = self.line
        for i in range(len(L)): out += [L[i] + (L[(i + 1) % len(L)] - L[i]) * t for t in np.arange(n) / n]
        return np.array(out)

def inner_panel(s, b, pad, duct=None):
    """ The other side of the bonnet: a frame pressed into the sheet, a mat against noise, clips and the hook of the lock """
    k = b.k; nu, nv = 74, 90; x = np.linspace(k['back'] + .006, k['front'] - .006, nu); v = np.linspace(-1, 1, nv); X = np.repeat(x[:, None], nv, 1); Y = v[None] * (b.half(x)[:, None] - .006); smooth = lambda a, b_, t: (lambda q: q * q * (3 - 2 * q))(np.clip((t - a) / (b_ - a), 0, 1))
    U = (X - x[0]) / (x[-1] - x[0]); rim = np.minimum.reduce([X - x[0], (x[-1] - X) * 1.0, b.half(X) - np.abs(Y)]); ribs = 1 - smooth(.055, .085, rim); wave = lambda d, w: 1 - smooth(w, w + .022, np.abs(d))
    for d, w in ((np.abs(Y) - .50 * b.half(X), .022), (np.abs(Y) - (.62 - .5 * U), .020), (U - .22, .028)): ribs = np.maximum(ribs, wave(d, w))
    deep = .006 + .024 * ribs; edge = smooth(0, .012, rim); Z = np.array([[b.under(X[i, j], Y[i, j], 0) for j in range(nv)] for i in range(nu)]) - (.004 + deep * edge); P = np.stack([X, Y, Z], 2)
    def sheet(P, stuff, keep=None):
        n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); n *= -np.sign(n[..., 2:]); n /= np.linalg.norm(n, axis=2)[..., None]; g = (slice(None, -1), slice(1, None)); m = np.ones((P.shape[0] - 1, P.shape[1] - 1), bool) if keep is None else keep[:-1, :-1] & keep[1:, 1:] & keep[1:, :-1] & keep[:-1, 1:]; pick = lambda a, i, j: a[g[i], g[j]][m]
        s.quads(pick(P, 0, 0), pick(P, 1, 0), pick(P, 1, 1), pick(P, 0, 1), stuff, (pick(n, 0, 0), pick(n, 1, 0), pick(n, 1, 1), pick(n, 0, 1)))
    sheet(P, 'body'); r = np.maximum(np.abs(U - (pad[0] + pad[1]) / 2) / ((pad[1] - pad[0]) / 2), np.abs(Y) / b.half(X) / pad[2]); keep = r < 1
    if duct is not None: keep &= ~((np.abs(X - duct[0]) < duct[2] / 2 + .012) & (np.abs(Y) < duct[3] / 2 + .012))
    Q = P.copy(); Q[..., 2] = np.minimum(P[..., 2], np.array([[b.under(X[i, j], Y[i, j], 0) for j in range(nv)] for i in range(nu)]) - .030) - .009 * smooth(1, .9, r) + .003 * np.cos(X * 60) * np.cos(Y * 45); sheet(Q, 'felt', keep)
    for u in (pad[0] + .05, (pad[0] + pad[1]) / 2, pad[1] - .05):
        for w in (-.86, -.45, 0, .45, .86):
            px = x[0] + u * (x[-1] - x[0]); py = w * pad[2] * b.half(px)
            if duct is None or abs(px - duct[0]) > duct[2] / 2 + .03 or abs(py) > duct[3] / 2 + .03: i, j = int(round(u * (nu - 1))), int(round((py / b.half(px) + 1) / 2 * (nv - 1))); slab(s, 'plastic', ring(.013, 14), 0, .005, .003, to((px, py, Q[i, j, 2] + .001), (0, 0, -1)), 2)
    # Around it: the sheet is folded over
    e = b.edge(); c = e.mean(0); z = np.array([(b.top(*(q + (c - q) * .012)) or float(b.sheet(*q))) for q in e]); E0 = np.concatenate([e, z[:, None]], 1); E1 = np.concatenate([e + (c - e) * .008, (z - .013)[:, None]], 1); E2 = np.concatenate([e + (c - e) * .03, (z - .010)[:, None]], 1); nx = lambda a: np.roll(a, -1, 0)
    s.quads(E0, nx(E0), nx(E1), E1, 'body'); s.quads(E1, nx(E1), nx(E2), E2, 'body')
    q = arr(k['front'] - .055, 0, b.under(k['front'] - .055, 0, .032)); box(s, 'steel', q, (.05, .07, .004), None, .001); hose(s, [q + [0, -.018, 0], q + [.004, -.018, -.03], q + [.004, 0, -.042], q + [.004, .018, -.03], q + [0, .018, 0]], .0045, 'bright', (0, 0), count=8); bolts(s, [q + [0, w * .028, -.002] for w in (1, -1)], (0, 0, -1))
    for w in (1, -1):            # The arms it turns on
        h = b.hinge + [0, w * (b.half(k['back']) - .075), 0]; box(s, 'body', h + [.055, 0, -.002], (.12, .022, .006), Matrix.Rotation(.05, 4, 'Y'), .002); box(s, 'body', h + [.0, 0, 0], (.03, .008, .03), None, .003); bolts(s, [h + [t, 0, -.005] for t in (.045, .085)], (0, 0, -1), .006)
    if duct is not None:         # Down onto the cooler on the engine: a rubber frame and a tray
        cx, z0, dx, dy = duct; zt = b.under(cx, 0, .012); w = Soup(); outer, inn = rect(dx, dy, .025, 4), rect(dx * .86, dy * .9, .02, 4); lo = np.full((len(outer), 1), z0); hi = np.full((len(outer), 1), zt); O0, O1, I0, I1 = (np.concatenate([a + [cx, 0], h], 1) for a, h in ((outer, hi), (outer, lo), (inn, hi - .004), (inn, lo)))
        s.quads(O0, nx(O0), nx(O1), O1, 'rubber'); s.quads(I0, nx(I0), nx(I1), I1, 'plastic'); s.quads(O1, nx(O1), nx(I1), I1, 'rubber'); slab(s, 'plastic', inn + [cx, 0], -(zt - .003), -(zt - .006), .0005, Matrix.Scale(-1, 4, (0, 0, 1)), 1); bolts(s, [(cx + a * dx * .465, c * dy * .47, z0 - .0005) for a in (-1, 0, 1) for c in (-1, 0, 1) if a or c], (0, 0, -1), .004)

def room(s, b, towers=False, seal=True):
    """ What the opening looks into: gutter, inner wings over the wheels, the wall, the panel of the lock, the rails of the frame """
    k = b.k; e = b.edge(); c = e.mean(0); lift = lambda q: float(b.sheet(q[0], q[1])); z = np.array([(b.top(*(q + (c - q) * .012)) or lift(q)) for q in e]); nx = lambda a: np.roll(a, -1, 0); to_mid = c - e; to_mid /= np.linalg.norm(to_mid, axis=1)[:, None]; at = lambda d, h: np.concatenate([e + np.stack([np.sign(c[0] - e[:, 0]) * d * (np.abs(e[:, 1]) <= b.half(e[:, 0]) - .004), -np.sign(e[:, 1]) * d * (np.abs(e[:, 1]) > b.half(e[:, 0]) - .012)], 1), (z - h)[:, None]], 1)
    G = [at(-.0015, .001), at(-.0015, .034), at(.016, .040), at(.034, .040), at(.036, .060)]
    for p, q in zip(G, G[1:]): s.quads(p, nx(p), nx(q), q, 'body')
    if seal: g = at(.026, .034); step = max(1, len(g) // 90); p = np.concatenate([g[::step], g[:1]]); hose(s, p, .0075, 'rubber', (0, 0), n=len(p), count=8)
    x = np.linspace(k['wall'], k['front'] - .005, 40); inner = k['inner']
    for w in (1, -1):
        rows = []
        for q in x:
            h = float(b.half(np.clip(q, k['back'], k['front']))) - .034; top = lift((max(q, k['back']), h)) - .058; bow = .012 * math.cos((q - k['wall']) * 5); rows.append([(q, w * (h + .002), top), (q, w * (h - .004), top - .03), (q, w * (h - .012), 1.05), (q, w * (h - .05), 1.005 + bow), (q, w * (inner + .05), .985 + bow), (q, w * (inner + .012), .955), (q, w * inner, .90), (q, w * inner, .56)])
        P = np.array(rows); n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); n *= np.sign((n * (arr(1.3, 0, 1.5) - P)).sum(2))[..., None]; n /= np.maximum(1e-9, np.linalg.norm(n, axis=2))[..., None]; g = (slice(None, -1), slice(1, None)); f = lambda a, i, j: a[g[i], g[j]].reshape(-1, 3)
        for t, stuff in ((0, 'body'), (.003, 'under')): o = P - n * t; m = n if not t else -n; s.quads(f(o, 0, 0), f(o, 1, 0), f(o, 1, 1), f(o, 0, 1), stuff, tuple(f(m, i, j) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))))
        for q in np.arange(k['back'] + .06, k['front'] - .08, .115): h = float(b.half(q)); bolt(s, (q, w * (h - .026), lift((q, h - .02)) - .040), r=.006)
        for q in np.arange(k['wall'] + .1, k['front'] - .1, .16): box(s, 'body', (q, w * (inner + .004), .78), (.02, .012, .26), None, .005)
        box(s, 'gloss', ((k['wall'] + k['front']) / 2, w * (inner - .035), .60), (k['front'] - k['wall'], .07, .10), None, .006)
        if towers: t = arr(k['back'] + .20, w * (inner + .10), 1.0); slab(s, 'body', ring(.098, 40), -.05, .165, .028, to(t), 5, taper=.012); slab(s, 'rubber', ring(.045, 28), .165, .176, .005, to(t)); slab(s, 'bright', ring(.013, 6), .17, .19, .002, to(t), 1); bolts(s, [t + [math.cos(a) * .067, math.sin(a) * .067, .165] for a in (.5, 2.6, 4.7)], r=.006)
        hinge = b.hinge + [0, w * (b.half(k['back']) - .062), 0]; box(s, 'body', hinge + [-.008, 0, -.028], (.05, .008, .065), None, .003); rod(s, 'steel', hinge + [0, -w * .024, 0], hinge + [0, w * .009, 0], .008, 14); bolts(s, [hinge + [-.012, -w * .005, -.045]], (0, -w, 0))
    W, half = k['wall'], b.half(k['back']) - .03; top = lift((k['back'], 0)) - .055; box(s, 'body', (W - .006, 0, (top + .56) / 2), (.012, half * 2, top - .56)); box(s, 'body', ((W + k['back']) / 2 + .015, 0, top + .002), (k['back'] - W + .05, half * 2, .006), None, .001); slab(s, 'felt', rect(.62, .28, .05, 4, (0, .90)), 0, .012, .006, to((W, 0, 0), (1, 0, 0), (0, 1, 0)), 3)
    for y in np.linspace(-.5, .5, 5): box(s, 'body', (W + .003, y, top - .11), (.010, .016, .16), None, .004)
    for y in (-.33, .22, .46): slab(s, 'rubber', ring(.024, 20), 0, .012, .005, to((W, y, 1.13), (1, 0, 0)))
    F = k['front']; zf = lift((F - .02, 0)); long = b.half(F) - .03; y = np.linspace(-long, long, 31); sag = .058 + .012 * (1 - (y / long) ** 4); prof = [(-.105, -.045), (-.105, -.006), (-.098, 0), (-.05, .003), (-.012, 0), (-.004, -.006), (-.004, -.20)]
    P = np.array([[(F + px, v, zf - g + pz) for px, pz in prof] for v, g in zip(y, sag)]); g = (slice(None, -1), slice(1, None)); f = lambda i, j: P[g[i], g[j]].reshape(-1, 3); s.quads(f(0, 0), f(1, 0), f(1, 1), f(0, 1), 'body'); Q = P + [0, 0, -.004]; f = lambda i, j: Q[g[i], g[j]].reshape(-1, 3); s.quads(f(0, 1), f(1, 1), f(1, 0), f(0, 0), 'under'); z = lambda v: zf - .058 - .012 * (1 - (v / long) ** 4)
    for v in (-.44, -.27, .27, .44): bolt(s, (F - .05, v, z(v) + .002), r=.0065); slab(s, 'hole', rect(.018, .032, .008), 0, .0006, .0002, to((F - .055, v + .07 * np.sign(v), z(v + .07 * np.sign(v)) + .0032)), 1)
    for v in (-.50, .50): rod(s, 'rubber', (F - .05, v, z(v)), (F - .05, v, z(v) + .026), .014, 18); slab(s, 'rubber', ring(.018, 18), .02, .034, .008, to((F - .05, v, z(v))))
    # The lock: plate, claw, spring and the lever for the fingers
    q = arr(F - .058, 0, z(0) + .002); slab(s, 'steel', round_([(-.035, -.10), (.030, -.10), (.036, -.05), (.036, .05), (.030, .10), (-.035, .10)], .012), 0, .005, .002, to(q)); bolts(s, [q + [a, w * .078, .005] for a in (-.018, .015) for w in (1, -1)], r=.006)
    for w in (1, -1): box(s, 'steel', q + [.0, w * .021, .016], (.052, .006, .032), None, .002)
    rod(s, 'bright', q + [.012, -.03, .018], q + [.012, .03, .018], .005, 12); slab(s, 'steel', round_([(-.022, -.012), (.018, -.012), (.022, .004), (.004, .006), (.002, .020), (-.018, .020)], .004), -.003, .003, .001, to(q + [0, 0, .016], (0, 1, 0), (1, 0, 0)), 1, bottom=True); box(s, 'steel', q + [.045, .012, .014], (.05, .014, .004), Matrix.Rotation(-.25, 4, 'Y'), .001); hose(s, [q + [-.02 + .011 * math.sin(a), .034 + a * .0022, .012 + .011 * math.cos(a)] for a in np.arange(0, 22, .5)], .0014, 'bright', (0, 0), n=60, count=5)
    box(s, 'under', ((W + F) / 2, 0, .555), (F - W, 2 * inner, .006)); return z

class Model:
    """ "still" and "mount" are of the body and of the engine, "flex" what goes from one to the other, "turns" the wheels of the belt """
    def __init__(self): self.still, self.mount, self.flex, self.turns, self.belts, self.info = Soup(), Soup(), [], [], [], {}
    def bend(self, points, r, stuff='rubber', a=0, b=1, **more):
        """ A hose from a (0 body, 1 engine) to b """
        s = Soup(); hose(s, points, r, stuff, more.pop('ends', (1, 1)), **more); self.flex.append((s, spline(points, 60), a, b))
    def turn(self, name, x, y, z, r, draw, ratio, stays=False): s = Soup(); draw(s); self.turns.append(dict(name=name, at=(x, y, z), r=r, soup=s, ratio=ratio, stays=stays))
    def drive(self, x, rounds, wide=.022):
        """ rounds: name, y, z, radius, side, what its pulley looks like """
        crank = rounds[0][3]; line, far = belt([q[1:5] for q in rounds], wide); self.belts.append((x, wide, line, far))
        for name, y, z, r, side, more in rounds: self.turn(name, x, y, z, r, lambda s: pulley(s, r, wide + .004, 0 if side < 0 else 5, **more), side * crank / r)

# ---- The four engines
def around(M, b, zt, side=1, batteries=(), washer=None, fuse=None, coolant=None, fluid='green'):
    """ What every bay has: brakes, bottles, fuses, looms along the wall and the wings """
    s, k = M.still, b.k; W, F = k['wall'], k['front']; h = b.half(k['back']) - .04; booster(s, W, side * .40, zt - .16, .098)
    for at, size, turn, strap in batteries: m = battery(s, at, size, turn, strap); w = math.copysign(1, at[1]); q = m @ Vector((size[0] * .3, w * size[1] * .36, size[2] + .016)); wire(s, [q, q + Vector((-.012, w * .012, .016)), (q.x - .05, w * (h - .035), zt - .125), (q.x - .13, w * (h - .028), zt - .118), (W + .10, w * (h - .035), zt - .105)], .0055, 'red'); p = m @ Vector((size[0] * .3, -w * size[1] * .36, size[2] + .016)); wire(s, [p, p + Vector((.015, -w * .012, .016)), (p.x + .035, w * (k['inner'] + .03), 1.06), (p.x + .04, w * (k['inner'] - .012), .95), (p.x + .02, w * (k['inner'] - .015), .80)], .0055)
    if fuse is not None: x, y, turn = fuse; m = to((x, y, 1.0), turn=turn); slab(s, 'plastic', rect(.17, .105, .012), 0, .075, .004, m); slab(s, 'graphite', rect(.178, .113, .016), .073, .112, .012, m, 3); [slab(s, 'graphite', rect(.13, .010, .004), .111, .1145, .002, m @ Matrix.Translation((0, v, 0))) for v in (-.03, 0, .03)]; [box(s, 'plastic', m @ Vector((u, w * .058, .07)), (.018, .010, .04), m, .003) for u in (-.05, .05) for w in (1, -1)]; loom(s, [m @ Vector((-.09, 0, .03)), m @ Vector((-.15, 0, .05)), (W + .05, y * .96, zt - .12)], .010, 1)
    if washer is not None: bottle(s, (*washer, 1.0), (.10, .13, .15), .5, 'bottle', lid=.024, ribs=1); wire(s, [(washer[0] - .05, washer[1], 1.03), (washer[0] - .12, washer[1] * 1.1, 1.05), (W + .05, washer[1] * 1.12, zt - .06)], .0035)
    if coolant is not None:
        x, y = coolant; bottle(s, (x, y, 1.0), (.15, .14, .15), .58, fluid, lid=.026, ribs=2)
    z = zt - .085; loom(s, [(W + .02, -h + .06, z - .02), (W + .025, -.40, z + .01), (W + .022, -.12, z), (W + .025, .14, z + .012), (W + .022, .33, z + .005), (W + .03, h - .05, z - .015)], .0105, 7)
    for w in (1, -1):
        loom(s, [(W + .03, w * (h - .02), z - .02), (W + .20, w * (h - .012), z - .035), ((W + F) / 2, w * (h - .010), z - .04), (F - .20, w * (h - .02), z - .06), (F - .12, w * (h - .10), z - .10)], .0088, 5); box(s, 'gloss', (W + .24, w * (h - .012), z - .015), (.05, .026, .03), None, .004)
    busy(M, b, zt, side)
    plate = arr(W + .004, .05, zt - .055); slab(s, 'label', rect(.05, .028, .003), 0, .001, .0003, to(plate, (1, 0, 0), (0, 1, 0)), 1)
def busy(M, b, zt, side):
    """ Lines, relays, the shaft of the steering, starter and oil filter: what fills the way between the engine and the wings """
    s, e, k = M.still, M.mount, b.k; W, F, inner = k['wall'], k['front'], k['inner']; p = e.get()[0].reshape(-1, 3); lo = p[:, 0].min() + .02; hi = F - .30
    for w in (1, -1):
        for i, (r, stuff) in enumerate(((.0036, 'steel'), (.0036, 'steel'), (.0085, 'rubber'))): z = .925 - i * .024; wire(s, [(W + .02, w * (inner - .03), z + .05), (W + .10, w * (inner - .008), z), ((W + F) / 2, w * (inner - .008), z - .006), (F - .22, w * (inner - .008), z), (F - .13, w * (inner - .05), z - .06)], r, stuff)
        for x in np.linspace(W + .16, F - .28, 4): box(s, 'gloss', (x, w * (inner - .006), .90), (.016, .022, .068), None, .003); bolt(s, (x, w * (inner - .018), .935), (0, -w, 0), .004)
        for x in np.linspace(k['back'] + .13, F - .22, 3): hh = float(b.half(x)); box(s, 'body', (x, w * (hh - .046), 1.115), (.19, .010, .075), None, .0045)
        for i, x in enumerate((k['back'] + .10, k['back'] + .145, k['back'] + .19)): hh = float(b.half(x)); slab(s, 'plastic' if i else 'gloss', rect(.036, .026, .004), 0, .034, .003, to((x, w * (hh - .068), zt - .135))); wire(s, [(x, w * (hh - .068), zt - .135), (x + .004, w * (hh - .06), zt - .175), (x + .05, w * (hh - .05), zt - .165)], .003)
        # From the wall to the engine and along it, with a branch for each plug
        y = w * .165; M.bend([(W + .02, w * .22, zt - .13), (W + .06, w * .21, zt - .135), (lo + .06, y, zt - .185), (lo + .14, y, zt - .20)], .0095, 'loom', a=0, b=1, ends=(0, 0), n=40, count=8, corrugated=.09); line = [(lo + .13, y, zt - .20), ((lo + hi) / 2, w * .158, zt - .215), (hi - .02, w * .15, zt - .23)]; loom(e, line, .0095, 3)
        for x in np.linspace(lo + .17, hi - .05, 4): wire(e, [(x, w * .160, zt - .208), (x + .012, w * .150, zt - .19), (x + .02, w * .118, zt - .215)], .0034); box(e, 'plastic', (x + .02, w * .114, zt - .222), (.016, .018, .02), None, .003)
        wire(e, [(lo + .05, w * .13, .90), (lo + .16, w * .15, .84), (hi - .12, w * .145, .86), (hi, w * .12, .80)], .0065, 'rubber'); hose(s, [(W + .03, w * .27, .80), (W + .16, w * .30, .74), (hi, w * .31, .70), (F - .2, w * .30, .72)], .013, ends=(0, 0))
    q = arr(W, side * .30, 1.02); v = arr(W + .50, side * .335, .67); d = v - q; rod(s, 'steel', q, v, .011, 14)
    for u in (.12, .55, .93): rod(s, 'iron', q + d * (u - .035), q + d * (u + .035), .019, 14); bolt(s, q + d * u + [0, 0, .018], r=.006)
    f = frame((lo + .10, -.145, .775), (1.9, -.145, .775)); lathe(e, 'gloss', [(0, .038), (.004, .042), (.13, .042), (.134, .034), (.17, .032)], 28, f, ends=True); lathe(e, 'steel', [(.02, .020), (.11, .020)], 18, frame((lo + .10, -.150, .835), (1.9, -.150, .835)), ends=True); wire(e, [(lo + .12, -.15, .856), (lo + .08, -.18, .88), (lo + .02, -.2, .84)], .006, 'red')
    lathe(e, 'plastic', [(0, .034), (.006, .040), (.085, .040), (.095, .030)], 30, to((hi - .10, .152, .70)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'), ends=True)
    z = float(b.sheet(F - .06, .35)); slab(s, 'yellow', rect(.030, .055, .003), 0, .0006, .0002, to((F - .055, -.36, z - .0535)), 1); slab(s, 'label', rect(.022, .040, .002), .0005, .0010, .0002, to((F - .055, -.36, z - .0535)), 1); slab(s, 'label', rect(.034, .085, .003), 0, .0006, .0002, to((F - .055, .19, z - .064 + .009)), 1)
def dipstick(M, x, y, z0, z1): s = M.mount; rod(s, 'steel', (x, y, z0), (x + .005, y * 1.05, z1 - .02), .0042, 8); a = np.linspace(0, TAU, 18); hose(s, np.stack([x + .005 + np.sin(a) * .013, np.full(18, y * 1.05), z1 - .006 - np.cos(a) * .013], 1), .0035, 'yellow', (0, 0), n=26, count=8); slab(s, 'yellow', ring(.007, 10), -.022, -.008, .002, to((x + .005, y * 1.05, z1)))
def manifold(s, x0, x1, count, y, z, side, out, stuff='rust', r=.017):
    for i in range(count): x = x0 + (i + .5) / count * (x1 - x0); hose(s, [(x, y, z), (x, y + side * .045, z + .004), (x + (out[0] - x) * .25, y + side * .075, z - .03)], r, stuff, (0, 0), count=14); slab(s, stuff, round_([(-.026, -.022), (.026, -.022), (.026, .022), (-.026, .022)], .009), 0, .009, .003, to((x, y, z), (0, side, 0))); bolts(s, [(x + w * .020, y + side * .009, z + w * .013) for w in (1, -1)], (0, side, 0), .0045)
    hose(s, [(x0 + .02, y + side * .075, z - .03), ((x0 + x1) / 2, y + side * .082, z - .035), (x1 - .03, y + side * .075, z - .03)], r * 1.25, stuff, (0, 0), count=16)

def ridge(M, b):
    e, s = M.mount, M.still; x0, x1, zt = 1.12, 1.60, 1.29; block(e, 'teal', 'teal', x0, x1, 0, .20, .70, 1.03, 1.12, 4); cover(e, 'ribbed', x0 + .01, x1 - .01, -.012, 1.12, .135, .078, 6, .02, .10, 4)
    manifold(e, x0, x1, 4, -.088, 1.085, -1, (x0, 0)); hose(e, [(1.30, -.17, 1.045), (1.24, -.20, 1.0), (1.18, -.21, .86), (1.10, -.20, .66)], .026, 'rust', (0, 0), count=16)
    # Pump with its lines
    m = Matrix.Translation((1.34, .185, 0)); slab(e, 'alu', rect(.155, .072, .012), .86, 1.045, .006, m); slab(e, 'alu', rect(.11, .056, .01), 1.04, 1.066, .005, m); lathe(e, 'alu', [(0, .05), (.03, .046), (.05, .03)], 26, frame((1.42, .185, .95), (1.5, .185, .95)), ends=True); box(e, 'alu', (1.34, .225, .94), (.09, .012, .09), None, .004); bolts(e, [(1.34 + a, .231, .94 + c) for a in (-.036, .036) for c in (-.036, .036)], (0, 1, 0)); rod(e, 'steel', (1.28, .20, 1.01), (1.28, .262, 1.01), .005, 10); box(e, 'steel', (1.297, .262, 1.004), (.05, .005, .012), Matrix.Rotation(.3, 4, 'Y'), .001); hose(e, [(1.32 + .0085 * math.cos(a), .262 + .0085 * math.sin(a), 1.0) for a in (0, .1)] + [(1.32 + .0085 * math.cos(a) + a * .0021, .262, 1.0 + .0085 * math.sin(a)) for a in np.arange(.5, 30, .6)], .0015, 'bright', (0, 0), n=90, count=5); box(e, 'iron', (1.34, .13, .90), (.14, .05, .05), None, .006); [rod(e, 'steel', (1.34 + w * .06, .15, .985), (1.34 + w * .06, .225, .985), .006, 8) for w in (1, -1)]
    injectors(e, x0, x1, 4, .072, 1.118, 1, pump=(1.34, .185, 1.072)); dipstick(M, 1.46, .125, .80, 1.10)
    # Water: out of the head to the brass tank, and back below
    grille(s, 1.80, -.285, .285, .70, 1.155, 'brass', cy=.0); lathe(e, 'teal', [(0, .035), (.012, .035), (.014, .026), (.045, .024)], 22, frame((x1 - .004, .02, 1.075), (2, .06, 1.12)), ends=True); M.bend([(1.63, .022, 1.08), (1.68, .06, 1.10), (1.73, .135, 1.165), (1.775, .175, 1.185), (1.80, .18, 1.165)], .024, a=1, b=0, count=18); M.bend([(1.60, -.08, .76), (1.68, -.16, .76), (1.77, -.20, .75)], .022, a=1, b=0)
    M.drive(1.645, [('crank', 0, .745, .072, 1, dict(stuff='iron')), ('pump', .018, .985, .056, 1, {}), ('dynamo', -.205, 1.01, .033, 1, dict(stuff='gloss'))]); alternator(e, 1.622, -.205, 1.01, .062, .11); box(e, 'iron', (1.56, -.145, .95), (.05, .06, .02), None, .004); rod(e, 'iron', (1.60, .018, .985), (1.63, .018, .985), .04, 20)
    M.turn('fan', 1.70, .018, .985, .165, lambda q: fan(q, .165, 7, 'gloss'), .072 / .056); rod(e, 'steel', (1.655, .018, .985), (1.69, .018, .985), .016, 14); shroud(s, 1.775, .018, .955, .185, -.26, .26, .73, 1.145, 'gloss')
    # Air: a black drum on the wing, its lid with a wing nut
    q = arr(1.33, -.44, 1.035); lathe(s, 'gloss', [(0, .118), (.004, .126), (.10, .126), (.103, .134), (.112, .134), (.114, .129), (.150, .125), (.160, .105), (.163, .05), (.158, .02), (.158, .001)], 48, to(q) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'), smooth=.6); slab(s, 'brass', ring(.011, 6), .158, .172, .002, to(q), 1); [box(s, 'brass', q + [0, w * .013, .176], (.004, .016, .012), Matrix.Rotation(w * .5, 4, 'X'), .001) for w in (1, -1)]
    for a in (.5, 2.2, 3.9, 5.4): c = arr(math.cos(a), math.sin(a), 0); f = to(q + c * .130 + [0, 0, .10], c, (0, 0, 1)); slab(s, 'brass', rect(.056, .014, .003), 0, .003, .001, f, 1); rod(s, 'brass', f @ Vector((-.022, -.009, .004)), f @ Vector((-.022, .009, .004)), .004, 8)
    box(s, 'gloss', q + [0, .02, -.04], (.09, .11, .06), None, .004); bolts(s, [q + [w * .03, .065, -.012] for w in (1, -1)])
    slab(e, 'alu', rect(.34, .05, .015), -.02, .02, .006, to((1.38, -.108, 1.145), (0, 0, 1))); M.bend([(1.33, -.33, 1.135), (1.33, -.27, 1.15), (1.33, -.20, 1.165), (1.345, -.115, 1.172)], .032, a=0, b=1, count=20)
    around(M, b, zt, batteries=[((1.63, -.47, 1.0), (.16, .19, .165), (1, 0, 0), True)], fuse=(1.20, .505, (1, 0, 0)), coolant=(1.50, .47), washer=(1.115, -.50)); M.still and wire(s, [(1.50, .40, 1.10), (1.60, .33, 1.18), (1.74, .10, 1.21), (1.79, .025, 1.20)], .006, 'rubber')
    M.bend([(.94, .10, 1.10), (1.03, .10, 1.13), (1.08, .06, 1.10), (1.115, .03, 1.09)], .013, a=0, b=1); M.bend([(.94, .17, 1.08), (1.02, .17, 1.08), (1.09, .13, 1.0), (1.125, .09, .98)], .013, a=0, b=1)
    M.info.update(engine='Four in line, natural air', cylinders=4, fan='belt', turbo=False, prop='rod')

def s70(M, b):
    e, s = M.mount, M.still; x0, x1, zt = .84, 1.32, 1.255; block(e, 'iron', 'iron', x0, x1, 0, .21, .66, .95, 1.03, 4); cover(e, 'alu', x0 + .01, x1 + .005, 0, 1.03, .155, .052, 0, .014, .185, 4, seams=4)
    injectors(e, x0, x1, 4, .098, 1.0, 1, rail=(.155, 1.02), tall=.036); manifold(e, x0, x1, 4, -.09, .99, -1, (1.18, 0)); d = turbo(e, 1.29, -.205, 1.005, .058, way=-1)
    # A bent plate keeps the heat away from the batteries
    n = 14; a = np.linspace(-.5, 1.9, n); P = np.stack([np.stack([np.full(n, x), -.205 - np.cos(a) * .10, 1.0 + np.sin(a) * .10], 1) for x in (1.06, 1.10, 1.21, 1.235)]); P[1:3] += np.stack([0 * a, -np.cos(a) * .008, np.sin(a) * .008], 1); N = np.stack([0 * a, -np.cos(a), np.sin(a)], 1); g = lambda A, i, j: A[i[0]:i[1], j[0]:j[1]].reshape(-1, 3); A, Z, B, C = (0, 3), (1, 4), (0, n - 1), (1, n)
    for t in (1, -1): Q = P + N * t * .0012; NN = np.broadcast_to(N * t, P.shape); e.quads(g(Q, A, B), g(Q, Z, B), g(Q, Z, C), g(Q, A, C), 'steel', (g(NN, A, B), g(NN, Z, B), g(NN, Z, C), g(NN, A, C)))
    for x in (1.075, 1.222): bolts(e, [(x, -.205 - math.cos(v) * .1025, 1.0 + math.sin(v) * .1025) for v in (.1, 1.4)], (0, -.7, .7), .005)
    # The cooler lies on top of the engine, under the duct of the bonnet
    m = to((1.02, 0, 1.105), turn=(0, 1, 0)); core(e, m, .34, .245, .062, rows=15); slab(e, 'alu', rect(.35, .02, .004), -.004, .066, .003, m @ Matrix.Translation((0, .128, 0))); slab(e, 'alu', rect(.35, .02, .004), -.004, .066, .003, m @ Matrix.Translation((0, -.128, 0)))
    for w in (1, -1): slab(e, 'alu', round_([(.17, -.138), (.225, -.075), (.235, .02), (.225, .06), (.17, .138)] if w > 0 else [(-.17, -.138), (-.225, -.06), (-.235, -.02), (-.225, .075), (-.17, .138)], [.004, .03, .02, .03, .004], 4), -.006, .066, .014, m, 3); rod(e, 'alu', (1.02, w * .22, 1.132), (1.02, w * .262, 1.128), .030, 22)
    for w in (1, -1): box(e, 'steel', (1.155, w * .13, 1.09), (.03, .035, .034), None, .003); bolt(e, (1.155, w * .13, 1.107), r=.008)
    hose(e, [(1.02, -.25, 1.130), (1.05, -.30, 1.125), (1.13, -.325, 1.10), (1.22, -.31, 1.075), (1.285, -.262, 1.05)], .032, 'rubber', (1, 1), count=20); hose(e, [(1.02, .25, 1.130), (1.025, .295, 1.12), (1.035, .305, 1.05), (1.04, .27, .985), (1.04, .20, .965)], .032, 'rubber', (1, 1), count=20); slab(e, 'alu', rect(.40, .06, .02), -.03, .03, .012, to((1.07, .165, .955)))
    # Snorkel, box, and the wide hose over to the turbo
    m = to((1.44, .47, 1.0), turn=(1, 0, 0)); slab(s, 'plastic', rect(.24, .19, .02), 0, .09, .004, m); slab(s, 'graphite', rect(.25, .20, .024), .088, .165, .03, m, 4, taper=.012); [slab(s, 'graphite', rect(.012, .13, .004), .160, .170, .003, m @ Matrix.Translation((v, 0, 0))) for v in np.linspace(-.08, .08, 6)]; [box(s, 'bright', m @ Vector((u, w * .101, .09)), (.016, .005, .04), m, .001) for u in (-.07, .07) for w in (1, -1)]
    rod(s, 'plastic', (1.44, .54, 1.10), (1.44, .60, 1.12), .036, 20); M.bend([(1.44, .375, 1.10), (1.445, .31, 1.115), (1.425, .16, 1.12), (1.415, -.02, 1.115), (1.40, -.15, 1.06), (1.35, -.205, 1.008)], .036, a=0, b=1, count=20)
    grille(s, 1.60, -.29, .29, .68, 1.125, 'gloss', cy=-.06); M.bend([(1.325, .045, 1.0), (1.40, .10, 1.0), (1.50, .20, 1.07), (1.575, .235, 1.10)], .021, a=1, b=0); M.bend([(1.32, -.08, .72), (1.44, -.2, .74), (1.57, -.24, .74)], .021, a=1, b=0)
    M.drive(1.365, [('crank', 0, .715, .072, 1, dict(stuff='iron', holes=4)), ('pump', .02, .93, .056, 1, {}), ('dynamo', -.175, .905, .032, 1, {})]); alternator(e, 1.342, -.175, .905, .058, .10); rod(e, 'iron', (1.32, .02, .93), (1.35, .02, .93), .04, 20)
    M.turn('fan', 1.43, .02, .93, .17, lambda q: fan(q, .17, 9, 'plastic'), .072 / .056); rod(e, 'steel', (1.375, .02, .93), (1.42, .02, .93), .035, 18); shroud(s, 1.575, .02, .91, .19, -.27, .27, .70, 1.115, 'gloss', .09); dipstick(M, 1.27, .135, .78, 1.09)
    # Two batteries, the compressor behind them, the cables of the winch with their fuse
    around(M, b, zt, batteries=[((1.50, -.475, .995), (.165, .185, .165), (1, 0, 0), True), ((1.29, -.475, .995), (.165, .185, .165), (1, 0, 0), True)], coolant=(1.19, .475), fluid='pink', fuse=(.945, .535, (1, 0, 0)))
    c = arr(1.045, -.48, 1.05); rod(s, 'anodised', c + [-.05, 0, 0], c + [.065, 0, 0], .036, 26); rod(s, 'gloss', c + [.065, 0, 0], c + [.095, 0, 0], .034, 24); [rod(s, 'anodised', c + [v, 0, 0], c + [v + .004, 0, 0], .039, 26) for v in np.linspace(-.045, .05, 9)]; box(s, 'anodised', c + [-.065, 0, .012], (.03, .06, .07), None, .006); [slab(s, 'anodised', rect(.056, .062, .008), z, z + .005, .001, to(c + [-.065, 0, .05])) for z in np.linspace(0, .055, 6)]; rod(s, 'anodised', c + [-.065, 0, .04], c + [-.065, 0, .112], .021, 18); slab(s, 'anodised', rect(.05, .055, .01), .10, .114, .004, to(c)@ Matrix.Translation((-.065, 0, 0))); box(s, 'gloss', c + [.01, 0, -.042], (.17, .10, .01), None, .002); bolts(s, [c + [u, w * .04, -.037] for u in (-.05, .07) for w in (1, -1)]); hose(s, [c + [-.065, .025, .09], c + [-.04, .06, .10], c + [.05, .075, .06], c + [.12, .07, .0], c + [.14, .06, -.05]], .0085, 'steel', (1, 1), n=60, count=8, corrugated=.07)
    f = arr(1.395, -.405, 1.09); slab(s, 'gloss', rect(.05, .03, .004), 0, .022, .004, to(f + [0, -.03, .075])); slab(s, 'red', rect(.036, .024, .004), .021, .030, .004, to(f + [0, -.03, .075])); wire(s, [(1.55, -.41, 1.18), (1.48, -.42, 1.20), (1.42, -.435, 1.18)], .007, 'red'); wire(s, [(1.37, -.435, 1.175), (1.40, -.385, 1.13), (1.52, -.37, 1.06), (1.64, -.36, .99), (1.68, -.34, .86)], .008, 'red'); wire(s, [(1.55, -.54, 1.18), (1.61, -.52, 1.16), (1.65, -.40, 1.04), (1.69, -.36, .86)], .008)
    M.bend([(.75, .10, 1.06), (.80, .10, 1.06), (.84, .06, .98), (.86, .05, .95)], .012, a=0, b=1); wire(s, [(1.19, .40, 1.05), (1.36, .33, 1.03), (1.55, .25, 1.12), (1.60, .20, 1.145)], .008, 'rubber')
    M.info.update(engine='Four in line, turbo, cooler on top', cylinders=4, fan='belt', turbo=True, prop='rod')

def runner(M, b):
    e, s = M.mount, M.still; x0, x1, zt = .95, 1.40, 1.33; block(e, 'alu', 'alu', x0, x1, 0, .21, .72, 1.02, 1.11, 4)
    # The cover: a shallow lid with a step, one orange line on it
    m = to((1.155, 0, 1.128), turn=(0, 1, 0)); out = round_([(-.215, .17), (-.235, .05), (-.225, -.13), (-.165, -.205), (-.05, -.195), (.03, -.225), (.12, -.225), (.20, -.15), (.215, .02), (.20, .175)], .025, 4); slab(e, 'plastic', out, -.012, .012, .004, m, 2, bottom=True); slab(e, 'graphite', out * .975, .010, .052, .020, m, 5, taper=.008)
    step = round_([(-.19, .145), (-.205, .03), (-.10, -.005), (-.055, -.065), (.0, -.09), (.02, .01), (.06, .055), (.06, .15)], .012, 3); slab(e, 'graphite', step, .050, .062, .006, m, 3); [slab(e, 'graphite', rect(.20, .012, .005), .061, .067, .004, m @ Matrix.Translation((-.07, v, 0)), 2) for v in (.045, .075, .105, .135)]
    line = arr((-.095, -.115), (-.045, -.055), (-.002, -.082), (.032, .012), (.078, .058), (.078, .150)); line = arr((.004, -.115), (.030, .006), (.074, .050), (.074, .152)); d = .0055; L = [np.concatenate([line[i:i + 2] + n * d, (line[i:i + 2] - n * d)[::-1]]) for i in range(3) for t in [line[i + 1] - line[i]] for n in [arr(-t[1], t[0]) / np.linalg.norm(t)]]; [slab(e, 'accent', q, .050, .0555, .0015, m, 1) for q in L]
    lathe(e, 'graphite', [(0, .052), (.006, .050), (.007, .040), (.001, .036)], 32, m @ Matrix.Translation((.125, -.08, .050)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')); a = np.arange(80) / 80 * TAU; slab(e, 'steel', np.stack([np.cos(a), np.sin(a)], 1) * (.030 + .0012 * np.sign(np.sin(a * 20)))[:, None], .050, .070, .003, m @ Matrix.Translation((.125, -.08, 0)), 2)
    injectors(e, x0, x1, 4, .235, 1.055, 1, rail=(.275, 1.07), tall=.03); slab(e, 'plastic', rect(.42, .09, .03), -.045, .045, .02, to((1.17, .21, 1.04)))
    manifold(e, x0, x1, 4, -.10, 1.06, -1, (1.2, 0)); turbo(e, 1.27, -.285, 1.075, .056, way=-1); box(e, 'foil', (1.03, -.29, 1.115), (.16, .14, .006), Matrix.Rotation(-.35, 4, 'X'), .002); hose(e, [(1.32, -.285, 1.075), (1.40, -.285, 1.06), (1.43, -.27, 1.0), (1.43, -.25, .90)], .027, 'pipe', (1, 1), count=20)
    # Charged air: up from the cooler in the nose, over the belt, into the engine
    hose(e, [(1.345, .055, 1.135), (1.385, .065, 1.14)], .040, 'orange', (1, 0), n=6, count=26); M.bend([(1.375, .063, 1.14), (1.43, .08, 1.14), (1.49, .15, 1.115), (1.535, .235, 1.09), (1.56, .29, 1.075)], .036, 'pipe', a=1, b=.35, ends=(1, 1), n=34, count=28); M.bend([(1.553, .275, 1.079), (1.568, .312, 1.070), (1.582, .345, 1.055)], .040, 'orange', a=.35, b=.2, n=10, count=26); M.bend([(1.578, .335, 1.06), (1.60, .375, 1.02), (1.625, .39, .95), (1.66, .37, .88), (1.71, .34, .85)], .035, 'pipe', a=.2, b=0, ends=(0, 1), n=26, count=24)
    box(s, 'core', (1.735, 0, .84), (.05, .60, .22)); [box(s, 'alu', (1.735, w * .325, .84), (.055, .06, .23), None, .012) for w in (1, -1)]
    # Clean air: a square box, fed over the front by the snorkel
    m = to((1.40, .475, .99), turn=(1, 0, 0)); slab(s, 'plastic', rect(.23, .22, .012), 0, .115, .003, m); slab(s, 'graphite', rect(.24, .23, .014), .113, .168, .010, m, 3); [box(s, 'plastic', m @ Vector((u, w * .112, .06)), (.006, .008, .10), m, .002) for u in np.linspace(-.09, .09, 7) for w in (1, -1)]; [box(s, 'steel', m @ Vector((u, -.119, .115)), (.02, .006, .035), m, .002) for u in (-.07, .07)]; hose(s, [(1.40, .37, 1.12), (1.36, .33, 1.125), (1.30, .315, 1.13), (1.0, .31, 1.12), (.92, .10, 1.13), (.93, -.18, 1.13), (1.05, -.36, 1.12), (1.32, -.36, 1.085), (1.34, -.30, 1.075)], .027, 'rubber', (1, 1), count=18)
    slab(s, 'plastic', rect(.050, .80, .012), -.014, .014, .006, to((1.625, -.04, 1.165))); slab(s, 'plastic', rect(.085, .22, .02), -.02, .022, .010, to((1.62, .10, 1.168)))
    hose(s, [(1.625, .36, 1.165), (1.60, .42, 1.14), (1.53, .46, 1.09)], .03, 'plastic', (0, 0), count=18); hose(s, [(1.625, -.44, 1.165), (1.58, -.50, 1.14), (1.46, -.53, 1.12), (1.36, -.56, 1.12)], .028, 'plastic', (0, 0), count=18)
    grille(s, 1.65, -.30, .30, .70, 1.12, 'gloss', lid=False); M.bend([(1.40, -.06, 1.06), (1.47, -.10, 1.10), (1.56, -.22, 1.12), (1.63, -.25, 1.11)], .020, a=1, b=0); M.bend([(1.40, .10, .76), (1.50, .20, .76), (1.62, .24, .76)], .020, a=1, b=0)
    M.drive(1.445, [('crank', .02, .775, .078, 1, dict(holes=0)), ('steering', .185, .955, .042, 1, {}), ('pump', .04, 1.015, .044, 1, {}), ('dynamo', -.19, 1.0, .031, 1, {}), ('idler', -.172, .855, .031, -1, dict(stuff='steel'))]); alternator(e, 1.422, -.19, 1.0, .060, .10); rod(e, 'alu', (1.36, .185, .955), (1.425, .185, .955), .035, 22); box(e, 'alu', (1.41, -.10, .86), (.03, .16, .05), Matrix.Rotation(.3, 4, 'X'), .008); rod(e, 'alu', (1.39, -.172, .855), (1.43, -.172, .855), .016, 14); rod(e, 'alu', (1.40, .04, 1.015), (1.43, .04, 1.015), .035, 20)
    shroud(s, 1.612, .0, .91, .185, -.29, .29, .71, 1.115, 'plastic', .05); M.turn('cooler', 1.585, .0, .91, .178, lambda q: fan(q, .178, 7, 'plastic', hub=.32), 0, True); [box(s, 'plastic', (1.565, math.cos(a) * .10, .91 + math.sin(a) * .10), (.008, .012, .19), Matrix.Rotation(a - math.pi / 2, 4, 'X'), .002) for a in (.5, 2.6, 4.7)]; rod(s, 'gloss', (1.545, 0, .91), (1.572, 0, .91), .045, 22); dipstick(M, 1.36, -.135, .80, 1.12)
    around(M, b, zt, batteries=[((1.115, .50, 1.0), (.17, .14, .15), (1, 0, 0), False)], coolant=(1.43, -.475), fluid='pink'); hose(s, [(1.45, -.41, 1.13), (1.52, -.36, 1.10), (1.61, -.27, 1.10)], .010, ends=(1, 1)); hose(s, [(1.36, -.46, 1.12), (1.20, -.40, 1.09), (1.02, -.40, 1.10), (.86, -.33, 1.12)], .012, ends=(1, 1)); M.bend([(.85, .12, 1.08), (.90, .12, 1.09), (.95, .10, 1.08)], .012, a=0, b=1)
    M.info.update(engine='Four in line, turbo, cooler in the nose', cylinders=4, fan='electric', turbo=True, prop='struts')

def s79(M, b):
    e, s = M.mount, M.still; x0, x1, zt = .79, 1.40, 1.255; block(e, 'iron', 'iron', x0, x1, 0, .20, .67, .98, 1.065, 6); cover(e, 'bronze', x0 + .005, x1 - .005, -.02, 1.065, .15, .098, 3, .024, .235, 6, seams=6)
    injectors(e, x0, x1, 6, .078, 1.06, 1, rail=(.135, 1.075), tall=.052)
    # The inlet: cast in one piece, wider to the front, with a blue sleeve on it
    m = to((1.07, .235, 1.055), turn=(1, 0, 0)); slab(e, 'alu', round_([(-.24, -.030), (.10, -.042), (.22, -.040), (.245, .0), (.22, .050), (.05, .046), (-.24, .034)], .02, 5), -.045, .050, .030, m, 5, bottom=True)
    for i in range(6): x = x0 + (i + .5) / 6 * (x1 - x0); hose(e, [(x, .10, 1.03), (x, .15, 1.035), (x, .21, 1.05)], .019, 'alu', (0, 0), count=14)
    for x in np.linspace(.86, 1.27, 6): slab(e, 'alu', rect(.02, .012, .004), 0, .01, .003, to((x, .185, 1.095))); bolt(e, (x, .185, 1.104)); bolt(e, (x, .285, 1.09))
    hose(e, [(1.285, .245, 1.062), (1.335, .262, 1.062)], .040, 'blue', (1, 1), n=8, count=26); M.bend([(1.325, .258, 1.062), (1.385, .285, 1.060), (1.46, .34, 1.035), (1.52, .372, .985), (1.555, .378, .93)], .036, 'pipe', a=1, b=.2, ends=(0, 0), n=34, count=28); M.bend([(1.54, .377, .95), (1.558, .378, .915), (1.565, .375, .88)], .040, 'blue', a=.2, b=.1, ends=(1, 1), n=10, count=26); M.bend([(1.563, .376, .89), (1.58, .36, .82), (1.65, .31, .78)], .036, 'pipe', a=.1, b=0, ends=(0, 0), count=24); box(s, 'core', (1.675, 0, .80), (.045, .56, .16)); [box(s, 'alu', (1.675, w * .30, .80), (.05, .05, .17), None, .01) for w in (1, -1)]
    manifold(e, x0, x1, 6, -.09, 1.02, -1, (1.2, 0), 'bronze', .018); turbo(e, 1.255, -.235, 1.02, .062, way=-1)
    # A plate with holes over the hot side
    n, u = 13, 9; a = np.linspace(-.25, 1.85, n + 1); X = np.linspace(.90, 1.135, u + 1); r = .115; at = lambda x, v: arr(x, -.205 - math.cos(v) * r, 1.01 + math.sin(v) * r)
    for i in range(u):
        for j in range(n):
            cx, cv = (X[i] + X[i + 1]) / 2, (a[j] + a[j + 1]) / 2; dx, dv = (X[1] - X[0]) / 2, (a[1] - a[0]) / 2; t = np.arange(8) / 8 * TAU + TAU / 16; o = np.stack([np.clip(np.cos(t) * 1.4, -1, 1), np.clip(np.sin(t) * 1.4, -1, 1)], 1); edge = i in (0, u - 1) or j in (0, n - 1); O = np.array([at(cx + p * dx, cv + q * dv) for p, q in o]); I = np.array([at(cx + math.cos(k) * dx * .55, cv + math.sin(k) * dv * .55) for k in t]); way = arr(0, -math.cos(cv), math.sin(cv)); N = np.tile(way, (8, 1))
            for w in (1, -1):
                d = way * w * .0009
                if edge: e.add(np.stack([np.tile(at(cx, cv) + d, (8, 1)), O + d, np.roll(O, -1, 0) + d], 1), 'steel', np.tile(way * w, (24, 1)))
                else: e.quads(O + d, np.roll(O, -1, 0) + d, np.roll(I, -1, 0) + d, I + d, 'steel', (N * w,) * 4)
    bolts(e, [at(x, v) for x in (.912, 1.122) for v in (-.15, 1.72)], (0, -.5, .8), .0055)
    # Air: an open filter with a metal lid, and the wide elbow to the turbo
    q = arr(1.40, -.475, 1.005); T = to(q) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'); a = np.arange(120) / 120 * TAU; slab(s, 'filter', np.stack([np.cos(a), np.sin(a)], 1) * (.074 + .005 * np.where(np.arange(120) % 2, 1, -1))[:, None], .02, .175, .001, to(q), 1, taper=.008); lathe(s, 'pipe', [(.170, .076), (.172, .079), (.184, .079), (.190, .072), (.191, .001)], 44, T, smooth=.4); lathe(s, 'pipe', [(.0, .083), (.018, .085), (.022, .083)], 44, T); slab(s, 'gloss', ring(.078, 36), -.03, .0, .004, to(q)); lathe(s, 'gloss', [(0, .05), (.03, .045)], 24, frame(q + [.03, .02, .005], (1.52, -.38, .985)))
    M.bend([(1.45, -.435, 1.0), (1.50, -.385, .995), (1.505, -.315, 1.0), (1.45, -.25, 1.018), (1.375, -.235, 1.02), (1.305, -.235, 1.02)], .042, a=0, b=1, count=24, n=34); hose(s, [(1.40, -.53, 1.14), (1.38, -.555, 1.12)], .03, 'plastic', (0, 0), n=5)
    grille(s, 1.60, -.29, .29, .68, 1.11, 'alu', cy=.12); M.bend([(1.405, .05, 1.03), (1.47, .10, 1.055), (1.54, .19, 1.08), (1.585, .235, 1.085)], .021, a=1, b=0); M.bend([(1.40, -.08, .72), (1.48, -.18, .73), (1.57, -.24, .74)], .021, a=1, b=0)
    M.drive(1.435, [('crank', 0, .73, .074, 1, dict(stuff='iron', holes=5)), ('steering', .175, .925, .043, 1, dict(stuff='steel')), ('pump', .03, .965, .052, 1, {}), ('dynamo', -.175, .94, .032, 1, {})]); alternator(e, 1.412, -.175, .94, .058, .10); rod(e, 'alu', (1.35, .175, .925), (1.42, .175, .925), .036, 22); rod(e, 'iron', (1.39, .03, .965), (1.42, .03, .965), .038, 20)
    M.turn('fan', 1.492, .03, .925, .165, lambda q: fan(q, .165, 9, 'plastic'), .074 / .052); rod(e, 'steel', (1.445, .03, .945), (1.482, .03, .93), .034, 18); shroud(s, 1.572, .03, .91, .185, -.27, .27, .70, 1.10, 'gloss', .07); dipstick(M, 1.36, .135, .78, 1.10)
    around(M, b, zt, batteries=[((1.17, -.49, 1.0), (.16, .15, .14), (1, 0, 0), True)], coolant=(1.24, .475), fluid='pink', fuse=(1.45, .485, (1, 0, 0)))
    # Current for the camp: a second box with its own fuses and thick red cables
    m = to((.94, -.48, 1.03), turn=(0, 1, 0)); slab(s, 'gloss', rect(.15, .09, .008), 0, .06, .006, m); slab(s, 'plastic', rect(.155, .095, .01), .058, .072, .005, m); [slab(s, 'red' if i % 2 else 'label', rect(.018, .03, .002), .071, .076, .001, m @ Matrix.Translation(((i - 2.5) * .023, .0, 0)), 1) for i in range(6)]; [slab(s, 'steel', rect(.022, .03, .004), .02, .026, .001, m @ Matrix.Translation((w * .088, 0, 0))) for w in (1, -1)]; [bolt(s, m @ Vector((w * .088, 0, .026)), r=.007) for w in (1, -1)]
    wire(s, [m @ Vector((-.088, 0, .036)), (1.0, -.565, 1.09), (1.08, -.55, 1.13), (1.16, -.54, 1.155), (1.215, -.435, 1.16)], .0075, 'red'); wire(s, [m @ Vector((.088, 0, .036)), (.99, -.36, 1.07), (1.02, -.38, 1.0), (.98, -.40, .85)], .0075, 'red')
    M.bend([(.75, .09, 1.06), (.79, .09, 1.05), (.81, .05, 1.0)], .012, a=0, b=1); wire(s, [(1.24, .40, 1.05), (1.38, .37, 1.09), (1.55, .22, 1.12), (1.60, .14, 1.13)], .008, 'rubber')
    M.info.update(engine='Six in line, turbo', cylinders=6, fan='belt', turbo=True, prop='struts')

option = lambda name, other=None: sys.argv[sys.argv.index(name) + 1] if name in sys.argv else other

# ---- Together
def supports(b, kind):
    """ What holds the bonnet up. Pivots: "low" on the body, "high" on the closed bonnet. The game turns them, see World/Bay.js """
    k = b.k; out = {}
    if kind == 'rod':
        F = k['front']; y = .46; low = arr(F - .052, y, float(b.sheet(F - .05, y)) - .056); hx = k['back'] + .40; hy = b.half(hx) - .055; high = arr(hx, hy, b.under(hx, hy, .036)); a = math.radians(k['open']); v = high - b.hinge; up = b.hinge + arr(v[0] * math.cos(a) - v[2] * math.sin(a), v[1], v[0] * math.sin(a) + v[2] * math.cos(a)); long = float(np.linalg.norm(up - low))
        s = Soup(); hose(s, [(0, 0, 0), (long * .5, 0, 0), (long - .02, 0, 0), (long, 0, .004), (long + .006, 0, .022)], .0055, 'bright', (0, 0), n=40, count=10); rod(s, 'rubber', (long * .46, 0, 0), (long * .56, 0, 0), .009, 12); lathe(s, 'steel', [(-.008, .010), (.008, .010)], 14, Matrix.Rotation(math.pi / 2, 4, 'Z'), ends=True); out = dict(kind='rod', low=low.tolist(), high=high.tolist(), long=long, rest=[0, -1, 0]); return {'rod': s}, out
    H = b.hinge; y = b.half(k['back'] + .3) - .042; low = H + arr(.50, y, -.075); high = arr(H[0] + .135, y - .008, b.under(H[0] + .135, y - .03, .034)); shut = float(np.linalg.norm(high - low)); s, t = Soup(), Soup(); lathe(s, 'gloss', [(.0, .006), (.018, .0095), (shut * .60, .0095), (shut * .60 + .004, .0075)], 20, ends=True); rod(s, 'steel', (-.004, 0, 0), (.016, 0, 0), .007, 12); lathe(t, 'bright', [(-shut * .56, .0045), (-.012, .0045)], 14, ends=True); lathe(t, 'gloss', [(-.022, .007), (.006, .008)], 14, ends=True)
    return {'cylinder': s, 'piston': t}, dict(kind='struts', low=low.tolist(), high=high.tolist())

def nodes(name, colour, metal, rough, relief, grime):
    """ One material as Cycles sees it, with ways out for its colour, its roughness and how open it is """
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N = t.nodes; L = t.links; N.clear(); new = lambda kind, **v: (lambda n: ([setattr(n, a, b) for a, b in v.items()], n)[1])(N.new('ShaderNode' + kind))
    def math_(op, a, b=None, clamp_=False):
        n = new('Math', operation=op, use_clamp=clamp_)
        for i, v in enumerate((a, b)):
            if v is None: continue
            if hasattr(v, 'links'): L.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[0]
    where = new('TexCoord').outputs['Object']; noise = lambda scale, detail=3, r=.55: (lambda n: (L.new(where, n.inputs['Vector']), setattr(n.inputs['Scale'], 'default_value', scale), setattr(n.inputs['Detail'], 'default_value', detail), setattr(n.inputs['Roughness'], 'default_value', r), n.outputs[0])[-1])(new('TexNoise'))
    def wave(axis, scale, kind='SIN'): n = new('TexWave', bands_direction=axis, wave_profile=kind); L.new(where, n.inputs['Vector']); n.inputs['Scale'].default_value = scale; return n.outputs['Fac' if 'Fac' in n.outputs else 1]
    rgb = [(int(colour[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]; large, fine = noise(14), noise(140, 4)
    high = {None: None, 'cast': lambda: math_('MULTIPLY', noise(420, 3, .6), .00042), 'grain': lambda: math_('MULTIPLY', noise(900, 2), .00012), 'weave': lambda: math_('MULTIPLY', noise(600, 2), .00010), 'brushed': lambda: math_('MULTIPLY', noise(1200, 2), .00004), 'felt': lambda: math_('MULTIPLY', noise(260, 5, .75), .0016), 'fins': lambda: math_('MULTIPLY', wave('Y', 95), .0011), 'wound': lambda: math_('MULTIPLY', wave('X', 60), .0012), 'foil': lambda: math_('MULTIPLY', math_('MULTIPLY', wave('X', 26), wave('Y', 26)), .004)}[relief]
    shape = new('Bevel', samples=4); shape.inputs['Radius'].default_value = .0016; normal = shape.outputs[0]
    if high: n = new('Bump'); n.inputs['Distance'].default_value = 1; n.inputs['Strength'].default_value = 1; L.new(high(), n.inputs['Height']); L.new(normal, n.inputs['Normal']); normal = n.outputs[0]
    # Edges where the hand and the cloth have been, dirt where they never get
    geo = new('NewGeometry'); wide = new('Bevel', samples=4); wide.inputs['Radius'].default_value = .0028; dot = new('VectorMath', operation='DOT_PRODUCT'); L.new(wide.outputs[0], dot.inputs[0]); L.new(geo.outputs['True Normal'], dot.inputs[1]); worn = math_('MULTIPLY', math_('SUBTRACT', math_('MULTIPLY', math_('SUBTRACT', 1, dot.outputs['Value']), 5), math_('MULTIPLY', large, .7), True), .55 if name in ('teal', 'bronze', 'iron', 'gloss', 'anodised', 'red') else .22 if relief else .1, True)
    deep = new('AmbientOcclusion', samples=8); deep.inputs['Distance'].default_value = .035; dirt = math_('MULTIPLY', math_('ADD', math_('MULTIPLY', math_('SUBTRACT', 1, deep.outputs['AO']), 1.1), math_('MULTIPLY', math_('SUBTRACT', large, .52), 1.1)), grime, True); mix = lambda a, b, f: (lambda n: ([L.new(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', (*v, 1)) for i, v in ((6, a), (7, b))], L.new(f, n.inputs[0]), n.outputs[2])[-1])(new('Mix', data_type='RGBA'))
    tone = mix([c * .80 for c in rgb], [min(1, c * 1.16) for c in rgb], fine); tone = mix(tone, (.42, .42, .40) if name not in ('body', 'bottle') else [min(1, c * 1.25) for c in rgb], worn); soil = (.030, .024, .018) if name != 'body' else [c * .42 for c in rgb]; tone = mix(tone, soil, math_('MULTIPLY', dirt, .82)); gloss = math_('ADD', math_('ADD', rough, math_('MULTIPLY', math_('SUBTRACT', fine, .5), .22)), math_('MULTIPLY', dirt, .35), True)
    shader = new('BsdfPrincipled'); L.new(tone, shader.inputs['Base Color']); L.new(gloss, shader.inputs['Roughness']); shader.inputs['Metallic'].default_value = metal; L.new(normal, shader.inputs['Normal']); far = new('AmbientOcclusion', samples=12); far.inputs['Distance'].default_value = .30; ways = {'shader': shader.outputs[0]}; out = new('OutputMaterial')
    for key, v in (('colour', tone), ('rough', gloss), ('open', far.outputs['AO'])): q = new('Emission'); L.new(v, q.inputs[0]); ways[key] = q.outputs[0]
    m['way'] = 0; return m, (lambda key: L.new(ways[key], out.inputs['Surface']))

def as_mesh(name, p, n, mats, parts):
    q = p.reshape(-1, 3); keys, first, back = np.unique(np.round(q, 5), axis=0, return_index=True, return_inverse=True); me = bpy.data.meshes.new(name); f = back.reshape(-1, 3); bad = (f[:, 0] == f[:, 1]) | (f[:, 1] == f[:, 2]) | (f[:, 0] == f[:, 2]); assert not bad.any(), f'{bad.sum()} triangles without a size'
    me.vertices.add(len(keys)); me.vertices.foreach_set('co', q[first].ravel()); me.loops.add(len(q)); me.loops.foreach_set('vertex_index', back.reshape(-1).astype('i4')); me.polygons.add(len(p)); me.polygons.foreach_set('loop_start', np.arange(len(p), dtype='i4') * 3); me.polygons.foreach_set('loop_total', np.full(len(p), 3, 'i4')); me.polygons.foreach_set('material_index', parts.astype('i4')); [me.materials.append(m) for m in mats]; me.update(calc_edges=True); me.polygons.foreach_set('use_smooth', np.ones(len(p), bool)); me.normals_split_custom_set(n.reshape(-1, 3).tolist()); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def rows_of(s, w=0.):
    p, n, c = s.get(); q = np.round(p.reshape(-1, 3), 5).reshape(-1, 3, 3); size = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1); good = (size > 1e-10) & (q[:, 0] != q[:, 1]).any(1) & (q[:, 1] != q[:, 2]).any(1) & (q[:, 0] != q[:, 2]).any(1); p, n, c = p[good], n[good], c[good]; return p, n, np.round(c[:, 0, 0] * 255).astype(int), np.broadcast_to(w, p.shape[:2]).copy()

def build(car):
    b = Bonnet(car); M = Model(); room(M.still, b, towers=car == 'runner'); globals()[car](M, b); L = Soup(); inner_panel(L, b, {'ridge': (.12, .86, .86), 's70': (.10, .88, .84), 'runner': (.12, .84, .84), 's79': (.12, .86, .84)}[car], (1.02, 1.176, .30, .44) if car == 's70' else None); held, prop = supports(b, M.info['prop']); parts = {}
    bay = [rows_of(M.still, 0.), rows_of(M.mount, 1.)]
    for s, line, a, z in M.flex: p, n, c, _ = rows_of(s); q = p.reshape(-1, 3); near = np.concatenate([np.argmin(((v[:, None] - line[None]) ** 2).sum(2), 1) for v in np.array_split(q, max(1, len(q) // 4000))]) / (len(line) - 1); t = near * near * (3 - 2 * near); bay.append((p, n, c, (a + (z - a) * t).reshape(-1, 3)))
    parts['bay'] = tuple(np.concatenate([v[i] for v in bay]) for i in range(4)); parts['liner'] = rows_of(L)
    for t in M.turns: parts['turn-' + t['name']] = rows_of(t['soup'], 0. if t['stays'] else 1.)
    for name, s in held.items(): parts[name] = rows_of(s)
    info = dict(M.info, hinge=b.hinge.tolist(), open=CARS[car]['open'], support=prop, turns={t['name']: dict(at=list(t['at']), ratio=t['ratio'], stays=t['stays'], r=t['r']) for t in M.turns}); return b, M, parts, info

def scene(car, b, parts, info, apart=False):
    """ "apart": what moves stands alone, so that it takes no shade of a place with it """
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; made = [nodes(name, *MATS[name]) for name in NAMES]; mats = [m for m, _ in made]; P, N, C, spans = [], [], [], {}; a = -math.radians(info['open']); R = np.array(Matrix.Rotation(a, 3, 'Y')); H = np.array(info['hinge']); i = 0
    for name, (p, n, c, w) in parts.items():
        if name == 'liner': p, n = (p - H) @ R.T + H, n @ R.T
        elif name.startswith('turn-'): p = p + (np.array(info['turns'][name[5:]]['at']) if not apart else arr(1 + .5 * len(spans), 4, 1))
        elif name != 'bay':
            q = info['support']; low = arr(*q['low']); high = (arr(*q['high']) - H) @ R.T + H; f = np.array(frame(low, high)); g = f[:3, :3]
            if name == 'piston': p = p + [np.linalg.norm(high - low), 0, 0]
            p, n = (p @ g.T + low, n @ g.T) if not apart else (p + arr(.5 * len(spans), 5, 1), n)
        P.append(p); N.append(n); C.append(c); spans[name] = (i, i + len(p)); i += len(p)
    o = as_mesh('bay', *(np.concatenate(v) for v in (P, N)), mats, np.concatenate(C)); extra = []
    for name, rows, turn in (('shell', b.shell, False), ('skin', b.skin, True)):
        p, n, c = rows[..., :3], rows[..., 3:6], rows[..., 6:10]
        if turn: p, n = (p - H) @ R.T + H, n @ R.T
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; v = t.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'c'; s = t.nodes['Principled BSDF']; t.links.new(v.outputs[0], s.inputs[0]); s.inputs['Roughness'].default_value = .3; good = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) > 1e-9; p, c = p[good], c[good]; me = bpy.data.meshes.new(name); q = p.reshape(-1, 3); me.from_pydata(q.tolist(), [], np.arange(len(q)).reshape(-1, 3).tolist()); k = c.reshape(-1, 4); at = me.color_attributes.new('c', 'FLOAT_COLOR', 'CORNER'); at.data.foreach_set('color', np.concatenate([np.where(k[:, 3:] > .5, [[.45, .45, .45]], k[:, :3] ** 2.2), np.ones((len(k), 1))], 1).ravel()); me.materials.append(m); x = bpy.data.objects.new(name, me); sc.collection.objects.link(x); extra.append(x)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .53, .6, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55; sc.world = w; sc.render.engine = 'CYCLES'; return o, made, spans, extra

def look(car, folder, b, parts, info, belts):
    o, made, spans, extra = scene(car, b, parts, info); sc = bpy.context.scene; [way('shader') for _, way in made]; s = Soup(); [ribbon(s, *q) for q in belts]; p, n, c, _ = rows_of(s); as_mesh('belt', p, n, [m for m, _ in made], c)
    def light(at, to_, size, power, colour): l = bpy.data.lights.new('l', 'AREA'); l.size = size; l.energy = power; l.color = colour; x = bpy.data.objects.new('l', l); x.location = at; x.rotation_euler = (Vector(to_) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(x)
    light((2.6, -1.6, 3.0), (1.3, 0, 1), 1.2, 55, (1, .95, .88)); light((2.9, 1.8, 2.4), (1.3, 0, 1), .8, 30, (1, .8, .6)); light((1.75, 0, 2.2), (1.2, 0, 1), .5, 12, (1, 1, 1))
    only = option('--view')
    for i, (at, to_, lens) in enumerate((((2.62, 0, 2.42), (1.36, 0, 1.03), 40), ((2.35, -.85, 1.75), (1.35, -.12, 1.05), 40), ((2.35, .85, 1.75), (1.35, .12, 1.05), 40))):
        if only is not None and str(i) not in only: continue
        c = bpy.data.cameras.new('c'); c.lens = lens; x = bpy.data.objects.new('c', c); sc.collection.objects.link(x); x.location = at; x.rotation_euler = (Vector(to_) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = x; sc.cycles.samples = 8; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3; sc.render.resolution_x, sc.render.resolution_y = 1080, 720; sc.render.filepath = f'{folder}/{car}-{i}.png'; bpy.ops.render.render(write_still=True)

def ribbon(s, x, wide, line, far, thick=.004):
    d = np.gradient(line, axis=0); d[0] = d[-1] = (line[1] - line[0]) + (line[-1] - line[-2]); d /= np.linalg.norm(d, axis=1)[:, None]; n = np.stack([d[:, 1], -d[:, 0]], 1); pt = lambda a, h: np.concatenate([np.full((len(line), 1), x + a), line + n * h], 1); A, B, C, D = pt(-wide / 2, thick / 2), pt(wide / 2, thick / 2), pt(wide / 2, -thick / 2), pt(-wide / 2, -thick / 2); w3 = np.concatenate([np.zeros((len(line), 1)), n], 1)
    for P, Q, m in ((A, B, w3), (C, D, -w3), (B, C, np.tile([1., 0, 0], (len(line), 1))), (D, A, np.tile([-1., 0, 0], (len(line), 1)))): s.quads(P[:-1], P[1:], Q[1:], Q[:-1], 'belt', (m[:-1], m[1:], m[1:], m[:-1]))

def write(path, b, parts, info, uv, belts):
    """ "shell" and "bonnet" as the body of a car, see cars.py. The rest has a place in the pictures and in COLOR_0 its share of the engine """
    doc = {'asset': {'version': '2.0', 'generator': 'folio/scripts/enginebay.py'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': [{}], 'materials': [{'name': 'bay'}]}; data = bytearray()
    def add(a, kind, form, normal=False):
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(data), 'byteLength': a.nbytes}); one = {'bufferView': len(doc['bufferViews']) - 1, 'componentType': kind, 'count': len(a), 'type': form}
        if normal: one['normalized'] = True
        if form == 'VEC3': one['min'], one['max'] = a.min(0).tolist(), a.max(0).tolist()
        doc['accessors'].append(one); data.extend(a.tobytes()); data.extend(b'\0' * (-len(data) % 4)); return len(doc['accessors']) - 1
    def put(name, p, n, more, extras=None):
        turn = lambda a: np.stack([a.reshape(-1, 3)[:, 0], a.reshape(-1, 3)[:, 2], -a.reshape(-1, 3)[:, 1]], 1).astype('f4'); q, v = turn(p), turn(n); keys = np.concatenate([np.round(q, 5), np.round(v, 2)] + [np.round(m[1].reshape(len(q), -1).astype(float), 5) for m in more], 1); _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        at = {'POSITION': add(q[first], 5126, 'VEC3'), 'NORMAL': add(v[first], 5126, 'VEC3')}
        for key, a in more: at[key] = add(a.reshape(len(q), -1)[first].astype('f4'), 5126, 'VEC2') if key == 'TEXCOORD_0' else add(np.ascontiguousarray((np.clip(a.reshape(len(q), -1)[first], 0, 1) * 255).round().astype('u1')), 5121, 'VEC4', True)
        doc['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': add(back.reshape(-1).astype('u4'), 5125, 'SCALAR'), 'material': 0}]}); doc['nodes'].append({'name': name, 'mesh': len(doc['meshes']) - 1, **({'extras': extras} if extras else {})}); doc['scenes'][0]['nodes'].append(len(doc['nodes']) - 1)
    for name, rows in (('shell', b.shell), ('bonnet', b.skin)): put(name, rows[..., :3], rows[..., 3:6], [('COLOR_0', rows[..., 6:10]), ('COLOR_1', rows[..., [10, 11, 13, 12]])])
    i = 0
    for name, (p, n, c, w) in parts.items(): put(name, p, n, [('TEXCOORD_0', uv[i:i + len(p)] * [1, -1] + [0, 1]), ('COLOR_0', np.repeat(w.reshape(-1, 1), 4, 1))], info if name == 'bay' else None); i += len(p)
    x, wide, line, far = belts[0]; s = Soup(); ribbon(s, x, wide, line, far); p, n, c, _ = rows_of(s); q = p.reshape(-1, 3); near = np.argmin(((q[:, None, 1:] - line[None]) ** 2).sum(2), 1); t = far[near].reshape(-1, 3); t = np.where((t.max(1, keepdims=True) - t) > far[-1] / 2, t + far[-1], t); put('belt', p, n, [('TEXCOORD_0', np.stack([t, (p[..., 0] - x) / wide + .5], 2)), ('COLOR_0', np.ones((len(q), 4)))])
    doc['buffers'][0]['byteLength'] = len(data); text = json.dumps(doc).encode(); text += b' ' * (-len(text) % 4); open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(data), b'BIN\0') + bytes(data))
    subprocess.run([cars.ROOT + '/folio/node_modules/.bin/gltf-transform', 'draco', path, path, '--quantize-position', '14', '--quantize-normal', '9', '--quantize-color', '8', '--quantize-generic', '8', '--quantize-texcoord', '13'], check=True, stdout=subprocess.DEVNULL); print(path, os.path.getsize(path) // 1024, 'KB')

if __name__ == '__main__':
    car = sys.argv[1]; b, M, parts, info = build(car); print(car, {k: len(v[0]) for k, v in parts.items()}, 'shell', len(b.shell), 'bonnet', len(b.skin), 'hinge', b.hinge.round(3), 'under', [round(b.under(x, 0, .035), 3) for x in (.85, 1.0, 1.2, 1.4, 1.6)])
    if option('--look'): look(car, option('--look'), b, parts, info, M.belts); sys.exit()
    keep = option('--keep'); size = int(option('--size', 4096)); FOLDER = f'{cars.ROOT}/world/vehicle/engine'; os.makedirs(FOLDER, exist_ok=True)
    o, made, spans, extra = scene(car, b, parts, info, apart=True); sc = bpy.context.scene; me = o.data; bpy.context.view_layer.objects.active = o; [x.select_set(False) for x in extra]; o.select_set(True); me.uv_layers.new(name='uv'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=0, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=.0011); bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(me.loops) * 2, 'f4'); me.uv_layers['uv'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2); e, g = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; area = np.abs(e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]).sum() / 2; print('pictures filled', round(float(area), 2), flush=True)
    if '--shape' in sys.argv:
        # Only the shapes, for the pictures that are there. They fit as long as nothing in the bay itself has moved
        with bpy.data.libraries.load(f'{keep}/{car}.blend') as (there, here): here.meshes = [n for n in there.meshes if n.split('.')[0] == me.name.split('.')[0]]
        same = [m for m in here.meshes if m and len(m.loops) == len(me.loops) and 'uv' in m.uv_layers]; was = np.empty(len(me.loops) * 2, 'f4'); same and same[0].uv_layers['uv'].data.foreach_get('uv', was)
        if not same or np.abs(was.reshape(uv.shape) - uv).max() > 1e-4: sys.exit(f'{car}: the bay has changed, its pictures have to be made again')
        write(f'{FOLDER}/{car}.glb', b, parts, info, uv, M.belts); print(car, 'shapes written', flush=True); os._exit(0)
    sc.cycles.use_denoising = False; sc.render.bake.margin = 6; sc.render.bake.use_clear = True; out = {}; loops = np.empty(len(me.loops), 'i4')
    for key, samples in (('colour', 3), ('rough', 2), ('open', 6), ('normal', 4)):
        image = bpy.data.images.new(key, size, size, alpha=False, float_buffer=True, is_data=True); image.generated_color = (0, 0, 0, 1)
        for (m, way), name in zip(made, NAMES): way('shader' if key == 'normal' else key); n = m.node_tree.nodes.get('to') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'to'; n.image = image; m.node_tree.nodes.active = n
        sc.cycles.samples = samples; bpy.ops.object.bake(type='NORMAL' if key == 'normal' else 'EMIT'); a = np.empty(size * size * 4, 'f4'); image.pixels.foreach_get(a); out[key] = a.reshape(size, size, 4)[..., :3].copy(); print('baked', key, flush=True)
    # What each place is made of: drawn from the triangles, a little over their edges
    from PIL import Image, ImageDraw
    kind = Image.new('L', (size, size), 127); draw = ImageDraw.Draw(kind); mats = np.concatenate([v[2] for v in parts.values()]); level = [0 if n == 'body' else 255 if MATS[n][1] > .6 else 127 for n in NAMES]
    for value in (0, 255):
        for q in uv[np.array([level[i] == value for i in mats])]: v = [(float(x) * size, float(1 - y) * size) for x, y in q]; draw.polygon(v, fill=value, outline=value, width=3) if size > 1500 else draw.polygon(v, fill=value, outline=value)
    kind = np.asarray(kind, 'f4')[::-1] / 255; srgb = lambda c: np.clip(c, 0, 1) ** (1 / 2.2); colour = np.concatenate([srgb(out['colour']), kind[..., None]], 2); relief = np.concatenate([out['normal'][..., :2], np.clip(out['rough'][..., :1], .04, 1), np.clip(out['open'][..., :1], 0, 1)], 2); flip = lambda a: Image.fromarray((np.clip(a[::-1], 0, 1) * 255 + .5).astype('u1'))
    if keep: os.makedirs(keep, exist_ok=True); [flip(a).save(f'{keep}/{car}-{n}.png') for n, a in (('colour', srgb(out['colour'])), ('normal', out['normal']), ('roughness', out['rough']), ('occlusion', out['open']))]; bpy.ops.wm.save_as_mainfile(filepath=f'{keep}/{car}.blend', compress=True)
    with tempfile.TemporaryDirectory() as folder:
        for name, data in ((car, colour), (car + '-relief', relief)):
            # Alpha is no veil here, so each channel is made smaller by itself
            for tail, wide in (('', 2048), ('-low', 1024)):
                k = size // min(wide, size); small = data.reshape(size // k, k, size // k, k, 4).mean((1, 3)); png, file = f'{folder}/a.png', f'{FOLDER}/{name}{tail}.ktx'; flip(small).save(png); subprocess.run(['toktx', '--t2', '--encode', 'uastc', '--uastc_quality', '2', '--uastc_rdo_l', '1.5', '--zcmp', '18', '--genmipmap', '--assign_oetf', 'linear', '--assign_primaries', 'none', file, png], check=True); print(file, os.path.getsize(file) // 1024, 'KB', flush=True)
    write(f'{FOLDER}/{car}.glb', b, parts, info, uv, M.belts)
