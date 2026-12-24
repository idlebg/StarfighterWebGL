"""Films of tools/feel_page.js --film for the eye: how the picture moves, seen in one still.

    python tools/feel_strip.py OUT.jpg DIR/turn_modern_chase_before DIR/turn_modern_chase_now ...

For every film (all pictures DIR/name_<ms>.jpg) two strips stand beside each other: one line of every picture under the other (what moves to the
side is a slanting line there), and one column of every picture beside the other, turned (what moves up and down). Time runs downwards, one step is
1/60 s. An even movement is a clean curve; a jerk is a kink, a tremble a saw. White marks: every 100 ms.
    --line 0.42   how far down the line lies (0..1)      --column 0.8   how far to the right the column lies      --step 7   pixels for one picture

made with \u2764 by idlebg.com
"""
import glob
import os
import re
import sys
from PIL import Image, ImageDraw


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    out, a, opt = a[0], a[1:], {'line': 0.42, 'column': 0.8, 'step': 7}
    while a and a[0].startswith('--'):
        opt[a[0][2:]] = float(a[1]); a = a[2:]
    step, rows = int(opt['step']), []
    for name in a:
        files = sorted(glob.glob(name + '_*.jpg'), key=lambda f: int(re.search(r'_(\d+)\.jpg$', f).group(1)))
        if not files:
            print('no pictures:', name); continue
        W, H = Image.open(files[0]).size; side = Image.new('RGB', (W, step * len(files))); up = Image.new('RGB', (H, step * len(files)))
        for i, f in enumerate(files):
            im = Image.open(f).convert('RGB'); y, x = int(H * opt['line']), int(W * opt['column'])
            side.paste(im.crop((0, y, W, y + 1)).resize((W, step), Image.NEAREST), (0, i * step)); up.paste(im.crop((x, 0, x + 1, H)).rotate(90, expand=True).resize((H, step), Image.NEAREST), (0, i * step))
        both = Image.new('RGB', (W + H + 12, 22 + step * len(files)), (12, 14, 18)); both.paste(side, (0, 22)); both.paste(up, (W + 12, 22)); d = ImageDraw.Draw(both)
        d.text((6, 5), os.path.basename(name) + '   one line of every picture (sideways)', fill=(235, 238, 245)); d.text((W + 18, 5), 'one column (up and down)', fill=(235, 238, 245))
        for i, f in enumerate(files):
            if i and int(re.search(r'_(\d+)\.jpg$', f).group(1)) // 100 != int(re.search(r'_(\d+)\.jpg$', files[i - 1]).group(1)) // 100:
                d.line([(0, 22 + i * step), (10, 22 + i * step)], fill=(255, 255, 255), width=2); d.line([(W + 12, 22 + i * step), (W + 22, 22 + i * step)], fill=(255, 255, 255), width=2)
        rows.append(both)
    w, h = max(r.width for r in rows), sum(r.height + 8 for r in rows); sheet = Image.new('RGB', (w, h), (12, 14, 18)); y = 0
    for r in rows:
        sheet.paste(r, (0, y)); y += r.height + 8
    sheet.save(out, quality=88); print(out, sheet.size, len(rows), 'films')


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
