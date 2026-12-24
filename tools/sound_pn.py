"""sound_pn.py - the Platinum Notes 4 round trip for idleStarF's sounds (phase 4). Used through make_sounds.py:

    python tools/make_sounds.py --pn-prepare        # templates -> docs/audio/platinum_notes/, input set -> docs/audio/pn_in/,
                                                    # and the empty docs/audio/pn_out/ (oneshots/, loops/) for PN's files
    python tools/make_sounds.py --import-pn [DIR]   # PN's output (docs/audio/pn_out/, or any folder) -> docs/audio/masters_pn/
    python tools/make_sounds.py                     # rebuild: the web set takes masters_pn/ where a file is there

What Platinum Notes is for here: its multiband expansion and compression and its exciter give the procedural masters a
second, "analogue" pass (a mastering program). It is a music tool, so the round trip guards the things games need:
  * no pitch correction (PitchEnabled False), no clipped-peak repair (nothing is clipped), two templates:
    one-shots (fast attacks, keeps transients) and loops & beds (slow, no pumping, no exciter hiss);
  * both templates aim at -20 dB, far under music's -9 .. -12: these sounds have 10-20 dB of crest, and at -12 PN's
    limiter would take more than 3 dB off the attacks of more than half of the one-shots. The level itself does not
    matter, the import sets it;
  * the input set is 96 kHz / 24-bit (PN's nonlinear stages alias less). Loops are tiled three times so PN's
    detectors settle and the middle copy is a steady state. One-shots are repeated with 0.25 s of silence around each
    copy until the file is 4 s long: some last 0.04 s, too short for any loudness meter (400 ms window);
  * the import aligns each file to its input by cross-correlation (PN may add latency), takes the middle copy, crops
    it to the master's length, stitches a loop's seam, removes DC, and re-levels it to its category's loudness target
    and the true-peak ceiling (PN normalises everything to one output volume). A file that no longer resembles its
    master is held back, a missing one is listed, and a PN master is only used while the code master it was made from
    is still the current one (masters_pn/SOURCES.json).
The .pntemplate format: UTF-8 BOM, CRLF, this exact parameter order, the fixed uniqueId; PN's loader rejects any other order.

made with ❤ by idlebg.com
"""
import glob
import hashlib
import json
import os
import re
import sys

import numpy as np
import soundfile as sf
from scipy import signal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sound_dsp as D  # noqa: E402
import sound_recipes as R  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO = os.path.join(ROOT, 'docs', 'audio')
PN_DIR = os.path.join(AUDIO, 'platinum_notes')
PN_IN = os.path.join(AUDIO, 'pn_in')
PN_OUT = os.path.join(AUDIO, 'pn_out')
MASTERS = os.path.join(AUDIO, 'masters')
MASTERS_PN = os.path.join(AUDIO, 'masters_pn')
CATALOG = os.path.join(AUDIO, 'SOUND_CATALOG.json')
PN_SR = 96000
TILE = 3                    # copies of a loop
GAP_S = 0.25                # silence before every copy of a one-shot, and after the last
MIN_S = 4.0                 # a one-shot's input file is at least this long


def layout(n, loop):
    """how a sound of n samples sits in its PN input file: (lead, period, copies, the copy the import takes)"""
    if loop:
        return 0, n, TILE, 1
    g = D.ns(GAP_S)
    copies = max(1, int(np.ceil((D.ns(MIN_S) - g) / (n + g))))
    return g, n + g, copies, copies // 2


def arrange(x, loop):
    """the PN input file of a master (48 kHz, channels first)"""
    n = x.shape[-1]
    lead, period, copies, _ = layout(n, loop)
    if loop:
        return np.concatenate([x] * copies, axis=-1)
    out = np.zeros(x.shape[:-1] + (lead + period * copies,))
    for i in range(copies):
        out[..., lead + i * period:lead + i * period + n] = x
    return out


def file_sha(p):
    with open(p, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()

ORDER = [
    "AnalysisVolume",
    "ClippedPeaksEnabled", "ClippedPeaksMin", "ClippedPeaksMax", "ClippedPeaksPercentage", "ClippedPeaksHeadroom",
    "PitchEnabled", "PitchCents", "PitchType",
    "ExciterPreset",
    "ExpansionEnabled", "ExpansionMin", "ExpansionMax", "ExpansionOutput", "ExpansionHeadroom",
    "Expansion1Threshold", "Expansion1Gain", "Expansion1Ratio", "Expansion1Attack", "Expansion1Release",
    "Expansion2Threshold", "Expansion2Gain", "Expansion2Ratio", "Expansion2Attack", "Expansion2Release",
    "Expansion3Threshold", "Expansion3Gain", "Expansion3Ratio", "Expansion3Attack", "Expansion3Release",
    "Expansion4Threshold", "Expansion4Gain", "Expansion4Ratio", "Expansion4Attack", "Expansion4Release",
    "ExpansionMidpoint1", "ExpansionMidpoint2", "ExpansionMidpoint3",
    "CompressionEnabled", "CompressionMin", "CompressionMax", "CompressionOutput",
    "Compression1Threshold", "Compression1Gain", "Compression1Ratio", "Compression1Attack", "Compression1Release",
    "Compression2Threshold", "Compression2Gain", "Compression2Ratio", "Compression2Attack", "Compression2Release",
    "Compression3Threshold", "Compression3Gain", "Compression3Ratio", "Compression3Attack", "Compression3Release",
    "Compression4Threshold", "Compression4Gain", "Compression4Ratio", "Compression4Attack", "Compression4Release",
    "CompressionMidpoint1", "CompressionMidpoint2", "CompressionMidpoint3",
    "OutputVolume", "OutputMargin", "OutputCharacter",
]


def _bands(kind, th, ratio, att, rel, gain='0.0'):
    out = {}
    for i in range(4):
        b = '%s%d' % (kind, i + 1)
        if kind == 'Expansion':
            out[b + 'Threshold'] = '%.1f' % th[i]
            out[b + 'Gain'] = gain
        else:
            out[b + 'Threshold'] = '%d' % th[i]
            out[b + 'Gain'] = '0'
        out[b + 'Ratio'] = '%.2f' % ratio[i]
        out[b + 'Attack'] = '%d' % att[i]
        out[b + 'Release'] = '%d' % rel[i]
    return out


def template_params(kind):
    """the two presets: 'oneshot' (weapons, impacts, explosions, interface) and 'loop' (engines, beds, warnings)"""
    p = {'AnalysisVolume': '-36.0',
         'ClippedPeaksEnabled': 'false', 'ClippedPeaksMin': '-14.0', 'ClippedPeaksMax': '-14.0',
         'ClippedPeaksPercentage': '99.7', 'ClippedPeaksHeadroom': '1.5',
         'PitchEnabled': 'False', 'PitchCents': '0', 'PitchType': '0',
         'ExpansionEnabled': 'True', 'ExpansionMin': '-36.0', 'ExpansionMax': '0.0', 'ExpansionHeadroom': '4.5',
         'CompressionEnabled': 'True', 'CompressionMin': '0', 'CompressionMax': '-50',
         'OutputMargin': '-1.0'}
    mids = (120, 900, 4000)
    for i, m in enumerate(mids):
        p['ExpansionMidpoint%d' % (i + 1)] = '%d' % m
        p['CompressionMidpoint%d' % (i + 1)] = '%d' % m
    if kind == 'oneshot':
        # punch: light expansion with fast attacks restores the attack the masters' limiter took; gentle glue
        p.update({'ExciterPreset': '1', 'ExpansionOutput': '-20.0', 'CompressionOutput': '-20', 'OutputVolume': '-20.0',
                  'OutputCharacter': '4'})
        p.update(_bands('Expansion', (-24, -24, -26, -28), (1.25, 1.25, 1.2, 1.3), (12, 8, 5, 3), (120, 100, 90, 80)))
        p.update(_bands('Compression', (-24, -24, -25, -26), (1.4, 1.3, 1.25, 1.2), (20, 12, 8, 5), (160, 120, 100, 80)))
    else:
        # steady: slow detectors (no pumping on a loop), almost no expansion, no exciter (it lifts noise beds' hiss)
        p.update({'ExciterPreset': '0', 'ExpansionOutput': '-20.0', 'CompressionOutput': '-20', 'OutputVolume': '-20.0',
                  'OutputCharacter': '3'})
        p.update(_bands('Expansion', (-30, -30, -32, -34), (1.1, 1.12, 1.1, 1.15), (40, 30, 25, 20), (300, 260, 220, 200)))
        p.update(_bands('Compression', (-24, -24, -25, -26), (1.2, 1.2, 1.15, 1.15), (40, 30, 25, 20), (300, 260, 220, 200)))
    return p


TEMPLATES = {
    'oneshot': ('idleStarF SFX one-shots v2',
                'idleStarF game sounds, one-shots (weapons, impacts, explosions, interface). No pitch correction, no '
                'clipped-peak repair, fast multiband expansion for attack, gentle glue. Re-levelled on import by '
                'tools/make_sounds.py --import-pn.'),
    'loop': ('idleStarF SFX loops and beds v2',
             'idleStarF game sounds, loops and ambience beds (engines, alarms, planets). No pitch correction, slow '
             'detectors, no exciter. Loops arrive tiled 3x; the import keeps the middle copy.'),
}


def write_template(path, name, desc, params):
    lines = ['<?xml version="1.0" encoding="utf-8"?>', '<Templates>',
             '  <Template version="1" uniqueId="1D466ABE-2536-4ACC-A49D-D46C3F6DFF23">',
             '    <Name>%s</Name>' % name, '    <Description><![CDATA[%s]]></Description>' % desc,
             '    <BuiltIn>False</BuiltIn>', '    <Default>False</Default>']
    for k in ORDER:
        lines.append('    <%s>%s</%s>' % (k, params[k], k))
    lines += ['  </Template>', '</Templates>']
    with open(path, 'wb') as f:
        f.write(b'\xef\xbb\xbf' + '\r\n'.join(lines).encode('utf-8'))


def write_templates():
    os.makedirs(PN_DIR, exist_ok=True)
    out = []
    for old in glob.glob(os.path.join(PN_DIR, 'idleStarF_sfx_*.pntemplate')):
        os.remove(old)
    for kind, (name, desc) in TEMPLATES.items():
        # a new name per version: PN copies an opened template into its own folder and fails if the name is there
        p = os.path.join(PN_DIR, 'idleStarF_sfx_%s_v2.pntemplate' % kind)
        write_template(p, name, desc, template_params(kind))
        out.append(p)
    return out


def _catalog():
    with open(CATALOG, encoding='utf-8') as f:
        return json.load(f)


def export_input():
    """the masters at 96 kHz / 24-bit in PN's input layout, one-shots and loops apart (one template each)"""
    cat = _catalog()
    n = 0
    for sub in SUBS:
        os.makedirs(os.path.join(PN_IN, sub), exist_ok=True)
        os.makedirs(os.path.join(PN_OUT, sub), exist_ok=True)
        for old in glob.glob(os.path.join(PN_IN, sub, '*.wav')):
            if OURS.match(os.path.basename(old)):           # never a file PN wrote next to its input
                os.remove(old)
    for sid, e in cat['sounds'].items():
        for f in e['files']:
            src = os.path.join(ROOT, f['master'])
            a, sr = sf.read(src, dtype='float64', always_2d=True)
            a = signal.resample_poly(arrange(a.T, bool(e['loop'])), PN_SR, sr, axis=-1).T
            sub = SUBS[1] if e['loop'] else SUBS[0]
            sf.write(os.path.join(PN_IN, sub, os.path.basename(src)), a, PN_SR, subtype='PCM_24')
            n += 1
    return n


def prepare():
    t = write_templates()
    n = export_input()
    print('templates:')
    for p in t:
        print('  ' + os.path.relpath(p, ROOT))
    print('input set: %d files in %s (oneshots/, loops/)' % (n, os.path.relpath(PN_IN, ROOT)))
    print('next, in Platinum Notes (WAV output; by default it writes next to the input, so set the output folder):')
    print('  "%s": pn_in/oneshots -> pn_out/oneshots' % TEMPLATES['oneshot'][0])
    print('  "%s": pn_in/loops -> pn_out/loops' % TEMPLATES['loop'][0])
    print('then: python tools/make_sounds.py --import-pn')


SUBS = ('oneshots', 'loops')
OURS = re.compile(r'^[a-z0-9.]+__v\d+\.wav$')
NAME = re.compile(r'(?:^|[^a-z0-9.])(?P<id>[a-z0-9.]+)__v(?P<k>\d+)')     # PN may add a prefix or a suffix


def _env(x, hop=48):
    m = np.abs(np.atleast_2d(x)).max(axis=0)
    n = len(m) // hop
    return np.sqrt(np.mean(np.square(m[:n * hop].reshape(n, hop)), axis=1)) if n else np.zeros(1)


def _corr(a, b):
    n = min(len(a), len(b))
    a, b = a[:n], b[:n]
    d = np.sqrt(np.sum(a * a) * np.sum(b * b))
    return float(np.sum(a * b) / d) if d > 0 else 0.0


def _peak_lag(y, ref, maxlag):
    c = signal.correlate(y, ref, mode='full', method='fft')
    mid = len(ref) - 1
    lo, hi = max(0, mid - maxlag), min(len(c), mid + maxlag + 1)
    return int(np.argmax(c[lo:hi]) + lo - mid)


def _attack(x, floor_db=-40.0):
    """the first sample within 40 dB of the peak (the meter's onset rule, sound_dsp.measure)"""
    a = np.max(np.abs(np.atleast_2d(x)), axis=0)
    return int(np.argmax(a >= a.max() * 10 ** (floor_db / 20.0)))


def _align(y, ref, maxlag):
    """lag of y against ref (samples, y later = positive): the waveforms' cross-correlation, or the envelopes' where
    PN's crossovers have turned the phase too far for the waveforms to match"""
    a = D.to_mono(ref) if ref.ndim == 2 else ref
    b = D.to_mono(y) if y.ndim == 2 else y
    lag = _peak_lag(b, a, maxlag)
    if _corr(_shift(b, lag), a) < 0.3:
        lag = _peak_lag(_env(b), _env(a), maxlag // 48) * 48
    return lag


def _shift(y, lag):
    return y[..., lag:] if lag >= 0 else np.concatenate([np.zeros(y.shape[:-1] + (-lag,)), y], axis=-1)


def import_dir(path=None):
    """PN output -> docs/audio/masters_pn/<id>__v<k>.wav, matched by the <id>__v<k> in the file name"""
    import make_sounds as M
    path = path or PN_OUT
    files = sorted(glob.glob(os.path.join(path, '**', '*.wav'), recursive=True))
    inputs = {os.path.basename(p): file_sha(p) for s in SUBS for p in glob.glob(os.path.join(PN_IN, s, '*.wav'))}
    files = [f for f in files if inputs.get(os.path.basename(f)) != file_sha(f)]      # PN wrote next to its input
    if not files:
        print('no Platinum Notes .wav files under ' + path)
        return 0
    os.makedirs(MASTERS_PN, exist_ok=True)
    rows, seen, held = [], {}, []
    for fp in files:
        m = NAME.search(os.path.basename(fp))
        if not m or m.group('id') not in R.REG or not 1 <= int(m.group('k')) <= R.REG[m.group('id')]['variants']:
            print('  skip (not one of ours): ' + os.path.basename(fp))
            continue
        sid, k = m.group('id'), int(m.group('k'))
        if (sid, k) in seen:
            print('  skip (%s v%d is already in from %s): %s' % (sid, k, seen[(sid, k)], os.path.basename(fp)))
            continue
        e = R.REG[sid]
        loop = bool(e['loop'])
        mp = os.path.join(MASTERS, '%s__v%d.wav' % (sid, k))
        ref = M.read_wav(mp)
        y = M.fit(M.read_wav(fp), e)                         # resampled to 48 kHz, the sound's channels
        n = ref.shape[-1]
        lead, period, copies, use = layout(n, loop)
        want = arrange(ref, loop)
        if abs(y.shape[-1] - want.shape[-1]) > D.ns(0.6):
            held.append('%s v%d: %.2f s long, its input is %.2f s (another input set, or trimmed)' % (sid, k, y.shape[-1] / D.SR, want.shape[-1] / D.SR))
            continue
        lag = _align(y, want, D.ns(0.3))
        y = _shift(y, lag)
        y = np.pad(y, [(0, 0)] * (y.ndim - 1) + [(0, max(0, want.shape[-1] - y.shape[-1]))])
        at = lead + use * period
        if not loop and not e.get('swell'):
            # a tonal sound can lock one wave cycle off: the silence before each copy shows where the attack really is
            w = D.ns(0.03)
            late = _attack(y[..., at - w:at + n]) - _attack(np.concatenate([np.zeros(ref.shape[:-1] + (w,)), ref], axis=-1))
            if D.ns(0.0005) < abs(late) < w:
                at += late
                y = np.pad(y, [(0, 0)] * (y.ndim - 1) + [(0, w)])
        cut = np.array(y[..., at:at + n], dtype=np.float64, copy=True)
        if not np.isfinite(cut).all() or D.db(np.max(np.abs(cut))) < -60:
            held.append('%s v%d: silent or damaged' % (sid, k))
            continue
        like = _corr(_env(cut), _env(ref))
        if like < 0.6:
            held.append('%s v%d: its shape no longer matches the master (%.2f)' % (sid, k, like))
            continue
        if loop:
            X = D.ns(0.02)
            w = (np.arange(X) + 0.5) / X
            cut[..., :X] = y[..., at + n:at + n + X] * (1 - w) + cut[..., :X] * w     # the seam, stitched
            cut = cut - cut.mean(axis=-1, keepdims=True)
        else:
            # PN lifts the last quiet milliseconds: fade them out again (20 ms, a quarter of a very short sound)
            cut = D.fade(D.dc_block(cut), 0.0005, min(0.02, n / D.SR / 4))
        before = D.measure(ref, loop)
        mode, target = R.TARGETS[e['cat']]
        raw, key = cut, 'lufs_i' if mode == 'i' else 'lufs_m_max'
        for more in (0.0, 3.0, 6.0):                         # PN gives crest back: some need more limiter to be as loud
            cut = M.loudness(raw, mode, target, loop, R.DRIVE.get(e['cat'], 4.0) + more)
            after = D.measure(cut, loop)
            if after[key] >= target - 0.5:
                break
        M.write_wav(os.path.join(MASTERS_PN, '%s__v%d.wav' % (sid, k)), cut)
        seen[(sid, k)] = os.path.basename(fp)
        rows.append((sid, k, lag, like, after['crest_db'] - before['crest_db'], after['centroid_hz'] - before['centroid_hz']))
        src = sources()
        src['%s__v%d.wav' % (sid, k)] = file_sha(mp)
        with open(SOURCES, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(src, f, indent=1, sort_keys=True)
            f.write('\n')
    print('%-16s %3s %7s %6s %9s %11s' % ('id', 'v', 'lag', 'match', 'crest dB', 'centroid Hz'))
    for r in rows:
        print('%-16s %3d %7d %6.2f %+9.1f %+11.0f' % r)
    for h in held:
        print('HELD BACK  ' + h)
    miss = ['%s__v%d' % (i, k) for i, e in R.REG.items() for k in range(1, e['variants'] + 1) if (i, k) not in seen]
    if miss:
        print('no PN version for %d of %d files (they keep the code master): %s%s' % (
            len(miss), len(miss) + len(seen), ', '.join(miss[:12]), ' ...' if len(miss) > 12 else ''))
    print('imported %d files -> %s; now run: python tools/make_sounds.py (the web set takes them), then --check'
          % (len(rows), os.path.relpath(MASTERS_PN, ROOT)))
    return len(rows)


SOURCES = os.path.join(MASTERS_PN, 'SOURCES.json')


def sources():
    """which code master (sha256) each PN master was made from"""
    if os.path.exists(SOURCES):
        with open(SOURCES, encoding='utf-8') as f:
            return json.load(f)
    return {}


def current(name):
    """is there a PN master for this file, made from the code master as it is now?"""
    return os.path.exists(os.path.join(MASTERS_PN, name)) and sources().get(name) == file_sha(os.path.join(MASTERS, name))
