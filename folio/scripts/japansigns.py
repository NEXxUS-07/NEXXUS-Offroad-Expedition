"""The boards beside the way of the Japan Expedition in one picture: world/japan/signs.webp

    python3 folio/scripts/japansigns.py YujiSyuku-Regular.ttf ZenKakuGothicNew-Bold.ttf

Both fonts are from Google Fonts (SIL Open Font License). Only the picture is part of the site.
Five by two cells of 256 x 512: six names of places on dark wood, then four warnings as they stand beside mountain roads. All of it is written
from top to bottom. The place of each board is in sources/Game/Worlds/Japan.js
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
BRUSH, SIGN = sys.argv[1:3]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/japan/signs.webp')
W, H = 256, 512
CELLS = [('水車の里', 'Mill Village'), ('竹の谷', 'Bamboo Hollow'), ('灯籠の滝', 'Lantern Falls'), ('旧鉄道', 'Old Railway'), ('杉の崩れ谷', 'Cedar Washout'),
         ('雲の天文台', 'Cloud Observatory'), ('落石注意', 'Falling rocks'), ('冠水注意', 'Flooded road'), ('路肩注意', 'Soft shoulder'), ('ライト点灯', 'Lights on')]
out = Image.new('RGB', (W * 5, H * 2)); random = np.random.default_rng(5)
for i, (text, below) in enumerate(CELLS):
    isName = i < 6
    if isName:
        # Boards along the height, weathered
        x, y = np.meshgrid(np.arange(W), np.arange(H)); wave = np.sin(x * .42 + np.sin(y * .011 + i) * 3) * .5 + np.sin(x * 1.31 + np.sin(y * .017) * 2) * .3 + random.normal(0, .22, (H, W))
        cell = Image.fromarray(np.clip(np.array([58, 40, 28]) + wave[..., None] * np.array([9, 7, 5]), 0, 255).astype(np.uint8))
    else:
        cell = Image.new('RGB', (W, H), '#eeeade')
    d = ImageDraw.Draw(cell); d.rectangle((7, 7, W - 8, H - 8), outline='#1f150e' if isName else '#c02018', width=6 if isName else 12)
    size = min(132, int(400 / len(text))); font = ImageFont.truetype(BRUSH if isName else SIGN, size); step = 408 / len(text)
    for k, letter in enumerate(text):
        # The long sound stands upright in a column
        one = Image.new('L', (size * 2, size * 2)); ImageDraw.Draw(one).text((size, size), letter, font=font, fill=255, anchor='mm')
        one = one.rotate(-90).transpose(Image.FLIP_LEFT_RIGHT) if letter == 'ー' else one
        cell.paste(Image.new('RGB', one.size, '#f3ead6' if isName else '#20201e'), (int(W / 2 - size), int(26 + step * (k + .5) - size)), one)
    small = ImageFont.truetype(SIGN, 30)
    while small.getlength(below) > W - 44: small = ImageFont.truetype(SIGN, small.size - 1)
    d.text((W / 2, H - 46), below, font=small, fill='#e2b36a' if isName else '#c02018', anchor='mm')
    out.paste(cell, (i % 5 * W, i // 5 * H))
out.save(OUT, quality=88, method=6); print(out.size, os.path.getsize(OUT))
