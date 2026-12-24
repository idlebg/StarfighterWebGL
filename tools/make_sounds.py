"""make_sounds.py - render, master, measure and encode every sound of idleStarF (phase 4).

    python tools/make_sounds.py                    # everything: masters, measurements, spectrograms, web set, catalog
    python tools/make_sounds.py --only wpn.laser.1 exp.m    # just these ids (the web set and catalog keep the others)
    python tools/make_sounds.py --list             # the ids with their category and variants
    python tools/make_sounds.py --check            # re-measure the web set against the catalog and the targets, no render
    python tools/make_sounds.py --pn-prepare       # Platinum Notes: the two templates + the 96 kHz input set (docs/audio/pn_in/) + pn_out/
    python tools/make_sounds.py --pn-template      # only the templates (docs/audio/platinum_notes/)
    python tools/make_sounds.py --import-pn [DIR]  # take Platinum Notes' output (docs/audio/pn_out/) back in (tools/sound_pn.py, docs/audio/README.md)
    python tools/make_sounds.py --audit F.wav ...  # measure a delivered replacement against its sound's targets (--as ID)

The generators are tools/sound_recipes.py (one seeded function per id) on top of tools/sound_dsp.py. Seeds come from
the id (crc32) and the variant number, so the same id renders the same samples every time.

Outputs
  docs/audio/masters/<id>__v<k>.wav      48 kHz / 24-bit masters (git-ignored, regenerated)
  docs/audio/masters_pn/<id>__v<k>.wav   Platinum Notes versions after --import-pn (git-ignored)
  docs/audio/replacements/<id>__v<k>.wav accepted replacements from other tools (committed; REPLACEMENTS.json holds
                                         who made each and its licence); they win over the code and PN versions
  docs/audio/spectrograms/<id>.png       waveform + spectrogram of variant 1 (git-ignored)
  demo/data/sfx_<group>.js               the web set: Ogg Opus, base64, read by demo/js/sf_sound_bank.js
  docs/audio/SOUND_CATALOG.json          the catalog: every id, its event, trigger, design, targets, measurements, hashes

made with ❤ by idlebg.com
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor
import zlib

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sound_dsp as D  # noqa: E402
import sound_recipes as R  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO = os.path.join(ROOT, 'docs', 'audio')
MASTERS = os.path.join(AUDIO, 'masters')
MASTERS_PN = os.path.join(AUDIO, 'masters_pn')
REPL = os.path.join(AUDIO, 'replacements')
REPL_INFO = os.path.join(REPL, 'REPLACEMENTS.json')
SPECS = os.path.join(AUDIO, 'spectrograms')
DATA = os.path.join(ROOT, 'demo', 'data')
CATALOG = os.path.join(AUDIO, 'SOUND_CATALOG.json')
CATALOG_JS = os.path.join(AUDIO, 'sound_catalog.js')     # the same catalog for the page to listen, workshop/sounds/listen.html (file://, no fetch)
VERSION = '1.1'
GROUPS = ['wpn', 'exp', 'ship', 'ui', 'amb']
GROUP_NAMES = {'wpn': 'weapons, enemy fire', 'exp': 'impacts, explosions, debris', 'ship': 'engines, the ship, big ships',
               'ui': 'warnings, pickups, interface, stings', 'amb': 'ambience beds per planet'}
# web encode: Ogg Opus kbps per channel layout (one-shot mono / stereo, beds)
KBPS = {'mono': 44, 'stereo': 64, 'bed': 56}
LICENCE = 'MIT (own procedural work, idleStarF; no sample of the original game or of any sound pack)'


def seed_of(sid, k):
    return (zlib.crc32(sid.encode('utf-8')) & 0x7FFFFFFF) + 1000 * k


def render(sid, k):
    """generator -> cleaned, normalised, limited float array ((n,) or (2, n))"""
    e = R.REG[sid]
    rng = np.random.default_rng(seed_of(sid, k))
    x = np.asarray(e['fn'](rng), dtype=np.float64)
    if e['channels'] == 1 and x.ndim == 2:
        x = D.to_mono(x)
    if e['channels'] == 2 and x.ndim == 1:
        x = np.vstack([x, x])
    loop = e['loop']
    if loop:
        L = D.ns(loop)
        assert x.shape[-1] == L, '%s renders %d samples, its loop is %d' % (sid, x.shape[-1], L)
        x = x - x.mean(axis=-1, keepdims=True)                     # DC without a filter (a filter would mark the seam)
    else:
        x = D.dc_block(x)
        if not e.get('swell'):
            x = lead_trim(x)                                       # the sound starts when it is called
        x = D.fade(x, 0.0005, 0)                                   # no click at the start
    mode, target = R.TARGETS[e['cat']]
    x = loudness(x, mode, target, bool(loop), R.DRIVE.get(e['cat'], 4.0))
    return x


def lead_trim(x, floor_db=-50.0, keep=0.0005):
    """drop the near-silence before the first event (a render may place its first layer a little late)"""
    a = np.max(np.abs(np.atleast_2d(x)), axis=0)
    i = int(np.argmax(a >= a.max() * 10 ** (floor_db / 20.0)))
    i = max(0, i - D.ns(keep))
    return x[..., i:]


def loudness(x, mode, target, loop, max_drive_db=4.0):
    """gain to the target, then the true-peak limiter (circular for loops: the seam is limited like any other sample).
    Transient sounds whose peaks hit the ceiling first are driven into the limiter, at most max_drive_db, until the
    target is met."""
    meas = (lambda z: D.lufs_integrated(z)) if mode == 'i' else (lambda z: D.lufs_momentary_max(z))

    def lim(y):
        if D.db(D.true_peak(y)) <= R.TP_CEILING:
            return y
        if loop:
            n = y.shape[-1]
            return D.limit(np.concatenate([y, y, y], axis=-1), R.TP_CEILING)[..., n:2 * n]
        # a release longer than the sound only turns the whole sound down: short sounds get a fast one
        return D.limit(y, R.TP_CEILING, rel=min(0.06, max(0.006, y.shape[-1] / D.SR / 8)))

    g = target - meas(x)
    y = lim(x * 10 ** (g / 20.0))
    extra = 0.0
    for _ in range(6):
        short = target - meas(y)
        if short < 0.3 or extra >= max_drive_db:
            break
        extra = min(max_drive_db, extra + short)
        y = lim(x * 10 ** ((g + extra) / 20.0))
    return y


def write_wav(path, x):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sf.write(path, x.T if x.ndim == 2 else x, D.SR, subtype='PCM_24')


def read_wav(path):
    a, sr = sf.read(path, dtype='float64', always_2d=True)
    if sr != D.SR:
        from scipy import signal
        a = signal.resample_poly(a, D.SR, sr, axis=0)
    a = a.T
    return a[0] if a.shape[0] == 1 else a


PAD = 960          # 20 ms of context each side of the web copy; the bank crops it after decoding (data field 'pad')


def padded(x, loop):
    """Opus damages the first and last few ms of a stream (the codec's overlap has nothing to overlap with).
    One-shots get 20 ms of silence before and after, loops get 20 ms of their own wrap on each side, so the part
    the game plays is coded with real context and the seam and the attack survive."""
    if loop:
        return np.concatenate([x[..., -PAD:], x, x[..., :PAD]], axis=-1)
    z = np.zeros(x.shape[:-1] + (PAD,))
    return np.concatenate([z, x, z], axis=-1)


def web_view(dec, n, loop):
    """what the game plays from a decoded web copy: the middle n samples; for a loop the first PAD samples are
    cross-faded from the codec's continuation past the end, so the wrap is a run of consecutive decoded samples
    (the same stitch as SF.SoundBank in demo/js/sf_sound_bank.js)"""
    y = np.array(dec[..., PAD:PAD + n], dtype=np.float64, copy=True)
    if loop:
        w = (np.arange(PAD) + 0.5) / PAD
        y[..., :PAD] = dec[..., PAD + n:PAD + n + PAD] * (1 - w) + y[..., :PAD] * w
    return y


def web_encode(x, e):
    """the web copy: padded Ogg Opus. The codec takes some level away from noisy sounds and adds overshoot to sharp
    ones, so the encoder's input is re-gained (to the master's loudness) and, if needed, limited a little lower, and
    encoded again, until the decoded copy matches the master within 0.3 LU and stays under the ceiling + 0.5 dB"""
    loop = bool(e['loop'])
    mode = R.TARGETS[e['cat']][0]
    meas = D.lufs_integrated if mode == 'i' else D.lufs_momentary_max
    n = x.shape[-1]
    want = meas(x)
    src = x
    best = None
    for _ in range(10):
        b = opus_bytes(padded(src, loop), kbps_for(e, n))
        y = web_view(decode(b), n, loop)
        dl = meas(y) - want
        over = D.db(D.true_peak(y)) - (R.TP_CEILING + 0.5)
        # under the ceiling and at the master's level beats under the ceiling only, beats the least bad
        score = (0 if over <= 0 and abs(dl) <= 0.3 else 1 if over <= 0 and abs(dl) <= 1.0 else 2, abs(dl) + max(0.0, over) * 3)
        if best is None or score < best[0]:
            best = (score, b, y)
        if abs(dl) <= 0.3 and over <= 0:
            break
        src = src * 10 ** (-dl / 20.0)
        tp = D.db(D.true_peak(src))
        c = min(R.TP_CEILING, tp - max(0.0, over) - 0.2) if over > 0 else R.TP_CEILING
        if tp > c:
            if loop:
                src = D.limit(np.concatenate([src, src, src], axis=-1), c)[..., n:2 * n]
            else:
                src = D.limit(src, c)
    return ogg_reserial(best[1]), best[2]


OGG_SERIAL = 0x53465831     # 'SFX1': libsndfile picks a random stream serial per encode; a fixed one keeps builds identical
_OGG_CRC = []


def ogg_reserial(b, serial=OGG_SERIAL):
    """the same Ogg stream with a fixed serial number and its page CRCs recomputed (CRC-32, poly 0x04c11db7, unreflected)"""
    if not _OGG_CRC:
        for i in range(256):
            c = i << 24
            for _ in range(8):
                c = ((c << 1) ^ 0x04c11db7) if c & 0x80000000 else (c << 1)
            _OGG_CRC.append(c & 0xffffffff)
    out = bytearray(b)
    p = 0
    while p < len(out):
        if out[p:p + 4] != b'OggS':
            raise ValueError('not an Ogg page at %d' % p)
        nseg = out[p + 26]
        end = p + 27 + nseg + sum(out[p + 27:p + 27 + nseg])
        out[p + 14:p + 18] = serial.to_bytes(4, 'little')
        out[p + 22:p + 26] = b'\0\0\0\0'
        c = 0
        for byte in out[p:end]:
            c = ((c << 8) & 0xffffffff) ^ _OGG_CRC[((c >> 24) ^ byte) & 255]
        out[p + 22:p + 26] = c.to_bytes(4, 'little')
        p = end
    return bytes(out)


def opus_bytes(x, kbps):
    """Ogg Opus at about kbps (libsndfile maps compression level 0..1 to ~256..6 kbps per channel)"""
    ch = 1 if x.ndim == 1 else x.shape[0]
    lvl = min(0.98, max(0.0, 1.0 - (kbps / ch - 6.0) / 250.0))
    b = io.BytesIO()
    sf.write(b, x.T if x.ndim == 2 else x, D.SR, format='OGG', subtype='OPUS', compression_level=lvl)
    return b.getvalue()


def decode(b):
    a, sr = sf.read(io.BytesIO(b), dtype='float64', always_2d=True)
    a = a.T
    return a[0] if a.shape[0] == 1 else a


def kbps_for(e, n=None):
    """beds and loops at the base rates; one-shots under a second (sharp, tiny) at 1.5x, which keeps the codec's
    overshoot and level loss on their attacks small for a few kB"""
    if e['persp'] == 'bed':
        return KBPS['bed']
    k = KBPS['stereo'] if e['channels'] == 2 else KBPS['mono']
    if not e['loop'] and n is not None and n < D.SR:
        k = int(k * 1.5)
    return k


def sha(b):
    return hashlib.sha256(b).hexdigest()


def spectrogram(sid, x, path):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from scipy import signal
    mono = D.to_mono(x)
    fig, ax = plt.subplots(2, 1, figsize=(9, 3.6), dpi=90, gridspec_kw={'height_ratios': [1, 2.4]}, sharex=True)
    t = np.arange(len(mono)) / D.SR
    ax[0].plot(t, mono, lw=0.4, color='#36c')
    ax[0].set_ylim(-1, 1)
    ax[0].set_yticks([-1, 0, 1])
    ax[0].set_title('%s  ·  %.2f s  ·  %s' % (sid, len(mono) / D.SR, R.REG[sid]['event']), fontsize=8, loc='left')
    nper = 1024 if len(mono) > D.SR * 0.5 else 256
    f, tt, S = signal.spectrogram(mono, D.SR, nperseg=nper, noverlap=nper * 3 // 4)
    S = 10 * np.log10(S + 1e-14)
    ax[1].pcolormesh(tt, f, S, shading='auto', cmap='magma', vmin=S.max() - 90, vmax=S.max())
    ax[1].set_yscale('symlog', linthresh=200)
    ax[1].set_ylim(20, 24000)
    ax[1].set_ylabel('Hz', fontsize=7)
    ax[1].set_xlabel('s', fontsize=7)
    for a in ax:
        a.tick_params(labelsize=6)
    fig.tight_layout()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fig.savefig(path)
    plt.close(fig)


def load_catalog():
    if os.path.exists(CATALOG):
        with open(CATALOG, encoding='utf-8') as f:
            return json.load(f)
    return None


def public(e):
    return {k: v for k, v in e.items() if k not in ('fn',)}


def spec_block():
    return {
        'sample_rate': D.SR,
        'master_format': 'WAV, 48 kHz, 24-bit PCM, mono or stereo as listed per sound',
        'web_format': 'Ogg Opus (48 kHz), base64 in demo/data/sfx_<group>.js; about %d kbps mono, %d kbps stereo, '
                      '%d kbps stereo beds' % (KBPS['mono'], KBPS['stereo'], KBPS['bed']),
        'true_peak_ceiling_dbtp': R.TP_CEILING,
        'loudness_targets': {k: {'mode': 'momentary max (400 ms)' if v[0] == 'm' else 'integrated', 'lufs': v[1]}
                             for k, v in R.TARGETS.items()},
        'max_limiter_drive_db': R.DRIVE,
        'web_padding_samples': PAD,
        'web_bitrate_rule': 'beds %d kbps; loops and one-shots of 1 s or more %d kbps mono, %d kbps stereo; '
                            'shorter one-shots 1.5x' % (KBPS['bed'], KBPS['mono'], KBPS['stereo']),
        'tolerances': {'loudness_lu': 1.0, 'web_vs_master_lu': 1.0, 'web_true_peak_over_ceiling_db': 0.5,
                       'onset_ms_max_one_shot': 5.0, 'dc_max': 0.001,
                       'web_dc_max': 0.003, 'seam_jump_z_max': 4.0,
                       'seam_level_db_max': 1.5, 'clipped_samples': 0},
        'seed_rule': 'crc32(id) & 0x7fffffff + 1000 * variant (variants count from 1)',
        'licence': LICENCE,
    }


def replacements():
    if os.path.exists(REPL_INFO):
        with open(REPL_INFO, encoding='utf-8') as f:
            return json.load(f)
    return {}


def rel(p):
    return os.path.relpath(p, ROOT).replace('\\', '/')


def build_sound(sid, from_pn, repl, prev_files, prev_b64):
    """every variant of one sound: render, pick the master the game uses (an accepted replacement, the Platinum Notes
    version, or the code's own), encode, measure. Returns (the catalog's file entries, lines to print)"""
    import sound_pn
    e = R.REG[sid]
    loop = bool(e['loop'])
    files, log = [], []
    for k in range(1, e['variants'] + 1):
        name = '%s__v%d.wav' % (sid, k)
        mp, pn, rp = (os.path.join(d, name) for d in (MASTERS, MASTERS_PN, REPL))
        x = render(sid, k)
        write_wav(mp, x)
        with open(mp, 'rb') as f:
            msha = sha(f.read())
        src, lic, used = 'code', LICENCE, mp
        old = prev_files[k - 1] if prev_files and len(prev_files) >= k else None
        if os.path.exists(rp):
            # an accepted replacement, re-levelled to its category like everything else
            info = repl.get(name, {})
            mode, target = R.TARGETS[e['cat']]
            x = loudness(fit(read_wav(rp), e), mode, target, loop, R.DRIVE.get(e['cat'], 4.0))
            src, lic, used = 'replacement: ' + info.get('by', '?'), info.get('licence', '?'), rp
        elif from_pn and sound_pn.current(name):
            x, src, used = read_wav(pn), 'platinum-notes', pn
        elif from_pn and old and old['source'] == 'platinum-notes':
            if old['master_sha256'] == msha and prev_b64:
                # the PN master is not on this machine (git-ignored) but its sound has not changed: keep the web copy
                files.append(dict(old, _b64=prev_b64[k - 1]))
                log.append('  %-16s v%d  kept: its Platinum Notes master is not here (--no-pn drops it)' % (sid, k))
                continue
            log.append('  %-16s v%d  recipe changed since its Platinum Notes pass: back to the code master' % (sid, k))
        b, y = web_encode(x, e)
        mm, mw = D.measure(x, loop), D.measure(y, loop)
        files.append({'variant': k, 'seed': seed_of(sid, k), 'master': rel(mp), 'master_sha256': msha, 'source': src,
                      'master_used': rel(used), 'licence': lic, 'web_sha256': sha(b), 'web_bytes': len(b),
                      'samples': int(x.shape[-1]), 'measure_master': mm, 'measure_web': mw,
                      '_b64': base64.b64encode(b).decode('ascii')})
        if k == 1:
            spectrogram(sid, x, os.path.join(SPECS, sid + '.png'))
        log.append('  %-16s v%d  %5.2f s  %s  LUFS-M %6.1f  I %6.1f  TP %5.1f  %5.1f kB%s%s' % (
            sid, k, mm['duration_s'], 'st' if e['channels'] == 2 else 'mo', mm['lufs_m_max'], mm['lufs_i'],
            mm['true_peak_dbtp'], len(b) / 1024, ('  seam z %.1f' % mm['seam_jump_z']) if loop else '',
            '' if src == 'code' else '  ' + src))
    return files, log


def build(only=None, from_pn=True, jobs=8):
    old = load_catalog() or {'sounds': {}}
    repl = replacements()
    ids = list(R.REG.keys())
    cat = {'version': VERSION, 'spec': spec_block(), 'sounds': {}}
    web = {g: {} for g in GROUPS}
    total = 0
    prev = {i: old['sounds'][i]['files'] for i in ids if i in old['sounds']}
    # with --only everything else stays as it is, also in a fresh clone, which has no masters: its web copies are in demo/data/
    todo = [i for i in ids if not only or i in only or len(prev.get(i, [])) != R.REG[i]['variants']]
    b64 = {i: web_from_data(i) for i in prev}
    with ProcessPoolExecutor(max_workers=max(1, min(jobs, len(todo)))) as ex:
        runs = {i: ex.submit(build_sound, i, from_pn, repl, prev.get(i), b64.get(i)) for i in todo}
        built = {}
        for i in todo:
            built[i], log = runs[i].result()
            print('\n'.join(log), flush=True)
    for sid in ids:
        e = R.REG[sid]
        files = built[sid] if sid in built else prev[sid]
        entry = public(e)
        entry['version'] = VERSION
        lics = sorted(set(f.get('licence', LICENCE) for f in files))
        entry['licence'] = lics[0] if len(lics) == 1 else 'per file: ' + ' / '.join(lics)
        entry['target'] = {'mode': R.TARGETS[e['cat']][0], 'lufs': R.TARGETS[e['cat']][1], 'true_peak_dbtp': R.TP_CEILING}
        entry['spectrogram'] = 'docs/audio/spectrograms/%s.png' % sid
        entry['files'] = files
        entry_b64 = [f.get('_b64') for f in entry['files']]
        if any(b is None for b in entry_b64):
            # unchanged sound: the web bytes come from the current data file
            entry_b64 = b64[sid]
        for f, b in zip(entry['files'], entry_b64):
            total += f['web_bytes']
        e2 = dict(entry)
        e2['files'] = [{k: v for k, v in f.items() if k != '_b64'} for f in entry['files']]
        cat['sounds'][sid] = e2
        web[e['group']][sid] = {'ch': e['channels'], 'loop': e['loop'] or 0, 'prio': e['prio'], 'bus': e['bus'],
                                'persp': e['persp'], 'pad': PAD, 'n': [f['samples'] for f in entry['files']], 'v': entry_b64}
    write_data(web)
    with open(CATALOG, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(cat, f, indent=1, ensure_ascii=False)
        f.write('\n')
    write_catalog_js(cat)
    write_inventory()
    print('web set: %d sounds, %d files, %.2f MB Opus (%.2f MB as base64)' % (
        len(cat['sounds']), sum(len(s['files']) for s in cat['sounds'].values()), total / 1e6, total * 4 / 3 / 1e6))
    return cat


INVENTORY = os.path.join(AUDIO, 'SOUND_INVENTORY.md')
FAMILIES = [('wpn', 'Player weapons'), ('enm', 'Enemy fire'), ('warn', 'Warnings'), ('cue', 'Cues of the gameplay options'),
            ('imp', 'Impacts and damage'),
            ('dmg', None), ('exp', 'Explosions'), ('deb', 'Debris and fire'), ('fire', None), ('eng', 'The ship: engine'),
            ('big', 'The ship and the big ships'), ('ship', None), ('pick', 'Pickups'), ('ui', 'Interface'),
            ('amb', 'Ambience beds')]


def write_inventory():
    """the inventory table of docs/audio/SOUND_INVENTORY.md, from the registry (between its two markers)"""
    rows = ['| id | event | trigger (sim event -> the call before phase 4) | persp. | prio | type | variants | before phase 4 |',
            '|---|---|---|---|---|---|---|---|']
    had = 0
    for fam, title in FAMILIES:
        ids = [i for i in R.REG if i.split('.')[0] == fam]
        if title and ids:
            rows.append('| **%s** | | | | | | | |' % title)
        for sid in ids:
            e = R.REG[sid]
            silent = e['today'] in ('-', '', None)
            had += 0 if silent else 1
            kind = ('loop %.1f s' % e['loop']) if e['loop'] else ('swell' if e.get('swell') else 'one-shot')
            var = str(e['variants']) + ((', ' + e['pitch']) if e['pitch'] else '')
            trig = e['trigger'].replace(' (silent today)', ' (silent before)').replace('|', '/')
            rows.append('| `%s` | %s | %s | %s | %d | %s | %s | %s |' % (sid, e['event'], trig, e['persp'], e['prio'], kind, var,
                                                                    'silent' if silent else e['today'].replace('|', '/')))
    rows.append('')
    rows.append('%d ids, %d files. %d had a synth sound before phase 4; the other %d were silent.' % (
        len(R.REG), sum(e['variants'] for e in R.REG.values()), had, len(R.REG) - had))
    txt = open(INVENTORY, encoding='utf-8').read()
    a, b = '<!-- inventory:start (generated by tools/make_sounds.py) -->', '<!-- inventory:end -->'
    if a not in txt:
        i, j = txt.index('## Inventory'), txt.index('## Not in this run')
        txt = txt[:i] + '## Inventory\n\n' + a + '\n' + b + '\n\n' + txt[j:]
    i, j = txt.index(a) + len(a), txt.index(b)
    txt = txt[:i] + '\n' + '\n'.join(rows) + '\n' + txt[j:]
    with open(INVENTORY, 'w', encoding='utf-8', newline='\n') as f:
        f.write(txt)


def write_catalog_js(cat=None):
    cat = cat or load_catalog()
    with open(CATALOG_JS, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// sound_catalog.js - docs/audio/SOUND_CATALOG.json as a script, for pages opened by double-click. Generated by tools/make_sounds.py.\n')
        f.write('window.SF_SOUND_CATALOG = ')
        json.dump(cat, f, separators=(',', ':'), ensure_ascii=False)
        f.write(';\n')


_DATA_CACHE = {}


def web_from_data(sid):
    g = R.REG[sid]['group']
    if g not in _DATA_CACHE:
        p = os.path.join(DATA, 'sfx_%s.js' % g)
        txt = open(p, encoding='utf-8').read()
        m = re.search(r'd = (\{.*?\});\n  for \(var k', txt, re.S)
        _DATA_CACHE[g] = json.loads(m.group(1))
    return _DATA_CACHE[g][sid]['v']


def write_data(web):
    for g in GROUPS:
        p = os.path.join(DATA, 'sfx_%s.js' % g)
        body = json.dumps(web[g], separators=(',', ':'))
        head = ('// sfx_%s.js - %s. Generated by tools/make_sounds.py from tools/sound_recipes.py: do not edit.\n'
                '// Ogg Opus 48 kHz, base64, one string per variant, padded by `pad` samples each side (cropped after decoding);\n'
                '// decoded on first use by demo/js/sf_sound_bank.js. n = the samples the game plays.\n'
                '// Our own procedural sounds (%s). Catalog: docs/audio/SOUND_CATALOG.json\n' % (g, GROUP_NAMES[g], 'MIT'))
        js = head + '(function (root) {\n  \'use strict\';\n  var S = root.SF_SFX = root.SF_SFX || {}, d = ' + body + \
            ';\n  for (var k in d) S[k] = d[k];\n})(typeof window !== \'undefined\' ? window : globalThis);\n'
        # one line per sound keeps diffs readable
        js = js.replace('},"', '},\n"')
        with open(p, 'w', encoding='utf-8', newline='\n') as f:
            f.write(js)


def check(quiet=False):
    """re-decode the web set and compare with the catalog and the targets"""
    cat = load_catalog()
    tol = cat['spec']['tolerances']
    pad = cat['spec']['web_padding_samples']
    bad = []
    for sid, e in cat['sounds'].items():
        vs = web_from_data(sid)
        for f, b64 in zip(e['files'], vs):
            b = base64.b64decode(b64)
            tag = '%s v%d' % (sid, f['variant'])
            if sha(b) != f['web_sha256']:
                bad.append('%s: web bytes differ from the catalog' % tag)
            y = decode(b)
            if y.shape[-1] != f['samples'] + 2 * pad:
                bad.append('%s: web decodes to %d samples, expected %d' % (tag, y.shape[-1], f['samples'] + 2 * pad))
            mm, mw = f['measure_master'], f['measure_web']
            key = 'lufs_m_max' if e['target']['mode'] == 'm' else 'lufs_i'
            if abs(mm[key] - e['target']['lufs']) > tol['loudness_lu']:
                bad.append('%s: master %s %.1f vs target %.1f' % (tag, key, mm[key], e['target']['lufs']))
            if abs(mw[key] - mm[key]) > tol['web_vs_master_lu']:
                bad.append('%s: web %s %.1f vs master %.1f' % (tag, key, mw[key], mm[key]))
            if mm['true_peak_dbtp'] > e['target']['true_peak_dbtp'] + 0.05:
                bad.append('%s: master true peak %.2f dBTP' % (tag, mm['true_peak_dbtp']))
            if mw['true_peak_dbtp'] > e['target']['true_peak_dbtp'] + tol['web_true_peak_over_ceiling_db']:
                bad.append('%s: web true peak %.2f dBTP' % (tag, mw['true_peak_dbtp']))
            for m, w in ((mm, 'master'), (mw, 'web')):
                if m['clipped_samples'] > tol['clipped_samples'] or abs(m['dc']) > tol['dc_max' if w == 'master' else 'web_dc_max']:
                    bad.append('%s: %s clipped %d, dc %.4f' % (tag, w, m['clipped_samples'], m['dc']))
                if e['loop'] and (m['seam_jump_z'] > tol['seam_jump_z_max'] or
                                  m['seam_level_db'] > max(tol['seam_level_db_max'], m['seam_level_ref_db'] + 0.5)):
                    bad.append('%s: %s loop seam z %.1f, step %.1f dB (elsewhere up to %.1f)' % (
                        tag, w, m['seam_jump_z'], m['seam_level_db'], m['seam_level_ref_db']))
            if not e['loop'] and not e.get('swell') and mm['onset_ms'] > tol['onset_ms_max_one_shot']:
                bad.append('%s: onset %.1f ms' % (tag, mm['onset_ms']))
    if not quiet:
        for b in bad:
            print('  !! ' + b)
        print('check: %d sounds, %d files, %d problems' % (len(cat['sounds']), sum(len(e['files']) for e in cat['sounds'].values()), len(bad)))
    return not bad


def fit(x, e):
    """a delivered file in the sound's channel layout"""
    if e['channels'] == 1 and x.ndim == 2:
        return D.to_mono(x)
    if e['channels'] == 2 and x.ndim == 1:
        return np.vstack([x, x])
    return x


def audit(paths, as_id=None):
    """the measured half of the acceptance gate for a replacement (the other half is somebody's ears on the audition page)"""
    cat = load_catalog()
    tol = cat['spec']['tolerances']
    ok_all = True
    for p in paths:
        name = os.path.basename(p)
        m = re.match(r'^([a-z0-9.]+)__v(\d+)', name)
        sid = as_id or (m.group(1) if m else None)
        print('%s  ->  %s' % (p, sid))
        if sid not in cat['sounds']:
            print('  FAIL  unknown sound id (name the file <id>__v<k>.wav or pass --as ID)')
            ok_all = False
            continue
        e, r = cat['sounds'][sid], R.REG[sid]
        res = []

        def chk(cond, what):
            res.append(bool(cond))
            print('  %s  %s' % ('pass' if cond else 'FAIL', what))
        info = sf.info(p)
        chk(info.samplerate in (44100, 48000, 96000), 'sample rate %d (48000 wanted; 44100 / 96000 are resampled)' % info.samplerate)
        chk(info.subtype in ('PCM_24', 'PCM_16', 'FLOAT', 'PCM_32', 'DOUBLE'), 'format %s %s' % (info.format, info.subtype))
        chk(info.channels == e['channels'], 'channels %d (the sound is %s)' % (info.channels, 'stereo' if e['channels'] == 2 else 'mono'))
        x = fit(read_wav(p), e)
        mm = D.measure(x, bool(e['loop']))
        key = 'lufs_m_max' if e['target']['mode'] == 'm' else 'lufs_i'
        chk(abs(mm[key] - e['target']['lufs']) <= tol['loudness_lu'], '%s %.1f LUFS (target %.1f +- %.1f)' % (key, mm[key], e['target']['lufs'], tol['loudness_lu']))
        chk(mm['true_peak_dbtp'] <= e['target']['true_peak_dbtp'] + 0.05, 'true peak %.2f dBTP (ceiling %.1f)' % (mm['true_peak_dbtp'], e['target']['true_peak_dbtp']))
        chk(mm['clipped_samples'] == 0, 'clipped samples %d' % mm['clipped_samples'])
        chk(abs(mm['dc']) <= tol['dc_max'], 'DC %.5f' % mm['dc'])
        if e['loop']:
            chk(x.shape[-1] == D.ns(e['loop']), 'loop length %d samples (exactly %d = %.1f s)' % (x.shape[-1], D.ns(e['loop']), e['loop']))
            chk(mm['seam_jump_z'] <= tol['seam_jump_z_max'] and mm['seam_level_db'] <= max(tol['seam_level_db_max'], mm['seam_level_ref_db'] + 0.5),
                'loop seam: jump %.1f sigma, level step %.1f dB (elsewhere up to %.1f)' % (mm['seam_jump_z'], mm['seam_level_db'], mm['seam_level_ref_db']))
        else:
            longest = max(f['measure_master']['duration_s'] for f in e['files'])
            chk(mm['duration_s'] <= max(longest * 1.5, longest + 0.3), 'duration %.2f s (the current set runs to %.2f s)' % (mm['duration_s'], longest))
            if not r.get('swell'):
                chk(mm['onset_ms'] <= tol['onset_ms_max_one_shot'], 'onset %.1f ms (at most %.1f: no leading silence)' % (mm['onset_ms'], tol['onset_ms_max_one_shot']))
            tail = np.max(np.abs(np.atleast_2d(x)[:, -D.ns(0.01):]))
            chk(D.db(tail) <= -50, 'ends in silence (last 10 ms peak %.0f dBFS)' % D.db(tail))
        b, y = web_encode(x, r)
        mw = D.measure(y, bool(e['loop']))
        chk(abs(mw[key] - mm[key]) <= tol['web_vs_master_lu'], 'survives the web encode: %s %.1f after Opus' % (key, mw[key]))
        print('  %s  %d/%d checks; web copy %.1f kB; centroid %.0f Hz (current v1 %.0f Hz), crest %.1f dB (current %.1f)' % (
            'ACCEPTABLE' if all(res) else 'NOT YET', sum(res), len(res), len(b) / 1024, mm['centroid_hz'],
            e['files'][0]['measure_master']['centroid_hz'], mm['crest_db'], e['files'][0]['measure_master']['crest_db']))
        ok_all = ok_all and all(res)
    return ok_all


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--only', nargs='*')
    ap.add_argument('--list', action='store_true')
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--jobs', type=int, default=8, help='sounds rendered at the same time (default 8)')
    ap.add_argument('--no-pn', action='store_true', help='build the web set from the code masters even where a Platinum Notes version exists')
    ap.add_argument('--pn-template', action='store_true')
    ap.add_argument('--pn-prepare', action='store_true')
    ap.add_argument('--import-pn', nargs='?', const='', metavar='DIR')
    ap.add_argument('--audit', nargs='+', metavar='WAV')
    ap.add_argument('--docs', action='store_true', help='rewrite the inventory table and sound_catalog.js only')
    ap.add_argument('--as', dest='as_id')
    a = ap.parse_args()
    if a.list:
        for sid, e in R.REG.items():
            print('%-16s %-4s %-11s %s x%d %s' % (sid, e['group'], e['cat'], 'st' if e['channels'] == 2 else 'mo', e['variants'],
                                                 ('loop %.1f s' % e['loop']) if e['loop'] else ''))
        print(len(R.REG), 'sounds,', sum(e['variants'] for e in R.REG.values()), 'files')
        return
    if a.check:
        sys.exit(0 if check() else 1)
    if a.audit:
        sys.exit(0 if audit(a.audit, a.as_id) else 1)
    if a.docs:
        write_inventory()
        write_catalog_js()
        return
    if a.pn_template or a.pn_prepare:
        import sound_pn
        if a.pn_prepare:
            sound_pn.prepare()
        else:
            for p in sound_pn.write_templates():
                print(os.path.relpath(p, ROOT))
        return
    if a.import_pn is not None:
        import sound_pn
        sound_pn.import_dir(a.import_pn or None)
        return
    build(set(a.only) if a.only else None, not a.no_pn, a.jobs)


if __name__ == '__main__':
    sys.stdout.reconfigure(errors='replace')          # (a pipe on Windows may not know every character)
    main()
