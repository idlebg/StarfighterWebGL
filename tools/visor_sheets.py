# -*- coding: utf-8 -*-
"""Sheets of the display: the old one | the new one in seven situations, one JPG for a look and a window size, under 700 KB.

  node tools/cockpit_shots.js OLD --root .claude/worktrees/before --at mission,dogfight,snow,night,docking,battle --size 1280x720,2560x1080
  node tools/cockpit_shots.js NEW --at mission,dogfight,snow,night,docking,battle,space,rock --size 1280x720,2560x1080
  python tools/visor_sheets.py OLD NEW docs/screens/run_space --size 1280x720,2560x1080 --look glass,behind        -> cockpit_glass_1280.jpg ...

made with ❤ by idlebg.com
"""
import argparse, io, os, sys
from PIL import Image, ImageDraw, ImageFont

AT = ['mission', 'dogfight', 'snow', 'night', 'docking', 'battle']
ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('old'); ap.add_argument('new'); ap.add_argument('out')
ap.add_argument('--size', default='1280x720'); ap.add_argument('--look', default='glass,tactical,slim,clean,behind'); ap.add_argument('--width', type=int, default=640)


def font(px):
    for f in ('C:/Windows/Fonts/segoeui.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(f, px)
        except OSError:
            pass
    return ImageFont.load_default()


def sheet(o, look, size):
    w, h = [int(v) for v in size.split('x')]; W = o.width; H = round(W * h / w); T = 24
    cells = [(a, n, f) for a in AT for n, f in (('before', o.old), ('now', o.new))] + [('space', 'now', o.new), ('rock', 'now', o.new)]
    s = Image.new('RGB', (4 * W + 18, 4 * (H + T)), (18, 22, 28)); d = ImageDraw.Draw(s); missing = 0; small = font(17)
    for k, (a, name, folder) in enumerate(cells):
        x = (k % 4) * W + (k % 4) // 2 * 6 + (k % 2) * 2; y = (k // 4) * (H + T); p = os.path.join(folder, '%s_%s_%s.png' % (a, look, size))
        d.text((x + 6, y + 1), {'rock': 'space, a rock ahead'}.get(a, a) + '  ' + name, font=small, fill=(255, 196, 107) if name == 'now' else (170, 190, 205))
        if not os.path.exists(p):
            missing += 1; continue
        s.paste(Image.open(p).convert('RGB').resize((W, H), Image.LANCZOS), (x, y + T))
    d.text((2 * W + 40, 3 * (H + T) + T + 30), 'Star Fighter: ' + ('from behind' if look == 'behind' else look.upper()) + ', ' + size, font=font(34), fill=(228, 245, 255))
    for q in range(88, 40, -4):
        b = io.BytesIO(); s.save(b, 'JPEG', quality=q, optimize=True, progressive=True)
        if b.tell() < 690000:
            break
    f = os.path.join(o.out, 'cockpit_%s_%d.jpg' % (look, w))
    with open(f, 'wb') as fh:
        fh.write(b.getvalue())
    print(f, b.tell() // 1024, 'KB', '%d missing' % missing if missing else '')


if __name__ == '__main__':
    sys.stdout.reconfigure(errors='replace')          # (a pipe on Windows may not know every character)
    o = ap.parse_args(); os.makedirs(o.out, exist_ok=True)
    for size in o.size.split(','):
        for look in o.look.split(','):
            sheet(o, look, size)
