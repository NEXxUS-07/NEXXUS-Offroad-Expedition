"""What a bonnet and an engine one leans over sound like. All made here, no recordings:

    python3 folio/scripts/bonnetsounds.py          needs numpy, scipy and ffmpeg

"release": the cable, the latch, the spring. "lift": hinges, and the breath of the gas struts. "hold": the rod finds its hole. "latch": sheet metal that
falls the last hand's width, and the lock. "relay": two small ones and the hum before a diesel starts. "close4" and "close6": the tick of the injectors and
the belt at 700 turns, one loop of four turns of the crank for each kind of engine. Writes world/sounds/bonnet/*.mp3
"""
import os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt
SR = 44100; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/bonnet'); rng = np.random.default_rng(11)
band = lambda x, low, high: sosfilt(butter(2, [low, high], 'band', fs=SR, output='sos'), x)
time = lambda s: np.arange(int(s * SR)) / SR
def ring(s, parts):
    """ Metal that was hit: [turns a second, loud, seconds until it is quiet] """
    t = time(s); return sum(a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / d) for f, a, d in parts)
def hit(s, low, high, d): t = time(s); return band(rng.normal(size=len(t)), low, high) * np.exp(-t / d) * np.minimum(1, t / .0006)
def lay(s, *all_):
    out = np.zeros(int(s * SR))
    for at, x, loud in all_: i = int(at * SR); x = x[:len(out) - i]; out[i:i + len(x)] += x * loud
    return out
def save(name, x, peak=.8):
    x = x / np.abs(x).max() * peak; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', f'{OUT}/{name}.mp3'], input=(x * 32767).astype('<i2').tobytes(), check=True)
sheet = [(92, 1, .10), (147, .7, .09), (231, .5, .07), (388, .3, .05), (610, .16, .035), (985, .08, .02)]; lock = [(1240, .5, .02), (1890, .4, .016), (2730, .3, .012), (4100, .2, .008)]
save('release', lay(.55, (0, hit(.05, 1800, 7000, .006), .5), (.055, ring(.2, lock), .45), (.06, hit(.06, 900, 5000, .010), .8), (.066, ring(.4, sheet), .5), (.10, ring(.35, [(512, .4, .09), (763, .25, .07)]), .12)))
t = time(1.5); creak = band(np.sign(np.sin(np.cumsum(2 * np.pi * (34 + 16 * np.sin(t * 5) + 9 * np.sin(t * 13)) / SR))) * rng.uniform(.6, 1, len(t)), 420, 1500) * np.exp(-((t - .45) / .3) ** 2); save('lift', band(rng.normal(size=len(t)), 700, 5200) * np.sin(np.pi * t / 1.5) ** 1.5 * .10 + creak * .05, .30)
save('hold', lay(.4, (0, ring(.3, [(1630, .5, .05), (2480, .3, .04), (3910, .15, .02)]), .5), (0, hit(.05, 1200, 6000, .006), .6), (.075, ring(.25, [(1580, .4, .03), (2350, .2, .02)]), .3)), .45)
save('latch', lay(.7, (0, hit(.12, 60, 420, .030), 1.6), (0, ring(.6, sheet), 1.0), (.004, hit(.05, 900, 5200, .008), .55), (.026, ring(.2, lock), .55), (.030, hit(.04, 1500, 7000, .005), .6)))
save('relay', lay(.5, (0, hit(.03, 1500, 6500, .0035), .8), (0, ring(.05, [(2300, .4, .006)]), .5), (.13, hit(.03, 1100, 5200, .004), 1), (.13, ring(.06, [(1750, .4, .008)]), .6)), .4)
for count in (4, 6):
    # Two turns are one round of all cylinders. Twice, so that the belt is not heard to begin again
    turn = 60 / 700; long = int(round(turn * 4 * SR)); out = np.zeros(long); uneven = 1 + rng.uniform(-.16, .16, count)
    for k in range(count * 2):
        at = int(k * long / (count * 2)); x = hit(.03, 2400 if count == 4 else 2000, 8200 if count == 4 else 6400, .0028) * uneven[k % count] + .5 * np.pad(hit(.026, 1500, 4200, .002), (int(.03 * SR) - int(.026 * SR), 0)); np.add.at(out, (at + np.arange(len(x))) % long, x)
    noise = rng.normal(size=long * 3); air = band(noise, 500, 2600)[long:long * 2]; fade = np.linspace(0, 1, 2000); air[:2000] = air[:2000] * fade + band(noise, 500, 2600)[long * 2:long * 2 + 2000] * (1 - fade); belt = 1 + .25 * np.sin(np.arange(long) / long * 2 * np.pi * 4)
    save(f'close{count}', np.tile(out * .9 + air * belt * .035, 4), .5)
