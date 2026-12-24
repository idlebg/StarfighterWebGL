"""sound_dsp.py - DSP building blocks for the idleStarF sound generators (tools/make_sounds.py).

Pure numpy + scipy, 48 kHz float64, deterministic: every random draw comes from the numpy Generator a recipe passes
in, so a sound id + seed always renders the same samples on any machine with the same numpy/scipy major versions.

Contents: envelopes, noise colours, band-limited oscillators and FM, static and time-varying biquads, STFT noise
sculpting, modal resonators, granular scatter, saturation (oversampled), generated room / outdoor impulse responses,
compressor and true-peak limiter, seamless loop wrapping, and the measurements (ITU-R BS.1770-4 loudness, true peak,
crest, centroid, DC, onset, loop seam).

made with ❤ by idlebg.com
"""
import math

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d

SR = 48000
TWO_PI = 2.0 * math.pi


# ---------------------------------------------------------------------------------------------------------------------
# time and envelopes
# ---------------------------------------------------------------------------------------------------------------------
def ns(sec):
    """seconds -> samples"""
    return int(round(sec * SR))


def tline(n):
    return np.arange(n, dtype=np.float64) / SR


def env_points(n, pts, curve='lin'):
    """breakpoint envelope over n samples; pts = [(t_sec, value), ...]. curve 'exp' interpolates in dB (values > 0)."""
    t = tline(n)
    ts = np.array([p[0] for p in pts], dtype=np.float64)
    vs = np.array([p[1] for p in pts], dtype=np.float64)
    if curve == 'exp':
        return np.exp(np.interp(t, ts, np.log(np.maximum(vs, 1e-9))))
    return np.interp(t, ts, vs)


def env_decay(n, t60, delay=0.0):
    """exponential decay reaching -60 dB after t60 seconds (1 before `delay`)"""
    t = np.maximum(tline(n) - delay, 0.0)
    return np.exp(-6.907755 * t / max(t60, 1e-6))


def env_ad(n, attack, t60, delay=0.0, shape=1.0):
    """attack (raised-sine) then exponential decay; shape > 1 makes the attack later and sharper"""
    t = tline(n) - delay
    a = np.clip(t / max(attack, 1e-6), 0.0, 1.0)
    a = (0.5 - 0.5 * np.cos(math.pi * a)) ** shape
    d = np.exp(-6.907755 * np.maximum(t - attack, 0.0) / max(t60, 1e-6))
    out = a * d
    out[t < 0] = 0.0
    return out


def fade(x, fin=0.0, fout=0.0):
    """raised-cosine fade in / out (seconds) on the last axis"""
    x = np.array(x, dtype=np.float64, copy=True)
    n = x.shape[-1]
    if fin > 0:
        k = min(ns(fin), n)
        x[..., :k] *= 0.5 - 0.5 * np.cos(math.pi * np.arange(k) / k)
    if fout > 0:
        k = min(ns(fout), n)
        x[..., n - k:] *= 0.5 + 0.5 * np.cos(math.pi * np.arange(k) / k)
    return x


def pad_to(x, n):
    if x.shape[-1] >= n:
        return x[..., :n]
    shape = list(x.shape)
    shape[-1] = n - x.shape[-1]
    return np.concatenate([x, np.zeros(shape)], axis=-1)


def place(out, x, at_sec, gain=1.0):
    """mix x into out starting at at_sec (mono into mono / stereo into stereo / mono into both channels)"""
    i = ns(at_sec)
    if i >= out.shape[-1]:
        return out
    m = min(x.shape[-1], out.shape[-1] - i)
    if out.ndim == 2 and x.ndim == 1:
        out[:, i:i + m] += gain * x[:m]
    else:
        out[..., i:i + m] += gain * x[..., :m]
    return out


def place_wrap(out, x, at_sec, gain=1.0):
    """mix x into a loop buffer, wrapping around its end (for seamless loops with events)"""
    n = out.shape[-1]
    i = ns(at_sec) % n
    k = 0
    while k < x.shape[-1]:
        m = min(x.shape[-1] - k, n - i)
        if out.ndim == 2 and x.ndim == 1:
            out[:, i:i + m] += gain * x[k:k + m]
        else:
            out[..., i:i + m] += gain * x[..., k:k + m]
        k += m
        i = 0
    return out


# ---------------------------------------------------------------------------------------------------------------------
# noise
# ---------------------------------------------------------------------------------------------------------------------
def white(rng, n):
    return rng.standard_normal(n)


def colored(rng, n, alpha=1.0, lo=10.0):
    """noise with power ~ 1/f^alpha (pink 1, brown 2), unit RMS"""
    w = rng.standard_normal(n)
    W = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    g = 1.0 / np.maximum(f, lo) ** (alpha / 2.0)
    g[0] = 0.0
    x = np.fft.irfft(W * g, n)
    return x / (np.sqrt(np.mean(x * x)) + 1e-12)


def velvet(rng, n, density):
    """sparse random +-1 impulses, `density` per second"""
    x = np.zeros(n)
    k = max(1, int(n * density / SR))
    idx = rng.integers(0, n, k)
    x[idx] = rng.choice([-1.0, 1.0], k)
    return x


def smooth_noise(rng, n, rate, lo=0.0, hi=1.0):
    """slowly wandering control signal: random points every 1/rate s, cosine-interpolated, in [lo, hi]"""
    k = int(n / SR * rate) + 3
    pts = rng.random(k)
    t = tline(n) * rate
    i = np.floor(t).astype(int)
    fr = t - i
    w = 0.5 - 0.5 * np.cos(math.pi * fr)
    v = pts[i] * (1 - w) + pts[i + 1] * w
    return lo + (hi - lo) * v


def periodic_noise(rng, n, rate, lo=0.0, hi=1.0):
    """like smooth_noise, but periodic over n samples (for seamless loops): the last point equals the first"""
    k = max(2, int(round(n / SR * rate)))
    pts = rng.random(k)
    pts = np.append(pts, pts[0])
    t = np.arange(n) / n * k
    i = np.floor(t).astype(int)
    fr = t - i
    w = 0.5 - 0.5 * np.cos(math.pi * fr)
    v = pts[i] * (1 - w) + pts[i + 1] * w
    return lo + (hi - lo) * v


# ---------------------------------------------------------------------------------------------------------------------
# oscillators
# ---------------------------------------------------------------------------------------------------------------------
def _farr(f, n):
    f = np.asarray(f, dtype=np.float64)
    return np.full(n, float(f)) if f.ndim == 0 else f[:n]


def phase(f, n, ph0=0.0):
    """cumulative phase in cycles for a frequency (scalar or per-sample array)"""
    fa = _farr(f, n)
    return ph0 + np.concatenate([[0.0], np.cumsum(fa[:-1])]) / SR


def sine(f, n, ph0=0.0):
    return np.sin(TWO_PI * phase(f, n, ph0))


def _blep(t, dt):
    """polyBLEP residual; t phase in [0,1), dt phase increment"""
    r = np.zeros_like(t)
    a = t < dt
    x = t[a] / dt[a]
    r[a] = x + x - x * x - 1.0
    b = t > 1.0 - dt
    x = (t[b] - 1.0) / dt[b]
    r[b] = x * x + x + x + 1.0
    return r


def saw(f, n, ph0=0.0):
    """band-limited sawtooth (polyBLEP), -1..1"""
    fa = _farr(f, n)
    p = phase(fa, n, ph0) % 1.0
    dt = np.clip(np.abs(fa) / SR, 1e-9, 0.5)
    return 2.0 * p - 1.0 - _blep(p, dt)


def square(f, n, ph0=0.0, pw=0.5):
    fa = _farr(f, n)
    p = phase(fa, n, ph0) % 1.0
    dt = np.clip(np.abs(fa) / SR, 1e-9, 0.5)
    q = (p + (1.0 - pw)) % 1.0
    return (2.0 * p - 1.0 - _blep(p, dt)) - (2.0 * q - 1.0 - _blep(q, dt))


def fm(fc, ratio, index, n, ph0=0.0, fb=0.0):
    """two-operator FM (phase modulation): carrier fc (array ok), modulator fc*ratio, index (array ok)"""
    fca = _farr(fc, n)
    idx = _farr(index, n)
    pm = TWO_PI * phase(fca * ratio, n)
    mod = np.sin(pm)
    if fb:
        mod = np.sin(pm + fb * mod)
    return np.sin(TWO_PI * phase(fca, n, ph0) + idx * mod)


def partials(f0, n, ratios, amps, t60s=None, rng=None, ph_rand=True):
    """additive stack: sum amps[k] * sin(2 pi f0 ratios[k] t), optional per-partial decay"""
    out = np.zeros(n)
    f0a = _farr(f0, n)
    for k, (r, a) in enumerate(zip(ratios, amps)):
        ph = rng.random() if (rng is not None and ph_rand) else 0.0
        fk = f0a * r
        if np.max(fk) >= SR * 0.47:
            continue
        p = np.sin(TWO_PI * phase(fk, n, ph))
        if t60s is not None:
            p *= env_decay(n, t60s[k])
        out += a * p
    return out


def chirp_exp(f0, f1, n, tau=None):
    """exponential pitch glide f0 -> f1; tau (s) makes it an exponential approach instead of a straight log line"""
    if tau is None:
        return f0 * (f1 / f0) ** (np.arange(n) / max(n - 1, 1))
    t = tline(n)
    return f1 + (f0 - f1) * np.exp(-t / tau)


# ---------------------------------------------------------------------------------------------------------------------
# filters
# ---------------------------------------------------------------------------------------------------------------------
def _sos(kind, f, order=2, f2=None):
    ny = SR / 2.0
    if kind == 'bp':
        return signal.butter(order, [max(f, 5) / ny, min(f2, ny * 0.98) / ny], 'bandpass', output='sos')
    return signal.butter(order, min(max(f, 5), ny * 0.98) / ny, 'lowpass' if kind == 'lp' else 'highpass', output='sos')


def lp(x, f, order=2):
    return signal.sosfilt(_sos('lp', f, order), x, axis=-1)


def hp(x, f, order=2):
    return signal.sosfilt(_sos('hp', f, order), x, axis=-1)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(_sos('bp', lo, order, hi), x, axis=-1)


def rbj(kind, f, q=0.707, gain_db=0.0):
    """RBJ cookbook biquad -> (b, a); f scalar"""
    f = min(max(f, 5.0), SR * 0.49)
    w = TWO_PI * f / SR
    c, s = math.cos(w), math.sin(w)
    al = s / (2 * q)
    A = 10 ** (gain_db / 40.0)
    if kind == 'lp':
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]
    elif kind == 'hp':
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]
    elif kind == 'bp':
        b = [al, 0, -al]; a = [1 + al, -2 * c, 1 - al]
    elif kind == 'notch':
        b = [1, -2 * c, 1]; a = [1 + al, -2 * c, 1 - al]
    elif kind == 'peak':
        b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'lowshelf':
        sq = 2 * math.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * c + sq), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - sq)]
        a = [(A + 1) + (A - 1) * c + sq, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - sq]
    elif kind == 'highshelf':
        sq = 2 * math.sqrt(A) * al
        b = [A * ((A + 1) + (A - 1) * c + sq), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - sq)]
        a = [(A + 1) - (A - 1) * c + sq, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - sq]
    else:
        raise ValueError(kind)
    b = np.array(b) / a[0]
    a = np.array(a) / a[0]
    return b, a


def eq(x, kind, f, q=0.707, gain_db=0.0):
    b, a = rbj(kind, f, q, gain_db)
    return signal.lfilter(b, a, x, axis=-1)


def tv_filter(x, kind, f, q=0.707, block=32):
    """time-varying biquad (RBJ) with per-sample cutoff array f (or scalar); coefficients updated every `block`
    samples, filter state carried across blocks (direct form II transposed)"""
    n = x.shape[-1]
    fa = _farr(f, n)
    qa = _farr(q, n)
    out = np.empty(n)
    zi = np.zeros(2)
    for s in range(0, n, block):
        e = min(n, s + block)
        b, a = rbj(kind, float(fa[s]), float(qa[s]))
        out[s:e], zi = signal.lfilter(b, a, x[s:e], zi=zi)
    return out


def dc_block(x, f=12.0):
    return hp(x, f, 1)


def comb(x, delay_s, fb, damp_hz=None):
    """feedback comb (resonance at 1/delay)"""
    d = max(1, ns(delay_s))
    a = np.zeros(d + 1)
    a[0] = 1.0
    a[d] = -fb
    y = signal.lfilter([1.0], a, x)
    return lp(y, damp_hz) if damp_hz else y


# ---------------------------------------------------------------------------------------------------------------------
# spectral sculpting
# ---------------------------------------------------------------------------------------------------------------------
def stft_shape(x, gain_fn, nper=1024):
    """multiply the STFT of x by gain_fn(T, F) (T, F broadcast grids in seconds and Hz) -> same length signal"""
    n = x.shape[-1]
    hop = nper // 4
    f, t, Z = signal.stft(x, SR, nperseg=nper, noverlap=nper - hop, boundary='even', padded=True)
    G = gain_fn(t[None, :], f[:, None])
    _, y = signal.istft(Z * G, SR, nperseg=nper, noverlap=nper - hop, boundary=True)
    return pad_to(y, n)


def band_gain(f, pts):
    """gain over frequency from [(hz, db), ...] interpolated on a log axis"""
    fs = np.log(np.array([p[0] for p in pts], dtype=np.float64))
    gs = np.array([p[1] for p in pts], dtype=np.float64)
    return 10 ** (np.interp(np.log(np.maximum(f, 1.0)), fs, gs) / 20.0)


# ---------------------------------------------------------------------------------------------------------------------
# modal / granular
# ---------------------------------------------------------------------------------------------------------------------
def ping(n, f, t60, amp=1.0, ph=0.0, delay=0.0):
    t = tline(n) - delay
    y = amp * np.exp(-6.907755 * np.maximum(t, 0) / t60) * np.sin(TWO_PI * f * np.maximum(t, 0) + ph)
    y[t < 0] = 0
    return y


def modal_ir(freqs, t60s, amps, dur, rng=None):
    n = ns(dur)
    out = np.zeros(n)
    for k, (f, t6, a) in enumerate(zip(freqs, t60s, amps)):
        if f < SR * 0.47:
            out += ping(n, f, t6, a, rng.random() * TWO_PI if rng is not None else 0.0)
    return out


def resonate(excite, freqs, t60s, amps, dur=None, rng=None):
    """drive a set of modes with an excitation (convolution with their summed impulse response)"""
    dur = dur or (max(t60s) * 1.1)
    ir = modal_ir(freqs, t60s, amps, dur, rng)
    return signal.fftconvolve(excite, ir)[:max(len(excite), len(ir))]


def grains(rng, n, rate_fn, make_grain, t0=0.0, t1=None):
    """Poisson scatter: grain onsets with time-varying rate_fn(t) per second between t0 and t1 seconds;
    make_grain(rng, t) -> (mono array, gain). Returns a mono buffer of n samples."""
    out = np.zeros(n)
    t = t0
    t1 = n / SR if t1 is None else t1
    while t < t1:
        r = max(rate_fn(t), 1e-3)
        t += rng.exponential(1.0 / r)
        if t >= t1:
            break
        g, a = make_grain(rng, t)
        place(out, g * a, t)
    return out


# ---------------------------------------------------------------------------------------------------------------------
# non-linear
# ---------------------------------------------------------------------------------------------------------------------
def sat(x, drive=2.0, asym=0.0, os=4):
    """oversampled tanh saturation, gain-compensated for small signals; asym adds even harmonics"""
    up = signal.resample_poly(x, os, 1, axis=-1)
    y = np.tanh(drive * (up + asym)) - math.tanh(drive * asym)
    y /= drive * (1 - math.tanh(drive * asym) ** 2) if drive else 1.0
    return signal.resample_poly(y, 1, os, axis=-1)[..., :x.shape[-1]]


def ring(x, f, n=None):
    return x * sine(f, x.shape[-1])


# ---------------------------------------------------------------------------------------------------------------------
# space: generated impulse responses
# ---------------------------------------------------------------------------------------------------------------------
def ir_space(rng, dur=1.6, t60_lo=1.6, t60_hi=0.5, predelay=0.012, build=0.03, slaps=(), density_db=0.0,
             lo_cut=60.0, hi_cut=9000.0, stereo=True):
    """generated impulse response (2, n): a diffuse tail with frequency-dependent decay (T60 from t60_lo at 100 Hz to
    t60_hi at 8 kHz), built up over `build` s after `predelay`, plus discrete slaps [(t, db, lowpass_hz, pan)], e.g.
    the ground and the terrain answering an outdoor blast. No direct sound (mix it dry)."""
    n = ns(dur)
    ch = 2 if stereo else 1
    out = np.zeros((ch, n))
    for c in range(ch):
        w = rng.standard_normal(n)

        def g(T, F):
            T60 = np.exp(np.interp(np.log(np.maximum(F, 20.0)), [math.log(100.0), math.log(8000.0)],
                                   [math.log(t60_lo), math.log(t60_hi)]))
            tt = np.maximum(T - predelay, 0.0)
            onset = np.clip((T - predelay) / max(build, 1e-3), 0.0, 1.0)
            return onset * np.exp(-6.907755 * tt / T60)

        d = stft_shape(w, g, 512)
        d = bp(d, lo_cut, hi_cut, 2)
        out[c] = d * 10 ** (density_db / 20.0)
    for (ts, db, lph, pan) in slaps:
        burst = lp(rng.standard_normal(ns(0.004)) * np.hanning(ns(0.004)), lph, 2)
        for c in range(ch):
            pg = (1.0 - pan) if c == 0 else (1.0 + pan)
            pg = pg * 0.5 if ch == 2 else 1.0
            off = ts + (0.0007 * pan if c == 1 else -0.0007 * pan)
            place(out[c], burst * 10 ** (db / 20.0) * pg * 3.0, max(off, 0.0))
    # normalise the tail to unit energy so wet levels are comparable between rooms
    e = np.sqrt(np.sum(out ** 2) / ch)
    return out / (e + 1e-12)


def convolve(x, ir, wet_db=-12.0, dry=1.0):
    """mono or stereo x with a stereo IR -> stereo (2, n + len(ir) - 1 trimmed to the longer)"""
    g = 10 ** (wet_db / 20.0)
    xs = np.vstack([x, x]) if x.ndim == 1 else x
    n = xs.shape[-1] + ir.shape[-1] - 1
    out = np.zeros((2, n))
    out[:, :xs.shape[-1]] += dry * xs
    for c in range(2):
        out[c] += g * signal.fftconvolve(xs[c], ir[c % ir.shape[0]])
    return out


def haas(x, rng, ms=(4.0, 11.0), amount=0.35):
    """decorrelated stereo from mono: a few short delayed, filtered copies differing L/R (keeps the mono sum)"""
    l = np.array(x, dtype=np.float64, copy=True)
    r = np.array(x, dtype=np.float64, copy=True)
    for k in range(3):
        d = ns(rng.uniform(*ms) / 1000.0)
        side = rng.choice([-1.0, 1.0])
        dl = np.concatenate([np.zeros(d), x[:-d]]) if d > 0 else x
        dl = lp(dl, rng.uniform(3000, 9000))
        l += side * amount / 3 * dl
        r -= side * amount / 3 * dl
    return np.vstack([l, r])


def to_mono(x):
    return x if x.ndim == 1 else x.mean(axis=0)


def pan(x, p):
    """equal-power pan of mono x, p in -1..1 -> stereo"""
    a = (p + 1) * math.pi / 4
    return np.vstack([x * math.cos(a), x * math.sin(a)])


# ---------------------------------------------------------------------------------------------------------------------
# dynamics
# ---------------------------------------------------------------------------------------------------------------------
def compress(x, thr_db=-18.0, ratio=3.0, att=0.005, rel=0.12, knee=6.0, makeup_db=0.0, block=64):
    """feed-forward RMS compressor (linked stereo), block-rate detector with attack / release"""
    mono = np.sqrt(np.mean(np.atleast_2d(x) ** 2, axis=0))
    n = mono.shape[-1]
    nb = (n + block - 1) // block
    pad = np.zeros(nb * block)
    pad[:n] = mono ** 2
    lev = 10 * np.log10(np.mean(pad.reshape(nb, block), axis=1) + 1e-12)
    over = lev - thr_db
    gr = np.where(over <= -knee / 2, 0.0, np.where(over >= knee / 2, over * (1 - 1 / ratio),
                  (1 - 1 / ratio) * (over + knee / 2) ** 2 / (2 * knee)))
    ca = math.exp(-block / (SR * att))
    cr = math.exp(-block / (SR * rel))
    g = np.empty(nb)
    s = 0.0
    for i in range(nb):
        c = ca if gr[i] > s else cr
        s = c * s + (1 - c) * gr[i]
        g[i] = s
    gs = np.interp(np.arange(n), np.arange(nb) * block + block / 2, g)
    return x * 10 ** ((makeup_db - gs) / 20.0)


def true_peak(x, os=4):
    up = signal.resample_poly(np.atleast_2d(x), os, 1, axis=-1)
    return float(np.max(np.abs(up)))


def limit(x, ceiling_db=-1.0, look=0.0015, rel=0.06):
    """true-peak limiter: lookahead gain from 4x oversampled peaks, smoothed over the lookahead before the peak and
    released over `rel`; iterated until the true peak is under the ceiling"""
    c = 10 ** (ceiling_db / 20.0)
    y = np.atleast_2d(np.array(x, dtype=np.float64, copy=True))
    n = y.shape[-1]
    idx = np.arange(n, dtype=np.float64)
    for _ in range(8):
        up = np.max(np.abs(signal.resample_poly(y, 4, 1, axis=-1)), axis=0)
        up = np.pad(up, (0, max(0, n * 4 - up.shape[0])))[:n * 4]
        pk = up.reshape(n, 4).max(axis=1)
        if pk.max() <= c * 0.999:
            break
        att = np.maximum(0.0, 20 * np.log10(np.maximum(pk, 1e-12) / (c * 0.985)))     # dB needed per sample
        L = max(2, ns(look))
        hold = maximum_filter1d(att, size=2 * L + 1)                                  # starts L samples early
        r = 20.0 / max(ns(rel), 1)                                                    # release: 20 dB per `rel`
        rel_db = np.maximum.accumulate(hold + idx * r) - idx * r                      # peak hold, linear-dB release
        win = np.hanning(2 * L + 1)
        sm = np.convolve(rel_db, win / win.sum(), mode='same')
        y *= 10 ** (-np.maximum(sm, att) / 20.0)
    return y[0] if np.ndim(x) == 1 else y


# ---------------------------------------------------------------------------------------------------------------------
# loops
# ---------------------------------------------------------------------------------------------------------------------
def wrap_loop(x, loop_sec, xfade_sec):
    """make a seamless loop of loop_sec from a longer render: the material after the loop end is cross-faded
    (equal power) onto the start, so sample L-1 runs into sample 0 exactly as the render ran into sample L"""
    L = ns(loop_sec)
    X = ns(xfade_sec)
    assert x.shape[-1] >= L + X, 'render the loop longer than loop + crossfade'
    y = np.array(x[..., :L], dtype=np.float64, copy=True)
    k = np.arange(X) / X
    fi = np.sin(0.5 * math.pi * k)
    fo = np.cos(0.5 * math.pi * k)
    y[..., :X] = x[..., :X] * fi + x[..., L:L + X] * fo
    return y


# ---------------------------------------------------------------------------------------------------------------------
# measurements
# ---------------------------------------------------------------------------------------------------------------------
_KB1 = np.array([1.53512485958697, -2.69169618940638, 1.19839281085285])
_KA1 = np.array([1.0, -1.69065929318241, 0.73248077421585])
_KB2 = np.array([1.0, -2.0, 1.0])
_KA2 = np.array([1.0, -1.99004745483398, 0.99007225036621])


def _kw(x):
    x = np.atleast_2d(x)
    return signal.lfilter(_KB2, _KA2, signal.lfilter(_KB1, _KA1, x, axis=-1), axis=-1)


def _block_ms(y, win, hop):
    n = y.shape[-1]
    if n < win:
        y = np.pad(y, ((0, 0), (0, win - n)))
        n = win
    sq = np.sum(y ** 2, axis=0)           # channel weights 1 (L, R)
    cs = np.concatenate([[0.0], np.cumsum(sq)])
    starts = np.arange(0, n - win + 1, hop)
    return (cs[starts + win] - cs[starts]) / win


def lufs_integrated(x):
    """ITU-R BS.1770-4 integrated loudness (400 ms blocks, 75 % overlap, -70 LUFS absolute and -10 LU relative gates)"""
    z = _block_ms(_kw(x), ns(0.4), ns(0.1))
    l = -0.691 + 10 * np.log10(z + 1e-15)
    z1 = z[l > -70]
    if not len(z1):
        return -99.0
    lr = -0.691 + 10 * np.log10(np.mean(z1)) - 10
    z2 = z[(l > -70) & (l > lr)]
    return float(-0.691 + 10 * np.log10(np.mean(z2) + 1e-15)) if len(z2) else -99.0


def lufs_momentary_max(x):
    """the loudest 400 ms window (10 ms steps); short sounds are measured zero-padded to 400 ms"""
    z = _block_ms(_kw(x), ns(0.4), ns(0.01))
    return float(-0.691 + 10 * np.log10(np.max(z) + 1e-15))


def lufs_short_max(x):
    z = _block_ms(_kw(x), ns(3.0), ns(0.1))
    return float(-0.691 + 10 * np.log10(np.max(z) + 1e-15))


def db(v):
    return float(20 * np.log10(max(v, 1e-12)))


def measure(x, loop=False):
    """the numbers a replacement is judged by"""
    x2 = np.atleast_2d(x)
    mono = x2.mean(axis=0)
    pk = float(np.max(np.abs(x2)))
    rms = float(np.sqrt(np.mean(x2 ** 2)))
    tp = true_peak(x2)
    spec = np.abs(np.fft.rfft(mono * np.hanning(len(mono)))) ** 2
    fr = np.fft.rfftfreq(len(mono), 1.0 / SR)
    cen = float(np.sum(fr * spec) / (np.sum(spec) + 1e-15))
    thr = pk * 10 ** (-40 / 20)
    on = np.argmax(np.max(np.abs(x2), axis=0) >= thr) if pk > 0 else 0
    m = {
        'duration_s': round(x2.shape[-1] / SR, 4),
        'channels': int(x2.shape[0]),
        'lufs_i': round(lufs_integrated(x2), 2),
        'lufs_m_max': round(lufs_momentary_max(x2), 2),
        'true_peak_dbtp': round(db(tp), 2),
        'sample_peak_dbfs': round(db(pk), 2),
        'crest_db': round(db(pk) - db(rms), 2),
        'centroid_hz': round(cen, 1),
        # DC: a loop's mean over the loop; a one-shot's mean over its last 20 ms (an offset left when the voice ends);
        # a short sound's overall mean is its low-frequency shape, not an offset
        'dc': float('%.2e' % float(np.max(np.abs((x2 if loop else x2[:, -ns(0.02):]).mean(axis=-1))))),
        'clipped_samples': int(np.sum(np.abs(x2) >= 0.9999)),
        'onset_ms': round(float(on) / SR * 1000, 2),
    }
    if loop:
        m.update(seam(x2))
    return m


def seam(x):
    """loop seam, two numbers and their references from the rest of the loop:
    seam_jump_z    the step from the last sample to the first, over the signal's typical sample-to-sample step
    seam_level_db  the level step across the seam (RMS of the 20 ms before vs the 20 ms after, wrapped)
    seam_level_ref_db  the largest such step anywhere else in the loop (10 ms hops): a seam no rougher than the
                   material itself is inaudible as a seam. Both sides under -60 dBFS count as no step."""
    x2 = np.atleast_2d(x)
    d = np.diff(x2, axis=-1)
    sd = float(np.std(d)) + 1e-12
    wrap = np.abs(x2[:, 0] - x2[:, -1])
    w, hop = ns(0.02), ns(0.01)
    p2 = np.mean(x2 ** 2, axis=0)
    n = p2.shape[0]
    c = np.concatenate([[0.0], np.cumsum(np.concatenate([p2, p2[:w]]))])
    pos = np.arange(0, n, hop)

    def rms_at(i):                     # RMS of [i, i + w) wrapped
        return np.sqrt((c[i + w] - c[i]) / w)
    after = rms_at(pos)
    before = rms_at((pos - w) % n)
    floor = 1e-3
    step = np.where(np.maximum(after, before) < floor, 0.0,
                    np.abs(20 * np.log10(np.maximum(after, 1e-9) / np.maximum(before, 1e-9))))
    return {'seam_jump_z': round(float(np.max(wrap) / sd), 2), 'seam_level_db': round(float(step[0]), 2),
            'seam_level_ref_db': round(float(np.max(step[1:])) if len(step) > 1 else 0.0, 2)}


def normalize(x, target, mode='m', tp_ceiling=-1.0):
    """gain to a loudness target (mode 'i' integrated, 'm' momentary max), then the true-peak limiter"""
    cur = lufs_integrated(x) if mode == 'i' else lufs_momentary_max(x)
    y = x * 10 ** ((target - cur) / 20.0)
    if db(true_peak(y)) > tp_ceiling:
        y = limit(y, tp_ceiling)
    return y
