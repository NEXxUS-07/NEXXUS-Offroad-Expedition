"""
The body of a car that works on bad ground, as one hears it from the seat: creak0..2.mp3 (rubber and steel that stick and slip) and
rattle0..1.mp3 (loose things in the doors). Calculated, no recording: nothing to credit.

    python scripts/creaks.py        ( needs numpy and, on the PATH, ffmpeg )
"""
import os, subprocess
import numpy as np
RATE = 44100; OUT = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../../world/sounds/cabin'); rng = np.random.default_rng(7)

def ring(x, tones):
    """ Each tone: how high, how long it rings, how loud """
    n = len(x); out = np.zeros(n)
    for f, seconds, loud in tones:
        t = np.arange(int(seconds * 6 * RATE)) / RATE; out += np.convolve(x, np.sin(2 * np.pi * f * t) * np.exp(-t / seconds) * loud)[:n]
    return out
def save(name, x, peak):
    f = np.fft.rfft(x); hz = np.fft.rfftfreq(len(x), 1 / RATE); f *= 1 / np.sqrt(1 + (np.maximum(hz, 1) / 3400) ** 4) * (hz > 60); x = np.fft.irfft(f, len(x))
    k = int(.012 * RATE); x[:k] *= np.linspace(0, 1, k); x[-k * 4:] *= np.linspace(1, 0, k * 4); x *= peak / np.abs(x).max()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-b:a', '64k', f'{OUT}/{name}.mp3'], input=(x * 32767).astype('<i2').tobytes(), check=True)

for i, (long, slow, fast, body) in enumerate(((.62, 34, 88, 1), (.46, 70, 40, 1.22), (.8, 26, 60, .84))):
    n = int(long * RATE); t = np.arange(n) / n; rate = slow + (fast - slow) * t ** 1.4 + 5 * np.sin(t * 9 + i); phase = np.cumsum(rate) / RATE; hits = np.flatnonzero(np.diff(np.floor(phase)) > 0)
    x = np.zeros(n); x[hits] = (.55 + .45 * rng.random(len(hits))) * np.sin(np.pi * np.minimum(1, hits / n * 1.02)) ** .8
    save(f'creak{i}', ring(x, [(190 * body, .016, 1), (430 * body, .011, .8), (880 * body, .006, .55), (1740 * body, .003, .3)]) + rng.normal(0, .01, n), .5)
for i in range(2):
    n = int(.34 * RATE); x = np.zeros(n); at = .004
    while at < .24: x[int(at * RATE)] += np.exp(-at * 9) * (.5 + rng.random()); at += .012 + rng.random() * .03
    save(f'rattle{i}', ring(x, [(310 + 60 * i, .012, 1), (1150 - 170 * i, .006, .7), (2350, .003, .4)]), .5)
