"""What the switches, levers and buttons of the cabin sound like, from real recordings of freesound.org, all CC0:

    795663 toggle switch 1, TheTechTinkerer            850472 button click, vulkanbruder
    679204 12 volt solenoid clicks, shdwtek            818295 handbrake engage, disengage, microman502
    116598 Elantra gear shift, mrmccormack             865239 Elantra stalk, no electrics, microman502
    629301 press radio knob, greatsoundstube           200975 windshield wipers on, NHumphrey

    python3 folio/scripts/cabinsounds.py <folder with 795663.mp3 ...>          needs numpy, scipy and ffmpeg

Writes world/sounds/cabin/*.mp3: one movement each, from its first moment on, so a switch answers at once
"""
import os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt
SR = 32000; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/cabin'); os.makedirs(OUT, exist_ok=True)
def cut(name, i, at, length, peak, low=70, high=14000):
    """From just before the loudest rise near "at" (seconds), to the same peak"""
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'quiet', '-i', f'{sys.argv[1]}/{i}.mp3', '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, '<i2') / 32768
    x = sosfilt(butter(2, [low, high], 'band', fs=SR, output='sos'), x)
    near = np.abs(x[int((at - .03) * SR):int((at + .06) * SR)]); start = max(0, int((at - .03) * SR) + int(np.argmax(near > near.max() * .2)) - 48)
    y = x[start:start + int(length * SR)].copy(); f = len(y) // 3
    y[:32] *= np.linspace(0, 1, 32); y[-f:] *= np.linspace(1, 0, f) ** 1.5; y *= peak / np.abs(y).max()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', f'{OUT}/{name}.mp3'], input=(y * 32767).astype('<i2').tobytes(), check=True)
cut('press', 850472, .71, .12, .7); cut('button', 850472, 2.57, .1, .8)
cut('on', 795663, .03, .16, .8); cut('off', 795663, .89, .16, .75)
cut('relay', 679204, .04, .2, .8, 90, 6000); cut('release', 679204, 1.03, .2, .7, 90, 6000)
cut('brakeon', 818295, .95, 1.0, .8); cut('brakeoff', 818295, 3.22, .75, .8)
cut('lever0', 116598, 2.56, .4, .85, 60, 9000); cut('lever1', 116598, 4.57, .4, .85, 60, 9000); cut('lever2', 116598, 5.42, .35, .85, 60, 9000)
cut('stalk0', 865239, 14.58, .16, .75); cut('stalk1', 865239, 19.70, .16, .75)
cut('knob0', 629301, .34, .22, .75, 150); cut('knob1', 629301, 5.54, .22, .75, 150)
cut('wiper0', 200975, 6.25, .7, .6, 120, 7000); cut('wiper1', 200975, 13.05, .7, .6, 120, 7000)
