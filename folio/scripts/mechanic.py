"""
Makes the helmeted rider who mends punctures: world/vehicle/mechanic.glb. One skeleton, two skinned meshes
("mechanic" and "mechanic_lite"), one painted texture and eight short clips.

    PATH=$PATH:$PWD/node_modules/.bin python scripts/mechanic.py [work folder]

Needs bpy, numpy, Pillow and, on the PATH, node and gltf-transform. All numbers are metres. Axes of the file: forward +x, up +y,
the right hand of the rider is on +z. The ground is y = 0, between the feet. At rest every bone has the axes of the model, so a
rotation of 0 is the rest pose and the bind matrices are only translations.

How it works:
    1. every piece of clothing is a formula for the distance to its surface, for the right half of the body
    2. the formula becomes a fine mesh, Blender takes most of the triangles away and unwraps it
    3. the painter looks at the place of each texel and decides on panels, seams, stitches and dirt
    4. the clips are solved here with two-bone legs and arms, and settled on the ground with the real skinned points
"""
import json, os, struct, subprocess, sys, tempfile
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(f'{HERE}/../../world/vehicle/mechanic.glb')
FAST = '--fast' in sys.argv      # Coarse, to look at a change quickly
SIZE = 1024                      # Of the texture: in the cockpit the own legs are half a metre away
FPS = 30
V = lambda *a: np.array(a, float)

# ---------------------------------------------------------------------------------------------------------------- Skeleton, at rest

SHOULDER = V(-.005, 1.425, .190)
ARM_DIRECTION = V(0, -1, 1) / 2 ** .5       # Arms at 45 degrees
ARM_OUTSIDE = V(0, 1, 1) / 2 ** .5
PALM = V(0, -1, -1) / 2 ** .5               # Where the palm looks
ARM = (.295, .265)
ELBOW = SHOULDER + ARM_DIRECTION * ARM[0]
WRIST = ELBOW + ARM_DIRECTION * ARM[1]
HIP = V(0, .935, .095)
ANKLE = V(-.02, .095, .115)
LEG_LENGTH = np.linalg.norm(ANKLE - HIP)
LEG_DIRECTION = (ANKLE - HIP) / LEG_LENGTH
LEG = (.425, LEG_LENGTH - .425)
KNEE = HIP + LEG_DIRECTION * LEG[0]
BALL = V(.112, .03, .118)
GRIP = ARM_DIRECTION * .088 + PALM * .034   # Middle of a closed fist, from the wrist

hand = lambda along, forward, palm: WRIST + ARM_DIRECTION * along + V(1, 0, 0) * forward + PALM * palm
FINGERS = hand(.092, 0, .002)
FINGERTIPS = hand(.130, .002, .006)
THUMB = hand(.030, .034, .008)

# name: (parent, place). "knee", "elbow", "hipFold" and "shoulderFold" turn half as far as the joint they sit in: they keep the volume of a deep bend
BONES = {
    'root': (None, V(0, 0, 0)), 'hips': ('root', V(0, .955, 0)), 'spine': ('hips', V(-.015, 1.03, 0)), 'chest': ('spine', V(-.02, 1.2, 0)),
    'neck': ('chest', V(-.012, 1.465, 0)), 'head': ('neck', V(-.005, 1.545, 0))
}
for tag in ('r', 'l'):
    s = V(1, 1, 1 if tag == 'r' else -1)
    BONES |= {
        f'shoulder_{tag}': ('chest', V(0, 1.43, .045) * s), f'shoulderFold_{tag}': (f'shoulder_{tag}', SHOULDER * s), f'upperArm_{tag}': (f'shoulder_{tag}', SHOULDER * s),
        f'elbow_{tag}': (f'upperArm_{tag}', ELBOW * s), f'lowerArm_{tag}': (f'upperArm_{tag}', ELBOW * s), f'hand_{tag}': (f'lowerArm_{tag}', WRIST * s),
        f'fingers_{tag}': (f'hand_{tag}', FINGERS * s), f'fingertips_{tag}': (f'fingers_{tag}', FINGERTIPS * s), f'thumb_{tag}': (f'hand_{tag}', THUMB * s),
        f'hipFold_{tag}': ('hips', HIP * s), f'upperLeg_{tag}': ('hips', HIP * s), f'knee_{tag}': (f'upperLeg_{tag}', KNEE * s), f'lowerLeg_{tag}': (f'upperLeg_{tag}', KNEE * s),
        f'foot_{tag}': (f'lowerLeg_{tag}', ANKLE * s), f'toes_{tag}': (f'foot_{tag}', BALL * s)
    }
# Eyes that look and lids that blink, behind the clear visor
EYE = V(.0800, 1.6590, .0310); EYE_SIZE = .0125
for tag, k in (('r', 1), ('l', -1)): BONES |= {f'eye_{tag}': ('head', EYE * V(1, 1, k)), f'lid_{tag}': ('head', EYE * V(1, 1, k))}
NAMES = list(BONES)
AT = {name: i for i, name in enumerate(NAMES)}
REST = np.array([BONES[name][1] for name in NAMES])

# ------------------------------------------------------------------------------------------------------------------ Shapes: distances

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def join(a, b, k):
    """ Two shapes as one, with a soft fold of size k between them """
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)

def curve(x, table, column):
    """ Soft line through the rows of a table, whose first column is the place """
    t = np.asarray(table, float); at, v = t[:, 0], t[:, column]; fine = np.linspace(at[0], at[-1], 240)
    slope = np.gradient(v, at); i = np.clip(np.searchsorted(at, fine, 'right') - 1, 0, len(at) - 2); h = at[i + 1] - at[i]; u = (fine - at[i]) / h
    y = (2 * u ** 3 - 3 * u ** 2 + 1) * v[i] + (u ** 3 - 2 * u ** 2 + u) * h * slope[i] + (-2 * u ** 3 + 3 * u ** 2) * v[i + 1] + (u ** 3 - u ** 2) * h * slope[i + 1]
    return np.interp(x, fine, y)

def ring(u, v, front, back, side):
    """ Distance to an oval with another radius in front than behind """
    r = np.where(u > 0, front, back); a, b = u / r, v / side; k0 = np.sqrt(a * a + b * b); k1 = np.sqrt((a / r) ** 2 + (b / side) ** 2)
    return np.where(k0 < 1e-6, -np.minimum(r, side), k0 * (k0 - 1) / np.maximum(k1, 1e-9))

def polygon(x, y, points):
    """ Distance to the edge of a polygon, negative inside """
    P = np.array(points, float); d = np.full(np.shape(x), 1e9); sign = np.ones(np.shape(x))
    for i in range(len(P)):
        a, b = P[i], P[i - 1]; ex, ey = b - a; wx, wy = x - a[0], y - a[1]; t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c1, c2, c3 = y >= a[1], y < b[1], ex * wy > ey * wx; flip = (c1 & c2 & c3) | (~c1 & ~c2 & ~c3); sign = np.where(flip, -sign, sign)
    return sign * np.sqrt(d)

def capsule(p, a, b, ra, rb):
    ab = b - a; t = np.clip((p - a) @ ab / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)

def block(p, centre, axes, size, round_):
    q = np.abs((p - centre) @ np.array(axes).T) - (np.array(size) / 2 - round_)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - round_

# Height, front, back, half width
TORSO = [(.79, .060, .070, .090), (.84, .098, .110, .145), (.90, .114, .132, .173), (.96, .114, .134, .174), (1.02, .113, .118, .168), (1.08, .114, .107, .162), (1.15, .119, .107, .167), (1.23, .131, .118, .182), (1.32, .140, .130, .196),
         (1.39, .130, .131, .192), (1.44, .106, .118, .160), (1.48, .084, .096, .112), (1.515, .073, .080, .082), (1.55, .068, .074, .072), (1.66, .064, .068, .066)]
# Metres from the shoulder: front, back, side
SLEEVE = [(-.08, .040, .040, .040), (-.03, .072, .072, .062), (.03, .080, .080, .072), (.10, .076, .075, .070), (.18, .069, .069, .065), (.25, .061, .062, .058), (.295, .058, .063, .056), (.34, .062, .060, .058), (.40, .059, .057, .055), (.47, .050, .050, .047), (.56, .038, .038, .034), (.62, .034, .034, .030)]
# Metres from the hip
TROUSER = [(-.10, .070, .090, .060), (0, .098, .122, .090), (.08, .100, .110, .095), (.18, .093, .096, .086), (.28, .082, .082, .076), (.36, .073, .070, .068), (.425, .069, .063, .064), (.48, .062, .069, .063), (.55, .056, .077, .063), (.64, .051, .068, .056), (.78, .045, .050, .045)]
SHAFT = [(.06, .050, .054, .044), (.10, .056, .054, .046), (.14, .056, .052, .046), (.20, .056, .064, .053), (.28, .062, .081, .064), (.34, .068, .087, .070), (.38, .070, .088, .072)]
# Along the foot: height, half width
FOOT = [(-.104, .030, .008), (-.092, .062, .026), (-.07, .085, .037), (-.03, .110, .042), (.03, .110, .043), (.08, .090, .049), (.13, .071, .053), (.17, .060, .048), (.198, .046, .034), (.213, .030, .010)]
SOLE = [(-.110, .002), (-.106, .017), (-.092, .031), (-.06, .041), (-.01, .041), (.04, .044), (.10, .056), (.145, .057), (.18, .048), (.203, .032), (.216, .014), (.219, .002)]
MIDDLE = [(-.11, .115), (0, .115), (.10, .119), (.22, .112)]      # The foot turns in a little toward the toes

along_arm = lambda p: (p - SHOULDER) @ ARM_DIRECTION
along_leg = lambda p: (p - HIP) @ LEG_DIRECTION
def torso(p): y = p[..., 1]; return np.maximum(ring(p[..., 0] + .008, p[..., 2], *(curve(y, TORSO, i) for i in (1, 2, 3))), .80 - y)
def sleeve(p): q = p - SHOULDER; s = q @ ARM_DIRECTION; return np.maximum(ring(q[..., 0], q @ ARM_OUTSIDE, *(curve(s, SLEEVE, i) for i in (1, 2, 3))), np.maximum(-.075 - s, s - .60))
LEG_SIDE = np.cross(V(1, 0, 0), -LEG_DIRECTION); LEG_SIDE *= np.sign(LEG_SIDE[2]) / np.linalg.norm(LEG_SIDE); LEG_FRONT = np.cross(LEG_DIRECTION, LEG_SIDE); LEG_FRONT *= np.sign(LEG_FRONT[0])
def trouser(p): q = p - HIP; s = q @ LEG_DIRECTION; return np.maximum(ring(q @ LEG_FRONT, q @ LEG_SIDE, *(curve(s, TROUSER, i) for i in (1, 2, 3))), np.maximum(-.09 - s, s - .74))

# Panels of the suit: on the front and the back of the torso as (|z|, y)
CHEST = [(0, 1.185), (.045, 1.175), (.092, 1.205), (.116, 1.275), (.112, 1.355), (.078, 1.405), (.04, 1.398), (0, 1.375)]
RIBS = [[(0, 1.128), (.05, 1.124), (.058, 1.165), (0, 1.172)], [(0, 1.080), (.044, 1.078), (.05, 1.114), (0, 1.118)]]
BACK = [(0, 1.09), (.042, 1.10), (.055, 1.22), (.062, 1.37), (.045, 1.415), (0, 1.425)]
raised = lambda d, edge=.006: 1 - smooth(d, -edge, 0)

def relief(p):
    """ Height of the sewn-on protectors and of the folds in the cloth """
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2]); front = smooth(x, .02, .05); back = smooth(-x, .02, .05); s, t = along_arm(p), along_leg(p); body = 1 - smooth(s, -.02, .03)
    h = front * body * (.008 * raised(polygon(z, y, CHEST), .008) - .004 * raised(np.abs(z) - .004, .003) * raised(polygon(z, y, CHEST)) + sum(.005 * raised(polygon(z, y, r)) for r in RIBS))
    plates = np.abs((y - 1.09) % .062 - .031) < .0275
    h = h + back * body * .009 * raised(polygon(z, y, BACK), .008) * (.45 + .55 * plates)
    h = h + .005 * raised(np.abs(y - 1.03) - .019) * (1 - smooth(s, .0, .03))
    return h + folds(p)

def folds(p):
    """ Creases where cloth bunches up: waist, elbow pit, back of the knee, groin """
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2]); s, t = along_arm(p), along_leg(p); q = p - SHOULDER; inside = smooth(-(q @ ARM_OUTSIDE), -.02, .03); turn = np.arctan2(z, x)
    waist = np.exp(-((y - 1.075) / .04) ** 2) * smooth(z, .07, .12) * np.sin(y * 210 + 2 * np.sin(turn * 3))
    arm = np.exp(-((s - .30) / .055) ** 2) * smooth(x, -.02, .03) * np.sin(s * 200 + 9 * (q @ ARM_OUTSIDE) + 1.3)
    fore = np.exp(-((s - .47) / .05) ** 2) * .7 * np.sin(s * 170 + 25 * x)
    knee = np.exp(-((t - .43) / .06) ** 2) * smooth(-x, -.01, .03) * np.sin(t * 190 + 20 * z)
    shin = np.exp(-((t - .56) / .05) ** 2) * .9 * np.sin(t * 150 + 1.8 * np.sin(14 * x + 9 * z))
    groin = np.exp(-((y - .87) / .05) ** 2) * smooth(x, .02, .06) * .8 * np.sin((y - .7 * z) * 150)
    arm_ = smooth(torso(p) - sleeve(p), 0, .02) * smooth(s, .04, .10)
    return .0026 * (waist * (1 - arm_) + (arm + fore) * arm_ + (knee + shin) * smooth(t, .2, .3) * (1 - arm_) + groin * (1 - arm_))

def skin(p):
    """ The suit without anything on it """
    return join(join(torso(p), trouser(p), .035), sleeve(p), .05)
def suit(p):
    d = skin(p); near = np.abs(d) < .05; out = d.copy()
    if near.any(): out[near] -= relief(p[near])
    return out

HEAD = V(.012, 1.682, 0)      # The helmet is drawn here, then set lower on the shoulders
LOWER = V(0, .028, 0)
VISOR = [(0, 1.640), (.095, 1.634), (.150, 1.650), (.178, 1.674), (.170, 1.700), (.120, 1.724), (.05, 1.734), (0, 1.735)]
def around(p): return np.arctan2(np.abs(p[..., 2]), p[..., 0] - .02) * .135
def shell(p):
    q = p - HEAD; d = (np.sum(np.abs(q / V(.152, .142, .126)) ** 2.25, -1) ** (1 / 2.25) - 1) * .13
    chin = p - V(.062, 1.612, 0); d = join(d, (np.sum(np.abs(chin / V(.118, .064, .094)) ** 2.4, -1) ** (1 / 2.4) - 1) * .075, .045)
    jaw = p - V(-.01, 1.63, 0); return join(d, (np.sum(np.abs(jaw / V(.125, .09, .112)) ** 2.6, -1) ** (1 / 2.6) - 1) * .1, .04)
def helmet(p):
    p = p + LOWER
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2]); d = shell(p); a = around(p); v = polygon(a, y, VISOR); front = smooth(x, .0, .03)
    h = front * (-.0045 * raised(v, .003) - .004 * raised(np.abs(v) - .0025, .002))                                                   # Sunk visor, with a gap around it
    h = h + front * (-.010 * raised(polygon(z, y, [(0, 1.578), (.026, 1.578), (.034, 1.597), (0, 1.597)]), .003))                    # Air for the mouth
    h = h + front * (-.009 * raised(polygon(a, y, [(.052, 1.580), (.098, 1.592), (.102, 1.606), (.055, 1.600)]), .003))              # Cheeks
    top = smooth(y, 1.74, 1.76); h = h + top * .007 * raised(polygon(x, z, [(-.10, .036), (.055, .030), (.075, .040), (.055, .056), (-.10, .052)]), .008)      # Two scoops on the top
    h = h - top * .010 * raised(polygon(x, z, [(.052, .034), (.068, .037), (.068, .046), (.052, .050)]), .003)
    rear = smooth(-x, .05, .09); h = h + rear * .012 * raised(polygon(z, y, [(0, 1.70), (.06, 1.712), (.075, 1.735), (.05, 1.758), (0, 1.765)]), .016)          # Small wing at the back
    h = h + .003 * raised(np.abs(y - 1.553 + .10 * (x - .05)) - .007, .004)                                                          # Rubber edge below
    solid = np.maximum(d - h, 1.547 - .10 * (x - .05) - y)
    # Open behind the visor: room for a head, with its padding
    return np.maximum(solid, -np.minimum(np.maximum(d + .021, 1.59 - y), np.maximum(np.maximum(v + .003, .03 - x), -d - .06)))
def visor(p):
    """ A clear pane in the opening, 2 mm thick """
    p = p + LOWER; d = shell(p) + .0035; return np.maximum(np.maximum(d, -.0024 - d), np.maximum(polygon(around(p), p[..., 1], VISOR) - .0015, .02 - p[..., 0]))

BROW = [(.012, 1.6745), (.030, 1.6815), (.050, 1.6735), (.052, 1.6765), (.030, 1.6865), (.011, 1.6805)]
OPEN = [(0, 1.6190), (.028, 1.6230), (.056, 1.6380), (.064, 1.6600), (.056, 1.6820), (.030, 1.6930), (0, 1.6940)]      # Of the hood below the helmet
def face(p):
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2]); ball = lambda c, size: (np.linalg.norm((np.stack([x, y, z], -1) - V(*c)) / V(*size), axis=-1) - 1) * min(size)
    d = ball((-.004, 1.672, 0), (.094, .108, .074)); d = join(d, ball((.034, 1.622, 0), (.056, .060, .054)), .03)
    d = join(d, capsule(p, V(.0840, 1.6720, 0), V(.1040, 1.6330, 0), .0060, .0095), .013); d = join(d, ball((.1000, 1.6290, .0090), (.0085, .0065, .0070)), .006)      # Nose
    d = join(d, capsule(np.stack([x, y, z], -1), V(.0850, 1.6780, .010), V(.0660, 1.6765, .052), .0065, .0050), .009)                     # Brow
    d = join(d, ball((.0600, 1.6370, .040), (.020, .013, .018)), .012)                                                                 # Cheek
    q = np.stack([x, y, z], -1) - EYE; hollow = np.linalg.norm(q / V(1.15, .82, 1.32), axis=-1) - EYE_SIZE * 1.02; d = np.maximum(d, -hollow)
    hood = np.maximum(d - .0022, -polygon(z, y, OPEN)); return np.maximum(np.minimum(d, hood), 1.565 - y)
def eye(p): return np.linalg.norm(p - EYE, axis=-1) - EYE_SIZE
def lid(p):
    """ The upper lid, open. It turns down over the eye. The lower one belongs to the face """
    q = p - EYE; r = np.linalg.norm(q, axis=-1) - EYE_SIZE; return np.maximum(np.maximum(r - .0016, .0004 - r), .0052 + .25 * np.maximum(-q[..., 0], 0) - q[..., 1] + .9 * np.abs(q[..., 2]) ** 1.5)

def padded(d, thick, lines, edge):
    """ Protector on a surface: full thickness inside, rounded down toward its edge """
    return np.maximum(d - (thick + lines) * (.38 + .62 * smooth(-edge, 0, .013)), edge)
def shoulder_cup(p):
    q = p - SHOULDER; s = q @ ARM_DIRECTION; o = q @ ARM_OUTSIDE; arc = np.arctan2(q[..., 0], o + .01) * .07; d = join(torso(p), sleeve(p), .05)
    lines = -.004 * raised(np.abs(s - .052) - .003, .002) + .003 * raised(polygon(arc, s, [(-.03, -.03), (.03, -.03), (.026, .035), (-.026, .035)]))
    return padded(d, .013, lines, polygon(arc, s, [(-.048, -.055), (.048, -.055), (.070, -.01), (.058, .06), (.025, .105), (-.025, .105), (-.058, .06), (-.070, -.01)]))
def elbow_cup(p):
    q = p - SHOULDER; s = q @ ARM_DIRECTION - .30; o = q @ ARM_OUTSIDE; arc = np.arctan2(o, -q[..., 0]) * .055; d = sleeve(p)
    lines = .005 * raised(np.hypot(arc, s) - .026, .007) - .003 * raised(np.abs(np.abs(s) - .040) - .003, .002)
    return padded(d, .013, lines, polygon(arc, s, [(-.026, -.085), (.026, -.085), (.044, -.03), (.044, .035), (.028, .105), (-.028, .105), (-.044, .035), (-.044, -.03)]))
def knee_guard(p):
    q = p - HIP; s = q @ LEG_DIRECTION - LEG[0]; arc = np.arctan2(q @ LEG_SIDE, q @ LEG_FRONT) * .068; d = trouser(p)
    lines = .008 * raised(np.hypot(arc, s) - .036, .010) - .003 * raised(np.hypot(arc, s) - .015, .003) - .004 * raised(np.abs(np.abs(s) - .052) - .0035, .003) + .004 * raised(np.abs(arc) - .014, .006) * raised(-(np.abs(s) - .058), .004)
    return padded(d, .015, lines, polygon(arc, s, [(-.034, -.115), (.034, -.115), (.058, -.045), (.066, 0), (.058, .045), (.040, .135), (-.040, .135), (-.058, .045), (-.066, 0), (-.058, -.045)]))

def boot(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; w = z - curve(x, MIDDLE, 1); q = z - .113
    turn = np.arctan2(q, x + .02); shaft = ring(x + .02, q, *(curve(y, SHAFT, i) for i in (1, 2, 3)))
    h = .007 * raised(polygon(turn, y * 4, [(-.75, .62), (.75, .62), (.85, 1.0), (.62, 1.40), (-.62, 1.40), (-.85, 1.0)]) / 4, .006) - .003 * raised(np.abs(y - .262) - .003, .002) * raised(np.abs(turn) - .7, .1)       # Shin plate
    for at in (.165, .222, .300): h = h + .004 * raised(np.abs(y - at - .008 * np.cos(turn)) - .010, .003) * smooth(turn, -.9, -.6) * (1 - smooth(turn, 2.2, 2.5))      # Straps
    h = h + .005 * raised(np.abs(y - .357) - .010, .006)
    shaft = np.maximum(shaft - h, y - .368)
    top, wide = curve(x, FOOT, 1), curve(x, FOOT, 2); k = (np.abs(w / wide) ** 2.4 + np.abs(np.maximum(y - .012, 0) / np.maximum(top - .012, .004)) ** 2.4) ** (1 / 2.4)
    foot = (k - 1) * np.minimum(wide, top) * .8 - .003 * smooth(x, .125, .135) - .002 * raised(np.abs(x - .065 + .3 * (y - .07)) - .010, .003)
    foot = np.maximum(foot, np.maximum(-.104 - x, x - .213)); d = join(foot, shaft, .03)
    for at in (.165, .222, .300):        # Buckles on the outer side
        r = curve(np.array(at), SHAFT, 3); d = np.minimum(d, block(p, V(-.012, at, .113 + r + .006), np.eye(3), (.040, .017, .013), .003))
    d = np.maximum(d, .024 - y); outline = np.abs(w) - curve(x, SOLE, 1); arch = .010 * smooth(x, -.045, -.035) * (1 - smooth(x, .035, .06))
    return np.minimum(d, np.maximum(np.maximum(outline * .75, np.maximum(-.110 - x, x - .219)), np.maximum(y - .031, arch - y)))

FINGER = [(.0315, .078, .0112), (.0105, .088, .0116), (-.0110, .083, .0114), (-.0315, .066, .0104)]     # Side, length, thickness
def glove(p):
    q = p - WRIST; s, f, n = q @ ARM_DIRECTION, q[..., 0], q @ PALM; axes = (ARM_DIRECTION, V(1, 0, 0), PALM)
    d = block(p, hand(.056, 0, .001), axes, (.092, .086, .036), .0165); d = join(d, capsule(p, hand(.02, .02, .010), hand(.052, .026, .012), .020, .016), .02)
    d = join(d, ring(f, n, *(curve(s, [(-.09, .040, .040, .037), (-.03, .037, .037, .034), (.02, .034, .034, .025), (.05, .03, .03, .015)], i) for i in (1, 2, 3))) + 100 * np.maximum(0, s - .035) ** 2 + np.maximum(0, -.07 - s), .015)
    for side, long, thick in FINGER:
        a, b, c = hand(.088, side, .001), hand(.092 + long * .48, side * 1.12, .005), hand(.090 + long, side * 1.16, .017)
        finger = join(capsule(p, a, b, thick + .0008, thick), capsule(p, b, c, thick, thick - .0018), .003); d = join(d, finger, .006)
    d = join(d, join(capsule(p, hand(.026, .034, .010), hand(.056, .058, .018), .0165, .0135), capsule(p, hand(.056, .058, .018), hand(.082, .064, .026), .0132, .0112), .004), .012)
    h = .006 * raised(polygon(f, s, [(-.036, .062), (.036, .062), (.040, .088), (.034, .098), (-.036, .096), (-.041, .086)]), .006) * smooth(-n, .005, .012)          # Knuckles
    h = h + .004 * raised(np.abs(s - .004) - .013, .003) + .005 * raised(np.abs(s + .075) - .012, .006)                                  # Strap and cuff
    cuff = ring(f, n, *(curve(s, [(-.10, .050, .050, .047), (-.05, .047, .047, .044), (0, .038, .038, .032)], i) for i in (1, 2, 3))) ; cuff = np.maximum(cuff, np.maximum(-.088 - s, s + .012))
    return join(d, cuff, .012) - h

# name: formula, box, cell, triangles of the right half, does it touch the middle, how wide the normals look
PIECES = {
    'suit': (suit, ((-.17, .30, -.02), (.16, 1.60, .66)), .0052, 2900, True, .007),
    'helmet': (helmet, ((-.17, 1.49, -.02), (.21, 1.82, .16)), .0030, 1500, True, .0025),
    'boot': (boot, ((-.13, -.02, .03), (.24, .39, .21)), .0032, 1080, False, .003),
    'glove': (glove, ((-.08, .80, .50), (.09, 1.12, .78)), .0024, 1080, False, .0022),
    'knee': (knee_guard, ((-.03, .33, .0), (.12, .67, .22)), .0034, 330, False, .003),
    'elbow': (elbow_cup, ((-.10, 1.08, .28), (.05, 1.33, .52)), .0032, 170, False, .003),
    'cup': (shoulder_cup, ((-.12, 1.27, .08), (.12, 1.56, .36)), .0036, 220, False, .003),
    'face': (face, ((-.11, 1.55, -.01), (.13, 1.80, .10)), .0022, 620, True, .0016),
    'eye': (eye, ((.060, 1.640, .010), (.100, 1.678, .052)), .0014, 130, False, .001),
    'lid': (lid, ((.058, 1.638, .008), (.102, 1.680, .054)), .0008, 90, False, .001),
    'visor': (visor, ((-.02, 1.58, -.02), (.21, 1.74, .16)), .0011, 220, True, .003)
}
INNER = ('face', 'eye', 'lid', 'visor')      # Not worth it from far away

def slope(f, p, e):
    g = np.stack([f(p + e * axis) - f(p - e * axis) for axis in np.eye(3)], -1) / (2 * e)
    return g

def surface(f, box, h):
    """ Mesh around everything where f is below 0: one point in each cell that the surface crosses """
    lo, hi = np.array(box); n = np.ceil((hi - lo) / h).astype(int) + 1; axes = [lo[i] + h * np.arange(n[i]) for i in range(3)]
    F = np.stack([f(np.stack(np.broadcast_arrays(x, *np.meshgrid(axes[1], axes[2], indexing='ij')), -1)) for x in axes[0]]); inside = F < 0
    total = np.zeros(n - 1); place = np.zeros((*(n - 1), 3)); corner = [np.array(c) for c in np.ndindex(2, 2, 2)]
    cut = lambda c: tuple(slice(c[i], n[i] - 1 + c[i]) for i in range(3))
    for a in corner:
        for axis in range(3):
            if a[axis]: continue
            b = a.copy(); b[axis] = 1; fa, fb = F[cut(a)], F[cut(b)]; cross = inside[cut(a)] != inside[cut(b)]; t = np.where(cross, fa / np.where(cross, fa - fb, 1), 0)
            total += cross; [np.add(place[..., k], cross * (a[k] + (t if k == axis else 0)), out=place[..., k]) for k in range(3)]
    used = total > 0; ids = np.full(n - 1, -1); ids[used] = np.arange(used.sum()); P = place[used] / total[used][:, None]; P = lo + h * (np.argwhere(used) + P); quads = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3; low = [slice(1, n[i] - 1) for i in range(3)]; low[axis] = slice(0, n[axis] - 1); high = list(low); high[axis] = slice(1, n[axis])
        a, b = inside[tuple(low)], inside[tuple(high)]; cells = np.argwhere(a != b) + [0 if i == axis else 1 for i in range(3)]; out = a[a != b]
        q = np.stack([ids[tuple((cells - du * np.eye(3, dtype=int)[u] - dv * np.eye(3, dtype=int)[v]).T)] for du, dv in ((1, 1), (0, 1), (0, 0), (1, 0))], 1); quads.append(np.where(out[:, None], q, q[:, ::-1]))
    P_ = P.copy()
    for _ in range(3):       # On the surface itself
        g = slope(f, P_, h * .3); step = f(P_)[:, None] * g / np.maximum((g * g).sum(-1, keepdims=True), .05); long = np.linalg.norm(step, axis=1, keepdims=True); P_ -= step * np.minimum(1, h * .5 / np.maximum(long, 1e-9))
    return P_, np.concatenate(quads)

def reduce(P, faces, count, middle):
    """ Cuts at the middle of the body, then Blender takes triangles away """
    mesh = bpy.data.meshes.new('m'); mesh.from_pydata(P.tolist(), [], faces.tolist()); b = bmesh.new(); b.from_mesh(mesh)
    if middle: bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -1), clear_outer=True, dist=1e-5)
    bmesh.ops.triangulate(b, faces=b.faces[:]); b.to_mesh(mesh); b.free(); o = bpy.data.objects.new('m', mesh); bpy.context.scene.collection.objects.link(o)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, count / len(mesh.polygons)); done = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    q = np.empty(len(done.vertices) * 3); done.vertices.foreach_get('co', q); t = np.empty(len(done.polygons) * 3, int); done.loops.foreach_get('vertex_index', t); bpy.data.objects.remove(o); q = q.reshape(-1, 3)
    t = t.reshape(-1, 3)
    if middle: q[np.abs(q[:, 2]) < 1.5e-3, 2] = 0; t = t[(q[t][:, :, 2] != 0).any(1)]
    return q, t

def compact(P, T, *more):
    used, T = np.unique(T, return_inverse=True); return (P[used], T.reshape(-1, 3), *(a[used] for a in more))

# --------------------------------------------------------------------------------------------------------------------------- Weights

def weights(name, p):
    """ How much each bone moves a point of the right half """
    W = np.zeros((len(p), len(NAMES))); x, y, z = p.T; put = lambda bone, v: W.__setitem__((slice(None), AT[bone]), v)
    if name in ('helmet', 'face', 'visor'): put('head', 1.); return W
    if name in ('eye', 'lid'): put(f'{name}_r', 1.); return W
    if name == 'boot':
        low = smooth(y, .155, .075); toe = smooth(x, .085, .135) * low
        put('lowerLeg_r', 1 - low); put('foot_r', low - toe); put('toes_r', toe); return W
    if name == 'glove':
        q = p - WRIST; s, f, n = q @ ARM_DIRECTION, q[:, 0], q @ PALM; h = smooth(s, -.030, .012)
        thumb = np.minimum(capsule(p, hand(.030, .036, .010), hand(.056, .058, .018), .0165, .0135), capsule(p, hand(.056, .058, .018), hand(.082, .064, .026), .013, .011))
        rest = np.min([np.minimum(capsule(p, hand(.088, a, .001), hand(.092 + l * .48, a * 1.12, .005), r, r), capsule(p, hand(.092 + l * .48, a * 1.12, .005), hand(.09 + l, a * 1.16, .017), r, r)) for a, l, r in FINGER], 0)
        t = smooth(rest - thumb, -.004, .010) * smooth(f, .024, .046) * smooth(s, .022, .046); finger = (1 - t) * smooth(s, .080, .103); tip = finger * smooth(s, .120, .142)
        put('lowerArm_r', 1 - h); put('thumb_r', h * t); put('hand_r', h * (1 - t) - finger * h); put('fingers_r', h * (finger - tip)); put('fingertips_r', h * tip); return W
    s, t = along_arm(p), along_leg(p)
    if name in ('elbow', 'knee'):
        at, a, b, c, r = (.30, 'upperArm_r', 'elbow_r', 'lowerArm_r', .062) if name == 'elbow' else (LEG[0], 'upperLeg_r', 'knee_r', 'lowerLeg_r', .080)
        k = (s if name == 'elbow' else t) - at; up, down = 1 - smooth(k, -r, -r * .5), smooth(k, r * .5, r); put(a, up); put(b, 1 - up - down); put(c, down); return W
    if name == 'cup':
        up = smooth(s, .03, .12); inner = 1 - smooth(s, -.05, .0); put('shoulder_r', inner * .6); put('upperArm_r', up); put('shoulderFold_r', 1 - up - inner * .6); return W
    gap = torso(p) - sleeve(p); arm = smooth(gap, -.012, .022) * smooth(s, -.06, .0)
    leg = smooth(torso(p) - trouser(p), -.02, .035) * smooth(y, .97, .86); leg[y < .80] = 1; leg *= 1 - arm; trunk = 1 - arm - leg
    spine, chest = smooth(y, .985, 1.10), smooth(y, 1.14, 1.29); neck, head = smooth(y, 1.455, 1.53), smooth(y, 1.55, 1.63); clavicle = chest * smooth(y, 1.32, 1.42) * smooth(z, .045, .13) * .75 * (1 - neck)
    put('hips', trunk * (1 - spine)); put('spine', trunk * (spine - chest)); put('chest', trunk * (chest - neck - clavicle).clip(0)); put('shoulder_r', trunk * clavicle); put('neck', trunk * (neck - head)); put('head', trunk * head)
    up, e = smooth(s, .035, .135), .295; bend, low = smooth(s, e - .062, e - .012), smooth(s, e + .012, e + .062)
    put('shoulderFold_r', arm * (1 - up)); put('upperArm_r', arm * (up - bend)); put('elbow_r', arm * (bend - low)); put('lowerArm_r', arm * low)
    up, e = smooth(t, .03, .17), LEG[0]; bend, low = smooth(t, e - .080, e - .016), smooth(t, e + .016, e + .080)
    put('hipFold_r', leg * (1 - up)); put('upperLeg_r', leg * (up - bend)); put('knee_r', leg * (bend - low)); put('lowerLeg_r', leg * low)
    return W

def soften(W, faces, rounds):
    """ Each point takes a part of the weights of the points around it """
    e = np.unique(np.sort(np.concatenate([faces[:, [i, (i + 1) % faces.shape[1]]] for i in range(faces.shape[1])]), 1), axis=0); a, b = np.concatenate([e, e[:, ::-1]]).T; count = np.bincount(a, minlength=len(W))[:, None].clip(1)
    used = np.flatnonzero(W.any(0))
    for _ in range(rounds): W[:, used] = W[:, used] * .5 + .5 * np.stack([np.bincount(a, W[b, i], len(W)) for i in used], 1) / count
    return W

def four(W):
    """ Only the four strongest bones, as bytes that add up to 255 """
    bones = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, bones, 1); w[w < .012] = 0; w /= w.sum(1, keepdims=True); b = np.floor(w * 255 + .5).astype(int); b[:, 0] += 255 - b.sum(1); bones[b == 0] = 0
    return bones.astype('u1'), b.astype('u1')

mirror = np.array([AT[n[:-2] + ('_l' if n.endswith('_r') else '_r')] if n[-2:] in ('_r', '_l') else i for i, n in enumerate(NAMES)])

# ------------------------------------------------------------------------------------------------------------------------------ Paint

hexa = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
RED, DEEP, BLACK, COAL, GREY, WHITE, STEEL = map(hexa, ('#b9151c', '#7f0f15', '#1b1b1e', '#2a2a2e', '#55565b', '#dedad2', '#8d8f94'))

def letters(word='NEXXUS'):
    """ Plain wide capitals, drawn here """
    w, h, gap, t = 60, 64, 20, 13; im = Image.new('L', (len(word) * (w + gap) + gap, h + 40)); d = ImageDraw.Draw(im); y0, y1 = 20, 20 + h
    lines = {'N': [(0, 1, 0, 0), (0, 0, 1, 1), (1, 1, 1, 0)], 'E': [(1, 0, 0, 0), (0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .85, .5)], 'X': [(0, 0, 1, 1), (0, 1, 1, 0)], 'U': [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, 0)], 'S': [(1, 0, 0, 0), (0, 0, 0, .5), (0, .5, 1, .5), (1, .5, 1, 1), (1, 1, 0, 1)]}
    for i, c in enumerate(word):
        x = gap + i * (w + gap)
        for a, b, e, f in lines[c]: d.line((x + a * w, y0 + b * h, x + e * w, y0 + f * h), fill=255, width=t); [d.rectangle((x + u * w - t / 2 + 1, y0 + v * h - t / 2 + 1, x + u * w + t / 2 - 1, y0 + v * h + t / 2 - 1), fill=255) for u, v in ((a, b), (e, f)) if c != 'X']
    return np.array(im) / 255.
WORD = letters()
def text(u, v, wide):
    """ 1 on the letters, for a place from the middle, u to the right of the reader and v up """
    h, w = WORD.shape; k = w / wide; i, j = np.round(h / 2 - v * k).astype(int), np.round(w / 2 + u * k).astype(int); ok = (i >= 0) & (i < h) & (j >= 0) & (j < w); out = np.zeros(np.shape(u)); out[ok] = WORD[i[ok], j[ok]]; return out

def paint(name, p, n):
    """ Colour of places on the clothes, 0 to 1 """
    c = np.tile(COAL, (len(p), 1)); x, y, side = p.T; z = np.abs(side); q = p * V(1, 1, 0) + np.stack([0 * z, 0 * z, z], 1); noise = np.sin(x * 91 + y * 57) * np.sin(z * 83 - y * 41) * .5 + np.sin(x * 23 + z * 31 + y * 17) * .5
    def panel(d, colour, seam=True, stitch=True, along=None):
        """ Patch of cloth or leather: colour, a dark seam on its edge and a row of stitches inside """
        nonlocal c
        c[d < 0] = colour
        if seam: k = np.clip(1 - np.abs(d) / .0024, 0, 1)[:, None] * .75; c = c * (1 - k) + BLACK * .5 * k
        if stitch: k = (np.abs(d + .0068) < .0011) & (((along if along is not None else x + y + z) * 95 % 1) < .62); c[k] = c[k] * .45 + (WHITE if np.mean(colour) < .5 else GREY) * .55
    if name == 'suit':
        s, t = along_arm(q), along_leg(q); r = q - SHOULDER; o = r @ ARM_OUTSIDE; arc = np.arctan2(x, o) * .055; l = q - HIP; turn = np.arctan2(l @ LEG_FRONT, l @ LEG_SIDE); wide = turn * .078
        arm = (torso(q) - sleeve(q) > .0) & (s > .0); leg = ~arm & ((trouser(q) < torso(q)) & (y < .93) | (y < .84)); trunk = ~arm & ~leg; far = 9.
        hide = lambda d, on: np.where(on, d, far)
        ribs = (np.sin(y * 520) > .1)[:, None]; c[:] = np.where(ribs & trunk[:, None] & (z > .10)[:, None], BLACK, COAL)
        front, back = trunk & (x > -.005), trunk & (x <= -.005)
        panel(hide(polygon(z, y, [(0, 1.052), (.078, 1.052), (.094, 1.16), (.138, 1.28), (.150, 1.40), (.095, 1.46), (0, 1.46)]), front), RED)
        panel(hide(polygon(z, y, [(.100, 1.052), (.128, 1.052), (.140, 1.16), (.180, 1.27), (.172, 1.36), (.152, 1.30), (.112, 1.17)]), front), WHITE)
        panel(hide(polygon(z, y, CHEST), front), RED * 1.08)
        emblem = np.minimum(polygon(z, y, [(0, 1.215), (.066, 1.292), (.066, 1.326), (0, 1.250)]), polygon(z, y, [(0, 1.268), (.066, 1.344), (.052, 1.358), (0, 1.300)])); panel(hide(emblem, front), WHITE, True, False)      # Two plain chevrons
        for rib in RIBS: panel(hide(polygon(z, y, rib), front), COAL, True, False)
        panel(hide(polygon(z, y, [(0, 1.29), (.115, 1.27), (.155, 1.32), (.150, 1.42), (.08, 1.48), (0, 1.48)]), back), RED); panel(hide(polygon(z, y, [(.095, 1.052), (.125, 1.052), (.138, 1.16), (.172, 1.265), (.125, 1.265), (.106, 1.17)]), back), WHITE)
        panel(hide(polygon(z, y, BACK), back), BLACK, True, False)
        belt = np.abs(y - 1.03) - .018; panel(hide(belt, trunk), BLACK, True, False); panel(hide(np.maximum(np.abs(y - 1.03) - .012, z - .030), front), STEEL * .8, True, False)
        panel(hide(np.maximum(np.abs(arc) - .088, np.maximum(-.02 - s, s - .245 - .5 * np.abs(arc))), arm), RED, along=s); panel(hide(polygon(arc, s, [(-.082, .345), (.082, .345), (.062, .56), (-.062, .56)]), arm), RED, along=s)
        for a, b, w in ((.075, .255, .021), (.355, .475, .019)): panel(hide(polygon(arc + .010, s, [(-w, a), (w, a + .015), (w * .8, b), (-w * .8, b - .015)]), arm), WHITE, along=s)
        c[arm & (np.abs(s - .30) < .045) & (np.sin(s * 560) > .2)] *= .62                                   # Stretch cloth at the elbow
        panel(hide(polygon(wide, t, [(.030, .02), (.155, .05), (.165, .20), (.140, .335), (.035, .335), (.022, .20)]), leg), RED, along=t); panel(hide(polygon(wide, t, [(-.022, -.06), (.018, -.06), (.012, .15), (.024, .335), (-.018, .335), (-.030, .15)]), leg), WHITE, along=t)
        panel(hide(polygon(wide, t, [(-.10, .02), (-.036, .02), (-.043, .15), (-.030, .30), (-.075, .28)]), leg), RED * .9, along=t); panel(hide(polygon(wide, t, [(-.02, .48), (.13, .50), (.12, .70), (-.03, .70)]), leg), RED, along=t); panel(hide(polygon(wide, t, [(.0, .50), (.028, .50), (.024, .70), (.0, .70)]), leg), WHITE, along=t)
        c[leg & (np.abs(t - .425) < .075) & (np.sin(t * 480) > .2)] *= .62
        name_ = back & (text(side, y - 1.448 + .012, .20) > .5) & (y > 1.40); c[name_] = WHITE; name_ = front & (text(-side, y - 1.415, .115) > .5); c[name_] = WHITE
        c[y > 1.465] = BLACK
    elif name == 'helmet':
        q = q + LOWER; y = y + LOWER[1]; a, v = around(q), polygon(around(q), y, VISOR); glass = (v < -.0005) & (x > 0); c[:] = RED * 1.06; swoosh = polygon(x, y, [(.055, 1.640), (.10, 1.615), (.06, 1.602), (-.05, 1.632), (-.15, 1.690), (-.15, 1.722), (-.05, 1.668)])
        c[(swoosh < 0) & (z > .055)] = WHITE; c[np.abs(swoosh) * (z > .055) + (z <= .055) < .0016] = BLACK
        top = z - .050 - .015 * smooth(-x, -.05, .12); up = (y > 1.70) | (x < -.09) & (y > 1.60); c[up & (np.abs(top - .010) < .010)] = WHITE; c[up & (top < 0)] = BLACK
        c[(y < 1.606) & (z < .046) & (x > .1)] = BLACK; c[(y < 1.562 - .10 * (x - .05))] = BLACK * .8
        for vent in (polygon(z, y, [(0, 1.578), (.026, 1.578), (.034, 1.597), (0, 1.597)]), polygon(a, y, [(.052, 1.580), (.098, 1.592), (.102, 1.606), (.055, 1.600)])): c[(vent < .001) & (x > .02)] = BLACK * .35
        c[(y > 1.74) & (polygon(x, z, [(.050, .033), (.070, .037), (.070, .046), (.050, .051)]) < 0)] = BLACK * .3
        c[(np.abs(v) < .0035) & (x > 0)] = BLACK * .4; c[glass | (shell(q) < -.012)] = BLACK * .55
        pivot = np.hypot(a - .182, y - 1.686); c[(pivot < .011) & (x > -.06)] = COAL; c[(pivot < .004) & (x > -.06)] = STEEL
    elif name == 'face':
        tone = hexa('#b98262'); warm = np.exp(-((y - 1.632) / .012) ** 2) * .35 + np.exp(-(np.hypot(z - .040, y - 1.640) / .014) ** 2) * .3; c[:] = tone * (1 + .03 * noise[:, None]); c = c * (1 - warm[:, None]) + hexa('#b9654c') * warm[:, None]
        round_ = np.hypot((z - EYE[2]) / 1.45, (y - EYE[1]) / .95); c[round_ < .0152] = tone * .72; c[(np.abs(round_ - .0112) < .0016) & (y > EYE[1])] = hexa('#2a1a14'); b = polygon(z, y, BROW); c[(b < .0006) & (np.sin(z * 2600 + y * 1500) > -.75)] = hexa('#2b1c14')
        o = polygon(z, y, OPEN); c[o > 0] = BLACK * 1.1; c[(o > .004) & (o < .0052)] = GREY * .7; c[x < .02] = BLACK
    elif name == 'eye':
        g = p * V(1, 1, 0) + np.stack([0 * z, 0 * z, z], 1) - EYE; r = np.hypot(g[:, 1], g[:, 2]); c[:] = hexa('#e6dfd6'); c[(r < .0060) & (g[:, 0] > 0)] = hexa('#5b3a22'); c[(np.abs(r - .0058) < .0005) & (g[:, 0] > 0)] = hexa('#2a1a10'); c[(r < .0026) & (g[:, 0] > 0)] = BLACK * .2; c[(np.hypot(g[:, 1] - .0022, g[:, 2] - .0018) < .0009) & (g[:, 0] > 0)] = 1; return c
    elif name == 'lid':
        c[:] = hexa('#a87256'); c[y - EYE[1] < .0066] = hexa('#2a1a14')
    elif name == 'visor': c[:] = hexa('#39434f'); return c
    elif name == 'boot':
        turn = np.arctan2(z - .113, x + .02); plate = polygon(turn, y * 4, [(-.75, .62), (.75, .62), (.85, 1.0), (.62, 1.40), (-.62, 1.40), (-.85, 1.0)]) / 4; high = y > .13
        c[:] = BLACK * 1.15; panel(np.where(high, plate, 9.), RED, True, False); panel(np.where(high, np.maximum(plate + .012, np.abs(turn) - .20), 9.), WHITE, True, False); c[(y > .345)] = COAL
        panel(np.where(y > .03, polygon(x, y, [(.02, .098), (.06, .115), (.105, .080), (.098, .045), (.03, .045)]), 9.), RED * .95, True, True); c[(x > .128) & (y > .032)] = GREY * .8
        for at in (.165, .222, .300): c[(np.abs(y - at - .008 * np.cos(turn)) < .010) & (turn > -.75) & (turn < 2.35)] = BLACK * .8; c[(np.abs(y - at) < .0085) & (np.abs(x + .012) < .020) & (z > .163)] = STEEL
        c[y < .030] = GREY * .55; c[(y < .026) & (y > .004) & (np.sin(x * 420) > .1)] = BLACK * .8; under = n[:, 1] < -.7; c[under & (y < .02)] = BLACK * .9; c[under & (y < .02) & ((np.sin(x * 330) > .2) | (np.abs(z - .117) < .004))] = BLACK * .35
    elif name == 'glove':
        r = q - WRIST; s, f, m = r @ ARM_DIRECTION, r[:, 0], r @ PALM; palm = n @ PALM > .15; c[:] = RED; c[palm] = COAL
        grip = palm & (s > .03) & (np.sin(s * 700) * np.sin(f * 700) > .1); c[grip] = BLACK * .8; back = ~palm
        knuckle = polygon(f, s, [(-.036, .062), (.036, .062), (.040, .088), (.034, .098), (-.036, .096), (-.041, .086)]); panel(np.where(back, knuckle, 9.), BLACK, True, False); c[back & (np.abs(knuckle + .010) < .0012)] = GREY
        c[back & (np.abs(s - .055) < .0012) & (np.abs(f) < .036)] = BLACK; stripe = back & (np.abs(f + .004) < .009) & (s > .018) & (s < .052); c[stripe] = WHITE
        for side_, *_ in FINGER: c[back & (s > .104) & (s < .124) & (np.abs(f - side_ * 1.06) < .0068)] = BLACK
        c[(s > .100) & (np.abs(s - .132) < .0011)] *= .5; c[np.abs(s - .004) < .013] = BLACK; c[(np.abs(s - .004) < .009) & (np.abs(f) < .016) & back] = GREY; c[s < -.010] = BLACK * 1.2; c[np.abs(s + .038) < .010] = RED; c[np.abs(s + .075) < .009] = COAL
    else:
        g = q - (HIP if name == 'knee' else SHOULDER)
        if name == 'knee':
            s, arc = g @ LEG_DIRECTION - LEG[0], np.arctan2(g @ LEG_SIDE, g @ LEG_FRONT) * .068; d = np.hypot(arc, s); c[:] = COAL * .95; c[(np.abs(arc) < .012) & (np.abs(s) > .062)] = RED
            c[d < .036] = GREY * .85; c[np.abs(d - .036) < .003] = BLACK * .6; c[np.abs(d - .016) < .0022] = BLACK * .6; c[d < .0145] = WHITE * .9; c[d < .006] = STEEL; c[np.abs(np.abs(s) - .052) < .0036] = BLACK * .45
        elif name == 'elbow':
            s, arc = g @ ARM_DIRECTION - .30, np.arctan2(g @ ARM_OUTSIDE, -g[:, 0]) * .055; d = np.hypot(arc, s); c[:] = COAL; c[d < .026] = GREY * .8; c[np.abs(d - .026) < .0024] = BLACK * .6; c[np.abs(np.abs(s) - .040) < .0032] = BLACK * .45; c[(np.abs(arc) < .009) & (np.abs(s) > .05)] = RED
        else:
            s, arc = g @ ARM_DIRECTION, np.arctan2(g[:, 0], g @ ARM_OUTSIDE + .01) * .07; c[:] = COAL; d = polygon(arc, s, [(-.03, -.03), (.03, -.03), (.026, .035), (-.026, .035)]); c[d < 0] = RED; c[np.abs(d) < .002] = BLACK * .5; c[(np.abs(arc) < .010) & (d < -.002)] = WHITE; c[np.abs(s - .052) < .003] = BLACK * .45; c[(np.abs(arc) < .014) & (s > .062) & (s < .09)] = GREY
    # Worn cloth, and a little dust on the boots and the knees
    plain = 0 if name in ('helmet', *INNER) else 1; c = c * (1 + plain * .05 * noise[:, None]); dust = plain * (smooth(y, .20, .0) * .30 + smooth(y, .62, .42) * .06) * (.65 + .35 * noise) + (.10 if name == 'knee' else 0)
    return np.clip(c * (1 - dust[:, None]) + hexa('#6b4f38') * dust[:, None], 0, 1)

def everything(p):
    """ Distance to the whole right half, for the shade in corners """
    q = p.copy(); q[:, 2] = np.abs(q[:, 2]); return np.min([f(q) for n, (f, *_) in PIECES.items() if n not in INNER], 0)

# ---------------------------------------------------------------------------------------------------------------- Mesh with its texture

HIDDEN = {'suit': [('boot', .012), ('glove', .010), ('helmet', .012), ('knee', .010), ('elbow', .009), ('cup', .009)], 'knee': [('suit', .0008)], 'elbow': [('suit', .0008)], 'cup': [('suit', .0008)], 'glove': [('suit', .004)], 'boot': [('suit', .010)], 'helmet': [], 'face': [], 'eye': [], 'lid': [], 'visor': []}

def visible(name, p, t):
    """ Leaves out what lies well below other pieces, the side of a protector against the body, and loose crumbs """
    for other, deep in HIDDEN[name]: d = PIECES[other][0](p); t = t[~(d[t] < -deep).all(1)]
    if name in ('knee', 'elbow', 'cup'): n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); t = t[(n * slope(skin, p[t].mean(1), .004)).sum(1) > 0]
    if name == 'visor': n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); g = slope(lambda q: shell(q + LOWER), p[t].mean(1), .002); t = t[(n * g).sum(1) > .5 * np.linalg.norm(n, axis=1) * np.linalg.norm(g, axis=1)]       # Only its outer side
    group = np.arange(len(p))
    while True:
        low = group.copy(); np.minimum.at(low, t.reshape(-1), np.repeat(group[t].min(1), 3)); low = low[low]
        if (low == group).all(): break
        group = low
    kind, count = np.unique(group[t[:, 0]], return_counts=True); return compact(p, t[np.isin(group[t[:, 0]], kind[count > 12])])

def charts(name, p, n):
    """ In which island of the texture a triangle belongs """
    x, y, z = p.T
    if name == 'suit':
        s, t = along_arm(p), along_leg(p); arm = (torso(p) - sleeve(p) > 0) & (s > .015); leg = ~arm & ((trouser(p) < torso(p)) & (y < .915) | (y < .84)); l = p - HIP
        out = np.where(x > -.008, 0, 1); out[arm] = np.where((p[arm] - SHOULDER) @ ARM_OUTSIDE > 0, 2, 3); outer = l @ LEG_SIDE * .92 + l @ LEG_FRONT * .38 > 0; out[leg] = np.where(outer[leg], 4, 5); return out
    if name == 'boot': return np.where(y < .0325, np.where(n[:, 1] < -.6, 2, 3), np.where(z > curve(x, MIDDLE, 1), 0, 1)) * 1
    if name == 'glove': return np.where(n @ PALM + .2 * (((p - WRIST) @ PALM) > .006) > .1, 1, 0)
    if name == 'helmet': return np.where(n[:, 1] < -.93, 1, 0) * (y < 1.54)
    return np.zeros(len(p), int)

def build(work):
    bpy.ops.wm.read_factory_settings(use_empty=True); pieces = []; k = 1.7 if FAST else 1
    for name, (f, box, cell, count, middle, look) in PIECES.items():
        P, Q = surface(f, box, cell * k); dense = weights(name, P)
        if name == 'suit': dense = soften(dense, Q, 26)
        elif name == 'glove': dense = soften(dense, Q, 6)
        p, t = visible(name, *reduce(P, Q, count, middle))
        if len(t) < count * .97: p, t = visible(name, *reduce(P, Q, count * count / len(t), middle))      # The places set free go to the rest
        n = slope(f, p, look); n /= np.linalg.norm(n, axis=1, keepdims=True).clip(1e-9)
        if middle: n[p[:, 2] == 0, 2] = 0; n /= np.linalg.norm(n, axis=1, keepdims=True).clip(1e-9)
        tree = KDTree(len(P)); [tree.insert(v, i) for i, v in enumerate(P.tolist())]; tree.balance(); W = np.zeros((len(p), len(NAMES)))
        for i, v in enumerate(p.tolist()):
            near = tree.find_n(v, 4); g = np.array([1 / (d + 1e-5) for _, _, d in near]); W[i] = (dense[[j for _, j, _ in near]] * g[:, None]).sum(0) / g.sum()
        if middle:           # The same on both sides of the middle
            seam = p[:, 2] == 0; W[seam] = (W[seam] + W[seam][:, mirror]) / 2
        fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True).clip(1e-12); chart = charts(name, p[t].mean(1), fn)
        near = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); key = np.sort(near, 1); order = np.lexsort(key.T); same = (key[order][1:] == key[order][:-1]).all(1); a, b = order[:-1][same] % len(t), order[1:][same] % len(t)
        for _ in range(3):   # A triangle alone between others joins them
            votes = np.zeros((len(t), chart.max() + 1)); np.add.at(votes, (a, chart[b]), 1); np.add.at(votes, (b, chart[a]), 1); chart = np.where(votes.max(1) >= 2, votes.argmax(1), chart)
        pieces.append(dict(name=name, P=p, N=n, T=t, W=W, chart=chart, first=chart + 10 * len(pieces))); print(name, len(P), 'to', len(p), 'points', len(t), 'triangles of one side')
    unwrap(pieces); texture(pieces, work); return pieces

DETAIL = {'face': 2.6, 'eye': 3.2, 'lid': 1.6, 'visor': .3, 'helmet': 1.45, 'glove': 1.15, 'knee': 1.2, 'cup': 1.1, 'boot': 1.0, 'elbow': 1.0, 'suit': 1.0}
def unwrap(pieces):
    """ The right side, and the left side of the torso: that one has letters on it. All else shows the same paint left and right """
    points, faces, chart, owner, base = [], [], [], [], 0
    for i, piece in enumerate(pieces):
        P, T = piece['P'], piece['T']; points.append(P); faces.append(T + base); chart.append(piece['first']); owner.append(np.full(len(T), i)); piece['twin'] = np.zeros(len(T), bool)
        if piece['name'] == 'suit':
            trunk = piece['chart'] < 2; other = np.arange(len(P)) + len(P); seam = P[:, 2] == 0; other[seam] = np.flatnonzero(seam); points.append(P * V(1, 1, -1)); faces.append(other[T[trunk]][:, [0, 2, 1]] + base); chart.append(piece['first'][trunk]); owner.append(np.full(trunk.sum(), i)); piece['twin'] = trunk; base += len(P)
        base += len(P)
    P, T, chart, owner = map(np.concatenate, (points, faces, chart, owner)); mesh = bpy.data.meshes.new('u'); mesh.from_pydata(P.tolist(), [], T.tolist()); o = bpy.data.objects.new('u', mesh); bpy.context.scene.collection.objects.link(o)
    b = bmesh.new(); b.from_mesh(mesh); b.faces.ensure_lookup_table()
    for e in b.edges: e.seam = bool(len(e.link_faces) != 2 or chart[e.link_faces[0].index] != chart[e.link_faces[1].index])
    b.to_mesh(mesh); b.free(); mesh.uv_layers.new(name='uv'); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(mesh.loops) * 2); mesh.uv_layers['uv'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2) * np.array([DETAIL[pieces[i]['name']] for i in owner])[:, None, None]; mesh.uv_layers['uv'].data.foreach_set('uv', uv.reshape(-1))
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=.007, margin_method='FRACTION', shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    mesh.uv_layers['uv'].data.foreach_get('uv', a := np.empty(len(mesh.loops) * 2)); uv = a.reshape(-1, 3, 2); at = 0; print('texture used', round(.5 * np.abs(np.linalg.det(uv[:, 1:] - uv[:, :1])).sum(), 3), 'islands', len(set(chart)))
    if '--charts' in sys.argv:       # Share of the texture and of the surface, to find a bad island
        flat, real = .5 * np.abs(np.linalg.det(uv[:, 1:] - uv[:, :1])), .5 * np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1); [print(pieces[c // 10]['name'], c % 10, (chart == c).sum(), round(flat[chart == c].sum(), 4), round(real[chart == c].sum(), 4)) for c in sorted(set(chart))]; worst = np.argsort(-flat / (real + 1e-6))[:14]; print(np.round(np.c_[P[T[worst]].mean(1), flat[worst] * 1e4, real[worst] * 1e4, chart[worst]], 3))
    for piece in pieces:
        n = len(piece['T']); piece['uv'] = uv[at:at + n]; at += n; piece['other'] = piece['uv'].copy()
        if piece['twin'].any(): m = piece['twin'].sum(); piece['other'][piece['twin']] = uv[at:at + m][:, [0, 2, 1]]; at += m

def texture(pieces, work):
    S = SIZE * 2; colour = np.zeros((S, S, 3)); done = np.zeros((S, S), bool)
    for piece in pieces:
        f, look = PIECES[piece['name']][0], PIECES[piece['name']][5]; at, P, N = [], [], []
        for sign, uvs, faces in ((1, piece['uv'], range(len(piece['T']))), (-1, piece['other'], np.flatnonzero(piece['twin']))):
            for i in faces:
                uv = uvs[i] * S; t = piece['T'][i]; lo, hi = np.floor(uv.min(0) - 1).astype(int).clip(0), np.ceil(uv.max(0) + 1).astype(int).clip(0, S - 1); gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); q = np.stack([gx + .5, gy + .5], -1).reshape(-1, 2) - uv[0]
                e1, e2 = uv[1] - uv[0], uv[2] - uv[0]; area = e1[0] * e2[1] - e1[1] * e2[0]
                if abs(area) < 1e-9: continue
                b = (q[:, 0] * e2[1] - q[:, 1] * e2[0]) / area; c = (e1[0] * q[:, 1] - e1[1] * q[:, 0]) / area; ok = (b >= -.06) & (c >= -.06) & (b + c <= 1.06)
                w = np.stack([1 - b - c, b, c], 1)[ok]; side = V(1, 1, sign); at.append(np.stack([gy.ravel()[ok], gx.ravel()[ok]], 1)); P.append(w @ piece['P'][t] * side); N.append(w @ piece['N'][t] * side)
        at, P, N = map(np.concatenate, (at, P, N)); half = P * V(1, 1, 0); half[:, 2] = np.abs(P[:, 2]); own = N.copy(); own[:, 2] *= np.where(P[:, 2] < 0, -1, 1); own /= np.linalg.norm(own, axis=1, keepdims=True).clip(1e-9)
        c = paint(piece['name'], P, own)
        # Shade in corners, and the light on folds too small for the mesh
        dark = np.zeros(len(P))
        for far, k in ((.006, .30), (.018, .35), (.05, .30), (.11, .25)): dark += k * np.clip(1 - everything(half + own * far) / far, 0, 1)
        fine = slope(f, half, .0018); fine /= np.linalg.norm(fine, axis=1, keepdims=True).clip(1e-9); light = (fine - own) @ V(.35, .8, .1)
        c = c * (1 - (.18 if piece['name'] in INNER else .62) * np.clip(dark, 0, 1))[:, None] * np.clip(1 + (.2 if piece['name'] in ('helmet', *INNER) else .55) * light, .6, 1.4)[:, None]
        colour[at[:, 0], at[:, 1]] = c; done[at[:, 0], at[:, 1]] = True
    small = (colour * done[..., None]).reshape(SIZE, 2, SIZE, 2, 3).sum((1, 3)); count = done.reshape(SIZE, 2, SIZE, 2).sum((1, 3)); image = small / count.clip(1)[..., None]; filled = count > 0
    for _ in range(20):      # Paint runs over the edges of the islands
        total, near = np.zeros_like(image), np.zeros(filled.shape)
        for a, b in ((0, 1), (0, -1), (1, 1), (1, -1)): total += np.roll(image * filled[..., None], b, a); near += np.roll(filled, b, a)
        new = ~filled & (near > 0); image[new] = total[new] / near[new][:, None]; filled |= new
    image[~filled] = image[filled].mean(0); Image.fromarray((np.clip(image, 0, 1)[::-1] * 255 + .5).astype('u1')).save(f'{work}/mechanic.webp', quality=86, method=6)

KIND = {'helmet': 1, 'eye': 1, 'visor': 2}       # Matt cloth, what shines, and glass
def assemble(pieces):
    """ Both sides, as one list of points """
    out = []; base = 0
    for piece in pieces:
        for sign, uv in ((1, piece['uv']), (-1, piece['other'])):
            T = piece['T'].reshape(-1); key = np.concatenate([T[:, None], np.round(uv.reshape(-1, 2) * 65535)], 1).astype(int); u, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); v = T[first]; t = back.reshape(-1, 3); W = piece['W'][v]
            if sign < 0: W = W[:, mirror]; t = t[:, [0, 2, 1]]
            j, w = four(W); out.append((piece['P'][v] * V(1, 1, sign), piece['N'][v] * V(1, 1, sign), uv.reshape(-1, 2)[first], j, w, t + base, np.full(len(t), KIND.get(piece['name'], 0)), np.full(len(t), piece['name'] in INNER))); base += len(v)
    P, N, U, J, W, T, gloss, inner = (np.concatenate([a[i] for a in out]) for i in range(8)); U = np.stack([U[:, 0], 1 - U[:, 1]], 1); return dict(P=P, N=N, U=U, J=J, W=W, T=T, gloss=gloss, inner=inner)

LITE = """
import { readFileSync, writeFileSync } from 'fs'
const { MeshoptSimplifier: M } = await import(process.argv[1]); await M.ready
const work = process.argv[2], read = (name) => new Float32Array(readFileSync(`${work}/${name}`).buffer.slice(0)), T = new Uint32Array(readFileSync(`${work}/lite.t`).buffer.slice(0))
const [ out, error ] = M.simplifyWithAttributes(T, read('lite.p'), 3, read('lite.a'), 5, [ 0.12, 0.12, 0.12, 0.5, 0.5 ], null, Number(process.argv[3]) * 3, 0.2, [ 'Permissive' ])
writeFileSync(`${work}/lite.o`, out); console.log('lite', out.length / 3, 'triangles, error', error)
"""
def lighter(body, count, work):
    """ The same paint and bones with a quarter of the triangles """
    body['P'].astype('f4').tofile(f'{work}/lite.p'); np.concatenate([body['N'], body['U']], 1).astype('f4').tofile(f'{work}/lite.a'); body['T'][~body['inner']].astype('u4').tofile(f'{work}/lite.t')
    print(subprocess.run(['node', '--input-type=module', '-e', LITE, f'{HERE}/../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js', work, str(count)], check=True, capture_output=True, text=True).stdout.strip())
    t = np.fromfile(f'{work}/lite.o', 'u4').reshape(-1, 3); P, T, N, U, J, W = compact(body['P'], t, body['N'], body['U'], body['J'], body['W']); return dict(P=P, N=N, U=U, J=J, W=W, T=T, gloss=np.zeros(len(T), int))

# --------------------------------------------------------------------------------------------------------------------------- Movement

def turn(axis, angle):
    """ Rotation around an axis, in radians """
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis); c, s = np.cos(angle), np.sin(angle); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + s * K + (1 - c) * K @ K
def aim(yaw=0, lean=0, tilt=0):
    """ Degrees: to the left, forward, to the right """
    return turn((0, 1, 0), np.radians(yaw)) @ turn((0, 0, 1), -np.radians(lean)) @ turn((1, 0, 0), np.radians(tilt))
def quaternion(R):
    k = np.array([1 + R[0, 0] + R[1, 1] + R[2, 2], 1 + R[0, 0] - R[1, 1] - R[2, 2], 1 - R[0, 0] + R[1, 1] - R[2, 2], 1 - R[0, 0] - R[1, 1] + R[2, 2]]); i = int(k.argmax()); a, b, c = R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]; d, e, f = R[1, 0] + R[0, 1], R[0, 2] + R[2, 0], R[2, 1] + R[1, 2]
    q = [V(a, b, c, k[0]), V(k[1], d, e, a), V(d, k[2], f, b), V(e, f, k[3], c)][i]; return q / np.linalg.norm(q)
def part_way(A, B, t):
    """ Rotation between two others, the short way """
    q = quaternion(A.T @ B); q = q if q[3] >= 0 else -q; angle = 2 * np.arctan2(np.linalg.norm(q[:3]), q[3]); return A if angle < 1e-7 else A @ turn(q[:3], angle * t)
def frame(direction, pole):
    x = direction / np.linalg.norm(direction); y = pole - x * (pole @ x); y /= np.linalg.norm(y); return np.stack([x, y, np.cross(x, y)], 1)

def limb(start, end, lengths, pole, rest, rest_pole):
    """ Upper and lower half of an arm or a leg, bent toward the pole. Also how far the end is out of reach """
    a, b = lengths; line = end - start; long = np.linalg.norm(line); reach = min(long, (a + b) * .9995); line = line / long; along = (a * a - b * b + reach * reach) / (2 * reach); side = pole - line * (pole @ line); side /= np.linalg.norm(side)
    middle = start + line * along + side * np.sqrt(max(0, a * a - along * along)); home = frame(rest, rest_pole).T; return frame(middle - start, pole) @ home, frame(end - middle, pole) @ home, long - reach

def between(a, b, t):
    """ A pose on the way from one to another. t is one number, or one for each part """
    out = {}
    for k in a:
        w = t.get(k, t['all']) if isinstance(t, dict) else t; out[k] = a[k] * (1 - w) + b[k] * w
    return out

def stance(**more):
    """
    Standing at ease. trunk: yaw, lean, tilt in degrees for hips, spine, chest, neck, head. foot: x and z of the ball, height, heel up in degrees,
    yaw, how flat the toes stay. hand: middle of the fist, finger direction, palm direction; "hold" is 0 for a hanging arm, "swing" moves that one
    """
    p = dict(at=V(-.010, .947, 0), trunk=np.array([(0, 0, 0), (0, 1, 0), (0, 3, 0), (0, 6, 0), (0, 4, 0)], float), reach=V(0, 0))
    for tag, k in (('r', 1), ('l', -1)):
        p |= {f'foot_{tag}': V(.105, k * .128, 0, 0, -k * 8, 1), f'knee_{tag}': V(1, 0, k * .26), f'hold_{tag}': V(0), f'swing_{tag}': V(.03, 0, 0), f'hand_{tag}': np.array([(.2, .9, k * .2), (0, -1, 0), (0, 0, -k)], float), f'elbow_{tag}': V(-1, -.25, k * .35), f'curl_{tag}': V(24, 26, 8)}
    return p | more

def solve(pose, body, ground=()):
    """ World rotation of each bone and the place of the hips. "ground" names what has to touch y = 0: foot_r, foot_l, knee_r """
    pose = {k: np.array(v, float) for k, v in pose.items()}; miss = 0
    for attempt in range(9):
        R, P = {'root': np.eye(3)}, {'root': V(0, 0, 0)}; P['hips'] = pose['at'].copy()
        for name, angles in zip(('hips', 'spine', 'chest', 'neck', 'head'), pose['trunk']): R[name] = aim(*angles)
        def place(name): parent = BONES[name][0]; P[name] = P[parent] + R[parent] @ (REST[AT[name]] - REST[AT[parent]])
        for name in ('spine', 'chest', 'neck', 'head'): place(name)
        miss = 0
        for i, (tag, k) in enumerate((('r', 1), ('l', -1))):
            m = V(1, 1, k); n = lambda name: f'{name}_{tag}'
            # Leg. The heel goes up around the ball, the toes go up around the heel
            x, z, height, up, yaw, flat = pose[n('foot')]; Y = aim(yaw); F = Y @ turn((0, 0, 1), -np.radians(up)); ball = V(x, BALL[1] + height, z); heel = V(-.100, 0, .115)
            ankle = ball - F @ ((BALL - ANKLE) * m) if up >= 0 else ball + Y @ ((heel - BALL) * m) + F @ ((ANKLE - heel) * m)
            R[n('foot')] = F; R[n('toes')] = part_way(F, Y, flat) if up > 0 else F
            for name in ('hipFold', 'upperLeg'): place(n(name))
            a, b, far = limb(P[n('upperLeg')], ankle, LEG, aim(0) @ pose[n('knee')], LEG_DIRECTION * m, V(1, 0, 0)); miss = max(miss, far); R[n('upperLeg')], R[n('lowerLeg')] = a, b
            R[n('hipFold')], R[n('knee')] = part_way(R['hips'], a, .5), part_way(a, b, .5); [place(n(name)) for name in ('knee', 'lowerLeg', 'foot', 'toes')]
            # Arm: hanging from the shoulder, or holding something at a place in the world
            hold = pose[n('hold')][0]; R[n('shoulder')] = R['chest'] @ turn((0, 1, 0), k * np.radians(13) * hold + k * pose['reach'][i]) @ turn((1, 0, 0), k * np.radians(5) * (1 - hold)); place(n('shoulder')); [place(n(name)) for name in ('shoulderFold', 'upperArm')]
            Q = aim(pose['trunk'][2][0]); fist, fingers, palm = pose[n('hand')]; swing = pose[n('swing')]; down = Q @ V(.12 + swing[0] * .8, -1, k * -.04); inward = Q @ V(-.25, 0, -k)
            home = frame(ARM_DIRECTION * m, PALM * m).T; H = part_way(frame(down, inward) @ home, frame(fingers, palm) @ home, hold); R[n('hand')] = H
            hanging = P[n('upperArm')] + Q @ V(swing[0], -.535 + abs(swing[0]) * .22 + swing[1], k * (.075 + swing[2])); wrist = hanging * (1 - hold) + (fist - H @ (GRIP * m)) * hold
            a, b, far = limb(P[n('upperArm')], wrist, ARM, Q @ pose[n('elbow')], ARM_DIRECTION * m, V(-1, 0, 0)); miss = max(miss, far)
            # The lower arm takes half of the twist of the hand
            q = quaternion(b.T @ H); twist = 2 * np.arctan2(q[:3] @ (ARM_DIRECTION * m), q[3]); twist = (twist + np.pi) % (2 * np.pi) - np.pi; b = b @ turn(ARM_DIRECTION * m, twist * .5)
            R[n('upperArm')], R[n('lowerArm')] = a, b; R[n('shoulderFold')], R[n('elbow')] = part_way(R[n('shoulder')], a, .5), part_way(a, b, .5); [place(n(name)) for name in ('elbow', 'lowerArm', 'hand')]
            for name in ('eye', 'lid'): R[n(name)] = R['head']; place(n(name))
            c = np.radians(pose[n('curl')]); R[n('fingers')] = H @ turn((k, 0, 0), c[0]); R[n('fingertips')] = R[n('fingers')] @ turn((k, 0, 0), c[1]); R[n('thumb')] = H @ turn(np.cross(ARM_DIRECTION * m, -V(1, 0, 0)) * k + V(k, 0, 0) * .4, c[2]); [place(n(name)) for name in ('fingers', 'fingertips', 'thumb')]
        if body is None: break
        # Settled on the ground with the points of the mesh: what should touch it does, nothing goes below it
        worst = 0
        for part in ('foot_r', 'foot_l', 'knee_r'):
            low = skinned(body, R, P, body['parts'][part])[:, 1].min()
            if part in ground or low < 0:
                worst = max(worst, abs(low))
                if part == 'knee_r': pose['at'][1] -= low
                else: pose[part][2] -= low
        if worst < 2e-4: break
    return R, P, miss, pose

def skinned(body, R, P, which=slice(None), normals=False):
    """ Points of the mesh in a pose, as the graphics card does it """
    M = np.stack([R[n] for n in NAMES]); T = np.stack([P[n] for n in NAMES]) - np.einsum('nij,nj->ni', M, REST); j, w = body['J'][which], body['W'][which] / 255.; m = np.einsum('vk,vkij->vij', w, M[j])
    p = np.einsum('vij,vj->vi', m, body['P'][which]) + np.einsum('vk,vki->vi', w, T[j])
    return (p, np.einsum('vij,vj->vi', m, body['N'][which])) if normals else p

def parts(body):
    """ Points of the boots and of the right knee """
    p, side = body['P'], body['P'][:, 2]; body['parts'] = {'foot_r': np.flatnonzero((p[:, 1] < .12) & (side > 0)), 'foot_l': np.flatnonzero((p[:, 1] < .12) & (side < 0)), 'knee_r': np.flatnonzero((p[:, 1] > .36) & (p[:, 1] < .68) & (side > 0) & (side < .3))}

FULL = 2 * np.pi
KNEEL = stance(at=V(-.115, .50, .0), trunk=np.array([(0, 16, 0), (0, 30, 0), (0, 42, 0), (0, 42, 0), (0, 44, 0)], float), foot_r=V(-.405, .135, 0, 68, -4, 1), foot_l=V(.375, -.185, 0, 0, 10, 1), knee_r=V(1, -.35, .10), knee_l=V(1, .3, -.22))
FIST = V(62, 70, 34)

def plug_pose(t):
    """ On one knee: both fists on a T-shaped handle, pushing and twisting a plug into the tyre """
    push = smooth(np.sin(FULL * t) * .5 + .5, .0, 1); twist = np.sin(FULL * t * 2) * 9; x = .500 + .030 * push; p = {k: v.copy() for k, v in KNEEL.items()}; p['trunk'][1:, 1] += push * V(2, 4, 3, 2); p['trunk'][2:, 0] += twist * V(.2, .1, .05); p['at'][0] += .006 * push
    a = np.radians(twist); c = np.cos(a); s = np.sin(a)
    for tag, k in (('r', 1), ('l', -1)): p |= {f'hold_{tag}': V(1), f'hand_{tag}': np.array([(x, .425 + s * k * .046, k * c * .046), (.90, -.42, -k * .10), (-.40, -.90, 0)], float), f'elbow_{tag}': V(-.6, -.55, k * .85), f'curl_{tag}': FIST}
    return p, ('foot_r', 'foot_l', 'knee_r')

def pump_pose(t):
    """ The right hand presses the air hose on the valve, the left one holds the gauge up to be read """
    beat = np.sin(FULL * t); p = {k: v.copy() for k, v in KNEEL.items()}; p['trunk'] += np.array([(0, 0, 0), (0, -6, 0), (0, -9 + .8 * beat, 0), (6, -2, 0), (12, -2 + 1.5 * np.sin(FULL * t + 1), 0)])
    p |= dict(hold_r=V(1), hand_r=np.array([(.492 + .005 * np.sin(FULL * t * 2), .405, .085), (.88, -.46, -.10), (-.42, -.88, -.2)], float), elbow_r=V(-.6, -.6, .8), curl_r=V(58, 62, 40), hold_l=V(1), hand_l=np.array([(.395, .735 + .006 * beat, -.085), (.62, .38, .55), (-.60, .55, .25)], float), elbow_l=V(-.4, -1, -.45), curl_l=V(46, 50, 30))
    return p, ('foot_r', 'foot_l', 'knee_r')

def idle_pose(t):
    b = np.sin(FULL * t); p = stance(); p['at'] += V(0, -.002 * b, .012 * np.sin(FULL * t + .6)); p['trunk'] += np.array([(0, 0, -.8 * b), (0, 0, .4 * b), (2 * b, 1.2 * np.sin(FULL * t * 2), .6 * b), (5 * b, 0, 0), (13 * np.sin(FULL * t), 2 * np.sin(FULL * t * 2), 0)])
    for tag in 'rl': p[f'swing_{tag}'] = V(.035 + .006 * b, .004 * np.sin(FULL * t * 2), 0)
    return p, ('foot_r', 'foot_l')

STRIDE, STEP = 1.36, .6       # Metres for two steps, share of the time that a foot is on the ground
def walk_pose(t):
    a = FULL * t; p = stance(); p['at'] = V(0, .927 - .012 * np.cos(2 * a - FULL * .06), .016 * np.sin(a)); swing = np.cos(a - .15)
    p['trunk'] = np.array([(7 * swing, 1, 2.2 * np.sin(a)), (2 * swing, 2, 0), (-7 * swing, 4, -1 * np.sin(a)), (-3 * swing, 5, 0), (0, 5, 0)], float)
    for tag, k, f in (('r', 1, t % 1), ('l', -1, (t + .5) % 1)):
        along = lambda f: .115 + STRIDE * (.27 - f)
        if f < STEP: x = along(f); up = -21 * (1 - smooth(f, -.02, .11)) + 44 * smooth(f, .32, .66); lift = 0; flat = 1
        else:
            u = (f - STEP) / (1 - STEP); h = 1 - STEP; x = (2 * u ** 3 - 3 * u * u + 1) * along(STEP) + (u ** 3 - 2 * u * u + u) * -STRIDE * h + (3 * u * u - 2 * u ** 3) * along(0) + (u ** 3 - u * u) * -STRIDE * h
            up = np.interp(u, np.linspace(0, 1, 9), [38.5, 50, 49, 38, 22, 5, -9, -18, -20.4]); lift = .050 * np.sin(np.pi * u) ** 1.3; flat = 1 - smooth(u, 0, .35)
        p[f'foot_{tag}'] = V(x, k * .105, lift, up, -k * 5, flat); p[f'knee_{tag}'] = V(1, 0, k * .10); arm = -np.cos(FULL * f - .15); p[f'swing_{tag}'] = V(.05 + .20 * arm, .02, -.01); p[f'elbow_{tag}'] = V(-1, -.4, k * .3); p[f'curl_{tag}'] = V(34, 36, 14)
    return p, [f'foot_{tag}' for tag, f in (('r', t % 1), ('l', (t + .5) % 1)) if f < STEP]

def kneel_pose(t):
    """ The left foot steps forward, the right one back on its toes, then the knee goes down """
    a, (b, _) = idle_pose(0)[0], plug_pose(0); w = smooth(t, .22, .97); p = between(a, b, {'all': w, 'hold_r': smooth(t, .35, .98), 'hold_l': smooth(t, .35, .98), 'curl_r': smooth(t, .5, .95), 'curl_l': smooth(t, .5, .95), 'hand_r': smooth(t, 0, .3), 'hand_l': smooth(t, 0, .3)})
    one, two = np.clip((t - .02) / .30, 0, 1), np.clip((t - .30) / .32, 0, 1); p['foot_l'] = between(dict(f=a['foot_l']), dict(f=b['foot_l']), smooth(one, 0, 1))['f']; p['foot_l'][2] = .07 * np.sin(np.pi * one) ** 1.2; p['foot_l'][3] = 14 * np.sin(FULL * one) * (1 - one) - 0
    p['foot_r'] = between(dict(f=a['foot_r']), dict(f=b['foot_r']), smooth(two, 0, 1))['f']; p['foot_r'][2] = .06 * np.sin(np.pi * two) ** 1.2; p['foot_r'][3] = 34 * smooth(two, 0, .7) + 34 * smooth(t, .48, .92)
    p['at'] = between(dict(f=a['at']), dict(f=b['at']), smooth(t, .20, .97))['f']; p['at'][1] = a['at'][1] - .055 * smooth(t, 0, .22) + (b['at'][1] - a['at'][1] + .055) * smooth(t, .10, .92); p['at'][2] += .02 * np.sin(np.pi * one) - .025 * np.sin(np.pi * two)
    return p, [n for n, on in (('foot_l', one in (0, 1)), ('foot_r', two in (0, 1)), ('knee_r', t > .985)) if on]

def check_pose(t):
    """ Reads the gauge in the left hand, presses its button, nods """
    a = idle_pose(t)[0]; b = np.sin(FULL * t); nod = smooth(t, .62, .70) * (1 - smooth(t, .84, .92)) * np.sin((t - .62) / .3 * FULL * 2) * 5
    a['trunk'][2:] += np.array([(0, 5, 0), (8, 14, 0), (14 - 13 * b, 24 + nod, 0)]); press = smooth(t, .18, .28) * (1 - smooth(t, .44, .54)); x, y, z = .335, 1.165 + .004 * b, -.045
    a |= dict(hold_l=V(1), hand_l=np.array([(x, y, z), (.55, .42, .62), (-.62, .50, .30)], float), elbow_l=V(-.3, -1, -.3), curl_l=V(46, 50, 30), hold_r=V(1), hand_r=np.array([(x - .015, y + .02 + .012 * press, z + .115 - .02 * press), (.62, .30, -.68), (-.45, -.60, -.50)], float), elbow_r=V(-.3, -1, .45), curl_r=V(30, 42, 10 + 14 * press))
    return a, ('foot_r', 'foot_l')

def sit_pose(t):
    """ On a log or a camp chair, lower arms on the thighs """
    b = np.sin(FULL * t); p = stance(at=V(0, .548, 0)); p['trunk'] = np.array([(0, -4, 0), (0, 14, 0), (0, 27 + .9 * b, 0), (3 * b, 24, 0), (12 * np.sin(FULL * t), 17 + 3 * np.sin(FULL * t * 2), 0)], float)
    for tag, k in (('r', 1), ('l', -1)): p |= {f'foot_{tag}': V(.50 + .03 * k, k * .17, 0, 0, -k * 12, 1), f'knee_{tag}': V(1, .6, k * .22), f'hold_{tag}': V(1), f'hand_{tag}': np.array([(.455, .655 + .002 * b, k * .060), (.86, -.36, -k * .36), (-.30, -.86, -k * .36)], float), f'elbow_{tag}': V(-.5, -.5, k * .8), f'curl_{tag}': V(30, 34, 14)}
    return p, ('foot_r', 'foot_l')

# name: pose at 0 to 1, seconds, keys a second
CLIPS = {'idle': (idle_pose, 3., 15), 'walk': (walk_pose, 1., 30), 'kneel_down': (kneel_pose, 1.5, 30), 'work_plug': (plug_pose, 2., 15), 'work_pump': (pump_pose, 2.4, 15), 'stand_up': (lambda t: kneel_pose(1 - t), 1.5, 30), 'check': (check_pose, 3., 15), 'sit': (sit_pose, 3., 15)}

def bake(body):
    """ Rotations against the parent and the place of the hips, for each key """
    out = {}; parts(body)
    for name, (pose, seconds, rate) in CLIPS.items():
        count = round(seconds * rate); Q, H, far, G = [], [], 0, []
        for i in range(count + 1):
            R, P, miss, _ = solve(*(lambda p, g: (p, body, g))(*pose(i / count))); far = max(far, miss); G.append((R, P)); q = [quaternion((R[BONES[n][0]].T if BONES[n][0] else np.eye(3)) @ R[n]) for n in NAMES]; q = [a if not Q or a @ b >= 0 else -a for a, b in zip(q, Q[-1] if Q else q)]; Q.append(q); H.append(P['hips'])
        out[name] = (np.arange(count + 1) / rate, np.array(Q), np.array(H), G); print(name, count + 1, 'keys', 'out of reach by', round(far * 1000, 1), 'mm')
    return out

# ------------------------------------------------------------------------------------------------------------------------------- File

def write(path, body, lite, clips, picture):
    blob, views, accessors = bytearray(), [], []
    def view(data, target=None):
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)) | (dict(target=target) if target else {})); blob.extend(data); blob.extend(b'\0' * (-len(blob) % 4)); return len(views) - 1
    def add(a, kind, code, target=None, limits=False, normalized=False):
        a = np.ascontiguousarray(a); e = dict(bufferView=view(a.tobytes(), target), componentType=code, count=len(a), type=kind)
        if limits: b = a.reshape(len(a), -1); e.update(min=b.min(0).tolist(), max=b.max(0).tolist())
        if normalized: e['normalized'] = True
        accessors.append(e); return len(accessors) - 1
    nodes = [dict(name='mechanic_rig', children=[1, len(NAMES) + 1, len(NAMES) + 2])]
    for n in NAMES: parent = BONES[n][0]; nodes.append(dict(name=n, translation=np.round(REST[AT[n]] - (REST[AT[parent]] if parent else 0), 6).tolist()))
    for n in NAMES:
        kids = [AT[k] + 1 for k in NAMES if BONES[k][0] == n]
        if kids: nodes[AT[n] + 1]['children'] = kids
    meshes = []
    for name, m in (('mechanic', body), ('mechanic_lite', lite)):
        shapes = []
        for gloss in range(3):
            t = m['T'][m['gloss'] == gloss]
            if not len(t): continue
            P, T, N, U, J, W = compact(m['P'], t, m['N'], m['U'], m['J'], m['W']); at = dict(POSITION=add(P.astype('f4'), 'VEC3', 5126, 34962, True), NORMAL=add(N.astype('f4'), 'VEC3', 5126, 34962), TEXCOORD_0=add(U.astype('f4'), 'VEC2', 5126, 34962), JOINTS_0=add(J.astype('u1'), 'VEC4', 5121, 34962), WEIGHTS_0=add(W.astype('u1'), 'VEC4', 5121, 34962, normalized=True)); shapes.append(dict(attributes=at, indices=add(T.reshape(-1).astype('u2'), 'SCALAR', 5123, 34963), material=int(gloss)))
        meshes.append(dict(name=name, primitives=shapes)); nodes.append(dict(name=name, mesh=len(meshes) - 1, skin=0))
    # Where a tool sits in a closed fist
    for tag, k in (('r', 1), ('l', -1)): nodes[AT[f'hand_{tag}'] + 1]['children'].append(len(nodes)); nodes.append(dict(name=f'grip_{tag}', translation=np.round(GRIP * V(1, 1, k), 6).tolist()))
    bind = np.tile(np.eye(4), (len(NAMES), 1, 1)); bind[:, 3, :3] = -REST; skin = dict(name='mechanic', joints=[i + 1 for i in range(len(NAMES))], skeleton=1, inverseBindMatrices=add(bind.reshape(-1, 16).astype('f4'), 'MAT4', 5126)); animations = []
    for name, (time, Q, H, _) in clips.items():
        whole, start = add(time.astype('f4'), 'SCALAR', 5126, limits=True), None; channels, samplers = [], []
        def track(node, path, still, make):
            nonlocal start
            if still and start is None: start = add(time[:1].astype('f4'), 'SCALAR', 5126, limits=True)
            samplers.append(dict(input=start if still else whole, output=make(1 if still else len(time)))); channels.append(dict(sampler=len(samplers) - 1, target=dict(node=node, path=path)))
        track(AT['hips'] + 1, 'translation', False, lambda n: add(H.astype('f4'), 'VEC3', 5126))
        for i, n in enumerate(NAMES[1:], 1): q = np.round(Q[:, i] * 32767).astype('i2'); track(i + 1, 'rotation', bool((np.abs(q - q[0]) < 8).all()), lambda n: add(q[:n], 'VEC4', 5122, normalized=True))
        animations.append(dict(name=name, samplers=samplers, channels=channels))
    image = view(open(picture, 'rb').read()); look = lambda name, rough: dict(name=name, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=rough))
    g = dict(asset=dict(version='2.0'), extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'], scene=0, scenes=[dict(nodes=[0])], nodes=nodes, meshes=meshes, skins=[skin], animations=animations, materials=[look('suit', .78), look('gloss', .14), look('glass', .08) | dict(alphaMode='BLEND')], textures=[dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=0)))], images=[dict(mimeType='image/webp', bufferView=image)],
             samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))

if __name__ == '__main__':
    import pickle
    folder = [a for a in sys.argv[1:] if not a.startswith('--')]; work = folder[0] if folder else tempfile.mkdtemp(); os.makedirs(work, exist_ok=True); saved = f'{work}/body.pickle'
    if '--clips' in sys.argv and os.path.exists(saved): body, lite = pickle.load(open(saved, 'rb'))       # Only the movement changed
    else: body = assemble(build(work)); lite = lighter(body, 3450, work); pickle.dump((body, lite), open(saved, 'wb'))
    print('mechanic', len(body['P']), 'points', len(body['T']), 'triangles; lite', len(lite['P']), len(lite['T']))
    clips = bake(body); pickle.dump(clips, open(f'{work}/clips.pickle', 'wb')); write(f'{work}/plain.glb', body, lite, clips, f'{work}/mechanic.webp')
    if '--draft' not in sys.argv:        # Packed the way the game already reads its other models
        subprocess.run([f'{HERE}/../node_modules/.bin/gltf-transform', 'draco', f'{work}/plain.glb', OUT, '--quantize-position', '14', '--quantize-normal', '9', '--quantize-texcoord', '12'], check=True, stdout=subprocess.DEVNULL); print(OUT, os.path.getsize(OUT), 'bytes')
