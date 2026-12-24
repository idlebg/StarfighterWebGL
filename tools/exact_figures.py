"""The pictures and the table of workshop/exact/README.md, all of them made from real data: the recorded runs in tests/fixtures, the game's own code (tools/exact_flights.js)
and the original's compiled code (tools/arm_referee.py).

    python tools/exact_figures.py                 # everything: workshop/exact/*.png and the table in the README
    python tools/exact_figures.py flight dice     # some of them: way flight butterfly ground dice table
    python tools/exact_figures.py --check         # does the table in the README still say what the fixtures hold? (writes nothing, needs nothing of the original's)

flight needs the original's release with its history in source/3do-star-fighter (see the README, "Run it yourself"); the others need node and matplotlib.

made with ❤ by idlebg.com
"""
import base64
import glob
import json
import os
import re
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from workshop_style import BG, DIM, GRID, PANEL, PT, RAW, RESULT, ROOT, TEXT, THIRD, save, use  # noqa: E402

OUT = os.path.join(ROOT, 'workshop', 'exact')
FIX = os.path.join(ROOT, 'tests', 'fixtures')
FLIGHT = 'ACADEMY2_TRNING:98'                                   # a free flight over islands: one start, 13 bounces, all in one picture
CHANGE = ('1024 - (this.speed >> 2)', '1025 - (this.speed >> 2)')     # sf_player.js, the turn rate: one part in a thousand more
ONE = 1 << 24                                                   # a cell of the map in the numbers of 1995
GROUPS = [('place', ['x_pos', 'y_pos', 'z_pos']), ('nose', ['x_rot', 'y_rot', 'z_rot']), ('course', ['x_dir', 'y_dir']), ('speed', ['x_vel', 'y_vel', 'z_vel', 'speed']),
          ('stick', ['x_control', 'y_control', 'z_control', 'thrust_control', 'z_roller']), ('damage', ['damage', 'damage_counter', 'shields', 'counter']), ('dice', ['s1', 's2'])]
WORDS = [w for _, g in GROUPS for w in g]


# ------------------------------------------------------------------------------------------------------------------
# one flight, three times

def game(change=None):
    """the game's own scripts fly it -> (words[frame, word], the rest of what tools/exact_flights.js says)"""
    r = subprocess.run(['node', os.path.join(ROOT, 'tools', 'exact_flights.js'), FLIGHT] + (['--change', *change] if change else []), capture_output=True, text=True, check=True)
    d = json.loads(r.stdout)
    w = np.frombuffer(base64.b64decode(d['words']), dtype='<i4').reshape(-1, len(d['names'])).astype(np.int64)
    return w[:, [d['names'].index(k) for k in WORDS]], d


def machine():
    """the original's compiled code of 1995 flies it, in the interpreter of tools/arm_referee.py -> words[frame, word]"""
    import arm_referee as R
    import flight_sim as F
    name, n = FLIGHT.split(':')
    rec = F.fly(name, int(n))
    o = R.Original(F.Flight(name), rec.perf)
    o.can_see = rec.can_see
    o.call('update_frame', 0)                                   # Star3000.c: once before the loop
    ops = {r[0]: r[1:] for r in rec.inputs}

    def row():
        return [o.field(o.player, k) for k in WORDS[:-2]] + [o.rs(o.seed), o.rs(o.seed + 4)]
    rows = [row()]
    for f in range(1, F.FRAMES + 1):
        o.frame(ops.get(f, []), False)
        rows.append(row())
    return np.array(rows, dtype=np.int64)


def way(w, at=None):
    """the path in cells, unrolled: the world repeats every 256 cells"""
    out = []
    for k in range(2):
        v = w[1:, k] / ONE
        d = np.diff(v)
        v = np.concatenate([[v[0]], v[0] + np.cumsum(d - 256 * np.round(d / 256))])
        out.append(v if at is None else v + 256 * np.round((at[k][0] - v[0]) / 256))
    return out[0], out[1], w[1:, 2] / ONE


def relief(ax, height, x0, x1, y0, y1):
    """the land under a flight, seen from above, lit from the upper left"""
    from matplotlib.colors import to_rgb
    n = 6                                                       # points a cell
    xs, ys = np.arange(x0 * n, x1 * n) / n, np.arange(y0 * n, y1 * n) / n
    h = height.astype(float)
    X, Y = np.meshgrid(xs, ys)
    i, j = np.floor(X).astype(int), np.floor(Y).astype(int)
    u, v = X - i, Y - j
    at = lambda a, b: h[b % 256, a % 256]                       # noqa: E731
    z = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    gy, gx = np.gradient(z, 1 / n)
    shade = np.clip(1 + (gx - gy) * 0.055, 0.45, 1.9)[..., None]
    sea, low, high = (np.array(to_rgb(c)) for c in ('#0b1a2d', '#24405a', '#6a8aa6'))
    t = np.clip((z - 17) / 130, 0, 1)[..., None] ** 0.8
    rgb = np.where((z < 17.01)[..., None], sea, (low * (1 - t) + high * t) * shade)
    ax.imshow(np.clip(rgb, 0, 1), extent=(x0, x1, y0, y1), origin='lower', interpolation='bilinear', zorder=0)
    ax.set(xlim=(x0, x1), ylim=(y0, y1), xticks=[], yticks=[])
    ax.grid(False)
    for s in ax.spines.values():
        s.set_visible(False)


def matrix(ax, wrong, colour):
    """every number of every frame: lit where the two flights differ"""
    from matplotlib.colors import to_rgb
    n = wrong.shape[0]
    m = np.zeros((len(WORDS), n, 3)) + np.array(to_rgb('#1a2c42'))
    m[wrong.T] = to_rgb(colour)
    ax.imshow(m, extent=(0, n / 25, len(WORDS), 0), aspect='auto', interpolation='nearest')
    ax.grid(False)
    y, ticks = 0, []
    for _, g in GROUPS:
        ticks.append(y + len(g) / 2)
        y += len(g)
        if y < len(WORDS):
            ax.axhline(y, color=BG, lw=3)
    ax.set(yticks=ticks, xlabel='seconds of flight', xlim=(0, n / 25))
    ax.set_yticklabels([g for g, _ in GROUPS])
    for s in ax.spines.values():
        s.set_visible(False)


def figure(plt, under, over, land, ground, wrong, title, names, colours, far):
    """the map at the left; at the right the height, (far) the distance between the two, and all numbers"""
    from matplotlib.lines import Line2D
    H = 10.2
    fig = plt.figure(figsize=(16, H))
    a, b = way(under), None
    b = way(over, a)
    x0, x1 = (f(f(a[0]), f(b[0])) for f in (min, max))
    y0, y1 = (f(f(a[1]), f(b[1])) for f in (min, max))
    w, h = 0.535, 0.835
    want = w * 16 / (h * H)                                     # the panel's shape: widen the shorter side of the piece of land
    x0, x1, y0, y1 = x0 - 9, x1 + 9, y0 - 9, y1 + 9
    if (x1 - x0) / (y1 - y0) < want:
        m = ((y1 - y0) * want - (x1 - x0)) / 2
        x0, x1 = x0 - m, x1 + m
    else:
        m = ((x1 - x0) / want - (y1 - y0)) / 2
        y0, y1 = y0 - m, y1 + m
    ax = fig.add_axes([0.012, 0.022, w, h])
    relief(ax, land, *(int(round(v)) for v in (x0, x1, y0, y1)))
    lw = (8, 2.6) if not far else (4.2, 3.0)
    for (px, py, _), c, k in ((a, colours[0], lw[0]), (b, colours[1], lw[1])):
        ax.plot(px, py, color=c, lw=k, alpha=1, zorder=3)
    ax.plot(a[0][0], a[1][0], 'o', ms=13, color=TEXT, mec=BG, mew=2, zorder=5)
    ax.annotate('start', (a[0][0], a[1][0]), xytext=(-6, -27), textcoords='offset points', fontsize=22 * PT, color=TEXT, ha='center', zorder=6)
    fig.text(0.012, 0.945, title[0], fontsize=35 * PT, fontweight='semibold', color=TEXT)
    fig.text(0.012, 0.895, title[1], fontsize=24 * PT, color=DIM)
    ax.legend(handles=[Line2D([], [], color=c, lw=k) for c, k in zip(colours, (8, 4))], labels=names, loc='upper right', fontsize=23 * PT, labelcolor=TEXT, handlelength=1.5, borderaxespad=0.7,
              frameon=True, facecolor=BG, edgecolor='none', framealpha=0.88, borderpad=0.7).set_zorder(9)

    t = np.arange(1, len(a[0]) + 1) / 25
    boxes = [(0.575, 0.245), (0.338, 0.148), (0.078, 0.172)] if far else [(0.505, 0.315), None, (0.078, 0.335)]
    X, W = 0.622, 0.365
    ax = fig.add_axes([X, boxes[0][0], W, boxes[0][1]], title='height over the sea, in cells')
    ax.fill_between(t, ground[1:], color='#3c5670', lw=0, zorder=1)
    ax.plot(t, a[2], color=colours[0], lw=lw[0] * 0.8 if not far else 3, zorder=3)
    ax.plot(t, b[2], color=colours[1], lw=2.2 if not far else 2.6, zorder=4)
    ax.set(xlim=(0, 80), ylim=(0, None))
    if far:
        ax = fig.add_axes([X, boxes[1][0], W, boxes[1][1]], title='how far apart, in cells')
        d = np.sqrt(sum((p - q) ** 2 for p, q in zip(a, b)))
        zero = 3e-4
        ax.semilogy(t, np.where(d == 0, zero, d), color=colours[1], lw=3)
        ax.set(xlim=(0, 80), ylim=(zero * 0.6, 400), yticks=[zero, 0.01, 1, 100])
        ax.set_yticklabels(['0', '0.01', '1', '100'])
        ax.minorticks_off()
    n = wrong[1:].sum()
    ax = fig.add_axes([X, boxes[2][0], W, boxes[2][1]], title='{:,} of {:,} numbers differ'.format(n, wrong[1:].size))
    matrix(ax, wrong[1:], colours[1])
    if not n:
        ax.text(40, len(WORDS) / 2 - 0.5, 'dark: equal', color=DIM, fontsize=21 * PT, ha='center', va='center')
    return fig


def draw_flight(plt):
    ours, d = game()
    theirs = machine()
    wrong = ours != theirs
    if d['same'] != d['frames']:
        sys.exit('our flight differs from the recording at frame %d' % d['first'])
    print('the code of 1995 and the game: %d of %d numbers differ' % (wrong[1:].sum(), wrong[1:].size))
    land = np.frombuffer(base64.b64decode(d['height']), dtype=np.uint8).reshape(256, 256)
    fig = figure(plt, theirs, ours, land, d['ground'], wrong, ('One flight, flown twice', 'the same 80 seconds of stick, thrust and fire, seen from above'),
                 ('the compiled code of 1995', 'the game in the browser'), (RAW, RESULT), False)
    save(fig, os.path.join(OUT, 'flight.png'))


def draw_butterfly(plt):
    ours, d = game()
    other, e = game(CHANGE)
    wrong = ours != other
    print('the changed copy leaves at frame %d; %d of %d numbers differ' % (e['first'], wrong[1:].sum(), wrong[1:].size))
    land = np.frombuffer(base64.b64decode(d['height']), dtype=np.uint8).reshape(256, 256)
    fig = figure(plt, ours, other, land, d['ground'], wrong, ('The same flight with one number wrong', '1025 instead of 1024 in the line that says how well the ship turns'),
                 ('the game', 'the game with 1025'), (RESULT, THIRD), True)
    save(fig, os.path.join(OUT, 'butterfly.png'))


# ------------------------------------------------------------------------------------------------------------------
# what is compared how, counted from the fixtures

def fixture(name):
    with open(os.path.join(FIX, name), encoding='utf-8') as fh:
        return json.load(fh)


def count():
    """rows of (system, reference program, compared with the game, compared with the compiled code of 1995), and the two sums"""
    names = [os.path.basename(p) for p in sorted(glob.glob(os.path.join(FIX, '*.json')))]
    of = lambda pat: [fixture(n) for n in names if re.match(pat, n)]            # noqa: E731
    rack = len(fixture('rack_fuzz.json')['fuzz'])
    digs = [d['count'] for d in of(r'(un)?dent_')]
    ruins = [s['frames'] for d in of('destr_') for s in d['scenarios'].values() if s['frames']]
    fights = [s['frames'] for d in of(r'combat_(?!units)') for s in d['scenarios'].values()]
    u = fixture('combat_units.json')
    cases = len(u['armcol']) + len(u['scan']['cases']) + len(u['target_finder']) + len(u['aim'])
    flights = [d['frames'] for d in of('flight_') for _ in d['flights']]
    fighters = [s['frames'] for d in of('fighters_') for s in d['scenarios'].values()]
    d2 = [b['frames'] for b in fixture('battle_D2.json')['battles']]
    d1 = [f['frames'] for f in fixture('space_D1.json')['flights'].values()]
    missions = [f['frames'] for d in of(r'space_(?!D1)') for f in d['flights'].values()]
    n_missions = len(of(r'space_(?!D1)'))
    d1_code = d2                                                # tools/arm_referee.py flies D/1 with the three starts of D/2, all of the same length
    f = '{:,}'.format
    runs = lambda l, what: '%d %s, %s frames' % (len(l), what, f(sum(l)))          # noqa: E731
    inside = 'inside the runs below'
    rows = [
        ('Crystals: 21 recipes, the rack', 'rack_sim', '%s rows of crystals' % f(rack), 'in part, inside the runs below'),
        ('Digging, slopes that slide', 'dent_sim', '%s shots into %d maps' % (f(sum(digs)), len(set(d['map'] for d in of('(un)?dent_')))), inside),
        ('Buildings: damage, chains, debris', 'destr_sim', runs(ruins, 'scenes'), inside),
        ('Weapons, ground guns, prizes, lives', 'combat_sim', runs(fights, 'scenes') + '; %d single cases' % cases, inside),
        ("The player's flight", 'flight_sim', runs(flights, 'flights'), runs(flights, 'flights')),
        ('Fighters, wingmen, cruisers, satellites, tanks', 'fighter_sim', runs(fighters, 'scenes'), runs(fighters, 'scenes')),
        ('The battle on the title screen (D/2)', 'fighter_sim', runs(d2, 'battles'), runs(d2, 'battles')),
        ('The battle in space (D/1)', 'space_sim', runs(d1, 'battles'), runs(d1_code, 'battles')),
        ('%d missions, with everything in them' % n_missions, 'space_sim', runs(missions, 'flights'), runs(missions, 'flights')),
    ]
    game_frames = sum(ruins) + sum(fights) + sum(flights) + sum(fighters) + sum(d2) + sum(d1) + sum(missions)
    code_runs = len(flights) + len(fighters) + len(d2) + len(d1_code) + len(missions)
    code_frames = sum(flights) + sum(fighters) + sum(d2) + sum(d1_code) + sum(missions)
    return rows, {'game': game_frames, 'runs': code_runs, 'code': code_frames, 'digs': sum(digs), 'rack': rack}


def table():
    rows, s = count()
    out = ['| What | Reference | Our game against it | The compiled code of 1995 against it |', '|---|---|---|---|']
    out += ['| %s | [`%s.py`](../../tools/%s.py) | %s | %s |' % (a, b, b, c, d) for a, b, c, d in rows]
    out.append('| **Together** | | **%s frames**, besides the shots and the crystals | **%d runs, %s frames** |' % ('{:,}'.format(s['game']), s['runs'], '{:,}'.format(s['code'])))
    return '\n'.join(out)


README = os.path.join(OUT, 'README.md')
MADE = re.compile(r'(<!-- made: exact-table -->\n)(.*?)(<!-- /made -->)', re.S)


def write_table(_=None):
    if not os.path.exists(README):
        print(table())
        return
    with open(README, encoding='utf-8') as fh:
        t = fh.read()
    n = MADE.sub(lambda m: m.group(1) + table() + '\n' + m.group(3), t)
    with open(README, 'w', encoding='utf-8', newline='') as fh:
        fh.write(n)
    print('the table in workshop/exact/README.md: ' + ('written' if n != t else 'as it was'))


# ------------------------------------------------------------------------------------------------------------------
# the drawings

def draw_way(plt):
    """how a rule gets from 1995 into the game, and who checks whom"""
    from matplotlib.patches import Circle, FancyArrowPatch, FancyBboxPatch
    _, s = count()
    lines = sum(sum(1 for _ in open(p, encoding='utf-8')) for p in glob.glob(os.path.join(ROOT, 'tools', '*_sim.py')))
    fig = plt.figure(figsize=(16, 7.6))
    ax = fig.add_axes([0, 0, 1, 1], xlim=(0, 1600), ylim=(760, 0))
    ax.axis('off')

    def box(x, y, w, h, colour, head, *rest):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0,rounding_size=10', fc=PANEL, ec=GRID, lw=1.5))
        ax.add_patch(FancyBboxPatch((x, y), 7, h, boxstyle='round,pad=0,rounding_size=3', fc=colour, ec='none'))
        ax.text(x + 28, y + 40, head, fontsize=27 * PT, fontweight='semibold', color=TEXT, va='center')
        for i, t in enumerate(rest):
            ax.text(x + 28, y + 82 + 34 * i, t, fontsize=22 * PT, color=DIM, va='center')

    def arrow(a, b, text=None, at=None):
        ax.add_patch(FancyArrowPatch(a, b, arrowstyle='-|>,head_width=7,head_length=12', color=DIM, lw=2.5, shrinkA=0, shrinkB=0))
        if text:
            ax.text(*at, text, fontsize=21 * PT, color=DIM, ha='center', va='center')

    def equal(x, y):
        ax.add_patch(Circle((x, y), 33, fc=RESULT, ec=BG, lw=4, zorder=4))
        for d in (-8, 8):
            ax.plot([x - 14, x + 14], [y + d, y + d], color=BG, lw=5.5, zorder=5, solid_capstyle='butt')
    for x, t in ((30, '1995'), (560, 'rebuilt, in Python'), (1130, 'kept, and compared')):
        ax.text(x, 42, t, fontsize=24 * PT, color=DIM, va='center')
    box(30, 80, 380, 200, RAW, 'The source code', 'C and ARM assembly', 'released in 2024', 'source/final_code')
    box(30, 480, 380, 200, RAW, 'The compiled code', 'object files that came with it,', 'and its missions, maps', 'and tables')
    box(560, 80, 400, 200, THIRD, 'Seven reference programs', 'tools/*_sim.py', '{:,} lines, written from'.format(lines), 'the source alone')
    box(560, 480, 400, 200, THIRD, 'A small ARM computer', 'tools/arm_referee.py', 'runs the code of 1995', 'without a console')
    box(1130, 80, 440, 200, THIRD, 'Recorded runs', 'tests/fixtures', 'what was pressed, and what', 'every frame came to')
    box(1130, 480, 440, 200, RESULT, 'Starfighter WebGL', 'demo/js', 'gets the same keys and has to', 'come to the same numbers')
    arrow((410, 180), (556, 180), 'read', (483, 158))
    arrow((410, 580), (556, 580), 'run', (483, 558))
    arrow((960, 180), (1126, 180), 'write', (1043, 158))
    for x, n in ((760, ('{:,} frames'.format(s['code']), '%d runs' % s['runs'])), (1350, ('{:,} frames'.format(s['game']), '{:,} shots'.format(s['digs'])))):
        ax.plot([x, x], [280, 480], color=RESULT, lw=3)
        equal(x, 380)
        ax.text(x + 50, 362, n[0], fontsize=23 * PT, color=TEXT, va='center')
        ax.text(x + 50, 396, n[1], fontsize=23 * PT, color=DIM, va='center')
    save(fig, os.path.join(OUT, 'way.png'), 128)


def draw_ground(plt):
    """a trench: the land one sees, the land the rules of 1995 feel"""
    r = subprocess.run(['node', os.path.join(ROOT, 'tools', 'exact_flights.js'), '--trench', 'EARTH1_E_11E_11', '30'], capture_output=True, text=True, check=True)
    d = json.loads(r.stdout)
    k, seen, felt = (np.array(d[n]) for n in ('k', 'seen', 'felt'))
    off = np.abs(seen - felt)
    print('trench: %d shots, %.0f %% of it off by more than a quarter of a cell, at most %.2f; untouched land %.2f %%' % (d['shots'], 100 * (off > 0.25).mean(), off.max(), 100 * d['wild']))
    fig = plt.figure(figsize=(16, 6.2))
    fig.text(0.012, 0.905, 'Along the bottom of a trench, dug at a slant', fontsize=35 * PT, fontweight='semibold')
    ax = fig.add_axes([0.05, 0.135, 0.938, 0.69])
    ax.fill_between(k - k[0], seen, color='#4a6883', lw=0)
    ax.plot(k - k[0], felt, color=RESULT, lw=4)
    ax.set(xlim=(0, k[-1] - k[0]), ylim=(0, 2.15), yticks=[0, 1, 2], xlabel='cells along the middle of the trench', ylabel='cells high')
    ax.annotate('the land one sees', (k[seen.argmax()] - k[0], 1.62), xytext=(-150, 6), textcoords='offset points', fontsize=24 * PT, color=TEXT, ha='right', va='center',
                arrowprops={'arrowstyle': '-', 'color': DIM, 'lw': 1.5, 'shrinkB': 0})
    i = int(felt.argmax())
    ax.annotate('the land the rules of 1995 feel', (k[i] - k[0], felt[i]), xytext=(20, 118), textcoords='offset points', fontsize=24 * PT, color=TEXT, ha='left', va='center',
                arrowprops={'arrowstyle': '-', 'color': DIM, 'lw': 1.5, 'shrinkB': 2})
    save(fig, os.path.join(OUT, 'ground.png'), 128)


def draw_dice(plt):
    """what a parachute brings: arm_randomvalue(17) over every pattern of its sixteen bits"""
    def value(bits, n):                                         # SF_ARMUtils.s arm_randomvalue
        v = 0
        for b in range(15, -1, -1):
            if bits >> b & 1:
                v += 1 << b
                if v > n:
                    v -= 1 << b
        return v
    awards = [a[1] for a in fixture('rack_fuzz.json')['awards'][:18]]
    n = np.bincount([value(b, 17) for b in range(1 << 16)], minlength=18) / (1 << 16)
    print('parachute:', {a: '1 in %g' % (1 / v) for a, v in zip(awards, n)})
    say = {'fast crystals x20': 'twenty crystals', 'MEGASHIP (40 x 32 frames)': 'the MEGASHIP', 'fast crystals x10': 'ten crystals', 'laser +1 (max 7)': 'laser +1'}
    awards = [re.sub(r'^wingpod', 'wing pod', say.get(a, a)) for a in awards]
    fig = plt.figure(figsize=(16, 4.3))
    ax = fig.add_axes([0.012, 0.0, 0.976, 1.0], xlim=(0, 1), ylim=(430, 0))
    ax.axis('off')
    ax.text(0, 46, 'What is in a supply parachute', fontsize=35 * PT, fontweight='semibold', va='center')
    x, gap = 0, 0.0016
    for t, v in zip(awards, n):
        big = v > 0.1
        ax.barh(240, v - gap, left=x + gap / 2, height=235, color=RESULT if big else '#5d7690')
        ax.text(x + v / 2, 240 if not big else 222, t, rotation=0 if big else 90, ha='center', va='center', fontsize=(28 if big else 22) * PT, fontweight='semibold' if big else 'normal', color=BG if big else TEXT)
        if big:
            ax.text(x + v / 2, 262, '1 in 4', ha='center', va='center', fontsize=26 * PT, color=BG)
        x += v
    ax.text(0.25, 392, 'sixteen prizes, 1 in 32 each', fontsize=24 * PT, color=DIM, ha='center', va='center')
    ax.text(0.75, 392, 'two prizes, 1 in 4 each', fontsize=24 * PT, color=DIM, ha='center', va='center')
    save(fig, os.path.join(OUT, 'dice.png'), 128)


DRAW = {'way': draw_way, 'flight': draw_flight, 'butterfly': draw_butterfly, 'ground': draw_ground, 'dice': draw_dice, 'table': write_table}


def main(argv):
    if '--check' in argv:
        with open(README, encoding='utf-8') as fh:
            m = MADE.search(fh.read())
        good = bool(m) and m.group(2) == table() + '\n'
        print('the table in workshop/exact/README.md ' + ('is right' if good else 'is not what the fixtures hold: python tools/exact_figures.py table'))
        return 0 if good else 1
    plt = use() if set(argv or DRAW) != {'table'} else None
    for k in argv or list(DRAW):
        DRAW[k](plt)
    return 0


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    sys.exit(main(sys.argv[1:]))
