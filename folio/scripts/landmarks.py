"""
The buildings and landmarks of the four off-road maps: start gates, checkpoint gates, one large building each, small things beside them, and the
carved cliff of Red Rock. Everything is modelled here, nothing comes from elsewhere.

    python scripts/landmarks.py [peak amazon safari redrock] [--atlas] [--blend <folder>] [--show <folder>] [--draft]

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
    'glow': (('#ffb25e',), ('metal',), .3), 'glass': (('#1f2a30',), ('metal',), .12), 'snow': (('#e9f0f8',), ('mud',), .6), 'rubber': (('#262425',), ('metal',), .85), 'ink': (('#2a2320',), ('wood1',), .8) }

class Part:
    """One model. Every piece is a grid of points with places in the picture; "far" leaves out what nobody sees from there"""
    def __init__(self, name, far=False, seed=1, floor=0., earth='#5a4331', dirty=.55, cover=(.0, .0), damp=.0):
        self.name, self.far, self.r = name, far, np.random.default_rng(seed); self.floor, self.earth, self.dirty, self.cover, self.damp = floor, linear(earth), dirty, cover, damp
        self.P, self.N, self.U, self.C, self.M, self.T, self.count, self.solid = [], [], [], [], [], [], 0, []
        self.stack = [np.eye(4)]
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
        colours, rows, rough = STUFF[stuff]; c = linear(colour or colours[self.r.integers(len(colours))]) * (1 + self.r.uniform(-spread, spread)) * (1 + self.r.uniform(-.045, .045, 3)); return dict(c=c, row=rows[self.r.integers(len(rows))], m=(rough, 1., light))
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
        uv = np.asarray(uv, float).reshape(-1, 2); y, h, wide = ROWS[look['row']]; uv = np.column_stack([uv[:, 0] / wide, (y + 2.5 + np.clip(uv[:, 1], 0, 1) * (h - 5)) / SIZE])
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
    def stone(self, c, size, stuff='rock', seed=None, detail=1, flat=.35, look=None, cut=0, cover=None):
        """A block that lay in the weather. cut: how many flat breaks"""
        v, f = ball(detail if not self.far else min(detail, 1)); r = np.random.default_rng(self.r.integers(1 << 30) if seed is None else seed); q = v * (1 + .12 * np.sin(v @ r.uniform(-4, 4, 3) + r.uniform(0, 6)) + .09 * np.sin(v @ r.uniform(-8, 8, 3) + r.uniform(0, 6)))[:, None]
        for _ in range(cut): d = unit(r.normal(size=3)); k = r.uniform(.5, .78); over = np.maximum(0, q @ d - k); q = q - d * over[:, None]
        q = q * np.asarray(size, float); look = look or self.look(stuff); tri = q[f]; n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); soft = np.zeros_like(q)
        for k in range(3): np.add.at(soft, f[:, k], n)
        soft /= np.linalg.norm(soft, axis=1)[:, None]; n /= np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]; N = soft[f] * (1 - flat) + n[:, None] * flat; N = np.where(cut > 0, n[:, None] * .85 + soft[f] * .15, N); P = tri + np.asarray(c, float); wide = 2 * max(size)
        # Two ways to lay the picture on it, by where the face looks
        up = np.abs(n[:, 1]) > .6; U = np.where(up[:, None], tri[..., 0], np.where((np.abs(n[:, 0]) > np.abs(n[:, 2]))[:, None], tri[..., 2], tri[..., 0])); W = np.where(up[:, None], tri[..., 2], tri[..., 1]); uv = np.stack([U + r.uniform(0, 3), np.clip(W / wide + .5, 0, 1)], -1); self.soup(P, N, uv, look, cover)
    def soup(self, P, N, uv, look, cover=None, c=None):
        P, N, uv = (np.asarray(k, float).reshape(-1, k.shape[-1]) for k in (P, N, uv)); y, h, wide = ROWS[look['row']]; w = self.stack[-1]; mm = np.tile(np.array(look['m'], float), (len(P), 1))
        if cover is not None: mm[:, 1] = cover
        self.P.append(P @ w[:3, :3].T + w[:3, 3]); self.N.append(N @ w[:3, :3].T); self.U.append(np.column_stack([uv[:, 0] / wide, (y + 2.5 + np.clip(uv[:, 1], 0, 1) * (h - 5)) / SIZE])); self.C.append(np.tile(look['c'], (len(P), 1)) if c is None else np.asarray(c).reshape(-1, 3)); self.M.append(mm); self.T.append(np.arange(len(P)).reshape(-1, 3) + self.count); self.count += len(P)
    def text(self, words, size, c, stuff='white', colour=None, width=None, turn=0, row='wood1'):
        """Painted: flat letters, the middle at c, seen from +z"""
        P, tri = letters(words, size); w = np.ptp(P[:, 0])
        if width and w > width: P = P * (width / w)
        P = np.column_stack([P[:, 0], P[:, 1], np.zeros(len(P))]); look = dict(self.look(stuff, colour, spread=.04), row=row); q = P[tri]; n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, 2]; q = np.where((n < 0)[:, None, None], q[:, ::-1], q)
        with self.at(*c, turn=turn): self.soup(q, np.tile(V(0, 0, 1), (len(q), 3, 1)), np.stack([q[..., 0], q[..., 1] / size * .5 + .5], -1), look, 0)
    def box(self, c, size, stuff, up=(0, 1, 0), **more):
        x, y, z = size; c = np.asarray(c, float); self.board(c - V(x / 2, 0, 0), c + V(x / 2, 0, 0), z, y, up, stuff, **more)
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
            while u < long - .1: w = min(p.r.uniform(.5, .95), long - u); c = a + (b - a) * (u + w / 2) / long; e = unit(b - a); p.board(a + (b - a) * u / long, a + (b - a) * (u + w * .97) / long, .4, .14, (0, 1, 0), 'rock' if stuff == 'stone' else 'red', seg=1, skip='b', rough=.01); u += w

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
}

def build(name, only=None, rays=48):
    m = MAPS[name]; out = []
    for i, (part, (make, most, how)) in enumerate(m['parts'].items()):
        if only and part not in only: continue
        for far in (False, True):
            p = Part(part + ('-far' if far else ''), far, 11 + i * 7, earth=m['earth'], **how); make(p); d = finish(p, rays if not far else 24); d['solid'] = d['solid'] if not far else []; n = len(d['T']); print(f"{name:8}{d['name']:18}{n:7} triangles{len(d['P']):7} points", 'TOO MANY' if n > (most if not far else most * (.2 if most > 1500 else .35)) else '', flush=True); out.append(d)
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
        subprocess.run(['gltf-transform', 'draco', f'{work}/plain.glb', f'{OUT}/{name}.glb', '--quantize-position', '14', '--quantize-normal', '8', '--quantize-texcoord', '11', '--quantize-color', '8'], check=True, stdout=subprocess.DEVNULL); print(name, os.path.getsize(f'{OUT}/{name}.glb'), 'bytes')
        if at('--blend') or at('--show'):
            bpy.ops.wm.read_factory_settings(use_empty=True); x = 0
            for m in models: o = into_blender(m, MAPS[name]['cover']); wide = np.ptp(m['P'][:, 0]); o.location.x = x + wide / 2; x += wide + 2
            if at('--blend'): os.makedirs(at('--blend'), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"{at('--blend')}/{name}.blend"))
            if at('--show'): os.makedirs(at('--show'), exist_ok=True); light(); picture(f"{at('--show')}/{name}.png", (x / 2, x * .16, x * .62), (x / 2, 2, 0), 32, (1600, 600))

if __name__ == '__main__': main()
