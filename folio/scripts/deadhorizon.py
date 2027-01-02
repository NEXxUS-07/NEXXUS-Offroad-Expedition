"""What one sees behind the land of the Dead Zone: mountains with forest, the closed power station on its height, and the old road that climbs to it in
bends with a lamp at each. An invented place. Modelled and lit here, drawn once all the way round, and hung around the eye by Worlds/deadzoneLight.js.

    python scripts/deadhorizon.py --masters <folder of deadtextures.py> [--size 8192] [--samples 96] [--raw <folder>]           needs bpy, numpy, scipy and Pillow

Writes world/terrain/dead-horizon.webp and -small: 360 degrees to the side, LOW to HIGH degrees upwards, the station in the middle. Mist is laid on from how far
away each point is. Its colours are parts of that of the mist, so that the game can change it
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Vector
from PIL import Image
from scipy.ndimage import map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/../../world/terrain'; option = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
SIZE, SAMPLES, MASTERS, RAW = int(option('--size', 8192)), int(option('--samples', 96)), option('--masters'), option('--raw', '/tmp')
LOW, HIGH, EYE = -14., 30., 62.
r = np.random.default_rng(11); smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)); deg = np.degrees
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; col = scene.collection
def noise(x, y, cell, seed):
    g = np.random.default_rng(seed).random((64, 64)); return map_coordinates(g, [np.asarray(y, float) / cell, np.asarray(x, float) / cell], order=3, mode='grid-wrap')
def fbm(x, y, cell, seed, n=5): return sum(.5 ** i * (noise(x + 31 * i, y - 17 * i, cell / 2.1 ** i, seed + i) - .5) for i in range(n))

# ------------------------------------------------------------------------------------------------------------------------- Surfaces
def image(name, kind): i = bpy.data.images.load(f'{MASTERS}/{name}-{kind}-4096.png'); i.colorspace_settings.name = 'sRGB' if kind == 'colour' else 'Non-Color'; return i
def material(name, source=None, metres=6., tint=(1, 1, 1), rough=.7, metal=0., glow=None, bump=.5, dark=1.):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if glow: b.inputs['Emission Color'].default_value = (*glow[:3], 1); b.inputs['Emission Strength'].default_value = glow[3]
    if source:
        at = n.new('ShaderNodeTexCoord'); g = n.new('ShaderNodeMapping'); g.inputs['Scale'].default_value = [1 / metres] * 3; l.new(at.outputs['Object'], g.inputs[0]); t = n.new('ShaderNodeTexImage'); t.image = image(source, 'colour'); t.projection = 'BOX'; t.projection_blend = .2; l.new(g.outputs[0], t.inputs[0])
        k = n.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.blend_type = 'MULTIPLY'; k.inputs[0].default_value = 1; l.new(t.outputs[0], k.inputs[6]); k.inputs[7].default_value = (*[v * dark for v in tint], 1)
        big = n.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = .035; big.inputs['Detail'].default_value = 6; l.new(at.outputs['Object'], big.inputs[0]); k2 = n.new('ShaderNodeMix'); k2.data_type = 'RGBA'; k2.blend_type = 'MULTIPLY'; k2.inputs[0].default_value = .75; l.new(k.outputs[2], k2.inputs[6]); ramp = n.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = .36; ramp.color_ramp.elements[0].color = (.25, .25, .25, 1); ramp.color_ramp.elements[1].position = .62; l.new(big.outputs[0], ramp.inputs[0]); l.new(ramp.outputs[0], k2.inputs[7]); l.new(k2.outputs[2], b.inputs['Base Color'])
        h = n.new('ShaderNodeTexImage'); h.image = image(source, 'relief'); h.projection = 'BOX'; l.new(g.outputs[0], h.inputs[0]); s = n.new('ShaderNodeSeparateColor'); l.new(h.outputs[0], s.inputs[0]); u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = metres * .06; l.new(s.outputs[2], u.inputs['Height']); l.new(u.outputs[0], b.inputs['Normal'])
    else: b.inputs['Base Color'].default_value = (*tint, 1)
    return m
ROCK = material('rock', 'rock', 46, (.62, .66, .7), .75, bump=.9); SOIL = material('soil', 'rock', 30, (.2, .2, .15), .95, bump=.3); WALL = material('wall', 'concrete', 26, (.72, .75, .78), .8, bump=.3); TOWER = material('tower', 'concrete', 62, (.78, .82, .86), .85, bump=.25); DARK = material('dark', 'concrete', 22, (.22, .22, .23), .8); RUST = material('rust', 'steel', 16, (.42, .2, .11), .6, .3); IRON = material('iron', None, 1, (.045, .05, .055), .6, .5); GLASS = material('glass', None, 1, (.008, .01, .013), .15)
ROAD = material('road', 'road', 30, (.55, .58, .62), .22, bump=.1); BARK = material('needles', None, 1, (.011, .019, .015), .95); BARK2 = material('needles2', None, 1, (.02, .028, .02), .95); BARE = material('bare', None, 1, (.05, .046, .042), .9); LAMP = material('lamp', None, 1, (1, 1, 1), .5, glow=(1, .5, .16, 420)); RED = material('red', None, 1, (1, 1, 1), .5, glow=(1, .05, .03, 160)); WATER = material('water', None, 1, (.02, .03, .035), .05)
def mesh(name, v, f, mat, flat=True):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, p)) for p in f]); m.update(); [m.materials.append(x) for x in (mat if isinstance(mat, list) else [mat])]; o = bpy.data.objects.new(name, m); col.objects.link(o)
    if not flat: m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    return o
class Solid:
    def __init__(s): s.v, s.f = [], []
    def box(s, x, y, z, w, d, h, turn=0., tilt=0.):
        c, q = math.cos(turn), math.sin(turn); n = len(s.v)
        for k in (0, h):
            for a, b in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)): s.v.append((x + a * c - b * q + tilt * k, y + a * q + b * c, z + k))
        s.f += [[n + i for i in f] for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    def tube(s, a, b, r0, r1=None, n=10):
        a, b = np.array(a, float), np.array(b, float); w = b - a; w /= np.linalg.norm(w); u = np.cross(w, (0, 0, 1) if abs(w[2]) < .9 else (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(w, u); k = len(s.v)
        for p, r_ in ((a, r0), (b, r0 if r1 is None else r1)): s.v += [tuple(p + r_ * (math.cos(t) * u + math.sin(t) * v)) for t in np.arange(n) / n * 2 * math.pi]
        s.f += [[k + i, k + (i + 1) % n, k + n + (i + 1) % n, k + n + i] for i in range(n)] + [[k + n + i for i in range(n)], [k + n - 1 - i for i in range(n)]]
    def done(s, name, mat): return mesh(name, s.v, s.f, mat)

# ------------------------------------------------------------------------------------------------------------------------- The land
# x is to the front (the middle of the picture), y to the left. The station stands on a shelf ahead
def front(az, a, b): return 1 - smooth(a, b, np.abs(az))
def land(x, y):
    R = np.hypot(x, y); az = deg(np.arctan2(y, x)); k = noise(x, y, 520, 3); first = 265 + 150 * noise(x, y, 340, 5); top = 84 + 128 * noise(np.cos(np.radians(az)) * 900, np.sin(np.radians(az)) * 900, 260, 7)
    h = -34 + top * smooth(first, first + 330, R) + (150 + 330 * k) * smooth(820, 1900, R) * (1 - .55 * front(az, 20, 60)); h += fbm(x, y, 260, 21) * 120 * smooth(200, 600, R) + np.abs(fbm(x, y, 120, 31)) * -60 * smooth(240, 500, R)
    shelf = front(az, 34, 47) * smooth(610, 690, R) * (1 - smooth(1250, 1700, R)); h = h * (1 - shelf) + (92 + 5 * fbm(x, y, 200, 41)) * shelf; slope = front(az, 36, 52) * smooth(240, 300, R) * (1 - smooth(640, 700, R)); h = h * (1 - slope * .9) + (-22 + 114 * smooth(235, 700, R) + 46 * fbm(x, y, 150, 43)) * slope * .9
    beds = 13.; t = (h + 6 * noise(x, y, 90, 51)) / beds; c = smooth(.5, .75, noise(x, y, 170, 53)) * smooth(260, 340, R) * (1 - shelf); return h + (beds * (np.floor(t) + smooth(.15, .7, t % 1)) - t * beds) * c * .9
# The road in bends, from the floor of the valley to the gate: laid into the slope, which is cut for it
turns = [(-5, 236), (-15, 272), (-18, 290), (-11, 318), (9, 352), (16, 372), (12, 396), (-15, 430), (-21, 452), (-16, 478), (8, 520), (13, 540), (8, 562), (-6, 610), (-9, 640), (-4, 690), (2, 760)]
def bends(points, step=3.):
    p = np.array([(math.cos(math.radians(a)) * d, math.sin(math.radians(a)) * d) for a, d in points]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; from_ = np.arange(0, s[-1], step)
    from scipy.interpolate import PchipInterpolator; q = np.column_stack([PchipInterpolator(s, p[:, i])(from_) for i in (0, 1)]); return q
ways = [bends(turns), bends([(58, 300), (50, 345), (66, 400), (72, 425), (66, 450), (50, 500), (46, 530), (52, 560), (70, 640), (86, 760)]), bends([(-64, 290), (-78, 340), (-62, 400), (-57, 425), (-63, 450), (-82, 520), (-88, 560), (-80, 640)]), bends([(168, 300), (182, 360), (166, 430), (160, 455), (166, 480), (186, 560), (196, 700)])]
roads = []
for q in ways: z = land(q[:, 0], q[:, 1]); z = np.convolve(np.pad(z, 30, mode='edge'), np.ones(61) / 61, 'valid'); roads.append(np.column_stack([q, z]))
every = np.concatenate(roads)
from scipy.spatial import cKDTree
tree_ = cKDTree(every[:, :2])
def ground(x, y): h = land(x, y); d, i = tree_.query(np.stack([np.ravel(x), np.ravel(y)], -1)); d, z = d.reshape(np.shape(x)), every[i, 2].reshape(np.shape(x)); k = 1 - smooth(8, 26, d); return h * (1 - k) + (z - .6) * k, d
A, Rr = np.meshgrid(np.radians(np.arange(0, 360, .22)), np.exp(np.linspace(np.log(150), np.log(3600), 330))); X, Y = np.cos(A) * Rr, np.sin(A) * Rr; H, near = ground(X, Y); n, m = X.shape; at = np.arange(n * m).reshape(n, m); b = np.roll(at, -1, 1)
F = np.stack([at[:-1], b[:-1], b[1:], at[1:]], -1).reshape(-1, 4); gr = np.gradient(H, axis=0) / np.maximum(1, np.gradient(Rr, axis=0)); ga = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2 / (Rr * math.radians(.22)); steep = np.hypot(gr, ga)
o = mesh('land', np.stack([X, Y, H], -1).reshape(-1, 3), F, [ROCK, SOIL], False); bare = (steep[:-1] + .5 * (noise(X, Y, 60, 61)[:-1] - .5) < .62).ravel(); o.data.polygons.foreach_set('material_index', bare.astype('i4'))
lights = []
def lamp(x, y, z, power=9000): lights.append((x, y, z)); L = bpy.data.lights.new('lamp', 'POINT'); L.energy = power; L.color = (1, .5, .17); L.shadow_soft_size = .5; q = bpy.data.objects.new('lamp', L); q.location = (x, y, z - .8); col.objects.link(q)
masts, heads, rails = Solid(), Solid(), Solid()
for k, w in enumerate(roads):
    t = np.gradient(w[:, :2], axis=0); t /= np.hypot(*t.T)[:, None]; s = np.column_stack([-t[:, 1], t[:, 0]]); v = np.concatenate([np.column_stack([w[:, :2] + s * e, w[:, 2] + .3]) for e in (-6, 6)]); c = len(w); mesh('road', v, [(i, i + 1, c + i + 1, c + i) for i in range(c - 1)], ROAD)
    for i in range(4, c - 3, 15 if k == 0 else 21):
        p = w[i, :2] + s[i] * 5.4; masts.tube((*p, w[i, 2]), (*p, w[i, 2] + 9), .16, .1, 6); e = w[i, :2] + s[i] * 3.4; masts.tube((*p, w[i, 2] + 9), (*e, w[i, 2] + 9.5), .09, None, 5)
        if r.random() < (.86 if k == 0 else .6): heads.box(*e, w[i, 2] + 9.2, .9, .9, .35); lamp(*e, w[i, 2] + 9.1)
    for e in (-5.1, 5.1):
        for i in range(0, c - 3, 3):
            if r.random() < .82: a_, b_ = w[i], w[i + 3]; rails.tube((*(a_[:2] + s[i] * e * 1.3), a_[2] + .9), (*(b_[:2] + s[i + 3] * e * 1.3), b_[2] + .9), .3, None, 4)
masts.done('masts', IRON); heads.done('heads', LAMP); rails.done('rails', WALL)

# ------------------------------------------------------------------------------------------------------------------------- The station
at_ = lambda az, d: (math.cos(math.radians(az)) * d, math.sin(math.radians(az)) * d); G = 92.
def cooling(az, d, tall, broken):
    x, y = at_(az, d); T = np.linspace(0, 1, 60); R_ = (29 + 27 * np.abs((T - .74) / .74) ** 1.75) / 148 * tall; N = 160; th = np.arange(N) / N * 2 * np.pi; top = np.full(N, tall)
    if broken: top = tall * (.74 + .09 * np.sin(th * 2 + 2.2) + .05 * np.sin(th * 5 + 1) + .045 * np.repeat(r.random(N // 4), 4) + .02 * r.random(N))
    V = [(x + (R_[j] - e) * math.cos(a), y + (R_[j] - e) * math.sin(a), G + 9 + min(T[j] * tall, top[i])) for e in (0, 1.6) for j in range(60) for i, a in enumerate(th)]; q = lambda j, i, e: e * 60 * N + j * N + i % N
    mesh('tower', V, [(q(j, i, 0), q(j, i + 1, 0), q(j + 1, i + 1, 0), q(j + 1, i, 0)) for j in range(59) for i in range(N)] + [(q(j, i + 1, 1), q(j, i, 1), q(j + 1, i, 1), q(j + 1, i + 1, 1)) for j in range(59) for i in range(N)], TOWER, False)
    legs = Solid(); [legs.tube((x + R_[0] * math.cos(a) * 1.05, y + R_[0] * math.sin(a) * 1.05, G - 4), (x + R_[0] * math.cos(a + s * .075) * .99, y + R_[0] * math.sin(a + s * .075) * .99, G + 9.5), .9, None, 5) for a in np.arange(42) / 42 * 2 * np.pi for s in (-1, 1)]; legs.done('legs', WALL)
    ribs = Solid(); step = Solid(); [step.tube((x - (R_[j] + .7) * math.cos(math.radians(az + 38)), y - (R_[j] + .7) * math.sin(math.radians(az + 38)), G + 9 + T[j] * tall), (x - (R_[j + 1] + .7) * math.cos(math.radians(az + 38)), y - (R_[j + 1] + .7) * math.sin(math.radians(az + 38)), G + 9 + T[j + 1] * tall), .5, None, 4) for j in range(0, 40)]; step.done('ladder', IRON)
    if not broken: red = Solid(); [red.box(x + (R_[-1] + .5) * math.cos(a), y + (R_[-1] + .5) * math.sin(a), G + 9 + tall, 1.3, 1.3, 1.3) for a in np.arange(6) / 6 * 2 * np.pi + .3]; red.done('red', RED)
cooling(23, 890, 196, False); cooling(11.5, 990, 190, True)
walls, panes, darks, pipes, iron, reds = Solid(), Solid(), Solid(), Solid(), Solid(), Solid()
def hall(az, d, w, deep, tall, rows, cols, mat=walls, hole=.35, turn=None):
    """A hall that looks at the eye, with rows of windows, pillars between them and a broken edge of the roof"""
    x, y = at_(az, d); a = math.radians(az) + math.pi / 2 if turn is None else turn; c, s = math.cos(a), math.sin(a); mat.box(x, y, G - 8, w, deep, tall + 8, a); f = (-(-s) * 0, 0); nx, ny = s, -c
    if nx * x + ny * y > 0: nx, ny = -nx, -ny
    fx, fy = x + nx * deep / 2, y + ny * deep / 2
    for i in range(cols + 1): u = (i / cols - .5) * w; mat.box(fx + c * u + nx * .5, fy + s * u + ny * .5, G - 2, 1.3, 1.6, tall + 2.5, a)
    for j in range(rows):
        z = G + tall * (j + .32) / rows; hh = tall / rows * .52
        for i in range(cols):
            u = ((i + .5) / cols - .5) * w; (darks if r.random() < hole else panes).box(fx + c * u + nx * .1, fy + s * u + ny * .1, z, w / cols * .7, .5, hh, a)
            for q in (-.17, .17): iron.box(fx + c * (u + q * w / cols) + nx * .45, fy + s * (u + q * w / cols) + ny * .45, z, .35, .3, hh, a)
    for i in range(int(w / 7)): u = r.uniform(-.48, .48) * w; mat.box(x + c * u, y + s * u, G + tall - .5, r.uniform(2, 7), deep * .8, r.uniform(.8, 3.4), a)
    return fx, fy, c, s, nx, ny
hall(-1, 830, 78, 46, 46, 3, 10); hall(-4.6, 800, 40, 50, 66, 4, 5); hall(-13, 790, 150, 40, 30, 2, 20); hall(-19, 840, 62, 40, 50, 3, 8); hall(3.6, 850, 60, 40, 30, 2, 9); hall(16.5, 770, 62, 28, 20, 2, 9); hall(-30, 720, 96, 44, 47, 4, 11, darks, .8); hall(-38, 690, 50, 34, 30, 3, 6, darks, .8); hall(30, 800, 90, 30, 24, 2, 12)
x, y = at_(-8.6, 850); walls.tube((x, y, G - 6), (x, y, G + 62), 30, 30, 40); dome = [(x + 30.5 * math.cos(a) * math.cos(b_), y + 30.5 * math.sin(a) * math.cos(b_), G + 62 + 17 * math.sin(b_)) for b_ in np.linspace(0, math.pi / 2, 12) for a in np.arange(48) / 48 * 2 * np.pi]; mesh('dome', dome, [(j * 48 + i, j * 48 + (i + 1) % 48, j * 48 + 48 + (i + 1) % 48, j * 48 + 48 + i) for j in range(11) for i in range(48)], WALL, False)
for a in np.arange(24) / 24 * 2 * np.pi: walls.box(x + 30.4 * math.cos(a), y + 30.4 * math.sin(a), G, 1.6, 1.2, 64, a)
for z in (18, 40, 61): walls.tube((x, y, G + z), (x, y, G + z + 2), 31.4, 31.4, 40)
for az, d, tall, w in ((-12, 870, 138, 4.2), (-23.5, 820, 96, 3), (7.2, 800, 84, 2.8), (-2.6, 890, 104, 3.2)):
    x, y = at_(az, d); pipes.tube((x, y, G - 5), (x, y, G + tall), w, w * .7, 16); reds.box(x, y, G + tall, 2, 2, 2); [iron.tube((x, y, G + tall * k), (x, y, G + tall * k + 1), w * .7 + 2.2, None, 14) for k in (.55, .8, .97)]
    for s in (-1, 1): iron.tube((x + s * (w + 1), y, G), (x, y, G + tall * .8), .3, None, 4)
# Bridges of pipes between the halls and down to the slope
def rack(points, high=12., n=4):
    P = [np.array((*at_(a, d), G + z)) for a, d, z in points]
    for a, b_ in zip(P, P[1:]):
        L = np.linalg.norm(b_ - a); side = np.cross((b_ - a) / L, (0, 0, 1))
        for k in range(n): off = side * (k - (n - 1) / 2) * 2.1 + np.array((0, 0, high + (k % 2) * 2.2)); pipes.tube(a + off, b_ + off, .55 + .5 * (k % 3 == 1), None, 8)
        for t in np.arange(0, 1.001, 13 / L):
            p = a + (b_ - a) * t
            for s in (-1, 1): iron.tube(p + side * s * 4.6 - (0, 0, 26), p + side * s * 4.6 + (0, 0, high + 3.4), .42, None, 5)
            iron.tube(p - side * 4.9 + (0, 0, high - .8), p + side * 4.9 + (0, 0, high - .8), .36, None, 4); iron.tube(p - side * 4.6 + (0, 0, high - 9), p + side * 4.6 + (0, 0, high - 1), .2, None, 4)
rack([(-27, 700, -3), (-18, 720, 0), (-9, 745, 2), (0, 752, 2), (9, 745, 0), (18, 735, -2), (27, 750, 0)]); rack([(-20, 690, -4), (-34, 640, -14)], 13, 3); rack([(4, 750, 2), (6, 850, 2)], 20, 3)
def pylon(x, y, z, tall, turn):
    thick = type('T', (), dict(tube=lambda s, a, b, r0, r1=None, n=4: iron.tube(a, b, r0 * 1.9, None if r1 is None else r1 * 1.9, n)))()
    c, s = math.cos(turn), math.sin(turn); q = lambda u, v, h: (x + u * c - v * s, y + u * s + v * c, z + h)
    for a, b_ in ((-1, -1), (1, -1), (1, 1), (-1, 1)): thick.tube(q(a * 4, b_ * 4, -6), q(a * .8, b_ * .8, tall * .72), .28, .2, 4); thick.tube(q(a * .8, b_ * .8, tall * .72), q(a * .3, b_ * .3, tall), .2, .14, 4)
    for j in range(8):
        k0, k1 = j / 8, (j + 1) / 8; w0, w1 = 4 - 3.2 * k0, 4 - 3.2 * k1; h0, h1 = tall * .72 * k0, tall * .72 * k1
        for a, b_ in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))): thick.tube(q(a[0] * w0, a[1] * w0, h0), q(b_[0] * w1, b_[1] * w1, h1), .13, None, 3); thick.tube(q(b_[0] * w0, b_[1] * w0, h0), q(a[0] * w1, a[1] * w1, h1), .13, None, 3)
    ends = []
    for h, w in ((.7, 9), (.82, 12), (.93, 7)):
        for a in (-1, 1): thick.tube(q(0, 0, tall * h + 1.5), q(a * w, 0, tall * h), .18, .1, 4); thick.tube(q(0, 0, tall * h - 1.5), q(a * w, 0, tall * h), .18, .1, 4); thick.tube(q(a * w, 0, tall * h), q(a * w, 0, tall * h - 3), .12, None, 4); ends.append(np.array(q(a * w, 0, tall * h - 3)))
    return ends
lines = [[(-33, 560), (-26, 610), (-21, 665), (-15.5, 760), (-15, 900)], [(40, 900), (33, 840), (20, 1050), (6, 1150)], [(-60, 1000), (-50, 900), (-41, 800), (-35, 745)], [(95, 620), (80, 660), (64, 720), (48, 800)], [(-110, 540), (-128, 560), (-146, 560), (-165, 600)], [(128, 600), (143, 560), (158, 580), (176, 640)]]
for w in lines:
    last = None
    for i, (az, d) in enumerate(w):
        x, y = at_(az, d); z = float(ground(np.array([x]), np.array([y]))[0][0]); e = pylon(x, y, z, 52, math.radians(az) + math.pi / 2)
        if last:
            for a, b_ in zip(last, e):
                P = [a + (b_ - a) * t - np.array((0, 0, 4 * 9 * t * (1 - t))) for t in np.linspace(0, 1, 15)]; [iron.tube(p, q, .17, None, 3) for p, q in zip(P, P[1:])]
        last = e
# The broken line of the railway over an arm of the valley
def viaduct(az, d, n, gone):
    x, y = at_(az, d); a = math.radians(az) + math.pi / 2 + .5; c, s = math.cos(a), math.sin(a)
    for i in range(n):
        u = (i - n / 2) * 22; px, py = x + c * u, y + s * u; z = float(ground(np.array([px]), np.array([py]))[0][0]); top = 26.
        if i in gone: darks.box(px, py, z - 3, 6, 5, max(4, (top - z) * .45), a, .06); continue
        for v in (-1, 1): pipes.tube((px - s * v * 5, py + c * v * 5, z - 4), (px - s * v * 2.2, py + c * v * 2.2, top), .7, None, 6)
        for k in np.linspace(z, top, 5)[1:]: pipes.tube((px + s * 4, py - c * 4, k - 8), (px - s * 3, py + c * 3, k), .35, None, 4); pipes.tube((px - s * 4, py + c * 4, k - 8), (px + s * 3, py - c * 3, k), .35, None, 4)
        if i + 1 not in gone: darks.box(px + c * 11, py + s * 11, top, 22.4, 6.4, 2.4, a); [pipes.tube((px + c * (q - 11 + 11), py + s * (q - 11 + 11), top + (2.4 if k % 2 else 8)), (px + c * (q - 5.5 + 11), py + s * (q - 5.5 + 11), top + (8 if k % 2 else 2.4)), .3, None, 4) for k, q in enumerate((0, 5.5, 11, 16.5))]; pipes.tube((px, py, top + 8), (px + c * 22, py + s * 22, top + 8), .35, None, 4)
viaduct(42, 330, 13, (5, 6, 7)); viaduct(-118, 360, 15, (8, 9)); 
for s_, name, mat in ((walls, 'walls', WALL), (panes, 'panes', GLASS), (darks, 'darks', DARK), (pipes, 'pipes', RUST), (iron, 'iron', IRON), (reds, 'reds', RED)): s_.done(name, mat)
for az, d, z in ((-27, 700, 8), (-16, 735, 9), (-6, 750, 10), (2, 760, 9), (12, 745, 8), (22, 750, 8), (-3, 790, 20)): lamp(*at_(az, d), G + z, 16000)
# Towns without people, on other slopes
for az, d, k in ((98, 560, 5), (-95, 600, 4), (150, 640, 5), (-150, 620, 4)):
    block, hole = Solid(), Solid()
    for i in range(k):
        x, y = at_(az + (i - k / 2) * 5, d + r.uniform(-40, 60)); z = float(ground(np.array([x]), np.array([y]))[0][0]); a = math.radians(az) + math.pi / 2 + r.uniform(-.4, .4); w, t = r.uniform(34, 60), r.uniform(18, 34); block.box(x, y, z - 8, w, 13, t + 8, a); c, s = math.cos(a), math.sin(a)
        for j in range(int(t / 3)):
            for q in range(int(w / 3.6)):
                for side in (-1, 1): u = (q + .5) * 3.6 - w / 2; hole.box(x + c * u - s * side * 6.5, y + s * u + c * side * 6.5, z + 1 + j * 3, 1.8, .3, 1.6, a)
    block.done('town', WALL); hole.done('holes', GLASS)
# ------------------------------------------------------------------------------------------------------------------------- The forest
def conifer(seed, slim, thin):
    q = np.random.default_rng(seed); V, F = [], []; n = 15
    for j in range(n):
        t = j / n; z = .1 + .9 * t; w = slim * (1 - t) ** .8 * q.uniform(.78, 1.12); k = 11; base = len(V); V.append((0, 0, z + .085)); a0 = q.uniform(0, 6)
        for i in range(k * 2): a = a0 + i / k / 2 * 2 * np.pi; rr = w * (1 if i % 2 else .42) * q.uniform(.7 if thin else .85, 1.1); V.append((rr * math.cos(a), rr * math.sin(a), z - (.075 if i % 2 else .01) * (1.15 - t)))
        F += [(base, base + 1 + i, base + 1 + (i + 1) % (k * 2)) for i in range(k * 2)]
    b = len(V); V += [(.008 * math.cos(a), .008 * math.sin(a), 0) for a in (0, 2.1, 4.2)] + [(0, 0, 1.02)]; F += [(b, b + 1, b + 3), (b + 1, b + 2, b + 3), (b + 2, b, b + 3)]; return V, F
def bare(seed):
    q = np.random.default_rng(seed); s = Solid(); s.tube((0, 0, 0), (.02, .01, 1), .012, .002, 4)
    for _ in range(22): z = q.uniform(.3, .92); a = q.uniform(0, 6.28); L = .3 * (1.1 - z); e = (L * math.cos(a), L * math.sin(a), z + L * .9); s.tube((0, 0, z), e, .005, .001, 3); f = (e[0] * .5 + .08 * math.cos(a + 1), e[1] * .5 + .08 * math.sin(a + 1), z + L * .8); s.tube((e[0] * .4, e[1] * .4, z + L * .36), f, .002, .001, 3)
    return s.v, s.f
kinds = [(*conifer(1, .17, 0), BARK), (*conifer(2, .13, 1), BARK), (*conifer(3, .21, 1), BARK2), (*conifer(4, .15, 0), BARK2), (*bare(5), BARE)]; count = 0; az0 = lambda a: (deg(a) + 180) % 360 - 180
def plant(number, least, most, tall, where):
    global count; a = r.uniform(0, 2 * np.pi, number); d = np.sqrt(r.uniform(least ** 2, most ** 2, number)); x, y = np.cos(a) * d, np.sin(a) * d; z, w = ground(x, y); e = 4.; g = np.hypot(land(x + e, y) - land(x - e, y), land(x, y + e) - land(x, y - e)) / 2 / e; az = deg(a); az = (az + 180) % 360 - 180; ok = (g < r.uniform(.5, 1.5, number)) & (w > 9 + 19 * (np.hypot(x, y) < 700) * (front(az0(a), 24, 34))) & (noise(x, y, 70, 71) + .3 * noise(x, y, 23, 72) > where + .25 * (g > .8)) & ~((np.abs(az) < 42) & (d > 645) & (d < 1230)); x, y, z = x[ok], y[ok], z[ok]; pick = r.integers(0, 24, len(x))
    for k in range(24):
        q = pick == k; kind = [0, 1, 0, 2, 3, 1, 0, 4][k % 8]; parent = mesh('spots', np.stack([x[q], y[q], z[q] - .5], -1), [], BARK); v, f, mat = kinds[kind]; size = tall * (.55 + .75 * ((k * .618) % 1)); c, s = math.cos(k), math.sin(k); child = mesh('tree', [((u * c - w_ * s) * size, (u * s + w_ * c) * size, h * size) for u, w_, h in v], f, mat); child.parent = parent; parent.instance_type = 'VERTS'; parent.show_instancer_for_render = False; count += int(q.sum())
plant(70000, 215, 760, 17, .5); plant(70000, 700, 1500, 19, .42); plant(60000, 1400, 2800, 30, .35); print('trees', count, 'lamps', len(lights))

# ------------------------------------------------------------------------------------------------------------------------- The picture
w = bpy.data.worlds.new('night'); scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.30, .46, .68, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .62
m = bpy.data.lights.new('moon', 'SUN'); m.energy = 2.1; m.color = (.62, .78, 1); m.angle = .05; q = bpy.data.objects.new('moon', m); q.rotation_euler = Vector((.34, -.78, -.52)).to_track_quat('-Z', 'Y').to_euler(); col.objects.link(q)
c = bpy.data.cameras.new('eye'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; c.latitude_min, c.latitude_max = math.radians(LOW), math.radians(HIGH); c.longitude_min, c.longitude_max = -math.pi, math.pi; c.clip_end = 9000; q = bpy.data.objects.new('eye', c); q.location = (0, 0, EYE); q.rotation_euler = (math.pi / 2, 0, -math.pi / 2); col.objects.link(q); scene.camera = q
scene.render.engine = 'CYCLES'; y = scene.cycles; y.samples = SAMPLES; y.use_denoising = True; y.max_bounces = 3; y.device = 'CPU'; y.use_light_tree = True; y.sample_clamp_indirect = 4; scene.render.film_transparent = True; scene.render.resolution_x = SIZE; scene.render.resolution_y = int(round(SIZE * (HIGH - LOW) / 360)); scene.render.threads_mode = 'AUTO'
layer = scene.view_layers[0]; f = scene.render.image_settings; f.file_format = 'OPEN_EXR'; f.color_mode = 'RGBA'; f.color_depth = '32'
def draw(name): scene.render.filepath = f'{RAW}/{name}.exr'; bpy.ops.render.render(write_still=True); i = bpy.data.images.load(f'{RAW}/{name}.exr'); i.colorspace_settings.name = 'Non-Color'; a = np.empty(i.size[0] * i.size[1] * 4, 'f4'); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)[::-1]
if '--again' not in sys.argv:
    scene.view_settings.view_transform = 'Raw' if 'Raw' in [v.name for v in type(scene.view_settings).bl_rna.properties['view_transform'].enum_items] else scene.view_settings.view_transform; np.save(f'{RAW}/horizon-light.npy', draw('light'))
    far = bpy.data.materials.new('far'); far.use_nodes = True; n, l = far.node_tree.nodes, far.node_tree.links; e = n.new('ShaderNodeEmission'); g = n.new('ShaderNodeCameraData'); l.new(g.outputs['View Distance'], e.inputs['Strength']); l.new(e.outputs[0], n['Material Output'].inputs[0]); layer.material_override = far; y.samples = 4; y.use_denoising = False; w.node_tree.nodes['Background'].inputs[1].default_value = 0; np.save(f'{RAW}/horizon-far.npy', draw('far'))
