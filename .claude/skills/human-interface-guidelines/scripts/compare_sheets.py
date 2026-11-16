"""Side-by-side comparison sheets: Foundry | Quarry before | Quarry after.

    python3 compare_sheets.py SPEC.json

SPEC: {"out": "~/Desktop/Quarry Gallery/Comparisons", "sheets": [
  {"name": "4 Choose-one lists", "columns": [
    {"title": "Foundry", "items": [{"caption": "One grouped list, radio per row", "image": "...png", "box": [x0, y0, x1, y1]}]},
    {"title": "Quarry before", "items": [...]},
    {"title": "Quarry after", "items": [...]}]}]}

Captions state the measurable difference ("Labels 12 medium grey" vs "Labels 14 dark"). Read the sheet back
afterwards to check every crop landed where intended.
"""
import json
import os
import sys
from PIL import Image, ImageDraw, ImageFont

FONT_PATH = '/System/Library/Fonts/Helvetica.ttc'
TITLE = ImageFont.truetype(FONT_PATH, 26)
CAPTION = ImageFont.truetype(FONT_PATH, 18)
WIDTH = 900


def load(item):
    im = Image.open(os.path.expanduser(item['image'])).convert('RGB')
    if item.get('box'):
        im = im.crop(tuple(item['box']))
    scale = WIDTH / im.width
    return im.resize((WIDTH, int(im.height * scale)), Image.LANCZOS)


def column(spec):
    items = [(item['caption'], load(item)) for item in spec['items']]
    height = 50 + sum(im.height + 40 for _, im in items)
    col = Image.new('RGB', (WIDTH, height), 'white')
    d = ImageDraw.Draw(col)
    d.text((0, 8), spec['title'], fill='black', font=TITLE)

    y = 50
    for caption, im in items:
        d.text((0, y + 8), caption, fill=(90, 90, 90), font=CAPTION)
        y += 34
        col.paste(im, (0, y))
        d.rectangle([0, y, WIDTH - 1, y + im.height - 1], outline=(220, 220, 220))
        y += im.height + 6
    return col


def sheet(spec, out):
    cols = [column(c) for c in spec['columns']]
    image = Image.new('RGB', (len(cols) * (WIDTH + 30) + 30, max(c.height for c in cols) + 60), 'white')
    for i, col in enumerate(cols):
        image.paste(col, (30 + i * (WIDTH + 30), 30))
    path = os.path.join(out, spec['name'] + '.png')
    image.save(path)
    print(path)


def main():
    with open(sys.argv[1]) as f:
        spec = json.load(f)
    out = os.path.expanduser(spec.get('out', '~/Desktop/Quarry Gallery/Comparisons'))
    os.makedirs(out, exist_ok=True)
    for s in spec['sheets']:
        sheet(s, out)


main()
