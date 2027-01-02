"""
The buildings and landmarks of the six off-road maps: start gates, checkpoint gates, one large building each, small things beside them, and the
carved cliff of Red Rock. Everything is modelled here, nothing comes from elsewhere.

    python scripts/landmarks.py [peak amazon safari redrock japan deadzone] [--atlas] [--blend <folder>] [--show <folder>] [--draft]

needs Blender as a module (bpy) and numpy; gltf-transform packs the files. Writes world/landmarks/<map>.glb, and with --atlas surface.webp.
"--blend" keeps the models as Blender files, "--show" draws pictures of them, "--draft" bakes with few rays.

In every model x is to the right of who arrives, y up and z towards them, in metres. y = 0 is the floor or the road, feet reach far below it.
A name with "-far" is the same thing with few triangles. COLOR_0 is the colour with its shade baked in, COLOR_1 is: how rough, how much snow,
moss or dust lies on what looks up, light of its own, and the shade alone. TEXCOORD_0 is a place in surface.webp, see rows below.
"""
import functools, json, math, os, struct, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/../../world/landmarks'
V = lambda *a: np.array(a, float)
unit = lambda a: a / max(1e-9, np.linalg.norm(a))
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def linear(h): c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

# ------------------------------------------------------------------------------------------------------------------------------- Surface

# Strips of one picture, each repeats to the side: name: (first line, lines, metres to the side)
ROWS, _y = {}, 0
for _n, _h, _m in (('wood0', 80, 3.2), ('wood1', 80, 3.2), ('wood2', 80, 3.2), ('log', 80, 3.2), ('iron', 128, 2.56), ('cloth', 96, 2.), ('thatch', 96, 1.8), ('stone', 144, 3.4), ('rope', 32, .7), ('metal', 48, 1.6), ('mud', 96, 2.6), ('rock', 64, 2.4)): ROWS[_n] = (_y, _h, _m); _y += _h
SIZE = 1024

def surface():
    """Red and green are how the surface leans along the strip and across, blue is how bright it is"""
    from PIL import Image
    r = np.random.default_rng(5); W = SIZE; out = np.zeros((SIZE, W, 3))
    def noise(h, kx, ky, power=1.2):
        """Waves of up to kx on the length and ky across, repeats along the strip. Middle 0, spread 1"""
        H = 256; f = np.fft.fft2(r.standard_normal((H, W))); x, y = np.meshgrid(np.fft.fftfreq(W) * W, np.fft.fftfreq(H) * H); k = np.hypot(x / kx, y / ky)
        a = np.real(np.fft.ifft2(f * np.exp(-k * k) * (k > .02) / np.maximum(k, .12) ** power)); a = a[:h]; return (a - a.mean()) / a.std()
    def cells(h, n, tall, seed, jitter=.8):
        """Stones in a wall: distance to the joint, and one number for each stone"""
        q = np.random.default_rng(seed); rows = max(1, round(h / tall)); p = []
        for j in range(-1, rows + 1): p += [((i + .5 * (j % 2) + q.uniform(-.5, .5) * jitter) / n * W, (j + .5 + q.uniform(-.3, .3) * jitter) * tall) for i in range(n)]
        p = np.array(p); ident = np.tile(np.arange(len(p)), 3); p = np.concatenate([p + (s * W, 0) for s in (-1, 0, 1)]); yy, xx = np.mgrid[0:h, 0:W]; d1 = np.full((h, W), 1e9); d2 = d1.copy(); who = np.zeros((h, W), int)
        for (px, py), i in zip(p, ident):
            d = np.abs((xx - px) / (W / n)) ** 2.6 + np.abs((yy - py) / tall) ** 2.6; d = d ** (1 / 2.6); less = d < d1; d2 = np.where(less, d1, np.minimum(d2, d)); who = np.where(less, i, who); d1 = np.minimum(d1, d)
        return d2 - d1, np.random.default_rng(seed + 1).random(ident.max() + 1)[who]
    def put(name, high, bright, lean=1.):
        y, h, _ = ROWS[name]; dx = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) / 2; dy = np.gradient(high, axis=0)
        out[y:y + h] = np.stack([.5 + .5 * np.tanh(dx * lean), .5 + .5 * np.tanh(dy * lean), np.clip(bright, 0, 1)], -1)
    yy, xx = lambda h: np.mgrid[0:h, 0:W][0] / h, np.arange(W)[None] / W
    for i in range(3):
        h = 80; y = yy(h); knots = np.zeros((h, W)); wave = noise(h, 5, 3) * .02
        for _ in range(2 + i):
            kx, ky, s = r.uniform(0, W), r.uniform(.25, .75) * h, r.uniform(4, 8); d = np.hypot(((np.arange(W)[None] - kx + W / 2) % W - W / 2) / 2.2, np.arange(h)[:, None] - ky); knots += np.exp(-(d / s) ** 2); wave = wave + .16 * np.exp(-(d / s / 2.4) ** 2) * np.sign(np.arange(h)[:, None] - ky)
        rings = np.sin((y + wave) * (30 + 9 * i) + noise(h, 4, 2) * 1.3); fine = noise(h, 14, 120, .5); crack = np.clip(noise(h, 7, 60, .7) - 1.7, 0, 1.2); edge = smooth(0, .07, y) * smooth(1, .93, y)
        put(f'wood{i}', rings * .5 + fine * .55 - crack * 3 - knots * 1.4 + edge * 2.5, (.55 + rings * .075 + fine * .085 - crack * .32 - knots * .26 + noise(h, 6, 3) * .05) * (.62 + .38 * edge), .8)
    h = 80; long, fine = noise(h, 9, 34, .8), noise(h, 60, 90, .6); crack = np.clip(np.abs(noise(h, 7, 22, .8)) * -1 + .2, 0, .2) * 5; put('log', long * 1.4 + fine * .4 - crack * 1.6, .56 + long * .11 + fine * .06 - crack * .2, .7)
    h = 128; y = yy(h); rib = np.cos(xx * 2 * np.pi * 34); rust = smooth(-.2, 1.5, noise(h, 9, 5) + smooth(.72, 1, y) * 1.4 + noise(h, 90, 70) * .35); lap = smooth(.965, .985, y); nails = sum(np.exp(-((((xx * 34 - k) % 34 + 17) % 34 - 17) ** 2 * 30 + ((y - a) * 60) ** 2)) for k in range(0, 34, 4) for a in (.06, .5, .93))
    put('iron', rib * 3.4 + rust * noise(h, 120, 90, .4) * .5 + nails * 3, .62 + rib * .11 - rust * .22 + noise(h, 200, 30, .5) * .03 - lap * .3 + nails * .12, .55)
    h = 96; y = yy(h); weave = np.sin(xx * 2 * np.pi * 256) * np.sin(y * np.pi * 96 * .97); fold = noise(h, 7, 5); seam = np.exp(-((y - .06) / .018) ** 2) + np.exp(-((y - .94) / .018) ** 2); stitch = seam * (np.sin(xx * 2 * np.pi * 110) > .1)
    put('cloth', fold * 1.6 + weave * .3 + seam * 2 - stitch, .6 + fold * .07 + weave * .035 - noise(h, 5, 9) * .04 - stitch * .13 + seam * .05, .6)
    h = 96; y = yy(h); straw, tuft = noise(h, 210, 6, .4), noise(h, 40, 5, .8); put('thatch', straw * 1.8 + tuft * 1.5, .5 + straw * .13 + tuft * .09 - .3 * smooth(.8, 1, y + tuft * .06) + .08 * smooth(.4, 0, y), .7)
    h = 144; joint, shade = cells(h, 13, 36, 21); face = noise(h, 40, 24, .9); k = smooth(.02, .16, joint); put('stone', k * 9 + face * 1.2 * k + smooth(.1, .5, joint) * 3, (.40 + .3 * shade + face * .07) * (.42 + .58 * k), .5)
    h = 32; y = yy(h); turn = np.sin((xx * 26 + y * 1.0) * 2 * np.pi); put('rope', turn * 3 + noise(h, 150, 20, .4) * .5, .55 + turn * .16 + noise(h, 150, 20, .4) * .05, .5)
    h = 48; pit, wear = noise(h, 160, 40, .4), noise(h, 12, 4); put('metal', pit * .5 + wear * .5, .58 + pit * .045 + wear * .07 - np.clip(noise(h, 30, 60, .5) - 1.8, 0, 1) * .3, .6)
    h = 96; joint, shade = cells(h, 22, 30, 41, 1.); lump, sand = noise(h, 16, 9), noise(h, 160, 60, .4); crack = np.exp(-(joint / .035) ** 2) * smooth(-.4, .9, noise(h, 6, 4)); put('mud', lump * 2 + sand * .5 - crack * 4, .57 + lump * .08 + sand * .05 - crack * .3, .6)
    h = 64; lump, grit = noise(h, 22, 9), noise(h, 130, 60, .5); bed = noise(h, 3, 22, .7); crack = np.clip(.16 - np.abs(noise(h, 12, 7)), 0, .16) * 6; put('rock', lump * 2 + grit * .6 + bed * .8 - crack * 3, .56 + lump * .08 + grit * .05 + bed * .06 - crack * .22, .6)
    os.makedirs(OUT, exist_ok=True); Image.fromarray((out * 255 + .5).astype('u1')).save(f'{OUT}/surface.webp', quality=88, method=6); print('surface.webp', os.path.getsize(f'{OUT}/surface.webp'))

# --------------------------------------------------------------------------------------------------------------------------------- Pieces

# name: (colours, strips, how rough)
STUFF = {
    'log': (('#75543b', '#82624a', '#66493a'), ('log',), .85), 'dark': (('#4a3224', '#553a29', '#412b1f'), ('wood0', 'wood1', 'wood2'), .85), 'board': (('#85634a', '#75583f', '#937459', '#694c38', '#8d7862'), ('wood0', 'wood1', 'wood2'), .85),
    'grey': (('#8d8073', '#7b6f63', '#9a8d7f', '#6e635a'), ('wood0', 'wood1', 'wood2'), .9), 'shake': (('#5b4536', '#6a5140', '#4d3a2e', '#75604f'), ('wood0', 'wood1', 'wood2'), .9),
    'stone': (('#8b8680', '#7d7973'), ('stone',), .9), 'sandstone': (('#b3775a', '#a56a4e'), ('stone',), .9), 'rock': (('#85807b', '#746f6a', '#928d86'), ('rock',), .9), 'red': (('#b06a4c', '#a05c42', '#bd7a5a', '#96543d'), ('rock',), .92),
    'iron': (('#8f8b84', '#9a7c66', '#86807a'), ('iron',), .5), 'rust': (('#8c5638', '#7a4630', '#9c6a48'), ('iron',), .7), 'steel': (('#6d7176', '#7c8085'), ('metal',), .4), 'black': (('#2b2a2b', '#343233'), ('metal',), .5), 'brass': (('#8a6a35',), ('metal',), .4), 'rusty': (('#7c4a30', '#6b3f2b'), ('metal',), .75),
    'canvas': (('#c9b68d', '#c2ad83'), ('cloth',), .95), 'olive': (('#4f5a3c', '#465136'), ('cloth',), .95), 'tan': (('#a98d62', '#b3976b'), ('cloth',), .95), 'orange': (('#ad5630', '#9e4b2a'), ('cloth',), .9), 'teal': (('#2f5a55',), ('cloth',), .9), 'cream': (('#d8ccb0',), ('cloth',), .95),
    'thatch': (('#8f7446', '#806639', '#9c8252'), ('thatch',), .97), 'rope': (('#b09a72', '#a08a62'), ('rope',), .95), 'bamboo': (('#8b8447', '#9a8d50', '#7a7340'), ('log',), .6), 'bark': (('#5f4a38', '#6b5542', '#54412f'), ('log',), .92), 'leaf': (('#4f6b2c', '#5d7a34', '#42592a'), ('thatch',), .7),
    'mud': (('#a5603f', '#98553a'), ('mud',), .95), 'adobe': (('#b98a68', '#ad7e5e'), ('mud',), .95), 'white': (('#d9d4c8',), ('wood1', 'metal'), .7), 'paint': (('#94382a', '#8a3124', '#9c4433'), ('wood0', 'wood1'), .7), 'green': (('#3c5340',), ('metal',), .55), 'can': (('#9c2a1c',), ('metal',), .5), 'blue': (('#3b5f77',), ('wood1',), .7), 'yellow': (('#b98a2c',), ('metal',), .6),
    'glow': (('#ffb25e',), ('metal',), .3), 'glass': (('#1f2a30',), ('metal',), .12), 'snow': (('#e9f0f8',), ('mud',), .6), 'rubber': (('#262425',), ('metal',), .85), 'ink': (('#2a2320',), ('wood1',), .8),
    # Of the Japan Expedition
    'tile': (('#3a4049', '#434953', '#343a44', '#4a4f57'), ('metal',), .5), 'plaster': (('#c9bfa8', '#c0b69e'), ('metal',), .95), 'paper': (('#e3c48f',), ('cloth',), .8), 'indigo': (('#2d3a5e', '#32406a'), ('cloth',), .95), 'russet': (('#8c3f2a',), ('cloth',), .95), 'concrete': (('#8b897f', '#7f7d75', '#949187'), ('mud',), .92), 'mason': (('#8a867a', '#7c786e', '#96917f', '#73726a'), ('stone',), .92), 'brick': (('#7d4a3a', '#6d3f32', '#8a5646'), ('metal',), .92),
    'stones': (('#8b887e', '#77756d', '#9a968a', '#6b6a64', '#827b6c'), ('rock',), .8), 'mossy': (('#5c5e3c', '#68623f', '#4d5535'), ('thatch',), .97), 'moss': (('#4f6330', '#5d7037', '#435628'), ('mud',), .98), 'amber': (('#ffa22e',), ('metal',), .25), 'cinnabar': (('#8f4231', '#83392a', '#984b38'), ('wood0', 'wood1'), .75), 'water': (('#7f9f9b',), ('cloth',), .15), 'mirror': (('#aebcc4',), ('metal',), .08), 'green_': (('#5d6f62', '#54665a', '#697a6b'), ('wood0', 'wood1', 'wood2'), .85), 'rusty_': (('#8d8f8c', '#7f8282', '#94806c'), ('metal',), .6) }

# In the Dead Zone these are no strip of the picture but laid on with a surface of their own, see getDeadMaterial() of World/Landmarks.js
KINDS = {**dict.fromkeys(('concrete', 'plaster', 'mason', 'stone', 'brick', 'sandstone'), 1), **dict.fromkeys(('rust', 'rusty', 'iron', 'steel', 'paint'), 2), 'rock': 3}
class Part:
    """One model. Every piece is a grid of points with places in the picture; "far" leaves out what nobody sees from there"""
    def __init__(self, name, far=False, seed=1, floor=0., earth='#5a4331', dirty=.55, cover=(.0, .0), damp=.0):
        self.name, self.far, self.r = name, far, np.random.default_rng(seed); self.floor, self.earth, self.dirty, self.cover, self.damp = floor, linear(earth), dirty, cover, damp
        self.P, self.N, self.U, self.C, self.M, self.T, self.count, self.solid = [], [], [], [], [], [], 0, []
        self.stack = [np.eye(4)]; self.own = False
    # Pieces after this are placed from there: turned round y, then x and z
    def at(self, x=0, y=0, z=0, turn=0, pitch=0, roll=0):
        part = self
        class Place:
            def __enter__(s):
                c, s_ = math.cos, math.sin; a = np.array([[c(turn), 0, s_(turn)], [0, 1, 0], [-s_(turn), 0, c(turn)]]); b = np.array([[1, 0, 0], [0, c(pitch), -s_(pitch)], [0, s_(pitch), c(pitch)]]); d = np.array([[c(roll), -s_(roll), 0], [s_(roll), c(roll), 0], [0, 0, 1]])
                m = np.eye(4); m[:3, :3] = a @ b @ d; m[:3, 3] = (x, y, z); part.stack.append(part.stack[-1] @ m)
            def __exit__(s, *_): part.stack.pop()
        return Place()
    def look(self, stuff, colour=None, light=0, spread=.16):
        colours, rows, rough = STUFF[stuff]; c = linear(colour or colours[self.r.integers(len(colours))]) * (1 + self.r.uniform(-spread, spread)) * (1 + self.r.uniform(-.045, .045, 3)); kind = KINDS.get(stuff, 0) * 2 if self.own and not light else 0; return dict(kind=kind, c=c, row=rows[self.r.integers(len(rows))], m=(rough, 1., light))
    def grid(self, P, uv, look, normals=None, to=None, cover=None):
        """P: rows x columns x 3. uv: metres to the side, and 0 to 1 over the strip. to: the way it looks, when there are no normals"""
        P = np.asarray(P, float); n, m = P.shape[:2]; at = np.arange(n * m).reshape(n, m); a, b, c, d = at[:-1, :-1].ravel(), at[:-1, 1:].ravel(), at[1:, 1:].ravel(), at[1:, :-1].ravel()
        # The shorter way over each field
        q = P.reshape(-1, 3); short = np.linalg.norm(q[a] - q[c], axis=1) <= np.linalg.norm(q[b] - q[d], axis=1); T = np.concatenate([np.where(short[:, None], np.column_stack([a, b, c]), np.column_stack([a, b, d])), np.where(short[:, None], np.column_stack([a, c, d]), np.column_stack([b, c, d]))])
        cross = np.cross(q[T[:, 1]] - q[T[:, 0]], q[T[:, 2]] - q[T[:, 0]]); T, cross = T[np.linalg.norm(cross, axis=1) > 1e-9], cross[np.linalg.norm(cross, axis=1) > 1e-9]
        if normals is None:
            if to is not None and cross.sum(0) @ np.asarray(to, float) < 0: T, cross = T[:, ::-1], -cross
            normals = np.zeros_like(q)
            for k in range(3): np.add.at(normals, T[:, k], cross)
        else:
            normals = np.asarray(normals, float).reshape(-1, 3)
            if (cross * normals[T].sum(1)).sum() < 0: T = T[:, ::-1]
        normals = normals / np.maximum(1e-9, np.linalg.norm(normals, axis=1))[:, None]
        uv = np.asarray(uv, float).reshape(-1, 2); y, h, wide = ROWS[look['row']]; uv = np.column_stack([uv[:, 0] / wide, (y + 2.5 + np.clip(uv[:, 1], 0, 1) * (h - 5)) / SIZE + look.get('kind', 0)])
        w = self.stack[-1]; q = q @ w[:3, :3].T + w[:3, 3]; normals = normals @ w[:3, :3].T; c = look['c']; c = np.broadcast_to(c, (len(q), 3)) if np.ndim(c) == 1 else np.asarray(c).reshape(-1, 3)
        mm = np.tile(np.array(look['m'], float), (len(q), 1))
        if cover is not None: mm[:, 1] = cover
        self.P.append(q); self.N.append(normals); self.U.append(uv); self.C.append(c.copy()); self.M.append(mm); self.T.append(T + self.count); self.count += len(q)
    def board(self, a, b, w, t, up=(0, 1, 0), stuff='board', seg=None, ends=True, bend=0, taper=1, skip='', chamfer=0, light=0, colour=None, rough=0, look=None):
        """From a to b, "up" is where its broad side looks. skip: t b l r"""
        a, b = np.asarray(a, float), np.asarray(b, float); axis = b - a; long = np.linalg.norm(axis); axis = axis / max(long, 1e-9); up = np.asarray(up, float); up = unit(up - axis * (up @ axis)); side = np.cross(axis, up)
        look = look or self.look(stuff, colour, light); seg = 1 if self.far else seg or max(1, round(long / 1.5)); s = np.linspace(0, 1, seg + 1); u0 = self.r.uniform(0, 5); shift = self.r.uniform(-1, 1, (2, seg + 1)) * rough * (0 if self.far else 1)
        w_, t_ = w * (1 + (taper - 1) * s) / 2, t * (1 + (taper - 1) * s) / 2; mid = a + axis * (s * long)[:, None] - up * (np.sin(s * np.pi) * bend)[:, None] + side * shift[0][:, None] + up * shift[1][:, None]
        if chamfer and not self.far: k = chamfer; ring = [(1 - k / w * 2, 1), (1, 1 - k / t * 2), (1, -1 + k / t * 2), (1 - k / w * 2, -1), (-1 + k / w * 2, -1), (-1, -1 + k / t * 2), (-1, 1 - k / t * 2), (-1 + k / w * 2, 1)]; faces = [(7, 0, 't'), (0, 1, 't'), (1, 2, 'r'), (2, 3, 'b'), (3, 4, 'b'), (4, 5, 'b'), (5, 6, 'l'), (6, 7, 't')]
        else: ring = [(1, 1), (1, -1), (-1, -1), (-1, 1)]; faces = [(3, 0, 't'), (0, 1, 'r'), (1, 2, 'b'), (2, 3, 'l')]
        R = [mid + side * (x * w_)[:, None] + up * (y * t_)[:, None] for x, y in ring]; v0 = self.r.uniform(0, .15)
        for i, j, name in faces:
            if name in skip: continue
            wide = np.linalg.norm(R[i][0] - R[j][0]); share = np.clip(wide / max(w, .1), .1, 1); v = (0, 1) if share > .8 else (v0 + .2, v0 + .2 + share * .6); G = np.stack([R[i], R[j]], 1); self.grid(G, np.stack([np.column_stack([u0 + s * long, np.full(seg + 1, e)]) for e in v], 1), look, to=G.mean((0, 1)) - mid.mean(0))
        if ends and not self.far:
            for k, way in ((0, -1), (seg, 1)):
                pts = np.array([R[i][k] for i in range(len(R))]); c = pts.mean(0); n = axis * way; dark = dict(look, c=look['c'] * .8)
                if len(R) == 4: self.grid(np.array([[pts[0], pts[1]], [pts[3], pts[2]]]), [[(u0, .3), (u0 + t * .4, .3)], [(u0, .7), (u0 + t * .4, .7)]], dark, [n] * 4)
                else: self.grid(np.array([np.vstack([pts, pts[:1]]), np.tile(c, (9, 1))]), np.tile((u0, .5), (2, 9, 1)), dark, [n] * 18)
    def pole(self, points, r, stuff='log', sides=7, caps=True, wobble=0, half=None, light=0, colour=None, look=None, cover=None):
        """Along the points. half: a way in which only the outer side is built"""
        q = np.asarray(points, float); q = q.reshape(-1, 3); sides = max(4, sides - 2) if self.far and sides > 5 else sides
        if self.far and len(q) > 3: q = q[np.unique(np.linspace(0, len(q) - 1, max(2, len(q) // 2)).round().astype(int))]
        n = len(q); r = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, np.size(r)), np.atleast_1d(r).astype(float)); step = np.gradient(q, axis=0) if n > 2 else np.tile(q[1] - q[0], (2, 1)); step /= np.maximum(1e-9, np.linalg.norm(step, axis=1))[:, None]
        long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); look = look or self.look(stuff, colour, light); u0 = self.r.uniform(0, 5)
        e = np.asarray(half, float) if half is not None else (V(0, 1, 0) if abs(step[0][1]) < .9 else V(1, 0, 0)); rows, norms = [], []
        span = (-np.pi / 2 - .15, np.pi / 2 + .15) if half is not None else (0, 2 * np.pi); ang = np.linspace(*span, (sides // 2 + 2 if half is not None else sides + 1)); bump = 1 + self.r.uniform(-1, 1, (n, len(ang))) * wobble * (0 if self.far else 1); bump[:, -1] = bump[:, 0]
        for i in range(n): e = unit(e - step[i] * (e @ step[i])); f = np.cross(step[i], e); d = np.cos(ang)[:, None] * e + np.sin(ang)[:, None] * f; norms.append(d); rows.append(q[i] + d * (r[i] * bump[i])[:, None])
        v = np.abs(np.linspace(-1, 1, len(ang))) if half is None else np.linspace(0, 1, len(ang)); self.grid(rows, np.stack(np.broadcast_arrays(u0 + long[:, None], v[None]), -1), look, norms, cover=cover)
        if caps and not self.far and half is None:
            for i, way in ((0, -1), (n - 1, 1)):
                if r[i] > .012: self.grid([rows[i], np.tile(q[i], (len(ang), 1))], np.tile((u0, .5), (2, len(ang), 1)), dict(look, c=look['c'] * .85), np.tile(step[i] * way, (2 * len(ang), 1)))
    def lathe(self, base, profile, stuff, sides=12, light=0, axis=(0, 1, 0), colour=None, look=None):
        """profile: (height, radius)"""
        axis = unit(np.asarray(axis, float)); e = unit(np.cross(axis, V(.3, .2, 1))); f = np.cross(axis, e); sides = max(6, sides // 2) if self.far else sides; ang = np.linspace(0, 2 * np.pi, sides + 1); look = look or self.look(stuff, colour, light); base = np.asarray(base, float)
        for (h0, r0), (h1, r1) in zip(profile[:-1], profile[1:]):
            d = np.cos(ang)[:, None] * e + np.sin(ang)[:, None] * f; lean = math.hypot(h1 - h0, r1 - r0) or 1; n = d * (h1 - h0) / lean - axis * (r1 - r0) / lean; v = (0, 1) if abs(h1 - h0) > .2 else (.4, .6)
            self.grid([base + axis * h0 + d * r0, base + axis * h1 + d * r1], np.stack([np.column_stack([ang * max(r0, r1), np.full(sides + 1, k)]) for k in v]), look, np.vstack([n, n]))
    def cloth(self, P, stuff, up=(0, 1, 0), both=True, strip=1.5, look=None, thick=.012, cover=None, light=0, inner=.55):
        """Rows x columns, the strip of the picture lies along the columns. Two sides, the lower one darker"""
        P = np.asarray(P, float); n, m = P.shape[:2]; down = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]); along = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1); look = look or self.look(stuff, light=light)
        count = max(1, round(down[-1] / strip)); cuts = [int(np.abs(down - down[-1] * k / count).argmin()) for k in range(count + 1)]; q = P.reshape(n, m, 3); du, dv = np.gradient(q, axis=1) if m > 2 else np.repeat(q[:, 1:] - q[:, :1], 2, 1), np.gradient(q, axis=0) if n > 2 else np.repeat(q[1:] - q[:1], 2, 0); N = np.cross(du, dv); N *= np.sign(N.sum((0, 1)) @ np.asarray(up, float)) or 1; N /= np.maximum(1e-9, np.linalg.norm(N, axis=2))[..., None]
        for a, b in zip(cuts[:-1], cuts[1:]):
            if b <= a: continue
            v = (down[a:b + 1] - down[a]) / (down[b] - down[a]); uv = np.stack(np.broadcast_arrays(along[a:b + 1], v[:, None]), -1); s = slice(a, b + 1); self.grid(q[s], uv, look, N[s], cover=cover)
            if both: self.grid(q[s] - N[s] * thick, uv, dict(look, c=look['c'] * inner, m=(look['m'][0], 0, look['m'][2])), -N[s])
    def quad(self, a, b, c, d, stuff, light=0, look=None, v=(0, 1), colour=None, seg=(1, 1)):
        """a b above, d c below, seen from the front"""
        a, b, c, d = (np.asarray(k, float) for k in (a, b, c, d)); s, t = np.linspace(0, 1, seg[0] + 1)[None, :, None], np.linspace(0, 1, seg[1] + 1)[:, None, None]; P = (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t; w = np.linalg.norm(b - a)
        self.grid(P, np.stack(np.broadcast_arrays(s[..., 0] * w + self.r.uniform(0, 3), v[0] + (v[1] - v[0]) * t[..., 0]), -1), look or self.look(stuff, colour, light), to=np.cross(d - a, b - a))
    def pane(self, a, b, c, d, *more, **how): self.quad(d, c, b, a, *more, **how)     # a b below, c d above, seen from the front
    def stone(self, c, size, stuff='rock', seed=None, detail=1, flat=.35, look=None, cut=0, cover=None, square=0):
        """A block that lay in the weather. cut: how many flat breaks. square: broken along its beds, the higher the sharper its corners"""
        v, f = ball(detail if not self.far else min(detail, 1)); r = np.random.default_rng(self.r.integers(1 << 30) if seed is None else seed); q = v * (1 + .12 * np.sin(v @ r.uniform(-4, 4, 3) + r.uniform(0, 6)) + .09 * np.sin(v @ r.uniform(-8, 8, 3) + r.uniform(0, 6)))[:, None]
        if square: q = q / (np.abs(v) ** square).sum(1)[:, None] ** (1 / square)
        for _ in range(cut): d = unit(r.normal(size=3)); k = r.uniform(.5, .78) if not square else r.uniform(.84, 1.12); over = np.maximum(0, q @ d - k); q = q - d * over[:, None]
        q = q * np.asarray(size, float); look = look or self.look(stuff); tri = q[f]; n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); soft = np.zeros_like(q)
        for k in range(3): np.add.at(soft, f[:, k], n)
        soft /= np.linalg.norm(soft, axis=1)[:, None]; n /= np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]; N = soft[f] * (1 - flat) + n[:, None] * flat; N = np.where(cut > 0, n[:, None] * .85 + soft[f] * .15, N); P = tri + np.asarray(c, float); wide = 2 * max(size)
        # Two ways to lay the picture on it, by where the face looks
        up = np.abs(n[:, 1]) > .6; U = np.where(up[:, None], tri[..., 0], np.where((np.abs(n[:, 0]) > np.abs(n[:, 2]))[:, None], tri[..., 2], tri[..., 0])); W = np.where(up[:, None], tri[..., 2], tri[..., 1]); uv = np.stack([U + r.uniform(0, 3), np.clip(W / wide + .5, 0, 1)], -1); self.soup(P, N, uv, look, cover)
    def soup(self, P, N, uv, look, cover=None, c=None):
        P, N, uv = (np.asarray(k, float).reshape(-1, k.shape[-1]) for k in (P, N, uv)); y, h, wide = ROWS[look['row']]; w = self.stack[-1]; mm = np.tile(np.array(look['m'], float), (len(P), 1))
        if cover is not None: mm[:, 1] = cover
        self.P.append(P @ w[:3, :3].T + w[:3, 3]); self.N.append(N @ w[:3, :3].T); self.U.append(np.column_stack([uv[:, 0] / wide, (y + 2.5 + np.clip(uv[:, 1], 0, 1) * (h - 5)) / SIZE + look.get('kind', 0)])); self.C.append(np.tile(look['c'], (len(P), 1)) if c is None else np.asarray(c).reshape(-1, 3)); self.M.append(mm); self.T.append(np.arange(len(P)).reshape(-1, 3) + self.count); self.count += len(P)
    def text(self, words, size, c, stuff='white', colour=None, width=None, turn=0, row='wood1'):
        """Painted: flat letters, the middle at c, seen from +z"""
        P, tri = letters(words, size); w = np.ptp(P[:, 0])
        if width and w > width: P = P * (width / w)
        P = np.column_stack([P[:, 0], P[:, 1], np.zeros(len(P))]); look = dict(self.look(stuff, colour, spread=.04), row=row); q = P[tri]; n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, 2]; q = np.where((n < 0)[:, None, None], q[:, ::-1], q)
        with self.at(*c, turn=turn): self.soup(q, np.tile(V(0, 0, 1), (len(q), 3, 1)), np.stack([q[..., 0], q[..., 1] / size * .5 + .5], -1), look, 0)
    def box(self, c, size, stuff, up=(0, 1, 0), **more):
        x, y, z = size; c = np.asarray(c, float)
        # No edge of concrete or cast iron is sharp
        if self.own and not self.far and 'chamfer' not in more and stuff in KINDS and min(size) > .28: more['chamfer'] = min(.05, .12 * min(size))
        self.board(c - V(x / 2, 0, 0), c + V(x / 2, 0, 0), z, y, up, stuff, **more)
    # A wall or a post nobody drives through: half sizes, middle, turn
    def block(self, half, c, turn=0):
        w = self.stack[-1]; p = w[:3, :3] @ V(*c) + w[:3, 3]; self.solid.append([*(round(float(k), 3) for k in half), *(round(float(k), 3) for k in p), round(turn + math.atan2(w[0, 2], w[0, 0]), 4)])

BALLS = {}
def ball(detail):
    if detail not in BALLS:
        import bmesh
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=detail + 1 if detail else 1, radius=1); BALLS[detail] = np.array([v.co[:] for v in bm.verts]), np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free()
    return BALLS[detail]
LETTERS = {}
def letters(words, size):
    if (words, size) not in LETTERS:
        import bpy
        c = bpy.data.curves.new('t', 'FONT'); c.body = words; c.size = size; c.resolution_u = 1; c.align_x = 'CENTER'; c.space_character = 1.08; c.offset = size * .012; o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); m.calc_loop_triangles()
        P = np.array([v.co[:2] for v in m.vertices]); T = np.array([t.vertices[:] for t in m.loop_triangles]); P[:, 1] -= (P[:, 1].max() + P[:, 1].min()) / 2; P[:, 0] -= (P[:, 0].max() + P[:, 0].min()) / 2; LETTERS[words, size] = P, T; bpy.data.objects.remove(o)
    return LETTERS[words, size]

def shade(part, rays=48, reach=5.):
    """How much of the sky each point sees, among all that stands there and over the ground"""
    from mathutils.bvhtree import BVHTree
    P, N, T = np.concatenate(part.P), np.concatenate(part.N), np.concatenate(part.T); body = P.tolist(); faces = T.tolist()
    if part.floor is not None: k = len(body); s = 60; body += [[-s, part.floor, -s], [s, part.floor, -s], [s, part.floor, s], [-s, part.floor, s]]; faces += [[k, k + 2, k + 1], [k, k + 3, k + 2]]
    tree = BVHTree.FromPolygons(body, faces); key = np.round(np.column_stack([P, N * .2]), 3); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = back.ravel(); i = np.arange(rays) + .5; z = np.sqrt(1 - i / rays * .97); a = i * 2.399963; rim = np.sqrt(1 - z * z); D = np.column_stack([np.cos(a) * rim, np.sin(a) * rim, z]); out = np.zeros(len(first))
    for j, k in enumerate(first):
        n = N[k]; e = unit(np.cross(n, V(.31, .9, .2) if abs(n[1]) < .8 else V(1, 0, .1))); f = np.cross(n, e); p = P[k] + n * .02; total = 0.
        if part.floor is not None and p[1] < part.floor: p = p + V(0, part.floor - p[1] + .02, 0)
        for d in (D @ np.array([e, f, n])).tolist():
            hit = tree.ray_cast(p.tolist(), d, reach)[3]; total += 1 if hit is None else min(1, hit / reach) ** .7
        out[j] = total / rays
    return out[back]

def finish(part, rays):
    """Shade, dirt from the ground, and one list of points"""
    P, N, U, C, M, T = (np.concatenate(k) for k in (part.P, part.N, part.U, part.C, part.M, part.T)); ao = shade(part, rays); lit = M[:, 2] > 0
    wave = lambda k, s: .5 + .5 * np.sin(P[:, 0] * k + np.sin(P[:, 2] * k * .7 + s) * 1.7 + P[:, 1] * k * .5 + s)
    # Splashed from the ground, darker where it is damp, and bleached above
    if part.dirty: high = .9 + .7 * wave(2.3, 1); k = part.dirty * smooth(high, .0, P[:, 1]) * (.55 + .45 * wave(5.1, 3)); k = np.where(P[:, 1] < 0, part.dirty, k)[:, None] * ~lit[:, None]; C = C * (1 - k) + part.earth * k * (.8 + .4 * wave(3.3, 2))[:, None]
    C = C * (.86 + .28 * wave(1.1, 5))[:, None] if not part.far else C; C = np.where(lit[:, None], C, C * (.30 + .70 * ao[:, None] ** 1.15)); M = np.column_stack([M[:, 0], M[:, 1] * np.interp(P[:, 1], (.0, 2.5), part.cover) if any(part.cover) else M[:, 1] * 0, M[:, 2], ao])
    rows = np.column_stack([np.round(P, 4), np.round(N, 2), np.round(U, 4), np.round(C, 3), np.round(M, 2)]); _, first, back = np.unique(rows, axis=0, return_index=True, return_inverse=True); T = back.ravel()[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; order = np.argsort(first); place = np.empty(len(first), int); place[order] = np.arange(len(first)); first = first[order]
    return dict(P=P[first], N=N[first], U=U[first], C=np.clip(C[first], 0, 1), M=np.clip(M[first], 0, 1), T=place[T], solid=part.solid, name=part.name)

def even(near, far):
    """The simple shape as light as the full one seen from aside: nobody sees them change"""
    def mean(d):
        a, b, c = (d['P'][d['T'][:, k]] for k in range(3)); n = np.cross(b - a, c - a); size = np.linalg.norm(n, axis=1) * (np.abs(n[:, 1]) < .5 * np.linalg.norm(n, axis=1)) * (d['M'][d['T'][:, 0], 2] <= 0)
        size = size ** 2        # The wall counts, not the frames of its windows
        return (d['C'][d['T']].mean(1) * size[:, None]).sum(0) / max(size.sum(), 1e-6)
    a, b = mean(near), mean(far); k = np.clip(a / np.maximum(b, 1e-3), .35, 1.5) if b.sum() > 0 and a.sum() > 0 else 1; lit = far['M'][:, 2] > 0
    far['C'] = np.where(lit[:, None], far['C'], np.clip(np.round(far['C'] * k, 3), 0, 1))

# ----------------------------------------------------------------------------------------------------------------------------- Carpentry

def free(a, b, holes):
    """What is left between a and b"""
    out = [(a, b)]
    for c, d in holes: out = [k for e, f in out for k in ((e, min(f, c)), (max(e, d), f)) if k[1] - k[0] > .05]
    return out

def wall(p, a, b, y0, y1, out, holes=(), kind='log', course=.26, stuff='log', top=None, over=0., inner=True):
    """From a to b on the ground plan. holes: (from, to, below, above). top: how high it is at a share of its length, for a gable"""
    a, b, o = V(a[0], 0, a[1]), V(b[0], 0, b[1]), V(out[0], 0, out[1]); long = np.linalg.norm(b - a); way = (b - a) / long; crown = top or (lambda s: y1); highest = max(crown(s) for s in np.linspace(0, 1, 41)); at = lambda u, y, k=0.: a + way * u + V(0, y, 0) + o * k
    if p.far: course *= 3 if kind == 'log' else 4
    if kind == 'upright':
        n = max(1, round(long / course)); w = long / n
        for i in range(n):
            u = (i + .5) * w; high = min(crown((u - w * .4) / long), crown((u + w * .4) / long))
            for lo, hi in free(y0, high, [(h[2], h[3]) for h in holes if h[0] < u < h[1]]): p.board(at(u, lo - p.r.uniform(0, .05), p.r.uniform(-.006, .012)), at(u, hi), w * .97, .035, o, stuff, seg=2, skip='b', ends=False, rough=.004)
    else:
        n = max(1, round((highest - y0) / course)); h = (highest - y0) / n
        for i in range(n):
            y = y0 + (i + .5) * h; inside = [s for s in np.linspace(0, 1, 81) if crown(s) >= y + h * .1]
            if not inside: continue
            lo, hi = inside[0] * long, inside[-1] * long; e = over if y < y1 else 0; e *= .75 + .25 * (i % 2)
            for u, v in free(lo - e, hi + e, [(k[0], k[1]) for k in holes if k[2] < y < k[3]]):
                if kind == 'log': p.pole([at(u + (v - u) * s, y) for s in (np.linspace(0, 1, 2 if p.far else max(2, round((v - u) / 1.7) + 1)))], h * .56, stuff, 7, half=o, wobble=.03)
                else:
                    cuts = [u, v] if p.far or v - u < 2.6 else [u, u + (v - u) * p.r.uniform(.3, .7), v]
                    for c, d in zip(cuts[:-1], cuts[1:]): p.board(at(c + .008, y, .012), at(d - .008, y, p.r.uniform(.008, .02)), h * 1.12, .032, unit(o + V(0, .1, 0)), stuff, skip='b', ends=False, rough=.004)
    if kind == 'log' and over and not p.far:
        for u in (-over, long + over): [p.lathe(at(u * 1., y0 + (i + .5) * h, 0) - way * np.sign(u) * .02, [(0, h * .56), (.012, h * .3), (.013, .0)], 'log', 7, axis=way * (1 if u > 0 else -1), colour='#a88560') for i in range(n) if y0 + (i + .5) * h < y1]
    if inner: q = [V(*at(0, y0, -.05)), V(*at(long, y0, -.05))]; p.quad(q[0] + V(0, y1 - y0, 0), q[1] + V(0, y1 - y0, 0), q[1], q[0], 'ink')

def window(p, c, out, w, h, lit=1., stuff='dark', shutter=None, snow=False, cross=True):
    """Its middle at c"""
    with p.at(*c, turn=math.atan2(out[0], out[1])):
        p.quad((-w / 2, h / 2, .01), (w / 2, h / 2, .01), (w / 2, -h / 2, .01), (-w / 2, -h / 2, .01), 'glow' if lit else 'glass', light=lit, seg=(1, 1) if p.far else (2, 2), v=(.3, .7))
        for x in (-1, 1): p.board((x * (w / 2 + .05), -h / 2 - .1, .05), (x * (w / 2 + .05), h / 2 + .1, .05), .12, .09, (0, 0, 1), stuff, skip='b', seg=1)
        for y in (-1, 1): p.board((-w / 2 - .16, y * (h / 2 + .05), .07), (w / 2 + .16, y * (h / 2 + .05), .07), .12, .12, (0, 0, 1), stuff, skip='b', seg=1)
        if p.far: return
        if cross: p.board((0, -h / 2, .03), (0, h / 2, .03), .045, .04, (0, 0, 1), stuff, skip='b', seg=1, ends=False); [p.board((-w / 2, y, .03), (w / 2, y, .03), .04, .035, (0, 0, 1), stuff, skip='b', seg=1, ends=False) for y in ((0,) if h < 1.1 else (-h / 6, h / 6))]
        if shutter:
            for x in (-1, 1):
                for k in range(3): p.board((x * (w / 2 + .2 + k * .14), -h / 2, .06), (x * (w / 2 + .2 + k * .14), h / 2, .06), .135, .03, (0, 0, 1), shutter, skip='b', seg=1)
                for y in (-.3, .3): p.board((x * (w / 2 + .13), y * h, .085), (x * (w / 2 + .55), y * h, .085), .08, .025, (0, 0, 1), stuff, skip='b', seg=1)
        if snow: drift(p, (0, -h / 2 + .01, .1), (w + .2, .05, .12))

def door(p, c, out, w=.95, h=2., stuff='dark', open_=0.):
    with p.at(*c, turn=math.atan2(out[0], out[1])):
        n = 1 if p.far else 5
        with p.at(-w / 2, 0, .02, turn=-open_): [p.board((w * (i + .5) / n, 0, 0), (w * (i + .5) / n, h, 0), w / n * .97, .05, (0, 0, 1), stuff, skip='b', seg=2) for i in range(n)]; p.far or [p.board((.05, h * k, .035), (w - .05, h * k, .035), .12, .03, (0, 0, 1), stuff, skip='b', seg=1) for k in (.16, .82)]; p.far or p.pole([(w - .1, 1., .03), (w - .1, 1.02, .09), (w - .22, 1.02, .09)], .014, 'black', 5)
        for x in (-1, 1): p.board((x * (w / 2 + .07), 0, .04), (x * (w / 2 + .07), h + .12, .04), .14, .1, (0, 0, 1), stuff, skip='b')
        p.board((-w / 2 - .2, h + .08, .05), (w / 2 + .2, h + .08, .05), .16, .12, (0, 0, 1), stuff, skip='b')

def drift(p, c, size, steps=(6, 3)):
    """Snow that lies on something"""
    n, m = (3, 2) if p.far else steps; x, z = np.linspace(-1, 1, n + 1), np.linspace(-1, 1, m + 1); X, Z = np.meshgrid(x, z); high = ((1 - np.abs(X) ** 4) * (1 - np.abs(Z) ** 3)) ** .5 * (1 + .25 * np.sin(X * 5 + c[0] * 7)); Pn = np.stack([c[0] + X * size[0] / 2, c[1] + high * size[1], c[2] + Z * size[2] / 2], -1); p.cloth(Pn, 'snow', both=False, strip=3)

def snowfield(p, A, B, C, D, thick=.2, steps=(12, 8), hang=.12, seed=0, bare=.0):
    """On a roof: A B along the ridge, D C along the eave. Thick, hanging over the eave, slid off in places"""
    A, B, C, D = (V(*k) for k in (A, B, C, D)); n, m = (5, 4) if p.far else steps; s, t = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, m + 1)); q = (A + (B - A) * s[..., None]) * (1 - t[..., None]) + (D + (C - D) * s[..., None]) * t[..., None]; up = unit(np.cross(D - A, B - A)); up = up * np.sign(up[1])
    long = np.linalg.norm(B - A); wave = .5 + .5 * np.sin(s * long * 1.3 + seed) * np.cos(t * 4 + s * long * .6 + seed * 2); rim = np.minimum(1, np.minimum(s, 1 - s) * long / .35) ** .5 * np.minimum(1, (1 - t) * 6 + .0) ** .5; edge = bare * (.5 + .5 * np.sin(s * long * 1.9 + seed * 3)); t2 = t * (1 - edge); q = (A + (B - A) * s[..., None]) * (1 - t2[..., None]) + (D + (C - D) * s[..., None]) * t2[..., None]
    q = q + up * (thick * (.55 + .6 * wave) * rim)[..., None]; down = unit(D - A)
    q[-1] += down * hang - up * thick * .2 * (.6 + wave[-1:].T); p.cloth(q, 'snow', both=False, strip=2.4)

def shingles(p, A, B, C, D, rows=11, stuff='shake', thick=.045):
    """A roof of boards. A B along the ridge, D C along the eave"""
    A, B, C, D = (V(*k) for k in (A, B, C, D)); up = unit(np.cross(D - A, B - A)); up = up * np.sign(up[1]); rows = max(3, rows // 3) if p.far else rows; down = unit(D - A); slope = np.linalg.norm(D - A)
    for i in range(rows):
        s = (i + .62) / rows; cuts = [0, 1] if p.far else sorted([0, 1, *(np.clip((np.arange(1, 3) + p.r.uniform(-.25, .25, 2)) / 3, .1, .9))])
        for a, b in zip(cuts[:-1], cuts[1:]): L, R = A + (D - A) * s, B + (C - B) * s; k = up * (.02 + p.r.uniform(0, .02)) + down * p.r.uniform(-.03, .03); p.board(L + (R - L) * a + k, L + (R - L) * b + k, slope / rows * 1.35, thick, unit(up + down * .10), stuff, seg=None, skip='b' if not p.far else '', ends=a in (0, 1) or b == 1, rough=.012)

def sheets(p, A, B, C, D, stuff='iron', wide=.95, mix=.35, bent=.05):
    """A roof of corrugated iron"""
    A, B, C, D = (V(*k) for k in (A, B, C, D)); long = np.linalg.norm(B - A); n = max(1, round(long / wide / (3 if p.far else 1))); up = unit(np.cross(D - A, B - A)); up = up * np.sign(up[1])
    for i in range(n):
        a, b = max(0, (i - .03) / n), min(1, (i + 1.03) / n); slip = p.r.uniform(-1, 1) * bent * (0 if p.far else 1); lift = up * (.012 * (i % 2) + p.r.uniform(0, .012)); s = np.linspace(0, 1, 2 if p.far else 4)[:, None]; down = unit(D - A); q = np.stack([(A + (B - A) * k) * (1 - s) + (D + (C - D) * k) * s + lift + down * slip + up * (s ** 6 * p.r.uniform(-.03, .06)) for k in (a, b)], 1); p.cloth(q, 'rust' if p.r.random() < mix else stuff, strip=1.9, thick=.014, inner=.4)

def rail(p, a, b, high=.95, posts=None, stuff='log', kind='bars', r=.05):
    a, b = V(*a), V(*b); long = np.linalg.norm(b - a); n = posts or max(1, round(long / 1.7)); up = V(0, high, 0)
    for i in range(n + 1): c = a + (b - a) * i / n; p.pole([c, c + up * 1.04], r * 1.1, stuff, 6)
    p.pole([a + up, (a + b) / 2 + up + V(0, -.01, 0), b + up], r, stuff, 6)
    if kind == 'bars': [p.pole([a + up * k, b + up * k], r * .75, stuff, 5, caps=False) for k in (.38, .7)]
    elif kind == 'rope': [p.pole([a + (b - a) * (i + s) / n + up * k - V(0, .1 * math.sin(s * math.pi), 0) for i in range(n) for s in (0, .5)] + [b + up * k], .016, 'rope', 4, caps=False) for k in (.35, .68)]
    else:
        for i in range(n):
            c, d = a + (b - a) * i / n, a + (b - a) * (i + 1) / n; p.pole([c + up * .15, d + up * .95], r * .65, stuff, 5, caps=False); p.pole([c + up * .95, d + up * .15], r * .65, stuff, 5, caps=False)

def stairs(p, c, turn, wide, high, below=1.2, stuff='board', rise=.2, run=.27, side='dark', hold=True):
    """Down from c towards the visitor, on into the ground"""
    with p.at(*c, turn=turn):
        n = math.ceil((high + below) / rise); e = V(0, -n * rise, n * run)
        for x in (-1, 1): p.board((x * wide / 2, -.06, .02), V(x * wide / 2, -.06, .02) + e, .24, .06, (1, 0, 0), side, ends=False)
        for i in range(n if not p.far else 0): p.board((-wide / 2, -(i + 1) * rise + .02, (i + .6) * run), (wide / 2, -(i + 1) * rise + .02, (i + .6) * run), .28, .045, (0, 1, 0), stuff, seg=1, rough=.006)
        if p.far: p.quad((-wide / 2, 0, 0), (wide / 2, 0, 0), V(wide / 2, 0, 0) + e, V(-wide / 2, 0, 0) + e, stuff)
        if hold and not p.far:
            for x in (-1, 1): q = high / rise * V(0, -rise, run); p.pole([(x * wide / 2, .9, 0), V(x * wide / 2, .9, 0) + q], .035, side if side in ('log', 'bamboo') else 'log', 5); [p.pole([V(x * wide / 2, -.1, 0) + q * k, V(x * wide / 2, .9, 0) + q * k], .035, 'log', 5) for k in (.5, 1.)]

def lantern(p, c, size=1., light=1., hang=0.):
    x, y, z = c; k = size
    if hang and not p.far: p.pole([(x, y + .2 * k, z), (x, y + .2 * k + hang, z)], .008, 'black', 4, caps=False)
    if p.far: return p.box((x, y, z), (.16 * k, .24 * k, .16 * k), 'glow', light=light)
    p.lathe((x, y - .15 * k, z), [(0, .001), (.0, .085 * k), (.04 * k, .085 * k), (.05 * k, .06 * k)], 'black', 7); p.lathe((x, y - .10 * k, z), [(0, .055 * k), (.09 * k, .068 * k), (.18 * k, .055 * k)], 'glow', 7, light=light); p.lathe((x, y + .08 * k, z), [(0, .1 * k), (.05 * k, .06 * k), (.1 * k, .025 * k), (.11 * k, .0)], 'black', 7)

def barrel(p, c, stuff='rusty', r=.29, h=.88, lying=None, bands=True):
    a = (0, 1, 0) if lying is None else (math.cos(lying), 0, math.sin(lying)); prof = [(0, 0), (0, r * .95), (.02, r), (h * .33, r), (h * .345, r * 1.035), (h * .36, r), (h * .66, r), (h * .675, r * 1.035), (h * .69, r), (h - .02, r), (h, r * .95), (h - .02, r * .9), (h - .02, 0)] if bands and not p.far else [(0, 0), (0, r), (h, r), (h, 0)]; p.lathe(c, prof, stuff, 12, axis=a)

def can(p, c, turn=0, stuff='can', size=1.):
    with p.at(*c, turn=turn):
        k = size; p.board((0, 0, 0), (0, .4 * k, 0), .33 * k, .15 * k, (0, 0, 1), stuff, chamfer=.03 * k)
        if not p.far: p.pole([(-.09 * k, .4 * k, 0), (-.08 * k, .455 * k, 0), (.08 * k, .455 * k, 0), (.09 * k, .4 * k, 0)], .014 * k, stuff, 5, caps=False); p.lathe((.13 * k, .4 * k, 0), [(0, .03 * k), (.045 * k, .03 * k), (.046 * k, 0)], 'black', 6)

def crate(p, c, size=(.7, .45, .5), turn=0, stuff='board', lid=True):
    w, h, d = size
    with p.at(*c, turn=turn):
        if p.far: return p.box((0, h / 2, 0), size, stuff)
        p.box((0, h / 2, 0), (w - .05, h - .04, d - .05), 'ink', ends=True)
        for y in (.17, .5, .83):
            for s in (-1, 1): p.board((-w / 2, h * y, s * d / 2), (w / 2, h * y, s * d / 2), h * .3, .03, (0, 0, s), stuff, seg=1, skip='b'); p.board((s * w / 2, h * y, -d / 2), (s * w / 2, h * y, d / 2), h * .3, .03, (s, 0, 0), stuff, seg=1, skip='b')
        if lid: [p.board((-w / 2 - .02, h + .01, d * k), (w / 2 + .02, h + .01, d * k), d * .32, .03, (0, 1, 0), stuff, seg=1) for k in (-.34, 0, .34)]
        for x in (-1, 1): [p.board((x * w * .42, 0, s * (d / 2 + .02)), (x * w * .42, h, s * (d / 2 + .02)), .07, .025, (0, 0, s), 'dark', seg=1, skip='b') for s in (-1, 1)]

def coil(p, c, r=.22, turns=3, stuff='rope', axis='y', thick=.022):
    n = 7 if p.far else 9; q = [[math.cos(a) * r * (1 + .06 * math.sin(a * 3.1)), k * thick * 1.7, math.sin(a) * r] for k, a in ((i / n, i / n * 2 * math.pi) for i in range((1 if p.far else turns) * n + 1))]; q = np.array(q)
    if axis == 'z': q = q[:, [0, 2, 1]]; q[:, 1] *= 1.25
    p.pole(q + V(*c), thick, stuff, 4, caps=False)

def lashing(p, c, r, axis=(0, 1, 0), turns=4, thick=.022):
    """Rope around a joint"""
    axis = unit(V(*axis))
    if p.far: return
    e = unit(np.cross(axis, V(.3, .2, 1))); f = np.cross(axis, e); n = 7; p.pole([V(*c) + (e * math.cos(a) + f * math.sin(a)) * (r + thick * .5) + axis * thick * 1.9 * (a / 2 / math.pi - turns / 2) for a in np.arange(turns * n + 1) / n * 2 * math.pi], thick, 'rope', 4, caps=False)

def rope(p, a, b, sag=.3, r=.014, n=6, stuff='rope'):
    a, b = V(*a), V(*b); s = np.linspace(0, 1, (3 if p.far else n) + 1); p.pole((a + (b - a) * s[:, None]) - V(0, 1, 0) * (4 * sag * s * (1 - s))[:, None], r, stuff, 4, caps=False)

def flag(p, a, w, h, stuff, wind=.15, both=True, steps=(6, 4), strip=None, up=(0, 0, 1), phase=0.):
    """Cloth that hangs from its upper edge, from a to the right"""
    n, m = (2, 2) if p.far else steps; x, y = np.meshgrid(np.linspace(0, w, n + 1), np.linspace(0, -h, m + 1)); p.cloth(np.stack([a[0] + x, a[1] + y - .02 * np.sin(x / w * 9) * (-y / h), a[2] + wind * np.sin(x / w * 5 + phase + y * 1.4) * (-y / h)], -1), stuff, up=up, both=both, strip=strip or h)

def plinth(p, x0, x1, z0, z1, top, deep, stuff='stone', lean=.12):
    """Walls of stone down into the ground"""
    k = (top - deep) * lean / 2; T, B = [(x0, z1), (x1, z1), (x1, z0), (x0, z0)], [(x0 - k, z1 + k), (x1 + k, z1 + k), (x1 + k, z0 - k), (x0 - k, z0 - k)]; n = max(1, round((top - deep) / 1.5))
    for i in range(4):
        a, b, c, d = T[i], T[(i + 1) % 4], B[(i + 1) % 4], B[i]; at = lambda q, r, s: V(q[0] + (r[0] - q[0]) * s, top + (deep - top) * s, q[1] + (r[1] - q[1]) * s)
        for j in range(n): p.quad(at(a, d, j / n), at(b, c, j / n), at(b, c, (j + 1) / n), at(a, d, (j + 1) / n), stuff, seg=(1 if p.far else 5, 1), look=dict(p.look(stuff), c=p.look(stuff)['c']))
    if not p.far:
        for i in range(4):
            a, b = V(T[i][0], top, T[i][1]), V(T[(i + 1) % 4][0], top, T[(i + 1) % 4][1]); long = np.linalg.norm(b - a); u = 0
            while u < long - .1: w = min(p.r.uniform(.5, .95), long - u); c = a + (b - a) * (u + w / 2) / long; e = unit(b - a); p.board(a + (b - a) * u / long, a + (b - a) * (u + w * .97) / long, .4, .14, (0, 1, 0), 'rock' if stuff == 'stone' else stuff if stuff == 'concrete' else 'red', seg=1, skip='b', rough=.01); u += w

def mast(p, c, high, wide=.32, stuff='steel', steps=9):
    """A light lattice with aerials"""
    with p.at(*c):
        q = [V(math.cos(a), 0, math.sin(a)) * wide for a in (.5, 2.6, 4.7)]; top = V(0, high, 0)
        for k in q: p.pole([k, k * .35 + top], .028, stuff, 4, caps=False)
        for i in range(steps if not p.far else 0):
            s, t = i / steps, (i + 1) / steps
            for j in range(3): a, b = q[j], q[(j + 1) % 3]; p.pole([a * (1 - .65 * s) + top * s, b * (1 - .65 * t) + top * t], .013, stuff, 4, caps=False)
        p.pole([top * .97, top + V(0, 1.5, 0)], .018, stuff, 4); [p.pole([V(-.45 + .1 * i, high + .3 + i * .35, 0), V(.45 - .1 * i, high + .3 + i * .35, 0)], .011, stuff, 4, caps=False) for i in range(0 if p.far else 3)]; p.lathe((0, high + 1.5, 0), [(0, .05), (.1, .05), (.1, 0)], 'glow', 6, light=1., colour='#ff5a3a')

def windsock(p, c, high, turn=.4):
    with p.at(*c, turn=turn):
        p.pole([(0, 0, 0), (0, high, 0)], [.05, .035], 'steel', 6); n, m = 6 if not p.far else 2, 9 if not p.far else 6; ang = np.linspace(0, 2 * math.pi, m + 1)
        for i in range(n): s0, s1 = i / n, (i + 1) / n; ring = lambda s: np.stack([.1 + s * 1.7 - .02 + 0 * ang, high - .16 - .32 * s ** 2 + np.cos(ang) * (.21 - .09 * s), np.sin(ang) * (.21 - .09 * s) + .06 * math.sin(s * 5)], -1); r0, r1 = ring(s0), ring(s1); p.grid([r0, r1], np.stack([np.column_stack([ang * .2, np.full(m + 1, k)]) for k in (.2, .8)]), p.look('orange' if i % 2 == 0 else 'cream', '#c0301e' if i % 2 == 0 else None), np.vstack([r0 - r0[:-1].mean(0), r1 - r1[:-1].mean(0)]))

# -------------------------------------------------------------------------------------------------------------------------------- Models

# Clear for every car: metres to each side of the middle, and up
CLEAR = 4.62
def legs(p, x, deep=4.):
    for s in (-1, 1): p.block((.24, 3.4, .24), (s * x, 2.4, 0))

# NEXX Peak: peeled logs, snow, red and white poles
def peak_start(p):
    x = CLEAR + .42
    for s in (-1, 1):
        for z in (-.62, .62): p.pole([(s * (x + .12), -4.4, z * 1.7), (s * (x + .02), 1., z * 1.15), (s * x, 8.1, z * .55)], [.27, .24, .19], 'log', 9, wobble=.03)
        for y in (1.1, 3.1, 5.0): p.pole([(s * (x + .02), y, -1.1 + y * .05), (s * (x + .02), y + .02, 1.1 - y * .05)], .1, 'log', 6)
        p.board((s * (x + .02), 1.2, -.75), (s * (x + .02), 3., .7), .16, .07, (1, 0, 0), 'dark', skip='')
        p.board((s * (x + .02), 3.2, .7), (s * (x + .02), 4.9, -.62), .16, .07, (1, 0, 0), 'dark', skip='')
        for z in (-.42, .42): lashing(p, (s * x, 5.72, z * .95), .2); lashing(p, (s * x, 7.72, z * .85), .19)
        p.pole([(s * (x - .05), 5.06, .44), (s * (x - 1.05), 5.6, .3)], .08, 'log', 6)
        lantern(p, (s * (x - .62), 5.46, .72), 1.5); p.board((s * (x + .1), 5.35, .5), (s * (x - .8), 5.35, .64), .08, .06, (0, 1, 0), 'dark')
        for k in range(4): p.board((s * (x + .02) - .24, 1.55 + k * .5, .98 - k * .035), (s * (x + .02) + .24, 1.55 + k * .5, .98 - k * .035), .46, .03, (0, 0, 1), 'paint' if k % 2 == 0 else 'white', seg=1, skip='b') if not p.far or k < 2 else None
    for y, z, r in ((5.66, .34, .19), (5.66, -.34, .18), (7.62, .28, .17), (7.62, -.28, .17)): p.pole([(-6.2 + (y > 6) * .3, y + .02, z), (-2, y - .02, z), (2, y - .03, z), (6.2 - (y > 6) * .3, y + .03, z)], [r, r * .94, r * 1.02], 'log', 9, wobble=.02)
    p.box((0, 6.65, -.04), (5.7, 1.3, .1), 'dark', up=(0, 1, 0)); [p.board((-2.9, 6.65 + k * .7, .02), (2.9, 6.65 + k * .7, .02), .14, .14, (0, 0, 1), 'log') for k in (-1, 1)]
    A, B = (-6.1, 8.62, 0), (6.1, 8.62, 0)
    for s in (-1, 1): shingles(p, A, B, (6.1, 7.86, s * 1.25), (-6.1, 7.86, s * 1.25), 4); snowfield(p, (-6.05, 8.68, 0), (6.05, 8.68, 0), (6.05, 7.95, s * 1.2), (-6.05, 7.95, s * 1.2), .22, (18, 4), .1, s * 2, .25)
    for x_ in (-4.6, 0, 4.6): p.pole([(x_, 7.7, -.95), (x_, 8.55, 0)], .07, 'log', 5); p.pole([(x_, 7.7, .95), (x_, 8.55, 0)], .07, 'log', 5)
    for s in (-1, 1): p.pole([(s * 5.9, 7.7, .3), (s * 5.95, 7.7, 1.0)], .05, 'dark', 5); flag(p, (s * 5.9 - .2, 7.6, 1.), .42, 1.5, 'orange', .05, steps=(2, 4), up=(0, 0, 1))
    legs(p, x + .05)

def peak_checkpoint(p):
    x = CLEAR + .3
    for s in (-1, 1):
        p.pole([(s * x, -4.4, 0), (s * x, 3, 0), (s * (x - .04), 8.0, 0)], [.2, .18, .14], 'log', 8, wobble=.02); p.pole([(s * (x + 1.5), -3.5, -.1), (s * (x + .05), 5.2, 0)], .12, 'log', 6)
        for k in range(2 if p.far else 5): p.lathe((s * x, 1.1 + k * .55 * (2 if p.far else 1), 0), [(0, .205), (.27, .203)], 'paint' if k % 2 == 0 else 'white', 9)
        lashing(p, (s * x, 5.62, 0), .17); lashing(p, (s * x, 7.55, 0), .15); lantern(p, (s * (x - .55), 5.5, .46), 1.3)
    p.pole([(-5.9, 5.62, .2), (0, 5.55, .2), (5.9, 5.65, .2)], .15, 'log', 8, wobble=.02); p.pole([(-5.6, 7.55, .18), (0, 7.5, .18), (5.6, 7.53, .18)], .13, 'log', 8, wobble=.02)
    p.box((0, 6.62, -.02), (5.6, 1.26, .08), 'dark')
    for s in (-1, 1): p.pole([(s * 2.75, 5.6, .1), (s * 2.75, 7.6, .1)], .07, 'log', 6); p.pole([(s * 4.7, 5.6, .1), (s * 2.9, 7.4, .1)], .06, 'log', 5)
    drift(p, (0, 7.62, .18), (10.6, .16, .3), (14, 2)); drift(p, (4.05, 5.74, .2), (2.2, .1, .26)); drift(p, (-4.1, 5.74, .2), (2.1, .1, .26))
    # A box of the rescue on one side, a rope on the other
    p.box((x + .02, 1.75, .3), (.52, .62, .34), 'paint', chamfer=.02); p.box((x + .02, 2.08, .32), (.62, .05, .46), 'dark'); drift(p, (x + .02, 2.1, .32), (.62, .1, .46), (4, 2)); p.text('SOS', .2, (x + .02, 1.75, .48), 'white'); coil(p, (-x, 1.9, .2), .2, 4, axis='z')
    for s in (-1, 1): rope(p, (s * (x - .02), 7.7, 0), (s * (x + 2.1), -2.5, -.6), .1, .012, 3, 'steel')
    legs(p, x)

def peak_hero(p):
    W, D, F, E, R = 3.9, 3.7, .75, 3.55, 6.35      # Half of the width and depth, floor, eave, ridge
    plinth(p, -W - .25, W + .25, -D - .25, D + 2.15, F - .06, -4.6)
    gable = lambda s: E + (R - E - .12) * (1 - abs(2 * s - 1))
    holes_f = [(1.35, 2.75, 1.55, 2.75), (3.65, 4.75, 0, 2.9), (5.35, 6.75, 1.55, 2.75), (3.2, 4.6, 4.15, 5.1)]
    side = [(1.3, 2.6, 1.55, 2.75), (4.7, 6., 1.55, 2.75)]
    wall(p, (-W, D), (W, D), F, E, (0, 1), holes_f, 'log', .27, top=gable, over=.28); wall(p, (W, -D), (-W, -D), F, E, (0, -1), [(3.2, 4.6, 1.55, 2.75)], 'log', .27, top=gable, over=.28)
    wall(p, (-W, -D), (-W, D), F, E, (-1, 0), side, 'log', .27, over=.28); wall(p, (W, D), (W, -D), F, E, (1, 0), side, 'log', .27, over=.28)
    for u, y, w, h in ((2.05, 2.15, 1.3, 1.1), (6.05, 2.15, 1.3, 1.1)): window(p, (-W + u, y, D + .05), (0, 1), w, h, 1, shutter='green', snow=True)
    window(p, (0, 4.62, D + .05), (0, 1), 1.3, .85, .8, snow=True); window(p, (0, 2.15, -D - .05), (0, -1), 1.3, 1.1, .7, snow=True); door(p, (.3, F, D + .06), (0, 1), 1., 2.05)
    for z, k in ((-1.75, 1), (1.65, 0)): window(p, (-W - .05, 2.15, z), (-1, 0), 1.2, 1.1, 1 - .3 * k, snow=True, shutter='green'); window(p, (W + .05, 2.15, -z), (1, 0), 1.2, 1.1, .9 * k, snow=True, shutter='green')
    # The deck in front, under the long roof
    for i in range(2 if p.far else 9): d = 2.1 / (2 if p.far else 9); p.board((-W - .2, F, D + .12 + d * (i + .5)), (W + .2, F, D + .12 + d * (i + .5)), d * .95, .07, (0, 1, 0), 'grey', rough=.006)
    z1 = D + 2.05; zr = D + 2.45; zb = -D - .75
    for x in (-W, -1.35, 1.75, W): p.pole([(x, F, z1), (x, E - .06 + (abs(x) < 3) * .02, z1)], [.14, .12], 'log', 8, wobble=.02); [p.pole([(x + s * .08, E - .85, z1), (x + s * .7, E - .12, z1)], .06, 'log', 5) for s in (-1, 1) if abs(x + s) < W]
    p.pole([(-W - .75, E, z1), (0, E - .03, z1), (W + .75, E, z1)], .15, 'log', 8, wobble=.02)
    for x in (-W, W): p.pole([(x, E + .04, zb), (x, E + .06, 0), (x, E + .04, zr)], .15, 'log', 8, wobble=.02); p.pole([(x * .5, (E + R) / 2 - .1, zb), (x * .5, (E + R) / 2 - .1, zr)], .11, 'log', 6)
    p.pole([(0, R - .12, zb), (0, R - .12, zr + .15)], .14, 'log', 8); [p.pole([(s * (W + .7), E - .42, zr - .2), (0, R - .3, zr - .2)], .1, 'log', 6) for s in (-1, 1)]; p.pole([(-1.7, 5.05, zr - .2), (1.7, 5.05, zr - .2)], .09, 'log', 6); p.pole([(0, 5.05, zr - .2), (0, R - .3, zr - .2)], .09, 'log', 6)
    rail(p, (-W, F, z1), (-1.35, F, z1), .92, 2, kind='cross'); rail(p, (1.75, F, z1), (W, F, z1), .92, 2, kind='cross'); [rail(p, (s * W, F, D + .2), (s * W, F, z1), .92, 1, kind='cross') for s in (-1, 1)]
    stairs(p, (.2, F, z1 + .12), 0, 1.9, F, 2.4, 'grey')
    # The roof
    o = W + 1.0; low = E - (R - E) / W * 1.0 + .16
    for s in (-1, 1):
        shingles(p, (0, R + .1, zb), (0, R + .1, zr), (s * o, low, zr), (s * o, low, zb), 11); snowfield(p, (0, R + .16, zb + .03), (0, R + .16, zr - .03), (s * o, low + .07, zr - .03), (s * o, low + .07, zb + .03), .3, (18, 10), .16, 1.4 * s, .3)
        for z in (zb, zr): p.board((0, R + .02, z), (s * o, low - .05, z), .26, .06, (0, 0, 1), 'dark')
        if not p.far: [p.lathe((s * (o + .02), low + .02, zb + .4 + k * .47 + p.r.uniform(-.1, .1)), [(0, .035), (-p.r.uniform(.2, .55), .002)], 'snow', 5) for k in range(16) if p.r.random() < .7]
    # Chimney
    cx, cz = 2.1, -1.4; k = .48; [p.quad(*q, 'stone', seg=(1, 1)) for y0, y1 in ((3.9, 5.6), (5.6, 7.3)) for q in (((cx - k, y1, cz + k), (cx + k, y1, cz + k), (cx + k, y0, cz + k), (cx - k, y0, cz + k)), ((cx + k, y1, cz + k), (cx + k, y1, cz - k), (cx + k, y0, cz - k), (cx + k, y0, cz + k)), ((cx + k, y1, cz - k), (cx - k, y1, cz - k), (cx - k, y0, cz - k), (cx + k, y0, cz - k)), ((cx - k, y1, cz - k), (cx - k, y1, cz + k), (cx - k, y0, cz + k), (cx - k, y0, cz - k)))]
    p.box((cx, 7.36, cz), (1.2, .14, 1.2), 'rock', chamfer=.03); p.lathe((cx, 7.4, cz), [(0, .2), (.5, .19), (.5, .15), (.3, .14)], 'rusty', 9); drift(p, (cx, 7.44, cz), (1.1, .14, 1.1), (4, 4))
    # Who lives here: a sign of its own, a mountain and a rope
    p.box((0, 3.98, z1 + .2), (3.3, .62, .08), 'paint', chamfer=.02); p.text('MOUNTAIN RESCUE', .33, (0, 3.98, z1 + .25), 'white', width=3.0); [p.pole([(x, 4.25, z1 + .18), (x, 4.75, z1 + .18)], .012, 'black', 4, caps=False) for x in (-1.3, 1.3)]
    flag(p, (-W + .15, 3.05, z1 + .17), 1.05, 1.25, 'orange', .06, steps=(4, 4), strip=1.3); p.soup(np.array([[(-W + .3, 2.05, z1 + .27), (-W + 1.05, 2.05, z1 + .27), (-W + .62, 2.72, z1 + .27)]]), np.tile(V(0, 0, 1), (1, 3, 1)), np.array([[(0, .3), (.6, .3), (.3, .8)]]), p.look('white'), 0) if not p.far else None
    for x in (-2.7, 2.9): lantern(p, (x, E - .55, z1 - .1), 1.3, hang=.25)
    lantern(p, (1.15, 2.6, D + .25), 1.1)
    # Aerial and wind
    mast(p, (-3.1, 3.6, -D - .55), 5.2); windsock(p, (W + .55, -1.0, D + 1.6), 7.4, .5); p.block((.1, 3., .1), (W + .55, 2., D + 1.6))
    if not p.far:
        # Wood for the winter, skis, a sledge against the wall, a bench, a barrel for the rain below the eave
        for j in range(4): [p.pole([(-W - .32, .25 + F + j * .2, -2.95 + i * .21 + (j % 2) * .1), (-W - .72, .25 + F + j * .2, -2.95 + i * .21 + (j % 2) * .1)], .1, 'log', 6, wobble=.06) for i in range(5)]
        for i, c in enumerate(('blue', 'paint', 'yellow')): p.board((3.0 + i * .16, F + .02, D + .55), (3.05 + i * .17, F + 1.85, D + .28), .085, .02, (0, .1, 1), c); p.board((3.05 + i * .17, F + 1.85, D + .28), (3.05 + i * .17, F + 1.98, D + .38), .08, .02, (0, .3, 1), c)
        for y in (.42,): [p.board((-2.7, F + y, D + .45 + k * .16), (-1.25, F + y, D + .45 + k * .16), .14, .04, (0, 1, 0), 'board') for k in range(3)]; [p.box((x, F + .2, D + .6), (.08, .4, .4), 'dark') for x in (-2.55, -1.4)]
        coil(p, (-.45, 2.35, D + .33), .2, 4, axis='z'); barrel(p, (W + .75, -.4, -.9), 'board', .33, 1.0); p.pole([(W + .98, low - .02, zb + .1), (W + .98, low - .06, 0), (W + .98, low - .04, zr - .1)], .05, 'steel', 5); p.pole([(W + .98, low - .05, -.9), (W + .8, low - .4, -.9), (W + .75, .8, -.9)], .035, 'steel', 5)
        crate(p, (3.3, F + .04, D + 1.5), (.8, .5, .55), .1); can(p, (2.65, F + .04, D + 1.55), .3)
    drift(p, (-2.6, -.75, z1 + .55), (3.8, 1.15, 1.7), (8, 4)); drift(p, (3.1, -.75, z1 + .5), (2.7, 1.05, 1.5), (6, 4)); drift(p, (W + .55, -.75, .9), (1.5, 1.2, 5.), (4, 7)); drift(p, (-W - .5, -.75, 1.4), (1.5, 1.25, 3.8), (4, 6))
    p.block((W + .25, 2.9, D + .25), (0, 1.9 - 1.4, 0)); p.block((W + .25, 2.2, 1.1), (0, F - 2.2, D + 1.1)); p.block(((W - 1.35) / 2, .55, .1), (-(W + 1.35) / 2, F + .5, z1)); p.block((W / 2 - .87, .55, .1), (2.83, F + .5, z1)); [p.block((.1, .55, .95), (s * W, F + .5, D + 1.1)) for s in (-1, 1)]

def peak_pole(p):
    p.pole([(0, -1.6, 0), (.02, 1.4, 0), (.06, 3.15, 0)], [.075, .065, .055], 'board', 7, colour='#8a6a50')
    for i, y in enumerate((1.1, 1.5, 1.9, 2.3, 2.7)): p.lathe((.013 + y * .012, y, 0), [(0, .073), (.4, .067)], 'paint' if i % 2 == 0 else 'white', 8, axis=(.02, 1, 0))
    p.lathe((.05, 3.1, 0), [(0, .068), (.05, .06), (.055, 0)], 'white', 8); p.lathe((.04, 2.45, .0), [(0, .075), (.09, .074)], 'steel', 8); drift(p, (.05, 3.14, 0), (.17, .08, .17), (4, 4)); drift(p, (0, -.12, 0), (1.3, .42, 1.1), (7, 5))

def peak_sledge(p):
    for x in (-.32, .32): p.board((x, .06, 1.0), (x, .05, -.7), .06, .05, (0, 1, 0), 'dark'); p.pole([(x, .05, .95), (x, .12, 1.25), (x, .38, 1.42), (x, .55, 1.36)], .03, 'dark', 5); [p.pole([(x, .05, z), (x, .33, z)], .022, 'board', 5, caps=False) for z in (-.55, .2, .85)]
    for i in range(1 if p.far else 6): k = 1 if p.far else 6; p.board((0, .35, -.75) if p.far else (-.36 + i * .144, .35, -.8), (0, .35, 1.) if p.far else (-.36 + i * .144, .35, 1.05), .86 if p.far else .12, .025, (0, 1, 0), 'board')
    p.pole([(-.34, .53, 1.36), (.34, .53, 1.36)], .03, 'dark', 5); crate(p, (0, .37, .55), (.55, .3, .42), .08); p.lathe((-.36, .55, -.1), [(0, .0), (.0, .17), (.72, .17), (.72, 0)], 'orange', 9, axis=(1, 0, 0)); p.lathe((-.33, .53, -.48), [(0, 0), (0, .14), (.66, .14), (.66, 0)], 'blue', 9, axis=(1, 0, 0))
    for x in (-.2, .2): lashing(p, (x, .55, -.1), .17, (1, 0, 0), 1, .014)
    coil(p, (.05, .72, .55), .17, 3); drift(p, (0, .36, -.7), (.7, .1, .25), (4, 2)); rope(p, (-.3, .5, 1.36), (-.1, .03, 2.2), .1, .012, 4); rope(p, (.3, .5, 1.36), (.05, .03, 2.1), .1, .012, 4)

def seat(p, stuff='log', r=.2):
    """The log at the fire of a camp, and the stones around that. The places are those of World/TrailGates.js"""
    p.pole([(1.22, .19, 1.42), (1.9, .2, 1.42), (2.58, .19, 1.42)], [r, r * 1.08, r], stuff, 8, wobble=.03)
    for k in range(7): a = k * .9; p.stone((1.9 + math.cos(a) * .55, .06, math.sin(a) * .55), (.17, .12, .15), 'rock' if p.earth[0] < .2 else 'red', detail=0, cut=1) if not p.far else None
    if not p.far: [p.pole([(1.9 + math.cos(k * 1.05 + .3) * .42, .06, math.sin(k * 1.05 + .3) * .42), (1.9 - math.cos(k * 1.05) * .1, .3, -math.sin(k * 1.05) * .1)], .05, 'bark', 5) for k in range(4)]

def peak_camp(p):
    # A low tent for the storm, its lines, a box, a rope
    s, t = np.meshgrid(np.linspace(0, 1, 3 if p.far else 6), np.linspace(-1, 1, 5 if p.far else 9)); h = 1.45 - .5 * s ** 1.5; x = .45 - s * 2.6; w = 1.25 - .35 * s; e = np.abs(t) ** 1.15; q = np.stack([x, h * (1 - e ** 1.9) + .02 + .03 * np.sin(s * 9) * (1 - e), w * np.sign(t) * np.abs(t) ** .85], -1); p.cloth(q, 'orange', both=True, strip=1.2)
    p.cloth(np.stack([np.full((2, 5), .3), np.linspace(0, 1, 2)[:, None] * (1.4 * (1 - np.abs(np.linspace(-1, 1, 5)) ** 2)) + .02, np.tile(np.linspace(-1, 1, 5) * 1.1, (2, 1))], -1), 'ink', up=(1, 0, 0), both=False); p.pole([(.47, 0, 0), (.45, 1.5, 0)], .025, 'steel', 5)
    for z in (-1, 1): rope(p, (.45, 1.42, 0), (1.25, .02, z * 1.3), .02, .01, 2); rope(p, (-2.1, .9, 0), (-2.9, .02, z * .8), .02, .01, 2); rope(p, (-.8, .9, z * .8), (-.9, .02, z * 1.9), .02, .01, 2)
    seat(p); crate(p, (.9, .0, -1.32), (.72, .42, .44), .15); can(p, (.3, 0, -1.55), .5); drift(p, (-1.4, .55, -.45), (1.6, .28, .7), (5, 3)); drift(p, (-2.2, -.05, .2), (1.2, .4, 2.4), (4, 5))

# The Amazon: round poles, ropes, straw and old iron, green where it stays wet
def moss(p, a, b, n, size=.12):
    """What hangs from a beam in the damp"""
    a, b = V(*a), V(*b)
    for i in range(0 if p.far else n):
        c = a + (b - a) * p.r.uniform(.04, .96); w, h = p.r.uniform(.2, .55) * size, p.r.uniform(1.5, 5) * size; turn = p.r.uniform(-.7, .7); s = V(math.cos(turn), 0, math.sin(turn)) * w; q = np.array([c - s, c + s, c - s * .7 - V(0, h * .6, 0), c + s * .8 - V(0, h * .5, 0), c - V(0, h, 0)]); tri = q[[[0, 2, 1], [1, 2, 3], [2, 4, 3]]]; n = unit(np.cross(tri[0, 1] - tri[0, 0], tri[0, 2] - tri[0, 0])); look = p.look('leaf'); uv = np.stack([tri[..., 0], (c[1] - tri[..., 1]) / h * .9], -1)
        for sign in (1, -1): p.soup((tri + n * .003 * sign)[:, ::sign], np.tile(n * sign, (3, 3, 1)), uv[:, ::sign], look)

def straw(p, A, B, C, D, rows=4, thick=.16):
    """A roof of palm leaves, in rows with loose ends. A B along the ridge, D C along the eave"""
    A, B, C, D = (V(*k) for k in (A, B, C, D)); up = unit(np.cross(D - A, B - A)); up = up * np.sign(up[1]); rows = 2 if p.far else rows; long = np.linalg.norm(B - A)
    for i in range(rows):
        n = 4 if p.far else max(4, round(long / .55)); s = np.linspace(0, 1, n + 1); t0, t1 = max(0, (i - .12) / rows), (i + 1.0) / rows; g = lambda t: (A + (B - A) * s[:, None]) * (1 - t)[:, None] + (D + (C - D) * s[:, None]) * t[:, None]; low = t1 + p.r.uniform(-.02, .06, n + 1) * (0 if p.far else 1); q = np.stack([g(np.full(n + 1, t0)) + up * thick * .15, g((t0 + low) / 2) + up * thick * .75, g(low) + up * thick * .62, g(low + .008) + up * thick * .05]); look = p.look('thatch')
        L = np.linalg.norm(q[2] - q[0], axis=1).mean(); p.grid(q, np.stack(np.broadcast_arrays(s[None] * long, np.array([0, .45, .92, 1.])[:, None]), -1), look, to=up)
    p.cloth(np.stack([np.linspace(A, B, 3), np.linspace(D, C, 3)]), 'bark', up=-up, both=False, strip=9)

def amazon_start(p):
    x = CLEAR + .42
    for s in (-1, 1):
        for k, (dx, dz, top) in enumerate(((0, .3, 10.1), (.34, -.3, 9.7), (-.02, -.34, 8.4))): p.pole([(s * (x + dx + .1), -4.4, dz * 1.8), (s * (x + dx + .05), 2, dz * 1.2), (s * (x + dx - .03), 6, dz), (s * (x + dx * .6), top, dz * .7)], [.24, .21, .19, .15], 'bark' if k == 0 else 'bamboo' if k == 1 else 'log', 8, wobble=.06)
        for y in (1.4, 3.4, 5.55, 7.6): lashing(p, (s * (x + .13), y, -.02), .42 - y * .012, turns=5, thick=.028)
        # Roots climb up the posts, a paddle and a float hang there
        for k in range(1 if p.far else 3): a0 = k * 2.1 + s; p.pole([(s * (x + .12) + math.cos(a0 + t * 3.4) * (.46 - t * .16), -1 + t * 8.4, math.sin(a0 + t * 3.4) * (.52 - t * .2)) for t in np.linspace(0, 1, 7)], [.05, .035, .015], 'leaf' if k == 2 else 'bark', 4, caps=False)
        p.pole([(s * (x + .1), 1.5, .62), (s * (x + .16), 3.4, .56)], .028, 'board', 5); p.board((s * (x + .095), 1.62, .62), (s * (x + .07), .9, .63), .22, .03, (0, 0, 1), 'blue' if s < 0 else 'paint')
        p.lathe((s * (x + .62), 2.0, .42), [(0, .0), (.02, .12), (.16, .17), (.32, .12), (.34, 0)], 'orange', 9); rope(p, (s * (x + .62), 2.32, .42), (s * (x + .3), 3.5, .3), .02, .012, 2)
        lantern(p, (s * (x - .8), 6.6, .3), 1.5, hang=.7)
    p.pole([(-6.1, 7.55, .1), (-2, 7.44, .1), (2, 7.43, .1), (6.2, 7.6, .1)], .15, 'log', 8, wobble=.05); p.pole([(-6.3, 9.85, .05), (0, 9.72, .05), (6.4, 9.9, .05)], .15, 'bamboo', 8, wobble=.04)
    # Room for the name: boards behind it, 9 x 1.7 at 8.7
    for i in range(1 if p.far else 6): h = 1.95 / (1 if p.far else 6); y = 8.7 - .975 + h * (i + .5); p.board((-4.6 - p.r.uniform(0, .18), y, 0), (4.6 + p.r.uniform(0, .18), y, 0), h * .97, .06, (0, 0, 1), 'dark', seg=2)
    for u in (-3.1, 0, 3.1): p.pole([(u, 7.5, -.1), (u, 9.8, -.08)], .07, 'bamboo', 6)
    straw(p, (-6.6, 10.75, 0), (6.7, 10.7, 0), (6.7, 9.75, 1.25), (-6.6, 9.8, 1.25), 3); straw(p, (6.7, 10.7, 0), (-6.6, 10.75, 0), (-6.6, 9.8, -1.25), (6.7, 9.75, -1.25), 3); p.pole([(-6.8, 10.8, 0), (0, 10.76, 0), (6.9, 10.78, 0)], .13, 'thatch', 7, wobble=.1)
    for u in (-5.2, 5.2): [p.pole([(u, 9.75, 0), (u, 10., s * 1.0)], .06, 'bamboo', 5) for s in (-1, 1)]; p.pole([(u, 9.6, 0), (u, 10.72, 0)], .08, 'log', 6)
    moss(p, (-6, 7.5, .22), (6, 7.5, .22), 16, .15); rope(p, (-x + .2, 7.4, .2), (-1.4, 7.42, .2), .9, .03, 7, 'leaf'); rope(p, (1.7, 7.42, .22), (x - .2, 7.4, .2), .7, .025, 7, 'leaf'); legs(p, x + .1)

def amazon_checkpoint(p):
    """Mooring posts of the river, with a gauge for the water"""
    x = CLEAR + .32
    for s in (-1, 1):
        p.pole([(s * (x + .04), -4.6, 0), (s * x, 1, 0), (s * (x - .03), 8.1, 0)], [.24, .22, .17], 'bark', 9, wobble=.05); p.pole([(s * (x + .75), -4.6, -.75), (s * (x + .5), 3.9, -.4), (s * (x + .02), 5.4, -.1)], [.17, .14], 'bark', 7, wobble=.05); p.pole([(s * (x + .7), -4.6, .75), (s * (x + .45), 2.9, .3)], [.17, .14], 'bark', 7, wobble=.05)
        p.lathe((s * (x + .45), 2.88, .3), [(0, .16), (.05, .17), (.09, .1), (.1, 0)], 'rusty', 8); [lashing(p, (s * (x + .24), y, .1), .42, turns=6, thick=.035) for y in (1.2, 2.3)]; lashing(p, (s * x, 5.62, 0), .2, turns=4); lashing(p, (s * x, 7.6, 0), .18)
        lantern(p, (s * (x - .55), 5.5, .46), 1.35); coil(p, (s * (x + .02), 3.2, .25), .24, 4, axis='z', thick=.028)
        for k in range(0 if p.far else 2): a0 = k * 3 + s; p.pole([(s * x + math.cos(a0 + t * 4) * (.27 - t * .06), -.6 + t * 6.6, math.sin(a0 + t * 4) * (.27 - t * .06)) for t in np.linspace(0, 1, 7)], [.04, .012], 'leaf', 4, caps=False)
    p.pole([(-6., 5.6, .2), (0, 5.52, .2), (6., 5.66, .2)], .15, 'log', 8, wobble=.05); p.pole([(-5.7, 7.6, .18), (0, 7.52, .18), (5.8, 7.62, .18)], .13, 'bamboo', 8, wobble=.05); p.box((0, 6.62, -.02), (5.6, 1.26, .08), 'dark')
    for s in (-1, 1): p.pole([(s * 2.8, 5.55, .1), (s * 2.8, 7.6, .1)], .07, 'bamboo', 6)
    for i in range(6): u = -2.95 + i * 1.18; sheets(p, (u - .62, 8.28 + .02 * (i % 2), 0), (u + .62, 8.28 + .02 * (i % 2), 0), (u + .62, 7.86, .85), (u - .62, 7.86, .85), mix=.5) if not p.far else None; sheets(p, (u + .62, 8.28, 0), (u - .62, 8.28, 0), (u - .62, 7.86, -.85), (u + .62, 7.86, -.85), mix=.5) if not p.far else None
    if p.far: [p.cloth([[(-3.6, 8.28, 0), (3.6, 8.28, 0)], [(-3.6, 7.86, s * .85), (3.6, 7.86, s * .85)]], 'rust') for s in (-1, 1)]
    for u in (-3., 0, 3.): p.pole([(u, 7.6, 0), (u, 8.25, 0)], .06, 'log', 5); [p.pole([(u, 7.7, s * .75), (u, 8.22, 0)], .045, 'log', 5) for s in (-1, 1)]
    # Metres of water, painted long ago
    p.box((x + .02, 1.5, .27), (.3, 3., .05), 'white'); [p.box((x - .05 + (k % 5 == 0) * .04, .15 + k * .2, .3), (.14 + (k % 5 == 0) * .1, .04, .012), 'ink') for k in range(0 if p.far else 14)]
    for i, c in enumerate(('orange', 'cream', 'teal', 'orange', 'cream', 'teal', 'orange')): p.lathe((-2.4 + i * .8, 5.32 - .06 * math.sin(i / 6 * math.pi), .46), [(0, 0), (.03, .08), (.13, .11), (.23, .08), (.26, 0)], c, 7) if not p.far else None; p.pole([(-2.4 + i * .8, 5.56 - .06 * math.sin(i / 6 * math.pi), .46), (-2.4 + i * .8, 5.66, .36)], .01, 'rope', 4, caps=False) if not p.far else None
    moss(p, (-5.8, 5.62, .32), (5.8, 5.62, .32), 12, .07); legs(p, x)

def amazon_hero(p):
    """A house on stilts at the river. The floor is 3 metres above the bank, all posts go deep into the mud"""
    W, D, F, E, R = 3.6, 2.6, 3., 5.5, 7.0; zf = D + 1.9; xl = -W - 1.7      # The way around it: in front and on the left
    for x in (xl, -W, 0, W):
        for z in (-D, .1, zf): p.pole([(x + .1 * np.sign(x), -5.6, z * 1.03), (x, .2, z), (x, F - .1, z)], [.2, .17, .15], 'bark', 8, wobble=.06); p.lathe((x, 1.15, z), [(0, .19), (.12, .185)], 'rope', 8) if not p.far and x in (-W, W) else None
    for z in (-D, .1, zf): p.pole([(xl - .4, F - .2, z), (-1, F - .24, z), (W + .45, F - .2, z)], .13, 'log', 7, wobble=.04)
    for x0, x1 in ((xl, -W), (-W, 0), (0, W)):
        for z in (zf, -D): p.pole([(x0, .3, z), (x1, F - .35, z)], .06, 'log', 5); p.pole([(x1, .3, z + .06), (x0, F - .35, z + .06)], .06, 'log', 5)
    for x in (xl, W): p.pole([(x, .3, zf), (x, F - .35, .1)], .06, 'log', 5); p.pole([(x, .3, .1), (x, F - .35, zf)], .06, 'log', 5); p.pole([(x, .4, -D), (x, F - .35, .1)], .06, 'log', 5)
    n = 5 if p.far else 27; w = (W + .4 - xl + .35) / n; [p.board((xl - .35 + w * (i + .5), F, -D - .2), (xl - .35 + w * (i + .5), F + p.r.uniform(-.01, .01), zf + .25 + p.r.uniform(-.08, .08)), w * .94, .05, (0, 1, 0), 'grey', seg=2 if p.far else 4, rough=.008) for i in range(n)]
    p.board((xl - .35, F - .14, zf + .2), (W + .4, F - .14, zf + .2), .2, .06, (0, 0, 1), 'board')
    # Walls of upright boards, open above a parapet in front
    wall(p, (-W, D), (W, D), F, E, (0, 1), [(.5, 2.3, F + 1., F + 2.15), (2.9, 3.9, F, F + 2.1), (4.4, 6.6, F + 1., F + 2.15)], 'upright', .24, 'board'); wall(p, (W, D), (W, -D), F, E, (1, 0), [(1.4, 3.2, F + 1., F + 2.1)], 'upright', .24, 'board'); wall(p, (W, -D), (-W, -D), F, E, (0, -1), [(2.6, 4.4, F + 1., F + 2.)], 'upright', .24, 'grey'); wall(p, (-W, -D), (-W, D), F, E, (-1, 0), [(1.4, 3.4, F + 1., F + 2.1)], 'upright', .24, 'board')
    for u, w in ((-2.2, 1.8), (1.9, 2.2)): window(p, (u, F + 1.57, D + .03), (0, 1), w, 1.15, .75, cross=False); [p.board((u - w / 2 + (k + .5) * w / 5, F + 1., D + .05), (u - w / 2 + (k + .5) * w / 5, F + 2.15, D + .05), .035, .03, (0, 0, 1), 'dark', skip='b', seg=1, ends=False) for k in range(0 if p.far else 5)]
    window(p, (W + .03, F + 1.55, .3), (1, 0), 1.8, 1.1, .6, cross=False); window(p, (-W - .03, F + 1.55, -.2), (-1, 0), 2., 1.1, .6, cross=False); window(p, (.1, F + 1.5, -D - .03), (0, -1), 1.8, 1., 0, cross=False); door(p, (-.2, F + .02, D + .03), (0, 1), 1., 2.08, 'dark', .5)
    # A shutter of the window is held up by a stick
    p.board((3.0, F + 2.2, D + .1), (3.0, F + 1.65, D + .85), 2.1, .035, (0, .8, .6), 'grey'); p.pole([(2.2, F + 1.05, D + .06), (2.2, F + 1.7, D + .78)], .02, 'bamboo', 4); p.pole([(3.8, F + 1.05, D + .06), (3.8, F + 1.7, D + .78)], .02, 'bamboo', 4)
    # The roof goes far out over the way around
    zb, x0, x1 = -D - .7, xl - .6, W + .8
    for x in (xl, -1.9, .9, W): p.pole([(x, F, zf), (x, E - .5, zf)], .085, 'bamboo' if x == -1.9 else 'log', 7, wobble=.05); p.pole([(x, E - .95, zf), (x + (.5 if x < W else -.5), E - .5, zf)], .045, 'log', 5)
    for z in (-D, .1): p.pole([(xl, F, z), (xl, E - .02 + (z > 0) * .5, z)], .085, 'log', 7, wobble=.05)
    front, back = E - .62, E - .42; p.pole([(x0 + .1, E - .5, zf), (x1 - .1, E - .46, zf)], .09, 'log', 6); p.pole([(x0, R - .1, .1), (x1, R - .1, .1)], .1, 'log', 6)
    for i in range(3 if p.far else 7): x = x0 + .3 + (x1 - x0 - .6) * i / (2 if p.far else 6); p.pole([(x, front - .1, zf + .6), (x, R - .1, .1), (x, back - .1, zb)], .055, 'bamboo', 5)
    sheets(p, (x0, R, .1), (x1, R, .1), (x1, front, zf + .75), (x0, front, zf + .75), mix=.45); sheets(p, (x1, R, .1), (x0, R, .1), (x0, back, zb), (x1, back, zb), mix=.45); p.pole([(x0 - .05, R + .06, .1), (x1 + .05, R + .06, .1)], .11, 'rust', 7)
    for s, x in ((-1, -W), (1, W)): p.quad((x, R - .15, .1), (x, R - .15, .1 + .01), (x, E, D), (x, E, -D), 'board', seg=(1, 1)); p.quad((x, R - .15, .1), (x, R - .15, .11), (x, E, -D), (x, E, D), 'board')
    # Air for the kitchen on top
    for s in (-1, 1): sheets(p, (-.9 * s, R + .85, .1), (.9 * s, R + .85, .1), (1. * s, R + .45, .1 + s * .95), (-1. * s, R + .45, .1 + s * .95), mix=.6); [p.pole([(u, R - .2, .1 + s * .6), (u, R + .55, .1 + s * .6)], .04, 'log', 5) for u in (-.75, .75)]
    rail(p, (xl, F, zf), (-1.1, F, zf), .95, 3, 'log', 'rope'); rail(p, (.4, F, zf), (W + .1, F, zf), .95, 2, 'log', 'rope'); rail(p, (xl, F, -D), (xl, F, zf), .95, 4, 'log', 'rope'); rail(p, (W + .1, F, D + .1), (W + .1, F, zf), .95, 1, 'log', 'rope')
    stairs(p, (-.35, F, zf + .24), 0, 1.25, F, 1.6, 'grey', .21, .24)
    # Those who live here: a flag with a leaf, a hammock, lamps, baskets, barrels for the rain, a net to dry
    flag(p, (1.05, E - .62, zf + .12), 1.35, 1.75, 'teal', .09, steps=(5, 5), strip=1.8)
    if not p.far:
        t = np.linspace(-1, 1, 9); e = .42 * (1 - t ** 2) ** .8; leaf = np.stack([np.column_stack([1.72 - e, E - 1.45 + t * .52, np.full(9, zf + .235)]), np.column_stack([1.72 + e, E - 1.45 + t * .52, np.full(9, zf + .235)])], 1); p.grid(leaf, np.zeros((9, 2, 2)) + .5, dict(p.look('white', '#c3c9a0'), row='cloth'), to=(0, 0, 1), cover=0); p.pole([(1.72, E - 2.15, zf + .245), (1.72, E - 1.0, zf + .245)], .018, 'teal', 4)
        s, k = np.meshgrid(np.linspace(0, 1, 9), np.linspace(-1, 1, 5)); a = V(xl + .1, F + 1.65, 1.0); b = V(-W - .05, F + 1.65, -1.9); q = a + (b - a) * s[..., None] - V(0, 1, 0) * (.95 * 4 * s * (1 - s) * .9)[..., None] + (V(.5, 0, .85) * .45 * (np.sin(s * math.pi) ** .7 * k)[..., None]) + V(0, 1, 0) * (.32 * np.sin(s * math.pi) * k ** 2)[..., None]; p.cloth(q, 'cream', strip=1)
        for x, z, stuff in ((W - .22, zf - .35, 'rusty'), (-W + .35, D + .5, 'blue')): barrel(p, (x, F + .03, z), stuff, .27, .82)
        crate(p, (xl + .55, F + .03, zf - .55), (.75, .45, .5), .2); crate(p, (xl + .6, F + .5, zf - .55), (.55, .32, .4), -.2); can(p, (xl + 1.25, F + .03, zf - .4), .4); can(p, (xl + 1.6, F + .03, zf - .45), -.2, 'green'); coil(p, (-1.55, F + .06, zf - .35), .24, 4)
        for x in (-W - .8, -.9, 2.4): lantern(p, (x, E - .72, zf - .3), 1.3, hang=.22)
        p.pole([(W + .3, front - .12, zf + .35), (W + .12, F + 1.1, zf - .28)], .035, 'bamboo', 5); moss(p, (x0 + .2, front - .1, zf + .7), (x1 - .2, front - .1, zf + .7), 16, .13); moss(p, (xl, F - .2, zf + .24), (W, F - .2, zf + .24), 12, .13)
        for i in range(9): u = i / 8; rope(p, (W + .12, F + .9 - .1 * math.sin(u * 3.1), D + .2 + u * 1.6), (W + .18, F - .9 + .2 * math.sin(u * 5), D + .3 + u * 1.5), -.02, .008, 2)
    for x in (xl, W): [p.block((.18, 4.2, .18), (x, -1.2, z)) for z in (-D, zf)]
    p.block(((W - xl) / 2 + .35, .12, (D + zf) / 2 + .2), ((W + xl) / 2, F - .1, (zf - D) / 2)); p.block((W + .1, 1.3, D + .1), (0, F + 1.25, 0)); p.block((.7, .12, 2.), (-.35, F / 2 - .1, zf + 1.75))

def amazon_hut(p):
    """A small home below palm leaves, for the camps between the river and the trail"""
    W, D, F, E, R = 2.1, 1.7, 1.45, 3.3, 5.3; zf = D + 1.05
    for x in (-W, W):
        for z in (-D, zf): p.pole([(x * 1.05, -3.2, z * 1.03), (x, .2, z), (x, F - .06, z)], [.16, .13, .12], 'bark', 7, wobble=.05)
        p.pole([(x, F, zf), (x, E - .35, zf)], .07, 'bamboo', 6); p.pole([(x, .15, -D), (x, F - .25, zf)], .045, 'log', 5)
    for z in (-D, zf): p.pole([(-W - .3, F - .16, z), (W + .3, F - .16, z)], .1, 'log', 6)
    n = 4 if p.far else 17; w = (2 * W + .5) / n; [p.board((-W - .25 + w * (i + .5), F, -D - .15), (-W - .25 + w * (i + .5), F + p.r.uniform(-.01, .01), zf + .2 + p.r.uniform(-.07, .07)), w * .93, .045, (0, 1, 0), 'grey', seg=2, rough=.008) for i in range(n)]
    # Walls of split bamboo between dark posts
    wall(p, (-W, D), (W, D), F, E, (0, 1), [(.5, 1.5, F + .75, F + 1.5), (2.3, 3.2, F, F + 1.7)], 'upright', .42, 'thatch'); wall(p, (W, D), (W, -D), F, E, (1, 0), [(1., 2.3, F + .75, F + 1.5)], 'upright', .42, 'thatch'); wall(p, (W, -D), (-W, -D), F, E, (0, -1), [], 'upright', .42, 'thatch'); wall(p, (-W, -D), (-W, D), F, E, (-1, 0), [(1., 2.3, F + .75, F + 1.5)], 'upright', .42, 'thatch')
    for x in (-W, W): [p.pole([(x, F, z), (x, E, z)], .075, 'bark', 6) for z in (-D, D)]
    window(p, (-W + 1., F + 1.12, D + .02), (0, 1), 1., .75, .7, cross=False); [window(p, (s * (W + .02), F + 1.12, .05 * s), (s, 0), 1.3, .75, .5, cross=False) for s in (-1, 1)]; p.quad((.2, F + 1.7, D + .02), (1.1, F + 1.7, D + .02), (1.1, F, D + .02), (.2, F, D + .02), 'ink'); a, b = np.meshgrid(np.linspace(.18, .62, 4), np.linspace(1.68, .12, 3)); p.cloth(np.stack([a, F + b, D + .07 + .025 * np.sin(a * 24)], -1), 'orange', up=(0, 0, 1), strip=.8)
    straw(p, (-W - .55, R, 0), (W + .55, R, 0), (W + .65, E - .55, zf + .4), (-W - .65, E - .55, zf + .4), 4); straw(p, (W + .55, R, 0), (-W - .55, R, 0), (-W - .65, E - .3, -D - .7), (W + .65, E - .3, -D - .7), 4); p.pole([(-W - .75, R + .06, 0), (0, R + .02, 0), (W + .75, R + .07, 0)], .13, 'thatch', 7, wobble=.12)
    for s in (-1, 1): p.quad((s * W, R - .2, .01), (s * W, R - .2, -.01), (s * W, E - .05, -D * s), (s * W, E - .05, D * s), 'thatch'); p.pole([(s * (W + .45), R + .32, .25), (s * (W + .45), E - .5, -D - .6)], .05, 'bamboo', 5); p.pole([(s * (W + .5), R + .32, -.25), (s * (W + .5), E - .75, zf + .3)], .05, 'bamboo', 5)
    rail(p, (-W, F, zf), (.05, F, zf), .8, 1, 'bamboo', 'bars', .035); stairs(p, (.75, F, zf + .16), 0, .95, F, .75, 'log', .24, .2, hold=False); lantern(p, (-.75, E - .5, zf - .2), 1.2, hang=.1)
    if not p.far: barrel(p, (-W + .4, F + .03, D + .45), 'blue', .24, .72); coil(p, (-W + 1.2, F + .06, zf - .3), .2, 3); can(p, (1.65, F + .03, D + .3), .3); moss(p, (-W - .5, E - .6, zf + .35), (W + .5, E - .6, zf + .35), 9, .11); moss(p, (-W, F - .2, zf + .1), (W, F - .2, zf + .1), 6, .1)
    p.block((W + .25, .8, D + .55), (0, F - .65, .5)); p.block((W + .05, .95, D + .05), (0, F + .9, 0))

def amazon_dock(p):
    """Out over the water along -z. y = 0 is the water, the deck lies half a metre above it, the bank is at z = 0"""
    L = 8.4; F = .55
    for i, z in enumerate((-.3, -2.9, -5.5, -8.0)):
        for s in (-1, 1): p.pole([(s * 1.08, -4., z), (s * 1.02, F + (.95 if i != 1 else 1.15), z)], [.15, .12], 'bark', 8, wobble=.06); lashing(p, (s * 1.04, F + .55, z), .13, turns=3, thick=.03); p.lathe((s * 1.03, -.1, z), [(0, .155), (.42, .15)], 'leaf', 8)
        p.pole([(-1.25, F - .14, z + .14), (1.25, F - .14, z + .14)], .09, 'log', 6)
    for s in (-1, 1): p.board((s * .75, F - .05, 1.6), (s * .75, F - .05, -L), .1, .14, (0, 1, 0), 'log')
    n = 4 if p.far else 33; w = (L + 1.7) / n; [p.board((-1.05 + p.r.uniform(-.09, .06), F + .04, 1.6 - w * (i + .5)), (1.05 + p.r.uniform(-.06, .09), F + .04 + p.r.uniform(-.012, .012), 1.6 - w * (i + .5)), w * (.93 if not p.far else 1), .045, (0, 1, 0), 'grey', seg=1, rough=.008) for i in range(n) if p.far or i not in (13, 24)]
    for a, b in ((-.3, -2.9), (-2.9, -5.5), (-5.5, -8.)): rope(p, (1.02, F + .95, a), (1.02, F + .95, b), .22, .025, 5)
    p.pole([(-1.02, F + .8, -8.), (-1.02, F + 2.5, -8.)], .07, 'log', 6); p.pole([(-1.02, F + 2.4, -8.), (-.45, F + 2.4, -8.)], .04, 'log', 5); lantern(p, (-.5, F + 2.02, -8.), 1.3, hang=.12)
    if not p.far:
        for z in (-1.6, -4.2, -6.8): p.lathe((1.24, F - .28, z), [(-.12, .12), (-.12, .26), (.0, .3), (.12, .26), (.12, .12)], 'rubber', 9, axis=(1, 0, 0))
        crate(p, (-.65, F + .06, -5.9), (.6, .4, .45), .3); barrel(p, (-.7, F + .06, -4.7), 'blue', .26, .8); coil(p, (.55, F + .1, -7.4), .24, 4); can(p, (-.2, F + .06, -5.7), 1.)
    p.block((1.15, .12, 4.9), (0, F - .08, -3.4)); [p.block((.14, 1.2, .14), (s * 1.03, F - .2, z)) for s in (-1, 1) for z in (-.3, -8.)]

def amazon_canoe(p):
    """Floats, or lies on the bank"""
    n, m = (5, 5) if p.far else (13, 9); t = np.linspace(-1, 1, n); a = np.linspace(-1, 1, m); w = .42 * (1 - np.abs(t) ** 2.6) ** .75 + .015; deep = .40 * (1 - np.abs(t) ** 5) + .01; sheer = .16 * np.abs(t) ** 3; q = np.stack([np.stack([np.full(m, x * 2.35), .36 + s - d * (1 - np.abs(a) ** 2.4), wide * np.sign(a) * np.abs(a) ** .8], -1) for x, wide, d, s in zip(t, w, deep, sheer)]); p.cloth(q, 'log', up=(0, -1, 0), strip=.7, thick=.045, inner=.6)
    for s in (0, m - 1): p.pole(q[:, s] + V(0, .01, 0), .026, 'dark', 5)
    for x in (-1.25, .1, 1.3): k = float(np.interp(x / 2.35, t, w)); p.board((x, .33, -k), (x, .33, k), .2, .03, (0, 1, 0), 'board')
    p.pole([(-1., .42, -.2), (.9, .47, .16)], .022, 'board', 5); p.board((.85, .47, .15), (1.4, .5, .25), .16, .025, (0, 1, 0), 'paint'); coil(p, (1.75, .3, 0), .13, 3); rope(p, (2.3, .5, 0), (2.9, .0, .5), .05, .014, 4)

def amazon_camp(p):
    """A cloth over a line between two poles, a mat of leaves below"""
    s, t = np.meshgrid(np.linspace(0, 1, 3 if p.far else 7), np.linspace(-1, 1, 3 if p.far else 7)); q = np.stack([.75 - s * 3.1, 1.75 - .14 * np.sin(s * np.pi) - np.abs(t) ** 1.12 * 1.2 + .05 * np.sin(s * 9 + t * 3), t * 1.55], -1); p.cloth(q.transpose(1, 0, 2), 'olive', strip=1.4)
    p.pole([(.85, -.3, 0), (.85, 1.95, .02)], .045, 'bamboo', 6); p.pole([(-2.45, -.3, 0), (-2.45, 1.95, -.03)], .045, 'bamboo', 6); rope(p, (.85, 1.8, 0), (-2.45, 1.8, 0), .06, .012, 4)
    for x, z in ((.8, 1.55), (.8, -1.55), (-2.4, 1.55), (-2.4, -1.55)): rope(p, (x, .55, z), (x * 1.15, .0, z * 1.35), .0, .009, 1)
    p.cloth(np.stack([np.stack([np.linspace(.3, -2.2, 4), np.full(4, .1), np.full(4, z)], -1) for z in (-.9, 0, .9)]), 'thatch', both=False, strip=2); [p.pole([(x, .05, -.95), (x, .05, .95)], .05, 'bamboo', 5) for x in (.3, -.9, -2.1)]
    p.lathe((-1.7, .22, -.3), [(0, 0), (0, .13), (.7, .13), (.7, 0)], 'teal', 7, axis=(1, 0, 0)); seat(p, 'bark'); crate(p, (.9, 0, -1.3), (.7, .4, .42), .15); lantern(p, (.62, 1.45, 0), 1.1, hang=.12)

# The Safari: grey posts, canvas and dust
def safari_start(p):
    x = CLEAR + .55
    for s in (-1, 1):
        # Stones without mortar at the foot, posts of thorn wood in them
        for y0, y1, k0, k1 in ((-4.2, .0, .85, .68), (0, 1.25, .68, .5)): [p.quad(*[V(s * (x + .12), 0, 0) + V(*q) for q in face], 'sandstone', colour='#a58a6c', seg=(1 if p.far else 2, 1)) for face in ((((-k1), y1, k1), (k1, y1, k1), (k0, y0, k0), (-k0, y0, k0)), ((k1, y1, k1), (k1, y1, -k1), (k0, y0, -k0), (k0, y0, k0)), ((k1, y1, -k1), (-k1, y1, -k1), (-k0, y0, -k0), (k0, y0, -k0)), ((-k1, y1, -k1), (-k1, y1, k1), (-k0, y0, k0), (-k0, y0, -k0)))]
        if not p.far: [p.stone((s * (x + .12) + dx, 1.26, dz), (.3, .13, .27), 'rock', detail=0, cut=1, look=p.look('rock', '#a38a6e')) for dx in (-.25, .25) for dz in (-.25, .25)]
        else: p.box((s * (x + .12), 1.28, 0), (1., .1, 1.), 'rock', colour='#a38a6e')
        for dz, top, r in ((.2, 9.9, .2), (-.24, 9.5, .17)): p.pole([(s * (x + .12), .9, dz), (s * (x + .04), 4, dz * .9), (s * (x + .1), 7, dz * .8), (s * (x - .02), top, dz)], [r, r * .9, r * .75], 'bark', 8, wobble=.07, colour='#83705c')
        for y in (2.2, 5.1, 7.6): lashing(p, (s * (x + .08), y, 0), .36 - y * .008, turns=5, thick=.03)
        flag(p, (s * (x + .02) - .42, 6.75, .42), .84, 3.4, 'tan' if s < 0 else 'canvas', .06, steps=(3, 6), strip=1.7); p.pole([(s * (x + .02) - .5, 6.78, .4), (s * (x + .02) + .5, 6.78, .4)], .03, 'bamboo', 5); lantern(p, (s * (x - .75), 6.7, .25), 1.5, hang=.8)
        # The crown of a tree in a circle: the sign of the rangers
        if not p.far: badge(p, (s * (x + .02), 5.6, .52), .3)
    for y, z, r in ((7.6, .16, .14), (9.78, .12, .13)): p.pole([(-6.2, y + .04, z), (-1.5, y - .04, z), (2, y - .02, z), (6.2, y + .05, z)], [r, r * .9, r * .8], 'bark', 8, wobble=.06, colour='#83705c')
    for i in range(1 if p.far else 6): h = 1.95 / (1 if p.far else 6); y = 8.7 - .975 + h * (i + .5); p.board((-4.6 - p.r.uniform(0, .15), y, 0), (4.6 + p.r.uniform(0, .15), y, 0), h * .97, .06, (0, 0, 1), 'dark', seg=2)
    straw(p, (-6.5, 10.75, 0), (6.5, 10.78, 0), (6.5, 9.85, 1.1), (-6.5, 9.82, 1.1), 2); straw(p, (6.5, 10.78, 0), (-6.5, 10.75, 0), (-6.5, 9.82, -1.1), (6.5, 9.85, -1.1), 2); p.pole([(-6.7, 10.82, 0), (6.7, 10.84, 0)], .12, 'thatch', 7, wobble=.1)
    for u in (-5., 0, 5.): p.pole([(u, 9.7, 0), (u, 10.75, 0)], .07, 'bark', 6); [p.pole([(u, 9.75, 0), (u, 10., s * .95)], .05, 'bark', 5) for s in (-1, 1)]
    p.block((.55, 1.1, .55), (-x - .1, .1, 0)); p.block((.55, 1.1, .55), (x + .1, .1, 0)); [p.block((.24, 3., .3), (s * (x + .08), 4., 0)) for s in (-1, 1)]

def badge(p, c, r, stuff='ink'):
    """A flat thorn tree"""
    q = [(-.07, -1), (.07, -1), (.05, -.1), (.42, .28), (.36, .34), (.0, .05), (-.36, .34), (-.42, .28), (-.05, -.1)]; crown = [(-1, .3), (-.86, .52), (-.45, .72), (0, .8), (.5, .7), (.88, .5), (1, .3), (.5, .24), (0, .3), (-.5, .24)]; tri = []
    for pts, mid in ((q, (0, -.0)), (crown, (0, .45))): tri += [[(*mid, 0), (*pts[i], 0), (*pts[(i + 1) % len(pts)], 0)] for i in range(len(pts))]
    tri = np.array(tri, float) * (r, r, 0); n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])[:, 2]; tri = np.where((n < 0)[:, None, None], tri[:, ::-1], tri)
    with p.at(*c): p.soup(tri, np.tile(V(0, 0, 1), (len(tri), 3, 1)), tri[..., :2] + .5, p.look(stuff), 0)

def safari_checkpoint(p):
    x = CLEAR + .32
    for s in (-1, 1):
        p.pole([(s * (x + .1), -4.5, 0), (s * x, 2, .05), (s * (x + .08), 5, 0), (s * (x - .03), 8.0, 0)], [.23, .19, .16, .13], 'bark', 8, wobble=.07, colour='#83705c'); p.pole([(s * (x + .06), 6.2, 0), (s * (x + .55), 7.1, .1), (s * (x + .7), 8.2, .05)], [.09, .04], 'bark', 6, wobble=.07, colour='#83705c'); p.pole([(s * (x + 1.35), -3.8, .0), (s * (x + .08), 4.9, 0)], .1, 'bark', 6, wobble=.05, colour='#7a6956')
        for y in (5.62, 7.5): lashing(p, (s * (x + .02), y, .05), .19, turns=5, thick=.028)
        lantern(p, (s * (x - .55), 5.62, .44), 1.35)
    p.pole([(-5.9, 5.66, .2), (-1, 5.55, .2), (5.9, 5.62, .2)], [.14, .12, .11], 'bark', 8, wobble=.06, colour='#83705c'); p.pole([(-5.6, 7.5, .16), (0, 7.55, .16), (5.7, 7.48, .16)], [.1, .11, .12], 'bark', 8, wobble=.06, colour='#83705c'); p.box((0, 6.62, -.02), (5.6, 1.26, .08), 'dark')
    # Canvas for shade, tied to both beams
    for s in (-1, 1):
        a, b = np.meshgrid(np.linspace(0, 1, 3 if p.far else 6), np.linspace(0, 1, 2 if p.far else 5)); q = np.stack([s * (2.95 + a * 1.75), 7.45 - b * 1.72 - .06 * np.sin(a * np.pi) * b, .14 + .12 * np.sin(a * 6 + b * 2) * b], -1); p.cloth(q, 'canvas', up=(0, 0, 1), strip=1.8, look=p.look('canvas' if s < 0 else 'tan')); p.far or badge(p, (s * 3.82, 6.65, .34), .42)
    a, b = np.meshgrid(np.linspace(-1, 1, 5 if p.far else 13), np.linspace(0, 1, 2 if p.far else 5))
    for s in (-1, 1): p.cloth(np.stack([a * 5.3, 8.15 - b * .55 - .1 * np.cos(a * 4 * np.pi) * b * .6 - .05 * a ** 2, s * b * 1.15], -1), 'canvas', strip=1.4)
    p.pole([(-5.4, 8.1, 0), (5.4, 8.08, 0)], .05, 'bamboo', 6); [p.pole([(u, 7.5, .05), (u, 8.1, 0)], .05, 'bark', 5, colour='#83705c') for u in (-4.6, -1.5, 1.5, 4.6)]
    coil(p, (x, 2.6, .22), .22, 4, axis='z', thick=.026); can(p, (-x, 1.6, .3), 0, 'green'); p.board((-x, 1.56, .3), (-x, 2.1, .4), .06, .02, (0, 0, 1), 'canvas'); p.box((-x, 1.56, .28), (.5, .05, .34), 'board'); legs(p, x + .03)

def safari_hero(p):
    """The station: a long tent on a deck, a second cloth above it for the sun, a tent for the kitchen behind"""
    W, D, F = 3.6, 2.4, .55; zf = D + 2.5
    for x in (-W - .4, -W / 3, W / 3, W + .4):
        for z in (-D - .3, .6, zf - .1): p.pole([(x, -3.6, z), (x, F - .05, z)], .12, 'bark', 6, wobble=.05, colour='#75634f')
    n = 5 if p.far else 25; w = (2 * W + 1.4) / n; [p.board((-W - .7 + w * (i + .5), F, -D - .5), (-W - .7 + w * (i + .5), F + p.r.uniform(-.008, .008), zf + p.r.uniform(-.06, .06)), w * .95, .05, (0, 1, 0), 'grey', seg=2 if p.far else 4, rough=.006) for i in range(n)]
    p.board((-W - .7, F - .15, zf - .04), (W + .7, F - .15, zf - .04), .24, .05, (0, 0, 1), 'board'); [p.board((s * (W + .66), F - .15, -D - .4), (s * (W + .66), F - .15, zf), .24, .05, (s, 0, 0), 'board') for s in (-1, 1)]
    H, R = F + 1.95, F + 3.15; sag = lambda s: .07 * np.sin(s * np.pi * 3) ** 2
    # Walls of canvas between poles, rolled up beside the door
    def side(a, b, out, holes=()):
        a, b, o = V(*a), V(*b), V(*out); long = np.linalg.norm(b - a)
        for u, v in free(0, long, holes): m = 2 if p.far else max(2, round((v - u) / .45)); s, t = np.meshgrid(np.linspace(u, v, m + 1), np.linspace(0, 1, 2 if p.far else 4)); q = a + (b - a) * (s / long)[..., None] + V(0, 1, 0) * ((H - F) * (1 - t))[..., None] + o * (.05 * np.sin(s * 5) * np.sin(t * np.pi))[..., None]; p.cloth(q, 'canvas', up=out, strip=1.95, look=p.look('canvas', '#b8a27a'))
    side((-W, F, D), (W, F, D), (0, 0, 1), [(1.1, 2.3), (2.9, 4.3), (4.9, 6.1)]); side((W, F, D), (W, F, -D), (1, 0, 0), [(1.5, 3.3)]); side((-W, F, -D), (-W, F, D), (-1, 0, 0), [(1.5, 3.3)]); side((W, F, -D), (-W, F, -D), (0, 0, -1))
    # Windows of net with light behind, and what is under them
    for c, o in (((-W + 1.7, D), (0, 1)), ((-W + 5.5, D), (0, 1))): window(p, (c[0], F + 1.2, c[1] - .02), o, 1.15, .95, .7, 'tan', cross=False); p.cloth(np.stack([np.stack([np.linspace(c[0] - .62, c[0] + .62, 3), np.full(3, F + y), np.full(3, D + .03)], -1) for y in (.72, 0)]), 'canvas', up=(0, 0, 1), both=False, look=p.look('canvas', '#ad9770')); p.cloth(np.stack([np.stack([np.linspace(c[0] - .62, c[0] + .62, 3), np.full(3, F + y), np.full(3, D + .03)], -1) for y in (1.95, 1.68)]), 'canvas', up=(0, 0, 1), both=False); p.pole([(c[0] - .62, F + 1.74, D + .1), (c[0] + .62, F + 1.74, D + .1)], .055, 'tan', 6)
    for s in (-1, 1): window(p, (s * (W - .02), F + 1.2, 0), (s, 0), 1.75, .95, .5, 'tan', cross=False); p.cloth(np.stack([np.stack([np.full(3, s * (W + .03)), np.full(3, F + y), np.linspace(-.92, .92, 3)], -1) for y in (.72, 0)]), 'canvas', up=(s, 0, 0), both=False)
    p.quad((-.7, H, D - 1.6), (.7, H, D - 1.6), (.7, F, D - 1.6), (-.7, F, D - 1.6), 'ink'); p.quad((-.7, F + 1.95, D - 1.55), (.7, F + 1.95, D - 1.55), (.7, F + 1.2, D - 1.55), (-.7, F + 1.2, D - 1.55), 'glow', light=.45)
    for x in (-.7, .7): p.pole([(x * 1.05, F, D + .08), (x * 1.02, F + 1.9, D + .1)], [.1, .13], 'tan', 7, wobble=.12); [lashing(p, (x * 1.03, F + y, D + .09), .12, turns=1.2, thick=.015) for y in (.5, 1.1, 1.7)]
    # Roof of the tent, the fly above and the shade in front
    a, b = np.meshgrid(np.linspace(-1, 1, 5 if p.far else 13), np.linspace(0, 1, 2 if p.far else 6))
    for s in (-1, 1): p.cloth(np.stack([a * (W + .12), R - (R - H) * b - .10 * np.sin(b * np.pi) * (1 - np.cos(a * 3 * np.pi)) * .5, s * b * (D + .15)], -1), 'canvas', strip=1.4)
    for s in (-1, 1): p.cloth(np.array([[(s * (W + .03), R - .04, 0), (s * (W + .03), R - .04, .01)], [(s * (W + .03), H - .02, -D), (s * (W + .03), H - .02, D)]]), 'canvas', up=(s, 0, 0), strip=3)
    for z in (0,): p.pole([(-W - 1.1, R + .32, z), (0, R + .26, z), (W + 1.1, R + .32, z)], .06, 'bark', 6)
    def fly(z0, y0, z1, y1, k): p.cloth(np.stack([a * (W + 1.0 + .12 * b), y0 + (y1 - y0) * b - .2 * np.sin(b * np.pi) * (.6 + .4 * np.cos(a * 4 * np.pi)) - .10 * (1 - np.cos(a * 4 * np.pi)) * b, z0 + (z1 - z0) * b], -1), 'tan', strip=1.5, look=p.look('tan', k), inner=.7)
    fly(0, R + .36, zf + .35, F + 2.35, '#c2a878'); fly(0, R + .36, -D - 1.15, H + .02, '#b89c6d')
    for x in (-W - .55, -W / 3, W / 3, W + .55): p.pole([(x, F, zf - .12), (x + .02, F + 2.42, zf - .02)], .07, 'bark', 7, wobble=.05, colour='#83705c')
    p.pole([(-W - 1.0, F + 2.3, zf), (0, F + 2.27, zf), (W + 1.0, F + 2.3, zf)], .055, 'bark', 6, colour='#83705c')
    for s in (-1, 1): p.pole([(s * (W + .9), -.5, 0), (s * (W + .75), R + .3, 0)], .085, 'bark', 7, wobble=.05, colour='#83705c'); [rope(p, (s * (W + 1.0), y, z), (s * (W + 2.3), -.4, z * 1.25), .04, .014, 3) for y, z in ((F + 2.3, zf), (R + .3, 0.01), (H + .05, -D - 1.1))]; [p.pole([(s * (W + 2.35), -.75, z), (s * (W + 2.18), .22, z)], .035, 'bark', 5) for z in (zf * 1.25, .01, (-D - 1.1) * 1.25)]
    for x in (-3.3, 0, 3.3): rope(p, (x, F + 2.3, zf), (x * 1.1, -.4, zf + 1.6), .04, .014, 3) if x else None
    rail(p, (-W - .55, F, zf - .12), (-W / 3, F, zf - .12), .9, 2, 'log', 'bars'); rail(p, (W / 3, F, zf - .12), (W + .55, F, zf - .12), .9, 2, 'log', 'bars'); stairs(p, (0, F, zf + .02), 0, 2.0, F, 1.4, 'grey', .19, .3, hold=False)
    # Inside the shade: a table with the map, chairs, water, crates
    if not p.far:
        p.box((-2.35, F + .78, D + 1.2), (1.5, .05, .8), 'board'); [p.pole([(-2.35 + s * .6, F + .02, D + 1.2 - t * .32), (-2.35 + s * .45, F + .76, D + 1.2 + t * .32)], .025, 'dark', 5) for s in (-1, 1) for t in (-1, 1)]; p.quad((-2.85, F + .815, D + .95), (-2.05, F + .815, D + .9), (-2., F + .815, D + 1.45), (-2.8, F + .815, D + 1.5), 'cream'); lantern(p, (-1.85, F + .98, D + 1.1), 1.)
        for x, z, t in ((-2.7, D + 1.95, 3.), (2.5, D + 1.1, -.4)):
            with p.at(x, F + .03, z, turn=t): p.cloth([[(-.28, .95, -.3), (.28, .95, -.3)], [(-.28, .45, -.18), (.28, .45, -.18)], [(-.28, .42, .28), (.28, .42, .28)]], 'olive', up=(0, .5, 1), strip=1.2); [p.pole([(s * .29, 0, .28 * k), (s * .29, .48, -.26 * k)], .018, 'dark', 4) for s in (-1, 1) for k in (-1, 1)]; [p.pole([(s * .29, .4, -.17), (s * .29, .97, -.32)], .018, 'dark', 4) for s in (-1, 1)]
        crate(p, (3.35, F + .03, D + .55), (.85, .5, .55), .05); crate(p, (3.3, F + .55, D + .55), (.6, .35, .45), -.15); barrel(p, (1.75, F + .03, D + .45), 'blue', .28, .85); can(p, (-3.6, F + .03, D + .5), .2); can(p, (-3.2, F + .03, D + .42), -.3, 'green'); can(p, (-3.42, F + .03, D + .85), 1.2, 'can'); coil(p, (1.1, F + .06, zf - .5), .22, 4)
        for x in (-2.4, 0.05, 2.5): lantern(p, (x, F + 1.98, zf - .35), 1.25, hang=.25)
    p.box((0, F + 2.62, zf + .3), (2.9, .42, .06), 'board'); p.text('RANGER STATION', .26, (0, F + 2.62, zf + .335), 'white', width=2.65)
    flag(p, (W + .05, F + 2.28, zf + .06), .95, 1.5, 'cream', .07, steps=(3, 4), strip=1.5); p.far or badge(p, (W + .52, F + 1.6, zf + .2), .34)
    mast(p, (-W - .2, .3, -D - .9), 7.); p.block((W + .5, 1.6, D + .15), (0, F + .9, 0)); p.block((W + .7, .75, (D + zf) / 2 + .2), (0, F - .72, (zf - D) / 2)); [p.block(((W * 2 / 3 + .55) / 2, .5, .08), (s * (W * 2 / 3 + .3), F + .45, zf - .12)) for s in (-1, 1)]; [p.block((.12, 1.3, .12), (s * (W + .85), .9, 0)) for s in (-1, 1)]

def safari_tower(p):
    H = 6.2
    for sx in (-1, 1):
        for sz in (-1, 1): p.pole([(sx * 1.62, -4., sz * 1.62), (sx * 1.35, .5, sz * 1.35), (sx * .98, H + .1, sz * .98), (sx * .93, H + 2.35, sz * .93)], [.16, .14, .11, .08], 'bark', 7, wobble=.05, colour='#83705c')
    k = lambda y: 1.37 - (y - .5) * .0665
    for y0, y1 in ((.45, 2.4), (2.4, 4.3), (4.3, 6.1)):
        a, b = k(y0), k(y1)
        for s in (-1, 1):
            p.pole([(-b, y1, s * b), (b, y1, s * b)], .065, 'bark', 5, colour='#7a6956'); p.pole([(s * b, y1, -b), (s * b, y1, b)], .065, 'bark', 5, colour='#7a6956')
            p.pole([(-a, y0, s * a), (b, y1, s * b)], .05, 'bark', 5, colour='#7a6956'); p.pole([(a, y0, s * a * 1.04), (-b, y1, s * b * 1.04)], .05, 'bark', 5, colour='#7a6956'); p.pole([(s * a, y0, -a), (s * b, y1, b)], .05, 'bark', 5, colour='#7a6956')
            p.pole([(s * a * 1.04, y0, a), (s * b * 1.04, y1, -b)], .05, 'bark', 5, colour='#7a6956') if not p.far else None
        for sx in (-1, 1): [lashing(p, (sx * b, y1, sz * b), .11, turns=3, thick=.022) for sz in (-1, 1)]
    n = 3 if p.far else 13; w = 3. / n; [p.board((-1.5 + w * (i + .5), H, -1.5), (-1.5 + w * (i + .5), H, 1.5), w * .94, .05, (0, 1, 0), 'grey', seg=2, rough=.006) for i in range(n)]; [p.pole([(-1.6, H - .1, s * .95), (1.6, H - .1, s * .95)], .08, 'log', 6) for s in (-1, 1)]
    for s in (-1, 1): rail(p, (-1.42, H, s * 1.42), (1.42, H, s * 1.42), .95, 2, 'log', 'bars', .035); rail(p, (s * 1.42, H, -1.42), (s * 1.42, H, 1.42), .95, 2, 'log', 'bars', .035); p.cloth(np.stack([np.stack([np.linspace(-1.4, 1.4, 5), np.full(5, H + y), s * (1.47 + .03 * np.sin(np.linspace(0, 9, 5)))], -1) for y in (.9, .12)]), 'tan', up=(0, 0, s), strip=.9)
    for t in range(4):
        c, s = math.cos(t * math.pi / 2), math.sin(t * math.pi / 2); q = lambda x, y, z: (x * c + z * s, y, -x * s + z * c); straw(p, q(-.08, H + 3.35, .06), q(.08, H + 3.35, .06), q(1.75, H + 2.15, 1.75), q(-1.75, H + 2.15, 1.75), 3)
    p.lathe((0, H + 3.2, 0), [(0, .2), (.18, .16), (.4, .02)], 'thatch', 8); [p.pole([(-1.6, H + 2.28, s * 1.), (1.6, H + 2.28, s * 1.)], .06, 'log', 5) for s in (-1, 1)]
    # A ladder on the front, a light, a rope to haul things up
    for s in (-1, 1): p.pole([(s * .26 + .3, -1.8, 2.35), (s * .26 + .3, H + .85, 1.52)], .045, 'log', 5)
    for i in range(0 if p.far else 21): y = -1.3 + i * .37; z = 2.35 - (y + 1.8) / (H + 2.65) * .83; p.pole([(.04, y, z), (.56, y, z)], .025, 'board', 5, caps=False)
    lantern(p, (0, H + 1.7, 0), 1.5, hang=.45); rope(p, (-1.1, H + .9, 1.5), (-1.15, -.2, 1.75), .0, .014, 3); crate(p, (-.75, H + .03, -.8), (.6, .4, .4), .2) if not p.far else None; p.pole([(.9, H + 2.3, -.9), (.9, H + 4.8, -.9)], .02, 'steel', 4)
    for sx in (-1, 1): [p.block((.2, 3.4, .2), (sx * 1.24, 2.4, sz * 1.24)) for sz in (-1, 1)]

def safari_mound(p):
    """Termites: chimneys grown together, runs of rain, a skirt of washed earth"""
    r = np.random.default_rng(3); n, m = (6, 9) if p.far else (13, 19)
    for k, (x, z, h, w, lean) in enumerate(((0, 0, 2.9, .62, .12), (.52, .18, 1.9, .4, .3), (-.46, .24, 1.45, .42, -.25), (.05, -.5, 1.2, .45, .05), (-.15, .62, .8, .34, -.1))):
        if p.far and k > 2: continue
        nn, mm = (n, m) if k == 0 else (max(5, n - 6), max(8, m - 10)) if k < 3 else (max(4, n - 9), max(7, m - 13)); t = np.linspace(0, 1, nn) ** .9; a = np.linspace(0, 2 * np.pi, mm + 1); T, A = np.meshgrid(t, a, indexing='ij'); flute = .10 * np.sin(A * 5 + T * 4 + k) + .06 * np.sin(A * 9 - T * 7 + k * 2); R_ = w * ((1 - T) ** .72 * .85 + .16 * np.exp(-T * 1.2) + .9 * np.exp(-T * 9)) * (1 + flute * (1.2 - T) + .10 * np.sin(T * 17 + A * 2 + k) * (T < .97)); R_[-1] *= .12
        q = np.stack([x + np.cos(A) * R_ + lean * T ** 1.4 * h * .3 + .05 * np.sin(T * 9), T * h - .35, z + np.sin(A) * R_ + .05 * np.cos(T * 8)], -1); q[:, -1] = q[:, 0]; look = p.look('mud', '#b8805a', spread=.05); c = look['c'][None, None] * (1 + .16 * np.sin(A * 5 + T * 4 + k)[..., None]) * (1.12 - .25 * np.exp(-T * 5))[..., None]; uv = np.stack([A * w * 1.4 + k, (T * h / 1.3) % 1.0001], -1); uv[..., 1] = np.abs((T * h / 1.3 + 1) % 2 - 1); p.grid(q, uv, dict(look, c=c))
    if not p.far: [p.stone((math.cos(a) * d, -.02, math.sin(a) * d), (s, s * .7, s * .9), 'mud', detail=0) for a, d, s in ((.4, 1.15, .14), (2.2, 1.3, .1), (3.9, 1.1, .17), (5.2, 1.35, .09))]

def safari_camp(p):
    """A bush tent with a porch"""
    a, b = np.meshgrid(np.linspace(0, 1, 3 if p.far else 6), np.linspace(-1, 1, 5 if p.far else 9)); h = 1.75 - .1 * np.sin(a * np.pi); e = np.abs(b); q = np.stack([.35 - a * 2.6, h * np.where(e < .55, 1 - e / .55 * .42, .58 - (e - .55) / .45 * .56), 1.22 * np.sign(b) * np.where(e < .55, e / .55 * .86, .86 + (e - .55) / .45 * .14)], -1); p.cloth(q.transpose(0, 1, 2), 'canvas', strip=1.35)
    c = np.array([(.0, h.max() - .06), (.7, 1.0), (1.18, .02), (-1.18, .02), (-.7, 1.0)]); [p.quad((x, 1.68, -.005), (x, 1.68, .005), (x, .02, 1.18), (x, .02, -1.18), 'tan' if x < 0 else 'ink') for x in (-2.22, .1)]; p.quad((.14, 1.55, .15), (.14, 1.2, .75), (.2, .02, 1.15), (.24, .02, .55), 'canvas'); p.quad((.14, 1.2, -.75), (.14, 1.55, -.15), (.24, .02, -.55), (.2, .02, -1.15), 'canvas')
    p.cloth(np.stack([np.stack([np.linspace(.35, 1.35, 3), 1.7 - np.linspace(0, .28, 3) - .5 * abs(z) ** 1.3 * .5, np.full(3, z * 1.15)], -1) for z in (-1, 0, 1)]), 'tan', strip=1.2); [p.pole([(1.32, -.2, z), (1.32, 1.3, z)], .03, 'bark', 5) for z in (-1.1, 1.1)]; [rope(p, (1.32, 1.25, z), (2.05, 0, z * 1.6), .02, .01, 2) for z in (-1.1, 1.1)]; [rope(p, (-1.1, 1.0, z * 1.05), (-1.1, 0, z * 1.9), .02, .01, 1) for z in (-1, 1)]
    seat(p, 'bark'); crate(p, (.95, 0, -1.55), (.7, .42, .42), .1); can(p, (.35, 0, -1.7), .4, 'green'); lantern(p, (1.2, 1.12, .0), 1.1, hang=.12)

def safari_stores(p):
    """What a car brings: crates, cans, a spare wheel, a cloth half over it"""
    crate(p, (-.5, 0, 0), (.95, .55, .65), .1); crate(p, (-.45, .58, -.03), (.7, .4, .5), -.12); crate(p, (.48, 0, .12), (.7, .45, .55), -.2)
    can(p, (.35, .48, .1), .1, 'green'); p.lathe((1.05, .4, -.32), [(-.12, .2), (-.13, .33), (-.07, .39), (.07, .39), (.13, .33), (.12, .2), (.05, .19), (-.05, .19), (-.12, .2)], 'rubber', 9, axis=(.25, .22, 1))
    s, t = np.meshgrid(np.linspace(0, 1, 4 if p.far else 6), np.linspace(0, 1, 3 if p.far else 5)); p.cloth(np.stack([-1.1 + s * .75, .64 - np.maximum(0, .3 - s) * 2.05 + .02 * np.sin(t * 8), -.4 + t * .85], -1), 'olive', strip=1.1); p.lathe((-.85, .1, .72), [(0, 0), (0, .1), (.7, .1), (.7, 0)], 'tan', 7, axis=(1, 0, .1)); p.block((1.05, .5, .42), (0, .45, 0))

# Red Rock: bleached timber, rusted iron, blocks of sandstone
def bolts(p, points, r=.035, out=(0, 0, 1)):
    if not p.far: [p.lathe(c, [(0, r), (.02, r), (.03, 0)], 'rusty', 6, axis=out) for c in points]

def redrock_start(p):
    """The head of an old mine: trestles of timber, plates of iron at the joints"""
    x = CLEAR + .5
    for s in (-1, 1):
        for z in (-1, 1): p.board((s * (x + .55), -4.4, z * 1.35), (s * (x + .02), 8.75, z * .28), .3, .28, (0, 0, 1), 'grey', chamfer=.03, seg=6)
        for y0, y1 in ((-.2, 2.3), (2.3, 4.7), (4.7, 6.9)):
            k = lambda y: 1.0 - y * .083; q = lambda y: x + .37 - y * .04; p.board((s * q(y1), y1, -k(y1) - .2), (s * q(y1), y1, k(y1) + .2), .22, .1, (1, 0, 0), 'grey', seg=1)
            p.board((s * (q(y0) + .1), y0, -k(y0)), (s * (q(y1) + .1), y1, k(y1)), .16, .07, (1, 0, 0), 'board', seg=2); p.board((s * (q(y0) - .1), y0, k(y0)), (s * (q(y1) - .1), y1, -k(y1)), .16, .07, (1, 0, 0), 'board', seg=2) if not p.far else None
            for z in (-1, 1): p.board((s * (q(y1) - .2), y1, z * k(y1)), (s * (q(y1) + .2), y1, z * k(y1)), .34, .32, (0, 0, 1), 'rusty', seg=1, ends=False) if not p.far else None; bolts(p, [(s * q(y1) + dx, y1 + dy, k(y1) + .165) for dx in (-.11, .11) for dy in (-.1, .1)])
        p.board((s * (x - .05), 4.7, .42), (s * (x - 1.5), 6.3, .22), .2, .12, (0, 0, 1), 'grey', seg=1); lantern(p, (s * (x - .85), 5.36, .48), 1.5, hang=.25); p.box((s * (x + .42), 1.45, 1.42), (.7, .9, .04), 'rust'); p.text('TAKE' if s < 0 else 'SLOW', .2, (s * (x + .42), 1.62, 1.46), 'white', row='metal'); p.text('WATER' if s < 0 else 'DOWN', .2, (s * (x + .42), 1.3, 1.46), 'white', row='metal')
    # Room for the name: 9 x 1.7 at 7.6
    p.board((-5.9, 6.4, 0), (5.9, 6.42, 0), .34, .26, (0, 0, 1), 'grey', chamfer=.03, bend=.05); p.board((-5.6, 8.78, 0), (5.6, 8.76, 0), .3, .24, (0, 0, 1), 'grey', chamfer=.03)
    for i in range(1 if p.far else 5): h = 1.95 / (1 if p.far else 5); y = 7.6 - .975 + h * (i + .5); p.board((-4.62 - p.r.uniform(0, .1), y, .02), (4.62 + p.r.uniform(0, .1), y, .02), h * .97, .05, (0, 0, 1), 'dark', seg=2)
    for u in (-4.75, 4.75): p.board((u, 6.5, .05), (u, 8.7, .05), .16, .14, (0, 0, 1), 'grey')
    # The wheel of the hoist, its cable, a roof of iron that lost some sheets
    p.lathe((0, 10.15, -.06), [(0, .78), (.02, .86), (.06, .80), (.10, .86), (.12, .78), (.10, .70), (.02, .70), (0, .78)], 'rusty', 18, axis=(0, 0, 1)); [p.pole([(math.cos(a) * .08, 10.15 + math.sin(a) * .08, 0), (math.cos(a) * .74, 10.15 + math.sin(a) * .74, 0)], .03, 'rusty', 4, caps=False) for a in np.arange(3 if p.far else 6) * math.pi * 2 / (3 if p.far else 6)]; p.lathe((0, 10.15, -.3), [(0, 0), (0, .09), (.6, .09), (.6, 0)], 'black', 8, axis=(0, 0, 1))
    for z in (-1, 1): [p.board((s * 1.15, 8.85, z * .3), (s * .08, 10.35, z * .24), .16, .12, (0, 0, 1), 'grey', seg=1) for s in (-1, 1)]
    rope(p, (.82, 10.1, 0), (5.1, 8.3, .5), .12, .02, 5, 'black'); rope(p, (5.1, 8.3, .5), (5.35, 1.6, .85), .0, .02, 2, 'black')
    for s in (-1, 1): sheets(p, (s * 2.2, 9.35, 0), (s * 5.9, 9.3, 0), (s * 5.9, 8.92, .9), (s * 2.2, 8.98, .9), mix=.75, bent=.09); sheets(p, (s * 5.9, 9.3, 0), (s * 2.2, 9.35, 0), (s * 2.2, 8.98, -.9), (s * 5.9, 8.92, -.9), mix=.75, bent=.09); [p.board((s * u, 8.85, 0), (s * u, 9.3, 0), .12, .1, (0, 0, 1), 'grey', seg=1) for u in (2.4, 4., 5.6)]; [p.board((s * u, 8.93, -.8), (s * u, 9.27, 0), .07, .06, (0, 1, 0), 'board', seg=1) for u in (2.5, 5.6)]; [p.board((s * u, 9.27, 0), (s * u, 8.93, .8), .07, .06, (0, 1, 0), 'board', seg=1) for u in (2.5, 5.6)]
    legs(p, x + .3)

def redrock_checkpoint(p):
    """Two rails of the old mine railway, held by cables, and a board of iron"""
    x = CLEAR + .32
    for s in (-1, 1):
        for d in (-.13, .13): p.board((s * (x + d + .1), -4.4, 0), (s * (x + d), 7.9, 0), .11, .13, (1, 0, 0), 'rusty', seg=4); p.board((s * (x + d + .1), -4.4, 0), (s * (x + d), 7.9, 0), .035, .17, (0, 0, 1), 'rusty', skip='', seg=1) if not p.far else None
        for y in (.5, 1.7, 2.9, 4.1, 5.3, 6.5): p.board((s * x - .36, y, .03), (s * x + .36, y, .03), .2, .13, (0, 0, 1), 'grey', seg=1, chamfer=.02); bolts(p, [(s * x + d, y, .1) for d in (-.13, .13)], .03)
        p.board((s * (x + 1.6), -3.4, 0), (s * (x + .1), 4.6, 0), .16, .14, (0, 0, 1), 'grey', chamfer=.02); lantern(p, (s * (x - .6), 5.5, .4), 1.35); rope(p, (s * x, 7.8, 0), (s * (x + 2.6), -2.8, -.7), .05, .016, 3, 'black'); p.lathe((s * (x + .8), 4.35, -.21), [(0, .035), (.3, .035)], 'steel', 6, axis=(s * .3, -1, -.07))
    p.board((-6., 5.62, .16), (6., 5.6, .16), .26, .2, (0, 0, 1), 'grey', chamfer=.03, bend=.04); p.board((-5.6, 7.55, .12), (5.6, 7.57, .12), .2, .16, (0, 0, 1), 'grey', chamfer=.03); p.box((0, 6.62, -.02), (5.6, 1.26, .08), 'dark'); [p.board((s * 2.86, 5.6, .06), (s * 2.86, 7.6, .06), .14, .12, (0, 0, 1), 'grey') for s in (-1, 1)]; [p.board((s * 4.5, 5.65, .1), (s * 3., 7.4, .1), .12, .08, (0, 0, 1), 'board') for s in (-1, 1)]
    for s in (-1, 1): sheets(p, (-3.2, 8.3, 0), (3.2, 8.3, 0), (3.2, 7.9, s * .8), (-3.2, 7.9, s * .8), mix=.8, bent=.08); [p.board((u, 7.92, s * .7), (u, 8.27, 0), .06, .06, (0, 1, 0), 'board', seg=1) for u in (-2.8, 0, 2.8)]
    for u in (-2.8, 0, 2.8): p.board((u, 7.6, 0), (u, 8.28, 0), .1, .09, (0, 0, 1), 'grey', seg=1)
    p.lathe((x + .03, 2.3, .11), [(0, .0), (.0, .3), (.03, .3), (.03, 0)], 'white', 12, axis=(0, 0, 1)); p.lathe((x + .03, 2.3, .14), [(0, .2), (.004, .2), (.005, 0)], 'paint', 12, axis=(0, 0, 1)); can(p, (-x, 1.8, .24), 0, 'can'); p.box((-x, 1.77, .25), (.46, .05, .3), 'board'); coil(p, (-x, 3.45, .2), .22, 4, axis='z', stuff='black', thick=.02); legs(p, x)

def redrock_hero(p):
    """The outpost: walls of sandstone, a leaning porch, iron that rusts, a tank for the rain. Nobody painted it for thirty years"""
    W, D, F, E, R = 4.1, 2.5, .3, 3.0, 4.35; zf = D + 2.1
    plinth(p, -W - .15, W + .15, -D - .15, D + .15, F, -3.6, 'sandstone', .1)
    # Walls of blocks. The upper part and the gables are boards
    def blocks(a, b, out, holes=(), high=2.0):
        a, b, o = V(a[0], F, a[1]), V(b[0], F, b[1]), V(out[0], 0, out[1]); long = np.linalg.norm(b - a); way = (b - a) / long
        for y0, y1 in ((0, .95), (.95, high)):
            for u, v in free(0, long, [(h[0], h[1]) for h in holes if h[2] < F + (y0 + y1) / 2 < h[3]]): p.quad(a + way * u + V(0, y1, 0) + o * .05, a + way * v + V(0, y1, 0) + o * .05, a + way * v + V(0, y0, 0) + o * .08, a + way * u + V(0, y0, 0) + o * .08, 'sandstone', seg=(1 if p.far else max(1, round((v - u) / .8)), 1), v=(.02 if y0 else .5, .5 if y0 else .98), look=dict(p.look('sandstone'), row='stone'))
        if not p.far:
            for h in holes: [p.board(a + way * u + V(0, h[2] - F, 0) + o * .02, a + way * u + V(0, min(high, h[3] - F), 0) + o * .02, .26, .2, tuple(o), 'red', skip='b', seg=2, rough=.02) for u in (h[0] - .1, h[1] + .1)]
    hf = [(1.1, 2.3, F + .95, F + 2.05), (3.5, 4.5, F, F + 2.1), (5.7, 7.1, F + .95, F + 2.05)]; hs = [(1.6, 3.1, F + .95, F + 2.05)]; top = lambda s: E + (R - E - .1) * (1 - abs(2 * s - 1))
    blocks((-W, D), (W, D), (0, 1), hf); blocks((W, D), (W, -D), (1, 0), hs); blocks((-W, -D), (-W, D), (-1, 0), hs); blocks((W, -D), (-W, -D), (0, -1), [(3.2, 4.8, F + .95, F + 2.05)])
    wall(p, (-W, D), (W, D), F + 2.0, E, (0, 1), [h for h in hf], 'board', .2, 'grey', inner=False); wall(p, (W, -D), (-W, -D), F + 2., E, (0, -1), [], 'board', .2, 'grey', inner=False)
    for s in (-1, 1): wall(p, (s * W, s * D), (s * W, -s * D), F + 2., E, (s, 0), [(2.1, 2.9, 3.2, 3.8)], 'upright', .24, 'grey', top=top, inner=False); p.quad((s * (W - .1), R - .1, .02), (s * (W - .1), R - .1, -.02), (s * (W - .1), F + 1.9, -D * s), (s * (W - .1), F + 1.9, D * s), 'ink'); window(p, (s * (W + .02), 3.5, 0), (s, 0), .7, .5, 0, 'grey')
    [p.quad((x0, E, z0), (x1, E, z1), (x1, F, z1), (x0, F, z0), 'ink') for x0, z0, x1, z1 in ((-W, D - .06, W, D - .06), (W - .06, D, W - .06, -D), (W, -D + .06, -W, -D + .06), (-W + .06, -D, -W + .06, D))]
    window(p, (-W + 1.7, F + 1.5, D + .06), (0, 1), 1.15, 1.05, .8, 'grey', shutter='blue'); window(p, (-W + 6.4, F + 1.5, D + .06), (0, 1), 1.35, 1.05, .8, 'grey'); [p.board((-W + 5.6, F + 1.2 + k, D + .17), (-W + 7.2, F + 1.75 - k * .4, D + .17), .17, .03, (0, 0, 1), 'board', seg=1) for k in (0,)]; door(p, (0, F + .02, D + .06), (0, 1), .95, 2.05, 'blue')
    for s in (-1, 1): window(p, (s * (W + .06), F + 1.5, s * (2.35 - D)), (s, 0), 1.4, 1.05, .55 if s < 0 else 0, 'grey')
    # The roof, patched, one corner lifted by the wind
    for s in (-1, 1): sheets(p, (-W - .55, R, 0), (W + .55, R, 0), (W + .55, E - .12, s * (D + .5)), (-W - .55, E - .12, s * (D + .5)), mix=.6, bent=.07)
    p.pole([(-W - .6, R + .04, 0), (W + .6, R + .04, 0)], .1, 'rust', 6); [p.board((s * (W + .5), R - .06, 0), (s * (W + .5), E - .18, t * (D + .48)), .2, .05, (s, 0, 0), 'grey', seg=2) for s in (-1, 1) for t in (-1, 1)]; [p.stone((x, y, z), (.2, .12, .17), 'red', detail=0, cut=1) for x, y, z in ((-2.7, 3.72, 1.45), (.7, 3.45, 2.05), (2.9, 3.95, .95), (-.9, 3.9, 1.05), (1.9, 3.7, -1.5))]
    p.lathe((2.3, 3.4, -1.), [(0, .11), (1.75, .10), (1.75, .0)], 'rusty', 9); p.lathe((2.3, 5.1, -1.), [(0, .2), (.02, .2), (.18, .02)], 'rusty', 9); [rope(p, (2.3, 4.9, -1.), q, 0, .008, 1, 'black') for q in ((3.5, 3.75, -.7), (1.4, 3.9, -.4))]
    # The porch: it leans, a post stands on a stone, the floor has holes
    n = 5 if p.far else 24; w = (2 * W + .3) / n; [p.board((-W - .15 + w * (i + .5), F - .02, D + .1), (-W - .15 + w * (i + .5), F - .04 + p.r.uniform(-.015, .015), zf + p.r.uniform(-.1, .1)), w * .92, .05, (0, 1, 0), 'grey', seg=2, rough=.01) for i in range(n) if p.far or i not in (4, 17)]; p.board((-W - .15, F - .16, zf - .08), (W + .15, F - .16, zf - .08), .2, .1, (0, 0, 1), 'board')
    for x, lean in ((-W, .08), (-1.35, -.03), (1.35, .05), (W, .12)): p.board((x, -3.4, zf - .15), (x, F, zf - .15), .24, .24, (0, 0, 1), 'dark', seg=1); p.board((x, F, zf - .15), (x + lean, 2.42, zf - .12), .14, .14, (0, 0, 1), 'grey', chamfer=.02, rough=.01); p.board((x + lean * .8, 1.9, zf - .12), (x + lean + (.55 if x < 0 else -.55), 2.4, zf - .12), .09, .07, (0, 0, 1), 'grey', seg=1)
    p.board((-W - .4, 2.48, zf - .12), (W + .45, 2.42, zf - .12), .18, .12, (0, 0, 1), 'grey', bend=.07); [p.board((x, 2.95, D), (x, 2.5, zf + .2), .09, .07, (0, 1, 0), 'grey', seg=1) for x in np.linspace(-W, W, 4 if p.far else 8)]; sheets(p, (-W - .4, 3.02, D + .02), (W + .5, 3.0, D + .02), (W + .55, 2.52, zf + .4), (-W - .4, 2.56, zf + .4), mix=.8, bent=.12); stairs(p, (0, F - .02, zf), 0, 1.6, F, 1.2, 'grey', .16, .32, hold=False)
    p.box((-.2, 2.92, zf + .36), (4.2, .62, .05), 'grey', rough=0); p.text('RED ROCK OUTPOST', .36, (-.2, 2.92, zf + .395), 'paint', '#7d3322', width=3.9); [p.board((x, 2.4, zf + .3), (x, 3.25, zf + .3), .08, .05, (0, 0, 1), 'dark', seg=1) for x in (-1.9, 1.5)]
    # The tank on its stand, a pipe from the gutter
    tx, tz = W + 1.75, -.7
    for sx in (-1, 1):
        for sz in (-1, 1): p.board((tx + sx * .85, -3.6, tz + sz * .85), (tx + sx * .68, 2.5, tz + sz * .68), .17, .17, (0, 0, 1), 'grey', chamfer=.02)
    for y0, y1 in ((.1, 1.25), (1.25, 2.35)):
        for s in (-1, 1): k0, k1 = .8 - y0 * .05, .8 - y1 * .05; p.board((tx - k0, y0, tz + s * k0), (tx + k1, y1, tz + s * k1), .1, .05, (0, 0, 1), 'board', seg=1); p.board((tx + s * k0, y0, tz - k0), (tx + s * k1, y1, tz + k1), .1, .05, (1, 0, 0), 'board', seg=1); p.board((tx - k1, y1, tz + s * k1), (tx + k1, y1, tz + s * k1), .13, .08, (0, 0, 1), 'grey', seg=1)
    [p.board((tx - 1.05, 2.5, tz - .9 + i * .3), (tx + 1.05, 2.5, tz - .9 + i * .3), .27, .06, (0, 1, 0), 'grey', seg=1) for i in range(7)]; p.lathe((tx, 2.54, tz), [(0, .92), (.62, .94), (1.2, .93), (1.75, .91)], 'rust', 14, look=dict(p.look('rust'), row='iron')); p.lathe((tx, 4.29, tz), [(0, 1.0), (.42, .06), (.44, 0)], 'rust', 14); [p.lathe((tx, 2.54 + y, tz), [(0, .955), (.05, .955)], 'rusty', 14) for y in (.3, .85, 1.4)]
    p.pole([(W + .5, E - .12, D + .4), (W + .62, 2.75, .4), (W + .95, 2.75, -.2)], .05, 'rusty', 6); p.pole([(tx - .4, 2.5, tz + .5), (tx - .42, .9, tz + .55), (tx - .42, .85, tz + .8)], .035, 'rusty', 6); p.lathe((tx - .42, .55, tz + .95), [(0, 0), (-.1, .2), (.18, .27), (.18, .22), (-.05, .17)], 'steel', 9)
    if not p.far:
        barrel(p, (-W - .55, -.1, D - .2), 'rusty', .3, .92); barrel(p, (-W - .62, .2, D - 1.15), 'blue', .3, .92, lying=1.2); crate(p, (-3.3, F, D + .55), (.85, .5, .55), .08); crate(p, (-3.35, F + .53, D + .52), (.6, .34, .42), -.2); can(p, (2.35, F, D + .42), .2); can(p, (2.7, F, D + .45), -.3, 'green'); coil(p, (3.6, 1.75, D + .12), .22, 5, 'black', 'z', .02)
        for i in range(3): p.lathe((3.35, F + .14 + i * .25, D + 1.0), [(-.11, .2), (-.12, .34), (-.06, .4), (.06, .4), (.12, .34), (.11, .2), (.05, .2), (-.05, .2), (-.11, .2)], 'rubber', 12, axis=(.05 * i, 1, .04 * (i % 2)))
        p.box((-2., F + .42, D + .35), (1.4, .05, .36), 'board'); [p.box((x, F + .2, D + .35), (.06, .4, .32), 'dark') for x in (-2.55, -1.45)]; lantern(p, (-.75, 2.32, zf - .35), 1.25, hang=.15); lantern(p, (2.75, 2.3, zf - .35), 1.25, hang=.15)
        # The skull of nobody: a wheel of a cart, a pick and a shovel
        p.lathe((W * .5 - 1.0, F + .52, zf + .02), [(-.03, .5), (.03, .5), (.03, .43), (-.03, .43), (-.03, .5)], 'dark', 14, axis=(0, .18, 1)); [p.pole([(W * .5 - 1.0, F + .52, zf + .02), (W * .5 - 1.0 + math.cos(a) * .45, F + .52 + math.sin(a) * .45, zf + .02 - math.sin(a) * .08)], .018, 'board', 4, caps=False) for a in np.arange(8) * math.pi / 4]
        p.pole([(1.35, F + .02, D + .55), (1.3, F + 1.25, D + .14)], .02, 'board', 5); p.board((1.36, F + .02, D + .56), (1.345, F + .34, D + .45), .22, .02, (0, .3, 1), 'steel')
        for x, z, s in ((-W - .9, 1., .35), (-2.8, zf + .5, .24), (3.3, zf + .45, .3), (W + .5, D + .7, .2)): p.stone((x, -.05, z), (s, s * .7, s * .9), 'red', detail=1, cut=4)
    p.block((W + .1, 1.6, D + .12), (0, 1.4, 0)); p.block((W + .15, .45, 1.05), (0, F - .5, D + 1.05)); [p.block((.12, 1.2, .12), (x, 1.3, zf - .15)) for x in (-W, -1.35, 1.35, W)]; p.block((1., 2.3, 1.), (tx, 2.1, tz))

def redrock_windpump(p):
    """It has not turned for years"""
    H = 7.6; q = [(sx, sz) for sx in (-1, 1) for sz in (-1, 1)]; k = lambda y: 1.15 - y * .125
    for sx, sz in q: p.board((sx * k(-3.6), -3.6, sz * k(-3.6)), (sx * .18, H, sz * .18), .09, .09, (0, 0, 1), 'rusty', seg=4)
    ys = [.3, 2.1, 3.7, 5.1, 6.3]
    for a, b in zip(ys[:-1], ys[1:]):
        for s in (-1, 1): p.pole([(-k(b), b, s * k(b)), (k(b), b, s * k(b))], .03, 'rusty', 4, caps=False); p.pole([(s * k(b), b, -k(b)), (s * k(b), b, k(b))], .03, 'rusty', 4, caps=False); p.pole([(-k(a), a, s * k(a)), (k(b), b, s * k(b))], .02, 'rusty', 4, caps=False); p.pole([(s * k(a), a, k(a)), (s * k(b), b, -k(b))], .02, 'rusty', 4, caps=False)
    for i in range(3 if p.far else 7): a = -.6 + i * .25; p.board((-.62, H - .55, -.6 + i * .2), (.62, H - .55, -.6 + i * .2), .18, .04, (0, 1, 0), 'grey', seg=1)
    c = V(0, H + .35, .55); p.lathe((0, H + .35, -.4), [(0, 0), (0, .14), (.7, .16), (.95, .07), (1.1, .0)], 'rusty', 8, axis=(0, 0, 1)); n = 9 if p.far else 16
    for i in range(n):
        if i in (3, 11): continue            # Lost in a storm
        a = i / n * 2 * math.pi; d, e = V(math.cos(a), math.sin(a), 0), V(-math.sin(a), math.cos(a), 0); w0, w1 = .07, .2 * (1.6 if p.far else 1); q0 = [c + d * .35 - e * w0, c + d * .35 + e * w0 + V(0, 0, .05), c + d * 1.45 + e * w1 + V(0, 0, .13), c + d * 1.45 - e * w1 - V(0, 0, .05)]; p.cloth([[q0[0], q0[1]], [q0[3], q0[2]]], 'rust' if i % 3 else 'iron', up=(0, 0, 1), strip=2, thick=.008)
    for r in (.62, 1.2): p.pole([c + V(math.cos(a), math.sin(a), 0) * r + V(0, 0, -.03) for a in np.linspace(0, 2 * math.pi, 9 if p.far else 17)], .014, 'rusty', 4, caps=False)
    p.board((0, H + .35, -.4), (0, H + .4, -1.9), .06, .04, (1, 0, 0), 'rusty'); p.cloth([[(0, H + .95, -1.3), (.05, H + 1.05, -2.5)], [(0, H - .15, -1.3), (.02, H - .35, -2.4)]], 'rust', up=(1, 0, 0), strip=1.4); p.pole([(0, H, 0), (.02, .2, 0)], .03, 'rusty', 5); p.lathe((0, -.3, 0), [(0, .28), (.5, .26), (.55, .1), (.9, .1), (.92, 0)], 'rusty', 8)
    p.block((1., 3.4, 1.), (0, 3.1, 0))

def redrock_camp(p):
    """A cloth from a wall of stones to the ground"""
    s, t = np.meshgrid(np.linspace(0, 1, 3 if p.far else 6), np.linspace(0, 1, 3 if p.far else 7)); q = np.stack([-2.2 + s * 2.75, 1.75 - t * 1.72 - .16 * np.sin(t * np.pi) + .05 * np.sin(s * 8), -1.35 + t * 2.75 * (1 - .08 * np.sin(s * np.pi))], -1); p.cloth(q, 'tan', strip=1.4, look=p.look('tan', '#a37e58'))
    for x in (-2.15, .5): p.pole([(x, -.3, -1.32), (x, 1.85, -1.35)], .04, 'bark', 6, wobble=.05); rope(p, (x, 1.75, -1.35), (x * 1.1, 0, -2.4), .0, .011, 1)
    for i in range(3 if p.far else 5): p.stone((-2.0 + (i % 5) * .52, .13 + (i // 5) * .26, -1.55 + (i % 2) * .05), (.29, .16, .2), 'red', detail=0, cut=2)
    p.box((-.8, .05, -.2), (1.9, .07, .75), 'cream'); p.lathe((-1.75, .16, -.55), [(0, 0), (0, .12), (.7, .12), (.7, 0)], 'orange', 7, axis=(0, 0, 1)); seat(p, 'grey'); crate(p, (.9, 0, -1.3), (.72, .42, .45), .1); can(p, (.42, 0, -1.0), .5); lantern(p, (.5, 1.4, -1.2), 1.1, hang=.1)

def redrock_rockfall(p):
    """Blocks that broke along their beds, and what crumbled from them"""
    r = np.random.default_rng(12)
    for x, y, z, sx, sy, sz, turn in ((0, .55, 0, 1.25, .75, .95, .3), (1.25, .3, .55, .8, .5, .65, -.6), (-1.2, .28, .4, .7, .48, .75, 1.1), (.35, 1.35, -.25, .7, .4, .6, .9), (-.5, .2, 1.15, .45, .3, .5, .2), (.75, .15, 1.35, .32, .22, .3, 2.))[:3 if p.far else 6]:
        with p.at(x, y, z, turn=turn, pitch=r.uniform(-.2, .2), roll=r.uniform(-.25, .25)): p.stone((0, 0, 0), (sx, sy, sz), 'red', detail=1, cut=7 if not p.far else 4)
    for i in range(0 if p.far else 14): a = r.uniform(0, 6.283); d = r.uniform(1.3, 2.3); s = r.uniform(.07, .2); p.stone((math.cos(a) * d, s * .2, math.sin(a) * d * .9 + .3), (s, s * .7, s * .85), 'red', detail=0, cut=2)
    p.block((1.2, .7, .9), (0, .5, 0), .3); p.block((.7, .5, .6), (1.2, .25, .55), -.6); p.block((.65, .45, .65), (-1.15, .2, .45), 1.1)

# ------------------------------------------------------------------------------------------------------------------- The heads in the cliff
# Own faces of nobody: five of an expedition, an old guide, a rider with a hat, a smith with goggles, a keeper and a young driver. They are cut out of one body of sandstone as distance fields, worn by
# wind and rain, and turned into a mesh. Heads in a cliff are an old idea; no face, hair, band or sign is that of an existing work.

# The Japan Expedition: dark timber, plaster and tiles in the valley, stone and iron at the old railway, concrete up on the ridge
def tiles(p, out, run, high, most, lift=0., rib=.3, rows=7, under=0., stuff='tile', verge=False, rafter=.55, wood='dark'):
    """One slope of a roof, its eave towards +z at "out". high(d) and most(d): how high it is and half of its length, d metres in from the eave.
    lift: corners that rise. under: that far in one sees boards and rafters from below. Gives the place of a point back"""
    def at(u, d, up=0.): m = max(.01, most(d)); return V(u, high(d) + lift * min(1, abs(u) / m) ** 4 * max(0, 1 - d / 3.2) ** 2 + up, out - d)
    if p.far:
        ds = np.linspace(0, run, 4 if lift or most(run) < most(0) else 3)[::-1]; s = np.linspace(-1, 1, 5 if lift else 2); q = np.array([[at(k * most(d), d, .06) for k in s] for d in ds]); p.grid(q, np.stack([q[..., 0] * .25 + 7, np.repeat(np.linspace(0, .9, len(ds))[:, None], len(s), 1)], -1), dict(p.look(stuff, spread=.05), row='iron'), to=(0, 1, .3))
        if under: q = np.array([[at(k * most(d), d, -.06) for k in (-1, 0, 1)] for d in (0, under)]); p.grid(q, np.zeros((2, 3, 2)), p.look(wood), to=(0, -1, 0))
        return at
    n = max(2, round(most(0) * 2 / 1.2)); s = np.linspace(-1, 1, n + 1)
    for i in range(rows):
        a, b = run * (1 - i / rows), run * (1 - (i + 1) / rows); q = np.array([[at(k * most(a), a) for k in s], [at(k * most(b), b, .045) for k in s]]); look = p.look(stuff); tone = 1 + p.r.uniform(-.14, .14, (2, n + 1, 1)); p.grid(q, np.stack([q[..., 0], np.repeat([[.1], [.9]], n + 1, 1)], -1), dict(look, c=look['c'] * tone), to=(0, 1, .3))
        if i < rows - 1: p.grid([q[1], [at(k * most(b), b, -.01) for k in s]], np.zeros((2, n + 1, 2)) + .5, dict(look, c=look['c'] * .55), to=(0, 0, 1))
    count = round(most(0) * 2 / rib); inner = np.linspace(0, run, 41); body = p.look(stuff, spread=.03)
    for i in range(count + 1):
        u = -most(0) + .06 + (most(0) * 2 - .12) * i / count; top = max([d for d in inner if most(d) >= abs(u) - .02] or [0])
        if top < .25: continue
        edge = verge and i in (0, count); old = p.r.random() < .05; look = dict(p.look(stuff, '#6d6459' if old else None, spread=.1)); r = rib * (.24 if edge else .17)
        p.pole([at(u, d, .035) for d in np.linspace(top, -.05, 4 if lift else 3)], r, 'tile', 4, half=(0, 1, 0), look=look); p.lathe(at(u, -.05, .035), [(0, r * 1.35), (.02, 0)], stuff, 6, axis=(0, -.1, 1), look=dict(body, c=body['c'] * 1.25))
    # A few that were replaced
    for _ in range(round(most(0) * run / 6)): d = p.r.uniform(.1, .7) * run; u = p.r.uniform(-.8, .8) * most(d); k = run / rows; p.board(at(u, d, .075), at(u, d - k, .085), rib * p.r.integers(1, 3) * .96, .03, (0, 1, .3), stuff, seg=1, skip='b', colour=('#7a6e60', '#59606c', '#5f5148')[p.r.integers(3)])
    s = np.linspace(-1, 1, n + 1) if lift else np.array([-1, 1]); q = np.array([[at(k * most(0), 0, y) for k in s] for y in (.045, -.05)]); p.grid(q, np.stack([q[..., 0], np.repeat([[.2], [.5]], len(s), 1)], -1), body, to=(0, 0, 1)); q = np.array([[at(k * most(0), .03, y) for k in s] for y in (-.05, -.17)]); p.grid(q, np.stack([q[..., 0], np.repeat([[0], [1]], len(s), 1)], -1), p.look(wood), to=(0, 0, 1))
    if under:
        q = np.array([[at(k * most(d), d, -.05) for k in np.linspace(-1, 1, n + 1)] for d in (0, under)]); p.grid(q, np.stack([q[..., 2], np.repeat(np.linspace(0, 1, n + 1)[None], 2, 0)], -1), p.look(wood), to=(0, -1, 0)); k = round(most(0) * 2 / rafter)
        for i in range(k + 1):
            u = (-most(0) + .07) + (most(0) * 2 - .14) * i / k; top = min(under, max([d for d in inner if most(d) >= abs(u) - .03] or [0]))
            if top > .3: p.board(at(u, top, -.1), at(u, .05, -.1), .075, .1, (0, 1, 0), wood, seg=1, skip='t', ends=False); p.quad(*[at(u, .045, -.1) + V(x * .0375, y * .05, 0) for x, y in ((-1, 1), (1, 1), (1, -1), (-1, -1))], wood, colour='#c9bda2')
    if verge:
        for s in (-1, 1): ds = np.linspace(run, 0, 4); [p.board(at(s * (most(a) + .015), a, -.09), at(s * (most(b) + .015), b, -.09), .24, .05, (s, 0, 0), wood, seg=1, ends=b == 0) for a, b in zip(ds[:-1], ds[1:])]
    return at

def ridge(p, a, b, size=1., bend=0., stuff='tile'):
    """Tiles laid flat on each other, a round one on top, a plain plate at both ends"""
    a, b = V(*a), V(*b); way = unit(b - a); k = size
    if p.far: return p.board(a + V(0, .12 * k, 0), b + V(0, .12 * k, 0), .28 * k, .36 * k, (0, 1, 0), stuff, skip='b')
    for y, w, h in ((.03, .42, .12), (.14, .3, .1), (.24, .22, .1)): p.board(a + V(0, y * k, 0), b + V(0, y * k, 0), w * k, h * k, (0, 1, 0), stuff, seg=6 if bend else 2, skip='b', bend=bend)
    s = np.linspace(0, 1, 7 if bend else 3)[:, None]; p.pole(a + (b - a) * s + V(0, .32 * k, 0) - V(0, bend, 0) * np.sin(s * np.pi), .085 * k, stuff, 6, half=(0, 1, 0))
    for c, s in ((a, -1), (b, 1)): e = way * s; p.board(c + e * .0 + V(0, -.16 * k, 0), c + e * .02 + V(0, .5 * k, 0), .46 * k, .1, e, stuff, seg=1, taper=.6); p.lathe(c + e * .05 + V(0, .2 * k, 0), [(0, .15 * k), (.05, .13 * k), (.055, .08 * k), (.03, 0)], stuff, 8, axis=e)

def hips(p, at, most, run, size=1.):
    """On the edges between two slopes"""
    for s in (-1, 1):
        q = [at(s * most(d), d, .08) for d in np.linspace(run, .0, 3 if p.far else 5)]; p.pole(q, .11 * size, 'tile', 6)
        if not p.far: p.pole([k + V(0, .12, 0) for k in q[:-1]] + [q[-1] * .15 + q[-2] * .85 + V(0, .13, 0)], .07 * size, 'tile', 5); p.lathe(q[-1] + V(0, .02, 0), [(0, .15 * size), (.05, .13 * size), (.05, 0)], 'tile', 7, axis=unit(V(s, .1, 1)))

def facing(out): return math.atan2(out[0], out[1])

def lattice(p, c, out, w, h, gap=.11, lit=.35, deep=.15, bars=(.33, .72), stuff='dark', sill=True):
    """Upright laths in front of paper. c: the middle of its lower edge on the wall"""
    with p.at(*c, turn=facing(out)):
        p.quad((-w / 2, h, .02), (w / 2, h, .02), (w / 2, 0, .02), (-w / 2, 0, .02), 'paper', light=lit, v=(.2, .8), seg=(1, 1) if p.far else (2, 2)); n = 4 if p.far else max(3, round(w / gap))
        for i in range(n): x = -w / 2 + w * (i + .5) / n; p.board((x, 0, deep - .03), (x, h, deep - .03), .13 * w / 1.7 if p.far else .036, .045, (0, 0, 1), stuff, seg=1, skip='blr' if p.far else 'b', ends=False)
        for y in (0, h): p.board((-w / 2 - .05, y, deep / 2 + .01), (w / 2 + .05, y, deep / 2 + .01), .1, deep + .05, (0, 0, 1), stuff, seg=1, skip='b', ends=False)
        if p.far: return
        for x in (-1, 1): p.board((x * w / 2, 0, deep / 2), (x * w / 2, h, deep / 2), .07, deep, (0, 0, 1), stuff, seg=1, skip='b', ends=False)
        for k in bars: p.board((-w / 2, h * k, deep - .055), (w / 2, h * k, deep - .055), .05, .025, (0, 0, 1), stuff, seg=1, skip='b', ends=False)
        if sill: p.board((-w / 2 - .1, -.07, deep / 2 + .04), (w / 2 + .1, -.07, deep / 2 + .04), .09, deep + .14, (0, 0, 1), 'board', seg=1, skip='b')

def screens(p, c, out, w, h, n=2, lit=.5, foot=.32, stuff='dark', cols=3, lines=5):
    """Sliding screens of paper in light frames, boards below"""
    with p.at(*c, turn=facing(out)):
        p.quad((-w / 2, h, .015), (w / 2, h, .015), (w / 2, 0, .015), (-w / 2, 0, .015), 'paper', light=lit, v=(.2, .8), seg=(1, 1) if p.far else (n, 2)); k = w / n
        for i in range(n):
            x, z = -w / 2 + k * (i + .5), .04 + .035 * (i % 2)
            if foot: p.board((x - k / 2, foot / 2, z), (x + k / 2, foot / 2, z), foot, .03, (0, 0, 1), 'board', seg=1, skip='b', ends=False)
            for s in (-1, 1): p.board((x + s * (k / 2 - .025), 0, z), (x + s * (k / 2 - .025), h, z), .055, .035, (0, 0, 1), stuff, seg=1, skip='b', ends=False) if not p.far or s > 0 else None
            if p.far: continue
            for y in (.025, h - .025): p.board((x - k / 2, y, z), (x + k / 2, y, z), .06, .035, (0, 0, 1), stuff, seg=1, skip='b', ends=False)
            for j in range(1, cols): p.board((x - k / 2 + k * j / cols, foot, z - .012), (x - k / 2 + k * j / cols, h, z - .012), .016, .016, (0, 0, 1), stuff, seg=1, skip='b', ends=False)
            for j in range(1, lines): y = foot + (h - foot) * j / lines; p.board((x - k / 2, y, z - .012), (x + k / 2, y, z - .012), .016, .016, (0, 0, 1), stuff, seg=1, skip='b', ends=False)

def timbered(p, a, b, y0, y1, out, posts=(), beams=(), low=0., stuff='plaster', wood='dark', thick=.15):
    """Plaster between posts and beams, boards below up to "low". posts: metres from a, beams: heights"""
    a, b, o = V(a[0], 0, a[1]), V(b[0], 0, b[1]), V(out[0], 0, out[1]); long = np.linalg.norm(b - a); way = (b - a) / long; at = lambda u, y, k=0.: a + way * u + V(0, y, 0) + o * k; cuts = [0, *[k for k in posts if .3 < k < long - .3], long]
    for u, v in zip(cuts[:-1], cuts[1:]) if not p.far else ((0, long),): p.quad(at(u, y1), at(v, y1), at(v, max(y0, low)), at(u, max(y0, low)), stuff, seg=(1, 1) if p.far else (max(1, round((v - u) / 1.2)), max(1, round((y1 - max(y0, low)) / 1.3))), v=(.1, .9))
    if low > y0: wall(p, (a[0], a[2]), (b[0], b[2]), y0, low, out, (), 'upright', .3, wood, inner=False)
    if low > y0 and not p.far: p.quad(at(0, low, -.03), at(long, low, -.03), at(long, y0, -.03), at(0, y0, -.03), 'ink')
    for u in posts: p.board(at(u, y0, thick * .22), at(u, y1, thick * .22), thick, thick * .55, o, wood, seg=2, skip='b', ends=False)
    for y in beams: p.board(at(0, y, thick * .28), at(long, y, thick * .28), thick, thick * .6, o, wood, skip='b', ends=False)

def gable(p, s, W, D, y0, high, stuff='plaster', wood='dark'):
    """The triangle below the roof at x = s W. high(z): the roof there"""
    n = 1 if p.far else 3
    for k in (-1, 1):
        for i in range(n): z0, z1 = D * i / n * k, D * (i + 1) / n * k; p.quad((s * W, high(abs(z0)), z0), (s * W, high(abs(z1)), z1), (s * W, y0, z1), (s * W, y0, z0), stuff, v=(.1, .9), look=None) if s * k < 0 else p.quad((s * W, high(abs(z1)), z1), (s * W, high(abs(z0)), z0), (s * W, y0, z0), (s * W, y0, z1), stuff, v=(.1, .9))
    if p.far: return
    p.board((s * (W + .04), y0, -D), (s * (W + .04), y0, D), .2, .1, (s, 0, 0), wood, skip='b'); p.board((s * (W + .04), y0, 0), (s * (W + .04), high(0) - .1, 0), .15, .1, (s, 0, 0), wood, skip='b', seg=1); m = (y0 + high(0)) / 2; e = next((z for z in np.linspace(D, 0, 40) if high(z) >= m + .1), 0); p.board((s * (W + .04), m, -e), (s * (W + .04), m, e), .13, .09, (s, 0, 0), wood, skip='b', seg=1)
    for z in (-1, 0, 1): p.board((s * (W - .1), high(abs(z) * D * .55) - .16, z * D * .55), (s * (W + .5), high(abs(z) * D * .55) - .16, z * D * .55), .15, .17, (0, 1, 0), wood, seg=1)

def firewood(p, c, turn=0, wide=1.6, rows=5, long=.42):
    with p.at(*c, turn=turn):
        if p.far: return p.box((0, rows * .065, 0), (wide, rows * .13, long), 'bark')
        n = round(wide / .145)
        for j in range(rows):
            for i in range(n - j % 2): x = -wide / 2 + (i + .5 + .5 * (j % 2)) * wide / n; r = p.r.uniform(.055, .075); a = (x, .07 + j * .125, long / 2 + p.r.uniform(-.03, .03)); look = p.look('bark'); p.pole([(a[0], a[1], -long / 2), a], r, 'bark', 5, caps=False, look=look); p.lathe(a, [(0, r), (.004, 0)], 'board', 5, axis=(0, 0, 1), colour='#a98a62')
        for s in (-1, 1): p.board((s * (wide / 2 + .04), 0, 0), (s * (wide / 2 + .06), rows * .13 + .1, 0), .07, .07, (0, 0, 1), 'dark', seg=1)

def tyres(p, c, n=3, r=.38):
    x, y, z = c
    for i in range(n): k = .22; q = [(-.5 * k, r * .58), (-.55 * k, r * .9), (-.32 * k, r), (.32 * k, r), (.55 * k, r * .9), (.5 * k, r * .58)] if not p.far else [(-.5 * k, r), (.5 * k, r), (.5 * k, 0)]; p.lathe((x + p.r.uniform(-.03, .03), y + k * .56 + i * k * 1.12, z + p.r.uniform(-.03, .03)), q, 'rubber', 12); p.far or p.lathe((x, y + k * .56 + i * k * 1.12, z), [(-.4 * k, r * .58), (.4 * k, r * .58)], 'ink', 9)

def paper(p, c, r=.17, h=.44, light=1.):
    """A lantern of paper over rings of split bamboo"""
    x, y, z = c
    if p.far: return p.lathe((x, y - h / 2, z), [(0, r * .7), (h / 2, r), (h, r * .7), (h, 0)], 'glow', 6, light=light)
    n = 6; f = lambda k: r * (.62 + .38 * math.sin(math.pi * (.12 + .76 * k))) ; prof = []
    for i in range(n + 1): prof.append((h * i / n, f(i / n)))
    look = p.look('glow', '#ffc06a', light, spread=.02); p.lathe((x, y - h / 2, z), prof, 'glow', 9, look=look); [p.lathe((x, y - h / 2 + a, z), [(-.006, b + .005), (.006, b + .005)], 'dark', 9) for a, b in prof[1:-1:2]]
    for s, q in ((-1, prof[0][1]), (1, prof[-1][1])): p.lathe((x, y + s * h / 2, z), [(-.03, 0), (-.03, q * .95), (.03, q * .95), (.03, 0)], 'black', 8)
    p.pole([(x, y + h / 2, z), (x, y + h / 2 + .14, z)], .008, 'black', 4, caps=False)

def rainchain(p, top, low):
    """Small cups of copper below each other, and a stone bowl"""
    x, y, z = top; n = max(2, round((y - low) / .19))
    if p.far: return
    p.pole([(x, y, z), (x, low + .25, z)], .008, 'black', 3, caps=False); [p.lathe((x, y - (i + 1) * (y - low - .35) / n, z), [(0, .018), (.085, .045)], 'brass', 5, colour='#5f6f58') for i in range(n)]; p.lathe((x, low, z), [(0, .2), (.26, .27), (.27, .2), (.17, .15), (.17, 0)], 'rock', 9)

def plain(p, c, w, h, n=4, stuff='indigo', drop=.02, turn=0):
    """Short curtains over a door, without any sign"""
    with p.at(*c, turn=turn):
        p.pole([(-w / 2 - .1, .02, 0), (w / 2 + .1, .02, 0)], .018, 'board', 5); look = p.look(stuff); [flag(p, (-w / 2 + w * i / n + .012, 0, .01), w / n - .024, h, stuff, .035, steps=(2, 3), strip=h, phase=i * 1.3) for i in range(n)] if not p.far else p.quad((-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, -h, 0), (-w / 2, -h, 0), stuff)

def tools(p, c, out, which=(0, 1, 2)):
    """Leaning on a wall or hanging there: a rake, a broom, a hoe, a hat of straw"""
    if p.far: return
    with p.at(*c, turn=facing(out)):
        for i in which:
            x = i * .32
            if i == 0: p.pole([(x, .02, .4), (x + .05, 1.75, .05)], .016, 'bamboo', 5); [p.pole([(x + .05, 1.72, .06), (x - .16 + k * .07, 2., .1)], .007, 'bamboo', 3, caps=False) for k in range(7)]
            elif i == 1: p.pole([(x, .4, .36), (x - .03, 1.65, .05)], .015, 'bamboo', 5); p.lathe((x, .03, .44), [(0, .13), (.38, .03)], 'thatch', 7, axis=(0, 1, -.22))
            elif i == 2: p.pole([(x, .02, .38), (x + .04, 1.5, .05)], .017, 'board', 5); p.board((x + .04, 1.48, .06), (x + .04, 1.4, .3), .12, .015, (0, 1, .2), 'steel', seg=1)
            else: p.lathe((x, 1.6, .03), [(0, .27), (.09, .1), (.13, 0)], 'thatch', 9, axis=(0, 0, 1))

def recess(p, x0, x1, y0, y1, z, deep, lit=.45, back='paper'):
    """A room behind an opening in a wall that looks towards +z"""
    zb = z - deep; p.quad((x0, y1, zb), (x1, y1, zb), (x1, y0, zb), (x0, y0, zb), back, light=lit if back == 'paper' else 0, v=(.2, .8)); p.quad((x0, y1, z), (x0, y1, zb), (x0, y0, zb), (x0, y0, z), 'dark'); p.quad((x1, y1, zb), (x1, y1, z), (x1, y0, z), (x1, y0, zb), 'dark'); p.quad((x0, y0 + .01, zb), (x1, y0 + .01, zb), (x1, y0 + .01, z), (x0, y0 + .01, z), 'board')
    if not p.far: p.quad((x0, y1 - .01, z), (x1, y1 - .01, z), (x1, y1 - .01, zb), (x0, y1 - .01, zb), 'ink')

def slope(y1, y0, run, sag=.07): return lambda d: y1 + (y0 - y1) * d / run - sag * math.sin(min(1, max(0, d / run)) * math.pi)

def japan_start(p):
    """Beams of cedar like the head of a mountain path, a small roof of tiles over the board"""
    x = CLEAR + .5
    for s in (-1, 1):
        for z in (-.72, .72): p.board((s * (x + .1), -4.4, z * 1.25), (s * x, 8.85, z * .8), .3, .3, (0, 0, 1), 'dark', chamfer=.03, seg=5); p.stone((s * (x + .06), .06, z * 1.12), (.42, .3, .4), 'rock', detail=1 if not p.far else 0, cut=5)
        for y in (1.5, 3.6, 5.5): p.board((s * (x + .03), y, -1.2 + y * .03), (s * (x + .03), y, 1.2 - y * .03), .2, .1, (s, 0, 0), 'dark', seg=1); p.far or p.lathe((s * (x + .03), y, 0), [(-.08, .0), (-.08, .05), (.08, .05), (.08, 0)], 'black', 6, axis=(s, 0, 0))
        p.board((s * (x + .02), 1.6, -.75), (s * (x + .02), 3.5, .72), .13, .07, (1, 0, 0), 'board', seg=1); p.board((s * (x - .1), 5.05, .5), (s * (x - 1.15), 6.2, .3), .16, .12, (0, 0, 1), 'dark', seg=1); p.board((s * (x + .1), 5.7, .62), (s * (x - .85), 5.7, .62), .09, .08, (0, 1, 0), 'dark', seg=1); paper(p, (s * (x - .68), 5.22, .62), .23, .62)
        for z in (-.6, .6): lashing(p, (s * x, 6.42, z), .24, turns=2)
    # Room for the name: 9 x 1.7 at 7.6
    for z in (-.42, .42): p.board((-6.3, 6.4, z), (6.3, 6.4, z), .32, .2, (0, 0, 1), 'dark', chamfer=.03, bend=.03); p.board((-5.9, 8.78, z), (5.9, 8.78, z), .24, .18, (0, 0, 1), 'dark')
    n = 1 if p.far else 5; h = 1.95 / n; [p.board((-4.7, 7.6 - .975 + h * (i + .5), .02), (4.7, 7.6 - .975 + h * (i + .5), .02), h * .97, .05, (0, 0, 1), 'dark', seg=2, colour='#33261e') for i in range(n)]; [p.board((u, 6.5, .05), (u, 8.75, .05), .16, .14, (0, 0, 1), 'dark') for u in (-4.8, 4.8)]
    [p.board((u, 8.86, -1.0), (u, 8.86, 1.0), .13, .16, (0, 1, 0), 'dark', seg=1) for u in (-5.6, -2.8, 0, 2.8, 5.6)]; high = slope(8.95, 9.62, 1.45, .06); most = lambda d: 6.5
    for turn in (0, math.pi):
        with p.at(turn=turn): tiles(p, 1.45, 1.42, high, most, .0, .34, 4, 1.3, verge=True, rafter=.8)
    ridge(p, (-6.5, 9.66, 0), (6.5, 9.66, 0), .9); legs(p, x + .05); [p.block((.35, 2.8, .95), (s * (x + .06), 2.4, 0)) for s in (-1, 1)]

def japan_checkpoint(p):
    """A place to stop: slim posts of cedar, two amber reflectors, tiles over the board"""
    x = CLEAR + .32
    for s in (-1, 1):
        p.board((s * x, -4.4, 0), (s * x, 8.1, 0), .26, .26, (0, 0, 1), 'dark', chamfer=.03, seg=5); p.board((s * (x + 1.35), -3.4, 0), (s * (x + .1), 4.4, 0), .15, .13, (0, 0, 1), 'dark'); p.board((s * (x + .02), 3.4, 0), (s * (x + .95), 3.4, 0), .14, .08, (0, 0, 1), 'dark', seg=1)
        p.board((s * x, -.4, 0), (s * x, .5, 0), .42, .42, (0, 0, 1), 'rock', chamfer=.04, seg=1); p.far or p.lathe((s * x, 1.05, 0), [(-.06, .2), (.06, .2)], 'black', 8)
        # What a lamp finds at night: amber glass in a ring of iron
        p.lathe((s * x, 2.25, .13), [(0, .0), (.0, .2), (.07, .2), (.07, .165)], 'black', 12, axis=(0, 0, 1)); p.lathe((s * x, 2.25, .15), [(.02, .165), (.05, .1), (.06, 0)], 'amber', 12, axis=(0, 0, 1), light=.75); p.lathe((s * x, 2.25, -.13), [(0, .17), (.05, .1), (.06, 0)], 'amber', 8, axis=(0, 0, -1), light=.75)
        p.board((s * (x - .1), 5.0, .02), (s * (x - .8), 5.62, .06), .13, .09, (0, 0, 1), 'dark', seg=1); p.board((s * x, 5.35, .1), (s * (x - .62), 5.35, .4), .07, .06, (0, 1, 0), 'dark', seg=1); paper(p, (s * (x - .6), 4.98, .4), .16, .42)
        for y in (5.62, 7.56): lashing(p, (s * x, y, .02), .2, turns=2)
    p.board((-6., 5.62, .16), (6., 5.62, .16), .26, .18, (0, 0, 1), 'dark', chamfer=.03, bend=.03); p.board((-5.6, 7.55, .12), (5.6, 7.55, .12), .2, .16, (0, 0, 1), 'dark', chamfer=.03); p.box((0, 6.62, -.02), (5.6, 1.26, .08), 'dark', colour='#33261e'); [p.board((s * 2.86, 5.6, .06), (s * 2.86, 7.6, .06), .14, .12, (0, 0, 1), 'dark') for s in (-1, 1)]
    high = slope(7.86, 8.32, .95, .04); most = lambda d: 5.75; [p.board((u, 7.78, -.6), (u, 7.78, .6), .1, .12, (0, 1, 0), 'dark', seg=1) for u in (-4.9, -2.4, 0, 2.4, 4.9)]; [p.board((u, 7.6, 0), (u, 8.3, 0), .1, .1, (0, 0, 1), 'dark', seg=1) for u in (-2.4, 0, 2.4)]
    for turn in (0, math.pi):
        with p.at(turn=turn): tiles(p, .95, .93, high, most, .0, .34, 3, .85, verge=True, rafter=.8)
    ridge(p, (-5.75, 8.35, 0), (5.75, 8.35, 0), .7); legs(p, x)

def japan_camp(p):
    """A cloth between bamboo, a bench, a small stove with its kettle"""
    s, t = np.meshgrid(np.linspace(0, 1, 3 if p.far else 7), np.linspace(0, 1, 3 if p.far else 7)); q = np.stack([-2.3 + s * 2.9, 2.0 - t * 1.05 - .22 * np.sin(t * np.pi) * np.sin(s * np.pi) - .12 * np.sin(s * np.pi), -1.6 + t * 2.7], -1); p.cloth(q, 'indigo', strip=1.4)
    for x, z, h in ((-2.3, -1.6, 2.0), (.6, -1.6, 2.0), (-2.3, 1.1, .95), (.6, 1.1, .95)): p.pole([(x, -.3, z), (x, h + .12, z)], .035, 'bamboo', 6); lashing(p, (x, h - .02, z), .035, turns=2, thick=.012); rope(p, (x, h, z), (x * 1.0 + (.55 if x > 0 else -.6), 0, z * 1.55), .0, .009, 1)
    [p.board((-2.05, .43, -1.1 + k * .17), (-.35, .43, -1.1 + k * .17), .155, .045, (0, 1, 0), 'board', seg=1) for k in range(1 if p.far else 3)]; [p.box((x, .2, -.93), (.08, .42, .42), 'dark') for x in (-1.85, -.55)]; seat(p, 'log')
    crate(p, (.95, 0, -1.25), (.72, .42, .45), .12); p.lathe((.95, .45, -1.25), [(0, .13), (.02, .15), (.14, .15), (.15, .1)], 'black', 8); p.lathe((.95, .61, -1.25), [(0, .0), (0, .11), (.09, .14), (.16, .1), (.18, .03), (.21, .03), (.22, 0)], 'steel', 9, colour='#555a5c')
    if not p.far: p.pole([(1.07, .69, -1.25), (1.17, .73, -1.25), (1.2, .8, -1.25)], .015, 'steel', 4); p.pole([(.85, .76, -1.25), (.88, .93, -1.25), (1.02, .93, -1.25), (1.05, .76, -1.25)], .01, 'black', 4); p.lathe((-1.3, .46, -.95), [(0, .035), (.09, .045), (.09, 0)], 'cream', 7); can(p, (.35, 0, -1.55), .5, 'green'); paper(p, (.45, 1.45, -1.5), .12, .3)

def japan_house(p):
    """An inn on the old road: laths along the whole front, the upper floor lower than the other, wood for the winter beside the door"""
    W, D, F, E = 4.3, 3.1, .3, 4.72; run = D + 1.15; roof = slope(E - .36, E + 1.52, run, .09); high = lambda z: roof(run - abs(z)); g = 2.78
    plinth(p, -W - .12, W + .12, -D - .12, D + .12, F, -3.2, 'stone', .08)
    # Below: laths, laths, the door, screens, boards
    xs = (-W + .08, -2.45, -.55, 1.15, 2.85, W - .08); y = F + .1
    for x in xs: p.board((x, F, D + .03), (x, g + .2, D + .03), .17, .17, (0, 0, 1), 'dark', seg=1, skip='b', ends=False)
    p.quad((-W, g + .2, D), (W, g + .2, D), (W, F + 2.1, D), (-W, F + 2.1, D), 'plaster', seg=(1 if p.far else 6, 1), v=(.3, .6)); [p.board((-W, k, D + .06), (W, k, D + .06), .14, .14, (0, 0, 1), 'dark', skip='b') for k in (F + .03, F + 2.12, g + .12)]
    for a, b in zip(xs[:2], xs[1:3]): lattice(p, ((a + b) / 2, F + .55, D), (0, 1), b - a - .2, 1.48, .115, .32); p.quad((a, F + .56, D + .01), (b, F + .56, D + .01), (b, F, D + .01), (a, F, D + .01), 'dark', v=(.1, .9)); p.far or [p.board((a + (b - a) * (k + .5) / 6, F + .08, D + .03), (a + (b - a) * (k + .5) / 6, F + .48, D + .03), .27, .025, (0, 0, 1), 'dark', seg=1, skip='b', ends=False) for k in range(6)]
    recess(p, xs[2] + .07, xs[3] - .07, F + .02, F + 2.08, D, 1.3, .5); p.board((xs[2] + .5, F + .04, D - .1), (xs[2] + .5, F + 2.06, D - .1), .82, .04, (0, 0, 1), 'dark', seg=1, skip='b'); plain(p, ((xs[2] + xs[3]) / 2, F + 2.06, D + .2), 1.55, .62)
    screens(p, ((xs[3] + xs[4]) / 2, F + .07, D), (0, 1), xs[4] - xs[3] - .16, 1.98, 2, .55); wall(p, (xs[4], D), (xs[5], D), F, F + 2.1, (0, 1), (), 'upright', .19, 'dark', inner=False); p.quad((xs[4], F + 2.1, D - .03), (xs[5], F + 2.1, D - .03), (xs[5], F, D - .03), (xs[4], F, D - .03), 'ink')
    # The roof over the street, its beams reach out
    small = slope(2.62, 3.12, 1.2, .03); [p.board((x, g - .1, D - .1), (x, g - .1, D + .95), .12, .15, (0, 1, 0), 'dark', seg=1) for x in xs]; p.board((-W - .1, g - .26, D + .88), (W + .1, g - .26, D + .88), .12, .12, (0, 0, 1), 'dark'); tiles(p, D + 1.2, 1.2, small, lambda d: W + .3, 0, .3, 3, 1.15, verge=True, rafter=.52); p.board((-W - .28, 3.2, D + .06), (W + .28, 3.2, D + .06), .16, .13, (0, 1, 0), 'tile', skip='b')
    # Above
    timbered(p, (-W, D), (W, D), 3.1, E, (0, 1), (.08, W * 2 - .08), (3.24, E - .08)); [lattice(p, (x, 3.44, D), (0, 1), 2.35, .98, .15, l, .13, (.5,), sill=False) for x, l in ((-2.72, .22), (0, .38), (2.72, .12))]; p.far or [p.board((x, 3.2, D + .05), (x, E, D + .05), .15, .12, (0, 0, 1), 'dark', seg=1, skip='b', ends=False) for x in (-1.37, 1.37)]
    for s in (-1, 1):
        timbered(p, (s * W, D * s), (s * W, -D * s), F, E, (s, 0), (.08, 2.1, 4.15, D * 2 - .08), (F + .05, 2.35, 2.95), 1.75); gable(p, s, W, D, E, high)
        lattice(p, (s * W, 3.35, -.0 * s), (s, 0), 1.5, .85, .12, .3, .12, (.5,)); lattice(p, (s * W, F + 1.62, 1.1 * s), (s, 0), .9, .5, .12, .3, .1, ())
    timbered(p, (W, -D), (-W, -D), F, E, (0, -1), (.08, 2.8, 5.6, W * 2 - .08), (F + .05, 2.6), 2.5); lattice(p, (1.5, 3.3, -D), (0, -1), 1.6, .9, .13, .3, .12, (.5,))
    for turn in (0, math.pi):
        with p.at(turn=turn): tiles(p, run, run - .03, roof, lambda d: W + .72, 0, .37, 6, 1.15, verge=True)
    ridge(p, (-W - .72, high(0) + .02, 0), (W + .72, high(0) + .02, 0), 1.05); [p.board((-W, E - .22, z), (W, E - .22, z), .2, .18, (0, 1, 0), 'dark') for z in (-D, D)]
    # Along the wall
    firewood(p, (3.55, F, D + .42), 0, 1.15, 5, .4); rainchain(p, (-W - .05, 2.55, D + 1.24), .02); tools(p, (W + .02, F - .25, .6), (1, 0), (0, 1, 2)); paper(p, (xs[2] - .02, 2.15, D + .5), .17, .46); paper(p, (xs[3] + .02, 2.15, D + .5), .17, .46)
    if not p.far:
        p.box((-1.5, F + .16, D + .52), (1.7, .05, .36), 'board'); [p.box((x, F + .02, D + .52), (.07, .26, .3), 'dark') for x in (-2.15, -.85)]; p.stone((.3, F - .12, D + .75), (.62, .14, .34), 'rock', cut=3); p.box((.3, F - .3, D + .55), (1.7, .22, 1.1), 'rock'); crate(p, (-3.6, F - .15, D + .55), (.6, .36, .42), .06)
        p.lathe((2.0, F - .1, D + .7), [(0, .13), (.05, .17), (.25, .2), (.27, .15)], 'rusty', 8, colour='#6b4a38'); [p.stone((2. + dx, F + .27, D + .7 + dz), (.16, .14, .15), 'leaf', detail=0) for dx, dz in ((-.05, .02), (.09, -.04))]
    p.block((W + .15, 2.2, D + .15), (0, 2., 0)); p.block((W, .35, .4), (0, .2, D + .5))

def japan_house2(p):
    """A shop with rooms above that stand out over the street, a rail in front of them, boards and stones on the lower roof"""
    W, D, F, E, O = 3.3, 3.5, .3, 5.15, .55; run = D + O + 1.0; roof = slope(E - .28, E + 1.86, run, .1); high = lambda z: roof(run - abs(z)); g = 2.7
    plinth(p, -W - .12, W + .12, -D - .12, D + .12, F, -3.2, 'stone', .08); xs = (-W + .08, -1.1, 1.1, W - .08)
    for x in xs: p.board((x, F, D + .03), (x, g + .1, D + .03), .18, .18, (0, 0, 1), 'dark', seg=1, skip='b', ends=False)
    p.quad((-W, g + .1, D), (W, g + .1, D), (W, F + 2.1, D), (-W, F + 2.1, D), 'plaster', v=(.3, .6), seg=(1 if p.far else 4, 1)); [p.board((-W, k, D + .06), (W, k, D + .06), .15, .15, (0, 0, 1), 'dark', skip='b') for k in (F + .03, F + 2.12)]
    lattice(p, ((xs[0] + xs[1]) / 2, F + .5, D), (0, 1), 1.9, 1.52, .1, .4); p.quad((xs[0], F + .5, D + .01), (xs[1], F + .5, D + .01), (xs[1], F, D + .01), (xs[0], F, D + .01), 'dark')
    recess(p, xs[1] + .08, xs[2] - .08, F + .02, F + 2.08, D, 1.5, .55); screens(p, (-.62, F + .04, D - .12), (0, 1), .85, 2., 1, .5); plain(p, (.1, F + 2.05, D + .2), 1.95, .5, 5, 'russet')
    screens(p, ((xs[2] + xs[3]) / 2, F + .07, D), (0, 1), 1.92, 1.98, 2, .55, .5)
    # The lower roof: boards held by stones
    A, B, C, Q = (-W - .3, 2.78, D + .02), (W + .3, 2.78, D + .02), (W + .3, 2.42, D + 1.3), (-W - .3, 2.42, D + 1.3); shingles(p, A, B, C, Q, 4); [p.board((x, 2.6, D), (x, 2.28, D + 1.24), .09, .11, (0, 1, 0), 'dark', seg=1) for x in np.linspace(-W, W, 3 if p.far else 7)]; p.box((0, 2.33, D + 1.2), (W * 2 + .4, .1, .1), 'dark')
    if not p.far: [p.stone((x, 2.62 + p.r.uniform(-.01, .02), D + .8), (.14, .09, .12), 'rock', detail=0, cut=1) for x in np.linspace(-W, W, 9)]; p.board((-W - .3, 2.72, D + .72), (W + .3, 2.72, D + .72), .06, .05, (0, 1, .3), 'board')
    # Above, on beams that reach out
    zf = D + O; [p.board((x, 2.92, D - .6), (x, 2.92, zf + .4), .14, .19, (0, 1, 0), 'dark', seg=1) for x in np.linspace(-W + .08, W - .08, 3 if p.far else 7)]; p.quad((-W, 2.86, D), (W, 2.86, D), (W, 2.86, zf), (-W, 2.86, zf), 'ink'); p.board((-W - .05, 3.05, zf + .38), (W + .05, 3.05, zf + .38), .13, .1, (0, 0, 1), 'dark'); n = 1 if p.far else 4; [p.board((-W, 3.04, zf + .02 + .42 * (i + .5) / n), (W, 3.04, zf + .02 + .42 * (i + .5) / n), .4 / n, .035, (0, 1, 0), 'board') for i in range(n)]
    timbered(p, (-W, zf), (W, zf), 3.0, E, (0, 1), (.08, W * 2 - .08), (3.06, E - .3, E - .06)); [screens(p, (x, 3.12, zf), (0, 1), 1.98, 1.66, 2, l, .0, lines=4) for x, l in ((-2.14, .3), (0, .55), (2.14, .2))]; p.far or [p.board((x, 3., zf + .05), (x, E, zf + .05), .14, .12, (0, 0, 1), 'dark', seg=1, skip='b', ends=False) for x in (-1.07, 1.07)]
    [p.board((-W, y, zf + .38), (W, y, zf + .38), w, w, (0, 1, 0), 'dark') for y, w in ((3.72, .07), (3.5, .04))]; [p.board((x, 3.05, zf + .38), (x, 3.74, zf + .38), .05, .05, (0, 0, 1), 'dark', seg=1) for x in np.linspace(-W + .03, W - .03, 4 if p.far else 9)]
    for s in (-1, 1):
        timbered(p, (s * W, D * s), (s * W, -D * s), F, 3.0, (s, 0), (.08, 2.3, 4.7, D * 2 - .08), (F + .05, 2.2), 1.9); a, b = ((s * W, zf), (s * W, -D)) if s > 0 else ((s * W, -D), (s * W, zf)); timbered(p, a, b, 3.0, E, (s, 0), (.08, 2., 4.2, D * 2 + O - .08), (3.05, 4.1)); gable(p, s, W, zf, E, high)
        lattice(p, (s * W, 3.4, .5), (s, 0), 1.3, .95, .12, .35, .12, (.5,))
    # A store of thick plaster leans on its right side: a black skirt, a small window
    timbered(p, (W, -D), (-W, -D), F, E, (0, -1), (.08, 3.3, W * 2 - .08), (F + .05, 2.6, 3.0), 2.5); lattice(p, (0, 3.4, -D), (0, -1), 1.5, .9, .13, .3, .12, (.5,))
    for turn in (0, math.pi):
        with p.at(turn=turn): tiles(p, run, run - .03, roof, lambda d: W + .62, 0, .37, 6, 1.05, verge=True)
    ridge(p, (-W - .62, high(0) + .02, 0), (W + .62, high(0) + .02, 0), 1.0); [p.board((-W, E - .22, z), (W, E - .22, z), .2, .18, (0, 1, 0), 'dark') for z in (-D, zf)]
    paper(p, (-W + .3, 2.05, D + .85), .19, .55); rainchain(p, (W + .2, 2.35, D + 1.32), .02); firewood(p, (-W - .32, F - .25, -.6), math.pi / 2, 1.7, 6, .42); tools(p, (W + .02, F - .25, .3), (1, 0), (1, 3))
    if not p.far:
        p.box((2.2, F + .14, D + .62), (1.7, .05, .42), 'board'); [p.box((x, F - .02, D + .62), (.07, .3, .36), 'dark') for x in (1.55, 2.85)]; [p.lathe((1.75 + i * .32, F + .165, D + .62), [(0, .09), (.03, .13), (.13, .13), (.14, .1)], ('board', 'cream', 'bamboo', 'board')[i], 8) for i in range(4)]; p.box((0, F - .28, D + .55), (2.1, .24, 1.0), 'rock'); crate(p, (-2.4, F - .15, D + .6), (.7, .4, .45), .05); crate(p, (-2.35, F + .28, D + .58), (.55, .3, .4), -.12)
        s, t = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, 4)); q = np.stack([-W - .02 + s * 2.1, 2.36 - t * 1.0, D + 1.32 + .02 * np.sin(s * 14)], -1); p.cloth(q[:, :3] + V(3.9, 0, 0), 'thatch', up=(0, 0, 1), strip=1., thick=.02)
    p.block((W + .15, 2.2, D + .15), (0, 2., 0)); p.block((W, .35, .4), (0, .2, D + .5))

HUB = (-5.25, -1.6, .3)                        # The axle of the wheel, seen from the middle of the mill
def japan_mill(p):
    """It hulls rice and saws a little: boards over a high base of stone, a flume from the hill, the bearings of the wheel. The wheel is a part of its own"""
    W, D, F, E = 4.0, 2.9, .12, 3.35; run = D + 1.05; roof = slope(E - .36, E + 1.46, run, .08); high = lambda z: roof(run - abs(z)); hx, hy, hz = HUB
    plinth(p, -W - .2, W + .2, -D - .2, D + .2, F, -6.4, 'stone', .05); h = [(1.05, 2.75, F, F + 2.15), (4.4, 7.2, F + .85, F + 2.0)]
    wall(p, (-W, D), (W, D), F, E, (0, 1), h, 'upright', .24, 'dark', inner=False); wall(p, (W, D), (W, -D), F, E, (1, 0), [], 'upright', .24, 'dark', inner=False); wall(p, (-W, -D), (-W, D), F, E, (-1, 0), [], 'upright', .24, 'dark', inner=False); wall(p, (W, -D), (-W, -D), F, E, (0, -1), [], 'upright', .26, 'dark', inner=False)
    for a, b, o in (((-W, D), (W, D), (0, 1)), ((W, D), (W, -D), (1, 0)), ((W, -D), (-W, -D), (0, -1)), ((-W, -D), (-W, D), (-1, 0))):
        a, b, o = V(a[0], 0, a[1]), V(b[0], 0, b[1]), V(o[0], 0, o[1]); long = np.linalg.norm(b - a); [p.board(a + V(0, y, 0) + o * .05, b + V(0, y, 0) + o * .05, .16, .1, o, 'dark', skip='b') for y in (F + .08, F + 2.25, E - .06)]; [p.board(a + (b - a) * k + V(0, F, 0) + o * .05, a + (b - a) * k + V(0, E, 0) + o * .05, .17, .12, o, 'dark', seg=1, skip='b', ends=False) for k in (.02, .5 if o[2] <= 0 else .49, .98)]
        if o[2] < 1: p.quad(a + V(0, E, 0) - o * .04, b + V(0, E, 0) - o * .04, b + V(0, F, 0) - o * .04, a + V(0, F, 0) - o * .04, 'ink')
    p.quad((-W, E, D - .04), (W, E, D - .04), (W, F + 2.1, D - .04), (-W, F + 2.1, D - .04), 'ink'); recess(p, -W + 1.05, -W + 2.75, F, F + 2.12, D, 1.6, .5); p.board((-W + 3.2, F + .05, D + .1), (-W + 3.2, F + 2.1, D + .1), .9, .05, (0, 0, 1), 'board', seg=1); p.board((-W + .9, F + 2.18, D + .1), (-W + 3.8, F + 2.18, D + .1), .08, .08, (0, 0, 1), 'dark', seg=1); lattice(p, (-W + 5.8, F + .85, D - .02), (0, 1), 2.7, 1.12, .12, .42)
    for s in (-1, 1): gable(p, s, W, D, E, high); lattice(p, (s * W, F + 1.0, -.9 if s < 0 else .8), (s, 0), 1.2, .8, .12, .3, .12, (.5,)); lattice(p, (s * W, E + .16, 0), (s, 0), .8, .5, .12, .2, .1, ())
    for turn in (0, math.pi):
        with p.at(turn=turn): tiles(p, run, run - .03, roof, lambda d: W + .75, 0, .37, 6, 1.0, verge=True)
    ridge(p, (-W - .75, high(0) + .02, 0), (W + .75, high(0) + .02, 0), 1.0)
    # The axle goes into the wall, outside it lies on a frame that stands in the river
    p.pole([(-W + .1, hy, hz), (hx - 1.0, hy, hz)], .13, 'dark', 8); p.board((-W - .02, hy, hz - .5), (-W - .02, hy, hz + .5), .6, .35, (-1, 0, 0), 'rock', seg=1)
    for z in (-1.05, 1.05): p.board((hx - .85, -6.4, hz + z * 1.3), (hx - .85, .3, hz + z), .24, .24, (0, 0, 1), 'dark', chamfer=.02, seg=3)
    p.board((hx - .85, hy - .22, hz - 1.5), (hx - .85, hy - .22, hz + 1.5), .24, .24, (0, 1, 0), 'dark', seg=1); p.board((hx - .85, hy + .03, hz - .3), (hx - .85, hy + .03, hz + .3), .26, .3, (0, 1, 0), 'board', seg=1); p.board((hx - .85, hy - 2.6, hz - 1.2), (hx - .85, hy - .3, hz + 1.1), .13, .1, (1, 0, 0), 'dark', seg=1)
    # The flume: from the bank on the right along the back wall, round the corner, to a hand over the wheel
    zc, xb = -4.75, 7.6; heads = [((hx, .72, hz - .3), (hx, .9, zc - .43), (1, 0, 0)), ((hx - .43, .9, zc), (xb, 1.3, zc), (0, 0, 1))]
    for k, (a, b, o) in enumerate(heads):
        a, b, o = V(*a), V(*b), V(*o); long = np.linalg.norm(b - a); p.board(a, b, .86, .06, (0, 1, 0), 'board', seg=3)
        for s in (-1, 1): p.board(a + o * s * .44 + V(0, .19, 0), b + o * s * .44 + V(0, .19, 0), .44, .05, tuple(o * s), 'dark', seg=3)
        up = V(0, .2, 0); p.quad(b + up - o * .4, b + up + o * .4, a + up + o * .4, a + up - o * .4, 'water', seg=(1, 1 if p.far else 4), look=dict(p.look('water')))
        for s in ((.34, .62) if k == 0 else (.12, .5) if p.far else (.07, .3, .53, .76, .95)):
            c = a + (b - a) * s
            for q in (-1, 1): p.board(c + o * q * .74 + V(0, -6.6 if k == 0 or s < .2 else -4., 0), c + o * q * .53 + V(0, .5, 0), .15, .15, tuple(unit(b - a)), 'dark', seg=1 if p.far else 2)
            p.board(c - o * .74 + V(0, -.1, 0), c + o * .74 + V(0, -.1, 0), .15, .13, (0, 1, 0), 'dark', seg=1); p.far or p.board(c - o * .6 + V(0, .47, 0), c + o * .6 + V(0, .47, 0), .07, .06, (0, 1, 0), 'dark', seg=1); p.board(c - o * .64 + V(0, -2.4, 0), c + o * .56 + V(0, -.2, 0), .1, .08, tuple(unit(b - a)), 'dark', seg=1)
    s, t = np.meshgrid(np.linspace(-1, 1, 3), np.linspace(0, 1, 2 if p.far else 5)); p.cloth(np.stack([hx + s * .36, .9 - t * t * .42, hz - .32 + t * .5], -1), 'water', up=(0, .4, 1), both=False)
    if not p.far:
        for i in range(5): p.pole([(1.4, F - .02 + (i // 3) * .19, D + .42 + (i % 3) * .24 + i // 3 * .12), (3.9, F - .02 + (i // 3) * .19, D + .4 + (i % 3) * .24 + i // 3 * .12)], .115, 'log', 7)
        for x, z, y in ((-3.45, .5, 0), (-3.4, .95, 0), (-3.42, .72, .3)): p.stone((x, F + .1 + y, D + z), (.36, .2, .22), 'canvas', detail=1, flat=.1)
        p.box((-1.9, F - .22, D + .55), (3.4, .2, 1.2), 'rock'); barrel(p, (-.3, F - .1, D + .5), 'board', .27, .62); stairs(p, (-1.9, F - .13, D + 1.12), 0, 1.7, .75, 1.2, 'board', hold=False); tools(p, (.3, F - .1, D + .02), (0, 1), (0, 2)); paper(p, (-W + .75, 2.0, D + .5), .17, .46); p.board((-W + .75, 2.45, D), (-W + .75, 2.45, D + .62), .06, .07, (0, 1, 0), 'dark', seg=1)
    p.block((W + .25, 4.2, D + .25), (0, -1., 0)); p.block((.8, 3., 1.4), (hx - .3, -3., hz)); p.block((W, .3, .4), (0, .2, D + .5))

def japan_wheel(p):
    """Its axle lies along x, the middle is at zero. The water comes from behind and falls on the front: the top moves towards +z"""
    R, w, n = 2.1, .84, 10 if p.far else 20; ring = lambda a, r, x: V(x, math.sin(a) * r, math.cos(a) * r); step = 2 * math.pi / n
    for x in (-w / 2, w / 2):
        out = np.sign(x)
        for i in range(n): a = i * step; p.board(ring(a - step * .02, R - .17, x), ring(a + step * 1.02, R - .17, x), .3, .075, (out, 0, 0), 'dark', seg=1, ends=False)
        for i in range(4 if p.far else 8): a = (i + .25) * 2 * math.pi / (4 if p.far else 8); p.board(ring(a, .2, x), ring(a, R - .1, x), .15, .07, (out, 0, 0), 'board', seg=1, skip='', ends=False)
        if not p.far: [p.board(ring(a, .95, x + out * .01), ring(a + math.pi / 4, .95, x + out * .01), .1, .06, (out, 0, 0), 'dark', seg=1, ends=False) for a in (np.arange(8) + .25) * math.pi / 4]; p.lathe((x, 0, 0), [(out * -.07, .3), (out * .07, .3), (out * .07, 0)], 'dark', 10, axis=(1, 0, 0)); p.lathe((x + out * .08, 0, 0), [(-.03, .23), (.03, .23), (.03, .16)], 'rusty', 10, axis=(1, 0, 0))
    for i in range(n):
        a = i * step; p.quad(ring(a, R - .32, -w / 2), ring(a, R - .32, w / 2), ring(a + step, R - .32, w / 2), ring(a + step, R - .32, -w / 2), 'dark')
        q, r_ = ring(a + step * .1, R - .31, 0), ring(a - step * .55, R - .02, 0); p.board(V(-w / 2, 0, 0) + (q + r_) / 2, V(w / 2, 0, 0) + (q + r_) / 2, np.linalg.norm(r_ - q), .035, np.cross(V(1, 0, 0), r_ - q), 'board', seg=1, ends=False, light=0)
    p.pole([(-w / 2 - .1, 0, 0), (w / 2 + .1, 0, 0)], .15, 'dark', 8)

def japan_workshop(p):
    """Open to the street: a bench below the tools, tyres, one lamp. The floor is level with the road so that a car can roll in"""
    W, D, F, E = 4.4, 3.0, .14, 3.55; run = D + 1.5; roof = slope(E - .48, E + 1.44, run, .08); high = lambda z: roof(run - abs(z)); a, b = -W + .1, 1.9
    p.box((0, F - .1, .55), (W * 2 + .3, .2, D * 2 + 1.3), 'concrete', seg=1 if p.far else 6); plinth(p, -W - .1, W + .1, -D - .1, D + .7, F - .16, -2.6, 'stone', .06)
    # The room
    p.quad((-W, E, -D + .05), (W, E, -D + .05), (W, F, -D + .05), (-W, F, -D + .05), 'board', seg=(1 if p.far else 6, 2), colour='#9a7a5a'); p.quad((-W + .05, E, D), (-W + .05, E, -D), (-W + .05, F, -D), (-W + .05, F, D), 'board', colour='#8f7050', seg=(1 if p.far else 3, 2)); p.quad((b, E, -D), (b, E, D), (b, F, D), (b, F, -D), 'board', colour='#8f7050', seg=(1 if p.far else 3, 2)); p.quad((-W, E - .02, D), (W, E - .02, D), (W, E - .02, -D), (-W, E - .02, -D), 'ink')
    for x in (a, b, W - .1): p.board((x, F - .1, D), (x, E, D), .22, .22, (0, 0, 1), 'dark', chamfer=.02, seg=2, skip=''); p.stone((x, F, D), (.24, .12, .24), 'rock', detail=0, cut=2)
    p.board((-W - .1, E - .2, D), (W + .1, E - .2, D), .36, .24, (0, 0, 1), 'dark', chamfer=.03); p.board((-W, E - .75, D + .02), (b, E - .75, D + .02), .13, .1, (0, 0, 1), 'dark'); lattice(p, (-1.2, E - .7, D - .02), (0, 1), 5.6, .3, .2, .25, .08, (), sill=False)
    # Beside it the small room: screens above boards
    timbered(p, (b, D), (W, D), F, E - .35, (0, 1), (W - b - .08,), (F + .06, F + 1.0, F + 2.3), F + 1.0); lattice(p, ((b + W) / 2, F + 1.08, D), (0, 1), 1.9, 1.15, .1, .5, .13, (.5,))
    for s in (-1, 1): timbered(p, (s * W, D * s), (s * W, -D * s), F, E, (s, 0), (.08, 2.95, D * 2 - .08), (F + .06, 2.6), 1.9); gable(p, s, W, D, E, high)
    timbered(p, (W, -D), (-W, -D), F, E, (0, -1), (.08, 2.9, 5.8, W * 2 - .08), (F + .06, 2.6), 2.2); lattice(p, (W, 2.05, -.6), (1, 0), 1.4, .8, .12, .3)
    for turn in (0, math.pi):
        with p.at(turn=turn): tiles(p, run, run - .03, roof, lambda d: W + .7, 0, .37, 6, 1.45, verge=True)
    ridge(p, (-W - .7, high(0) + .02, 0), (W + .7, high(0) + .02, 0), 1.0); plain(p, (-1.2, E - .42, D + .3), 5.4, .52, 7, 'indigo'); [p.board((x, E - .15, D), (x, E - .4, D + 1.3), .12, .14, (0, 1, 0), 'dark', seg=1) for x in (a, b, W - .1)]
    lamp = (-1.3, 2.62, .5); p.pole([(-1.3, E, .5), (-1.3, 2.75, .5)], .01, 'black', 4, caps=False); p.lathe(lamp, [(0, .3), (.08, .16), (.17, .05), (.2, 0)], 'green', 10); p.lathe(lamp, [(-.07, 0), (-.06, .07), (0, .09), (.02, .0)], 'glow', 8, light=1.)
    p.box((-1.9, F + .86, -D + .5), (3.9, .09, .8), 'board'); p.box((-1.9, F + .42, -D + .42), (3.7, .78, .5), 'dark')
    if not p.far:
        # On the wall: spanners in a row, saws, a coil. On the bench: a vice, tins
        p.box((-1.9, F + 1.75, -D + .09), (3.4, 1.05, .04), 'board', colour='#7d6448'); [p.board((-3.4 + i * .19, F + 1.45 + .0 * i, -D + .13), (-3.4 + i * .19, F + 1.72 + .04 * i, -D + .13), .035, .015, (0, 0, 1), 'steel', seg=1, skip='b', ends=False) for i in range(8)]; [p.lathe((-3.4 + i * .19, F + 1.75 + .04 * i, -D + .125), [(0, .045), (.02, .04), (.021, .018)], 'steel', 6, axis=(0, 0, 1)) for i in range(8)]
        for i, (x, h) in enumerate(((-1.55, .5), (-1.25, .42), (-.95, .55), (-.7, .4))): p.pole([(x, F + 1.45, -D + .14), (x, F + 1.45 + h, -D + .14)], .016, 'board', 5); p.box((x, F + 1.45 + h, -D + .15), (.16, .07, .05), 'black')
        coil(p, (-.45, F + 1.9, -D + .15), .17, 4, 'black', 'z', .016); p.box((-3.2, F + 1.0, -D + .7), (.16, .2, .3), 'steel'); p.box((-3.2, F + 1.02, -D + .93), (.18, .12, .06), 'steel'); p.pole([(-3.36, F + .98, -D + 1.02), (-3.04, F + .98, -D + 1.02)], .012, 'steel', 4); [p.lathe((-2.5 + i * .24, F + .905, -D + .4 + .06 * (i % 2)), [(0, .07), (.17, .07), (.17, 0)], ('can', 'blue', 'yellow', 'steel', 'green')[i], 8) for i in range(5)]
        for i in range(4): p.box((.9, F + .16 + i * .2, -D + .55), (.75, .185, .5), 'can', colour='#8e2b1f'); p.pole([(.66, F + .17 + i * .2, -D + .83), (1.14, F + .17 + i * .2, -D + .83)], .012, 'steel', 4)
        [p.lathe((.9, F + .06, -D + .3 + .4 * k), [(-.3, .06), (.3, .06)], 'rubber', 6, axis=(1, 0, 0)) for k in (0, 1)]; p.box((.2, F + 2.6, -D + .3), (2.9, .05, .45), 'board'); [crate(p, (-.8 + i * .75, F + 2.63, -D + .3), (.55, .3, .36), 0, lid=False) for i in range(2)]
        barrel(p, (-W + .55, F, -1.6), 'blue', .29, .88); barrel(p, (-W + .5, F, -.9), 'rusty', .29, .88); p.lathe((-W + .1, 1.9, 0), [(0, .16), (.12, .36), (.16, .36), (.16, .16)], 'rubber', 12, axis=(1, 0, 0)); p.board((-.1, F + .02, -.3), (-.1, F + .06, 1.2), .5, .04, (0, 1, 0), 'can'); [p.lathe((-.1 + dx, F + .04, z), [(-.03, .035), (.03, .035)], 'rubber', 5, axis=(1, 0, 0)) for dx in (-.28, .28) for z in (-.2, 1.1)]
    tyres(p, (b + .45, F, D + .62), 4); tyres(p, (b + 1.25, F, D + .55), 2); crate(p, (W - .35, F, D + .5), (.6, .42, .45), .1); tyres(p, (-W + .62, F, D - .55), 1)
    if not p.far: can(p, (-W + .6, F, D + .5), .3); rainchain(p, (W + .25, E - .75, D + 1.5), 0)
    p.block(((W - b) / 2 + .1, 2., D), ((W + b) / 2, 1.8, 0)); p.block((W, 2., .4), (0, 1.8, -D + .35)); p.block((.15, 2., D), (-W + .05, 1.8, 0)); p.block((1.1, .45, .4), (b + .95, .55, D + .55))

def japan_teashed(p):
    """Four posts and a roof at the fork, a bench on three sides, water for tea"""
    W, D, F, E = 1.9, 1.5, .28, 2.45; plinth(p, -W - .35, W + .35, -D - .35, D + .35, F, -1.2, 'stone', .1)
    for x in (-W, W):
        for z in (-D, D): p.board((x, F, z), (x, E, z), .16, .16, (0, 0, 1), 'dark', chamfer=.02, seg=1); p.box((x, F + .03, z), (.32, .1, .32), 'rock'); p.board((x, E - .55, z), (x - np.sign(x) * .5, E - .08, z), .08, .07, (0, 0, 1), 'dark', seg=1)
    for z in (-D, D): p.board((-W - .3, E, z), (W + .3, E, z), .16, .15, (0, 1, 0), 'dark')
    for x in (-W, W): p.board((x, E + .12, -D - .3), (x, E + .12, D + .3), .16, .14, (0, 1, 0), 'dark')
    out = D + .85; roof = slope(E - .12, E + 1.05, out, .06); g = W + .85 - out
    # Split boards of cedar, thick with moss
    for turn, w, z in ((0, W + .85, out), (math.pi, W + .85, out), (math.pi / 2, out, W + .85), (-math.pi / 2, out, W + .85)):
        with p.at(turn=turn):
            a = max(.03, w - out); shingles(p, (-a, roof(out), z - out), (a, roof(out), z - out), (w, roof(0), z), (-w, roof(0), z), 6, thick=.055); p.quad((-w + .05, roof(0) - .05, z - .02), (w - .05, roof(0) - .05, z - .02), (a, roof(out) - .06, z - out), (-a, roof(out) - .06, z - out), 'dark'); p.board((-w + .04, roof(0) - .07, z - .06), (w - .04, roof(0) - .07, z - .06), .12, .06, (0, 0, 1), 'dark')
            if not p.far: [p.board((x, roof(0) - .1, z - .1), (np.clip(x, -a - .4, a + .4), roof(out - .4) - .1, z - out + .4), .07, .08, (0, 1, 0), 'dark', seg=1, ends=False) for x in np.linspace(-w + .1, w - .1, 3)]
            p.pole([(w + .02, roof(0) + .04, z + .02), (a, roof(out) + .06, z - out)], .07, 'bark', 6)
    p.board((-g - .25, roof(out) + .08, 0), (g + .25, roof(out) + .08, 0), .3, .12, (0, 1, 0), 'bark', seg=1); p.pole([(-g - .4, roof(out) + .17, 0), (g + .4, roof(out) + .17, 0)], .07, 'bamboo', 6)
    # Benches, a half wall at the back with a blind of reed
    wall(p, (W, -D), (-W, -D), F, F + 1.0, (0, -1), (), 'upright', .2, 'dark', inner=False); p.quad((-W, F + 1., -D + .02), (W, F + 1., -D + .02), (W, F, -D + .02), (-W, F, -D + .02), 'board'); p.board((-W, F + 1.04, -D), (W, F + 1.04, -D), .1, .14, (0, 0, 1), 'dark'); flag(p, (-W + .15, E - .1, -D - .02), 1.7, .85, 'thatch', .01, steps=(2, 2)); flag(p, (W - 1.3, E - .1, D + .02), 1.15, .5, 'canvas', .03, steps=(2, 2))
    for a, b, k in (((-W + .1, -D + .35), (W - .1, -D + .35), (0, 1)), ((-W + .32, -D + .5), (-W + .32, D - .1), (1, 0))): n = 1 if p.far else 3; [p.board((a[0] + k[0] * o, F + .44, a[1] + k[1] * o), (b[0] + k[0] * o, F + .44, b[1] + k[1] * o), .42 / n * .94, .05, (0, 1, 0), 'board') for o in ((i + .5) * .42 / n - .21 for i in range(n))]; [p.box((a[0] + (b[0] - a[0]) * s, F + .21, a[1] + (b[1] - a[1]) * s), (.1 + .26 * k[0], .42, .1 + .26 * k[1]), 'dark') for s in (.08, .92)]
    if not p.far:
        p.box((.75, F + .55, .35), (1.1, .06, .65), 'board'); [p.box((x, F + .27, .35), (.07, .54, .5), 'dark') for x in (.35, 1.15)]; p.lathe((.9, F + .58, .35), [(0, .15), (.02, .17), (.13, .17), (.13, .1)], 'black', 7); p.lathe((.9, F + .72, .35), [(0, .1), (.07, .14), (.13, .1), (.18, 0)], 'black', 7); p.pole([(.79, F + .84, .35), (.82, F + 1.0, .35), (.98, F + 1.0, .35), (1.01, F + .84, .35)], .01, 'black', 4); p.pole([(1.02, F + .78, .35), (1.13, F + .85, .35)], .016, 'black', 3)
        [p.lathe((.4 + i * .12, F + .58, .25 + .12 * (i % 2)), [(0, .03), (.08, .042), (.06, 0)], ('cream', 'teal')[i], 6) for i in range(2)]; paper(p, (0, E - .35, 0), .17, .44); p.box((-.2, F - .12, D + .65), (1.3, .2, .5), 'rock')
    p.block((W, .5, .3), (0, F + .4, -D + .2)); p.block((.25, .3, D), (-W + .32, F + .2, 0)); p.block((W + .3, .3, D + .3), (0, F - .3, 0))

def japan_temple(p):
    """A hall over the falls. A base of stone, a gallery around it, columns with brackets, and a roof whose corners rise"""
    W, D, B, F, E = 4.6, 3.3, 2., 2.65, 5.6; G = 1.25; red = 'cinnabar'
    plinth(p, -W - G - .7, W + G + .7, -D - G - .7, D + G + .7, B, -5.5, 'stone', .13); p.quad((-W - G - .7, B - .02, -D - G - .7), (W + G + .7, B - .02, -D - G - .7), (W + G + .7, B - .02, D + G + .7), (-W - G - .7, B - .02, D + G + .7), 'stone', seg=(1, 1) if p.far else (6, 3))
    # The gallery on short posts
    n = 1 if p.far else 4
    for s in (-1, 1): [p.board((-W - G, F - .04, s * (D + G * (i + .5) / n)), (W + G, F - .04, s * (D + G * (i + .5) / n)), G / n * .95, .07, (0, 1, 0), 'board', seg=2) for i in range(n)]; [p.board((s * (W + G * (i + .5) / n), F - .04, -D), (s * (W + G * (i + .5) / n), F - .04, D), G / n * .95, .07, (0, 1, 0), 'board', seg=2) for i in range(n)]; p.board((-W - G, F - .18, s * (D + G - .08)), (W + G, F - .18, s * (D + G - .08)), .2, .12, (0, 0, s), red); p.board((s * (W + G - .08), F - .18, -D - G), (s * (W + G - .08), F - .18, D + G), .2, .12, (s, 0, 0), red)
    if not p.far: [p.board((x, B - .1, s * (D + G - .15)), (x, F - .1, s * (D + G - .15)), .17, .17, (0, 0, 1), red, seg=1, ends=False) for x in np.linspace(-W - G + .15, W + G - .15, 6) for s in (1,)]; [p.board((s * (W + G - .15), B - .1, z), (s * (W + G - .15), F - .1, z), .17, .17, (0, 0, 1), red, seg=1, ends=False) for z in np.linspace(-D, D, 4) for s in (-1, 1)]
    def fence(a, b, inner=False):
        a, b = V(*a), V(*b); k = max(1, round(np.linalg.norm(b - a) / 1.9)); [p.board(a + V(0, y, 0), b + V(0, y, 0), w, w, (0, 1, 0), red, seg=1) for y, w in (((.85, .1), (.55, .06), (.2, .06)) if not p.far else ((.85, .1), (.4, .1)))]
        if not p.far: [(p.board(a + (b - a) * i / k, a + (b - a) * i / k + V(0, .98, 0), .11, .11, (0, 0, 1), red, seg=1, ends=False), p.lathe(a + (b - a) * i / k + V(0, .96, 0), [(0, .07), (.05, .075), (.12, .0)], 'brass', 5)) for i in range(inner, k + 1 - inner)]
    x, z = W + G - .08, D + G - .08; fence((-x, F, z), (-1.55, F, z)); fence((1.55, F, z), (x, F, z)); [fence((s * x, F, -z), (s * x, F, z), True) for s in (-1, 1)]; fence((-x, F, -z), (x, F, -z)) if p.far else None
    # Steps of stone up to the base, of timber up to the gallery
    def steps(z, y, low, wide, stuff, side):
        k = math.ceil((y - low) / .19); m = 1 if p.far else k
        if p.far: p.quad((-wide / 2, y, z), (wide / 2, y, z), (wide / 2, low, z + k * .3), (-wide / 2, low, z + k * .3), stuff)
        else: [p.board((-wide / 2, y - .19 * (i + 1) + .06 + .035, z + .3 * i + .16), (wide / 2, y - .19 * (i + 1) + .06 + .035, z + .3 * i + .16), .34, .19, (0, 1, 0), stuff, seg=1, skip='b') for i in range(k)]
        for s in (-1, 1): p.board((s * (wide / 2 + .14), y - .02, z - .1), (s * (wide / 2 + .14), low - .02, z + k * .3), .5, .28, (0, 1, .6), side, seg=2, skip='b')
    steps(D + G + .68, B, .02, 3.4, 'rock', 'rock'); steps(D + G, F, B, 2.7, 'board', red); y0 = D + G + .5; plinth(p, -4.6, 4.6, y0, 8.6, .02, -8.4, 'stone', .1); p.quad((-4.6, 0, y0), (4.6, 0, y0), (4.6, 0, 8.6), (-4.6, 0, 8.6), 'stone', colour='#6f7550')
    # Its wall towards the valley: large stones, moss on the highest, and a long flight of steps with a lamp on both sides
    if not p.far: s = rows_of(p.r, -4.9, 5., -7.2, -.05, 1.75, 1.15, 0); s = [k for k in s if abs(k[0]) > 1.7 or k[1] < -5.6]; fitted(p, s, range(len(s)), lambda u, v, o: V(np.clip(u, -4.65 + .05 * v, 4.65 - .05 * v), v, 8.62 - .05 * v + o), -7.4, -.06, 1.9, lambda u, v: .75 * smooth(-3., 0., v) + .25 * math.sin(u * 1.9) - .1, joint=.02, bulge=.11, round_=False)
    k, z1 = 26, 8.6; q = np.array([[(x, y, z) for x in (-1.45, 1.45)] for i in range(k) for y, z in ((-.2 * i, z1 + .25 * i), (-.2 * (i + 1), z1 + .25 * i))] + [[(x, -.2 * k, z1 + .25 * k) for x in (-1.45, 1.45)]])
    if p.far: p.grid(q[::2][::13], [[(0, j / 2), (2.9, j / 2)] for j in range(len(q[::2][::13]))], p.look('board', '#8b877c'), to=(0, 1, .5), cover=.1)
    else: [p.quad(q[i][0], q[i][1], q[i + 1][1], q[i + 1][0], 'rock', colour=('#86837a', '#a09c8c')[i % 2], v=(.1, .4)) for i in range(len(q) - 1)]
    for s in (-1, 1):
        n = 1 if p.far else 4
        for i in range(n): a, b = i / n, (i + 1) / n; y = lambda t: -.2 * k * t + .12; z = lambda t: z1 - .1 + (.25 * k + .1) * t; look = p.look('stone'); [p.quad(*(c if s < 0 else (c[1], c[0], c[3], c[2])), 'stone', look=look) for j in range(4) for h in (lambda t, j: y(t) + (-9. - y(t)) * j / 4,) for c in ([(s * 1.72, h(a, j), z(a)), (s * 1.72, h(b, j), z(b)), (s * 1.72, h(b, j + 1), z(b)), (s * 1.72, h(a, j + 1), z(a))],)]
        p.board((s * 1.58, .16, z1 - .1), (s * 1.58, -.2 * k + .16, z1 + .25 * k), .34, .22, (0, 1, .6), 'rock', colour='#8d897b', seg=6, rough=.01)
        with p.at(s * 3.9, 0, 7.9): stonelamp(p, 1.05, .1)
    [p.quad((-1.72, y0, z1 + .25 * k), (1.72, y0, z1 + .25 * k), (1.72, y0 - 1.95, z1 + .25 * k), (-1.72, y0 - 1.95, z1 + .25 * k), 'stone') for y0 in (-.2 * k + .1, -.2 * k - 1.85)]
    # The hall: white between the columns, doors of laths
    cols, side = np.linspace(-W, W, 6), np.linspace(-D, D, 4)
    for s in (-1, 1): p.quad((s * -W, E, s * (D - .05)), (s * W, E, s * (D - .05)), (s * W, F, s * (D - .05)), (s * -W, F, s * (D - .05)), 'plaster', seg=(1 if p.far or s < 0 else 5, 1), v=(.1, .9)); p.quad((s * (W - .05), E, s * D), (s * (W - .05), E, -s * D), (s * (W - .05), F, -s * D), (s * (W - .05), F, s * D), 'plaster', seg=(1 if p.far else 4, 1), v=(.1, .9))
    ring = [(x, z) for x in cols for z in (-D, D)] + [(x, z) for x in (-W, W) for z in side[1:-1]]
    for x, z in ring:
        p.pole([(x, F, z), (x, E - .1, z)], .15, red, 7, caps=False)
        if p.far or z < -D + .1: continue
        o = unit(V(x if abs(x) > W - .1 else 0, 0, z if abs(z) > D - .1 else 0)); a = V(o[2], 0, -o[0]); c = V(x, E, z); p.box(c + V(0, -.05, 0), (.42, .17, .42), red); p.board(c - a * .55 + V(0, .13, 0) + o * .05, c + a * .55 + V(0, .13, 0) + o * .05, .15, .17, (0, 1, 0), red, seg=1); p.board(c - o * .1 + V(0, .13, 0), c + o * .75 + V(0, .13, 0), .15, .17, (0, 1, 0), red, seg=1)
        for k in (-.48, .48): p.box(c + a * k + o * .05 + V(0, .27, 0), (.2, .11, .2), red)
        p.box(c + o * .62 + V(0, .27, 0), (.2, .11, .2), red); p.board(c + o * .62 - a * .4 + V(0, .4, 0), c + o * .62 + a * .4 + V(0, .4, 0), .13, .14, (0, 1, 0), red, seg=1)
    for y, h in ((F + .1, .2), (E - .55, .2), (E + .38, .16)): e = .06; [p.board((-W, y, s * (D + e)), (W, y, s * (D + e)), h, .14, (0, 0, s), red, seg=3, skip='b') for s in (-1, 1)]; [p.board((s * (W + e), y, -D), (s * (W + e), y, D), h, .14, (s, 0, 0), red, seg=2, skip='b') for s in (-1, 1)]
    for i, (a, b) in enumerate(zip(cols[:-1], cols[1:])): lattice(p, ((a + b) / 2, F + (.22 if i in (1, 2, 3) else .95), D - .04), (0, 1), b - a - .34, 2.1 if i in (1, 2, 3) else 1.35, .22, .5 if i in (1, 2, 3) else .4, .1, (.45,), sill=False, stuff='dark')
    for s in (-1, 1): [lattice(p, (s * (W - .04), F + .95, (a + b) / 2), (s, 0), b - a - .4, 1.35, .24, .3, .1, (.5,), sill=False) for a, b in zip(side[:-1], side[1:])]; p.quad((-s * W, E + .95, s * (D - .02)), (s * W, E + .95, s * (D - .02)), (s * W, E, s * (D - .02)), (-s * W, E, s * (D - .02)), 'plaster'); p.quad((s * W, E + 1.2, s * D), (s * W, E + 1.2, -s * D), (s * W, E, -s * D), (s * W, E, s * D), 'plaster')
    # The roof: a skirt on four sides, a gable on top. All slopes are the same curve
    O = 2.15; We, De = W + O, D + O; g = W - .55; cut = We - g; top = 4.15; curve = lambda d: E - .05 + top * (.42 * d / De + .58 * (max(0, d) / De) ** 1.75); lift = .55
    near = p.far
    for turn in (0, math.pi):
        p.far = near or turn > 0            # Nobody comes to its back
        with p.at(turn=turn): at = tiles(p, De, De - .02, curve, lambda d: We - d if d < cut else g + .5, lift, .54, 6, O + .1, rafter=.84, wood=red); hips(p, at, lambda d: We - d, cut, 1.15)
    p.far = near
    for s in (-1, 1):
        with p.at(turn=s * math.pi / 2): tiles(p, We, cut + .35, curve, lambda d: De - d, lift, .54, 4, O + .1, rafter=.84, wood=red)
        # The gable: laths, a thick edge along the curve
        zg, yg = De - cut, curve(cut); xg = g + .02; m = 6; z = np.linspace(-zg, zg, m * 2 + 1); y = np.array([curve(De - abs(k)) - .08 for k in z]); q = np.array([np.stack([np.full(len(z), s * xg), y, z], 1), np.stack([np.full(len(z), s * xg), np.full(len(z), yg - .1), z], 1)]); p.grid(q, np.stack([np.repeat(z[None], 2, 0), np.repeat([[.1], [.9]], len(z), 1)], -1), p.look('plaster'), to=(s, 0, 0))
        for k in (-1, 1): e = np.linspace(cut - .15, De, 3 if p.far else 6); [p.board((s * (g + .5), curve(a) - .12, k * (De - a)), (s * (g + .5), curve(b) - .12, k * (De - b)), .3, .09, (s, 0, 0), red, seg=1, ends=False) for a, b in zip(e[:-1], e[1:])]
        if not p.far: [p.board((s * (xg + .04), yg, k), (s * (xg + .04), curve(De - abs(k)) - .1, k), .07, .06, (s, 0, 0), red, seg=1, skip='b', ends=False) for k in np.linspace(-zg * .7, zg * .7, 5)]; p.board((s * (xg + .05), yg + .1, -zg + .2), (s * (xg + .05), yg + .1, zg - .2), .22, .12, (s, 0, 0), red, skip='b')
        if not p.far: p.pole([(s * (g + .3), curve(d) + .1, k * (De - d)) for k in (1,) for d in np.linspace(cut, De - .1, 5)], .1, 'tile', 6); p.pole([(s * (g + .3), curve(d) + .1, -(De - d)) for d in np.linspace(cut, De - .1, 5)], .1, 'tile', 6)
    ridge(p, (-g - .6, curve(De) + .14, 0), (g + .6, curve(De) + .14, 0), 1.6, .16)
    for s in (-1, 1): paper(p, (s * 1.85, E - .55, D + G - .3), .24, .62); p.far or p.pole([(s * 1.85, E - .1, D + G - .3), (s * 1.85, E + .5, D + G - .3)], .008, 'black', 4, caps=False)
    p.block((W + G + .8, 3.4, D + G + .8), (0, B - 3.4, 0)); p.block((4.7, 3., 1.8), (0, -3., 6.9)); p.block((W, 1.6, D), (0, F + 1.6, 0))

# ---------------------------------------------------------------- Beside the road of the Japan Expedition: fitted stones, moss, ferns, ivy

def cells(seeds, reach, v0, v1, k):
    """The part of the wall that is nearer to this seed than to any other, as a ring of corners"""
    c = seeds[k]; q = [c + V(*d) * reach for d in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    cuts = [((s + c) / 2, unit(s - c)) for i, s in enumerate(seeds) if i != k and np.linalg.norm(s - c) < reach * 2.2] + [(V(0, v0), V(0, -1)), (V(0, v1), V(0, 1))]
    for m, n in cuts:
        out = []
        for a, b in zip(q, q[1:] + q[:1]):
            da, db = (a - m) @ n, (b - m) @ n
            if da <= 0: out.append(a)
            if (da < 0) != (db < 0) and abs(da - db) > 1e-9: out.append(a + (b - a) * da / (da - db))
        q = out
        if len(q) < 3: return None
    # Corners closer than this are one
    ring = [q[0]]
    for b in q[1:]:
        if np.linalg.norm(b - ring[-1]) > reach * .11: ring.append(b)
    if len(ring) > 3 and np.linalg.norm(ring[0] - ring[-1]) < reach * .11: ring.pop()
    return np.array(ring) if len(ring) > 2 else None

def rows_of(r, u0, u1, v0, v1, wide, tall, skip=.12):
    """Seeds of a wall in uneven courses"""
    n = max(1, round((v1 - v0) / tall)); out = []
    for j in range(n):
        u = u0 + r.uniform(0, wide)
        while u < u1:
            if r.random() > skip: out.append((u, v0 + (v1 - v0) * (j + .5 + r.uniform(-.27, .27)) / n))
            u += wide * r.uniform(.68, 1.35)
    return out

def fitted(p, seeds, own, put, v0, v1, reach, green, joint=.012, bulge=.12, stuff='stones', move=None, round_=True, top=0., deep=.07):
    """Stones cut to fit, each with a round edge and a face of its own. put(u, v, out) is a point of the wall, green(u, v) how much grows there,
    top: how far back those of the highest course reach"""
    r = p.r; seeds = np.array(seeds, float); leaf = linear('#7a8629'); old = linear('#3d4722'); bed = (v1 - v0)
    for k in own:
        s = np.random.default_rng(int(abs(seeds[k][1] * 9973) + (seeds[k][0] % 4) * 7919)); high_ = v1 + s.uniform(-.1, .1) * (top > 0); q = cells(seeds, reach, v0, high_, k)
        if q is None: continue
        if move is not None: q = move(q)
        c = q.mean(0); q = c + (q - c) * (1 - joint / np.linalg.norm(q - c, axis=1))[:, None]
        # Corners go off, long edges get a point of their own
        if round_:
            e = []
            for a, b in zip(q, np.roll(q, -1, 0)): long = np.linalg.norm(b - a); cut = min(.3, .06 / long) if long < .3 else .2; e += [a + (b - a) * cut, b + (a - b) * cut]
            q = np.array(e)
        c = q.mean(0); d = q - c; n = len(q); way = d / np.linalg.norm(d, axis=1)[:, None]; high = bulge * s.uniform(.65, 1.3); tip = s.uniform(-.22, .22, 2); lean = lambda w: w @ tip * high * 2.2; f = s.uniform(-1, 1, (3, 2)) * 5; g_ = s.uniform(0, 6, 3); lump = lambda w: high * .16 * (np.sin(w @ f[0] * 1.7 + g_[0]) + np.sin(w @ f[1] * 1.7 + g_[1]))
        back = deep + top * smooth(high_ - .16, high_ - .02, q[:, 1]) if top else np.full(n, deep); off = d * .97; mid = d * .74; core = d * .36
        rings = [(c + d - way * .012, -back), (c + d, np.full(n, high * .12)), (c + d * .9, high * .66 + lean(off) * .7 + lump(off) * .6), (c + mid * .92, high * .95 + lean(mid) + lump(mid)), (np.tile(c, (n, 1)), np.full(n, high * 1.08))]
        if not round_: rings.pop(2)
        close = lambda a: np.concatenate([a, a[:1]]); P = np.array([close(np.array([put(*w, o) for w, o in zip(a, b)])) for a, b in rings])
        o = put(c[0], c[1], 1.) - put(c[0], c[1], 0.); ax = unit(put(c[0] + .1, c[1], 0.) - put(c[0], c[1], 0.)); ay = np.cross(o, ax); du, dv = np.gradient(np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1), axis=1)[:, 1:-1], np.gradient(P, axis=0); N = np.cross(du, dv); N *= np.sign(np.einsum('ijk,k->ij', N, o).sum()) or 1; N /= np.maximum(1e-9, np.linalg.norm(N, axis=2))[..., None]; N[-1] = unit(N[-2].mean(0) + o * .5)
        look = p.look(stuff, spread=.22); at = np.array([close(a) for a, _ in rings]); size = max(.3, np.abs(d).max() * 2.1); uv = np.stack([(at[..., 0] - c[0]) * .42 / size * .7 + s.uniform(0, 3), np.clip((at[..., 1] - c[1]) / size + .5, .02, .98)], -1)
        # Moss lies on what looks up, and comes down from there in tongues
        tall = max(.1, d[:, 1].max()); local = (at[..., 1] - c[1]) / tall; wet = np.array([[green(*w) for w in row] for row in at]); tongue = .28 * np.sin(at[..., 0] * 17 + g_[2]) + .16 * np.sin(at[..., 0] * 31 + g_[0]); g = smooth(.75, 1.25, local + tongue + wet * 1.5 - .1 + N[..., 1] * .3); g[0] = np.maximum(g[0], .55); g = np.clip(g, 0, .96)[..., None]
        grain = 1 + .13 * np.sin(at[..., 0] * 23 + at[..., 1] * 11 + g_[1]) + .09 * np.sin(at[..., 1] * 37 - at[..., 0] * 9); grain[:, -1] = grain[:, 0]; dry = look['c'] * (np.array([.4, .72, 1., 1.08, 1.1] if round_ else [.4, .8, 1.05, 1.1])[:, None] * grain)[..., None]; tone = np.clip(.45 + .5 * N[..., 1:2] + .25 * (grain[..., None] - 1) * 4, 0, 1)
        p.grid(P, uv, dict(look, row='mud', c=(dry * (1 - g) + (leaf * tone + old * (1 - tone)) * s.uniform(.85, 1.15) * g).reshape(-1, 3)), N, cover=0)

def cushion(p, c, size, out=(0, 1, 0), colour=None):
    """Moss, soft and low, that lies on something"""
    r = p.r; o = unit(np.asarray(out, float)); a = unit(np.cross(o, V(.2, .3, 1.) if abs(o[2]) < .8 else V(1, .1, 0))); b = np.cross(o, a); m = 5 if p.far else 8; ang = np.linspace(0, 2 * np.pi, m + 1); wob = 1 + r.uniform(-.3, .3, m + 1); wob[-1] = wob[0]; sx, sy, sz = size; c = np.asarray(c, float)
    rings = [(1., -.15, .35), (.72, .55, .85), (0., .8, 1.)] if not p.far else [(1., -.1, .4), (0., .8, 1.)]; ca, sa = np.cos(ang) * wob, np.sin(ang) * wob; P = np.array([c + a * (ca * k * sx)[:, None] + b * (sa * k * sz)[:, None] + o * h * sy for k, h, _ in rings]); N = np.array([(a * ca[:, None] + b * sa[:, None]) * (1 - n) + o * n for _, _, n in rings])
    look = p.look('moss', colour or ('#6d7728', '#626f27', '#788331', '#525f26')[r.integers(4)], spread=.14); shade = np.repeat([.55, .9, 1.12][:len(rings)] if not p.far else [.7, 1.05], m + 1)[:, None]; p.grid(P, np.stack([(P[..., 0] - c[0]) * .5 + r.uniform(0, 2), np.clip((P[..., 2] - c[2]) / max(size) * .4 + .5, 0, 1)], -1), dict(look, c=look['c'] * shade), N, cover=.0)

def leaves(p, tri, N, colours):
    """Loose leaves of one or two faces, seen from both sides"""
    if not len(tri): return
    tri, N, colours = np.asarray(tri, float), np.asarray(N, float), np.asarray(colours, float); look = p.look('leaf', spread=0); uv = np.tile(np.array([[0, .3], [.15, .5], [.3, .7]]), (len(tri), 1, 1)) + p.r.uniform(0, .2, (len(tri), 1, 1)); n3, c3 = np.repeat(N[:, None], 3, 1), np.repeat(colours[:, None], 3, 1)
    p.soup(tri, n3, uv, look, 0, c3); p.soup(tri[:, ::-1], n3, uv[:, ::-1], look, 0, c3 * .85)

def fern(p, c, size, n=6, way=None):
    """Fronds that arch from one root. Each is a rib with leaves that get shorter towards its tip"""
    r = p.r; T, N, C = [], [], []; base = linear(('#7d9c38', '#8dab42', '#6d8d34')[r.integers(3)]) * 1.6; c = np.asarray(c, float); pairs = 2 if p.far else 5; n = max(3, n // 2) if p.far else n
    for i in range(n):
        a = i / n * 2 * np.pi + r.uniform(-.4, .4) if way is None else way + r.uniform(-1.25, 1.25); d = V(math.cos(a), 0, math.sin(a)); s = V(-d[2], 0, d[0]); long = size * r.uniform(.75, 1.2); up = r.uniform(.95, 1.5); at = lambda t: c + d * long * t * (.65 + .35 * t) + V(0, long * (up * t - .85 * t * t), 0); tone = base * r.uniform(.75, 1.3)
        for k in range(pairs):
            t = .16 + .74 * k / pairs; w = long * .3 * math.sin(math.pi * min(1, t * .8 + .18)) + .01; h = long * .8 / pairs; root, tip = at(t), at(t + .8 / pairs * 1.1)
            for e in (-1, 1): T.append([root, root + s * e * w + d * h * .55 - V(0, w * .18, 0), tip]); N.append(V(0, 1, 0) + d * .3 + s * e * .25); C.append(tone * (.7 + .6 * t))
    leaves(p, T, N, C)

def ivy(p, path, wide=.16, dense=9, size=.13, out=(0, 0, 1)):
    """A runner with leaves of three points on both sides of it"""
    r = p.r; q = np.asarray(path, float); o = np.asarray(out, float); step = np.linalg.norm(np.diff(q, axis=0), axis=1); long = np.concatenate([[0], np.cumsum(step)]); n = max(2, int(long[-1] * dense * (.3 if p.far else 1))); T, N, C = [], [], []; base = linear(('#5f8a2c', '#6f9a35', '#4d7428', '#86a83e')[r.integers(4)]) * 1.5; size = size * (1.9 if p.far else 1)
    for t in np.linspace(0, long[-1], n):
        c = np.array([np.interp(t, long, q[:, k]) for k in range(3)]) + V(r.uniform(-1, 1) * wide, r.uniform(-.05, .05), 0) + o * r.uniform(.02, .12); a = r.uniform(-.9, .9); d = V(math.sin(a), -math.cos(a), 0) + o * r.uniform(-.1, .45); s = unit(np.cross(d, o)); k = size * r.uniform(.6, 1.3); tone = base * r.uniform(.65, 1.4); n_ = unit(o + V(r.uniform(-.4, .4), r.uniform(.1, .8), 0))
        T += [[c - d * k * .35, c + s * k * .62 + d * k * .1, c + d * k], [c - d * k * .35, c + d * k, c - s * k * .62 + d * k * .1]]; N += [n_ + s * .25, n_ - s * .25]; C += [tone, tone * .86]
    leaves(p, T, N, C)

def roadwall(p, kind):
    """Four metres of a wall without mortar, 1.9 high, of boulders cut to fit. Those at both ends are the same in all kinds, so that any fits to any other"""
    H, L, lean = 1.9, 4., .15; r = np.random.default_rng(40 + kind); put = lambda u, v, o: V(u, v, -.16 - lean * v + o)
    seam = [(.1, -.08), (-.16, .4), (.2, .84), (-.14, 1.3), (.16, 1.74)]; seeds = []; 
    for _ in range(400):            # Not two of them too close
        s = (r.uniform(-1.62, 1.62), r.uniform(-.2, H - .1))
        if all(math.hypot((s[0] - a) / 1.15, s[1] - b) > .47 for a, b in seeds + [(u - 2 + 4 * k, v) for u, v in seam for k in (0, 1)]): seeds.append(s)
    own = list(range(len(seeds))); seeds += [(u + L / 2, v) for u, v in seam] + [(u - L / 2, v) for u, v in seam]; own += [i for i in range(len(own), len(seeds)) if -L / 2 <= seeds[i][0] < L / 2]
    a, b = r.uniform(0, 6, 2); wave = lambda u: .5 + .5 * math.sin(u * math.pi / 2 * (1 + kind % 2) + a) * math.cos(u * math.pi + b); green = lambda u, v: .62 * max(0, v / H) ** 3 + .42 * (wave(u) - .5) + .3 * max(0, .3 - v)
    zf = -.16 - lean * H; bump = lambda u: .05 * math.sin(u * math.pi * 1.5) + .03 * math.cos(u * math.pi * 3)
    if p.far:
        us, vs = np.linspace(-L / 2, L / 2, 13), np.array([H - .02, H - .3, 1.05, .5, -.3]); k = np.random.default_rng(3); q = np.array([[put(u, v, .0 + .12 * ((i + j) % 2)) for i, u in enumerate(us)] for j, v in enumerate(vs)]); look = p.look('stone', '#8b877a'); g = np.array([[min(.9, smooth(.3, .75, green(u, v) + .2 * ((i * 7 + j * 3) % 5) / 5)) for i, u in enumerate(us)] for j, v in enumerate(vs)])[..., None]; tone = np.array([[.75 + .4 * ((i * 5 + j * 3) % 4) / 4 for i in range(len(us))] for j in range(len(vs))])[..., None]
        p.grid(q, np.stack(np.broadcast_arrays(us[None], np.linspace(.02, .98, 5)[:, None]), -1), dict(look, c=(tone * (look['c'] * (1 - g) + linear('#66722a') * g)).reshape(-1, 3)), to=(0, 0, 1), cover=0)
    else:
        q = np.array([[put(u, v, -.06) for u in np.linspace(-L / 2, L / 2, 9)] for v in (H - .12, 1., -.3)]); p.grid(q, np.stack(np.broadcast_arrays(np.linspace(0, 4, 9)[None], np.array([0, .5, 1])[:, None]), -1), p.look('moss', '#34381d'), to=(0, 0, 1), cover=0); fitted(p, seeds, own, put, -.3, H, .95, green, top=.42)
    # Behind the highest stones: earth under moss, and ferns
    us = np.linspace(-L / 2, L / 2, 5 if p.far else 9); q = np.array([[(u, H + h + bump(u) * k, zf + z) for u in us] for z, h, k in ((-.95, .1, .3), (-.6, .1, 1), (-.28, .0, 1), (-.02 if p.far else -.16, -.1 if p.far else -.34, .6))]); look = p.look('moss', '#5b6626'); p.grid(q, np.stack([q[..., 0], np.repeat([[.05], [.4], [.7], [.95]], len(us), 1)], -1), dict(look, c=look['c'] * np.repeat([.8, 1.1, 1.05, .6], len(us))[:, None] * (1 + r.uniform(-.2, .2, (len(us) * 4, 1)))), to=(0, 1, .4), cover=0)
    for i in range(3 if p.far else 7): u = -L / 2 + L * (i + r.uniform(.2, .8)) / (3 if p.far else 7); s = r.uniform(.14, .26) * (1.6 if p.far else 1); cushion(p, (u, H + bump(u) + r.uniform(-.02, .05), zf - r.uniform(.12, .35)), (s, s * .4, s * .9), (0, 1, .3))
    if not p.far:
        for i in range(4): u = r.uniform(-1.8, 1.8); fern(p, (u, H + .02, zf - r.uniform(.15, .5)), r.uniform(.35, .55), 6)
        for i in range(3): u = r.uniform(-1.7, 1.7); fern(p, put(u, r.uniform(.35, 1.4), .0), r.uniform(.22, .34), 4, way=math.pi / 2)
        for i in range(2): u = r.uniform(-1.75, 1.75); fern(p, (u, -.02, .02), r.uniform(.26, .36), 4, way=math.pi / 2)
def japan_wall_a(p): roadwall(p, 0)
def japan_wall_b(p): roadwall(p, 1)
def japan_wall_c(p): roadwall(p, 2)

def roadrail(p, kind):
    """Four metres of a rail: a post of stone at the left end and one in the middle, old beams between them. The next piece brings the next post"""
    r = p.r; z = -.2; H = 1.02
    for i, x in enumerate((-2., 0.)):
        w = .33 + r.uniform(-.015, .015); h = H + r.uniform(-.05, .04); lean = r.uniform(-.018, .018)
        with p.at(x, 0, z, turn=r.uniform(-.05, .05), roll=lean):
            c = p.look('rock', '#7f7b70')
            for y0, y1, a, b in ((-.5, .42, w * 1.04, w), (.42, h, w, w * .97)): p.board((0, y0, 0), (0, y1, 0), a, a, (0, 0, 1), 'rock', look=c, taper=b / a, chamfer=.035, seg=2, skip='', ends=False)
            # A cap of moss, thicker on one side, and what runs down from it
            m = 3 if p.far else 5; e = np.linspace(-1, 1, m); k = w / 2 + .035; q = np.array([[(a * k, h + .1 - .075 * max(abs(a), abs(b)) ** 3 + r.uniform(-.012, .018), b * k) for a in e] for b in e]); look = p.look('moss', '#74842d'); p.grid(q, np.stack([q[..., 0] * 1.2, q[..., 2] * 1.5 + .5], -1), look, to=(0, 1, 0), cover=0)
            for t in range(4):
                with p.at(turn=t * math.pi / 2): d = [r.uniform(.05, .2) for _ in e]; d[-1] = d[0] = .09; q = np.array([[(a * k, h + .025, k) for a in e], [(a * (k + .012), h - .02 - f * .45, k + .015) for a, f in zip(e, d)], [(a * (k - .025), h - f, k - .03) for a, f in zip(e, d)]]); p.grid(q, np.stack([q[..., 0], np.repeat([[.1], [.5], [.9]], m, 1)], -1), dict(look, c=look['c'] * np.repeat([1., .85, .55], m)[:, None]), to=(0, .1, 1), cover=0)
            for j in range(0 if p.far else 4): a = r.integers(4) * math.pi / 2; s = r.uniform(.05, .1); cushion(p, V(math.cos(a), 0, math.sin(a)) * (w / 2) + V(0, r.uniform(-.0, .7), 0), (s, s * .4, s * 1.3), (math.cos(a), .1, math.sin(a)))
    tone = ('#81725f', '#776a59')[kind]; new = kind == 1
    for i, x in enumerate((-2., 0.)):
        for y, w, t in ((.76, .2, .17), (.34, .15, .12)):
            sag = r.uniform(.0, .03) + (.05 if new and i and y < .5 else 0); p.board((x + .1, y + r.uniform(-.015, .015), z), (x + 1.92, y + r.uniform(-.015, .015), z), t, w, (0, 1, 0), 'grey', colour=tone if y > .5 else '#6d604f', seg=4, chamfer=.022, rough=.006, bend=sag, ends=False)
        # A short post of timber halfway, let into the beams
        p.board((x + 1., -.3, z), (x + 1., .7, z), .13, .13, (0, 0, 1), 'grey', colour='#5f5243', chamfer=.015, seg=1, ends=False)
        if p.far: cushion(p, (x + r.uniform(.4, 1.5), .85, z), (.35, .035, .09)); continue
        for j in range(5): s = r.uniform(.07, .2); cushion(p, (x + r.uniform(.25, 1.75), .853 - .01, z + r.uniform(-.03, .03)), (.075, r.uniform(.025, .05), s), (0, 1, 0))
        [p.pole([(x + s * .1 + 1., .76 + k, z + .08), (x + s * .1 + 1., .76 + k, z + .1)], .016, 'rusty', 5) for s in (-.35, .35) for k in (-.04,)]
    for i in range(0 if p.far else 6): fern(p, (r.uniform(-1.8, 1.8), -.02, z + r.uniform(-.12, .16)), r.uniform(.22, .42), 5)
def japan_rail_a(p): roadrail(p, 0)
def japan_rail_b(p): roadrail(p, 1)

def lampbox(p, y0, y1, w, bars=(2, 3), frame=.045, stuff='rock', colour='#8f8871'):
    """The box for the fire: four posts of stone with a sill and a head, paper behind a cross of wood, light"""
    h = y1 - y0; k = w - frame * .55
    for t in range(4):
        with p.at(turn=t * math.pi / 2):
            p.quad((-w + .02, y1, w - .035), (w - .02, y1, w - .035), (w - .02, y0, w - .035), (-w + .02, y0, w - .035), 'paper', light=1., colour='#ffb75e'); p.board((k, y0, k), (k, y1, k), frame, frame, (0, 0, 1), stuff, colour=colour, seg=1, ends=False)
            if p.far: continue
            for y in (y0 + frame * .35, y1 - frame * .35): p.board((-k, y, k), (k, y, k), frame * .7, frame * .9, (0, 0, 1), stuff, colour=colour, seg=1, ends=False)
            [p.board((-w + 2 * w * i / (bars[0] + 1), y0, w - .03), (-w + 2 * w * i / (bars[0] + 1), y1, w - .03), .017, .018, (0, 0, 1), 'dark', seg=1, skip='b', ends=False) for i in range(1, bars[0] + 1)]; [p.board((-k, y0 + h * i / bars[1], w - .03), (k, y0 + h * i / bars[1], w - .03), .015, .016, (0, 0, 1), 'dark', seg=1, skip='b', ends=False) for i in range(1, bars[1])]

def lampcap(p, y, w, high, up=.045, s='#8f8871'):
    """The stone roof: broad slopes, corners that rise, a rim as thick as a hand, moss on it. A collar and a ball on top"""
    r = p.r; m = 2 if p.far else 8; e = np.linspace(-1, 1, m + 1); prof = [(0., 1.), (.16, .86), (.52, .52), (1., .2)] if not p.far else [(0., 1.), (1., .2)]; rock = p.look('rock', s); green, old = linear('#7b872a'), linear('#48522a')
    for t in range(4):
        with p.at(turn=t * math.pi / 2):
            lift = lambda q, f: up * abs(q) ** 3 * f ** 2; g = np.clip(np.array([[(.3, .75, 1., .7)[i if not p.far else 2 * i] + .42 * math.sin(q * 5 + i * 2 + t) + .3 * math.sin(q * 13 + t * 2 + i) for q in e] for i in range(len(prof))]), 0, .95)[..., None]; g[:, 0] = g[:, -1] = .5; thick = np.repeat([0., .012, .02, .0][:len(prof)] if not p.far else [0, 0], m + 1).reshape(len(prof), -1) * g[..., 0]
            top = np.array([[(q * w * f, y + high * a + lift(q, f) + thick[i, j], w * f) for j, q in enumerate(e)] for i, (a, f) in enumerate(prof)]); tone = r.uniform(.75, 1.2, (len(prof), m + 1, 1)); tone[:, 0] = tone[:, -1] = 1
            p.grid(top, np.stack([top[..., 0], np.repeat(np.linspace(.95, .05, len(prof))[:, None], m + 1, 1)], -1), dict(rock, row='mud', c=(rock['c'] * (1 - g) + (green * .7 + old * .3) * tone * g).reshape(-1, 3)), to=(0, 1, 1), cover=0)
            d = V(0, w * .17, 0); q = np.array([top[0], (top[0] - d * .55) * (1.012, 1, 1.012), (top[0] - d) * (.95, 1, .95)]); q = q if not p.far else q[[0, 2]]; p.grid(q, np.stack([q[..., 0], np.repeat(np.linspace(.2, .6, len(q))[:, None], m + 1, 1)], -1), dict(rock, c=rock['c'] * np.repeat(np.linspace(1.05, .75, len(q)), m + 1)[:, None]), to=(0, 0, 1)); q = np.array([q[-1], np.stack([e * w * .45, np.full(m + 1, y - w * .1), np.full(m + 1, w * .45)], 1)]); p.grid(q, np.stack([q[..., 0], np.repeat([[.2], [.8]], m + 1, 1)], -1), dict(rock, c=rock['c'] * .6), to=(0, -1, 0))
    h = y + high; a = w * .19; ball_ = [(w * .16 + a * (1 - math.cos(k)), max(.02 * w, a * math.sin(k) * (1 if k < 2.2 else .92))) for k in np.linspace(.5, 2.8, 3 if p.far else 6)]; p.lathe((0, h - .03 * w, 0), [(0, w * .27), (w * .1, w * .28), (w * .16, w * .16)] + ball_ + [(ball_[-1][0] + w * .05, 0)], 'rock', 12, colour=s); p.far or [cushion(p, (math.cos(k) * w * .22, h + w * .06, math.sin(k) * w * .22), (w * .1, w * .05, w * .12)) for k in r.uniform(0, 6, 2)]

def japan_toro(p):
    """The large lamp of stone: a foot of two steps, a shaft that gets thinner, a table, the box for the fire and the cap"""
    r = p.r; s = '#958d75'; bd = lambda y0, y1, a, b, ch=.03, seg=1, ends=True: p.board((0, y0, 0), (0, y1, 0), a * 2, a * 2, (0, 0, 1), 'rock', colour=s, taper=b / a, chamfer=ch, seg=seg, skip='', ends=ends)
    bd(-.45, .2, .39, .375, .05, 2); bd(.2, .33, .29, .27, .03); bd(.33, .88, .2, .15, .03, 3, False); bd(.88, .97, .16, .27, .02); bd(.97, 1.08, .29, .285, .03); lampbox(p, 1.08, 1.4, .2, (1, 2), .06, colour=s); lampcap(p, 1.465, .44, .2, s=s)
    for i in range(0 if p.far else 9): a = r.integers(4) * math.pi / 2; d, e = V(math.cos(a), 0, math.sin(a)), V(-math.sin(a), 0, math.cos(a)); k = r.uniform(.07, .13); cushion(p, d * .335 + e * r.uniform(-.28, .28) + V(0, .2, 0), (k * .7, k * .32, k * 1.3), d * .3 + V(0, 1, 0))
    p.far or (fern(p, (.36, .0, .3), .3, 5), fern(p, (-.4, .0, .28), .26, 5)); p.block((.37, .95, .37), (0, .95, 0))

def japan_toro_small(p):
    """The low one for the edge of the road, on a short leg"""
    s = '#8f8871'; bd = lambda y0, y1, a, b, ch=.015: p.board((0, y0, 0), (0, y1, 0), a * 2, a * 2, (0, 0, 1), 'rock', colour=s, taper=b / a, chamfer=ch, seg=1, skip='')
    bd(-.35, .1, .2, .19, .03); bd(.1, .33, .12, .09); bd(.33, .38, .095, .165); bd(.38, .43, .172, .17, .012); lampbox(p, .43, .62, .122, (1, 2), .038, colour=s); lampcap(p, .66, .27, .11, .03, s)
    for i in range(0 if p.far else 4): a = p.r.integers(4) * math.pi / 2; d, e = V(math.cos(a), 0, math.sin(a)), V(-math.sin(a), 0, math.cos(a)); k = p.r.uniform(.04, .07); cushion(p, d * .15 + e * p.r.uniform(-.15, .15) + V(0, .1, 0), (k * .7, k * .35, k * 1.3), d * .3 + V(0, 1, 0))
    p.far or fern(p, (.2, 0, .14), .2, 5); p.block((.2, .45, .2), (0, .45, 0))

def japan_shrine(p):
    """A small wooden shrine beside the way: on a base of stone, two steps, a rail, a rope of straw with strips of paper, a roof that sweeps down in front"""
    B, F, E = .42, .62, 1.62; w, d = .5, .42; tone = '#8a5c38'; pale = '#a06f45'; r = p.r
    # Fitted stones below, a slab on them
    for t, long, deep in ((0, .92, .78), (math.pi / 2, .78, .92), (-math.pi / 2, .78, .92), (math.pi, .92, .78)):
        with p.at(turn=t):
            if p.far or t == math.pi: p.quad((-long, B, deep), (long, B, deep), (long, -.6, deep), (-long, -.6, deep), 'stone')
            else: s = rows_of(r, -long + .2, long - .1, -.35, B, .5, .4, 0); fitted(p, s, range(len(s)), lambda u, v, o: V(np.clip(u, -long, long), v, deep - .05 + o * .5), -.35, B - .01, .6, lambda u, v: .25 * v, round_=False)
    p.board((-.98, B + .03, 0), (.98, B + .03, 0), 1.68, .1, (0, 1, 0), 'rock', colour='#8f8b7c', seg=3, chamfer=.02, rough=.008)
    for i in range(3): y = B - .02 - i * .17; p.board((-.42 - .05 * i, y - .06, .98 + i * .3), (.42 + .05 * i, y - .06, .98 + i * .3), .36, .2, (0, 1, 0), 'rock', colour='#8c8778', chamfer=.03, seg=2, rough=.012); p.far or cushion(p, ((-1) ** i * (.3 + .05 * i), y + .035, 1.05 + i * .3), (.12, .03, .1))
    # The floor on short legs, posts, walls of boards, two doors of laths
    for x in (-w, w):
        for z in (-d, d): p.board((x, B + .06, z), (x, E, z), .085, .085, (0, 0, 1), 'board', colour=tone, chamfer=.012, seg=1, ends=False)
        p.board((x * 1.25, E - .02, -d - .15), (x * 1.25, E - .02, d + .42), .08, .07, (0, 1, 0), 'board', colour=tone, seg=1); p.board((x, B + .06, d + .34), (x, E - .04, d + .34), .075, .075, (0, 0, 1), 'board', colour=pale, chamfer=.01, seg=1, ends=False); p.quad((x, E, np.sign(x) * d), (x, E, -np.sign(x) * d), (x, F, -np.sign(x) * d), (x, F, np.sign(x) * d), 'board', colour=tone, seg=(2, 1))
    p.board((-w - .2, F - .03, .16), (w + .2, F - .03, .16), 1.25, .06, (0, 1, 0), 'board', colour=pale, seg=2); p.quad((w, E, -d), (-w, E, -d), (-w, F, -d), (w, F, -d), 'board', colour=tone); p.quad((-w, E, d - .06), (w, E, d - .06), (w, F, d - .06), (-w, F, d - .06), 'dark')
    for z, y, t in ((d, E - .06, .11), (d, F + .04, .07), (d + .34, E - .08, .1)): p.board((-w - .13, y, z), (w + .13, y, z), t, .07, (0, 0, 1), 'board', colour=pale, seg=1)
    if not p.far:
        for s in (-1, 1): [p.board((s * (.03 + .4 * k), F + .07, d - .03), (s * (.03 + .4 * k), E - .12, d - .03), .04, .035, (0, 0, 1), 'board', colour=pale, seg=1, ends=False) for k in (0, 1)]; [p.board((s * (.03 + .08 * k), F + .35, d - .035), (s * (.03 + .08 * k), E - .12, d - .035), .014, .02, (0, 0, 1), 'board', colour=pale, seg=1, skip='b', ends=False) for k in (1, 2, 3, 4)]; p.board((s * .02, F + .33, d - .028), (s * .44, F + .33, d - .028), .035, .03, (0, 0, 1), 'board', colour=pale, seg=1, ends=False); p.quad((min(s * .05, s * .42), F + .3, d - .04), (max(s * .05, s * .42), F + .3, d - .04), (max(s * .05, s * .42), F + .08, d - .04), (min(s * .05, s * .42), F + .08, d - .04), 'board', colour=tone)
        p.lathe((0, F + .62, d - .01), [(0, .03), (.012, .028), (.014, 0)], 'brass', 8, axis=(0, 0, 1))
    # The rail around the floor, open in the middle
    for s in (-1, 1):
        for a, b, at in (((s * .3, .76), (s * .68, .76), (0, .5, 1)), ((s * .68, .76), (s * .68, -.3), (.5, 1))):
            [p.board((a[0], F + y, a[1]), (b[0], F + y, b[1]), .035, .035, (0, 1, 0), 'board', colour=pale, seg=1) for y in ((.12, .24) if not p.far else (.2,))]
            if not p.far: [p.board((a[0] + (b[0] - a[0]) * k, F, a[1] + (b[1] - a[1]) * k), (a[0] + (b[0] - a[0]) * k, F + .3, a[1] + (b[1] - a[1]) * k), .04, .04, (0, 0, 1), 'board', colour=pale, seg=1) for k in at]
    # The rope and its strips
    n = 4 if p.far else 12; x = np.linspace(-w, w, n + 1); at = np.stack([x, E - .16 - .13 * (1 - (x / w) ** 2), np.full(n + 1, d + .4)], 1); p.pole(at, .018 + .03 * (1 - np.abs(x / w)) ** .7, 'rope', 7, colour='#c9ac6c')
    for i in range(0 if p.far else 4):
        x0 = (-.33, -.12, .12, .33)[i]; y0 = E - .18 - .13 * (1 - (x0 / w) ** 2)
        for k in range(3): e = .028 * (-1) ** k; q = [(x0 + e - .03, y0 - .07 * k, d + .43 + .01 * k), (x0 + e + .03, y0 - .07 * k, d + .43 + .01 * k), (x0 + e + .03, y0 - .07 * k - .085, d + .435 + .01 * k), (x0 + e - .03, y0 - .07 * k - .085, d + .435 + .01 * k)]; p.quad(*q, 'white', colour='#eee9da'); p.quad(q[1], q[0], q[3], q[2], 'white', colour='#cfcabb')
    p.far or [p.pole([(q, E - .3, d + .4), (q, E - .5, d + .41)], [.012, .025], 'thatch', 5) for q in (-.23, 0., .23)]
    # The roof: rows of shingles over a curve, thick at the edges
    X = .98; curve = lambda t: (V(0, E + .64 - .56 * t ** .72 - .06 * t + .08 * t ** 3, -.02 + 1.22 * t)); back = lambda t: V(0, E + .64 - .56 * t ** .85, -.02 - .82 * t); wide = lambda t: X + .06 * t
    for f, rows in ((curve, 7), (back, 5)):
        rows = 2 if p.far else rows; s = np.linspace(0, 1, rows + 1); side = 1 if f is curve else -1; m = 2 if p.far else 6
        for a, b in zip(s[:-1], s[1:]):
            u = np.linspace(-1, 1, m + 1); sweep = lambda t: .07 * np.abs(u) ** 3 * (.4 + .6 * t); A, C = f(a), f(b); n_ = unit(V(0, abs(C[2] - A[2]), side * (A[1] - C[1]))); q = np.array([np.stack([u * wide(a), A[1] + sweep(a) + n_[1] * .012, np.full(m + 1, A[2]) + n_[2] * .012], 1), np.stack([u * wide(b), C[1] + sweep(b) + n_[1] * .042, np.full(m + 1, C[2]) + n_[2] * .042], 1), np.stack([u * wide(b), C[1] + sweep(b), np.full(m + 1, C[2])], 1)]); look = p.look('shake', '#55504a', spread=.12); g = np.clip(r.uniform(-.5, .6, (3, m + 1)), 0, 1)[..., None]; g[2] = 0
            p.grid(q[:2], np.stack([q[:2, :, 0] + a * 3, np.repeat([[.05], [.95]], m + 1, 1)], -1), dict(look, c=(look['c'] * (1 - g[:2]) + linear('#66742e') * g[:2]).reshape(-1, 3)), to=n_); p.grid(q[1:], np.stack([q[1:, :, 0], np.repeat([[.4], [.6]], m + 1, 1)], -1), dict(look, c=look['c'] * .55), to=(0, -.2, side))
        e = np.linspace(0, 1, 3 if p.far else 6); pts = [f(k) for k in e]
        for x in (-1, 1): [p.board(a + V(x * wide(k) * .97, -.045 + .07, 0), b + V(x * wide(k) * .97, -.045 + .07, 0), .11, .05, (x, 0, 0), 'board', colour=pale, seg=1) for a, b, k in zip(pts[:-1], pts[1:], e)]
        under = np.array([np.stack([np.linspace(-X, X, 2), np.full(2, f(k)[1] - .03), np.full(2, f(k)[2])], 1) for k in e]); p.grid(under, np.stack([under[..., 0], np.repeat(e[:, None], 2, 1)], -1), p.look('board', tone), to=(0, -1, 0))
        if not p.far: [p.board(V(x, -.055, 0) + f(.45), V(x, -.055, 0) + f(.98), .035, .04, (0, 1, 0), 'board', colour=pale, seg=1) for x in np.linspace(-.8, .8, 7)]
    for x in (-1, 1): p.soup(np.array([[(x * w, E + .56, 0), (x * w, E, d), (x * w, E, -d)]])[:, ::x], np.tile(V(x, 0, 0), (1, 3, 1)), np.array([[[.5, 0], [0, 1], [1, 1]]]), p.look('board', tone))
    p.board((-X - .05, E + .7, -.02), (X + .05, E + .7, -.02), .2, .09, (0, 1, 0), 'dark', colour='#4a443e', seg=1 if p.far else 4, chamfer=.02); p.board((-X - .1, E + .77, -.02), (X + .1, E + .77, -.02), .11, .07, (0, 1, 0), 'dark', colour='#3f3a35', seg=1 if p.far else 4, chamfer=.015)
    p.block((.9, .5, .78), (0, 0, 0)); p.block((.6, .95, .5), (0, 1.4, .05))

def japan_torii(p):
    """A small gate of timber on feet of stone: two posts that lean to each other, a beam through them, two on top whose ends rise, a rope of straw"""
    r = p.r; red = '#9c4028'; H = 2.9
    for s in (-1, 1):
        p.board((s * 1.42, -.45, 0), (s * 1.42, .16, 0), .46, .46, (0, 0, 1), 'rock', colour='#8f8b7c', chamfer=.05, taper=.86, seg=1, skip=''); p.pole([(s * 1.42, .12, 0), (s * 1.36, 1.5, 0), (s * 1.3, H, 0)], [.135, .125, .115], 'cinnabar', 10, caps=False, colour=red); p.lathe((s * 1.42, .15, 0), [(0, .155), (.3, .148), (.31, .135)], 'black', 10); p.lathe((s * 1.3, H - .06, 0), [(0, .15), (.09, .17), (.1, .1)], 'black', 10)
        p.far or [cushion(p, (s * 1.42 + r.uniform(-.17, .17), .15, r.choice((-1, 1)) * r.uniform(.14, .2)), (.1, .04, .07)) for _ in range(3)]
        p.far or fern(p, (s * 1.75, 0, r.uniform(-.1, .25)), .26, 5)
    p.board((-1.78, 2.28, 0), (1.78, 2.28, 0), .24, .13, (0, 0, 1), 'cinnabar', colour=red, seg=3, chamfer=.015); p.board((0, 2.38, 0), (0, H + .02, 0), .2, .1, (0, 0, 1), 'cinnabar', colour=red, seg=1); [p.board((s * 1.34 + k * .19 - .03, 2.44, 0), (s * 1.34 + k * .19 + .03, 2.44, 0), .1, .18, (0, 1, 0), 'cinnabar', colour=red, seg=1) for s in (-1, 1) for k in (-1, 1)] if not p.far else None
    # The two beams on top follow one curve
    x = np.linspace(-1, 1, 5 if p.far else 11); rise = lambda q: .2 * abs(q) ** 2.4
    for y, long, h, w, stuff, c in ((H + .04, 1.95, .2, .2, 'cinnabar', red), (H + .24, 2.12, .13, .26, 'dark', '#3d3833'), (H + .37, 2.16, .05, .36, 'dark', '#35312d')):
        for a, b in zip(x[:-1], x[1:]): p.board((a * long, y + rise(a) + h / 2 - .1, 0), (b * long, y + rise(b) + h / 2 - .1, 0), w, h, (0, 1, 0), stuff, colour=c, seg=1, ends=abs(a) == 1 or abs(b) == 1)
    n = 5 if p.far else 14; q = np.linspace(-1.28, 1.28, n + 1); drop = lambda k: 2.12 - .2 * (1 - (k / 1.28) ** 2); p.pole([(k, drop(k), .13) for k in q], .022 + .035 * (1 - np.abs(q / 1.28)) ** .7, 'rope', 8, colour='#c9ac6c')
    for x0 in () if p.far else (-.78, -.26, .26, .78):
        for k in range(3): e = .035 * (-1) ** k; y0 = drop(x0) - .03 - .1 * k; z = .16 + .01 * k; c = [(x0 + e - .045, y0, z), (x0 + e + .045, y0, z), (x0 + e + .045, y0 - .115, z + .005), (x0 + e - .045, y0 - .115, z + .005)]; p.quad(*c, 'white', colour='#eee9da'); p.quad(c[1], c[0], c[3], c[2], 'white', colour='#cfcabb')
    [p.block((.16, 1.5, .16), (s * 1.37, 1.4, 0)) for s in (-1, 1)]

def stonelamp(p, k=1., deep=.5):
    """Cut from granite, moss on its cap. A light behind bars of wood"""
    b = lambda y0, y1, w0, w1, stuff='rock', ch=.03: p.board((0, y0 * k, 0), (0, y1 * k, 0), w0 * k, w0 * k, (0, 0, 1), stuff, taper=w1 / w0, chamfer=0 if p.far else ch * k, seg=1, skip='')
    b(-deep / k, .12, .72, .68); b(.12, .26, .54, .44); b(.26, .86, .27, .22); b(.86, .95, .3, .52); b(.95, 1.02, .56, .56)
    p.box((0, 1.17 * k, 0), (.31 * k, .29 * k, .31 * k), 'glow', light=1., colour='#ffbb66')
    for t in range(4):
        with p.at(turn=t * math.pi / 2):
            p.board((.17 * k, 1.02 * k, .17 * k), (.17 * k, 1.33 * k, .17 * k), .075 * k, .075 * k, (0, 0, 1), 'rock', seg=1, ends=False)
            if not p.far: [p.board((x * k, 1.02 * k, .165 * k), (x * k, 1.33 * k, .165 * k), .016 * k, .02 * k, (0, 0, 1), 'dark', seg=1, skip='b', ends=False) for x in (-.05, .05)]; p.board((-.15 * k, 1.17 * k, .165 * k), (.15 * k, 1.17 * k, .165 * k), .016 * k, .02 * k, (0, 0, 1), 'dark', seg=1, skip='b', ends=False)
            # The cap: hollow slopes, corners that rise
            m = 2 if p.far else 4; rows = [(1.56, .07, 0), (1.45, .18, 0), (1.37, .4, .05)] if not p.far else [(1.56, .07, 0), (1.37, .4, .05)]; q = np.array([[(s * r * k, (y + up * abs(s) ** 2) * k, r * k) for s in np.linspace(-1, 1, m + 1)] for y, r, up in rows]); p.grid(q, np.stack([q[..., 0], np.repeat(np.linspace(.1, .9, len(rows))[:, None], m + 1, 1)], -1), p.look('rock'), to=(0, 1, 1)); e = q[-1]; p.grid([e, e * (1, 1, 1) - V(0, .07 * k, 0)], np.stack([np.repeat(e[None, :, 0], 2, 0), np.repeat([[.3], [.5]], m + 1, 1)], -1), p.look('rock'), to=(0, 0, 1)); p.quad((-.4 * k, 1.31 * k, .4 * k), (.4 * k, 1.31 * k, .4 * k), (.12 * k, 1.32 * k, .12 * k), (-.12 * k, 1.32 * k, .12 * k), 'rock')
    p.lathe((0, 1.55 * k, 0), [(0, .09 * k), (.04 * k, .1 * k), (.07 * k, .06 * k), (.12 * k, .085 * k), (.19 * k, .05 * k), (.23 * k, 0)], 'rock', 8)

def japan_lantern(p):
    stonelamp(p)
    if not p.far: [p.stone((x, .02, z), (s, s * .5, s), 'mossy', detail=1, cut=2) for x, z, s in ((.42, .3, .16), (-.4, .34, .13), (-.38, -.36, .18))]
    p.block((.34, .9, .34), (0, .6, 0))

def japan_lanternpost(p):
    p.board((0, -.7, 0), (.02, 2.55, 0), .13, .13, (0, 0, 1), 'dark', chamfer=.015, seg=3); p.board((-.2, 2.32, 0), (.62, 2.32, 0), .08, .08, (0, 1, 0), 'dark', seg=1); p.board((.03, 1.95, 0), (.36, 2.28, 0), .06, .05, (0, 0, 1), 'dark', seg=1); p.stone((0, .02, 0), (.2, .14, .19), 'rock', detail=1 if not p.far else 0, cut=4)
    for s in (-1, 1): p.board((-.32, 2.64, s * .13), (.8, 2.64, s * .13), .3, .03, (0, 1, s * .45), 'shake', seg=1)
    p.pole([(-.34, 2.72, 0), (.82, 2.72, 0)], .03, 'dark', 5); paper(p, (.45, 1.98, 0), .16, .44); p.block((.1, 1.4, .1), (0, 1.2, 0))

MOUTH = (4.4, 2.5, 3.2)                         # Half of the way through, the straight wall, the vault on it: as in Worlds/Bores.js
def bore(p, brick=False):
    """The end of a tunnel. Nothing stands in its opening"""
    w, foot, up = MOUTH; n = 12 if p.far else 24; X, top, wide = 9.5, 9.5, .62 if not brick else .5; stuff = 'mason' if not brick else 'concrete'; ang = np.linspace(0, np.pi, n + 1); arc = lambda a, k=0.: V(math.cos(a) * (w + k), foot + math.sin(a) * (up + k), 0); r = p.r
    # Inside, as far as the vault of the tunnel
    q = np.array([[(w, -1., z), (w, foot * .5, z), *[tuple(arc(a) + V(0, 0, z)) for a in ang], (-w, foot * .5, z), (-w, -1., z)] for z in (0, -1.6)]); long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[0], axis=0), axis=1))]); p.grid(q, np.stack([np.repeat(long[None], 2, 0), np.repeat([[.05], [.95]], len(long), 1)], -1), p.look(stuff), to=None, normals=np.array([[(-1, 0, 0)] * 2 + [(-math.cos(a), -math.sin(a), 0) for a in ang] + [(1, 0, 0)] * 2] * 2))
    # The wall: courses from the edge of the arch to the outer end. Wet below the gutter, green below the cap, brown below iron
    inner = lambda y: w + wide * .9 if y < foot else ((w + wide * .9) * math.sqrt(max(0, 1 - ((y - foot) / (up + wide * .9)) ** 2))); crown = foot + up + wide * .9; end = lambda x: top - .35 - max(0, abs(x) - 6.9) * .42
    holes = [(s * x, y) for s in (-1, 1) for x, y in ((6., 3.1), (8.1, 2.6), (7.1, 5.9))]
    def tint(P, look):
        c = np.tile(look['c'], (len(P), 1)); x, y = P[:, 0], P[:, 1]; wet = .5 + .5 * np.sin(x * 2.3 + np.sin(x * 5.1) * 1.2); green = smooth(1.6, .1, y + .5 * np.sin(x * 3)) * .55 + smooth(top - 3.2 + wet * 1.6, top - .4, y) * .6; c = c * (1 - green[:, None]) + linear('#4d5c30') * green[:, None]; soot = smooth(1.1, .1, np.abs(np.hypot(x / w, np.maximum(0, y - foot) / up) - 1) * 3) * smooth(3.6, 5.4, y) * .45; c *= 1 - soot[:, None]
        for hx, hy in holes: k = np.exp(-((x - hx) / .22) ** 2) * smooth(hy + .05, hy - .1, y) * smooth(hy - 2.6, hy, y) * .75; c = c * (1 - k[:, None]) + linear('#7a4326') * k[:, None]
        return dict(look, c=c)
    high = 1.05 if not brick else 1.55; courses = max(1, round((top + 1.6) / high)); ys = np.linspace(-1.6, top - .35, courses + 1); ys[np.abs(ys - crown).argmin()] = crown
    if p.far: ys = np.array([-1.6, foot, crown, top - .35])
    for y0, y1 in zip(ys[:-1], ys[1:]):
        look = p.look(stuff, spread=.09) if brick or p.far else p.look('stone', '#4a4838'); m = 1 if p.far or not brick else 3; yy = np.linspace(y1, y0, m + 1)
        for s in (-1, 1):
            cs = np.linspace(0, 1, 3 if p.far else 9 if not brick else 7); q = np.array([[(s * (inner(y) + (X - inner(y)) * k), min(y, end(inner(y) + (X - inner(y)) * k)), .02 * (k > 0) * (k < 1) * math.sin(k * 40 + y0 * 7) - (.1 if not brick and not p.far else 0)) for k in cs] for y in yy]); p.grid(q, np.stack([q[..., 0] * (.45 if p.far or brick else 1.) + y0 * 3.1, np.repeat(np.linspace(.02, .98, m + 1)[:, None], len(cs), 1)], -1), tint(q.reshape(-1, 3), look), to=(0, 0, 1))
    if not brick and not p.far:
        def out(q):
            # No stone reaches into the opening, nor over the cap
            q = np.array(q); k = wide * .55; hit = np.hypot(q[:, 0] / (w + k), np.maximum(0, q[:, 1] - foot) / (up + k))
            for i in np.flatnonzero(hit < 1): x, y = q[i]; q[i] = (math.copysign(w + k, x), y) if y < foot else (x / max(.05, hit[i]), foot + (y - foot) / max(.05, hit[i]))
            q[:, 1] = np.minimum(q[:, 1], [end(x) - .05 for x in q[:, 0]]); return q
        s = [q for q in rows_of(r, -7.3, 7.3, -.5, top - .3, 1.12, .76, 0) if math.hypot(q[0] / (w + wide), max(0, q[1] - foot) / (up + wide)) > 1.02]
        fitted(p, s, range(len(s)), lambda u, v, o: V(u, v, -.03 + o), -.7, top - .32, 1.3, lambda u, v: .55 * smooth(5.6, 9., v) + .5 * smooth(1.5, .2, v) + .28 * math.sin(u * 1.7) * math.sin(v * 1.1 + 1) - .1, joint=.015, bulge=.085, round_=False, move=out)
    q = np.array([[arc(a, k) + V(0, 0, .03) for a in ang] for k in (wide * 1.05, 0)]); p.grid(q, np.stack([np.repeat((ang * w)[None], 2, 0), np.repeat([[.1], [.9]], n + 1, 1)], -1), p.look(stuff, '#4c4a43'), to=(0, 0, 1))
    # The ring: wedges and a key, below them dressed stones at the corner
    stones = (7 if p.far else 19) if not brick else (9 if p.far else 1)
    if not brick:
        for i in range(stones):
            a, b = i / stones * np.pi, (i + 1) / stones * np.pi; key = i == stones // 2; k = wide * (1.45 if key else 1 + .12 * (i % 2)); z = .3 if key else .14 + .05 * r.random(); g = .012; look = p.look('mason', spread=.13); face = [arc(a + g, .0), arc(b - g, .0), arc(b - g, k), arc(a + g, k)]; m_ = np.array([face[0], arc((a + b) / 2, 0), face[1]]); o_ = np.array([face[3], arc((a + b) / 2, k), face[2]]); c = (face[0] + face[2]) / 2
            f = np.array([m_ + V(0, 0, z), o_ + V(0, 0, z)]); uv = np.stack([np.repeat(np.linspace(0, 1, 3)[None], 2, 0) + r.uniform(0, 3), np.repeat([[.1], [.55]], 3, 1)], -1); P_ = f.reshape(-1, 3); p.grid(f, uv, tint(P_, look), to=(0, 0, 1)); p.grid(np.array([o_ + V(0, 0, z), o_ - V(0, 0, .05)]), uv, look, to=c - V(0, foot, 0)); p.grid(np.array([m_ + V(0, 0, z), m_ - V(0, 0, .02)]), uv, look, to=V(0, foot, 0) - c); [p.grid(np.array([[u + V(0, 0, z), v + V(0, 0, z)], [u - V(0, 0, .05), v - V(0, 0, .05)]]), uv[:, :2], look, to=(u + v) / 2 - c) for u, v in ((face[0], face[3]), (face[1], face[2]))] if not p.far else None
        for s in (-1, 1):
            for i in range(1 if p.far else 5): h = (foot + .5) / (1 if p.far else 5); y = -.5 + h * (i + .5); k = wide * (1.25 if i % 2 else .95); p.board((s * (w + k / 2), y - h / 2 + .012, .02), (s * (w + k / 2), y + h / 2 - .012, .02), k, .3 + .05 * (i % 2), (0, 0, 1), 'mason', seg=1, skip='b', chamfer=.02 if not p.far else 0)
    else:
        # Three rings of brick on edge
        for j in range(1 if p.far else 3):
            m = 12 if p.far else 34; r0, r1 = (0, .5) if p.far else (j * .17, (j + 1) * .17)
            for i in range(m): a, b = (i + .5 * (j % 2)) / m * np.pi, (i + .5 * (j % 2) + .9) / m * np.pi; b = min(b, np.pi); z = .1; p.quad(arc(b, r1) + V(0, 0, z), arc(a, r1) + V(0, 0, z), arc(a, r0) + V(0, 0, z), arc(b, r0) + V(0, 0, z), 'brick', v=(.2, .8), look=dict(p.look('brick', spread=.2)))
        q = np.array([[arc(a, 0) + V(0, 0, z) for a in ang] for z in (.1, 0)]); p.grid(q, np.zeros((2, n + 1, 2)) + .3, p.look('brick'), normals=np.array([[(-math.cos(a), -math.sin(a), 0) for a in ang]] * 2)); q = np.array([[arc(a, .51) + V(0, 0, z) for a in ang] for z in (.1, 0)]); p.grid(q, np.zeros((2, n + 1, 2)) + .3, p.look('brick'), normals=np.array([[(math.cos(a), math.sin(a), 0) for a in ang]] * 2)); q = np.array([[arc(a, k) + V(0, 0, .09) for a in ang] for k in (.51, 0)]); p.grid(q, np.zeros((2, n + 1, 2)) + .3, p.look('concrete', '#6d6a64'), to=(0, 0, 1))
        for s in (-1, 1): p.board((s * (w + .27), -.6, .03), (s * (w + .27), foot + .02, .03), .52, .16, (0, 0, 1), 'concrete', seg=2, skip='b'); p.board((s * (w + .27), foot - .1, .04), (s * (w + .27), foot + .08, .04), .7, .24, (0, 0, 1), 'concrete', seg=1)
    # Pillars, a course that stands out, and the cap with its moss
    for s in (-1, 1): x = s * 6.75; [p.board((x, y, .1), (x + r.uniform(-.015, .015), y + h - .015, .1 + r.uniform(-.02, .02)), .95 - .006 * y + r.uniform(-.03, .03) * (not brick), .5, (0, 0, 1), stuff if brick else 'rock', colour=None if brick else ('#8a8676', '#7d7a6e', '#948f7c')[r.integers(3)], seg=1, skip='b' if brick else '', chamfer=.05, ends=False, rough=.01) for y, h in ([(-1.4, top + .9)] if p.far else [(-1.4 + k * (top + .9) / 13, (top + .9) / 13) for k in range(13)])]; p.box((x, top - .3, .1), (1.2, .35, .85), 'rock' if not brick else 'concrete', chamfer=.04); p.board((s * 7.2, top - .32, .02), (s * (X + .05), end(X) + .06, .02), .62, .32, (0, 1, 0), 'rock' if not brick else 'concrete', seg=3)
    p.board((-6.3, crown + 1.05, .1), (6.3, crown + 1.05, .1), .26, .34, (0, 0, 1), 'rock' if not brick else 'concrete', seg=8, skip='b'); caps_ = 3 if p.far else 9
    for i in range(caps_): a = -6.2 + 12.4 * i / caps_; p.board((a + .02, top - .17, -.18), (a + 12.4 / caps_ - .02, top - .17, -.18), 1.0, .34, (0, 1, 0), 'rock' if not brick else 'concrete', seg=1, chamfer=0 if p.far else .04, rough=.02)
    q = np.array([[(x, end(abs(x)) - .02, z) for x in (-X, -8.2, -6.9, 0, 6.9, 8.2, X)] for z in (-1.6, .0)]); p.grid(q, np.stack([q[..., 0], np.repeat([[0], [1]], 7, 1)], -1), p.look('mossy'), to=(0, 1, 0)); q = np.array([[(-s * X, y, z) for z in (0, -1.6)] for s in (1,) for y in (end(X), -1.6)]); p.grid(q, [[(0, 0), (1.6, 0)], [(0, 1), (1.6, 1)]], p.look(stuff), to=(-1, 0, 0)); p.grid(q * (-1, 1, 1), [[(0, 0), (1.6, 0)], [(0, 1), (1.6, 1)]], p.look(stuff), to=(1, 0, 0))
    # Walls that come forward and hold the cut
    for s in (-1, 1):
        a, b = V(s * 7.12, 0, .1), V(s * 9.1, 0, 3.6); m = 1 if p.far else 4; ys_ = lambda t: 6.4 - 3.6 * t; s_ = np.linspace(0, 1, m + 1); rows = 2 if p.far else 4; q = np.array([[a + (b - a) * t + V(0, -1.4 + (ys_(t) + 1.4) * k, 0) for t in s_] for k in np.linspace(1, 0, rows)]); look = p.look(stuff)
        if not brick and not p.far:
            e = unit(b - a); long = np.linalg.norm(b - a); n_ = V(-s * abs(e[2]), 0, abs(e[0])); q_ = rows_of(r, .1, long, -.4, 6.3, .95, .72, 0); q_ = [k for k in q_ if k[1] < ys_(k[0] / long) - .15]; fitted(p, q_, range(len(q_)), lambda u, v, o: a + e * u + V(0, v, 0) + n_ * (o + .02), -.6, 6.4, 1.15, lambda u, v: .5 * smooth(2., 0., ys_(u / long) - v) + .3 * smooth(1.2, .1, v), joint=.015, bulge=.08, round_=False, move=lambda k: np.column_stack([np.clip(k[:, 0], 0, long), np.minimum(k[:, 1], ys_(np.clip(k[:, 0], 0, long) / long) - .02)])); look = p.look('stone', '#4a4838')
        for i in range(rows - 1): p.grid(q[i:i + 2], np.stack([np.repeat((s_ * 4)[None], 2, 0) * (.45 if p.far else 1) + i * 1.7, np.repeat([[.02], [.98]], m + 1, 1)], -1), tint(q[i:i + 2].reshape(-1, 3), look), to=(-s, 0, .4))
        p.board(a + V(-s * .05, ys_(0) + .06, 0), b + V(-s * .05, ys_(1) + .06, .1), .5, .24, (0, 1, 0), 'rock' if not brick else 'concrete', seg=1 if p.far else 4, rough=.02); p.block((.25, 2.6, 2.), (s * 8.35, 1.6, 1.9), s * .475)
    if not brick:
        # Ribs of iron inside the mouth, riveted, with ties from one to the next. They stand as close to the wall as those further in
        zs = (-.45, -2., -3.55)
        for z in zs[:1] if p.far else zs:
            look = p.look('rusty', '#7d4a30', spread=.1); a = np.linspace(0, np.pi, 7 if p.far else 17); line = lambda k: np.array([(w - k, -.4, 0), (w - k, foot * .5, 0)] + [tuple(arc(t, -k)) for t in a] + [(-w + k, foot * .5, 0), (-w + k, -.4, 0)]); m = len(a) + 4; long = np.repeat(np.linspace(0, 16, m)[None], 2, 0); inn = np.array([(-1, 0, 0)] * 2 + [(-math.cos(t), -math.sin(t), 0) for t in a] + [(1, 0, 0)] * 2); tone = dict(look, c=look['c'] * (1 + r.uniform(-.25, .3, (2 * m, 1))))
            p.grid([line(.17) + V(0, 0, z + .11), line(.17) + V(0, 0, z - .11)], np.stack([long, np.repeat([[.1], [.9]], m, 1)], -1), tone, [inn, inn]); e = np.tile(V(0, 0, 1), (m, 1))
            for s in (1,) if p.far else (1, -1): p.grid([line(.17) + V(0, 0, z + s * .11), line(.14) + V(0, 0, z + s * .11)], np.stack([long, np.repeat([[.1], [.3]], m, 1)], -1), tone, [e * s, e * s]); p.grid([line(.14) + V(0, 0, z + s * .02), line(-.02) + V(0, 0, z + s * .02)], np.stack([long, np.repeat([[.1], [.9]], m, 1)], -1), dict(tone, c=tone['c'] * .8), [e * s, e * s])
            if p.far: continue
            for t in np.linspace(.18, np.pi - .18, 5): c = arc(t, -.175); p.board(c + V(-math.sin(t), math.cos(t), 0) * .26 + V(0, 0, z), c - V(-math.sin(t), math.cos(t), 0) * .26 + V(0, 0, z), .2, .02, (-math.cos(t), -math.sin(t), 0), 'rusty', seg=1, colour='#6e412b'); [p.lathe(c + V(-math.sin(t), math.cos(t), 0) * k + V(0, 0, z + s * .065), [(.01, .02), (.025, .012)], 'rusty', 6, axis=(-math.cos(t), -math.sin(t), 0)) for k in (-.17, .17) for s in (-1, 1)]
            [p.box((s * (w - .1), .02, z), (.24, .22, .34), 'rusty', colour='#5e3a29') for s in (-1, 1)]
        if not p.far: [p.pole([arc(t, -.08) + V(0, 0, zs[0]), arc(t, -.08) + V(0, 0, zs[-1])], .032, 'rusty', 5, caps=False) for t in (.0, .75, np.pi / 2, np.pi - .75, np.pi)]
        # Ivy that comes over the cap and hangs around the arch, thickest on the left
        for i in range((9 if p.far else 24) if not brick else 0):
            x = r.uniform(-8.6, 8.4) if i % 3 else r.uniform(-8.4, -3.); y = end(abs(x)) + .25; free_ = max(.6, y - inner(0) * 0 - (foot + (up + wide * 1.2) * math.sqrt(max(0, 1 - (x / (w + wide * 1.2)) ** 2)) if abs(x) < w + wide else 1.2)); l = min(r.uniform(1.2, 5.2), free_ + .15); n = 6; z = .42 if abs(x) < 7.2 else .55
            ivy(p, [(x + .22 * math.sin(k * 1.3 + i) * k / n, y - l * k / n + .06, z - .22 * min(1, k / 2) * (abs(x) < 6.2)) for k in range(n + 1)], .19 * (1.6 if p.far else 1), 8, .2)
    if not p.far:
        for hx, hy in holes if brick else (): p.lathe((hx, hy, -.05), [(0, .0), (.0, .06), (.16, .07), (.16, .05), (.05, .04)], 'rusty', 7, axis=(0, -.15, 1))
        # Moss and ferns that hang over the edge
        k = 14 if not brick else 12
        for i in range(k): x = r.uniform(-8.8, 8.8); s = r.uniform(.14, .34); p.stone((x, end(abs(x)) + (.36 if abs(x) < 6.3 else .2), r.uniform(-.7, .25)), (s * 1.5, s * .55, s), 'moss', detail=0, flat=.2)
        for i in range(12 if brick else 0): x = r.uniform(-8.6, 8.6) if i % 3 else r.uniform(-8.4, -5.); l = r.uniform(.8, 2.6); ivy(p, [(x + .2 * math.sin(j * 1.3 + i) * j / 5, end(abs(x)) + .3 - l * j / 5, .42) for j in range(6)], .19, 8, .2)
    if not p.far:
        for s in (-1, 1): p.board((s * 5.75, 4.75, .02), (s * 5.75, 4.75, .55), .06, .06, (0, 1, 0), 'black', seg=1); lantern(p, (s * 5.75, 4.42, .5), 1.7)
        p.pole([(-5.3, -.5, .12), (-5.3, 4.9, .12), (-5.05, 5.6, .12), (-4.6, 6.3, .25)] if brick else [(5.35, -.5, .12), (5.35, 6.9, .12), (5.35, 7.2, .3)], .045, 'rusty', 5); [p.box((s * (6.75), 1.15, .4), (.16, .3, .04), 'amber', light=.7) for s in (-1, 1)]
    [p.block((2.5, 5., .85), (s * 7.02, 4.2, -.8)) for s in (-1, 1)]

def japan_portal(p): bore(p)
def japan_portal2(p): bore(p, True)

def hut(p, W, D, F, E, R, stuff='dark', base='stone', lean=0., cover='shake', deep=.45, holes=(), side=()):
    """A small house of boards, its roof slopes to the front and to the back. "holes": openings in the front wall"""
    plinth(p, -W - .15, W + .15, -D - .15, D + .15, F, -1.5, base, .08); top = lambda s: E + (R - E - .08) * (1 - abs(2 * s - 1))
    wall(p, (-W, D), (W, D), F, E, (0, 1), holes, 'upright', .26, stuff, inner=False); wall(p, (W, -D), (-W, -D), F, E, (0, -1), (), 'upright', .45, stuff, inner=False); [wall(p, (s * W, s * D), (s * W, -s * D), F, E, (s, 0), side, 'upright', .3, stuff, top=top, inner=False) for s in (-1, 1)]
    for x0, z0, x1, z1 in ((-W, D - .05, W, D - .05), (W - .05, D, W - .05, -D), (W, -D + .05, -W, -D + .05), (-W + .05, -D, -W + .05, D)): p.quad((x0, E, z0), (x1, E, z1), (x1, F, z1), (x0, F, z0), 'ink')
    [p.board((sx * W, F, sz * (D + .02)), (sx * W, E, sz * (D + .02)), .15, .15, (0, 0, 1), 'dark', seg=1, ends=False) for sx in (-1, 1) for sz in (-1, 1)]; o = W + .4; low = E - (R - E) / D * deep
    for s in (-1, 1):
        a, b, c, d = (-o, R, 0), (o, R, 0), (o, low, s * (D + deep)), (-o, low, s * (D + deep))
        shingles(p, a, b, c, d, 6) if cover == 'shake' else sheets(p, a, b, c, d, cover, mix=.3); [p.board((x, R - .1, 0), (x, low - .08, s * (D + deep - .04)), .08, .1, (0, 1, 0), 'dark', seg=1) for x in ((-o + .06, 0, o - .06) if not p.far else ())]
    p.pole([(-o - .05, R + .05, 0), (o + .05, R + .05, 0)], .07, 'rust' if cover != 'shake' else 'dark', 6)

def japan_keeperhut(p):
    """Who watches the river sits here. The staff shows how high it stands: ten bars, red from the sixth"""
    F = .3; hut(p, 1.35, 1.1, F, 2.5, 3.2, holes=[(.35, 1.45, F + .95, F + 1.75), (1.65, 2.5, F, F + 1.95)]); window(p, (-.45, F + 1.35, 1.13), (0, 1), 1.0, .75, .7); door(p, (.72, F, 1.13), (0, 1), .8, 1.92, 'green'); window(p, (1.38, F + 1.4, 0), (1, 0), .8, .65, .6); lantern(p, (.72, 2.42, 1.4), 1.2)
    p.box((2.35, -.15, .9), (.62, .9, .5), 'concrete', chamfer=.03); p.board((2.35, .2, .95), (2.35, 3.15, .95), .34, .06, (0, 0, 1), 'white', seg=2)
    for i in range(3 if p.far else 10): k = 3 if p.far else 10; h = 2.6 / k; p.board((2.35 + (.045 if i % 2 else -.045), .4 + h * i, .985), (2.35 + (.045 if i % 2 else -.045), .4 + h * i + h * .55, .985), .22, .012, (0, 0, 1), 'can' if i >= k * .5 else 'black', seg=1, skip='b')
    p.board((2.35, 3.15, .95), (2.35, 3.2, .95), .42, .14, (0, 0, 1), 'steel', seg=1)
    if not p.far:
        p.pole([(-1.75, -.6, .9), (-1.75, 3.4, .9)], .045, 'steel', 6); p.board((-1.75, 3.5, .62), (-1.75, 3.15, 1.14), .75, .035, (0, .8, .6), 'glass', seg=1); p.box((-1.75, 2.3, .98), (.36, .5, .22), 'steel'); p.lathe((-1.12, 1.25, 1.2), [(-.05, .3), (0, .36), (.05, .3), (.0, .24), (-.05, .3)], 'orange', 14, axis=(0, 0, 1)); coil(p, (1.16, 1.5, 1.25), .15, 2, axis='z', thick=.018); p.box((-.45, F + .42, 1.4), (1.1, .045, .3), 'board'); [p.box((x, F + .2, 1.4), (.06, .42, .26), 'dark') for x in (-.85, -.05)]; tools(p, (1.4, .05, -.9), (1, 0), (0, 2))
        p.box((.72, .12, 1.5), (1.1, .2, .6), 'rock')
    p.block((1.5, 1.6, 1.25), (0, 1.4, 0)); p.block((.31, 1.6, .25), (2.35, 1.5, .9))

def japan_portaloffice(p):
    """The railway kept its books here: boards that were painted once, a platform, a lamp that swings no more"""
    F = .5; hut(p, 2.1, 1.35, F, 3.0, 3.9, 'green_', 'concrete', cover='iron', deep=.6, holes=[(.4, 1.8, F + .9, F + 1.9), (2.5, 3.4, F, F + 2.05)], side=[(.7, 1.9, F + .9, F + 1.8)]); window(p, (-1.0, F + 1.4, 1.38), (0, 1), 1.3, .95, .7, 'grey'); door(p, (.85, F, 1.38), (0, 1), .9, 2.0, 'grey'); [window(p, (s * 2.13, F + 1.35, .05), (s, 0), 1.1, .85, .5, 'grey') for s in (-1, 1)]
    p.box((0, F - .1, 2.2), (4.6, .2, 1.4), 'concrete'); [p.box((x, F - .7, 2.3), (.4, 1.1, 1.), 'concrete') for x in (-1.9, 1.9)]; p.board((-2.2, 2.55, 1.4), (2.2, 2.55, 1.4), .1, .1, (0, 1, 0), 'grey'); sheets(p, (-2.3, 2.75, 1.4), (2.3, 2.75, 1.4), (2.3, 2.5, 2.7), (-2.3, 2.5, 2.7), mix=.7); [(p.board((x, F, 2.6), (x, 2.5, 2.6), .1, .1, (0, 0, 1), 'grey', seg=1), p.board((x, 2.05, 2.6), (x * .8, 2.46, 2.6), .06, .06, (0, 0, 1), 'grey', seg=1)) for x in (-2.15, 2.15)]
    if not p.far:
        stairs(p, (.85, F - .02, 2.9), 0, 1.2, F, .8, 'concrete', .17, .3, 'concrete', hold=False); p.box((-1.1, F + .44, 1.72), (1.5, .05, .4), 'board'); [p.box((x, F + .22, 1.72), (.07, .44, .36), 'black') for x in (-1.7, -.5)]; lantern(p, (1.75, 2.2, 1.75), 1.4, hang=.15); p.board((-1.8, F + .75, 1.52), (-.4, F + .75, 1.5), .3, .03, (0, .1, 1), 'board')
        # Two levers of the old points, and a lamp of the signal
        for i, k in enumerate((-.25, .15)): p.pole([(2.75 + i * .22, -.3, 1.9), (2.75 + i * .22, 1.35, 1.9 + k)], .025, 'steel', 5); p.pole([(2.75 + i * .22, 1.2, 1.9 + k * .9), (2.75 + i * .22, 1.42, 1.9 + k * 1.1)], .032, ('can', 'blue')[i], 6)
        p.box((2.86, .05, 1.9), (.7, .4, .6), 'rusty'); p.pole([(-2.75, -.6, 1.2), (-2.75, 3.3, 1.2)], .05, 'steel', 6); p.box((-2.75, 3.0, 1.32), (.3, .62, .18), 'black'); [p.lathe((-2.75, 3.14 - i * .28, 1.41), [(0, .1), (.03, .085), (.035, 0)], 'amber' if i else 'glass', 9, axis=(0, 0, 1), light=.8 * i) for i in range(2)]; barrel(p, (-1.75, F, 2.15), 'rusty', .27, .8, bands=False)
    p.block((2.25, 1.8, 1.5), (0, 1.6, 0)); p.block((2.3, .45, .75), (0, .1, 2.2))

def japan_forestryhut(p):
    """The hut of the foresters: an open lean-to with saws and ropes, logs with marks of paint"""
    F = .25; hut(p, 1.7, 1.4, F, 2.55, 3.45, 'board', holes=[(.4, 1.5, F + .9, F + 1.75), (2.0, 2.95, F, F + 1.95)]); window(p, (-.75, F + 1.35, 1.43), (0, 1), 1., .8, .6); door(p, (.78, F, 1.43), (0, 1), .85, 1.92, 'dark')
    A, B, C, Q = (1.75, 2.55, -1.4), (1.75, 2.55, 1.4), (3.9, 2.05, 1.5), (3.9, 2.05, -1.5); sheets(p, A, B, C, Q, mix=.6); [p.board((3.75, -.8, z), (3.75, 2.05, z), .13, .13, (0, 0, 1), 'dark', seg=2) for z in (-1.3, 1.3)]; p.board((3.75, 2.0, -1.5), (3.75, 2.0, 1.5), .12, .12, (0, 1, 0), 'dark')
    # On the wall below it
    if not p.far:
        p.board((1.78, 1.75, -1.2), (1.78, 1.75, 1.2), .12, .05, (1, 0, 0), 'board'); coil(p, (1.9, 1.5, .95), .18, 2, 'rope', 'z', .03)
        for z in (-.8,): p.pole([(1.87, 1.72, z), (1.87, .95, z)], .017, 'board', 5); p.box((1.88, .95, z), (.05, .1, .2), 'steel')
        for i, z in enumerate((-.1, .45)): p.box((2.05, .98, z), (.2, .22, .36), 'orange' if i else 'can', chamfer=.03); p.board((2.05, .95, z + .18), (2.05, .95, z + .62), .09, .012, (1, 0, 0), 'steel', seg=1); p.pole([(2.05, 1.05, z - .15), (2.05, 1.2, z - .02), (2.05, 1.1, z + .15)], .014, 'black', 4)
        p.box((2.05, .83, .2), (.4, .05, 1.5), 'board'); [p.box((2.05, .4, z), (.3, .8, .06), 'dark') for z in (-.45, .85)]; can(p, (2.7, 0, -.9), .4); [p.lathe((-1.4 + i * .3, 1.95 + .0, 1.5), [(0, .14), (.09, .13), (.14, .06), (.15, 0)], ('yellow', 'white')[i], 7, axis=(0, .25, 1)) for i in range(2)]
    # Logs in a stack, their ends pale and marked, a block to split wood on
    for i, (z, y) in enumerate(((2.4, .19), (2.85, .2), (3.3, .18), (2.62, .55), (3.07, .55))[:4 if not p.far else 3]):
        r = .2 + .02 * (i % 3); p.pole([(-3.1, y, z), (-1.4, y + .01, z), (.3, y, z + .03)], r, 'bark', 6, caps=False, wobble=.03)
        for x, s in ((-3.1, -1), (.3, 1)): p.lathe((x, y, z + (.03 if s > 0 else 0)), [(0, r), (.004, 0)], 'board', 9, axis=(s, 0, 0), colour='#c09a68'); p.far or s < 0 or p.lathe((x + s * .006, y, z + .03), [(0, r * .45), (.001, 0)], 'paint', 5, axis=(s, 0, 0))
    firewood(p, (-2.05, 0, .1), -math.pi / 2, .6, 3, .45); p.lathe((2.6, -.05, 1.9), [(0, .3), (.45, .27)], 'bark', 8); p.lathe((2.6, .4, 1.9), [(0, .27), (.002, 0)], 'board', 8, colour='#c09a68')
    if not p.far: p.pole([(2.58, .42, 1.9), (2.3, 1.05, 1.9)], .017, 'board', 5); p.board((2.55, .38, 1.9), (2.68, .52, 1.9), .12, .035, (0, 0, 1), 'steel', seg=1)
    p.block((1.85, 1.6, 1.55), (0, 1.4, 0)); p.block((1.75, .4, .7), (-1.4, .3, 2.85))

def japan_station(p):
    """The relay on the ridge: a shed of concrete and painted iron, and a low deck that looks into the valley. The yard is in front"""
    W, D, F, E = 2.6, 2.0, .3, 3.05; ox = 2.9; stain = 'concrete'
    with p.at(ox):
        plinth(p, -W - .25, W + .25, -D - .25, D + .25, F, -5.5, stain, .04); [p.quad((a[0], F + 1.15, a[1]), (b[0], F + 1.15, b[1]), (b[0], F - .1, b[1]), (a[0], F - .1, a[1]), stain, seg=(1 if p.far else 4, 1), v=(.05, .95)) for a, b in (((-W, D), (W, D)), ((W, D), (W, -D)), ((W, -D), (-W, -D)), ((-W, -D), (-W, D)))]
        for a, b, o in (((-W, D), (W, D), (0, 1)), ((W, D), (W, -D), (1, 0)), ((W, -D), (-W, -D), (0, -1)), ((-W, -D), (-W, D), (-1, 0))): n = 1 if p.far else 3; long = math.hypot(b[0] - a[0], b[1] - a[1]); [p.quad((a[0] + (b[0] - a[0]) * i / n + o[0] * .04, E + .3, a[1] + (b[1] - a[1]) * i / n + o[1] * .04), (a[0] + (b[0] - a[0]) * (i + 1) / n + o[0] * .04, E + .3, a[1] + (b[1] - a[1]) * (i + 1) / n + o[1] * .04), (a[0] + (b[0] - a[0]) * (i + 1) / n + o[0] * .04, F + 1.12, a[1] + (b[1] - a[1]) * (i + 1) / n + o[1] * .04), (a[0] + (b[0] - a[0]) * i / n + o[0] * .04, F + 1.12, a[1] + (b[1] - a[1]) * i / n + o[1] * .04), 'iron', look=dict(p.look('iron', '#8f9a90', spread=.05), row='iron')) for i in range(n)]
        p.board((-W - .06, F + 1.15, D + .06), (W + .06, F + 1.15, D + .06), .09, .1, (0, 0, 1), 'steel'); [p.board((s * (W + .06), F + 1.15, -D), (s * (W + .06), F + 1.15, D), .09, .1, (s, 0, 0), 'steel') for s in (-1, 1)]; [p.board((sx * (W + .04), F, sz * (D + .04)), (sx * (W + .04), E + .3, sz * (D + .04)), .12, .12, (0, 0, 1), 'steel', seg=1, ends=False) for sx in (-1, 1) for sz in (-1, 1)]
        sheets(p, (-W - .45, E + .72, -D - .45), (W + .45, E + .72, -D - .45), (W + .45, E + .28, D + .85), (-W - .45, E + .28, D + .85), 'iron', mix=.35); p.board((-W - .45, E + .2, D + .82), (W + .45, E + .2, D + .82), .16, .06, (0, 0, 1), 'steel'); [p.board((s * (W + .44), E + .62, -D - .45), (s * (W + .44), E + .2, D + .85), .16, .06, (s, 0, 0), 'steel') for s in (-1, 1)]; p.quad((-W - .4, E + .2, D + .8), (W + .4, E + .2, D + .8), (W + .4, E + .6, -D - .4), (-W - .4, E + .6, -D - .4), 'black')
        # A door of steel, a lamp over it, a window with the light of the racks
        p.box((-1.35, F + 1.08, D + .09), (1.05, 2.12, .06), 'green', colour='#4c6a62'); [p.board((-1.35 + s * .57, F, D + .1), (-1.35 + s * .57, F + 2.2, D + .1), .09, .12, (0, 0, 1), 'steel', seg=1) for s in (-1, 1)]; p.board((-1.96, F + 2.2, D + .1), (-.74, F + 2.2, D + .1), .1, .13, (0, 0, 1), 'steel', seg=1); p.far or [p.board((-1.75, F + .3 + i * .055, D + .13), (-.95, F + .3 + i * .055, D + .13), .035, .02, (0, .6, 1), 'steel', seg=1, skip='b') for i in range(6)]; p.box((-1.72, F + 1.05, D + .15), (.05, .18, .07), 'black') if not p.far else None
        lantern(p, (-1.35, F + 2.42, D + .3), 1.25); window(p, (1.05, F + 1.75, D + .07), (0, 1), 1.7, .8, .8, 'steel'); window(p, (-W - .07, F + 1.75, .2), (-1, 0), 1.6, .8, .6, 'steel'); p.board((-1.35, F - .09, D + .25), (-1.35, F - .09, D + 1.15), 1.5, .18, (0, 1, 0), stain, seg=1)
        # Cables come out of the wall and go up to the mast on the right
        if not p.far:
            for i in range(3): p.pole([(W + .12, .1, -1.2 + i * .13), (W + .12, 2.5 + i * .12, -1.2 + i * .13), (W + .5, 2.75 + i * .12, -1.2 + i * .13), (W + 1.3, 2.75 + i * .12, -1.1 + i * .1)], .035, ('steel', 'black', 'steel')[i], 5)
            [p.box((W + .1, y, -1.07), (.06, .05, .5), 'steel') for y in (.8, 1.7, 2.4)]; p.box((W + .2, F + 1.0, .5), (.3, .9, .7), 'steel', chamfer=.02); p.box((W + .36, F + 1.0, .5), (.02, .8, .6), 'steel', colour='#93999c'); p.pole([(W + .2, F + .55, .5), (W + .2, -.3, .5)], .04, 'black', 5)
        # The sun and the weather
        for x in (.15, 1.65): p.board((x, E + .62, -1.35), (x, E + 1.45, -2.2 + .0), 1.4, .05, (0, .7, .7), 'glass', seg=1); [p.pole([(x + s * .55, E + .55, -2.1), (x + s * .55, E + 1.4, -2.15)], .025, 'steel', 4) for s in (-1, 1)]; p.far or [p.board((x + k * .23, E + .65, -1.34), (x + k * .23, E + 1.48, -2.19), .012, .055, (0, .7, .7), 'steel', seg=1, skip='b') for k in (-2, -1, 0, 1, 2)]
        p.pole([(-W + .3, E + .5, -1.6), (-W + .3, E + 2.6, -1.6)], .03, 'steel', 5); p.pole([(-W - .25, E + 2.3, -1.6), (-W + .85, E + 2.3, -1.6)], .018, 'steel', 4)
        if not p.far: [p.lathe((-W + .85 + math.cos(a) * .17, E + 2.52, -1.6 + math.sin(a) * .17), [(-.05, .0), (0, .055), (.04, .05)], 'black', 6, axis=(-math.sin(a), 0, math.cos(a))) for a in (0, 2.1, 4.2)]; p.pole([(-W + .85, E + 2.3, -1.6), (-W + .85, E + 2.52, -1.6)], .012, 'steel', 4); p.board((-W - .5, E + 2.5, -1.6), (-W - .02, E + 2.5, -1.6), .02, .02, (0, 1, 0), 'steel', seg=1); p.board((-W - .55, E + 2.5, -1.6), (-W - .3, E + 2.5, -1.6), .2, .012, (0, 0, 1), 'can', seg=1)
    # The deck, a step above the yard, on posts where the slope falls away
    x0, x1, z0, z1, y = -5.4, .1, -3.6, 2.0, .28; n = 4 if p.far else 20; [p.board((x0, y, z0 + (z1 - z0) * (i + .5) / n), (x1, y, z0 + (z1 - z0) * (i + .5) / n), (z1 - z0) / n * .94, .06, (0, 1, 0), 'grey', seg=2, rough=.004) for i in range(n)]; [p.board((x, y - .14, z0), (x, y - .14, z1), .16, .2, (0, 1, 0), 'dark', seg=2) for x in (x0 + .1, (x0 + x1) / 2, x1 - .1)]
    [p.board((x, -5.5, z), (x, y - .1, z), .18, .18, (0, 0, 1), 'dark', seg=2) for x in (x0 + .1, (x0 + x1) / 2, x1 - .1) for z in (z0 + .15, (z0 + z1) / 2, z1 - .15)]; p.board((x0, y - .15, z1 + .01), (x1, y - .15, z1 + .01), .24, .06, (0, 0, 1), 'dark')
    for a, b in (((x0 + .06, y, z0 + .06), (x1 - .1, y, z0 + .06)), ((x0 + .06, y, z1 - .06), (x0 + .06, y, z0 + .06)), ((x0 + .06, y, z1 - .06), (x0 + 2., y, z1 - .06)), ((x1 - .06, y, z0 + .06), (x1 - .06, y, -2.1))): rail(p, a, b, 1.02, stuff='grey', kind='bars', r=.05)
    p.box((-1.2, .1, z1 + .4), (2., .2, .7), 'concrete')
    [p.board((-4.3, y + .46, -2.75 + k * .19), (-1.5, y + .46, -2.75 + k * .19), .17, .05, (0, 1, 0), 'board', seg=1) for k in range(1 if p.far else 3)]; [p.box((x, y + .23, -2.56), (.1, .44, .5), 'dark') for x in (-3.9, -1.9)]
    # A white box with slats for the thermometer
    p.pole([(-4.8, .2, 1.3), (-4.8, 1.6, 1.3)], .05, 'white', 6); p.box((-4.8, 1.95, 1.3), (.52, .56, .46), 'white')
    if not p.far: [p.board((-4.8 - .24, 1.74 + i * .075, 1.3 + s * .245), (-4.8 + .24, 1.74 + i * .075, 1.3 + s * .245), .07, .015, (0, .5, s), 'white', seg=1, skip='b') for i in range(6) for s in (-1, 1)]; [p.board((-4.8 + s * .275, 1.74 + i * .075, 1.3 - .2), (-4.8 + s * .275, 1.74 + i * .075, 1.3 + .2), .07, .015, (s, .5, 0), 'white', seg=1, skip='b') for i in range(6) for s in (-1, 1)]; p.box((-4.8, 2.27, 1.3), (.64, .05, .58), 'steel')
    if not p.far: p.pole([(-3.0, y, z0 + .5), (-3.0, y + 1.15, z0 + .5)], .05, 'steel', 6); p.lathe((-3.0, y + 1.3, z0 + .55), [(-.2, .045), (-.12, .07), (.16, .1), (.22, .1), (.22, 0)], 'steel', 8, axis=(0, -.1, -1)); crate(p, (4.6, 0, D + .75), (.8, .5, .55), .1); barrel(p, (W + ox + .55, -.1, -1.0 + 2.4), 'blue', .29, .88)
    p.block((W + .2, 1.8, D + .2), (ox, 1.6, 0)); p.block(((x1 - x0) / 2, .16, (z1 - z0) / 2), ((x0 + x1) / 2, .14, (z0 + z1) / 2)); p.block((.1, .6, (z1 - z0) / 2), (x0 + .05, .8, (z0 + z1) / 2)); p.block(((x1 - x0) / 2, .6, .1), ((x0 + x1) / 2, .8, z0 + .05))

def japan_relaymast(p):
    H, a, b = 16., .85, .24; k = lambda y: a + (b - a) * y / H; q = [(sx, sz) for sx in (-1, 1) for sz in (-1, 1)]; n = 2 if p.far else 10; ys = [H * i / n for i in range(n + 1)]; steel = 'rusty_'
    p.box((0, -.55, 0), (2.7, 1.3, 2.7), 'concrete', chamfer=.06); p.far or [p.box((sx * k(0), .13, sz * k(0)), (.42, .08, .42), 'rusty') for sx, sz in q]
    for sx, sz in q: p.board((sx * k(0), .05, sz * k(0)), (sx * k(H), H, sz * k(H)), .1, .1, (0, 0, 1), steel, seg=4, skip='', ends=False)
    for i, (y0, y1) in enumerate(zip(ys[:-1], ys[1:])):
        for t in range(4):
            with p.at(turn=t * math.pi / 2):
                p.pole([(-k(y1), y1, k(y1)), (k(y1), y1, k(y1))], .022, steel, 4, caps=False); p.pole([(-k(y0), y0, k(y0)), (k(y1), y1, k(y1))], .018, steel, 4, caps=False); p.far or p.pole([(k(y0), y0, k(y0)), (-k(y1), y1, k(y1))], .018, steel, 4, caps=False)
    p.pole([(0, H - .2, 0), (0, H + 1.6, 0)], .04, 'steel', 5); p.box((0, H + .02, 0), (.75, .06, .75), 'steel')
    # The lamp on the top. The red is its own light
    p.lathe((0, H + 1.6, 0), [(0, .1), (.05, .12), (.06, .09)], 'black', 8); p.lathe((0, H + 1.66, 0), [(0, .1), (.14, .105), (.22, .06), (.24, 0)], 'glow', 9, light=1., colour='#ff3a22')
    # Dishes on brackets, flat aerials, rods on insulators
    for y, turn, r in ((8.6, .5, .62), (11.2, -1.9, .48), (6.4, 2.6, .4)):
        with p.at(0, y, 0, turn=turn): z = k(y) + .42; p.pole([(0, 0, k(y) * .6), (0, 0, z)], .045, 'steel', 5); p.lathe((0, 0, z), [(0, .09), (.03, r * .5), (.12, r * .85), (.22, r), (.23, r * .97)], 'white', 12, axis=(0, .05, 1), colour='#c9c8c0'); p.lathe((0, 0, z + .02), [(.02, 0), (.1, r * .7), (.2, r * .95)], 'white', 12, axis=(0, .05, 1), colour='#aeada6') if not p.far else p.lathe((0, 0, z + .2), [(0, r), (.01, 0)], 'white', 12, axis=(0, .05, 1)); p.far or (p.pole([(0, 0, z), (0, .02, z + .48)], .014, 'steel', 4), p.lathe((0, .02, z + .44), [(0, .05), (.08, .05), (.08, 0)], 'black', 6, axis=(0, 0, 1)))
    for t in range(3):
        with p.at(0, 14.3, 0, turn=t * 2.094 + .3): p.box((0, 0, .72), (.24, 1.45, .12), 'white', colour='#c4c5c0'); p.far or [p.pole([(0, y, k(14)), (0, y, .68)], .022, 'steel', 4) for y in (-.45, .45)]
    if not p.far:
        for x in (-1, 1): p.pole([(0, 12.6, 0), (x * 1.5, 12.6, 0)], .03, 'steel', 5); [p.lathe((x * (.75 + i * .6), 12.6, 0), [(.0, .03), (.03, .07), (.06, .035), (.09, .07), (.12, .035), (.18, .02)], 'cream', 5, colour='#8d5a3c') for i in range(2)]; [p.pole([(x * (.75 + i * .6), 12.75, 0), (x * (.75 + i * .6), 14.2 - i * .4, 0)], .012, 'steel', 4) for i in range(2)]
        # A ladder with the cables beside it, down to the shed on the left, and the wire to the ground
        for s in (-.17, .17): p.pole([(s, .2, k(0) + .08), (s, H, k(H) + .08)], .018, 'steel', 4, caps=False)
        [p.pole([(-.17, y, k(y) + .08), (.17, y, k(y) + .08)], .012, 'steel', 3, caps=False) for y in np.arange(.8, H, 1.3)]; [p.pole([(-k(y) * .5 + i * .06, y, -k(y) + .05) for y in (14., 8., 3.2)] + [(-1.2, 2.9, -.9 + i * .1), (-2.4, 2.8, -.8 + i * .1)], .024, 'black', 4, caps=False) for i in range(3)]
        p.pole([(k(9) + .05, 9., -k(9)), (k(0) + .06, .3, -k(0)), (1.5, .05, -1.1), (1.6, -.4, -1.2)], .012, 'brass', 4, caps=False, colour='#7f6a3f'); p.box((.0, 1.6, k(1.6) + .3), (.5, .7, .3), 'steel')
    for t in (.5, 2.6, 4.7): rope(p, (0, 12.2, 0), (math.sin(t) * 5.2, -.2, math.cos(t) * 5.2), 0, .012, 1, 'black')
    p.block((1.35, 1.2, 1.35), (0, -.4, 0)); p.block((.9, 4., .9), (0, 4., 0))

def japan_mirror(p):
    """Round and curved, for the corner nobody sees around"""
    p.pole([(0, -.7, 0), (0, 2.95, 0)], .045, 'orange', 8, look=dict(p.look('orange', '#b8632b'), row='metal')); y = 2.55; axis = unit(V(0, -.1, 1)); c = V(0, y, .13); p.box((0, y, .05), (.12, .3, .1), 'steel')
    p.lathe(c, [(0, .0), (.0, .42), (.03, .46), (.09, .46), (.095, .42)], 'orange', 18, axis=axis, look=dict(p.look('orange', '#c06a2c'), row='metal')); p.lathe(c, [(.085, .42), (.115, .32), (.135, .18), (.142, 0)], 'mirror', 18, axis=axis)
    q = np.array([[c + axis * z + V(math.cos(a) * r, math.sin(a) * r, 0) for a in np.linspace(.35, math.pi - .35, 4 if p.far else 9)] for z, r in ((.05, .475), (.32, .5))]); p.cloth(q, 'orange', look=dict(p.look('orange', '#b8632b'), row='metal')); p.lathe((0, 1.0, 0), [(0, .05), (.25, .05)], 'white', 8); p.box((0, .02, 0), (.42, .12, .42), 'concrete'); p.block((.08, 1.5, .08), (0, 1.3, 0))

def japan_railcart(p):
    """A trolley of the track workers on what is left of the rails. The rails lie along x"""
    L, g = 2.7, .42; n = 5 if p.far else 9
    for i in range(n): x = -L + .3 + i * (2 * L - .6) / (n - 1); p.board((x + p.r.uniform(-.03, .03), .0, -.85), (x, .0, .85), .22, .16, (0, 1, 0), 'grey', seg=1, rough=.01)
    for s in (-1, 1): p.board((-L, .09, s * g), (L - .25 * (s > 0), .09, s * g), .13, .025, (0, 1, 0), 'rusty', seg=2); p.board((-L, .15, s * g), (L - .25 * (s > 0), .15, s * g), .025, .12, (0, 1, 0), 'rusty', seg=1); p.board((-L, .21, s * g), (L - .25 * (s > 0), .21, s * g), .07, .04, (0, 1, 0), 'steel', seg=2, colour='#8a6f5c')
    if not p.far: [p.stone((x, -.05, z), (r_, r_ * .7, r_), 'rock', detail=0) for x, z, r_ in ((p.r.uniform(-L, L), p.r.uniform(-1., 1.), p.r.uniform(.05, .11)) for _ in range(34))]
    for x in (-.75, .75):
        p.pole([(x, .45, -.55), (x, .45, .55)], .035, 'rusty', 6); [p.lathe((x, .45, s * g), [(-.05, .0), (-.05, .19), (-.04, .22), (.04, .22), (.05, .26), (.065, .26), (.065, 0)], 'rusty', 12, axis=(0, 0, -s)) for s in (-1, 1)]; [p.box((x, .52, s * .58), (.2, .18, .1), 'black') for s in (-1, 1)]
    [p.board((-1.25, .66, s * .5), (1.25, .66, s * .5), .16, .12, (0, 0, 1), 'dark', seg=1) for s in (-1, 1)]; k = 2 if p.far else 8; [p.board((-1.25 + 2.5 * (i + .5) / k, .76, -.68), (-1.25 + 2.5 * (i + .5) / k, .76, .68), 2.5 / k * .94, .05, (0, 1, 0), 'board', seg=1, rough=.004) for i in range(k)]
    p.pole([(-1.2, .75, .5), (-1.22, 1.65, .5), (-1.22, 1.65, -.5), (-1.2, .75, -.5)], .028, 'rusty', 6); crate(p, (.55, .79, -.15), (.75, .45, .55), .08); barrel(p, (-.45, .79, .2), 'rusty', .25, .7)
    if not p.far: p.pole([(-1.2, 1.2, .5), (-1.2, 1.2, -.5)], .02, 'rusty', 5); p.pole([(.2, .5, .72), (.05, 1.25, .78)], .02, 'steel', 5); lantern(p, (1.05, 1.0, .5), 1.2); coil(p, (1.0, .83, -.45), .17, 3); p.board((.0, .82, .56), (1.3, .84, .5), .05, .04, (0, 1, 0), 'steel', seg=1); p.box((L - .1, .3, 0), (.2, .22, 1.7), 'dark')
    p.block((1.35, .55, .75), (0, .65, 0))

def japan_pole(p):
    """Carries the wires of the village"""
    p.pole([(0, -1.6, 0), (.02, 3.5, 0), (.0, 7.9, 0)], [.15, .13, .1], 'bark', 8, wobble=.02); p.lathe((0, 7.88, 0), [(0, .13), (.05, .1), (.12, 0)], 'steel', 7)
    for y, w in ((7.35, 1.05), (6.75, .75)):
        p.board((-w, y, .13), (w, y, .13), .11, .09, (0, 1, 0), 'dark', seg=1); p.far or [p.board((s * w * .6, y - .05, .1), (0, y - .5, .08), .035, .015, (0, 0, 1), 'steel', seg=1) for s in (-1, 1)]
        [p.lathe((x, y + .05, .13), [(0, .02), (.06, .02), (.07, .055), (.11, .05), (.12, .03), (.15, .045), (.2, .02), (.2, 0)] if not p.far else [(0, .05), (.2, .04)], 'cream', 7, colour='#dcd8cc') for x in (-w + .1, -w * .45, w * .45, w - .1)]
    p.lathe((.0, 5.35, -.32), [(0, .0), (0, .2), (.62, .2), (.66, .12), (.66, 0)], 'steel', 10, colour='#7d8482'); p.box((0, 5.5, -.14), (.1, .4, .14), 'black')
    if not p.far: [p.lathe((x, 6.0, -.32), [(0, .025), (.04, .045), (.08, .025), (.12, .04), (.15, 0)], 'cream', 6, colour='#8d5a3c') for x in (-.1, .1)]; [p.pole([(x, 6.13, -.32), (x * 1.6, 6.45, -.1), (x * 4, 6.75, .1)], .01, 'black', 3, caps=False) for x in (-.1, .1)]; p.pole([(.13, -.2, .04), (.13, 2.4, .04)], .03, 'steel', 5); [p.pole([(-.1 if i % 2 else .1, 2.3 + i * .4, 0), (-.26 if i % 2 else .26, 2.32 + i * .4, 0)], .012, 'steel', 4) for i in range(8)]; p.lathe((0, 1.2, 0), [(0, .148), (.6, .146)], 'yellow', 8); p.pole([(0, 4.6, .1), (0, 4.85, .5), (0, 4.8, .85)], .022, 'steel', 5); p.lathe((0, 4.72, .9), [(-.02, .13), (.06, .06), (.1, 0)], 'green', 8); p.lathe((0, 4.7, .9), [(-.07, 0), (-.05, .06), (0, .07)], 'glow', 7, light=1.)
    p.block((.16, 2.5, .16), (0, 2., 0))

def truss(p, a, b, size=.42, n=6, stuff='steel', r=.035):
    """Four tubes with bracing between them, from a to b"""
    a, b = V(*a), V(*b); d = (b - a) / np.linalg.norm(b - a); u = V(0, 0, 1) if abs(d[2]) < .9 else V(1, 0, 0); v = np.cross(d, u); h = size / 2
    corner = [u * i * h + v * j * h for i, j in ((1, 1), (1, -1), (-1, -1), (-1, 1))]; [p.pole([tuple(a + c), tuple(b + c)], r, stuff, 4 if p.far else 6) for c in corner]
    for k in range(0 if p.far else n):
        q, w = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
        for i in range(4): p.pole([tuple(q + corner[(i + k) % 4 if k % 2 else i]), tuple(w + corner[(i + k + 1) % 4 if k % 2 else (i + 1) % 4])], r * .5, stuff, 3, caps=False)

def flood(p, c, turn=0, tilt=.55, lit=1., size=1.):
    """The head of a work lamp: a case with fins, and its lens"""
    with p.at(*c, turn=turn, pitch=tilt):
        p.box((0, 0, 0), (.5 * size, .34 * size, .16 * size), 'black'); p.far or [p.box((x * size, 0, -.11 * size), (.02, .28 * size, .08 * size), 'black') for x in (-.18, -.09, 0, .09, .18)]
        q = [(-.22 * size, -.14 * size, .085 * size), (.22 * size, -.14 * size, .085 * size), (.22 * size, .14 * size, .085 * size), (-.22 * size, .14 * size, .085 * size)]; p.quad(*q, 'glow' if lit else 'glass', light=lit)
        p.far or p.pole([(-.3 * size, 0, -.02), (-.3 * size, -.26 * size, -.04), (.3 * size, -.26 * size, -.04), (.3 * size, 0, -.02)], .018, 'steel', 4)

def stripes(p, a, b, high, z, n=5, stuff=('white', 'orange'), out=.006):
    """Bands of paint on a face that looks towards z"""
    for i in range(1 if p.far else n):
        x0, x1 = a + (b - a) * i / (1 if p.far else n), a + (b - a) * (i + .5) / (1 if p.far else n); p.pane((x0, high[0], z + out), (x1, high[0], z + out), (x1 + .12, high[1], z + out), (x0 + .12, high[1], z + out), stuff[1], colour='#c99a35')

def deadzone_start(p):
    """Gate Seven: a bridge of steel over the closed road, on feet of cracked concrete"""
    x = CLEAR + .62
    for s in (-1, 1):
        p.board((s * x, -4.2, 0), (s * x, 1.15, 0), 1.0, .95, (0, 0, 1), 'concrete', chamfer=.06, seg=4); truss(p, (s * x, 1.1, 0), (s * x, 8.9, 0), .5, 9); stripes(p, s * x - .46, s * x + .34, (.35, .85), .48, 3)
        p.box((s * (x - .02), 1.2, 0), (.8, .09, .8), 'steel'); p.far or bolts(p, [(s * x + i, 1.27, j) for i in (-.33, .33) for j in (-.33, .33)], .035, (0, 1, 0))
        p.lathe((s * (x - .05), 3.1, .3), [(0, .0), (0, .13), (.05, .12), (.07, 0)], 'amber', 10, axis=(0, 0, 1), light=.45); p.far or p.pole([(s * (x + .3), 1.2, -.2), (s * (x + .3), 6.3, -.2)], .03, 'black', 4)
    for y in (6.42, 8.82): truss(p, (-x, y, 0), (x, y, 0), .4, 16)
    # Room for the name: 9 x 1.7 at 7.6
    p.box((0, 7.6, -.02), (9.3, 1.95, .07), 'black', colour='#1a2026'); [p.board((u, 6.5, -.1), (u, 8.75, -.1), .09, .08, (0, 0, 1), 'steel') for u in (-4.4, -1.5, 1.5, 4.4)]
    flood(p, (-5.35, 6.02, .2), 0, .75, 0.); flood(p, (5.35, 6.0, .2), 0, .9, 0.); p.far or rope(p, (5.0, 6.2, .1), (2.2, 6.2, .1), .55, .014, 7, 'rubber')
    # The boom that was driven through, and what is left of the house of the guards
    p.box((x + .05, .9, 1.1), (.34, 1.5, .34), 'paint'); p.pole([(x + .05, 1.6, 1.32), (x + .5, 3.6, 1.36)], .06, 'white', 6); p.far or p.pole([(x + .5, 3.6, 1.36), (x + .95, 3.5, 1.7)], .055, 'paint', 6)
    legs(p, x); [p.block((.5, 2.6, .5), (s * x, 2.2, 0)) for s in (-1, 1)]

def deadzone_checkpoint(p):
    """Two posts of a road sign that still stand, with amber glass for the lamps of who comes"""
    x = CLEAR + .36
    for s in (-1, 1):
        p.pole([(s * x, -3.4, 0), (s * x, 7.5, 0)], .1, 'steel', 8 if not p.far else 5); p.board((s * x, -1.2, 0), (s * x, .42, 0), .5, .5, (0, 0, 1), 'concrete', chamfer=.05, seg=2); p.pole([(s * (x + 1.15), -1.6, 0), (s * (x + .05), 4.6, 0)], .05, 'rusty', 5)
        p.lathe((s * x, 2.2, .1), [(0, .0), (.0, .17), (.05, .17), (.05, .14)], 'black', 12, axis=(0, 0, 1)); p.lathe((s * x, 2.2, .12), [(.02, .14), (.05, .09), (.06, 0)], 'amber', 12, axis=(0, 0, 1), light=.7); p.lathe((s * x, 2.2, -.1), [(0, .15), (.05, .09), (.06, 0)], 'amber', 8, axis=(0, 0, -1), light=.7)
        p.far or [p.box((s * x, y, 0), (.3, .07, .26), 'steel') for y in (6.0, 7.25)]
    for y in (5.98, 7.27): p.pole([(-x, y, 0), (x, y, 0)], .06, 'steel', 6)
    p.box((0, 6.62, -.02), (5.6, 1.26, .07), 'black', colour='#1a2026'); [p.board((u, 5.9, -.08), (u, 7.35, -.08), .08, .07, (0, 0, 1), 'steel') for u in (-2.2, 0, 2.2)]
    flood(p, (-3.35, 5.75, .18), 0, .8, .55, .8); p.far or rope(p, (-3.35, 5.85, .1), (-x, 5.4, .05), .2, .012, 5, 'rubber'); legs(p, x); [p.block((.25, 1.8, .25), (s * x, 1.4, 0)) for s in (-1, 1)]

def deadzone_headwall(p):
    """Where the stream should go below the road: a wall of concrete, a grate, and all the leaves of a wet autumn in front of it"""
    W = 1.28; p.box((0, .15, 0), (W * 2, 2.1, .34), 'concrete', chamfer=.03); p.box((0, 1.24, 0), (W * 2 + .16, .14, .5), 'concrete', chamfer=.03); [p.board((s * W, -.9, -.1), (s * (W + .35), -.9, -1.3), 1.9, .2, (0, 1, 0), 'concrete', seg=1) for s in (-1, 1)] if not p.far else None
    stripes(p, -W, W - .1, (.72, 1.1), .17, 6); stripes(p, -W, W - .1, (.72, 1.1), -.19, 1)
    with p.at(0, .0, -.17, turn=math.pi):
        p.lathe((0, -.1, 0), [(.0, .78), (.06, .74), (.06, .6), (-.6, .58)], 'concrete', 9 if p.far else 20, axis=(0, 0, 1)); p.far or [p.pole([(x, -.72, .09), (x, .55, .09)], .018, 'rusty', 4) for x in np.linspace(-.5, .5, 7)]
        r = np.random.default_rng(5)
        for i in range(2 if p.far else 12): a = r.uniform(-1.1, 1.1); p.stone((a, -.62 + r.uniform(0, .55) * (1 - abs(a) * .6), .3 + r.uniform(0, .5)), (r.uniform(.2, .42), r.uniform(.1, .2), r.uniform(.16, .3)), 'bark', detail=1 if not p.far else 0, look=p.look('bark', '#4a3524'))
        for i in range(0 if p.far else 9): a = r.uniform(-1.2, .9); y = r.uniform(-.5, .25); p.pole([(a, y, .3), (a + r.uniform(.4, 1.1), y + r.uniform(-.25, .35), .45 + r.uniform(0, .4))], r.uniform(.014, .04), 'bark', 4, wobble=.06)
    p.block((W + .05, 1.15, .2), (0, .15, 0))

def deadzone_lamp(p):
    """A mast of the road crew, still burning: a small engine in a frame, three legs, two heads"""
    for a in (.5, 2.6, 4.7): p.pole([(math.cos(a) * .82, -.5, math.sin(a) * .82), (math.cos(a) * .8, .02, math.sin(a) * .8), (0, 1.35, 0)], .03, 'steel', 5)
    p.pole([(0, .1, 0), (0, 2.6, 0)], .05, 'steel', 7); p.pole([(0, 2.5, 0), (0, 4.55, 0)], .034, 'steel', 6); p.far or [p.lathe((0, y, 0), [(-.05, 0), (-.05, .075), (.05, .075), (.05, 0)], 'black', 8) for y in (1.35, 2.58)]
    p.pole([(-.62, 4.52, 0), (.62, 4.52, 0)], .03, 'steel', 5); flood(p, (-.38, 4.45, .1), -.25, .8, 1., 1.05); flood(p, (.38, 4.45, .1), .25, .8, 1., 1.05)
    with p.at(-.25, 0, -.75, turn=.2):
        p.box((0, .33, 0), (.78, .46, .5), 'orange', colour='#b9812f'); p.box((0, .6, 0), (.6, .1, .4), 'black'); p.box((.22, .34, .26), (.24, .22, .03), 'black'); p.far or [p.pole([(x, -.06, z), (x, .7, z), (-x, .7, z), (-x, -.06, z)], .02, 'steel', 4) for x, z in ((.44, .29), (.44, -.29))]
        p.far or p.lathe((-.3, .62, .12), [(0, .04), (.22, .04), (.22, 0)], 'rusty', 7)
    if not p.far: coil(p, (.55, .05, -.5), .2, 3, 'rubber'); rope(p, (-.1, .5, -.5), (0, 2.4, -.05), .1, .012, 5, 'rubber'); p.lathe((-.25 + .22, .42, -.47), [(0, 0), (0, .03), (.02, .03), (.02, 0)], 'amber', 6, axis=(0, 0, 1), light=1.)
    p.block((.5, .45, .5), (-.1, .35, -.45)); p.block((.1, 2., .1), (0, 2., 0))

def deadzone_barrier(p):
    """A block of concrete that says: not this way"""
    q = [(-.3, -.35), (-.3, .1), (-.13, .42), (-.1, .86), (.1, .86), (.13, .42), (.3, .1), (.3, -.35)]
    P = np.array([[(x, y, z) for z, y in q] for x in np.linspace(-1.5, 1.5, 2 if p.far else 5)]); long = np.linspace(0, 1, len(q)); p.grid(P, np.stack([np.repeat(np.linspace(0, 2, len(P))[:, None], len(q), 1), np.repeat(long[None], len(P), 0)], -1), p.look('concrete'))
    [p.box((s * 1.5, .24, 0), (.03, 1.1, .24), 'concrete') for s in (-1, 1)]; stripes(p, -1.42, 1.3, (.5, .8), .115, 7); p.far or [p.pole([(x, .84, 0), (x, .96, 0), (x + .16, .96, 0), (x + .16, .84, 0)], .014, 'rusty', 4) for x in (-.8, .64)]
    p.box((1.05, .93, 0), (.16, .12, .14), 'black'); p.lathe((1.05, 1.08, -.03), [(0, .0), (0, .085), (.06, .08), (.07, 0)], 'amber', 9, axis=(0, 0, 1), light=.9); p.block((1.5, .6, .24), (0, .3, 0))

def deadzone_shelter(p):
    """A stop of a line that runs no more: a slab, three walls, a bench, the paper of the last timetable"""
    W, D, H = 2.3, 1.15, 2.5; p.box((0, -.35, .1), (W * 2 + .5, 1.0, D * 2 + .8), 'concrete', chamfer=.03); p.box((0, H / 2 + .1, -D), (W * 2, H, .14), 'concrete'); p.box((-W, H / 2 + .1, -.1), (.14, H, D * 1.9), 'concrete')
    p.board((W, .1, -D), (W, H + .1, -D), .14, .5, (0, 0, 1), 'concrete'); [p.pole([(W, .1, z), (W, H + .1, z)], .045, 'rusty', 6) for z in (-.3, .95)]; p.pole([(-W + .03, .1, .95), (-W + .03, H + .1, .95)], .045, 'rusty', 6)
    with p.at(0, H + .2, 0, pitch=.045, roll=.03): p.box((0, 0, .1), (W * 2 + .5, .14, D * 2 + .7), 'concrete', chamfer=.02); p.far or sheets(p, (-W - .2, .1, -D - .2), (W + .2, .1, -D - .2), (W + .2, .1, D + .4), (-W - .2, .1, D + .4), 'rust', mix=.7)
    [p.board((-1.7, .52, -.75 + k * .17), (1.2, .52, -.75 + k * .17), .14, .045, (0, 1, 0), 'paint', seg=1, colour='#3f5a4c') for k in range(1 if p.far else 3)]; [p.box((x, .28, -.6), (.1, .46, .42), 'concrete') for x in (-1.4, .9)]
    p.box((-.9, 1.62, -D + .09), (.72, .95, .03), 'steel'); p.pane((-1.2, 1.2, -D + .115), (-.6, 1.2, -D + .115), (-.6, 2.04, -D + .115), (-1.2, 2.04, -D + .115), 'paper', colour='#9c9580')
    if not p.far:
        p.text('PLATFORM 17', .17, (.72, 1.72, -D + .085), 'white', colour='#c9c6b8'); p.text('LAST SERVICE 23:40', .095, (.72, 1.48, -D + .085), 'white', colour='#a8a697')
        # The sign that came down, and what blew in
        with p.at(1.75, .16, 1.0, turn=.5, pitch=-.08): p.box((0, 0, 0), (.95, .03, .62), 'steel'); p.pane((-.42, .02, .26), (.42, .02, .26), (.42, .02, -.26), (-.42, .02, -.26), 'paint', colour='#2f4a63')
        r = np.random.default_rng(3); [p.stone((r.uniform(-2, 1.9), .16, r.uniform(-1, -.5) if i % 3 else r.uniform(-.5, .9)), (r.uniform(.1, .28), .045, r.uniform(.1, .2)), 'bark', detail=0, look=p.look('bark', '#5a3b22')) for i in range(11)]
        lantern(p, (-1.9, 2.1, .1), 1.1, light=0., hang=.3)
    p.block((W + .1, 1.35, .12), (0, 1.3, -D)); p.block((.1, 1.35, D), (-W, 1.3, -.1)); p.block((W + .2, .45, D + .35), (0, -.3, .1))

def deadzone_reflector(p):
    """A marker of the old road, bent by a plough or a tree. Its glass answers every lamp"""
    p.pole([(0, -.6, 0), (.01, .5, 0), (.09, 1.02, .03)], .045, 'white', 7 if not p.far else 4); p.board((.045, .68, .04), (.075, .86, .045), .1, .02, (0, 0, 1), 'amber', light=.6, seg=1); p.far or p.board((.025, .5, .03), (.04, .62, .035), .1, .012, (0, 0, 1), 'black', seg=1)

def deadzone_deadlamp(p):
    """A lamp of the old road. Its glass is out"""
    p.pole([(0, -.9, 0), (0, 4.6, 0), (.03, 6.6, .05)], .085, 'rusty', 7 if not p.far else 5); p.board((0, -.6, 0), (0, .34, 0), .42, .42, (0, 0, 1), 'concrete', chamfer=.04, seg=1); p.pole([(.03, 6.5, .05), (.03, 7.0, .5), (.03, 7.05, 1.7)], .05, 'rusty', 6 if not p.far else 4)
    with p.at(.03, 7.0, 1.95, pitch=.16): p.box((0, 0, 0), (.26, .13, .62), 'steel'); p.box((0, -.075, .03), (.19, .04, .46), 'glass')
    p.far or (p.box((0, .95, .09), (.17, .4, .03), 'black'), rope(p, (.02, 6.3, .05), (.3, 3.2, .3), .1, .012, 5, 'rubber')); p.block((.12, 3., .12), (0, 2.8, 0))

def deadzone_cone(p):
    p.box((0, .02, 0), (.4, .05, .4), 'black'); p.lathe((0, .04, 0), [(0, .15), (.22, .115), (.42, .08), (.68, .035), (.68, 0)], 'orange', 6 if p.far else 12, colour='#b3572b'); p.lathe((0, .04, 0), [(.3, .108), (.46, .083)], 'white', 6 if p.far else 12)

def deadzone_camp(p):
    """Last light: a sheet over two poles, one lamp, a case, something hot"""
    s, t = np.meshgrid(np.linspace(0, 1, 3 if p.far else 7), np.linspace(0, 1, 3 if p.far else 7)); q = np.stack([-2.3 + s * 2.9, 2.05 - t * 1.1 - .2 * np.sin(t * np.pi) * np.sin(s * np.pi) - .1 * np.sin(s * np.pi), -1.6 + t * 2.7], -1); p.cloth(q, 'olive', strip=1.4)
    for x, z, h in ((-2.3, -1.6, 2.05), (.6, -1.6, 2.05), (-2.3, 1.1, .95), (.6, 1.1, .95)): p.pole([(x, -.3, z), (x, h + .1, z)], .03, 'steel', 5); rope(p, (x, h, z), (x + (.55 if x > 0 else -.6), 0, z * 1.55), .0, .009, 1)
    seat(p, 'grey'); crate(p, (.95, 0, -1.25), (.72, .42, .45), .12, 'green'); can(p, (.35, 0, -1.5), .5); lantern(p, (-.85, 1.35, -.35), 1.2, hang=.35); p.far or (p.lathe((-1.3, .46, -.95), [(0, .05), (.2, .05), (.22, .03), (.27, .03), (.27, 0)], 'steel', 8), tyres(p, (1.7, 0, -.6), 2, .36))

def opening(p, x, y, w, h, z, deep, r, stuff, colour, lit=False, state=0., frame='#8a8b86', back=(.9, .1)):
    """A window in a wall: the sides of the hole, what is left of the frame and of the glass, the dark room behind"""
    a, b, c, d = (x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2); at = lambda q, k: (q[0], q[1], z - k); look = p.look(stuff, colour)
    for u, v, n in ((a, b, (0, 1, 0)), (b, c, (-1, 0, 0)), (c, d, (0, -1, 0)), (d, a, (1, 0, 0))): p.grid([[at(u, 0), at(v, 0)], [at(u, deep), at(v, deep)]], [[(0, 0), (1, 0)], [(0, 1), (1, 1)]], look, [n] * 4)
    room = ('#07090b', '#0c1013', '#05070a')[int(state * 9) % 3]
    if lit: p.pane(at(a, deep), at(b, deep), at(c, deep), at(d, deep), 'amber', colour='#d98a3a', light=.55)
    elif state < .14: p.pane(at(a, deep * .4), at(b, deep * .4), at(c, deep * .4), at(d, deep * .4), 'board', colour='#4c4238'); [p.board((x - w * .56, y + q * h, z + .03), (x + w * .56, y + q * h + r.uniform(-.1, .1), z + .03), .2, .03, (0, 0, 1), 'board', seg=1, colour='#6a5b49') for q in (-.3, .02, .31)]; return
    else: p.pane(at(a, deep), at(b, deep), at(c, deep), at(d, deep), 'black', colour=room)
    p.board((x - w / 2 - .08, a[1] - .03, z + .05), (x + w / 2 + .08, a[1] - .03, z + .05), .2, .07, (0, 1, 0), stuff, seg=1, colour='#7f7e78')
    if state > .9: return                           # Nothing left in it
    g = z - deep * .45; rod = lambda u, v, t=.06: p.board((*u, g), (*v, g), t, .06, (0, 0, 1), 'white' if p.r.random() < .5 else 'rusty', seg=1, colour=frame, ends=False, skip='b')
    rod(a, b); rod(b, c); rod(c, d); rod(d, a); m = x + w * (.0 if state < .6 else .16); state < .82 and rod((m, a[1]), (m, c[1])); cross = y + h * .2; state < .5 and rod((a[0], cross), (b[0], cross), .045)
    # Splinters stand in the corners of the frame, here and there a pane has stayed
    for side in (-1, 1):
        k = r.random(); e = x + side * w / 2; i = m; f = (lambda q: q) if side < 0 else (lambda q: q[::-1])
        if k < .3: p.pane(*f([(min(e, i), a[1], g), (max(e, i), a[1], g), (max(e, i), c[1], g), (min(e, i), c[1], g)][::1]), 'glass', colour='#2b363d') if side < 0 else p.pane((min(e, i), a[1], g), (max(e, i), a[1], g), (max(e, i), c[1], g), (min(e, i), c[1], g), 'glass', colour='#2b363d')
        elif k < .85:
            for _ in range(3):
                q, s_ = r.uniform(.15, .8), r.uniform(.12, .5); low = r.random() < .7; y0 = a[1] if low else c[1]; way = 1 if low else -1; u = e - side * w * .5 * q; tri = [(e, y0, g), (u, y0, g), (e - side * w * .06, y0 + way * h * s_, g)]; n = np.cross(np.subtract(tri[1], tri[0]), np.subtract(tri[2], tri[0]))[2]; tri = tri if n > 0 else [tri[1], tri[0], tri[2]]; p.pane(tri[0], tri[1], tri[2], tri[2], 'glass', colour='#3b4850')

def shell(p, W, H, D, floors, bays, side=3, stuff='concrete', colour='#73757a', lit=(), seed=3, low=1.6, balcony=(), ruin=.0, glass=1.5):
    """A house of concrete plates, its front at z = 0. Holes for the windows with broken frames in them, plates that have come off the floors behind, gutters, a roof with an edge and what stood on it"""
    r = np.random.default_rng(seed); h = H / floors; dark = '#56585b'
    if p.far:
        p.box((0, (H - low) / 2, -D / 2), (W, H + low, D), stuff, colour=colour); p.box((0, H + .12, -D / 2), (W + .3, .34, D + .3), stuff, colour='#5d5f63')
        for turn, wide, deep, n in ((0, W, 0, bays), (math.pi, W, D, bays), (math.pi / 2, D, W / 2, side), (-math.pi / 2, D, W / 2, side)):
            with p.at(0, 0, -D / 2, turn=turn):
                z = D / 2 if abs(math.cos(turn)) > .5 else W / 2; b = wide / n
                for j in range(floors):
                    for i in range(n):
                        x = -wide / 2 + b * (i + .5); y = h * (j + .56); w = min(glass, b * .62); t = h * .46; on = turn == 0 and (i, j) in lit
                        if not (turn == 0 and j == 0 and i == n // 2): p.pane((x - w / 2, y - t / 2, z + .03), (x + w / 2, y - t / 2, z + .03), (x + w / 2, y + t / 2, z + .03), (x - w / 2, y + t / 2, z + .03), 'amber' if on else 'black', colour='#d98a3a' if on else '#0b0f12', light=.55 if on else 0)
        for i, j in balcony: w = W / bays * .86; p.box((-W / 2 + W / bays * (i + .5), h * j + .55, .55), (w, 1, 1.1), 'rust', colour=('#4d6a6c', '#7a5a42', '#6a6d55')[(i + j) % 3])
        return p.block((W / 2, (H + low) / 2, D / 2), (0, (H - low) / 2, -D / 2))
    for turn, wide, deep, n in ((0, W, 0, bays), (math.pi, W, D, bays), (math.pi / 2, D, W / 2, side), (-math.pi / 2, D, W / 2, side)):
        with p.at(0, 0, -D / 2, turn=turn):
            z = D / 2 if abs(math.cos(turn)) > .5 else W / 2; b = wide / n; face = lambda x0, y0, x1, y1, tone: p.pane((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), stuff, look=tone)
            face(-wide / 2, -low, wide / 2, 0, p.look(stuff, '#55565a'))
            for j in range(floors):
                for i in range(n):
                    x = -wide / 2 + b * (i + .5); y = h * (j + .56); w = min(glass, b * .62); t = h * .46; k = r.random(); tone = p.look(stuff, colour, spread=.11); x0, x1, y0, y1 = x - b / 2, x + b / 2, h * j, h * (j + 1); door = turn == 0 and j == 0 and i == n // 2
                    if door: face(x0, y0, x1, y1, tone); continue
                    if ruin and turn == 0 and r.random() < ruin * .13 and (i, j) not in balcony and (i, j) not in lit:
                        # The plate is gone: one looks into the room, its floor and walls end in broken concrete and iron
                        q = 2.2; inside = p.look(stuff, '#4a4b4c'); p.pane((x0, y0, z - q), (x1, y0, z - q), (x1, y1, z - q), (x0, y1, z - q), 'black', colour='#0a0c0e')
                        for u, v, nn in (((x0, y0), (x1, y0), (0, 1, 0)), ((x1, y0), (x1, y1), (-1, 0, 0)), ((x1, y1), (x0, y1), (0, -1, 0)), ((x0, y1), (x0, y0), (1, 0, 0))): p.grid([[(*u, z), (*v, z)], [(*u, z - q), (*v, z - q)]], [[(0, 0), (1, 0)], [(0, 1), (1, 1)]], inside, [nn] * 4)
                        for _ in range(7): a = r.uniform(x0, x1); e = r.choice([y0 + .05, y1 - .05]); p.pole([(a, e, z - .2), (a + r.uniform(-.1, .1), e - r.uniform(0, .2), z + r.uniform(.1, .5)), (a + r.uniform(-.2, .2), e - r.uniform(.1, .7), z + r.uniform(.2, .7))], .012, 'rusty', 4, caps=False)
                        p.stone((r.uniform(x0 + .5, x1 - .5), y0 + .1, z - .5), (.5, .2, .4), 'concrete', detail=0, cut=3); continue
                    face(x0, y0, x - w / 2, y1, tone); face(x + w / 2, y0, x1, y1, tone); face(x - w / 2, y0, x + w / 2, y - t / 2, tone); face(x - w / 2, y + t / 2, x + w / 2, y1, tone); on = turn == 0 and (i, j) in lit
                    if abs(turn) == math.pi: p.pane((x - w / 2, y - t / 2, z - .02), (x + w / 2, y - t / 2, z - .02), (x + w / 2, y + t / 2, z - .02), (x - w / 2, y + t / 2, z - .02), 'black', colour='#0b0f12')
                    else: opening(p, x, y, w, t, z, .26, r, stuff, colour, on, k)
            # Joints between the plates, and gutters that have burst
            [p.box((-wide / 2 + b * i, H / 2, z + .012), (.1, H, .03), stuff, colour=dark, chamfer=0) for i in range(1, n)]; [p.box((0, h * j, z + .02), (wide, .11, .05), stuff, colour=dark, chamfer=0) for j in range(1, floors)]
            for s in ((-1, 1) if turn == 0 else ()): x = s * (wide / 2 - .22); cut = r.uniform(.1, .45) * H; p.pole([(x, H, z + .12), (x, cut + 1, z + .12), (x + r.uniform(-.1, .5), cut, z + .22)], .065, 'rusty', 7); [p.box((x, H * q, z + .09), (.2, .05, .16), 'rusty', chamfer=0) for q in (.55, .75, .95)]
    for s in (-1, 1): p.box((s * W / 2, H / 2 - .1, -.02), (.34, H + .2, .34), stuff, colour='#67696c', chamfer=.05)
    p.box((0, H + .14, -.1), (W + .36, .42, .5), stuff, colour='#63656a', chamfer=.05); p.box((0, H + .14, -D + .1), (W + .36, .42, .5), stuff, colour='#63656a', chamfer=.05); [p.box((s * (W / 2 - .07), H + .14, -D / 2), (.5, .42, D), stuff, colour='#63656a', chamfer=.05) for s in (-1, 1)]; p.quad((-W / 2, H + .05, -D), (W / 2, H + .05, -D), (W / 2, H + .05, 0), (-W / 2, H + .05, 0), 'black', colour='#24272a')
    if W > 10: p.box((W * .22, H + 1.1, -D * .55), (2.6, 2.2, 2.4), stuff, colour='#606265'); p.pole([(-W * .3, H, -D * .4), (-W * .3, H + 1.4, -D * .4)], .16, 'rusty', 8); p.lathe((-W * .3, H + 1.4, -D * .4), [(0, .3), (.12, .26), (.25, 0)], 'rusty', 9)
    p.box((0, .12, .02), (W + .2, .55, .2), 'stone', colour='#4d4c49', chamfer=.04)
    for i, j in balcony:
        x = -W / 2 + W / bays * (i + .5); w = W / bays * .86; y = h * j; gone = r.random(); paint = ('#4d6a6c', '#7a5a42', '#6a6d55')[(i + j) % 3]
        p.box((x, y + .06, .55), (w, .16, 1.15), stuff, colour='#66686c', chamfer=.03); [p.pole([(x + q * w / 2, y + .1, 1.08), (x + q * w / 2, y + 1.12, 1.08)], .025, 'rusty', 5) for q in (-1, -.33, .33, 1)]; p.pole([(x - w / 2, y + 1.1, 1.08), (x + w / 2, y + 1.1, 1.08)], .028, 'rusty', 5)
        for q in range(3):
            if q / 3 > gone - .35: a = x - w / 2 + w / 3 * (q + .5); lean = r.uniform(-.05, .12); p.board((a, y + .16, 1.11), (a + lean * .4, y + 1.04, 1.11 + lean), w / 3 - .04, .03, (0, 0, 1), 'rust', seg=1, colour=paint)
        for s in (-1, 1): p.board((x + s * w / 2, y + .62, .05), (x + s * w / 2, y + .62, 1.06), .86, .035, (1, 0, 0), 'rust', seg=1, colour=paint)
        r.random() < .5 and p.box((x + r.uniform(-.4, .4), y + .4, .5), (.5, .5, .4), 'board')
    for i in range(int(6 + ruin * 22)):      # What came down lies in front of it
        a = r.uniform(.15, 1.) ** 1.5; p.stone((r.uniform(-W / 2, W / 2), .02 + a * .1, r.uniform(.3, 2.8)), (a, a * .35, a * .7), 'concrete', detail=1, cut=5, look=p.look('concrete', '#6f6f6d'))
    p.block((W / 2, (H + low) / 2, D / 2), (0, (H - low) / 2, -D / 2))

def entrance(p, W, colour='#3c5a63', deep=1.6):
    """A porch with a door that stands open"""
    p.box((0, 2.75, deep / 2), (W, .2, deep), 'concrete'); [p.box((s * (W / 2 - .12), 1.3, deep - .15), (.2, 2.9, .2), 'concrete') for s in (-1, 1)]; p.pane((-.95, .1, .05), (.95, .1, .05), (.95, 2.3, .05), (-.95, 2.3, .05), 'black', colour='#0a0d10'); p.box((0, .02, deep / 2 + .2), (W + .3, .24, deep + .6), 'concrete')
    with p.at(-.95, 0, .06, turn=-1.1): p.box((.47, 1.2, 0), (.92, 2.2, .05), 'paint', colour=colour)

# The owner's own roadside kits, "Route 17" and "Rail and washout": their shapes, in scripts/deadzone-kit.npz, wear the surfaces that everything here
# shares. Their guard rail, the outlet of the blocked culvert and the bank of shale stayed out: the game has those with more detail
KIT = {'Rust': ('rust', None), 'Concrete': ('concrete', '#77797a'), 'Gunmetal': ('black', '#33393c'), 'Ochre': ('yellow', '#a9702a'), 'Amber': ('amber', None), 'Porcelain': ('white', '#a9a697'), 'Dark inset': ('ink', '#0b0e10'), 'Timber': ('board', '#6a4a33'), 'Enamel': ('paint', '#2c5a5a'),
    'C': ('concrete', '#7a7b78'), 'R': ('rust', None), 'D': ('steel', '#3c4c50'), 'Y': ('paint', '#b07c26'), 'G': ('paint', '#2f5353'), 'F': ('rock', '#2c2f31'), 'S': ('ink', '#10161b'), 'W': ('white', '#a8a594'), 'H': ('concrete', '#565b60'), 'T': ('board', '#64493a'), 'L': ('rock', '#4b4d48'), 'O': ('paint', '#7c2f20'), 'K': ('ink', '#15181a'), 'Q': ('glass', '#16242b'), 'A': ('amber', None), 'P': ('white', '#c9c3ab')}
def kit(p, name, change=None, dim=1., leave=None):
    """Every loose piece has one look. Seen from far the small ones are left out"""
    z = np.load(f'{os.path.dirname(os.path.abspath(__file__))}/deadzone-kit.npz'); P, N, K, M = (z[f'{name}.{k}'] for k in 'PNKM'); P = P.astype(float); N = N / 127.
    for k in np.unique(K):
        at = K == k; stuff, colour = KIT[M[at][0]]; q = P[at]; size = np.ptp(q.reshape(-1, 3), axis=0)
        if p.far and (np.sort(size)[1] < .1 or M[at][0] == 'Dark inset' and size.max() < .6): continue
        if leave is not None and leave(q.reshape(-1, 3), size, M[at][0]): continue
        a, b = np.argsort(-size)[:2]; uv = np.stack([q[..., a], (q[..., b] - q[..., b].min()) / max(size[b], 1e-6)], -1); look = p.look(stuff, colour, light=dim if stuff == 'amber' else 0, spread=.07)
        if change is not None: q = change(q, size, M[at][0])
        if p.far and len(q) > 12: q, n, uv = plank(q)
        else: n = N[at]
        p.soup(q, n, uv, look)
def plank(q):
    """What is left of a piece from far: a box that lies as it does"""
    v = np.unique(q.reshape(-1, 3).round(4), axis=0); middle = v.mean(0); axes = np.eye(3) if min(np.ptp(v, axis=0)) < .25 * max(np.ptp(v, axis=0)) and (np.ptp(v, axis=0) < .12).sum() else np.linalg.svd(v - middle, full_matrices=False)[2]
    if np.linalg.det(axes) < 0: axes = np.stack([axes[0], axes[1], -axes[2]])
    w = (v - middle) @ axes.T; a, b = w.min(0), w.max(0); out, normals, uv = [], [], []
    for k in range(3):
        i, j = (k + 1) % 3, (k + 2) % 3
        for s in (0, 1):
            c = np.zeros((4, 3)); c[:, k] = (a, b)[s][k]; c[:, i] = [a[i], b[i], b[i], a[i]]; c[:, j] = [a[j], a[j], b[j], b[j]]
            if not s: c = c[::-1]
            n = axes[k] * (2 * s - 1); g = c @ axes + middle; t = c[:, [i, j]]
            for tri in ((0, 1, 2), (0, 2, 3)): out.append(g[list(tri)]); normals.append([n] * 3); uv.append(t[list(tri)])
    return np.array(out), np.array(normals), np.array(uv)
def deadzone_busstop(p):
    """A stop of line 17 out in the wood: corrugated iron and a bench"""
    kit(p, 'Route17_Shelter', lambda q, size, what: np.where((q[..., 1:2] < .03) & (what == 'Concrete'), q * (1, 0, 1) - (0, .6, 0), q), .8); p.block((2.3, 1.2, .1), (0, 1.3, -.82)); p.block((2.48, .38, 1.), (0, -.22, 0))
def deadzone_signal(p):
    """A signal of the railway that still shows amber"""
    kit(p, 'Signal_17', lambda q, size, what: np.where(q[..., 1:2] < .02, q - (0, .5, 0), q)); p.block((.34, .5, .31), (0, 0, 0)); p.block((.1, 1.7, .1), (0, 2.1, 0))
def deadzone_pump(p):
    """The cabinet of a pump that lost against the water"""
    kit(p, 'Pump_Cabinet', lambda q, size, what: np.where(q[..., 1:2] < .02, q - (0, .4, 0), q)); p.block((.62, 1.1, .4), (0, .8, 0))
def deadzone_outlet(p):
    """Where the rain of a whole quarter comes out: a head wall with a broken grate"""
    kit(p, 'Culvert_Outlet', lambda q, size, what: np.where(q[..., 1:2] < .02, q - (0, 1.2, 0), q)); p.block((2.2, 1.6, .5), (0, .7, -.3))
SPAN = 2.95         # So much further out than in the kit stands each foot of the bridge: the road is wider
def deadzone_pipes(p):
    """Two pipes over the road, five metres above it. Only what lies between the feet is longer, and the sign is as it was"""
    def change(q, size, what):
        x = q[..., 0]; small = np.abs(x).max() < .9 and size[1] < .6; k = 1 + SPAN / 3.27; q = q.copy()
        if not small: q[..., 0] = np.where(np.abs(x) < 3.27, x * k, x + np.sign(x) * SPAN)
        return np.where(q[..., 1:2] < .02, q - (0, 1.1, 0), q)
    kit(p, 'Pipe_Overpass', change)
    for s in (-1, 1): p.block((.36, 3.4, .95), (s * (4.25 + SPAN), 2.6, 0))

RAILS = 9.28 - 3.82         # The line of the game lies so much higher than that of the kit
def deadzone_railbreak(p):
    """Where the line ends: bent rails, sleepers that hang on them, a cable"""
    kit(p, 'RailBreak', lambda q, size, what: q + (0, RAILS, 0))
def deadzone_drainwall(p):
    """Six metres of the canal: concrete, drains, a rail on top"""
    kit(p, 'DrainWall_6m', lambda q, size, what: np.where(q[..., 1:2] < .03, q - (0, .8, 0), q)); p.block((3, 1.4, .36), (0, .7, 0))
def deadzone_shoulder(p):
    """The edge of the road where the water took the ground"""
    kit(p, 'UndercutShoulder')
def deadzone_shoulder2(p): kit(p, 'ShoulderStraight')
def deadzone_luggage(p):
    """Two cases and a bag that somebody left at the stop"""
    kit(p, 'EvacuationLuggage')
def deadzone_depot(p):
    """Hall 07 of the works: a front of steel windows, a roof in two waves, half of its glass gone"""
    W, H, D = 8., 7.1, 10.; shell(p, W * 2, H, D, 2, 6, 4, 'concrete', '#5d6064', seed=41, glass=1.9, ruin=.4)
    for s in (-1, 1): kit(p, 'MillFacade_8m', lambda q, size, what: q + (s * W / 2, 0, .74), leave=(lambda q, size, what: s > 0 and (what in 'GP' or q[:, 0].max() < -3. and q[:, 2].max() > .2)))
    for s in (-1, 1):
        for z in (-9.4, -5.): p.board((s * W - .1 * s, H + .1, z), (s * W - .1 * s, H + 2.1, z + 2.1), .2, .2, (1, 0, 0), 'rusty', seg=1); p.board((s * W - .1 * s, H + 2.1, z + 2.1), (s * W - .1 * s, H + .1, z + 4.2), .2, .2, (1, 0, 0), 'rusty', seg=1)
    for z in (-9.4, -5.): sheets(p, (-W, H + .15, z), (W, H + .15, z), (W, H + 2.15, z + 2.1), (-W, H + 2.15, z + 2.1), 'rust', mix=.6); sheets(p, (-W, H + .15, z + 4.2), (W * .35, H + .15, z + 4.2), (W * .35, H + 2.15, z + 2.1), (-W, H + 2.15, z + 2.1), 'rust', mix=.75)
    with p.at(0, 4.65, 1.5): p.box((0, .1, -.42), (.08, .08, .9), 'rusty'); p.lathe((0, 0, 0), [(.12, 0), (.1, .1), (-.06, .3), (-.08, .3)], 'steel', 12, colour='#54565a'); p.lathe((0, -.05, 0), [(-.05, 0), (-.03, .18), (.02, .2)], 'amber', 9, light=1.)

def deadzone_rail(p, kind):
    """Four metres of guard rail: posts of steel, a beam with two waves, rust where the paint went. The second kind was hit once"""
    r = p.r; bent = kind == 1; n = 3 if p.far else 9; x = np.linspace(-2, 2, n); push = (-.42 * np.exp(-((x - .3) / .8) ** 2) if bent else x * 0); drop = (-.16 * np.exp(-((x - .3) / .9) ** 2) if bent else x * 0)
    prof = [(-.16, .0), (-.11, .06), (-.05, .06), (0, .0), (.05, .06), (.11, .06), (.16, .0)] if not p.far else [(-.16, .03), (.16, .03)]
    P = np.array([[(a, .62 + y + d, z + q) for y, z in prof] for a, q, d in zip(x, push, drop)]); uv = np.stack([np.repeat(x[:, None], len(prof), 1), np.repeat(np.linspace(0, 1, len(prof))[None], n, 0)], -1)
    p.grid(P, uv, p.look('steel', '#8b8d8c')); p.grid(P[::-1] - (0, 0, .014), uv, p.look('rusty', '#6b4a36'))
    for a in (-1., 1.):
        i = int(np.argmin(abs(x - a))); p.board((a, -.7, -.1 + push[i] * .6), (a + (.03 if bent else 0), .84 + drop[i], -.1 + push[i]), .11, .13, (0, 0, 1), 'rusty', seg=1, colour='#7a6455'); p.far or p.box((a, .62 + drop[i], -.03 + push[i]), (.1, .26, .1), 'rusty')
    p.far or (p.pane((-1.06, .6, .075), (-.94, .6, .075), (-.94, .7, .075), (-1.06, .7, .075), 'amber', light=.5), [p.pane((u, .48, .066 + push[int(np.argmin(abs(x - u)))]), (u + w, .48, .066 + push[int(np.argmin(abs(x - u)))]), (u + w * .8, .74, .066 + push[int(np.argmin(abs(x - u)))]), (u + .1, .74, .066 + push[int(np.argmin(abs(x - u)))]), 'rusty', colour='#74452c') for u, w in ((-1.7, .5), (.5, .7), (1.4, .35))])
    p.block((2, .42, .12), (0, .42, -.05))
def deadzone_rail_a(p): deadzone_rail(p, 0)
def deadzone_rail_b(p): deadzone_rail(p, 1)

def street(p, lit):
    """A lamp of the old road on a bent arm. In some of them a search party has hung a light"""
    n = 5 if p.far else 9; p.board((0, -.9, 0), (0, .5, 0), .42, .42, (0, 0, 1), 'concrete', chamfer=.05, seg=1); p.pole([(0, .3, 0), (0, 1.4, 0)], .1, 'rusty', n); arc = [(0, 1.3, 0), (0, 5.6, 0)] + [(0, 5.6 + 1.25 * math.sin(a), 1.7 * (1 - math.cos(a))) for a in np.linspace(.25, 1.45, 3 if p.far else 7)]; p.pole(arc, .062, 'rusty', n, colour='#5e5048')
    with p.at(0, 6.82, 1.78, pitch=.12):
        p.lathe((0, 0, 0), [(.16, 0), (.15, .1), (.05, .2), (-.03, .36), (-.05, .36), (-.02, .2)], 'steel', 8 if p.far else 14, colour='#54565a'); p.lathe((0, -.02, 0), [(-.06, .0), (-.04, .2), (.0, .22)], 'amber' if lit else 'glass', 6 if p.far else 10, light=1. if lit else 0, axis=(0, -1, 0))
    if not p.far: p.box((0, 1.1, .11), (.18, .42, .04), 'black'); rope(p, (0, 5.5, .05), (.02, 1.3, .1), .12, .01, 6, 'rubber'); lit and p.box((0, 1.75, .14), (.3, .24, .18), 'orange', colour='#b5752b')
    p.block((.13, 3, .13), (0, 2.8, 0))
def deadzone_streetlamp(p): street(p, True)
def deadzone_streetdead(p): street(p, False)

def deadzone_streetdash(p):
    """Three metres of the line in the middle of the road, worn"""
    r = p.r
    for i in range(1 if p.far else 4):
        a, b = (-1.5, 1.5) if p.far else (-1.5 + i * .75, -1.5 + i * .75 + r.uniform(.5, .74)); p.pane((a, .0, .08), (b, .0, .08), (b - r.uniform(0, .06), .0, -.08), (a + r.uniform(0, .05), .0, -.08), 'white', colour='#c6cac6')

def slab(p, seed, n=5):
    """What is left of the road beside it: plates that have slid over one another, their broken edge pale, iron sticking out"""
    r = np.random.default_rng(seed)
    for i in range(3 if p.far else n):
        w, d = r.uniform(.8, 1.7), r.uniform(.6, 1.2); m = 7; a = np.sort(r.uniform(0, 2 * np.pi, m)); q = np.stack([np.cos(a) * w * r.uniform(.75, 1, m), np.zeros(m), np.sin(a) * d * r.uniform(.75, 1, m)], -1)
        with p.at(r.uniform(-1.3, 1.3), .06 + i * .13, r.uniform(-.5, .5), turn=r.uniform(0, 6.28), pitch=r.uniform(-.34, .34), roll=r.uniform(-.34, .34)):
            t = .17; top = q + (0, t, 0); mid = np.zeros_like(q) + top.mean(0); k = list(range(m)) + [0]
            uv = lambda s: np.stack([np.stack([q[k, 0], np.full(m + 1, .1)], -1), np.stack([q[k, 0] * .2, np.full(m + 1, .9)], -1)]) * s
            p.grid(np.stack([top[k], mid[k]]), uv(1), p.look('mud', '#3e4246'), to=(0, 1, 0)); p.grid(np.stack([q[k] * (.96, 1, .96), top[k]]), uv(.6), p.look('rock', '#77736b'), to=None)
            for j in range(0 if p.far else 2): a_ = r.uniform(0, 6.28); e = V(math.cos(a_) * w * .9, .08, math.sin(a_) * d * .9); p.pole([tuple(e * (.7, 1, .7)), tuple(e * 1.25 + V(0, r.uniform(-.05, .1), 0)), tuple(e * 1.45 + V(0, r.uniform(-.2, .25), 0))], .012, 'rusty', 4)
def deadzone_slab_a(p): slab(p, 3)
def deadzone_slab_b(p): slab(p, 8, 6)
def deadzone_slab_c(p): slab(p, 21, 4)

def deadzone_signal(p):
    """A signal of the railway that still shows amber"""
    kit(p, 'Signal_17', lambda q, size, what: np.where(q[..., 1:2] < .02, q - (0, .5, 0), q)); p.block((.34, .5, .31), (0, 0, 0)); p.block((.1, 1.7, .1), (0, 2.1, 0))
def deadzone_pump(p):
    """The cabinet of a pump that lost against the water"""
    kit(p, 'Pump_Cabinet', lambda q, size, what: np.where(q[..., 1:2] < .02, q - (0, .4, 0), q)); p.block((.62, 1.1, .4), (0, .8, 0))
def deadzone_outlet(p):
    """Where the rain of a whole quarter comes out: a head wall with a broken grate"""
    kit(p, 'Culvert_Outlet', lambda q, size, what: np.where(q[..., 1:2] < .02, q - (0, 1.2, 0), q)); p.block((2.2, 1.6, .5), (0, .7, -.3))
SPAN = 2.95         # So much further out than in the kit stands each foot of the bridge: the road is wider
def deadzone_pipes(p):
    """Two pipes over the road, five metres above it. Only what lies between the feet is longer, and the sign is as it was"""
    def change(q, size, what):
        x = q[..., 0]; small = np.abs(x).max() < .9 and size[1] < .6; k = 1 + SPAN / 3.27; q = q.copy()
        if not small: q[..., 0] = np.where(np.abs(x) < 3.27, x * k, x + np.sign(x) * SPAN)
        return np.where(q[..., 1:2] < .02, q - (0, 1.1, 0), q)
    kit(p, 'Pipe_Overpass', change)
    for s in (-1, 1): p.block((.36, 3.4, .95), (s * (4.25 + SPAN), 2.6, 0))

RAILS = 9.28 - 3.82         # The line of the game lies so much higher than that of the kit
def deadzone_railbreak(p):
    """Where the line ends: bent rails, sleepers that hang on them, a cable"""
    kit(p, 'RailBreak', lambda q, size, what: q + (0, RAILS, 0))
def deadzone_drainwall(p):
    """Six metres of the canal: concrete, drains, a rail on top"""
    kit(p, 'DrainWall_6m', lambda q, size, what: np.where(q[..., 1:2] < .03, q - (0, .8, 0), q)); p.block((3, 1.4, .36), (0, .7, 0))
def deadzone_shoulder(p):
    """The edge of the road where the water took the ground"""
    kit(p, 'UndercutShoulder')
def deadzone_shoulder2(p): kit(p, 'ShoulderStraight')
def deadzone_luggage(p):
    """Two cases and a bag that somebody left at the stop"""
    kit(p, 'EvacuationLuggage')
def deadzone_depot(p):
    """Hall 07 of the works: a front of steel windows, a roof in two waves, half of its glass gone"""
    W, H, D = 8., 7.1, 10.; shell(p, W * 2, H, D, 2, 6, 4, 'concrete', '#5d6064', seed=41, glass=1.9, ruin=.4)
    for s in (-1, 1): kit(p, 'MillFacade_8m', lambda q, size, what: q + (s * W / 2, 0, .74), leave=(lambda q, size, what: s > 0 and (what in 'GP' or q[:, 0].max() < -3. and q[:, 2].max() > .2)))
    for s in (-1, 1):
        for z in (-9.4, -5.): p.board((s * W - .1 * s, H + .1, z), (s * W - .1 * s, H + 2.1, z + 2.1), .2, .2, (1, 0, 0), 'rusty', seg=1); p.board((s * W - .1 * s, H + 2.1, z + 2.1), (s * W - .1 * s, H + .1, z + 4.2), .2, .2, (1, 0, 0), 'rusty', seg=1)
    for z in (-9.4, -5.): sheets(p, (-W, H + .15, z), (W, H + .15, z), (W, H + 2.15, z + 2.1), (-W, H + 2.15, z + 2.1), 'rust', mix=.6); sheets(p, (-W, H + .15, z + 4.2), (W * .35, H + .15, z + 4.2), (W * .35, H + 2.15, z + 2.1), (-W, H + 2.15, z + 2.1), 'rust', mix=.75)
    with p.at(0, 4.65, 1.5): p.box((0, .1, -.42), (.08, .08, .9), 'rusty'); p.lathe((0, 0, 0), [(.12, 0), (.1, .1), (-.06, .3), (-.08, .3)], 'steel', 12, colour='#54565a'); p.lathe((0, -.05, 0), [(-.05, 0), (-.03, .18), (.02, .2)], 'amber', 9, light=1.)

def deadzone_rail(p, kind):
    """Four metres of guard rail: posts of steel, a beam with two waves, rust where the paint went. The second kind was hit once"""
    r = p.r; bent = kind == 1; n = 3 if p.far else 9; x = np.linspace(-2, 2, n); push = (-.42 * np.exp(-((x - .3) / .8) ** 2) if bent else x * 0); drop = (-.16 * np.exp(-((x - .3) / .9) ** 2) if bent else x * 0)
    prof = [(-.16, .0), (-.11, .06), (-.05, .06), (0, .0), (.05, .06), (.11, .06), (.16, .0)] if not p.far else [(-.16, .03), (.16, .03)]
    P = np.array([[(a, .62 + y + d, z + q) for y, z in prof] for a, q, d in zip(x, push, drop)]); uv = np.stack([np.repeat(x[:, None], len(prof), 1), np.repeat(np.linspace(0, 1, len(prof))[None], n, 0)], -1)
    p.grid(P, uv, p.look('steel', '#8b8d8c')); p.grid(P[::-1] - (0, 0, .014), uv, p.look('rusty', '#6b4a36'))
    for a in (-1., 1.):
        i = int(np.argmin(abs(x - a))); p.board((a, -.7, -.1 + push[i] * .6), (a + (.03 if bent else 0), .84 + drop[i], -.1 + push[i]), .11, .13, (0, 0, 1), 'rusty', seg=1, colour='#7a6455'); p.far or p.box((a, .62 + drop[i], -.03 + push[i]), (.1, .26, .1), 'rusty')
    p.far or (p.pane((-1.06, .6, .075), (-.94, .6, .075), (-.94, .7, .075), (-1.06, .7, .075), 'amber', light=.5), [p.pane((u, .48, .066 + push[int(np.argmin(abs(x - u)))]), (u + w, .48, .066 + push[int(np.argmin(abs(x - u)))]), (u + w * .8, .74, .066 + push[int(np.argmin(abs(x - u)))]), (u + .1, .74, .066 + push[int(np.argmin(abs(x - u)))]), 'rusty', colour='#74452c') for u, w in ((-1.7, .5), (.5, .7), (1.4, .35))])
    p.block((2, .42, .12), (0, .42, -.05))
def deadzone_rail_a(p): deadzone_rail(p, 0)
def deadzone_rail_b(p): deadzone_rail(p, 1)

def street(p, lit):
    """A lamp of the old road on a bent arm. In some of them a search party has hung a light"""
    n = 5 if p.far else 9; p.board((0, -.9, 0), (0, .5, 0), .42, .42, (0, 0, 1), 'concrete', chamfer=.05, seg=1); p.pole([(0, .3, 0), (0, 1.4, 0)], .1, 'rusty', n); arc = [(0, 1.3, 0), (0, 5.6, 0)] + [(0, 5.6 + 1.25 * math.sin(a), 1.7 * (1 - math.cos(a))) for a in np.linspace(.25, 1.45, 3 if p.far else 7)]; p.pole(arc, .062, 'rusty', n, colour='#5e5048')
    with p.at(0, 6.82, 1.78, pitch=.12):
        p.lathe((0, 0, 0), [(.16, 0), (.15, .1), (.05, .2), (-.03, .36), (-.05, .36), (-.02, .2)], 'steel', 8 if p.far else 14, colour='#54565a'); p.lathe((0, -.02, 0), [(-.06, .0), (-.04, .2), (.0, .22)], 'amber' if lit else 'glass', 6 if p.far else 10, light=1. if lit else 0, axis=(0, -1, 0))
    if not p.far: p.box((0, 1.1, .11), (.18, .42, .04), 'black'); rope(p, (0, 5.5, .05), (.02, 1.3, .1), .12, .01, 6, 'rubber'); lit and p.box((0, 1.75, .14), (.3, .24, .18), 'orange', colour='#b5752b')
    p.block((.13, 3, .13), (0, 2.8, 0))
def deadzone_streetlamp(p): street(p, True)
def deadzone_streetdead(p): street(p, False)

def deadzone_streetdash(p):
    """Three metres of the line in the middle of the road, worn"""
    r = p.r
    for i in range(1 if p.far else 4):
        a, b = (-1.5, 1.5) if p.far else (-1.5 + i * .75, -1.5 + i * .75 + r.uniform(.5, .74)); p.pane((a, .0, .08), (b, .0, .08), (b - r.uniform(0, .06), .0, -.08), (a + r.uniform(0, .05), .0, -.08), 'white', colour='#c6cac6')

def slab(p, seed, n=5):
    """What is left of the road beside it: plates that have slid over one another, their broken edge pale, iron sticking out"""
    r = np.random.default_rng(seed)
    for i in range(3 if p.far else n):
        w, d = r.uniform(.8, 1.7), r.uniform(.6, 1.2); m = 7; a = np.sort(r.uniform(0, 2 * np.pi, m)); q = np.stack([np.cos(a) * w * r.uniform(.75, 1, m), np.zeros(m), np.sin(a) * d * r.uniform(.75, 1, m)], -1)
        with p.at(r.uniform(-1.3, 1.3), .06 + i * .13, r.uniform(-.5, .5), turn=r.uniform(0, 6.28), pitch=r.uniform(-.34, .34), roll=r.uniform(-.34, .34)):
            t = .17; top = q + (0, t, 0); mid = np.zeros_like(q) + top.mean(0); k = list(range(m)) + [0]
            uv = lambda s: np.stack([np.stack([q[k, 0], np.full(m + 1, .1)], -1), np.stack([q[k, 0] * .2, np.full(m + 1, .9)], -1)]) * s
            p.grid(np.stack([top[k], mid[k]]), uv(1), p.look('mud', '#3e4246'), to=(0, 1, 0)); p.grid(np.stack([q[k] * (.96, 1, .96), top[k]]), uv(.6), p.look('rock', '#77736b'), to=None)
            for j in range(0 if p.far else 2): a_ = r.uniform(0, 6.28); e = V(math.cos(a_) * w * .9, .08, math.sin(a_) * d * .9); p.pole([tuple(e * (.7, 1, .7)), tuple(e * 1.25 + V(0, r.uniform(-.05, .1), 0)), tuple(e * 1.45 + V(0, r.uniform(-.2, .25), 0))], .012, 'rusty', 4)
def deadzone_slab_a(p): slab(p, 3)
def deadzone_slab_b(p): slab(p, 8, 6)
def deadzone_slab_c(p): slab(p, 21, 4)

def deadzone_rockfall(p):
    """Slabs as big as a car that came down the cliff and lean on each other, in front of them what broke off. The road is at +z"""
    for n, (x, y, z, size, yaw, pitch, roll) in enumerate((
        (-1.7, 1.7, -.35, (1.15, 2.3, .6), .3, -.42, .3), (.5, 1.5, -.5, (1.35, 2.5, .7), -.2, -.5, -.24), (2.3, .9, -.1, (1.4, 1.05, .85), .5, .12, .25),
        (-.5, -.1, .5, (1.1, .6, .6), -.4, .1, -.12), (3.6, -.05, .2, (.8, .65, .6), .9, -.2, .1), (-3.3, .5, .1, (.95, .75, .65), -.7, .1, .3))):
        with p.at(x, y, z, yaw, pitch, roll): p.stone((0, 0, 0), size, 'rock', look=p.look('rock', '#66686a'), seed=90 + n * 7, detail=2, cut=14)
    p.block((1.9, 1.7, .6), (-.6, 1.5, -.4)); p.block((1.3, .85, .7), (2.3, .85, -.1)); p.block((.9, .5, .5), (-.5, .12, .55)); p.block((.7, .5, .5), (3.6, .15, .25)); p.block((.8, .6, .55), (-3.3, .5, .1))
    if p.far: return
    r = np.random.default_rng(8)
    for n in range(17):
        a = r.uniform(.12, .34); x = r.uniform(-3.6, 3.6); z = r.uniform(.5, 1.5) - abs(x) * .12
        with p.at(x, a * .2 - .5 - (z - .5) * .75, z, r.uniform(0, 6)): p.stone((0, 0, 0), (a * 1.3, a * .7, a), 'rock', look=p.look('rock', '#66686a'), seed=300 + n, detail=1, cut=6)

def deadzone_sign(p):
    """The yellow triangle on a bent post"""
    p.pole([(0, -.6, 0), (.02, 1.2, 0), (.12, 2.3, .02)], .035, 'rusty', 5)
    with p.at(.1, 2.0, .05, roll=-.09):
        A = lambda s, z: [(-.52 * s, -.3 * s, z), (.52 * s, -.3 * s, z), (0, .6 * s, z)]; a, b, c = A(1, 0); p.pane(a, b, c, c, 'black', colour='#15130f'); a, b, c = A(.86, .008); p.pane(a, b, c, c, 'white', colour='#c8951f'); p.pane((.52, -.3, -.01), (-.52, -.3, -.01), (0, .6, -.01), (0, .6, -.01), 'steel')
        for i in range(3): t = math.pi / 2 + math.pi + i * 2 * math.pi / 3; u = [(.06 * math.cos(t + s), .06 * math.sin(t + s), .016) for s in (-.5, .5)]; v = [(.25 * math.cos(t + s), .25 * math.sin(t + s), .016) for s in (.5, -.5)]; p.pane(u[0], v[1], v[0], u[1], 'black', colour='#15130f')
        p.lathe((0, 0, .014), [(0, .035), (.003, .0)], 'black', 8, axis=(0, 0, 1))

def deadzone_eye(p):
    """An eye to pull from, in a block of the old bridge works: yellow bands say that it holds"""
    p.box((0, .55, -.35), (1.5, 2.1, .8), 'concrete', chamfer=.08); p.box((0, .9, .06), (1.5, .09, .03), 'white', colour='#c8951f'); p.box((0, .3, .06), (1.5, .09, .03), 'white', colour='#c8951f'); p.box((0, .62, .07), (.5, .44, .05), 'rusty'); p.far or bolts(p, [(s * .18, .62 + t * .15, .1) for s in (-1, 1) for t in (-1, 1)], .035)
    a = np.linspace(-.3, math.pi + .3, 5 if p.far else 11); p.pole([(.13 * math.cos(t), .5 - .17 * math.sin(t), .2) for t in a], .035, 'steel', 7); p.pole([(-.17, .58, .2), (.17, .58, .2)], .03, 'steel', 6); p.box((0, .6, .14), (.12, .14, .14), 'steel'); p.block((.75, 1.05, .4), (0, .55, -.35))

def deadzone_booth(p):
    """The house of the guards at the gate: windows out, bands of yellow and black, one lamp under the roof"""
    W, D = 2.9, 2.3; p.box((0, .35, 0), (W, 1.9, D), 'concrete', chamfer=.03); p.box((0, 2.85, 0), (W + .9, .22, D + .9), 'concrete', chamfer=.03); p.box((0, 2.68, 0), (W + .6, .12, D + .6), 'rust')
    for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1), (0, 1)): p.box((x * (W / 2 - .09), 2.0, z * (D / 2 - .09)), (.18, 1.5, .18), 'concrete')
    p.pane((-W / 2 + .1, 1.3, -D / 2 + .1), (W / 2 - .1, 1.3, -D / 2 + .1), (W / 2 - .1, 2.7, -D / 2 + .1), (-W / 2 + .1, 2.7, -D / 2 + .1), 'plaster', colour='#4b4a44'); stripes(p, -W / 2, W / 2 - .15, (.35, .95), D / 2, 7)
    if not p.far:
        for s in (-1, 1): x = s * W / 4; p.pane((x - .55, 1.3, D / 2 - .05), (x - .05, 1.3, D / 2 - .05), (x - .3, 1.9, D / 2 - .05), (x - .55, 2.3, D / 2 - .05), 'glass', colour='#3e4a52'); p.box((x, 1.32, D / 2), (1.2, .06, .12), 'steel')
        p.box((.3, 1.5, -.5), (1.3, .08, .7), 'board'); p.box((.5, 1.75, -.6), (.4, .4, .3), 'black'); can(p, (-.7, 1.3, -.6), .4); p.box((1.2, 2.2, -.9), (.5, .7, .04), 'paper', colour='#8f8872')
    flood(p, (0, 2.62, D / 2 + .35), 0, .9, 1., .8); p.block((W / 2, 1.4, D / 2), (0, 1.2, 0))

def coach(p, L, colour='#a59e8c', band='#7d2c25', glass=True, seed=5):
    """A bus that has stood for sixteen years: flat tyres, windows gone, rust along the sills"""
    r = np.random.default_rng(seed); W, H = 1.25, 2.95; n = 3 if p.far else 7; prof = [(-W, .45), (-W, 1.45), (-W + .03, 2.45), (-W + .22, 2.82), (-.5, H), (.5, H), (W - .22, 2.82), (W - .03, 2.45), (W, 1.45), (W, .45)]; xs = np.linspace(-L / 2, L / 2, n); P = np.array([[(x, y, z) for z, y in prof] for x in xs]); arc = np.linspace(0, 3, len(prof)); uv = np.stack([np.repeat(xs[:, None], len(prof), 1), np.repeat(arc[None], n, 0)], -1); p.grid(P, uv, p.look('steel', colour), to=(0, 1, 0))
    for s in (-1, 1):
        q = P[0 if s < 0 else -1]; [p.pane(*[tuple(v) for v in (q[i], q[i + 1], q[-2 - i], q[-1 - i])][::s], 'steel', colour=colour) for i in range(4)]; x = s * (L / 2 + .012); p.pane((x, 1.5, -s * -1.05), (x, 1.5, -s * 1.05), (x, 2.5, -s * 1.0), (x, 2.5, -s * -1.0), 'black', colour='#0d1216'); p.box((s * (L / 2 + .04), .55, 0), (.16, .26, 2.4), 'steel')
        p.far or [p.lathe((s * (L / 2 + .03), .85, z), [(0, .13), (.03, .0)], 'glass' if s > 0 else 'paint', 9, axis=(s, 0, 0)) for z in (-.85, .85)]
        k = max(2, int(L / 1.25)); b = (L - .9) / k; z = s * (W + .012)
        for i in range(k):
            x0 = -L / 2 + .45 + b * i; p.pane((x0 + .06, 1.5, z), (x0 + b - .06, 1.5, z), (x0 + b - .06, 2.36, z - s * .03), (x0 + .06, 2.36, z - s * .03), 'black', colour=('#0c1114', '#141c22')[i % 2]) if s > 0 else p.pane((x0 + b - .06, 1.5, z), (x0 + .06, 1.5, z), (x0 + .06, 2.36, z + .03), (x0 + b - .06, 2.36, z + .03), 'black', colour=('#0c1114', '#141c22')[i % 2])
            if not p.far and r.random() < .6: a, c = (x0 + .06, x0 + .06 + r.uniform(.2, b - .2))[::s]; p.pane((a, 1.5, z + s * .012), (c, 1.5, z + s * .012), ((a + c) / 2, 2.0, z + s * .012), (x0 + .06 if s > 0 else x0 + .4, 2.2, z + s * .002), 'glass', colour='#4b5a64')
        p.box((0, 1.12, s * W), (L - .1, .26, .04), 'paint', colour=band); p.far or [p.box((r.uniform(-L / 2, L / 2), r.uniform(.5, .8), s * (W + .004)), (r.uniform(.4, 1.3), r.uniform(.1, .3), .03), 'rusty') for _ in range(7)]
        for x in (-L / 2 + 1.9, L / 2 - 2.1): p.lathe((x, .42, s * (W - .32)), [(0, .0), (0, .44), (.3, .44), (.32, .26), (.3, 0)], 'rubber', 9 if p.far else 16, axis=(0, 0, s)); p.far or p.lathe((x, .42, s * (W + .0)), [(0, .24), (.02, .2), (.0, 0)], 'rusty', 10, axis=(0, 0, s))
    p.box((0, .5, 0), (L - .3, .3, 2.2), 'black'); p.block((L / 2, 1.3, W), (0, 1.6, 0))

def deadzone_bus(p):
    """Route 17"""
    coach(p, 10.5); p.box((5.29, 2.66, 0), (.05, .26, 1.5), 'black'); p.far or p.text('17', .22, (-3.9, .72, 1.285), 'white', colour='#c9c3b2')
def deadzone_buggy(p):
    """The little car of the road crew: a deck, a bench, a cage and nothing else"""
    yellow = '#9c7a2c'; p.box((0, .52, 0), (2.7, .14, 1.3), 'steel', colour=yellow); p.box((1.0, .74, 0), (.62, .34, 1.2), 'steel', colour=yellow); p.box((-.05, .78, 0), (.5, .12, 1.1), 'paint', colour='#2c2f30'); p.box((-.34, 1.05, 0), (.1, .5, 1.1), 'paint', colour='#2c2f30'); p.box((-1.0, .68, 0), (.7, .24, 1.2), 'rusty')
    for s in (-1, 1):
        for x in (-.9, .95): p.lathe((x, .31, s * .52), [(0, 0), (0, .31), (.2, .31), (.22, .16), (.18, 0)], 'rubber', 8 if p.far else 14, axis=(0, 0, s))
        p.pole([(.7, .9, s * .56), (.5, 1.75, s * .54), (-.45, 1.78, s * .54), (-.62, .6, s * .56)], .028, 'rusty', 4 if p.far else 6)
        p.far or p.lathe((1.32, .78, s * .4), [(0, .09), (.03, 0)], 'glass', 9, axis=(1, 0, 0))
    p.box((.02, 1.79, 0), (1.05, .04, 1.2), 'steel', colour='#6f6a5c')
    if not p.far: crate(p, (-1.0, .8, .25), (.5, .3, .45), .2, 'board'); p.pole([(.55, .9, .28), (.28, 1.06, .28)], .02, 'black', 5); p.lathe((.28, 1.07, .28), [(0, .15), (.03, .15), (.03, .12), (0, .12)], 'black', 12, axis=(-.5, .86, 0)); p.pole([(1.4, .5, -.3), (1.52, .5, -.3), (1.52, .5, .3), (1.4, .5, .3)], .025, 'rusty', 5)

def deadzone_van(p):
    """The archive van: orange, high, still whole"""
    coach(p, 5.4, '#b0672c', '#5a5148', seed=9); p.box((0, 3.06, 0), (3.6, .09, 1.9), 'steel'); p.far or (crate(p, (-.6, 3.1, .2), (1.1, .4, .7), 0, 'board'), p.text('ARCHIVE', .2, (0, 1.35, 1.285), 'white', colour='#2b2620'))

def deadzone_wreck(p):
    """A small car of those years, on its rims: doors and bonnet hang, no glass but splinters, seats and springs inside"""
    r = p.r; L = 4.; col = '#647a7c'; look = p.look('steel', col); n = 5 if p.far else 19; xs = np.linspace(-L / 2, L / 2, n)
    top = lambda x: np.interp(x, (-2, -1.85, -1.1, .75, 1.75, 2), (.72, .9, .96, .96, .84, .66)); wide = lambda x: np.interp(x, (-2, -1.7, 0, 1.6, 2), (.7, .8, .83, .8, .68)); low = lambda x: .3 + .12 * (abs(x) > 1.85)
    P = np.array([[(x, y, z) for y, z in ((low(x), -wide(x) * .96), (.52, -wide(x)), (top(x) - .16, -wide(x) * .985), (top(x) - .04, -wide(x) * .9), (top(x), -wide(x) * .6), (top(x) + .02, 0), (top(x), wide(x) * .6), (top(x) - .04, wide(x) * .9), (top(x) - .16, wide(x) * .985), (.52, wide(x)), (low(x), wide(x) * .96))] for x in xs])
    p.grid(P, np.stack([np.repeat(xs[:, None], 11, 1), np.repeat(np.linspace(0, 3, 11)[None], n, 0)], -1), look, to=(0, 1, 0)); dark = '#0a0d0f'
    for s in (-1, 1):
        q = P[0 if s < 0 else -1]; [p.pane(*[tuple(v) for v in (q[i], q[i + 1], q[9 - i], q[10 - i])][::s], 'steel', look=look) for i in range(5)]; x = s * (L / 2 + .02); p.board((x, .47, -.74), (x, .47, .74), .13, .09, (s, 0, 0), 'rusty', seg=1)
        for z in (-.52, .52): p.far or p.lathe((x - s * .05, .66, z), [(0, .1), (.05, .1), (.05, .085), (.01, .07), (0, 0)], 'steel' if s * z > 0 else 'black', 10, axis=(s, 0, 0))
        p.far or s > 0 and [p.box((x + .005, .58 + k * .045, 0), (.02, .02, .74), 'black') for k in range(4)]
        # The cabin: posts, and dark between them
        a, b = .8, .6; C = {'a0': (.78, .95, s * a), 'a1': (.28, 1.42, s * b), 'b0': (-.2, .95, s * a), 'b1': (-.28, 1.44, s * b), 'c0': (-1.25, .95, s * a), 'c1': (-.92, 1.4, s * b)}; [p.board(C[k + '0'], C[k + '1'], .09, .07, (0, 0, s), 'steel', look=look, seg=1) for k in 'abc']; p.board(C['a1'], C['c1'], .08, .07, (0, 0, s), 'steel', look=look, seg=1)
        for k in ((-1.28), (1.24)):
            p.lathe((k, .36, s * .70), [(0, 0), (0, .37), (.14, .37)] if p.far else [(0, 0), (0, .37), (.14, .37), (.145, .33), (.02, .32), (.02, 0)], 'black', 8 if p.far else 18, axis=(0, 0, s), colour=dark); flat = r.random() < .5
            p.lathe((k, .29, s * .62), [(0, 0), (0, .29), (.17, .31), (.19, 0)] if p.far else [(0, 0), (0, .29), (.04, .31), (.15, .31), (.19, .28), (.2, .2), (.15, .17), (.14, .05), (.17, .04), (.17, 0)], 'rubber' if flat else 'rusty', 8 if p.far else 18, axis=(0, 0, s))
        if not p.far:
            [p.box((x_, .68, s * (wide(x_) + .004)), (.015, .5, .012), 'black', chamfer=0) for x_ in (-1.0, -.2, .74)]; [p.box((x_, .84, s * (wide(x_) + .02)), (.14, .03, .03), 'steel', chamfer=0) for x_ in (-.35, .2)]; p.box((-.1, .36, s * .83), (1.9, .1, .05), 'rusty', chamfer=0)
            for _ in range(2): u = r.uniform(-.9, .5); p.pane(*[(u, .97, s * .785), (u + .3, .97, s * .785), (u + .1, 1.16, s * .715), (u + .1, 1.16, s * .715)][::1 if s > 0 else -1][:4], 'glass', colour='#465862')
    p.board((.3, 1.45, 0), (-.95, 1.44, 0), 1.24, .05, (0, 1, 0), 'steel', look=look, seg=1); p.box((-.25, .99, 0), (1.9, .05, 1.42), 'black', colour=dark)
    if not p.far:
        [p.board((x, .8, z), (x - .14, 1.24, z), .46, .12, (1, 0, 0), 'leather' if 'leather' in STUFF else 'black', seg=2, chamfer=.03) for x, z in ((.0, -.35), (.02, .35), (-.8, 0))]; p.lathe((.42, 1.06, .35), [(0, .17), (.02, .18), (.02, .16), (0, .16)], 'black', 14, axis=(-.9, .4, 0))
        # The bonnet stands open a little, a door lies beside it
        p.board((.82, .99, 0), (1.78, 1.24, .03), 1.3, .03, (0, 1, 0), 'steel', look=look, seg=3); p.box((1.3, .8, 0), (.7, .2, .7), 'rusty', colour='#2e2a27')
        with p.at(-.2, .07, 1.25, turn=.25, pitch=-.06): p.board((-.45, 0, 0), (.45, 0, 0), .55, .05, (0, 1, 0), 'rust', seg=1, colour=col)
        for _ in range(5): p.stone((r.uniform(-2, 2), .0, r.choice([-1, 1]) * r.uniform(.9, 1.4)), (.14, .06, .1), 'concrete', detail=0, cut=3)
    p.block((L / 2, .6, .8), (0, .7, 0))

def deadzone_trestle(p):
    """Twelve metres of the line: two legs of crossed steel on feet of stone, two girders of lattice, sleepers, rails and what is left of the hand rails"""
    H = 9.; G = 1.5; top = 7.8 if p.far else 6.6; lean = lambda y: 2.15 - .11 * y
    for x in (-3, 3):
        for s in (-1, 1): p.board((x, -6, s * 2.3), (x, top, s * (1.25 if p.far else 1.32)), .34, .34, (1, 0, 0), 'rust', seg=1); p.box((x, -3.2, s * 2.45), (1.1, 6.4, 1.1), 'concrete', chamfer=.05)
        for y in (.2, 3.2) + ((6.2,) if p.far else ()): w, y2 = lean(y), min(top - .1, y + 2.9); w2 = lean(y2); p.board((x, y, -w), (x, y2, w2), .14, .1, (1, 0, 0), 'rusty', seg=1); p.board((x, y, w), (x, y2, -w2), .14, .1, (1, 0, 0), 'rusty', seg=1); p.board((x, y, -w), (x, y, w), .18, .16, (1, 0, 0), 'rust', seg=1)
        p.block((.4, 7.5, 2.6), (x, 1.2, 0))
    p.board((-3, .2, 2.1), (3, 6.2, 1.5), .13, .1, (0, 0, 1), 'rusty', seg=1); p.board((3, .2, -2.1), (-3, 6.2, -1.5), .13, .1, (0, 0, 1), 'rusty', seg=1)
    if not p.far:       # From the kit, a half longer. The post that the next span has too is left out, and the feet, which stand on the ground there
        [p.box((x, 6.62, 0), (.5, .3, 3.1), 'rust') for x in (-3, 3)]
        return kit(p, 'RailTrestle_8m', lambda q, size, what: q * (1.5, 1, 1) + (0, RAILS, 0), leave=lambda q, size, what: q[:, 1].max() < 1.05 or q[:, 0].min() > 3.7 and size[1] > .3)
    for s in (-1, 1): p.box((0, H - 1.4, s * 1.3), (12, 2.3, .12), 'rust', colour='#4a3026'); p.box((0, H + .2, s * .76), (12, .16, .08), 'rusty', colour='#8a5a40')
    p.box((0, H - .02, 0), (12, .2, 2.8), 'bark', colour='#4a3d33')
    for s in (-1, 1): p.pole([(-6, H + .6, s * 1.4), (6, H + .6, s * 1.4)], .03, 'rusty', 4)

def deadzone_rails(p):
    """Six metres of track with weed between the sleepers"""
    [p.box((-2.7 + i * .6, .0, 0), (.24, .2, 2.5), 'bark', colour='#4e4137') for i in range(3 if p.far else 10)]; r = p.r
    for s in (-1, 1): p.box((0, .12, s * .76), (6, .05, .15), 'rusty'); p.box((0, .19, s * .76), (6, .14, .05), 'rusty'); p.box((0, .27, s * .76), (6, .05, .08), 'rusty', colour='#8d6a55')
    p.far or [fern(p, (r.uniform(-2.8, 2.8), .0, r.uniform(-1.2, 1.2)), r.uniform(.2, .4), 5) for _ in range(6)]

def deadzone_signalbox(p):
    """The house above the siding: brick below, a room of windows, a stair"""
    shell(p, 5, 3, 3.6, 1, 2, 1, 'sandstone', '#6b4a3c', seed=4)
    with p.at(0, 3.1, -1.8):
        p.box((0, .5, 0), (5.3, 1., 3.9), 'board', colour='#4f5a4f'); p.box((0, 2.55, 0), (6.2, .2, 4.8), 'rust'); [p.box((x * 2.55, 1.7, z * 1.85), (.14, 1.6, .14), 'board', colour='#5f6a5c') for x in (-1, -.33, .33, 1) for z in (-1, 1)]; p.box((0, 1.6, 0), (4.6, 1.2, 3.2), 'black', colour='#0e1418'); p.pane((-.8, 1.0, 1.62), (.8, 1.0, 1.62), (.8, 2.2, 1.62), (-.8, 2.2, 1.62), 'amber', light=.5, colour='#c98437')
    p.far or stairs(p, (2.9, 3.1, -1.2), math.pi / 2, 1., 3.1, .6, 'board')

def deadzone_trolley(p):
    """The car of the line men: flanged wheels, a deck of boards, the box that was never opened, and a light on it. As long and as wide as what rolls in Tow.js"""
    if not p.far: kit(p, 'InspectionTrolley', lambda q, size, what: q * (1.15, 1.15, 1.055) + (0, .15, 0)); lantern(p, (-.6, 1.25, .4), 1.2, 1., .2); return p.block((1.7, .6, .95), (0, .8, 0))
    p.box((0, .62, 0), (3.4, .16, 1.9), 'board'); [p.lathe((x, .42, s * .72), [(0, 0), (0, .27), (.08, .27), (.1, .23), (.1, 0)], 'rusty', 12, axis=(0, 0, s)) for x in (-1.1, 1.1) for s in (-1, 1)]; p.box((-.7, 1.15, 0), (1.5, .9, 1.5), 'rust', colour='#8a6a2e'); p.box((1.1, .95, 0), (.5, .5, 1.2), 'green'); [p.pole([(x, .7, .85), (x, 1.5, .85)], .025, 'rusty', 5) for x in (.3, 1.5)]; p.pole([(.3, 1.5, .85), (1.5, 1.5, .85)], .025, 'rusty', 5); lantern(p, (.2, 1.25, .4), 1.2, 1., .2); p.block((1.7, .6, .95), (0, .8, 0))

def deadzone_flats(p):
    """Five floors of concrete, and rows of balconies"""
    shell(p, 22, 14.5, 9, 5, 8, 3, lit=((2, 3),), seed=12, balcony=[(i, j) for i in (0, 3, 6, 7) for j in range(1, 5)], ruin=.6); entrance(p, 3.2); p.far or [p.pole([(x, 14.6, -3), (x, 17.2, -3)], .03, 'rusty', 4) or p.pole([(x - .6, 16.9, -3), (x + .6, 16.9, -3)], .02, 'rusty', 4) for x in (-6, 1, 7)]

def deadzone_laundry(p):
    """A low hall with large windows and the sign that is left of it"""
    shell(p, 13, 4.4, 8, 1, 5, 3, 'concrete', '#7d7768', seed=31, glass=2.2, ruin=.5); entrance(p, 2.8, '#6b3b2e'); p.box((2.2, 5.3, -.4), (7, 1.1, .12), 'steel', colour='#35506a'); p.far or (p.text('LAUNDRY', .72, (2.2, 5.3, -.32), 'white', colour='#b9b7ab'), [p.pole([(x, 4.5, -.5), (x, 5.9, -.5)], .05, 'rusty', 4) for x in (-.8, 2.2, 5.2)], [p.lathe((-4 + i * 1.1, .15, 1.6 + .2 * (i % 2)), [(0, .36), (.9, .36), (.95, .3), (.95, 0)], 'white', 10) for i in range(2)])

def deadzone_hospital(p):
    """Two wings and a hall of glass between them. A red cross, a bay for the ambulances with one light"""
    with p.at(-13, 0, 0): shell(p, 16, 11.5, 10, 4, 7, 3, colour='#8a8d8c', seed=7, lit=((5, 1),))
    with p.at(13, 0, -1): shell(p, 16, 11.5, 10, 4, 7, 3, colour='#868988', seed=8, ruin=.5)
    p.box((0, 3.4, -5), (11, 9.6, 8), 'concrete', colour='#6f7375')
    for i in range(6): x = -4.6 + i * 1.84; p.pane((x - .8, .5, -.95), (x + .8, .5, -.95), (x + .8, 7.4, -.95), (x - .8, 7.4, -.95), 'black', colour=('#0c1216', '#162129', '#0a0e11')[i % 3]); p.box((x + .92, 4, -.94), (.1, 7.4, .12), 'white', colour='#7a7f80')
    p.box((0, 3.7, 2.2), (12, .32, 6.6), 'concrete', chamfer=.04); [p.box((x, 1.6, 4.9), (.45, 4.2, .45), 'concrete') for x in (-5.3, 5.3)]; flood(p, (0, 3.45, 4.2), 0, 1.2, 1., 1.3)
    p.box((0, 9.3, -.9), (.75, 2.5, .16), 'paint', colour='#a3281f'); p.box((0, 9.3, -.9), (2.5, .75, .17), 'paint', colour='#a3281f'); p.far or p.text('HOSPITAL', .5, (0, 4.25, 5.52), 'white', colour='#c8cac4'); p.box((0, 4.25, 5.44), (4.6, .75, .1), 'black'); [p.block((.25, 2, .25), (x, 1.6, 4.9)) for x in (-5.3, 5.3)]; p.block((5.5, 4.8, 4), (0, 3.4, -5))

def deadzone_ambulance(p):
    coach(p, 5.2, '#b4b2aa', '#a3281f', seed=15); p.box((1.9, 3.03, 0), (.3, .16, 1.3), 'amber', colour='#3c5a78')
    for s in (-1, 1): p.box((-.6, 2.0, s * 1.27), (.2, .6, .03), 'paint'); p.box((-.6, 2.0, s * 1.27), (.6, .2, .035), 'paint')

def deadzone_school(p):
    """Two floors, a clock that has stopped, tall windows"""
    shell(p, 26, 8, 9.5, 2, 9, 3, 'plaster', '#8b7c5e', seed=17, glass=1.9, ruin=.7); entrance(p, 4, '#5f2f26', 2.2); p.box((0, 9.2, -.6), (4.6, 2.4, 1.2), 'plaster', colour='#877858'); p.lathe((0, 9.3, .01), [(0, .85), (.06, .85), (.07, .75), (.05, 0)], 'white', 18, axis=(0, 0, 1)); p.far or (p.board((0, 9.3, .1), (.0, 9.85, .1), .06, .02, (0, 0, 1), 'black', seg=1), p.board((0, 9.3, .1), (.38, 9.15, .1), .07, .02, (0, 0, 1), 'black', seg=1), p.text('SCHOOL No. 3', .42, (0, 3.15, 2.24), 'white', colour='#c9c3ae'))

def deadzone_playground(p):
    """A frame with two swings, a slide, a globe to climb, and one tyre"""
    for s in (-1, 1): p.pole([(-4.6, -.2, s * 1.1), (-4.5, 2.5, 0)], .05, 'paint', 6, colour='#5f6b3a'); p.pole([(-1.1, -.2, s * 1.1), (-1.2, 2.5, 0)], .05, 'paint', 6, colour='#5f6b3a')
    p.pole([(-4.6, 2.5, 0), (-1.1, 2.5, 0)], .05, 'rusty', 6)
    for x, a in ((-3.7, .35), (-2., 0)): [p.pole([(x + s * .24, 2.48, 0), (x + s * .24, .62 if a else .45, a * 1.6)], .012, 'steel', 4) for s in (-1, 1)[:1 if x > -3 else 2]]; p.box((x, .6 if a else .4, a * 1.6), (.55, .05, .22), 'board')
    for s in (-1, 1): p.pole([(.9 + s * .3, -.2, -1.3), (.9 + s * .3, 2.6, -1.1)], .035, 'rusty', 5)
    p.far or [p.pole([(.6, y, -1.27), (1.2, y, -1.27)], .02, 'rusty', 4) for y in np.arange(.3, 1.9, .32)]; q = np.array([[(x, 1.95 - 1.8 * t ** 1.15 + .1 * (x != .9) * 2, -1.1 + 3.2 * t) for x in (.58, .62, .9, 1.18, 1.22)] for t in np.linspace(0, 1, 3 if p.far else 7)]); p.grid(q, np.stack([q[..., 2], q[..., 0]], -1), p.look('steel', '#8d4f35'), to=(0, 1, 0)); p.grid(q[::-1], np.stack([q[::-1][..., 2], q[..., 0]], -1), p.look('rusty'), to=(0, -1, 0))
    n = 4 if p.far else 8
    for i in range(n): t = i * 2 * math.pi / n; p.pole([(3.9 + 1.3 * math.cos(t) * math.cos(f), 1.3 * math.sin(f), 1.3 * math.sin(t) * math.cos(f)) for f in np.linspace(0, math.pi / 2, 5)], .025, 'paint', 4, colour=('#7d5a2c', '#36566a')[i % 2])
    for f in (.35, .75, 1.1): p.pole([(3.9 + 1.3 * math.cos(t) * math.cos(f), 1.3 * math.sin(f), 1.3 * math.sin(t) * math.cos(f)) for t in np.linspace(0, 2 * math.pi, 9 if p.far else 17)], .02, 'rusty', 4)
    tyres(p, (5.9, 0, .8), 1, .4); p.block((1.9, 1.2, .3), (-2.8, 1.2, 0)); p.block((.4, 1, 1.2), (.9, .9, 0)); p.block((.9, .6, .9), (3.9, .6, 0))

def deadzone_ferris(p):
    """The wheel of the fair: twelve cabins, some missing. It has not turned for sixteen years"""
    R, C = 10.5, 12.6; n = 12; m = 24 if p.far else 48
    for s in (-1, 1):
        z = s * 1.15; ring = [(R * math.cos(t), C + R * math.sin(t), z) for t in np.linspace(0, 2 * math.pi, m + 1)]; p.pole(ring, .1, 'rust', 5); p.pole([(x * .72, C + (y - C) * .72, z) for x, y, z in ring[::2]], .06, 'rusty', 4)
        for i in range(n): t = i * 2 * math.pi / n + .13; p.pole([(0, C, z * 1.1), (R * math.cos(t), C + R * math.sin(t), z)], .055, 'rusty', 4)
        for x in (-5.6, 5.6): p.board((x, -1, s * 3.2), (0, C, s * 1.6), .36, .3, (0, 0, 1), 'rust', seg=2); p.box((x, -.1, s * 3.2), (1.5, 1.4, 1.5), 'concrete'); p.block((.7, 2, .7), (x, 1, s * 3.1))
        p.board((-3.4, 5, s * 2.5), (3.4, 5, s * 2.5), .2, .2, (0, 0, 1), 'rusty', seg=1)
    p.lathe((0, C, -1.9), [(0, 0), (0, .6), (3.8, .6), (3.8, 0)], 'rusty', 10, axis=(0, 0, 1))
    for i in range(n):
        t = i * 2 * math.pi / n + .13; x, y = R * math.cos(t), C + R * math.sin(t); p.pole([(x, y, -1.15), (x, y, 1.15)], .05, 'rusty', 4)
        if i in (4, 9): continue
        col = ('#9a7d2e', '#3b6470', '#8a3b2c')[i % 3]; p.lathe((x, y - 2.3, 0), [(.0, .0), (0, .75), (.25, .98), (.85, 1.02), (.9, .96), (.5, .8), (.3, 0)], 'steel', 8 if p.far else 12, colour=col); p.lathe((x, y - .35, 0), [(0, 1.1), (.28, .5), (.34, 0)], 'steel', 8, colour=col); p.far or [p.pole([(x + .9 * math.cos(a), y - 1.5, .9 * math.sin(a)), (x + .9 * math.cos(a), y - .3, .9 * math.sin(a))], .025, 'steel', 4) for a in (0, 1.57, 3.14, 4.71)]

def deadzone_fair(p):
    """The hall of the small cars: a roof on posts, lights that are out, three cars left where they stopped"""
    W, D = 6.5, 4.5; p.box((0, .05, 0), (W * 2, .5, D * 2), 'steel', colour='#565a5c'); p.box((0, 4.1, 0), (W * 2 + 1.2, .22, D * 2 + 1.2), 'rust'); p.box((0, 4.6, D + .62), (W * 2 + 1.2, 1.1, .1), 'paint', colour='#7c2f27'); [p.pole([(x * W, .1, z * D), (x * W, 4.1, z * D)], .09, 'paint', 7, colour='#8a7a4a') for x in (-1, -.33, .33, 1) for z in (-1, 1)]
    p.far or (p.text('AUTODROM', .75, (0, 4.6, D + .68), 'white', colour='#c9a24a'), [p.lathe((-6.6 + i * 1.1, 5.25, D + .62), [(-.05, .0), (0, .07), (.05, 0)], 'glass', 6) for i in range(13)])
    for x, z, t, c in ((-3, 1, .4, '#8f3a2a'), (1.2, -1.4, 2.2, '#34606e'), (3.4, 2, 1.1, '#9a7f2f')):
        with p.at(x, .32, z, turn=t): p.lathe((0, 0, 0), [(0, .0), (.02, .95), (.22, .98), (.3, .86)], 'rubber', 10); p.box((0, .42, 0), (1.5, .36, .9), 'steel', colour=c); p.box((-.45, .78, 0), (.18, .6, .8), 'steel', colour=c); p.pole([(-.7, .4, 0), (-.7, 3.6, 0)], .02, 'steel', 4)
    [p.block((.15, 2, .15), (x * W, 2, z * D)) for x in (-1, 1) for z in (-1, 1)]; p.block((W, .25, D), (0, .05, 0))

def deadzone_digger(p):
    """An excavator of the yard, its arm on the ground"""
    for s in (-1, 1): p.board((-1.9, .5, s * 1.1), (1.9, .5, s * 1.1), .95, .55, (0, 0, 1), 'rusty', chamfer=.2, seg=1, colour='#4d4038'); p.far or [p.box((-1.8 + i * .36, .99, s * 1.1), (.2, .08, .6), 'black') for i in range(11)]
    p.box((-.2, 1.25, 0), (1.4, .5, 1.4), 'black'); p.box((-.6, 2.1, 0), (3.2, 1.25, 2.5), 'steel', colour='#a8812f', chamfer=.06); p.box((-1.6, 2.5, 0), (1.1, 1.3, 2.4), 'steel', colour='#8d6b28'); p.box((.5, 2.9, .75), (1.3, 1.6, 1.), 'steel', colour='#a8812f'); p.box((.55, 3.1, .75), (1.33, .9, .8), 'black', colour='#0e1316'); p.box((.5, 3.1, .78), (1.0, .9, 1.), 'black', colour='#0e1316')
    p.board((.8, 2.1, -.35), (3.6, 4.9, -.35), .6, .4, (0, 0, 1), 'steel', colour='#a8812f', seg=1); p.board((3.5, 4.9, -.35), (5.9, 2.4, -.35), .5, .36, (0, 0, 1), 'steel', colour='#9a7429', seg=1); p.board((5.9, 2.5, -.35), (6.2, .7, -.35), .3, .3, (0, 0, 1), 'rusty', seg=1); p.pole([(1.4, 2.0, -.35), (2.6, 3.6, -.35)], .1, 'steel', 7); p.box((6.0, .55, -.35), (1.1, .9, 1.2), 'rusty', colour='#5e4a3a'); p.far or [p.board((6.4, .2, -.35 + z), (6.75, -.1, -.35 + z), .14, .08, (0, 0, 1), 'steel', seg=1) for z in (-.45, -.15, .15, .45)]; p.block((2., 1.5, 1.4), (-.3, 1.5, 0)); p.block((.6, .6, .6), (6, .5, -.35))

def deadzone_crane(p):
    """A gantry over the yard with its hook still down"""
    for x in (-7, 7):
        for z in (-2, 2): truss(p, (x, -1, z), (x, 8.2, z * .55), .5, 7)
        p.board((x, .7, -2), (x, .7, 2), .3, .3, (0, 1, 0), 'rust', seg=1); [p.block((.35, 4, .35), (x, 3.5, z * .85)) for z in (-2, 2)]
    for z in (-1.1, 1.1): p.box((0, 8.6, z), (19, .9, .28), 'steel', colour='#9a7629'); p.far or stripes(p, 7.3, 9.4, (8.2, 9.0), z + .14, 3)
    p.box((2.4, 9.3, 0), (2., .9, 2.8), 'rust'); [p.pole([(2.2 + s * .15, 9, 0), (2.2 + s * .1, 3.5, 0)], .015, 'steel', 4) for s in (-1, 1)]; p.box((2.2, 3.3, 0), (.4, .5, .3), 'paint', colour='#9a7629'); p.pole([(2.2, 3.1, 0), (2.2, 2.8, 0), (2.38, 2.62, 0), (2.25, 2.45, 0), (2.08, 2.55, 0)], .045, 'steel', 6); flood(p, (-5.5, 8.1, .4), .3, 1., 1.)

def deadzone_tank(p):
    """Two tanks, their pipes on trestles"""
    for x, h in ((-3.4, 7), (3.4, 5.6)): p.lathe((x, -1, 0), [(0, 2.9), (h, 2.9), (h + .7, 1.6), (h + .95, 0)], 'rust', 12 if p.far else 26, colour='#7b7a74'); p.far or [p.lathe((x, y, 0), [(-.06, 2.9), (-.06, 2.97), (.06, 2.97), (.06, 2.9)], 'rusty', 26) for y in (1.2, 3.4)]; p.block((2.3, h / 2, 2.3), (x, h / 2 - .5, 0))
    for y in (2.6, 3.2): p.pole([(-9, y, 3.6), (0, y, 3.6), (9, y, 3.6)], .2, 'rusty', 8, colour='#7c523c')
    [p.board((x, -.6, 3.6), (x, 3.4, 3.6), .16, .16, (0, 0, 1), 'rust', seg=1) for x in (-8, -3, 2, 7)]

def deadzone_works(p):
    """The hall of the yard, half of its roof gone"""
    shell(p, 24, 9, 12, 2, 8, 4, 'concrete', '#5d6064', seed=23, glass=2.1, ruin=.9); [girder(p, (x, 9.6, -11.6), (x, 9.6, -.4), .5, .3, 'rusty', ribs=4) for x in (-9, -5, 5, 9)]; [pipe(p, (-12, y, .75), (12, y, .75), q, c, 6) for y, q, c in ((4.75, .26, '#70483a'), (5.35, .18, '#5f5f58'))]; [p.board((x, 4.35, .0), (x, 4.35, 1.1), .1, .14, (0, 1, 0), 'rusty', seg=1) for x in np.arange(-11, 12, 2.75)]; p.pane((-2.3, .1, .09), (2.3, .1, .09), (2.3, 4.6, .09), (-2.3, 4.6, .09), 'black', colour='#090c0e'); [p.board((x, 9, -11), (x, 12, -6), .2, .2, (1, 0, 0), 'rusty', seg=1) or p.board((x, 12, -6), (x, 9, -1), .2, .2, (1, 0, 0), 'rusty', seg=1) for x in np.linspace(-10, 10, 3 if p.far else 7)]; sheets(p, (-11, 9.1, -11.5), (2, 9.1, -11.5), (2, 12.05, -6), (-11, 12.05, -6), 'rust', mix=.7)

def deadzone_tents(p):
    """The camp of the rescue teams: two long tents with light in them, sagging between their poles, ropes, cases, a mast with a flag"""
    r = p.r
    for x, t in ((-3.3, .05), (3.1, -.06)):
        with p.at(x, 0, -.6, turn=t):
            prof = [(-2.5, -.02), (-2.42, .5), (-2.3, 1.45), (-1.5, 1.86), (-.75, 2.28), (0, 2.75), (.75, 2.28), (1.5, 1.86), (2.3, 1.45), (2.42, .5), (2.5, -.02)][::2 if p.far else 1]; zs = np.linspace(-3, 2.4, 3 if p.far else 19); sag = lambda a, z: .17 * abs(math.sin((z + 3) / 5.4 * math.pi * 3)) ** .8 * math.sin(min(1, abs(a) / 2.3) * math.pi) + .05 * abs(math.sin((z + 3) / 5.4 * math.pi * 3))
            q = np.array([[(a * (1 - .03 * math.sin(z * 5 + a)), b - (sag(a, z) if b > .6 else 0), z) for a, b in prof] for z in zs]); p.cloth(q, 'canvas', strip=1.6, look=p.look('canvas', '#77775f')); p.pane((-2.3, 0, -2.95), (-2.3, 1.5, -2.95), (2.3, 1.5, -2.95), (2.3, 0, -2.95), 'canvas', colour='#77775f')
            for s in (-1, 1):
                # Flaps tied back in folds, one sees inside
                m = 2 if p.far else 9; u = np.linspace(0, 1, m); q = np.array([[(s * (2.35 - 1.25 * v ** 1.2 * (1 - .55 * (1 - w))), w * (1.5 + 1.0 * v), 2.38 + .07 * math.sin(v * 16) * (1 - .5 * w)) for v in u] for w in (1, .66, .33, 0)]); p.cloth(q, 'canvas', up=(0, 0, 1), strip=1.6, look=p.look('canvas', '#8a8063'))
                for z in () if p.far else (-2.6, -.3, 2.2): p.pole([(s * 2.3, 1.46, z), (s * 3.25, -.05, z + .2)], .012, 'rope', 4); p.pole([(s * 3.28, .12, z + .2), (s * 3.2, -.2, z + .2)], .025, 'steel', 5)
            p.pane((-2.2, .04, -2.8), (2.2, .04, -2.8), (2.2, 1.5, -2.8), (-2.2, 1.5, -2.8), 'canvas', light=.3, colour='#b87a38'); p.pane((-2.2, 1.5, -2.8), (2.2, 1.5, -2.8), (.1, 2.6, -2.8), (-.1, 2.6, -2.8), 'canvas', light=.22, colour='#a86e33'); p.quad((-2.2, .03, -2.8), (2.2, .03, -2.8), (2.2, .03, 2.2), (-2.2, .03, 2.2), 'canvas', light=.1, colour='#6e5233')
            lantern(p, (0, 1.9, .6), 1.5, 1., .3); p.box((0, 2.12, 2.44), (.52, .15, .04), 'paint', chamfer=0); p.box((0, 2.12, 2.44), (.15, .52, .045), 'paint', chamfer=0); p.block((2.3, 1.2, 2.7), (0, 1, -.3)); p.pole([(0, 0, 2.3), (0, 2.75, 2.3)], .04, 'bark', 6)
            if not p.far:
                for s in (-1, 1): p.box((s * 1.45, .45, -1), (.75, .08, 1.9), 'canvas', colour='#56604a'); [p.pole([(s * 1.45 + a, .0, -1 + b), (s * 1.45 + a, .45, -1 + b)], .02, 'steel', 5) for a in (-.3, .3) for b in (-.8, .8)]; p.box((s * 1.45, .55, -1.7), (.5, .12, .3), 'white', colour='#a9a597')
                crate(p, (0, 0, -2.2), (1., .5, .6), 0, 'green')
    for i, (x, z) in enumerate(((-.1, 2.2), (.5, 2.6), (.1, 2.5))): crate(p, (x, .46 if i == 2 else 0, z), (.8, .44, .55), .2 * i, ('green', 'orange')[i % 2])
    p.pole([(6.6, -.3, 1.5), (6.6, 5.2, 1.5)], .04, 'steel', 6); flag(p, (6.6, 5, 1.5), 1.3, .8, 'orange'); flood(p, (6.5, 4.0, 1.7), -.5, .9, 1.)

def deadzone_stall(p):
    """The bus station of Platform 17: a long roof on leaning piers, a hall behind broken panes where a light still burns"""
    r = p.r; W, D = 9, 5; p.box((0, .0, 0), (W * 2 + 2, .7, D * 2 + 1), 'concrete', chamfer=.06); p.far or [p.box((x, .36, 5.2), (1.9, .05, .5), 'rust', colour='#a8842f', chamfer=0) for x in np.arange(-9, 10, 2.)]
    for x in (-7.6, -2.6, 2.6, 7.6): p.board((x, .2, 1.4), (x, 4.1, 3.2), .9, .5, (1, 0, 0), 'concrete', seg=4, chamfer=.07); p.board((x, .2, 1.4), (x, .8, 1.68), 1.2, .8, (1, 0, 0), 'concrete', seg=1, chamfer=.08); p.block((.3, 2, .5), (x, 2, 2.3))
    with p.at(0, 4.3, 0, pitch=-.05):
        p.box((0, 0, 0), (W * 2 + 2.4, .45, D * 2 + 2.6), 'concrete', chamfer=.08); p.box((0, .26, 6.1), (W * 2 + 2.5, .3, .3), 'concrete', chamfer=.05); p.box((0, .28, -1), (W * 2, .1, 8), 'mossy')
        for x in (-6.2, 0, 6.2): p.box((x, -.3, 1.6), (2.4, .1, .24), 'steel', chamfer=0); p.box((x, -.37, 1.6), (2.2, .05, .14), 'amber' if x else 'glass', light=1. if x else 0)
        p.far or [girder(p, (x, -.38, -3.5), (x, -.38, 5.6), .3, .2, 'rusty', ribs=5) for x in (-5, -1.4, 1.4, 5)]
        p.far or [p.pole([(x, -.2, 6.2), (x + .05, -.5 - h, 6.25)], .02, 'mossy', 4) for x, h in zip(np.arange(-9, 9.5, .9), r.uniform(.0, .5, 21))]
    # The hall: back wall with a counter and the map of the lines, tiles on the floor
    back = -3.55; p.box((0, 2.2, back - .16), (W * 2, 4.2, .25), 'plaster', colour='#7a6f5c'); warm = lambda x: max(.05, .36 * math.exp(-((x + 4.2) / 4.2) ** 2) + .24 * math.exp(-((x - 5.6) / 3) ** 2))
    for i in range(9): x = -8 + i * 2; w = warm(x); [p.pane((x - 1, a, back), (x + 1, a, back), (x + 1, b, back), (x - 1, b, back), 'plaster', light=w * k, colour=c) for a, b, k, c in ((.35, 1.5, .8, '#8b6c45'), (1.5, 2.6, 1.15, '#bb8f54'), (2.6, 4.0, .9, '#a87f4c'))]; p.quad((x - 1, .362, back), (x + 1, .362, back), (x + 1, .362, -.6), (x - 1, .362, -.6), 'mason', light=w * .5, colour='#6e5638')
    for s in (-1, 1): p.box((s * (W + .1), 2.2, -2.1), (.2, 4.2, 3.2), 'plaster', colour='#7a6f5c')
    p.box((-4.2, .9, -3.), (3.2, 1.1, .6), 'board', colour='#5c4630'); p.box((-4.2, 2.1, -3.35), (2.6, 1.1, .08), 'black'); p.pane((-5.3, 1.65, -3.28), (-3.1, 1.65, -3.28), (-3.1, 2.55, -3.28), (-5.3, 2.55, -3.28), 'paper', light=.6, colour='#d6a860'); p.box((4.6, 2.2, -3.5), (2.2, 1.4, .06), 'paper', colour='#a3977a')
    # Frames, in some a pane, in others what is left of it
    for i in range(9):
        x = -8 + i * 2; [p.box((x + 1, 2, -.56), (.11, 3.5, .14), 'steel', colour='#4b4f4e', chamfer=0), p.box((x, 3.72, -.56), (2, .1, .12), 'steel', colour='#4b4f4e', chamfer=0), p.box((x, .46, -.56), (2, .2, .14), 'steel', colour='#4b4f4e', chamfer=0), p.box((x, 2.55, -.56), (2, .06, .09), 'steel', colour='#4b4f4e', chamfer=0)]
        if p.far or i == 4: continue
        for y0, y1 in ((.56, 2.52), (2.58, 3.68)):
            if r.random() < .3: p.pane((x - .95, y0, -.56), (x + .95, y0, -.56), (x + .95, y1, -.56), (x - .95, y1, -.56), 'glass', colour='#33413f'); continue
            for _ in range(5):
                e = r.integers(4); a = r.uniform(-.9, .6); k = r.uniform(.2, .8) * (y1 - y0); z = -.56; tri = {0: ((x + a, y0, z), (x + a + .4, y0, z), (x + a + .1, y0 + k, z)), 1: ((x + a, y1, z), (x + a + .2, y1 - k, z), (x + a + .4, y1, z)), 2: ((x - .95, y0, z), (x - .5, y0 + .1, z), (x - .95, y0 + k, z)), 3: ((x + .95, y0, z), (x + .95, y0 + k, z), (x + .6, y0 + .1, z))}[int(e)]; p.pane(tri[0], tri[1], tri[2], tri[2], 'glass', colour='#4b5d5c')
    for x in (-5, 0, 5):
        [p.board((x - 1.1, .85, .32 + k * .17), (x + 1.1, .85, .32 + k * .17), .13, .05, (0, 1, 0), 'board', seg=1) for k in range(1 if p.far else 3)]; p.far or [p.board((x - 1.1, 1.1 + k * .17, .2 - k * .03), (x + 1.1, 1.1 + k * .17, .2 - k * .03), .13, .04, (0, 0, 1), 'board', seg=1) for k in range(2)]; [p.box((x + s * .8, .6, .5), (.1, .5, .4), 'concrete') for s in (-1, 1)]
    p.far or [p.stone((r.uniform(-8, 8), .36, r.uniform(-.3, 4.5)), (a := r.uniform(.05, .2), a * .4, a * .8), 'concrete', detail=0, cut=3) for _ in range(16)]; p.far or crate(p, (6.9, .35, .9), (.9, .5, .6), .2, 'board'); p.far or barrel(p, (-8.4, .35, .6))
    p.box((0, 5.25, 5.6), (7.4, 1.05, .16), 'black'); p.far or (p.text('PLATFORM 17', .62, (0, 5.25, 5.7), 'amber', colour='#ffb04a'), [p.pole([(x, 4.5, 5.4), (x, 5.7, 5.4)], .05, 'rusty', 5) for x in (-3, 3)]); p.block((W, 2.2, 1.6), (0, 2.2, -2.2)); p.block((W + 1, .35, D + .5), (0, 0, 0))

def deadzone_garage(p):
    """A public garage of two doors, one bent open"""
    shell(p, 15, 5, 9, 1, 4, 2, 'concrete', '#6e6a62', seed=41, ruin=.4)
    for x in (-4, 4): p.pane((x - 1.9, .1, .1), (x + 1.9, .1, .1), (x + 1.9, 3.6, .1), (x - 1.9, 3.6, .1), 'black', colour='#090c0e')
    sheets(p, (2.1, .2, .5), (5.9, .2, .14), (5.9, 3.6, .14), (2.1, 3.6, .14), 'rust', mix=.5); p.box((0, 5.7, -.3), (8, .9, .12), 'steel', colour='#73562a'); p.far or (p.text('GARAGE', .6, (0, 5.7, -.22), 'white', colour='#cfc7b2'), tyres(p, (-6.6, 0, 1.1), 4, .36), barrel(p, (-.9, 0, .8)), barrel(p, (-.2, 0, 1.)))

def deadzone_pylon(p):
    """A mast of the lines from the station"""
    H = 24
    for x in (-1, 1):
        for z in (-1, 1): p.pole([(x * 2.3, -1, z * 2.3), (x * .6, 15, z * .6), (x * .3, H, z * .3)], .09, 'steel', 4)
    for i in range(3 if p.far else 7):
        y = i * (5. if p.far else 2.2); a, b = (2.2 - .107 * y, 2.2 - .107 * (y + 2.2))
        for t in range(4):
            with p.at(turn=t * math.pi / 2): p.pole([(-a, y, a), (b, y + 2.2, b)], .04, 'steel', 3); p.pole([(a, y, a), (-b, y + 2.2, b)], .04, 'steel', 3)
    for y, w in ((15.5, 5), (18.5, 6.2), (21.5, 4.4)): [p.pole([(-w, y, z), (0, y + .9, z), (w, y, z)], .06, 'steel', 4) for z in (-.3, .3)]; [p.pole([(s * w, y, 0), (s * w, y - 1.1, 0)], .07, 'glass', 5) for s in (-1, 1)]
    p.block((1.9, 3, 1.9), (0, 2, 0))

def deadzone_pier(p):
    """A pier of the road above, and its beam that reaches over this one"""
    H = 8.4; column(p, 0, 0, H - .1, 1.5); p.board((-5.9, H + .5, 0), (5.9, H + .5, 0), 1.5, 1.1, (0, 1, 0), 'concrete', chamfer=.09, seg=4); [girder(p, (-5.9, H + 1.6, z), (5.9, H + 1.6, z), 1.1, .4, 'rusty', '#5d4436', 8) for z in (-.5, .5)]; hanging(p, (0, H, 1.35), .5, 1.); pipe(p, (1.02, 1, .5), (1.02, H, .5), .12, joints=4); pipe(p, (1.02, 1, .1), (1.02, H, .1), .08, '#5f5f58', 3); p.block((.85, H / 2 + 1, .85), (0, H / 2 - 1, 0)); p.block((1.3, .9, 1.3), (0, 0, 0))
    p.far or [rope(p, (x, H - .05, .8), (x + 2.2, H - .05, .8), .6, .02, 7, 'rubber') for x in (-5, -2.4, 2.6)]

def hanging(p, c, long=1.1, lit=1.):
    """A lamp of enamel under a roof"""
    x, y, z = c; p.pole([(x, y, z), (x, y - long, z)], .018, 'rusty', 5); p.lathe((x, y - long - .28, z), [(.3, 0), (.29, .07), (.2, .1), (.12, .3), (0, .4), (-.02, .4), (.08, .27), (.14, .1)], 'steel', 10 if p.far else 20, colour='#3d4a44'); p.lathe((x, y - long - .25, z), [(-.08, 0), (-.05, .09), (.04, .11), (.08, .05)], 'amber' if lit else 'glass', 6 if p.far else 12, light=lit)

def pipe(p, a, b, r=.28, colour='#6e4a38', joints=3):
    """With the flanges where its pieces meet, and straps"""
    a, b = np.array(a, float), np.array(b, float); p.pole([a, (a + b) / 2, b], r, 'rusty', 7 if p.far else 14, colour=colour); w = unit(b - a)
    for i in range(0 if p.far else joints): c = a + (b - a) * (i + .5) / joints; p.lathe(c - w * .05, [(0, r), (0, r + .07), (.045, r + .07), (.045, r), (.055, r), (.055, r + .07), (.1, r + .07), (.1, r)], 'rusty', 14, axis=w, colour='#54392d'); e = unit(np.cross(w, V(0, 1, .01))); f = np.cross(w, e); [p.pole([c - w * .08 + (e * math.cos(q) + f * math.sin(q)) * (r + .045), c + w * .08 + (e * math.cos(q) + f * math.sin(q)) * (r + .045)], .012, 'steel', 4) for q in np.arange(8) * math.pi / 4]

def girder(p, a, b, h=.7, w=.3, stuff='rust', colour=None, ribs=6):
    """A beam of riveted plates: web, flanges, stiffeners"""
    a, b = np.array(a, float), np.array(b, float); ax = unit(b - a); side = unit(np.cross(ax, V(0, 1, 0))); look = p.look(stuff, colour); p.board(a, b, h, .035, side, stuff, look=look, seg=1); [p.board(a + V(0, s * h / 2, 0), b + V(0, s * h / 2, 0), w, .05, (0, 1, 0), stuff, look=look, seg=1) for s in (-1, 1)]
    for i in range(0 if p.far else ribs): c = a + (b - a) * (i + .5) / ribs; [p.board(c + side * s * w * .25 - V(0, h / 2, 0), c + side * s * w * .25 + V(0, h / 2, 0), w * .42, .025, ax, stuff, look=look, seg=1, ends=False) for s in (-1, 1)]

def column(p, x, z, top, w=1.35, band=True):
    """A pillar of concrete on a broad foot: worn corners, spalls with the iron showing, a yellow band"""
    p.board((x, -3, z), (x, .95, z), w * 1.75, w * 1.75, (0, 0, 1), 'concrete', taper=.86, chamfer=.14, seg=1, colour='#77766e'); p.board((x, .9, z), (x, 1.2, z), w * 1.5, w * 1.5, (0, 0, 1), 'concrete', taper=.76, chamfer=.1, seg=1, colour='#77766e'); p.board((x, 1.1, z), (x, top, z), w, w, (0, 0, 1), 'concrete', chamfer=.12, seg=3, colour='#8a877c'); p.board((x, top - .95, z), (x, top, z), w * 1.02, w * 1.02, (0, 0, 1), 'concrete', taper=1.5, chamfer=.1, seg=1, colour='#7d7b72')
    if p.far: return
    r = p.r; [p.board((x, y, z), (x, y + .05, z), w + .05, w + .05, (0, 0, 1), 'rusty', seg=1, chamfer=.12) for y in (2.9, 4.7)]
    for _ in range(3):
        s, t, y = r.choice([-1, 1]), r.choice([-1, 1]), r.uniform(1.6, top - 1.6); k = r.uniform(.4, .9); c = V(x + s * (w / 2 - .05), y, z + t * (w / 2 - .05)); p.stone(c - V(s * .04, 0, t * .04), (.17, k / 2, .17), 'rock', detail=1, cut=6, look=p.look('rock', '#5b564d')); [p.pole([c + V(s * .1, -k / 2, t * o), c + V(s * .13, 0, t * o), c + V(s * .1, k / 2, t * o)], .013, 'rusty', 4, caps=False) for o in (.0, .1)]
    band and [p.pane((x - w * .8, .42, z + s * w * .845) if s > 0 else (x + w * .8, .42, z - w * .845), (x + w * .8, .42, z + s * w * .845) if s > 0 else (x - w * .8, .42, z - w * .845), (x + w * .8, .68, z + s * w * .822) if s > 0 else (x - w * .8, .68, z - w * .822), (x - w * .8, .68, z + s * w * .822) if s > 0 else (x + w * .8, .68, z - w * .822), 'rust', colour='#b0862a') for s in (-1, 1)]

def covered(p, lit, kind=0):
    """Twelve metres of a hall over the road: pillars at both sides, girders, a roof of concrete with holes, pipes and a gangway under it"""
    X, H, L = 7.3, 7.6, 12.; r = np.random.default_rng(40 + kind)
    for s in (-1, 1): column(p, s * X, 0, H); p.block((1.15, 2.6, 1.15), (s * X, -.6, 0)); p.block((.7, 3.5, .7), (s * X, 5, 0))
    p.board((-X - 1.6, H + .5, 0), (X + 1.6, H + .5, 0), 1.0, 1.15, (0, 0, 1), 'concrete', chamfer=.09, seg=4, colour='#7f7d74')
    for x in (-X - .6, -2.6, 2.6, X + .6): girder(p, (x, H + 1.35, -L / 2), (x, H + 1.35, L / 2), .75, .36, 'rusty', '#5d4436')
    # Plates of the roof, some have fallen
    for i in range(6):
        x = -7.5 + i * 3.; gone = r.random()
        for k in range(2):
            z = -3 + k * 6
            if gone < .22 and k == kind % 2:
                p.far or [p.pole([(x + q, H + 1.85, z - 3 + .1), (x + q + .1, H + 1.7, z - 2.2), (x + q + r.uniform(-.2, .2), H + 1.2, z - 1.9 + r.uniform(0, .5))], .014, 'rusty', 4, caps=False) for q in (-1, -.5, 0, .5, 1)]; continue
            p.box((x, H + 1.86, z), (2.94, .24, 5.94), 'concrete', colour='#6b6b68', chamfer=0 if p.far else .03)
    # Left: pipes on brackets. Right: a gangway with rails
    for y, q, a in ((H - 1.0, .34, '#70483a'), (H - 1.85, .24, '#5f5f58'), (H - .2, .2, '#7d5a30')): pipe(p, (-X + 1.35, y, -L / 2), (-X + 1.35, y, L / 2), q, a)
    for z in (-3.5, 0, 3.5): p.board((-X + .5, H - 2.25, z), (-X + 1.9, H - 2.25, z), .14, .14, (0, 1, 0), 'rusty', seg=1); p.board((-X + 1.85, H - 2.25, z), (-X + 1.85, H + .9, z), .1, .1, (1, 0, 0), 'rusty', seg=1)
    x = X - 1.7; y = H - 2.6; p.box((x, y, 0), (1.1, .07, L), 'rust', colour='#4e443c', chamfer=0)
    for s in (-.52, .52): girder(p, (x + s, y - .12, -L / 2), (x + s, y - .12, L / 2), .24, .1, 'rusty', ribs=0); [p.pole([(x + s, y + q, -L / 2), (x + s, y + q + (.0 if kind else -.05), 0), (x + s, y + q, L / 2)], .025, 'rusty', 5) for q in (.55, 1.05)]; [p.pole([(x + s, y, z), (x + s, y + 1.05, z)], .025, 'rusty', 4) for z in np.arange(-5, 6, 2 if not p.far else 5)]
    for z in (-4, 0, 4): p.pole([(x + .5, y, z), (x + .5, H + 1, z)], .035, 'rusty', 4)
    hanging(p, (-3.4, H + .95, 3.2), 1.5, lit); p.far or hanging(p, (3.2, H + .95, -2.8), 1.2, 0)
    if not p.far:
        for k in range(5): a, z = r.uniform(-X + 1, X - 1), r.uniform(-5, 5); rope(p, (a, H + 1.1, z), (a + r.uniform(.8, 3), H + 1.1, z + r.uniform(-2, 2)), r.uniform(.3, 1.2), .016, 6, 'rubber')
        for k in range(8): s = r.choice([-1, 1]); a = r.uniform(.15, .55); p.stone((s * r.uniform(X - 1, X + 1.2), .05, r.uniform(-5.5, 5.5)), (a, a * .45, a * .8), 'concrete', detail=1, cut=5)
def deadzone_covered(p): covered(p, 1., 0)
def deadzone_covereddark(p): covered(p, 0, 1)

def deadzone_parapet(p):
    """Six metres of the edge of a road that hangs over the ravine: plates with the iron hanging out, a wall with a gap, pillars that go down"""
    r = p.r; L = 6.; n = 2 if p.far else 8; p.box((0, -.28, -.7), (L, .5, 1.6), 'concrete', colour='#6a6964', chamfer=.05)
    for x0, x1, h in ((-3, -1.1, .95), (-1.05, -.2, .5), (1.2, 3, .95)):
        p.box(((x0 + x1) / 2, h / 2 - .05, -1.0), (x1 - x0, h, .34), 'concrete', chamfer=.06); h > .9 and p.box(((x0 + x1) / 2, h, -1.0), (x1 - x0 + .04, .16, .46), 'concrete', colour='#85837a', chamfer=.04)
    for x in (-2.2, 2.2): p.box((x, -5, -1.0), (.85, 9.2, .85), 'concrete', colour='#67665f', chamfer=.08); p.board((x, -2.4, -1.0), (x, -.5, -1.3), .8, .8, (0, 0, 1), 'concrete', taper=1.3, seg=1, chamfer=.06)
    p.box((0, -2.1, -1.1), (L, .6, .5), 'concrete', colour='#5f5e58', chamfer=.05)
    if not p.far:
        for _ in range(16): x = r.uniform(-1, 1.3); y = r.choice([.1, .35, -.2]); z = -1.2 + r.uniform(-.1, .1); a = V(x, y, z); b = a + V(r.uniform(-.5, .5), r.uniform(-.1, .5), r.uniform(-.7, -.1)); p.pole([a, (a + b) / 2 + V(0, .12, 0), b, b + V(r.uniform(-.3, .3), r.uniform(-.7, .1), r.uniform(-.4, .1))], .014, 'rusty', 4, caps=False)
        for _ in range(7): a = r.uniform(.12, .5); p.stone((r.uniform(-1.4, 1.5), .02, r.uniform(-.9, .2)), (a, a * .4, a * .7), 'concrete', detail=1, cut=5)
        p.box((-2, .55, -.81), (.13, .2, .03), 'amber', light=.35, colour='#c98a30')
    p.block((.98, .5, .2), (-2.05, .45, -1)); p.block((.9, .5, .2), (2.1, .45, -1))

def deadzone_retaining(p):
    """Six metres of the wall that holds the slope back: plates between ribs, drains with their long stains, a strap of iron"""
    r = p.r
    with p.at(pitch=-.13):
        for i in range(3): x = -2 + i * 2; p.box((x, .9 + .1 * (i % 2), -.4), (1.94, 4.6 + .25 * (i % 2), .5), 'concrete', colour=('#6c6b65', '#74726b', '#66655f')[i], chamfer=.06)
        for x in (-3, -1, 1, 3): p.board((x, -1.4, -.12), (x, 3.5, -.2), .42, .55, (0, 0, 1), 'concrete', taper=.72, chamfer=.07, seg=2, colour='#7b786f')
        p.box((0, 3.45, -.35), (6.05, .3, .85), 'concrete', colour='#7f7c73', chamfer=.06); p.box((0, 1.75, .14), (6, .16, .05), 'rusty', chamfer=0)
        for x in (-2, 0, 2): p.far or (p.lathe((x, .55, -.16), [(0, .11), (.16, .11), (.16, .07), (0, .07)], 'rusty', 10, axis=(0, 0, 1)), bolts(p, [(x + q, 1.75, .18) for q in (-.25, .25)], .05))
    p.far or [p.stone((r.uniform(-3, 3), .0, r.uniform(.15, .8)), (a := r.uniform(.12, .45), a * .5, a * .8), 'rock', detail=1, cut=4) for _ in range(7)]
    p.block((3, 2.4, .5), (0, 1.2, -.45))

def deadzone_crag(p, seed=5, size=1.):
    """Blocks that broke from the wall of rock, as they came to lie at its foot"""
    r = np.random.default_rng(seed)
    for i, (x, y, z, a) in enumerate(((0, .9, -1.6, 2.1), (-2.4, .5, -.7, 1.3), (2.2, .6, -1.1, 1.5), (.8, 2.5, -2.6, 1.7), (-1.4, 2.3, -2.9, 1.5), (-.4, .15, .5, .7), (1.7, .1, .6, .5), (-3.4, .1, .1, .5), (3.3, .1, -.1, .6))[:5 if p.far else 9]):
        with p.at(x * size, y * size, z * size, turn=r.uniform(0, 6), pitch=r.uniform(-.5, .5), roll=r.uniform(-.5, .5)): p.stone((0, 0, 0), (a * size * .88, a * .58 * size, a * .72 * size), 'rock', seed=seed * 7 + i, detail=1 if p.far else 2, cut=8, square=8, look=p.look('rock', ('#5b5f60', '#666866', '#52575a')[i % 3]))
    p.far or [p.stone((r.uniform(-4, 4) * size, .0, r.uniform(-.2, 1.3)), (a := r.uniform(.06, .25), a * .6, a * .8), 'rock', detail=0, cut=3, square=6) for _ in range(12)]
    p.block((1.9 * size, 1.3 * size, 1.2 * size), (0, .9 * size, -1.5 * size)); p.block((1. * size, .7 * size, .8 * size), (-2.4 * size, .4 * size, -.7 * size)); p.block((1.1 * size, .8 * size, .9 * size), (2.2 * size, .5 * size, -1.1 * size))
def deadzone_crag2(p): deadzone_crag(p, 12, .74)

def melt(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)

def carve(a, b, k):
    return -melt(-a, b, k)

def egg(p, c, r):
    q = (p - np.array(c, float)) / np.array(r, float); k = np.sqrt((q * q).sum(-1)) + 1e-9; s = np.sqrt(((q / np.array(r, float)) ** 2).sum(-1)) + 1e-9; return k * (k - 1) / s

def limb(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float); h = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(p - a - (b - a) * h[..., None], axis=-1) - ra - (rb - ra) * h

def strand(p, points, radii, k=.03):
    return functools.reduce(lambda d, i: melt(d, limb(p, points[i], points[i + 1], radii[i], radii[i + 1]), k), range(1, len(points) - 1), limb(p, points[0], points[1], radii[0], radii[1]))

def waves(p, scale, seed=0):
    """Smooth noise from sums of turned waves, -1 .. 1"""
    r = np.random.default_rng(seed); out = 0; whole = 0
    for i in range(4):
        f = scale * 1.9 ** i; a = .55 ** i
        for _ in range(3): d = r.normal(size=3); d /= np.linalg.norm(d); out = out + a * np.sin((p @ d) * f + r.uniform(0, 6.283) + 1.3 * np.sin((p @ np.roll(d, 1)) * f * .7 + r.uniform(0, 6.283))); whole += a * .62
    return np.clip(out / whole, -1.2, 1.2)

def face(p, wide=1., jaw=1., chin=1., nose=1., brow=1., lips=1., eyes=1., old=0.):
    """x right, y up, z to the front. The chin is at -1, the crown at 1.05"""
    a = p * (1, 1, 1); a[..., 0] = np.abs(a[..., 0]) / wide; d = egg(a, (0, .27, -.12), (.76, .80, .84)); d = melt(d, egg(a, (0, -.30, .10), (.60, .58, .62)), .12); d = melt(d, egg(a, (.26 * jaw, -.60, .14), (.27 * jaw, .24, .40)), .16); d = melt(d, egg(a, (0, -.82, .43), (.20 * chin, .17, .20)), .14)
    d = melt(d, egg(a, (.43, -.10, .40), (.17, .12, .20)), .12); d = carve(d, egg(a, (.50, -.42, .62), (.15, .22, .15)), .14)      # Cheeks
    d = carve(d, egg(a, (.285, .075, .80), (.205, .115, .19)), .07); d = melt(d, strand(a, [(.06, .17, .70), (.24, .255, .72), (.46, .235, .55), (.58, .14, .36)], [.07 * brow, .085 * brow, .075 * brow, .04]), .06)
    d = melt(d, egg(a, (.285, .055, .515), (.165, .115 * eyes, .145)), .012); d = np.minimum(d, strand(a, [(.125, .055, .652), (.215, .135 * eyes + .005, .672), (.345, .14 * eyes, .645), (.46, .065, .54)], [.02, .032, .034, .022], .02)); d = np.minimum(d, strand(a, [(.14, .03, .645), (.27, -.05 * eyes, .655), (.42, .015, .565)], [.016, .024, .018], .02))
    d = carve(d, limb(a, (.283, .055, .80), (.283, .055, .635), .046, .046), .012)       # Drilled pupils, so the look is seen from far away
    bridge = strand(a, [(0, .19, .69), (0, .02, .80 + .02 * nose), (0, -.19, .90 + .06 * nose)], [.058, .062 * nose, .088 * nose], .05); d = melt(d, bridge, .07); d = melt(d, egg(a, (.092 * nose, -.225, .80), (.066 * nose, .058, .09)), .03); d = carve(d, egg(a, (.055, -.285, .86), (.035, .03, .06)), .02)
    d = carve(d, limb(a, (0, -.33, .82), (0, -.40, .80), .022, .03), .03); d = melt(d, egg(a, (0, -.50, .50), (.30, .20, .24)), .08); d = melt(d, strand(a, [(0, -.445, .735), (.09, -.435, .725), (.225, -.485, .625)], [.034 * lips, .04 * lips, .014], .02), .02); d = melt(d, strand(a, [(0, -.565, .715), (.10, -.55, .695), (.21, -.50, .62)], [.052 * lips, .042 * lips, .012], .02), .02)
    d = carve(d, strand(a, [(0, -.495, .80), (.11, -.488, .77), (.25, -.50, .66)], [.018, .017, .02], .01), .015); d = carve(d, egg(a, (0, -.665, .76), (.16, .045, .09)), .05)
    d = melt(d, egg(a, (.77, .02, -.10), (.075, .22, .15)), .03); d = carve(d, egg(a, (.85, .04, -.05), (.05, .13, .08)), .03)
    if old: d = carve(d, strand(a, [(.15, -.23, .84), (.27, -.38, .75), (.33, -.55, .62)], [.012, .024, .01], .02), .05 * old); [d := carve(d, strand(a, [(0, y, .80), (.25, y + .02, .74), (.45, y - .02, .58)], [.018, .016, .008], .02), .03 * old) for y in (.40, .49)]
    return d

def cap(p, grow, line, wide=1., deep=.1):
    """Hair or cloth over the skull above and behind a line: y of the edge at the brow"""
    q = p.copy(); q[..., 0] /= wide; shell = egg(q, (0, .29, -.14), (.76, .80, .84)) - grow; edge = line - p[..., 1] - np.maximum(0, .30 - p[..., 2]) * 1.9; return -melt(-shell, -edge * .6, deep)

def hat(p):
    """A wide brim, a little lower in front, and a crown with a dent along its top"""
    x, y, z = np.moveaxis(p, -1, 0); r = np.hypot(x / 1.30, (z + .08) / 1.22); brim = np.maximum(np.abs(y - .56 - .13 * (x / 1.3) ** 2 + .07 * z) - .05, (r - 1) * 1.1); q = p.copy(); q[..., 1] = np.maximum(.56, y); crown = np.maximum(egg(q, (0, .56, -.12), (.86, .74, .90)), y - 1.24 + .10 * np.exp(-(x / .2) ** 2)); crown = np.maximum(crown, .5 - y); return melt(brim * .8, crown, .07)

def goggles(p, wide=1.):
    """Two round glasses on the brow"""
    x, y, z = np.moveaxis(p, -1, 0); d = 9.
    for s in (-1, 1):
        a = np.array([s * .27 * wide, .53, .60]); w = np.array([s * .22, .28, .93]); w /= np.linalg.norm(w); h = (p - a) @ w; r = np.linalg.norm(p - a - h[..., None] * w, axis=-1); d = np.minimum(d, np.maximum(np.maximum(r - .235, np.abs(h - .06) - .12), .165 - r)); d = np.minimum(d, np.maximum(r - .20, np.abs(h - .02) - .08))
    return melt(d, limb(p, (-.08, .55, .76), (.08, .55, .76), .05, .05), .04)

def elder(p):
    q = p; hair = cap(p, .06 + .018 * np.sin(np.arctan2(p[..., 0], p[..., 1] - .1) * 26), .52); d = face(p, .98, .9, 1., 1.12, 1.35, .8, .8, 1.); d = melt(d, hair, .03); d = np.minimum(d, egg(p, (0, 1.17, -.12), (.27, .21, .27)) + .015 * np.sin(np.arctan2(p[..., 2] + .12, p[..., 0]) * 9 + p[..., 1] * 16));
    # The beard, long and parted in locks
    x = p[..., 0]; y = p[..., 1]; lock = .035 * np.sin(x * 21 + 2.2 * np.sin(y * 3.1) + 1.2 * np.sign(x)) + .012 * np.sin(x * 47 + y * 5); beard = strand(p, [(0, -.80, .42), (0, -1.3, .50), (.04, -1.8, .42), (.09, -2.2, .28)], [.42, .40, .27, .06], .15); side = np.minimum(strand(p, [(-.64, -.10, .10), (-.55, -.55, .30), (-.28, -.95, .42)], [.10, .17, .22], .1), strand(p, [(.64, -.10, .10), (.55, -.55, .30), (.28, -.95, .42)], [.10, .17, .22], .1)); beard = melt(beard, side, .15); beard = carve(beard, egg(p, (0, -.51, .82), (.21, .10, .3)), .06) + lock; d = melt(d, beard, .03)
    for s in (-1, 1): d = np.minimum(d, strand(p, [(s * .03, -.37, .84), (s * .20, -.42, .80), (s * .36, -.62, .70), (s * .40, -.92, .66)], [.05, .075, .06, .02], .04) + .010 * np.sin((x * s + y) * 40))
    return d

def rider(p):
    """With a thick braid over the shoulder and the hat of a guide"""
    x, y, z = np.moveaxis(p, -1, 0); d = face(p, .92, .74, .88, .84, .72, 1.28, 1.18); comb = .020 * np.sin((x - .2) * 24 + y * 7 + z * 3); hair = cap(p, .11 + comb * 0, .43, .96, .06) + comb; d = np.minimum(d, hair)
    for s, low in ((-1, -.75), (1, -.2)): d = melt(d, strand(p, [(s * .55, .50, .40), (s * .74, .10, .22), (s * .76, low * .6, .14), (s * .70, low, .12)], [.12, .15, .15, .12], .08) + .016 * np.sin(x * 30 + z * 22 + y * 3), .04)
    d = np.minimum(d, hat(p));
    way = [np.array(k) for k in ((.76, -.05, .16), (.82, -.55, .34), (.72, -1.05, .56), (.52, -1.55, .62), (.40, -2.0, .52))]
    for i in range(11): t = i / 10 * 3.999; j = int(t); c = way[j] + (way[j + 1] - way[j]) * (t - j); w = .20 * (1 - (i / 10) ** 3 * .45); s = 1 if i % 2 else -1; d = melt(d, limb(p, c + (-s * .15, .10, .0), c + (s * .10, -.07, .07), w * .62, w * .92), .012)
    d = np.minimum(d, limb(p, (.42, -1.93, .53), (.39, -2.02, .51), .17, .17)); return melt(d, strand(p, [(.38, -2.02, .5), (.33, -2.35, .4)], [.15, .05]) + .02 * np.sin(x * 40), .02)

def smith(p):
    """Broad, short curls, a moustache, the goggles pushed up"""
    x, y, z = np.moveaxis(p, -1, 0); d = face(p, 1.10, 1.22, 1.45, 1.22, 1.25, 1., .85, .5); d = melt(d, egg(p, (0, -1.25, -.25), (.62, .8, .55)), .12); curl = np.abs(np.sin(x * 15 + 1.2 * np.sin(y * 9)) * np.sin(y * 15 + 1.2 * np.sin(z * 9 + x * 5)) * np.sin(z * 13 + 1.)) ** .6; d = np.minimum(d, cap(p, .085, .60, 1.1, .05) - .055 * curl)
    for s in (-1, 1): d = np.minimum(d, strand(p, [(s * .02, -.355, .83), (s * .17, -.385, .815), (s * .34, -.50, .70), (s * .46, -.46, .58)], [.058, .078, .056, .016], .04) + .008 * np.sin(x * 60)); d = melt(d, strand(p, [(s * .80, .30, .06), (s * .79, -.12, .10), (s * .70, -.38, .20)], [.07, .08, .05]) - .02 * curl, .04)
    return np.minimum(d, goggles(p, 1.1))

def keeper(p):
    """A cloth over the hair, wound around the neck"""
    x, y, z = np.moveaxis(p, -1, 0); d = face(p, .95, .84, .95, .92, .85, 1.1, .95, .8); fold = .022 * np.sin(np.arctan2(x, y + .3) * 11 + 5 * z) + .012 * np.sin(y * 13 + 6 * np.abs(x) + 3 * z); a = p.copy(); a[..., 0] /= 1.03; shell = egg(a, (0, .12, -.16), (.86, 1.08, .92)); open_ = egg(a, (0, -.12, .95), (.60, .72, .80)); shell = carve(shell + fold, open_, .05); d = np.minimum(d, shell); d = np.minimum(d, strand(p, [(-.60, .10, .52), (-.40, .50, .66), (0, .63, .72), (.40, .50, .66), (.60, .10, .52)], [.07, .085, .09, .085, .07], .05) + .01 * np.sin(np.arctan2(y, x) * 40))
    for k, (yy, r, t) in enumerate(((-1.02, .20, .16), (-1.28, .23, -.12), (-1.58, .24, .10))): d = melt(d, strand(p, [(-.72, yy + .25 - t, .0), (-.42, yy + .04 - t * .5, .42), (0, yy - .04, .56), (.42, yy + .04 + t * .5, .42), (.72, yy + .25 + t, .0)], [r * .8, r, r * 1.05, r, r * .8], .06) + fold * .8, .03)
    return np.minimum(d, strand(p, [(.45, -1.30, .52), (.62, -1.7, .55), (.60, -2.3, .40)], [.12, .20, .15], .06) + .025 * np.sin(x * 26 + y * 4))

def runner(p):
    """Young, in the open helmet of a rally, with its peak and its straps"""
    x, y, z = np.moveaxis(p, -1, 0); d = face(p, .93, .80, .9, .92, .85, .95, 1.1); shell = egg(p, (0, .34, -.14), (.98, .90, .98)); open_ = np.maximum(np.maximum(y - .50, .02 - z), np.abs(x) - .72)
    # Open in front, lower over the ears, a ridge along the middle and two holes for the air
    d = np.minimum(d, -melt(-np.maximum(shell, -.42 - y), open_, .05)); d = melt(d, np.maximum(np.maximum(shell - .05, np.abs(x) - .13), .56 - y), .03)
    for s in (-1, 1): d = carve(d, egg(p, (s * .42, .92, .52), (.09, .05, .16)), .02); d = np.minimum(d, strand(p, [(s * .80, -.25, .10), (s * .66, -.62, .26), (s * .34, -1.0, .36), (0, -1.06, .38)], [.06, .05, .05, .055], .03))
    far = z - .62; peak = np.maximum(np.maximum(np.abs(y - .62 + .16 * far + .22 * x * x) - .045, np.hypot(x / .80, far / .62) - 1), -.1 - far); return melt(d, peak * .7, .04)

# x across, y of the middle of the face, metres in one unit, how far in front of the wall, turned, nodding, leaning
HEADS = [(elder, -19.0, 16.0, 4.35, .5, .42, .06, .02), (rider, -9.2, 13.2, 4.2, .9, .16, .05, -.04), (smith, .7, 17.0, 4.6, .3, -.06, .09, .01), (keeper, 10.6, 13.0, 4.25, .9, -.24, .06, .03), (runner, 19.8, 15.6, 4.1, .4, -.46, .03, -.05)]
WALL, DEEP, FOOT = 27.5, 15., 9.        # Half of the width, depth, metres below the ground

def layers(y, x=0.):
    """Hard and soft beds of the stone: how far each stands out, and its tone"""
    r = np.random.default_rng(31); edges = np.cumsum(r.choice([.5, .8, 1.2, 1.9, 2.8], 60, p=[.25, .25, .25, .15, .1])) - 12; out = r.uniform(-.55, .55, 61); tone = r.uniform(0, 1, 61); y = y + .35 * np.sin(x * .11) + .10 * np.sin(x * .43 + 1); i = np.clip(np.searchsorted(edges, y), 0, 59); near = np.abs(y - edges[i]) if np.ndim(y) == 0 else np.minimum(np.abs(y - edges[i]), np.abs(y - edges[np.maximum(i - 1, 0)])); return out[i] * np.clip(near / .16, 0, 1) - .16 * np.exp(-(near / .07) ** 2), tone[i]

def crest(x):
    return 22.6 + 1.5 * np.sin(x * .13 + .6) + .8 * np.sin(x * .37 + 2) + 1.0 * np.exp(-((x - .7) / 6) ** 2)

def relief(rays=64, fine=.105):
    """The body of the cliff: rings around it, dense in front. Returns the near and the far version"""
    import bpy
    from mathutils.bvhtree import BVHTree
    # The outline: flat in front, round at the sides, coarse behind
    front = np.arange(-WALL + 3.5, WALL - 3.5 + 1e-6, fine); a = np.linspace(np.pi / 2, -np.pi / 2, 40)[1:-1]; right = np.stack([WALL - 3.5 + 3.5 * np.cos(a), -DEEP / 2 + DEEP / 2 * np.sin(a)], -1); back = np.linspace(WALL - 3.5, -WALL + 3.5, 60); line = np.concatenate([np.stack([front, front * 0], -1), right, np.stack([back, back * 0 - DEEP], -1), right[::-1] * (-1, 1)]); n = len(line); is_front = np.arange(n) < len(front); out = np.zeros((n, 2)); step = np.roll(line, -1, 0) - np.roll(line, 1, 0); out = np.stack([-step[:, 1], step[:, 0]], -1); out /= np.linalg.norm(out, axis=1)[:, None]
    v = np.concatenate([np.linspace(0, .27, 12)[:-1], np.linspace(.27, 1, round(24 / fine * .92))]); m = len(v); X = np.broadcast_to(line[:, 0], (m, n)); high = crest(line[:, 0]); Y = -FOOT + v[:, None] * (high + FOOT)
    # The wall itself: beds, broad pillars, a foot of debris, a rounded rim
    P0 = np.stack([X, Y, np.broadcast_to(line[:, 1], (m, n))], -1); bed, tone = layers(Y, X); pillar = waves(P0 * (1, .22, 1), .34, 4); rough = waves(P0 * (1, 1.6, 1), 1.5, 5); push = 1.05 * pillar + .75 * bed + .22 * rough - .055 * np.maximum(Y, 0) - .0016 * np.maximum(0, Y - 8) ** 2 + 2.4 * np.exp(-np.maximum(Y + 1.5, 0) / 2.3) * (1 + .5 * waves(P0 * (1, .3, 1), .8, 9)); push -= 2.2 * np.clip((v[:, None] - .945) / .055, 0, 1) ** 2.4
    Q = P0.copy(); Q[..., 0] += out[:, 0] * push; Q[..., 2] += out[:, 1] * push; flat = Q[:, is_front, 2]; x, y = X[:, is_front], Y[:, is_front]; z = flat.copy(); near = np.zeros_like(z); hollow = flat.copy()
    # A hollow is cut for each head, then the head is met by going straight into the wall
    for _, cx, cy, s, *_ in HEADS: q = np.stack([(x - cx) / (s * 1.36), (y - cy + s * .15) / (s * 1.55)], -1); k = np.clip(1 - np.linalg.norm(q, axis=-1) ** 3.2, 0, 1); hollow = np.minimum(hollow, flat - 1.9 * smooth(0, .42, k)); near = np.maximum(near, k)
    z = hollow.copy(); worn = np.zeros_like(z)
    for make, cx, cy, s, lift, yaw, nod, lean in HEADS:
        w = (np.abs(x - cx) < s * 1.75) & (y < cy + s * 1.65) & (y > cy - s * 2.6); p = np.stack([x[w], y[w], np.full(w.sum(), 9.)], -1); ground = hollow[w]; cz = np.median(flat[(np.abs(x - cx) < 3) & (np.abs(y - cy) < 4)]) - s * .42 + lift; turn = lambda a, i, j: (lambda r: (r.__setitem__((i, i), math.cos(a)), r.__setitem__((j, j), math.cos(a)), r.__setitem__((i, j), -math.sin(a)), r.__setitem__((j, i), math.sin(a)), r)[-1])(np.eye(3)); R = turn(yaw, 2, 0) @ turn(nod, 1, 2) @ turn(lean, 0, 1); go = np.ones(len(p), bool)
        for _ in range(70):
            i = np.where(go)[0]
            if not len(i): break
            d = make(((p[i] - (cx, cy, cz)) @ R) / s) * s; wall_ = (p[i, 2] - ground[i]) * .75; neck = limb(((p[i] - (cx, cy, cz)) @ R) / s, (0, -.7, -.2), (0, -2.3, -.5), .46, .55) * s; d = melt(melt(d, neck, .15), wall_, .28); p[i, 2] -= np.clip(d, -.3, 2) * .8; go[i] = (d > .012) & (p[i, 2] > ground[i] - .5)
        hit = np.maximum(p[:, 2], ground - .3); worn[w] = np.maximum(worn[w], smooth(.15, .9, hit - ground)); z[w] = np.maximum(z[w], hit)
    # Weather: beds cross the faces, chisel marks in the hollows, chips, cracks, runs of water from the rim
    at = np.stack([x, y, z], -1); on = worn; z = z + on * (.085 * bed[:, is_front] - .02) + .034 * waves(at, 2.6, 7) * (1 - .6 * on) + .016 * waves(at, 7., 8) * (1 - .7 * on); z += (1 - on) * near * .05 * np.sin((y + .35 * x) * 7.5 + 1.5 * np.sin(x * 1.1)); chip = waves(at, .75, 12); z -= .17 * smooth(.58, .74, chip) * on; crack = np.zeros_like(z)
    for x0, y0, x1, y1, w in ((-16.2, 23, -19.6, 6, .10), (3.6, 24, 1.4, 11, .08), (8.0, 22, 13.0, 4, .09), (-4.3, 23, -5.2, 0, .13), (15.4, 23, 15.0, 2, .14), (22.3, 21, 19.0, 9, .07), (-13.8, 22, -14.4, 1, .12)): k = (y - y0) / (y1 - y0); c = x0 + (x1 - x0) * k + .55 * np.sin(y * .9 + x0) + .22 * np.sin(y * 2.7) + .1 * np.sin(y * 6.1); crack = np.maximum(crack, np.exp(-((x - c) / w) ** 2) * (k > 0) * (k < 1))
    z -= .30 * crack * (1 - .72 * on); run = smooth(.25, .9, waves(np.stack([x * 1.1, y * .05, x * 0], -1), 1.7, 21)) * smooth(-2, 12, y); z -= .05 * run; Q[:, is_front, 2] = z
    # Closed on top: a flat back of slickrock, a little higher in the middle
    rings = [Q.reshape(-1, 3)]; tris = []; idx = np.arange(m * n).reshape(m, n); quad = lambda a, b: np.concatenate([np.stack([a, np.roll(a, -1), b], -1), np.stack([np.roll(a, -1), np.roll(b, -1), b], -1)]); tris += [quad(idx[i], idx[i + 1]) for i in range(m - 1)]; last = idx[-1]; edge = Q[-1]; count = m * n; mid = np.array([0, 0, -DEEP / 2 - .5])
    for k in (.10, .25, .45, .7, .93): r = edge + (mid - edge) * (k * np.array([.55, 0, 1]))[None]; r[:, 1] = edge[:, 1] + (edge[:, 1].mean() + .8 - edge[:, 1]) * k + .9 * k * (1 - k) + .3 * waves(r, .5, 6); rings.append(r); ids = np.arange(n) + count; count += n; tris.append(quad(last, ids)); last = ids
    P = np.concatenate(rings); T = np.concatenate(tris)
    def normals(P, T): a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; f = np.cross(b - a, c - a); N = np.zeros_like(P); [np.add.at(N, T[:, i], f) for i in range(3)]; return N / (np.linalg.norm(N, axis=1)[:, None] + 1e-12), f
    N, f = normals(P, T); facing = N[: m * n].reshape(m, n, 3)[m // 2, len(front) // 2, 2]
    if facing < 0: T = T[:, ::-1]; N = -N
    dense = BVHTree.FromPolygons(P.tolist(), T.tolist()); tone_all = np.concatenate([tone.ravel(), np.full(len(P) - m * n, .5)]); dark = np.zeros((m, n)); dark[:, is_front] = np.maximum(.55 * run * (1 - .35 * on), crack * .8 * (1 - .6 * on)); dark = np.concatenate([dark.ravel(), np.zeros(len(P) - m * n)]); cut = np.zeros((m, n)); cut[:, is_front] = np.maximum(near, on); cut = np.concatenate([cut.ravel(), np.zeros(len(P) - m * n)]); weight = np.zeros((m, n)); weight[:, is_front] = on; weight = np.concatenate([weight.ravel(), np.zeros(len(P) - m * n)]); keep = [P, T]; out_ = []
    for name, most in (('relief', 32500), ('relief-far', 3900)):
        mesh = bpy.data.meshes.new(name); mesh.from_pydata(keep[0].tolist(), [], keep[1].tolist()); o = bpy.data.objects.new(name, mesh); bpy.context.scene.collection.objects.link(o); g = o.vertex_groups.new(name='face')
        for k in range(1, 5): ids = np.where(np.round(weight * 4) == k)[0]; g.add(ids.tolist(), k / 4 * .9, 'REPLACE')
        mod = o.modifiers.new('less', 'DECIMATE'); mod.ratio = most / len(keep[1]); mod.use_collapse_triangulate = True
        mod.vertex_group = 'face'; mod.invert_vertex_group = True; mod.vertex_group_factor = 2.
        done = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); p = np.empty(len(done.vertices) * 3, 'f4'); done.vertices.foreach_get('co', p); p = p.reshape(-1, 3).astype(float); done.calc_loop_triangles(); t = np.empty(len(done.loop_triangles) * 3, 'i4'); done.loop_triangles.foreach_get('vertices', t); t = t.reshape(-1, 3); bpy.data.objects.remove(o)
        below = p[t][:, :, 1].max(1) < -FOOT + .6; t = t[~below]; used = np.unique(t); order = np.full(len(p), -1); order[used] = np.arange(len(used)); p, t = p[used], order[t]
        # Light on it, from the dense stone: the sky, and the sun on its way over the canyon
        own, _ = normals(p, t); i = np.arange(rays) + .5; h = np.sqrt(1 - i / rays * .97); a = i * 2.399963; r = np.sqrt(1 - h * h); D = np.stack([np.cos(a) * r, np.sin(a) * r, h], -1); suns = [unit(k) for k in np.array([(-.75, .62, .55), (-.42, .85, .6), (.05, .95, .55), (.45, .80, .55), (.8, .55, .5)])]; sky = np.zeros(len(p)); sun = np.zeros(len(p)); n2 = np.zeros_like(p); tn, dk, ct = np.zeros((3, len(p)))
        for k in range(len(p)):
            c, nn, face_, _ = dense.find_nearest(p[k].tolist()); T0 = T[face_]; j = T0[np.argmin(((P[T0] - p[k]) ** 2).sum(1))]; s = unit(N[j] + own[k] * .2); n2[k] = s; tn[k], dk[k], ct[k] = tone_all[j], dark[j], cut[j]; u = unit(np.cross(s, (0, 1, 0) if abs(s[1]) < .9 else (1, 0, 0))); w = np.cross(u, s); start = p[k] + own[k] * .06 + s * .10; dirs = D @ np.stack([u, w, s]); free_ = [1. if (hit_ := dense.ray_cast(start.tolist(), d.tolist(), 14.)[3]) is None else min(1, (hit_ / 14.) ** .7) for d in dirs]; sky[k] = np.average(free_, weights=.35 + .65 * np.clip(dirs[:, 1] + .35, 0, 1)); sun[k] = np.mean([max(0, s @ q) * (dense.ray_cast(start.tolist(), q.tolist(), 40.)[0] is None) for q in suns])
        # Colours of the beds, dark varnish where water ran, fresh pale stone where it was cut
        c = linear('#9a5038') * (1 - tn[:, None]) + linear('#dba783') * tn[:, None]; c = c * (1 + .13 * waves(p, .6, 14)[:, None]); pale = linear('#d8a580'); c = c + (pale - c) * (.62 * ct)[:, None]; c = c * (1 - .5 * dk[:, None]) + linear('#4a2a20') * (.35 * dk)[:, None]; light = .16 + .52 * sky ** 1.35 + .62 * sun; c = np.clip(c * light[:, None] * 1.0, 0, 1); M = np.tile([.93, 0, 0, 1.], (len(p), 1)); solid = [[WALL - .5, 16., DEEP / 2 - .3, 0, 7., -DEEP / 2 - .2, 0]] if name == 'relief' else []
        out_.append(dict(P=p, N=n2, U=None, C=c, M=np.clip(M, 0, 1), T=t, solid=solid, name=name)); print(f"redrock {name:18}{len(t):7} triangles{len(p):7} points", flush=True)
    return out_

# ------------------------------------------------------------------------------------------------------------------------------- Output

def file(path, models):
    """A plain glb: one node for each model, one material"""
    blob, views, accessors, nodes, meshes = bytearray(), [], [], [], []
    def add(a, kind, code, target, limits=False, normalized=False):
        a = np.ascontiguousarray(a); data = a.tobytes(); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data), target=target)); blob.extend(data); blob.extend(b'\0' * (-len(blob) % 4)); e = dict(bufferView=len(views) - 1, componentType=code, count=len(a), type=kind)
        if limits: e.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        if normalized: e['normalized'] = True
        accessors.append(e); return len(accessors) - 1
    for m in models:
        n = len(m['P']); whole = lambda a: np.round(np.clip(a, 0, 1) * 65535).astype('<u2'); T = m['T'].reshape(-1); at = dict(POSITION=add(m['P'].astype('<f4'), 'VEC3', 5126, 34962, True), NORMAL=add(m['N'].astype('<f4'), 'VEC3', 5126, 34962), COLOR_0=add(whole(np.column_stack([m['C'], np.ones(n)])), 'VEC4', 5123, 34962, normalized=True), COLOR_1=add(whole(m['M']), 'VEC4', 5123, 34962, normalized=True))
        if m.get('U') is not None: at['TEXCOORD_0'] = add(m['U'].astype('<f4'), 'VEC2', 5126, 34962)
        meshes.append(dict(name=m['name'], primitives=[dict(attributes=at, indices=add(T.astype('<u4') if n > 65535 else T.astype('<u2'), 'SCALAR', 5125 if n > 65535 else 5123, 34963), material=0)])); nodes.append(dict(name=m['name'], mesh=len(meshes) - 1, extras=dict(solid=m['solid'])) if m['solid'] else dict(name=m['name'], mesh=len(meshes) - 1))
    g = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=[dict(name='landmark', pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.9))], accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(blob))]); j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))

def into_blender(m, cover='#ffffff'):
    """As an object with the same look as in the game, x and z turned to the way of Blender"""
    import bpy
    mesh = bpy.data.meshes.new(m['name']); P = m['P'][:, [0, 2, 1]] * (1, -1, 1); N = m['N'][:, [0, 2, 1]] * (1, -1, 1); mesh.from_pydata(P.tolist(), [], m['T'].tolist()); mesh.shade_smooth(); mesh.normals_split_custom_set_from_vertices(N.tolist())
    for name, a in (('Color', np.column_stack([m['C'], np.ones(len(P))])), ('More', m['M'])): layer = mesh.color_attributes.new(name, 'FLOAT_COLOR', 'POINT'); layer.data.foreach_set('color', a.astype('f4').ravel())
    if m.get('U') is not None: uv = mesh.uv_layers.new(name='UV'); q = m['U'][m['T'].reshape(-1)]; uv.data.foreach_set('uv', np.column_stack([q[:, 0], 1 - q[:, 1]]).astype('f4').ravel())
    mesh.materials.append(paint(cover, m.get('U') is not None)); o = bpy.data.objects.new(m['name'], mesh); bpy.context.scene.collection.objects.link(o); return o

def paint(cover, has_picture):
    import bpy
    name = f'landmark {cover} {has_picture}'
    if name in bpy.data.materials: return bpy.data.materials[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; new, link = t.nodes.new, t.links.new; end = t.nodes['Principled BSDF']; c, more = new('ShaderNodeVertexColor'), new('ShaderNodeVertexColor'); c.layer_name, more.layer_name = 'Color', 'More'; split = new('ShaderNodeSeparateColor'); link(more.outputs[0], split.inputs[0]); colour = c.outputs[0]
    def math_(kind, a, b): n = new('ShaderNodeMath'); n.operation = kind; [link(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v) for i, v in enumerate((a, b))]; return n.outputs[0]
    if has_picture:
        image = new('ShaderNodeTexImage'); image.image = bpy.data.images.load(f'{OUT}/surface.webp', check_existing=True); image.image.colorspace_settings.name = 'Non-Color'; s = new('ShaderNodeSeparateColor'); link(image.outputs[0], s.inputs[0]); light = math_('ADD', math_('MULTIPLY', s.outputs[2], 1.35), .28)
        mix = new('ShaderNodeVectorMath'); mix.operation = 'SCALE'; link(colour, mix.inputs[0]); link(light, mix.inputs['Scale']); colour = mix.outputs[0]; join = new('ShaderNodeCombineColor'); link(math_('SUBTRACT', 1, s.outputs[0]), join.inputs[0]); link(s.outputs[1], join.inputs[1]); join.inputs[2].default_value = 1; bump = new('ShaderNodeNormalMap'); bump.uv_map = 'UV'; bump.inputs[0].default_value = .7; link(join.outputs[0], bump.inputs[1]); link(bump.outputs[0], end.inputs['Normal'])
    geo = new('ShaderNodeNewGeometry'); g = new('ShaderNodeSeparateXYZ'); link(geo.outputs['Normal'], g.inputs[0]); top = new('ShaderNodeMapRange'); top.inputs[1].default_value, top.inputs[2].default_value = .55, .8; link(g.outputs[2], top.inputs[0]); lay = new('ShaderNodeMix'); lay.data_type = 'RGBA'; link(math_('MULTIPLY', top.outputs[0], split.outputs[1]), lay.inputs[0]); link(colour, lay.inputs[6]); lay.inputs[7].default_value = (*linear(cover), 1); link(lay.outputs[2], end.inputs['Base Color']); link(split.outputs[0], end.inputs['Roughness'])
    link(c.outputs[0], end.inputs['Emission Color']); link(math_('MULTIPLY', split.outputs[2], 2.2), end.inputs['Emission Strength']); return m

# What lies on them, the earth they stand in, and the models of each map: [name, largest number of triangles near and far, settings]
MAPS = {
    'peak': dict(cover='#e9f0f8', earth='#4d4238', parts=dict(start=(peak_start, 5000, dict(floor=None, cover=(.0, .8))), checkpoint=(peak_checkpoint, 5000, dict(floor=None, cover=(.0, .8))), hero=(peak_hero, 14000, dict(cover=(.55, .9), dirty=.35)), pole=(peak_pole, 1000, dict(cover=(.8, .8))), sledge=(peak_sledge, 1000, dict(cover=(.5, .5), dirty=.2)), camp=(peak_camp, 1000, dict(cover=(.35, .35), dirty=.3)))),
    'amazon': dict(cover='#5c7032', earth='#4a3423', parts=dict(start=(amazon_start, 5000, dict(floor=None, cover=(.6, .35))), checkpoint=(amazon_checkpoint, 5000, dict(floor=None, cover=(.6, .3))), hero=(amazon_hero, 12500, dict(cover=(.7, .18), dirty=.6)), hut=(amazon_hut, 3800, dict(cover=(.5, .25), dirty=.6)), dock=(amazon_dock, 4000, dict(cover=(.3, .1), dirty=.3)), canoe=(amazon_canoe, 1000, dict(cover=(.1, .1), dirty=.25)), camp=(amazon_camp, 1000, dict(cover=(.15, .1), dirty=.3)))),
    'safari': dict(cover='#bf9a6a', earth='#9a6a45', parts=dict(start=(safari_start, 5000, dict(floor=None, cover=(.4, .2))), checkpoint=(safari_checkpoint, 5000, dict(floor=None, cover=(.3, .15))), hero=(safari_hero, 10000, dict(cover=(.35, .15), dirty=.45)), tower=(safari_tower, 5200, dict(cover=(.3, .1), dirty=.4)), mound=(safari_mound, 1000, dict(cover=(.25, .1), dirty=.25)), camp=(safari_camp, 1000, dict(cover=(.3, .2), dirty=.4)), stores=(safari_stores, 1000, dict(cover=(.4, .3), dirty=.4)))),
    'redrock': dict(cover='#c98f68', earth='#a5583a', parts=dict(start=(redrock_start, 5000, dict(floor=None, cover=(.3, .2))), checkpoint=(redrock_checkpoint, 5000, dict(floor=None, cover=(.3, .2))), hero=(redrock_hero, 14000, dict(cover=(.5, .25), dirty=.45)), windpump=(redrock_windpump, 1500, dict(cover=(.2, .1), dirty=.3)), camp=(redrock_camp, 1000, dict(cover=(.35, .3), dirty=.4)), rockfall=(redrock_rockfall, 1000, dict(cover=(.55, .4), dirty=.3)))),
    'japan': dict(cover='#5b6f33', earth='#4a3a28', parts=dict(start=(japan_start, 5000, dict(floor=None, cover=(.4, .2))), checkpoint=(japan_checkpoint, 5000, dict(floor=None, cover=(.4, .15))), camp=(japan_camp, 1800, dict(cover=(.15, .1), dirty=.3)),
        house=(japan_house, 9000, dict(cover=(.5, .12), dirty=.45)), house2=(japan_house2, 9000, dict(cover=(.5, .16), dirty=.45)), mill=(japan_mill, 9000, dict(floor=None, cover=(.6, .3), dirty=.4)), wheel=(japan_wheel, 2500, dict(floor=None, dirty=0)), workshop=(japan_workshop, 9000, dict(cover=(.35, .15), dirty=.4)), teashed=(japan_teashed, 2500, dict(cover=(.6, .55), dirty=.4)), temple=(japan_temple, 12000, dict(floor=None, cover=(.6, .12), dirty=.18)),
        lantern=(japan_lantern, 2500, dict(cover=(.7, .75), dirty=.4)), lanternpost=(japan_lanternpost, 2500, dict(cover=(.4, .3), dirty=.4)), portal=(japan_portal, 11000, dict(cover=(.7, .7), dirty=.25)), portal2=(japan_portal2, 4500, dict(cover=(.6, .5), dirty=.25)), keeperhut=(japan_keeperhut, 2500, dict(cover=(.6, .5), dirty=.45)), portaloffice=(japan_portaloffice, 2500, dict(cover=(.5, .2), dirty=.45)), forestryhut=(japan_forestryhut, 2500, dict(cover=(.6, .45), dirty=.45)),
        wall_a=(japan_wall_a, 3600, dict(floor=0., cover=(0.5, 0.6), dirty=0.3)), wall_b=(japan_wall_b, 3600, dict(floor=0., cover=(0.5, 0.6), dirty=0.3)), wall_c=(japan_wall_c, 3600, dict(floor=0., cover=(0.5, 0.6), dirty=0.3)), rail_a=(japan_rail_a, 2500, dict(floor=0., cover=(0.6, 0.6), dirty=0.35)), rail_b=(japan_rail_b, 2500, dict(floor=0., cover=(0.6, 0.6), dirty=0.35)), torii=(japan_torii, 2500, dict(cover=(.2, .2), dirty=.3)), shrine=(japan_shrine, 3000, dict(floor=0., cover=(.5, .1), dirty=.3)), toro=(japan_toro, 2500, dict(floor=0., cover=(0.7, 0.6), dirty=0.3)), toro_small=(japan_toro_small, 2000, dict(floor=0., cover=(0.7, 0.6), dirty=0.35)),
        station=(japan_station, 9000, dict(floor=None, cover=(.35, .08), dirty=.25)), relaymast=(japan_relaymast, 2500, dict(cover=(.4, 0), dirty=.2)), mirror=(japan_mirror, 2500, dict(cover=(.3, 0), dirty=.3)), railcart=(japan_railcart, 2500, dict(cover=(.4, .2), dirty=.35)), pole=(japan_pole, 2500, dict(cover=(.4, 0), dirty=.4)))),
    'deadzone': dict(cover='#3d4434', earth='#332a22', parts=dict(start=(deadzone_start, 7000, dict(floor=None, cover=(.3, .15))), checkpoint=(deadzone_checkpoint, 4000, dict(floor=None, cover=(.3, .1))), camp=(deadzone_camp, 2000, dict(cover=(.15, .1), dirty=.3)),
        headwall=(deadzone_headwall, 3500, dict(cover=(.5, .55), dirty=.5, damp=.4)), lamp=(deadzone_lamp, 2600, dict(cover=(.3, 0), dirty=.2)), barrier=(deadzone_barrier, 1600, dict(cover=(.4, .35), dirty=.5)), shelter=(deadzone_shelter, 5000, dict(cover=(.5, .5), dirty=.5)),
        reflector=(deadzone_reflector, 300, dict(cover=(.3, .1), dirty=.3)), deadlamp=(deadzone_deadlamp, 1200, dict(cover=(.3, .1), dirty=.3)), cone=(deadzone_cone, 400, dict(dirty=.5)),
        rail_a=(deadzone_rail_a, 500, dict(floor=0., cover=(.35, .25), dirty=.45)), rail_b=(deadzone_rail_b, 500, dict(floor=0., cover=(.35, .25), dirty=.45)), streetlamp=(deadzone_streetlamp, 700, dict(floor=0., cover=(.35, .25), dirty=.45)), streetdash=(deadzone_streetdash, 60, dict(floor=None, dirty=0)), streetdead=(deadzone_streetdead, 600, dict(floor=0., cover=(.35, .25), dirty=.45)), slab_a=(deadzone_slab_a, 500, dict(floor=0., cover=(.35, .25), dirty=.45)), slab_b=(deadzone_slab_b, 500, dict(floor=0., cover=(.35, .25), dirty=.45)), slab_c=(deadzone_slab_c, 500, dict(floor=0., cover=(.35, .25), dirty=.45)), sign=(deadzone_sign, 200, dict(floor=0., cover=(.35, .25), dirty=.45)), eye=(deadzone_eye, 700, dict(floor=0., cover=(.35, .25), dirty=.45)), covered=(deadzone_covered, 9000, dict(floor=0., cover=(.3, .25), dirty=.4)), covereddark=(deadzone_covereddark, 9000, dict(floor=0., cover=(.3, .25), dirty=.4)), parapet=(deadzone_parapet, 4200, dict(floor=0., cover=(.45, .4), dirty=.4)), retaining=(deadzone_retaining, 4200, dict(floor=0., cover=(.6, .7), dirty=.35)), crag=(deadzone_crag, 3600, dict(floor=0., cover=(.3, .5), dirty=.25)), crag2=(deadzone_crag2, 3600, dict(floor=0., cover=(.3, .5), dirty=.25)), booth=(deadzone_booth, 2500, dict(floor=0., cover=(.35, .25), dirty=.45)), bus=(deadzone_bus, 3500, dict(floor=0., cover=(.35, .25), dirty=.45)), buggy=(deadzone_buggy, 3000, dict(floor=0., cover=(.35, .25), dirty=.45)), van=(deadzone_van, 3000, dict(floor=0., cover=(.35, .25), dirty=.45)), wreck=(deadzone_wreck, 3200, dict(floor=0., cover=(.35, .25), dirty=.45)), trestle=(deadzone_trestle, 5200, dict(floor=None, cover=(.35, .25), dirty=.45)), rails=(deadzone_rails, 960, dict(floor=0., cover=(.35, .25), dirty=.45)), signalbox=(deadzone_signalbox, 2500, dict(floor=0., cover=(.35, .25), dirty=.45)), trolley=(deadzone_trolley, 3600, dict(floor=0., cover=(.35, .25), dirty=.45)), flats=(deadzone_flats, 12600, dict(floor=0., cover=(.35, .25), dirty=.45)), laundry=(deadzone_laundry, 4000, dict(floor=0., cover=(.35, .25), dirty=.45)), hospital=(deadzone_hospital, 13800, dict(floor=0., cover=(.35, .25), dirty=.45)), ambulance=(deadzone_ambulance, 3000, dict(floor=0., cover=(.35, .25), dirty=.45)), school=(deadzone_school, 9000, dict(floor=0., cover=(.35, .25), dirty=.45)), playground=(deadzone_playground, 3000, dict(floor=0., cover=(.35, .25), dirty=.45)), ferris=(deadzone_ferris, 9000, dict(floor=0., cover=(.35, .25), dirty=.45)), fair=(deadzone_fair, 4000, dict(floor=0., cover=(.35, .25), dirty=.45)), digger=(deadzone_digger, 2500, dict(floor=0., cover=(.35, .25), dirty=.45)), crane=(deadzone_crane, 4000, dict(floor=0., cover=(.35, .25), dirty=.45)), tank=(deadzone_tank, 2500, dict(floor=0., cover=(.35, .25), dirty=.45)), works=(deadzone_works, 10400, dict(floor=0., cover=(.35, .25), dirty=.45)), tents=(deadzone_tents, 6500, dict(floor=0., cover=(.35, .25), dirty=.45)), stall=(deadzone_stall, 7500, dict(floor=0., cover=(.35, .25), dirty=.45)), garage=(deadzone_garage, 3900, dict(floor=0., cover=(.35, .25), dirty=.45)), pylon=(deadzone_pylon, 2500, dict(floor=None, cover=(.35, .25), dirty=.45)), pier=(deadzone_pier, 3600, dict(floor=None, cover=(.35, .25), dirty=.45)), busstop=(deadzone_busstop, 2100, dict(floor=0., cover=(.3, .2), dirty=.45)), signal=(deadzone_signal, 1700, dict(floor=0., cover=(.3, .2), dirty=.45)), pump=(deadzone_pump, 800, dict(floor=0., cover=(.3, .2), dirty=.45)), outlet=(deadzone_outlet, 1000, dict(floor=None, cover=(.3, .2), dirty=.45)), pipes=(deadzone_pipes, 3600, dict(floor=None, cover=(.3, .2), dirty=.45)), railbreak=(deadzone_railbreak, 1000, dict(floor=None, cover=(.3, .2), dirty=.45)), drainwall=(deadzone_drainwall, 1100, dict(floor=None, cover=(.3, .2), dirty=.45)), shoulder=(deadzone_shoulder, 1700, dict(floor=None, cover=(.3, .2), dirty=.45)), rockfall=(deadzone_rockfall, 2600, dict(floor=0., cover=(.3, .5), dirty=.5)), shoulder2=(deadzone_shoulder2, 1400, dict(floor=None, cover=(.3, .2), dirty=.45)), luggage=(deadzone_luggage, 760, dict(floor=0., cover=(.3, .2), dirty=.45)), depot=(deadzone_depot, 11500, dict(floor=0., cover=(.3, .2), dirty=.45))))
}

def build(name, only=None, rays=48):
    m = MAPS[name]; out = []
    # What stands along the road many times is laid out by the game itself, and has its light version under another name
    light_ = lambda part: part + ('_far' if part.startswith(('wall_', 'rail_', 'toro', 'street', 'slab')) else '-far')
    for i, (part, (make, most, how)) in enumerate(m['parts'].items()):
        if only and part not in only: continue
        for far in (False, True):
            p = Part(light_(part) if far else part, far, 11 + i * 7, earth=m['earth'], **how); p.own = name == 'deadzone'; make(p); d = finish(p, rays if not far else 24); d['solid'] = d['solid'] if not far else []; n = len(d['T'])
            if name == 'deadzone' and far: even(out[-1], d)
            print(f"{name:8}{d['name']:18}{n:7} triangles{len(d['P']):7} points", 'TOO MANY' if n > (most if not far else most * (.2 if most > 1500 else .35)) else '', flush=True); out.append(d)
    if name == 'redrock' and (not only or 'relief' in only): out += relief(rays)
    return out

def light(sun=(.95, .15, .7), energy=3.6, sky=(.55, .68, .9), strength=.75, ground=(.5, .42, .33), warm=(1, .93, .82)):
    import bpy
    scene = bpy.context.scene; s = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); s.data.energy = energy; s.data.angle = .02; s.data.color = warm; s.rotation_euler = sun; scene.collection.objects.link(s); w = scene.world = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (*sky, 1); w.node_tree.nodes['Background'].inputs[1].default_value = strength
    if ground: bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0)); f = bpy.data.materials.new('ground'); f.use_nodes = True; f.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*ground, 1); f.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1; bpy.context.object.data.materials.append(f)

def picture(path, eye, to, lens=35, size=(1280, 720), samples=20):
    """Seen from there, in metres of the game"""
    import bpy
    from mathutils import Vector
    scene = bpy.context.scene; cam = bpy.data.objects.get('camera') or bpy.data.objects.new('camera', bpy.data.cameras.new('camera')); cam.name in scene.collection.objects or scene.collection.objects.link(cam); turn = lambda p: Vector((p[0], -p[2], p[1])); cam.data.lens = lens; cam.data.clip_end = 3000; scene.camera = cam; cam.location = turn(eye); cam.rotation_euler = (turn(to) - turn(eye)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = samples; scene.cycles.max_bounces = 3; scene.cycles.use_denoising = True; scene.render.threads_mode = 'FIXED'; scene.render.threads = 2; scene.render.resolution_x, scene.render.resolution_y = size; scene.view_settings.view_transform = 'Standard'; scene.render.filepath = path; bpy.ops.render.render(write_still=True)

def main():
    import bpy
    args = sys.argv[1:]; at = lambda word: args[args.index(word) + 1] if word in args else None; names = [a for a in args if a in MAPS] or list(MAPS); bpy.ops.wm.read_factory_settings(use_empty=True); os.makedirs(OUT, exist_ok=True)
    if '--atlas' in args or not os.path.exists(f'{OUT}/surface.webp'): surface()
    for name in names:
        models = build(name, rays=12 if '--draft' in args else 64); work = tempfile.mkdtemp(); file(f'{work}/plain.glb', models)
        subprocess.run(['gltf-transform', 'weld', f'{work}/plain.glb', f'{work}/weld.glb'], check=True, stdout=subprocess.DEVNULL)
        subprocess.run(['gltf-transform', 'draco', f'{work}/weld.glb', f'{OUT}/{name}.glb', '--encode-speed', '0', '--decode-speed', '5', '--quantize-position', '14', '--quantize-normal', '8', '--quantize-texcoord', '14' if name == 'deadzone' else '11', '--quantize-color', '8'], check=True, stdout=subprocess.DEVNULL); print(name, os.path.getsize(f'{OUT}/{name}.glb'), 'bytes')
        if at('--blend') or at('--show'):
            bpy.ops.wm.read_factory_settings(use_empty=True); x = 0
            for m in models: o = into_blender(m, MAPS[name]['cover']); wide = np.ptp(m['P'][:, 0]); o.location.x = x + wide / 2; x += wide + 2
            if at('--blend'): os.makedirs(at('--blend'), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"{at('--blend')}/{name}.blend"))
            if at('--show'): os.makedirs(at('--show'), exist_ok=True); light(); picture(f"{at('--show')}/{name}.png", (x / 2, x * .16, x * .62), (x / 2, 2, 0), 32, (1600, 600))

if __name__ == '__main__': main()
