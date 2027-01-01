"""
The picture behind the opening menu: a truck of the game leaps over a rock. Made from the same models as the garage, see scripts/poster.cjs for how
they are unpacked. Rendered twice, with black and with white paint: light adds up, so every colour of the game comes out of these two exactly.

    python poster.py <unpacked> <out> <car> <white|black> <width> <samples>
"""
import math, random, sys
import bpy, numpy as np
from mathutils import Matrix, Vector

folder, out, car, paint, width, samples = sys.argv[1:7]
width, samples = int(width), int(samples)
PLACES = {'ridge': (1.316, .796), 's70': (1.328, .723), 'runner': (1.302, .793), 's79': (1.328, .721)}
RADIUS = .46

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cycles = scene.cycles
cycles.device, cycles.samples, cycles.use_denoising = 'CPU', samples, True
cycles.max_bounces, cycles.glossy_bounces, cycles.transparent_max_bounces, cycles.volume_bounces = 6, 4, 12, 0
cycles.adaptive_threshold = .03
cycles.seed = 4
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = width, round(width * .6)
scene.render.use_motion_blur, scene.render.motion_blur_shutter = True, .5
scene.frame_set(1)

def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes, m.node_tree.links

def read(part, key, n):
    return np.fromfile(f'{folder}/{car}-{part}-{key}.bin', np.float32).reshape(-1, n)

def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

def build(part):
    """As it is in the file, with y up there and z up here"""
    p, normal = read(part, 'POSITION', 3), read(part, 'NORMAL', 3)
    ink, look = read(part, 'COLOR_0', 4), read(part, 'COLOR_1', 4)
    if ink.max() > 1.5: ink = ink / 255
    if look.max() > 1.5: look = look / 255
    faces = np.fromfile(f'{folder}/{car}-{part}-index.bin', np.uint32).reshape(-1, 3)
    turn = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    mesh = bpy.data.meshes.new(part)
    mesh.vertices.add(len(p)); mesh.vertices.foreach_set('co', turn(p).ravel())
    mesh.loops.add(faces.size); mesh.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
    mesh.polygons.add(len(faces)); mesh.polygons.foreach_set('loop_start', np.arange(0, faces.size, 3, dtype=np.int32))
    mesh.update(); mesh.validate()
    mesh.normals_split_custom_set_from_vertices(turn(normal))
    for name, values in (('ink', np.concatenate([linear(ink[:, :3]), ink[:, 3:]], 1)), ('look', look)):
        mesh.color_attributes.new(name, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', values.astype(np.float32).ravel())
    mesh.materials.append(skin)
    return bpy.data.objects.new(part, mesh)

# ---------------------------------------------------------------- What the car is made of
skin, tree, N, L = nodes('skin')
shader, output = N['Principled BSDF'], N['Material Output']
ink = N.new('ShaderNodeAttribute'); ink.attribute_name = 'ink'
look = N.new('ShaderNodeAttribute'); look.attribute_name = 'look'
split = N.new('ShaderNodeSeparateColor'); L.new(look.outputs['Color'], split.inputs[0])
def maths(op, a, b=None, c=None):
    n = N.new('ShaderNodeMath'); n.operation = op
    for i, v in enumerate((a, b, c)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: L.new(v, n.inputs[i])
    return n.outputs[0]
def mix(f, a, b):
    n = N.new('ShaderNodeMix'); n.data_type = 'RGBA'
    for i, v in ((0, f), (6, a), (7, b)):
        if isinstance(v, (int, float, tuple)): n.inputs[i].default_value = v
        else: L.new(v, n.inputs[i])
    return n.outputs[2]
def mix_value(f, a, b):
    return maths('ADD', maths('MULTIPLY', a, maths('SUBTRACT', 1, f)), maths('MULTIPLY', f, b))
isPaint = maths('GREATER_THAN', ink.outputs['Alpha'], .5)
shade = .8 if paint == 'white' else 0
base = mix(isPaint, ink.outputs['Color'], (shade, shade, shade, 1))
# Mud from below, in splashes, more behind the wheels
place = N.new('ShaderNodeTexCoord'); xyz = N.new('ShaderNodeSeparateXYZ'); L.new(place.outputs['Object'], xyz.inputs[0])
def noise(scale, detail=6, rough=.65):
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = scale, detail, rough
    L.new(place.outputs['Object'], n.inputs['Vector']); return n.outputs['Fac']
info = N.new('ShaderNodeObjectInfo')      # The wheels turn: no below for them, only a little everywhere
height = mix_value(info.outputs['Object Index'], maths('SUBTRACT', 1, maths('DIVIDE', xyz.outputs['Z'], 1.05)), .12)
splash = maths('ADD', maths('MULTIPLY', noise(3.1), .8), maths('MULTIPLY', noise(38, 3), .75))
mud = maths('MULTIPLY', maths('SMOOTH_MIN', 1, maths('MAXIMUM', 0, maths('MULTIPLY', maths('SUBTRACT', maths('ADD', splash, maths('MULTIPLY', height, .7)), 1.04), 5)), .1), .9)
soil = mix(noise(14), (.045, .022, .012, 1), (.2, .105, .055, 1))
L.new(mix(mud, base, soil), shader.inputs['Base Color'])
gloss = maths('SUBTRACT', 1, maths('MULTIPLY', split.outputs['Red'], .9))
L.new(maths('MAXIMUM', maths('MAXIMUM', gloss, .06), maths('MULTIPLY', mud, .85)), shader.inputs['Roughness'])
L.new(maths('MULTIPLY', split.outputs['Green'], maths('SUBTRACT', 1, mud)), shader.inputs['Metallic'])
L.new(maths('MULTIPLY', isPaint, maths('SUBTRACT', 1, mud)), shader.inputs['Coat Weight'])
shader.inputs['Coat Roughness'].default_value = .04
bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .25, .01
L.new(maths('MULTIPLY', mud, splash), bump.inputs['Height']); L.new(bump.outputs[0], shader.inputs['Normal'])
glow = maths('GREATER_THAN', look.outputs['Alpha'], .1)
L.new(mix(glow, (0, 0, 0, 1), ink.outputs['Color']), shader.inputs['Emission Color']); L.new(maths('MULTIPLY', look.outputs['Alpha'], 7), shader.inputs['Emission Strength'])
# The panes: dark glass, a little of the cabin behind it
glass = N.new('ShaderNodeBsdfPrincipled'); glass.inputs['Base Color'].default_value = (.006, .008, .01, 1); glass.inputs['Roughness'].default_value = .02
clear = N.new('ShaderNodeBsdfTransparent'); clear.inputs[0].default_value = (.55, .6, .62, 1)
pane = N.new('ShaderNodeMixShader'); pane.inputs[0].default_value = .45; L.new(glass.outputs[0], pane.inputs[1]); L.new(clear.outputs[0], pane.inputs[2])
both = N.new('ShaderNodeMixShader')
L.new(maths('MULTIPLY', maths('GREATER_THAN', split.outputs['Red'], .985), maths('SUBTRACT', 1, isPaint)), both.inputs[0]); L.new(shader.outputs[0], both.inputs[1]); L.new(pane.outputs[0], both.inputs[2])
L.new(both.outputs[0], output.inputs['Surface'])

# ---------------------------------------------------------------- The car in the air, its springs long
root = bpy.data.objects.new('root', None); scene.collection.objects.link(root)
root.rotation_euler = (math.radians(-3), math.radians(-12), math.radians(4))
root.location = (0, 0, .5)
for part in ('body', 'bar', 'load', 'spare'):
    o = build(part); scene.collection.objects.link(o); o.parent = root
x, z = PLACES[car]
wheel = build('wheel'); wheel.pass_index = 1
for i, (sx, sz) in enumerate(((1, 1), (1, -1), (-1, 1), (-1, -1))):
    o = wheel.copy(); scene.collection.objects.link(o)
    hub = bpy.data.objects.new(f'hub{i}', None); scene.collection.objects.link(hub); hub.parent = root
    hub.location = (sx * x, -sz * z, RADIUS - (.13 if sx > 0 else .02))
    hub.rotation_euler = (0, 0, (math.radians(-16) if sx > 0 else 0) + (math.pi if sz < 0 else 0))
    o.parent = hub
    way = -1 if sz < 0 else 1
    for frame, turn in ((0, -.16), (2, .16)):
        o.rotation_euler = (0, way * turn * (.6 if sx > 0 else 1.5), 0); o.keyframe_insert('rotation_euler', frame=frame)
    for layer in o.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points: key.interpolation = 'LINEAR'

# ---------------------------------------------------------------- Rocks, stones that fly, dust
stone, _, N, L = nodes('stone')
b = N['Principled BSDF']; tc = N.new('ShaderNodeTexCoord')
big = N.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value, big.inputs['Detail'].default_value = 2.4, 12
fine = N.new('ShaderNodeTexVoronoi'); fine.feature = 'DISTANCE_TO_EDGE'; fine.inputs['Scale'].default_value = 2.1
ramp = N.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = .32, .72
ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (.008, .006, .006, 1), (.07, .046, .034, 1)
for n in (big, fine): L.new(tc.outputs['Object'], n.inputs['Vector'])
L.new(big.outputs['Fac'], ramp.inputs[0]); L.new(ramp.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .88
bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .9, .06; L.new(big.outputs['Fac'], bump.inputs['Height']); L.new(bump.outputs[0], b.inputs['Normal'])

random.seed(11)
def rock(at, size, seed, detail=7, flat=.62):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1, location=at)
    o = bpy.context.object
    for kind, scale, strength in (('VORONOI', .8, .95), ('VORONOI', .27, .3), ('CLOUDS', .16, .13), ('CLOUDS', .05, .035)):
        t = bpy.data.textures.new(f'{seed}{kind}{scale}', kind); t.noise_scale = scale
        if kind == 'VORONOI': t.distance_metric = 'DISTANCE'
        m = o.modifiers.new('d', 'DISPLACE'); m.texture, m.strength, m.texture_coords = t, strength, 'GLOBAL' if detail > 3 else 'LOCAL'
    o.scale = (size, size * random.uniform(.7, 1.1), size * flat)
    o.rotation_euler = [random.uniform(0, 6.3) for _ in range(3)] if detail < 4 else (random.uniform(-.2, .2), random.uniform(-.25, .1), random.uniform(0, 6.3))
    o.data.materials.append(stone)
    if detail > 3: bpy.ops.object.shade_smooth()
    return o
for i, (at, size) in enumerate((((2.6, -2.6, -.55), 1.0), ((1.2, -3.0, -.72), .75), ((3.6, -.9, -.5), 1.15), ((2.2, .9, -.62), 1.1), ((.3, -.6, -.95), 1.0), ((-1.2, -1.6, -1.0), .85), ((4.6, -2.2, -.35), .9), ((-.6, -3.2, -.95), .6), ((5.2, .8, -.2), 1.4), ((-2.6, .2, -1.05), .9))):
    rock(at, size, i)
wheel_at = Vector((-1.4, -.7, .0))
for i in range(230):
    far = random.random() ** 1.4 * 3.2
    angle = random.uniform(.15, 2.2)
    at = wheel_at + Vector((-math.cos(angle) * far * random.uniform(.5, 1.2) + .3, random.uniform(-1.3, .8), math.sin(angle) * far * .62 - .3))
    rock(at, .012 + .055 * random.random() ** 3.2, 50 + i, 2, .8)

dust, _, N, L = nodes('dust')
N.remove(N['Principled BSDF'])
v = N.new('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value = (.8, .5, .31, 1); v.inputs['Anisotropy'].default_value = .2
tc = N.new('ShaderNodeTexCoord'); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value, n.inputs['Distortion'].default_value = 1.25, 11, .6, .9
L.new(tc.outputs['Object'], n.inputs['Vector'])
def cloud(at, size):
    m = N.new('ShaderNodeMapping'); m.vector_type = 'POINT'
    m.inputs['Location'].default_value = [-a / s for a, s in zip(at, size)]; m.inputs['Scale'].default_value = [1 / s for s in size]
    L.new(tc.outputs['Object'], m.inputs['Vector'])
    g = N.new('ShaderNodeVectorMath'); g.operation = 'LENGTH'; L.new(m.outputs[0], g.inputs[0])
    return maths('MAXIMUM', 0, maths('SUBTRACT', 1, g.outputs['Value']))
shape = maths('MAXIMUM', cloud((-2.0, -.3, -.05), (2.9, 1.6, 1.15)), maths('MULTIPLY', cloud((.6, -1.1, -.35), (3.4, 1.6, .55)), .7))
L.new(maths('MULTIPLY', maths('MAXIMUM', 0, maths('SUBTRACT', maths('ADD', n.outputs['Fac'], maths('MULTIPLY', shape, .75)), .77)), maths('MULTIPLY', maths('MINIMUM', 1, maths('MULTIPLY', shape, 3)), 7)), v.inputs['Density'])
L.new(v.outputs[0], N['Material Output'].inputs['Volume'])
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0)); box = bpy.context.object
for q in box.data.vertices: q.co = Vector((q.co.x * 10 - .9, q.co.y * 4.6 - .6, q.co.z * 2.6 + .2))
box.data.materials.append(dust)
cycles.volume_step_rate = 2

# ---------------------------------------------------------------- Light: a low sun behind, a wide soft lamp over the camera
def lamp(at, to, size, power, colour):
    d = bpy.data.lights.new('lamp', 'AREA'); d.shape, d.size, d.size_y, d.energy, d.color = 'RECTANGLE', size[0], size[1], power, colour
    o = bpy.data.objects.new('lamp', d); scene.collection.objects.link(o); o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    return o
lamp((3.5, -7, 6), (.2, 0, .9), (7, 2.2), 900, (1, .95, .88))
lamp((-5.5, 4, 2.6), (0, 0, .8), (4, 2), 1500, (1, .5, .2))
lamp((3, 6.5, 4), (.3, 0, 1.2), (6, .9), 1500, (.72, .84, 1))
lamp((8, -3, 1.6), (1.6, 0, 1), (1.6, 3), 260, (1, .8, .62))
lamp((0, 0, 8.5), (0, 0, 0), (6, 1.4), 420, (1, .97, .92))
world = bpy.data.worlds.new('world'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (.03, .026, .024, 1); world.node_tree.nodes['Background'].inputs[1].default_value = 1

camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera')); scene.collection.objects.link(camera); scene.camera = camera
camera.location = (4.9, -6.5, .5); camera.data.lens = 38
camera.rotation_euler = (Vector((-.1, 0, .98)) - camera.location).to_track_quat('-Z', 'Y').to_euler()

scene.render.image_settings.file_format = 'OPEN_EXR'; scene.render.image_settings.color_mode = 'RGBA'; scene.render.image_settings.color_depth = '16'
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
