"""make_sound_pages.py - writes workshop/sounds/: a page for every group of sounds, the tables in the other pages, the data of the listening page, and every picture.

    python tools/make_sound_pages.py            # draw what is missing or out of date, then write the pages
    python tools/make_sound_pages.py --check    # are the pages what the catalogue and the recipes say? Draws and writes nothing (part of the tests)
    python tools/make_sound_pages.py --draw all # draw again: spectrograms wall reading story mixer remaster pairs listen (one or more of these words, or ids of sounds)

Where it comes from: docs/audio/SOUND_CATALOG.json (what tools/make_sounds.py measured), tools/sound_recipes.py (what each sound is and which lines make it),
tools/sound_pn.py (the settings of the remaster). Text between `<!-- made: NAME -->` and `<!-- /made -->` is written here, never by hand; the pages of the groups
and before-after.md are written here as a whole. workshop/sounds/made.json holds what a picture was drawn from, and the numbers that stand beside the pictures.

After a change to a sound: `python tools/make_sounds.py --only ID`, then this. The spectrograms are drawn from the WAV masters (docs/audio/masters, masters_pn); where
those are not there, from the copies the game plays. The pictures of the remaster and the pairs need the WAV files of both kinds: they lie on the release page. The
picture of the mixer and the one of the listening page need node and Chrome: it is the game's own mixer that is drawn.

The pages alone need numpy, scipy and soundfile, the pictures matplotlib and Pillow too.

made with ❤ by idlebg.com
"""
import argparse
import ast
import base64
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor

for _v in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ.setdefault(_v, '1')                                   # the work is shared by processes, each with one thread
import numpy as np  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sound_dsp as D  # noqa: E402
import sound_recipes as R  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = os.path.join(ROOT, 'workshop', 'sounds')
AUDIO = os.path.join(ROOT, 'docs', 'audio')
MADE = os.path.join(HOME, 'made.json')
REPO = 'https://github.com/idlebg/StarfighterWebGL'
LISTEN = 'https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html'

# ---------------------------------------------------------------------------------------------------------------------
# the groups: file, title, which sounds, what to say about them. The ZIP files and the listening page use the same
# ---------------------------------------------------------------------------------------------------------------------
GROUPS = [
    ('weapons', 'Weapons', r'wpn\.|rail\.|rack\.', 'lasers, the beam, missile, bomb, mine, ECM, wing pods, the pylons',
     'What the ship itself fires, drops and switches. These sounds play in the middle and at full level, because they come from one\'s own ship; only the wing pods have a place of their own. The laser has three sizes, and '
     'the game raises the pitch by a semitone for each level of the laser.'),
    ('enemies', 'Enemies', r'enm\.|tank\.', 'guns, missiles, enemy fighters, a tank, shots that pass close by',
     'What is fired at the player, and the enemy fighters. All of them are in mono, because the game puts each one at its place in the world: near or far, left, right or behind.'),
    ('impacts', 'Hits and explosions', r'imp\.|dmg\.|exp\.|deb\.|fire\.|cloak\.', 'shots that land, explosions from small to huge, debris, fire',
     'What a shot does where it lands, and what falls down afterwards. An explosion is built from five parts: a crack, a deep thump, a body of noise that gets darker, a rumble, and falling pieces.'),
    ('ship', 'The ship', r'eng\.|ship\.|gear\.|dock\.|mega\.', 'engine, wind, landing legs, docking, launch, the megaship',
     'The engine is not one sound but several loops at once: turbine, exhaust, burner, wind. The game changes their level and their speed all the time with the thrust and the speed of the ship. Beside them: the legs, docking, '
     'the launch and the megaship.'),
    ('big-ships', 'Big ships and stations', r'big\.|net\.', 'motherships, breaking hulls, the end of a station, the net of beams',
     'Everything that is much larger than the player: the engines of a mothership, a hull that breaks, the end of a station, the net of beams in space.'),
    ('signals', 'Warnings, pickups, radio', r'warn\.|cue\.|pick\.|radio\.', 'alarms, hit and kill marks, crystals and awards, the wingmen',
     'What the ship tells its pilot. Each of these has to be told from the others at once, also in the middle of a fight. The radio of the wingmen has no voices: a few tones through a narrow band, opened and closed by a hiss.'),
    ('interface', 'Menus and cockpit', r'ui\.|glass\.|photo\.|kill\.', 'menus, messages, mission results, the cockpit glass, slow motion',
     'Menus, messages, the end of a mission, the glass of the cockpit, the camera and slow motion. Most of them are soft, because one hears them very often.'),
    ('ambience', 'Ambience and weather', r'amb\.|wx\.|bay\.', 'a bed for every kind of world, the menu, the hangar, rain, thunder',
     'What is there all the time: a bed of twelve seconds for every kind of world, one for the menu, one for the hangar, rain and thunder. A bed runs in a circle without a seam and stays far under the action.'),
]
# when it plays, where the line of the recipe is short for a programmer or a little behind the game: the page says it for a reader, with the names of the game
EVENT = {
    'wpn.missile': 'one of the ship\'s missiles is launched', 'exp.s': 'a small explosion: a missile, a bomb or a small thing on the ground', 'exp.m': 'a medium explosion: a building, a missile that hits', 'exp.l': 'a large explosion: a big building, a mine',
    'exp.xl': 'a huge explosion: a big ship, a mega bomb', 'eng.burner': 'full thrust: the burner', 'eng.whine': 'the engine turbine, with thrust', 'eng.roar': 'the engine exhaust, with thrust', 'eng.air': 'air over the hull, always; the only engine sound without thrust',
    'amb.earth': 'the Earth: wind over land, birds far off, sea on the coast', 'amb.sea': 'the Earth, maps of the sea: open ocean, surf', 'amb.ice': 'the Ice Planet: high cold wind, ice creaks', 'amb.chem': 'the Chemical Planet: bubbling pools, gas vents',
    'amb.warrior': 'the Warrior Planet: heavy air, distant thunder', 'amb.death': 'Darkworld: machinery, deck hum, vents', 'amb.plastic': 'the training field: a synthetic hum, goo', 'amb.space': 'space: near silence, a low drone',
}
PLACE = {'out_s': 'a small outdoor echo', 'out_m': 'an outdoor echo', 'out_l': 'a long outdoor echo'}
# from how far away the game still plays a sound at its full level, in cells (`near` in the calls of demo/js, times 3 cells)
NEAR = {'enm.gun': 1.5, 'enm.big': 3, 'enm.sam': 2, 'enm.fly': 1.5, 'enm.fighter.laser': 1.5, 'enm.fighter.engine': 1.8, 'enm.fighter.flyby': 3, 'enm.fighter.launch': 3, 'enm.fighter.wreck': 2, 'tank.gun': 2,
        'exp.s': 1.5, 'exp.m': 1.5, 'exp.l': 1.5, 'exp.xl': 4, 'exp.far': 6, 'exp.rock': 12, 'deb.collapse': 2, 'fire.loop': 1.5, 'cloak.hit': 2, 'big.engine': 5, 'big.groan': 5, 'big.inner': 3, 'big.heart': 11,
        'big.nova': 18, 'big.tear': 7, 'pick.chute': 3}
# before and after: sound, variant, from which second how long (loops and beds are cut), a headline, what changed
PAIRS = [
    ('wpn.laser.1', 1, None, 'The small laser', 'More body, less edge: two to three decibels more below 1 kHz, about one less above 5 kHz. The attack stands a decibel higher above the average.'),
    ('enm.gun', 1, None, 'A gun on the ground', 'One to three decibels more between 50 and 300 Hz, one to two less above 5 kHz. The shape of the shot is the same.'),
    ('imp.water', 3, None, 'A laser hits the sea', 'The splash gained one to two decibels up to 2 kHz, the hiss above 5 kHz lost one. The centre of the spectrum sank by a fifth.'),
    ('exp.s', 3, None, 'A small explosion', 'The spectrum is nearly the same, the shape is not: the wide, slow swings in the first 0.15 seconds are smaller, and the peaks stand a decibel higher above the average.'),
    ('exp.m', 4, None, 'A building explodes', 'Look at the first 0.3 seconds: the wide, flat waves have broken up into finer ones. The rumble under 40 Hz lost up to a decibel, the middle gained half a one.'),
    ('deb.collapse', 1, None, 'A tower comes down', 'The strongest change of the ten. A decibel less at the very bottom, one more everywhere above 200 Hz, and the single blows stand 1.6 dB higher above the average.'),
    ('eng.burner', 1, None, 'The burner of the engine', 'A loop is meant to stay as it is, and it nearly does. Only the crackle above 5 kHz got a decibel brighter.'),
    ('amb.chem', 1, (2.8, 4.0), 'The chemical planet', 'Four seconds of a bed that lasts twelve. Wind and small bubbles are the same, but the one big bubble does not stick out as far any more: its peak is two decibels lower.'),
    ('pick.fountain', 1, None, 'A crystal fountain', 'The highest peaks of the glass notes were held down by a good decibel, and the shimmer above 10 kHz is a little softer.'),
    ('ui.complete', 1, None, 'Mission completed', 'One to one and a half decibels more between 80 and 250 Hz, under the chord. Everything else is within half a decibel of what it was.'),
]
PAIR_NAMES = ('generated', 'remastered')
# the shape of a strip in spectrograms/, in pixels: the listening page draws its moving line with it
STRIP = {'w': 960, 'h': 236, 'x': 66, 'pw': 882, 'wy': 6, 'wh': 50, 'sy': 62, 'sh': 144}
LOW, HIGH = 40.0, 20000.0


def catalogue():
    with open(os.path.join(AUDIO, 'SOUND_CATALOG.json'), encoding='utf-8') as f:
        return json.load(f)


def group_of(sid):
    return next(i for i, g in enumerate(GROUPS) if re.match(g[2], sid))


def grouped(cat):
    """[(file, title, text, [ids])]; every sound stands in exactly one group"""
    out = [(g[0], g[1], g[4], []) for g in GROUPS]
    for sid in cat['sounds']:
        hit = [i for i, g in enumerate(GROUPS) if re.match(g[2], sid)]
        if len(hit) != 1:
            raise SystemExit('%s belongs to %d groups of tools/make_sound_pages.py: give it a place in GROUPS' % (sid, len(hit)))
        out[hit[0]][3].append(sid)
    return out


def load_made():
    if os.path.exists(MADE):
        with open(MADE, encoding='utf-8') as f:
            return json.load(f)
    return {}


def save_made(made):
    os.makedirs(HOME, exist_ok=True)
    with open(MADE, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(made, f, indent=1, sort_keys=True, ensure_ascii=False)
        f.write('\n')


# ---------------------------------------------------------------------------------------------------------------------
# which lines of tools/sound_recipes.py make a sound
# ---------------------------------------------------------------------------------------------------------------------
_LINES = {}


def source():
    if not _LINES:
        p = os.path.join(ROOT, 'tools', 'sound_recipes.py')
        with open(p, encoding='utf-8') as f:
            txt = f.read()
        _LINES['text'] = txt.split('\n')
        _LINES['defs'] = {}
        for n in ast.parse(txt).body:
            if isinstance(n, ast.FunctionDef):
                first = min([d.lineno for d in n.decorator_list] + [n.lineno])
                _LINES['defs'][first] = (n.name, first, n.end_lineno)
            elif isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name):
                _LINES.setdefault('names', {})[n.targets[0].id] = n.lineno
    return _LINES


def recipe(sid):
    """(name, first line, last line) of the function that makes it"""
    s = source()
    at = R.REG[sid]['fn'].__code__.co_firstlineno
    if at in s['defs'] and s['defs'][at][0] != '<lambda>':
        return s['defs'][at]
    name = R.REG[sid]['generator']                                   # the lasers and the explosions share one function for several sizes
    fn = name.split('(')[0]
    d = next(v for v in s['defs'].values() if v[0] == fn)
    return (name.replace("'", ''), s['names']['EXP'] if fn == 'explosion' else d[1], d[2])


def played_by(sid):
    """the scripts of the game that play it"""
    if 'js' not in _LINES:
        d = os.path.join(ROOT, 'demo', 'js')
        _LINES['js'] = {f: open(os.path.join(d, f), encoding='utf-8').read() for f in sorted(os.listdir(d)) if f.endswith('.js')}
    hits = [f for f, t in _LINES['js'].items() if "'%s'" % sid in t]
    return [f for f in hits if f != 'sf_audio.js'] or hits


# ---------------------------------------------------------------------------------------------------------------------
# the sounds themselves
# ---------------------------------------------------------------------------------------------------------------------
def master(cat, sid, k=1, kind='used'):
    """(channels, samples) of a variant: the master the game uses, 'generated' or 'remastered'; the copy in the game's data where no WAV is there. None if there is none"""
    import sound_compare as C
    f = cat['sounds'][sid]['files'][k - 1]
    path = {'used': f['master_used'], 'generated': f['master'], 'remastered': 'docs/audio/masters_pn/%s__v%d.wav' % (sid, k)}[kind]
    if os.path.exists(os.path.join(ROOT, path)):
        return C.read(os.path.join(ROOT, path))
    if kind != 'used':
        return None
    import make_sounds as M
    y = M.decode(base64.b64decode(M.web_from_data(sid)[k - 1]))
    return np.atleast_2d(M.web_view(y, f['samples'], bool(cat['sounds'][sid]['loop'])))


class Watch:
    """the real recipe of a sound, watched while it runs: every layer it puts into its mix, what saturation, width, place, level and limiter take and give.
    Nothing is imitated: the functions of tools/sound_recipes.py and tools/make_sounds.py do the work, with the seed of the sound"""

    def __init__(self, sid, k=1):
        import make_sounds as M
        self.layers, self.calls = [], []
        me, was, limit = self, {n: getattr(R, n) for n in ('Mix', 'sat', 'haas', 'space', 'trim', 'ir_space', 'zap', 'thump', 'crack', 'noise_hit', 'saw', 'chirp_exp')}, D.limit

        class Mix(was['Mix']):
            def add(self, x, at=0.0, gain=1.0, pan_=None):
                before = self.b.copy()
                r = was['Mix'].add(self, x, at, gain, pan_)
                me.layers.append(self.b - before)
                me.mix = self
                return r

        def watched(name, fn):
            def g(*a, **kw):
                y = fn(*a, **kw)
                me.calls.append((name, a, kw, np.array(y) if isinstance(y, np.ndarray) else y))
                return y
            return g
        try:
            R.Mix = Mix
            for n, fn in was.items():
                if n != 'Mix':
                    setattr(R, n, watched(n, fn))
            D.limit = watched('limit', limit)
            self.out = np.atleast_2d(M.render(sid, k))
        finally:
            for n, fn in was.items():
                setattr(R, n, fn)
            D.limit = limit

    def call(self, name, k=-1):
        return [c for c in self.calls if c[0] == name][k]


# ---------------------------------------------------------------------------------------------------------------------
# pictures: the strip of every sound, and the wall of all of them
# ---------------------------------------------------------------------------------------------------------------------
def letters(size, bold=False):
    from PIL import ImageFont
    for f in (('seguisb.ttf', 'segoeuib.ttf', 'DejaVuSans-Bold.ttf') if bold else ('segoeui.ttf', 'DejaVuSans.ttf')):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    import matplotlib
    return ImageFont.truetype(os.path.join(matplotlib.get_data_path(), 'fonts', 'ttf', 'DejaVuSans.ttf'), size)


def outline(m, w, h, color, back, scale=3):
    """the waveform in w x h pixels, smooth edges"""
    from PIL import Image, ImageDraw
    W, H = w * scale, h * scale
    im = Image.new('RGB', (W, H), back)
    d = ImageDraw.Draw(im)
    mid, amp = H / 2, H / 2 - 2 * scale
    m = m / max(np.abs(m).max(), 1e-9)
    if len(m) < W:
        x = np.arange(len(m)) * (W / len(m))
        d.line(list(zip(x.tolist(), (mid - m * amp).tolist())), fill=color, width=int(1.6 * scale), joint='curve')
    else:
        e = np.linspace(0, len(m), W + 1).astype(int)[:-1]
        lo, hi = np.minimum.reduceat(m, e), np.maximum.reduceat(m, e)
        lo, hi = np.minimum(lo, np.roll(hi, 1)), np.maximum(hi, np.roll(lo, 1))           # neighbours touch
        lo[0], hi[0] = min(m[e[0]], lo[1]), max(m[e[0]], hi[1])
        for i in range(W):
            d.line([(i, mid - hi[i] * amp - scale * 0.5), (i, mid - lo[i] * amp + scale * 0.5)], fill=color)
    return im.resize((w, h), Image.BOX)


def seconds_marks(T, most=8):
    step = min(s for k in range(-4, 3) for s in (10.0 ** k, 2 * 10.0 ** k, 5 * 10.0 ** k) if T / s <= most)
    n, ms = int(T / step + 1e-6), T < 0.15
    return [(i * step, ('%g' % round(i * step * (1000 if ms else 1), 6)) + ((' ms' if ms else ' s') if i == n else '')) for i in range(n + 1)]


def strip(x, loop):
    """the picture of one sound: its waveform, and under it its spectrogram"""
    from PIL import Image, ImageDraw
    import sound_compare as C
    S = STRIP
    T = x.shape[-1] / D.SR
    db = C.spectrogram(x, S['pw'], S['sh'], 0, T, LOW, HIGH, 44 if loop else 16)
    im = Image.new('RGB', (S['w'], S['h']), C.BG)
    im.paste(outline(x.mean(0), S['pw'], S['wh'], C.AFTER, C.PANEL), (S['x'], S['wy']))
    im.paste(Image.fromarray(C.heat(C.shade(db))[::-1]), (S['x'], S['sy']))
    d, f = ImageDraw.Draw(im), letters(17)
    for hz in (100, 1000, 10000):
        y = S['sy'] + S['sh'] * (1 - math.log(hz / LOW) / math.log(HIGH / LOW))
        d.text((S['x'] - 8, y), '%g kHz' % (hz / 1000) if hz >= 1000 else '%d Hz' % hz, fill=C.DIM, font=f, anchor='rm')
    for t, s in seconds_marks(T):
        w = d.textlength(s, font=f)
        d.text((min(max(S['x'] + S['pw'] * t / T, S['x'] + w / 2), S['w'] - 4 - w / 2), S['h'] - 14), s, fill=C.DIM, font=f, anchor='mm')
    return im


def palette():
    """the 52 colours that hold all of a strip: the steps of the spectrogram, the orange of the wave and the grey of the letters on their grounds"""
    import sound_compare as C
    from PIL import Image

    def rgb(h):
        return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=float)
    out = [tuple(c) for c in C.heat(np.linspace(0, 1, 40))]
    out += [tuple((rgb(C.PANEL) + (rgb(C.AFTER) - rgb(C.PANEL)) * t).round().astype(int)) for t in np.linspace(0, 1, 6)]
    out += [tuple((rgb(C.BG) + (rgb(C.DIM) - rgb(C.BG)) * t).round().astype(int)) for t in np.linspace(0, 1, 6)]
    p = Image.new('P', (1, 1))
    p.putpalette([int(v) for c in out for v in c] + [0] * (768 - 3 * len(out)))
    return p


def draw_strip(job):
    sid, path = job
    cat = catalogue()
    im = strip(master(cat, sid), bool(cat['sounds'][sid]['loop'])).quantize(palette=palette(), dither=0)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'PNG', optimize=True)
    return sid, os.path.getsize(path)


def tile(job):
    import sound_compare as C
    sid, w, h = job
    x = master(catalogue(), sid)
    return C.heat(C.shade(C.spectrogram(x, w, h, 0, None, LOW, HIGH, 12), depth=66))[::-1]


def draw_wall(cat, ex):
    """all of them, 15 beside each other in 9 rows, from the shortest at the top left to the longest at the bottom right"""
    from PIL import Image
    import sound_compare as C
    ids = sorted(cat['sounds'], key=lambda i: (cat['sounds'][i]['files'][0]['samples'], i))
    cols = 15
    rows = math.ceil(len(ids) / cols)
    w, h, gap, edge = 98, 86, 6, 23
    im = Image.new('RGB', (cols * w + (cols - 1) * gap + 2 * edge, rows * h + (rows - 1) * gap + 2 * edge), C.BG)
    for i, a in enumerate(ex.map(tile, [(s, w, h) for s in ids], chunksize=4)):
        im.paste(Image.fromarray(a), (edge + (i % cols) * (w + gap), edge + (i // cols) * (h + gap)))
    return C.save(im, os.path.join(HOME, 'pictures', 'wall.jpg'), 300_000)


# ---------------------------------------------------------------------------------------------------------------------
# pictures: how to read a spectrogram, and the story of one shot
# ---------------------------------------------------------------------------------------------------------------------
SHOT = ('wpn.laser.1', 1)


def minus(s):
    return str(s).replace('-', '\u2212')


def log_y(hz):
    return math.log(hz / LOW) / math.log(HIGH / LOW)


def picture(name):
    return os.path.join(HOME, 'pictures', name)


def draw_reading(cat):
    """the finished shot, large, with a word at everything one can see"""
    import sound_compare as C
    x = master(cat, *SHOT)
    s = C.Sheet(1600, 730)
    L, W, T = 110, 1430, 0.42
    a = s.panel(L, 62, W, 110)
    C.wave(a, x, C.AFTER, 0, T)
    m = np.abs(x.mean(0)).max() * 1.05
    a.set_ylim(-m, m)
    a.set_yticks([])
    C.seconds_axis(a, 0, T, 8, show=False)
    s.text(L, 44, 'The waveform: how far the loudspeaker moves', 24, C.DIM)
    b = s.panel(L, 232, W, 420)
    C.show_spec(b, x, 0, T, lo=LOW, hi=HIGH)
    C.seconds_axis(b, 0, T, 8)
    s.text(L, 214, 'The spectrogram: low notes at the bottom, high ones at the top, the brighter the louder', 24, C.DIM)
    s.text(L + W, 706, 'time', 23, C.DIM, ha='right')

    def note(t, hz, tx, ty, text):
        b.annotate(text, xy=(t, log_y(hz)), xytext=(tx, ty), textcoords='data', fontsize=C.pt(25), color=C.TEXT, va='center',
                   arrowprops=dict(arrowstyle='-', color=C.TEXT, lw=C.pt(2), shrinkA=8, shrinkB=2))
        b.plot([t], [log_y(hz)], 'o', ms=C.pt(11), mfc=C.TEXT, mec=C.BG, mew=C.pt(2.5), zorder=5)
    note(0.0022, 15000, 0.062, 0.93, 'a click: every pitch at once, very short')
    note(0.030, 610, 0.112, 0.72, 'a line that falls: a tone that gets deeper')
    note(0.030, 105, 0.105, 0.055, 'a bright spot at the bottom: a thump')
    note(0.200, 2600, 0.235, 0.50, 'a cloud: noise, here the echo dying away')
    return s.save(picture('reading.jpg'), 300_000)


def draw_layers(cat, made):
    """the five layers of the shot as the recipe puts them into its mix, and their sum"""
    import sound_compare as C
    w = Watch(*SHOT)
    zap, thump, crack, breath = w.call('zap'), w.call('thump'), w.call('crack'), w.call('noise_hit')
    glide = [c for c in w.calls if c[0] == 'chirp_exp']
    saw = next(c for c in glide if 1000 < c[1][0] < 2000)                                                 # the fall of the saw: 1350 -> 270 Hz, a little off as everything here
    total = np.sum(w.layers, axis=0)
    rows = [('Zap', '%d \u2192 %d Hz' % (round(zap[1][1], -1), round(zap[1][2], -1)), 'two sines, one bends the other'), ('Saw', '%d \u2192 %d Hz' % (round(saw[1][0], -1), round(saw[1][1], -1)), 'a buzz, and a filter that closes'),
            ('Crack', '4 ms of noise', 'the hard edge at the start'), ('Breath', '300 to 3200 Hz', 'a puff of soft noise'), ('Thump', '%d \u2192 %d Hz' % (round(thump[1][1], -1), round(thump[1][2])), 'the recoil')]
    H0, RH, T = 74, 152, 0.18
    s = C.Sheet(1600, H0 + 6 * RH + 62)
    s.text(410, 46, 'Waveform', 24, C.DIM)
    s.text(850, 46, 'Spectrogram, the pitch in Hz', 24, C.DIM)
    top = float(C.spectrogram(total, 690, RH - 10, 0, T, LOW, HIGH, 12).max())
    peak = max(np.abs(x).max() for x in w.layers) * 1.04
    facts = []
    for i, x in enumerate(w.layers + [total]):
        last = i == 5
        y = H0 + i * RH
        name, how, what = rows[i] if not last else ('All five', 'the sum', 'half the height, it is louder')
        s.text(40, y + 52, '%d' % (i + 1) if not last else '=', 34, C.DIM, weight='semibold')
        s.text(86, y + 50, name, 31, weight='semibold')
        s.text(86, y + 84, how, 23, C.TEXT)
        s.text(86, y + 114, what, 21, C.DIM)
        a = s.panel(410, y, 410, RH - 10)
        C.wave(a, x, C.AFTER if last else C.BEFORE, 0, T)
        k = peak * (2 if last else 1)
        a.set_ylim(-k, k)
        a.set_yticks([0])
        a.set_yticklabels([''])
        C.seconds_axis(a, 0, T, 4, show=last)
        p = np.abs(x).max()
        s.text(808, y + 26, 'peak %.2f' % p, 21, C.DIM, ha='right')
        b = s.panel(850, y, 690, RH - 10)
        C.show_spec(b, x, 0, T, top=top, lo=LOW, hi=HIGH, q=12)
        b.yaxis.tick_right()
        b.set_yticks([log_y(f) for f in (100, 1000, 10000)])
        b.set_yticklabels(['100', '1k', '10k'])
        C.seconds_axis(b, 0, T, 6, show=last)
        if not last:
            facts.append({'peak': round(float(p), 2), 'db': round(10 * math.log10((x ** 2).sum() / (total ** 2).sum()), 1)})
    n = s.save(picture('laser-layers.jpg'), 300_000)
    made['shot'].update(layers=facts, zap=[round(zap[1][1]), round(zap[1][2])], saw=[round(saw[1][0]), round(saw[1][1])], thump=[round(thump[1][1]), round(thump[1][2])], sum_peak=round(float(np.abs(total).max()), 2))
    return n


def decibels(x, win=0.004):
    """the level over time, a value every thousandth of a second"""
    m = np.atleast_2d(x)
    p = (m ** 2).mean(0)
    k, h = D.ns(win), D.ns(0.001)
    c = np.concatenate([[0.0], np.cumsum(np.pad(p, (k // 2, k)))])
    at = np.arange(0, m.shape[-1], h)
    return at / D.SR, 10 * np.log10((c[at + k] - c[at]) / k + 1e-14)


def draw_place(cat, made):
    """what the saturation does to the first thousandths of a second, and what the echo adds afterwards"""
    import sound_compare as C
    w = Watch(*SHOT)
    big = [c for c in w.calls if c[0] == 'sat'][-1]
    before, after = np.array(big[1][0]), big[3]
    dry, wet = w.call('haas')[3], w.call('space')[3]
    slaps = w.call('ir_space')[2]['slaps']
    s = C.Sheet(1600, 560)
    s.text(60, 48, 'Saturation rounds the peaks', 29, weight='semibold')
    s.key(60, 88, [('the sum', C.BEFORE), ('saturated', C.AFTER)])
    a = s.panel(110, 112, 640, 380)
    T = 0.006
    C.wave(a, before, C.BEFORE, 0, T, lw=4)
    C.wave(a, after, C.AFTER, 0, T, lw=4)
    a.set_ylim(-1.95, 1.95)
    a.set_yticks([-1, 0, 1])
    a.set_yticklabels(['\u22121', '0', '1'])
    C.seconds_axis(a, 0, T, 6)
    s.text(850, 48, 'Two echoes and a short room follow', 29, weight='semibold')
    s.key(850, 88, [('the dry shot', C.BEFORE), ('with its place', C.AFTER)])
    b = s.panel(900, 112, 640, 380)
    end = 0.62
    for x, c in ((wet, C.AFTER), (dry, C.BEFORE)):
        t, v = decibels(x)
        ref = decibels(wet)[1].max()
        b.plot(t, np.where(v - ref > -76, v - ref, np.nan), color=c, lw=C.pt(4), solid_joinstyle='round')
    b.set_xlim(0, end)
    b.set_ylim(-70, 4)
    b.set_yticks([0, -20, -40, -60])
    b.set_yticklabels(['0 dB', '\u221220', '\u221240', '\u221260'])
    C.seconds_axis(b, 0, end, 7)
    for k, sl in enumerate(slaps):
        b.annotate('echo %d' % (k + 1), xy=(sl[0], decibel_at(wet, sl[0])), xytext=(sl[0] + 0.05, -9 - 9 * k), fontsize=C.pt(23), color=C.TEXT, va='center',
                   arrowprops=dict(arrowstyle='-', color=C.DIM, lw=C.pt(2), shrinkA=6, shrinkB=2))
    n = s.save(picture('laser-place.png'))
    one = np.atleast_2d(before), np.atleast_2d(after)
    made['shot'].update(drive=big[1][1], peak_before=round(float(np.abs(before).max()), 2), peak_after=round(float(np.abs(after).max()), 2),
                        crest_before=D.measure(one[0])['crest_db'], crest_after=D.measure(one[1])['crest_db'], echoes=[round(1000 * v[0]) for v in slaps], wet=w.call('space')[1][3],
                        dry=round(int(np.nonzero(np.abs(before))[0][-1]) / D.SR, 2), seconds=round(w.out.shape[-1] / D.SR, 2))
    return n


def decibel_at(x, t):
    a, v = decibels(x)
    return float(v[int(round(t * 1000))] - v.max())


LIMITED = ('exp.s', 1)


def draw_limiter(cat, made):
    """the limiter at work on a small explosion: the shot itself never reaches it"""
    import sound_compare as C
    w = Watch(*LIMITED)
    c = w.call('limit')
    x, y = np.atleast_2d(c[1][0]), np.atleast_2d(c[3])
    T = 0.25
    h = D.ns(0.0005)
    n = D.ns(T) // h

    def top(z):
        return 20 * np.log10(np.abs(z).max(0)[:n * h].reshape(n, h).max(1) + 1e-9)
    t = (np.arange(n) + 0.5) * h / D.SR
    a0, a1 = top(x), top(y)
    s = C.Sheet(1600, 640)
    s.text(110, 48, 'The limiter and a small explosion (exp.s)', 29, weight='semibold')
    s.key(110, 88, [('what comes in', C.BEFORE), ('what goes out', C.AFTER)])
    a = s.panel(110, 112, 1430, 300)
    a.plot(t, a0, color=C.BEFORE, lw=C.pt(3), solid_joinstyle='round')
    a.plot(t, a1, color=C.AFTER, lw=C.pt(3), solid_joinstyle='round')
    a.axhline(-1, color=C.DIM, lw=C.pt(2.5), dashes=(6, 4), zorder=1.5)
    a.set_xlim(0, T)
    a.set_ylim(-30, 27)
    a.set_yticks([20, 10, 0, -10, -20])
    a.set_yticklabels(['+20 dB', '+10', '0', '\u221210', '\u221220'])
    C.seconds_axis(a, 0, T, 6, show=False)
    s.text(1528, 238, 'the ceiling, \u22121 dBTP', 23, C.TEXT, ha='right')
    s.text(110, 452, 'What the limiter takes away', 24, C.DIM)
    b = s.panel(110, 466, 1430, 116)
    d = np.minimum(a1 - a0, 0)
    b.fill_between(t, 0, d, color=C.THIRD, alpha=0.18, lw=0)
    b.plot(t, d, color=C.THIRD, lw=C.pt(3), solid_joinstyle='round')
    b.set_xlim(0, T)
    b.set_ylim(-26, 2)
    b.set_yticks([0, -10, -20])
    b.set_yticklabels(['0 dB', '\u221210', '\u221220'])
    C.seconds_axis(b, 0, T, 6)
    k = s.save(picture('limiter.png'))
    used = 0
    made['limiter'] = {'sound': '%s v%d' % LIMITED, 'over': round(D.db(D.true_peak(x)) + 1.0, 1), 'most': round(float(-d.min()), 1)}
    return k + used


def draw_packing(cat, made):
    """how a clip lies in the page: 20 ms of context on both sides; and what the codec changes"""
    import sound_compare as C
    import make_sounds as M
    sid, k = SHOT
    raw = base64.b64decode(M.web_from_data(sid)[k - 1])
    dec = np.atleast_2d(M.decode(raw))
    n = cat['sounds'][sid]['files'][k - 1]['samples']
    x = master(cat, sid, k)
    y = np.atleast_2d(M.web_view(dec, n, False))
    s = C.Sheet(1600, 560)
    s.text(60, 48, 'What is stored: the shot with silence around it', 29, weight='semibold')
    s.text(60, 88, 'the first 70 thousandths of a second; the game cuts at the line', 23, C.DIM)
    a = s.panel(60, 112, 690, 380)
    T = 0.07
    C.wave(a, dec, C.AFTER, 0, T, lw=2)
    m = np.abs(dec).max() * 1.08
    a.set_ylim(-m, m)
    a.set_yticks([])
    a.axvspan(0, 0.02, color=C.THIRD, alpha=0.10, lw=0)
    a.axvline(0.02, color=C.THIRD, lw=C.pt(3))
    C.seconds_axis(a, 0, T, 7)
    a.text(0.010, -m * 0.86, '20 ms of context', fontsize=C.pt(23), color=C.TEXT, ha='center')
    a.text(0.0215, m * 0.86, 'the sound', fontsize=C.pt(23), color=C.TEXT, ha='left')
    s.text(850, 48, 'What the codec changes: next to nothing', 29, weight='semibold')
    s.key(850, 88, [('the master', C.BEFORE), ('after Ogg Opus', C.AFTER)])
    b = s.panel(930, 112, 610, 380)
    f, u = C.spectrum(x)
    _, v = C.spectrum(y)
    b.plot(f, u - u.max(), color=C.BEFORE, lw=C.pt(6), solid_joinstyle='round')
    b.plot(f, v - u.max(), color=C.AFTER, lw=C.pt(3), solid_joinstyle='round')
    C.hertz_axis(b, 40, 20000, marks=(50, 200, 1000, 5000, 20000))
    b.set_ylim(-45, 5)
    b.set_yticks([0, -20, -40])
    b.set_yticklabels(['0 dB', '\u221220', '\u221240'])
    size = s.save(picture('packing.png'))
    made['shot'].update(wav=os.path.getsize(os.path.join(ROOT, cat['sounds'][sid]['files'][k - 1]['master_used'])) if os.path.exists(os.path.join(ROOT, cat['sounds'][sid]['files'][k - 1]['master_used'])) else 44 + n * 6,
                        opus=len(raw), base64=len(base64.b64encode(raw)))
    return size


# the game's own sound bank and mixer (demo/js/sf_sound_bank.js, sf_mixer.js) in an OfflineAudioContext of a headless Chrome: what comes out of them, sample by sample
HARNESS = r"""
const fs = require('fs'), path = require('path'), ROOT = process.argv[2], out = process.argv[3], jobs = JSON.parse(process.argv[4]);
const { open } = require(path.join(ROOT, 'tools/page_driver.js')), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
(async () => {
  const p = await open('', { blank: true, gpu: false });
  for (const f of ['demo/data/sfx_wpn.js', 'demo/js/sf_sound_bank.js', 'demo/js/sf_mixer.js']) await p.eval(read(f) + '\n;0');
  const r = await p.eval(`(async () => {
    let seed = 7; Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;      // the room of the mixer is noise: the same one every time
    const jobs = ${JSON.stringify(jobs)}, b64 = (f) => { const u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }, res = [];
    for (const j of jobs) {
      const ctx = new OfflineAudioContext(2, Math.round(j.sec * 48000), 48000), bank = new SF.SoundBank(ctx, window.SF_SFX), mix = new SF.Mixer(ctx, bank, { masterDb: 0 });
      const list = await bank.load(j.id); bank.pick = () => list[j.k - 1];
      const d = j.cells * 8, a = j.deg * Math.PI / 180, pos = j.cells ? { x: Math.sin(a) * d, y: 0, z: -Math.cos(a) * d } : null;
      mix.play(j.id, { pos, prio: 100 });
      const b = await ctx.startRendering(); res.push({ space: mix.space(d), left: b64(b.getChannelData(0)), right: b64(b.getChannelData(1)), voices: mix.maxVoices, ref: mix.ref / 8 });
    }
    return res;
  })()`);
  fs.writeFileSync(out, JSON.stringify(r)); await p.close();
})().catch((e) => { console.error(e); process.exit(1); });
"""


def through_the_mixer(jobs):
    """[{id, k, cells, deg, sec}] -> [((2, n) samples, the mixer's own numbers)]"""
    d = tempfile.mkdtemp(prefix='sf_mix_')
    js, out = os.path.join(d, 'harness.js'), os.path.join(d, 'out.json')
    with open(js, 'w', encoding='utf-8', newline='\n') as f:
        f.write(HARNESS)
    subprocess.run(['node', js, ROOT, out, json.dumps(jobs)], check=True, timeout=120)
    with open(out, encoding='utf-8') as f:
        r = json.load(f)
    os.remove(js)
    os.remove(out)
    os.rmdir(d)
    return [(np.stack([np.frombuffer(base64.b64decode(q[c]), dtype=np.float32) for c in ('left', 'right')]).astype(np.float64), q) for q in r]


# the listening page itself, while it plays: a few sounds one after the other for the picture at its foot, then a crystal fountain
PHOTO = r"""
const path = require('path'), ROOT = process.argv[2], out = process.argv[3], { open } = require(path.join(ROOT, 'tools/page_driver.js'));
(async () => {
  const p = await open('', { blank: true, gpu: false, size: [1600, 900] });
  await p.send('Page.navigate', { url: 'file:///' + ROOT.replace(/\\/g, '/') + '/workshop/sounds/listen.html#pick.fountain' }); await p.until('!!window.SF_PAGE', 20000); await p.wait(900);
  await p.eval("document.querySelector('[data-tab=\"all\"]').click()"); await p.eval("window.scrollTo(0, 0)");
  for (const [id, ms] of [['wpn.laser.1', 260], ['wpn.laser.1', 260], ['wpn.laser.2', 420], ['enm.fighter.flyby', 900], ['exp.l', 1500]]) { await p.eval("SF_PAGE.play('" + id + "', 0)"); await p.wait(ms); }
  await p.eval("SF_PAGE.select('wpn.laser.1', true); SF_PAGE.select('pick.fountain', true); SF_PAGE.play('pick.fountain', 0)"); await p.wait(1250);
  const r = await p.send('Page.captureScreenshot', { format: 'png' }); require('fs').writeFileSync(out, Buffer.from(r.data, 'base64')); await p.close();
})().catch((e) => { console.error(e); process.exit(1); });
"""


def draw_listen():
    from PIL import Image
    import sound_compare as C
    d = tempfile.mkdtemp(prefix='sf_page_photo_')
    js, png = os.path.join(d, 'photo.js'), os.path.join(d, 'page.png')
    with open(js, 'w', encoding='utf-8', newline='\n') as f:
        f.write(PHOTO)
    subprocess.run(['node', js, ROOT, png], check=True, timeout=120)
    n = C.save(Image.open(png).convert('RGB'), picture('listen.jpg'), 300_000)
    os.remove(js)
    os.remove(png)
    os.rmdir(d)
    return n


FAR = (3, 15, 50, 120)


def draw_mixer(cat, made):
    """the same shot at four distances, the two ears, and how a great blast pushes everything else down"""
    import sound_compare as C
    sid, k = SHOT
    T = 0.5
    got = through_the_mixer([{'id': sid, 'k': k, 'cells': c, 'deg': 0, 'sec': 0.8} for c in FAR] + [{'id': sid, 'k': k, 'cells': 3, 'deg': 70, 'sec': 0.4}])
    s = C.Sheet(1600, 900)
    s.text(60, 48, 'The same shot, farther and farther away', 29, weight='semibold')
    s.text(60, 84, 'four spectrograms with one scale: the darker, the softer', 23, C.DIM)
    w, gap = 345, 20
    top = None
    facts = []
    for i, (c, (x, q)) in enumerate(zip(FAR, got)):
        on = int(np.argmax(np.abs(x).max(0) > np.abs(x).max() * 0.02))
        x = x[:, max(0, on - 96):]
        ax = s.panel(140 + i * (w + gap), 150, w, 250)
        t = C.show_spec(ax, x, 0, T, top=top, lo=LOW, hi=HIGH, q=14)
        top = t if top is None else top
        if i:
            ax.set_yticklabels([''] * 3)
        C.seconds_axis(ax, 0, T, 4)
        g, lp, room = q['space']
        lp = '%.1f kHz' % (min(lp, 20000) / 1000) if lp >= 1000 else '%d Hz' % round(lp, -1)
        s.text(140 + i * (w + gap), 136, '%d cells' % c, 25, weight='semibold')
        s.text(140 + i * (w + gap) + w, 136, 'full level' if g >= 0.999 else minus('%.0f dB, up to %s' % (20 * math.log10(g), lp)), 21, C.DIM, ha='right')
        facts.append({'cells': c, 'db': round(20 * math.log10(g), 1), 'hz': round(q['space'][1]), 'room': round(room, 2)})
    # the ears
    s.text(60, 500, 'Two ears: a shot from the right', 29, weight='semibold')
    s.key(60, 540, [('right ear', C.AFTER), ('left ear', C.THIRD)])
    x = got[-1][0]
    on = int(np.argmax(np.abs(x[1]) > np.abs(x[1]).max() * 0.05)) - 24
    b = s.panel(140, 566, 610, 260)
    TE = 0.004
    seg = x[:, on:on + int(TE * D.SR) + 2]
    t = np.arange(seg.shape[-1]) / D.SR
    m = np.abs(seg).max() * 1.05
    b.plot(t, seg[1] / m, color=C.AFTER, lw=C.pt(4), solid_joinstyle='round')
    b.plot(t, seg[0] / m, color=C.THIRD, lw=C.pt(4), solid_joinstyle='round')
    b.set_ylim(-1.05, 1.05)
    b.set_yticks([0])
    b.set_yticklabels([''])
    C.seconds_axis(b, 0, TE, 5)
    b.set_xlim(0, TE)
    late = C.lag(x[1:2, on:on + 960], x[0:1, on:on + 960], 0.0012)
    # the duck: SF.Mixer.duck(db, hold, release) with the numbers of a big ship's end
    s.text(850, 500, 'A big ship blows up: engine and wind step back', 29, weight='semibold')
    s.text(850, 540, 'the level of everything but the warnings', 23, C.DIM)
    db, hold, rel = -9.0, 0.8, 2.0
    t = np.linspace(-0.4, 4.0, 900)
    low = 10 ** (db / 20)
    at_hold = low + (1 - low) * math.exp(-hold / 0.015)
    g = np.where(t < 0, 1.0, np.where(t < hold, low + (1 - low) * np.exp(-np.maximum(t, 0) / 0.015), 1 + (at_hold - 1) * np.exp(-np.maximum(t - hold, 0) / (rel / 3))))
    e = s.panel(930, 566, 610, 260)
    e.plot(t, 20 * np.log10(g), color=C.AFTER, lw=C.pt(5), solid_joinstyle='round')
    e.set_xlim(-0.4, 4)
    e.set_ylim(-11, 1.5)
    e.set_yticks([0, -3, -6, -9])
    e.set_yticklabels(['0 dB', '\u22123', '\u22126', '\u22129'])
    e.set_xticks([0, 1, 2, 3, 4])
    e.set_xticklabels(['the blast', '1', '2', '3', '4 s'])
    n = s.save(picture('mixer.jpg'), 300_000)
    made['mixer'] = {'far': facts, 'ear_ms': round(late / 48, 2), 'voices': got[0][1]['voices'], 'ref': got[0][1]['ref']}
    return n


# ---------------------------------------------------------------------------------------------------------------------
# pictures of the remaster: what goes into Platinum Notes, why its output stands at -20 dB, what it did, and the pairs
# ---------------------------------------------------------------------------------------------------------------------
FAMILIES = [('Weapons', r'wpn\.'), ('Enemy guns and missiles', r'enm\.'), ('Hits', r'imp\.|dmg\.'), ('Explosions and debris', r'exp\.|deb\.'), ('Warnings, pickups, menus', r'warn\.|pick\.|ui\.|ship\.'), ('Loops and beds', None)]


def remastered(cat):
    """[(id, variant, is a loop)] of every file that went through Platinum Notes"""
    return [(i, f['variant'], bool(e['loop'])) for i, e in cat['sounds'].items() for f in e['files'] if f['source'] == 'platinum-notes']


def draw_input(cat, made):
    """the real input files: a shot over and over with silence between, a loop three times; the copy the import takes is orange"""
    import sound_compare as C
    import sound_pn as P
    s = C.Sheet(1600, 610)
    s.key(60, 46, [('the copies', C.BEFORE), ('the one the import takes', C.AFTER)])
    rows = []
    for i, (sid, k, name) in enumerate((('wpn.laser.1', 1, 'A shot'), ('warn.shields', 1, 'A loop'))):
        loop = bool(cat['sounds'][sid]['loop'])
        x = master(cat, sid, k, 'generated')
        y = np.atleast_2d(P.arrange(x, loop))
        lead, period, copies, use = P.layout(x.shape[-1], loop)
        a0, a1 = lead + use * period, lead + use * period + x.shape[-1]
        T = y.shape[-1] / D.SR
        top = 110 + i * 256
        s.text(60, top, '%s, %s' % (name, sid), 29, weight='semibold')
        s.text(1540, top, ('%d copies, a quarter of a second of silence around each' if not loop else '%d times without a break') % copies, 23, C.DIM, ha='right')
        a = s.panel(60, top + 22, 1480, 158)
        C.wave(a, y, C.BEFORE, 0, T)
        a.axvspan(a0 / D.SR, a1 / D.SR, color=C.AFTER, alpha=0.10, lw=0)
        t = np.arange(a0, a1) / D.SR
        m = y.mean(0)[a0:a1]
        px = max(1, int(len(m) / (1480 * (a1 - a0) / y.shape[-1])))
        n = len(m) // px
        a.fill_between(t[:n * px].reshape(n, px).mean(1), m[:n * px].reshape(n, px).min(1), m[:n * px].reshape(n, px).max(1), color=C.AFTER, lw=C.pt(1), edgecolor=C.AFTER, zorder=3)
        k_ = np.abs(y).max() * 1.08
        a.set_ylim(-k_, k_)
        a.set_yticks([])
        C.seconds_axis(a, 0, T, 7)
        rows.append({'copies': copies, 'seconds': round(T, 2)})
    n = s.save(picture('pn-input.png'))
    made['remaster']['input'] = rows
    return n


def over_ceiling(job):
    """how far the peak of a one-shot's input file stands above its average loudness, in dB"""
    import sound_pn as P
    sid, k = job
    y = P.arrange(master(catalogue(), sid, k, 'generated'), False)
    return D.db(D.true_peak(y)) - D.lufs_integrated(y)


def draw_why20(cat, made, ex):
    """126 one-shots: how much the limiter of Platinum Notes would have to take at -12 dB, and at -20"""
    import sound_compare as C
    jobs = [(i, f['variant']) for i, e in cat['sounds'].items() if not e['loop'] for f in e['files'] if f['source'] == 'platinum-notes' or i == 'ui.objective']
    over = np.array(list(ex.map(over_ceiling, jobs, chunksize=4)))
    s = C.Sheet(1600, 640)
    s.text(60, 50, 'How far the attack would stand above the ceiling', 29, weight='semibold')
    s.text(60, 90, 'every bar counts one-shots, %d in all' % len(over), 23, C.DIM)
    s.key(840, 90, [('no more than 3 dB', C.BEFORE), ('more than 3 dB: the attack suffers', C.AFTER)])
    facts = {}
    edges = np.arange(-17, 14)
    for i, (target, what) in enumerate(((-12, 'Output at \u221212 dB,\nas for music'), (-20, 'Output at \u221220 dB,\nas in the presets'))):
        v = over + target + 1.0                                        # the ceiling of the presets is -1 dB
        a = s.panel(330, 124 + i * 232, 1210, 210)
        h, _ = np.histogram(v, edges)
        for x, c in zip(edges[:-1], h):
            if c:
                a.bar(x + 0.5, c, width=0.88, color=C.AFTER if x >= 3 else C.BEFORE, lw=0, zorder=2)
        a.axvline(0, color=C.DIM, lw=C.pt(2.5), dashes=(6, 4), zorder=1.5)
        a.set_xlim(-17, 13)
        a.set_ylim(0, 22)
        a.set_yticks([0, 10, 20])
        a.grid(False, axis='x')
        at = [-15, -10, -5, 0, 5, 10]
        a.set_xticks(at)
        a.set_xticklabels([minus('%+d' % z) if z else '0' for z in at[:-1]] + ['+10 dB'] if i else [''] * len(at))
        n = int((v > 3).sum())
        for j, line in enumerate(what.split('\n')):
            s.text(60, 200 + i * 232 + j * 34, line, 25, C.TEXT)
        s.text(1528, 160 + i * 232, '%d of %d lose more than 3 dB, the worst %.1f' % (n, len(v), v.max()), 24, C.TEXT, ha='right')
        facts[str(target)] = {'over3': n, 'worst': round(float(v.max()), 1)}
        if i == 0:
            a.text(-0.3, 19.2, 'the ceiling', fontsize=C.pt(22), color=C.TEXT, va='center', ha='right')
    n = s.save(picture('why-20.png'))
    made['remaster']['ceiling'] = dict(facts, files=len(over))
    return n


def changed(job):
    """what the remaster did to one file"""
    import sound_compare as C
    sid, k, loop = job
    cat = catalogue()
    a, b, i = C.compare(master(cat, sid, k, 'generated'), master(cat, sid, k, 'remastered'), cat['sounds'][sid]['target']['mode'] == 'i', loop=loop)
    f, u = C.spectrum(a)
    _, v = C.spectrum(b)
    return np.where(np.maximum(u, v) > u.max() - 40, v - u, np.nan), i['changed'], i['after']['crest'] - i['before']['crest'], i['after']['bright'] / i['before']['bright'] - 1


def draw_tone(cat, made, ex):
    """what it did to the tone of all 145 files, family by family"""
    import sound_compare as C
    jobs = remastered(cat)
    got = list(ex.map(changed, jobs, chunksize=4))
    f, _ = C.spectrum(np.zeros((1, 100)) + 1e-3)
    s = C.Sheet(1600, 860)
    s.key(60, 46, [('one file', C.BEFORE), ('the median of the family', C.AFTER)])
    s.text(1540, 46, 'remastered minus generated, by pitch', 23, C.DIM, ha='right')
    facts = []
    for n, (name, rx) in enumerate(FAMILIES):
        sel = [g for j, g in zip(jobs, got) if (j[2] if rx is None else (not j[2] and re.match(rx, j[0])))]
        x, y = 130 + (n % 2) * 760, 112 + (n // 2) * 256
        s.text(x, y - 16, name, 25, weight='semibold')
        s.text(x + 670, y - 16, '%d files' % len(sel), 22, C.DIM, ha='right')
        a = s.panel(x, y, 670, 164)
        a.axhline(0, color=C.DIM, lw=C.pt(1.5))
        c = np.array([g[0] for g in sel])
        for row in c:
            a.plot(f, row, color=C.BEFORE, lw=C.pt(1.6), alpha=0.35)
        enough = np.isfinite(c).sum(0) >= max(3, len(sel) * 0.3)
        mid = np.full(len(f), np.nan)
        mid[enough] = np.nanmedian(c[:, enough], axis=0)
        a.plot(f, mid, color=C.AFTER, lw=C.pt(5), solid_joinstyle='round')
        C.hertz_axis(a, 40, 20000, marks=(50, 200, 1000, 5000, 20000))
        if n < 4:
            a.set_xticklabels([''] * 5)
        a.set_ylim(-3.6, 3.6)
        a.set_yticks([-3, 0, 3])
        a.set_yticklabels(['\u22123', '0 dB', '+3'])
        facts.append({'name': name, 'files': len(sel), 'left': round(100 * 10 ** (float(np.median([g[1] for g in sel])) / 20)), 'crest': round(float(np.median([g[2] for g in sel])), 1),
                      'bright': round(100 * float(np.median([g[3] for g in sel]))),
                      'bass': round(float(np.nanmedian(mid[(f > 80) & (f < 400)])), 1), 'top': round(float(np.nanmedian(mid[(f > 7000) & (f < 16000)])), 1) if np.isfinite(mid[(f > 7000) & (f < 16000)]).any() else None})
    k = s.save(picture('tone.png'))
    made['remaster']['families'] = facts
    return k


def draw_pair(job):
    """one pair: two WAV files, equally loud, and their picture"""
    import sound_compare as C
    sid, k, cut, title, _ = job
    cat = catalogue()
    e = cat['sounds'][sid]
    a, b = master(cat, sid, k, 'generated'), master(cat, sid, k, 'remastered')
    if cut:
        s = slice(D.ns(cut[0]), D.ns(cut[0] + cut[1]))
        a, b = a[:, s], b[:, s]
    loop = bool(e['loop'])
    a, b, i = C.compare(a, b, e['target']['mode'] == 'i', loop=loop)
    if cut:                                                           # a piece of a bed: soft edges instead of a click
        a, b = D.fade(a, 0.02, 0.05), D.fade(b, 0.02, 0.05)
    stem = os.path.join(HOME, 'pairs', '%s__v%d' % (sid, k))
    wavs = C.write_pair(stem, a, b, PAIR_NAMES)
    n = C.draw(a, b, i, stem + '.png', '%s: %s' % (title, sid), PAIR_NAMES, '%s s%s, %s, equally loud' % (('%.2f' if a.shape[-1] < 10 * D.SR else '%.1f') % (a.shape[-1] / D.SR), ' of 12' if cut else '',
               'stereo' if a.shape[0] == 2 else 'mono'))
    r = {'id': sid, 'variant': k, 'seconds': round(a.shape[-1] / D.SR, 2), 'loop': loop and not cut, 'whole': bool(i['whole']), 'gain': [round(i['gain_before'], 2), round(i['gain_after'], 2)], 'bytes': [os.path.getsize(w) for w in wavs],
         'left': round(100 * 10 ** (i['changed'] / 20))}
    for w in ('before', 'after'):
        r[w] = {q: round(v, 2 if q != 'bright' else 0) for q, v in i[w].items() if q != 'seconds'}
    return r, n


# ---------------------------------------------------------------------------------------------------------------------
# texts
# ---------------------------------------------------------------------------------------------------------------------
NOTE = '<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->\n'
WORDS = ('no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten')


def nice(s):
    """the notes of the recipes in the letters of a page: arrows, ranges, minus signs"""
    s = s.replace('->', '\u2192').replace('+-', '\u00b1').replace(' +- ', ' \u00b1')
    return re.sub(r'(?<=\d) ?- ?(?=\d)', '\u2013', s)


def cap(s):
    return s[:1].upper() + s[1:]


def event(sid):
    return nice(cap(EVENT.get(sid, R.REG[sid]['event'])))


def pitch(sid):
    p = R.REG[sid]['pitch']
    return nice(cap(('rate ' if re.match(r'\d', p) else '') + p)).rstrip('.') if p else ''


def built(sid):
    s = R.REG[sid]['design_notes']
    s = re.sub(r'^blast\(\): crack', 'Crack', s)
    s = re.sub(r'^Layers: ', '', s)
    s = re.sub(r' The game raises the pitch one semitone per laser level.*$', '', s)            # (the page has a line for what the game does with it)
    s = re.sub(r', 0 secondary blasts', '', s)
    s = re.sub(r'(\d) secondary blasts', lambda m: WORDS[int(m.group(1))] + ' secondary blast' + ('s' if m.group(1) != '1' else ''), s)
    s = re.sub(r'(out_[sml]) outdoor IR', lambda m: PLACE[m.group(1)], s)
    return nice(cap(s))


def span(values, form):
    """0.60 to 0.66: the least and the most, or one number"""
    a, b = form % min(values), form % max(values)
    return a if a == b else a + '\u2013' + b


def length(e):
    v = [f['measure_master']['duration_s'] for f in e['files']]
    return span(v, '%.2f' if max(v) < 9.95 else '%.1f') + ' s'


def loud(e):
    v = sorted(f['measure_master']['lufs_i' if e['target']['mode'] == 'i' else 'lufs_m_max'] for f in e['files'])
    return minus('%.1f LUFS' % v[len(v) // 2])


def variants(e):
    return '%s variants' % WORDS[e['variants']] if e['variants'] > 1 else 'one variant'


def anchor(sid):
    return sid.replace('.', '')


def went(e):
    return any(f['source'] == 'platinum-notes' for f in e['files'])


def lines(sid):
    name, a, b = recipe(sid)
    return name, '../../tools/sound_recipes.py#L%d-L%d' % (a, b)


def group_page(cat, i, grp):
    """one page: a table of its sounds, then every sound with its picture"""
    file, title, text, ids = grp
    S = cat['sounds']
    n = sum(len(S[s]['files']) for s in ids)
    out = [NOTE, '# %s\n' % title, '[The sound library](README.md) \u00b7 %d sounds, %d files \u00b7 [listen to them](%s#%s)\n' % (len(ids), n, LISTEN, file), text + '\n',
           '| Sound | When it plays | Length \u00d7 variants |', '|---|---|---|']
    for s in ids:
        e = S[s]
        out.append('| [`%s`](#%s) | %s | %s |' % (s, anchor(s), event(s).replace('|', '/'), (length(e) + (', loop' if e['loop'] else ' \u00d7 %d' % e['variants'] if e['variants'] > 1 else '')).replace(' ', '\u00a0')))
    out.append('\n[How to read the pictures](README.md#how-to-read-the-pictures) \u00b7 [the words used here](README.md#words-used-here)\n')
    for s in ids:
        e = S[s]
        name, link = lines(s)
        facts = [length(e), 'stereo' if e['channels'] == 2 else 'mono', 'loop without a seam' if e['loop'] else variants(e), loud(e) + (' on average' if e['target']['mode'] == 'i' else ' in its loudest 0.4 s')]
        if e['persp'] in ('3D', '3rd'):
            facts.append('has its place in the world')
        facts.append('remastered' if went(e) else 'straight from the code')
        out += ['### %s\n' % s, '![Waveform and spectrogram of %s: %s](spectrograms/%s.png)\n' % (s, event(s).replace(']', ')').replace('[', '('), s),
                '**%s.** %s\n' % (event(s), nice(e['description'])), '*Built from:* %s\n' % built(s),
                ('*In the game:* %s.\n' % pitch(s)) if e['pitch'] else None,
                ' \u00b7 '.join(facts) + '\n',
                '[Listen](%s#%s) \u00b7 made by [`%s`](%s) \u00b7 played by %s\n' % (LISTEN, s, name, link, ', '.join('[`%s`](../../demo/js/%s)' % (f, f) for f in played_by(s)))]
    prev, nxt = GROUPS[i - 1] if i else None, GROUPS[i + 1] if i + 1 < len(GROUPS) else None
    foot = ['[%s](%s.md)' % ('\u2190 ' + prev[1], prev[0])] if prev else []
    foot += ['[The sound library](README.md)'] + (['[%s](%s.md)' % (nxt[1] + ' \u2192', nxt[0])] if nxt else [])
    out += ['---\n', ' \u00b7 '.join(foot)]
    return '\n'.join(x for x in out if x is not None) + '\n'


# how loud is what: the kinds of sound that share a target
KINDS = [(('exp.xl', 'exp.player'), 'a big ship or one\'s own ship blows up'), (('exp.l',), 'a large explosion'), (('exp.m',), 'a building explodes'), (('wpn', 'hull', 'exp.s'), 'one\'s own weapons, hits on one\'s own hull, small explosions'),
         (('enm',), 'enemy fire'), (('imp', 'event', 'mech'), 'shots that land, bombs, docking and launch, the megaship'), (('warn', 'near', 'exp.far'), 'warnings, shots that pass close by, far explosions, thunder'),
         (('pick', 'sting'), 'crystals and awards, the end of a mission'), (('eng', 'loop', 'deb', 'small'), 'the engine and other loops, small debris'), (('ui',), 'menus, radio, the mark for a kill'), (('click',), 'clicks and ticks'),
         (('amb', 'ui.soft'), 'the beds of the planets, the softest ticks'), (('amb.quiet',), 'space, the menu')]


def block_level(cat, made):
    S, T = cat['sounds'], cat['spec']['loudness_targets']
    out, seen = ['| Target | What | Sounds |', '|---|---|---|'], set()
    for cats, what in KINDS:
        have = [c for c in cats if any(e['cat'] == c for e in S.values())]
        lv = {T[c]['lufs'] for c in have}
        if len(lv) != 1:
            raise SystemExit('KINDS of tools/make_sound_pages.py: %s have different targets %s' % (have, lv))
        seen |= set(cats)
        out.append('| %s LUFS | %s | %d |' % (minus('%.0f' % lv.pop()), what, sum(1 for e in S.values() if e['cat'] in cats)))
    left = {e['cat'] for e in S.values()} - seen
    if left:
        raise SystemExit('KINDS of tools/make_sound_pages.py: no line for %s' % sorted(left))
    return '\n'.join(out)


def block_groups(cat, made):
    S = cat['sounds']
    out = ['| Page | Sounds | What is on it |', '|---|---|---|']
    for g, grp in zip(GROUPS, grouped(cat)):
        out.append('| [%s](%s.md) | %d in %d files | %s |' % (g[1], g[0], len(grp[3]), sum(len(S[s]['files']) for s in grp[3]), g[3]))
    return '\n'.join(out)


def block_counts(cat, made):
    S = cat['sounds']
    return '**%d sounds in %d files, and every one of them is generated.** A Python script makes each sound out of sine waves, noise and filters. There is no recording in it, no sample pack, and nothing of the game of 1995.' % (
        len(S), sum(len(e['files']) for e in S.values()))


def block_recipe(cat, made):
    s = source()
    name, a, b = recipe(SHOT[0])
    end = next(i for i in range(a, b) if s['text'][i].strip() == 'if tier == 2:')            # the first of the three sizes
    code = s['text'][a - 1:end]
    za = next(v for v in s['defs'].values() if v[0] == 'zap')
    return ('```python\n' + '\n'.join(code) + '\n```\n\n' + 'The parts it calls stand further up in the same file. This is the zap:\n\n```python\n' + '\n'.join(s['text'][za[1] - 1:za[2]]) + '\n```\n\n' +
            '[The whole function](../../tools/sound_recipes.py#L%d-L%d) \u00b7 [the parts](../../tools/sound_recipes.py#L%d) \u00b7 [oscillators, filters, echo](../../tools/sound_dsp.py)' % (
                a, b, next(v for v in s['defs'].values() if v[0] == 'crack')[1]))


def thousands(n):
    return '{:,}'.format(n)


def block_layers(cat, made):
    m = made['shot']
    z, w, t, L = m['zap'], m['saw'], m['thump'], m['layers']
    rows = [('Zap', 'a sine that falls from %s to %d Hz, bent by a second one (FM)' % (thousands(z[0]), z[1]), 'the voice of the shot'), ('Saw', 'a buzzing tone, %s to %d Hz, through a filter that closes' % (thousands(w[0]), w[1]), 'the rasp in it'),
            ('Crack', '4 ms of noise above 2,200 Hz', 'makes it start at once'), ('Breath', '60 ms of soft noise, 300 to 3,200 Hz', 'air'), ('Thump', 'a sine that falls from %d to %d Hz' % tuple(t), 'the recoil')]
    out = ['| Layer | What it is | What it is for | Energy |', '|---|---|---|---|']
    for (a, b, c), v in zip(rows, L):
        out.append('| **%s** | %s | %s | %s dB |' % (a, b, c, minus('%.0f' % v['db'])))
    return '\n'.join(out) + '\n\nEnergy: each layer against all five together. The recipe says 2,700 Hz; by the accident of its number this variant came out %.0f percent %s.' % (100 * abs(1 - z[0] / 2700.0), 'lower' if z[0] < 2700 else 'higher')


def block_place(cat, made):
    m = made['shot']
    return ('The highest peak went down from %.2f to %.2f, and the distance from the peak to the average (the crest) from %.1f to %.1f dB. The echoes come after %d and %d thousandths of a second. Dry, the shot is over after %.2f seconds; '
            'with its place it lasts %.2f.' % (m['peak_before'], m['peak_after'], m['crest_before'], m['crest_after'], m['echoes'][0], m['echoes'][1], m['dry'], m['seconds']))


def block_limiter(cat, made):
    f = cat['sounds'][SHOT[0]]['files'][0]['measure_master']
    m = made['limiter']
    return ('This laser never gets there: at its %s LUFS its highest point stands at %s dB, so the limiter has nothing to do. An explosion is another matter. In `exp.s` the crack at the start would stand %.0f dB above the ceiling. The '
            'limiter sees it coming, turns the sound down by up to %.0f dB, and lets go again within a tenth of a second. %d of the %d files need it.' % (
                minus('%.0f' % cat['sounds'][SHOT[0]]['target']['lufs']), minus('%.1f' % made['shot']['true_peak']), m['over'], m['most'], m['files'], m['of']))


def block_packing(cat, made):
    m = made['shot']
    total = sum(f['web_bytes'] for e in cat['sounds'].values() for f in e['files'])
    return ('| The shot as | Size |\n|---|---|\n| WAV, 48 kHz, 24 bit, stereo | %s bytes |\n| Ogg Opus | %s bytes |\n| base64, as it stands in `demo/data/sfx_wpn.js` | %s characters |\n\nAll %d files together: %.1f MB of Opus, %.1f MB as text.' % (
        thousands(m['wav']), thousands(m['opus']), thousands(m['base64']), sum(len(e['files']) for e in cat['sounds'].values()), total / 1e6, total * 4 / 3 / 1e6))


def block_mixer(cat, made):
    out = ['| Distance | Level | Highs up to | Share of the room |', '|---|---|---|---|']
    for q in made['mixer']['far']:
        out.append('| %d cells | %s | %s kHz | %.2f |' % (q['cells'], minus('%.0f dB' % q['db']) if q['db'] else 'full', '%.0f' % (q['hz'] / 1000) if q['hz'] >= 10000 else '%.1f' % (q['hz'] / 1000), q['room']))
    return '\n'.join(out)


def block_count_pn(cat, made):
    S = cat['sounds']
    files = sum(1 for e in S.values() for f in e['files'] if f['source'] == 'platinum-notes')
    n = sum(1 for e in S.values() if went(e))
    return ('**%d of the %d files, or %d of the %d sounds, went through it.** Of the other %d, one did not come back from the program (`ui.objective`), and the rest were made later. They play the master of the scripts as it is.' % (
        files, sum(len(e['files']) for e in S.values()), n, len(S), len(S) - n))


def block_settings(cat, made):
    """the two presets side by side, from tools/sound_pn.py"""
    import sound_pn as P
    a, b = P.template_params('oneshot'), P.template_params('loop')

    def four(p, key, unit=''):
        return minus(' \u00b7 '.join('%g' % float(p[key % i]) for i in (1, 2, 3, 4))) + unit
    on = {'true': 'on', 'false': 'off'}
    ex = {'0': 'off', '1': 'on'}
    rows = [('**Four bands**, split at', ' \u00b7 '.join(thousands(int(a['ExpansionMidpoint%d' % i])) for i in (1, 2, 3)) + ' Hz', ' \u00b7 '.join(thousands(int(b['ExpansionMidpoint%d' % i])) for i in (1, 2, 3)) + ' Hz', 'Bass, body, presence and air are treated each on its own'),
            ('**Expansion**, ratio', four(a, 'Expansion%dRatio'), four(b, 'Expansion%dRatio'), 'Pulls loud and quiet further apart. It gives a shot back the attack that the limiter took. 1 would be nothing'),
            ('works below', four(a, 'Expansion%dThreshold', ' dB'), four(b, 'Expansion%dThreshold', ' dB'), 'Whatever is softer than this gets softer still'),
            ('attack', four(a, 'Expansion%dAttack', ' ms'), four(b, 'Expansion%dAttack', ' ms'), 'How fast it reacts: at once for a shot, slowly for a loop, or the loop would pump'),
            ('release', four(a, 'Expansion%dRelease', ' ms'), four(b, 'Expansion%dRelease', ' ms'), 'How slowly it lets go'),
            ('**Compression**, ratio', four(a, 'Compression%dRatio'), four(b, 'Compression%dRatio'), 'Holds the loudest moments together, gently'),
            ('works above', four(a, 'Compression%dThreshold', ' dB'), four(b, 'Compression%dThreshold', ' dB'), 'Whatever is louder than this is held down a little'),
            ('attack', four(a, 'Compression%dAttack', ' ms'), four(b, 'Compression%dAttack', ' ms'), 'For a shot slower than the expansion, so the first hit gets through'),
            ('release', four(a, 'Compression%dRelease', ' ms'), four(b, 'Compression%dRelease', ' ms'), 'How slowly it lets go'),
            ('**Exciter**', ex[a['ExciterPreset']], ex[b['ExciterPreset']], 'Adds a few overtones. On a bed of wind it would only make hiss'),
            ('**Output level**', minus(a['OutputVolume']) + ' dB', minus(b['OutputVolume']) + ' dB', 'Far lower than for music: see below'),
            ('**Ceiling**', minus(a['OutputMargin']) + ' dB', minus(b['OutputMargin']) + ' dB', 'No peak above this'),
            ('**Character** of the limiter', '%s of 5' % a['OutputCharacter'], '%s of 5' % b['OutputCharacter'], '1 is dark, 5 is bright'),
            ('**Pitch correction**', on[a['PitchEnabled'].lower()], on[b['PitchEnabled'].lower()], 'It is made for singers. A laser has to fall'),
            ('**Repair of clipped peaks**', on[a['ClippedPeaksEnabled'].lower()], on[b['ClippedPeaksEnabled'].lower()], 'Nothing here is clipped')]
    out = ['| Setting | Shots and other one-shots | Loops and beds | In plain words |', '|---|---|---|---|']
    return '\n'.join(out + ['| %s | %s | %s | %s |' % r for r in rows])


def block_ceiling(cat, made):
    c = made['remaster']['ceiling']
    return 'At %s dB the limiter would have to take more than 3 dB off **%d of the %d** one-shots, %.1f dB in the worst case. At %s dB it is **%d**, and %.1f dB at most.' % (
        minus(-12), c['-12']['over3'], c['files'], c['-12']['worst'], minus(-20), c['-20']['over3'], c['-20']['worst'])


def block_families(cat, made):
    out = ['| Family | Files | Changed by | Bass, treble |', '|---|---|---|---|']
    for q in made['remaster']['families']:
        bass, top = ('0.0' if abs(v) < 0.05 else minus('%+.1f' % v) for v in (q['bass'], q['top'] or 0.0))
        out.append('| %s | %d | %d %% | %s dB, %s dB |' % (q['name'], q['files'], q['left'], bass, top))
    return '\n'.join(out)


def block_pairs_list(cat, made):
    return ' \u00b7 '.join('[%s](before-after.md#%s)' % (p[3][0].lower() + p[3][1:], heading_slug(p[3])) for p in PAIRS)


def heading_slug(h):
    return re.sub(r'[^\w\- ]', '', h.lower()).replace(' ', '-')


def before_after_page(cat, made):
    out = [NOTE, '# Before and after\n', '[The sound library](README.md) \u00b7 [How they were remastered](remaster.md) \u00b7 [hear the pairs](%s#pairs)\n' % LISTEN,
           'Ten sounds as the scripts made them and as they came back from the remaster, each as a pair of WAV files (48 kHz, 24 bit) with a picture. They lie in `workshop/sounds/pairs/`. On the listening page one can switch between the two while they play.\n',
           '**Both of a pair are equally loud.** The louder one was turned down until the two measure the same, by %.1f dB at most. Otherwise the louder one would always seem to be the better one.\n' % max(max(-g for g in q['gain']) for q in made['pairs']),
           'In the pictures grey is before and orange is after. The blue line shows what changed, by pitch. All blue lines have the same scale, so one can compare them. Crest says how far the highest peak stands above the average: a sharp attack has a '
           'large one. The spectra and the numbers come from `tools/sound_compare.py`; it takes any two sound files:\n',
           '```\npython tools/sound_compare.py BEFORE.wav AFTER.wav -o compare.png\n```\n']
    for sid, k, cut, title, text in PAIRS:
        stem = 'pairs/%s__v%d' % (sid, k)
        out += ['## %s\n' % title, '`%s`, variant %d. %s\n' % (sid, k, text),
                '![%s: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](%s.png)\n' % (title, stem),
                '[before.wav](%s_%s.wav) \u00b7 [after.wav](%s_%s.wav) \u00b7 [all about this sound](%s.md#%s)\n' % (stem, PAIR_NAMES[0], stem, PAIR_NAMES[1], GROUPS[group_of(sid)][0], anchor(sid))]
    out += ['---\n', '[The sound library](README.md) \u00b7 [How they were remastered](remaster.md)']
    return '\n'.join(out) + '\n'


def listen_data(cat, made):
    """what the listening page needs beside the catalogue"""
    d = {'repo': REPO, 'strip': STRIP,
         'groups': [{'file': g[0], 'title': g[1], 'text': g[4], 'ids': grp[3]} for g, grp in zip(GROUPS, grouped(cat))],
         'recipe': {s: list(recipe(s)) for s in cat['sounds']}, 'built': {s: built(s) for s in cat['sounds']}, 'event': {s: event(s) for s in cat['sounds']}, 'pitch': {s: pitch(s) for s in cat['sounds'] if pitch(s)}, 'near': {s: NEAR[s] for s in cat['sounds'] if s in NEAR},
         'pairs': [{'id': p[0], 'variant': p[1], 'title': p[3], 'text': p[4], 'loop': q['loop'], 'seconds': q['seconds'], 'names': list(PAIR_NAMES), 'numbers': [q['before'], q['after']]} for p, q in zip(PAIRS, made['pairs'])]}
    body = json.dumps(d, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    body = re.sub(r'(?<=[}\]"\d]),"(?=[a-z.0-9]+":)', ',\n"', body)                              # a line for every entry
    return '// listen_data.js - for listen.html: the groups, the lines of the recipes, the pairs. Written by tools/make_sound_pages.py: do not edit.\nwindow.SF_LISTEN = ' + body + ';\n'


BLOCKS = {'README.md': {'counts': block_counts, 'groups': block_groups, 'recipe': block_recipe, 'layers': block_layers, 'place': block_place, 'level': block_level, 'limiter': block_limiter, 'packing': block_packing, 'mixer': block_mixer},
          'remaster.md': {'count': block_count_pn, 'settings': block_settings, 'ceiling': block_ceiling, 'families': block_families, 'pairs': block_pairs_list}}


def fill(name, text, cat, made):
    """the blocks of a page that is otherwise written by hand"""
    for key, fn in BLOCKS[name].items():
        a, b = '<!-- made: %s -->' % key, '<!-- /made -->'
        if text.count(a) != 1:
            raise SystemExit('workshop/sounds/%s must have the line %s once' % (name, a))
        i = text.index(a) + len(a)
        text = text[:i] + '\n' + fn(cat, made) + '\n' + text[text.index(b, i):]
    return text


def pages(cat, made):
    """{file: text} of everything that is written here"""
    out = {g[0] + '.md': group_page(cat, i, grp) for i, (g, grp) in enumerate(zip(GROUPS, grouped(cat)))}
    out['before-after.md'] = before_after_page(cat, made)
    out['listen_data.js'] = listen_data(cat, made)
    for name in BLOCKS:
        with open(os.path.join(HOME, name), encoding='utf-8') as f:
            out[name] = fill(name, f.read(), cat, made)
    return out


# ---------------------------------------------------------------------------------------------------------------------
# what is out of date, and drawing it
# ---------------------------------------------------------------------------------------------------------------------
def stamp(cat, sid, k=1):
    return cat['sounds'][sid]['files'][k - 1]['web_sha256'][:12]


PICTURES = {'wall': ['wall.jpg'], 'reading': ['reading.jpg'], 'story': ['laser-layers.jpg', 'laser-place.png', 'limiter.png', 'packing.png'], 'mixer': ['mixer.jpg'], 'remaster': ['pn-input.png', 'why-20.png', 'tone.png'], 'listen': ['listen.jpg']}


def stale(cat, made):
    """what to draw: a missing picture, or one drawn from a sound that has changed since"""
    drawn = made.get('drawn', {})
    todo = [s for s in cat['sounds'] if drawn.get(s) != stamp(cat, s) or not os.path.exists(os.path.join(HOME, 'spectrograms', s + '.png'))]
    out = set(todo)
    if todo:
        out.add('wall')
    if SHOT[0] in out:
        out |= {'reading', 'story', 'mixer'}
    for name, files in PICTURES.items():
        if not all(os.path.exists(picture(f)) for f in files):
            out.add(name)
    if 'pairs' not in made or not all(os.path.exists(os.path.join(HOME, 'pairs', '%s__v%d%s' % (p[0], p[1], e))) for p in PAIRS for e in ['.png'] + ['_%s.wav' % n for n in PAIR_NAMES]):
        out.add('pairs')
    return out


def draw(todo, cat, made, jobs):
    made.setdefault('shot', {})
    made.setdefault('remaster', {})
    both = os.path.isdir(os.path.join(AUDIO, 'masters_pn')) and os.path.isdir(os.path.join(AUDIO, 'masters'))
    for name in ('remaster', 'pairs'):
        if name in todo and not both:
            print('  %s: needs docs/audio/masters and docs/audio/masters_pn (the two ZIPs of the release page): left as it is' % name)
            todo = todo - {name}
    with ProcessPoolExecutor(max_workers=max(1, jobs)) as ex:
        strips = [s for s in cat['sounds'] if s in todo]
        for s, n in ex.map(draw_strip, [(s, os.path.join(HOME, 'spectrograms', s + '.png')) for s in strips]):
            made.setdefault('drawn', {})[s] = stamp(cat, s)
        if strips:
            print('  %d spectrograms' % len(strips), flush=True)
        made['drawn'] = {s: v for s, v in made.get('drawn', {}).items() if s in cat['sounds']}
        if 'wall' in todo:
            print('  wall %.0f kB' % (draw_wall(cat, ex) / 1000), flush=True)
        if 'reading' in todo:
            print('  reading %.0f kB' % (draw_reading(cat) / 1000), flush=True)
        if 'story' in todo:
            f = cat['sounds'][SHOT[0]]['files'][SHOT[1] - 1]
            made['shot']['true_peak'] = round(D.db(D.true_peak(Watch(*SHOT).out)), 1)
            sizes = [fn(cat, made) for fn in (draw_layers, draw_place, draw_limiter, draw_packing)]
            hit = list(ex.map(limited, [(s, k + 1) for s, e in cat['sounds'].items() for k in range(e['variants'])], chunksize=4))
            made['limiter'].update(files=sum(hit), of=len(hit))
            made['shot']['master'] = f['master_sha256'][:12]
            print('  story %s kB' % ', '.join('%.0f' % (n / 1000) for n in sizes), flush=True)
        if 'mixer' in todo:
            try:
                print('  mixer %.0f kB' % (draw_mixer(cat, made) / 1000), flush=True)
            except (OSError, subprocess.SubprocessError) as e:
                print('  mixer: needs node and Chrome (%s): left as it is' % e)
        if 'remaster' in todo:
            print('  remaster %s kB' % ', '.join('%.0f' % (n / 1000) for n in (draw_input(cat, made), draw_why20(cat, made, ex), draw_tone(cat, made, ex))), flush=True)
        if 'pairs' in todo:
            got = list(ex.map(draw_pair, PAIRS))
            made['pairs'] = [g[0] for g in got]
            print('  pairs: %d, %.1f MB of WAV, %.0f kB of pictures' % (len(got), sum(sum(g[0]['bytes']) for g in got) / 1e6, sum(g[1] for g in got) / 1000), flush=True)


def photo():
    """the picture of the listening page comes last: it shows the pages as they are now"""
    try:
        print('  listening page %.0f kB' % (draw_listen() / 1000), flush=True)
    except (OSError, subprocess.SubprocessError) as e:
        print('  listening page: needs node and Chrome (%s): left as it is' % e)


def limited(job):
    """does the limiter have anything to do on this file?"""
    return any(c[0] == 'limit' for c in Watch(*job).calls)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--draw', nargs='+', metavar='WHAT', default=[])
    ap.add_argument('--jobs', type=int, default=min(12, os.cpu_count() or 4))
    o = ap.parse_args()
    cat, made = catalogue(), load_made()
    old = stale(cat, made)
    if o.check:
        bad = ['%s: its picture is missing or older than the sound' % x for x in sorted(old)]
        if not bad:
            for name, text in pages(cat, made).items():
                p = os.path.join(HOME, name)
                have = open(p, encoding='utf-8', newline='').read() if os.path.exists(p) else None
                if have != text:
                    bad.append('workshop/sounds/%s: not what the catalogue and the recipes say' % name)
        for b in bad:
            print('  !! ' + b)
        print('sound pages: ' + ('up to date' if not bad else '%d out of date; run python tools/make_sound_pages.py' % len(bad)))
        sys.exit(1 if bad else 0)
    todo = set(old)
    for w in o.draw:
        names = set(PICTURES) | {'pairs'} | set(cat['sounds'])
        if w not in names and w not in ('all', 'spectrograms'):
            ap.error('%s: neither a sound nor one of: all spectrograms %s pairs' % (w, ' '.join(PICTURES)))
        todo |= names if w == 'all' else set(cat['sounds']) if w == 'spectrograms' else {w}
    if todo:
        draw(todo, cat, made, o.jobs)
        save_made(made)
    n = 0
    for name, text in pages(cat, made).items():
        p = os.path.join(HOME, name)
        if not os.path.exists(p) or open(p, encoding='utf-8', newline='').read() != text:
            with open(p, 'w', encoding='utf-8', newline='\n') as f:
                f.write(text)
            n += 1
    if 'listen' in todo:
        photo()
    print('sound pages: %d sounds on %d pages, %d files written' % (len(cat['sounds']), len(GROUPS), n))


if __name__ == '__main__':
    sys.stdout.reconfigure(errors='replace')          # (a pipe on Windows may not know every character)
    main()
