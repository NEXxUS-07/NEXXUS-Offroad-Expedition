"""What lies on the ground of the off-road maps, from close by: world/terrain/surface.webp repeats without a seam. Own work, no photos.
red = fallen leaves with their veins (modelled and rendered in Blender), green = wind-packed snow, blue = dried clay that broke into plates; its lines are the cracks in the ice too.
python scripts/surface.py [--blend folder]     needs bpy, numpy, scipy, pillow"""
import math, os, sys, tempfile
import bpy
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/../../world/terrain/surface.webp'; N = 1024
BLEND = sys.argv[sys.argv.index('--blend') + 1] if '--blend' in sys.argv else None
yy, xx = np.mgrid[0:N, 0:N] / N

def noise(low, high, seed, stretch=(1, 1), power=1.3):
    """Waves between "low" and "high" to the side: 0 to 1, repeats"""
    f = np.fft.fft2(np.random.default_rng(seed).standard_normal((N, N)))
    k = np.hypot(*(a * s for a, s in zip(np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N), stretch)))
    a = np.real(np.fft.ifft2(f * np.where((k >= low) & (k <= high), 1 / np.maximum(k, 1) ** power, 0)))
    return np.clip((a - a.mean()) / a.std() * .22 + .5, 0, 1)
def lit(high, strength, way=(-.7, -.7)):
    return ((np.roll(high, -1, 1) - np.roll(high, 1, 1)) * way[0] + (np.roll(high, -1, 0) - np.roll(high, 1, 0)) * way[1]) * strength
def level(a, mean=.5, spread=.17): return np.clip((a - a.mean()) / a.std() * spread + mean, 0, 1)

# --- Leaves: blades with a rib, veins and a stalk, curled, one over the other
def leaf(name, long_, wide, curl, veins, tip):
    U, V = 34, 13; verts, faces, shade = [], [], []
    for i in range(U):
        u = i / (U - 1); half = wide * math.sin(math.pi * min(1, u ** .82)) ** tip + .0004
        for j in range(V):
            v = j / (V - 1) * 2 - 1; vein = (u * veins - abs(v) * 1.35) % 1; ridge = math.exp(-(min(vein, 1 - vein) / .1) ** 2) * .5 * min(1, abs(v) * 6) + math.exp(-(v / .07) ** 2)
            verts.append(((u - .5) * long_, v * half, curl * ((u - .4) ** 2 * .5 + v * v * .18) * long_ + ridge * .0016 + math.sin(u * 9 + v * 3) * .0012)); shade.append(ridge)
    for i in range(U - 1):
        for j in range(V - 1): a = i * V + j; faces.append((a, a + V, a + V + 1, a + 1))
    n = len(verts); w = .0011
    for k in range(5): u = -.5 - k * .055; verts += [(u * long_, -w, .002 + k * .0012), (u * long_, w, .002 + k * .0012)]; shade += [1, 1]
    for k in range(4): a = n + k * 2; faces.append((a, a + 1, a + 3, a + 2))
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(verts, [], faces); mesh.polygons.foreach_set('use_smooth', [True] * len(faces))
    data = mesh.attributes.new('rib', 'FLOAT', 'POINT'); data.data.foreach_set('value', shade); return mesh
def litter():
    bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; r = np.random.default_rng(11)
    material = bpy.data.materials.new('leaf'); material.use_nodes = True; tree = material.node_tree; nodes, link = tree.nodes, tree.links; nodes.clear()
    out, face, info, rib, ramp, spots, mix, dim = (nodes.new(f'ShaderNode{k}') for k in ('OutputMaterial', 'BsdfDiffuse', 'ObjectInfo', 'Attribute', 'MapRange', 'TexNoise', 'Math', 'Math'))
    rib.attribute_name = 'rib'; ramp.inputs['To Min'].default_value = .2; ramp.inputs['To Max'].default_value = .8; spots.inputs['Scale'].default_value = 26
    link.new(info.outputs['Random'], ramp.inputs['Value']); mix.operation = 'MULTIPLY_ADD'; link.new(rib.outputs['Fac'], mix.inputs[0]); mix.inputs[1].default_value = .17; link.new(ramp.outputs['Result'], mix.inputs[2])
    dim.operation = 'MULTIPLY_ADD'; link.new(spots.outputs[0], dim.inputs[0]); dim.inputs[1].default_value = .35; dim.inputs[2].default_value = -.17
    last = nodes.new('ShaderNodeMath'); link.new(mix.outputs[0], last.inputs[0]); link.new(dim.outputs[0], last.inputs[1]); link.new(last.outputs[0], face.inputs['Color']); link.new(face.outputs[0], out.inputs['Surface'])
    kinds = [ leaf('oval', .16, .036, .5, 8, .9), leaf('long', .21, .027, .9, 11, 1.1), leaf('broad', .15, .05, .7, 7, .75), leaf('small', .09, .02, .4, 6, .9), leaf('curled', .17, .034, 1.7, 8, .9) ]
    for mesh in kinds: mesh.materials.append(material)
    home = bpy.data.collections.new('leaves'); scene.collection.children.link(home)
    # The square is 1.6 metres wide. Leaves over its edge come in again on the other side
    W = 1.6
    for i in range(620):
        x, y = r.uniform(0, W, 2); size = r.uniform(.7, 1.15); turn = (r.normal(0, .22), r.normal(0, .22), r.uniform(0, 6.28)); z = i * .00011 + .004; mesh = kinds[r.integers(len(kinds))]; tone = r.uniform()
        for a in (-W, 0, W):
            for b in (-W, 0, W):
                if not (-.2 < x + a < W + .2 and -.2 < y + b < W + .2): continue
                item = bpy.data.objects.new('leaf', mesh); item.location = (x + a, y + b, z); item.rotation_euler = turn; item.scale = (size,) * 3; item.color = (tone,) * 4; home.objects.link(item)
    info_c = nodes.new('ShaderNodeSeparateColor'); link.new(info.outputs['Color'], info_c.inputs[0]); link.new(info_c.outputs[0], ramp.inputs['Value'])      # The same tone on both sides of the edge
    bpy.ops.mesh.primitive_plane_add(size=6, location=(W / 2, W / 2, 0)); floor = bpy.context.object; soil = bpy.data.materials.new('soil'); soil.use_nodes = True; soil.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.05, .05, .05, 1); floor.data.materials.append(soil)
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera')); camera.data.type = 'ORTHO'; camera.data.ortho_scale = W; camera.location = (W / 2, W / 2, 3); scene.collection.objects.link(camera); scene.camera = camera
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 2.2; sun.data.angle = .2; sun.rotation_euler = (.75, 0, .8); scene.collection.objects.link(sun)
    world = scene.world = bpy.data.worlds.new('sky'); world.use_nodes = True; world.node_tree.nodes['Background'].inputs[0].default_value = (.8, .8, .8, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .8
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 48; scene.cycles.use_denoising = False; scene.cycles.max_bounces = 3; scene.view_settings.view_transform = 'Standard'; scene.render.resolution_x = scene.render.resolution_y = N; scene.render.image_settings.color_mode = 'BW'
    BLEND and bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f'{BLEND}/leaves.blend'))
    with tempfile.TemporaryDirectory() as folder:
        folder = BLEND or folder; scene.render.filepath = f'{folder}/leaves.png'; os.path.exists(scene.render.filepath) or bpy.ops.render.render(write_still=True); return np.asarray(Image.open(f'{folder}/leaves.png').convert('L'), float) / 255

# --- Snow: ridges that the wind cut, all one way, a crust that broke here and there, and grains
def snow():
    drift = noise(1, 15, 21, (1, .4), 1.5); ridge = 1 - np.abs(drift * 2 - 1); grain = noise(170, 500, 23, power=.4); lump = noise(20, 90, 24, (1, .55))
    crust = np.clip((noise(3, 30, 25) - .57) * 14, 0, 1); high = ridge ** 3 * 11 + lump * 3 + grain * 1.1 + gaussian_filter(crust, 1.2, mode='wrap') * 3
    return level(lit(high, 1) + (grain - .5) * .8 + (ridge - .5) * .5, .55, .14)

# --- Clay: plates with raised edges. Large cracks first, finer ones in the plates
def clay():
    def cracks(count, seed, warp):
        p = np.random.default_rng(seed).random((count, 2)); p = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
        at = np.stack([xx + (noise(3, 30, seed + 1) - .5) * warp, yy + (noise(3, 30, seed + 2) - .5) * warp], -1).reshape(-1, 2); d, i = cKDTree(p).query(at, k=2); return (d[:, 1] - d[:, 0]).reshape(N, N), (i[:, 0] % count).reshape(N, N)
    wide, cell = cracks(120, 31, .05); fine, _ = cracks(900, 37, .03); line = np.exp(-(wide / .0042) ** 2); hair = np.exp(-(fine / .0016) ** 2) * (noise(3, 12, 44) > .52)
    edge = np.exp(-((wide - .012) / .01) ** 2); high = edge * 5 + noise(8, 60, 41) * 3 + noise(120, 400, 42, power=.6) * 1.6 - line * 5 - hair * 2
    return level(lit(gaussian_filter(high, .6, mode='wrap'), .5) + (np.random.default_rng(7).random(120)[cell] - .5) * .3 + (noise(100, 400, 43, power=.6) - .5) * .7, .58, .13) * (1 - line * .85) * (1 - hair * .4)

rows = [ level(litter(), .46, .2), snow(), clay() ]
Image.fromarray((np.clip(np.dstack(rows), 0, 1) * 255).astype('u1')).save(OUT, quality=88, method=6); print(os.path.getsize(OUT) >> 10, 'KB', [ round(float(a.mean()), 2) for a in rows ])
