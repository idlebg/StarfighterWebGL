"""The pictures of tools/film.js that Pillow writes: loops as animated WebP, the film's poster, sheets to look at.

    python tools/film_loops.py loop DIR OUT FPS MB     DIR/s0000.png ... -> OUT.webp, smaller than MB megabytes (tools/film.js loops calls it)
    python tools/film_loops.py lighter IN.webp OUT.webp WIDTH MB     a loop that exists, again with fewer pixels (a page that loads fast)
    python tools/film_loops.py poster IN.png OUT.jpg   the still picture for a page or a post
    python tools/film_loops.py sheet DIR OUT.jpg FROM STEP COLS WIDTH      all pictures of a folder with their seconds

A loop gets the best quality that is small enough. No names, no dates and no colour profile go into the files.

made with ❤ by idlebg.com
"""
import glob
import io
import multiprocessing
import os
import struct
import sys

from PIL import Image, ImageDraw, ImageFont


def pictures(d):
    fs = sorted(glob.glob(os.path.join(d, 's*.png')) or glob.glob(os.path.join(d, 'f*.png')) or glob.glob(os.path.join(d, 'f*.jpg')))
    if not fs:
        sys.exit('no pictures in ' + d)
    return fs


def one(a):
    # one picture as WebP. method 6: the slowest and smallest. What comes back is its chunk without the head of the file
    f, q = a
    b = io.BytesIO()
    Image.open(f).convert('RGB').save(b, 'WEBP', quality=q, method=6)
    return b.getvalue()[12:]


def chunk(name, data):
    return name + struct.pack('<I', len(data)) + data + b'\0' * (len(data) & 1)


def film(parts, w, h, fps):
    # the file: every picture is a whole one. (Pictures that only hold what has changed are not smaller when everything moves, and a sky gets blocks)
    u24 = lambda n: struct.pack('<I', n)[:3]
    out = [b'WEBP', chunk(b'VP8X', b'\x02\0\0\0' + u24(w - 1) + u24(h - 1)), chunk(b'ANIM', b'\0\0\0\xff\0\0')]
    for i, p in enumerate(parts):
        ms = round(1000 * (i + 1) / fps) - round(1000 * i / fps)
        out.append(chunk(b'ANMF', u24(0) + u24(0) + u24(w - 1) + u24(h - 1) + u24(ms) + b'\x02' + p))
    b = b''.join(out)
    return b'RIFF' + struct.pack('<I', len(b)) + b


def loop(d, out, fps, most):
    # the best quality that is small enough
    fs = pictures(d)
    w, h = Image.open(fs[0]).size
    lo, hi, best = 20, 91, None
    with multiprocessing.Pool() as p:
        while hi - lo > 1:
            q = (lo + hi) // 2
            b = film(p.map(one, [(f, q) for f in fs], 2), w, h, fps)
            if len(b) <= most * 1e6:
                lo, best = q, b
            else:
                hi = q
    if not best:
        sys.exit('%s: too much for %.1f MB' % (out, most))
    with open(out + '.webp', 'wb') as f:
        f.write(best)
    im = Image.open(out + '.webp')
    print('%s.webp  %.2f MB, %d x %d, %d pictures, %.2f s, quality %d' % (os.path.basename(out), len(best) / 1e6, *im.size, im.n_frames, len(fs) / fps, lo))


def lighter(src, out, width, most):
    # a loop that exists, with fewer pixels: its pictures are read back, made smaller and written anew, as fast as it ran
    import shutil
    import tempfile
    data, i, ms = open(src, 'rb').read(), 12, 50
    while i + 8 <= len(data):
        size = struct.unpack('<I', data[i + 4:i + 8])[0]
        if data[i:i + 4] == b'ANMF':
            ms = int.from_bytes(data[i + 20:i + 23], 'little') or ms
            break
        i += 8 + size + (size & 1)
    im, d = Image.open(src), tempfile.mkdtemp(prefix='sf_loop_')
    try:
        h = round(im.height * width / im.width / 2) * 2
        for k in range(im.n_frames):
            im.seek(k)
            im.convert('RGB').resize((width, h), Image.LANCZOS).save(os.path.join(d, 's%04d.png' % k))
        loop(d, out[:-5] if out.endswith('.webp') else out, 1000 / ms, most)
    finally:
        shutil.rmtree(d, ignore_errors=True)


def sheet(d, out, t0, step, cols, w):
    fs = pictures(d)
    im0 = Image.open(fs[0])
    h = round(w * im0.height / im0.width)
    s = Image.new('RGB', (cols * w, (len(fs) + cols - 1) // cols * h))
    font = ImageFont.load_default(max(12, w // 22))
    for i, f in enumerate(fs):
        im = Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS)
        dr = ImageDraw.Draw(im)
        t = '%d  %.2f s' % (i, t0 + i * step)
        dr.rectangle([0, 0, dr.textlength(t, font=font) + 8, w // 16], fill=(0, 0, 0))
        dr.text((4, 1), t, fill=(255, 230, 160), font=font)
        s.paste(im, (i % cols * w, i // cols * h))
    s.save(out, quality=88)
    print(out, s.size, len(fs), 'pictures')


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    a = sys.argv[1:]
    if len(a) == 5 and a[0] == 'loop':
        loop(a[1], a[2], float(a[3]), float(a[4]))
    elif len(a) == 5 and a[0] == 'lighter':
        lighter(a[1], a[2], int(a[3]), float(a[4]))
    elif len(a) == 3 and a[0] == 'poster':
        Image.open(a[1]).convert('RGB').save(a[2], quality=90, subsampling=0, optimize=True)
        print('%s  %d KB' % (os.path.basename(a[2]), os.path.getsize(a[2]) // 1024))
    elif len(a) == 7 and a[0] == 'sheet':
        sheet(a[1], a[2], float(a[3]), float(a[4]), int(a[5]), int(a[6]))
    else:
        sys.exit(__doc__)
