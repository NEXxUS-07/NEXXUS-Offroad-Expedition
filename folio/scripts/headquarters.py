"""
The expedition headquarters on the island: the ground it stands on, and everything that is built there, in one small file.
    python folio/scripts/headquarters.py <nunito-black.ttf> <out.glb> [picture.png]
    python folio/scripts/headquarters.py ground
All places are those of the game (x, height, z). The colours are in the vertices, the names of the objects say what the game does with them:
"still" is one mesh, "glow" shines, "letter..." can be pushed. PLACES is the same as in sources/data/headquarters.js
"""
import json, math, os, subprocess, sys
import numpy as np
WORLD = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world')
S = (85, 99); U = (-.7071, -.7071); V = (.7071, -.7071)      # Where the ride begins, away from the camera, to the right of it
at = lambda v, u: (S[0] + V[0] * v + U[0] * u, S[1] + V[1] * v + U[1] * u)

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def ground():
    from PIL import Image
    # Always from the ground of the last version, so it can be run again
    old = lambda name: subprocess.run(['git', 'show', f'b2826df:world/terrain/{name}'], cwd=WORLD, capture_output=True, check=True).stdout
    raw = np.frombuffer(old('heights.bin'), '<u2').reshape(2, 321, 321) / 1000.; raw = raw.copy()
    n = 321; z, x = np.mgrid[0:n, 0:n] * 1.5 - 240.; x = x + 120
    away = np.hypot((x - 87) / 18, (z - 98) / 16.5); flat = 1 - smooth(.88, 1.2, away)
    raw[0] *= 1 - flat
    (raw * 1000).round().astype('<u2').tofile(f'{WORLD}/terrain/heights.bin')
    import io
    im = np.array(Image.open(io.BytesIO(old('terrain-large.webp'))).convert('RGB')) / 255.; m = len(im)
    z, x = np.mgrid[0:m, 0:m] * 480. / m - 240 + .1875; x = x + 120
    v, u = (x - S[0]) * V[0] + (z - S[1]) * V[1], (x - S[0]) * U[0] + (z - S[1]) * U[1]
    rough = .5 * np.sin(x * 1.7 + np.sin(z * 1.1) * 1.3) + .35 * np.sin(z * 2.3 + x * .6)
    grass = lambda cv, cu, rv, ru: 1 - smooth(.84, 1.06, np.hypot((v - cv) / rv, (u - cu) / ru) + rough * .05)
    g = im[..., 1] * smooth(.92, 1.12, np.hypot((x - 87) / 16.5, (z - 98) / 14.5) + rough * .03)
    for patch in [(0, 9.3, 6.9, 2.1), (-8, 8.2, 1.5, 1.2), (-13.6, -1, 2.2, 2.6), (15.4, -3, 2.4, 1.8), (1, -16.5, 3, 1.3)]: g = np.maximum(g, grass(*patch))
    for cx, cz in [(75.24, 105.36), (97.6, 94.4), (98.2, 84.4)]: g = g * smooth(3.5, 4.1, np.hypot(x - cx, z - cz))      # No grass on a floor
    im[..., 1] = g * (im[..., 2] < .05)
    Image.fromarray((im * 255 + .5).astype(np.uint8)).save(f'{WORLD}/terrain/terrain-large.webp', lossless=True, quality=100, method=6, exact=True)

if sys.argv[1] == 'ground': ground(); sys.exit()

import bpy, bmesh
from mathutils import Matrix, Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = np.random.default_rng(7)
C = dict(cream='#fff0d8', wood='#c9713a', plank='#d98848', dark='#7a3f26', log='#a85c34', roof='#ff6a2c', roof2='#e8521c', orange='#ff7a2c', white='#fff6e8', ink='#2b2430', stone='#b7a4ea', stone2='#9d8bd0', steel='#8d86a5', red='#e8402c', tyre='#2f2a38', leaf='#8fae3a', leaf2='#a9c247', pine='#5f8f3c', cloth='#ffb067', sand='#ffd49a', blue='#4fa8c0', yellow='#ffc53d', paper='#fff3dc')
def rgb(name):
    h = C.get(name, name)[1:]; c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]); return tuple(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)) + (1,)
P = lambda p: Vector((p[0], -p[2], p[1]))                 # To Blender
class Mesh:
    def __init__(self, name): self.name, self.bm = name, bmesh.new(); self.color = self.bm.loops.layers.float_color.new('Color')
    def add(self, bm, color, place):
        c = rgb(color); shade = 1 + rng.uniform(-.05, .05); c = tuple(v * shade for v in c[:3]) + (1,)
        bm.transform(place); vs = {v: self.bm.verts.new(v.co) for v in bm.verts}
        for f in bm.faces:
            try: n = self.bm.faces.new([vs[v] for v in f.verts])
            except ValueError: continue
            n.smooth = False
            for l in n.loops: l[self.color] = c
        bm.free()
    def done(self):
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces); bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name); self.bm.to_mesh(mesh); o = bpy.data.objects.new(self.name, mesh); bpy.context.scene.collection.objects.link(o); return o
still, glow = Mesh('still'), Mesh('glow')

class Site:
    """A place with its own front: x to the right as the visitor sees it, y up, z towards the visitor"""
    def __init__(self, x, z, face):       # "face": the point it looks at
        a = math.atan2(face[0] - x, face[1] - z); self.m = Matrix.Translation(P((x, 0, z))) @ Matrix.Rotation(a, 4, 'Z')
    def place(self, p, r=(0, 0, 0)):
        return self.m @ Matrix.Translation(P(p)) @ Matrix.Rotation(r[1], 4, 'Z') @ Matrix.Rotation(-r[2], 4, 'Y') @ Matrix.Rotation(r[0], 4, 'X')
    def box(self, w, h, d, color, p, r=(0, 0, 0), bevel=.05, to=still):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bm.transform(Matrix.Diagonal((w, d, h, 1)))
        if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(w, h, d) * .3), segments=1, affect='EDGES')
        to.add(bm, color, self.place(p, r))
    def tube(self, r1, r2, h, n, color, p, r=(0, 0, 0), bevel=0, to=still):     # Radius below and above
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r1, radius2=r2, depth=h)
        if bevel: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4], offset=bevel, segments=1, affect='EDGES')
        to.add(bm, color, self.place(p, r))
    def ball(self, r, color, p, s=(1, 1, 1), n=1, to=still):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=n, radius=r)
        for v in bm.verts: v.co *= 1 + rng.uniform(-.07, .07)
        bm.transform(Matrix.Diagonal((s[0], s[2], s[1], 1))); to.add(bm, color, self.place(p))
    def face(self, points, color, to=still, both=False):
        bm = bmesh.new(); vs = [bm.verts.new(P(p)) for p in points]; bm.faces.new(vs)
        to.add(bm, color, self.m)
    def text(self, words, size, deep, color, p, r=(0, 0, 0), bevel=.0, to=still, width=None, resolution=1):
        o = letters(words, size, deep, bevel, resolution); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); wide = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts); bpy.data.objects.remove(o)
        if width and wide > width: bm.transform(Matrix.Scale(width / wide, 4))
        to.add(bm, color, self.place(p, r))
font = bpy.data.fonts.load(sys.argv[1])
def letters(words, size, deep, bevel, resolution=2):
    """Standing up, the middle at 0, the front towards the visitor"""
    c = bpy.data.curves.new('t', 'FONT'); c.font = font; c.body = words; c.size = size; c.extrude = deep / 2; c.bevel_depth = bevel; c.bevel_resolution = 0; c.resolution_u = resolution; c.align_x = 'CENTER'; c.space_character = 1.02
    o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    mesh.transform(Matrix.Rotation(math.pi / 2, 4, 'X')); o = bpy.data.objects.new('t', mesh); return o

def post(s, x, z, h, r=.16, color='log'):
    s.tube(r * 1.08, r, h, 7, color, (x, h / 2, z), bevel=.03); s.tube(r * 1.25, r * 1.25, .1, 7, 'dark', (x, .3, z))
def lamp(s, x, y, z):
    s.box(.3, .08, .3, 'ink', (x, y + .24, z), bevel=.02); s.box(.3, .08, .3, 'ink', (x, y - .24, z), bevel=.02); s.box(.2, .4, .2, 'yellow', (x, y, z), bevel=0, to=glow)
def sign(s, words, w, h, p, color='orange', ink='white', size=None, r=(0, 0, 0)):
    s.box(w, h, .16, 'dark', (p[0], p[1], p[2] - .05), r, .06); s.box(w - .16, h - .16, .16, color, p, r, .05)
    s.text(words, size or h * .72, .05, ink, (p[0], p[1] - (size or h * .72) * .34, p[2] + .1), r, width=w - .5)
def flag(s, x, z, h=2.6, color='orange'):
    s.tube(.04, .04, h, 5, 'dark', (x, h / 2, z)); s.face([(x, h - .05, z), (x + .85, h - .3, z + .08), (x, h - .6, z)], color); s.face([(x, h - .6, z), (x + .85, h - .3, z + .08), (x, h - .05, z)], color); s.ball(.07, 'yellow', (x, h + .03, z), n=1)
def tyre(s, x, y, z, r=(0, 0, 0), k=1):
    bm = bmesh.new(); profile = [(.2, -.12), (.4, -.14), (.47, 0), (.4, .14), (.2, .12)]; n = 9; rows = [[bm.verts.new((math.cos(i / n * math.tau) * a * k, math.sin(i / n * math.tau) * a * k, b * k)) for a, b in profile] for i in range(n)]
    for i in range(n):
        for j in range(5): bm.faces.new([rows[i][j], rows[(i + 1) % n][j], rows[(i + 1) % n][(j + 1) % 5], rows[i][(j + 1) % 5]])
    still.add(bm, 'tyre', s.place((x, y, z), r))
def cone(s, x, z, k=1):
    s.box(.5 * k, .06 * k, .5 * k, 'ink', (x, .05 * k, z), bevel=.01); s.tube(.17 * k, .1 * k, .3 * k, 8, 'orange', (x, .23 * k, z)); s.tube(.1 * k, .075 * k, .14 * k, 8, 'white', (x, .45 * k, z)); s.tube(.075 * k, .03 * k, .2 * k, 8, 'orange', (x, .62 * k, z))
def crate(s, x, z, k=.7, y=0, turn=0, color='plank'):
    s.box(k, k, k, color, (x, y + k / 2, z), (0, turn, 0), .04)
    for side in (-1, 1): s.box(k * 1.04, k * .14, k * 1.04, 'dark', (x, y + k / 2 + side * k * .4, z), (0, turn, 0), .02)
def can(s, x, z, turn=0, color='red'):
    s.box(.34, .46, .18, color, (x, .25, z), (0, turn, 0), .05); s.box(.16, .07, .06, 'ink', (x, .52, z), (0, turn, 0), .02)
def rocks(s, x, z, k=1):
    for a, b, r in ((0, 0, .55), (.6, .25, .34), (-.45, .4, .26)): s.ball(r * k, 'stone' if a else 'stone2', (x + a * k, r * k * .45, z + b * k), (1.15, .8, 1))
def tree(s, x, z, k=1):
    s.tube(.14 * k, .1 * k, .9 * k, 6, 'dark', (x, .45 * k, z))
    for i, r in enumerate((.95, .75, .5)): s.tube(r * k, 0.05, 1.0 * k, 7, 'pine' if i % 2 else 'leaf', (x, (1.15 + i * .62) * k, z), (0, i, 0))
flatten = lambda pts, y=.045: [(x, y, z) for x, z in pts]
def strip(s, a, b, w=.16, color='white', y=.045):
    dx, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dz); nx, nz = -dz / l * w / 2, dx / l * w / 2; s.face(flatten([(a[0] - nx, a[1] - nz), (a[0] + nx, a[1] + nz), (b[0] + nx, b[1] + nz), (b[0] - nx, b[1] - nz)][::1], y), color)
def dashes(s, x0, z0, x1, z1, n):
    for i in range(n): a, b = i / n, (i + .62) / n; strip(s, (x0 + (x1 - x0) * a, z0 + (z1 - z0) * a), (x0 + (x1 - x0) * b, z0 + (z1 - z0) * b))
def zone(s, x, z, w, d):
    for a, b, c, e, n in ((-1, -1, 1, -1, w), (1, -1, 1, 1, d), (1, 1, -1, 1, w), (-1, 1, -1, -1, d)): dashes(s, x + a * w / 2, z + b * d / 2, x + c * w / 2, z + e * d / 2, max(3, round(n * 1.1)))
def arrow(s, x, z, turn, k=1):
    c, t = math.cos(turn), math.sin(turn); q = lambda a, b: (x + (a * c - b * t) * k, z + (a * t + b * c) * k)
    s.face(flatten([q(-.22, 1.1), q(.22, 1.1), q(.22, -.1), q(-.22, -.1)]), 'white'); s.face(flatten([q(-.62, -.1), q(.62, -.1), q(0, -1.05)]), 'white')
def car_mark(s, x, z, k=1):
    q = lambda pts: s.face(flatten([(x + a * k, z + b * k) for a, b in pts]), 'white')
    q([(-1, .35), (1, .35), (1, -.15), (-1, -.15)]); q([(-.75, -.2), (.75, -.2), (.5, -.72), (-.5, -.72)]); q([(-.85, .4), (-.45, .4), (-.45, .68), (-.85, .68)]); q([(.45, .4), (.85, .4), (.85, .68), (.45, .68)])

look = lambda x, z: Site(x, z, S)
# The name, and the sign below it
name = Site(*at(0, 9.3), S); x = -5.2; word = 'NEXXUS'; places = []
sizes = []
for ch in word:
    o = letters(ch, 3.3, .85, .07, 3); xs = [v.co.x for v in o.data.vertices]; sizes.append((max(xs) - min(xs), o))
total = sum(w for w, _ in sizes) + .22 * 5; x = -total / 2
for i, (w, o) in enumerate(sizes):
    xs = [v.co.x for v in o.data.vertices]; zs = [v.co.z for v in o.data.vertices]; h = max(zs) - min(zs); o.data.transform(Matrix.Translation((-(max(xs) + min(xs)) / 2, 0, -min(zs) - h / 2)))
    layer = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    for item in layer.data: item.color = rgb('cream')
    o.name = f'letter{i}'; bpy.context.scene.collection.objects.link(o); o.matrix_world = name.place((x + w / 2, h / 2 + .03, 0)); o['half'] = [w / 2, h / 2, .49]; places.append(x + w / 2); x += w + .22
low = Site(*at(0, 6.6), S)
for side in (-1, 1): post(low, side * 3.7, 0, 1.35, .14)
sign(low, 'OFFROAD EXPEDITION', 7.9, 1.0, (0, .85, .08), size=.72)
for side in (-1, 1): lamp(low, side * 3.7, 1.62, 0); rocks(low, side * 4.7, .4, .7)

# The garage: open to the front, with a roof of orange tiles
g = look(*at(-11.4, 2.4))
for a in (-2.9, 2.9):
    for b in (-2.1, 2.1): post(g, a, b, 2.7, .17)
for i in range(7): g.box(5.7, .36, .12, 'plank' if i % 2 else 'wood', (0, .3 + i * .37, -2.1), bevel=.03)
for a in (-2.9, 2.9):
    for i in range(7): g.box(.12, .36, 4.1, 'wood' if i % 2 else 'plank', (a, .3 + i * .37, 0), bevel=.03)
g.box(5.7, .08, 4.2, 'stone2', (0, .04, 0), bevel=.02)
for side in (-1, 1):
    for row in range(5):
        for col in range(8): g.box(.84, .1, .74, 'roof' if (row + col) % 3 else 'roof2', (-2.94 + col * .84, 3.78 - row * .245, side * (.3 + row * .56)), (side * .41, 0, 0), 0 if side < 0 else .03)
g.box(6.8, .16, .3, 'roof2', (0, 3.92, 0), bevel=.05)
for a in (-2.98, 2.98): g.face([(a, 2.7, -2.1), (a, 2.7, 2.1), (a, 3.75, 0)], 'plank'); g.face([(a, 3.75, 0), (a, 2.7, 2.1), (a, 2.7, -2.1)], 'plank')
sign(g, 'GARAGE', 3.2, .8, (0, 2.95, 2.55), 'orange')
g.box(1.5, .9, .55, 'red', (-1.8, .5, -1.6), bevel=.06)
for i in range(3): g.box(1.36, .2, .04, 'roof2', (-1.8, .24 + i * .26, -1.31), bevel=.01); g.box(.5, .04, .05, 'white', (-1.8, .27 + i * .26, -1.28), bevel=0)
g.box(2.2, .1, .7, 'dark', (1.5, .95, -1.6), bevel=.03); [g.box(.1, .9, .1, 'dark', (1.5 + a, .47, -1.6), bevel=0) for a in (-1, 1)]
g.box(1.9, .9, .06, 'steel', (1.5, 1.75, -2.0), bevel=.02)
for i in range(6): g.box(.06, .42 + (i % 3) * .1, .05, 'orange' if i % 2 else 'ink', (.85 + i * .26, 1.75, -1.95), (0, 0, .15 * (i % 2)), .01)
for i in range(4): tyre(g, 3.7, .15 + i * .29, 1.3, (0, i, 0))
for i in range(2): tyre(g, 4.6, .15 + i * .29, .7, (0, i, 0))
tyre(g, -3.6, .48, 1.8, (1.35, .5, 0)); can(g, -3.5, 2.6); can(g, -3.1, 2.75, .5, 'orange'); cone(g, 3.6, 2.7); cone(g, -4.3, 3.2)
lamp(g, -2.9, 2.35, 2.42); lamp(g, 2.9, 2.35, 2.42)
zone(g, 0, 5.1, 3.6, 4.6); car_mark(g, 0, 5.2, 1.0)

# The trail board: a frame of logs, and room for the pictures of the four lands (the game puts them there)
t = look(*at(10, 3.6))
for a in (-4.7, 4.7): post(t, a, 0, 3.5, .2)
for y in (.75, 3.15): t.tube(.15, .15, 9.9, 7, 'log', (0, y, 0), (0, 0, math.pi / 2), bevel=.03)
t.box(9.2, 2.3, .14, 'dark', (0, 1.95, -.05), bevel=.03)
for i in range(4): t.box(2.12, 1.86, .1, 'paper', (-3.3 + i * 2.2, 1.98, .06), bevel=.02)
sign(t, 'TRAILS', 2.9, .78, (0, 3.6, .1), 'orange')
for a in (-5.3, 5.3): flag(t, a, .1, 3.7)
for a in (-1, 1): lamp(t, a * 4.7, 3.75, 0)
for i in range(4): zone(t, -3.3 + i * 2.2, 2.6, 1.9, 1.7)
for i in range(2): arrow(t, -1.1 + i * 2.2, 4.7, 0, .5)
rocks(t, -6, .3, .8); rocks(t, 6.2, .4, .9)

# The camp of the convoys
c = look(98.2, 84.4)
def tent(s, x, z, turn, color, w=2.6, h=1.9, d=3):
    co, si = math.cos(turn), math.sin(turn); q = lambda a, y, b: (x + a * co + b * si, y, z - a * si + b * co)
    for side in (-1, 1):
        f = [q(0, h, d / 2), q(side * w / 2, .04, d / 2), q(side * w / 2, .04, -d / 2), q(0, h, -d / 2)]; s.face(f, color); s.face([(a, y - .03, b) for a, y, b in f[::-1]], 'sand')
    f = [q(-w / 2, .04, -d / 2), q(w / 2, .04, -d / 2), q(0, h, -d / 2)]; s.face(f, 'sand'); s.face(f[::-1], 'sand')
    s.face([q(-w / 2, .04, d / 2 - .02), q(-.25, .04, d / 2 + .25), q(0, h, d / 2)], 'white'); s.face([q(w / 2, .04, d / 2 - .02), q(0, h, d / 2), q(.25, .04, d / 2 + .25)], 'white')
    a, y, b = q(0, h / 2, d / 2); s.tube(.04, .04, h + .3, 5, 'dark', (a, y + .1, b)); a, y, b = q(0, .02, 0); s.box(w * .9, .04, d * .9, 'dark', (a, y, b), (0, turn, 0), 0)
tent(c, -2.9, -1.2, .5, 'orange'); tent(c, 2.7, -1.5, -.45, 'cloth', 2.9, 2.0, 3.2)
for i in range(9): a = i / 9 * math.tau; c.ball(.17, 'stone', (math.cos(a) * .62, .08, 1.6 + math.sin(a) * .62))
for i in range(4): c.tube(.07, .06, .9, 5, 'dark', (0, .24, 1.6), (.9, i * 1.57, 0))
c.tube(.3, .02, .75, 6, 'orange', (0, .45, 1.6), to=glow); c.tube(.16, .01, .5, 5, 'yellow', (.05, .42, 1.68), to=glow)
for a, turn in ((-1.7, .3), (1.75, -.3)): c.tube(.2, .2, 1.7, 7, 'log', (a, .2, 2.1), (math.pi / 2, turn, 0), bevel=.03)
c.tube(.06, .04, 4.4, 5, 'steel', (4.6, 2.2, -.6)); [c.box(.9 - i * .2, .04, .04, 'steel', (4.6, 3.1 + i * .4, -.6), bevel=0) for i in range(4)]; c.ball(.09, 'red', (4.6, 4.45, -.6), to=glow)
crate(c, 4.2, .6, .7); crate(c, 4.3, 1.5, .55, turn=.4); can(c, 3.6, 1.2)
for a in (-1.5, 1.5): post(c, a, -3.3, 2.7, .13)
sign(c, 'CONVOY', 3.6, .85, (0, 2.6, -3.2), 'orange'); flag(c, -4.8, .2, 3.1); zone(c, 0, 5.4, 4.6, 2.4)

# The studio with all of the portfolio: a small house with a wide window. The game puts the pictures of the projects there
h = look(97.6, 94.4)
h.box(6.4, .3, 4, 'stone2', (0, .1, 0), bevel=.06)
for i in range(7): h.box(6, .37, .16, 'cream' if i % 2 else 'paper', (0, .45 + i * .37, -1.7), bevel=.03); [h.box(.16, .37, 3.4, 'cream' if i % 2 else 'paper', (a, .45 + i * .37, 0), bevel=.03) for a in (-2.95, 2.95)]
for a in (-2.95, 0, 2.95): h.box(.26, 2.6, .26, 'dark', (a, 1.55, 1.65), bevel=.04)
h.box(6.2, .5, .2, 'cream', (0, .5, 1.65), bevel=.04); h.box(6.9, .22, 4.7, 'orange', (0, 3.02, .1), (-.09, 0, 0), .07); h.box(7.1, .1, 4.9, 'dark', (0, 2.9, .1), (-.09, 0, 0), .03)
sign(h, 'STUDIO', 3.1, .8, (0, 3.6, 1.7), 'ink', 'white'); h.box(.12, .6, .12, 'dark', (-1.2, 3.2, 1.6), bevel=0); h.box(.12, .6, .12, 'dark', (1.2, 3.2, 1.6), bevel=0)
h.box(5.6, .04, .1, 'yellow', (0, 2.72, 1.5), bevel=0, to=glow)
for a in (-3.7, 3.7): h.box(.8, .5, .8, 'wood', (a, .25, 1.6), bevel=.05); h.ball(.5, 'leaf2', (a, .8, 1.6), (1, .9, 1))
zone(h, 0, 3.6, 3, 1.8)

# Trophies and own records
r = look(95.8, 104.6)
for a in (-2.3, 2.3): post(r, a, -.5, 3.1, .16)
r.box(4.5, 2.1, .16, 'dark', (0, 1.85, -.5), bevel=.04); r.box(4.2, 1.8, .1, 'ink', (0, 1.85, -.4), bevel=.02); sign(r, 'RECORDS', 3, .7, (0, 3.2, -.4), 'orange')
for x, k, col in ((0, .8, 'yellow'), (-1.15, .55, 'white'), (1.15, .4, 'cloth')):
    r.box(1.1, k, .9, 'stone', (x, k / 2, .75), bevel=.05); r.tube(.18, .12, .1, 8, 'dark', (x, k + .05, .75)); r.tube(.05, .05, .2, 6, col, (x, k + .2, .75)); r.tube(.1, .24, .36, 8, col, (x, k + .45, .75), bevel=.02)
    for side in (-1, 1): r.box(.05, .22, .05, col, (x + side * .28, k + .48, .75), bevel=.01)
flag(r, -3, 0, 2.9, 'yellow'); zone(r, 0, 3.4, 3.2, 1.8)

# What's new: a notice board with papers
n = look(*at(-8.4, 8.4))
for a in (-1.35, 1.35): post(n, a, 0, 2.4, .12)
n.box(2.8, 1.5, .12, 'plank', (0, 1.55, 0), bevel=.03); n.box(3.3, .12, .8, 'roof', (0, 2.62, .1), (.35, 0, 0), .04)
for a, y, w, l, turn, col in ((-.8, 1.6, .75, .95, .06, 'paper'), (.02, 1.5, .7, .8, -.05, 'cloth'), (.82, 1.62, .72, .9, .04, 'paper')): n.box(w, l, .03, col, (a, y, .08), (0, 0, turn), 0); n.ball(.05, 'red', (a, y + l * .42, .11)); [n.box(w * (.7 if i else .5), .06, .01, 'orange' if not i else 'dark', (a, y + l * .22 - i * .14, .1), (0, 0, turn), 0) for i in range(4)]
sign(n, "WHAT'S NEW", 2.6, .5, (0, 3.02, .12), 'orange', size=.36); zone(n, 0, 2.2, 2.2, 1.5)

# The driving school: a lane of tyres and cones, along x of the game
d = Site(91, 110.4, (91, 200))
for i in range(11): [tyre(d, -7.4 + i * 1.35, .14, side * 3.1, (0, i, 0), .9) for side in (-1, 1)]
for i in range(4): cone(d, -4.6 + i * 2.6, (-1) ** i * .75, 1.15)
for a in (-8.2,): post(d, a, -3.1, 3.2, .14); post(d, a, 3.1, 3.2, .14); d.box(.16, .8, 6.6, 'orange', (a, 3.2, 0), bevel=.05); d.text('DRIVING SCHOOL', .55, .05, 'white', (a - .1, 3.02, 0), (0, -math.pi / 2, 0)); d.text('DRIVING SCHOOL', .55, .05, 'white', (a + .1, 3.02, 0), (0, math.pi / 2, 0))
strip(d, (-7.6, -2.8), (-7.6, 2.8), .3); zone(d, 6.9, 0, 2.6, 3.4); d.text('STOP', .9, .01, 'white', (7.2, .05, 0), (-math.pi / 2, -math.pi / 2, 0)); [arrow(d, -6 + i * 2.6, (-1) ** i * -1.2, math.pi / 2, .5) for i in range(4)]

# The bridge over the pond, on the way to the first houses
b = Site(70.4, 81.2, (70.4 + 4, 81.2 - 21.5))      # z of it is along the bridge
b = Site(70.6, 82, (92, 86))
for i in range(38): b.box(3.3, .12, .5, ('plank', 'wood', 'plank', 'log')[i % 4], (rng.uniform(-.05, .05), .62, -11.4 + i * .617), (0, rng.uniform(-.02, .02), 0), 0)
for side in (-1, 1):
    b.box(.2, .22, 23.4, 'dark', (side * 1.2, .48, 0), bevel=.03)
    for i in range(9): z = -11.4 + i * 2.85; b.tube(.11, .1, 2.6, 6, 'log', (side * 1.75, .55, z)); b.box(.2, .16, .2, 'orange', (side * 1.75, 1.88, z), bevel=0)
    for i in range(8):
        for k in range(3):
            y = lambda q: 1.62 - .34 * math.sin(q * math.pi); q0, q1 = k / 3, (k + 1) / 3; z0 = -11.4 + (i + q0) * 2.85; l = 2.85 / 3; b.box(.06, .06, l * 1.06, 'cloth', (side * 1.75, (y(q0) + y(q1)) / 2, z0 + l / 2), (math.atan2(y(q0) - y(q1), l), 0, 0), 0)
    e = side * 12.35; b.box(3.3, .12, 1.9, 'plank', (0, .33, e), (side * .33, 0, 0), .02)

# Around it: trees, rocks, arrows on the ground, a signpost
o = Site(0, 0, (0, 9))
for x, z, k in ((70.2, 100.5, 1.15), (68.6, 103, .85), (71.2, 111.5, 1.2), (103.6, 89.5, 1.1), (103.2, 97.2, .9), (102.4, 107.6, 1.25), (92.6, 78.2, .9), (81.6, 114.6, 1)): tree(o, x, z, k)
for x, z, k in ((83.4, 86.8, .8), (101.6, 91.2, .7), (79, 113.5, .9), (90.4, 82, .6)): rocks(o, x, z, k)
m = Site(*S, (S[0] - U[0], S[1] - U[1])); arrow(m, 0, -2.6, 0, .9); arrow(m, -4.2, -.6, -1.25, .8); arrow(m, 4.2, -.6, 1.25, .8)
q = Site(*at(4.4, -7), (at(4.4, -7)[0] + 1, at(4.4, -7)[1] + 1)); post(q, 0, 0, 2.9, .13)
for i, (words, side) in enumerate((('STUDIO', 1), ('RECORDS', 1), ('GARAGE', -1), ('SCHOOL', -1))): q.box(1.7, .4, .1, 'plank' if i % 2 else 'orange', (side * .45, 2.6 - i * .5, .12), (0, side * .25, 0), .04); q.text(words, .3, .03, 'white' if not i % 2 else 'dark', (side * .45, 2.5 - i * .5, .19), (0, side * .25, 0))

parts = [still.done(), glow.done()]
print({o.name: len(o.data.loop_triangles) or (o.data.calc_loop_triangles(), len(o.data.loop_triangles))[1] for o in bpy.context.scene.objects})
print('letters', [round(p, 2) for p in places], [[round(v, 3) for v in o['half']] for o in bpy.context.scene.objects if 'half' in o])
material = bpy.data.materials.new('palette'); material.use_nodes = True; node = material.node_tree.nodes.new('ShaderNodeVertexColor'); node.layer_name = 'Color'; material.node_tree.links.new(node.outputs[0], material.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
for o in bpy.context.scene.objects: o.data.materials.clear(); o.data.materials.append(material)
bpy.ops.export_scene.gltf(filepath=sys.argv[2], export_format='GLB', export_yup=True, export_texcoords=False, export_materials='NONE', export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True, export_extras=True, export_normals=True)
if len(sys.argv) > 3:
    scene = bpy.context.scene; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.lens = 34; scene.collection.objects.link(cam); scene.camera = cam
    cam.location = P((S[0] + 14, 13, S[1] + 14)); cam.rotation_euler = (P((S[0] - 3.5, 0, S[1] - 3.5)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.4; sun.rotation_euler = (.7, .2, .9); scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0)); f = bpy.data.materials.new('f'); f.use_nodes = True; f.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = rgb('#ffa94e'); bpy.context.object.data.materials.append(f)
    w = scene.world = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.7, .8, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .6
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 16; scene.cycles.use_denoising = False; scene.render.resolution_x, scene.render.resolution_y = 1280, 720; scene.view_settings.view_transform = 'Standard'; scene.render.filepath = sys.argv[3]; bpy.ops.render.render(write_still=True)
