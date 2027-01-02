"""The plants of the Dead Zone: spruces, pines and birches in late autumn, bracken, tall dry grass and bare bushes. Every bough is modelled needle by needle,
drawn from above, and hung on the trees as cards. Each tree is then drawn whole for what stands far away, so that nobody sees one become the other.

    python scripts/deadtrees.py [--masters <folder>] [--raw <folder>]          needs bpy, numpy, scipy and Pillow

Writes world/terrain/dead-trees.webp (4096 as made, 2048 for a computer, -small 1024) and dead-trees.bin: for each plant place, normal, uv, colour (its shade) and how far it sways
"""
import json, math, os, struct, sys
import bpy, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/../../world/terrain'; option = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
RAW, FULL = option('--raw', '/tmp'), 4096; atlas = np.zeros((FULL, FULL, 4), 'f4')
TILE = {'spruce': (0, 2048), 'pine': (1024, 2048), 'birch': (2048, 2048), 'bare': (3072, 2048), 'bracken': (0, 3072), 'grass': (1024, 3072), 'bush': (2048, 3072), 'bark': (3072, 3072)}
linear = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
unit = lambda a: a / np.maximum(1e-9, np.linalg.norm(a, axis=-1, keepdims=True))

class Shape:
    def __init__(s): s.v, s.f, s.c = [], [], []
    def leaf(s, a, b, wide, up, colour, bend=0.):
        """A needle or a blade: two triangles with their broadest place before the middle"""
        a, b, up = np.array(a, float), np.array(b, float), np.array(up, float); side = unit(np.cross(b - a, up)) * wide / 2; m = a + (b - a) * .4 + up * bend; n = len(s.v); s.v += [a, m + side, b, m - side]; s.f += [(n, n + 1, n + 2), (n, n + 2, n + 3)]; s.c += [colour] * 4
    def stem(s, points, r0, r1, colour, n=5):
        P = np.array(points, float); k = len(s.v)
        for i, p in enumerate(P):
            w = unit(P[min(i + 1, len(P) - 1)] - P[max(0, i - 1)]); u = unit(np.cross(w, (0, 0, 1) if abs(w[2]) < .9 else (1, 0, 0))); v = np.cross(w, u); r = r0 + (r1 - r0) * i / (len(P) - 1)
            for t in np.arange(n) / n * 2 * np.pi: s.v.append(p + r * (np.cos(t) * u + np.sin(t) * v)); s.c.append(colour)
        s.f += [(k + i * n + j, k + i * n + (j + 1) % n, k + (i + 1) * n + (j + 1) % n, k + (i + 1) * n + j) for i in range(len(P) - 1) for j in range(n)]

def draw(shape, size, wide, high, view='top', light=True, samples=40, maps=None):
    """Ortho, with nothing behind it. x to the side, up in the picture is y (from above) or z (from the front)"""
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
    m = bpy.data.meshes.new('m'); m.from_pydata([tuple(map(float, p)) for p in shape.v], [], [tuple(map(int, f)) for f in shape.f]); m.update(); mat = bpy.data.materials.new('m'); mat.use_nodes = True; n, l = mat.node_tree.nodes, mat.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = .8
    a = m.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.column_stack([np.array(shape.c, 'f4'), np.ones(len(shape.c), 'f4')]).ravel()); q = n.new('ShaderNodeVertexColor'); q.layer_name = 'c'
    if maps is None: l.new(q.outputs[0], b.inputs['Base Color'])
    else:
        uv, picture = maps; u = m.uv_layers.new(name='uv'); loops = np.empty(len(m.loops), 'i4'); m.loops.foreach_get('vertex_index', loops); u.data.foreach_set('uv', np.asarray(uv, 'f4')[loops].ravel()); i = bpy.data.images.load(picture); i.colorspace_settings.name = 'sRGB'; i.alpha_mode = 'CHANNEL_PACKED'; t = n.new('ShaderNodeTexImage'); t.image = i
        k = n.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.blend_type = 'MULTIPLY'; k.inputs[0].default_value = 1; l.new(t.outputs[0], k.inputs[6]); l.new(q.outputs[0], k.inputs[7]); e = n.new('ShaderNodeEmission'); l.new(k.outputs[2], e.inputs[0]); gone = n.new('ShaderNodeBsdfTransparent'); mix = n.new('ShaderNodeMixShader'); g = n.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .42; l.new(t.outputs[1], g.inputs[0]); l.new(g.outputs[0], mix.inputs[0]); l.new(gone.outputs[0], mix.inputs[1]); l.new(e.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], n['Material Output'].inputs[0])
    m.materials.append(mat); col.objects.link(bpy.data.objects.new('m', m)); w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .75
    L = bpy.data.lights.new('l', 'SUN'); L.energy = 1.6; L.angle = .6; o = bpy.data.objects.new('l', L); o.rotation_euler = (.5, .35, 0); col.objects.link(o)
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = max(wide, high); c.clip_end = 200; o = bpy.data.objects.new('c', c); o.location = (wide / 2 - wide / 2, 0, 50) if view == 'top' else (0, -50, high / 2); o.rotation_euler = (0, 0, 0) if view == 'top' else (math.pi / 2, 0, 0); col.objects.link(o); sc.camera = o
    r = sc.render; r.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = False; sc.cycles.transparent_max_bounces = 64; r.film_transparent = True; r.resolution_x, r.resolution_y = size; f = r.image_settings; f.file_format = 'OPEN_EXR'; f.color_mode = 'RGBA'; f.color_depth = '32'; r.filepath = f'{RAW}/plant.exr'; sc.cycles.pixel_filter_type = 'BOX'
    bpy.ops.render.render(write_still=True); i = bpy.data.images.load(r.filepath); i.colorspace_settings.name = 'Non-Color'; p = np.empty(size[0] * size[1] * 4, 'f4'); i.pixels.foreach_get(p); return p.reshape(size[1], size[0], 4)[::-1]
def keep(p, x, y):
    """Into the picture, and its colour runs on behind the edge: no pale line around what is cut out"""
    a = np.clip(p[..., 3:], 0, 1); c = p[..., :3].copy()
    for s in (2, 6, 20, 80): k = gaussian_filter(a[..., 0], s); near = np.stack([gaussian_filter(p[..., i], s) for i in range(3)], -1) / np.maximum(k, 1e-5)[..., None]; c = c if s == 2 and False else np.where(a > .6, p[..., :3] / np.maximum(a, 1e-3), np.where(k[..., None] > .01, near, c)) if s == 2 else np.where((a <= .6) & (c.sum(-1, keepdims=True) < 1e-4), near, c)
    h, w = a.shape[:2]; atlas[y:y + h, x:x + w] = np.dstack([np.clip(c, 0, 1) ** (1 / 2.2), a])
def save(): p = f'{RAW}/dead-trees-4096.png'; Image.fromarray((np.clip(atlas, 0, 1) * 255 + .5).astype('u1')).save(p); return p

# ------------------------------------------------------------------------------------------------------------------------- The boughs
# All of them begin at the left edge, in its middle, and are a metre long
def conifer(seed, needle, wide, dense, tones, droop=.1, tips=False):
    r = np.random.default_rng(seed); s = Shape(); wood = linear('#3a2d24'); tones = [linear(t) for t in tones]
    def brush(a, b, size, n):
        a, b = np.array(a), np.array(b); w = unit(b - a); u = unit(np.cross(w, (0, 0, 1))); v = np.cross(u, w); s.stem([a, (a + b) / 2, b], .0035, .0015, wood, 3)
        for t in r.uniform(0, 1, n):
            p = a + (b - a) * t; q = r.uniform(0, 2 * np.pi); out = np.cos(q) * u + np.sin(q) * v * .6; k = size * r.uniform(.7, 1.1) * (1 - .35 * t); c = tones[int(r.integers(len(tones)))] * r.uniform(.7, 1.3) * (.55 + .6 * t); s.leaf(p, p + (w * .75 + out) * k * .8, needle, (0, 0, 1), c)
    main = [np.array([x, .02 * np.sin(x * 5 + seed), -droop * x * x]) for x in np.linspace(0, .97, 9)]; s.stem(main, .012, .003, wood, 5); at = lambda x: np.array([x, .02 * np.sin(x * 5 + seed), -droop * x * x])
    for i, x in enumerate(np.arange(.07, .96, .038)):
        side = 1 if i % 2 else -1; L = wide * (np.sin(np.pi * min(1, x * .86 + .17)) ** .75) * r.uniform(.72, 1.1); a = at(x); w = np.array([.72, side, -.12 - .2 * r.random()]); b = a + unit(w) * L
        if tips: brush(a + (b - a) * (.12 if i % 3 else .45), b, needle * 24, int(dense * L * 1.5)); s.stem([a, b], .004, .002, wood, 3); continue
        brush(a, b, .034, int(dense * L))
        for t in np.arange(.25, .95, .2):
            p = a + (b - a) * t
            for q in (-1, 1): e = p + unit(np.array([.85 if q * side < 0 else .5, side * (.25 if q * side < 0 else 1.1), -.1])) * L * .36 * (1.1 - t); brush(p, e, .03, int(dense * L * .36))
    brush(at(.8), at(1.) + 0, .036, 90); return s
def twig(seed, leaves, tones, spread=.9):
    r = np.random.default_rng(seed); s = Shape(); wood = linear('#4a4038'); tones = [linear(t) for t in tones]
    def grow(a, way, L, thick, deep):
        P = [np.array(a, float)]; w = np.array(way, float)
        for _ in range(5): w = unit(w + r.normal(0, .16, 3) * (1, 1, .5)); P.append(P[-1] + w * L / 5)
        s.stem(P, thick, thick * .4, wood, 4)
        if deep:
            for i in range(1, 6):
                for _ in range(2 if deep > 1 else 1):
                    if r.random() < .86: q = r.choice([-1, 1]) * r.uniform(.45, spread); c, n = math.cos(q), math.sin(q); grow(P[i], (w[0] * c - w[1] * n, w[0] * n + w[1] * c, r.uniform(-.2, .2)), L * r.uniform(.34, .58), thick * .5, deep - 1)
        if leaves and deep < 2:
            for p in P[1:]:
                for _ in range(leaves):
                    if r.random() < .5: q = r.uniform(0, 6.28); d = np.array([math.cos(q), math.sin(q), r.uniform(-.6, .2)]); k = r.uniform(.02, .036); o = p + d * .012; c = tones[int(r.integers(len(tones)))] * r.uniform(.6, 1.25); s.leaf(o, o + d * k * 1.25, k, (r.normal(0, .5), r.normal(0, .5), 1), c)
    grow((0, 0, 0), (1, 0, 0), .8, .011, 3); return s
def bracken():
    r = np.random.default_rng(31); s = Shape(); tones = [linear(t) for t in ('#7a5228', '#8c6433', '#5d3d20', '#6b5a2e')]; main = [np.array([x, .05 * np.sin(2.4 * x), -.12 * x * x]) for x in np.linspace(0, .98, 12)]; s.stem(main, .007, .002, linear('#6a4a2a'), 4)
    for i, x in enumerate(np.arange(.16, .97, .036)):
        for side in (-1, 1):
            if r.random() < .1: continue
            L = .40 * (1 - x) ** .8 + .03; a = np.array([x, .05 * np.sin(2.4 * x), -.12 * x * x]); w = unit(np.array([.45, side, r.uniform(-.35, .1)])); c = tones[int(r.integers(4))] * r.uniform(.7, 1.2)
            for t in np.arange(.06, 1, .05):
                for q in (-1, 1): p = a + w * L * t; k = L * .24 * (1 - t) ** .7 + .008; d = unit(np.array([w[0] + .9 * q, w[1] * .4, r.uniform(-.3, .2)])); s.leaf(p, p + d * k, k * .42, (r.normal(0, .3), 0, 1), c * r.uniform(.8, 1.15))
    return s
def grass():
    """Seen from the front: blades from the middle of the lower edge"""
    r = np.random.default_rng(41); s = Shape(); tones = [linear(t) for t in ('#8a7a52', '#9c8a60', '#6d6a42', '#5a5c38', '#7c6a48')]
    for _ in range(620):
        x = r.normal(0, .13); q = r.normal(0, .33) + x * 1.4; L = r.uniform(.45, 1.) * (1 - .3 * abs(q)); P = [np.array([x, r.uniform(-.1, .1), 0.])]; w = np.array([math.sin(q) * .5, 0, 1.]); c = tones[int(r.integers(5))] * r.uniform(.55, 1.2); n = 7
        for i in range(n): w = unit(w + np.array([math.sin(q) * .17, 0, -.05 * i * r.uniform(.2, 1.3)])); P.append(P[-1] + w * L / n)
        k = len(s.v); wide = r.uniform(.004, .009)
        for i, p in enumerate(P): e = wide * (1 - i / n) ** .6 / 2 + .0006; s.v += [p + (e, 0, 0), p - (e, 0, 0)]; s.c += [c * (.35 + .75 * i / n)] * 2
        s.f += [(k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2) for i in range(n)]
    return s
def bush():
    r = np.random.default_rng(51); s = Shape(); wood = linear('#4b3a30'); red = [linear(t) for t in ('#5a3226', '#6e4a2c', '#4f4a2c')]
    def grow(a, w, L, thick, deep):
        P = [np.array(a, float)]; w = np.array(w, float)
        for _ in range(5): w = unit(w + r.normal(0, .13, 3) + (0, 0, .03)); P.append(P[-1] + w * L / 5)
        s.stem(P, thick, thick * .45, wood * r.uniform(.8, 1.2), 4)
        if deep:
            for p in P[1:]:
                if r.random() < .8: grow(p, w + r.normal(0, .55, 3), L * r.uniform(.35, .6), thick * .5, deep - 1)
        else:
            for p in P[2:]:
                if r.random() < .4: d = unit(r.normal(0, 1, 3)); s.leaf(p, p + d * .035, .02, (r.normal(0, .5), 1, 1), red[int(r.integers(3))] * r.uniform(.6, 1.2))
    for _ in range(16): q = r.normal(0, .5); grow((r.normal(0, .05), r.normal(0, .05), 0), (math.sin(q), r.normal(0, .3), 1), r.uniform(.5, .85), .009, 2)
    return s
def shifted(s): s.v = [np.array(p) - (.5, 0, 0) for p in s.v]; return s
size = (1024, 1024)
keep(draw(shifted(conifer(1, .0042, .36, 560, ('#2c4a34', '#24402f', '#35543a', '#1f3a30'))), size, 1, 1), *TILE['spruce'])
keep(draw(shifted(conifer(2, .0044, .34, 620, ('#3c5a38', '#48643a', '#32503a', '#5a6a3c'), .05, True)), size, 1, 1), *TILE['pine'])
keep(draw(shifted(twig(13, 2, ('#a8842f', '#8f6f2a', '#b8963c', '#6f6a30', '#7a4f22'))), size, 1, 1), *TILE['birch']); keep(draw(shifted(twig(24, 0, ('#000000',), 1.)), size, 1, 1), *TILE['bare'])
keep(draw(shifted(bracken()), size, 1, 1), *TILE['bracken']); keep(draw(grass(), size, 1, 1, 'front'), *TILE['grass']); keep(draw(bush(), size, 1, 1, 'front'), *TILE['bush'])
# Bark: of a spruce on the left, of a birch on the right. It repeats upwards
n = 1024; f = lambda seed, kx, ky: (lambda a: (a - a.mean()) / a.std())(np.fft.irfft2(np.fft.rfft2(np.random.default_rng(seed).standard_normal((n, 512))) * np.exp(-np.hypot(np.fft.rfftfreq(512)[None] * 512 / kx, np.fft.fftfreq(n)[:, None] * n / ky) ** 2), s=(n, 512)))
plates = np.abs(f(1, 26, 15)); rough = f(2, 90, 120); c = linear('#57493f')[None, None] * (np.clip(.25 + plates * .8, 0, 1.2) * (1 + .18 * rough))[..., None]; moss = np.clip(f(3, 5, 4) - .7, 0, 1)[..., None]; c = c * (1 - moss * .7) + linear('#4e5a30') * moss * .7
white = linear('#b4b0a6')[None, None] * (1 + .07 * rough + .06 * f(4, 6, 60))[..., None]; line = np.clip(f(5, 9, 60) - 1.25, 0, 1)[..., None] * 1.6; scar = np.clip(f(6, 5, 12) - 1.7, 0, 1)[..., None] * 3; white = white * (1 - np.clip(line + scar, 0, .92))
atlas[3072:4096, 3072:4096] = np.dstack([np.clip(np.concatenate([c, white], 1), 0, 1) ** (1 / 2.2), np.ones((n, n))]); picture = save()

# ------------------------------------------------------------------------------------------------------------------------- The trees
class Plant:
    def __init__(s, seed): s.p, s.n, s.u, s.c, s.s, s.t, s.r = [], [], [], [], [], [], np.random.default_rng(seed)
    def card(s, name, a, way, up, L, wide, shade, sway, bend=.12, parts=2, roll=0., mid=None):
        """From its foot at a along "way", bent down towards its end. Lit as a part of the whole crown around "mid\""""
        a, w, up = np.array(a, float), unit(np.array(way, float)), np.array(up, float); side = unit(np.cross(up, w)); up = np.cross(w, side); side = side * math.cos(roll) + up * math.sin(roll); x, y = TILE[name]; e = 6; k = len(s.p)
        for i in range(parts + 1):
            t = i / parts; m = a + w * L * t - np.array((0, 1, 0)) * bend * L * t * t
            for v in (-1, 1): s.p.append(m + side * v * wide / 2); q = unit(s.p[-1] - mid) if mid is not None else unit(up + (0, .4, 0)); s.n.append(unit(q * .8 + (0, .5, 0))); s.u.append(((x + e + t * (1024 - 2 * e)) / FULL, (y + 512 - v * (512 - e)) / FULL)); s.c.append((shade[0] + (shade[1] - shade[0]) * t)); s.s.append(sway[0] + (sway[1] - sway[0]) * t)
        s.t += [q for i in range(parts) for q in ((k + 2 * i, k + 2 * i + 1, k + 2 * i + 3), (k + 2 * i, k + 2 * i + 3, k + 2 * i + 2))]
    def stand(s, name, a, turn, high, wide, shade, sway):
        """Upright, from the ground"""
        x, y = TILE[name]; e = 6; k = len(s.p); c, q = math.cos(turn), math.sin(turn)
        for v in (-1, 1):
            for t in (0, 1): s.p.append(np.array(a) + (c * v * wide / 2, high * t, -q * v * wide / 2)); s.n.append(unit(np.array([q * .3, 1, c * .3]))); s.u.append(((x + 512 + v * (512 - e)) / FULL, (y + 1024 - e - t * (1024 - 2 * e)) / FULL)); s.c.append(shade[t]); s.s.append(sway * t)
        s.t += [(k, k + 2, k + 3), (k, k + 3, k + 1)]
    def trunk(s, points, radii, birch=False, n=7, flare=.0, shade=(1, 1)):
        P = np.array(points, float); k = len(s.p); x0 = 3072 + (512 if birch else 0) + 8; u_ = 2 if birch else 2; along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; rows = []
        # The picture of bark is as high as 1.6 metres: a ring at each end of it
        cuts = np.unique(np.r_[along, np.arange(0, along[-1], 1.6)])
        for i, z in enumerate(cuts):
            p = np.array([np.interp(z, along, P[:, j]) for j in range(3)]); r = np.interp(z, along, radii); v0 = z / 1.6 % 1; seams = [v0] if 0 < i < len(cuts) - 1 and v0 > 1e-6 else ([0.] if i == 0 else [1.] if i == len(cuts) - 1 and v0 < 1e-6 else ([1., 0.] if v0 < 1e-6 else [v0]))
            for v in seams:
                rows.append((len(s.p), v))
                for j in range(n + 1): t = j / n * 2 * np.pi; f = 1 + flare * max(0, 1 - z / .7) * (1 + .45 * math.cos(t * 3 + 1)); d = np.array([math.cos(t), 0, math.sin(t)]); s.p.append(p + d * r * f); s.n.append(d); s.u.append(((x0 + j / n * 496) / FULL, (4092 - v * 1016) / FULL)); q = min(1, z / max(.1, along[-1])); s.c.append(shade[0] + (shade[1] - shade[0]) * q); s.s.append(.0 + .12 * q)
        for (a, va), (b, vb) in zip(rows, rows[1:]):
            if vb == 0. and va == 1.: continue
            s.t += [q for j in range(n) for q in ((a + j, b + j, b + j + 1), (a + j, b + j + 1, a + j + 1))]
def spruce(seed, high, wide, whorls, each, thin=0.):
    s = Plant(seed); r = s.r; lean = r.normal(0, .012, 2); at = lambda y: np.array([lean[0] * y * y / high, y, lean[1] * y * y / high]); s.trunk([at(y) for y in np.linspace(-.5, high * .985, 7)], np.linspace(.0125, .0015, 7) * high, flare=.6, shade=(.6, .25)); first = high * .09
    for i in range(whorls):
        t = (i + .5) / whorls; y = first + (high - first) * t ** .86; L = wide * ((1 - t) ** .82 + .035) * r.uniform(.86, 1.1); a0 = i * 1.13 + r.uniform(0, .5); k = max(4, round(each * (1 - t * .45)))
        for j in range(k):
            if r.random() < thin: continue
            a = a0 + j / k * 2 * np.pi + r.normal(0, .16); up = .42 * t - .30 + r.normal(0, .07); l = L * r.uniform(.78, 1.12); d = np.array([math.cos(a), up, math.sin(a)]); base = .34 + .42 * t; s.card('spruce', at(y + r.normal(0, .05)), d, (0, 1, 0), l, l * r.uniform(.62, .78), (base * .5, min(1.1, base + .5)), (.05, .35 + .3 * t), .16 * (1 - t) + .03, 2, r.choice([-1, 1]) * r.uniform(.15, .45), np.array([0, y - wide * .5, 0])); l > .5 and s.card('spruce', at(y) + d * l * .12 - (0, .1 * l, 0), d - (0, .16, 0), (0, 1, 0), l * .8, l * .5, (base * .32, base + .1), (.05, .3), .3, 1, r.choice([-1, 1]) * r.uniform(1.0, 1.4), np.array([0, y - wide * .5, 0]))
    for j in range(3): a = j * 2.1; s.card('spruce', at(high * .9), (math.cos(a) * .22, 1, math.sin(a) * .22), (math.cos(a), 0, math.sin(a)), high * .115, high * .05, (.7, 1.1), (.3, .6), 0, 1)
    return s
def pine(seed, high):
    s = Plant(seed); r = s.r; lean = r.normal(0, .05, 2); at = lambda y: np.array([lean[0] * y + .12 * math.sin(y * .7), y, lean[1] * y + .1 * math.cos(y * .6)]); s.trunk([at(y) for y in np.linspace(-.5, high * .95, 9)], np.linspace(.0155, .004, 9) * high, flare=.4, shade=(.8, .8))
    for i in range(17):
        t = i / 16; y = high * (.42 + .55 * t); a = i * 2.4 + r.normal(0, .3); L = high * .27 * (1 - .62 * abs(t - .25)) * r.uniform(.7, 1.1); d = unit(np.array([math.cos(a), .12 + .55 * t, math.sin(a)])); e = at(y) + d * L * .72; m = at(y) + d * L * .36 - (0, .05 * L, 0); s.trunk([at(y), m, e], (.005 * high * (1.2 - t), .0035 * high, .0015 * high), n=4, shade=(.5, .4)) if i < 14 else None
        for j in range(9): q = r.uniform(0, 6.28); f = at(y) + d * L * r.uniform(.22, .8); w = unit(d * 1.1 + np.array([math.cos(q), r.uniform(-.05, .6), math.sin(q)])); l = L * r.uniform(.36, .56); s.card('pine', f, w, (0, 1, 0), l, l * .84, (.34, .7 + .35 * t), (.1, .45), .04, 1, r.uniform(-.7, .7), at(high * .66))
    for j in range(7): a = j * 1.3; s.card('pine', at(high * .9), (math.cos(a) * .7, 1, math.sin(a) * .7), (math.cos(a), .2, math.sin(a)), high * .14, high * .115, (.6, 1.1), (.3, .5), .03, 1, 0, at(high * .7))
    return s
def birch(seed, high, leafy):
    s = Plant(seed); r = s.r; lean = r.normal(0, .06, 2); at = lambda y: np.array([lean[0] * y + .16 * math.sin(y * .55 + seed), y, lean[1] * y + .14 * math.cos(y * .5)]); s.trunk([at(y) for y in np.linspace(-.4, high, 11)], np.linspace(.0115, .0012, 11) * high, True, flare=.25, shade=(.9, 1))
    for i in range(24):
        t = (i + r.random()) / 24; y = high * (.27 + .7 * t); a = i * 2.4 + r.normal(0, .3); L = high * .27 * (1.05 - .7 * t) * r.uniform(.75, 1.15); d = unit(np.array([math.cos(a), .9 + .5 * t, math.sin(a)])); m = at(y) + d * L * .5; s.trunk([at(y), m], (.0042 * high * (1.15 - t), .0016 * high), n=3, shade=(.34, .3))
        for j in range(3): q = r.uniform(0, 6.28); w = unit(d + np.array([math.cos(q), r.uniform(-.5, .3), math.sin(q)]) * .75); l = L * r.uniform(.62, .95); s.card('birch' if r.random() < leafy else 'bare', at(y) + d * L * r.uniform(.15, .5), w, (0, 1, 0), l, l * .92, (.5, 1.), (.1, .7), .18, 1, r.uniform(-1.2, 1.2), at(high * .55))
    return s
def dead(seed, high):
    s = Plant(seed); r = s.r; at = lambda y: np.array([.05 * y + .1 * math.sin(y * .8), y, .03 * y]); s.trunk([at(y) for y in np.linspace(-.5, high, 8)], np.linspace(.021, .005, 8) * high, flare=.6, shade=(.95, .8))
    for i in range(16): t = (i + .5) / 16; y = high * (.22 + .74 * t); a = i * 2.4; L = high * .17 * (1.1 - .6 * t) * r.uniform(.5, 1.2); d = unit(np.array([math.cos(a), r.uniform(-.1, .45), math.sin(a)])); s.trunk([at(y), at(y) + d * L * .6 - (0, .04, 0), at(y) + d * L], (.005 * high, .003 * high, .001 * high), n=3, shade=(.6, .5)); r.random() < .7 and s.card('bare', at(y) + d * L * .35, unit(d + (0, -.2, 0)), (0, 1, 0), L * .9, L * .8, (.6, .8), (.05, .3), .1, 1, r.uniform(-1, 1), at(high * .5))
    return s
def low(name, seed, cards, high, wide, flat=False, tone=1.):
    s = Plant(seed); r = s.r
    for j in range(cards):
        a = j / cards * (2 if flat else 1) * np.pi + r.normal(0, .2); o = (r.normal(0, wide * .12), 0, r.normal(0, wide * .12))
        if flat: s.card(name, (o[0], .02, o[2]), (math.cos(a), r.uniform(.5, 1.1), math.sin(a)), (0, 1, 0), high * r.uniform(.8, 1.15), wide, (.45 * tone, 1. * tone), (0, .5), .55, 3, r.uniform(-.2, .2))
        else: s.stand(name, (o[0], -.04, o[2]), a, high * r.uniform(.85, 1.1), wide, (.4 * tone, 1. * tone), .6)
    return s
plants = dict(fir=spruce(5, 9.2, 2.05, 22, 8), fir2=spruce(6, 8.6, 1.45, 22, 7, .1), pine=pine(7, 9.), birch=birch(8, 8., .62), snag=dead(9, 6.6), sapling=spruce(10, 2.6, .8, 8, 7), fern=low('bracken', 11, 7, .85, .62, True), heath=low('grass', 12, 4, .85, 1.1), shrub=low('bush', 13, 4, 1.5, 1.7))
FAR = {'fir': (0, 9.5, 4.75), 'fir2': (1024, 8.9, 4.45), 'pine': (2048, 9.6, 4.8), 'birch': (3072, 8.8, 4.4)}
for name, (x, high, wide) in FAR.items():
    s = plants[name]; q = Shape(); P = np.array(s.p); q.v = list(np.column_stack([P[:, 0], -P[:, 2], P[:, 1]])); q.f = s.t; q.c = [np.full(3, float(c)) for c in s.c]; U = np.array(s.u); U[:, 1] = 1 - U[:, 1]; keep(draw(q, (1024, 2048), wide, high, 'front', samples=24, maps=(U, picture)), x, 0)
    w = Plant(1)
    for a in (0, np.pi / 2):
        k = len(w.p)
        for v in (-1, 1):
            for t in (0, 1): w.p.append(np.array([math.cos(a) * v * wide / 2, high * t, -math.sin(a) * v * wide / 2])); w.n.append(unit(np.array([math.cos(a) * v * .5, .7, -math.sin(a) * v * .5]))); w.u.append(((x + 512 + v * 508) / FULL, (2044 - t * 2040) / FULL)); w.c.append(1.); w.s.append(.15 * t)
        w.t += [(k, k + 2, k + 3), (k, k + 3, k + 1)]
    plants[name + '_far'] = w
save()
im = Image.fromarray((np.clip(atlas, 0, 1) * 255 + .5).astype('u1'))
for size, end in ((2048, ''), (1024, '-small')): p = f'{OUT}/dead-trees{end}.webp'; im.resize((size, size), Image.LANCZOS).save(p, quality=86, method=5, exact=True); print(os.path.basename(p), os.path.getsize(p) // 1024, 'KB')
head, body = {}, b''
for name, s in plants.items():
    P = np.array(s.p); scale = float(np.abs(P).max()); item = dict(count=len(P), triangles=len(s.t), scale=round(scale, 4))
    for key, a in (('position', (P / scale * 32767).round().astype('<i2')), ('normal', (np.array(s.n) * 127).round().astype('i1')), ('uv', (np.array(s.u) * 65535).round().astype('<u2')), ('color', np.repeat(np.clip(np.sqrt(np.clip(np.array(s.c), 0, 1.2) / 1.2) * 255, 0, 255).astype('u1')[:, None], 3, 1)), ('sway', (np.clip(s.s, 0, 1) * np.ones(len(P)) * 255).astype('u1')), ('index', np.array(s.t).astype('<u2'))): item[key] = len(body); body += a.tobytes(); body += b'\0' * (-len(body) % 4)
    head[name] = dict(wood=item); print(name, len(P), 'points', len(s.t), 'triangles')
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-(len(text)) % 4); open(f'{OUT}/dead-trees.bin', 'wb').write(struct.pack('<I', len(text)) + text + body); print(os.path.getsize(f'{OUT}/dead-trees.bin') >> 10, 'KB')
