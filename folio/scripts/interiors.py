"""
The cabins of the four cars, seen from the seat of the driver.
    python folio/scripts/interiors.py [s79 ridge s70 runner] [--preview folder]
Everything is made in the frame of the driver: u to the right, v up from the eye, w from the dashboard back to the driver. So the node
"driver_eye" looks along - w as a camera does, and every dial, wheel and lever turns around its own w. "interior_root" puts that frame
into the car: forward +x, up +y, on y = 0, before the 1.3 of the game. What a needle can show stands in the "extras" of its node, and
the face is drawn from the same numbers. Colours as in cars.py: COLOR_0 is sRGB with the kind of surface in alpha, COLOR_1 gloss,
metal, from which side the grain lies on it, light. The light of the sky is calculated into <car>-light.webp. "--grain" makes the surfaces.
Seats, doors, floor and belts follow the body of the driver: sources/data/posture.js says where that one sits. The same pieces make a second,
plain file for whoever looks in from outside: <car>-room.glb, with its light in COLOR_0. "--room" makes only that one
"""
import itertools
import bpy, bmesh, json, math, os, struct, subprocess, sys
import numpy as np
from contextlib import contextmanager
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFont

FONT = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'      # Narrow enough to stand on a real dial
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = ROOT + '/world/vehicle/interior'
FACE = .645                         # From the eye to the dashboard
SURFACES = ('leather', 'moulded', 'smooth', 'rubber', 'cloth', 'brushed', 'wood', 'carpet')     # The layers of grain.webp
#        colour     surface gloss metal light
MATS = {
    'dash': ('#343332', 'moulded', .42, 0, 0), 'dark': ('#1f1f20', 'moulded', .4, 0, 0), 'black': ('#111213', 'smooth', .52, 0, 0), 'gap': ('#040405', 'smooth', .1, 0, 0), 'pad': ('#29292a', 'leather', .42, 0, 0), 'trim': ('#2c2c2d', 'moulded', .46, 0, 0),
    'rubber': ('#161617', 'rubber', .3, 0, 0), 'grip': ('#1e1e1f', 'leather', .5, 0, 0), 'fabric': ('#2d2e31', 'cloth', .12, 0, 0), 'liner': ('#77736c', 'cloth', .08, 0, 0), 'orange': ('#d9610f', 'smooth', .55, 0, 0), 'glow': ('#ff9a2e', 'smooth', .4, 0, .5),
    'steel': ('#8b8e92', 'smooth', .66, 1, 0), 'chrome': ('#dcdee0', 'smooth', .9, 1, 0), 'brushed': ('#b9b9b7', 'brushed', .66, 1, 0), 'needle': ('#ff7a12', 'smooth', .4, 0, .8), 'hub': ('#1b1b1d', 'smooth', .5, 0, 0), 'mirror': ('#dfe6ea', 'smooth', 1, 1, 0),
    'wine': ('#54201f', 'leather', .5, 0, 0), 'winedark': ('#32110f', 'leather', .46, 0, 0), 'wood': ('#5a3218', 'wood', .74, 0, 0), 'carpet': ('#2f1312', 'carpet', .06, 0, 0), 'cream': ('#cfc8b4', 'smooth', .45, 0, 0),
    'tan': ('#9a7c53', 'moulded', .4, 0, 0), 'tanpad': ('#836a48', 'leather', .4, 0, 0), 'gray': ('#353433', 'moulded', .42, 0, 0), 'stitch': ('#d8741f', 'cloth', .25, 0, 0), 'thread': ('#8d8676', 'cloth', .25, 0, 0), 'blue': ('#2f7fc4', 'smooth', .4, 0, .2), 'red': ('#c8281e', 'smooth', .4, 0, .2),
    'weave': ('#8a7250', 'cloth', .1, 0, 0), 'char': ('#25272b', 'cloth', .14, 0, 0), 'tough': ('#1a1b1d', 'rubber', .34, 0, 0), 'strap': ('#17181a', 'cloth', .22, 0, 0), 'press': ('#a5221b', 'smooth', .5, 0, 0), 'piping': ('#8f6f5f', 'leather', .45, 0, 0), 'mesh': ('#1b1c1e', 'rubber', .2, 0, 0)
}
ORDER = list(MATS)

# ---- Shapes: each call adds one bevelled piece to the part that is being made
parts, place, where, PIECE = {}, [Matrix()], ['static'], itertools.count()

@contextmanager
def at(u=0, v=0, w=0, tilt=0, turn=0, roll=0):
    """ "tilt": the top leans away from the driver, "turn": the face looks to the right, "roll": against the clock, in degrees """
    r = math.radians; place.append(place[-1] @ Matrix.Translation((u, v, w)) @ Matrix.Rotation(r(turn), 4, 'Y') @ Matrix.Rotation(r(-tilt), 4, 'X') @ Matrix.Rotation(r(roll), 4, 'Z'))
    yield
    place.pop()

NODES = []
@contextmanager
def node(name, u=0, v=0, w=0, tilt=0, turn=0, roll=0, extras=None):
    """ A part that moves, in its own frame: its pivot is the origin """
    with at(u, v, w, tilt, turn, roll):
        NODES.append((name, place[-1].copy(), extras or {})); place.append(Matrix()); where.append(name)
        yield
        where.pop(); place.pop()

def add(bm, mat, bevel=0, seg=1, angle=32, isClosed=False):
    mesh = bpy.data.meshes.new('m'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); isClosed and bm.calc_volume(signed=True) < 0 and bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(mesh); bm.free(); o = bpy.data.objects.new('m', mesh); bpy.context.scene.collection.objects.link(o)
    if bevel: m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = seg + 1; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(angle); m.harden_normals = False; m.use_clamp_overlap = True
    o.modifiers.new('t', 'TRIANGULATE'); done = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); done.shade_smooth(); done.set_sharp_from_angle(angle=math.radians(48))
    c = len(done.loops); co = np.empty(len(done.vertices) * 3); done.vertices.foreach_get('co', co); at_ = np.empty(c, int); done.loops.foreach_get('vertex_index', at_); q = np.empty(c * 3); done.corner_normals.foreach_get('vector', q)
    p, n, M = co.reshape(-1, 3)[at_], q.reshape(-1, 3), np.array(place[-1]); p = p @ M[:3, :3].T + M[:3, 3]; n = n @ M[:3, :3].T
    parts.setdefault(where[-1], []).append((p.reshape(-1, 3, 3), n.reshape(-1, 3, 3), np.full(c // 3, ORDER.index(mat)), np.full(c // 3, next(PIECE)))); bpy.data.objects.remove(o); bpy.data.meshes.remove(mesh); bpy.data.meshes.remove(done)

def prism(points, lo, hi, mat, bevel=0, seg=1, axis='w', caps=True):
    """ A shape drawn in two directions and pushed along the third: "w" from (u, v), "u" from (w, v) """
    bm = bmesh.new(); turn = (lambda a, b, c: (a, b, c)) if axis == 'w' else (lambda a, b, c: (c, b, a)) if axis == 'u' else (lambda a, b, c: (a, c, b))
    rows = [[bm.verts.new(turn(a, b, c)) for a, b in points] for c in (lo, hi)]; k = len(points)
    for i in range(k): bm.faces.new((rows[0][i], rows[0][(i + 1) % k], rows[1][(i + 1) % k], rows[1][i]))
    if caps: bm.faces.new(rows[0]); bm.faces.new(rows[1])
    add(bm, mat, bevel, seg)

def box(size, mat, bevel=.004, seg=1):
    a, b, c = (s / 2 for s in size); prism([(-a, -b), (a, -b), (a, b), (-a, b)], -c, c, mat, min(bevel, a * .9, b * .9, c * .9), seg)

def ring(outer, inner, lo, hi, mat, bevel=.003, floor=None):
    """ A frame: two outlines with as many corners """
    bm = bmesh.new(); k = len(outer); o0, o1, i0, i1 = ([bm.verts.new((a, b, w)) for a, b in line] for line, w in ((outer, lo), (outer, hi), (inner, lo), (inner, hi)))
    for i in range(k):
        j = (i + 1) % k
        for f in ((o0[i], o0[j], o1[j], o1[i]), (i0[j], i0[i], i1[i], i1[j]), (o1[i], o1[j], i1[j], i1[i]), (o0[j], o0[i], i0[i], i0[j])): bm.faces.new(f)
    add(bm, mat, bevel)
    if floor: prism([(a * 1.03, b * 1.03) for a, b in inner], lo + .001, lo + .003, floor)

def cut(w, h, c):
    """ A rectangle with cut corners """
    a, b = w / 2, h / 2; return [(-a + c, -b), (a - c, -b), (a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c)]

def round_(w, h, r, n=4):
    a, b = w / 2 - r, h / 2 - r; return [(x + r * math.cos(t), y + r * math.sin(t)) for (x, y, s) in ((a, -b, -.5), (a, b, 0), (-a, b, .5), (-a, -b, 1)) for t in (math.pi * (s + i / n / 2) for i in range(n + 1))]

def circle(r, n=24): return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]

def disc(r, lo, hi, mat, n=20, bevel=.002): prism(circle(r, n), lo, hi, mat, bevel)

def tube(path, r, mat, n=8, closed=False, flat=1, marks=None):
    """ Around a line of points. "flat" is how thick it is against its width, "marks" is another material for some of its pieces """
    pts = [Vector(p) for p in path]; k = len(pts); rows = []; bm = {}; up = None
    for i, p in enumerate(pts):
        d = (pts[(i + 1) % k] - pts[i - 1] if closed else pts[min(k - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        side = d.orthogonal() if up is None else (up - d * up.dot(d)); side.normalize(); up = side; other = d.cross(side); rows.append([p + (side * math.cos(t) + other * math.sin(t) * flat) * (r[i] if isinstance(r, (list, tuple)) else r) for t in (2 * math.pi * j / n for j in range(n))])
    groups = {}
    for i in range(k if closed else k - 1): groups.setdefault((marks or {}).get(i, mat), []).append(i)
    for m, items in groups.items():
        bm = bmesh.new(); made = {}
        get = lambda i, j: made.setdefault((i % k, j % n), None) or made.__setitem__((i % k, j % n), bm.verts.new(rows[i % k][j % n])) or made[(i % k, j % n)]
        for i in items:
            for j in range(n): bm.faces.new((get(i, j), get(i, j + 1), get(i + 1, j + 1), get(i + 1, j)))
        if not closed: 
            for e in (0, k - 1):
                if e == 0 and 0 in items or e and k - 2 in items: bm.faces.new([get(e, j) for j in range(n)])
        add(bm, m)

def screw(u, v, w=0, r=.0045, mat='steel'):
    with at(u, v, w): disc(r, 0, .0025, mat, 8, .001)

def vent(u, v, w_, h, frame='trim', slats=4, tab='steel', shape=cut):
    with at(u, v):
        ring(shape(w_, h, .008), shape(w_ - .016, h - .016, .005), 0, .011, frame, .002, 'gap')
        for i in range(slats):
            with at(0, (i + .5) / slats * (h - .02) - (h - .02) / 2, .005, tilt=-28): box((w_ - .018, .0022, .011), 'black', 0)
        for x in (-.25, .25):
            with at(x * w_, 0, .003): box((.002, h - .018, .006), 'black', 0)
        with at(0, 0, .011): box((w_ * .24, .005, .006), tab, .0015)

def knob(u, v, r, mat='dark', mark='cream', w=0, turn=0):
    with at(u, v, w, roll=turn):
        disc(r * 1.12, 0, .003, 'black', 18, 0); disc(r, .002, .02, mat, 18, .003)
        with at(0, r * .55, .021): box((r * .16, r * .8, .002), mark, 0)

# ---- Pictures of the dials: the numbers are those of the needles
SIZE = 1024
GLYPHS = '0123456789RNAL+- '
ICONS = ('engine', 'hot', 'fuel', 'park', 'lock', 'winch', 'hook', 'lamp', 'broken', 'rain', 'power', 'radio', 'next')
CELL = (56, 84)

def font(size, bold=True): return ImageFont.truetype(FONT, int(size))

def icon(d, name, x, y, s, c):
    """ Drawn here, in a square of "s" """
    P = lambda *q: [(x + a * s, y + b * s) for a, b in q]; k = max(2, int(s * .09)); line = lambda *q, w=k: d.line(P(*q), fill=c, width=w, joint='curve'); arc = lambda a, b, r, f, t, w=k: d.arc([x + (a - r) * s, y + (b - r) * s, x + (a + r) * s, y + (b + r) * s], f, t, fill=c, width=w)
    if name == 'engine': line((.22, .38), (.4, .38), (.4, .28), (.62, .28), (.72, .42), (.84, .42), (.84, .72), (.7, .72), (.62, .78), (.34, .78), (.22, .66), (.22, .38)); line((.12, .4), (.12, .66)); line((.12, .53), (.22, .53)); line((.4, .18), (.62, .18))
    if name == 'hot': line((.5, .14), (.5, .62)); d.ellipse(P((.4, .54), (.6, .74)), fill=c); line((.5, .2), (.66, .2)); line((.5, .34), (.66, .34)); line((.12, .84), (.26, .78), (.4, .86), (.56, .8), (.72, .86), (.88, .8))
    if name == 'fuel': line((.24, .84), (.24, .18), (.58, .18), (.58, .84)); line((.16, .84), (.66, .84)); line((.24, .46), (.58, .46)); line((.58, .3), (.76, .42), (.76, .72), (.68, .72), (.68, .56), (.58, .56))
    if name == 'park': arc(.5, .5, .3, 0, 360); arc(.5, .5, .43, 130, 230); arc(.5, .5, .43, -50, 50); line((.5, .32), (.5, .56), w=k + 1); d.ellipse(P((.45, .62), (.55, .72)), fill=c)
    if name == 'lock':
        for a in (.2, .8): line((.28, a), (.72, a)); line((.22, a - .1), (.22, a + .1), w=k + 3); line((.78, a - .1), (.78, a + .1), w=k + 3)
        line((.5, .2), (.5, .8)); line((.38, .42), (.62, .58)); line((.38, .58), (.62, .42))
    if name == 'winch':
        line((.18, .24), (.18, .76), w=k + 2); line((.82, .24), (.82, .76), w=k + 2)
        for a in (.3, .43, .56, .69): line((.26, .3), (.26, .7)) if a == .3 else line((a, .3), (a, .7))
        line((.74, .3), (.74, .7)); line((.26, .3), (.74, .3)); line((.26, .7), (.74, .7))
    if name == 'hook': arc(.5, .58, .24, -20, 200, k + 1); line((.27, .5), (.27, .24), w=k + 1); line((.73, .5), (.73, .24), w=k + 1); d.ellipse(P((.2, .14), (.34, .28)), fill=c); d.ellipse(P((.66, .14), (.8, .28)), fill=c)
    if name == 'lamp':
        d.chord([x + .3 * s, y + .2 * s, x + .94 * s, y + .8 * s], 90, 270, outline=c, width=k); line((.62, .2), (.62, .8))
        for a in (.28, .43, .57, .72): line((.08, a), (.26, a))
    if name == 'broken': line((.5, .14), (.9, .82), (.1, .82), (.5, .14)); line((.5, .38), (.5, .6)); d.ellipse(P((.45, .66), (.55, .76)), fill=c)
    if name == 'power': arc(.5, .54, .3, -55, 235, k + 1); line((.5, .14), (.5, .5), w=k + 1)
    if name == 'radio': d.rounded_rectangle([x + .12 * s, y + .34 * s, x + .88 * s, y + .82 * s], int(.06 * s), outline=c, width=k); d.ellipse(P((.2, .46), (.44, .7)), outline=c, width=k); line((.54, .5), (.78, .5)); line((.54, .66), (.78, .66)); line((.24, .32), (.72, .14))
    if name == 'next': d.polygon(P((.2, .22), (.55, .5), (.2, .78)), fill=c); d.polygon(P((.5, .22), (.82, .5), (.5, .78)), fill=c)
    if name == 'rain': arc(.5, .72, .42, 200, 340); line((.5, .72), (.74, .4)); [line((a, .14), (a - .05, .28)) for a in (.3, .5, .7)]

class Atlas:
    def __init__(self): self.big = 2; self.image = Image.new('RGBA', (SIZE * self.big,) * 2, (0, 0, 0, 0)); self.draw = ImageDraw.Draw(self.image); self.x = self.y = self.row = 0; self.spots = {}
    def room(self, w, h):
        if self.x + w > SIZE: self.x = 0; self.y += self.row; self.row = 0
        spot = (self.x, self.y, w, h); self.x += w; self.row = max(self.row, h); assert self.y + h <= SIZE, 'the picture is full'; return spot
    def uv(self, spot, pad=0): x, y, w, h = spot; return [round((x + pad) / SIZE, 5), round((y + pad) / SIZE, 5), round((x + w - pad) / SIZE, 5), round((y + h - pad) / SIZE, 5)]
    def signs(self):
        b, d = self.big, self.draw
        for g in GLYPHS:
            s = self.room(*CELL); self.spots[g] = self.uv(s, 1); d.text(((s[0] + s[2] / 2) * b, (s[1] + s[3] / 2) * b), {'-': '−'}.get(g, g), font=font(70 * b), fill=(255, 255, 255, 255), anchor='mm')
        for name in ICONS: s = self.room(64, 64); self.spots[name] = self.uv(s, 1); icon(d, name, (s[0] + 4) * b, (s[1] + 4) * b, 56 * b, (255, 255, 255, 255))
        s = self.room(16, 16); self.spots['plain'] = self.uv(s, 4); d.rectangle([v * b for v in (s[0], s[1], s[0] + 15, s[1] + 15)], fill=(255, 255, 255, 255))
    def dial(self, px, dial, face='#0b0c0e', ink='#f2f1ec', red='#e2341c', bold=True):
        """ "marks": where numbers stand, "small": lines in between, "red": from where on """
        s = self.room(px, px); b, d = self.big, self.draw; c = ((s[0] + px / 2) * b, (s[1] + px / 2) * b); R = (px / 2 - 2) * b; d.ellipse([c[0] - R, c[1] - R, c[0] + R, c[1] + R], fill=face)
        turn = lambda v: math.radians(dial['from'] + (v - dial['min']) / (dial['max'] - dial['min']) * (dial['to'] - dial['from'])); at_ = lambda v, r: (c[0] + math.sin(turn(v)) * R * r, c[1] - math.cos(turn(v)) * R * r); small = px < 300
        line = lambda v, r0, r1, w, col: d.line([at_(v, r0), at_(v, r1)], fill=col, width=max(1, int(w * R)))
        if 'red' in dial:
            lo, hi = dial['red']; a = [math.degrees(turn(v)) - 90 for v in (lo, hi)]; r = R * .93; d.arc([c[0] - r, c[1] - r, c[0] + r, c[1] + r], min(a), max(a), fill=red, width=int(R * (.09 if small else .06)))
        isRed = lambda v: 'red' in dial and dial['red'][0] - 1e-6 <= v <= dial['red'][1] + 1e-6
        v = dial['min']
        while v <= dial['max'] + 1e-6: line(v, .84 if small else .87, .95, .035 if small else .014, red if isRed(v) else ink); v += dial['small']
        for v in dial['marks']: line(v, .74 if small else .8, .95, .06 if small else .03, red if isRed(v) else ink)
        for v, text in dial.get('text', {}).items(): d.text(at_(float(v), .52 if small else .64), text, font=font(R * (.27 if small else .2), bold), fill=ink, anchor='mm')
        if 'icon' in dial: k = R * (.5 if small else .3); icon(d, dial['icon'], c[0] - k / 2, c[1] + R * (.36 if small else .42), k, ink)
        if 'name' in dial: d.text((c[0], c[1] + R * (.72 if small else .5)), dial['name'], font=font(R * (.17 if small else .1)), fill=ink, anchor='mm')
        return self.uv(s)
    def arc(self, w, h, dial):
        """ The screen of the Runner: only what stands still. The bar and the numbers are lit by the game """
        s = self.room(w, h); b, d = self.big, self.draw; d.rounded_rectangle([v * b for v in (s[0] + 1, s[1] + 1, s[0] + w - 2, s[1] + h - 2)], 26 * b, fill='#08090b'); c = ((s[0] + w / 2) * b, (s[1] + h * .86) * b); R = h * .76 * b
        for i, v in enumerate(dial['marks']):
            t = math.radians(dial['from'] + (v - dial['min']) / (dial['max'] - dial['min']) * (dial['to'] - dial['from'])); col = '#e2341c' if v >= dial['red'][0] else '#f2f1ec'
            d.line([(c[0] + math.sin(t) * R * r, c[1] - math.cos(t) * R * r) for r in (.93, 1.0)], fill=col, width=4 * b); d.text((c[0] + math.sin(t) * R * .68, c[1] - math.cos(t) * R * .68), dial['text'][str(v)], font=font(22 * b), fill=col, anchor='mm')
        d.text((c[0], c[1] - R * .02), 'km/h', font=font(20 * b), fill='#f2f1ec', anchor='mm'); return self.uv(s)
    def save(self, path): self.image.resize((SIZE, SIZE), Image.LANCZOS).save(path, quality=88, method=6, exact=True)

# What the game can really show: km/h, turns of the diesel (red from 4000, it ends at 4300), degrees of water and gearbox oil, the tank, the air in the tyres
SWEEP = {'from': -120, 'to': 120}
def dial(kind, **more):
    d = dict(SWEEP, **{
        'speed': {'min': 0, 'max': 100, 'small': 5, 'marks': range(0, 101, 10), 'text': {str(v): str(v) for v in range(0, 101, 20)}, 'name': 'km/h'},
        'rpm': {'min': 0, 'max': 5, 'small': .25, 'marks': range(6), 'text': {str(v): str(v) for v in range(6)}, 'red': (4, 5), 'name': 'x1000/min'},
        'temperature': {'min': 40, 'max': 130, 'small': 15, 'marks': (40, 85, 130), 'red': (108, 130), 'icon': 'hot'},
        'fuel': {'min': 0, 'max': 1, 'small': .25, 'marks': (0, .5, 1), 'red': (0, .15), 'icon': 'fuel', 'text': {'0': 'E', '1': 'F'}},
        'fluid': {'min': 40, 'max': 160, 'small': 20, 'marks': (40, 100, 160), 'red': (128, 160), 'text': {'40': '40', '100': '100', '160': '160'}, 'name': 'OIL °C'},
        'psi': {'min': 0, 'max': 40, 'small': 5, 'marks': (0, 20, 40), 'text': {'0': '0', '20': '20', '40': '40'}, 'name': 'TYRE PSI'}
    }[kind]); d.update(more); d['marks'] = list(d['marks']); return d

SLOTS = []              # Pictures and signs on the dashboard, in the frame of the driver: the game draws all of them at once
def slot(name, u, v, w_, h, uv, w=.001, tint=(1, 1, 1, 1), **more):
    with at(u, v, w): SLOTS.append(dict(name=name, m=[round(x, 5) for row in place[-1].col for x in row], w=w_, h=h, uv=uv, tint=tint, **more))

CONTROLS = []           # What a hand reaches: { act, at, size, part }
ACTS = {'winch': 'winch', 'lock': 'lock', 'lamp': 'lights', 'hook': 'tow', 'park': 'brake', 'power': 'start', 'radio': 'radio', 'next': 'station'}
def control(act, w_, h, part=None):
    CONTROLS.append(dict(act=act, at=[round(x, 4) for x in place[-1].translation], size=[w_, h], **({'part': part} if part else {})))

@contextmanager
def switch(sign, w_, h, face, deep=.0025, size=None):
    """ A button or a toggle in a node of its own, with a sign that is lit. "face" is where its front is """
    act = ACTS[sign]; control(act, w_, h, f'switch_{act}')
    with node(f'switch_{act}', extras={'deep': deep}): yield
    slot(f'act-{act}', 0, 0, size or min(w_, h) * .78, size or min(w_, h) * .78, sign, face, (.5, .5, .5, 1))

def gauge(atlas, kind, u, v, r, px, w=0, bezel=None, needle='needle', cap='hub', **more):
    """ Face, rim and needle. The needle hangs in its own node, 0 is straight up """
    d = dial(kind, **{k: x for k, x in more.items() if k not in ('style',)}); uv = atlas.dial(px, d, **more.get('style', {})); slot('face', u, v, r * 2, r * 2, uv, w + .001)
    if bezel:
        with at(u, v, w): ring(circle(r * 1.07, 28), circle(r * .985, 28), -.004, .005, bezel, .0015)
    slot('glass', u, v, r * 1.97, r * 1.97, 'plain', w + .0095)
    name = {'temperature': 'temperature_needle', 'psi': 'psi_needle', 'fluid': 'fluid_needle'}.get(kind, f'{kind}_needle')
    with node(name, u, v, w + .004, extras={'min': d['min'], 'max': d['max'], 'from': d['from'], 'to': d['to']}):
        prism([(-r * .035, -r * .16), (r * .035, -r * .16), (r * .014, r * .8), (-r * .014, r * .8)], 0, .002, needle); disc(r * .11, .0005, .0045, cap, 12, .001)

def lcd(u, v, h, w=0, room=True):
    """ Where the lever is, and the gear that is really in """
    k = h * CELL[0] / CELL[1]
    if room: slot('screen', u, v, k * 4.6, h * 1.25, 'plain', w, (.02, .022, .026, 1))
    for i, name in enumerate(('place0', 'place1', None, 'gear')):
        if name: slot(name, u + (i - 1.5) * k, v, k, h, ' ', w + .001, (1, .62, .2, 1))

def lamps(u, v, s, step, w=0, names=('engine', 'hot', 'fuel', 'park', 'lock', 'broken')):
    for i, name in enumerate(names): slot(f'lamp-{name}', u + (i - (len(names) - 1) / 2) * step, v, s, s, name, w, (.08, .08, .09, 1))

# ---- What all four have
class Car:
    def __init__(self, eye, glass, wide, roof, floor, rear, door, cowl, single, rail=.0): self.eye, self.glass, self.wide, self.roof, self.floor, self.rear, self.door, self.cowl, self.single = eye, glass, wide, roof, floor, rear, door, cowl, single
    # From the car (x forward, y to the left, z up) to the driver
    def w(self, x): return self.eye[0] + FACE - x
    def v(self, z): return z - self.eye[2]
    def u(self, y): return self.eye[1] - y

CARS = {
    # Measured from the bodies: "glass" is the foot and the head of the windscreen (x, half width, z), "door" the inner side of the doors, "belt" where the side windows begin
    's79': Car(eye=(-.06, .33, 1.60), glass=((.735, .655, 1.31), (.375, .60, 1.775)), wide=.655, roof=1.775, floor=.76, rear=-.86, door=.625, cowl=1.335, single=False),
    'ridge': Car(eye=(-.03, .345, 1.64), glass=((.855, .70, 1.365), (.435, .645, 1.795)), wide=.71, roof=1.795, floor=.76, rear=-.34, door=.69, cowl=1.385, single=True),
    's70': Car(eye=(-.05, .33, 1.605), glass=((.735, .645, 1.325), (.39, .60, 1.775)), wide=.65, roof=1.775, floor=.76, rear=-.36, door=.63, cowl=1.345, single=True),
    'runner': Car(eye=(0, .37, 1.65), glass=((.85, .755, 1.395), (.335, .665, 1.765)), wide=.765, roof=1.765, floor=.78, rear=-.82, door=.72, cowl=1.41, single=False)
}

def beam(a, b, wide, deep, mat, bevel=.008, seg=2):
    """ From one point to another, "wide" across what the driver sees """
    a, b = Vector(a), Vector(b); d = (b - a); long = d.length; d.normalize(); look = -((a + b) / 2 - Vector((0, 0, FACE))).normalized(); side = d.cross(look).normalized(); out = side.cross(d)
    place.append(place[-1] @ Matrix(((side.x, d.x, out.x, a.x), (side.y, d.y, out.y, a.y), (side.z, d.z, out.z, a.z), (0, 0, 0, 1)))); prism([(-wide / 2, -deep / 2), (wide / 2, -deep / 2), (wide / 2, deep / 2), (-wide / 2, deep / 2)], 0, long, mat, bevel, seg, 'v'); place.pop()

# Where the doors of the body hang: "to" in DOORS of World/CarName.js
DOORS = {'ridge': .78, 's70': .71, 'runner': .72, 's79': .75}
@contextmanager
def on_door(c, isLeft=True):
    """ The door of the driver opens: what belongs to it hangs on its hinge, the other doors stand still """
    if isLeft:
        a, b = c.u(.8), c.w(DOORS[c.name])
        if not any(k == 'door_left' for k, *_ in NODES): NODES.append(('door_left', Matrix.Translation((a, 0, b)), {}))
        place.append(Matrix.Translation((-a, 0, -b))); where.append('door_left')
    yield
    if isLeft: place.pop(); where.pop()

# ---- Seats: around the body that sits in them
def bodies():
    """ Where somebody sits in each car, from the same numbers as in the game """
    code = "import { getSeat, pose, getBelt, SEATS } from '%s/folio/sources/data/posture.js'; console.log(JSON.stringify(Object.fromEntries(Object.keys(SEATS).map(name => { const seat = getSeat(name), made = pose(seat), belt = getBelt(seat, made); return [ name, { ...made.at, cushion: seat.cushion, size: seat.size, guide: belt.guide, buckle: belt.buckle, outer: belt.outer } ] }))))" % ROOT
    return json.loads(subprocess.run(['node', '--input-type=module', '-e', code], check=True, capture_output=True, text=True).stdout)
BODY = bodies()
# main cloth, sides, edge, frame, grooves along and across, how high the sides stand, thickness of the back
SEATS = {
    'ridge': dict(cloth='wine', side='wine', edge='piping', metal='chrome', long=7, across=0, high=.012, side_back=.012, mat='rubber'),
    'runner': dict(cloth='mesh', side='fabric', edge='orange', metal='steel', long=0, across=5, high=.045, side_back=.05, mat='rubber', seam='stitch'),
    's70': dict(cloth='weave', side='tanpad', edge='gray', metal='steel', long=0, across=3, high=.022, side_back=.024, mat='rubber'),
    's79': dict(cloth='char', side='tough', edge='dark', metal='steel', long=3, across=4, high=.034, side_back=.04, mat='rubber')
}
soft_ = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))

def pad(path, wide, thick, mat, long=0, across=0, high=0, u0=0, stations=13, points=16, from_=-1, to=1, groove_=.0045, round_end=.035, taper=0, press=0):
    """
    Upholstery along a line of (w, v) that says where its surface is, soft all around: "high" is how far its sides stand up, "long" and "across"
    how many channels are sewn into it, "from_" and "to" the share of the width that is made, -1 to 1. "press": the shape of a body in it
    """
    pts = [Vector((0, v, w)) for w, v in path]; far = [0]
    for a, b in zip(pts, pts[1:]): far.append(far[-1] + (b - a).length)
    def along(t):
        d = t * far[-1]; i = min(len(pts) - 2, max(0, next((k for k in range(len(far) - 1) if far[k + 1] >= d), len(pts) - 2))); k = (d - far[i]) / max(1e-6, far[i + 1] - far[i]); return pts[i].lerp(pts[i + 1], k)
    bm = bmesh.new(); rows = []
    for i in range(stations + 1):
        t = i / stations; p = along(t); d = (along(min(1, t + .04)) - along(max(0, t - .04))).normalized(); up = Vector((0, d.z, -d.y)); up = up if (up.y - up.z) > 0 else -up      # Up, or to the front
        end = min(t, 1 - t) * far[-1]; fall = round_end * (1 - math.sqrt(max(0, 1 - max(0, 1 - end / round_end) ** 2))); half = wide / 2 * (1 - taper * t) - fall * .7; row = []
        for j in range(points + 1):
            x = from_ + (to - from_) * j / points; edge = max(abs(j / points * 2 - 1), 0); h = high * soft_(abs(x), .52, .86) - high * .35 * soft_(abs(x), .9, 1)
            roll = .022 * (1 - math.sqrt(max(0, 1 - max(0, (edge - .86) / .14) ** 2)))
            if abs(x) < .56 or high < .015:
                if long: h -= groove_ * (1 - abs(math.sin(math.pi * (x + 1) / 2 * long)) ** .35)
                if across: h -= groove_ * (1 - abs(math.sin(math.pi * t * across)) ** .35)
            if press: h -= press * math.exp(-((abs(x) - .36) / .2) ** 2) * soft_(t, .02, .2) * (1 - soft_(t, .75, 1))
            row.append(bm.verts.new(p + up * (h - roll - fall) + Vector((u0 + x * half, 0, 0))))
        for j in range(points, -1, -points // 2):
            x = from_ + (to - from_) * j / points; row.append(bm.verts.new(p - up * (thick - fall * .4) + Vector((u0 + x * (half - .012), 0, 0))))
        rows.append(row)
    k = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for j in range(k): bm.faces.new((a[j], a[(j + 1) % k], b[(j + 1) % k], b[j]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); add(bm, mat, isClosed=True)

def front_seat(c, u, style, body, isDriver, low, back, belt):
    """ Runners on the floor, a pan with its cushion, a back that leans as the body does, a head rest on two posts, the belt with its buckle """
    X = lambda x: c.w(x); Y = lambda y: c.v(y); size = body['size']; hip, chest, neck, head = (body[k] for k in ('hips', 'chest', 'neck', 'head')); top = Y(body['cushion']); w = X(hip[0]); S = -1 if isDriver else 1       # The door is on - u for the driver
    metal, side, cloth, wide = style['metal'], style['side'], style['cloth'], .43
    # Runners, their feet, the handle below the front edge
    for k in (-1, 1):
        with at(u + k * .155, low + .014, w - .11): box((.028, .028, .46), 'steel', .003)
        with at(u + k * .155, low + .034, w - .1): box((.02, .016, .36), 'dark', .002)
        for q in (-.32, .1):
            with at(u + k * .155, low + .012, w + q): box((.05, .02, .045), 'dark', .004); screw(k * .016, .01, 0, .006)
    tube([(u - .12, low + .05, w - .36), (u - .12, low + .042, w - .4), (u + .12, low + .042, w - .4), (u + .12, low + .05, w - .36)], .006, metal, 6)
    # The pan and its cover: tools and levers beside it
    with at(u, (low + .05 + top - .06) / 2, w - .11): box((wide - .05, max(.02, top - low - .11), .4), 'dark', .012, 2)
    with at(u + S * (wide / 2 - .012), low + .085, w - .06): box((.016, .07, .3), 'dark', .006, 2)
    tube([(u + S * (wide / 2 + .002), low + .09, w - .02), (u + S * (wide / 2 + .012), low + .095, w - .07), (u + S * (wide / 2 + .012), low + .115, w - .16)], [.008, .007, .009], metal, 6)
    with at(u + S * (wide / 2 + .002), top + .012, w + .1, turn=90 * S): disc(.026, -.006, .008, 'dark', 14, .003); disc(.011, .006, .012, metal, 10, .002)
    # Cushion: the middle gives way below whoever sits there, the sides stay
    seat_ = [(w + .13, top + .012), (w + .06, top), (w - .1, top + .008), (w - .24, top + .04), (w - .335, top + .062), (w - .375, top + .046), (w - .385, top + .01)]
    for k in (-1, 1): pad(seat_, wide, .075, side, high=style['high'], u0=u, from_=k * .56, to=k * 1.0, points=5, stations=10)
    def middle(): pad(seat_, wide, .06, cloth, style['long'], style['across'], style['high'], from_=-.585, to=.585, press=.008)
    with node('cushion_driver' if isDriver else 'cushion_other', u, 0, 0): middle()
    if style['edge']:
        for k in (-1, 1): tube([(u + k * .585 * wide / 2, v + style['high'] * .06 + .001, q) for q, v in seat_[1:6]], .0028, style['edge'], 5)
    if style.get('seam'):
        for k in (-1, 1): seam([(u + k * .64 * wide / 2, v + style['high'] * .3 + .0022, q) for q, v in seat_[1:5]], style['seam'], .012, .0009)
    # Back: along the spine, with a hollow for the loins, up to below the neck
    deep = .128 * size; line = [(X(hip[0] - .118 * size), top + .055), (X(hip[0] - .105 * size), Y(hip[1] + .06)), (X((hip[0] + chest[0]) / 2 - .118 * size), Y((hip[1] + chest[1]) / 2 + .02)), (X(chest[0] - deep), Y(chest[1] + .02)), (X(neck[0] - deep * .92), Y(neck[1] - .06)), (X(neck[0] - deep * .98), Y(neck[1] + .005))]
    thick = min(.085, back - .02 - line[-1][0]); thick = max(.05, thick)
    for k in (-1, 1): pad(line, wide, thick, side, high=style['side_back'], u0=u, from_=k * .56, to=k * 1.0, points=5, taper=.16, stations=10)
    pad(line, wide, thick, cloth, style['long'], style['across'], style['side_back'], u0=u, from_=-.585, to=.585, taper=.16)
    if style['edge']:
        for k in (-1, 1): tube([(u + k * .585 * wide / 2 * (1 - .16 * i / 5), v, q - style['side_back'] * .06 - .001) for i, (q, v) in enumerate(line)], .0028, style['edge'], 5)
    if style.get('seam'):
        for k in (-1, 1): seam([(u + k * .64 * wide / 2 * (1 - .16 * i / 5), v, q - style['side_back'] * .3 - .0022) for i, (q, v) in enumerate(line)], style['seam'], .012, .0009)
    # Its shell behind, with a pocket
    a, b = line[1], line[-1]; lean = math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])); mid_ = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); long = math.hypot(b[0] - a[0], b[1] - a[1])
    with at(u, mid_[1], mid_[0] + thick + .004, tilt=-lean):
        box((wide - .06, long * .94, .014), 'dark', .005, 2)
        if not c.single:
            with at(0, -long * .16, .014): box((wide - .13, long * .42, .012), 'strap' if c.name == 's79' else 'tough', .005, 2); 
            with at(0, long * .05, .02): box((wide - .14, .014, .008), style['edge'] or 'dark', .002)
    # Head rest: behind the helmet, on steel
    hv, hw = Y(head[1] + .085 * size), X(head[0] - .158 * size) + .0; deep_ = min(.07, max(.035, back - .02 - hw))
    for k in (-.055, .055): tube([(u + k, line[-1][1] - .06, line[-1][0] + thick * .55), (u + k, hv - .02, hw + deep_ * .6)], .006, metal if metal != 'chrome' else 'steel', 8)
    where.append('head_rest') if isDriver else None
    pad([(hw + .006, hv - .075), (hw, hv - .03), (hw, hv + .03), (hw + .008, hv + .07)], .24, deep_, side, high=.006, u0=u, stations=10, points=12, round_end=.03)
    with at(u, hv, hw - .001): box((.12, .002, .002), style['edge'] or 'dark', 0)
    if isDriver: where.pop()
    # The belt: the guide on the pillar, its reel, the buckle. The free one hangs along the pillar
    sign = 1 if isDriver else -1; q = lambda p: ((c.u(-p[2])) if isDriver else 2 * c.u(0) - c.u(-p[2]), Y(p[1]), X(p[0])); g, o, l = q(body['guide']), q(body['outer']), q(body['buckle'])
    with at(g[0] - sign * .012, g[1], g[2], turn=90 * sign): box((.05, .07, .012), 'dark', .005, 2); prism(round_(.052, .018, .006), .004, .014, 'steel', .003)
    with at(g[0] - sign * .02, low + .1, g[2] + .02): box((.05, .1, .07), 'dark', .008, 2)
    beam((l[0], low + .06, l[2] + .03), (l[0], l[1] - .03, l[2]), .018, .006, 'dark', .002)
    with at(l[0], l[1] - .005, l[2], tilt=-20): box((.028, .062, .02), 'black', .005, 2); 
    with at(l[0], l[1] + .024, l[2] + .0, tilt=-20): box((.017, .008, .012), 'press', .002)
    with at(o[0], o[1] - .02, o[2]): box((.012, .05, .04), 'steel', .003)
    if not isDriver:
        beam((g[0] + sign * .0, g[1], g[2]), (g[0] - sign * .006, low + .15, g[2] + .015), .044, .003, 'strap', .0005, 1)
        with at(g[0] + sign * .004, g[1] - .22, g[2] + .004, turn=90 * sign): box((.05, .036, .006), 'steel', .002); box((.05, .016, .012), 'black', .003)

def bench(c, mid, style, low, back):
    """ The second row: cushion, back, three belts, rests for two heads """
    top = low + .235; w = back - .16; wide = (c.door - .035) * 2; seat_ = [(w + .06, top + .01), (w - .1, top), (w - .24, top + .02), (w - .32, top + .032), (w - .35, top + .01), (w - .355, top - .03)]; line = [(w - .0, top + .02), (w + .012, top + .15), (w + .045, top + .33), (w + .07, top + .47)]
    with at(mid, (low + top - .06) / 2, w - .12): box((wide - .06, top - .06 - low, .36), 'dark', .01)
    for k in (-1, 1):
        half = wide / 4; pad(seat_, wide / 2 - .008, .08, style['cloth'], style['long'], style['across'], style['high'] * .5, u0=mid + k * half, stations=12, points=16); pad(line, wide / 2 - .008, .075, style['cloth'], style['long'], style['across'], style['side_back'] * .4, u0=mid + k * half, stations=12, points=16)
        for q in (-.05, .05): tube([(mid + k * half + q, line[-1][1] - .03, line[-1][0] + .03), (mid + k * half + q, line[-1][1] + .06, line[-1][0] + .036)], .006, 'steel', 6)
        pad([(w + .062, top + .5), (w + .06, top + .54), (w + .064, top + .6)], .22, .05, style['side'], high=.004, u0=mid + k * half, stations=8, points=10, round_end=.025)
        with at(mid + k * .07, top + .012, w - .0, tilt=-30): box((.026, .05, .018), 'black', .004); 
        with at(mid + k * .07, top + .036, w - .012, tilt=-30): box((.016, .007, .01), 'press', .002)
        beam((mid + k * (half * 1.75), top + .44, w + .06), (mid + k * (half * 1.72), top + .02, w - .02), .042, .003, 'strap', .0005, 1)
        if style['edge']: tube([(mid + k * .008, v + .003, q) for q, v in seat_[1:4]], .0025, style['edge'], 5)

def floor_(c, low, belt, back, style):
    """ Mats with grooves and an edge, the board below the pedals, a rest for the left foot, scuff plates, what each car has behind its seats """
    mid = c.u(0); front = c.w(c.glass[0][0]) + .1
    for s, u in ((1, 0), (-1, 2 * mid)):
        long = .56; w = front + .1 + long / 2
        with at(u, low + .004, w): prism(round_(.4, long, .03), -.004, .004, 'rubber', .002, 1, 'v'); 
        for i in range(9):
            with at(u - .16 + i * .04, low + .009, w): box((.012, .004, long - .07), 'tough', .001)
        # Toe board, worn where the heels are
        with at(u, low + .1, front - .012, tilt=-38): box((.42, .2, .012), 'tough', .005, 2); [box_line(i) for i in range(4)]
        with at(c.u(s * (c.door - .03)), low + .012, .3): box((.05, .012, .62), 'steel' if c.name in ('s79', 's70') else style['metal'], .003)
    with at(-.148, low + .085, front + .03, tilt=-34): box((.075, .15, .014), 'dark', .005, 2); [box_line(i, .06, .032, .009) for i in range(4)]        # For the left foot
    if c.name == 's70':      # Tools in their holder behind the seats
        with at(mid, low + .32, back - .028): box((.7, .05, .02), 'gray', .004)
        for x, high, mat in ((-.24, .3, 'steel'), (-.14, .26, 'orange'), (.16, .32, 'steel')):
            tube([(mid + x, low + .1, back - .035), (mid + x, low + .1 + high, back - .035)], .009, mat, 8)
            with at(mid + x, low + .1 + high, back - .035): box((.05, .03, .014), 'dark', .003)
    if c.name == 's79':      # A box with pockets on the tunnel for the second row
        with at(mid, low + .22, back - .62): box((.2, .16, .16), 'tough', .012, 2); 
        for x in (-.05, .05):
            with at(mid + x, low + .23, back - .538): box((.08, .1, .012), 'strap', .003)
def box_line(i, wide=.36, step=.042, up=.009):
    with at(0, (i - 1.5) * step, up): box((wide, .012, .005), 'black', .0015)

def door_more(c, s, belt, low, m, long, inner, isFront, style):
    """ What a door has besides its panel: a seal below the glass, a speaker, a pocket with a lip, a plate where boots hit it, the latch """
    u = lambda y: c.u(s * y); turn = 90 * s
    with at(u(inner + .004), belt + .02, m): box((.012, .012, long - .02), 'black', .003)
    with at(u(inner - .012), belt - .31, m - long * .3, turn=turn):
        disc(.062, -.004, .006, 'dark', 18, .003)
        for r_ in (.018, .032, .046): ring(circle(r_ + .003, 14), circle(r_, 14), .005, .0078, 'black', 0)
    with at(u(inner - .05), low + .165, m + .02): box((.012, .014, long * .7), style['edge'] or 'dark', .003)
    with at(u(inner - .012), low + .02, m): box((.006, .06, long * .86), 'steel' if c.name in ('s79', 's70') else 'tough', .002)
    if isFront:
        with at(u(inner - .002), belt - .2, m + long * .47): box((.03, .07, .02), 'steel', .004)

def shell(c, pillar='dash', liner='liner', door='dash', panel='pad', seat='fabric', edge='orange', floor='rubber', sill='trim', handle='orange', seams=False, grab=False):
    (x0, y0, z0), (x1, y1, z1) = c.glass; W, V, U = c.w, c.v, c.u; back = W(c.rear); belt = V(z0) - .01; roof, low = V(c.roof), V(c.floor); mid = U(0); style = SEATS[c.name]; body = BODY[c.name]
    # Floor, wall in front of the feet, tunnel
    with at(mid, low - .02, (W(x0) + back) / 2): box((c.wide * 2, .04, back - W(x0)), floor, 0)
    for i in range(7):
        for s in (-1, 1):
            with at(mid + s * .33, low + .003, .06 + i * .045): box((.36, .006, .014), 'black', .002)
    with at(mid, (low + V(c.cowl)) / 2 - .06, W(x0) + .06): box((c.wide * 2, V(c.cowl) - low - .1, .03), 'black', 0)
    with at(mid, low + .06, .35): box((.24, .14, .9), floor, .03, 2)
    # Roof with its edges, visors, a lamp
    with at(mid, roof + .012, (W(x1) + back) / 2): box((y1 * 2 + .06, .03, back - W(x1) + .02), liner, .008)
    beam((U(y1), roof - .008, W(x1) + .005), (U(-y1), roof - .008, W(x1) + .005), .035, .045, liner, .01)
    for s in (-1, 1):
        with at(mid - s * .32, roof - .012, W(x1) + .085, tilt=-84): box((.36, .12, .014), liner, .006, 2); 
        with at(mid - s * .32, roof - .012, W(x1) + .03): tube([(-.16, 0, 0), (.16, 0, 0)], .005, 'steel', 6)
    with at(mid, roof - .008, .62): box((.12, .014, .07), 'dark', .005)
    with at(mid, roof - .016, .62): box((.085, .008, .042), 'cream', .003)
    for s in (1, -1):
        side = lambda y, z, x: (U(s * y), V(z), W(x))
        # Pillars: along the windscreen, behind the front door, at the back
        beam(side(y0 + .012, z0 - .06, x0 + .012), side(y1 + .012, z1 + .02, x1 - .004), .058, .07, pillar, .012)
        beam(side(y0 - .018, z0 + .0, x0 - .008), side(y1 - .018, z1, x1 - .012), .008, .02, 'black', .002)
        if grab:
            a, b = Vector(side(y0 - .034, z0 + .13, x0 - .1)), Vector(side(y1 - .026, z1 - .075, x1 - .0)); inward = Vector((s * .028, -.004, .03))
            tube([a, a + inward + (b - a) * .1, a + inward + (b - a) * .5, a + inward + (b - a) * .9, b], [.013, .0125, .0125, .0125, .013], 'dark', 12)
            for q in (a, b): beam(q - (b - a).normalized() * .024, q + (b - a).normalized() * .024, .034, .022, 'dark', .006)
        post = c.eye[0] - (.2 if not c.single else .24)
        with at(U(s * (c.door + .012)), (belt + roof) / 2, W(post)): box((.05, roof - belt + .06, .09), pillar, .012, 2)
        with at(U(s * (y1 + .01)), roof - .02, (W(x1) + back) / 2): box((.045, .05, back - W(x1)), pillar, .012, 2)
        if not c.single:
            with at(U(s * (c.door + .012)), (belt + roof) / 2, back - .04): box((.06, roof - belt + .06, .1), pillar, .012, 2)
        # Doors: a sill, a panel, a rest for the arm with the switches of the windows, a handle, a pocket
        for (f, r, isFront) in ((x0 + .02, post - .01, True),) + (() if c.single else ((post - .02, c.rear, False),)):
            long, m = abs(f - r), (W(f) + W(r)) / 2; inner = c.door - .005; toward = s        # "toward" the middle of the car is + u for the left door
            with on_door(c, s > 0 and isFront):
                with at(U(s * (c.door + .02)), (belt + low) / 2 - .02, m): box((.05, belt - low, long), door, .01)
                door_more(c, s, belt, low, m, long, inner, isFront, style)
                with at(U(s * (c.door + .012)), belt + .002, m): box((.075, .036, long), sill, .012, 2)
                with at(U(s * (inner - .008)), belt - .16, m - .02): box((.02, .2, long * .8), panel, .009, 2)
                with at(U(s * (inner - .038)), belt - .235, m + .03): box((.075, .045, long * .62), sill, .012, 2)
                if edge:
                    with at(U(s * (inner - .077)), belt - .228, m + .03): box((.003, .006, long * .58), edge, 0)
                with at(U(s * (inner - .012)), low + .11, m): box((.04, .12, long * .75), 'dark', .01)
                for k in range(4 if isFront else 1):
                    with at(U(s * (inner - .04)) , belt - .211, m - .1 + k * .03): box((.03, .006, .02), 'black', .002)
                if handle and isFront:       # To hold on to, upright in front
                    h = W(x0 - .11) + .075; y = inner - .03; tube([(U(s * (inner + .01)), belt - .03, h - .0), (U(s * y), belt - .045, h), (U(s * y), belt - .17, h + .008), (U(s * (inner + .01)), belt - .185, h + .008)], .0115, handle, 8)
                    for z in (belt - .035, belt - .18):
                        with at(U(s * (inner - .004)), z, h + .003, turn=90 * s): box((.034, .034, .016), 'dark', .005)
                with at(U(s * (inner - .014)), belt - .1, m + .05, turn=90 * s): ring(round_(.085, .036, .012), round_(.07, .022, .009), 0, .008, 'steel', .002, 'gap'); 
                with at(U(s * (inner - .022)), belt - .1, m + .062, turn=90 * s): box((.04, .012, .005), 'steel', .002)
                if seams:
                    with at(U(s * (inner - .02)), belt - .058, m - .02): box((.002, .0025, long * .76), 'stitch', 0)
        # Mirror outside: a plain case, its glass shows no picture that is not there
        with node('mirror_left' if s > 0 else 'mirror_right', U(s * (y0 + .15)), belt + .085, W(x0 - .16), turn=14 * s):
            box((.13, .15, .05), 'black', .018, 2)
            with at(0, 0, .026): box((.11, .128, .003), 'mirror', .001)
        beam(side(y0 + .02, z0 + .02, x0 - .13), side(y0 + .12, z0 + .06, x0 - .15), .03, .03, 'black', .006)
    for u, isDriver in ((0, True), (2 * mid, False)): front_seat(c, u, style, body, isDriver, low, back, belt)
    if not c.single: bench(c, mid, style, low, back)
    floor_(c, low, belt, back, style)
    with at(mid, (low + belt) / 2 + .02, back): box((c.wide * 2, belt - low + .06, .03), panel, .004)
    with at(mid, roof - .03, back): box((c.wide * 2, .07, .03), liner, .004)
    # The mirror in the middle
    with node('mirror_center', mid - .01, roof - .062, W(x1) + .045, tilt=-6, turn=-20):
        prism(round_(.2, .056, .02), -.012, .008, 'black', .005); prism(round_(.186, .044, .016), .008, .0095, 'mirror')
    with at(mid - .01, roof - .02, W(x1) + .03): box((.02, .05, .012), 'black', .004)

def pedals(c, mat='steel'):
    low = c.v(c.floor); w = .02
    for name, u, h in (('brake_pedal', -.035, .07), ('accelerator_pedal', .095, .12)):
        with node(name, u, low + .3, w - .05):          # Hangs from its top and swings around u
            tube([(0, 0, 0), (0, -.12, .02), (0, -.165, .05)], .008, 'dark', 6)
            with at(0, -.17, .058, tilt=24):
                box((.075 if name[0] == 'b' else .05, h, .012), 'black', .004)
                for i in range(4):
                    with at(0, (i - 1.5) * h / 4.6, .0075): box((.066 if name[0] == 'b' else .042, h * .07, .004), mat, .001)

def wipers(c):
    """ Two arms on the glass, side by side. In their node they lie along + u and turn around the way out of the glass """
    (x0, y0, z0), (x1, y1, z1) = c.glass; lean = math.degrees(math.atan2(x0 - x1, z1 - z0)); long = min(.42, y0 * .66); high = math.hypot(x0 - x1, z1 - z0); foot = .012; out = {}
    for name, y in (('wiper_left', y0 * .62), ('wiper_right', -y0 * .1)):
        k = foot / high; x, z = x0 + (x1 - x0) * k, z0 + (z1 - z0) * k
        with node(name, c.u(y), c.v(z), c.w(x) - .012, tilt=lean, extras={'long': round(long, 4)}):
            disc(.014, -.008, .01, 'black', 12, .003); prism([(0, -.008), (long * .55, -.004), (long * .55, .004), (0, .008)], -.004, .003, 'black', .001)
            with at(long * .66, 0, .002): box((long * .7, .009, .007), 'rubber', .002)
        out[name] = [round((c.u(y)), 4), round(foot, 4)]
    return dict(long=long, high=high, lean=lean, pivots=out)

def column(v, w, tilt, mat='dark'):
    with node('steering_column', 0, v, w, tilt=tilt):
        disc(.034, -.16, -.02, mat, 14, .006); disc(.026, -.03, .004, 'black', 12, .002)

def stalks(v, w, mat='black', mark='cream'):
    for s in (-1, 1):
        tube([(s * .03, v, w), (s * .08, v + .002, w), (s * .108, v + .003, w)], [.007, .008, .010], mat, 8)
        with at(s * .1, v + .003, w): control('lights' if s < 0 else 'wipers', .05, .03)
        with at(s * .109, v + .003, w, turn=90): disc(.0105, -.006, .006, 'dark', 10, .002)

def rim(R, r, mat, w=0, n=72, flat=0, marks=None, squash=1, seam='thread'):
    """ "marks": from which to which share of the way around, against the clock from the top """
    line = lambda R, w: [(R * math.cos(t), max(R * math.sin(t), -R * (1 - flat) if flat else -9), w) for t in (2 * math.pi * i / n + math.pi / 2 for i in range(n))]
    tube(line(R, w), r, mat, 14, True, squash, marks)
    for k in (-1, 1):       # Where the pieces of leather meet: a groove and a ring of its own height
        for t in (.125, .875):
            i = int(t * n); pts = line(R, w); a, b = Vector(pts[i]), Vector(pts[i + 1]); d = (b - a).normalized() * .0009; tube([a - d, a + d], r * 1.012, 'gap', 14, False, squash)
        break
    if seam:
        q = line(R - r * .8, w + r * squash * .62)
        for i in range(0, n):
            a, b = Vector(q[i]), Vector(q[(i + 1) % n])
            for f in (.05, .55): tube([a.lerp(b, f), a.lerp(b, f + .33)], .0007, seam, 4)

def groove(path, r=.0011, mat='gap'):
    """ Where two panels meet: a dark line, half in the surface """
    tube(path, r, mat, 6)

def seam(path, mat='stitch', step=.009, r=.0007):
    """ Thread along a line of points """
    pts = [Vector(p) for p in path]
    for a, b in zip(pts, pts[1:]):
        n = max(1, round((b - a).length / step))
        for i in range(n): tube([a.lerp(b, (i + .15) / n), a.lerp(b, (i + .8) / n)], r, mat, 4)

def lever(u, v, w, high, ball, boot='dark', tilt=8, w1=0, stem='black'):
    """ The place it stands in is moved by the game: forward and back, and to the sides """
    for i in range(4):
        k = 1 - i * .2
        with at(u, v + .004 + i * .011, w): box((.082 * k, .013, .082 * k), boot, .005)
    with node('gear_selector', u, v + .02, w, tilt=-tilt, extras={'swing': 11}):
        tube([(0, .02, 0), (0, high, 0)], .0085, stem, 8); ball(high)

def finish(name, atlas, c, look, data):
    (x0, y0, z0), (x1, y1, z1) = c.glass
    hub = next(m for k, m, _ in NODES if k == 'steering_wheel'); balls = {k: m for k, m, _ in NODES}
    top = parts['gear_selector'][-1][0].reshape(-1, 3).mean(0) if len(parts['gear_selector'][-1][0]) else (0, .1, 0); grip = (0, .042, -.165)
    for act, key, q, w_, h in (('horn', 'steering_wheel', (0, 0, .018), .11, .075), ('gear', 'gear_selector', top, .062, .07), ('brake', 'handbrake', grip, .05, .1), ('view', 'mirror_center', (0, 0, .01), .18, .05)):
        CONTROLS.append(dict(act=act, at=[round(float(x), 4) for x in balls[key] @ Vector([float(x) for x in q])], size=[w_, h]))
    NODES.append(('driver_eye', Matrix.Translation((0, 0, FACE)), {'pitch': look[0], 'wide': look[1], 'left': round(c.u(c.door) + .12, 3), 'right': round(c.u(-c.door) - .12, 3)}))
    root = {'slots': [dict(s, uv=atlas.spots[s['uv']] if isinstance(s['uv'], str) else s['uv']) for s in SLOTS], 'glyphs': atlas.spots, 'controls': CONTROLS, 'wipers': data['wipers'],
        # What of the body is left out while one sits inside: behind the windscreen, in front of the back wall, between the outer sides
        'cut': {'rear': round(c.rear - .16, 3), 'wide': round(c.wide + .075, 3), 'low': .7, 'glass': [x0, z0, x1, z1]}, 'glass': [[round(v, 4) for v in p] for p in ((c.u(y0), c.v(z0), c.w(x0)), (c.u(-y0), c.v(z0), c.w(x0)), (c.u(-y1), c.v(z1), c.w(x1)), (c.u(y1), c.v(z1), c.w(x1)))]}
    # For the light of the sun and what is mirrored: where the windows are, seen by the driver
    mid = c.u(0); wheel = next(m for k, m, _ in NODES if k == 'steering_wheel'); q = wheel.to_3x3() @ Vector((0, 0, 1)); post = c.eye[0] - (.2 if not c.single else .24)
    root['shell'] = {'mid': mid, 'wide': c.door, 'roof': c.v(c.roof) - .02, 'belt': c.v(z0) + .01, 'back': c.w(c.rear), 'post': c.w(post), 'foot': [c.w(x0), c.v(c.cowl) - .01, y0], 'head': [c.w(x1), c.v(z1) - .025, y1], 'wheel': [round(x, 4) for x in (*wheel.translation, *q)], 'rim': WHEEL[name], 'dash': [0, -.27, .03]}
    meshes = {k: [np.concatenate([a[i] for a in v]) for i in range(4)] for k, v in parts.items()}; atlas.save(f'{OUT}/{name}.webp')
    # What the driver never sees is still there for the light, but doesn't go into the game
    keep = {k: np.ones(len(v[0]), bool) for k, v in meshes.items()}; keep['static'] = seen(*meshes['static'][:2]); keep |= {k: turned_seen(meshes, k) for k in ('door_left', 'cushion_driver', 'cushion_other') if k in meshes}
    keep |= {k: turning_seen(meshes, k) for k in meshes if k not in ('static', 'door_left', 'cushion_driver', 'cushion_other', 'head_rest')}
    outside(name, c, meshes)
    if '--room' in sys.argv: return
    meshes.pop('head_rest', None); keep.pop('head_rest', None)      # For whoever looks in from outside. From the seat it would be in the way
    print(name, 'seen', keep['static'].sum(), 'of', len(keep['static'])); uv = bake(name, meshes, keep); meshes = {k: [x[keep[k]] for x in v[:3]] + [uv[k]] for k, v in meshes.items()}
    write(name, meshes, c, root)

WHEEL = {'s79': (.185, .0212), 'ridge': (.198, .0145), 's70': (.188, .0185), 'runner': (.187, .0178)}

def turned(meshes, key):
    """ The points of a part where they are in the cabin """
    M = np.array(next((m for k, m, _ in NODES if k == key), Matrix())); p, n = meshes[key][:2]; return p @ M[:3, :3].T + M[:3, 3], n @ M[:3, :3].T
def turned_seen(meshes, key):
    p, n = turned(meshes, key); a, b = meshes['static'][:2]; return seen(np.concatenate([p, a]), np.concatenate([n, b]), only=len(p))[:len(p)]

def turning_seen(meshes, key, slack=.62):
    """ Of a part that moves: all but what looks away from the driver however it is turned. The wheel and the needles go all the way around, the rest tilts by up to 38 degrees """
    p, n = meshes[key][:2]; M = np.array(next((m for k, m, _ in NODES if k == key), Matrix())); isRound = key == 'steering_wheel' or key.endswith('_needle')
    flat = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); flat *= np.sign((flat * n.sum(1)).sum(1))[:, None]; flat /= np.linalg.norm(flat, axis=1, keepdims=True).clip(1e-12); middle = p.mean(1); out = np.zeros(len(p), bool)
    for x, y, z in ((0, 0, 0), (.09, 0, 0), (-.09, 0, 0), (0, .09, 0), (0, -.09, 0), (0, 0, .09), (0, 0, -.09)):
        eye = M[:3, :3].T @ (np.array((x, y, FACE + z)) - M[:3, 3])
        for turn in np.arange(0, 2 * math.pi, math.pi / 18) if isRound else (0,):
            e = np.array(((math.cos(turn), -math.sin(turn), 0), (math.sin(turn), math.cos(turn), 0), (0, 0, 1))) @ eye; way = e - middle; out |= (flat * way).sum(1) / np.linalg.norm(way, axis=1) > (-.12 if isRound else -slack)
    return out

def outside(name, c, meshes):
    """ The same cabin for the eyes outside: without what is too small or hidden from every window, and with its light in the points """
    moves = ('steering_wheel', 'gear_selector', 'accelerator_pedal', 'brake_pedal', 'cushion_driver', 'door_left'); (x0, y0, z0), (x1, y1, z1) = c.glass; W, V, U = c.w, c.v, c.u; belt, roof = V(z0) + .1, V(c.roof) - .08
    P, N, M, B = [], [], [], []
    for key, (p, n, m, g) in meshes.items():
        a, b = turned(meshes, key); order = np.argsort(g, kind='stable'); size = {}
        for k in np.unique(g): i = g == k; q = a[i].reshape(-1, 3); size[k] = np.linalg.norm(np.ptp(q, axis=0))
        big = np.array([size[k] > .028 for k in g]) & ~np.isin(m, [ORDER.index(x) for x in ('stitch', 'thread', 'gap')])
        P.append(a[big]); N.append(b[big]); M.append(m[big]); B.append(np.full(big.sum(), moves.index(key) + 1 if key in moves else 0))
    P, N, M, B = map(np.concatenate, (P, N, M, B)); mid = U(0); post = W(c.eye[0] - .1); eyes = []
    for s in (-1, 1):       # Through the side windows and the open door, through the windscreen, from behind
        for w in np.linspace(W(x0) + .15, W(c.rear) - .1, 5):
            for v in (belt, roof): eyes.append(Vector((mid + s * (c.wide + .02), v, w)))
        eyes += [Vector((mid + s * (c.wide + .25), v, W(.25))) for v in (V(c.floor) + .3, belt)] + [Vector((mid + s * y0 * .6, V(z0) + .08, W(x0))), Vector((mid + s * y1 * .6, V(z1) - .06, W(x1)))]
    on = seen(P, N, eyes, coarse=True); rest = np.flatnonzero(B != moves.index('door_left') + 1)       # Its own door is open while a tyre is mended
    on[rest] |= seen(P[rest], N[rest], [Vector((mid - (c.wide + far) * (1 if U(0) > 0 else -1), V(c.floor) + high, W(x))) for far in (.12, .8) for high in (.55, .95) for x in (.0, .3, .6)], coarse=True); P, N, M, B = P[on], N[on], M[on], B[on]
    # Light: how much of the sky is seen through the windows from each point
    q = P.reshape(-1, 3); n = N.reshape(-1, 3); key = np.round(np.concatenate([q, n * .5], 1), 2 if False else 3); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); tree = BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()); r = np.random.default_rng(3); d = r.normal(size=(28, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); light = np.empty(len(first))
    for i, k in enumerate(first):
        a, b = q[k], n[k]; total = open_ = 0
        for ray in d:
            f = ray @ b; ray = ray if f > 0 else -ray; f = abs(f); total += f
            if tree.ray_cast(Vector(a + b * .004), Vector(ray), 3)[0] is None: open_ += f * (1 if ray[1] > -.1 else .5)
        light[i] = open_ / total
    light = np.clip(light, 0, 1)[back.reshape(-1)]; colour = np.array([[int(v[0][i:i + 2], 16) for i in (1, 3, 5)] for v in MATS.values()], np.uint8)[np.repeat(M, 3)]; look = np.array([[v[2], v[3], 0, v[4]] for v in MATS.values()])[np.repeat(M, 3)]; bone = np.repeat(B, 3)
    doc = {'asset': {'version': '2.0', 'generator': 'folio/scripts/interiors.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': [{}], 'materials': [{'name': 'room'}]}; data = b''
    def put(a, code, form, normal=False):
        nonlocal data
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(data), 'byteLength': a.nbytes}); one = {'bufferView': len(doc['bufferViews']) - 1, 'componentType': code, 'count': len(a), 'type': form}
        if normal: one['normalized'] = True
        if form == 'VEC3': one['min'], one['max'] = a.min(0).tolist(), a.max(0).tolist()
        doc['accessors'].append(one); data += a.tobytes(); data += b'\0' * (-len(data) % 4); return len(doc['accessors']) - 1
    doc['nodes'].append({'name': 'room_root', 'translation': [round(c.eye[0] + FACE, 5), c.eye[2], -c.eye[1]], 'rotation': [0, -math.sqrt(.5), 0, math.sqrt(.5)], 'children': []})
    for i, key in enumerate(('static',) + moves):
        on = bone == i
        if not on.any(): continue
        F = Matrix() if not i else next(m for k, m, _ in NODES if k == key); I = np.array(F.inverted()); p = q[on] @ I[:3, :3].T + I[:3, 3]; m = n[on] @ I[:3, :3].T; rows = np.concatenate([np.round(p, 4), np.round(m, 2), colour[on] / 255., np.round(light[on], 2)[:, None], np.round(look[on], 2)], 1); _, f, b = np.unique(rows, axis=0, return_index=True, return_inverse=True); t, o, _ = F.decompose()
        doc['meshes'].append({'name': key, 'primitives': [{'attributes': {'POSITION': put(p[f].astype(np.float32), 5126, 'VEC3'), 'NORMAL': put(m[f].astype(np.float32), 5126, 'VEC3'), 'COLOR_0': put(np.concatenate([colour[on][f], (light[on][f, None] * 255).round().astype(np.uint8)], 1), 5121, 'VEC4', True), 'COLOR_1': put((look[on][f] * 255).round().astype(np.uint8), 5121, 'VEC4', True)}, 'indices': put(b.reshape(-1).astype(np.uint32), 5125, 'SCALAR'), 'material': 0}]})
        doc['nodes'].append({'name': key, 'mesh': len(doc['meshes']) - 1, 'translation': [round(v, 5) for v in t], 'rotation': [round(v, 6) for v in (o.x, o.y, o.z, o.w)]}); doc['nodes'][0]['children'].append(len(doc['nodes']) - 1)
    doc['buffers'][0]['byteLength'] = len(data); text = json.dumps(doc).encode(); text += b' ' * (-len(text) % 4); path = f'{OUT}/{name}-room.glb'
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(data), b'BIN\0') + data)
    tool = ROOT + '/folio/node_modules/.bin/gltf-transform'; subprocess.run([tool, 'simplify', path, path, '--ratio', '.4', '--error', '.0012'], check=True, stdout=subprocess.DEVNULL)
    subprocess.run([ROOT + '/folio/node_modules/.bin/gltf-transform', 'draco', path, path, '--quantize-position', '13', '--quantize-normal', '8', '--quantize-color', '8'], check=True, stdout=subprocess.DEVNULL); print(name, 'room', len(P), 'triangles', os.path.getsize(path) // 1024, 'KB, light', light.mean().round(3))

def seen(p, n, eyes=None, only=None, coarse=False):
    """ Which triangles of what stands still can be seen from the seat, wherever the head is """
    tree = BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(len(p) * 3).reshape(-1, 3).tolist()); eyes = eyes or [Vector((x, y, FACE + z)) for x, y, z in ((0, 0, 0), (.045, 0, 0), (-.045, 0, 0), (0, .045, 0), (0, -.045, 0), (0, 0, .045), (0, 0, -.045))]
    flat = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); flat *= np.sign((flat * n.sum(1)).sum(1))[:, None]; out = np.zeros(len(p), bool)
    for i, (t, f) in enumerate(zip(p, flat)):
        if only is not None and i >= only: break
        size = np.linalg.norm(t[1] - t[0]) + np.linalg.norm(t[2] - t[0]); k = (2 if size < .1 else 4 if size < .5 else 8) if coarse else 3 if size < .1 else 6 if size < .5 else 14; f = Vector(f)
        spots = [Vector(t[0] * (1 - a - b) + t[1] * a + t[2] * b) for a in (np.arange(k) + .33) / k for b in (np.arange(k) + .33) / k if a + b < 1]
        for e in eyes:
            if f.dot(e - Vector(t[0])) <= 0: continue
            for q in spots:
                d = q - e; long = d.length; hit = tree.ray_cast(e, d / long, long + .01)
                if hit[2] is None or hit[2] == i or hit[3] > long - .002: out[i] = True; break
            if out[i]: break
    return out

LIGHT = 2048
def bake(name, meshes, keep):
    """ The light of the sky through the windows, with one picture for everything: soft in the corners, dark in the gaps. The sun is added by the game """
    scene = bpy.context.scene; frames = {k: np.array(m) for k, m, _ in NODES}; P, N, M, G, K, S = [], [], [], [], [], []
    for key, (p, n, m, g) in meshes.items():
        f = frames.get(key, np.eye(4)); P.append(p @ f[:3, :3].T + f[:3, 3]); N.append(n @ f[:3, :3].T); M.append(m); G.append(g); K.append(keep[key]); S.append(np.full(len(p), key != 'static'))
    P, N, M, G, K, S = (np.concatenate(x) for x in (P, N, M, G, K, S)); mats = []
    for (c, *_ ) in MATS.values():
        m = bpy.data.materials.new('m'); t = m.node_tree; t.nodes.clear(); d = t.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (*[(int(c[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)], 1); o = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(d.outputs[0], o.inputs[0]); mats.append(m)
    # How fine the light is: finest on the dashboard and the wheel, coarse behind the driver
    scale = np.empty(len(P))
    for g in np.unique(G): i = G == g; x, y, z = P[i].reshape(-1, 3).mean(0); scale[i] = 1.5 if S[i][0] or z < .24 and y > -.55 and abs(x - .3) < .75 else .4 if z > .55 or y < -.6 else .8
    def mesh(name, on, factor=None):
        q = np.round(P[on].reshape(-1, 3), 5); key = np.column_stack([q, np.repeat(G[on], 3)]); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); f = back.reshape(-1, 3); v = q[first] * (1 if factor is None else np.repeat(factor[on], 3)[first][:, None])
        m = bpy.data.meshes.new(name); m.from_pydata(v.tolist(), [], f.tolist()); [m.materials.append(x) for x in mats]; m.polygons.foreach_set('material_index', M[on]); o = bpy.data.objects.new(name, m); scene.collection.objects.link(o); return o, first, f
    good = lambda on: on & (np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) > 1e-10)
    rest, _, _ = mesh('rest', good(~K)); o, first, f = mesh('one', good(K), scale); m = o.data; assert len(m.polygons) == good(K).sum(); m.uv_layers.new(name='uv')
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0012, area_weight=.2, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    m.vertices.foreach_set('co', np.round(P[good(K)].reshape(-1, 3), 5)[first].reshape(-1)); m.shade_smooth(); m.normals_split_custom_set(N[good(K)].reshape(-1, 3).tolist()); m.update(); u = np.empty(len(m.loops) * 2); m.uv_layers[0].data.foreach_get('uv', u)
    world = bpy.data.worlds.new('w'); scene.world = world; t = world.node_tree; b = t.nodes['Background']; a = t.nodes.new('ShaderNodeTexCoord'); x = t.nodes.new('ShaderNodeSeparateXYZ'); k = t.nodes.new('ShaderNodeMapRange'); mix = t.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; k.inputs[1].default_value, k.inputs[2].default_value = -.12, .12
    t.links.new(a.outputs['Generated'], x.inputs[0]); t.links.new(x.outputs[1], k.inputs[0]); t.links.new(k.outputs[0], mix.inputs[0]); mix.inputs[6].default_value = (.34, .3, .26, 1); mix.inputs[7].default_value = (1, 1, 1, 1); t.links.new(mix.outputs[2], b.inputs[0]); world.cycles.sampling_method = 'NONE'
    image = bpy.data.images.new('light', LIGHT, LIGHT, float_buffer=True); image.colorspace_settings.name = 'Non-Color'
    for x in mats: q = x.node_tree.nodes.new('ShaderNodeTexImage'); q.image = image; x.node_tree.nodes.active = q
    scene.render.engine = 'CYCLES'; scene.cycles.samples = int(os.environ.get('SAMPLES', 96)); scene.cycles.max_bounces = 4; scene.cycles.diffuse_bounces = 4; scene.cycles.use_adaptive_sampling = False; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=5, use_clear=True)
    light = np.empty(LIGHT * LIGHT * 4, np.float32); image.pixels.foreach_get(light); light = light.reshape(LIGHT, LIGHT, 4)[::-1, :, :3]
    # Grains of the calculation: single points that got no light or too much take the middle of their neighbours, then each is mixed with those like it, not across an edge
    light = clean(light)
    out = Image.fromarray((np.sqrt(np.clip(light, 0, 1)) * 255 + .5).astype(np.uint8)); out.save(f'{OUT}/{name}-light.webp', quality=86, method=6); out.resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/{name}-light-low.webp', quality=84, method=6)
    print(name, 'light', os.path.getsize(f'{OUT}/{name}-light.webp') // 1024, 'KB, mean', light[light.sum(2) > 0].mean().round(3)); full = np.zeros((len(P), 3, 2), np.float32); full[good(K)] = u.reshape(-1, 3, 2); full[..., 1] = 1 - full[..., 1]
    for x in (o, rest): bpy.data.objects.remove(x)
    at_, out = 0, {}
    for key, (p, *_ ) in meshes.items(): out[key] = full[at_:at_ + len(p)]; at_ += len(p)
    return {k: v[keep[k]] for k, v in out.items()}

def clean(light):
    has = light.sum(2, keepdims=True) > 0
    for _ in range(2): light = np.where(has, np.median(np.stack([np.where(np.roll(has, q, (0, 1)), np.roll(light, q, (0, 1)), light) for q in itertools.product((-1, 0, 1), repeat=2)]), 0), light)
    for far in (1, 2, 1):
        total = light * 0; many = light[..., :1] * 0; base = light.mean(2, keepdims=True); base = sum(np.where(np.roll(has, q, (0, 1)), np.roll(base, q, (0, 1)), base) for q in ((0, 0), (0, 1), (1, 0), (0, -1), (-1, 0))) / 5
        for y, x in itertools.product(range(-2, 3), repeat=2):
            q = np.roll(light, (y * far, x * far), (0, 1)); w = np.exp(-(x * x + y * y) / 5 - ((np.roll(base, (y * far, x * far), (0, 1)) - base) / (base * .3 + .02)) ** 2) * np.roll(has, (y * far, x * far), (0, 1)); total += q * w; many += w
        light = np.where(many > 0, total / np.maximum(many, 1e-9), light)
    return light

def grain():
    """ Eight surfaces, each the height of a small square that fits to itself, one below the other. The game makes the slopes from them """
    n = 512; r = np.random.default_rng(7); f = np.fft.fftfreq(n) * n; fx, fy = np.meshgrid(f, f); far = np.hypot(fx, fy)
    def noise(lo, hi, across=1, along=1): q = np.hypot(fx * across, fy * along); w = np.exp(-((q - (lo + hi) / 2) / ((hi - lo) / 2 + 1e-6)) ** 2); a = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * w).real; return a / a.std()
    def fit(a): lo, hi = np.percentile(a, (.5, 99.5)); return np.clip((a - lo) / (hi - lo), 0, 1)
    def cells(k, jitter=.42):
        y, x = np.mgrid[:n, :n] / n * k; best = np.full((2, n, n), 9.); c = r.uniform(-jitter, jitter, (k, k, 2))
        for dy in range(-2, 3):
            for dx in range(-2, 3): i, j = np.floor(y).astype(int) + dy, np.floor(x).astype(int) + dx; q = c[i % k, j % k]; d = np.hypot(y - i - .5 - q[..., 0], x - j - .5 - q[..., 1]); best = np.sort(np.concatenate([best, d[None]]), 0)[:2]
        return best
    y, x = np.mgrid[:n, :n] / n; soft = lambda a, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((a - lo) / (hi - lo), 0, 1))
    warp = (noise(2, 6) * 2).astype(int); a, b = cells(30); skin = soft(b - a, .02, .42) * .8 + (1 - a) * .2; skin = skin[(np.arange(n)[:, None] + warp) % n, (np.arange(n)[None] + warp.T) % n]
    c, d = cells(64); mould = soft(noise(16, 34), -.8, 1.1) * .75 + soft(d - c, 0, .3) * .25
    t = 40 * 2 * math.pi; over = np.sin(x * t / 2) * np.sin(y * t / 2) > 0; weave = np.where(over, np.abs(np.sin(x * t)) ** .6, np.abs(np.sin(y * t)) ** .6) * .85 + fit(noise(60, 150)) * .15
    layers = [fit(skin * 1 + noise(2, 5) * .05), fit(mould), .5 + np.clip(noise(20, 90) * .05, -.4, .4), fit(soft(cells(44, .06)[0], .5, .2) + noise(40, 120) * .05), weave, fit(noise(20, 130, 14, 1)), fit(np.sin((y * 11 + noise(1, 5, 2.5, 1) * .55) * 2 * math.pi) * .8 + noise(30, 130, 11, 1) * .55), fit(noise(20, 70) + noise(70, 160))]
    image = Image.fromarray((np.concatenate(layers) * 255).astype(np.uint8)); image.save(f'{OUT}/grain.webp', quality=82, method=6); image.resize((256, 256 * 8), Image.LANCZOS).save(f'{OUT}/grain-low.webp', quality=82, method=6); print('grain', os.path.getsize(f'{OUT}/grain.webp') // 1024, os.path.getsize(f'{OUT}/grain-low.webp') // 1024, 'KB'); return image

def write(name, meshes, c, extras):
    doc = {'asset': {'version': '2.0', 'generator': 'folio/scripts/interiors.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': [{}], 'materials': [{'name': 'cabin'}]}; data = b''; total = 0
    table = np.array([[*(int(v[0][i:i + 2], 16) for i in (1, 3, 5)), SURFACES.index(v[1]) * 32] for v in MATS.values()]).astype(np.uint8); kind = np.array([[v[2], v[3], 0, v[4]] for v in MATS.values()])
    def put(a, type_, form, normal=False):
        nonlocal data
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(data), 'byteLength': a.nbytes}); one = {'bufferView': len(doc['bufferViews']) - 1, 'componentType': type_, 'count': len(a), 'type': form}
        if normal: one['normalized'] = True
        if form == 'VEC3': one['min'], one['max'] = a.min(0).tolist(), a.max(0).tolist()
        doc['accessors'].append(one); data += a.tobytes(); data += b'\0' * (-len(data) % 4); return len(doc['accessors']) - 1
    # The frame of the driver in the car: u is + z of the game, v is + y, w is - x
    doc['nodes'].append({'name': 'interior_root', 'translation': [round(c.eye[0] + FACE, 5), c.eye[2], -c.eye[1]], 'rotation': [0, -math.sqrt(.5), 0, math.sqrt(.5)], 'extras': extras, 'children': []})
    for key, matrix, more in [('static', Matrix(), {})] + NODES:
        t, q, _ = matrix.decompose(); one = {'name': key, 'translation': [round(v, 5) for v in t], 'rotation': [round(v, 6) for v in (q.x, q.y, q.z, q.w)], 'extras': more}
        if key in meshes:
            p, n, m, uv = meshes[key]; q_, v_ = p.reshape(-1, 3).astype(np.float32), n.reshape(-1, 3).astype(np.float32); m3 = np.repeat(m, 3); look = kind[m3].copy(); total += len(p)
            # The grain lies on each triangle from the side it faces most: 0 across u, .5 across v, 1 across w
            flat = np.abs(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])); look[:, 2] = np.repeat(flat.argmax(1) / 2, 3); u_ = uv.reshape(-1, 2).astype(np.float32); rows = np.concatenate([np.round(q_, 5), np.round(v_, 2), table[m3] / 255., np.round(look, 2), np.round(u_, 4)], 1); _, first, back = np.unique(rows, axis=0, return_index=True, return_inverse=True)
            doc['meshes'].append({'name': key, 'primitives': [{'attributes': {'POSITION': put(q_[first], 5126, 'VEC3'), 'NORMAL': put(v_[first], 5126, 'VEC3'), 'COLOR_0': put(table[m3][first], 5121, 'VEC4', True), 'COLOR_1': put((look[first] * 255).round().astype(np.uint8), 5121, 'VEC4', True), 'TEXCOORD_0': put(u_[first], 5126, 'VEC2')}, 'indices': put(back.reshape(-1).astype(np.uint32), 5125, 'SCALAR'), 'material': 0}]}); one['mesh'] = len(doc['meshes']) - 1
        doc['nodes'].append(one); doc['nodes'][0]['children'].append(len(doc['nodes']) - 1)
    doc['buffers'][0]['byteLength'] = len(data); text = json.dumps(doc).encode(); text += b' ' * (-len(text) % 4); path = f'{OUT}/{name}.glb'
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(data), b'BIN\0') + data)
    subprocess.run([ROOT + '/folio/node_modules/.bin/gltf-transform', 'draco', path, path, '--quantize-position', '14', '--quantize-normal', '9', '--quantize-color', '8', '--quantize-texcoord', '14', '--quantize-generic', '8'], check=True, stdout=subprocess.DEVNULL); print(name, total, 'triangles', os.path.getsize(path) // 1024, 'KB', len(doc['nodes']) - 1, 'nodes')

def preview(name, folder, views=None):
    """ A quick look in Blender, without the game """
    scene = bpy.context.scene; mats = []
    for (c, surface, gloss, metal, light) in MATS.values():
        m = bpy.data.materials.new('m'); b = m.node_tree.nodes['Principled BSDF']; rgb = [(int(c[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = 1 - gloss * .8; b.inputs['Metallic'].default_value = metal; b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = light; mats.append(m)
    frames = {k: m for k, m, _ in NODES}
    for key, v in parts.items():
        p, n, m = (np.concatenate([a[i] for a in v]) for i in range(3)); mesh = bpy.data.meshes.new(key); mesh.from_pydata(p.reshape(-1, 3).tolist(), [], np.arange(len(p) * 3).reshape(-1, 3).tolist()); [mesh.materials.append(x) for x in mats]; mesh.polygons.foreach_set('material_index', m); mesh.shade_smooth(); mesh.normals_split_custom_set(n.reshape(-1, 3).tolist()); o = bpy.data.objects.new(key, mesh); o.matrix_world = frames.get(key, Matrix()); scene.collection.objects.link(o)
    picture = bpy.data.images.load(f'{OUT}/{name}.webp'); m = bpy.data.materials.new('face'); t = m.node_tree; b = t.nodes['Principled BSDF']; i = t.nodes.new('ShaderNodeTexImage'); i.image = picture; t.links.new(i.outputs[0], b.inputs['Base Color']); t.links.new(i.outputs[1], b.inputs['Alpha']); t.links.new(i.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = .3
    for s in SLOTS:
        uv = ATLAS.spots[s['uv']] if isinstance(s['uv'], str) else s['uv']; a, h = s['w'] / 2, s['h'] / 2; mesh = bpy.data.meshes.new('s'); mesh.from_pydata([(-a, -h, 0), (a, -h, 0), (a, h, 0), (-a, h, 0)], [], [(0, 1, 2, 3)]); layer = mesh.uv_layers.new(); [setattr(layer.data[k], 'uv', q) for k, q in enumerate(((uv[0], 1 - uv[3]), (uv[2], 1 - uv[3]), (uv[2], 1 - uv[1]), (uv[0], 1 - uv[1])))]; mesh.materials.append(m); o = bpy.data.objects.new('s', mesh); o.matrix_world = Matrix([s['m'][k::4] for k in range(4)]); scene.collection.objects.link(o)
    world = bpy.data.worlds.new('w'); scene.world = world; world.node_tree.nodes['Background'].inputs[0].default_value = (.6, .72, .9, 1); light = bpy.data.lights.new('l', 'SUN'); light.energy = 3; o = bpy.data.objects.new('l', light); o.rotation_euler = (math.radians(-30), math.radians(25), 0); scene.collection.objects.link(o)
    camera = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', camera); scene.collection.objects.link(o); scene.camera = o; camera.clip_start = .02; scene.render.engine = 'CYCLES'; scene.cycles.samples = 20; scene.cycles.use_denoising = True; scene.render.resolution_x, scene.render.resolution_y = 1000, 562; eye = next(e for k, _, e in NODES if k == 'driver_eye'); camera.angle = math.radians(eye['wide'])
    for key, turn, pitch, back in views or (('drive', 0, eye['pitch'], 0), ('right', -62, -22, 0), ('left', 55, -20, 0), ('rear', -165, -12, 0)):
        o.matrix_world = Matrix.Translation((0, 0, FACE + back)) @ Matrix.Rotation(math.radians(turn), 4, 'Y') @ Matrix.Rotation(math.radians(pitch), 4, 'X'); scene.render.filepath = f'{folder}/{name}-{key}.png'; bpy.ops.render.render(write_still=True)

# ---- The four dashboards
def deck(c, top, mat, face=(-.21, -.47), bevel=.012, lip=0):
    """ Under the windscreen, from door to door. "top" is what one sees of it from the side: (w, v) """
    a, b = c.u(c.door), c.u(-c.door); foot = (c.w(c.glass[0][0]) - .01, c.v(c.cowl) - .03); prism([foot, *top, (foot[0], -.52)], a, b, mat, bevel, 2, 'u'); defrost(c, *foot, *top[0])

def defrost(c, w0, v0, w1, v1):
    """ The slots for warm air along the foot of the windscreen, and the grips of the speakers at both ends """
    d = Vector((0, v1 - v0, w1 - w0)); long = d.length; d.normalize(); tilt = -math.degrees(math.atan2(d.z, d.y)); mid = c.u(0)
    for side in (-1, 1):
        with at(mid + side * .3, v0 + d.y * long * .34, w0 + d.z * long * .34, tilt=tilt):
            box((.42, .034, .004), 'dark', .0015)
            for i in range(26): prism([((i - 12.5) * .0156 - .005, -.012), ((i - 12.5) * .0156 + .005, -.012), ((i - 12.5) * .0156 + .005, .012), ((i - 12.5) * .0156 - .005, .012)], .002, .0024, 'gap')
        x = mid + side * (c.door - .12)
        groove([(x, v0 + d.y * long * k, w0 + d.z * long * k + .0) for k in (.02, .98)])

def s79(c, atlas):
    a, b = c.u(c.door), c.u(-c.door)
    deck(c, [(-.02, -.248), (0, -.258), (0, -.462), (-.05, -.5)], 'dash')
    # Behind the wheel: a heavy frame with cut corners, and a hood
    with at(0, -.268, .03, tilt=12):
        ring([(x, y) for x, y in cut(.43, .165, .03)], [(x, y) for x, y in cut(.366, .124, .016)], -.02, .042, 'dash', .008, 'black')
        for x in (-1, 1):
            for y in (-1, 1): screw(x * .19, y * .062, .042)
        prism([(-.185, .058), (.185, .058), (.2, .072), (-.2, .072)], .0, .05, 'dash', .006)
        with at(0, -.002, -.012):
            for x in (-.098, .098): gauge(atlas, 'speed' if x < 0 else 'rpm', x, 0, .0585, 448)
            gauge(atlas, 'temperature', 0, .031, .0275, 200); gauge(atlas, 'fuel', 0, -.027, .0275, 200)
            ring(round_(.063, .122, .006), round_(.0595, .1185, .005), 0, .003, 'dark', .001)
            lamps(-.098, -.0535, .0105, .0125, .004); lcd(.098, -.0535, .0135, .004)
    # On the left: a vent, and under it a lid
    vent(-.262, -.3, .078, .105, 'dash')
    with at(-.262, -.4): box((.08, .04, .01), 'dark', .004)
    # In the middle: two vents, four switches for what gets a car out again
    with at(.405, -.345, .004): box((.4, .235, .02), 'dash', .009, 2)
    with at(0, 0, .016):
        vent(.312, -.258, .168, .05); vent(.498, -.258, .168, .05)
    with at(.405, -.332, .018, tilt=6):
        prism(cut(.366, .084, .012), -.004, .006, 'dark', .003)
        for x in (-1, 1):
            for y in (-1, 1): screw(x * .168, y * .03, .006)
        for i, name in enumerate(('winch', 'lock', 'lamp', 'hook')):
            with at((i - 1.5) * .076, 0, .006):
                box((.044, .068, .008), 'orange', .003)
                with at(0, .025, .009): box((.044, .018, .016), 'orange', .004)
                with at(0, -.009, .005, tilt=-5):
                    with switch(name, .046, .06, .0056, .003, .029): box((.034, .042, .01), 'black', .003)
    # The key, the parking brake, the radio. Between them there is room for the lever
    for x, w_ in ((.29, .1), (.555, .1)):
        with at(x, -.415, .016): prism(cut(w_, .054, .008), -.004, .004, 'dark', .002)
    round_button('power', .27, -.415, .0185, 'black', 'orange', .02); buttons({'park': .315, 'radio': .532, 'next': .58}, -.415, (.038, .036), 'black', None, .022)
    # On the deck: how the car leans, to the side and forward
    for name, u, sign in (('inclinometer_roll', .345, 'car'), ('inclinometer_pitch', .47, 'side')):
        with at(u, -.158, .012, tilt=10, turn=-14):
            prism([(-.057, -.066), (.057, -.066), (.057, .008), (.04, .046), (.018, .058), (-.018, .058), (-.04, .046), (-.057, .008)], -.055, .012, 'dash', .009, 2); disc(.047, .008, .0145, 'black', 28, .002)
            slot('face', 0, 0, .088, .088, lean(atlas, sign), .0152); [screw(x * .046, -.052, .012, .004) for x in (-1, 1)]
            with node(name, 0, 0, .0165, extras={'most': 45}):
                figure(sign)
    # A lid on the right
    with at(.785, -.35, .002): box((.31, .19, .012), 'dash', .006, 2); 
    with at(.785, -.325, .009): ring(round_(.08, .03, .006), round_(.066, .017, .004), 0, .005, 'dark', .002, 'gap')
    for x in (-1, 1): screw(.785 + x * .138, -.28, .008); screw(.785 + x * .138, -.42, .008)
    console(c, 'dash', 'orange')
    def ball(h):
        with at(0, h + .012, 0, tilt=90): disc(.021, -.02, .017, 'grip', 16, .007); disc(.0215, .012, .0165, 'orange', 16, .001)
    lever(.33, -.47, .15, .09, ball)
    # Broad wheel, four spokes, a plain plate
    column(-.326, .15, 22); stalks(-.335, .1)
    with node('steering_wheel', 0, -.322, .172, tilt=22):
        rim(.185, .0212, 'grip', marks={71: 'orange', 0: 'orange'}, seam=None)
        for x in (-1, 1):
            for (y0, y1, t) in ((.02, .03, .044), (-.036, -.1, .038)):
                bm = [(x * .052, y0 - t / 2), (x * .052, y0 + t / 2), (x * math.sqrt(.18 ** 2 - (y1 + t / 2) ** 2), y1 + t / 2), (x * math.sqrt(.18 ** 2 - (y1 - t / 2) ** 2), y1 - t / 2)]; prism(bm if x > 0 else bm[::-1], -.014, .004, 'dash', .006, 2)
        prism(cut(.158, .108, .024), -.024, .016, 'dash', .009, 2); prism(cut(.13, .08, .012), .012, .0162, 'gap', .001); prism(cut(.1265, .0765, .011), .014, .0185, 'pad', .0015)
        for x in (-1, 1):
            for y in (-1, 1): screw(x * .053, y * .028, .0185, .0042)
    shell(c, liner='liner', grab=True)
    # The gate of the lever, and where the panels meet
    with at(.405, -.4685, .15, tilt=90):
        for q in ([(-.004, -.035), (.004, -.035), (.004, .035), (-.004, .035)], [(-.004, -.004), (.018, -.004), (.018, .004), (-.004, .004)], [(.012, -.03), (.02, -.03), (.02, .004), (.012, .004)]): prism(q, .0, .0006, 'gap')
    for x in (-.205, .2, .61): groove([(x, -.262, .0004), (x, -.458, .0004)])
    for x in (-.21, .205, .605): groove([(x, -.249, -.02), (x, -.2445, -.09)])

def lean(atlas, sign):
    """ Degrees to both sides of level. The little car on it leans, not the numbers """
    s = atlas.room(200, 200); b, d = atlas.big, atlas.draw; c = ((s[0] + 100) * b, (s[1] + 100) * b); R = 97 * b; d.ellipse([c[0] - R, c[1] - R, c[0] + R, c[1] + R], fill='#0b0c0e')
    for side in (-1, 1):
        for v in range(-50, 51, 10):
            t = math.radians(v); big = v % 20 == 0; col = '#e2341c' if abs(v) >= 40 else '#f2f1ec'; d.line([(c[0] + side * math.cos(t) * R * r, c[1] - math.sin(t) * R * r) for r in (.78 if big else .85, .95)], fill=col, width=(7 if big else 4) * b)
            if abs(v) == 20: d.text((c[0] + side * math.cos(t) * R * .6, c[1] - math.sin(t) * R * .66), str(abs(v)), font=font(30 * b), fill=col, anchor='mm')
    return atlas.uv(s)

def figure(sign):
    prism([(-.036, -.0008), (.036, -.0008), (.036, .0008), (-.036, .0008)], 0, .001, 'needle')
    if sign == 'car':
        box_ = lambda u, v, w, h, m, z=.0005: prism([(u - w / 2, v - h / 2), (u + w / 2, v - h / 2), (u + w / 2, v + h / 2), (u - w / 2, v + h / 2)], z, z + .0008, m)
        box_(0, .009, .026, .009, 'cream'); box_(0, .0165, .019, .007, 'cream'); box_(0, .0165, .0155, .0045, 'black', .001); [box_(x * .0095, .0035, .005, .005, 'cream') for x in (-1, 1)]
    else:
        prism([(-.018, .005), (.018, .005), (.018, .011), (.008, .0115), (.004, .017), (-.006, .017), (-.008, .0115), (-.018, .0115)], .0005, .0013, 'cream'); [disc(.0038, .001, .002, 'black', 10, 0) for x in ()]
        for x in (-.011, .011):
            with at(x, .0045): disc(.004, .0008, .002, 'cream', 10, 0)

def console(c, mat, edge, wide=.24, top=-.47):
    """ Between the seats, up to the dashboard: the lever, a tray, the handbrake """
    low = c.v(c.floor); mid = c.u(0)
    prism([(-.03, low), (-.03, top - .012), (.05, top), (.2, top - .012), (.26, top - .1), (.52, top - .13), (.52, low)], mid - wide / 2, mid + wide / 2, mat, .012, 2, 'u')
    with at(.33, top + .002, .15, tilt=90): prism(cut(.13, .13, .012), -.004, .004, 'dark', .002); [screw(x * .054, y * .054, .004) for x in (-1, 1) for y in (-1, 1)]
    if edge:
        for x in (-1, 1):
            with at(mid + x * (wide / 2 + .001), top - .045, .12): box((.003, .007, .17), edge, 0)
    with at(mid + wide * .28, top - .004, .115, tilt=88): ring(round_(.07, .13, .012), round_(.056, .116, .008), -.004, .004, edge or 'dark', .0015, 'rubber')
    with node('handbrake', mid + .055, top - .13, .42, extras={'pull': 24}):
        tube([(0, 0, 0), (0, .03, -.05), (0, .042, -.16)], .008, 'steel', 8); tube([(0, .036, -.1), (0, .042, -.165), (0, .043, -.21)], .0135, 'grip', 8)
        with at(0, .0435, -.213, tilt=0): disc(.006, -.006, .002, edge if edge else 'steel', 8, .001)

def toggle(sign):
    act = ACTS[sign]
    disc(.0095, 0, .004, 'chrome', 10, .001); control(act, .034, .058, f'switch_{act}')
    with node(f'switch_{act}', 0, 0, .003, extras={'lean': 66}): tube([(0, 0, 0), (0, -.006, .01), (0, -.012, .018)], [.003, .0035, .005], 'chrome', 6)
    slot(f'act-{act}', 0, .031, .017, .017, sign, .0012, (.5, .5, .5, 1))

def buttons(spots, v, size, frame='black', edge=None, w=0):
    """ "spots": where each one is, by its sign """
    for sign, u in spots.items():
        with at(u, v, w):
            with switch(sign, *size, .0068):
                box((size[0], size[1], .012), frame, .003)
                if edge:
                    with at(0, size[1] * .42, .0065): box((size[0] * .86, size[1] * .1, .002), edge, 0)

def round_button(sign, u, v, r, mat='black', edge='steel', w=0):
    with at(u, v, w):
        disc(r * 1.16, -.004, .004, edge, 20, .0015)
        with switch(sign, r * 2, r * 2, .0092, size=r * 1.25): disc(r, 0, .009, mat, 20, .002)

def ridge(c, atlas):
    """ Seventies: burgundy, chrome, six round dials in wood, a thin wheel with three brushed spokes """
    deck(c, [(-.03, -.262), (0, -.276), (.004, -.36), (-.03, -.47), (-.06, -.52)], 'wine', bevel=.016)
    with at(0, -.262, -.02): box((.62, .02, .06), 'winedark', .008, 2)
    with at(0, -.282, .016, tilt=10):
        ring(round_(.452, .15, .012), round_(.44, .138, .009), -.012, .012, 'chrome', .002); prism(round_(.445, .143, .01), -.02, .004, 'wood', .002)
        prism([(-.225, .068), (.225, .068), (.235, .082), (-.235, .082)], -.02, .045, 'wine', .008, 2)
        face = {'face': '#0d0e10', 'ink': '#f1ead8'}
        gauge(atlas, 'rpm', -.062, 0, .056, 448, .006, 'chrome', style=face); gauge(atlas, 'speed', .062, 0, .056, 448, .006, 'chrome', style=face)
        for kind, x, y in (('fluid', -.153, .031), ('psi', -.153, -.032), ('temperature', .153, .031), ('fuel', .153, -.032)): gauge(atlas, kind, x, y, .0275, 200, .006, 'chrome', style=face)
        lamps(-.062, -.0625, .0095, .0125, .0055); lcd(.062, -.0625, .0115, .0055)
    # Left: vent and the knob of the lamps. Right: a radio without a name, the switches, another vent
    vent(-.272, -.318, .072, .078, 'chrome', shape=lambda w, h, r: round_(w, h, r)); knob(-.272, -.405, .017, 'chrome', 'black')
    with at(.4, -.314, .008):
        ring(round_(.2, .066, .008), round_(.19, .056, .006), 0, .008, 'chrome', .002); prism(round_(.194, .06, .007), -.004, .004, 'black')
        for x, sign in ((-1, 'radio'), (1, 'next')):
            with at(x * .076, 0, .003):
                control(ACTS[sign], .036, .046, f'switch_{ACTS[sign]}')
                with node(f'switch_{ACTS[sign]}', extras={'turn': 70 if x < 0 else 0, 'deep': 0 if x < 0 else .003}): knob(0, 0, .014, 'chrome', 'black')
                if x < 0:
                    with at(.076): slot('act-radio', -.0365, .008, .0165, .0165, 'radio', .0036, (.5, .5, .5, 1))
        with at(0, .008, .0045): box((.092, .024, .003), 'dark', .001)
        with at(.012, .008, .0062): box((.0018, .021, .001), 'needle', 0)
        for i in range(5):
            with at((i - 2) * .019, -.016, .006): box((.016, .009, .008), 'chrome', .002)
    with at(.4, -.392, .008):
        prism(round_(.26, .066, .006), -.004, .004, 'brushed', .002); [screw(x * .123, y * .026, .004, .0032) for x in (-1, 1) for y in (-1, 1)]
        round_button('power', -.095, 0, .0185, 'black', 'chrome', .005)
        for i, name in enumerate(('park', 'winch', 'lock', 'lamp', 'hook')):
            with at(-.046 + i * .037, -.014, .004): toggle(name)
    vent(.585, -.315, .085, .066, 'chrome', shape=lambda w, h, r: round_(w, h, r))
    with at(.81, -.36, .008): box((.32, .13, .012), 'wine', .008, 2); 
    knob(.81, -.325, .011, 'chrome', 'black', .012)
    console(c, 'wine', None, wide=.2, top=-.53)
    with at(.345, -.527, .15, tilt=90): ring(round_(.145, .145, .012), round_(.12, .12, .01), -.002, .006, 'chrome', .002)
    def ball(h): tube([(0, h - .02, 0), (0, h - .008, 0), (0, h + .006, 0), (0, h + .02, 0), (0, h + .032, 0), (0, h + .038, 0)], [.009, .019, .0245, .0245, .017, .004], 'black', 12)
    lever(.345, -.522, .15, .132, ball, tilt=6, stem='chrome')
    column(-.342, .15, 24, 'winedark'); stalks(-.35, .09, 'chrome')
    with node('steering_wheel', 0, -.338, .172, tilt=24):
        rim(.198, .0145, 'grip'); hole = .0
        for turn in (0, 180, 270):
            with at(roll=turn): ring([(.03, -.021), (.192, -.014), (.192, .014), (.03, .021)], [(.07, -.0065), (.15, -.0055), (.15, .0055), (.07, .0065)], -.004, .001, 'brushed', .0012)
        disc(.049, -.02, .006, 'brushed', 28, .003); disc(.034, .005, .011, 'steel', 24, .003); [screw(.0415 * math.cos(t), .0415 * math.sin(t), .006, .0036, 'chrome') for t in (math.pi / 3 * i for i in range(6))]
    for s in (1, -1):       # The crank of the window
        u = c.u(s * (c.door - .03)); part = on_door(c, s > 0); part.__enter__()
        with at(u, c.v(c.glass[0][2]) - .2, .3, turn=90 * s): disc(.016, -.004, .008, 'chrome', 12, .003); tube([(0, 0, .01), (.03, -.06, .014)], .005, 'chrome', 6); 
        with at(u + s * .02, c.v(c.glass[0][2]) - .262, .3 - s * .03 * s, turn=90 * s): disc(.009, -.004, .022, 'chrome', 10, .003)
        part.__exit__(None, None, None)
    seam([(c.u(c.door) + .03, -.2665, .0005), (-.24, -.2665, .0005)], 'thread'); seam([(.24, -.2665, .0005), (c.u(-c.door) - .03, -.2665, .0005)], 'thread'); groove([(.64, -.285, .004), (.64, -.42, -.012)]); groove([(-.24, -.285, .004), (-.24, -.42, -.012)])
    shell(c, 'wine', 'cream', 'wine', 'winedark', 'wine', None, 'carpet', 'wine', 'chrome')

def s70(c, atlas):
    """ A tool: tan and gray, two big dials, a fat wheel with two spokes, square vents, three knobs for the air """
    deck(c, [(-.03, -.25), (0, -.262), (0, -.46), (-.05, -.5)], 'gray')
    with at(0, -.27, .026, tilt=11):
        ring(cut(.42, .16, .024), cut(.37, .128, .014), -.02, .034, 'gray', .009, 'black')
        prism([(-.18, .062), (.18, .062), (.198, .078), (-.198, .078)], .0, .05, 'gray', .007)
        with at(0, 0, -.012):
            gauge(atlas, 'speed', -.1, 0, .06, 448); gauge(atlas, 'rpm', .1, 0, .06, 448); gauge(atlas, 'fuel', 0, .032, .0275, 200); gauge(atlas, 'temperature', 0, -.026, .0275, 200)
            lamps(-.1, -.0555, .0105, .0125, .004); lcd(.1, -.0555, .0135, .004)
    with at(-.268, -.335, .006): ring(cut(.105, .16, .012), cut(.083, .125, .008), -.006, .006, 'tan', .004)
    vent(-.268, -.335, .08, .122, 'gray', 5, 'steel')
    with at(.405, -.36, .004): box((.34, .235, .02), 'tan', .012, 2)
    with at(0, 0, .015):
        vent(.33, -.274, .142, .05, 'gray', 4); vent(.48, -.274, .142, .05, 'gray', 4)
        with at(.405, -.362): prism(cut(.322, .116, .01), -.004, .003, 'gray', .002)
        # Warm and cold, how strong, where to
        with at(.31, -.342, .0035):
            for i in range(9): t = math.radians(-120 + i * 30); prism([(.029 * math.sin(t + a), .029 * math.cos(t + a)) for a in (-.17, .17)] + [(.0335 * math.sin(t + a), .0335 * math.cos(t + a)) for a in (.17, -.17)], 0, .001, 'blue' if i < 4 else 'cream' if i == 4 else 'red')
        for x, turn in ((.31, 40), (.405, -30), (.5, 45)): knob(x, -.342, .023, 'black', 'cream', .003, turn)
        buttons({n: .417 + (i - 3.5) * .0355 for i, n in enumerate(('power', 'park', 'winch', 'lock', 'lamp', 'hook', 'radio', 'next'))}, -.4, (.0325, .029), 'black', None, .003)
    with at(.775, -.345, .004): box((.32, .17, .016), 'tan', .012, 2)
    with at(.775, -.315, .012): ring(cut(.13, .035, .008), cut(.115, .021, .005), 0, .005, 'tanpad', .002, 'gap')
    console(c, 'gray', None, wide=.27, top=-.485)
    with at(.33, -.483, .15, tilt=90): ring(cut(.13, .15, .012), cut(.11, .13, .009), -.002, .006, 'steel', .002)
    def ball(h):
        with at(0, h + .012, 0): box((.1, .036, .034), 'gray', .012, 2)
    lever(.33, -.478, .15, .096, ball, 'black', 5)
    column(-.33, .15, 22); stalks(-.338, .1)
    with node('steering_wheel', 0, -.326, .172, tilt=22):
        rim(.188, .0185, 'grip', squash=.95, seam=None)
        for x in (-1, 1):
            q = [(x * .055, -.026), (x * .055, .022), (x * .18, .012), (x * .18, -.03)]; prism(q if x > 0 else q[::-1], -.014, .003, 'tan', .006, 2)
            q = [(x * .082, -.018), (x * .082, .013), (x * .152, .006), (x * .152, -.022)]; prism(q if x > 0 else q[::-1], .002, .0055, 'gray', .0015)
        prism(cut(.15, .092, .022), -.024, .016, 'tan', .009, 2); prism(cut(.124, .068, .015), .014, .0185, 'tanpad', .0015); [screw(x * .052, y * .025, .0185, .0038) for x in (-1, 1) for y in (-1, 1)]
    for x in (-.215, .222, .595): groove([(x, -.266, .0004), (x, -.456, .0004)])
    shell(c, 'tan', 'cream', 'tan', 'gray', 'tanpad', None, 'rubber', 'tan', 'gray', grab=True)

def runner(c, atlas):
    """ Of today: one curve from door to door, a screen that is only lit where it says something, a wheel that is flat below, seams """
    a, b = c.u(c.door), c.u(-c.door); foot = (c.w(c.glass[0][0]) - .01, c.v(c.cowl) - .02)
    prism([foot, (-.09, -.236), (-.03, -.25), (0, -.268), (.006, -.284), (-.012, -.3), (-.02, -.4), (-.05, -.5), (foot[0], -.55)], a, b, 'dash', .008, 2, 'u')
    prism([(-.03, -.312), (.004, -.318), (.004, -.372), (-.03, -.38)], a, b, 'dark', .006, 2, 'u')
    tube([(x, -.3785 - (.0 if x < .2 else .0), .004) for x in (.19, .4, .7, b - .01)], .0035, 'orange', 6); tube([(x, -.3785, .004) for x in (a + .01, -.24, -.2)], .0035, 'orange', 6)
    for x0, x1 in ((a + .03, -.23), (.23, b - .03)): seam([(x0, -.2445, -.045), (x1, -.2445, -.045)])
    with at(0, -.262, .03, tilt=12):
        ring(round_(.42, .16, .062, 6), round_(.376, .126, .05, 6), -.03, .03, 'dash', .009, 'black'); prism([(x, .058 - (abs(x) / .2) ** 3 * .03) for x in np.linspace(-.18, .18, 9)] + [(x, .078 - (abs(x) / .2) ** 3 * .03) for x in np.linspace(.195, -.195, 9)], -.02, .05, 'dash', .006)
        with at(0, 0, -.022):
            d = dial('rpm', **{'from': -100, 'to': 100}); w_, h = .172, .116; slot('face', 0, 0, w_, h, atlas.arc(446, 300, d), .001); R = h * .76; y0 = -h * .36
            for i in range(25):
                t = math.radians(-100 + (i + .5) * 8)
                with at(R * .885 * math.sin(t), y0 + R * .885 * math.cos(t), 0, roll=-math.degrees(t)): slot(f'bar{i}', 0, 0, R * .105, R * .1, 'plain', .0014, (.1, .08, .05, 1))
            for i in range(3): slot(f'speed{i}', (i - 1) * .0215, -.0165, .024, .036, ' ', .0016, (1, .97, .9, 1))
            for kind, x in (('temperature', -.127), ('fuel', .127)): gauge(atlas, kind, x, .004, .038, 280, .001)
            lamps(-.0, -.0665, .0095, .013, .003); lcd(.127, -.0475, .0135, .003, False)
    vent(-.275, -.345, .11, .042, 'dark', 3, 'steel', lambda w, h, r: round_(w, h, r))
    with at(0, 0, .006):
        vent(.322, -.345, .165, .042, 'dark', 3, 'steel', lambda w, h, r: round_(w, h, r)); vent(.535, -.345, .165, .042, 'dark', 3, 'steel', lambda w, h, r: round_(w, h, r))
        with at(.428, -.345, .004): box((.032, .032, .012), 'black', .004); prism([(-.008, -.006), (.008, -.006), (0, .008)], .006, .0068, 'red')
        with at(.445, -.424, -.012, tilt=4): prism(cut(.35, .082, .02), -.01, .006, 'dark', .005, 2)
        round_button('power', .294, -.421, .02, 'black', 'orange', -.004)
        buttons({n: .341 + i * .0425 for i, n in enumerate(('park', 'winch', 'lock', 'lamp', 'hook', 'radio', 'next'))}, -.421, (.039, .036), 'black', 'orange', -.004)
    with at(.86, -.43, -.012): box((.36, .1, .012), 'dash', .012, 2)
    console(c, 'dash', 'orange', wide=.28, top=-.5)
    with at(.345, -.498, .15, tilt=90): ring(round_(.13, .15, .02), round_(.114, .134, .015), -.002, .006, 'steel', .002, 'black')
    def ball(h):
        with at(0, h + .008, 0, tilt=4): box((.042, .075, .046), 'grip', .016, 3)
        for x in (-1, 1):
            with at(x * .0195, h + .012, .012): box((.004, .056, .004), 'orange', .001)
    lever(.345, -.493, .15, .102, ball, 'dark', 8)
    column(-.33, .15, 24); stalks(-.33, .1)
    with node('steering_wheel', 0, -.322, .172, tilt=24):
        rim(.187, .0178, 'grip', flat=.2, seam='stitch', marks={70: 'orange', 71: 'orange', 0: 'orange', 1: 'orange'}, squash=.92)
        for x in (-1, 1):
            q = [(x * .055, -.03), (x * .055, .024), (x * .178, .014), (x * .178, -.036)]; prism(q if x > 0 else q[::-1], -.014, .002, 'dark', .006, 2)
            q = [(x * .162, -.034), (x * .15, -.026), (x * .15, .008), (x * .166, .014), (x * .174, .012), (x * .174, -.035)]; prism(q if x > 0 else q[::-1], .0015, .006, 'steel', .0012)
            for y in (-.018, .002):
                with at(x * .112, y, .004): box((.05, .016, .005), 'black', .002)
            q = [(x * .024, -.05), (x * .045, -.05), (x * .062, -.147), (x * .046, -.147)]; prism(q if x > 0 else q[::-1], -.012, .0, 'orange', .004)
        with at(0, -.146, -.006): box((.11, .012, .012), 'orange', .004)
        prism(cut(.135, .105, .034), -.024, .016, 'dash', .01, 2)
    defrost(c, *foot, -.09, -.236); groove([(.66, -.3885, -.018), (.66, -.49, -.046)])
    shell(c, 'dash', 'liner', 'dash', 'pad', 'fabric', 'orange', 'rubber', 'dash', None, seams=True)

LOOKS = {'s79': (-11, 84), 'ridge': (-11, 84), 's70': (-11, 84), 'runner': (-11, 84)}
BUILD = {'s79': s79, 'ridge': ridge, 's70': s70, 'runner': runner}
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if '--grain' in sys.argv: grain(); sys.exit()
    names = [x for x in sys.argv[1:] if x in CARS] or list(BUILD); folder = sys.argv[sys.argv.index('--preview') + 1] if '--preview' in sys.argv else None
    for name in names:
        bpy.ops.wm.read_factory_settings(use_empty=True); parts.clear(); NODES.clear(); SLOTS.clear(); CONTROLS.clear(); c = CARS[name]; ATLAS = Atlas(); ATLAS.signs(); c.name = name; BUILD[name](c, ATLAS); pedals(c); finish(name, ATLAS, c, LOOKS[name], {'wipers': wipers(c)}); print({k: sum(len(a[0]) for a in v) for k, v in parts.items()}, ATLAS.y)
        if folder: preview(name, folder)
