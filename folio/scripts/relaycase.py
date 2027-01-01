"""
The battery of the relay in Japan, in its expedition case, made in Blender: shell and lid with their seal, rubber corners, latches, hinges,
handles and labels. With it what ties it down in a car: the ratchet of a strap and the ring it is hooked to.
    python folio/scripts/relaycase.py [--blend folder] [--preview file.png]
Needs Blender 4 or later as a module (pip install bpy). Writes world/japan/relaycase.glb: "case", "ratchet" and "ring".

Metres. The case is 0.78 long (x), 0.5 deep (y) and stands on z = 0, its front with the latches looks along -y. The ratchet lies on a strap that
runs along x, the ring stands on z = 0 and holds a strap that leaves it along +z. The straps are made in the game, for each car: data/relaycase.js
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cars, underbody as u

#         colour, gloss, metal
u.STUFF.clear(); u.STUFF.update({
    'blue': ('#1a58b4', .5, 0), 'deep': ('#154a9a', .46, 0), 'rubber': ('#1b1c1f', .2, 0), 'seal': ('#0e0f11', .3, 0), 'steel': ('#9ea4a9', .72, .85), 'zinc': ('#85898d', .6, .7), 'pin': ('#d5d9dc', .85, .9), 'black': ('#222428', .4, .1),
    'strap': ('#f07a18', .14, 0), 'seam': ('#b9540c', .12, 0), 'white': ('#eeebe0', .45, 0), 'ink': ('#1a1c20', .35, 0), 'yellow': ('#f2bf1d', .45, 0), 'red': ('#c5301f', .5, 0), 'scuff': ('#5f8ecb', .18, 0), 'worn': ('#3d3f43', .15, 0)
})
rod, box, pipe, bolt = u.rod, u.box, u.pipe, u.bolt
SIDES = ((0, -1), (0, 1), (-1, 0), (1, 0))

def shell(g, stuff, c, size, edge, deep, top=False):
    """ A moulded box: every side is a panel that lies a little deeper than its frame, and all edges are round """
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*size, 1)), verts=bm.verts); bm.normal_update()
    for f in [f for f in bm.faces if abs(f.normal.z) < .5 or top and f.normal.z > .5]: bmesh.ops.inset_individual(bm, faces=[f], thickness=edge, depth=0); bmesh.ops.translate(bm, verts=f.verts, vec=-f.normal * deep); bm.normal_update()
    o = u.keep(u.mesh(bm), g, stuff, .016); o.modifiers['b'].segments = 3; return o

def soft(o, n=2): o.modifiers['b'].segments = n; return o

def text(g, stuff, words, at, high, way=-1):
    """ Letters on the front (way -1) or the back (1), as thin as paint """
    curve = bpy.data.curves.new('t', 'FONT'); curve.body = words; curve.size = high * 1.4; curve.align_x = 'CENTER'; curve.align_y = 'CENTER'; curve.resolution_u = 2; o = bpy.data.objects.new('t', curve); bpy.context.scene.collection.objects.link(o)
    m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); m.transform(Matrix.Translation(at) @ Matrix.Rotation(math.pi if way > 0 else 0, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    o = bpy.data.objects.new('t', m); bpy.context.scene.collection.objects.link(o); u.keep(o, g, stuff)

def warning(g, at, r, way=-1):
    """ The yellow triangle with the flash """
    x, y, z = at; s = way; flat = lambda points, lift: [(x + a * r, y + s * lift, z + b * r) for a, b in (points if s < 0 else points[::-1])]
    u.plate(g, 'ink', flat(((-1, -.6), (1, -.6), (0, 1.13)), .0006), .0006, 0); u.plate(g, 'yellow', flat(((-.78, -.48), (.78, -.48), (0, .86)), .0014), .0006, 0)
    u.plate(g, 'ink', flat(((.14, .5), (-.26, .02), (-.03, .02), (-.16, -.38), (.26, .14), (.03, .14)), .0022), .0005, 0)

def case():
    g = 'case'
    # Two runners across: on a rack they lie on several of its bars
    for x in (-.3, .3): soft(box(g, 'rubber', (x, 0, .012), (.07, .43, .024), .006))
    shell(g, 'blue', (0, 0, .166), (.744, .464, .284), .034, .011); shell(g, 'blue', (0, 0, .4), (.748, .468, .118), .03, .007, True)
    # The lips of both halves, and the seal between them
    for z in (.3115, .3425): soft(box(g, 'deep', (0, 0, z), (.766, .486, .017), .005))
    box(g, 'seal', (0, 0, .327), (.752, .472, .016), .002)
    # Ribs in the panels, thicker below
    for s in (-1, 1):
        for x in (-.325, 0, .325) if s > 0 else (-.325, .325): box(g, 'blue', (x, s * .228, .168), (.022, .014, .24), .004)
        for y in (-.035, .035): box(g, 'blue', (s * .368, y * 5.2, .168), (.014, .02, .24), .004)
        for z in (.085, .25): box(g, 'deep', (0, .2255, z), (.62, .008, .012), .003) if s > 0 else None
    # Rubber around all eight corners, held by two bolts each
    for x in (-1, 1):
        for y in (-1, 1):
            for z, high in ((.066, .104), (.417, .092)):
                soft(box(g, 'rubber', (x * .348, y * .208, z), (.084, .084, high), .017), 3)
                for dx, dy, way in ((.34, .25, (0, y, 0)), (.39, .2, (x, 0, 0))): bolt(g, (x * dx, y * dy, z), way, .0065, washer=False)
    # Two latches in front: plate, lever, the hook over the lip of the lid
    for x in (-.15, .15):
        y = -.243; box(g, 'steel', (x, y + .004, .268), (.058, .012, .07), .003); box(g, 'steel', (x, y + .002, .378), (.05, .014, .032), .003); soft(box(g, 'black', (x, y - .009, .286), (.044, .012, .078), .004)); box(g, 'steel', (x, y - .006, .345), (.034, .008, .05), .002)
        rod(g, 'pin', (x - .027, y - .007, .32), (x + .027, y - .007, .32), .0045, seg=8); rod(g, 'pin', (x - .024, y - .005, .372), (x + .024, y - .005, .372), .0045, seg=8)
        for s in (-1, 1): bolt(g, (x + s * .021, y - .002, .242), (0, -1, 0), .0045, washer=False); bolt(g, (x + s * .019, y - .005, .388), (0, -1, 0), .0038, washer=False)
    # Three hinges behind
    for x in (-.24, 0, .24):
        for z in (.285, .37): box(g, 'steel', (x, .241, z), (.07, .007, .05), .002); [bolt(g, (x + s * .023, .2445, z), (0, 1, 0), .0045, washer=False) for s in (-1, 1)]
        for k in range(5): rod(g, 'steel' if k % 2 else 'zinc', (x - .035 + k * .014, .249, .327), (x - .022 + k * .014, .249, .327), .0075, seg=10)
    # The handle on the lid lies flat, two more hang at the ends
    for s in (-1, 1): box(g, 'steel', (s * .1, 0, .46), (.026, .052, .008), .002); rod(g, 'pin', (s * .1, -.02, .466), (s * .1, .02, .466), .0055, seg=8); [bolt(g, (s * .1, k * .02, .463), (0, 0, 1), .004, washer=False) for k in (-1, 1)]
    pipe(g, 'black', ((-.1, -.004, .467), (-.098, -.028, .468), (-.08, -.04, .469), (0, -.042, .469), (.08, -.04, .469), (.098, -.028, .468), (.1, -.004, .467)), .006, 8, 3); rod(g, 'rubber', (-.055, -.042, .4695), (.055, -.042, .4695), .0105, seg=12)
    for s in (-1, 1):
        for y in (-.05, .05): box(g, 'steel', (s * .371, y, .235), (.012, .022, .03), .003); rod(g, 'pin', (s * .38, y - .012, .235), (s * .38, y + .012, .235), .005, seg=8)
        pipe(g, 'black', ((s * .38, -.05, .235), (s * .383, -.052, .2), (s * .384, -.04, .178), (s * .384, .04, .178), (s * .383, .052, .2), (s * .38, .05, .235)), .0055, 8, 3); rod(g, 'rubber', (s * .384, -.033, .178), (s * .384, .033, .178), .009, seg=10)
    # Its own two straps, all around, with a sewn edge and a buckle
    for x in (-.258, .258):
        for y in (-.2465, .2465): box(g, 'strap', (x, y, .242), (.042, .004, .442), .0015); [box(g, 'seam', (x + s * .0165, y * 1.009, .242), (.0025, .0012, .43), 0) for s in (-1, 1)]
        for z in (.0225, .4615): box(g, 'strap', (x, 0, z), (.042, .493, .004), .0015)
        box(g, 'steel', (x, -.2505, .2), (.056, .007, .044), .002); box(g, 'strap', (x, -.2555, .2), (.04, .003, .018), 0); rod(g, 'pin', (x - .027, -.2555, .2), (x + .027, -.2555, .2), .0035, seg=8); box(g, 'strap', (x, -.2515, .152), (.04, .003, .06), .001, (.05, 0, 0))
    # What it is, in front and behind
    box(g, 'white', (0, -.2225, .13), (.2, .003, .1), .001); box(g, 'deep', (0, -.2242, .168), (.2, .0015, .024), 0); text(g, 'white', 'NEXXUS RELAY', (0, -.2254, .168), .0135); text(g, 'ink', 'BATTERY 48 V', (.026, -.2246, .138), .0125); text(g, 'ink', '120 Ah  LiFePO4', (.026, -.2246, .117), .0085); text(g, 'ink', 'KEEP UPRIGHT', (.026, -.2246, .098), .0085)
    warning(g, (-.071, -.2242, .117), .022)
    box(g, 'yellow', (-.16, .2235, .168), (.17, .003, .07), .001); text(g, 'ink', 'DANGER 48 V', (-.18, .2256, .168), .0125, 1); warning(g, (-.098, .2252, .163), .02, 1)
    box(g, 'red', (.3, -.2255, .262), (.014, .004, .014), .001)
    # Where it was pushed over stones and the edge of a truck
    r = np.random.default_rng(48)
    for k in range(26):
        x, s, a, n = r.uniform(-.22, .22), (-1, 1)[k % 2], r.uniform(-.5, .5), r.uniform(.012, .05)
        if k % 3 == 0: box(g, 'scuff', (x, r.uniform(-.17, .17), .4525), (n, .0014, .0006), 0, (0, 0, a * 3))
        elif k % 3 == 1: box(g, 'scuff', (x * 1.3, s * .2335, r.uniform(.035, .044)), (n * 1.3, .0008, .0016), 0, (0, a * .2, 0))
        else: box(g, 'scuff', (x * 1.4, s * .2435, r.choice((.3115, .3425))), (n * 1.2, .0008, .0022), 0, (0, a * .1, 0))
    for x in (-1, 1): [box(g, 'worn', (x * .391, y * .2, .055 + k * .012), (.0008, .03, .002), 0, (.4, 0, 0)) for y in (-1, 1) for k in range(3)]

def ratchet():
    g = 'ratchet'
    box(g, 'zinc', (0, 0, .004), (.1, .05, .004), .001)
    for s in (-1, 1): soft(box(g, 'zinc', (.004, s * .027, .016), (.092, .004, .026), .0015)); soft(box(g, 'steel', (.016, s * .0325, .026), (.1, .004, .02), .0015)); rod(g, 'pin', (.036, s * .024, .018), (.036, s * .038, .018), .0065, seg=8); rod(g, 'zinc', (.036, s * .029, .018), (.036, s * .0315, .018), .0165, seg=12)
    rod(g, 'strap', (.036, -.022, .018), (.036, .022, .018), .0125, seg=12); rod(g, 'steel', (-.034, -.03, .012), (-.034, .03, .012), .005, seg=8); rod(g, 'black', (.064, -.036, .03), (.064, .036, .03), .0075, seg=10); box(g, 'black', (-.008, 0, .029), (.03, .056, .005), .0015)

def ring():
    g = 'ring'
    soft(box(g, 'zinc', (0, 0, .003), (.05, .07, .006), .002)); [bolt(g, (0, s * .026, .006), (0, 0, 1), .0055, washer=False) for s in (-1, 1)]; rod(g, 'zinc', (0, -.014, .011), (0, .014, .011), .0075, seg=10)
    pipe(g, 'steel', ((0, -.018, .011), (0, -.024, .026), (0, -.014, .044), (0, .014, .044), (0, .024, .026), (0, .018, .011)), .0042, 8, 3)
    # The hook at the end of the strap, and its triangle
    pipe(g, 'pin', ((0, 0, .034), (.009, 0, .038), (.011, 0, .05), (0, 0, .06)), .0038, 7, 3); rod(g, 'pin', (0, -.026, .064), (0, .026, .064), .0038, seg=8); [rod(g, 'pin', (0, s * .026, .064), (0, 0, .054), .0035, seg=7) for s in (-1, 1)]

def main():
    args = sys.argv[1:]; at = lambda word: args[args.index(word) + 1] if word in args else None
    bpy.ops.wm.read_factory_settings(use_empty=True); u.objects.clear(); case(); ratchet(); ring(); meshes = u.soups(); print({k: len(v[0]) for k, v in meshes.items()})
    if at('--blend'):
        for o in u.objects: o.name = f"{o['group']}.{o['stuff']}"
        os.makedirs(at('--blend'), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"{at('--blend')}/relaycase.blend"))
    cars.L = 1; cars.MATS = {k: (v[0], 0, v[1], v[2], 0) for k, v in u.STUFF.items()}
    shades = {}; [shades.update({k: .35 + .65 * cars.shade({k: v}, [], .003)[k]}) for k, v in meshes.items()]
    cars.write(at('--to') or f'{cars.ROOT}/world/japan/relaycase.glb', meshes, shades)

if __name__ == '__main__': main()
