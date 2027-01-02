"""What the Dead Zone sounds like. Made for this game: every note, call and noise comes from sums, nothing is recorded or taken from elsewhere.

    python3 folio/scripts/deadsounds.py [score|entrance|night|fox|scream|stag|grunt|wolf|crow|hoot|metal ...]          needs numpy and ffmpeg

Writes world/sounds/musics/LastBus.mp3 (a loop), world/sounds/entrances/deadzone.mp3 and world/sounds/wild/*
"""
import sys
import numpy as np
from expedition import SR, WORLD, Mix, band, bell, drum, fade, gust, hz, noise, pad, rng, secs, slow

def voice(curve, seconds, formants, rough=0., breath=.1, edge=1.2):
    """A throat: pulses at the pitch of "curve" [ part, Hz ], through the shape of a mouth. "rough" shakes each pulse, "breath" is air"""
    t = secs(seconds); k = np.array(curve, float); f = np.interp(t / seconds, k[:, 0], k[:, 1]); f = f * (1 + rough * .5 * (slow(seconds, .011) - .5)); phase = np.cumsum(f) / SR
    x = np.zeros(len(t)); top = f.max()
    for n in range(1, int(min(40, 11000 / top)) + 1): x += np.sin(2 * np.pi * n * phase) / n ** edge
    x = x / (np.std(x) + 1e-9) * (1 - rough * slow(seconds, .018)) + breath * noise(seconds) / 1.
    return sum(band(x, f0 * .72, f0 * 1.38, .16) * g for f0, g in formants)
def shape(x, a, r): return fade(x, a, r) / (np.abs(x).max() + 1e-9)
def out(name, m, level, long=1.8, rate=56): m.save(f'{WORLD}/wild/{name}.mp3', level, rate, long)

def fox():                                                                             # Short and hoarse, two or three in a row
    for i, count in enumerate((3, 2)):
        m = Mix(1.9)
        for k in range(count): m.add(.05 + k * .43 + i * k * .06, shape(voice([(0, 520), (.25, 830), (1, 430)], .2, ((900, 1), (1900, .7), (3100, .35)), .8, .5), .02, .1), .7 - k * .1, 0, .5)
        out(f'fox{i}', m, .1, 1.6)
def scream():                                                                          # The call of a vixen in winter: long, rising, breaking
    m = Mix(3); m.add(.05, shape(voice([(0, 600), (.16, 1040), (.55, 1120), (.8, 900), (1, 560)], 1.15, ((1150, 1), (2300, .8), (3600, .4)), 1., .6), .07, .4), .8, 0, .8); out('scream0', m, .09, 2.6)
def stag():                                                                            # The rut: a roar from deep in the chest
    for i in range(2): m = Mix(4.6); m.add(.1, shape(voice([(0, 88), (.2, 150 + i * 14), (.65, 138), (1, 74)], 2.6 - i * .5, ((330, 1), (760, .7), (1500, .25)), .7, .35, .9), .25, .9), .8, 0, .8); out(f'stag{i}', m, .1, 3)
def grunt():
    for i in range(2):
        m = Mix(1.6)
        for k in range(3 + i): m.add(.05 + k * .29 + rng.random() * .05, shape(voice([(0, 78), (.3, 108), (1, 62)], .17, ((280, 1), (620, .8), (1300, .3)), 1., .8, .8), .02, .08), .7, 0, .2)
        out(f'grunt{i}', m, .1, .8)
def wolf():                                                                            # Far away, and another one answers
    for i in range(2):
        m = Mix(8.5); m.add(.1, shape(voice([(0, 300), (.12, 455 + i * 30), (.6, 470 + i * 30), (.85, 420), (1, 300)], 3.6, ((520, 1), (1050, .35)), .05, .06, 1.9), .5, 1.1), .7, -.25, 1.4)
        m.add(3.3 - i * .5, shape(voice([(0, 260), (.18, 392), (.7, 380), (1, 250)], 3.4, ((450, 1), (900, .3)), .05, .08, 2.), .6, 1.2), .32, .5, 2); out(f'wolf{i}', m, .07, 4)
def crow():
    for i in range(3):
        m = Mix(1.7)
        for k in range(1 + (i + 1) % 3): m.add(.03 + k * .4, shape(voice([(0, 380), (.3, 500 - i * 25), (1, 330)], .27, ((1250, 1), (1750, .8), (2700, .35)), 1.3, .5, .6), .02, .09), .7, 0, .35)
        out(f'crow{i}', m, .09, 1.2)
def hoot():                                                                            # Tawny owl: one long, a rest, and a trembling one
    m = Mix(5); t = lambda s: secs(s); m.add(.1, shape(voice([(0, 760), (.3, 830), (1, 740)], .75, ((800, 1),), 0, .03, 2.6), .1, .25), .6, 0, 1)
    s = 1.5; m.add(2.3, shape(voice([(0, 740), (.2, 840), (1, 730)], s, ((800, 1),), 0, .03, 2.6) * (.55 + .45 * np.sin(2 * np.pi * 11 * t(s))), .08, .5), .6, 0, 1); out('hoot0', m, .07, 2.8)
def metal():                                                                           # Steel that moves in the wind, a long way off
    for i in range(3):
        s = 2.4 + i * .5; t = secs(s); f = 74 + i * 23 + 26 * slow(s, .3); stick = np.maximum(0, np.sin(2 * np.pi * np.cumsum(f / 5) / SR)) ** 7; m = Mix(s + 2.4); x = np.zeros(len(t))
        for k, g in ((1, 1), (2.76, .7), (5.4, .45), (8.93, .22)): x += g * np.sin(2 * np.pi * np.cumsum(f * 2.2 * k) / SR)
        m.add(.05, fade(x * stick, .5, .9), .5, 0, 1.2); m.add(s * .75, bell(96 + 31 * i, 2.6, ((1, 1, 1.5), (2.76, .5, 2.2), (5.4, .2, 3))), .22, 0, 1.2); out(f'metal{i}', m, .07, 3.4)
def night():                                                                           # Wires and empty halls: a hum one hardly hears, and damp air
    m = Mix(16, True); t = secs(16)
    for f, g in ((50, .5), (100, .32), (150, .1), (37.5, .4)): f = round(f * 16) / 16; m.add(0, np.sin(2 * np.pi * f * t + f) * (.7 + .3 * np.sin(2 * np.pi * t * (2 if f > 60 else 1) / 16)), g * .25, .2, .2)
    for pan, low, high in ((-.7, 120, 520), (.7, 180, 760)): m.add(0, fade(gust(16.8, low, high, 1.6), .8, .8), .55, pan, .2)
    for at, pan in ((2.2, .5), (6.9, -.6), (7.5, -.5), (12.6, .2)): s = .2; c = secs(s); m.add(at, np.sin(2 * np.pi * np.cumsum(900 + 700 * np.minimum(1, c / .05)) / SR) * np.exp(-c * 34), .06, pan, 1)
    m.save(f'{WORLD}/wild/deadNight.mp3', .05, 48, 2.4)
def entrance():                                                                        # A tannoy that wakes, a low string, a bell buoy of steel
    m = Mix(6.6); m.add(0, fade(gust(6.6, 110, 620, 1.1), .8, 2), .5, -.4, .2); m.add(.2, pad(33, 6), .5, 0, .5); m.add(1.2, pad(45, 5), .2, .4, .6); m.add(2.6, pad(52, 3.8), .13, -.5, .8)
    for at, s in ((.5, .5), (1.15, .25)): m.add(at, band(noise(s), 600, 2600) * (slow(s, .05) > .35), .12, .3, .5)
    for at, g in ((1.6, .9), (4.2, .5)): m.add(at, bell(110, 2.4, ((1, 1, 1.4), (2.76, .5, 2), (5.4, .2, 3))), .2 * g, -.2, 1.3); m.add(at, drum(44, 1.6), .5 * g, 0, .5)
    m.save(f'{WORLD}/entrances/deadzone.mp3', .09, 80, 3)
def score():                                                                           # A minor with a cold second. An old piano somewhere in an empty school
    beat = 60 / 54; bars = 16; m = Mix(bars * 4 * beat, True); low = [33, 29, 26, 28]; chords = [[57, 60, 64], [57, 60, 65], [53, 57, 62], [56, 59, 64]]
    def key(n, s=3.4): t = secs(s); f = hz(n + rng.uniform(-.07, .05)); return sum(a * np.sin(2 * np.pi * f * k * (1 + 4e-4 * k * k) * t) * np.exp(-t * (.9 + k * .5)) for k, a in ((1, 1), (2, .5), (3, .24), (4, .1), (5, .06))) * np.minimum(1, t / .004) + .05 * band(noise(s), 200, 900) * np.exp(-secs(s) * 60)
    line = {1: [(2, 76, 0), (3, 74, 0)], 2: [(0, 72, 0)], 3: [(1, 71, 0), (2.5, 68, 0)], 5: [(2, 76, 0), (3, 77, 0)], 6: [(0, 74, 0), (2, 69, 0)], 7: [(1, 71, 0)], 9: [(0, 81, 0), (1.5, 79, 0), (2, 76, 0)], 10: [(0, 77, 0), (2, 74, 0)], 11: [(0, 76, 0), (2, 71, 0)], 13: [(2, 76, 0), (3, 74, 0)], 14: [(0, 72, 0), (3, 71, 0)], 15: [(0, 69, 0)]}
    for bar in range(bars):
        at = bar * 4 * beat; k = bar % 4; m.add(at, pad(low[k], 5.4 * beat), .15, 0, .3)
        for i, n in enumerate(chords[k]): m.add(at, pad(n, 5 * beat), .045, (-.6, .1, .6)[i], .7); bar % 2 == 0 and m.add(at + i * .5 * beat, key(n - 12), .1, -.25, .7)
        for when, n, _ in line.get(bar, []): m.add(at + when * beat + rng.uniform(0, .03), key(n), .16, .2, .9)
        if bar >= 8: m.add(at, drum(41, 1.8, .04), .3, 0, .6); m.add(at + .55 * beat, drum(41, 1.4, .02), .16, 0, .6)
        if k == 3: m.add(at + 3 * beat, bell(147, 4, ((1, 1, .9), (2.76, .35, 1.6), (5.4, .12, 2.4))), .05, .5, 1.3)
    m.save(f'{WORLD}/musics/LastBus.mp3', .085, 80, 4)

if __name__ == '__main__':
    for name in sys.argv[1:] or ('score', 'entrance', 'night', 'fox', 'scream', 'stag', 'grunt', 'wolf', 'crow', 'hoot', 'metal'): globals()[name]()
