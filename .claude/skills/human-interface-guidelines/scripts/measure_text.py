"""Measure text in a screenshot: ink height (→ font size), glyph colour and background per box.

    python3 measure_text.py IMAGE --scale 2 --box name=x0,y0,x1,y1 [--box ...]
    python3 measure_text.py IMAGE --grid OUT.png     # coordinate grid to place boxes

Scale: image pixels per CSS pixel. Retina captures are 2; otherwise derive it from a known Blueprint size
(an input is 30px tall). Pick single words without descenders, so the ink height is the cap height;
Source Sans' cap height is ~0.66 em, so size ≈ cap / 0.66.
"""
import argparse
from collections import Counter
from PIL import Image, ImageDraw

CAP_HEIGHT = 0.66


def measure(im, box, threshold=60):
    crop = im.crop(box)
    w, h = crop.size
    px = crop.load()
    bg = Counter(px[x, y] for x in range(w) for y in range(h)).most_common(1)[0][0]

    def distance(p):
        return sum(abs(p[i] - bg[i]) for i in range(3))

    rows = [y for y in range(h) if any(distance(px[x, y]) > threshold for x in range(w))]
    ink = [px[x, y] for x in range(w) for y in range(h) if distance(px[x, y]) > threshold]
    if not rows:
        return None, None, bg

    # Anti-aliasing blends glyph edges toward the background; the most distant fifth is the real colour.
    ink.sort(key=lambda p: -distance(p))
    core = ink[:max(1, len(ink) // 5)]
    colour = tuple(sum(p[i] for p in core) // len(core) for i in range(3))
    return rows[-1] - rows[0] + 1, colour, bg


def hex_colour(c):
    return '#%02X%02X%02X' % c


def grid(im, out, step=50):
    im = im.copy()
    d = ImageDraw.Draw(im)
    for x in range(0, im.width, step):
        d.line([(x, 0), (x, im.height)], fill=(255, 0, 0) if x % 250 == 0 else (255, 180, 180))
        d.text((x + 2, 2), str(x), fill=(200, 0, 0))
    for y in range(0, im.height, step):
        d.line([(0, y), (im.width, y)], fill=(255, 0, 0) if y % 250 == 0 else (255, 180, 180))
        d.text((2, y + 2), str(y), fill=(200, 0, 0))
    im.save(out)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('image')
    parser.add_argument('--scale', type=float, default=1)
    parser.add_argument('--box', action='append', default=[], help='name=x0,y0,x1,y1')
    parser.add_argument('--grid')
    args = parser.parse_args()

    im = Image.open(args.image).convert('RGB')
    print(f'{args.image}: {im.width}×{im.height}, scale {args.scale}')
    if args.grid:
        grid(im, args.grid)
        print(f'grid → {args.grid}')

    for spec in args.box:
        name, coords = spec.split('=')
        box = tuple(int(v) for v in coords.split(','))
        height, colour, bg = measure(im, box)
        if height is None:
            print(f'{name:24} no ink (background {hex_colour(bg)})')
            continue
        cap = height / args.scale
        print(f'{name:24} ink {cap:5.1f}px  ≈ {cap / CAP_HEIGHT:4.1f}px font  colour {hex_colour(colour)}  on {hex_colour(bg)}')


main()
