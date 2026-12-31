"""The two drawings of workshop/picture/README.md: the steps of one picture in their order, and what LOW, HIGH and ULTRA cost.

    python tools/picture_figures.py                 both, into workshop/picture/
    python tools/picture_figures.py order cost     one of them;  --to DIR  somewhere else
    python tools/picture_figures.py --check         do the numbers in the drawing of the steps still stand in the code?

The steps are those of drawFrame() in demo/js/sf_gfx.js and render() in demo/js/sf_post.js. The costs were measured with tools/frame_times.js on 2026-12-31, for
version 1.0.0-rc.2: a GeForce GTX 1070, and an Intel UHD 770 with the page four times slower (--old); Chrome, each page alone on the card, warmed up, the middle of
five rounds. BEFORE is version 1.0.0-rc.1 on the same chip. Measure again on another computer and put your numbers here.

made with ❤ by idlebg.com
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from workshop_style import BG, DIM, GRID, PANEL, PT, RAW, RESULT, ROOT, TEXT, THIRD, save, use  # noqa: E402

LOW, HIGH, ULTRA = RAW, THIRD, RESULT           # the same three colours as in all drawings here; every bar says its name too

# ---- the steps: name, what it does, and what each quality does there ('' = not at all)
STEPS = [
    ('Only when something has changed', None),
    ('The land', 'shore line, shade of the hills, open sky for every place', 'and all its colours', 'and the relief', 'and the relief'),
    ('The far sky', 'one long picture, and one that surfaces mirror', 'if the light changes', 'a strip every 3rd time', 'a strip every 3rd time'),
    ('In every picture', None),
    ('Shadows', 'the things as the sun sees them', '1 map', '2 maps', '3 maps'),
    ('Mirror', 'the world upside down, for the water', '', 'half size, every 2nd', 'full size, every one'),
    ('The scene', 'land, sea, plants, buildings, ships, all light on them', '1 sample a pixel', '4 samples', '4 samples'),
    ('Clouds', 'looked through in steps, in a small picture', '2/5 size, to 72 steps', '1/2 size, to 96 steps', '2/3 size, to 220 steps'),
    ('Corners and haze', 'less sky light in corners, beams of sun in the air', '', '16 steps', '64 steps'),
    ('The pictures before', 'laid over this one; light and mirrors for the next', '', '', '16 places in a pixel'),
    ('Fire, smoke, lasers', 'soft where they touch something', '42 % of the smoke', 'all', '135 %'),
    ('Bent air, motion', 'heat and blast waves; what moves fast is blurred', '', '8 looks', '14 looks'),
    ('Glow', 'the brightest parts, blurred in six sizes', 'five, from a quarter', 'yes', 'yes'),
    ('Tones', 'how bright the eye finds it, then the tone curve', 'and smooth edges', 'and sharper', 'sharper, a little grain'),
    ('Display', 'lines of light over the finished picture', 'yes', 'yes', 'yes'),
]
# what must stand in the code for the numbers above: file, pattern
FACTS = [
    ('sf_gfx.js', r"low: \{ id: 'low', dpr: 1, msaa: 0, shadow: \[0, 2048\], reflect: 0, ao: 0, haze: 0"), ('sf_gfx.js', r"high: \{ id: 'high', dpr: 2, msaa: 4, shadow: \[2048, 4096\], reflect: 0\.5, ao: 1, haze: 16"),
    ('sf_gfx.js', r"ultra: \{ id: 'ultra', dpr: 2, msaa: 4, shadow: \[4096, 4096, 4096\], reflect: 1, ao: 2, haze: 64"), ('sf_gfx.js', r'blur: 8, '), ('sf_gfx.js', r'blur: 14, '), ('sf_gfx.js', r'light: 2, air: 2, ground: 2, water: 2, fire: 2, models: 2, taa: 1'),
    ('sf_air.js', r'steps: 72, .*scale: 2\.5,'), ('sf_air.js', r'steps: 96, .*scale: 2,'), ('sf_air.js', r'steps: 220, .*scale: 1\.5,'), ('sf_taa.js', r'i <= 16; i\+\+\) JIT\.push'), ('sf_blasts.js', r'\[0\.42, 1, 1\.35\]\[this\.fire\]'),
    ('sf_post.js', r'LEVELS = 6\b'), ('sf_gfx.js', r'gfx\.quality\.light !== 1 \|\| gfx\.jump \|\| !R\.old \|\| R\.skim \|\| \(gfx\.turn & 1\)'), ('sf_post.js', r'Q\.taa \? 0\.85 : Q\.detail \? 0\.35 \+'), ('sf_post.js', r'i < LEVELS - 1; i\+\+, a = Math\.max\(2, a >> 1\)'), ('sf_post.js', r'this\.pass\(r, this\.mLean, null\)'), ('sf_lowland.js', r'FINE = \[2048, 4096\], PIECE = 512'),
]


def order(to):
    plt = use()
    from matplotlib.patches import Circle, FancyBboxPatch
    W, ROW, HEAD, TOP = 1600, 74, 56, 74
    H = TOP + sum(HEAD if s[1] is None else ROW for s in STEPS) + 18
    fig = plt.figure(figsize=(W / 100, H / 100))
    ax = fig.add_axes((0, 0, 1, 1))
    ax.set(xlim=(0, W), ylim=(H, 0))
    ax.axis('off')
    col = [872, 1116, 1360]
    cw = 226
    for x, name, c in zip(col, ('LOW', 'HIGH', 'ULTRA'), (LOW, HIGH, ULTRA)):
        ax.text(x + 16, 40, name, color=c, fontsize=27 * PT, fontweight='bold', va='center')
        ax.add_patch(FancyBboxPatch((x, TOP - 8), cw, 0.1, boxstyle='square,pad=0', fc=c, ec=c, lw=2))
    y, n, spine = TOP, 0, []
    for s in STEPS:
        if s[1] is None:
            ax.text(92, y + HEAD / 2 + 3, s[0], color=DIM, fontsize=22 * PT, va='center')
            y += HEAD
            continue
        n += 1
        mid = y + ROW / 2
        ax.add_patch(FancyBboxPatch((92, y + 4), W - 92 - 14, ROW - 8, boxstyle='round,pad=0,rounding_size=8', fc=PANEL, ec='none', zorder=1))
        spine.append(mid)
        ax.add_patch(Circle((48, mid), 22, fc=BG, ec=TEXT, lw=1.8, zorder=4))
        ax.text(48, mid + 1, str(n), color=TEXT, fontsize=21 * PT, ha='center', va='center', zorder=5)
        ax.text(112, mid - 13, s[0], color=TEXT, fontsize=25 * PT, fontweight='bold', va='center')
        ax.text(112, mid + 17, s[1], color=DIM, fontsize=20.5 * PT, va='center')
        for x, v, c in zip(col, s[2:], (LOW, HIGH, ULTRA)):
            if v:
                ax.add_patch(FancyBboxPatch((x, y + 13), 5, ROW - 26, boxstyle='square,pad=0', fc=c, ec='none', zorder=2))
            ax.text(x + 16, mid, v or '\u2013', color=TEXT if v else DIM, fontsize=20 * PT, va='center')
        y += ROW
    for a, b in zip(spine, spine[1:]):
        ax.annotate('', xy=(48, b - 23), xytext=(48, a + 23), arrowprops=dict(arrowstyle='-|>', color=GRID if b - a > ROW + 1 else DIM, lw=1.6, shrinkA=0, shrinkB=0, mutation_scale=13), zorder=3)
    save(fig, os.path.join(to, 'order.png'), 64)
    plt.close(fig)


# milliseconds for one picture, on average. A GeForce GTX 1070, 1920 x 1080: LOW, HIGH, ULTRA
PLACES = [
    ('The academy, from behind', 3.5, 6.7, 85), ('The biggest battle', 3.4, 6.4, 66), ('Mission T/3, cockpit', 4.0, 7.4, 107), ('Low over the islands', 3.0, 6.3, 85), ('Eight fighters close up', 3.2, 7.1, 89)]
# the graphics chip of an office computer (Intel UHD 770), the page four times slower, 1920 x 1080: LOW in the version before, LOW now, HIGH now
OLD = [('The academy, from behind', 44.1, 19.1, 45.5), ('The biggest battle', 40.1, 20.5, 46.4), ('Mission T/3, cockpit', 43.8, 25.7, 56.4), ('Low over the islands', 40.0, 19.6, 44.6)]


def bars(ax, rows, most, kinds, step):
    """kinds: for each number of a row its colour and whether the bar is only an outline (the version before)"""
    import matplotlib.patches as mp
    h, gap = 0.235, 0.025
    for i, (name, *v) in enumerate(rows):
        for k, (x, (c, hollow)) in enumerate(zip(v, kinds)):
            y = i + (k - 1) * (h + gap)
            ax.add_patch(mp.Rectangle((0, y - h / 2), x, h, fc=PANEL if hollow else c, ec=c, lw=1.6 if hollow else 0, zorder=3))
            ax.text(x + most * 0.010, y + 0.012, ('%.1f' if x < 60 else '%.0f') % x, color=TEXT, fontsize=18 * PT, va='center', zorder=5, bbox=dict(boxstyle='square,pad=0.08', fc=PANEL, ec='none'))
    ax.set(xlim=(0, most), ylim=(len(rows) - 0.45, -0.62), yticks=range(len(rows)), xticks=range(0, int(most) + 1, step))
    ax.set_yticklabels([r[0] for r in rows], color=TEXT, fontsize=21 * PT)
    ax.grid(axis='y', visible=False)
    ax.spines['left'].set_visible(False)
    ax.spines['bottom'].set_visible(False)
    for ms, t, side in ((16.67, '60 a second ', 'right'), (33.33, ' 30 a second', 'left')):      # (the two lines stand close on a long axis: one word to the left, one to the right)
        ax.axvline(ms, color=TEXT, lw=1.3, ls=(0, (4, 4)), zorder=2, alpha=0.75)
        ax.text(ms, -0.66, t, color=DIM, fontsize=17.5 * PT, ha=side, va='bottom')


def cost(to):
    plt = use()
    import matplotlib.patches as mp
    fig = plt.figure(figsize=(16, 9.2))
    a = fig.add_axes((0.170, 0.095, 0.330, 0.720))
    b = fig.add_axes((0.660, 0.095, 0.325, 0.720))
    bars(a, PLACES, 122, ((LOW, False), (HIGH, False), (ULTRA, False)), 20)
    bars(b, OLD, 66, ((LOW, True), (LOW, False), (HIGH, False)), 10)
    fig.text(0.017, 0.944, 'Milliseconds for one picture, 1920 \u00d7 1080', color=TEXT, fontsize=27 * PT, fontweight='bold', va='center')
    fig.text(0.170, 0.872, 'a GeForce GTX 1070', color=DIM, fontsize=21 * PT, va='center')
    fig.text(0.660, 0.872, 'the chip of an office computer, slowed down', color=DIM, fontsize=21 * PT, va='center')
    for x, name, c, hollow in ((0.530, 'LOW in rc.1', LOW, True), (0.660, 'LOW', LOW, False), (0.745, 'HIGH', HIGH, False), (0.840, 'ULTRA', ULTRA, False)):
        fig.patches.append(mp.Rectangle((x, 0.934), 0.0125, 0.0215, transform=fig.transFigure, fc=BG if hollow else c, ec=c, lw=1.6 if hollow else 0))
        fig.text(x + 0.0175, 0.944, name, color=TEXT, fontsize=22 * PT, va='center')
    fig.text(0.017, 0.022, 'Chrome, 2026-12-31. The chip is an Intel UHD 770 with the page four times slower. The RTX 4090 of the first version was not measured again.', color=DIM, fontsize=19 * PT, va='center')
    save(fig, os.path.join(to, 'cost.png'), 64)
    plt.close(fig)


def check():
    bad = [(f, p) for f, p in FACTS if not re.search(p, open(os.path.join(ROOT, 'demo/js', f), encoding='utf8').read())]
    for f, p in bad:
        print('not in demo/js/%s any more: %s' % (f, p))
    print('the drawing of the steps %s' % ('is old: look at STEPS in tools/picture_figures.py' if bad else 'fits the code'))
    return 1 if bad else 0


def main():
    a = sys.argv[1:]
    if '--check' in a:
        return check()
    to = os.path.join(ROOT, 'workshop/picture')
    if '--to' in a:
        i = a.index('--to')
        to = a[i + 1]
        del a[i:i + 2]
    for n in a or ['order', 'cost']:
        {'order': order, 'cost': cost}[n](to)
    return 0


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    sys.exit(main())
