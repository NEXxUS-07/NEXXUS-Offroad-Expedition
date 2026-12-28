"""
The undersides of the four cars, made in Blender: axles, dampers, springs, links, steering, shafts, brakes, exhaust and plates.
    python folio/scripts/underbody.py [ridge s70 runner s79] [--blend folder] [--preview folder]
Needs Blender 4 or later as a module (pip install bpy). Writes world/vehicle/under/<car>.glb and sources/data/underbody.json with the
places where the moving parts hang. --blend keeps the scene to edit.

What each car has follows its own model: Ridge and Runner stand on coils all around, S70 and S79 on leaves at the back. Metres of the
model, forward is +x, up is +z, left is +y. In the game y is up and z is - y.
"""
import bpy, bmesh, json, math, os, struct, sys
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cars

R = cars.RADIUS
# track: where the middle of a tyre is, coil: how far out, seat and top: the ends of the spring, diff: the housing beside the middle
CARS = {
    'ridge': dict(axle=1.316, track=.796, rail=.405, low=.68, coil=.525, seat=.545, top=1.03, turns=7, diff=0, arms='links', rear='links', spring=('#c9cbc8', .72, .6), damper=('#b9bcc0', .8, .8), sleeve='#22252a', plate='#8b8d8e', floor=.64, tank=1),
    's70': dict(axle=1.328, track=.723, rail=.39, low=.63, coil=.455, seat=.53, top=.9, turns=6, diff=-.11, arms='radius', rear='leaves', spring=('#c4161c', .75, .1), damper=('#d99a2e', .75, .2), sleeve='#1d1f22', plate='#77797b', floor=.76, tank=-1),
    'runner': dict(axle=1.302, track=.793, rail=.40, low=.67, coil=.53, seat=.56, top=1.02, turns=8, diff=0, arms='links', rear='links', spring=('#0f6cba', .8, .15), damper=('#c9cdd1', .85, .85), sleeve='#0f6cba', plate='#3c3f42', floor=.565, tank=1),
    's79': dict(axle=1.328, track=.721, rail=.39, low=.63, coil=.455, seat=.53, top=.9, turns=6, diff=-.11, arms='radius', rear='leaves', spring=('#2b2d30', .6, .3), damper=('#d29b33', .75, .2), sleeve='#d29b33', plate='#5d6062', floor=.76, tank=-1)
}
#          colour, gloss, metal
STUFF = {
    'cast': ('#3c3a37', .3, .3), 'satin': ('#1c1d1f', .45, .15), 'chassis': ('#202226', .4, .1), 'zinc': ('#a5a699', .62, .75), 'steel': ('#84878a', .7, .8), 'bright': ('#cfd3d6', .92, 1), 'alu': ('#a9adb0', .5, .6),
    'grease': ('#241d15', .85, .1), 'dust': ('#8a735a', .06, 0), 'rubber': ('#161617', .14, 0), 'boot': ('#101011', .3, 0), 'hot': ('#7b6a57', .45, .6), 'pipe': ('#8f8a82', .5, .65), 'line': ('#7f8c72', .6, .5), 'loom': ('#0e0e10', .2, 0),
    'disc': ('#6e7174', .7, .9), 'rust': ('#6d4128', .12, .1), 'caliper': ('#4a4c4e', .5, .4), 'mark': ('#e6d23a', .3, 0), 'leaf': ('#33363a', .42, .4), 'tank': ('#141517', .3, 0)
}
# Every side of a part is a group of its own: these move, "fixed" doesn't
objects = []

def keep(o, group, stuff, bevel=0, smooth=.6):
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 1; b.limit_method = 'ANGLE'; b.angle_limit = .6
    o['group'], o['stuff'], o['smooth'] = group, stuff, smooth; objects.append(o); return o

def mesh(bm, name='m'):
    m = bpy.data.meshes.new(name); bm.to_mesh(m); bm.free(); o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o

def turn(a, b):
    """ Places something along +x from a to b """
    a, b = Vector(a), Vector(b); return Matrix.Translation(a) @ (b - a).to_track_quat('X', 'Z').to_matrix().to_4x4()

def rod(group, stuff, a, b, r, r2=None, seg=12, bevel=0):
    bm = bmesh.new(); n = (Vector(b) - Vector(a)).length; bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=n, matrix=turn(a, b) @ Matrix.Translation((n / 2, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')); return keep(mesh(bm), group, stuff, bevel)

def box(group, stuff, c, size, bevel=.006, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); m = Matrix.Translation(c) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Diagonal((*size, 1)); bmesh.ops.transform(bm, matrix=m, verts=bm.verts); return keep(mesh(bm), group, stuff, bevel)

def lathe(group, stuff, a, b, profile, seg=20):
    """ (part of the way, radius) turned around the line from a to b """
    bm = bmesh.new(); m = turn(a, b); n = (Vector(b) - Vector(a)).length; rings = []
    for t, r in profile: rings.append([bm.verts.new(m @ Vector((t * n, math.cos(k * math.tau / seg) * r, math.sin(k * math.tau / seg) * r))) for k in range(seg)])
    for p, q in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((p[k], p[(k + 1) % seg], q[(k + 1) % seg], q[k]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return keep(mesh(bm), group, stuff)

def pipe(group, stuff, points, r, seg=8, smooth=3):
    """ A bent pipe through points """
    p = [Vector(q) for q in points]; q = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]; line = []
    for i in range(1, len(q) - 2):
        for k in range(smooth): t = k / smooth; line.append(.5 * ((2 * q[i]) + (q[i + 1] - q[i - 1]) * t + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * t * t + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * t ** 3))
    line.append(p[-1]); bm = bmesh.new(); rings = []; up = None
    for i, c in enumerate(line):
        d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized(); side = (up if up is not None else Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))); u = (side - d * side.dot(d)).normalized(); up = u; v = d.cross(u); rings.append([bm.verts.new(c + (u * math.cos(k * math.tau / seg) + v * math.sin(k * math.tau / seg)) * r) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return keep(mesh(bm), group, stuff)

def plate(group, stuff, outline, thick, bevel=.004):
    """ A flat outline in 3D, made thick along its normal """
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new(p) for p in outline]); f.normal_update(); n = f.normal.copy(); out = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[v for v in out['geom'] if isinstance(v, bmesh.types.BMVert)], vec=n * thick); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return keep(mesh(bm), group, stuff, bevel)

def bolt(group, at, way, r=.009, stuff='zinc', washer=True):
    at, way = Vector(at), Vector(way).normalized()
    washer and rod(group, 'steel', at, at + way * .003, r * 1.55, seg=10)
    rod(group, stuff, at + way * .003 * washer, at + way * (r * .9 + .003), r, seg=6)

def ring(group, c, axis, radius, count, r=.007, start=0, part=1):
    c, axis = Vector(c), Vector(axis).normalized(); u = axis.orthogonal().normalized(); v = axis.cross(u)
    for k in range(count): a = start + k * math.tau * part / count; bolt(group, c + (u * math.cos(a) + v * math.sin(a)) * radius, axis, r, washer=False)

def eye(group, c, axis, r=.03, wide=.05, stuff='satin'):
    c, axis = Vector(c), Vector(axis).normalized(); rod(group, stuff, c - axis * wide / 2, c + axis * wide / 2, r, seg=14); rod(group, 'rubber', c - axis * (wide / 2 + .004), c + axis * (wide / 2 + .004), r * .72, seg=12); rod(group, 'zinc', c - axis * (wide / 2 + .014), c + axis * (wide / 2 + .014), r * .34, seg=6)

def fillet(group, a, b, r):
    """ The weld around a tube, a little uneven """
    lathe(group, 'steel', a, b, ((0, r), (.3, r * 1.09), (.7, r * 1.07), (1, r)), 14)

# ---- An axle, seen from its middle. "way" is 1 for the front
def axle(car, way):
    c, group = CARS[car], 'front' if way > 0 else 'rear'; x, y, d = c['axle'] * way, c['track'], c['diff']; big = .115 if c['arms'] == 'radius' else .108; end = y - .235
    # Tubes, thicker where they go into the housing
    for s in (1, -1):
        lathe(group, 'satin', (x, d + s * .07, R), (x, s * end, R), ((0, .062), (.12, .06), (.2, .043), (.93, .043), (1, .047)), 18); fillet(group, (x, d + s * .135, R), (x, d + s * .155, R), .05)
        # The end: a flange with the bearings of the steering, or the bearing of the wheel
        rod(group, 'cast', (x, s * (end - .012), R), (x, s * (end + .02), R), .066, seg=18, bevel=.004); ring(group, (x, s * (end - .012), R), (0, -s, 0), .053, 8, .0055)
    # The housing: a pear lying on its side, with ribs, and the cover with its bolts
    lathe(group, 'cast', (x - way * .085, d, R - .004), (x + way * .105, d, R - .004), ((0, .06), (.12, big * .92), (.4, big), (.62, big * .96), (.82, big * .7), (1, big * .42)), 26)
    cover = x + way * .09 if way > 0 else x - .09; out = 1 if way > 0 else -1
    lathe(group, 'cast', (cover - out * .012, d, R - .004), (cover + out * .045, d, R - .004), ((0, big * 1.06), (.2, big * 1.06), (.24, big * .9), (.62, big * .78), (.9, big * .45), (1, big * .2)), 22); ring(group, (cover - out * .001, d, R - .004), (out, 0, 0), big * .985, 12, .0065)
    rod(group, 'zinc', (cover + out * .036, d, R - .03), (cover + out * .05, d, R - .03), .012, seg=4); rod(group, 'grease', (cover + out * .012, d - .01, R - big * .8), (cover + out * .03, d + .006, R - big * .99), .016, .006, 8)
    for a in (-.6, 0, .6): box(group, 'cast', (x, d + math.sin(a) * big * .6, R - math.cos(a) * big * .97), (.13, .012, .022), .004, (a, 0, 0))
    # The nose for the shaft
    nose = x - way * .085; tip = nose - way * .115; lathe(group, 'cast', (nose + way * .02, d, R + .012), (tip, d, R + .02), ((0, .07), (.35, .056), (.7, .044), (1, .047)), 18); rod(group, 'steel', (tip, d, R + .02), (tip - way * .018, d, R + .02), .05, seg=18, bevel=.003); ring(group, (tip - way * .0, d, R + .02), (way, 0, 0), .039, 4, .006)
    # Breather, and the hard line of the brakes with its clips and the block where the hose comes in
    pipe(group, 'line', ((x - way * .03, d + .05, R + .11), (x - way * .035, d + .16, R + .058), (x - way * .03, .3, R + .052), (x - way * .03, end - .03, R + .05), (x - way * .02, end + .02, R + .085)), .0042, 6); pipe(group, 'line', ((x - way * .03, d + .03, R + .11), (x - way * .035, d - .15, R + .058), (x - way * .03, -.3, R + .052), (x - way * .03, -end + .03, R + .05), (x - way * .02, -end - .02, R + .085)), .0042, 6)
    box(group, 'steel', (x - way * .03, d + .04, R + .112), (.026, .034, .02), .003); rod(group, 'boot', (x + way * .02, d - .05, R + .1), (x + way * .02, d - .05, R + .135), .008, seg=8)
    for s in (-1, 1):
        for q in (.26, .4): box(group, 'zinc', (x - way * .03, s * q, R + .047), (.014, .008, .014), .002)
    links(car, way, group)

def links(car, way, group):
    c = CARS[car]; x = c['axle'] * way; places = SPOTS[car]
    kind = c['arms'] if way > 0 else c['rear']
    if kind != 'leaves':
        for s in (1, -1):
            y = s * c['coil']; z = c['seat']
            # Where the spring stands: a dish on a bracket around the tube
            lathe(group, 'satin', (x, y, z - .022), (x, y, z + .012), ((0, .05), (.25, .088), (.7, .09), (1, .083)), 18); box(group, 'satin', (x, y, (z + R) / 2), (.05, .085, z - R), .006); rod(group, 'boot', (x, y, z + .01), (x, y, z + .075), .028, .019, 10)
    d = places['damper' + ('F' if way > 0 else 'R')]
    for s in (1, -1):
        p = Vector((d[1][0], s * d[1][1], d[1][2])); box(group, 'satin', ((p.x + x) / 2, p.y, (p.z + R) / 2 - .012), (abs(p.x - x) + .03, .012, .05), .004, (0, 0, 0)); box(group, 'satin', ((p.x + x) / 2, p.y - s * .045, (p.z + R) / 2 - .012), (abs(p.x - x) + .03, .012, .05), .004)
    for name, on in (('low', way), ('high', way), ('radius', 1)):
        key = name + ('F' if way > 0 else 'R')
        if key not in places or (name == 'radius' and way < 0): continue
        for s in (1, -1):
            p = Vector((places[key][1][0], s * places[key][1][1], places[key][1][2]))
            for q in (-.036, .036): plate(group, 'satin', [(p.x + a, p.y + q - .004, z) for a, z in ((-.035, p.z - .032), (.035, p.z - .032), (.042, R + .02), (-.042, R + .02))] if p.z < R else [(p.x + a, p.y + q - .004, z) for a, z in ((-.045, R), (.045, R), (.03, p.z + .032), (-.03, p.z + .032))], .008, .002)
    key = 'track' + ('F' if way > 0 else 'R')
    if key in places:
        p = Vector(places[key][1]); s = 1 if p.y > 0 else -1; plate(group, 'satin', [(p.x - .028, p.y + a, z) for a, z in ((-.05, R), (.05, R), (.03, p.z + .03), (-.03, p.z + .03))], .008, .002); box(group, 'satin', ((p.x + x) / 2, p.y, R + .03), (abs(p.x - x), .05, .014), .003)
    if kind == 'leaves':
        for s in (1, -1):
            y = s * places['leaf']
            box(group, 'satin', (x, y, R + .005), (.12, .075, .03), .004); box(group, 'satin', (x, y, R - .052), (.15, .085, .014), .003)
            for a in (-.052, .052): pipe('soft', 'zinc', ((x + a, y - .038, R - .075), (x + a, y - .038, R + .05), (x + a, y - .032, R + .088), (x + a, y + .032, R + .088), (x + a, y + .038, R + .05), (x + a, y + .038, R - .075)), .0075, 7, 2); bolt(group, (x + a, y - .038, R - .06), (0, 0, -1), .012); bolt(group, (x + a, y + .038, R - .06), (0, 0, -1), .012)

# ---- What hangs where: [ on the frame, on the axle or the hub ], y for the left side, mirrored for the right unless it is one of a kind
def spots(car):
    c = CARS[car]; x, rail, low = c['axle'], c['rail'], c['low']; arm = c['track'] - .165; out = {'axle': x, 'diff': c['diff'], 'arm': arm}
    side = c['coil'] - .01
    out['damperF'] = [[x - .15, side - .03, c['top'] + .01], [x - .115, side - .01, R + .03]]
    if c['rear'] == 'links': out['damperR'] = [[-x - .17, side - .03, c['top'] + .01], [-x - .12, side - .01, R + .03]]
    else: out['damperR'] = [[-x + .2, .32, low + .22], [-x + .075, .44, R - .015]]; out['leaf'] = .4
    ends = ('F', 'R') if c['rear'] == 'links' else ('F',)
    for e in ends:
        w = 1 if e == 'F' else -1
        out['coil' + e] = [w * x, c['coil'], c['seat'] + .012, c['top']]
        if c['arms'] == 'links': out['low' + e] = [[w * .47, rail + .005, low - .075], [w * (x - .012), c['coil'] - .02, R - .062]]; out['high' + e] = [[w * .56, rail - .13, low - .005], [w * (x - .02), rail - .2 if e == 'F' else rail - .24, R + .115]]
        out['track' + e] = [[w * (x + .11), rail - .015, low - .025], [w * (x + .11), -(c['coil'] - .085), R + .062]]
    if c['arms'] == 'radius': out['radiusF'] = [[.42, rail, low - .02], [x - .02, rail, R - .03]]
    # The ends of the long rod sit inside the rim: a wheel turns around its own middle here, and there they stay as far apart
    # The box of the steering on the left rail, its arm pulls the right wheel. The long rod ties both wheels together
    out['drag'] = [[x + .2, rail - .07, low - .075], [x + .145, -arm + .03, R + .012]]; out['tie'] = [[x - .15 if c['arms'] == 'radius' else x + .165, arm, R - .028], [x - .15 if c['arms'] == 'radius' else x + .165, -arm, R - .028]]
    # Shafts: from the transfer case to the nose of each axle
    out['shaftF'] = [[.16, c['diff'] * .9, .62 if c['floor'] > .6 else .53], [x - .222, c['diff'], R + .02]]; out['shaftR'] = [[-.2, c['diff'] * .9, .62 if c['floor'] > .6 else .53], [-x + .222, c['diff'], R + .02]]
    return out

def arms(car):
    """ Bars that hang between two points. Each lies along +x from its first eye, as long as at rest """
    places = SPOTS[car]
    def span(key): a, b = places[key]; return (Vector(b) - Vector(a)).length
    for key in places:
        if key[:-1] in ('low', 'high'):
            n = span(key); thick = .024 if key.startswith('low') else .02; lathe(key, 'satin', (.03, 0, 0), (n - .03, 0, 0), ((0, thick * .8), (.04, thick), (.96, thick), (1, thick * .8)), 14); rod(key, 'zinc', (n * .9, 0, 0), (n * .9 + .022, 0, 0), thick * 1.35, seg=6)
            for q in (0, n): eye(key, (q, 0, 0), (0, 1, 0), .033, .056)
        elif key[:-1] == 'track':
            n = span(key); pipe(key, 'satin', ((.02, 0, 0), (n * .38, 0, .002), (n * .5, 0, .035), (n * .64, 0, .035), (n * .76, 0, .002), (n - .02, 0, 0)), .017, 12); [eye(key, (q, 0, 0), (0, 1, 0), .027, .045) for q in (0, n)]
        elif key == 'radiusF':
            n = span(key); plate(key, 'satin', [(.02, -.018, -.028), (n * .45, -.018, -.04), (n + .09, -.018, -.045), (n + .11, -.018, .035), (n - .12, -.018, .05), (.02, -.018, .028)], .036, .008); eye(key, (0, 0, 0), (0, 1, 0), .04, .07); [eye(key, (n + q, 0, .0), (0, 1, 0), .03, .06) for q in (-.055, .065)]; [rod(key, 'grease', (n * t, .018, 0), (n * t, .0195, 0), .017, seg=10) for t in (.3, .45, .6)]
        elif key in ('drag', 'tie'):
            n = span(key); rod(key, 'steel' if key == 'tie' else 'satin', (.03, 0, 0), (n - .03, 0, 0), .0155, seg=12)
            for q, w in ((0, 1), (n, -1)):
                lathe(key, 'zinc', (q + w * .02, 0, 0), (q + w * .1, 0, 0), ((0, .011), (.15, .0205), (.9, .0205), (1, .016)), 6 if key == 'tie' else 12); lathe(key, 'cast', (q, 0, -.022), (q, 0, .02), ((0, .012), (.2, .021), (.75, .022), (1, .014)), 12); lathe(key, 'boot', (q, 0, .016), (q, 0, .036), ((0, .02), (.5, .016), (1, .0085)), 10); rod(key, 'zinc', (q, 0, .034), (q, 0, .062), .0075, seg=6)
        elif key[:-1] == 'damper':
            n = span(key); body = n * .6; r = .032 if car != 'ridge' else .036; name = 'sleeve' + key[-1]; stick = 'stick' + key[-1]
            # From the axle up, and what slides in it from the frame down
            lathe(name, 'damper', (.028, 0, 0), (body, 0, 0), ((0, r * .55), (.03, r), (.93, r), (.96, r * 1.1), (1, r * 1.05)), 18); eye(name, (0, 0, 0), (0, 1, 0), .024, .042); rod(name, 'mark', (body * .55, 0, 0), (body * .72, 0, 0), r * 1.012, seg=18)
            if car in ('ridge', 'runner'): rod(name, 'damper', (body * .1, 0, r * 1.75), (body * .62, 0, r * 1.75), r * .68, seg=14, bevel=.004); rod(name, 'zinc', (body * .3, 0, r), (body * .3, 0, r * 1.3), r * .3, seg=8)
            eye(stick, (0, 0, 0), (0, 1, 0), .024, .042); rod(stick, 'bright', (.02, 0, 0), (n * .72, 0, 0), r * .38, seg=12); lathe(stick, 'sleeve', (.026, 0, 0), (.085, 0, 0), ((0, r * .6), (.2, r * 1.16), (1, r * 1.16)), 16)
        elif key[:-1] == 'shaft':
            n = span(key); r = .031; lathe(key, 'satin', (.07, 0, 0), (n - .055, 0, 0), ((0, .022), (.02, r), (.97, r), (1, .024)), 16); lathe(key, 'zinc', (.055, 0, 0), (.15, 0, 0), ((0, .025), (.1, .037), (.8, .037), (1, .034)), 14); box(key, 'steel', (n * .55, 0, r), (.05, .022, .006), .001); rod(key, 'mark', (n * .7, 0, 0), (n * .7 + .012, 0, 0), r * 1.02, seg=16)
            for q, w in ((0, 1), (n, -1)):
                rod(key, 'steel', (q, 0, 0), (q + w * .014, 0, 0), .046, seg=14, bevel=.002)
                for a in (-1, 1): box(key, 'cast', (q + w * .03, a * .031, 0), (.036, .012, .034), .004); box(key, 'cast', (q + w * .052, 0, a * .031), (.036, .034, .012), .004); rod(key, 'zinc', (q + w * .038, a * .02, 0), (q + w * .038, a * .043, 0), .014, seg=10); rod(key, 'zinc', (q + w * .044, 0, a * .02), (q + w * .044, 0, a * .043), .014, seg=10)
        elif key[:-1] == 'coil':
            # From its foot upwards. The game brings its turns together, the wire stays as thick as it is
            _, _, a, b = places[key]; c = CARS[car]; n = b - a; wire, r = .0105 if car != 's70' else .0115, .066; turns = c['turns']; seg = turns * 18; bm = bmesh.new(); rings = []
            for i in range(seg + 1):
                t = i / seg * turns * math.tau; h = i / seg * (n - wire * 2) + wire; m = Vector((math.cos(t) * r, math.sin(t) * r, h)); out = Vector((math.cos(t), math.sin(t), 0)); rings.append([bm.verts.new(m + (out * math.cos(k * math.tau / 7) + Vector((0, 0, 1)) * math.sin(k * math.tau / 7)) * wire) for k in range(7)])
            for p, q in zip(rings, rings[1:]):
                for k in range(7): bm.faces.new((p[k], q[k], q[(k + 1) % 7], p[(k + 1) % 7]))
            bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); keep(mesh(bm), key, 'spring')

def hub(car):
    """ The left front: from the middle of the tyre inwards. It steers and doesn't roll. The disc rolls """
    c = CARS[car]; g = 'knuckle'; inner = -.235; arm = SPOTS[car]['arm'] - c['track']; tie = SPOTS[car]['tie'][0]; dx = tie[0] - c['axle']
    # The ball of the axle in its cup, two swivels, the upright
    lathe(g, 'steel', (0, inner - .02, 0), (0, inner + .055, 0), ((0, .046), (.25, .07), (.6, .082), (1, .083)), 20); lathe(g, 'cast', (0, inner + .03, 0), (0, inner + .1, 0), ((0, .09), (.2, .096), (.8, .09), (1, .06)), 20); ring(g, (0, inner + .03, 0), (0, -1, 0), .086, 8, .0055)
    for s in (1, -1): rod(g, 'cast', (0, inner + .045, s * .07), (0, inner + .045, s * .112), .032, .028, 14, .003); ring(g, (0, inner + .045, s * .112), (0, 0, s), .019, 4, .005)
    rod(g, 'cast', (0, inner + .09, 0), (0, -.06, 0), .052, seg=16)
    # The arm to the long rod, and up here the one of the drag link
    w = 1 if dx > 0 else -1; plate(g, 'cast', [(w * .04, inner + .02, -.03), (w * .04, inner + .085, -.03), (dx + w * .02, arm + .022, -.03), (dx + w * .02, arm - .022, -.03)], .02, .004); plate(g, 'cast', [(.04, inner + .02, .012), (.04, inner + .085, .012), (.165, arm - .012, .012), (.165, arm - .052, .012)], .018, .004)
    # Caliper with its hose fitting, and the shield behind the disc
    for q in (-.112, -.052): box(g, 'caliper', (-.118, q, .068), (.075, .032, .115), .008, (0, .5, 0))
    box(g, 'caliper', (-.142, -.082, .083), (.03, .07, .1), .006, (0, .5, 0)); bolt(g, (-.13, -.128, .05), (0, -1, 0), .009); bolt(g, (-.105, -.128, .1), (0, -1, 0), .009); rod(g, 'line', (-.09, -.12, .115), (-.06, -.17, .13), .006, seg=8)
    # The rear one has no steering: the bearing, the same brake, a cable for the hand
    g = 'bearing'; rod(g, 'cast', (0, inner, 0), (0, -.06, 0), .058, seg=18, bevel=.004); plate(g, 'satin', [(math.cos(a) * .155, -.105, math.sin(a) * .155) for a in np.linspace(-2.4, 2.4, 14)], .004, 0)
    for q in (-.112, -.052): box(g, 'caliper', (-.118, q, .068), (.07, .03, .1), .008, (0, .5, 0))
    box(g, 'caliper', (-.14, -.082, .08), (.028, .068, .088), .006, (0, .5, 0)); pipe(g, 'loom', ((-.1, -.12, .11), (-.05, -.18, .1), (0, -.22, .07)), .0065, 6)
    g = 'disc'
    for q in (-.092, -.074): rod(g, 'disc', (0, q - .0035, 0), (0, q + .0035, 0), .162, seg=36)
    rod(g, 'rust', (0, -.0885, 0), (0, -.0775, 0), .154, seg=28); lathe(g, 'rust', (0, -.1, 0), (0, -.02, 0), ((0, .072), (.1, .08), (.9, .078), (1, .06)), 20)
    for k in range(18): a = k * math.tau / 18; q = .105 + (k % 3) * .02; rod(g, 'grease', (math.cos(a) * q, -.0962, math.sin(a) * q), (math.cos(a) * q, -.0954, math.sin(a) * q), .0052, seg=6)
    ring(g, (0, -.1, 0), (0, -1, 0), .052, 6, .009)

def pitman(car):
    """ The arm below the steering box, from its shaft: swings with the wheels """
    g = 'pitman'; plate(g, 'cast', [(-.026, -.03, .04), (-.026, .03, .04), (.16, .019, .04), (.16, -.019, .04)], .02, .004); rod(g, 'cast', (0, 0, .03), (0, 0, .075), .034, seg=14, bevel=.003); rod(g, 'zinc', (0, 0, .015), (0, 0, .03), .02, seg=6)

def fixed(car):
    c = CARS[car]; g = 'fixed'; x, rail, low, floor = c['axle'], c['rail'], c['low'], c['floor']; places = SPOTS[car]; base = min(low, floor) - .01; tz = places['shaftF'][0][2]; d = c['diff'] * .9
    # Gearbox and transfer case: a box of ribs, with the two flanges of the shafts
    lathe(g, 'alu', (.95, 0, base + .03), (.24, d * .5, tz + .03), ((0, .15), (.25, .15), (.3, .115), (.75, .095), (1, .085)), 20); lathe(g, 'alu', (.16, d, tz + .0), (-.2, d, tz), ((0, .046), (.06, .05), (.1, .088), (.4, .1), (.72, .092), (.9, .05), (1, .046)), 20); box(g, 'alu', (0, d * .4, tz + .035), (.2, .2 + abs(d), .13), .02)
    for q in (-.09, -.03, .03, .09): box(g, 'alu', (q, d * .4, tz - .028), (.012, .17, .02), .003)
    ring(g, (.105, d, tz), (1, 0, 0), .078, 8, .006); ring(g, (-.15, d, tz), (-1, 0, 0), .078, 8, .006); rod(g, 'zinc', (.02, d * .4 + .06, tz - .03), (.02, d * .4 + .06, tz - .046), .014, seg=4)
    # The oil pan behind the front axle, with its plug
    box(g, 'satin', (.88, .02, base + .055), (.3, .22, .09), .022); rod(g, 'zinc', (.74, .06, base + .03), (.71, .06, base + .025), .011, seg=6); [bolt(g, (.75 + k * .052, s * .11 + .02, base + .1), (0, 0, -1), .006, washer=False) for k in range(6) for s in (1, -1)]
    # Cross members, bolted to the rails, and the brackets of everything that moves
    for q, deep in ((.3, .045), (-.42, .045)):
        pipe(g, 'chassis', ((q, -rail, low + .02), (q, -rail * .72, low - .02), (q, -.12, base - deep), (q, .12, base - deep), (q, rail * .72, low - .02), (q, rail, low + .02)), .021, 10)
        for s in (1, -1): box(g, 'chassis', (q, s * rail, low - .004), (.09, .1, .01), .002); [bolt(g, (q + a, s * rail + b, low - .009), (0, 0, -1), .008) for a in (-.03, .03) for b in (-.032, .032)]
    for e, w in (('F', 1), ('R', -1)):
        if 'coil' + e in places:
            _, y, _, top = places['coil' + e]
            for s in (1, -1): lathe(g, 'chassis', (w * x, s * y, top + .035), (w * x, s * y, top - .03), ((0, .05), (.15, .086), (.5, .09), (1, .09)), 18); plate(g, 'chassis', [(w * x - .085, s * (rail + .04), low + .02), (w * x + .085, s * (rail + .04), low + .02), (w * x + .055, s * (y - .06), top), (w * x - .055, s * (y - .06), top)], .01, .002); box(g, 'chassis', (w * x, s * (y + rail) / 2, top + .02), (.12, abs(y - rail) + .1, .02), .004); rod(g, 'boot', (w * x + .1, s * rail, low), (w * x + .1, s * rail, low - .055), .026, .017, 10)
        p, q = places['damper' + e]
        for s in (1, -1): box(g, 'chassis', (p[0], s * (p[1] + rail - .02) / 2, p[2] + .012), (.05, abs(p[1] - rail) + .06, .05), .005)
        for key in ('low' + e, 'high' + e, 'radius' + e):
            if key in places:
                p = places[key][0]
                for s in (1, -1):
                    for t in (-.04, .04): plate(g, 'chassis', [(p[0] + a, s * p[1] + t - .004, z) for a, z in ((-.06, low + .03), (.06, low + .03), (.034, p[2] - .035), (-.034, p[2] - .035))], .008, .002)
                    if key.startswith('high'): box(g, 'chassis', (p[0], s * (p[1] + rail) / 2, low + .02), (.1, rail - p[1] + .06, .03), .004)
        if 'track' + e in places: p = places['track' + e][0]; box(g, 'chassis', (p[0], p[1], (p[2] + low) / 2 + .02), (.022, .07, .1), .004); box(g, 'chassis', (p[0] + .045 * w, p[1], (p[2] + low) / 2 + .02), (.012, .06, .08), .003)
    # The steering box, its arm and the shaft down to it
    p = places['drag'][0]; box(g, 'cast', (p[0], rail - .035, low + .06), (.13, .085, .13), .014); rod(g, 'cast', (p[0] - .14, p[1], low + .01), (p[0] - .14, p[1], p[2] + .06), .024, seg=12); lathe(g, 'cast', (p[0], rail - .04, low + .115), (p[0], rail - .04, low + .15), ((0, .05), (1, .04)), 14); ring(g, (p[0], rail - .04, low + .125), (0, 0, 1), .04, 4, .006); pipe(g, 'steel', ((p[0] - .06, rail - .035, low + .09), (p[0] - .3, rail + .06, low + .2), (p[0] - .52, rail + .08, low + .32)), .011, 8)
    # Exhaust: down from the engine, a box, over the rear axle and out at the side. Hung in rubber
    s = -c['tank']; y = s * (rail - .13); h = base - .035
    pipe(g, 'hot', ((.98, y * .8, base + .09), (.86, y, h + .02), (.62, y, h), (.2, y * 1.06, h)), .024, 12, 4); pipe(g, 'pipe', ((.2, y * 1.06, h), (-.1, y * 1.06, h), (-.3, y * 1.06, h)), .023, 12, 2); lathe(g, 'pipe', (-.3, y * 1.06, h), (-.72, y * 1.06, h), ((0, .024), (.05, .062), (.12, .067), (.88, .067), (.95, .062), (1, .024)), 20); pipe(g, 'pipe', ((-.72, y * 1.06, h), (-.86, y * 1.04, h + .03), (-1.02, y * .9, low + .14), (-1.35, y * .8, low + .2), (-1.62, y * .95, low + .06), (-1.95, y * 1.5, low - .02), (-2.0, y * 2.05, low - .02)), .022, 12, 4)
    for q in (.2, -.3): lathe(g, 'zinc', (q - .014, y * 1.06, h), (q + .014, y * 1.06, h), ((0, .031), (1, .031)), 14); bolt(g, (q, y * 1.06 - s * .03, h - .01), (0, -s, 0), .007)
    for q in (.0, -.76): rod(g, 'zinc', (q, y * 1.06, h + .02), (q, y * 1.06 + s * .05, h + .07), .004, seg=6); box(g, 'boot', (q, y * 1.06 + s * .055, h + .08), (.03, .014, .04), .004)
    # The tank with its straps, on the other side
    t = c['tank']; box(g, 'tank', (-.12, t * (rail - .115), base - .012), (.52, .2, .13), .025)
    for q in (-.28, .04): box(g, 'zinc', (q, t * (rail - .115), base - .0795), (.028, .205, .003), .001); box(g, 'zinc', (q, t * (rail - .012), base - .012), (.028, .003, .13), .001); bolt(g, (q, t * (rail - .115), base - .081), (0, 0, -1), .008)
    # Lines along the left rail: brakes, fuel, the loom in its sleeve, with clips
    for i, (stuff, r) in enumerate((('line', .0045), ('line', .0045), ('steel', .006), ('loom', .009))): q = rail - .062 - i * .016; pipe(g, stuff, ((x - .1, q, low + .05), (.9, q, low + .012), (.4, q, low + .01), (-.4, q, low + .01), (-.95, q, low + .012), (-x + .1, q, low + .06)), r, 6, 2)
    for k in range(6): box(g, 'boot', (.8 - k * .33, rail - .085, low + .008), (.016, .075, .022), .003)
    # Plates: under the engine with its slots, and one below the transfer case. Bare where stones went along
    a, b = x + .62 if car != 'runner' else x + .55, x + .22; z0, z1 = low + .03, base - .055
    plate(g, 'plate', [(a, -.3, z0), (a, .3, z0), (b, .33, z1 + .03), (b, -.33, z1 + .03)], .007, .002)
    for q in (-.18, -.06, .06, .18): m = (a + b) / 2; k = (z0 + z1 + .03) / 2; tilt = math.atan2(z0 - z1 - .03, a - b); box(g, 'loom', (m, q, k - .0022), (.12, .03, .006), .002, (0, -tilt, 0))
    for s in (1, -1): bolt(g, (a - .03, s * .25, z0 - .012), (0, 0, -1), .011); bolt(g, (b + .03, s * .28, z1 + .035), (0, 0, -1), .011)
    z = min(base, tz) - .105; plate(g, 'plate', [(.27, -.2, z + .035), (.27, .2, z + .035), (.2, .2, z), (.2, -.2, z)], .006, .001); plate(g, 'plate', [(.2, -.2, z), (.2, .2, z), (-.3, .2, z), (-.3, -.2, z)], .006, .001); plate(g, 'plate', [(-.3, -.2, z), (-.3, .2, z), (-.42, .2, z + .045), (-.42, -.2, z + .045)], .006, .001)
    for i, q in enumerate((-.13, -.02, .09, .15)): box(g, 'bright', (.0 - i * .04, q, z - .0005), (.3 - i * .05, .006 + i * .003, .0016), 0)
    for q in (.17, -.27): [bolt(g, (q, s * .175, z), (0, 0, -1), .011) for s in (1, -1)]
    if c['rear'] == 'leaves':
        # Where the leaves hang: fixed in front, on a swinging shackle at the back
        y = places['leaf']
        for s in (1, -1):
            for t in (-.035, .035): plate(g, 'chassis', [(-.62 + a, s * y + t - .004, z) for a, z in ((-.06, low + .06), (.06, low + .06), (.04, .665), (-.04, .665))], .008, .002)
            box(g, 'chassis', (-2.08, s * y, low + .09), (.1, .06, .07), .005); bolt(g, (-.62, s * (y + .045), .7), (0, s, 0), .013); rod(g, 'boot', (-x, s * rail, low + .05), (-x, s * rail, low - .03), .028, .018, 10)
    for s in (1, -1):
        # Bodies stand on rubber
        for q in (.62, -.08, -.78): rod(g, 'rubber', (q, s * (rail + .085), low + .1), (q, s * (rail + .085), low + .06), .032, seg=14); rod(g, 'zinc', (q, s * (rail + .085), low + .06), (q, s * (rail + .085), low + .045), .014, seg=6); box(g, 'chassis', (q, s * (rail + .055), low + .045), (.08, .1, .012), .003)

def soft(car):
    """ What reaches from the frame to an axle and bends: hoses, breathers, and the leaves of a spring """
    c = CARS[car]; g = 'soft'; x, rail, low = c['axle'], c['rail'], c['low']; d = c['diff']
    for w in (1, -1): pipe(g, 'boot', ((w * (x - .1), rail - .09, low + .05), (w * (x - .02), rail - .15, low - .02), (w * (x - .0), d + .16, R + .19), (w * (x - .03), d + .045, R + .125)), .0085, 8, 4); pipe(g, 'boot', ((w * (x + .06), rail - .12, low + .08), (w * (x + .05), d - .0, low + .04), (w * (x + .02), d - .05, R + .13)), .006, 6, 3)
    if c['rear'] == 'leaves':
        # Four leaves: each shorter than the one above. They bow with the axle: see getAxlePosition()
        y = SPOTS[car]['leaf']; ends = (-.62, -2.04); mid = -x
        def height(q, k): t = (q - mid) / ((ends[0] - mid) if q > mid else (mid - ends[1])); return R + .032 + k * .0145 + (.7 - R - .06) * t * t
        for s in (1, -1):
            for k, part in enumerate((.42, .64, .84, 1)):
                bm = bmesh.new(); rows = []
                for i in range(25):
                    t = i / 24 * 2 - 1; q = mid + (t * part * (ends[0] - mid) if t > 0 else t * part * (mid - ends[1])); z = height(q, k); wide = .034 * (1 if abs(t) < .94 or k == 3 else .7); rows.append([bm.verts.new((q, s * y + a * wide, z + b * .006)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
                for a, b in zip(rows, rows[1:]):
                    for i in range(4): bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
                bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); keep(mesh(bm), g, 'leaf', smooth=.3)
            for q in (-.95, -1.72): box(g, 'zinc', (q, s * y, height(q, 2)), (.022, .08, .058), .003)
            for q in ends: rod(g, 'satin', (q, s * y - .037, height(q, 3) + .008), (q, s * y + .037, height(q, 3) + .008), .026, seg=14); rod(g, 'zinc', (q, s * y - .055, height(q, 3) + .008), (q, s * y + .055, height(q, 3) + .008), .011, seg=6)
            for t in (-.046, .046): box(g, 'satin', (ends[1] - .02, s * y + t, height(ends[1], 3) + .05), (.03, .009, .13), .003, (0, .3, 0))

# ---- Together
def soups():
    names = list(STUFF); out = {}; depth = bpy.context.evaluated_depsgraph_get()
    for o in objects:
        m = bpy.data.meshes.new_from_object(o.evaluated_get(depth)); m.shade_smooth(); m.set_sharp_from_angle(angle=o['smooth']); m.calc_loop_triangles(); n = len(m.loop_triangles); co = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', co); co = co.reshape(-1, 3); v = np.empty(n * 3, int); m.loop_triangles.foreach_get('vertices', v); l = np.empty(n * 3, int); m.loop_triangles.foreach_get('loops', l); q = np.empty(len(m.loops) * 3); m.corner_normals.foreach_get('vector', q)
        w = np.array(o.matrix_world); out.setdefault(o['group'], []).append((co[v].reshape(-1, 3, 3) @ w[:3, :3].T + w[:3, 3], q.reshape(-1, 3)[l].reshape(-1, 3, 3), np.full(n, names.index(o['stuff']))))
    return {k: tuple(np.concatenate([a[i] for a in v]) for i in range(3)) for k, v in out.items()}

def build(car):
    bpy.ops.wm.read_factory_settings(use_empty=True); objects.clear(); c = CARS[car]
    STUFF.update(spring=c['spring'], damper=c['damper'], sleeve=(c['sleeve'], .6, .1), plate=(c['plate'], .55, .7))
    axle(car, 1); axle(car, -1); arms(car); hub(car); pitman(car); fixed(car); soft(car); return soups()

def write(car, meshes, folder):
    cars.L = 1; cars.MATS = {k: (v[0], 0, v[1], v[2], 0) for k, v in STUFF.items()}
    whole = {k: v for k, v in meshes.items() if k in ('fixed', 'front', 'rear', 'soft')}; rest = {k: v for k, v in meshes.items() if k not in whole}
    # Everything below is in the shade of the floor above it: no light comes from there
    roof = [np.array([[[-2.3, -.8, c], [2.3, -.8, c], [2.3, .8, c]], [[-2.3, -.8, c], [2.3, .8, c], [-2.3, .8, c]]], float) for c in (CARS[car]['low'] + .16,)]
    shades = cars.shade(whole, roof, .008, 0); shades = {k: .35 + .65 * v for k, v in shades.items()} | {k: .45 + .55 * v for k, v in cars.shade(rest, [], .006).items()} if len(rest) == 0 else {k: .35 + .65 * v for k, v in shades.items()} | {k: .5 + .5 * cars.shade({k: v}, [], .006)[k] for k, v in rest.items()}
    os.makedirs(folder, exist_ok=True); cars.write(f'{folder}/{car}.glb', meshes, shades)

if __name__ == '__main__':
    args = sys.argv[1:]; at = lambda word: args[args.index(word) + 1] if word in args else None; names = [a for a in args if a in CARS] or list(CARS); SPOTS = {k: spots(k) for k in CARS}
    for car in names:
        meshes = build(car); print(car, {k: len(v[0]) for k, v in meshes.items()}, sum(len(v[0]) for v in meshes.values()))
        if at('--blend'):
            sets = {}
            for o in objects:
                s = sets.get(o['group']) or sets.setdefault(o['group'], bpy.data.collections.new(o['group']))
                if s.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(s)
                bpy.context.scene.collection.objects.unlink(o); s.objects.link(o); m = bpy.data.materials.get(o['stuff']) or bpy.data.materials.new(o['stuff']); m.diffuse_color = (*((int(STUFF[o['stuff']][0][i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)), 1); o.data.materials.append(m); o.name = f"{o['group']}.{o['stuff']}"
            os.makedirs(at('--blend'), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"{at('--blend')}/underbody-{car}.blend"))
        write(car, meshes, at('--to') or f'{cars.ROOT}/world/vehicle/under')
    flip = lambda p: [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]
    data = {car: {k: v if not isinstance(v, list) else [round(q, 4) for q in v] if k.startswith('coil') else [flip(v[0]), flip(v[1])] for k, v in s.items()} for car, s in SPOTS.items()}
    json.dump(data, open(f'{cars.ROOT}/folio/sources/data/underbody.json', 'w'), indent=1); print('sources/data/underbody.json')
