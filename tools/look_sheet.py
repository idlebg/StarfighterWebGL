"""Before / after sheets for docs/screens (look bench): pictures side by side with a small label, as one JPG.

    python tools/look_sheet.py out.jpg before/look-ice.png after/look-ice.png               # one row
    python tools/look_sheet.py out.jpg --cols 2 --w 960 DIR_A:DIR_B look-ice look-lava       # a row for each name, before | after
    python tools/look_sheet.py out.jpg --cols 4 --w 640 DIR look-*                           # an overview of a folder
    --crop x,y,w,h   only that part of every picture (in its own pixels), for a close look

made with \u2764 by idlebg.com
"""
import glob
import os
import sys
from PIL import Image, ImageDraw


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    out, a, opt = a[0], a[1:], {'cols': 0, 'w': 960, 'crop': None, 'q': 88}
    while a and a[0].startswith('--'):
        opt[a[0][2:]] = a[1] if a[0] == '--crop' else int(a[1]); a = a[2:]
    files = []
    if os.path.isdir(a[0].split(':')[0] if len(a[0]) > 1 and a[0][1] != ':' else a[0]):
        dirs = [d for d in (a[0].split(':') if a[0][1:2] != ':' else [a[0]]) if d]
        names = []
        for n in a[1:]:
            names += sorted({os.path.basename(f) for f in glob.glob(os.path.join(dirs[-1], n + ('' if n.endswith('.png') else '.png')))})
        for n in names:
            files += [os.path.join(d, n) for d in dirs]
        opt['cols'] = opt['cols'] or len(dirs)
    else:
        files = a
        opt['cols'] = opt['cols'] or len(a)
    pics = []
    for f in files:
        if not os.path.exists(f):
            pics.append((f, None)); continue
        im = Image.open(f).convert('RGB')
        if opt['crop']:
            x, y, w, h = (int(v) for v in opt['crop'].split(',')); im = im.crop((x, y, x + w, y + h))
        im = im.resize((opt['w'], round(im.height * opt['w'] / im.width)), Image.LANCZOS)
        pics.append((f, im))
    h = max([p.height for _, p in pics if p] or [100]); c = opt['cols']; rows = (len(pics) + c - 1) // c
    sheet = Image.new('RGB', (c * opt['w'] + (c - 1) * 4, rows * (h + 4) - 4), (16, 18, 22)); d = ImageDraw.Draw(sheet)
    for i, (f, im) in enumerate(pics):
        x, y = (i % c) * (opt['w'] + 4), (i // c) * (h + 4)
        if im:
            sheet.paste(im, (x, y))
        t = '/'.join(f.replace('\\', '/').split('/')[-2:]).replace('.png', '')
        d.rectangle((x, y, x + 7 * len(t) + 6, y + 14), fill=(0, 0, 0)); d.text((x + 3, y + 2), t, fill=(255, 255, 255))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    sheet.save(out, quality=opt['q']); print(out, sheet.size, len(files), 'pictures', sum(p is None for _, p in pics), 'missing')


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
