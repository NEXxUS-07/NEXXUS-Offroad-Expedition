"""The wet slate of the Dead Zone: the owner's own "Wet Slate" pack in the form of the other surfaces there, see scripts/deadtextures.py. Cracks and
faces as slopes, how rough it is as the third value.
    python scripts/deadslate.py <folder "source" of the pack>          needs numpy and Pillow"""
import os, sys
import numpy as np
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/terrain')
read = lambda name: np.asarray(Image.open(f'{sys.argv[1]}/{name}.jpg').convert('RGB')).astype('f4') / 255
n = read('NormalGL'); relief = np.stack([1 - n[..., 0], n[..., 1], read('Roughness')[..., 1]], -1)
for a, kind, q in ((read('Slate'), 'colour', 86), (relief, 'relief', 82)):
    for size, end in ((1024, ''), (512, '-small')):
        f = f'{OUT}/dead-slate-{kind}{end}.webp'; Image.fromarray((a * 255 + .5).astype('u1')).resize((size, size), Image.LANCZOS).save(f, quality=q, method=5); print(os.path.basename(f), os.path.getsize(f) // 1024, 'KB')
r = read('Roughness')[..., 1]; c = read('Slate') ** 2.2; print('rough', np.percentile(r, [5, 50, 95]), 'colour', c.mean((0, 1)))
