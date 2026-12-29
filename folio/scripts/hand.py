"""
Makes the driver's glove and sleeve: world/vehicle/interior/hand.glb and hand-low.glb, the left one, with glove (colour, alpha: gloss) and
glove-relief (slope of the surface, how open it is to the light) as .ktx, "-low" for phones. The game turns it over for the right.

    PATH=$PATH:$PWD/node_modules/.bin python scripts/hand.py [size]
    needs bpy, scikit-image (with scipy) and, on the PATH, gltf-transform and toktx. MASTERS=folder also writes the 4K pictures: colour, normal, roughness, occlusion

The shape is a field of distances around the bones of a hand that holds a rim. A light mesh is taken from it, and everything finer (seams, thread,
holes, folds, the grain of leather) is calculated for each point of the pictures. The rim is a tube along x through the middle of everything, bent
towards - y. +z is towards the driver, +y is where the fingers begin. Metres
"""
import json, math, os, subprocess, sys, tempfile
import bpy, bmesh
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from scipy.ndimage import map_coordinates
from skimage.measure import marching_cubes

HERE = os.path.dirname(os.path.abspath(__file__)); FOLDER = os.path.abspath(f'{HERE}/../../world/vehicle/interior')
SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 4096
TUBE, BEND = .0165, .19                       # The rim: how thick, how wide. The game moves the fingers for a thicker or thinner one
DEEP = 1.6                                    # The steepest slope a picture can hold, the same in Cabin.js
SPLIT = .25                                   # Of the pictures belongs to the arm
V = lambda *p: np.array(p, 'f4'); unit = lambda a: a / np.linalg.norm(a)
WRIST = V(-.020, -.033, .087); FORE = unit(V(-.48, .05, .87))                  # Where the forearm goes in the pose of the model
TOP = unit(V(0, .057, .062) - FORE * float(V(0, .057, .062) @ FORE)); ACROSS = np.cross(TOP, FORE)      # Its back, and across it
CUFF, ELBOW, UPPER = .060, .28, .52           # Metres from the wrist: the end of the glove, the elbow, the end of the sleeve
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
bell = lambda x, w: np.exp(-(x / w) ** 2)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def bent(p): q = p.copy(); q[:, 1] += p[:, 0] ** 2 / 2 / BEND; return q
def straight(p): return V(p[0], p[1] - p[0] ** 2 / 2 / BEND, p[2])

# --- Bones: knuckle, two joints and the tip of each finger as (y, z), its place along x at both ends, how thick it is
D = math.radians; at = lambda angle, far: (math.sin(D(angle)) * far, math.cos(D(angle)) * far)
FINGERS = []
for x0, x1, k, thick, up in ((.0325, .0335, .98, .0102, -.0005), (.0112, .0115, 1.04, .0106, .002), (-.0103, -.0100, 1.0, .0102, .0008), (-.0306, -.0300, .87, .0091, -.0035)):
    far = TUBE + thick * .90; way = [(.029 + up, .032), at(116 * k ** .3, far + .0075), at(172 * k ** .5, far + .0025), at(222 * k ** .6, far)]
    FINGERS.append(([V(x0 + (x1 - x0) * i / 3, *p) for i, p in enumerate(way)], [thick * r for r in (1.10, 1.03, .97, .85)]))
THUMB = ([V(.012, -.031, .074), V(.0415, -.010, .0505), V(.0545, .0145, .0275), V(.0500, .0325, .0030)], [.0172, .0140, .0120, .0098])
JOINTS = [[straight(p) for p in f[0][:3]] for f in FINGERS] + [[straight(p) for p in THUMB[0][1:3]]]
def noise(p, scale, seed=0):
    """ Smooth random hills, -1 to 1 """
    q = p / scale + seed * 17.31; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); out = 0
    for c in range(8):
        o = np.array([(c >> a) & 1 for a in range(3)]); n = i + o; h = (n[:, 0] * 73856093 ^ n[:, 1] * 19349663 ^ n[:, 2] * 83492791 ^ seed * 961748927) & 0xffffffff; h = (h ^ (h >> 13)) * 1274126177 & 0xffffffff; h = (h ^ (h >> 16)) & 0xffff
        out = out + h / 32767.5 * np.prod(np.where(o, f, 1 - f), axis=1) - np.prod(np.where(o, f, 1 - f), axis=1)
    return out.astype('f4')
def chain(p, bones, radii):
    """ To a bent line of bones: the distance, how far along it, and the way from it (in shares of its radius) """
    best = np.full(len(p), 9, 'f4'); along = np.zeros(len(p), 'f4'); off = np.zeros_like(p); start = 0
    for (a, ra), (b, rb) in zip(zip(bones, radii), list(zip(bones, radii))[1:]):
        ab = b - a; size = float(np.linalg.norm(ab)); t = np.clip((p - a) @ ab / size ** 2, 0, 1); q = p - a - t[:, None] * ab; r = ra + (rb - ra) * t; d = np.linalg.norm(q, axis=1) - r; is_near = d < best
        best = smin(best, d, .0025) if start else d; along = np.where(is_near, start + t * size, along); off = np.where(is_near[:, None], q / r[:, None], off); start += size
    return best, along, off
LENGTHS = [np.cumsum([0] + [float(np.linalg.norm(b - a)) for a, b in zip(f[0], f[0][1:])]) for f in FINGERS + [THUMB]]
CELLS = 16
def make_cells(n=160):
    """ How far it is from the edges between random cells, a cube that goes on for ever: leather """
    r = np.random.default_rng(4); pts = r.random((CELLS,) * 3 + (3,)).astype('f4'); g = (np.arange(n, dtype='f4') + .5) / n * CELLS; p = np.stack(np.meshgrid(g, g, g, indexing='ij'), -1).reshape(-1, 3); i = np.floor(p).astype(int); a = np.full(len(p), 9, 'f4'); b = a.copy()
    for o in np.ndindex(3, 3, 3):
        c = i + np.array(o) - 1; q = c + pts[tuple((c % CELLS).T)] - p; d = np.sqrt((q * q).sum(1)); b = np.where(d < a, a, np.minimum(b, d)); a = np.minimum(a, d)
    return (b - a).reshape(n, n, n).astype('f4')
VOLUME = make_cells()
def cells(p, scale): return map_coordinates(VOLUME, (p / scale / CELLS * VOLUME.shape[0]).T, order=1, mode='grid-wrap').astype('f4')
LENGTHS = [np.cumsum([0] + [float(np.linalg.norm(b - a)) for a, b in zip(f[0], f[0][1:])]) for f in FINGERS + [THUMB]]
KNUCKLE = straight(FINGERS[1][0][0])
AX = unit(WRIST + TOP * .012 - KNUCKLE); UP = unit(V(0, .057, .062) - AX * float(V(0, .057, .062) @ AX)); LAT = np.cross(UP, AX)      # Along the back of the hand to the wrist, out of it, across it
if LAT[0] < 0: LAT = -LAT
MIDDLE = [(a[0][0][0] + b[0][0][0]) / 2 for a, b in zip(FINGERS, FINGERS[1:])]
def in_arm(p): q = p - WRIST; return q @ ACROSS, q @ TOP, q @ FORE
def cuff_size(z): t = smooth(-.012, .058, z); return .0292 + .0072 * t, .0232 + .0082 * t
def body(p):
    """ The smooth glove, and what lies where on it """
    b = bent(p); fingers = [chain(b, *f) for f in FINGERS]; thumb = chain(b, *THUMB); palm = np.full(len(p), 9, 'f4')
    for i, (bones, radii) in enumerate(FINGERS):
        m = bones[0]; w = WRIST + V(m[0] * .36, .004, -.004)
        palm = smin(palm, chain(b, [m, m * .5 + w * .5 + V(0, .003, .002), w], [radii[0] * 1.06, .0135, .0140])[0], .010)
        palm = smin(palm, chain(b, [V(m[0] * .97, .005, .0365), V(m[0] * .7 - .010, -.026, .062)], [.0125, .0160])[0], .010)
        palm = smin(palm, chain(b, [m + V(0, .0030, .0036), m + V(0, .0024, .0060)], [radii[0] * .96] * 2)[0], .005)       # The padded knuckle
    x, u, z = in_arm(p); wide, high = cuff_size(z); far = np.sqrt((x / wide) ** 2 + (u / high) ** 2) + 1e-6; round_ = (far - 1) * np.minimum(wide, high)
    ends = np.maximum(z - CUFF, -.022 - z); cuff = np.minimum(np.maximum(round_ + .0014, ends + .0014), 0) + np.hypot(np.maximum(round_ + .0014, 0), np.maximum(ends + .0014, 0)) - .0014; palm = smin(palm, cuff, .012)
    out = np.full(len(p), 9, 'f4')
    for d, *_ in fingers: out = smin(out, d, .0012)
    out = smin(out, palm, .0075); out = smin(out, thumb[0], .0095); tube = np.hypot(b[:, 1], b[:, 2]) - TUBE - .0002
    return -smin(-out, tube, .0022), fingers, thumb, palm                       # Pressed flat where it holds the rim
def seam(line, run, gap=.0013, step=.0030):
    """ Two rows of thread beside a line: their height, how much thread """
    d = np.abs(line); row = bell(d - gap, .00036); lean = np.abs((run / step + np.sign(line) * .12) % 1 - .5); dash = smooth(.42, .34, lean)
    return -.0005 * bell(line, .0005) - .00028 * bell(d - gap, .0008) + .00045 * row * dash - .0004 * row * (1 - dash) * .5, row * dash
def look(p, isColour=False):
    """ How much higher the surface is than the smooth glove, and with "isColour" also colour, gloss """
    base, fingers, thumb, palm = body(p); n = len(p); pick = np.arange(n); b = bent(p); every = fingers + [thumb]; dist = np.stack([f[0] for f in every]); own = np.argmin(dist, axis=0); on = smooth(.0015, -.0015, dist[own, pick] - palm)
    s = np.stack([f[1] for f in every])[own, pick]; off = np.stack([f[2] for f in every])[own, pick]; is_thumb = own == 4; q = p - KNUCKLE; back, high, lat = q @ AX, q @ UP, q @ LAT; ax, au, az = in_arm(p)
    away = b * V(0, 1, 1); away /= np.linalg.norm(away, axis=1)[:, None] + 1e-9
    dorsal = np.where(is_thumb, off @ unit(V(.62, .20, .76)), (off * away).sum(1)); side = np.where(is_thumb, off @ unit(V(-.50, .84, -.2)), off[:, 0]); thick = np.where(is_thumb, .012, .0102)
    collar = smooth(.002, .012, az)                                             # 1 on the band around the wrist
    # Metres into the red from the edge of the black cloth between the fingers, and of the palm
    edge_finger = np.where(is_thumb, np.minimum(np.where(side > 0, .70, .9) - np.abs(side), dorsal + .15), np.minimum(.76 - np.abs(side), dorsal + .10)) * thick * 1.1
    edge_back = np.full(n, .02, 'f4')
    for m in MIDDLE: edge_back = np.minimum(edge_back, np.hypot(p[:, 0] - m, np.maximum(back + .004, 0) * .55) - .0034)       # Round where two fingers part
    edge_back = np.minimum(edge_back, high + .025 + np.clip(back, 0, 1) * .02 + collar * .05)
    mix = np.where(is_thumb, smooth(.050, .030, s), smooth(-.013, .003, back)); edge = edge_finger * (1 - mix) + edge_back * mix; red = smooth(-.00012, .00012, edge)
    h = -.0009 * bell(edge, .0007) + .0011 * smooth(-.0002, .0035, edge) - .0005; cord = np.zeros(n, 'f4'); roof = smooth(-.024, -.018, high) * (1 - collar)
    def sew(line, run, gate, **more):
        nonlocal h, cord
        a, c = seam(line, run, **more); gate = gate * smooth(.0004, .0016, edge); h = h + a * gate; cord = np.maximum(cord, c * gate)
    hand = (1 - on) * roof * smooth(.001, .004, back)
    arc = back - .0290 + 8.5 * (lat + .004) ** 2 - .05 * lat; inner = lat - (.0305 - .10 * back - 1.1 * np.clip(back - .035, 0, 1) ** 2 * 8); outer = lat + .0345 - .09 * back
    sew(arc, lat, hand * smooth(.0005, -.0005, inner + .0022) * smooth(-.0005, .0005, outer - .0022)); sew(inner, back, roof * np.clip(1 - on + is_thumb, 0, 1) * smooth(-.002, .001, back)); sew(outer, back, hand)
    sew(np.where(own == 0, (side - .30) * thick, .02), s, on * smooth(.001, .004, s) * smooth(.045, .041, s))                                   # On along the first finger
    sew(np.where(is_thumb, (side + .28) * thick, .02), s, is_thumb * on * smooth(.050, .053, s) * smooth(.074, .070, s))
    sew(edge - .0017, np.where(is_thumb | (back < -.003), s, -back), smooth(.0002, .0010, edge) * on * np.where(is_thumb, .0, .55), gap=0., step=.0026)
    # Holes for the air, in rows that are not all there
    u, v = lat / .0050, back / .0043; row = np.floor(v); u = u + (row % 2) * .5; iu = np.floor(u); keep = np.sin(iu * 12.9898 + row * 78.233) * 43758.5453 % 1 > .22; hole = np.hypot((u - iu - .5) * .0050 + .0006 * np.sin(row * 7 + iu), (v - row - .5) * .0043)
    zone = np.maximum(smooth(.0065, .008, back) * smooth(.0245, .023, back), smooth(.0345, .036, back) * smooth(.054, .052, back)) * smooth(.027, .025, np.abs(lat + .003)) * keep * roof * (1 - on); poke = smooth(.00062, .00040, hole) * zone; h -= .0008 * poke; h += .00012 * bell(hole - .0008, .0003) * zone
    # Folds: across at the joints of the fingers, long and soft over the back, gathered before the wrist, around the ball of the thumb
    warp = noise(p, .006, 3) * .0014; fold = np.zeros(n, 'f4')
    for i, L in enumerate(LENGTHS):
        for j in L[1:3]: t = s - j + warp; fold += np.where(own == i, bell(t, .0072) * (np.abs(np.sin(t / .0052 * math.pi)) ** .6 - .6) * .0011, 0)
    h += fold * smooth(-.1, .5, dorsal) * on
    def ridges(x, y, scale, seed): a = noise(np.stack([x, y, x * 0], 1) + p * .12, scale, seed); return (1 - np.abs(a)) ** 3
    bend = back + .22 * np.abs(lat) + noise(p, .016, 21) * .004; gather = smooth(.036, .060, back) * (1 - collar) + .10
    h += (.0026 * (ridges(lat * .17, bend, .0098, 5) - .45) + .0010 * (ridges(lat * .3 + bend * .3, bend, .0052, 6) - .45)) * gather * (1 - on) * red
    ball = bell(np.linalg.norm(p - V(.030, -.014, .060), axis=1), .024); turn = np.arctan2(p[:, 1] + .004, p[:, 2] - .034); h += .0015 * (ridges(turn * .022, p[:, 0] * .35, .0060, 8) - .45) * ball * red
    soft = noise(p, .010, 9); h += .00045 * soft + .00022 * noise(p, .0042, 10)
    # The band: an edge, two rows of thread, and the strap that closes it
    phi = np.arctan2(ax / 1.12, au); rim = .034; run = phi * rim; strap = np.abs(az - .0315) - .0135; tip = run - .030; tongue = np.where(tip > -.0135, np.hypot(np.maximum(tip + .0135, 0), az - .0315) - .0135, strap); tongue = np.where(run < -.052, .01, tongue)
    lip = -tongue; band = smooth(-.00012, .00012, lip) * collar; fuzz_edge = lip - .0032; fuzz = smooth(-.0001, .0002, fuzz_edge) * band; hairs = noise(p, .00050, 31) + noise(p, .00095, 32)
    h += collar * (band * .0026 - .0013 * bell(lip, .0009) * (1 - band * .6) - .0007 * bell(fuzz_edge, .0005) * band + fuzz * hairs * .00028 + .0010 * bell(az - .0585, .0022) - .0006 * bell(az - .0548, .0005))
    a, c = seam(np.where(band > .5, lip - .0016, .02), run, gap=0., step=.0026); h += a * collar; cord = np.maximum(cord, c * collar)
    a, c = seam(np.where(band > .5, .02, az - .0525), run, gap=0., step=.0030); h += a * collar; cord = np.maximum(cord, c * collar); a, c = seam(np.where(band > .5, .02, az - .0100), run); h += a * collar; cord = np.maximum(cord, c * collar)
    inside = smooth(-.0012, -.0022, (np.sqrt((ax / cuff_size(az)[0]) ** 2 + (au / cuff_size(az)[1]) ** 2) - 1) * .03) * smooth(CUFF - .0012, CUFF - .0004, az)
    # Leather under a lens, and the knitted cloth
    grain = np.clip(cells(p + soft[:, None] * .0006, .00150), 0, .42) / .42; fine = np.clip(cells(p, .00052), 0, .4) / .4; knit = np.sin(p[:, 0] * 5200) * np.sin((p[:, 1] - p[:, 2]) * 4200); skin = red * (1 - fuzz) * (1 - cord)
    h += skin * (grain ** .6 * .00021 + fine * .00005) + (1 - red) * knit * .00006
    if not isColour: return base - h
    worn = noise(p, .013, 11) * .5 + noise(p, .004, 12) * .25; crease = 1 - .50 * (1 - grain) ** 3 - .14 * (1 - fine) ** 2; c = V(.150, .0066, .0082) * (crease * (1 + .17 * worn + 90 * np.clip(h - .0002, -.0015, .0012)))[:, None]
    dark = V(.0060, .0060, .0070) * (1 + .35 * worn + .3 * knit)[:, None]; c = dark * (1 - red)[:, None] + c * red[:, None]; c = c * (1 - .5 * bell(edge, .0007))[:, None]; c = c * (1 - fuzz)[:, None] + V(.0070, .0070, .0080) * (1 + .7 * hairs)[:, None] * fuzz[:, None]
    c = c * (1 - .93 * poke)[:, None]; c = c * (1 - cord[:, None]) + V(.60, .50, .37) * (1 + .1 * worn)[:, None] * cord[:, None]; c = c * (1 - .85 * inside)[:, None]
    return np.clip(c, 0, 1), np.clip((.58 + .10 * worn - .16 * (1 - grain)) * red * (1 - fuzz) + .14 * (1 - red) - .3 * cord - .3 * poke, .04, .8)

# --- The sleeve, along z from the wrist: x across, y its back
def arm_radius(z, a, isColour=False):
    p = np.stack([np.sin(a) * .04, np.cos(a) * .04, z], 1).astype('f4'); wide = np.interp(z, (.030, .062, .10, .19, .28, .36, .52), (.0262, .0300, .0365, .0445, .0500, .0560, .0620)); wide = wide + (.0035 * bell(z - .092, .022))
    flat = 1 + .055 * np.cos(2 * (a - math.pi / 2)); loose = smooth(.060, .085, z)
    twist = z + .009 * np.sin(a + 1 + z * 8) + noise(p, .024, 4) * .010; elbow = bell(z - ELBOW, .07)
    def ridges(scale, seed, long): n = noise(np.stack([np.sin(a) * .04 * long, twist, np.cos(a) * .04 * long], 1).astype('f4'), scale, seed); return .5 + .5 * np.tanh(n * 2.2) - .22 * bell(n, .16)
    h = (.0062 * (ridges(.021, 5, .8) - .5) * (1 + elbow) + .0026 * (ridges(.0105, 6, .7) - .5)) * loose + .0014 * noise(p, .020, 7) + .0005 * noise(p, .007, 8); weave = np.sin(z * 4400) * np.sin(a * 190) ; cord = 0
    ring = z - .098 - .010 * np.cos(a - .7); long = ((a + 1.25 + math.pi) % math.tau - math.pi) * .042
    for line, run, gap in ((ring, a * .042, 0.), (long, z, 0.)): e, c = seam(line, run, gap=gap, step=.0036); h = h + 1.3 * e; cord = np.maximum(cord, c)
    h = h + .0016 * smooth(0, .0006, ring) + .00006 * weave; r = wide * flat + h
    if not isColour: return r.astype('f4')
    worn = noise(p, .02, 11) * .6 + noise(p, .005, 12) * .3; c = V(.020, .0215, .025) * (1 + .3 * worn + .28 * weave + 55 * np.clip(h, -.004, .004))[:, None]; c = c * (1 - .4 * bell(ring, .001))[:, None]; c = c * (1 - cord[:, None]) + V(.56, .47, .35) * cord[:, None]
    return np.clip(c, 0, 1), .10 + .02 * worn
def arm_field(p):
    """ Nearly a distance: enough for its slope """
    return np.hypot(p[:, 0], p[:, 1]) - arm_radius(p[:, 2], np.arctan2(p[:, 0], p[:, 1]))
def spread(f, p, chunk=60000):
    with ThreadPoolExecutor(4) as pool: parts = list(pool.map(lambda i: f(p[i:i + chunk]), range(0, len(p), chunk)))
    return tuple(np.concatenate(x) for x in zip(*parts)) if isinstance(parts[0], tuple) else np.concatenate(parts)
def slope(f, p, e):
    """ The way out of the surface: four places around each """
    n = 0
    for k in ((1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1)): k = V(*k); n = n + k * f(p + k * e)[:, None]
    return n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)

# --- The light mesh
bpy.ops.wm.read_factory_settings(use_empty=True)
STEP = .0011; low, top = V(-.105, -.090, -.052), V(.078, .064, .165); axes = [np.arange(a, b, STEP, 'f4') for a, b in zip(low, top)]; grid = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
field = spread(lambda p: body(p)[0], grid).reshape([len(a) for a in axes]); verts, faces, *_ = marching_cubes(field, 0, spacing=(STEP,) * 3); verts = verts + low
def make(name, verts, faces):
    m = bpy.data.meshes.new(name); m.from_pydata(verts.tolist(), [], faces.tolist()); m.update(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o
def pick(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
hand = make('hand', verts, faces); pick(hand); m = hand.modifiers.new('d', 'DECIMATE'); m.ratio = 8600 / len(faces); bpy.ops.object.modifier_apply(modifier='d')
co = np.array([v.co for v in hand.data.vertices], 'f4')
for _ in range(3): co -= slope(lambda p: body(p)[0], co, .0004) * body(co)[0][:, None] * .9
for v, c in zip(hand.data.vertices, co): v.co = c
bm = bmesh.new(); bm.from_mesh(hand.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(hand.data); bm.free()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=D(66), island_margin=.003, area_weight=.2); bpy.ops.uv.pack_islands(margin=.003); bpy.ops.object.mode_set(mode='OBJECT')
ROUND = 26; zs = np.concatenate([np.linspace(.030, .066, 4)[:-1], np.linspace(.066, .13, 14), np.linspace(.137, ELBOW + .03, 18), np.linspace(ELBOW + .05, UPPER, 8)]); us = np.interp(zs, (zs[0], ELBOW + .03, UPPER), (.002, .88, .998)); av, af, uv = [], [], []
for k, z in enumerate(zs):
    for i in range(ROUND + 1): a = i / ROUND * math.tau; r = arm_radius(np.array([z], 'f4'), np.array([a], 'f4'))[0]; av.append((math.sin(a) * r, math.cos(a) * r, z)); uv.append((us[k], .004 + i / ROUND * (SPLIT - .012)))
for k in range(len(zs) - 1): af += [(k * (ROUND + 1) + i, (k + 1) * (ROUND + 1) + i, (k + 1) * (ROUND + 1) + i + 1, k * (ROUND + 1) + i + 1) for i in range(ROUND)]
arm = make('arm', np.array(av), np.array(af)); layer = arm.data.uv_layers.new(name='UVMap')
for l in arm.data.loops: layer.data[l.index].uv = uv[l.vertex_index]
for l in hand.data.uv_layers[0].data: l.uv = (l.uv[0], SPLIT + .004 + l.uv[1] * (1 - SPLIT - .008))
parts = []
for o, coarse in ((hand, lambda p: body(p)[0]), (arm, arm_field)):
    pick(o); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); mesh = o.data
    co = np.array([v.co for v in mesh.vertices], 'f4'); n = slope(coarse, co, .0009 if o is hand else .004)
    for f in mesh.polygons: f.use_smooth = True
    mesh.normals_split_custom_set_from_vertices(n.tolist()); tri = np.array([f.vertices for f in mesh.polygons]); uvs = np.array([l.uv for l in mesh.uv_layers[0].data], 'f4').reshape(-1, 3, 2); parts.append((o, co, n, tri, uvs)); print(o.name, 'triangles', len(tri))

# --- The pictures: which place of the surface each point is
where = np.zeros((SIZE, SIZE, 3), 'f4'); normal = np.zeros_like(where); t_, b_ = np.zeros_like(where), np.zeros_like(where); part = np.full((SIZE, SIZE), -1, 'i1')
for index, (o, co, n, tri, uvs) in enumerate(parts):
    for f, st in zip(tri, uvs):
        P, N = co[f], n[f]; q = st * SIZE; lo = np.maximum(np.floor(q.min(0) - 3), 0).astype(int); hi = np.minimum(np.ceil(q.max(0) + 3), SIZE - 1).astype(int); xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); e1, e2 = q[1] - q[0], q[2] - q[0]; det = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(det) < 1e-9: continue
        dx, dy = xs + .5 - q[0][0], ys + .5 - q[0][1]; w1 = (dx * e2[1] - dy * e2[0]) / det; w2 = (dy * e1[0] - dx * e1[1]) / det; w0 = 1 - w1 - w2; size = max(np.linalg.norm(e1), np.linalg.norm(e2), 1); out = np.minimum(np.minimum(w0, w1), w2); isin = out >= -1e-4
        room = (out > -2.5 / size) & (part[ys, xs] < 0) | isin; y, x = ys[room], xs[room]; w = np.stack([w0[room], w1[room], w2[room]], 1)
        # How the two ways of the picture lie on the triangle, as the shader finds them
        E1, E2 = P[1] - P[0], P[2] - P[0]; g = np.cross(E1, E2); a2 = g @ g
        if a2 < 1e-20: continue
        c1, c2 = np.cross(E2, g) / a2, np.cross(g, E1) / a2; d1, d2 = st[1] - st[0], st[2] - st[0]; u, v = c1 * d1[0] + c2 * d2[0], c1 * d1[1] + c2 * d2[1]; far = max(np.linalg.norm(u), np.linalg.norm(v))
        where[y, x], normal[y, x], t_[y, x], b_[y, x], part[y, x] = w @ P, w @ N, u / far, v / far, index
colour = np.zeros((SIZE, SIZE, 4), 'f4'); relief = np.full((SIZE, SIZE, 3), .5, 'f4'); relief[..., 2] = 1
for index in (0, 1):
    mask = part == index; p, n, t, b = where[mask], normal[mask], t_[mask], b_[mask]; n /= np.linalg.norm(n, axis=1)[:, None]; field = look if index == 0 else arm_field
    if index == 0: real = spread(lambda q: slope(look, q, .00011), p); c, g = spread(lambda q: look(q, True), p)
    else: real = spread(lambda q: slope(arm_field, q, .00016), p); c, g = spread(lambda q: arm_radius(q[:, 2], np.arctan2(q[:, 0], q[:, 1]), True), p)
    # real = n - t * x - b * y, seen from the smooth one
    lean = real / np.maximum((real * n).sum(1), .3)[:, None] - n; tt, bb, tb = (t * t).sum(1), (b * b).sum(1), (t * b).sum(1); lt, lb = -(lean * t).sum(1), -(lean * b).sum(1); det = np.maximum(tt * bb - tb * tb, 1e-3); sx, sy = (lt * bb - lb * tb) / det, -(lb * tt - lt * tb) / det      # The pictures of the game run downwards
    # How open it is: what stands near takes the light
    open_ = np.ones(len(p), 'f4'); coarse = (lambda q: body(q)[0]) if index == 0 else arm_field
    for k, d in enumerate((.0015, .004, .009, .018)): open_ -= np.clip(1 - spread(coarse, p + n * d) / d, 0, 1) * (.18, .22, .26, .24)[k]
    if index == 0: held = bent(p); tube = np.hypot(held[:, 1], held[:, 2]) - TUBE; open_ *= .35 + .65 * smooth(0, .012, tube)
    colour[mask] = np.concatenate([np.clip(c, 0, 1) ** (1 / 2.2), g[:, None]], 1); relief[mask] = np.stack([sx / DEEP / 2 + .5, sy / DEEP / 2 + .5, np.clip(open_, .08, 1)], 1)
MASTERS = os.environ.get('MASTERS'); flip = lambda data: Image.fromarray((np.clip(data[::-1], 0, 1) * 255 + .5).astype('u1'))
with tempfile.TemporaryDirectory() as folder:
    for name, data in (('glove', colour), ('glove-relief', relief)):
        full = flip(data)
        for tail, size in (('', 2048), ('-low', 1024)):
            png, file = f'{folder}/{name}{tail}.png', f'{FOLDER}/{name}{tail}.ktx'; full.resize((min(size, SIZE),) * 2, Image.LANCZOS).save(png)
            subprocess.run(['toktx', '--t2', '--encode', 'uastc', '--uastc_quality', '2', '--uastc_rdo_l', '1.2' if name == 'glove' else '.8', '--zcmp', '18', '--genmipmap', '--assign_oetf', 'linear', '--assign_primaries', 'none', file, png], check=True); print(file, os.path.getsize(file) // 1024, 'KB')
if MASTERS:
    slopes = (relief[..., :2] - .5) * 2 * DEEP; bump = np.stack([slopes[..., 0], -slopes[..., 1], np.ones((SIZE, SIZE), 'f4')], -1); bump /= np.linalg.norm(bump, axis=2)[..., None]
    for name, data in (('colour', colour[..., :3]), ('normal', bump * .5 + .5), ('roughness', 1 - colour[..., 3]), ('occlusion', relief[..., 2])): flip(data).save(f'{MASTERS}/glove-{name}.png')

# --- What moves with which bone: two at most between, and the two halves of the arm
NAMES = ['hand', 'arm', 'upper'] + [f'finger{i}{k}' for i in range(4) for k in range(3)] + ['thumb0', 'thumb1']
def weigh(p):
    out = np.zeros((len(p), len(NAMES)), 'f4'); _, fingers, thumb, palm = body(p); every = fingers + [thumb]; dist = np.stack([f[0] for f in every]); own = np.argmin(dist, axis=0); az = in_arm(p)[2]; b = bent(p)
    for i, f in enumerate(every):
        bones = (FINGERS + [THUMB])[i][0]; first = 1 if i == 4 else 0; L = LENGTHS[i]; way = unit(bones[first + 1] - bones[first]); start = (b - bones[first]) @ way; s = f[1]; mine = own == i
        w = [smooth(-.007, .009, start) * smooth(.006, -.003, f[0] - np.minimum(palm, .02) - .002)] + [smooth(L[k] - .006, L[k] + .006, s) for k in range(first + 1, 3)]; base = 3 + i * 3; left = np.ones(len(p), 'f4')
        w[0] = np.maximum(w[0], w[1])
        for k in range(len(w)): share = w[k] * (1 - w[k + 1] if k + 1 < len(w) else 1); out[:, base + k] = np.where(mine, share if k == 0 else w[k] * (1 - w[k + 1] if k + 1 < len(w) else 1), 0)
    rest = np.clip(1 - out[:, 3:].sum(1), 0, 1); fore = smooth(-.020, .022, az) * smooth(.3, .9, rest); out[:, 1] = fore * rest; out[:, 0] = rest - out[:, 1]; return out / out.sum(1)[:, None]
def rig(o, weights):
    for i, name in enumerate(NAMES):
        g = o.vertex_groups.new(name=name)
        for k in np.nonzero(weights[:, i] > .004)[0]: g.add([int(k)], float(weights[k, i]), 'REPLACE')
bones = bpy.data.armatures.new('rig'); frame = bpy.data.objects.new('rig', bones); bpy.context.collection.objects.link(frame); pick(frame); bpy.ops.object.mode_set(mode='EDIT')
for i, name in enumerate(NAMES): e = bones.edit_bones.new(name); e.head = (0, 0, i * .001); e.tail = (0, .01, i * .001)        # Only their names and numbers count, where they are is told below
bpy.ops.object.mode_set(mode='OBJECT'); frame['pose'] = json.dumps({'names': NAMES, 'tube': TUBE, 'joints': [[[round(float(v), 5) for v in j] for j in f] for f in JOINTS], 'wrist': [round(float(v), 5) for v in WRIST], 'fore': [round(float(v), 5) for v in FORE], 'top': [round(float(v), 5) for v in TOP], 'elbow': ELBOW})
rig(hand, weigh(parts[0][1])); z = parts[1][1][:, 2]; w = np.zeros((len(z), len(NAMES)), 'f4'); w[:, 2] = smooth(ELBOW - .045, ELBOW + .045, z); w[:, 1] = 1 - w[:, 2]; rig(arm, w)
mat = bpy.data.materials.new('hand')
for o in (hand, arm): o.data.materials.clear(); o.data.materials.append(mat); o.parent = frame; o.modifiers.new('rig', 'ARMATURE').object = frame
for tail, ratio in (('', 1), ('-low', .36)):
    # A phone gets the same with fewer corners
    if ratio < 1:
        for o in (hand, arm):
            pick(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio if o is hand else .62; m.delimit = {'UV'}; bpy.ops.object.modifier_move_to_index(modifier='d', index=0); bpy.ops.object.modifier_apply(modifier='d'); co = np.array([v.co for v in o.data.vertices], 'f4')
            o.data.normals_split_custom_set_from_vertices(slope((lambda p: body(p)[0]) if o is hand else arm_field, co, .0009 if o is hand else .004).tolist()); print('low', o.name, sum(len(f.vertices) - 2 for f in o.data.polygons))
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in (hand, arm, frame)]; out = f'{FOLDER}/hand{tail}.glb'
    with tempfile.TemporaryDirectory() as folder:
        raw = f'{folder}/raw.glb'; bpy.ops.export_scene.gltf(filepath=raw, use_selection=True, export_yup=False, export_normals=True, export_texcoords=True, export_animations=False, export_extras=True, export_skins=True, export_rest_position_armature=True)
        subprocess.run(['gltf-transform', 'draco', raw, out, '--quantize-texcoord', '14'], check=True, capture_output=True)
    print(out, os.path.getsize(out) // 1024, 'KB')
if os.environ.get('PICTURE'):
    import mathutils; W = mathutils.Vector; import warnings; warnings.simplefilter('ignore'); where_ = os.environ['PICTURE']; flip(colour[..., :3]).save(f'{where_}glove.png'); flip(relief).save(f'{where_}relief.png')
