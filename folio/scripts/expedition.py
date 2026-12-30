"""The theme of the headquarters and what is heard once on the way into each map. Made for this game: notes and noises from sums, and for the
river, the jungle and the grass the CC0 recordings that world/sounds/wild already has.

    python3 folio/scripts/expedition.py [theme|peak|amazon|safari|redrock ...]          needs numpy and ffmpeg

Writes world/sounds/musics/FirstLight.mp3, a loop without a gap, and world/sounds/entrances/*.mp3
"""
import os, subprocess, sys
import numpy as np
SR = 44100; HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = os.path.join(HERE, '../../world/sounds'); rng = np.random.default_rng(31)
hz = lambda m: 440 * 2 ** ((m - 69) / 12); secs = lambda s: np.arange(int(s * SR)) / SR; noise = lambda s: rng.normal(size=int(s * SR))

def band(x, low, high, soft=.35):
    """Smooth edges, as wind and steps have them"""
    f = np.maximum(1e-3, np.fft.rfftfreq(len(x), 1 / SR)); w = 1 / (1 + np.exp((np.log2(low) - np.log2(f)) / soft)) / (1 + np.exp((np.log2(f) - np.log2(high)) / soft)); return np.fft.irfft(np.fft.rfft(x) * w, len(x))
def fade(x, a, r): x = x.copy(); n, m = int(a * SR), int(r * SR); x[:n] *= np.linspace(0, 1, n) ** 1.5; x[-m:] *= np.linspace(1, 0, m) ** 1.5; return x
def slow(s, every): k = int(s / every) + 3; return np.interp(secs(s), np.arange(k) * every, rng.random(k))
def recording(name): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{WORLD}/wild/{name}.mp3', '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, '<i2') / 32768

class Mix:
    def __init__(self, s, loops=False): self.n, self.loops, self.dry, self.wet = int(s * SR), loops, np.zeros((int(s * SR), 2)), np.zeros((int(s * SR), 2))
    def add(self, at, x, gain, pan=0., room=.25):
        i = int(at * SR) + np.arange(len(x)); keep = np.ones(len(x), bool) if self.loops else i < self.n; i, x = i[keep] % self.n, x[keep]
        for side, g in enumerate((np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4))): np.add.at(self.dry[:, side], i, x * gain * g); np.add.at(self.wet[:, side], i, x * gain * g * room)
    def save(self, path, level, rate, long=2.2, echoes=()):
        """A room of noise that dies away, around again if it loops"""
        n = self.n; t = secs(long); out = self.dry.copy()
        for side in (0, 1):
            tail = np.zeros(max(n, len(t))); tail[:len(t)] = band(rng.normal(size=len(t)), 180, 4200) * np.exp(-t * 6.9 / long)
            for when, g in echoes: tail[int(when * SR)] += g * 9
            tail /= np.sqrt((tail ** 2).sum()); m = n if self.loops else n + len(tail); w = np.fft.irfft(np.fft.rfft(self.wet[:, side], m) * np.fft.rfft(tail[:m], m), m)[:n]; out[:, side] += w * .9
        if not self.loops: out *= np.minimum(1, np.arange(n)[::-1] / (.7 * SR))[:, None]
        out *= level / np.sqrt(np.mean(out ** 2)); out = np.tanh(out * 1.1) / 1.1; os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', path], input=(np.clip(out, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
        print(os.path.basename(path), f'{n / SR:.1f} s', os.path.getsize(path) // 1024, 'KB')

def pluck(m, s, soft=.5):
    """A string: noise that goes around and loses its edge"""
    f = hz(m); p = SR / f; n = int(s * SR); k = np.arange(1, min(28, int(9000 / f)) + 1); t = secs(s); amp = np.sin(np.pi * k * .19) / k ** (1.1 + soft); out = np.zeros(n)
    for i, a in zip(k, amp): out += a * np.sin(2 * np.pi * f * i * np.sqrt(1 + 1e-4 * i * i) * t + i) * np.exp(-t * (1.1 + i * .55 + f / 700))
    return out * np.minimum(1, t / .004)
def pad(m, s):
    t = secs(s); out = np.zeros(len(t))
    for cents in (-6, 0, 7):
        f = hz(m + cents / 100)
        for k in range(1, 6): out += np.sin(2 * np.pi * f * k * t + rng.random() * 6.28) / k ** 2.2
    return fade(out / 3, s * .32, s * .4)
def drum(f=62, s=.9, skin=.12): t = secs(s); return np.sin(2 * np.pi * (f * t + 2.2 * (1 - np.exp(-t * 26)))) * np.exp(-t * 5.2) + skin * band(noise(s), 150, 900) * np.exp(-t * 34)
def bell(f, s, parts=((.5, .45, .5), (1, 1, .8), (1.19, .5, 1.1), (1.5, .3, 1.3), (2, .55, 1.4), (2.74, .24, 2.4), (3.76, .1, 3.4))): t = secs(s); return sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for k, a, d in parts) * np.minimum(1, t / .002)

def theme():
    beat = 60 / 74; bars = 24; m = Mix(bars * 4 * beat, True)
    # D major with an open end: D(add9), Bm7, G(add9), A(sus4)
    chords = [(38, [57, 62, 64, 66]), (35, [54, 59, 62, 69]), (31, [55, 59, 62, 69]), (33, [52, 57, 62, 64])]
    line = {8: [(0, 74), (1.5, 76), (2, 78), (3.5, 76)], 9: [(0, 74), (2, 71)], 10: [(0, 71), (1.5, 74), (2, 76)], 11: [(0, 76), (2.5, 74), (3, 69)], 16: [(0, 78), (1.5, 76), (2, 74), (3, 81)], 17: [(0, 78), (2, 74)], 18: [(0, 76), (1, 74), (2, 71), (3, 74)], 19: [(0, 69), (2, 74)]}
    for bar in range(bars):
        low, notes = chords[bar % 4]; at = bar * 4 * beat; part = bar // 4
        for i, n in enumerate(notes): m.add(at, pad(n, 4.6 * beat), .05, (-.7, .5, -.3, .7)[i], .6)
        m.add(at, pad(low, 4.4 * beat), .11, 0, .2)
        if part:                                                                       # Strings, a little ahead or behind like a hand
            for i, (when, k) in enumerate(((0, 0), (.5, 2), (1, 1), (1.5, 3), (2, 2), (2.5, 1), (3, 3), (3.5, 2))):
                if part == 5 and i % 2: continue
                m.add(at + when * beat + rng.uniform(0, .012), pluck(notes[k] + (0 if part % 2 else 0), 2.4), (.2 if i % 4 == 0 else .13) * rng.uniform(.8, 1), -.35 + .1 * k, .35)
        if part in (2, 3, 4):
            for when, g in ((0, .3), (2.5, .14)): m.add(at + when * beat, drum(), g, 0, .3)
            m.add(at + 2 * beat, band(noise(.18), 2500, 7000) * np.exp(-secs(.18) * 26), .035, .3, .5)
        for when, n in line.get(bar, []): m.add(at + when * beat, pluck(n, 3, .25), .22, .3, .6)
    m.save(f'{WORLD}/musics/FirstLight.mp3', .1, 96, 3.4)

def gust(s, low, high, every=.7): return band(noise(s), low, high) * (.25 + slow(s, every) ** 1.6)
def peak():                                                                            # Alpine wind, boots in the snow, a distant bell
    m = Mix(6.2)
    for pan in (-.7, .7): m.add(0, fade(gust(6.2, 260, 900), .9, 2), .55, pan, .1)
    t = secs(6.2); whistle = np.sin(2 * np.pi * np.cumsum(690 + 160 * slow(6.2, .9)) / SR) * slow(6.2, .6) ** 3; m.add(0, fade(whistle, 1.2, 2), .05, .4, .5)
    for i, at in enumerate((.7, 1.32, 1.98, 2.62)):
        for k in range(9):                                                             # Snow breaks in small pieces under the sole
            s = .05 + rng.random() * .05; m.add(at + k * .021 + rng.random() * .012, band(noise(s), 900, 5200) * np.exp(-secs(s) * 45), .55 * np.exp(-((k - 3.2) / 3) ** 2), (-.25, .25)[i % 2], .08)
        m.add(at, drum(74, .22, .3), .35, (-.25, .25)[i % 2], .05)
    m.add(3.1, bell(523, 3), .2, .5, .9); m.add(4.35, bell(523, 1.8), .11, .5, .9); m.save(f'{WORLD}/entrances/peak.mp3', .1, 80, 2.6)
def amazon():                                                                          # Rain on leaves, and the river swells close by
    m = Mix(6.2); river, jungle = band(recording('river'), 70, 2600), recording('amazonDay'); k = int(6.2 * SR); swell = np.interp(secs(6.2), [0, 1.4, 3.3, 5, 6.2], [.2, .5, 1.25, .8, .3])
    m.add(0, np.resize(river, k) * swell / np.std(river), .42, -.45, .1); m.add(0, fade(np.resize(jungle, k), .8, 1.5) / np.std(jungle), .12, .4, .1)
    for _ in range(420):                                                               # Each drop on its own leaf: a short, dull knock
        at = rng.random() * 5.9; f = rng.uniform(500, 2600); s = .035; m.add(at, np.sin(2 * np.pi * f * secs(s) * (1 - secs(s) * 5)) * np.exp(-secs(s) * rng.uniform(110, 260)), rng.uniform(.1, .7) * min(1, at / 1.2 + .2), rng.uniform(-1, 1), .12)
    for at in (1.9, 2.5, 3.9): s = .22; m.add(at, np.sin(2 * np.pi * np.cumsum(520 + 900 * np.minimum(1, secs(s) / .06)) / SR) * np.exp(-secs(s) * 30), .7, rng.uniform(-.6, .6), .6)
    m.save(f'{WORLD}/entrances/amazon.mp3', .1, 80, 1.6)
def safari():                                                                          # Grass, birds far away, a soft drum
    m = Mix(6.4); day = recording('safariDay'); k = int(6.4 * SR); m.add(0, fade(np.resize(day, k), .8, 1.6) / np.std(day), .14, .2, .1)
    for pan in (-.8, .8): m.add(0, fade(gust(6.4, 1700, 6500, .28), .5, 1.8), .3, pan, .05)
    for at, f, pan in ((1.1, 2150, .7), (1.36, 2400, .7), (3.3, 1850, -.7), (3.52, 2080, -.7), (3.75, 1850, -.7)): s = .17; t = secs(s); m.add(at, np.sin(2 * np.pi * (f * t + 1.6 * np.sin(2 * np.pi * 9 * t))) * np.sin(np.pi * t / s) ** 2, .17, pan, 1.2)
    for at, f, g in ((.5, 78, .9), (1.4, 78, .55), (1.75, 104, .4), (2.3, 78, .9), (3.2, 78, .5), (3.55, 104, .42), (3.8, 104, .3), (4.1, 78, 1)): m.add(at, drum(f, .8, .22), g, -.1 if f < 90 else .25, .35)
    m.save(f'{WORLD}/entrances/safari.mp3', .1, 80, 1.9)
def redrock():                                                                         # A gust through the canyon, gravel that falls, short echoes
    m = Mix(6.2); swell = np.interp(secs(6.2), [0, 1.2, 2.2, 4, 6.2], [.15, 1.2, .7, .5, .2])
    for pan in (-.6, .6): m.add(0, gust(6.2, 130, 620, .5) * swell, .9, pan, .25)
    at = 2.
    for i in range(46):                                                                # Closer together, then only a last few
        at += rng.uniform(.012, .06) * (1 + (i / 26) ** 3); f = rng.uniform(900, 3300); s = .05; hit = (np.sin(2 * np.pi * f * secs(s)) + .8 * np.sin(2 * np.pi * f * 1.47 * secs(s)) + band(noise(s), 800, 6000)) * np.exp(-secs(s) * rng.uniform(90, 200))
        if at < 5.4: m.add(at, hit, rng.uniform(.12, .5) * (1 if i < 30 else .7), rng.uniform(-.5, .7), 1.1)
    for t0, f, g in ((2.35, 96, .8), (3.05, 120, .5)): m.add(t0, drum(f, .3, .9), g, .3, 1.2)
    m.save(f'{WORLD}/entrances/redrock.mp3', .1, 80, 1.1, ((.19, .5), (.37, .3), (.58, .16)))

if __name__ == '__main__':
    for name in sys.argv[1:] or ('theme', 'peak', 'amazon', 'safari', 'redrock'): globals()[name]()
