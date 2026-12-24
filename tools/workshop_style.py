"""The look of the drawings and picture sheets in workshop/: colours, letters, and how a picture is saved (small, without metadata).

    from workshop_style import *          # BG PANEL GRID TEXT DIM  RAW RESULT THIRD (before, after, a third thing)  use() save() sheet()

    python tools/workshop_style.py OUT.jpg --cols 3 --title "Eleven enemies" a.png "first" b.png "second" ...
                                          # a sheet: pictures side by side, each with a line of text under it (--w 1600: width of the whole, --crop x,y,w,h). "first|dim" = a dim end;
                                          # a.png@x,y,w,h = only this part of it; a row without texts gets no line
    python tools/workshop_style.py OUT.jpg --under "one|36;two|540" a.png      # one picture with a row of texts under it, each with a dim second line
    python tools/workshop_style.py OUT.jpg --bands 0.12 a.png b.png c.png      # one picture out of several of the same place: leaning bands side by side (0.12: how much they lean)

A drawing is a PNG with a palette (under 300 KB), a sheet of photos a JPEG. 1600 pixels wide, readable at 800: that is how GitHub shows it.

made with ❤ by idlebg.com
"""
import io
import os
import sys

BG, PANEL, GRID, TEXT, DIM = '#0d1726', '#111f33', '#22344a', '#dbe8f5', '#8fa6bd'
RAW, RESULT, THIRD = '#8fa6bd', '#ff9a4c', '#62d0ff'            # before or the original · after or ours · a third thing
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = ['Segoe UI', 'DejaVu Sans']
FILES = {False: ['segoeui.ttf', 'DejaVuSans.ttf'], True: ['seguisb.ttf', 'segoeuib.ttf', 'DejaVuSans-Bold.ttf']}
PT = 0.72                                                       # points a pixel at 100 dpi: font sizes below are in pixels of the finished picture


def use():
    """matplotlib in the workshop's colours; returns pyplot"""
    import matplotlib
    matplotlib.use('Agg')
    import logging
    logging.getLogger('matplotlib.font_manager').setLevel(logging.ERROR)
    import matplotlib.pyplot as plt
    plt.rcParams.update({
        'figure.dpi': 100, 'savefig.dpi': 100, 'figure.facecolor': BG, 'savefig.facecolor': BG, 'axes.facecolor': PANEL,
        'axes.edgecolor': GRID, 'axes.labelcolor': DIM, 'axes.titlecolor': TEXT, 'text.color': TEXT, 'xtick.color': DIM, 'ytick.color': DIM,
        'grid.color': GRID, 'grid.linewidth': 1.0, 'axes.grid': True, 'axes.axisbelow': True, 'axes.linewidth': 1.0,
        'font.family': FONTS, 'font.size': 22 * PT, 'axes.titlesize': 25 * PT, 'axes.labelsize': 21 * PT, 'xtick.labelsize': 20 * PT, 'ytick.labelsize': 20 * PT,
        'axes.titlelocation': 'left', 'axes.titlepad': 12, 'axes.spines.top': False, 'axes.spines.right': False, 'xtick.major.size': 0, 'ytick.major.size': 0,
        'legend.frameon': False, 'legend.fontsize': 21 * PT, 'lines.solid_capstyle': 'round', 'lines.solid_joinstyle': 'round'})
    return plt


def said(path, im):
    p = os.path.abspath(path)
    print('%s %dx%d %d KB' % (os.path.relpath(p, ROOT) if p.lower().startswith(ROOT.lower()) else p, im.width, im.height, os.path.getsize(path) // 1024))


def save(fig, path, colors=256):
    """a matplotlib figure as a PNG with a palette and no metadata; says how large it is"""
    from PIL import Image
    b = io.BytesIO()
    fig.savefig(b, format='png')
    im = Image.open(b).convert('RGB')
    return save_png(im, path, colors)


def save_png(im, path, colors=256):
    from PIL import Image
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    im.convert('RGB').quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)
    said(path, im)


def save_jpg(im, path, quality=85):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    im.convert('RGB').save(path, quality=quality, optimize=True, progressive=True, subsampling=0 if quality > 88 else 2)
    said(path, im)


def font(size, bold=False):
    from PIL import ImageFont
    for f in FILES[bold]:
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    import matplotlib
    return ImageFont.truetype(os.path.join(matplotlib.get_data_path(), 'fonts', 'ttf', FILES[bold][-1]), size)


def sheet(tiles, cols, width=1600, title=None, gap=8, size=26, bar=None, crop=None):
    """tiles: [(picture or its file, line of text or None or (text, dim text))]; every picture gets the same width -> Image"""
    from PIL import Image, ImageDraw
    w = (width - gap * (cols - 1)) // cols
    pics = []
    for t, text in tiles:
        part = crop
        if isinstance(t, str) and '@' in t:
            t, part = t.rsplit('@', 1)
            part = [int(v) for v in part.split(',')]
        im = (Image.open(t) if isinstance(t, str) else t).convert('RGB')
        if part:
            x, y, cw, ch = part
            im = im.crop((x, y, x + cw, y + ch))
        pics.append((im.resize((w, round(im.height * w / im.width)), Image.LANCZOS), text))
    line = bar if bar is not None else round(size * 1.65)
    head = round(size * 2.1) if title else 0
    rows = [pics[i:i + cols] for i in range(0, len(pics), cols)]
    bars = [line if any(t for _, t in r) else 0 for r in rows]
    height = head + sum(max(p.height for p, _ in r) + b for r, b in zip(rows, bars)) + gap * (len(rows) - 1)
    out = Image.new('RGB', (w * cols + gap * (cols - 1), height), BG)
    d = ImageDraw.Draw(out)
    if title:
        d.text((4, round(size * 0.35)), title, font=font(round(size * 1.15), True), fill=TEXT)
    y = head
    for r, bar in zip(rows, bars):
        h = max(p.height for p, _ in r)
        for k, (p, text) in enumerate(r):
            x = k * (w + gap)
            out.paste(p, (x, y))
            if text:
                a, b = text if isinstance(text, tuple) else (text, '')
                f = font(size, True)
                d.text((x + 4, y + h + round(bar * 0.12)), a, font=f, fill=TEXT)
                if b:
                    d.text((x + 4 + d.textlength(a + '  ', font=f), y + h + round(bar * 0.12)), b, font=font(size), fill=DIM)
        y += h + bar + gap
    return out


def under(im, texts, size=26):
    """one picture, below it a row of texts: [(text, dim second line), ...], each in the middle of its column"""
    from PIL import Image, ImageDraw
    out = Image.new('RGB', (im.width, im.height + round(size * 3.1)), BG)
    out.paste(im, (0, 0))
    d = ImageDraw.Draw(out)
    for i, (a, b) in enumerate(texts):
        x = im.width * (i + 0.5) / len(texts)
        d.text((x, im.height + size * 0.85), a, font=font(size, True), fill=TEXT, anchor='mm')
        d.text((x, im.height + size * 2.1), b, font=font(size), fill=DIM, anchor='mm')
    return out


def bands(files, lean, width):
    """pictures of the same place, a leaning band of each, from left to right"""
    from PIL import Image, ImageDraw
    pics = []
    for f in files:
        f, part = f.rsplit('@', 1) if '@' in f else (f, None)
        im = Image.open(f).convert('RGB')
        if part:
            x, y, w, h = (int(v) for v in part.split(','))
            im = im.crop((x, y, x + w, y + h))
        pics.append(im)
    w, h = pics[0].size
    out, n, d = pics[0].copy(), len(pics), lean * h
    line = ImageDraw.Draw(out)
    for i in range(1, n):
        x = w * i / n
        mask = Image.new('L', (w * 2, h * 2), 0)
        ImageDraw.Draw(mask).polygon([(2 * (x + d / 2), 0), (2 * w, 0), (2 * w, 2 * h), (2 * (x - d / 2), 2 * h)], fill=255)
        out.paste(pics[i], (0, 0), mask.resize((w, h), Image.LANCZOS))
        line.line([(x + d / 2, 0), (x - d / 2, h)], fill=BG, width=max(3, w // 400))
    return out.resize((width, round(h * width / w)), Image.LANCZOS)


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    out, a, o = a[0], a[1:], {'cols': '2', 'w': '1600', 'title': None, 'crop': None, 'size': '26', 'q': '85', 'under': None, 'bands': None}
    while a and a[0].startswith('--'):
        o[a[0][2:]] = a[1]
        a = a[2:]
    two = lambda t: tuple((t + '|').split('|')[:2])                       # noqa: E731
    crop = [int(v) for v in o['crop'].split(',')] if o['crop'] else None
    if o['bands']:
        im = bands(a, float(o['bands']), int(o['w']))
    elif o['under']:
        im = under(sheet([(a[0], None)], 1, int(o['w']), crop=crop), [two(t) for t in o['under'].split(';')], int(o['size']))
    else:
        im = sheet([(f, two(t) if t else None) for f, t in zip(a[::2], a[1::2])], int(o['cols']), int(o['w']), o['title'], size=int(o['size']), crop=crop)
    (save_png if out.endswith('.png') else save_jpg)(im, out, *([] if out.endswith('.png') else [int(o['q'])]))


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
