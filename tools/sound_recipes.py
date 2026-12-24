"""sound_recipes.py - one seeded generator per sound of idleStarF (phase 4), and the registry that describes them.

Every entry of REG is one sound id of docs/audio/SOUND_INVENTORY.md: what it is for, where the game triggers it, how
it is mixed, its loudness target and the quality bar a replacement must beat. Its generator takes a numpy Generator
(seeded from the id and the variant number by tools/make_sounds.py) and returns float64 samples at 48 kHz, mono (n,)
or stereo (2, n); make_sounds.py normalises, limits, measures and encodes them.

All of it is our own work (procedural synthesis): no sample of the original game or of any pack is used.

made with ❤ by idlebg.com
"""
import math

import numpy as np

from sound_dsp import (SR, ns, tline, env_points, env_decay, env_ad, fade, pad_to, place, place_wrap, white, colored,
                       velvet, smooth_noise, periodic_noise, sine, saw, square, fm, partials, chirp_exp, lp, hp, bp,
                       eq, tv_filter, dc_block, comb, stft_shape, band_gain, ping, modal_ir, resonate, grains, sat,
                       ir_space, convolve, haas, to_mono, pan, compress, wrap_loop)

REG = {}

# loudness targets per category: (mode, LUFS) - 'm' = momentary max (400 ms), 'i' = integrated (loops, beds, stings)
TARGETS = {
    'wpn': ('m', -14.0), 'enm': ('m', -15.0), 'warn': ('m', -17.0), 'imp': ('m', -16.0), 'hull': ('m', -14.0),
    'exp.s': ('m', -14.0), 'exp.m': ('m', -12.0), 'exp.l': ('m', -11.0), 'exp.xl': ('m', -10.0), 'exp.player': ('m', -10.0),
    'exp.far': ('m', -17.0), 'deb': ('m', -20.0), 'loop': ('i', -20.0), 'eng': ('i', -20.0), 'pick': ('m', -18.0),
    'event': ('m', -16.0), 'ui': ('m', -22.0), 'ui.soft': ('m', -27.0), 'sting': ('i', -18.0), 'amb': ('i', -27.0),
    'amb.quiet': ('i', -31.0), 'click': ('m', -24.0), 'small': ('m', -20.0), 'mech': ('m', -16.0), 'near': ('m', -17.0),
}
# how far a transient sound may be driven into the true-peak limiter to reach its target (dB)
DRIVE = {'exp.s': 7.0, 'exp.m': 7.0, 'exp.l': 7.0, 'exp.xl': 7.0, 'exp.player': 7.0, 'imp': 12.0, 'hull': 6.0, 'deb': 9.0,
         'small': 8.0, 'mech': 6.0, 'click': 9.0, 'near': 7.0}
TP_CEILING = -1.0


def snd(sid, group, cat, event, trigger, persp, prio, variants, ch, desc, notes, bar, loop=None, bus=None,
        pitch=None, today='-', original=None, swell=False):
    """register a generator. group = the web data file (wpn, exp, ship, ui, amb); cat = loudness category (TARGETS);
    loop = loop length in seconds (None for one-shots); pitch = how the game re-pitches it (playbackRate rule);
    swell = the sound rises on purpose (no fast-onset rule)."""
    def deco(fn):
        REG[sid] = dict(id=sid, group=group, cat=cat, event=event, trigger=trigger, persp=persp, prio=prio,
                        variants=variants, channels=ch, description=desc, design_notes=notes, quality_bar=bar,
                        loop=loop, bus=bus or ('ui' if persp == 'UI' else 'amb' if persp == 'bed' else 'sfx'),
                        pitch=pitch, today=today, original=original, swell=swell, fn=fn, generator=fn.__name__)
        return fn
    return deco


# ---------------------------------------------------------------------------------------------------------------------
# shared layers
# ---------------------------------------------------------------------------------------------------------------------
def J(rng, a):
    """jitter factor 1 +- a"""
    return 1.0 + rng.uniform(-a, a)


class Mix:
    """a buffer to lay layers into: mono (n,) or stereo (2, n)"""
    def __init__(self, dur, ch=1):
        self.ch = ch
        self.b = np.zeros((2, ns(dur))) if ch == 2 else np.zeros(ns(dur))

    def add(self, x, at=0.0, gain=1.0, pan_=None):
        if self.ch == 2 and x.ndim == 1 and pan_ is not None:
            x = pan(x, pan_) * math.sqrt(2.0)
        if self.ch == 1 and x.ndim == 2:
            x = to_mono(x)
        place(self.b, x, at, gain)
        return self

    def out(self):
        return self.b


def crack(rng, dur=0.005, hp_hz=1500.0, lp_hz=15000.0):
    n = ns(dur * 6)
    x = rng.standard_normal(n) * env_decay(n, dur * 3)
    return lp(hp(x, hp_hz, 2), lp_hz, 2)


def thump(rng, f0, f1, t60, tau=None, attack=0.002, drive=1.6):
    n = ns(t60 * 1.2)
    f = chirp_exp(f0, f1, n, tau or t60 * 0.22)
    x = sine(f, n, rng.random()) * env_ad(n, attack, t60)
    return sat(x, drive) if drive else x


def zap(rng, f0, f1, t60, ratio=1.5, i0=4.0, i1=0.3, tau=None, attack=0.0008):
    n = ns(t60 * 1.1)
    f = chirp_exp(f0, f1, n, tau or t60 / 4.0)
    idx = env_points(n, [(0, i0), (t60, i1)], 'exp')
    return fm(f, ratio, idx, n, rng.random()) * env_ad(n, attack, t60)


def noise_hit(rng, t60, lo, hi, attack=0.001, alpha=0.0):
    n = ns(t60 * 1.15)
    x = colored(rng, n, alpha) if alpha else white(rng, n)
    return bp(x, lo, hi, 2) * env_ad(n, attack, t60)


def sweep_noise(rng, t60, f0, f1, q=0.8, kind='lp', alpha=1.0, attack=0.002, tau=None):
    n = ns(t60 * 1.15)
    x = colored(rng, n, alpha) if alpha else white(rng, n)
    f = chirp_exp(f0, f1, n, tau)
    return tv_filter(x, kind, f, q) * env_ad(n, attack, t60)


def tick(rng, freqs, t60s, amps, exc=0.0006, lp_hz=12000):
    e = lp(rng.standard_normal(ns(exc)) * np.hanning(ns(exc)), lp_hz)
    return resonate(e, [f * J(rng, 0.03) for f in freqs], t60s, amps, rng=rng)


def crackle(rng, dur, d0, d1, lo, hi, tau=None):
    """electrical crackle: impulse density falling from d0 to d1 per second"""
    n = ns(dur)
    tau = tau or dur / 3
    out = np.zeros(n)
    t = 0.0
    while t < dur:
        r = d1 + (d0 - d1) * math.exp(-t / tau)
        t += rng.exponential(1.0 / max(r, 1.0))
        i = ns(t)
        if i < n:
            out[i] += rng.choice([-1, 1]) * rng.uniform(0.3, 1.0) * math.exp(-t / (dur * 0.6))
    return fade(bp(out, lo, hi, 2), 0, dur * 0.35)


def debris(rng, dur, rate0, t0=0.08, decay=None, bright=1.0, metal=0.25):
    """granular debris: rock ticks, metal pings and dirt patter landing with a falling rate"""
    decay = decay or dur / 3

    def g(rng, t):
        a = math.exp(-(t - t0) / decay) * rng.uniform(0.25, 1.0)
        k = rng.random()
        if k < metal:
            f = rng.uniform(1800, 6500) * bright
            return modal_ir([f, f * rng.uniform(1.4, 2.7)], [rng.uniform(0.05, 0.18)] * 2, [1, 0.5], 0.25, rng) * 0.35, a
        if k < 0.75:
            f = rng.uniform(900, 4500) * bright
            return modal_ir([f], [rng.uniform(0.008, 0.035)], [1], 0.05, rng), a
        m = ns(rng.uniform(0.004, 0.015))
        return lp(rng.standard_normal(m) * np.hanning(m), 3500 * bright) * 0.6, a

    return grains(rng, ns(dur), lambda t: rate0 * math.exp(-(t - t0) / decay), g, t0, dur)


def plip(rng, f0, dur=0.03, up=1.8):
    """a droplet / bubble: a short rising sine"""
    n = ns(dur * 1.5)
    f = f0 * up ** np.clip(tline(n) / dur, 0, 1)
    return sine(f, n) * env_ad(n, 0.002, dur)


def bell(rng, f, t60, ratio=3.5, i0=2.4, i1=0.05, attack=0.001):
    """glassy FM bell"""
    n = ns(t60 * 1.1)
    idx = env_points(n, [(0, i0), (t60, i1)], 'exp')
    return fm(f, ratio, idx, n, rng.random()) * env_ad(n, attack, t60)


def tone(rng, f, dur, attack=0.004, release=0.02, harm=(1.0,), lp_hz=None):
    n = ns(dur)
    x = partials(f, n, [k + 1 for k in range(len(harm))], harm, rng=rng)
    x = fade(x, attack, release)
    return lp(x, lp_hz) if lp_hz else x


IR_PRESETS = {
    'cockpit': dict(dur=0.25, t60_lo=0.14, t60_hi=0.06, predelay=0.002, build=0.004),
    'room': dict(dur=0.6, t60_lo=0.40, t60_hi=0.18, predelay=0.004, build=0.008),
    'out_s': dict(dur=1.2, t60_lo=1.0, t60_hi=0.32, predelay=0.012, build=0.03, slaps='s'),
    'out_m': dict(dur=2.2, t60_lo=1.9, t60_hi=0.55, predelay=0.018, build=0.05, slaps='m'),
    'out_l': dict(dur=3.8, t60_lo=3.2, t60_hi=0.85, predelay=0.025, build=0.08, slaps='l'),
    'hall': dict(dur=3.0, t60_lo=2.4, t60_hi=1.2, predelay=0.022, build=0.04),
    'hangar': dict(dur=2.6, t60_lo=1.9, t60_hi=0.7, predelay=0.008, build=0.02, slaps='h'),
}


def ir(rng, kind):
    p = dict(IR_PRESETS[kind])
    s = p.pop('slaps', None)
    sl = []
    if s == 's':
        sl = [(0.055 * J(rng, .2), -8, 3200, -0.4), (0.12 * J(rng, .2), -12, 2200, 0.5)]
    elif s == 'm':
        sl = [(0.08 * J(rng, .2), -5, 2600, -0.5), (0.17 * J(rng, .2), -8, 1900, 0.6), (0.31 * J(rng, .2), -11, 1300, -0.2),
              (0.52 * J(rng, .2), -15, 900, 0.4)]
    elif s == 'l':
        sl = [(0.09 * J(rng, .2), -4, 2400, -0.5), (0.19 * J(rng, .2), -6, 1800, 0.6), (0.34 * J(rng, .2), -9, 1200, -0.2),
              (0.58 * J(rng, .2), -12, 850, 0.45), (0.95 * J(rng, .2), -16, 600, -0.3), (1.4 * J(rng, .2), -20, 450, 0.1)]
    elif s == 'h':
        sl = [(0.028 * J(rng, .2), -7, 6000, 0.3), (0.061 * J(rng, .2), -9, 4500, -0.4), (0.11 * J(rng, .2), -12, 3500, 0.2)]
    return ir_space(rng, slaps=sl, **p)


def space(x, rng, kind, wet_db, mono=False):
    y = convolve(x, ir(rng, kind), wet_db)
    return to_mono(y) if mono else y


def trim(x, floor_db=-60.0, tail=0.02):
    """cut the silent end (below floor_db under the peak) and fade the last `tail` s"""
    a = np.max(np.abs(np.atleast_2d(x)), axis=0)
    thr = a.max() * 10 ** (floor_db / 20.0)
    idx = np.nonzero(a > thr)[0]
    end = min(a.shape[0], (idx[-1] + 1 + ns(tail)) if len(idx) else a.shape[0])
    return fade(x[..., :end], 0, tail)


def fold_loop(x, L_sec):
    """circular loop: everything after the loop end (tails of events, reverb) is added back onto the start"""
    L = ns(L_sec)
    y = np.array(x[..., :L], dtype=np.float64, copy=True)
    k = L
    while k < x.shape[-1]:
        m = min(L, x.shape[-1] - k)
        y[..., :m] += x[..., k:k + m]
        k += m
    return y


# ---------------------------------------------------------------------------------------------------------------------
# player weapons
# ---------------------------------------------------------------------------------------------------------------------
LASER_BAR = ('A replacement must keep a sub-2 ms onset, a clear pitch fall that reads as "energy shot" (not a '
             'whistle or a gun), survive 6 shots a second without smearing (body under 120 ms), and step up in weight '
             'from tier 1 to 3. Stereo, -14 LUFS momentary max, true peak <= -1 dBTP, 4 round-robin variants.')


def laser(rng, tier):
    j = J(rng, 0.05)
    if tier == 1:
        m = Mix(0.42, 1)
        m.add(zap(rng, 2700 * j, 540 * j, 0.16, ratio=1.41 * J(rng, .02), i0=3.6, i1=0.3, tau=0.028), 0, 0.9)
        m.add(tv_filter(saw(chirp_exp(1350 * j, 270 * j, ns(0.14), 0.035), ns(0.14)), 'lp',
                        chirp_exp(9000, 900, ns(0.14), 0.04), 1.1) * env_ad(ns(0.14), 0.001, 0.11), 0, 0.32)
        m.add(crack(rng, 0.004, 2200), 0, 0.5)
        m.add(noise_hit(rng, 0.06, 300, 3200, alpha=1), 0, 0.22)
        m.add(thump(rng, 170 * j, 64, 0.09, drive=1.4), 0, 0.32)
        x = sat(m.out(), 1.6)
        return trim(space(haas(x, rng, amount=0.22), rng, 'out_s', -17))
    if tier == 2:
        m = Mix(0.5, 1)
        m.add(zap(rng, 2050 * j, 330 * j, 0.2, ratio=1.5, i0=5.0, i1=0.4, tau=0.034), 0, 0.8)
        m.add(zap(rng, 2050 * j * 0.992, 330 * j * 0.99, 0.18, ratio=1.5, i0=4.2, i1=0.3, tau=0.036), 0.0015, 0.45)
        n = ns(0.18)
        m.add(tv_filter(saw(chirp_exp(900 * j, 150 * j, n, 0.04), n), 'lp', chirp_exp(7000, 700, n, 0.05), 1.3)
              * env_ad(n, 0.001, 0.15), 0, 0.4)
        n2 = ns(0.2)
        m.add(bp(white(rng, n2), 3000, 8000) * (0.6 + 0.4 * sine(90 * J(rng, .1), n2)) * env_ad(n2, 0.001, 0.15), 0, 0.22)
        m.add(crack(rng, 0.005, 1800), 0, 0.55)
        m.add(thump(rng, 135 * j, 48, 0.13, drive=1.8), 0, 0.5)
        x = sat(m.out(), 2.0)
        return trim(space(haas(x, rng, amount=0.28), rng, 'out_s', -15))
    m = Mix(0.7, 1)
    m.add(thump(rng, 96 * j, 34, 0.26, drive=2.4), 0, 0.75)
    z = zap(rng, 1550 * j, 220 * j, 0.24, ratio=2.01, i0=7.0, i1=0.5, tau=0.04)
    m.add(z, 0, 0.75)
    m.add(z * sine(57 * J(rng, .1), z.shape[-1]), 0.002, 0.35)
    m.add(crack(rng, 0.007, 1200), 0, 0.6)
    m.add(crackle(rng, 0.42, 380, 25, 2000, 9000), 0.02, 0.9)
    for k in range(3):
        f = 4200 * J(rng, .08) / (1 + 0.35 * k)
        m.add(ping(ns(0.25), f, 0.18, 0.12), 0.03 + 0.03 * k)
    m.add(sweep_noise(rng, 0.3, 6000, 400, 0.9, alpha=1, tau=0.06), 0, 0.3)
    x = sat(m.out(), 2.2, 0.05)
    return trim(space(haas(x, rng, amount=0.32), rng, 'out_m', -14))


for _t, _lv in ((1, '1-2'), (2, '3-4'), (3, '5-8')):
    snd('wpn.laser.%d' % _t, 'wpn', 'wpn', 'player laser, power %s' % _lv,
        'sf_player fire (shots) -> sf_main fireFx -> playLaser(%d)' % _t, '1st', 70, 4, 2,
        ['Light plasma shot: bright FM zap falling fast, a dry crack and a small recoil thump.',
         'Heavier twin-plasma shot: detuned zaps, sizzle band, deeper recoil.',
         'Heavy plasma cannon: sub punch, growling ring-modulated zap, electric crackle tail and shimmer.'][_t - 1],
        ['Layers: FM zap (inharmonic ratio for a metallic edge) with an exponential pitch fall, a band-limited saw through a '
         'closing low-pass, a 4 ms noise crack, a pitched-down sine thump, a short outdoor reflection.',
         'Two FM zaps slightly out of tune with each other, falling from about 2 kHz to 330 Hz, a band-limited saw through a '
         'closing low-pass, a sizzle band 3 - 8 kHz that flutters at 90 Hz, a 5 ms noise crack, a sine thump 135 -> 48 Hz, '
         'saturation, a short outdoor reflection.',
         'A deep sine thump 96 -> 34 Hz, an FM zap falling from about 1550 to 220 Hz, the same zap once more ring-modulated by '
         '57 Hz (the growl), a 7 ms noise crack, electric crackle 2 - 9 kHz for 0.4 s, three short pings around 4 kHz, noise '
         'through a closing low-pass, saturation, an outdoor reflection.'][_t - 1] +
        ' The game raises the pitch one semitone per laser level inside the tier (the original pitched one sample 45 -> 60 '
        'over the 8 levels).', LASER_BAR, pitch='+1 semitone per laser level above the tier base',
        today='playLaser(%d): square/saw beep %d->160 Hz' % (_t, [840, 960, 1120][_t - 1]),
        original='Laser.aiff, pitch 45..60 by power (make_sound LASER_SOUND_1..8)')(
        (lambda t: (lambda rng: laser(rng, t)))(_t))
    REG['wpn.laser.%d' % _t]['generator'] = 'laser(tier=%d)' % _t


@snd('wpn.beam.start', 'wpn', 'wpn', 'beam laser switched on', 'combat beamStart -> playLaser(3)', '1st', 80, 1, 2,
     'Beam power-up: a rising FM sweep and an air whoosh that land on the beam loop.',
     'FM 180 -> 1100 Hz with rising index, low-passed noise opening up, a crackle burst where the beam locks.',
     'Must hand over to wpn.beam.loop without a gap (the game starts the loop 0.3 s in). Under 0.6 s.',
     today='playLaser(3)', original='BeamLaser.aiff, started by start_beam_lasers')
def beam_start(rng):
    m = Mix(0.55, 1)
    n = ns(0.45)
    f = chirp_exp(180, 1100, n, 0.12)
    m.add(fm(f, 1.5, env_points(n, [(0, 1.5), (0.45, 5.5)]), n) * env_points(n, [(0, 0), (0.06, 0.6), (0.3, 1), (0.45, 0)]), 0, 0.6)
    m.add(tv_filter(colored(rng, n, 1), 'lp', chirp_exp(300, 6000, n, 0.15), 1.2) * env_points(n, [(0, 0), (0.2, 0.8), (0.45, 0)]), 0, 0.5)
    m.add(crackle(rng, 0.25, 2500, 200, 2000, 10000), 0.26, 0.8)
    m.add(thump(rng, 150, 70, 0.12), 0.28, 0.4)
    return trim(space(haas(sat(m.out(), 1.8), rng, amount=0.3), rng, 'out_s', -16))


@snd('wpn.beam.loop', 'wpn', 'loop', 'beam laser firing (held)', 'combat beamOn (state) while the beam fires', '1st',
     80, 1, 2, 'The beam itself: a humming, phasing plasma column with sizzle and sparks.',
     '110 Hz saw pair beating at 0.5 Hz, an FM layer at 440 Hz whose index wanders, a 2.5-7 kHz sizzle band with a '
     'fast random tremolo, sparse crackle. Every tone completes whole cycles in 2.0 s and the noise is cross-faded '
     'across the seam, so the loop is seamless.',
     'Seamless (seam z < 4), no audible period shorter than 2 s, steady loudness (-20 LUFS integrated), stereo.',
     loop=2.0, original='BeamLaser.aiff, looped by update_beam_lasers')
def beam_loop(rng):
    L, X = 2.0, 0.35
    n = ns(L + X)
    t = tline(n)
    hum = saw(110.0, n) + saw(110.5, n, 0.3)
    hum = lp(hum, 2400) * 0.35
    idx = 1.5 + 2.5 * periodic_noise(rng, ns(L), 3.0)
    idx = np.concatenate([idx, idx[:n - len(idx)]])
    f = fm(440.0, 1.5, idx, n) * 0.35
    sz = bp(white(rng, n), 2500, 7000) * (0.35 + 0.65 * smooth_noise(rng, n, 30.0)) * 0.3
    ck = crackle(rng, L + X, 120, 120, 2000, 9000) * 0.5
    body = hum + f
    noise = wrap_loop(sz + ck, L, X)
    tonal = body[:ns(L)]
    x = tonal + noise
    x = sat(x, 1.6)
    st = np.vstack([x, x])
    side = wrap_loop(bp(white(rng, n), 1500, 8000) * 0.08, L, X)
    st[0] += side
    st[1] -= side
    return st


@snd('wpn.beam.stop', 'wpn', 'wpn', 'beam laser switched off', 'combat beamStop (silent today)', '1st', 70, 1, 2,
     'Beam power-down: the hum falls away with a last crackle and a soft thunk.',
     'FM 1100 -> 120 Hz falling with the index, crackle, small thump.', 'Under 0.7 s, no click at the start.',
     today='-', original='stop_beam_lasers stops the BeamLaser channel')
def beam_stop(rng):
    m = Mix(0.7, 1)
    n = ns(0.5)
    m.add(fm(chirp_exp(1100, 120, n, 0.12), 1.5, env_points(n, [(0, 4), (0.5, 0.2)]), n) * env_ad(n, 0.004, 0.4), 0, 0.6)
    m.add(crackle(rng, 0.35, 900, 20, 2000, 9000), 0, 0.7)
    m.add(thump(rng, 120, 60, 0.12), 0.01, 0.3)
    return trim(space(haas(sat(m.out(), 1.5), rng, amount=0.3), rng, 'out_s', -16))


@snd('wpn.missile', 'wpn', 'wpn', 'ATG / ATA / multi missile launched', 'sf_player fire (missile) -> fireFx -> playLaser(2)',
     '1st', 75, 3, 2, 'Missile off the rail: ignition pop, a fluttering rocket roar that leaves fast, a falling whistle.',
     'Ignition thump + crack + chuff; the motor is noise through a band-pass sweeping 2.2 kHz -> 700 Hz with a '
     'combustion flutter (random AM 15-40 Hz) and a Doppler whistle 1.9 -> 1.25 kHz; outdoor reflections.',
     'Reads as a rocket leaving the ship within 0.3 s, never as an explosion; 1.2-1.8 s; 3 variants.',
     today='playLaser(2)', original='Missile.aiff, pitch 65 (make_sound MISSILE_SOUND)')
def missile(rng):
    j = J(rng, 0.06)
    m = Mix(1.7, 1)
    m.add(thump(rng, 140 * j, 45, 0.16, drive=2), 0, 0.7)
    m.add(crack(rng, 0.006, 1200), 0, 0.5)
    m.add(noise_hit(rng, 0.08, 100, 2000, alpha=1), 0, 0.5)
    n = ns(1.5)
    roar = colored(rng, n, 0.6)
    roar = tv_filter(roar, 'bp', chirp_exp(2200 * j, 700 * j, n, 0.5), 0.9)
    flutter = 0.55 + 0.45 * smooth_noise(rng, n, 28)
    env = env_points(n, [(0, 0), (0.03, 1), (0.25, 0.85), (1.5, 0.02)], 'lin') ** 1.6
    m.add(roar * flutter * env, 0.01, 0.75)
    m.add(sine(chirp_exp(1900 * j, 1250 * j, n, 0.6), n) * env * 0.1, 0.02)
    m.add(lp(colored(rng, n, 2), 260) * env_ad(n, 0.02, 0.9), 0, 0.45)
    x = sat(m.out(), 1.7)
    return trim(space(haas(x, rng, amount=0.3), rng, 'out_m', -12))


@snd('wpn.bomb', 'wpn', 'mech', 'mega bomb released', 'arsenal launch (MEGA_BOMB) (silent today)', '1st', 70, 2, 2,
     'Heavy release: a metal clunk and latch, a pneumatic puff, then a falling whistle as the bomb drops away.',
     'Modal clunk (180/460/990/1720 Hz) excited by a short noise pulse, latch click, band-passed hiss, sine whistle '
     '2.4 kHz -> 700 Hz with airflow noise following it.', 'Clunk under 0.2 s, whistle audible but under the clunk.',
     original='no sound in the original')
def bomb(rng):
    m = Mix(1.7, 1)
    m.add(tick(rng, [180, 460, 990, 1720], [0.25, 0.18, 0.1, 0.06], [1, .6, .35, .2], exc=0.002, lp_hz=4000), 0, 0.9)
    m.add(tick(rng, [3100, 5600], [0.02, 0.015], [1, .5]), 0.004, 0.4)
    m.add(noise_hit(rng, 0.15, 2000, 8000), 0.01, 0.25)
    n = ns(1.45)
    f = chirp_exp(2400 * J(rng, .05), 700, n, 0.7)
    sw = env_points(n, [(0, 0), (0.25, 0.7), (0.8, 1), (1.45, 0)])
    m.add(sine(f, n) * sw * 0.12, 0.12)
    m.add(tv_filter(white(rng, n), 'bp', f, 3.0) * sw * 0.25, 0.12)
    return trim(space(haas(m.out(), rng, amount=0.25), rng, 'out_s', -16))


@snd('wpn.mine', 'wpn', 'mech', 'mine dropped', 'arsenal launch (MINE) (silent today)', '1st', 60, 2, 2,
     'A lighter clunk, a short servo whir and two soft arming beeps.',
     'Modal clunk 240/610/1450 Hz, a saw servo through a band-pass, FM bell beeps on G6 and C7.',
     'Beeps must stay soft (10 dB under the clunk). Under 1 s.', original='no sound in the original')
def mine(rng):
    m = Mix(1.0, 1)
    m.add(tick(rng, [240, 610, 1450], [0.15, 0.1, 0.05], [1, .6, .3], exc=0.0015, lp_hz=5000), 0, 0.9)
    n = ns(0.12)
    m.add(bp(saw(chirp_exp(140, 190, n), n), 400, 2000) * fade(np.ones(n), 0.01, 0.03), 0.05, 0.25)
    m.add(bell(rng, 1568, 0.12, ratio=2.0, i0=1.2), 0.35, 0.22)
    m.add(bell(rng, 2093, 0.14, ratio=2.0, i0=1.2), 0.55, 0.22)
    return trim(space(haas(m.out(), rng, amount=0.2), rng, 'room', -14))


@snd('wpn.ecm', 'wpn', 'wpn', 'ECM fired', 'sf_player fire (ECM) -> fireFx -> playExplosion(0, 0.4)', '1st', 80, 2, 2,
     'An electronic discharge: dense crackle collapsing, a ring-modulated sweep falling through the band, a low whump '
     'and a thin whine releasing.',
     'Velvet crackle 3000 -> 50 /s, FM 2.4 kHz -> 140 Hz ring-modulated by 37 Hz, sine thump, faint rising whine, '
     'crackle grains alternating left/right.', 'Must not read as an explosion; 1-1.5 s; stereo motion.',
     today='playExplosion(0, 0.4)', original='no sound in the original')
def ecm(rng):
    m = Mix(1.5, 2)
    c = crackle(rng, 0.9, 3000, 50, 1500, 12000)
    m.add(c, 0, 0.8, pan_=-0.6)
    m.add(crackle(rng, 0.9, 3000, 50, 1500, 12000), 0.004, 0.8, pan_=0.6)
    n = ns(0.9)
    z = fm(chirp_exp(2400, 140, n, 0.25), 1.5, env_points(n, [(0, 3), (0.9, 0.3)]), n) * env_ad(n, 0.002, 0.8)
    m.add(z * sine(37, n), 0, 0.6, pan_=0)
    m.add(thump(rng, 90, 30, 0.3, drive=2), 0, 0.6, pan_=0)
    n2 = ns(0.7)
    m.add(sine(chirp_exp(4200, 6000, n2), n2) * env_ad(n2, 0.05, 0.6) * 0.08, 0.2, 1, pan_=0)
    return trim(space(m.out(), rng, 'out_m', -14))


@snd('wpn.empty', 'wpn', 'click', 'no ammunition left', 'combat click (silent today)', '1st', 50, 2, 1,
     'A dry trigger click with a muted denial buzz.', 'Modal click 2.8/5.1/7.3 kHz, low tick 380 Hz, 110 Hz square buzz.',
     'Under 0.2 s; clearly a "nothing happened" sound.', original='Click.aiff (sound_playsample SOUND_CLICK)')
def empty(rng):
    m = Mix(0.2, 1)
    m.add(tick(rng, [2800, 5100, 7300], [0.03, 0.02, 0.015], [1, .6, .4]), 0, 0.8)
    m.add(tick(rng, [380], [0.04], [1]), 0, 0.4)
    n = ns(0.05)
    m.add(lp(square(110, n), 1200) * fade(np.ones(n), 0.003, 0.02), 0.012, 0.05)
    return trim(m.out())


@snd('wpn.select', 'wpn', 'click', 'weapon selected', 'combat weaponSelected (silent today)', 'UI', 40, 3, 1,
     'A servo blip and a latch: the weapon selector turning.', 'Saw chirp 520 -> 780 Hz through a band-pass, modal latch, tiny thump.',
     'Under 0.25 s, soft; 3 variants.', original='none (the original changed weapons silently)')
def select(rng):
    m = Mix(0.25, 1)
    n = ns(0.045)
    m.add(bp(saw(chirp_exp(520 * J(rng, .06), 780 * J(rng, .06), n), n), 600, 3000) * fade(np.ones(n), 0.003, 0.015), 0, 0.3)
    m.add(tick(rng, [1900, 3400, 5600], [0.03, 0.025, 0.02], [1, .6, .3]), 0.04, 0.6)
    m.add(thump(rng, 200, 150, 0.04, drive=0), 0.04, 0.2)
    return trim(m.out())


@snd('wpn.pod.fire', 'wpn', 'small', 'wing pod fires', 'arsenal podFire (silent today)', '3D', 50, 3, 1,
     'A thin, fast laser tick from a wing pod: lighter than the ship\'s own laser.',
     'FM zap 3.4 kHz -> 1.3 kHz in 20 ms, a small crack and thump.', 'Under 0.3 s; must sit under wpn.laser.1.',
     original='none (pods fire lasers through small_fighter_lasers)')
def pod_fire(rng):
    j = J(rng, 0.06)
    m = Mix(0.3, 1)
    m.add(zap(rng, 3400 * j, 1300 * j, 0.08, ratio=2.4, i0=2.0, i1=0.2, tau=0.02), 0, 0.8)
    m.add(crack(rng, 0.003, 2500), 0, 0.4)
    m.add(thump(rng, 220, 120, 0.05, drive=0), 0, 0.25)
    return trim(space(m.out(), rng, 'out_s', -18, mono=True))


@snd('wpn.pod.ready', 'wpn', 'ui', 'wing pod attached', 'arsenal podAdded (silent today)', 'UI', 40, 1, 2,
     'A magnetic clamp and a short rising two-tone.', 'Modal clamp 150/420/880 Hz, FM blips A5 -> D6.',
     'Under 0.7 s; reads as "ready".', original='none')
def pod_ready(rng):
    m = Mix(0.7, 1)
    m.add(tick(rng, [150, 420, 880], [0.2, 0.12, 0.06], [1, .5, .25], exc=0.002, lp_hz=3000), 0, 0.7)
    m.add(bell(rng, 880, 0.2, ratio=2.0, i0=1.0), 0.15, 0.3)
    m.add(bell(rng, 1174.66, 0.3, ratio=2.0, i0=1.0), 0.27, 0.3)
    return trim(space(haas(m.out(), rng, amount=0.2), rng, 'room', -14))


# ---------------------------------------------------------------------------------------------------------------------
# enemy fire
# ---------------------------------------------------------------------------------------------------------------------
@snd('enm.gun', 'wpn', 'enm', 'ground gun fires', 'combat gunFire -> 35 % playLaser(1)', '3D', 55, 4, 1,
     'A harsh, buzzing enemy laser with a mechanical clack: lower and dirtier than the player\'s.',
     'FM 1.1 kHz -> 170 Hz with a sub-octave modulator (buzz), square layer, tanh drive 3.5, a modal clack '
     '410/1130/2390/3870 Hz, thump; short outdoor tail. Mono: the game pans and filters it by position.',
     'Recognisably hostile next to wpn.laser.*; under 0.5 s; 4 variants.', today='playLaser(1), 35 % of shots',
     original='Laser.aiff, pitch 45 (Ground_Control.c make_sound LASER_SOUND)')
def gun(rng):
    j = J(rng, 0.07)
    m = Mix(0.5, 1)
    m.add(zap(rng, 1100 * j, 170 * j, 0.17, ratio=0.5, i0=6, i1=1, tau=0.04), 0, 0.7)
    n = ns(0.12)
    m.add(lp(square(chirp_exp(550 * j, 110 * j, n, 0.04), n), 3000) * env_ad(n, 0.001, 0.1), 0, 0.35)
    m.add(tick(rng, [410, 1130, 2390, 3870], [0.05, 0.04, 0.03, 0.02], [1, .7, .5, .3], exc=0.001), 0, 0.5)
    m.add(thump(rng, 110, 55, 0.08, drive=0), 0, 0.4)
    x = sat(m.out(), 3.5, 0.08)
    return trim(space(x, rng, 'out_s', -18, mono=True))


@snd('enm.big', 'wpn', 'enm', 'big ship\'s guns fire', 'mission bigFire -> playLaser(2) when near', '3D', 55, 3, 1,
     'A deep turret cannon: heavy sub thump, a growling falling zap, a long outdoor tail.',
     'Thump 70 -> 28 Hz, FM 700 -> 110 Hz (ratio 1.33), low-passed noise body, large outdoor IR.',
     'Heavier than enm.gun, still under exp.s; 1-1.6 s.', today='playLaser(2)',
     original='Laser.aiff (make_sound LASER_SOUND at the big ship)')
def big_gun(rng):
    j = J(rng, 0.06)
    m = Mix(1.6, 1)
    m.add(thump(rng, 70 * j, 28, 0.5, drive=2), 0, 0.9)
    m.add(zap(rng, 700 * j, 110 * j, 0.45, ratio=1.33, i0=8, i1=1, tau=0.07), 0, 0.6)
    m.add(sweep_noise(rng, 0.6, 4000, 300, 0.8, alpha=1, tau=0.1), 0, 0.5)
    m.add(crack(rng, 0.006, 900), 0, 0.5)
    return trim(space(sat(m.out(), 2.2), rng, 'out_l', -9, mono=True))


@snd('enm.sam', 'wpn', 'enm', 'SAM launched', 'arsenal launch (SAM) -> playExplosion(d, 0.25)', '3D', 65, 3, 1,
     'A ground missile launch: a boom, a rocket roar, and a whistle that rises because it comes at you.',
     'Thump 90 -> 35 Hz, crack, band-passed roar with flutter, whistle 1.4 -> 1.75 kHz (Doppler of an approaching '
     'missile), outdoor IR.', 'Threatening, distinct from wpn.missile (the pitch rises, it does not fall); 1.5-2 s.',
     today='playExplosion(d, 0.25)', original='none at launch (the warning is SOUND_INCOMING)')
def sam(rng):
    j = J(rng, 0.06)
    m = Mix(2.0, 1)
    m.add(thump(rng, 90 * j, 35, 0.3, drive=2.5), 0, 0.9)
    m.add(crack(rng, 0.008, 900), 0, 0.5)
    n = ns(1.6)
    roar = tv_filter(colored(rng, n, 0.7), 'bp', chirp_exp(1200 * j, 600 * j, n, 0.6), 0.9)
    env = env_points(n, [(0, 0), (0.05, 1), (0.6, 0.7), (1.6, 0.0)]) ** 1.3
    m.add(roar * (0.55 + 0.45 * smooth_noise(rng, n, 25)) * env, 0.02, 0.8)
    m.add(sine(chirp_exp(1400 * j, 1750 * j, n), n) * env * 0.12, 0.05)
    return trim(space(sat(m.out(), 1.8), rng, 'out_m', -10, mono=True))


@snd('enm.fly', 'wpn', 'loop', 'a missile or SAM in flight', 'arsenal weapons alive (state)', '3D', 45, 1, 1,
     'Rocket motor in flight: fluttering roar and a whistle, for Doppler and distance at run time.',
     'Band-passed noise 400 Hz - 3.5 kHz with periodic flutter (35 Hz), 1500 Hz whistle with 5 Hz vibrato, '
     'low roar; tones complete whole cycles in 1.6 s, noise cross-faded across the seam.',
     'Seamless; -20 LUFS integrated; no obvious period.', loop=1.6, pitch='Doppler from the relative velocity')
def fly(rng):
    L, X = 1.6, 0.3
    n = ns(L + X)
    roar = bp(colored(rng, n, 0.5), 400, 3500) * (0.6 + 0.4 * smooth_noise(rng, n, 35))
    low = lp(colored(rng, n, 2), 300) * 0.2
    nl = ns(L)
    vib = 1500 + 12 * np.sin(2 * math.pi * 5.0 * tline(nl))
    wh = sine(vib, nl) * 0.12
    return wrap_loop(roar + low, L, X) + wh


# ---------------------------------------------------------------------------------------------------------------------
# the enemy fighters (phase 3a). They must never be taken for the player's own ship (eng.*, wpn.laser.*): rougher,
# nasal, a little out of tune
# ---------------------------------------------------------------------------------------------------------------------
@snd('enm.fighter.laser', 'wpn', 'enm', 'an enemy fighter fires its lasers', 'fighters fire (shots)', '3D', 56, 4, 1,
     'A torn, nasal bark: shorter and higher than the ground gun, without the clean "pew" of the player\'s laser.',
     'FM 1750 -> 420 Hz with ratio 0.71 (inharmonic), a second one 7 % lower for the beating, narrow pulse layer '
     '620 -> 190 Hz through a falling band-pass at 2.6 -> 0.9 kHz, 74 Hz ring in the tail, crack; dry with a short '
     'outdoor tail. Mono.', 'Told apart from enm.gun and wpn.laser.* with the eyes closed; body under 200 ms (pairs come '
     '8 times a second); 4 variants.', pitch='rate = 0.94 + 0.035 * laser level, +-3 %',
     original='LASER_SOUND_1 .. _8, pitch 45 to 60 by laser level (Laser_Control.c)')
def fighter_laser(rng):
    j = J(rng, 0.05)
    m = Mix(0.4, 1)
    z = zap(rng, 1750 * j, 420 * j, 0.21, ratio=0.71, i0=4.2, i1=0.9, tau=0.046)
    z2 = zap(rng, 1628 * j, 391 * j, 0.19, ratio=0.71, i0=3.4, i1=0.7, tau=0.048)
    m.add(z, 0, 0.7)
    m.add(z2, 0.001, 0.45)
    n = ns(0.2)
    nas = tv_filter(square(chirp_exp(620 * j, 190 * j, n, 0.05), n, pw=0.22), 'bp', chirp_exp(2600 * j, 900 * j, n, 0.07), 2.2)
    m.add(nas * env_ad(n, 0.0008, 0.17), 0, 1.0)
    m.add(z * sine(74 * J(rng, .08), z.shape[-1]), 0.012, 0.4)
    m.add(noise_hit(rng, 0.05, 1800, 7000), 0, 0.2)
    m.add(crack(rng, 0.003, 1600), 0, 0.3)
    m.add(thump(rng, 150 * j, 70, 0.06, drive=1.2), 0, 0.25)
    return trim(space(sat(m.out(), 3.2, 0.06), rng, 'out_s', -19, mono=True))


@snd('enm.fighter.engine', 'ship', 'loop', 'an enemy fighter flies near you', 'fighters alive, the nearest three (state)', '3D',
     38, 1, 1, 'A hostile jet: a hard, pulsing snarl with a sour turbine whine over a dirty exhaust.',
     'Two detuned saws (92 and 93.5 Hz) and a fifth above (138.25 Hz) through a 420 Hz - 1.5 kHz formant, pulsed at 23 Hz; '
     'a turbine pair 1830 / 1864 Hz that beats; pink exhaust 150 Hz - 3 kHz with 31 Hz flutter. Every tone completes '
     'whole cycles in 4 s, noise cross-faded.', 'Seamless; reads as a machine, not as wind; clearly not eng.whine; '
     'stays under the warnings with three at once.', loop=4.0,
     pitch='rate = 0.8 + 0.3 * thrust + 0.2 * speed, times Doppler from the distance change',
     original='Engine.aiff on the one small ship nearest the camera (Draw_Land.c ~212-222; pitch from thrust, speed and Doppler)')
def fighter_engine(rng):
    L, X = 4.0, 0.6
    n = ns(L)
    t = tline(n)
    raw = 0.5 * saw(92.0, n, 0.1) + 0.5 * saw(93.5, n, 0.6) + 0.38 * saw(138.25, n, 0.3)
    # two passes round the loop: the filters settle, the second pass is the periodic one
    two = np.concatenate([raw, raw])
    form = (bp(two, 420, 1500) * 1.2 + lp(two, 260) * 0.55)[n:]
    pulse = 0.55 + 0.45 * np.clip(np.sin(2 * math.pi * 23 * t) * 1.6, -1, 1)
    snarl = sat(form * pulse / max(1e-9, np.max(np.abs(form))) * 2.0, 2.2)
    slow = 0.88 + 0.12 * np.sin(2 * math.pi * 0.5 * t + 0.7)
    whine = (np.sin(2 * math.pi * 1830 * t) + 0.8 * np.sin(2 * math.pi * 1864 * t + 1.3) + 0.25 * np.sin(2 * math.pi * 3660 * t + 0.4)) * (0.75 + 0.25 * np.sin(2 * math.pi * 1.25 * t))
    ne = ns(L + X)
    ex = bp(colored(rng, ne, 1.0), 150, 3000) * (0.55 + 0.45 * smooth_noise(rng, ne, 31))
    return hp(np.tile(snarl * slow, 2), 110)[n:] * 0.62 + whine * 0.095 + wrap_loop(ex, L, X) * 0.16


@snd('enm.fighter.flyby', 'ship', 'enm', 'an enemy fighter tears past the camera', 'closest point within 4 cells at speed (state)',
     '3D', 57, 4, 1, 'A jet ripping past: a rising snarl, the crack of the pass, the pitch falling away behind you.',
     'Doppler written into the sound: a 1.32 -> 0.74 pitch curve (tanh around the pass at 0.32 s) on a detuned saw pair '
     'through a formant and a 1.7 kHz turbine pair, pink air band with the same curve, a turbulent low whump at the '
     'pass. Mono; the game starts it 0.32 s before the closest point and keeps it on the ship.',
     'The pass is felt, not just heard; no two in a row alike; over in 1.6 s.', swell=True,
     original='only the engine\'s Doppler (Sound_Control.c ~221-318)')
def fighter_flyby(rng):
    n = ns(1.7)
    t = tline(n)
    t0, w = 0.32, rng.uniform(0.075, 0.12)
    k = 0.29 * J(rng, 0.15)
    dop = 1.03 - k * np.tanh((t - t0) / w)
    near = 1.0 / np.sqrt(1.0 + ((t - t0) / (0.062 * J(rng, 0.2))) ** 2)
    amp = near ** np.where(t < t0, 1.35, 1.1)
    f = 96 * J(rng, 0.08) * dop
    b = saw(f, n, rng.random()) + saw(f * 1.017, n, rng.random()) + 0.6 * saw(f * 1.5, n, rng.random())
    b = tv_filter(b, 'bp', 1000 * dop * dop, 0.9) + lp(b, 300) * 0.4
    tur = sine(1720 * J(rng, 0.06) * dop, n, rng.random()) + 0.7 * sine(1772 * dop, n, rng.random())
    airn = tv_filter(colored(rng, n, 0.6), 'bp', 1900 * dop ** 2.2, 0.6) * (0.75 + 0.25 * smooth_noise(rng, n, 40))
    b = b / max(1e-9, np.max(np.abs(b)))
    airn = airn / max(1e-9, np.max(np.abs(airn)))
    x = sat(b * 1.6, 2.0) * amp * 0.6 + tur * amp * 0.16 + airn * amp ** 0.85 * 0.75
    m = Mix(1.7, 1)
    m.add(x, 0, 1.0)
    m.add(thump(rng, 78 * J(rng, .1), 34, 0.35, attack=0.03, drive=1.6), t0 - 0.03, 0.45)
    y = m.out() * env_points(ns(1.7), [(0, 0), (0.05, 1), (1.2, 1), (1.7, 0)])
    return trim(space(sat(y, 1.1), rng, 'out_m', -17, mono=True))


@snd('enm.fighter.launch', 'ship', 'enm', 'an enemy fighter takes off or is thrown from its hangar', 'fighters launch (south deck), takeoff (runway)',
     '3D', 58, 3, 1, 'A catapult and a burner: a steel clank, steam, then the engine lights and tears away upwards.',
     'Modal clank 190 / 430 / 1010 / 2250 Hz, thump 80 -> 36 Hz, steam hiss 2 - 8 kHz, ignition at 0.18 s: roar band 300 -> '
     '1500 Hz with flutter, saw pair 58 -> 128 Hz through a rising formant, turbine 700 -> 1900 Hz; outdoor IR.',
     'Says "something just left the ground over there" from 40 cells; not an explosion; 2 - 2.6 s; 3 variants.')
def fighter_launch(rng):
    j = J(rng, 0.05)
    m = Mix(2.6, 1)
    m.add(tick(rng, [190, 430, 1010, 2250], [0.35, 0.25, 0.12, 0.06], [1, .8, .5, .35], exc=0.002), 0, 0.8)
    m.add(thump(rng, 80 * j, 36, 0.28, drive=2.0), 0, 0.7)
    m.add(noise_hit(rng, 0.5, 2000, 8000, attack=0.004), 0.01, 0.22)
    n = ns(2.1)
    env = env_points(n, [(0, 0), (0.06, 1.0), (0.5, 0.85), (1.2, 0.5), (2.1, 0.0)]) ** 1.2
    roar_ = tv_filter(colored(rng, n, 0.8), 'bp', env_points(n, [(0, 320), (0.5, 900 * j), (2.1, 1500 * j)], 'exp'), 0.7)
    m.add(roar_ * (0.6 + 0.4 * smooth_noise(rng, n, 30)) * env, 0.18, 1.1)
    f = env_points(n, [(0, 58 * j), (0.8, 104 * j), (2.1, 128 * j)], 'exp')
    b = saw(f, n, rng.random()) + saw(f * 1.016, n, rng.random())
    m.add(sat(tv_filter(b, 'bp', f * 8.0, 1.0), 2.0) * env, 0.18, 0.5)
    m.add(sine(env_points(n, [(0, 700 * j), (0.9, 1600 * j), (2.1, 1900 * j)], 'exp'), n, rng.random()) * env, 0.18, 0.07)
    return trim(space(sat(m.out(), 1.7), rng, 'out_m', -11, mono=True))


@snd('enm.fighter.wreck', 'ship', 'loop', 'a burning piece of a fighter falls', 'fighter sections in the air, the nearest one (state)', '3D',
     30, 1, 1, 'A piece of hull tumbling down on fire: a wobbling howl and flapping flames.',
     'Howl 540 Hz with a 2.5 Hz tumble (+-9 %) and its third partial, air band 500 Hz - 2.4 kHz gated by the same tumble, '
     'low flame flutter at 13 Hz, sparse crackle placed circularly; tones complete whole cycles in 2.4 s.',
     'Seamless; sounds like falling even when it holds its pitch (the game lowers it with height).', loop=2.4,
     pitch='rate = 1.15 falling to 0.85 near the ground')
def fighter_wreck(rng):
    L, X = 2.4, 0.4
    n = ns(L)
    t = tline(n)
    tum = np.sin(2 * math.pi * 2.5 * t)
    ph = 2 * math.pi * 540 * t + (540 * 0.09 / 2.5) * (1 - np.cos(2 * math.pi * 2.5 * t))
    howl = (np.sin(ph) + 0.3 * np.sin(3 * ph + 0.5) + 0.15 * np.sin(2 * ph)) * (0.55 + 0.45 * tum)
    ne = ns(L + X)
    a = wrap_loop(bp(colored(rng, ne, 0.7), 500, 2400), L, X) * (0.6 + 0.4 * tum)
    fl = wrap_loop(lp(colored(rng, ne, 1.6), 420) * (0.45 + 0.55 * smooth_noise(rng, ne, 13)), L, X)
    pops = np.zeros(n)
    x = 0.0
    while x < L:
        x += rng.exponential(1 / 22.0)
        k = ns(0.008)
        place_wrap(pops, lp(rng.standard_normal(k) * env_decay(k, 0.004), 3500), x % L, rng.uniform(0.2, 0.7))
    fl = hp(np.tile(fl, 2), 110)[n:]
    return howl * 0.30 + a / np.max(np.abs(a)) * 0.42 + fl / np.max(np.abs(fl)) * 0.3 + pops * 0.18


# ---------------------------------------------------------------------------------------------------------------------
# warnings
# ---------------------------------------------------------------------------------------------------------------------
@snd('warn.incoming', 'ui', 'warn', 'incoming SAM / missile, enemy fighter launched',
     'combat samWarning, launchWarning; arsenal launch aimed at the player', 'UI', 90, 1, 1,
     'Radar warning: three fast falling chirps then a two-tone warble.',
     'FM chirps 1.8 -> 1.3 kHz (ratio 1), warble 1400/1050 Hz every 60 ms, light drive, short room.',
     'Cuts through a full mix at -17 LUFS momentary max without being shrill (centroid under 3 kHz); about 1 s.',
     original='Incoming.aiff')
def incoming(rng):
    m = Mix(1.15, 1)
    for k in range(3):
        n = ns(0.09)
        m.add(fm(chirp_exp(1800, 1300, n), 1.0, 1.2, n) * fade(np.ones(n), 0.004, 0.02), 0.12 * k, 0.6)
    for k in range(8):
        n = ns(0.06)
        f = 1400 if k % 2 == 0 else 1050
        m.add(fm(f, 1.0, 0.9, n) * fade(np.ones(n), 0.003, 0.01), 0.42 + 0.0625 * k, 0.45)
    x = sat(lp(m.out(), 6000), 1.4)
    return trim(space(x, rng, 'cockpit', -14, mono=True))


@snd('warn.lock', 'ui', 'warn', 'lock-on acquired', 'lock state: ship.target becomes set (silent today)', 'UI', 60, 1, 1,
     'Lock tone: a double tick, a quick rising chirp and a steady pure tone.',
     'Ticks, sine chirp 900 -> 1400 Hz in 40 ms, then 1400 Hz with a weak 3rd harmonic, soft release.',
     'Precise and pleasant, under 0.45 s, quieter than warn.incoming.', original='LockOn.aiff (loaded, never played)')
def lock(rng):
    m = Mix(0.45, 1)
    m.add(tick(rng, [3200, 5400], [0.01, 0.008], [1, .5]), 0, 0.3)
    m.add(tick(rng, [3200, 5400], [0.01, 0.008], [1, .5]), 0.035, 0.3)
    n = ns(0.04)
    m.add(sine(chirp_exp(900, 1400, n), n) * fade(np.ones(n), 0.003, 0), 0.06, 0.4)
    m.add(tone(rng, 1400, 0.26, 0.002, 0.08, (1.0, 0.0, 0.12)), 0.1, 0.4)
    return trim(space(m.out(), rng, 'cockpit', -16, mono=True))


@snd('warn.close', 'ui', 'warn', 'a missile is near; two higher calls: it hits within a second',
     'SF.threats, closing() in sf_audio_director.js: once for each missile at 20 cells, in a crowd only the nearest, with a pause; twice and higher when it will hit him if he flies on like this', 'UI', 62, 1, 1,
     'A dry, soft blip above the lock tone.', 'FM sine 1950 -> 1720 Hz, ratio 2 with a small index, 62 ms, soft on and off, no room.',
     'Under 0.1 s and softer than warn.lock: it comes often in a fight, so it must not tire.')
def missile_close(rng):
    n = ns(0.062)
    x = fm(chirp_exp(1950, 1720, n), 2.0, 0.35, n) * fade(np.ones(n), 0.004, 0.04)
    x += 0.10 * sine(chirp_exp(3900, 3440, n), n) * fade(np.ones(n), 0.002, 0.05)
    x = trim(lp(x, 6500))
    return pad_to(x, len(x) + ns(0.024))      # (the check of the offset reads the last 20 ms: they are the silence after it)


@snd('warn.shields', 'ui', 'loop', 'shields low or ship damaged (loop)', 'state: shields < 32 or damage (silent today)',
     'UI', 85, 1, 1, 'Cockpit alarm: two soft square pulses, F#5 then D#5, every 1.2 s.',
     'Square tones low-passed at 3 kHz, short cockpit reflections folded circularly into the loop.',
     'Seamless; urgent without masking the game; -20 LUFS integrated.', loop=1.2,
     original='Alarm.aiff, looped while shields < 32 or damage (Update_Frame.c)')
def shields(rng):
    L = 1.2
    m = Mix(1.6, 1)
    for at, f in ((0.0, 739.99), (0.3, 622.25)):
        n = ns(0.18)
        m.add(lp(square(f, n), 3000) * fade(np.ones(n), 0.008, 0.04), at, 0.5)
    x = space(m.out(), rng, 'cockpit', -12, mono=True)
    return np.roll(fold_loop(x, L), ns(0.25))      # the seam sits in the quiet gap, not on a pulse


@snd('warn.alert', 'ui', 'warn', 'defences active, flashing mission messages', 'combat defencesActive; mission message kind warn',
     'UI', 70, 1, 1, 'A two-note descending alert, E6 -> B5, with a low pulse.', 'FM bells (ratio 2) and a 110 Hz pulse.',
     'Under 0.8 s; distinct from warn.incoming.', original='Beep.aiff (message flash)')
def alert(rng):
    m = Mix(0.8, 1)
    m.add(bell(rng, 1318.5, 0.25, ratio=2.0, i0=1.6), 0, 0.5)
    m.add(bell(rng, 987.8, 0.35, ratio=2.0, i0=1.6), 0.14, 0.5)
    n = ns(0.2)
    m.add(lp(saw(110, n), 500) * env_ad(n, 0.005, 0.18), 0, 0.3)
    return trim(space(m.out(), rng, 'cockpit', -12, mono=True))


@snd('warn.pullup', 'ui', 'warn', 'ground ahead: PULL UP', 'option pullUpWarn: the ground is under 1 s ahead, repeated while it is',
     'UI', 88, 1, 1, 'A rising whoop, 430 to 1150 Hz in a third of a second, cut short.',
     'FM chirp (ratio 1) low-passed at 3.8 kHz over a saw an octave down, short cockpit reflections.',
     'Under 0.5 s, readable at two a second, no likeness to warn.incoming (falling chirps) or warn.shields (steady pulses).',
     pitch='1.12 when the ground is under 0.6 s ahead')
def pullup(rng):
    m = Mix(0.5, 1)
    n = ns(0.33)
    f = chirp_exp(430, 1150, n)
    m.add(lp(fm(f, 1.0, 1.1, n), 3800) * fade(np.ones(n), 0.004, 0.035), 0, 0.55)
    m.add(lp(saw(f * 0.5, n), 900) * fade(np.ones(n), 0.004, 0.035), 0, 0.22)
    return trim(space(sat(m.out(), 1.3), rng, 'cockpit', -14, mono=True))


# ---------------------------------------------------------------------------------------------------------------------
# cues of the gameplay options: the player's own hits and kills
# ---------------------------------------------------------------------------------------------------------------------
@snd('cue.hit', 'ui', 'click', "the player's shot hits", 'option hitDirection: SF.playerHits hit, at most 9 a second', 'UI', 45, 3, 1,
     'A dry, bright tick.', 'Modal tick at 2.6 / 4.7 / 7.1 kHz and a 34 ms sine at 1.9 kHz, light drive.',
     'Under 0.08 s; heard through laser fire without tiring; never mistaken for a menu sound.', bus='hi')
def cue_hit(rng):
    m = Mix(0.09, 1)
    m.add(tick(rng, [2600, 4700, 7100], [0.034, 0.02, 0.01], [1, .6, .35]), 0, 0.6)
    n = ns(0.05)
    m.add(sine(1900 * J(rng, 0.015), n) * env_ad(n, 0.0008, 0.034), 0, 0.4)
    return trim(sat(m.out(), 1.6))


@snd('cue.kill', 'ui', 'ui', 'the player destroys something', 'option hitDirection: SF.playerHits kill', 'UI', 65, 1, 1,
     'Two metal notes up, E6 to B6, on a short knock.', 'FM bells with a metallic ratio (1.41), 55 ms apart, a sine thump 150 to 80 Hz.',
     'Under 0.4 s; clear on top of the explosion it confirms; apart from cue.hit, ui.ok and warn.lock.', bus='hi')
def cue_kill(rng):
    m = Mix(0.4, 1)
    m.add(tick(rng, [2600, 4700], [0.02, 0.012], [1, .5]), 0, 0.35)
    m.add(bell(rng, 1318.5, 0.16, ratio=1.41, i0=1.5), 0, 0.4)
    m.add(bell(rng, 1975.5, 0.28, ratio=1.41, i0=1.3), 0.055, 0.45)
    m.add(thump(rng, 150, 80, 0.09, drive=1), 0, 0.4)
    return trim(space(m.out(), rng, 'cockpit', -16, mono=True))


# ---------------------------------------------------------------------------------------------------------------------
# impacts
# ---------------------------------------------------------------------------------------------------------------------
@snd('imp.ground', 'exp', 'imp', 'laser hits the ground', 'lasers ground -> 50 % playExplosion(d, 0.18)', '3D', 35, 4, 1,
     'A small dirt strike: crack, thump, a spray of soil and a few pebbles.',
     'Crack, thump 130 -> 48 Hz, pink noise with a closing low-pass (soil), granular pebble ticks.',
     'Under 0.7 s; readable at 6 hits a second; 4 variants.', today='playExplosion(d, 0.18), half the time',
     original='none (Bit_Control.c has the LASER_HIT_SOUND call commented out)')
def hit_ground(rng):
    m = Mix(0.7, 1)
    m.add(crack(rng, 0.004, 1200), 0, 0.6)
    m.add(thump(rng, 130 * J(rng, .1), 48, 0.15, drive=2), 0, 0.6)
    m.add(sweep_noise(rng, 0.22, 7000, 900, 0.8, alpha=1, tau=0.05), 0, 0.5)
    m.add(debris(rng, 0.45, 110, 0.03, 0.1, 1.0, 0.1), 0, 0.45)
    return trim(space(m.out(), rng, 'out_s', -16, mono=True))


@snd('imp.water', 'exp', 'imp', 'laser hits the sea', 'lasers ground over sea (silent today)', '3D', 35, 3, 1,
     'Steam and splash: a hiss, a slap of water, droplets falling back.',
     'High-passed noise with a fizz tremolo, band-passed splash, rising-sine droplets (plips), a low plunk.',
     'Clearly water; under 0.9 s.', original='none')
def hit_water(rng):
    m = Mix(0.9, 1)
    n = ns(0.45)
    m.add(hp(white(rng, n), 3000) * (0.4 + 0.6 * smooth_noise(rng, n, 60)) * env_ad(n, 0.003, 0.4), 0, 0.35)
    m.add(noise_hit(rng, 0.25, 300, 2500, attack=0.01), 0, 0.6)
    m.add(thump(rng, 180, 120, 0.1, drive=0), 0, 0.35)

    def g(rng, t):
        return plip(rng, rng.uniform(800, 1800), rng.uniform(0.012, 0.03)), math.exp(-(t - 0.08) / 0.2) * rng.uniform(.3, 1)
    m.add(grains(rng, ns(0.8), lambda t: 45, g, 0.08, 0.65), 0, 0.3)
    return trim(space(m.out(), rng, 'out_s', -16, mono=True))


@snd('imp.object', 'exp', 'imp', 'laser hits a structure', 'lasers object, destruction knock (silent today)', '3D', 40, 4, 1,
     'A hit on metal or concrete: crack, a ricochet ping, sparks.',
     'Modal ping 1.83/3.12/5.31/7.48 kHz, a falling ricochet whine 3.2 -> 1.9 kHz, crackle sparks, a concrete thud.',
     'Under 0.7 s; metallic but not a bell.', original='none')
def hit_object(rng):
    m = Mix(0.7, 1)
    m.add(crack(rng, 0.004, 1500), 0, 0.6)
    m.add(tick(rng, [1830, 3120, 5310, 7480], [0.35, 0.25, 0.15, 0.1], [1, .7, .45, .3]), 0, 0.35)
    n = ns(0.25)
    m.add(sine(chirp_exp(3200 * J(rng, .1), 1900, n), n) * env_ad(n, 0.004, 0.22), 0.01, 0.1)
    m.add(crackle(rng, 0.2, 800, 10, 4000, 12000), 0, 0.5)
    m.add(tick(rng, [210, 520], [0.08, 0.06], [1, .5], exc=0.002, lp_hz=3000), 0, 0.5)
    return trim(space(m.out(), rng, 'out_s', -16, mono=True))


@snd('imp.hull', 'exp', 'hull', 'the player is hit by a laser', 'combat laserHit (player) -> playScrape()', '1st', 80, 4, 2,
     'Shield crackle and a hull impact felt from inside: electric burst, low metal thump, rattle.',
     'Crackle 2500 -> 100 /s, a short falling zap, modal hull 85/230/470/910 Hz low-passed, rattle grains.',
     'Must read as "I am hit" at once; under 0.7 s; 4 variants.', today='playScrape()', original='none')
def hull(rng):
    m = Mix(0.7, 1)
    m.add(crackle(rng, 0.35, 2500, 100, 2000, 10000), 0, 1.3)
    m.add(zap(rng, 3000 * J(rng, .1), 800, 0.09, ratio=1.4, i0=3), 0, 0.45)
    m.add(lp(tick(rng, [85, 230, 470, 910], [0.25, 0.2, 0.12, 0.08], [1, .7, .5, .3], exc=0.005, lp_hz=2500), 2500), 0, 0.6)
    m.add(debris(rng, 0.3, 120, 0.02, 0.08, 1.3, 0.6), 0.01, 0.3)
    return trim(space(haas(sat(m.out(), 1.8), rng, amount=0.3), rng, 'cockpit', -12))


@snd('imp.missile', 'exp', 'hull', 'the player is hit by a missile', 'combat missileHit (player) -> playExplosion(0, 0.9)',
     '1st', 85, 2, 2, 'A blast right against the hull: heavy thump, a muffled fireball, metal groaning, debris rattling.',
     'Thump 70 -> 30 Hz, low-passed explosion body, two beating modes bending 140 -> 95 Hz (stress), rattle grains.',
     'Heavier than imp.hull, lighter than exp.player; about 1.5 s.', today='playExplosion(0, 0.9)', original='none')
def hit_missile(rng):
    m = Mix(1.7, 1)
    m.add(thump(rng, 70, 30, 0.45, drive=3), 0, 1.0)
    m.add(crack(rng, 0.008, 800), 0, 0.5)
    m.add(lp(sweep_noise(rng, 0.8, 6000, 250, 0.7, alpha=0.8, tau=0.12), 3500), 0, 0.7)
    n = ns(1.2)
    g = sine(chirp_exp(140, 95, n), n) + sine(chirp_exp(143, 97, n), n)
    m.add(g * env_points(n, [(0, 0), (0.15, 0.6), (0.6, 0.4), (1.2, 0)]) * 0.18, 0.1)
    m.add(debris(rng, 1.0, 90, 0.08, 0.3, 1.0, 0.5), 0, 0.4)
    return trim(space(haas(sat(m.out(), 2.0), rng, amount=0.3), rng, 'out_s', -14))


@snd('imp.thud', 'exp', 'hull', 'bounce off a hill top or the ceiling, big ship bump',
     'ship thud, combat thud, mission bigBump -> playScrape()', '1st', 75, 3, 2,
     'A heavy hull thump with a short scrape.', 'Modal hull 58/131/297/540/870 Hz, sine thump 75 -> 45 Hz, band-passed scrape.',
     'Under 0.8 s; weight without a boom.', today='playScrape()', original='Thud.aiff, pitch 70 (THUD_SOUND)')
def thud(rng):
    m = Mix(0.8, 1)
    m.add(tick(rng, [58, 131, 297, 540, 870], [0.4, 0.3, 0.2, 0.12, 0.08], [1, .8, .5, .35, .2], exc=0.008, lp_hz=2000), 0, 0.9)
    m.add(thump(rng, 75, 45, 0.25, drive=2), 0, 0.6)
    n = ns(0.2)
    m.add(bp(white(rng, n), 600, 3000) * (0.5 + 0.5 * smooth_noise(rng, n, 90)) * env_ad(n, 0.01, 0.18), 0.04, 0.25)
    return trim(space(haas(sat(m.out(), 1.6), rng, amount=0.25), rng, 'cockpit', -12))


@snd('imp.scrape', 'exp', 'hull', 'hill impact that digs (dent)', 'ship dent -> playExplosion(0, ...)', '1st', 75, 3, 2,
     'Grinding into rock: a thump, friction noise with jitter, crumbling stones.',
     'Noise through a band-pass whose centre jitters 500-1800 Hz, fast random tremolo, debris grains, thump.',
     'About 1 s; grinding, not exploding.', today='playExplosion(0, 0.25 + dmg/64)', original='Thud.aiff (Collision_Update.c)')
def scrape(rng):
    m = Mix(1.2, 1)
    m.add(thump(rng, 90, 40, 0.3, drive=2), 0, 0.7)
    n = ns(1.0)
    c = smooth_noise(rng, n, 20, 500, 1800)
    fr = tv_filter(white(rng, n), 'bp', c, 3.0) * (0.4 + 0.6 * smooth_noise(rng, n, 60))
    m.add(fr * env_points(n, [(0, 0), (0.01, 1), (0.5, 0.6), (1.0, 0)]), 0, 0.8)
    m.add(debris(rng, 1.0, 150, 0.05, 0.3, 0.8, 0.05), 0, 0.5)
    return trim(space(haas(sat(m.out(), 1.7), rng, amount=0.3), rng, 'out_s', -16))


@snd('dmg.system', 'exp', 'hull', 'a system downgraded', 'ship downgrade (silent today)', '1st', 70, 2, 2,
     'An electrical failure: a crackle, a relay, a power-down whine falling away, a short two-tone blip.',
     'Crackle burst, saw 820 -> 110 Hz low-passed and ring-modulated by 60 Hz, relay tick, sine blips 660 / 440 Hz.',
     'About 1 s; reads as damage, not as an explosion.', original='none (a MESSAGE_BIG text only)')
def system(rng):
    m = Mix(1.1, 1)
    m.add(tick(rng, [2600, 4400], [0.02, 0.015], [1, .5]), 0, 0.5)
    m.add(crackle(rng, 0.35, 1500, 50, 1500, 9000), 0, 0.7)
    n = ns(0.8)
    pd = lp(saw(chirp_exp(820, 110, n, 0.25), n), 3000) * env_ad(n, 0.005, 0.75)
    m.add(pd * (0.7 + 0.3 * sine(60, n)), 0.02, 0.45)
    m.add(tone(rng, 660, 0.07, 0.003, 0.02), 0.55, 0.2)
    m.add(tone(rng, 440, 0.09, 0.003, 0.03), 0.64, 0.2)
    return trim(space(haas(m.out(), rng, amount=0.3), rng, 'cockpit', -12))


# ---------------------------------------------------------------------------------------------------------------------
# explosions
# ---------------------------------------------------------------------------------------------------------------------
EXP = {
    's': dict(dur=1.7, thump=(125, 48, 0.28), body=(0.45, 9000, 520, 0.12), sub=0.8, deb=(0.7, 70), ir='out_s', wet=-10,
              drive=2.6, sec=0),
    'm': dict(dur=2.9, thump=(98, 38, 0.42), body=(0.8, 8000, 360, 0.18), sub=1.4, deb=(1.3, 95), ir='out_m', wet=-9,
              drive=3.0, sec=0),
    'l': dict(dur=4.6, thump=(82, 30, 0.6), body=(1.3, 7000, 250, 0.28), sub=2.4, deb=(2.2, 115), ir='out_l', wet=-8,
              drive=3.4, sec=1),
    'xl': dict(dur=7.2, thump=(66, 24, 0.9), body=(2.0, 6000, 180, 0.4), sub=3.5, deb=(3.6, 130), ir='out_l', wet=-6.5,
               drive=3.8, sec=3, groan=1),
}
EXP_BAR = ('Layered: a broadband crack under 15 ms, a pitched sub thump, a saturated body whose brightness collapses '
           'over the first 0.5 s, a long sub tail, granular debris, outdoor reflections. Must keep its weight on small '
           'speakers (energy 100-400 Hz) and its punch on big ones (40-80 Hz); no flat white-noise "hiss" decay.')


def blast(rng, P, crack_g=0.55):
    m = Mix(P['dur'], 1)
    m.add(crack(rng, 0.008, 800, 16000), 0, crack_g)
    f0, f1, t6 = P['thump']
    m.add(thump(rng, f0 * J(rng, .06), f1, t6, drive=2.2), 0, 0.9)
    t60, c0, c1, tau = P['body']
    n = ns(min(P['dur'], t60 * 1.6))
    w = colored(rng, n, 0.8)
    bloom_at = rng.uniform(0.06, 0.12)

    def gfn(T, F):
        cut = c1 + (c0 - c1) * np.exp(-T / tau)
        shape = 1.0 / np.sqrt(1.0 + (F / cut) ** 4) * band_gain(F, [(30, -6), (120, 2), (400, 3), (2000, 0), (12000, -3)])
        e = np.clip(T / 0.004, 0, 1) * np.exp(-6.9 * T / t60) * (1 + 0.6 * np.exp(-((T - bloom_at) / 0.05) ** 2))
        return shape * e
    body = stft_shape(w, gfn, 1024) * (0.65 + 0.35 * smooth_noise(rng, n, 25))
    m.add(sat(body * 2.0, P['drive'], 0.1) * 0.5, 0, 1.0)
    ns_ = ns(P['sub'] * 1.2)
    m.add(lp(colored(rng, ns_, 2), 90) * env_ad(ns_, 0.02, P['sub']), 0, 0.55)
    dd, dr = P['deb']
    m.add(debris(rng, dd, dr, 0.08, dd / 3, 1.0, 0.3), 0, 0.4)
    for k in range(P.get('sec', 0)):
        at = rng.uniform(0.3, 1.6)
        m.add(thump(rng, 110 * J(rng, .1), 45, 0.2, drive=2) * 0.6 + pad_to(crack(rng, 0.006, 1000) * 0.5, ns(0.24)), at,
              10 ** (rng.uniform(-12, -6) / 20))
        m.add(sat(sweep_noise(rng, 0.5, 6000, 400, 0.7, alpha=0.8, tau=0.1) * 1.5, 2.5) * 0.4, at, 10 ** (rng.uniform(-12, -6) / 20))
    if P.get('groan'):
        n = ns(3.0)
        g = sine(chirp_exp(165, 92, n), n) + 0.8 * sine(chirp_exp(168, 95, n), n) + 0.3 * sine(chirp_exp(331, 185, n), n)
        m.add(g * env_points(n, [(0, 0), (0.5, 0.7), (1.8, 0.5), (3.0, 0)]) * 0.16, 0.4)
    return m.out()


def explosion(rng, size, stereo=False):
    P = EXP[size]
    x = blast(rng, P)
    y = space(x, rng, P['ir'], P['wet'])
    y = compress(y, -26, 4.0, 0.004, 0.3, 8, 0)
    return trim(y if stereo else to_mono(y), -60, 0.05)


for _s, _ev, _tr, _pr, _var, _ch, _desc in (
        ('s', 'small: a missile, bomb or SAM dies, a small object', 'weaponDie, explode size 0-2 -> playExplosion(d, < 0.6)', 60, 4, 1,
         'Small blast: tight thump, quick fireball, short debris.'),
        ('m', 'medium: a building, a missile impact', 'explode, arsenal impact -> playExplosion(d, 0.6-1.1)', 70, 4, 1,
         'Building blast: deeper thump, a fireball that blooms, debris raining for a second.'),
        ('l', 'large: big buildings, a mine', 'explode big, a mega bomb shot down -> playExplosion(d, 1.1-1.7)', 80, 3, 1,
         'Large blast with a secondary burst, long sub tail, terrain echoes.'),
        ('xl', 'huge: a big ship destroyed, a mega bomb', 'mission bigShipDestroyed, arsenal impact mega -> playExplosion(d, 1.8)', 95, 2, 2,
         'A capital ship dying: three chained blasts, a metal structure groaning, a long rolling tail.')):
    snd('exp.' + _s, 'exp', 'exp.' + _s, _ev, _tr, '3D', _pr, _var, _ch, _desc,
        'blast(): crack 8 ms, sine thump %s, STFT-sculpted pink-noise body (brightness %s Hz -> %s Hz, bloom at 60-120 ms, '
        'turbulence 25 Hz, saturation), brown-noise sub tail, granular debris, %d secondary blasts, %s outdoor IR, glue '
        'compressor.' % ('%d -> %d Hz' % EXP[_s]['thump'][:2], EXP[_s]['body'][1], EXP[_s]['body'][2], EXP[_s].get('sec', 0),
                         EXP[_s]['ir']),
        EXP_BAR, today='playExplosion: filtered white noise + sine 105 -> 26 Hz',
        original='Explosion.aiff, pitch 70 (small/medium) or 50 (big/very big)')(
        (lambda s, st: (lambda rng: explosion(rng, s, st)))(_s, _ch == 2))
    REG['exp.' + _s]['generator'] = 'explosion(size=%r)' % _s


@snd('exp.player', 'exp', 'exp.player', 'the player\'s ship destroyed', 'combat playerDestroyed -> playExplosion(0, 1.6)',
     '1st', 100, 2, 2, 'Your ship tearing apart: a close blast, metal tearing, electronics dying, a secondary pop.',
     'A large blast close up, band-passed tearing noise through a comb, a falling FM "power dying" whine 1.5 kHz -> 60 Hz, '
     'a secondary blast at 0.4 s, glass-like shards.', 'The biggest moment for the player: about 4 s, stereo, never clipped.',
     today='playExplosion(0, 1.6)', original='Explosion.aiff (explode_ship)')
def exp_player(rng):
    P = dict(EXP['l'])
    P['sec'] = 0
    x = blast(rng, P)
    m = Mix(P['dur'], 1)
    m.add(x, 0, 1.0)
    n = ns(1.2)
    tear = tv_filter(white(rng, n), 'bp', chirp_exp(2000, 600, n, 0.4), 2.0)
    m.add(comb(tear, 1 / 310.0, 0.6) * env_points(n, [(0, 0), (0.05, 1), (1.2, 0)]) * 0.3, 0.02)
    n2 = ns(1.6)
    m.add(fm(chirp_exp(1500, 60, n2, 0.35), 1.5, 2.0, n2) * env_ad(n2, 0.01, 1.4) * 0.25, 0.05)
    m.add(thump(rng, 120, 45, 0.25, drive=2) * 0.6, 0.4)
    m.add(debris(rng, 1.2, 160, 0.05, 0.3, 1.6, 0.7), 0.05, 0.3)
    y = space(m.out(), rng, 'out_l', -8)
    y = compress(y, -26, 4.0, 0.004, 0.3, 8, 0)
    return trim(y, -60, 0.05)


@snd('exp.far', 'exp', 'exp.far', 'any explosion far away', 'every explosion beyond ~60 cells (layered by distance)', '3D',
     40, 3, 1, 'A distant blast: no crack, a dull boom arriving soft, rolling echoes.',
     'The blast without its crack, air absorption (low-pass 800 Hz), a wet outdoor IR, a rolling brown-noise tail.',
     'Must sound far even at full volume (centroid under 400 Hz); 3-4.5 s.', original='none (distance only changed the volume)')
def exp_far(rng):
    P = dict(EXP['m'])
    x = blast(rng, P, crack_g=0.0)
    n = ns(3.2)
    roll = lp(colored(rng, n, 2), 200) * (0.5 + 0.5 * smooth_noise(rng, n, 3)) * env_ad(n, 0.15, 3.0)
    m = Mix(4.4, 1)
    m.add(lp(x, 800, 2), 0.02, 1.0)
    m.add(roll, 0.1, 0.35)
    y = space(m.out(), rng, 'out_l', -3, mono=True)
    return trim(lp(y, 1200), -60, 0.1)


@snd('deb.bits', 'exp', 'deb', 'debris lands', 'destruction bitGround (silent today)', '3D', 25, 4, 1,
     'Chunks landing: two to five knocks and a patter of grit.', 'Clusters of modal knocks (200-600 Hz bodies) and rock ticks, grit grains.',
     'Under 0.6 s; quiet layer, never louder than imp.ground.', original='none')
def bits(rng):
    m = Mix(0.6, 1)
    for k in range(int(rng.integers(2, 6))):
        at = 0.0 if k == 0 else rng.uniform(0.02, 0.25)
        m.add(tick(rng, [rng.uniform(200, 600), rng.uniform(900, 2000)], [0.075, 0.035], [1, .5], exc=0.002, lp_hz=5000), at,
              rng.uniform(0.4, 1.0))
    m.add(debris(rng, 0.5, 90, 0.02, 0.15, 1.0, 0.15), 0, 0.5)
    return trim(m.out())


@snd('deb.collapse', 'exp', 'event', 'a section dies in a chain, a foundation collapses',
     'destruction sectionDie -> playExplosion(30, 0.8), undermined', '3D', 60, 2, 1,
     'A structure giving way: crumbling, a groan of bending metal, a final crash.',
     'Dense rock grains, brown-noise rumble with a 6 Hz tremolo, two beating modes bending 210 -> 120 Hz, a crash at 2 s.',
     'About 3 s; collapse, not explosion.', today='playExplosion(30, 0.8)', original='none')
def collapse(rng):
    m = Mix(3.2, 1)
    m.add(debris(rng, 2.6, 180, 0.0, 1.2, 0.8, 0.2), 0, 0.6)
    n = ns(2.8)
    m.add(lp(colored(rng, n, 2), 220) * (0.5 + 0.5 * smooth_noise(rng, n, 6)) * env_points(n, [(0, 0), (0.3, 1), (2.2, 0.8), (2.8, 0)]), 0, 0.7)
    n2 = ns(2.0)
    g = sine(chirp_exp(210, 120, n2), n2) + sine(chirp_exp(214, 123, n2), n2)
    m.add(g * env_points(n2, [(0, 0), (0.6, 0.5), (2.0, 0)]) * 0.15, 0.2)
    at = 1.9 + rng.uniform(-0.2, 0.2)
    m.add(thump(rng, 90, 35, 0.4, drive=2.5), at, 0.7)
    m.add(sweep_noise(rng, 0.6, 5000, 300, 0.7, alpha=1, tau=0.1), at, 0.5)
    return trim(space(m.out(), rng, 'out_m', -9, mono=True))


@snd('fire.loop', 'exp', 'loop', 'a burning wreck nearby', 'wreck fires (FX state)', '3D', 20, 1, 1,
     'Fire: a soft roar with flutter and cracking pops.', 'Brown-noise roar 80-900 Hz with slow tremolo, pink flutter band, '
     'Poisson pops through random band-passes placed circularly.', 'Seamless 4 s; no repeating pop pattern noticed in 20 s.',
     loop=4.0)
def fire(rng):
    L, X = 4.0, 0.6
    n = ns(L + X)
    roar = bp(colored(rng, n, 2), 80, 900) * (0.6 + 0.4 * smooth_noise(rng, n, 3))
    fl = bp(colored(rng, n, 1), 300, 1500) * (0.4 + 0.6 * smooth_noise(rng, n, 12)) * 0.5
    bed = wrap_loop(roar + fl, L, X)
    pops = np.zeros(ns(L))
    t = 0.0
    while t < L:
        t += rng.exponential(1 / 14.0)
        big = rng.random() < 0.15
        m = ns(0.03)
        e = rng.standard_normal(m) * env_decay(m, 0.008 if not big else 0.02)
        lo = rng.uniform(800, 2500) if not big else 300
        g = bp(e, lo, lo * 3)
        place_wrap(pops, g, t, rng.uniform(0.3, 1.0) * (2.5 if big else 1.4))
    return bed + pops


# ---------------------------------------------------------------------------------------------------------------------
# the ship
# ---------------------------------------------------------------------------------------------------------------------
@snd('eng.whine', 'ship', 'eng', 'engine turbine (thrust on)', 'updateEngine every frame: pitch with thrust and speed', '1st',
     100, 1, 1, 'The turbine: a tonal whine with blade-pass sidebands over a shaft hum.',
     '1250 Hz turbine partials (1, 2, 3) with sidebands at +-62.5 Hz (shaft rate), shaft hum 62.5 Hz and 125 Hz, a '
     'little band-passed hiss; every tone completes whole cycles in 4 s.',
     'Seamless; stays pleasant when the game pitches it 0.7x-1.6x; -20 LUFS integrated.', loop=4.0,
     pitch='rate = 0.72 + 0.55 * thrust + 0.25 * speed (clamped 0.6..1.7)', today='updateEngine: saw+triangle 48-126 Hz, low-passed',
     original='Engine.aiff, pitch bend 9*1024 + thrust<<2 + speed<<4 + Doppler')
def whine(rng):
    L, X = 4.0, 0.5
    n = ns(L)
    t = tline(n)
    x = (np.sin(2 * math.pi * 1250 * t) + 0.35 * np.sin(2 * math.pi * 2500 * t + 1.1) + 0.12 * np.sin(2 * math.pi * 3750 * t + 2.0)
         + 0.22 * np.sin(2 * math.pi * 1187.5 * t + 0.4) + 0.22 * np.sin(2 * math.pi * 1312.5 * t + 2.4)
         + 0.45 * np.sin(2 * math.pi * 62.5 * t) + 0.25 * np.sin(2 * math.pi * 125 * t + 0.7) + 0.12 * np.sin(2 * math.pi * 187.5 * t))
    x *= 0.85 + 0.15 * np.sin(2 * math.pi * 0.25 * t)
    hiss = wrap_loop(bp(white(rng, ns(L + X)), 1000, 5000) * 0.15, L, X)
    return x * 0.3 + hiss


@snd('eng.roar', 'ship', 'eng', 'engine exhaust roar (thrust on)', 'updateEngine: level with thrust', '1st', 100, 1, 1,
     'Exhaust: a broad, turbulent roar with low rumble.',
     'Pink + brown noise band-passed 60 Hz - 1.8 kHz with combustion turbulence (random AM 18 Hz and 1.5 Hz), cross-faded seam.',
     'Seamless; no audible loop period at 4 s; -20 LUFS integrated.', loop=4.0, pitch='rate = 0.85 + 0.3 * thrust',
     today='updateEngine noise layer', original='Engine.aiff')
def roar(rng):
    L, X = 4.0, 0.8
    n = ns(L + X)
    x = bp(colored(rng, n, 1.0) * 0.6 + colored(rng, n, 2.0) * 0.6, 60, 1800)
    x *= (0.7 + 0.3 * smooth_noise(rng, n, 18)) * (0.85 + 0.15 * smooth_noise(rng, n, 1.5))
    x += lp(colored(rng, n, 2), 120) * 0.5
    return wrap_loop(x, L, X)


@snd('eng.burner', 'ship', 'eng', 'full thrust layer (thrust > 870)', 'updateEngine(..., boosting)', '1st', 90, 1, 1,
     'Afterburner: a thick crackling rumble that sits under the roar.',
     'Brown noise low-passed 400 Hz, a 200 Hz - 2 kHz band with a fast 40 Hz tremolo, Poisson crackle pops placed circularly.',
     'Seamless 3 s; adds weight, not hiss.', loop=3.0, today='updateEngine boost: +pitch, +noise')
def burner(rng):
    L, X = 3.0, 0.5
    n = ns(L + X)
    x = lp(colored(rng, n, 2), 400) * 0.9 + bp(colored(rng, n, 1), 200, 2000) * (0.5 + 0.5 * smooth_noise(rng, n, 40)) * 0.5
    y = wrap_loop(x, L, X)
    pops = np.zeros(ns(L))
    t = 0.0
    while t < L:
        t += rng.exponential(1 / 60.0)
        m = ns(0.01)
        place_wrap(pops, lp(rng.standard_normal(m) * env_decay(m, 0.003), 2500), t, rng.uniform(0.2, 0.8))
    return y + pops


@snd('eng.air', 'ship', 'eng', 'air over the hull (always; the only engine sound when thrust is off)',
     'updateEngine: level and brightness with speed', '1st', 100, 1, 2,
     'Wind: gusting air with a faint whistle, wide in stereo.',
     'Pink noise band-passed 250 Hz - 4 kHz with slow gusts (0.5 Hz), a narrow resonant whistle around 950 Hz drifting, '
     'partly independent left/right, cross-faded seam.', 'Seamless 6 s; speed must be audible through it.', loop=6.0,
     pitch='rate = 0.8 + 0.5 * speed', original='Wind.aiff (engine off), pitch bend with speed')
def air(rng):
    L, X = 6.0, 1.0
    n = ns(L + X)
    com = bp(colored(rng, n, 1), 250, 4000)
    out = []
    for c in range(2):
        own = bp(colored(rng, n, 1), 250, 4000)
        g = 0.55 + 0.45 * smooth_noise(rng, n, 0.5)
        wh = tv_filter(white(rng, n), 'bp', 950 + 80 * np.sin(2 * math.pi * 0.33 * tline(n) + c), 12.0) * 0.35
        out.append(wrap_loop((0.6 * com + 0.5 * own) * g + wh * g, L, X))
    return np.vstack(out)


@snd('eng.cabin', 'ship', 'loop', 'cockpit view: cabin and avionics hum', 'view state: cockpit', '1st', 30, 1, 1,
     'Inside the cockpit: a 60 Hz electrical hum, a fan and a faint avionics whine.',
     '60 Hz with harmonics to 240 Hz, pink fan noise 150 Hz - 1.8 kHz, 3.9 kHz whine, 0.5 Hz breathing.',
     'Seamless; barely there (it is a room tone).', loop=4.0)
def cabin(rng):
    L, X = 4.0, 0.6
    n = ns(L)
    t = tline(n)
    h = (np.sin(2 * math.pi * 60 * t) + 0.5 * np.sin(2 * math.pi * 120 * t) + 0.25 * np.sin(2 * math.pi * 180 * t)
         + 0.12 * np.sin(2 * math.pi * 240 * t)) * (0.9 + 0.1 * np.sin(2 * math.pi * 0.5 * t))
    fan = wrap_loop(bp(colored(rng, n + ns(X), 1), 150, 1800), L, X)
    return h * 0.25 + fan * 0.5 + 0.02 * np.sin(2 * math.pi * 3900 * t)


@snd('eng.spray', 'ship', 'loop', 'skimming low over the sea', 'state: altitude over water under ~3 cells', '1st', 30, 1, 1,
     'Sea spray: hiss, droplet patter and a low wash.', 'High-passed noise with an 8 Hz tremolo, circular plip grains, low pink wash.',
     'Seamless 3 s.', loop=3.0)
def spray(rng):
    L, X = 3.0, 0.5
    n = ns(L + X)
    h = bp(white(rng, n), 2500, 12000) * (0.5 + 0.5 * smooth_noise(rng, n, 8))
    w = bp(colored(rng, n, 1), 200, 1000) * (0.6 + 0.4 * smooth_noise(rng, n, 0.7))
    y = wrap_loop(h * 0.5 + w * 0.6, L, X)
    d = np.zeros(ns(L))
    t = 0.0
    while t < L:
        t += rng.exponential(1 / 30.0)
        place_wrap(d, plip(rng, rng.uniform(1000, 2500), rng.uniform(0.01, 0.02)), t, rng.uniform(0.05, 0.2))
    return y + d


@snd('big.engine', 'ship', 'loop', 'the mothership\'s engines', 'mission mode: a big ship alive (state)', '3D', 60, 1, 1,
     'A capital ship passing: a massive throbbing drone with a high hum.',
     '41 Hz with 8 harmonics against a partner 1/6 Hz higher (one slow beat per loop), 0.5 Hz throb, low-passed rumble, '
     '330 Hz hum, vent hiss; whole cycles in 6 s.', 'Seamless 6 s; felt on headphones, audible on laptop speakers (harmonics).',
     loop=6.0, pitch='Doppler from the relative velocity (the original bent it by the distance change)',
     original='Engine.aiff on the nearest big ship (update_engine_sounds)')
def big_engine(rng):
    L, X = 6.0, 0.8
    n = ns(L)
    t = tline(n)
    x = np.zeros(n)
    for k in range(1, 9):
        a = 1.0 / k ** 0.9
        x += a * (np.sin(2 * math.pi * 41 * k * t + k) + 0.8 * np.sin(2 * math.pi * (41 + 1 / 6.0) * k * t + 2 * k))
    x *= 0.12 * (0.75 + 0.25 * np.sin(2 * math.pi * 0.5 * t))
    x += 0.05 * np.sin(2 * math.pi * 330 * t)
    r = wrap_loop(lp(colored(rng, n + ns(X), 2), 300) * 0.6 + bp(white(rng, n + ns(X)), 2000, 7000) * 0.04, L, X)
    return x + r


@snd('ship.respawn', 'ship', 'event', 'a new ship', 'combat respawn -> playChime(true)', 'UI', 70, 1, 2,
     'Materialising: a rising shimmer and whoosh that lock into a bright dyad.',
     'Six partials gliding up two octaves, noise band-pass rising 400 Hz -> 6 kHz, sparkle grains, D5 + A5 bloom with a soft thump.',
     'About 1.6 s; hopeful, not a fanfare.', today='playChime(true)', original='none', swell=True)
def respawn(rng):
    m = Mix(1.9, 2)
    n = ns(1.25)
    base = chirp_exp(200, 800, n)
    for k in range(1, 7):
        m.add(sine(base * k * 0.5, n) * env_points(n, [(0, 0), (1.0, 1), (1.25, 0.6)]) * (0.25 / k), 0, 1, pan_=rng.uniform(-.5, .5))
    m.add(tv_filter(colored(rng, n, 1), 'bp', chirp_exp(400, 6000, n), 1.5) * env_points(n, [(0, 0), (1.1, 1), (1.25, 0)]) * 0.4, 0, 1, pan_=0)

    def g(rng, t):
        return ping(ns(0.1), rng.uniform(5000, 10000), rng.uniform(0.02, 0.06)), t / 1.25
    m.add(grains(rng, ns(1.3), lambda t: 10 + 50 * t, g, 0.1, 1.25), 0, 0.5, pan_=0.3)
    m.add(bell(rng, 587.33, 0.7, ratio=2.0, i0=1.2), 1.2, 0.35, pan_=-0.2)
    m.add(bell(rng, 880, 0.7, ratio=2.0, i0=1.2), 1.22, 0.3, pan_=0.2)
    m.add(thump(rng, 160, 90, 0.15, drive=0), 1.2, 0.3, pan_=0)
    return trim(space(m.out(), rng, 'hall', -12))


@snd('ship.dock', 'ship', 'event', 'docking: pull-in and clamps', 'mission dock enter -> playChime(false)', '1st', 80, 1, 2,
     'Into the bay: a tractor hum rising, a servo, two heavy clamps, a pressure hiss, in a metal hangar.',
     'Saw 55 -> 70 Hz tractor, saw servo, modal clamps 95/240/515/1080 Hz with thumps, band-passed hiss, hangar IR.',
     'About 2 s; heavy and mechanical.', today='playChime(false)', original='none', swell=True)
def dock(rng):
    m = Mix(2.4, 1)
    n = ns(1.5)
    m.add(lp(saw(chirp_exp(55, 70, n), n), 600) * env_points(n, [(0, 0), (1.2, 1), (1.5, 0)]), 0, 0.4)
    n2 = ns(0.5)
    m.add(bp(saw(chirp_exp(180, 260, n2), n2), 400, 2500) * fade(np.ones(n2), 0.05, 0.1), 0.4, 0.15)
    for at in (1.1, 1.36):
        m.add(tick(rng, [95, 240, 515, 1080], [0.5, 0.35, 0.2, 0.1], [1, .7, .5, .3], exc=0.004, lp_hz=4000), at, 0.8)
        m.add(thump(rng, 100, 45, 0.2, drive=2), at, 0.5)
    m.add(noise_hit(rng, 0.6, 2000, 9000, attack=0.02), 1.45, 0.3)
    return trim(space(haas(m.out(), rng, amount=0.25), rng, 'hangar', -10))


@snd('ship.launch', 'ship', 'event', 'launch out of the bay', 'mission dock exit -> playLaser(3)', '1st', 80, 1, 2,
     'Catapult launch: a charging whine, a release bang, a roaring whoosh out of the hangar.',
     'Rising sine + saw 300 Hz -> 1.6 kHz, release thump and clunk, noise band-pass sweeping up and down (pass-by), hangar IR.',
     'About 2 s; ends outdoors (the tail thins out).', today='playLaser(3)', original='none', swell=True)
def launch(rng):
    m = Mix(2.2, 1)
    n = ns(0.5)
    f = chirp_exp(300, 1600, n)
    m.add((sine(f, n) + 0.3 * saw(f, n)) * env_points(n, [(0, 0), (0.45, 1), (0.5, 0)]) * 0.2, 0)
    m.add(thump(rng, 110, 40, 0.3, drive=2.5), 0.5, 0.8)
    m.add(crack(rng, 0.006, 1000), 0.5, 0.5)
    m.add(tick(rng, [140, 380, 820], [0.3, 0.2, 0.1], [1, .6, .3], exc=0.003), 0.5, 0.6)
    n2 = ns(1.4)
    c = np.concatenate([chirp_exp(400, 3000, n2 // 3), chirp_exp(3000, 800, n2 - n2 // 3)])
    m.add(tv_filter(colored(rng, n2, 1), 'bp', c, 1.0) * env_points(n2, [(0, 0), (0.3, 1), (1.4, 0)]), 0.5, 0.8)
    return trim(space(haas(sat(m.out(), 1.6), rng, amount=0.3), rng, 'hangar', -11))


# ---------------------------------------------------------------------------------------------------------------------
# crystals and power-ups (D major pentatonic: D E F# A B)
# ---------------------------------------------------------------------------------------------------------------------
@snd('pick.crystal', 'ui', 'pick', 'crystal picked up', 'bonus pickup -> playChime(true)', 'UI', 65, 4, 2,
     'A crystalline chime with a sparkle: glass, not coins.',
     'FM bell on A5 (ratio 3.5 = glassy), soft octave, high sparkle grains spread in stereo, a tiny low pop, small hall.',
     'Under 1 s; pleasant at 3 pickups a second; the game pitches it per crystal colour along the pentatonic scale.',
     pitch='colour 0..7 -> D major pentatonic steps from A5', today='playChime(true): triangle arpeggio',
     original='PickUp.aiff')
def crystal(rng):
    m = Mix(1.0, 2)
    m.add(bell(rng, 880 * J(rng, .005), 0.7, ratio=3.5, i0=2.5), 0, 0.5, pan_=0)
    m.add(ping(ns(0.5), 1760, 0.4, 0.15), 0.005, 1, pan_=0)

    def g(rng, t):
        return ping(ns(0.08), rng.uniform(5000, 10000), rng.uniform(0.02, 0.06)), 1.0 - t / 0.3
    for p in (-0.6, 0.6):
        m.add(grains(rng, ns(0.35), lambda t: 50, g, 0, 0.28), 0.01, 0.25, pan_=p)
    m.add(thump(rng, 300, 200, 0.05, drive=0), 0, 0.12, pan_=0)
    return trim(space(m.out(), rng, 'hall', -15))


@snd('pick.award', 'ui', 'pick', 'a recipe completed, power-up awarded', 'bonus rack award, mission message award -> playChime(true)',
     'UI', 70, 2, 2, 'A rising arpeggio of glass bells over a sub swell.',
     'FM bells D6 F#6 A6 D7 at 70 ms steps, D3 sub swell, high shimmer, hall.', 'About 1.5 s; rewarding.',
     today='playChime(true)')
def award(rng):
    m = Mix(1.8, 2)
    for k, f in enumerate((1174.66, 1479.98, 1760.0, 2349.3)):
        m.add(bell(rng, f, 0.9, ratio=2.0, i0=1.5), 0.07 * k, 0.3, pan_=-0.4 + 0.27 * k)
    n = ns(1.2)
    m.add(sine(146.83, ns(0.8)) * env_points(ns(0.8), [(0, 0), (0.2, 1), (0.8, 0)]) * 0.15, 0, 1, pan_=0)
    m.add(hp(colored(rng, n, 1), 6000) * env_points(n, [(0, 0), (0.3, 1), (1.2, 0)]) * 0.08, 0.05, 1, pan_=0)
    return trim(space(m.out(), rng, 'hall', -11))


@snd('pick.trap', 'ui', 'pick', 'a trap recipe (downgrade)', 'bonus message kind trap (silent today)', 'UI', 70, 1, 2,
     'A sour descending tritone of glass and a low buzz.', 'FM bells B5 -> F5 (ratio 1.414), square 73 Hz low-passed with wobble.',
     'About 1.2 s; clearly bad news, not an alarm.')
def trap(rng):
    m = Mix(1.3, 2)
    m.add(bell(rng, 987.77, 0.6, ratio=1.414, i0=2.0), 0, 0.35, pan_=-0.2)
    m.add(bell(rng, 698.46, 0.8, ratio=1.414, i0=2.0), 0.15, 0.35, pan_=0.2)
    n = ns(0.8)
    m.add(lp(square(73.4 * (1 + 0.02 * sine(6, n)), n), 600) * env_points(n, [(0, 0), (0.1, 1), (0.8, 0)]) * 0.3, 0.1, 1, pan_=0)
    return trim(space(m.out(), rng, 'room', -12))


@snd('pick.chute', 'ui', 'pick', 'a parachute crate dropped', 'bonus parachuteDrop -> playChime(false)', '3D', 50, 1, 1,
     'Cloth flapping open and a soft beacon blip.', 'Band-passed noise with an 18 Hz flutter, two E6 blips.',
     'About 1 s.', today='playChime(false)')
def chute(rng):
    m = Mix(1.0, 1)
    n = ns(0.6)
    m.add(bp(white(rng, n), 200, 2000) * (0.4 + 0.6 * smooth_noise(rng, n, 18)) * env_points(n, [(0, 0), (0.05, 1), (0.6, 0)]), 0, 0.6)
    m.add(tone(rng, 1318.5, 0.06), 0.5, 0.25)
    m.add(tone(rng, 1318.5, 0.06), 0.75, 0.25)
    return trim(space(m.out(), rng, 'out_s', -16, mono=True))


@snd('pick.fountain', 'ui', 'pick', 'crystal fountain', 'bonus fountain (silent today)', 'UI', 50, 1, 2,
     'A cascade of glass sparkles climbing the scale.', 'Grains of pentatonic glass pings rising over 1.6 s, noise shimmer.',
     'About 1.8 s; magical, light.')
def fountain(rng):
    m = Mix(2.0, 2)
    notes = [1174.66, 1318.5, 1480.0, 1760.0, 1975.5, 2349.3, 2637.0, 2960.0, 3520.0]
    t = 0.0
    while t < 1.6:
        t += rng.exponential(1 / 22.0)
        k = min(len(notes) - 1, int(t / 1.6 * len(notes) + rng.integers(-1, 2)))
        m.add(bell(rng, notes[max(0, k)], 0.4, ratio=3.5, i0=1.5), t, 0.15, pan_=rng.uniform(-0.8, 0.8))
    n = ns(1.6)
    m.add(hp(colored(rng, n, 1), 7000) * env_points(n, [(0, 0), (0.8, 1), (1.6, 0)]) * 0.06, 0, 1, pan_=0)
    return trim(space(m.out(), rng, 'hall', -12))


@snd('pick.life', 'ui', 'pick', 'extra life', 'combat extraLife (silent today)', 'UI', 70, 1, 2,
     'A warm major chord blooming with a bell on top.', 'D5 F#5 A5 D6 sines detuned in pairs, 80 ms attack, D7 bell, sub.',
     'About 1.6 s; warm.')
def life(rng):
    m = Mix(1.8, 2)
    n = ns(1.5)
    for f, p in ((587.33, -0.5), (739.99, 0.5), (880.0, -0.2), (1174.66, 0.2)):
        m.add((sine(f, n) + sine(f * 1.003, n)) * env_ad(n, 0.08, 1.2) * 0.12, 0, 1, pan_=p)
    m.add(bell(rng, 2349.3, 0.8, ratio=2.0, i0=1.0), 0.1, 0.2, pan_=0)
    m.add(sine(73.4, n) * env_ad(n, 0.05, 0.8) * 0.2, 0, 1, pan_=0)
    return trim(space(m.out(), rng, 'hall', -12))


# ---------------------------------------------------------------------------------------------------------------------
# mission and interface
# ---------------------------------------------------------------------------------------------------------------------
@snd('ui.msg', 'ui', 'ui.soft', 'message types out', 'mission and combat messages (silent today)', 'UI', 30, 3, 1,
     'A teletype tick: a tiny click and a short soft blip.', 'High-passed click and a 15 ms sine blip near D7.',
     'Under 0.08 s; repeats per word without fatigue.', original='Beep.aiff per character (SF_Message.c)')
def msg(rng):
    m = Mix(0.08, 1)
    m.add(hp(crack(rng, 0.001, 2000), 2000), 0, 0.4)
    n = ns(0.015)
    m.add(sine(2349.3 * J(rng, 0.02), n) * fade(np.ones(n), 0.001, 0.01), 0.002, 0.3)
    return trim(m.out())


@snd('ui.objective', 'ui', 'ui', 'objective done', 'mission message kind done -> playChime(true)', 'UI', 70, 1, 2,
     'A clean rising confirmation, A5 -> D6.', 'FM bells (ratio 2) and a soft sub, small hall.', 'Under 1 s.', today='playChime(true)')
def objective(rng):
    m = Mix(1.1, 2)
    m.add(bell(rng, 880, 0.5, ratio=2.0, i0=1.3), 0, 0.4, pan_=-0.2)
    m.add(bell(rng, 1174.66, 0.7, ratio=2.0, i0=1.3), 0.1, 0.4, pan_=0.2)
    n = ns(0.4)
    m.add(sine(146.83, n) * env_ad(n, 0.02, 0.35) * 0.3, 0, 1, pan_=0)
    return trim(space(m.out(), rng, 'hall', -14))


@snd('ui.timer', 'ui', 'click', 'mission timer, last seconds', 'mission timer (silent today)', 'UI', 50, 1, 1,
     'A dry woodblock tick.', 'Modal 1.15/2.9/4.3 kHz with a low tick.', 'Under 0.3 s.')
def timer(rng):
    m = Mix(0.3, 1)
    m.add(tick(rng, [1150, 2900, 4300], [0.08, 0.04, 0.02], [1, .5, .3]), 0, 0.8)
    m.add(tick(rng, [300], [0.04], [1]), 0, 0.3)
    return trim(m.out())


@snd('ui.complete', 'ui', 'sting', 'mission completed', 'combat missionCompleted (silent today)', 'UI', 95, 1, 2,
     'A short victory sting (not music): a low boom, bright bells and a D major swell that rings out.',
     'Thump 60 -> 40 Hz, detuned saw pad D4 F#4 A4 E5 low-passed at 2.5 kHz with 0.3 s attack, bells D6 + A6, hall 3 s.',
     'About 4 s; triumphant but short; -18 LUFS integrated.')
def complete(rng):
    m = Mix(4.2, 2)
    m.add(thump(rng, 60, 40, 0.6, drive=1.5), 0, 0.6, pan_=0)
    n = ns(3.0)
    for k, f in enumerate((293.66, 369.99, 440.0, 659.26)):
        pad = lp(saw(f, n) + saw(f * 1.004, n, 0.3), 2500) * env_ad(n, 0.3, 2.6) * 0.08
        m.add(pad, 0.05, 1, pan_=-0.6 + 0.4 * k)
    m.add(bell(rng, 1174.66, 1.6, ratio=2.0, i0=1.5), 0.25, 0.25, pan_=-0.3)
    m.add(bell(rng, 1760.0, 1.6, ratio=2.0, i0=1.5), 0.3, 0.22, pan_=0.3)
    return trim(space(m.out(), rng, 'hall', -8))


@snd('ui.failed', 'ui', 'sting', 'mission failed, game over', 'combat missionFailed, gameOver (silent today)', 'UI', 95, 1, 2,
     'A dark sting: a low hit, a metallic ring and a minor drone sinking.',
     'Thump 55 -> 30 Hz, modal ring, saws D2 + A#2 low-passed at 400 Hz gliding down 2 semitones, low FM bell D3.',
     'About 4 s; heavy, not comic.')
def failed(rng):
    m = Mix(4.2, 2)
    m.add(thump(rng, 55, 30, 0.8, drive=2), 0, 0.8, pan_=0)
    m.add(tick(rng, [110, 263, 470, 790], [1.2, 0.8, 0.5, 0.3], [1, .6, .4, .3], exc=0.004, lp_hz=3000), 0, 0.3, pan_=0)
    n = ns(3.6)
    gl = 2 ** (-2 * np.clip(tline(n) / 3.0, 0, 1) / 12)
    for f, p in ((73.42, -0.4), (116.54, 0.4)):
        m.add(lp(saw(f * gl, n) + saw(f * gl * 1.005, n, 0.2), 400) * env_ad(n, 0.2, 3.2) * 0.15, 0.05, 1, pan_=p)
    m.add(bell(rng, 146.83, 2.0, ratio=1.4, i0=2.0), 0.02, 0.25, pan_=0)
    return trim(space(m.out(), rng, 'hall', -9))


@snd('ui.map.open', 'ui', 'ui', 'tactical map opened', 'key M -> playChime(false)', 'UI', 40, 1, 1,
     'A digital panel opening: a quick rising sweep and two blips.', 'Noise band-pass 800 Hz -> 5 kHz, blips D6 then A6, click.',
     'Under 0.4 s.', today='playChime(false)')
def map_open(rng):
    m = Mix(0.4, 1)
    n = ns(0.2)
    m.add(tv_filter(white(rng, n), 'bp', chirp_exp(800, 5000, n), 2.0) * fade(np.ones(n), 0.02, 0.08), 0, 0.3)
    m.add(tone(rng, 1174.66, 0.04), 0.12, 0.25)
    m.add(tone(rng, 1760.0, 0.05), 0.17, 0.25)
    m.add(tick(rng, [3000], [0.01], [1]), 0, 0.2)
    return trim(m.out())


@snd('ui.map.close', 'ui', 'ui', 'tactical map closed', 'key M -> playChime(false)', 'UI', 40, 1, 1,
     'The panel closing: a falling sweep and two blips down.', 'Noise band-pass 5 kHz -> 800 Hz, blips A6 then D6.',
     'Under 0.4 s.', today='playChime(false)')
def map_close(rng):
    m = Mix(0.4, 1)
    n = ns(0.2)
    m.add(tv_filter(white(rng, n), 'bp', chirp_exp(5000, 800, n), 2.0) * fade(np.ones(n), 0.02, 0.08), 0, 0.3)
    m.add(tone(rng, 1760.0, 0.04), 0.05, 0.25)
    m.add(tone(rng, 1174.66, 0.05), 0.1, 0.25)
    return trim(m.out())


@snd('ui.move', 'ui', 'ui.soft', 'menu focus moves', '#sf-front focus (silent today)', 'UI', 30, 3, 1,
     'A soft glass tick.', 'A6 sine with a 50 ms decay and a tiny click.', 'Under 0.08 s; never tiring.')
def ui_move(rng):
    m = Mix(0.09, 1)
    n = ns(0.08)
    m.add(sine(1760 * J(rng, 0.01), n) * env_ad(n, 0.001, 0.05), 0, 0.5)
    m.add(hp(crack(rng, 0.001, 3000), 3000), 0, 0.15)
    return trim(m.out())


@snd('ui.ok', 'ui', 'ui', 'menu accept', '#sf-front act (silent today)', 'UI', 40, 1, 1,
     'A confident confirm: a D6 + A6 glass dyad, a soft low thump, a breath of air.',
     'FM bells 40 ms apart, sine thump 180 -> 120 Hz, band-passed air.', 'Under 0.4 s.',
     original='Click.aiff (menu select)')
def ui_ok(rng):
    m = Mix(0.4, 1)
    m.add(bell(rng, 1174.66, 0.3, ratio=2.0, i0=1.2), 0, 0.35)
    m.add(bell(rng, 1760, 0.3, ratio=2.0, i0=1.2), 0.04, 0.3)
    m.add(thump(rng, 180, 120, 0.08, drive=0), 0, 0.3)
    m.add(noise_hit(rng, 0.12, 1000, 6000, attack=0.02), 0, 0.08)
    return trim(space(m.out(), rng, 'room', -16, mono=True))


@snd('ui.back', 'ui', 'ui', 'menu back', '#sf-front goBack (silent today)', 'UI', 40, 1, 1,
     'A softer step down: A6 -> D6 with a low thump.', 'FM bells and a sine thump.', 'Under 0.35 s; quieter than ui.ok.')
def ui_back(rng):
    m = Mix(0.35, 1)
    m.add(bell(rng, 1760, 0.2, ratio=2.0, i0=1.0), 0, 0.28)
    m.add(bell(rng, 1174.66, 0.25, ratio=2.0, i0=1.0), 0.05, 0.28)
    m.add(thump(rng, 160, 110, 0.06, drive=0), 0.03, 0.25)
    return trim(space(m.out(), rng, 'room', -16, mono=True))


@snd('ui.toggle', 'ui', 'click', 'option changed', '#sf-front option (silent today)', 'UI', 40, 1, 1,
     'A switch: a click and a short E6 tone.', 'Modal click 2.2/4.1 kHz and a 40 ms tone.', 'Under 0.2 s.',
     original='Beep.aiff (option change)')
def ui_toggle(rng):
    m = Mix(0.2, 1)
    m.add(tick(rng, [2200, 4100], [0.02, 0.015], [1, .5]), 0, 0.6)
    m.add(tone(rng, 1318.5, 0.04), 0.01, 0.25)
    return trim(m.out())


@snd('ui.pause.in', 'ui', 'ui', 'pause on', 'pause screen shown (silent today)', 'UI', 50, 1, 1,
     'The world dropping away: a falling filtered whoosh and a low tone.', 'Noise band-pass 3 kHz -> 300 Hz, D4 swell.',
     'Under 0.6 s.')
def pause_in(rng):
    m = Mix(0.6, 1)
    n = ns(0.45)
    m.add(tv_filter(colored(rng, n, 1), 'bp', chirp_exp(3000, 300, n), 1.5) * env_points(n, [(0, 0), (0.05, 1), (0.45, 0)]), 0, 0.5)
    m.add(sine(293.66, n) * env_points(n, [(0, 0), (0.1, 1), (0.45, 0)]) * 0.15, 0)
    return trim(m.out())


@snd('ui.pause.out', 'ui', 'ui', 'pause off', 'pause screen closed (silent today)', 'UI', 50, 1, 1,
     'The world coming back: a rising whoosh.', 'Noise band-pass 300 Hz -> 3 kHz, A4 swell.', 'Under 0.6 s.', swell=True)
def pause_out(rng):
    m = Mix(0.6, 1)
    n = ns(0.45)
    m.add(tv_filter(colored(rng, n, 1), 'bp', chirp_exp(300, 3000, n), 1.5) * env_points(n, [(0, 0), (0.4, 1), (0.45, 0)]), 0, 0.5)
    m.add(sine(440, n) * env_points(n, [(0, 0), (0.35, 1), (0.45, 0)]) * 0.12, 0)
    return trim(m.out())


@snd('ui.ready', 'ui', 'ui', 'map loaded', 'sf_main loadMap end -> playChime(false)', 'UI', 40, 1, 2,
     'Ready: a soft rising glide, a shimmer and a bell.', 'Sine glide D5 -> A5, high shimmer, A6 bell, hall.',
     'Under 1 s; calm.', today='playChime(false)', swell=True)
def ready(rng):
    m = Mix(1.0, 2)
    n = ns(0.4)
    m.add(sine(chirp_exp(587.33, 880, n), n) * env_points(n, [(0, 0), (0.3, 1), (0.4, 0)]) * 0.15, 0, 1, pan_=0)
    n2 = ns(0.8)
    m.add(hp(colored(rng, n2, 1), 6000) * env_points(n2, [(0, 0), (0.35, 1), (0.8, 0)]) ** 2 * 0.05, 0, 1, pan_=0)
    m.add(bell(rng, 1760, 0.6, ratio=2.0, i0=1.0), 0.38, 0.25, pan_=0.1)
    return trim(space(m.out(), rng, 'hall', -13))


@snd('ui.launch', 'ui', 'event', 'mission launched from the briefing', 'briefing LAUNCH (silent today)', 'UI', 60, 1, 2,
     'Go: a deep whoosh building, a rising tone and a boom.', 'Noise band-pass 150 Hz -> 2.5 kHz with crescendo, rising sine, '
     'thump 70 -> 35 Hz at 1.3 s, hall.', 'About 2 s; energetic.', swell=True)
def ui_launch(rng):
    m = Mix(2.4, 2)
    n = ns(1.3)
    m.add(tv_filter(colored(rng, n, 1), 'bp', chirp_exp(150, 2500, n), 1.2) * env_points(n, [(0, 0), (1.25, 1), (1.3, 0)]) ** 1.5 * 0.6, 0, 1, pan_=0)
    m.add(sine(chirp_exp(220, 880, n), n) * env_points(n, [(0, 0), (1.25, 1), (1.3, 0)]) * 0.1, 0, 1, pan_=0)
    m.add(thump(rng, 70, 35, 0.5, drive=2), 1.3, 0.8, pan_=0)
    m.add(crack(rng, 0.006, 1000), 1.3, 0.4, pan_=0)
    return trim(space(m.out(), rng, 'hall', -10))


# ---------------------------------------------------------------------------------------------------------------------
# answers (run of 2026-12-22): what the game says back to the pilot. All invented, none has an original
# ---------------------------------------------------------------------------------------------------------------------
@snd('enm.near', 'wpn', 'near', 'an enemy shot passes close to the ship', 'SF aim events: near (a laser or gun shot within about a cell)', '3D', 58, 4, 1,
     'A shot tearing past: a crack, a zing that falls away behind you.',
     'Pass at 45 ms: noise crack 2 - 9 kHz, FM zing 2.7 -> 0.8 kHz along a tanh, air band with a 1/r envelope, short outdoor tail.',
     'One flinches; over in 0.4 s; from the right side; never mistaken for a hit (no low thump) or for the own laser.', swell=True)
def near_shot(rng):
    n = ns(0.5)
    t = tline(n)
    t0, w = 0.045, 0.018 * J(rng, 0.25)
    j = J(rng, 0.09)
    fall = 0.5 - 0.5 * np.tanh((t - t0) / w)                        # 1 before the pass, 0 after it
    near = 1.0 / np.sqrt(1.0 + ((t - t0) / (0.02 * J(rng, 0.2))) ** 2)
    f = (820 + 1900 * fall) * j
    zing = fm(f, 1.37 * J(rng, 0.03), 2.6 * near + 0.3, n, rng.random()) * near ** 1.1
    airn = tv_filter(white(rng, n), 'bp', (1300 + 4200 * fall) * j, 0.8) * near ** 0.8
    m = Mix(0.6, 1)
    m.add(zing, 0, 0.42)
    m.add(airn, 0, 0.75)
    m.add(crack(rng, 0.004, 2200), t0 - 0.002, 0.8)
    m.add(crackle(rng, 0.18, 260, 20, 3000, 9000), t0, 0.35)
    return trim(space(sat(m.out(), 1.5) * env_points(ns(0.6), [(0, 0), (0.012, 1), (0.35, 0.8), (0.6, 0)]), rng, 'out_s', -17, mono=True))


@snd('enm.near.missile', 'wpn', 'near', 'a missile rushes past without hitting', 'SF aim events: near with a missile', '3D', 66, 2, 1,
     'A rocket motor howling past the canopy.',
     'Fly-by curve (tanh, pass at 0.22 s) on a torn roar 300 - 2400 Hz and a 520 Hz growl, low whump at the pass, outdoor tail.',
     'Bigger and lower than enm.near, 1.2 s; the relief comes after it.', swell=True)
def near_missile(rng):
    n = ns(1.3)
    t = tline(n)
    t0, w = 0.22, 0.06 * J(rng, 0.2)
    dop = 1.0 - 0.34 * np.tanh((t - t0) / w)
    near = 1.0 / np.sqrt(1.0 + ((t - t0) / (0.05 * J(rng, 0.2))) ** 2)
    ro = tv_filter(colored(rng, n, 0.7), 'bp', 950 * dop ** 2 * J(rng, 0.08), 0.6) * (0.55 + 0.45 * smooth_noise(rng, n, 55))
    gr = tv_filter(saw(130 * dop * J(rng, 0.06), n, rng.random()) + saw(131.7 * dop, n, rng.random()), 'bp', 520 * dop, 1.0)
    m = Mix(1.4, 1)
    m.add(ro / np.max(np.abs(ro)) * near ** 0.9, 0, 1.0)
    m.add(gr / np.max(np.abs(gr)) * near ** 1.1, 0, 0.45)
    m.add(thump(rng, 88, 36, 0.3, attack=0.02, drive=2), t0 - 0.02, 0.6)
    return trim(space(sat(m.out(), 1.8) * env_points(ns(1.4), [(0, 0), (0.04, 1), (1.0, 0.9), (1.4, 0)]), rng, 'out_m', -15, mono=True))


@snd('cue.evade', 'ui', 'ui', 'a missile has lost you', 'SF aim events: lost', 'UI', 62, 1, 1,
     'The warning lets go: three soft notes stepping down, a breath out.', 'Sine-like bells E6 C#6 A5, 75 ms apart, a falling air sweep.',
     'Relief in half a second; the opposite of warn.incoming.', bus='hi')
def cue_evade(rng):
    m = Mix(0.7, 1)
    for k, f in enumerate((1318.5, 1108.7, 880.0)):
        m.add(bell(rng, f, 0.3, ratio=2.0, i0=0.8, attack=0.004), 0.075 * k, 0.4 - 0.06 * k)
    n = ns(0.45)
    m.add(tv_filter(white(rng, n), 'bp', chirp_exp(3200, 600, n), 1.2) * env_points(n, [(0, 0), (0.05, 1), (0.45, 0)]), 0.02, 0.12)
    return trim(space(m.out(), rng, 'cockpit', -14, mono=True))


@snd('cue.target', 'ui', 'click', 'a target chosen by hand', 'key NEXT TARGET (cycleTarget)', 'UI', 44, 1, 1,
     'A small precise double tick with a tone.', 'Modal ticks at 3.1 / 5.2 kHz, sines G6 then C7, 30 ms each.', 'Under 0.12 s; lighter than warn.lock.', bus='hi')
def cue_target(rng):
    m = Mix(0.14, 1)
    m.add(tick(rng, [3100, 5200], [0.012, 0.008], [1, .5]), 0, 0.45)
    m.add(tone(rng, 1568.0, 0.03, 0.002, 0.012), 0.004, 0.26)
    m.add(tone(rng, 2093.0, 0.04, 0.002, 0.02), 0.045, 0.26)
    return trim(m.out())


@snd('pick.level', 'ui', 'pick', 'a system goes up a level', 'SF aim events: level (laser, shield, engine, control)', 'UI', 72, 1, 2,
     'Power flowing in: a charge that climbs, locks with a glass note.',
     'Saw pair A2 -> A4 through a rising band-pass, crackle, then bells A5 + E6 over a D3 sub, hall.', 'About 1 s; says "stronger", not "coin".')
def pick_level(rng):
    m = Mix(1.5, 2)
    n = ns(0.42)
    f = chirp_exp(110, 440, n, 0.16)
    b = saw(f, n) + saw(f * 1.006, n, 0.4)
    m.add(tv_filter(b, 'bp', chirp_exp(500, 4200, n, 0.2), 1.6) * env_points(n, [(0, 0), (0.02, 0.4), (0.38, 1), (0.42, 0)]), 0, 0.3, pan_=0)
    m.add(crackle(rng, 0.4, 60, 260, 2500, 8000), 0, 0.3, pan_=0.3)
    m.add(thump(rng, 120, 60, 0.18, drive=1.6), 0.4, 0.5, pan_=0)
    m.add(bell(rng, 880.0, 0.8, ratio=2.0, i0=1.6), 0.4, 0.4, pan_=-0.25)
    m.add(bell(rng, 1318.5, 0.9, ratio=2.0, i0=1.4), 0.43, 0.34, pan_=0.25)
    n2 = ns(0.7)
    m.add(sine(146.83, n2) * env_ad(n2, 0.01, 0.6), 0.4, 0.22, pan_=0)
    return trim(space(m.out(), rng, 'hall', -14), -46)


# ---------------------------------------------------------------------------------------------------------------------
# the wingmen's radio: no voices - a squelch, a few tones through a narrow, driven band
# ---------------------------------------------------------------------------------------------------------------------
def radio(rng, notes, open_=0.035, tail=0.07, noise=0.05, drive=2.2, gap=0.012):
    """notes = [(from Hz, to Hz, seconds)]: a transmission of tones, opened and closed by the squelch's hiss"""
    dur = open_ + sum(d + gap for _, _, d in notes) + tail
    n = ns(dur + 0.05)
    x = np.zeros(n)
    at = open_
    for f0, f1, d in notes:
        k = ns(d)
        g = fm(chirp_exp(f0, f1, k, d / 2.5), 1.0, 0.9, k, rng.random()) * fade(np.ones(k), 0.004, min(0.02, d / 3))
        place(x, g, at, 0.5)
        at += d + gap
    hiss = white(rng, n)
    env = np.zeros(n)
    place(env, fade(np.ones(ns(open_)), 0.001, 0.01), 0, 1.0)                  # squelch opens
    place(env, np.ones(ns(at - open_)) * noise, open_, 1.0)                    # the carrier under the tones
    place(env, fade(np.ones(ns(tail)), 0.002, 0.03), at, 0.8)                  # and closes: kshh
    y = bp(x + hiss * env * 0.35, 420, 3100, 2)
    return sat(y, drive)


@snd('radio.send', 'ui', 'ui', 'an order goes out to the wingmen', 'order given (keys 1 to 0, SQUADRON page)', 'UI', 55, 1, 1,
     'The transmit key: a click, one short chirp, the squelch.', 'Modal click, FM chirp 900 -> 1250 Hz in a 420 - 3100 Hz band, 50 ms of hiss.',
     'Under 0.25 s: "sent".', bus='hi')
def radio_send(rng):
    m = Mix(0.3, 1)
    m.add(tick(rng, [1900, 3600], [0.02, 0.012], [1, .5]), 0, 0.5)
    m.add(radio(rng, [(900, 1250, 0.05)], 0.012, 0.05), 0.012, 0.8)
    return trim(m.out())


@snd('radio.ack', 'ui', 'ui', 'a wingman answers', 'order understood', 'UI', 54, 4, 1,
     'Squelch, two or three quick tones that rise, squelch: "understood".', 'FM tones in a radio band, each variant its own rhythm.',
     'Under 0.45 s; friendly; four pilots, four rhythms.', bus='hi')
def radio_ack(rng):
    a = rng.uniform(760, 980)
    kinds = [[(a, a, 0.05), (a * 1.5, a * 1.5, 0.08)], [(a, a * 1.12, 0.045), (a, a * 1.12, 0.045), (a * 1.6, a * 1.6, 0.09)],
             [(a * 1.25, a * 1.25, 0.09), (a * 1.67, a * 1.72, 0.06)], [(a, a * 1.34, 0.12)]]
    return trim(radio(rng, kinds[int(rng.integers(0, 4))]))


@snd('radio.warn', 'ui', 'ui', 'a wingman is in trouble', 'a friend badly hit or chased', 'UI', 60, 2, 1,
     'Hurried tones that fall, torn by static.', 'Four FM chirps 1500 -> 1000 Hz, crackle over the band.', 'Under 0.6 s; worried, not an alarm.', bus='hi')
def radio_warn(rng):
    a = 1450 * J(rng, 0.06)
    x = radio(rng, [(a, a * 0.7, 0.05)] * 3 + [(a * 0.9, a * 0.55, 0.11)], noise=0.12)
    m = Mix(0.6, 1)
    m.add(x, 0, 1.0)
    m.add(crackle(rng, 0.4, 90, 30, 800, 3000), 0.03, 0.5)
    return trim(bp(m.out(), 420, 3200))


@snd('radio.kill', 'ui', 'ui', 'a wingman destroys an enemy', 'a kill by a friend under orders', 'UI', 52, 2, 1,
     'Three quick tones upwards: "got him".', 'FM tones on a major triad in the radio band.', 'Under 0.4 s; cheerful, quiet.', bus='hi')
def radio_kill(rng):
    a = 880 * J(rng, 0.05)
    return trim(radio(rng, [(a, a, 0.045), (a * 1.26, a * 1.26, 0.045), (a * 1.5, a * 1.5, 0.1)]))


@snd('radio.lost', 'ui', 'pick', 'a wingman is shot down', 'a friend dies', 'UI', 64, 1, 1,
     'A transmission that starts and tears into noise, then nothing.', 'Two tones, ring-modulated and bit-torn, a burst of static, a dead click.',
     'Under 1 s; one looks up at the list of friends.', bus='hi')
def radio_lost(rng):
    n = ns(0.9)
    x = pad_to(radio(rng, [(980, 980, 0.07), (1180, 900, 0.2)], noise=0.1), n)
    t = tline(n)
    x = x * np.where(t < 0.13, 1.0, 0.5 + 0.5 * np.sign(np.sin(2 * math.pi * 47 * t * (1 + t))))
    st = bp(white(rng, n), 500, 3000) * env_points(n, [(0, 0), (0.14, 0.05), (0.3, 0.8), (0.52, 0.5), (0.53, 0.0), (0.9, 0.0)]) * (0.4 + 0.6 * smooth_noise(rng, n, 70))
    m = Mix(0.95, 1)
    m.add(x * env_points(n, [(0, 1), (0.4, 0.8), (0.5, 0), (0.9, 0)]), 0, 0.8)
    m.add(st, 0, 0.5)
    m.add(tick(rng, [700, 1500], [0.03, 0.02], [1, .5]), 0.53, 0.4)
    return trim(sat(m.out(), 1.8))


@snd('radio.msg', 'ui', 'ui', 'a message comes in', 'a message with a sender (mothership, wingman)', 'UI', 46, 1, 1,
     'A calm call sign: squelch, two even tones.', 'FM tones A5 and E5 in the radio band.', 'Under 0.4 s.', bus='hi')
def radio_msg(rng):
    return trim(radio(rng, [(880, 880, 0.07), (659.3, 659.3, 0.1)], 0.02, 0.05))


# ---------------------------------------------------------------------------------------------------------------------
# docking, the glass inside, pictures and slow motion
# ---------------------------------------------------------------------------------------------------------------------
@snd('dock.gate', 'ui', 'ui', 'a frame of light passed on the way into the bay', 'approach lane: frame n of the row', 'UI', 50, 1, 2,
     'A soft glass note, each frame a step higher.', 'FM bell A4 with its octave, 6 ms attack, small hall.', 'Under 0.8 s; calming.',
     pitch='one step of A major pentatonic per frame', bus='hi')
def dock_gate(rng):
    m = Mix(0.8, 2)
    m.add(bell(rng, 440.0, 0.6, ratio=2.0, i0=0.9, attack=0.006), 0, 0.5, pan_=0)
    m.add(bell(rng, 880.0, 0.45, ratio=2.0, i0=0.6, attack=0.006), 0.01, 0.22, pan_=0.2)
    return trim(space(m.out(), rng, 'hall', -13))


@snd('dock.pull', 'ship', 'loop', 'the mothership holds the ship and brings it in', 'docking: her beam has the ship (state)', '1st', 62, 1, 2,
     'A strong, calm hum around the ship, breathing slowly.', 'Sines 55/110/165 Hz with 1/3 Hz beats, a 660 Hz shimmer, air 200 - 900 Hz at 1.33 Hz.',
     'Seamless 3 s; one feels held, not hit.', loop=3.0)
def dock_pull(rng):
    L, X = 3.0, 0.6
    n = ns(L)
    t = tline(n)
    out = []
    for c in (0, 1):
        h = (np.sin(2 * math.pi * 55 * t) + 0.7 * np.sin(2 * math.pi * (110 + c / 3.0) * t + c) + 0.35 * np.sin(2 * math.pi * 165 * t)
             + 0.10 * np.sin(2 * math.pi * (660 + (1 - c) / 3.0) * t) * (0.6 + 0.4 * np.sin(2 * math.pi * t / 1.5)))
        a = wrap_loop(bp(colored(rng, n + ns(X), 1), 200, 900), L, X) * (0.6 + 0.4 * np.sin(2 * math.pi * 4 / 3.0 * t + c * 0.8))
        out.append(h * 0.3 + a * 0.35)
    return np.vstack(out)


# the ship in the bay: legs, the deck, the hangar around it; a missile leaving its rail, the next one taking its place
@snd('gear.down', 'ship', 'event', 'the legs fold out for the deck', 'in the bay: doors open, legs down (sf_ship_view.js)', '1st', 58, 1, 2,
     'Two door flaps clack open, a hydraulic motor winds the legs down, each leg locks.', 'Flap ticks 520/1240 Hz, a buzzing pump (saw 92 -> 128 Hz with its third tone, band 260 - 2100 Hz), three locks 165/420/930 Hz 60 ms apart, hangar IR.',
     'About 1.4 s; machinery one trusts, no whine.')
def gear_down(rng):
    m = Mix(1.6, 2)
    for k, p in enumerate((-0.5, 0.5)):
        m.add(tick(rng, [520, 1240, 2300], [0.09, 0.05, 0.03], [1, .6, .3], exc=0.0015), 0.0 + 0.05 * k, 0.5, pan_=p)
    n = ns(0.86)
    f = chirp_exp(92, 128, n, 0.5)
    e = env_points(n, [(0, 0), (0.05, 1), (0.70, 0.85), (0.86, 0)])
    m.add((1.7 * bp(saw(f, n) + 0.5 * saw(f * 3.01, n), 260, 2100) * (0.8 + 0.2 * smooth_noise(rng, n, 30, -1, 1)) + 0.5 * bp(colored(rng, n, 1), 900, 5200)) * e, 0.10, 0.30, pan_=0)
    for k, p in enumerate((0.0, -0.55, 0.55)):
        m.add(tick(rng, [165 * J(rng, 0.03), 420, 930, 1900], [0.20, 0.12, 0.07, 0.04], [1, .7, .5, .25], exc=0.003, lp_hz=5200), 0.88 + 0.065 * k, 0.8, pan_=p)
        m.add(thump(rng, 120, 62, 0.10, drive=1.8), 0.88 + 0.065 * k, 0.45, pan_=p * 0.4)
    return trim(space(m.out(), rng, 'hangar', -15), -48.0, 0.15)


@snd('gear.up', 'ship', 'event', 'the legs fold in at the launch', 'the ship leaves the deck (sf_ship_view.js)', '1st', 56, 1, 2,
     'The locks let go, the motor pulls the legs in, the flaps shut with a dull thud.', 'Release ticks, pump 124 -> 158 Hz for 0.55 s, two closing thuds 95/230 Hz, hangar IR.',
     'About 1.1 s; shorter and lighter than going down.')
def gear_up(rng):
    m = Mix(1.3, 2)
    for k, p in enumerate((0.0, -0.5, 0.5)):
        m.add(tick(rng, [700, 1650, 3100], [0.05, 0.03, 0.02], [1, .5, .3], exc=0.0010), 0.03 * k, 0.45, pan_=p)
    n = ns(0.58)
    f = chirp_exp(124, 158, n, 0.4)
    e = env_points(n, [(0, 0), (0.04, 1), (0.46, 0.9), (0.58, 0)])
    m.add((1.7 * bp(saw(f, n) + 0.5 * saw(f * 3.01, n), 280, 2400) + 0.5 * bp(colored(rng, n, 1), 900, 5200)) * e, 0.08, 0.28, pan_=0)
    for k, p in enumerate((-0.5, 0.5)):
        m.add(thump(rng, 110, 70, 0.12, drive=2.0), 0.66 + 0.05 * k, 0.6, pan_=p * 0.5)
        m.add(tick(rng, [230, 610, 1350], [0.10, 0.06, 0.03], [1, .5, .25], exc=0.003, lp_hz=4200), 0.66 + 0.05 * k, 0.5, pan_=p)
    return trim(space(m.out(), rng, 'hangar', -17), -48.0, 0.15)


@snd('gear.settle', 'ship', 'event', 'the weight of the ship comes down on its legs', 'in the bay: the ship touches the deck (sf_ship_view.js)', '1st', 60, 1, 2,
     'A soft heavy touch, the dampers breathe out, the deck answers with one low tone.', 'Three thumps 74 -> 42 Hz within 50 ms, damper hiss 700 - 4200 Hz falling, a creak 210 - 330 Hz, deck modes 58/87/131 Hz, hangar IR.',
     'About 1.3 s; one feels tonnes, not a knock.')
def gear_settle(rng):
    m = Mix(1.7, 2)
    for k, p in enumerate((0.0, -0.4, 0.4)):
        m.add(thump(rng, 74 * J(rng, 0.05), 42, 0.30, drive=1.6), 0.0 + 0.024 * k, 0.75 if k == 0 else 0.45, pan_=p)
        m.add(tick(rng, [190, 455, 880], [0.12, 0.07, 0.04], [1, .5, .2], exc=0.004, lp_hz=2600), 0.024 * k, 0.35, pan_=p)
    n = ns(0.75)
    m.add(tv_filter(colored(rng, n, 1), 'bp', chirp_exp(3400, 900, n), 0.8) * env_points(n, [(0, 0), (0.06, 1), (0.30, 0.55), (0.75, 0)]), 0.05, 0.42, pan_=0)
    n2 = ns(0.34)
    m.add(bp(saw(chirp_exp(210, 330, n2) * (1 + 0.03 * smooth_noise(rng, n2, 40, -1, 1)), n2), 300, 1800) * env_points(n2, [(0, 0), (0.12, 1), (0.34, 0)]), 0.16, 0.07, pan_=0.3)
    m.add(tick(rng, [58, 87, 131], [0.9, 0.6, 0.4], [1, .6, .35], exc=0.006, lp_hz=900), 0.01, 0.5, pan_=0)
    return trim(space(m.out(), rng, 'hangar', -13))


@snd('rail.off', 'wpn', 'mech', 'a missile leaves its rail', 'a store of the player drops or slides off its pylon (sf_ship_view.js)', '1st', 48, 2, 2,
     'A clamp opens, steel slides on steel, gone. It lies under the motor of the missile.', 'Clamp tick 900/2100/4300 Hz, a scrape 1.8 -> 5 kHz of 70 ms, a dull knock of the freed pylon 150 Hz.',
     'Under 0.35 s, dry; felt in the airframe.')
def rail_off(rng):
    m = Mix(0.4, 2)
    side = rng.uniform(-0.35, 0.35)
    m.add(tick(rng, [900 * J(rng, 0.05), 2100, 4300], [0.05, 0.03, 0.015], [1, .7, .5], exc=0.0008), 0, 0.8, pan_=side)
    n = ns(0.075)
    m.add(tv_filter(colored(rng, n, 0.5), 'bp', chirp_exp(1800, 5000, n), 1.4) * env_points(n, [(0, 0), (0.012, 1), (0.055, 0.8), (0.075, 0)]), 0.012, 0.75, pan_=side)
    m.add(thump(rng, 150, 88, 0.09, drive=2.0), 0.004, 0.7, pan_=0)
    m.add(tick(rng, [310, 760], [0.07, 0.04], [1, .4], exc=0.002, lp_hz=3000), 0.07, 0.35, pan_=side)
    return trim(space(m.out(), rng, 'room', -20))


@snd('rack.fill', 'ship', 'small', 'the next store takes its place on the pylon', 'a missile or bomb appears on the ship again, 1.3 s after a shot or with supplies (sf_ship_view.js)', '1st', 40, 3, 2,
     'A short pull of a hoist inside the wing, a weight finds its hooks, a latch.', 'Hoist whirr (square 210 -> 260 Hz, band 500 - 3000 Hz) 0.14 s, hook clunk 240/560/1250 Hz with a small thump, latch tick 2.4 kHz, small room.',
     'Under 0.6 s; quiet; one knows without looking that the next one is ready.', pitch='rate 0.94 - 1.06 from store to store', swell=True)
def rack_fill(rng):
    m = Mix(0.8, 2)
    p = rng.uniform(-0.5, 0.5)
    d = rng.uniform(0.10, 0.16)
    n = ns(d)
    m.add(bp(square(chirp_exp(210 * J(rng, 0.06), 262, n), n), 500, 3000) * env_points(n, [(0, 0), (0.02, 1), (d - 0.02, 0.9), (d, 0)]), 0, 0.12, pan_=p)
    m.add(tick(rng, [240 * J(rng, 0.05), 560 * J(rng, 0.05), 1250], [0.12, 0.07, 0.04], [1, .7, .35], exc=0.002, lp_hz=5000), d, 0.8, pan_=p)
    m.add(thump(rng, 130, 72, 0.10, drive=1.7), d, 0.5, pan_=p * 0.4)
    m.add(tick(rng, [2400 * J(rng, 0.04), 5200], [0.03, 0.015], [1, .5]), d + rng.uniform(0.09, 0.13), 0.35, pan_=p)
    return trim(space(m.out(), rng, 'room', -15), -46.0, 0.06)


@snd('bay.hum', 'amb', 'amb', 'the hangar around the ship', 'in the mothership bay, and on the page SHIP', 'bed', 14, 1, 2,
     'Big machines behind walls, air in ducts, now and then something far away that a crew puts down.', 'Hum 50/100/150/200 Hz with slow beats, duct air 120 - 1400 Hz, a fan at 7.5 Hz, three soft far clanks through the hangar IR.',
     'Seamless 6 s; a large warm room, nothing that calls for attention.', loop=6.0, bus='amb')
def bay_hum(rng):
    L, X = 6.0, 1.0
    n = ns(L)
    t = tline(n)
    out = []
    for c in (0, 1):
        h = (np.sin(2 * math.pi * 50 * t) + 0.55 * np.sin(2 * math.pi * (100 + c / 6.0) * t + c) + 0.22 * np.sin(2 * math.pi * (150 - c / 3.0) * t)
             + 0.10 * np.sin(2 * math.pi * 200 * t) * (0.6 + 0.4 * np.sin(2 * math.pi * t / 3.0 + c)))
        a = wrap_loop(bp(colored(rng, n + ns(X), 1.2), 120, 1400), L, X) * (0.75 + 0.25 * np.sin(2 * math.pi * t / 6.0 + c * 1.3)) * (0.93 + 0.07 * np.sin(2 * math.pi * 7.5 * t))
        out.append(h * 0.20 + a * 0.42)
    b = np.vstack(out)
    for at, f, p, g in ((1.1, 310, -0.6, 0.10), (2.7, 470, 0.5, 0.07), (4.6, 260, 0.2, 0.09)):
        k = lp(space(pan(tick(rng, [f * J(rng, 0.04), f * 2.3, f * 4.1], [0.25, 0.14, 0.07], [1, .5, .25], exc=0.003, lp_hz=3200), p), rng, 'hangar', -3), 1900)
        for c in (0, 1):
            place_wrap(b[c], k[c], at, g * 2.2)
    return b


# ---------------------------------------------------------------------------------------------------------------------
# the megaship: its pieces draw in, close on the hull one after the other; its last seconds; it breaks away (sf_ship_mega.js)
# ---------------------------------------------------------------------------------------------------------------------
def pk(x, a):
    """a layer at a peak of its own: ticks and blows come out of their makers at very different levels"""
    return x * (a / (np.max(np.abs(x)) + 1e-9))


def lock_down(rng, big=1.0):
    """a heavy piece closes: a short servo, the plate, the bolt"""
    m = Mix(0.45, 1)
    n = ns(0.10)
    m.add(pk(bp(saw(chirp_exp(180, 420, n, 0.05), n), 300, 2600) * env_ad(n, 0.01, 0.10), 0.10), 0.0)
    m.add(pk(thump(rng, 125 * J(rng, .06), 52, 0.16 * big, drive=2.0), 0.9), 0.075)
    m.add(pk(tick(rng, [205 * J(rng, .05), 515, 1240 * J(rng, .05), 2650], [0.17, 0.11, 0.06, 0.03], [1, .75, .5, .3], exc=0.0022, lp_hz=7500), 0.90), 0.08)
    m.add(pk(tick(rng, [860 * J(rng, .05), 1980, 3900], [0.05, 0.03, 0.02], [1, .6, .4], exc=0.0010), 0.50), 0.125)
    return pk(m.out(), 1.0)


@snd('mega.on', 'ship', 'event', 'the megaship comes together', 'the crystals gave it: pieces draw in, a flash, they close on the hull (sf_ship_mega.js)', '1st', 92, 1, 2,
     'Light draws in and rises for half a second, one deep blow, and eight heavy pieces lock one after the other while a bright chord opens and stays.', 'Charge: noise sweep 260 -> 7000 Hz and a saw 110 -> 440 Hz to 0.55 s; blow 96 -> 36 Hz; chord D3 A3 D4 F#4 A4 D5 (detuned saws, low-pass 700 -> 5200 -> 1500 Hz, bells on top); locks at 0.85, 0.99, 1.11, 1.17, 1.27, 1.37, 1.47, 1.59 s, left and right; outdoor IR.',
     'About 3.2 s; the biggest good news of the game, no fanfare. The locks must fall on the pictures.', swell=True)
def mega_on(rng):
    m = Mix(3.4, 2)
    n = ns(0.56)
    t = tline(n) / 0.56
    rise = t ** 2.4
    up = saw(110 * 4 ** t, n) + 0.6 * saw(165 * 4 ** t * 1.003, n)
    m.add(pk(tv_filter(up, 'lp', 300 * 14 ** t) * rise, 0.42), 0)
    for k in (-1, 1):
        m.add(pk(bp(colored(rng, n, 0.5), 500, 9000) * rise, 0.30), 0, pan_=0.7 * k)
    m.add(pk(crack(rng, 0.006, 1200, 12000), 0.40), 0.55)
    m.add(pk(thump(rng, 96, 36, 0.62, drive=2.4), 1.0), 0.55)
    m.add(pk(noise_hit(rng, 0.35, 120, 3800), 0.40), 0.55)
    L = 2.7
    n = ns(L)
    e = env_points(n, [(0, 0), (0.03, 1), (0.9, 0.55), (1.6, 0.30), (L, 0)])
    cut_ = env_points(n, [(0, 700), (0.35, 5200), (1.2, 2600), (L, 900)])
    for k, (f, a, p) in enumerate(((146.83, 1.0, 0.0), (220.0, 0.8, -0.35), (293.66, 0.8, 0.35), (369.99, 0.55, -0.6), (440.0, 0.5, 0.6), (587.33, 0.35, 0.0))):
        x = saw(f * 1.0025, n, 0.1 * k) + saw(f * 0.9975, n, 0.37 * k)
        m.add(pk(tv_filter(x, 'lp', cut_) * e, 0.17 * a), 0.56, pan_=p)
    for k, (f, at) in enumerate(((587.33, 0.58), (880.0, 0.70), (1174.66, 1.60), (1479.98, 1.66))):
        m.add(pk(bell(rng, f, 1.3, ratio=2.0, i0=1.6), 0.15), at, pan_=(-0.4, 0.4, -0.2, 0.3)[k])
    for k, at in enumerate((0.85, 0.99, 1.11, 1.17, 1.27, 1.37, 1.47, 1.59)):
        x = lock_down(rng, 1.25 if k in (0, 7) else 1.0)
        m.add(x, at - 0.08, 0.52 if 0 < k < 7 else 0.75, pan_=(-0.45 if k % 2 else 0.45) if k < 7 else 0)
    return trim(space(m.out(), rng, 'out_s', -17), -50.0, 0.25)


@snd('mega.low', 'ui', 'ui', 'the megaship ends in a moment', 'once a second in its last six seconds, each lower than the one before (sf_ship_mega.js)', 'UI', 74, 1, 1,
     'Two soft falling notes, like a lamp that is switched low.', 'FM bells 740 -> 554 Hz, 90 ms apart, t60 0.30 s; the game lowers the rate step by step.',
     'About 0.4 s; heard, not frightening.', pitch='1.0 down to 0.82')
def mega_low(rng):
    m = Mix(0.55, 1)
    m.add(bell(rng, 739.99, 0.26, ratio=2.0, i0=1.2), 0.0, 0.8)
    m.add(bell(rng, 554.37, 0.34, ratio=2.0, i0=1.0), 0.09, 0.8)
    return trim(m.out(), -50.0, 0.05)


@snd('mega.off', 'ship', 'event', 'the megaship breaks away', 'its time is over: the pieces let go of the hull (sf_ship_mega.js)', '1st', 88, 1, 2,
     'The bolts let go all at once, pressure blows off, and the great engine sinks away under the small one.', 'Six releases within 0.14 s, burst of air 900 - 9000 Hz (0.6 s), chord A2 D3 A3 sliding down two octaves in 1.3 s through a closing low-pass, a last soft thud; outdoor IR.',
     'About 2 s; a loss, but not a defeat.')
def mega_off(rng):
    m = Mix(2.2, 2)
    for k in range(6):
        m.add(pk(tick(rng, [310 * J(rng, .12), 760, 1700 * J(rng, .1), 3300], [0.12, 0.08, 0.05, 0.03], [1, .8, .6, .4], exc=0.0014), 0.55 - 0.05 * k), 0.002 + 0.026 * k, pan_=(-0.6, 0.6, -0.3, 0.3, -0.8, 0.8)[k])
    m.add(pk(thump(rng, 150, 58, 0.22, drive=2.2), 0.9), 0.0)
    for k in (-1, 1):
        m.add(pk(noise_hit(rng, 0.62, 900, 9000, attack=0.006), 0.34), 0.03, pan_=0.7 * k)
    n = ns(1.5)
    f = 2.0 ** (-2.0 * np.clip(tline(n) / 1.35, 0, 1) ** 1.3)
    x = sum(a * (saw(g * 1.003 * f, n) + saw(g * 0.997 * f, n, 0.3)) for g, a in ((110.0, 1.0), (146.83, 0.8), (220.0, 0.6)))
    m.add(pk(tv_filter(x, 'lp', env_points(n, [(0, 3200), (0.5, 1100), (1.5, 160)])) * env_points(n, [(0, 0), (0.02, 1), (0.9, 0.7), (1.5, 0)]), 0.62), 0.02)
    m.add(pk(thump(rng, 70, 34, 0.30, drive=1.6), 0.45), 1.18)
    return trim(space(m.out(), rng, 'out_s', -15), -48.0, 0.2)


# ---------------------------------------------------------------------------------------------------------------------
# the net of M/2 (sf_net.js), the cloak of H/12 (sf_cloak.js), the tanks (sf_craft_view.js)
# ---------------------------------------------------------------------------------------------------------------------
@snd('net.hum', 'amb', 'loop', 'a tractor beam close by', 'M/2: the ship flies near a beam of the net (sf_net.js)', '3rd', 26, 1, 1,
     'Something enormous is under tension: a deep hum with slow beats and a thin electric grain on top.', 'Tones 46/92/138/184/276 Hz with beats of 0.5 and 0.75 Hz, a hollow band 380 - 760 Hz moving at 0.25 Hz, fine sparks from 2 kHz up, all of it on whole cycles of 4 s.',
     'Seamless 4 s; felt more than heard, grows as one comes nearer (the game sets the volume).', loop=4.0, bus='sfx')
def net_hum(rng):
    L, X = 4.0, 0.8
    n = ns(L)
    t = tline(n)
    w = 2 * math.pi
    h = (np.sin(w * 46 * t) + 0.8 * np.sin(w * 46.5 * t + 1.0) + 0.55 * np.sin(w * 92 * t) + 0.42 * np.sin(w * 92.75 * t + 0.5) + 0.30 * np.sin(w * 138 * t) + 0.16 * np.sin(w * 184.5 * t)
         + 0.10 * np.sin(w * 276 * t) * (0.6 + 0.4 * np.sin(w * 0.5 * t)))
    a = wrap_loop(bp(colored(rng, n + ns(X), 1.0), 380, 760), L, X) * (0.55 + 0.45 * np.sin(w * 0.25 * t)) * (0.8 + 0.2 * np.sin(w * 23 * t))
    y = np.tanh(h * 0.67) * 0.85 + a * 0.55      # (no oversampling: its filter would open the seam)
    for k in range(34):
        g = tick(rng, [rng.uniform(1900, 5200), rng.uniform(5200, 9000)], [0.012, 0.006], [1, .5], exc=0.0005)
        place_wrap(y, pk(g, 0.05 * rng.uniform(0.4, 1.3)), rng.uniform(0, L))
    return y


@snd('net.snap', 'amb', 'event', 'the beams of a dead satellite whip back', 'M/2: a satellite of the net is gone (sf_net.js)', '3rd', 72, 2, 1,
     'A cable under huge tension parts: a dry crack, then the long falling twang running away.', 'Crack 4 ms, zap 5200 -> 240 Hz, FM string 980 -> 74 Hz with a wobble (1 s), low blow 88 -> 34 Hz, nine small cracks behind it, hall IR.',
     'About 1.6 s; sharp first, then it falls.')
def net_snap(rng):
    m = Mix(1.9, 1)
    m.add(crack(rng, 0.004, 1800, 15000), 0.0, 0.9)
    m.add(zap(rng, 5200 * J(rng, .06), 240, 0.16, ratio=1.41, i0=5.0), 0.001, 0.55)
    n = ns(1.15)
    t = tline(n)
    f = chirp_exp(980 * J(rng, .06), 74, n, 0.20) * (1 + 0.03 * np.sin(2 * math.pi * 17 * t) * np.exp(-t * 2.4))
    m.add(fm(f, 1.007, env_points(n, [(0, 6.0), (0.25, 2.6), (1.15, 0.3)]), n) * env_ad(n, 0.002, 1.05), 0.008, 0.62)
    m.add(thump(rng, 88, 34, 0.5, drive=2.0), 0.0, 0.75)
    for k in range(9):
        m.add(crack(rng, 0.002, 2600, 14000), 0.05 + 0.5 * rng.random() ** 1.6, 0.22 * rng.uniform(0.4, 1))
    return trim(space(m.out(), rng, 'hall', -13, mono=True), -48.0, 0.1)


@snd('net.free', 'amb', 'pick', 'a caught pilot is free', 'M/2: no beam holds the ship any longer (sf_net.js)', '3rd', 70, 1, 2,
     'The hum lets go with a breath, and three open notes rise.', 'Falling hum 138 -> 46 Hz (0.38 s), air 500 -> 5200 Hz, bells G4 D5 G5 90 ms apart, a hall with a long soft tail.',
     'About 1.6 s; relief, one knows it without looking.')
def net_free(rng):
    m = Mix(2.0, 2)
    n = ns(0.4)
    m.add(sat(sine(chirp_exp(138, 46, n, 0.12), n) * env_ad(n, 0.004, 0.38), 1.8), 0.0, 0.55)
    for k in (-1, 1):
        m.add(sweep_noise(rng, 0.55, 500, 5200, q=0.9, kind='bp', attack=0.05), 0.02, 0.20, pan_=0.6 * k)
    for k, f in enumerate((392.0, 587.33, 783.99)):
        m.add(bell(rng, f, 1.1, ratio=2.0, i0=1.3), 0.10 + 0.09 * k, 0.42 - 0.05 * k, pan_=(-0.35, 0.0, 0.35)[k])
    return trim(space(m.out(), rng, 'hall', -14), -48.0, 0.15)


@snd('cloak.hit', 'exp', 'imp', 'the skin of light of a cloaked ship breaks', 'H/12: a shot hits a cloaked ship (sf_cloak.js)', '3rd', 62, 2, 1,
     'Thin glass gives way in little pieces, with a spark behind it.', 'Plate 1720/2840/4130/6050 Hz (t60 0.20 - 0.06 s), 26 to 34 grains 2.4 - 9 kHz thinning out over 0.45 s, a zap 2600 -> 420 Hz under it.',
     'About 0.6 s; glassy, never like a window pane falling on a floor.')
def cloak_hit(rng):
    m = Mix(0.8, 1)
    k0 = J(rng, .10)
    m.add(pk(tick(rng, [1720 * k0, 2840 * k0, 4130 * J(rng, .05), 6050], [0.20, 0.14, 0.09, 0.06], [1, .8, .7, .5], exc=0.0006, lp_hz=14000), 0.62), 0.0)
    m.add(pk(zap(rng, 2600 * J(rng, .1), 420, 0.10, ratio=1.5, i0=3.2), 0.40), 0.0)
    m.add(pk(thump(rng, 210, 90, 0.06, drive=1.6), 0.35), 0.0)
    for k in range(int(rng.integers(26, 35))):
        at = 0.45 * rng.random() ** 1.9
        f = rng.uniform(2400, 9000)
        m.add(pk(tick(rng, [f, f * rng.uniform(1.4, 1.9)], [rng.uniform(0.012, 0.05), 0.012], [1, .5], exc=0.0004, lp_hz=15000), rng.uniform(0.14, 0.55) * (1 - at * 1.3)), 0.008 + at)
    return trim(m.out(), -48.0, 0.04)


@snd('tank.gun', 'exp', 'enm', 'the heavy gun of a tank', 'a tank fires (sf_craft_view.js)', '3rd', 64, 2, 1,
     'A blow in the chest, a short dirty roar, and the breech falls shut.', 'Crack, boom 118 -> 34 Hz (0.42 s) driven hard, roar 90 - 2600 Hz (0.30 s), breech 340/810/1650 Hz after 0.30 s, valley IR.',
     'About 1.8 s with its echo; the heaviest gun on the ground, far below the clatter of the others.')
def tank_gun(rng):
    m = Mix(1.0, 1)
    m.add(pk(crack(rng, 0.005, 900, 9000), 0.55), 0.0)
    m.add(pk(thump(rng, 118 * J(rng, .06), 34, 0.42, drive=3.0), 1.0), 0.0)
    m.add(pk(sat(noise_hit(rng, 0.30, 90, 2600), 2.4), 0.62), 0.001)
    m.add(pk(tick(rng, [340 * J(rng, .06), 810, 1650, 3100], [0.12, 0.08, 0.04, 0.02], [1, .7, .4, .2], exc=0.0025, lp_hz=5200), 0.15), 0.30 * J(rng, .06))
    return trim(space(m.out(), rng, 'out_m', -11, mono=True), -46.0, 0.2)


@snd('glass.on', 'ui', 'ui', 'the cockpit display comes up', 'view changed to the cockpit', 'UI', 42, 1, 2,
     'Glass waking: three ticks running outwards, a thin rising tone, a settle.', 'Modal ticks, sine 420 -> 1760 Hz, high shimmer, room.',
     'Under 0.8 s; quiet and expensive.', bus='hi')
def glass_on(rng):
    m = Mix(0.8, 2)
    for k, p in enumerate((0.0, -0.5, 0.5)):
        m.add(tick(rng, [2600 + 500 * k, 5200], [0.02, 0.01], [1, .5]), 0.045 * k, 0.35, pan_=p)
    n = ns(0.34)
    m.add(sine(chirp_exp(420, 1760, n, 0.12), n) * env_points(n, [(0, 0), (0.05, 0.6), (0.3, 1), (0.34, 0)]), 0.02, 0.16, pan_=0)
    n2 = ns(0.5)
    m.add(hp(colored(rng, n2, 1), 5000) * env_points(n2, [(0, 0), (0.25, 1), (0.5, 0)]), 0.05, 0.10, pan_=0)
    m.add(bell(rng, 1760, 0.3, ratio=2.0, i0=0.7), 0.35, 0.2, pan_=0)
    return trim(space(m.out(), rng, 'room', -17))


@snd('glass.off', 'ui', 'ui', 'the cockpit display goes out', 'view changed from the cockpit', 'UI', 38, 1, 1,
     'A falling thin tone and a tick.', 'Sine 1500 -> 380 Hz, tick.', 'Under 0.35 s.', bus='hi')
def glass_off(rng):
    m = Mix(0.35, 1)
    n = ns(0.2)
    m.add(sine(chirp_exp(1500, 380, n, 0.07), n) * env_ad(n, 0.004, 0.18), 0, 0.3)
    m.add(tick(rng, [2400, 4300], [0.02, 0.01], [1, .5]), 0.12, 0.4)
    return trim(space(m.out(), rng, 'room', -18, mono=True))


@snd('glass.hit', 'ui', 'click', 'a hit makes the display flicker', 'cockpit view: the ship is hit', 'UI', 48, 3, 2,
     'A short tear of static across the glass.', 'Crackle and gated 2 - 9 kHz noise at 30 - 60 Hz, a 100 Hz buzz, spread in stereo.',
     'Under 0.3 s; lies on top of imp.hull without covering it.', bus='hi')
def glass_hit(rng):
    m = Mix(0.32, 2)
    n = ns(0.26)
    gate = (smooth_noise(rng, n, 45) > 0.45).astype(float)
    gate = lp(gate, 900, 1)
    for p in (-0.6, 0.6):
        m.add(bp(white(rng, n), 2000, 9000) * gate * env_ad(n, 0.001, 0.2), 0, 0.35, pan_=p)
    m.add(crackle(rng, 0.25, 420, 60, 1800, 9000), 0, 0.8, pan_=rng.uniform(-0.5, 0.5))
    m.add(lp(square(100, n), 900) * env_ad(n, 0.002, 0.16), 0, 0.12, pan_=0)
    return trim(m.out())


@snd('photo.shot', 'ui', 'click', 'a picture is taken', 'photo mode: PICTURE', 'UI', 50, 1, 1,
     'A camera: mirror and curtain, two soft mechanical clicks.', 'Modal clicks 700 / 1900 / 3600 Hz 70 ms apart, a little air.', 'Under 0.25 s.')
def photo_shot(rng):
    m = Mix(0.25, 1)
    m.add(tick(rng, [700, 1900, 3600], [0.05, 0.03, 0.015], [1, .7, .4], exc=0.0015), 0, 0.7)
    m.add(noise_hit(rng, 0.05, 1500, 7000, attack=0.006), 0.015, 0.2)
    m.add(tick(rng, [900, 2300, 4200], [0.04, 0.025, 0.012], [1, .7, .4], exc=0.001), 0.075, 0.6)
    return trim(space(m.out(), rng, 'room', -20, mono=True))


@snd('kill.in', 'ui', 'pick', 'time slows down for a big explosion', 'kill camera begins', 'UI', 68, 1, 2,
     'The world is pulled down: everything sinks into a deep note.', 'Sines 330 -> 41 Hz, noise low-pass 6 kHz -> 180 Hz, a sub hit, hall.',
     'About 1.2 s; leaves room for the explosion itself.', bus='hi')
def kill_in(rng):
    m = Mix(1.4, 2)
    n = ns(1.0)
    f = chirp_exp(330, 41, n, 0.22)
    m.add((sine(f, n) + 0.4 * sine(f * 2.01, n)) * env_points(n, [(0, 0), (0.02, 1), (0.6, 0.8), (1.0, 0)]), 0, 0.42, pan_=0)
    for p in (-0.5, 0.5):
        m.add(tv_filter(colored(rng, n, 1), 'lp', chirp_exp(6000, 180, n, 0.2), 1.1) * env_points(n, [(0, 0), (0.03, 1), (1.0, 0)]), 0, 0.35, pan_=p)
    m.add(thump(rng, 70, 30, 0.6, drive=1.8), 0.01, 0.5, pan_=0)
    return trim(space(m.out(), rng, 'hall', -13), -46)


@snd('kill.out', 'ui', 'ui', 'time runs normally again', 'kill camera ends', 'UI', 60, 1, 2,
     'The world comes back up: a short rise that opens.', 'Sine 60 -> 300 Hz, noise band-pass 250 Hz -> 4 kHz, cut clean.', 'Under 0.6 s.', swell=True, bus='hi')
def kill_out(rng):
    m = Mix(0.6, 2)
    n = ns(0.5)
    m.add(sine(chirp_exp(60, 300, n), n) * env_points(n, [(0, 0), (0.42, 1), (0.5, 0)]), 0, 0.3, pan_=0)
    for p in (-0.5, 0.5):
        m.add(tv_filter(colored(rng, n, 1), 'bp', chirp_exp(250, 4000, n), 1.1) * env_points(n, [(0, 0), (0.44, 1), (0.5, 0)]) ** 1.4, 0, 0.5, pan_=p)
    return trim(m.out())


# ---------------------------------------------------------------------------------------------------------------------
# force: rock, hulls that give way, air at the wings, the ground under the ship, weather
# ---------------------------------------------------------------------------------------------------------------------
@snd('exp.rock', 'exp', 'exp.s', 'a rock breaks apart', 'an asteroid is destroyed', '3D', 58, 3, 1,
     'Stone bursting: a dry crack, a heavy crumble, pieces knocking away.', 'Crack, thump 95 -> 38 Hz, modal knocks 180 - 900 Hz, dense rock grains without metal.',
     'About 1.3 s; stone, not fire; nothing rings.')
def rock(rng):
    m = Mix(1.5, 1)
    j = J(rng, 0.12)
    m.add(crack(rng, 0.008, 700, 9000), 0, 0.9)
    m.add(thump(rng, 95 * j, 38, 0.3, drive=2.4), 0, 0.9)
    m.add(tick(rng, [180 * j, 340 * j, 610 * j, 900 * j], [0.12, 0.09, 0.06, 0.04], [1, .8, .6, .4], exc=0.006, lp_hz=2500), 0, 0.9)
    m.add(sweep_noise(rng, 0.45, 4500, 260, 0.7, alpha=1.2, tau=0.07), 0, 0.5)
    m.add(debris(rng, 1.3, 210, 0.02, 0.32, 0.55, 0.0), 0, 0.8)
    for _ in range(4):
        m.add(tick(rng, [rng.uniform(150, 420), rng.uniform(500, 1100)], [0.07, 0.04], [1, .6], exc=0.003, lp_hz=3000), rng.uniform(0.12, 0.8), rng.uniform(0.08, 0.2))
    return trim(space(sat(m.out(), 2.0), rng, 'room', -16, mono=True))


@snd('imp.grit', 'exp', 'small', 'small stones or shards hit the hull', 'debris close to the ship, rocks grazed in space', '1st', 40, 3, 2,
     'A handful of grit rattling along the hull.', 'Six to twelve modal ticks 700 - 3200 Hz with short metal bodies, panned along the ship.',
     'Under 0.5 s; small and close.')
def grit(rng):
    m = Mix(0.55, 2)
    k = int(rng.integers(6, 13))
    side = rng.choice([-1, 1])
    for i in range(k):
        at = 0.0 if i == 0 else rng.uniform(0.0, 0.3)
        f = rng.uniform(700, 3200)
        m.add(tick(rng, [f, f * 1.6, 240], [0.035, 0.02, 0.05], [1, .5, .5], exc=0.001), at, rng.uniform(0.25, 1.0), pan_=side * (0.7 - 4.0 * at))
    m.add(noise_hit(rng, 0.15, 1500, 6000, attack=0.01), 0, 0.12, pan_=side * 0.4)
    return trim(space(m.out(), rng, 'cockpit', -14))


@snd('big.groan', 'ship', 'event', 'a big ship\'s hull gives way', 'a cruiser or station about to break', '3D', 62, 2, 1,
     'Steel under far too much load: long groans that bend, slip and moan.',
     'Stick-slip pulses 14 - 45 Hz into hull modes 74 - 690 Hz that bend, a low rumble, plates knocking, hangar and open air.',
     'About 3.5 s; huge and slow; the end of something, before any explosion.', swell=True)
def groan(rng):
    dur = 3.6
    n = ns(dur)
    rate = 14 + 31 * smooth_noise(rng, n, 1.6)
    ph = np.cumsum(rate / SR)
    hits = np.zeros(n)
    idx = np.nonzero(np.diff(np.floor(ph)) > 0)[0]
    hits[idx] = rng.uniform(0.4, 1.0, len(idx)) * rng.choice([-1, 1], len(idx))
    exc = lp(hits, 1800) * env_points(n, [(0, 0), (0.25, 0.7), (1.2, 1.0), (1.7, 0.25), (2.1, 0.9), (3.0, 0.7), (dur, 0)])
    x = np.zeros(n)
    for f, a in ((74, 1.0), (118, 0.9), (187, 0.8), (263, 0.6), (402, 0.45), (690, 0.25)):
        bend = f * (1.0 - 0.13 * smooth_noise(rng, n, 1.1)) * J(rng, 0.05)
        x += tv_filter(exc, 'bp', bend, 26.0) * a * 9.0
    m = Mix(dur + 0.2, 1)
    m.add(x / max(1e-9, np.max(np.abs(x))), 0, 0.9)
    m.add(lp(colored(rng, n, 2), 140) * env_points(n, [(0, 0), (1.0, 1), (3.0, 0.7), (dur, 0)]), 0, 0.35)
    for _ in range(4):
        m.add(tick(rng, [rng.uniform(120, 260), rng.uniform(420, 900)], [0.35, 0.2], [1, .6], exc=0.004, lp_hz=1800), rng.uniform(0.4, 3.0), rng.uniform(0.15, 0.4))
    return trim(space(sat(m.out(), 1.7), rng, 'hangar', -8, mono=True))


@snd('big.inner', 'ship', 'exp.s', 'an explosion inside a big hull', 'a dying cruiser: one of the blasts that run along it', '3D', 64, 3, 1,
     'A blast behind armour: a dull double thump, the hull ringing, things falling inside.',
     'Thumps 62 -> 28 Hz 90 ms apart, noise low-passed at 700 Hz, hull modes 96 - 410 Hz, rattle, hangar.', 'About 1.8 s; muffled; may come in rows.')
def inner(rng):
    m = Mix(1.9, 1)
    j = J(rng, 0.1)
    m.add(thump(rng, 62 * j, 28, 0.5, drive=2.6), 0, 1.0)
    m.add(thump(rng, 80 * j, 34, 0.35, drive=2.2), rng.uniform(0.07, 0.13), 0.7)
    m.add(lp(sweep_noise(rng, 0.7, 1600, 160, 0.7, alpha=1.2, tau=0.12), 700), 0, 0.9)
    m.add(tick(rng, [96 * j, 171 * j, 288 * j, 410 * j], [0.6, 0.45, 0.3, 0.2], [1, .8, .5, .35], exc=0.008, lp_hz=1200), 0, 0.7)
    m.add(debris(rng, 1.5, 60, 0.15, 0.5, 0.5, 0.6), 0, 0.3)
    return trim(space(sat(m.out(), 2.0), rng, 'hangar', -11, mono=True))


# the end of a station (sf_station_end.js): its heart draws in the light, goes up, and pieces as large as houses tear off
@snd('big.heart', 'ship', 'event', 'the heart of a station charges before it goes up', 'a station dies: its first 1.9 s', '3D', 78, 1, 1,
     'A hum from inside that climbs and gets tight, beats faster and faster, sucks the air in, and holds its breath.',
     'Saws 46 -> 197 Hz, a narrow band 180 Hz -> 3.1 kHz over their upper tones, a tremolo 3.5 -> 42 Hz, air 0.5 -> 6 kHz with the square of the time; the last 40 ms are silent.',
     'Exactly 1.9 s; everybody knows what comes and wants to be away.', swell=True)
def big_heart(rng):
    dur = 1.90
    n = ns(dur)
    u = tline(n) / dur
    f = 46.0 * 2 ** (2.1 * u ** 1.7)
    trem = 0.62 + 0.38 * np.sin(2 * math.pi * np.cumsum(3.5 * 2 ** (3.6 * u ** 1.4)) / SR)
    body = lp(sine(f, n) + 0.6 * saw(f * 1.003, n) + 0.45 * saw(f * 1.5, n), 900) * (0.35 + 0.65 * u) * 0.5
    tight = tv_filter(saw(f * 2.0, n) + 0.6 * saw(f * 3.01, n), 'bp', 180.0 * 2 ** (4.1 * u ** 1.5), 5.0) * u ** 1.2 * 0.6
    air = tv_filter(colored(rng, n, 0.6), 'bp', 500.0 * 2 ** (3.6 * u ** 1.3), 2.2) * u ** 2 * 0.55
    top = (sine(chirp_exp(620, 1860, n, 0.8), n) + 0.5 * sine(chirp_exp(626, 1874, n, 0.8), n)) * u ** 4 * 0.10
    x = ((body + tight) * trem + air + top) * (0.06 + 0.94 * u ** 1.5)
    x = sat(x * 1.6, 1.8) * env_points(n, [(0, 0), (0.06, 1), (1.79, 1), (1.855, 0), (dur, 0)])
    y = to_mono(space(x, rng, 'hangar', -18))[:n]
    return y * env_points(n, [(0, 1), (1.80, 1), (1.88, 0.02), (dur, 0)])


@snd('big.nova', 'exp', 'exp.xl', 'the heart of a station goes up', 'a station dies: 1.9 s after its last hit', '3D', 97, 1, 1,
     'One stroke that splits everything, a second wave behind it, then a long deep roll in which the whole wreck rings and falls apart.',
     'blast(): crack, thump 86 -> 22 Hz, body 8 kHz -> 120 Hz over 3.6 s; a second thump 70 -> 24 Hz at 0.17 s, a split FM fall 2.4 kHz -> 90 Hz, sines 27.5/41 Hz, torn gas 3.8 kHz -> 140 Hz, hull modes 61 - 455 Hz, debris for 5 s, far slaps.',
     'About 7 s; the greatest blast besides the mega bomb: more depth than noise, the tail never stops all at once.')
def big_nova(rng):
    P = dict(EXP['xl'])
    P.update(dur=7.0, thump=(86, 22, 1.4), body=(3.6, 8000, 120, 0.45), sub=4.6, deb=(5.2, EXP['xl']['deb'][1]), sec=2, groan=False)
    m = Mix(7.0, 1)
    m.add(blast(rng, P, 0.7), 0, 1.0)
    m.add(zap(rng, 2400, 90, 0.36, ratio=1.41, i0=6.0, tau=0.09), 0, 0.22)
    m.add(thump(rng, 70, 24, 1.1, drive=2.4), 0.17, 0.75)
    m.add(sat(sweep_noise(rng, 3.4, 3800, 140, 0.7, alpha=1.2, attack=0.03, tau=0.8) * 1.6, 2.2) * 0.4, 0.07, 0.8)
    n = ns(5.0)
    m.add((sine(27.5, n) + 0.7 * sine(41.2, n, 1.0)) * env_ad(n, 0.05, 3.8), 0.03, 0.40)
    m.add(tick(rng, [61, 97, 143, 211, 318, 455], [3.4, 3.0, 2.5, 1.9, 1.3, 0.9], [1, .9, .7, .5, .35, .2], exc=0.02, lp_hz=1600), 0.05, 0.55)
    y = compress(space(m.out(), rng, 'out_l', -9), -24, 3.5, 0.006, 0.45, 8, 0)
    return trim(to_mono(y), -52, 0.6)


@snd('big.tear', 'ship', 'exp.s', 'a big piece tears off a hull', 'a station loses an arm, a tower, a part of its ring', '3D', 60, 2, 1,
     'Metal under load: a rasping groan that climbs, then it snaps and rings.',
     'Stick-slip pulses 26 -> 150 Hz into hull modes 132 - 1480 Hz that bend upwards, torn noise 0.9 -> 3.6 kHz in shreds, at 0.6 s a snap: crack, thump 120 -> 48 Hz, plates 180 - 1900 Hz, a few splinters.',
     'About 1.3 s; short, dry, heavy; no fire in it.', swell=True)
def big_tear(rng):
    snap = rng.uniform(0.54, 0.64)
    dur = snap + 0.75
    n = ns(dur)
    u = np.clip(tline(n) / snap, 0, 1)
    ph = np.cumsum((26 + 124 * u ** 1.6 * (0.65 + 0.7 * smooth_noise(rng, n, 9))) / SR)
    hits = np.zeros(n)
    idx = np.nonzero(np.diff(np.floor(ph)) > 0)[0]
    hits[idx] = rng.uniform(0.5, 1.0, len(idx)) * rng.choice([-1, 1], len(idx))
    exc = lp(hits, 3200) * env_points(n, [(0, 0), (0.08, 0.45), (snap - 0.06, 1.0), (snap, 0.9), (snap + 0.02, 0), (dur, 0)])
    x = np.zeros(n)
    for f, a in ((132, 1.0), (214, 0.9), (347, 0.8), (561, 0.65), (905, 0.45), (1480, 0.3)):
        x += tv_filter(exc, 'bp', f * J(rng, 0.06) * (1.0 + 0.34 * u ** 1.5), 18.0) * a * 8.0
    m = Mix(dur + 0.5, 1)
    m.add(x / max(1e-9, np.max(np.abs(x))), 0, 0.85)
    shred = np.clip((smooth_noise(rng, n, 85) - 0.45) * 3.5, 0, 1) * u ** 1.3
    m.add(tv_filter(white(rng, n), 'bp', chirp_exp(900, 3600, n, 0.4), 1.5) * shred * env_points(n, [(0, 0), (0.05, 1), (snap, 1), (snap + 0.02, 0), (dur, 0)]), 0, 0.42)
    m.add(crack(rng, 0.007, 900, 11000), snap, 0.8)
    m.add(thump(rng, 120, 48, 0.24, drive=2.4), snap, 0.9)
    m.add(tick(rng, [180 * J(rng, .08), 430, 990 * J(rng, .06), 1900], [0.5, 0.36, 0.2, 0.1], [1, .7, .45, .25], exc=0.004, lp_hz=5200), snap, 0.75)
    m.add(debris(rng, 0.7, 60, 0.03, 0.22, 0.8, 0.7), snap, 0.35)
    return trim(space(sat(m.out(), 1.7), rng, 'hangar', -14, mono=True), -50.0, 0.12)


@snd('big.station', 'ship', 'loop', 'a station or platform close by', 'space: a platform or station near (state)', '3D', 34, 1, 1,
     'A place where people work: deep machinery, a slow turning weight, far clanks.',
     'Hum 48 / 96 / 144 Hz, a rotor swell at 0.5 Hz, air 120 - 700 Hz, circular clanks through a hangar.', 'Seamless 6 s; calm; no clank noticed twice.', loop=6.0)
def station(rng):
    L, X = 6.0, 1.0
    n = ns(L)
    t = tline(n)
    h = (np.sin(2 * math.pi * 48 * t) + 0.6 * np.sin(2 * math.pi * 96 * t + 1) + 0.3 * np.sin(2 * math.pi * 144 * t + 2)) * (0.7 + 0.3 * np.sin(2 * math.pi * 0.5 * t))
    a = wrap_loop(bp(colored(rng, n + ns(X), 1), 120, 700) * (0.6 + 0.4 * smooth_noise(rng, n + ns(X), 0.8)), L, X)
    y = h * 0.28 + a * 0.5
    for k in range(3):
        c = to_mono(space(lp(clank(rng), 1400), rng, 'hangar', -3))
        place_wrap(y, c, 0.7 + 1.9 * k + rng.uniform(-0.4, 0.4), 0.22 * rng.uniform(0.6, 1.0))
    return y


@snd('eng.buffet', 'ship', 'eng', 'air tears at the wings in a hard turn', 'state: turn rate times speed', '1st', 60, 1, 2,
     'A deep flutter of torn air that grows with the turn.', 'Noise 55 - 480 Hz broken by random 13 - 24 Hz gusts, a hiss 1.5 - 5 kHz following it, wide.',
     'Seamless 3 s; force without a tone; never a motor.', loop=3.0, pitch='rate = 0.9 + 0.25 * load')
def buffet(rng):
    L, X = 3.0, 0.6
    n = ns(L + X)
    out = []
    com = bp(colored(rng, n, 1.4), 55, 480)
    g = smooth_noise(rng, n, 19) ** 1.6
    for c in range(2):
        own = bp(colored(rng, n, 1.4), 55, 480)
        gc = 0.7 * g + 0.3 * smooth_noise(rng, n, 24) ** 1.6
        hi = bp(white(rng, n), 1500, 5000) * gc * 0.16
        out.append(wrap_loop((0.75 * com + 0.45 * own) * (0.25 + 1.1 * gc) + hi, L, X))
    return np.vstack(out)


@snd('eng.skim', 'ship', 'eng', 'low over the land at speed', 'state: height under about 2.5 cells over land, with speed', '1st', 58, 1, 2,
     'The ground rushing by just below: a torn rush with things whipping past, grit.', 'Noise 280 Hz - 5 kHz with 9 - 15 Hz tremolo per side, passing swishes, rock patter.',
     'Seamless 3 s; says "fast and low"; softer than eng.spray is wet.', loop=3.0, pitch='rate = 0.75 + 0.5 * speed')
def skim(rng):
    L, X = 3.0, 0.6
    n = ns(L + X)
    out = []
    for c in range(2):
        b = bp(colored(rng, n, 0.8), 280, 5000) * (0.4 + 0.6 * smooth_noise(rng, n, 12))
        out.append(wrap_loop(b, L, X) * 0.8)
    y = np.vstack(out)
    t = 0.0
    while t < L:                                                    # things that whip past, left or right
        t += rng.exponential(1 / 3.2)
        m = ns(rng.uniform(0.10, 0.2))
        s = tv_filter(white(rng, m), 'bp', chirp_exp(rng.uniform(2200, 3800), rng.uniform(500, 900), m), 1.0) * np.hanning(m) ** 1.5
        place_wrap(y, pan(s, rng.choice([-0.8, 0.8])), t, rng.uniform(0.35, 0.9))
    t = 0.0
    while t < L:
        t += rng.exponential(1 / 26.0)
        m = ns(0.012)
        place_wrap(y, pan(lp(rng.standard_normal(m) * env_decay(m, 0.004), 3800), rng.uniform(-0.7, 0.7)), t, rng.uniform(0.1, 0.45))
    return y


@snd('wx.thunder', 'amb', 'exp.far', 'thunder', 'storm: a flash of lightning, after the time the sound needs', '3D', 30, 2, 1,
     'A crack somewhere above, then the sky rolling away.', 'A torn crack, then six to ten low noise bursts (45 - 420 Hz) that spread and fade over 5 s, wide open air.',
     'Each roll different; no boom of a bomb; 4 - 6 s.', swell=True)
def thunder(rng):
    dur = 5.0
    m = Mix(dur, 1)
    near = rng.uniform(0.3, 1.0)
    for k in range(int(5 + 6 * near)):
        m.add(crack(rng, rng.uniform(0.004, 0.02), 500, 5000), 0.02 + abs(rng.normal(0, 0.09)), 0.5 * near)
    t = 0.05
    k = 0
    while t < dur - 1.2:
        L = rng.uniform(0.5, 1.5)
        n = ns(L)
        x = tv_filter(colored(rng, n, 1.6), 'lp', chirp_exp(rng.uniform(260, 700) * (1.0 - 0.12 * k if k < 6 else 0.3) + 60, 70, n), 0.7)
        m.add(x * env_ad(n, rng.uniform(0.02, 0.16), L * 0.95), t, rng.uniform(0.5, 1.0) * math.exp(-t / 2.4))
        t += rng.uniform(0.15, 0.7)
        k += 1
    return trim(space(sat(m.out(), 1.6), rng, 'out_l', -8, mono=True), -46)


@snd('wx.rain', 'amb', 'loop', 'rain on the ship', 'storm: rain (state)', '1st', 24, 1, 2,
     'Rain on glass and metal: thousands of small ticks over a soft hiss.', 'Circular droplet ticks 900 - 4200 Hz, 150 a second, panned; hiss 1.2 - 9 kHz.',
     'Seamless 4 s; no drop recognised twice.', loop=4.0)
def rain(rng):
    L, X = 4.0, 0.6
    n = ns(L + X)
    y = np.vstack([wrap_loop(bp(colored(rng, n, 0.5), 1200, 9000) * (0.75 + 0.25 * smooth_noise(rng, n, 1.5)), L, X) * 0.35 for _ in range(2)])
    t = 0.0
    while t < L:
        t += rng.exponential(1 / 150.0)
        m = ns(0.02)
        f = rng.uniform(900, 4200)
        d = ping(m, f, rng.uniform(0.004, 0.014)) + 0.5 * lp(rng.standard_normal(m) * env_decay(m, 0.003), 6000)
        place_wrap(y, pan(d, rng.uniform(-0.9, 0.9)), t, rng.uniform(0.05, 0.5) ** 1.3)
    return y


# ---------------------------------------------------------------------------------------------------------------------
# the pilot
# ---------------------------------------------------------------------------------------------------------------------
@snd('ui.medal', 'ui', 'sting', 'a rank or an award for the pilot', 'debrief: a new rank or medal', 'UI', 96, 1, 2,
     'A short salute: three warm chords climbing, bells on the last.', 'Detuned low-passed saws D - G - A with a brass-like swell, bells D6 F#6 A6, snare-like brush, hall.',
     'About 3 s; proud, not loud; no tune one has to hear again.', swell=True)
def medal(rng):
    m = Mix(3.6, 2)

    def brass(f, at, dur, p, g):
        n = ns(dur)
        x = sum(saw(f * d, n, rng.random()) for d in (0.997, 1.0, 1.004))
        cut = env_points(n, [(0, 300), (0.09, 1900), (0.3, 1300), (dur, 600)])
        m.add(tv_filter(x, 'lp', cut, 0.9) * env_points(n, [(0, 0), (0.05, 1), (dur * 0.7, 0.75), (dur, 0)]), at, g, pan_=p)
    for at, dur, notes in ((0.0, 0.34, (146.83, 220.0, 293.66)), (0.36, 0.34, (196.0, 246.94, 392.0)), (0.72, 1.9, (146.83, 293.66, 369.99, 440.0))):
        for i, f in enumerate(notes):
            brass(f, at, dur, -0.4 + 0.27 * i, 0.16)
    for k, f in enumerate((1174.66, 1479.98, 1760.0)):
        m.add(bell(rng, f, 1.4, ratio=2.0, i0=1.3), 0.76 + 0.09 * k, 0.16, pan_=-0.3 + 0.3 * k)
    m.add(noise_hit(rng, 0.25, 1500, 7000, attack=0.01), 0.7, 0.14, pan_=0)
    m.add(thump(rng, 90, 48, 0.4, drive=1.2), 0.72, 0.35, pan_=0)
    return trim(space(m.out(), rng, 'hall', -11), -50)


@snd('ui.help', 'ui', 'ui', 'help for a hard mission is taken', 'debrief or briefing: HELP accepted', 'UI', 58, 1, 2,
     'A warm hand: a soft open chord.', 'Bells D5 A5 F#6 with slow attacks, a D3 swell.', 'About 1 s; kind, not a prize.')
def ui_help(rng):
    m = Mix(1.2, 2)
    for k, (f, p) in enumerate(((587.33, 0), (880.0, -0.3), (1479.98, 0.3))):
        m.add(bell(rng, f, 0.9, ratio=1.0, i0=0.7, attack=0.012), 0.05 * k, 0.34 - 0.07 * k, pan_=p)
    n = ns(0.8)
    m.add(sine(146.83, n) * env_points(n, [(0, 0), (0.12, 1), (0.8, 0)]), 0, 0.2, pan_=0)
    return trim(space(m.out(), rng, 'hall', -13))


# ---------------------------------------------------------------------------------------------------------------------
# ambience beds (stereo 12 s, seamless)
# ---------------------------------------------------------------------------------------------------------------------
BED_L, BED_X = 12.0, 2.0
BED_BAR = ('Seamless 12 s stereo loop (seam z < 4, seam level step < 1.5 dB), no event repeating in an obvious '
           'pattern over a minute, a clear identity for the world, sits 10+ dB under the action (-27 LUFS integrated).')


def bed_noise(rng, alpha, lo, hi, gust_rate=0.3, glo=0.6, ghi=1.0, corr=0.6):
    n = ns(BED_L + BED_X)
    com = bp(colored(rng, n, alpha), lo, hi)
    out = []
    for c in range(2):
        own = bp(colored(rng, n, alpha), lo, hi)
        g = smooth_noise(rng, n, gust_rate, glo, ghi)
        out.append(wrap_loop((corr * com + (1 - corr) * own) * g, BED_L, BED_X))
    return np.vstack(out)


def bed_events(rng, make, rate, pan_w=0.8, wet='out_m', wet_db=-8):
    """events laid circularly into a stereo 12 s buffer"""
    out = np.zeros((2, ns(BED_L)))
    t = rng.uniform(0, 1 / rate)
    while t < BED_L:
        x = make(rng)
        p = rng.uniform(-pan_w, pan_w)
        place_wrap(out, pan(x, p) * math.sqrt(2), t)
        t += rng.exponential(1 / rate) + 0.3
    if wet:
        y = convolve(out, ir(rng, wet), wet_db)
        out = fold_loop(y, BED_L)
    return out


def bird(rng):
    k = int(rng.integers(2, 5))
    m = Mix(0.6, 1)
    f = rng.uniform(2500, 4500)
    for i in range(k):
        n = ns(rng.uniform(0.03, 0.08))
        m.add(fm(chirp_exp(f * rng.uniform(0.9, 1.1), f * rng.uniform(1.1, 1.4), n), 0.5, 0.6, n) * fade(np.ones(n), 0.005, 0.02),
              i * rng.uniform(0.07, 0.12), 0.3)
    return lp(m.out(), 6000) * 0.4


@snd('amb.earth', 'amb', 'amb', 'Earth: wind over land, birds far off, sea on the coast', 'world planet EARTH', 'bed', 10, 1, 2,
     'Open country: a gentle gusting wind, leaves, sparse distant birds, a far sea wash.',
     'Pink wind 60 Hz - 1.5 kHz in slow gusts, high rustle, brown-noise wash, FM bird trills placed circularly with reflections.',
     BED_BAR, loop=BED_L)
def amb_earth(rng):
    w = bed_noise(rng, 1.0, 60, 1500, 0.3, 0.5, 1.0) * 0.6
    r = bed_noise(rng, 0.0, 3000, 9000, 0.8, 0.1, 0.6, 0.3) * 0.08
    s = bed_noise(rng, 2.0, 40, 400, 0.15, 0.5, 1.0, 0.8) * 0.35
    b = bed_events(rng, bird, 0.35, 0.9, 'out_m', -6) * 0.5
    return w + r + s + b


def wave(rng):
    n = ns(5.0)
    x = bp(colored(rng, n, 1), 200, 3000) * env_points(n, [(0, 0), (1.2, 1), (2.0, 0.7), (5.0, 0)]) ** 1.5
    f = hp(white(rng, n), 3000) * env_points(n, [(0, 0), (1.4, 0), (1.8, 0.5), (4.5, 0)]) * 0.3
    return x * 0.5 + f


@snd('amb.sea', 'amb', 'amb', 'Earth sea maps: open ocean, surf', 'world on the sea set (EARTH2 / sea maps)', 'bed', 10, 1, 2,
     'Open ocean: rolling surf in long breaths, foam hiss, a low swell and light wind.',
     'Wave events (1.2 s swell, 3 s fall, foam hiss) every ~4 s placed circularly, brown-noise swell, pink wind.', BED_BAR, loop=BED_L)
def amb_sea(rng):
    s = bed_noise(rng, 2.0, 30, 350, 0.2, 0.6, 1.0, 0.8) * 0.5
    w = bed_noise(rng, 1.0, 200, 2000, 0.3, 0.4, 1.0) * 0.3
    v = np.zeros((2, ns(BED_L)))
    for k, at in enumerate((0.2, 4.1, 8.1)):
        place_wrap(v, pan(wave(rng) * rng.uniform(0.7, 1.0), rng.uniform(-0.6, 0.6)) * math.sqrt(2), at + rng.uniform(-0.3, 0.3))
    for at in (2.2, 6.3, 10.2):
        place_wrap(v, pan(wave(rng) * 0.35, rng.uniform(-0.8, 0.8)) * math.sqrt(2), at + rng.uniform(-0.4, 0.4))
    return s + w + v * 0.7


def creak(rng):
    n = ns(rng.uniform(0.8, 1.6))
    f = chirp_exp(rng.uniform(70, 95), rng.uniform(50, 65), n)
    x = (saw(f, n) * 0.4 + sine(f * 2.01, n) * 0.3) * (0.5 + 0.5 * smooth_noise(rng, n, 25))
    return lp(x, 900) * env_points(n, [(0, 0), (0.5, 1), (n / SR, 0)]) ** 2 * 0.5


@snd('amb.ice', 'amb', 'amb', 'Ice: high cold wind, ice creaks', 'world planet ICE', 'bed', 10, 1, 2,
     'Arctic: a howling wind with drifting resonances, crisp high air, distant ice groaning.',
     'Pink noise through two drifting resonant band-passes (500-1100 Hz), high hiss, low creak events with reflections.', BED_BAR,
     loop=BED_L)
def amb_ice(rng):
    n = ns(BED_L + BED_X)
    out = []
    for c in range(2):
        x = colored(rng, n, 1)
        h = tv_filter(x, 'bp', smooth_noise(rng, n, 0.2, 500, 1100), 6.0) + 0.6 * tv_filter(x, 'bp', smooth_noise(rng, n, 0.25, 700, 1600), 8.0)
        g = smooth_noise(rng, n, 0.25, 0.4, 1.0)
        out.append(wrap_loop(h * g, BED_L, BED_X))
    howl = np.vstack(out) * 0.5
    hi = bed_noise(rng, 0.0, 5000, 14000, 0.5, 0.3, 0.8, 0.3) * 0.05
    cr = bed_events(rng, creak, 0.2, 0.8, 'out_l', -4) * 0.6
    return howl + hi + cr


def bubble(rng):
    return plip(rng, rng.uniform(150, 600), rng.uniform(0.02, 0.06), 1.6) * rng.uniform(0.2, 1.0)


@snd('amb.chem', 'amb', 'amb', 'Chemical: bubbling pools, gas vents', 'world planet CHEMICAL', 'bed', 10, 1, 2,
     'A toxic plain: pools bubbling, gas hissing from vents, a low chemical drone.',
     'Circular bubble grains (rising sines 150-600 Hz), high-passed vent hiss with slow surges, 55/110 Hz drone, big burps.',
     BED_BAR, loop=BED_L)
def amb_chem(rng):
    b = bed_events(rng, bubble, 14, 0.9, 'out_s', -10) * 0.4
    v = bed_noise(rng, 0.0, 1500, 9000, 0.25, 0.2, 1.0, 0.4) * 0.12
    n = ns(BED_L)
    t = tline(n)
    d = (np.sin(2 * math.pi * 55 * t) + 0.5 * np.sin(2 * math.pi * 110.25 * t)) * 0.05
    big = bed_events(rng, lambda r: plip(r, r.uniform(60, 120), 0.12, 1.4), 0.2, 0.6, 'out_s', -8) * 0.6
    return b + v + np.vstack([d, d]) + big


def thunder(rng):
    n = ns(3.0)
    x = np.zeros(n)
    for k in range(int(rng.integers(3, 6))):
        at = rng.uniform(0, 1.5)
        m = ns(rng.uniform(0.4, 1.2))
        place(x, colored(rng, m, 2) * env_ad(m, 0.25, m / SR, shape=2.0), at, rng.uniform(0.4, 1.0))
    return hp(lp(x, 300), 28) * 0.6


@snd('amb.warrior', 'amb', 'amb', 'Warrior (Thorg): heavy air, distant thunder', 'world planet WARRIOR', 'bed', 10, 1, 2,
     'Heavy humid air over a lush world: a dense low wind, insects pulsing, thunder rolling far away.',
     'Brown-noise air, insect band at 4.5 kHz pulsing 30 Hz, thunder events (clusters of low-passed brown bursts) with a large IR.',
     BED_BAR, loop=BED_L)
def amb_warrior(rng):
    a = bed_noise(rng, 2.0, 30, 600, 0.2, 0.6, 1.0, 0.7) * 0.6
    n = ns(BED_L + BED_X)
    ins = []
    for c in range(2):
        x = bp(white(rng, n), 4000, 5200) * (0.5 + 0.5 * np.sin(2 * math.pi * 30 * tline(n))) * smooth_noise(rng, n, 0.2, 0.0, 1.0)
        ins.append(wrap_loop(x, BED_L, BED_X))
    th = bed_events(rng, thunder, 0.17, 0.8, 'out_l', -3) * 0.7
    return a + np.vstack(ins) * 0.04 + th


def clank(rng):
    m = Mix(1.0, 1)
    m.add(thump(rng, 80, 45, 0.2, drive=0), 0, 0.6)
    m.add(tick(rng, [140, 390, 870, 1530], [0.6, 0.4, 0.25, 0.15], [1, .6, .4, .3], exc=0.004, lp_hz=3000), 0, 0.5)
    return lp(m.out(), 2500)


@snd('amb.death', 'amb', 'amb', 'Darkworld: machinery, deck hum, vents', 'world planet DEATH', 'bed', 10, 1, 2,
     'A battle-station deck: a deep electrical hum, distant machinery working in a slow rhythm, vent hiss.',
     '50 Hz hum with harmonics (whole cycles), clanks every 3 s with a large metallic IR, saw whir 220 Hz with 1 Hz tremolo, vents.',
     BED_BAR, loop=BED_L)
def amb_death(rng):
    n = ns(BED_L)
    t = tline(n)
    h = (np.sin(2 * math.pi * 50 * t) + 0.5 * np.sin(2 * math.pi * 100 * t) + 0.3 * np.sin(2 * math.pi * 150 * t)
         + 0.15 * np.sin(2 * math.pi * 200 * t)) * 0.08
    wh = lp(saw(220.0, n), 800) * (0.6 + 0.4 * np.sin(2 * math.pi * 1.0 * t)) * 0.03
    v = bed_noise(rng, 0.0, 2000, 10000, 0.15, 0.3, 0.8, 0.5) * 0.06
    cl = np.zeros((2, n))
    for k in range(4):
        place_wrap(cl, pan(clank(rng), rng.uniform(-0.7, 0.7)), 3.0 * k + rng.uniform(-0.05, 0.05))
    cl = fold_loop(convolve(cl, ir(rng, 'hangar'), -2), BED_L) * 0.5
    return np.vstack([h + wh, h * 0.98 + wh]) + v + cl


def goo(rng):
    n = ns(rng.uniform(0.08, 0.2))
    f = chirp_exp(rng.uniform(250, 450), rng.uniform(90, 160), n, 0.04)
    return lp(fm(f, 0.5, 1.5, n), 1200) * env_ad(n, 0.005, n / SR) * 0.6


@snd('amb.plastic', 'amb', 'amb', 'Plastic: synthetic hum, goo', 'world planet PLASTIC', 'bed', 10, 1, 2,
     'An artificial world: a slowly beating synthetic hum, soft goo bloops, a plastic sheen of air.',
     'Sine cluster 220 / 220.25 / 330.5 Hz (beats whole in 12 s), low-passed FM bloops falling in pitch, low pink air.',
     BED_BAR, loop=BED_L)
def amb_plastic(rng):
    n = ns(BED_L)
    t = tline(n)
    h = (np.sin(2 * math.pi * 220 * t) + np.sin(2 * math.pi * 220.25 * t) + 0.6 * np.sin(2 * math.pi * 330.5 * t)
         + 0.3 * np.sin(2 * math.pi * 110.0 * t)) * 0.03
    a = bed_noise(rng, 1.0, 80, 1000, 0.2, 0.5, 1.0) * 0.25
    g = bed_events(rng, goo, 1.5, 0.8, 'out_s', -10) * 0.4
    return np.vstack([h, h]) + a + g


@snd('amb.space', 'amb', 'amb.quiet', 'Space: near silence, a low drone', 'world planet SPACE', 'bed', 10, 1, 2,
     'The void: a faint low drone and a whisper of high shimmer, almost silence.',
     'Sines 36 / 54 Hz, brown noise low-passed 120 Hz breathing, very soft 2.4-4 kHz partials drifting.', BED_BAR, loop=BED_L)
def amb_space(rng):
    n = ns(BED_L)
    t = tline(n)
    d = (np.sin(2 * math.pi * 36 * t) + 0.6 * np.sin(2 * math.pi * 54 * t)) * 0.1
    r = bed_noise(rng, 2.0, 20, 120, 0.1, 0.5, 1.0, 0.8) * 0.4
    sh = np.zeros(n)
    for f in (2400.0, 3000.0, 3600.0, 4000.0):
        sh += np.sin(2 * math.pi * f * t + rng.random() * 6) * (0.5 + 0.5 * np.sin(2 * math.pi * (1 / 6.0) * t + rng.random() * 6))
    return np.vstack([d, d]) + r + np.vstack([sh, sh[::-1]]) * 0.004


@snd('amb.menu', 'amb', 'amb.quiet', 'the menu backdrop (not music)', 'front end open (title, missions, briefing)', 'bed', 10, 1, 2,
     'A command deck at rest: air handling, a mains hum, far-off machinery and the odd distant console beep.',
     'Pink air 80-900 Hz, 60 Hz hum with harmonics, distant clanks with a hangar IR, faint beeps.', BED_BAR, loop=BED_L)
def amb_menu(rng):
    a = bed_noise(rng, 1.0, 80, 900, 0.15, 0.7, 1.0, 0.7) * 0.4
    n = ns(BED_L)
    t = tline(n)
    h = (np.sin(2 * math.pi * 60 * t) + 0.4 * np.sin(2 * math.pi * 120 * t) + 0.2 * np.sin(2 * math.pi * 180 * t)) * 0.03
    cl = bed_events(rng, lambda r: lp(clank(r), 1500) * 0.5, 0.25, 0.8, 'hangar', -2) * 0.5
    bp_ = bed_events(rng, lambda r: tone(r, r.choice([1174.66, 1318.5, 1760.0]), 0.05) * 0.1, 0.15, 0.8, 'hangar', -4)
    return a + np.vstack([h, h]) + cl + bp_
