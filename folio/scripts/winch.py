"""
The winch of the cars, made in Blender: the bracket on the bumper with its four rollers and the drum behind it, and the hook on its shackle.
    python folio/scripts/winch.py [--blend folder] [--preview file.png]
Needs Blender 4 or later as a module (pip install bpy). Writes world/vehicle/winch.glb: "mount", "drum" and "hook".

Metres of the model, forward is +x, up is +z. The middle of the rollers, where the line comes out, is 0. The hook looks along +x, back to
the car: its eye, where the line ends, is 0. One mount is used at both ends of a car, turned around.
"""
import bpy, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cars, underbody as u

u.STUFF.clear(); u.STUFF.update({
    'black': ('#1d1f22', .45, .2), 'steel': ('#a6abb0', .75, .8), 'roller': ('#c8ccd0', .9, .9), 'zinc': ('#8d9196', .6, .7), 'line': ('#c22a1c', .12, 0), 'dark': ('#8e1c12', .1, 0),
    'orange': ('#ff7a14', .6, .05), 'motor': ('#2b2e32', .55, .3), 'pin': ('#d9dcdf', .9, .9), 'tag': ('#ff8a1e', .2, 0)
})
rod, box, lathe, pipe, bolt = u.rod, u.box, u.lathe, u.pipe, u.bolt

# How far behind the rollers the drum turns: as in World/Winch.js
BACK = -.125

def mount():
    g = 'mount'
    # The plate on the bumper, open in the middle, and its bolts
    for z in (.062, -.062): box(g, 'black', (-.026, 0, z), (.014, .37, .026), .004)
    for y in (.158, -.158): box(g, 'black', (-.026, y, 0), (.014, .052, .15), .004); [bolt(g, (-.019, y * 1.04, z), (1, 0, 0), .009) for z in (.05, -.05)]
    # Four rollers: two lying, two standing in front of them
    for z in (.036, -.036): rod(g, 'roller', (-.008, -.125, z), (-.008, .125, z), .0155, seg=14); [rod(g, 'zinc', (-.008, s * .125, z), (-.008, s * .15, z), .008, seg=8) for s in (1, -1)]
    for y in (.118, -.118): rod(g, 'roller', (.016, y, -.05), (.016, y, .05), .0145, seg=14); [box(g, 'black', (.006, y, z), (.045, .04, .008), .002) for z in (.056, -.056)]
    # Motor and gear beside the drum, the bars between them
    x = BACK
    rod(g, 'motor', (x, .15, 0), (x, .30, 0), .062, seg=20, bevel=.006); rod(g, 'motor', (x, -.15, 0), (x, -.27, 0), .068, seg=20, bevel=.006)
    for y in (.2, .235, .27): rod(g, 'black', (x, y, 0), (x, y + .008, 0), .066, seg=20)
    for a in (.7, 2.44): rod(g, 'black', (x + math.cos(a) * .075, -.16, math.sin(a) * .075), (x + math.cos(a) * .075, .16, math.sin(a) * .075), .009, seg=8)
    box(g, 'black', (x, 0, -.085), (.17, .5, .014), .004); box(g, 'orange', (x, -.21, .07), (.05, .05, .012), .004)

def drum():
    g = 'drum'
    for s in (1, -1): rod(g, 'black', (0, s * .142, 0), (0, s * .15, 0), .075, seg=22); [rod(g, 'orange', (math.cos(a) * .055, s * .15, math.sin(a) * .055), (math.cos(a) * .055, s * .152, math.sin(a) * .055), .009, seg=8) for a in np.arange(4) * math.pi / 2]
    # The line lies in turns, the last ones not quite even
    for i in range(12): y = -.128 + i * .0232; r = .056 + (.004 if i % 5 == 2 else 0); lathe(g, 'dark' if i % 3 == 1 else 'line', (0, y - .0118, 0), (0, y + .0118, 0), ((0, r * .86), (.25, r * .97), (.5, r), (.75, r * .97), (1, r * .86)), 18)
    # Its end, so that one sees it turn
    pipe(g, 'line', ((.054, .05, .012), (.062, .02, .02), (.066, -.02, .01), (.06, -.05, -.012)), .009, 6)

def hook():
    g = 'hook'
    # From the line: a sewn eye around the pin of the shackle, the bow, the hook with its latch
    lathe(g, 'dark', (0, 0, 0), (-.05, 0, 0), ((0, .011), (.2, .0145), (.9, .0145), (1, .012)), 10)
    for s in (1, -1): pipe(g, 'line', ((-.05, 0, 0), (-.064, s * .014, 0), (-.084, s * .015, 0), (-.1, 0, 0)), .0085, 6, 4)
    rod(g, 'pin', (-.084, 0, -.038), (-.084, 0, .038), .0095, seg=10); rod(g, 'pin', (-.084, 0, .036), (-.084, 0, .046), .015, seg=6)
    pipe(g, 'steel', ((-.084, 0, .03), (-.115, 0, .036), (-.15, 0, .028), (-.165, 0, 0), (-.15, 0, -.028), (-.115, 0, -.036), (-.084, 0, -.03)), .0085, 8, 4)
    pipe(g, 'orange', ((-.152, 0, 0), (-.18, 0, .008), (-.205, 0, .03), (-.245, 0, .04), (-.285, 0, .02), (-.296, 0, -.016), (-.272, 0, -.046), (-.235, 0, -.046), (-.216, 0, -.03)), .0135, 9, 4)
    rod(g, 'orange', (-.152, -.012, 0), (-.152, .012, 0), .021, seg=14); rod(g, 'steel', (-.2, 0, .018), (-.219, 0, -.032), .0055, seg=6); box(g, 'tag', (-.125, .0, -.075), (.028, .004, .07), .002)

def main():
    args = sys.argv[1:]; at = lambda word: args[args.index(word) + 1] if word in args else None
    bpy.ops.wm.read_factory_settings(use_empty=True); u.objects.clear(); mount(); drum(); hook(); meshes = u.soups(); print({k: len(v[0]) for k, v in meshes.items()})
    if at('--blend'):
        for o in u.objects: o.name = f"{o['group']}.{o['stuff']}"
        os.makedirs(at('--blend'), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"{at('--blend')}/winch.blend"))
    cars.L = 1; cars.MATS = {k: (v[0], 0, v[1], v[2], 0) for k, v in u.STUFF.items()}
    shades = {}; [shades.update({k: .4 + .6 * cars.shade({k: v}, [], .004)[k]}) for k, v in meshes.items()]
    cars.write(at('--to') or f'{cars.ROOT}/world/vehicle/winch.glb', meshes, shades)

if __name__ == '__main__': main()
