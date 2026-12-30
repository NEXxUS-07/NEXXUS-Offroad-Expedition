"""What the Japan Expedition sounds like. Made for this game: every note and noise comes from sums, nothing is recorded or taken from elsewhere.
The melodies are our own, in a scale of five notes.

    python3 folio/scripts/signalsounds.py [score|dawn|entrance|day|night|bamboo|temple|falls|radio|cable|heli ...]          needs numpy and ffmpeg

Writes world/sounds/musics/LastSignal.mp3 (a loop) and LastSignalDawn.mp3 (the film at the end), world/sounds/entrances/japan.mp3 and world/sounds/wild/*
"""
import sys
import numpy as np
from expedition import SR, WORLD, Mix, band, bell, drum, fade, gust, hz, noise, pad, pluck, rng, secs, slow

def flute(m, s, bend=-.9, air=.2):
    """Bamboo, blown across the edge: it comes from below, a late vibrato, and breath in the note"""
    t = secs(s); f = hz(m + bend * np.exp(-t * 13)) * (1 + .0075 * np.clip((t - .45) / .7, 0, 1) * np.sin(2 * np.pi * 5.1 * t)); phase = 2 * np.pi * np.cumsum(f) / SR
    loud = np.minimum(1, t / .11) * np.clip((s - t) / .4, 0, 1) ** 1.3 * (.82 + .18 * slow(s, .23))
    tone = np.sin(phase) + .34 * np.sin(2 * phase) + .13 * np.sin(3 * phase) + .04 * np.sin(4 * phase)
    return loud * (tone * .62 + air * band(noise(s), hz(m) * .8, hz(m) * 4.2, .3) * (1 + 2.6 * np.exp(-t * 16)))
def koto(m, s=3.2):                                                                    # A silk string, a little sharp as the finger leaves
    t = secs(s); x = pluck(m, s, .12); return (x + .35 * band(noise(s), 1800, 6000) * np.exp(-t * 130)) * np.exp(-t * .5)
def strings(m, s): return band(pad(m, s) + .5 * pad(m + 12, s), 90, 2600) * (.9 + .1 * slow(s, .3))
def big(f=49, s=1.8): return drum(f, s, .2) + .4 * drum(f * 1.5, s, .05)
def rim(): t = secs(.09); return (np.sin(2 * np.pi * 1180 * t) + band(noise(.09), 900, 4200)) * np.exp(-t * 85)

def score():                                                                           # D, E flat, G, A, B flat. Sixteen bars that breathe
    beat = 60 / 63; bars = 20; m = Mix(bars * 4 * beat, True); low = [38, 34, 31, 33]
    chords = [[57, 62, 67], [58, 62, 65], [55, 58, 62], [57, 62, 64]]
    line = {4: [(0, 74, 3.4)], 5: [(0, 75, .9), (1, 74, 2.6)], 6: [(.5, 70, 1.3), (2, 69, 2)], 7: [(0, 67, 3.4)], 10: [(0, 79, 2.6), (3, 81, .9)], 11: [(0, 82, 1.6), (2, 81, 1.8)], 12: [(0, 79, 1.4), (1.5, 75, 2.2)], 13: [(0, 74, 3.6)], 16: [(1, 69, 1), (2, 70, 1.8)], 17: [(0, 74, 3.2)]}
    for bar in range(bars):
        at = bar * 4 * beat; k = bar % 4
        for i, n in enumerate(chords[k]): m.add(at, strings(n, 5 * beat), .055, (-.6, .1, .6)[i], .6)
        m.add(at, strings(low[k], 4.8 * beat), .13, 0, .25)
        steps = [(0, 62), (.5, 67), (1, 69), (2, 74), (2.5, 70), (3, 69)] if k % 2 == 0 else [(0, 58), (1, 62), (1.5, 63), (2, 67), (3, 62)]
        if bar > 1 and bar % 8 != 7:
            for when, n in steps: m.add(at + when * beat + rng.uniform(0, .018), koto(n), .17 * rng.uniform(.75, 1), -.4 + (n - 58) * .04, .45)
        for when, n, long in line.get(bar, []): m.add(at + when * beat, flute(n, long * beat), .15, .25, 1)
        if bar >= 8:
            for when, g in ((0, .34), (2.5, .16), (3, .2)): m.add(at + when * beat, big(), g, -.1, .5)
            if bar % 2: m.add(at + 1.5 * beat, rim(), .06, .45, .8); m.add(at + 3.5 * beat, rim(), .045, .45, .8)
        if bar % 8 == 0: m.add(at, bell(294, 6), .07, -.5, 1.4)
    m.save(f'{WORLD}/musics/LastSignal.mp3', .095, 88, 4)

def dawn():
    """For the film: nearly nothing until somebody answers, then it opens, and the last bars are only a flute. Its times are those of data/signal.js"""
    m = Mix(62); lift = lambda at, notes, s, g: [m.add(at, strings(n, s), g, (i % 3 - 1) * .55, .7) for i, n in enumerate(notes)]
    lift(0, [38, 57], 14, .07); m.add(3, flute(69, 3), .1, .3, 1.2); m.add(9, flute(67, 3.4), .1, .3, 1.2); lift(11, [34, 58, 62], 12, .06)
    for at in (1, 7, 13): m.add(at, big(46), .2, 0, .8)
    for bar in range(7):                                                               # G, D, B flat, F: brighter with each
        at = 21.5 + bar * 4.6; low, high = [(31, [55, 62, 67, 71]), (38, [57, 62, 66, 74]), (36, [55, 60, 67, 76]), (31, [59, 62, 67, 74])][bar % 4]; g = min(1, .5 + bar * .13)
        lift(at, [low, low + 12], 5.6, .12 * g); lift(at, high, 5.6, .055 * g)
        for i, n in enumerate((0, 1, 2, 3, 2, 1)): m.add(at + i * .76, koto(high[n] + (12 if i == 3 else 0)), .17 * g, -.4 + n * .2, .5)
        for when, k in ((0, .36), (2.3, .22), (3.45, .2)): m.add(at + when, big(), k * g, 0, .5)
    for at, n, s in ((24, 74, 2.6), (27, 79, 3.6), (31, 78, 1.6), (32.8, 74, 3), (36.4, 76, 2), (38.6, 79, 3.8), (43, 83, 2), (45.2, 81, 1.8), (47.2, 79, 5)): m.add(at, flute(n, s), .17, .2, 1)
    lift(53, [43, 55, 62, 71], 8.5, .07); m.add(54, flute(74, 2.2), .12, .2, 1.3); m.add(56.4, flute(79, 4.6), .11, .2, 1.4); m.add(53, bell(392, 7), .06, -.4, 1.5)
    m.save(f'{WORLD}/musics/LastSignalDawn.mp3', .1, 96, 4.4)

def brook(s, g=1):
    out = band(noise(s), 260, 1900) * (.6 + .5 * slow(s, .5)) * .35
    for _ in range(int(s * 34)):                                                       # Air that comes up in small bubbles
        f, k = rng.uniform(420, 1500), rng.uniform(.03, .09); t = secs(k); i = int(rng.random() * (len(out) - len(t))); out[i:i + len(t)] += np.sin(2 * np.pi * f * t * (1 + t * 3)) * np.exp(-t * 55) * rng.uniform(.1, .55)
    return out * g
def warbler(s=1.25):                                                                   # One long note, then a turn: a small bird in the bamboo
    t = secs(s); f = np.interp(t, [0, .7, .72, .84, .9, 1.02, 1.25], [1720, 1760, 2500, 3500, 2300, 2900, 1900]); g = np.interp(t, [0, .25, .68, .71, .76, .88, 1.05, 1.25], [0, .8, .9, .05, 1, .6, .8, 0]); return np.sin(2 * np.pi * np.cumsum(f) / SR) * g
def leaves(s, every=.5): return band(noise(s), 1500, 7200) * slow(s, every) ** 2.2
def entrance():
    m = Mix(6.6); m.add(0, fade(brook(6.6), .7, 1.8), .55, -.5, .2)
    for pan in (-.7, .7): m.add(0, fade(leaves(6.6), .6, 1.6), .5, pan, .1)
    m.add(.4, bell(220, 5.6, ((.5, .6, .4), (1, 1, .6), (1.21, .4, .9), (1.52, .25, 1.2), (2.1, .3, 1.6), (2.8, .12, 2.6))), .3, .4, 1.2)
    for at, n, s in ((1.5, 69, .8), (2.3, 74, 1.4), (3.8, 75, .5), (4.3, 74, 1.9)): m.add(at, flute(n, s), .34, -.15, .9)
    for at, g in ((1.5, .8), (3.8, .5), (4.3, .9)): m.add(at, big(52, 1.2), g, .1, .5)
    m.save(f'{WORLD}/entrances/japan.mp3', .1, 80, 2.8)
def day():
    m = Mix(13, True); m.add(0, brook(13), .2, -.4, .2)
    for pan in (-.8, .8): m.add(0, fade(leaves(13.6, .8), .6, .6), .3, pan, .1)
    for at, pan, g in ((1.6, .6, .12), (7.4, -.7, .07), (10.9, .6, .1)): m.add(at, warbler(), g, pan, 1)
    for at in (4.2, 4.5, 4.75, 9.1, 9.3): t = secs(.09); m.add(at, np.sin(2 * np.pi * (3900 * t - 5200 * t * t)) * np.sin(np.pi * t / .09) ** 2, .05, -.2, .8)
    m.save(f'{WORLD}/wild/japanDay.mp3', .06, 48, 1.4)
def night():                                                                           # Bell crickets: a soft trill that comes and goes
    m = Mix(12, True); m.add(0, brook(12), .12, -.4, .2)
    for start, f, pan in ((0, 4150, -.6), (1.7, 3880, .5), (3.1, 4320, .1)):
        for at in np.arange(start, 11, 3.9): t = secs(2.6); m.add(at, np.sin(2 * np.pi * f * t) * np.maximum(0, np.sin(2 * np.pi * 21 * t)) ** 1.6 * np.sin(np.pi * t / 2.6), .1, pan, .4)
    m.save(f'{WORLD}/wild/japanNight.mp3', .045, 48, 1.4)
def bamboo():
    for i in range(3):                                                                 # Two stems lean on each other, then knock
        m = Mix(1.9); s = 1; t = secs(s); f = 190 + 60 * i + 70 * slow(s, .12); creak = np.maximum(0, np.sin(2 * np.pi * np.cumsum(f / 7) / SR)) ** 9 * np.sin(2 * np.pi * np.cumsum(f * 3.1) / SR); m.add(0, fade(creak, .2, .3), .45, 0, .4)
        for k in range(2 + i): t = secs(.25); f = rng.uniform(360, 760); m.add(.5 + k * rng.uniform(.13, .24), (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.76 * t)) * np.exp(-t * 34), .8 * .75 ** k, 0, .5)
        m.add(0, fade(leaves(1.9, .3), .3, .7), .4, 0, .1); m.save(f'{WORLD}/wild/bamboo{i}.mp3', .1, 56, .9)
def temple(): m = Mix(7.5); m.add(0, bell(117, 7.4, ((.5, .5, .25), (1, 1, .42), (1.19, .45, .6), (1.5, .3, .8), (2.02, .5, .9), (2.7, .2, 1.8), (4.1, .08, 3.4))), .8, 0, .6); m.add(0, band(noise(.2), 120, 700) * np.exp(-secs(.2) * 32), .6); m.save(f'{WORLD}/wild/temple0.mp3', .13, 56, 3.4)
def falls():
    m = Mix(9, True)
    for pan, low, high in ((-.6, 90, 1500), (.6, 110, 1900), (0, 900, 5200)): x = band(noise(9), low, high) * (.8 + .4 * slow(9, .4)); m.add(0, x, .5 if pan else .16, pan, .2)
    m.save(f'{WORLD}/wild/falls.mp3', .1, 64, 1.2)
def radio():
    for i in range(3):                                                                 # The key, noise with holes, a carrier, the key again. No words
        s = (.8, 1.15, 1.5)[i]; m = Mix(s + .3); t = secs(s); hole = (slow(s, .07) > .32) * 1.; m.add(.03, band(noise(s), 500, 2900) * (.45 + .55 * hole), .5, 0, 0); m.add(.03, np.sin(2 * np.pi * (1100 + 90 * i) * t) * (slow(s, .11) > .6) * .4, .3, 0, 0)
        for at in (0, s): c = secs(.03); m.add(at, band(noise(.03), 700, 4200) * np.exp(-c * 160), 1.4, 0, 0)
        m.save(f'{WORLD}/wild/radio{i}.mp3', .1, 48, .3)
def cable():
    for i in range(3):                                                                 # Rope under load: fibres that slip, and a deep string
        s = 1.1 + i * .2; m = Mix(s + .4); t = secs(s); ticks = np.zeros(len(t)); at = 0
        while at < s - .05: k = secs(.02); j = int(at * SR); ticks[j:j + len(k)] += np.sin(2 * np.pi * rng.uniform(700, 1900) * k) * np.exp(-k * 260) * rng.uniform(.3, 1); at += rng.uniform(.012, .06)
        m.add(0, fade(ticks, .15, .4), .8, 0, .3); f = np.interp(t, [0, s], [88 + i * 9, 104 + i * 12]); m.add(0, fade(np.sin(2 * np.pi * np.cumsum(f) / SR) + .5 * np.sin(4 * np.pi * np.cumsum(f) / SR), .3, .5), .4, 0, .2); m.save(f'{WORLD}/wild/cable{i}.mp3', .1, 56, .5)
def heli():                                                                            # Eleven beats a second, each a soft push, and the turbine above
    beats = 44; s = beats / 11; m = Mix(s, True)
    for i in range(beats): t = secs(.13); m.add(i / 11 + rng.uniform(0, .002), (np.sin(2 * np.pi * (74 * t - 120 * t * t)) + .5 * band(noise(.13), 90, 700)) * np.exp(-t * 24) * np.minimum(1, t / .006), .7 if i % 2 else .6, 0, .1)
    t = secs(s); m.add(0, (np.sin(2 * np.pi * 1130 * t) + .6 * np.sin(2 * np.pi * 2260 * t)) * .5 + band(noise(s), 900, 5200) * .3, .06); m.save(f'{WORLD}/wild/heli.mp3', .12, 64, .5)

if __name__ == '__main__':
    for name in sys.argv[1:] or ('score', 'dawn', 'entrance', 'day', 'night', 'bamboo', 'temple', 'falls', 'radio', 'cable', 'heli'): globals()[name]()
