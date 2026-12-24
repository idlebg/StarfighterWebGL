"""sound_compare.py - two versions of one sound side by side: the numbers, and one picture with both waveforms, both spectra and the difference.

    python tools/sound_compare.py BEFORE.wav AFTER.wav                       # the numbers
    python tools/sound_compare.py BEFORE.wav AFTER.wav -o compare.png        # and the picture (.png or .jpg)
    python tools/sound_compare.py BEFORE.wav AFTER.wav --wav pairs/laser     # and the pair as WAV: pairs/laser_before.wav, pairs/laser_after.wav

    --names "generated,remastered"   what the two are called in the picture          --title "wpn.laser.1"   its headline
    --loop                           they are loops: the average loudness counts, not the loudest moment
    --as-is                          leave the levels alone
    --from 4.2 --length 3            only this part of them, in seconds

Any two files libsndfile reads (WAV, FLAC, Ogg, AIFF), any sample rate, mono or stereo. The second is moved to where it fits the first best, both are cut to the
same length, and the louder one is turned down until both are equally loud: of two versions the louder one always seems to be the better one.

Loudness is measured after ITU-R BS.1770-4 (LUFS), for a sound of 3 s or more as the average of the whole, for a shorter one in its loudest 0.4 s. True peak: the
highest point of the curve between the samples (4x oversampled). Crest: how far the highest point stands above the average, so how much attack there is. The spectra
are smoothed over a sixth of an octave.

This file also holds the look of every picture of workshop/sounds/ (colours, letters, the spectrogram): tools/make_sound_pages.py draws with it.
Needs numpy, scipy, soundfile, matplotlib and Pillow.

made with ❤ by idlebg.com
"""
import argparse
import math
import os
import sys

import numpy as np
from scipy import signal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sound_dsp as D  # noqa: E402

# ---------------------------------------------------------------------------------------------------------------------
# the look: dark panels, grey for what was, orange for what came of it, light blue as the third
# ---------------------------------------------------------------------------------------------------------------------
BG, PANEL, GRID, TEXT, DIM = '#0d1726', '#111f33', '#22344a', '#dbe8f5', '#8fa6bd'
BEFORE, AFTER, THIRD = '#8fa6bd', '#ff9a4c', '#62d0ff'
FONTS = ['Segoe UI', 'DejaVu Sans']
# a spectrogram from silence to loud: navy, blue, a grey in the middle, orange, near white; every step is lighter than the one before
HEAT = [(0.00, '#0a1220'), (0.16, '#102848'), (0.36, '#1f5592'), (0.52, '#5580ab'), (0.64, '#a98a80'), (0.78, '#ff9a4c'), (0.90, '#ffc893'), (1.00, '#fff7ee')]


def heat(v):
    """0..1 -> RGB bytes"""
    v = np.clip(v, 0.0, 1.0)
    at = [p[0] for p in HEAT]
    rgb = np.array([[int(p[1][i:i + 2], 16) for i in (1, 3, 5)] for p in HEAT], dtype=np.float64)
    return np.stack([np.interp(v, at, rgb[:, c]) for c in range(3)], axis=-1).round().astype(np.uint8)


def plt():
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as p
    p.rcParams.update({'font.family': FONTS, 'axes.unicode_minus': True, 'text.color': TEXT, 'axes.labelcolor': DIM, 'xtick.color': DIM, 'ytick.color': DIM,
                       'path.simplify': True, 'agg.path.chunksize': 20000})
    return p


def pt(px):
    """a size in pixels of the finished picture -> points (the figures are drawn at 100 pixels to the inch)"""
    return px * 0.72


class Sheet:
    """a picture of w x h pixels; every place on it is given in pixels from its top left corner"""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.fig = plt().figure(figsize=(w / 100, h / 100), dpi=100, facecolor=BG)

    def panel(self, x, y, w, h, face=PANEL):
        a = self.fig.add_axes([x / self.w, 1 - (y + h) / self.h, w / self.w, h / self.h], facecolor=face)
        for s in a.spines.values():
            s.set_visible(False)
        a.tick_params(length=0, labelsize=pt(21), pad=6)
        a.grid(True, color=GRID, lw=pt(1.2))
        a.set_axisbelow(True)
        return a

    def text(self, x, y, s, size=24, color=TEXT, ha='left', va='baseline', weight='normal', **kw):
        return self.fig.text(x / self.w, 1 - y / self.h, s, fontsize=pt(size), color=color, ha=ha, va=va, fontweight=weight, **kw)

    def box(self, x, y, w, h, color, **kw):
        from matplotlib.patches import Rectangle
        r = Rectangle((x / self.w, 1 - (y + h) / self.h), w / self.w, h / self.h, transform=self.fig.transFigure, facecolor=color, edgecolor='none', **kw)
        self.fig.add_artist(r)
        return r

    def key(self, x, y, names):
        """a legend in one line: a short stroke of the colour, then the name in the colour of the text -> where it ends"""
        for name, color in names:
            self.box(x, y - 9, 30, 5, color)
            t = self.text(x + 42, y, name, 23)
            self.fig.canvas.draw()
            x += 42 + t.get_window_extent().width + 42
        return x

    def save(self, path, limit=300_000):
        from PIL import Image
        self.fig.canvas.draw()
        im = Image.fromarray(np.asarray(self.fig.canvas.buffer_rgba())[..., :3].copy())
        plt().close(self.fig)
        return save(im, path, limit)


def save(im, path, limit=300_000):
    """a picture under `limit` bytes, without any metadata: PNG with a palette, or JPEG"""
    import io
    best = None
    if path.lower().endswith('.png'):
        steps = [lambda b, n=n: im.quantize(n, method=0, dither=0).save(b, 'PNG', optimize=True) for n in (256, 160, 96, 64)]      # (0, the median cut, keeps flat colours exactly)
    else:
        steps = [lambda b, q=q: im.save(b, 'JPEG', quality=q, optimize=True, progressive=True, subsampling=0 if q > 84 else 1) for q in range(93, 45, -4)]
    for s in steps:
        b = io.BytesIO()
        s(b)
        best = b.getvalue()
        if len(best) <= limit:
            break
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(best)
    return len(best)


# ---------------------------------------------------------------------------------------------------------------------
# reading, measuring
# ---------------------------------------------------------------------------------------------------------------------
def read(path):
    """any sound file -> (channels, samples) at 48 kHz"""
    import soundfile as sf
    a, sr = sf.read(path, dtype='float64', always_2d=True)
    if sr != D.SR:
        g = math.gcd(sr, D.SR)
        a = signal.resample_poly(a, D.SR // g, sr // g, axis=0)
    return a.T


def loudness(x, whole):
    return D.lufs_integrated(x) if whole else D.lufs_momentary_max(x)


def numbers(x, whole=False):
    m = D.measure(np.atleast_2d(x))
    return {'lufs': loudness(x, whole), 'peak': m['true_peak_dbtp'], 'crest': m['crest_db'], 'bright': m['centroid_hz'], 'seconds': np.shape(x)[-1] / D.SR}


def lag(a, b, most=0.5):
    """by how many samples b comes later than a (cross-correlation of the two, in mono)"""
    a, b = np.atleast_2d(a).mean(0), np.atleast_2d(b).mean(0)
    c = signal.correlate(b, a, mode='full', method='fft')
    mid, k = len(a) - 1, D.ns(most)
    lo = max(0, mid - k)
    return int(np.argmax(np.abs(c[lo:mid + k + 1])) + lo - mid)


def fit(a, b, whole=None, level=True, loop=False):
    """the two made comparable: same channels, b moved to where it fits a, same length, equally loud -> a, b and what was done to them"""
    a, b = np.atleast_2d(a), np.atleast_2d(b)
    if a.shape[0] != b.shape[0]:
        a, b = (np.repeat(z, 2, axis=0) if z.shape[0] == 1 else z for z in (a, b))
    k = 0 if loop else lag(a, b)
    if k > 0:
        b = b[:, k:]
    elif k < 0:
        b = np.pad(b, ((0, 0), (-k, 0)))
    n = min(a.shape[-1], b.shape[-1])
    a, b = a[:, :n], b[:, :n]
    if whole is None:
        whole = loop or n >= 3 * D.SR
    t = 0.0                                            # by how much the second is louder. More than one round, because the meter leaves out what is very soft
    for _ in range(3 if level else 0):
        t += loudness(b * 10 ** (min(0.0, -t) / 20), whole) - loudness(a * 10 ** (min(0.0, t) / 20), whole)
    ga, gb = min(0.0, t), min(0.0, -t)                 # only ever down: turning one up could clip it
    a, b = a * 10 ** (ga / 20), b * 10 ** (gb / 20)
    return a, b, {'lag': k, 'gain_before': ga, 'gain_after': gb, 'whole': whole}


def spectrum(x, per_octave=24, width=6.0):
    """(Hz, dB): the energy of the whole sound in bands of 1/width octave, `per_octave` of them to an octave; pink noise is a flat line"""
    x = np.atleast_2d(x)
    n = max(x.shape[-1], 1 << 16)
    p = (np.abs(np.fft.rfft(x, n, axis=-1)) ** 2).sum(0)
    f = np.fft.rfftfreq(n, 1 / D.SR)
    c = np.concatenate([[0.0], np.cumsum(p)])
    e = np.concatenate([f - f[1] / 2, [f[-1] + f[1] / 2]])
    fc = 20.0 * 2 ** (np.arange(0, 10 * per_octave - 1) / per_octave)
    lo, hi = fc * 2 ** (-0.5 / width), fc * 2 ** (0.5 / width)
    band = np.interp(hi, e, c) - np.interp(lo, e, c)
    k = np.hanning(2 * int(per_octave / width) + 1)[1:-1]                       # rounded, or a single high note would draw a box
    band = np.convolve(np.pad(band, len(k) // 2, mode='edge'), k / k.sum(), mode='valid')
    return fc, 10 * np.log10(band + 1e-12)


def spectrogram(x, cols, rows, t0=0.0, t1=None, lo=40.0, hi=20000.0, q=16.0):
    """(rows, cols) dB, low notes at the bottom: the energy of each moment per octave, the pitch on a logarithmic scale as the ear has it. Low notes need a long look
    and quick clicks a short one, so the length of the window follows the pitch: about q waves of it, between 5 and 85 thousandths of a second"""
    x = np.atleast_2d(x)
    t1 = x.shape[-1] / D.SR if t1 is None else t1
    span = (t1 - t0) / cols
    edges = np.exp(np.linspace(math.log(lo), math.log(hi), rows + 1))
    mid = np.sqrt(edges[1:] * edges[:-1])
    sizes = [256, 512, 1024, 2048, 4096]
    want = np.clip(np.log2(q * D.SR / mid), 8, 12) - 8                          # which of the sizes, with parts of one
    out = np.zeros((rows, cols))
    for i, n in enumerate(sizes):
        w = np.clip(1 - np.abs(want - i), 0, 1)
        if not w.any():
            continue
        sub = int(np.clip(math.ceil(span * D.SR / (n / 2)), 1, 12))             # a column of a long sound is an average of several looks
        at = ((t0 + (np.arange(cols * sub) + 0.5) * span / sub) * D.SR).astype(int)
        win = np.hanning(n).astype(np.float32)
        f = np.fft.rfftfreq(n, 1 / D.SR)
        fe = np.concatenate([f - f[1] / 2, [f[-1] + f[1] / 2]])
        p = 0
        for ch in x:
            z = np.pad(ch, (n, n)).astype(np.float32)
            for s in range(0, len(at), 512):
                k = at[s:s + 512]
                fr = np.lib.stride_tricks.sliding_window_view(z, n)[np.clip(k + n - n // 2, 0, len(z) - n)] * win
                e = np.abs(np.fft.rfft(fr, axis=1)) ** 2 / (win ** 2).sum()
                c = np.concatenate([np.zeros((len(k), 1)), np.cumsum(e, axis=1)], axis=1)
                pos = np.clip((edges - fe[0]) / f[1], 0, n // 2 + 0.999)
                j = pos.astype(int)
                cut = c[:, j] + (c[:, np.minimum(j + 1, c.shape[1] - 1)] - c[:, j]) * (pos - j)
                if s == 0:
                    got = np.empty((len(at), rows))
                got[s:s + 512] = np.diff(cut, axis=1) * f[1] / np.log2(edges[1:] / edges[:-1])
            p = p + got
        out += w[:, None] * p.reshape(cols, sub, rows).mean(1).T
    return 10 * np.log10(out / x.shape[0] + 1e-14)


def shade(db, top=None, depth=72.0):
    """dB -> 0..1 for heat(): the loudest place is 1, `depth` dB under it is 0"""
    top = float(np.max(db)) if top is None else top
    return np.clip(1 + (db - top) / depth, 0, 1)


# ---------------------------------------------------------------------------------------------------------------------
# parts of pictures
# ---------------------------------------------------------------------------------------------------------------------
def wave(ax, x, color, t0=0.0, t1=None, lw=1.6):
    """the waveform: a line where it is short, the outline of the highest and lowest points where many samples share a pixel"""
    m = np.atleast_2d(x).mean(0)
    t1 = len(m) / D.SR if t1 is None else t1
    a, b = max(0, int(t0 * D.SR)), min(len(m), int(math.ceil(t1 * D.SR)))
    px = int(ax.get_window_extent().width)
    if b - a <= px * 2:
        ax.plot(np.arange(a, b) / D.SR, m[a:b], color=color, lw=pt(lw), solid_joinstyle='round')
    else:
        e = np.linspace(a, b, px + 1).astype(int)
        lo = np.minimum.reduceat(m[a:b], np.minimum(e[:-1] - a, b - a - 1))
        hi = np.maximum.reduceat(m[a:b], np.minimum(e[:-1] - a, b - a - 1))
        t = (e[:-1] + e[1:]) / 2 / D.SR
        ax.fill_between(t, lo, hi, color=color, lw=pt(1.0), edgecolor=color)
    ax.set_xlim(t0, t1)


def seconds_axis(ax, t0, t1, n=6, show=True):
    """round marks in seconds, or in thousandths for a very short stretch"""
    step = min((s for d in range(-4, 3) for s in (10.0 ** d, 2 * 10.0 ** d, 5 * 10.0 ** d) if (t1 - t0) / s <= n), default=1.0)
    at = np.arange(math.ceil(t0 / step - 1e-6), math.floor(t1 / step + 1e-6) + 1) * step
    ms = t1 - t0 < 0.15
    ax.set_xticks(at)
    last = len(at) - 1
    ax.set_xticklabels([(('%g' % round(t * (1000 if ms else 1), 6)) + ((' ms' if ms else ' s') if i == last else '')) for i, t in enumerate(at)] if show else [''] * len(at))


def hertz_axis(ax, lo=40, hi=20000, y=False, marks=(50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000)):
    from matplotlib.ticker import NullFormatter, NullLocator
    a = ax.yaxis if y else ax.xaxis
    (ax.set_yscale if y else ax.set_xscale)('log')
    a.set_minor_locator(NullLocator())
    a.set_minor_formatter(NullFormatter())
    m = [f for f in marks if lo * 0.99 <= f <= hi * 1.01]
    (ax.set_yticks if y else ax.set_xticks)(m)
    (ax.set_yticklabels if y else ax.set_xticklabels)([('%g kHz' % (f / 1000)) if f >= 1000 else '%g Hz' % f for f in m])
    (ax.set_ylim if y else ax.set_xlim)(lo, hi)


def show_spec(ax, x, t0, t1, top=None, depth=72.0, lo=40.0, hi=20000.0, q=16.0):
    """a spectrogram in an axis; returns the level of its brightest place"""
    e = ax.get_window_extent()
    db = spectrogram(x, int(e.width), int(e.height), t0, t1, lo, hi, q)
    ax.imshow(heat(shade(db, top, depth)), origin='lower', aspect='auto', extent=(t0, t1, 0, 1), interpolation='nearest', zorder=0)
    m = [f for f in (100, 1000, 10000) if lo <= f <= hi]
    ax.set_yticks([math.log(f / lo) / math.log(hi / lo) for f in m])
    ax.set_yticklabels(['%g kHz' % (f / 1000) if f >= 1000 else '%g Hz' % f for f in m])
    ax.grid(True, axis='y', color='#ffffff', alpha=0.10, lw=pt(1))
    ax.grid(False, axis='x')
    ax.set_xlim(t0, t1)
    ax.set_ylim(0, 1)
    return float(db.max())


# ---------------------------------------------------------------------------------------------------------------------
# the comparison
# ---------------------------------------------------------------------------------------------------------------------
def compare(a, b, whole=None, level=True, loop=False):
    """-> the two made comparable and every number about them"""
    a, b, done = fit(a, b, whole, level, loop)
    g = float((a * b).sum() / max((a * a).sum(), 1e-15))
    rest = float(np.sqrt(((b - g * a) ** 2).mean() / max(((g * a) ** 2).mean(), 1e-15)))
    done.update(before=numbers(a, done['whole']), after=numbers(b, done['whole']), changed=20 * math.log10(max(rest, 1e-6)))
    return a, b, done


def draw(a, b, info, path, title='', names=('before', 'after'), part='', limit=300_000):
    """the picture of a pair that compare() has made: 1600 x 1150 pixels"""
    W, L, R = 1600, 150, 58
    s = Sheet(W, 1150)
    pw = W - L - R
    n, T = a.shape[-1], a.shape[-1] / D.SR
    s.text(L, 58, title or '%s and %s' % tuple(names), 38, weight='semibold')
    s.key(L, 100, [(names[0], BEFORE), (names[1], AFTER)])
    s.text(W - R, 100, part or '%s s, %s, equally loud' % (('%.2f' if T < 10 else '%.1f') % T, 'stereo' if a.shape[0] == 2 else 'mono'), 23, DIM, ha='right')
    top = max(np.abs(a.mean(0)).max(), np.abs(b.mean(0)).max()) * 1.06
    for i, (x, c) in enumerate(((a, BEFORE), (b, AFTER))):
        ax = s.panel(L, 126 + i * 172, pw, 164)
        wave(ax, x, c, 0, T)
        ax.set_ylim(-top, top)
        ax.set_yticks([0])
        ax.set_yticklabels([''])
        seconds_axis(ax, 0, T, 8, show=i == 1)
        s.text(L - 18, 126 + i * 172 + 89, names[i] if len(names[i]) < 12 else names[i][:10] + '\u2026', 23, DIM, ha='right')      # (whole in the key above)
    # both spectra
    fa, sa = spectrum(a)
    fb, sb = spectrum(b)
    hi = max(sa.max(), sb.max())
    keep = np.maximum(sa, sb) > hi - 60
    s.text(L, 546, 'Spectrum: how much of each pitch is in it', 23, DIM)
    ax = s.panel(L, 560, pw, 232)
    for f, v, c in ((fa, sa, BEFORE), (fb, sb, AFTER)):
        ax.plot(f, v - hi, color=c, lw=pt(4), solid_joinstyle='round')
    hertz_axis(ax, 30, 20000)
    ax.set_xticklabels([''] * len(ax.get_xticks()))
    ax.set_ylim(-60, 6)
    ax.set_yticks([0, -20, -40, -60])
    ax.set_yticklabels(['0 dB', '\u221220', '\u221240', '\u221260'])
    # the difference; where there is next to nothing of either it would say nothing, so it is left out there
    d = np.where(keep, sb - sa, np.nan)
    m = np.nanmax(np.abs(np.where((fa > 30) & (fa < 20000), d, np.nan)))
    m, k = next(((r, t) for r, t in ((4.2, 3), (9.0, 6), (18.0, 12), (36.0, 24)) if m < r), (72.0, 48))
    s.text(L, 830, 'Difference: %s minus %s' % (names[1], names[0]), 23, DIM)
    ax = s.panel(L, 844, pw, 152)
    ax.axhline(0, color=DIM, lw=pt(1.5))
    ax.fill_between(fa, 0, d, color=THIRD, alpha=0.18, lw=0)
    ax.plot(fa, d, color=THIRD, lw=pt(4), solid_joinstyle='round')
    hertz_axis(ax, 30, 20000)
    ax.set_ylim(-m, m)
    ax.set_yticks([-k, 0, k])
    ax.set_yticklabels(['\u2212%g' % k, '0 dB', '+%g' % k])
    # the numbers
    A, B = info['before'], info['after']
    tiles = [('Loudness%s' % (' (average)' if info['whole'] else ' (loudest 0.4 s)'), '%.1f' % A['lufs'], '%.1f LUFS' % B['lufs']), ('True peak', '%.1f' % A['peak'], '%.1f dBTP' % B['peak']),
             ('Crest (attack above average)', '%.1f' % A['crest'], '%.1f dB' % B['crest']), ('Centre of the spectrum', '%d' % round(A['bright']), '%d Hz' % round(B['bright']))]
    w = (pw - 3 * 14) / 4
    for i, (name, u, v) in enumerate(tiles):
        x = L + i * (w + 14)
        s.box(x, 1046, w, 84, PANEL)
        s.text(x + 16, 1077, name, 21, DIM)
        s.text(x + 16, 1114, (u + '  \u2192  ' + v).replace('-', '\u2212'), 26, weight='semibold')
    return s.save(path, limit)


def write_pair(stem, a, b, names=('before', 'after')):
    """the pair as WAV files, 48 kHz and 24 bit, nothing in them but the sound"""
    import soundfile as sf
    os.makedirs(os.path.dirname(os.path.abspath(stem)), exist_ok=True)
    out = []
    for x, n in ((a, names[0]), (b, names[1])):
        p = '%s_%s.wav' % (stem, n)
        sf.write(p, x.T if x.shape[0] > 1 else x[0], D.SR, subtype='PCM_24')
        out.append(p)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('before')
    ap.add_argument('after')
    ap.add_argument('-o', '--out', metavar='PICTURE')
    ap.add_argument('--wav', metavar='STEM')
    ap.add_argument('--names', default='before,after')
    ap.add_argument('--title', default='')
    ap.add_argument('--loop', action='store_true')
    ap.add_argument('--as-is', action='store_true')
    ap.add_argument('--from', dest='start', type=float, default=0.0)
    ap.add_argument('--length', type=float)
    o = ap.parse_args()
    names = tuple(n.strip() for n in (o.names + ',').split(',')[:2])
    if not all(names):
        ap.error('--names wants two names with a comma between them')
    cut = slice(D.ns(o.start), None if o.length is None else D.ns(o.start + o.length))
    a, b = read(o.before)[:, cut], read(o.after)[:, cut]
    for x, n in ((a, o.before), (b, o.after)):
        if not x.size or np.abs(x).max() < 1e-6:
            ap.error(n + ' is silent')
    a, b, info = compare(a, b, level=not o.as_is, loop=o.loop)
    A, B = info['before'], info['after']
    print('%-26s %10s %10s %8s' % ('', names[0], names[1], 'change'))
    for k, what, form in (('lufs', 'loudness (%s)' % ('average' if info['whole'] else 'loudest 0.4 s'), '%.1f'), ('peak', 'true peak, dBTP', '%.1f'), ('crest', 'crest, dB', '%.1f'), ('bright', 'centre of the spectrum, Hz', '%.0f')):
        print('%-26s %10s %10s %8s' % (what, form % A[k], form % B[k], ('%+' + form[1:]) % (B[k] - A[k])))
    print('%.2f s; moved by %.1f ms; turned down: %s %.1f dB, %s %.1f dB; what is left when one is taken from the other: %.1f dB' % (
        A['seconds'], info['lag'] / D.SR * 1000, names[0], info['gain_before'], names[1], info['gain_after'], info['changed']))
    if o.wav:
        print('\n'.join(write_pair(o.wav, a, b, names)))
    if o.out:
        k = draw(a, b, info, o.out, o.title or os.path.basename(o.before), names)
        print('%s, %.0f kB' % (o.out, k / 1000))


if __name__ == '__main__':
    sys.stdout.reconfigure(errors='replace')          # (a pipe on Windows may not know every character)
    main()
