#!/usr/bin/env python3
"""Generate the drawing kit for Junie Run (no dependencies, pure Python).

Outputs:
  art/drawing-sheet.png         overview of every sprite: file name, pixel size, ratio, ground line, hitbox
  art/templates/guides/*.png    transparent templates with guide lines (use as a layer under your drawing)
  art/templates/blank/*.png     fully transparent canvases at the exact size, ready to draw on

Run:  python3 tools/make_art_templates.py
"""
import os
import struct
import zlib
from math import gcd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'art')

# name, logical w, h (as used in game.js), template scale, hitbox (x, y, w, h) in logical units or None
SPRITES = [
    ('junie-run1',    44, 52, 4, (8, 6, 28, 44)),
    ('junie-run2',    44, 52, 4, (8, 6, 28, 44)),
    ('junie-jump',    44, 52, 4, (8, 6, 28, 44)),
    ('junie-dead',    44, 52, 4, None),
    ('junie-crouch1', 56, 32, 4, (8, 6, 40, 24)),
    ('junie-crouch2', 56, 32, 4, (8, 6, 40, 24)),
    ('ladybug1',      36, 26, 4, (4, 4, 28, 20)),
    ('ladybug2',      36, 26, 4, (4, 4, 28, 20)),
    ('snail',         46, 42, 4, (4, 4, 38, 36)),
    ('bee1',          40, 24, 4, (4, 4, 32, 18)),
    ('bee2',          40, 24, 4, (4, 4, 32, 18)),
    ('cloud',        100, 50, 4, None),
    ('moon',          40, 40, 4, None),
]
BACKGROUNDS = [
    # name, logical w, h, scale, ground-line y (logical) or None
    ('bg-day',   960, 540, 2, 490),
    ('bg-night', 960, 540, 2, 490),
    ('ground',   960,  50, 2, 0),
]

BLUE = (40, 110, 220, 220)
RED = (226, 59, 59, 150)
GRAY = (120, 120, 120, 150)
INK = (58, 74, 42, 255)
SOFT = (125, 138, 108, 255)


# --------------------------------------------------------------------------- PNG + drawing
class Img:
    def __init__(self, w, h, bg=(0, 0, 0, 0)):
        self.w, self.h = w, h
        self.px = bytearray(bytes(bg) * (w * h))

    def set(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            i = (y * self.w + x) * 4
            self.px[i:i + 4] = bytes(c)

    def fill(self, x0, y0, w, h, c):
        row = bytes(c) * max(0, min(w, self.w - x0))
        for y in range(max(0, y0), min(self.h, y0 + h)):
            i = (y * self.w + max(0, x0)) * 4
            self.px[i:i + len(row)] = row

    def hline(self, x0, x1, y, c, t=1, dash=0):
        for x in range(x0, x1):
            if dash and (x - x0) // dash % 2:
                continue
            for k in range(t):
                self.set(x, y + k, c)

    def vline(self, x, y0, y1, c, t=1, dash=0):
        for y in range(y0, y1):
            if dash and (y - y0) // dash % 2:
                continue
            for k in range(t):
                self.set(x + k, y, c)

    def rect(self, x, y, w, h, c, t=1, dash=0):
        self.hline(x, x + w, y, c, t, dash)
        self.hline(x, x + w, y + h - t, c, t, dash)
        self.vline(x, y, y + h, c, t, dash)
        self.vline(x + w - t, y, y + h, c, t, dash)

    def checker(self, x, y, w, h, s=8):
        for yy in range(h):
            for xx in range(w):
                c = (255, 255, 255, 255) if ((xx // s) + (yy // s)) % 2 else (230, 232, 226, 255)
                self.set(x + xx, y + yy, c)

    def save(self, path):
        stride = self.w * 4
        raw = b''.join(b'\x00' + bytes(self.px[y * stride:(y + 1) * stride]) for y in range(self.h))

        def chunk(tag, data):
            return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(b'\x89PNG\r\n\x1a\n')
            f.write(chunk(b'IHDR', struct.pack('>IIBBBBB', self.w, self.h, 8, 6, 0, 0, 0)))
            f.write(chunk(b'IDAT', zlib.compress(raw, 9)))
            f.write(chunk(b'IEND', b''))


# 5x7 bitmap font for labels
GLYPHS = {
    'A': '01110 10001 10001 11111 10001 10001 10001', 'B': '11110 10001 10001 11110 10001 10001 11110',
    'C': '01110 10001 10000 10000 10000 10001 01110', 'D': '11110 10001 10001 10001 10001 10001 11110',
    'E': '11111 10000 10000 11110 10000 10000 11111', 'F': '11111 10000 10000 11110 10000 10000 10000',
    'G': '01110 10001 10000 10111 10001 10001 01111', 'H': '10001 10001 10001 11111 10001 10001 10001',
    'I': '01110 00100 00100 00100 00100 00100 01110', 'J': '00111 00010 00010 00010 00010 10010 01100',
    'K': '10001 10010 10100 11000 10100 10010 10001', 'L': '10000 10000 10000 10000 10000 10000 11111',
    'M': '10001 11011 10101 10101 10001 10001 10001', 'N': '10001 10001 11001 10101 10011 10001 10001',
    'O': '01110 10001 10001 10001 10001 10001 01110', 'P': '11110 10001 10001 11110 10000 10000 10000',
    'Q': '01110 10001 10001 10001 10101 10010 01101', 'R': '11110 10001 10001 11110 10100 10010 10001',
    'S': '01111 10000 10000 01110 00001 00001 11110', 'T': '11111 00100 00100 00100 00100 00100 00100',
    'U': '10001 10001 10001 10001 10001 10001 01110', 'V': '10001 10001 10001 10001 10001 01010 00100',
    'W': '10001 10001 10001 10101 10101 10101 01010', 'X': '10001 10001 01010 00100 01010 10001 10001',
    'Y': '10001 10001 01010 00100 00100 00100 00100', 'Z': '11111 00001 00010 00100 01000 10000 11111',
    '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110',
    '2': '01110 10001 00001 00010 00100 01000 11111', '3': '11111 00010 00100 00010 00001 10001 01110',
    '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
    '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000',
    '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00010 01100',
    ' ': '00000 00000 00000 00000 00000 00000 00000', ':': '00000 01100 01100 00000 01100 01100 00000',
    '-': '00000 00000 00000 11111 00000 00000 00000', '.': '00000 00000 00000 00000 00000 01100 01100',
    '(': '00010 00100 01000 01000 01000 00100 00010', ')': '01000 00100 00010 00010 00010 00100 01000',
    '/': '00001 00010 00010 00100 01000 01000 10000', 'x': '00000 00000 10001 01010 00100 01010 10001',
    '=': '00000 00000 11111 00000 11111 00000 00000', ',': '00000 00000 00000 00000 01100 00100 01000',
    '+': '00000 00100 00100 11111 00100 00100 00000', '>': '01000 00100 00010 00001 00010 00100 01000',
    '?': '01110 10001 00001 00010 00100 00000 00100',
    '<': '00010 00100 01000 10000 01000 00100 00010', "'": '00100 00100 01000 00000 00000 00000 00000',
}


def text(img, s, x, y, scale=2, c=INK):
    for ch in s:
        g = GLYPHS.get(ch) or GLYPHS.get(ch.upper()) or GLYPHS[' ']
        for row, bits in enumerate(g.split()):
            for col, b in enumerate(bits):
                if b == '1':
                    img.fill(x + col * scale, y + row * scale, scale, scale, c)
        x += 6 * scale
    return x


def ratio(w, h):
    g = gcd(w, h)
    return f'{w // g}:{h // g}'


# --------------------------------------------------------------------------- templates
def draw_guides(img, x, y, w, h, scale, hitbox, ground_y=None, thin=False):
    """Guide lines for one sprite box drawn at `scale` px per logical unit."""
    t = 1 if thin else 2
    img.rect(x, y, w, h, GRAY, t, dash=6 if not thin else 4)
    if hitbox:
        hx, hy, hw, hh = (v * scale for v in hitbox)
        img.rect(x + hx, y + hy, hw, hh, RED, t, dash=8 if not thin else 4)
    gy = y + h - t if ground_y is None else y + ground_y * scale
    img.hline(x, x + w, gy, BLUE, t + 1 if not thin else 2)


def make_templates():
    for name, lw, lh, s, hit in SPRITES:
        w, h = lw * s, lh * s
        blank = Img(w, h)
        blank.save(os.path.join(OUT, 'templates', 'blank', f'{name}.png'))
        g = Img(w, h)
        # Clouds and the moon float in the sky, so they have no ground line.
        draw_guides(g, 0, 0, w, h, s, hit, ground_y=None)
        if name in ('cloud', 'moon'):
            g.hline(0, w, h - 3, (0, 0, 0, 0), 3)
            g.rect(0, 0, w, h, GRAY, 2, dash=6)
        g.save(os.path.join(OUT, 'templates', 'guides', f'{name}.png'))

    for name, lw, lh, s, gy in BACKGROUNDS:
        w, h = lw * s, lh * s
        Img(w, h).save(os.path.join(OUT, 'templates', 'blank', f'{name}.png'))
        g = Img(w, h)
        g.rect(0, 0, w, h, GRAY, 2, dash=10)
        g.hline(0, w, gy * s, BLUE, 4)
        # tile seams: the left and right edges must line up when repeated
        g.vline(0, 0, h, RED, 4, dash=12)
        g.vline(w - 4, 0, h, RED, 4, dash=12)
        g.save(os.path.join(OUT, 'templates', 'guides', f'{name}.png'))


# --------------------------------------------------------------------------- sheet
def make_sheet():
    W, H = 1440, 1640
    img = Img(W, H, (251, 252, 246, 255))
    m = 40
    text(img, 'JUNIE RUN - DRAWING SHEET', m, 30, 5, INK)
    notes = [
        '1. OPEN A TEMPLATE FROM ART/TEMPLATES/GUIDES AS THE BOTTOM LAYER. DRAW ON A NEW LAYER ABOVE IT.',
        '2. HIDE THE GUIDE LAYER, EXPORT AS PNG WITH A TRANSPARENT BACKGROUND (NO WHITE FILL).',
        '3. SAVE INTO THE ASSETS FOLDER WITH THE EXACT FILE NAME BELOW. ANY SIZE WORKS IF THE RATIO MATCHES.',
        'BLUE LINE = GROUND (FEET TOUCH IT)     RED BOX = HITBOX (KEEP THE BODY INSIDE)',
        'JUNIE FACES RIGHT >     LADYBUGS, SNAILS AND BEES FACE LEFT < (THEY RUN TOWARD JUNIE)',
        'MISSING FILES ARE FINE: THE GAME DRAWS ITS OWN VERSION OF ANYTHING YOU HAVE NOT DRAWN YET.',
    ]
    y = 80
    for n in notes:
        text(img, n, m, y, 2, SOFT if n.startswith(('BLUE', 'JUNIE FACES', 'MISSING')) else INK)
        y += 22

    # --- characters, shown at 2 px per game unit (half the template size)
    y += 18
    text(img, 'CHARACTERS AND OBSTACLES  (SHOWN AT HALF TEMPLATE SIZE)', m, y, 3, INK)
    y += 40
    col_w, s = 230, 2
    x = m
    row_h = 0
    for name, lw, lh, ts, hit in SPRITES:
        w, h = lw * s, lh * s
        if x + col_w > W - m:
            x = m
            y += row_h + 20
            row_h = 0
        img.checker(x, y, w, h)
        if name in ('cloud', 'moon'):
            img.rect(x, y, w, h, GRAY, 1, dash=4)
        else:
            draw_guides(img, x, y, w, h, s, hit, thin=True)
        ly = y + h + 8
        text(img, f'{name}.png', x, ly, 2, INK)
        text(img, f'{lw * ts}x{lh * ts} PX', x, ly + 18, 2, SOFT)
        text(img, f'RATIO {ratio(lw, lh)}', x, ly + 36, 2, SOFT)
        row_h = max(row_h, h + 8 + 54)
        x += col_w
    y += row_h + 20

    # --- scene: everything on one ground line, to scale
    text(img, 'TO SCALE IN THE GAME', m, y, 3, INK)
    text(img, 'BEE HEIGHTS: LOW = JUMP OVER IT, MID = DUCK UNDER IT, HIGH = DO NOT JUMP INTO IT', m, y + 30, 2, SOFT)
    y += 56
    s = 2
    ground = y + 200
    img.hline(m, W - m, ground, BLUE, 3)
    items = [
        ('JUNIE', 44, 52, 0), ('CROUCH', 56, 32, 0), ('LADYBUG', 36, 26, 0), ('SNAIL', 46, 42, 0),
        ('BEE LOW', 40, 24, 6), ('BEE MID', 40, 24, 38), ('BEE HIGH', 40, 24, 72),
    ]
    x = m + 10
    for label, lw, lh, alt in items:
        w, h = lw * s, lh * s
        by = ground - alt * s - h
        img.checker(x, by, w, h, 6)
        img.rect(x, by, w, h, GRAY, 1)
        text(img, label, x, ground + 12, 2, INK)
        if alt:
            text(img, f'+{alt}', x, ground + 30, 2, SOFT)
        x += max(w, len(label) * 12) + 60
    # the ladybug riding a snail
    sx = x
    img.checker(sx, ground - 42 * s, 46 * s, 42 * s, 6)
    img.rect(sx, ground - 42 * s, 46 * s, 42 * s, GRAY, 1)
    img.checker(sx + 10 * s, ground - 36 * s - 26 * s, 36 * s, 26 * s, 6)
    img.rect(sx + 10 * s, ground - 36 * s - 26 * s, 36 * s, 26 * s, GRAY, 1)
    text(img, 'RIDER', sx, ground + 12, 2, INK)
    text(img, 'SNAIL+LADYBUG', sx, ground + 30, 2, SOFT)
    y = ground + 70

    # --- backgrounds, shown at a quarter of template size
    text(img, 'BACKGROUNDS  (SHOWN AT 1/4 SIZE, OPTIONAL)', m, y, 3, INK)
    y += 40
    x = m
    for name, lw, lh, ts, gy in BACKGROUNDS:
        w, h = lw * ts // 4, lh * ts // 4
        img.checker(x, y, w, h, 10)
        img.rect(x, y, w, h, GRAY, 1, dash=4)
        img.hline(x, x + w, y + gy * ts // 4, BLUE, 2)
        img.vline(x, y, y + h, RED, 2, dash=6)
        img.vline(x + w - 2, y, y + h, RED, 2, dash=6)
        ly = y + h + 8
        text(img, f'{name}.png', x, ly, 2, INK)
        text(img, f'{lw * ts}x{lh * ts} PX  RATIO {ratio(lw, lh)}', x, ly + 18, 2, SOFT)
        end_y = ly + 50
        x += w + 40
        if name == 'bg-night':
            x = m
            y = ly + 60
    text(img, 'SKY ONLY - THE GROUND STRIP IS DRAWN ON TOP OF THE BOTTOM 100 PX. RED EDGES MUST MATCH SO IT TILES.', m, end_y, 2, SOFT)
    text(img, 'NO BG-NIGHT? THE GAME TINTS BG-DAY DARK AT NIGHT. THE GROUND IS ALWAYS TINTED AT NIGHT.', m, end_y + 20, 2, SOFT)

    img.save(os.path.join(OUT, 'drawing-sheet.png'))


if __name__ == '__main__':
    make_templates()
    make_sheet()
    print('wrote', os.path.relpath(OUT, ROOT))
