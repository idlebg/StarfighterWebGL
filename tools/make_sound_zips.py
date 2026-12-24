"""make_sound_zips.py - packs the sound library for the release page: two ZIP files with every WAV, the catalogue, a table, checksums, the licence and the scripts.

    python tools/make_sound_zips.py            # writes both into production/release/ and looks into them again
    python tools/make_sound_zips.py --check    # only looks into the ones that lie there

    StarfighterWebGL-<VERSION>-sounds-generated.zip     every file as the scripts make it (docs/audio/masters/)
    StarfighterWebGL-<VERSION>-sounds-remastered.zip    the files that went through Platinum Notes 4 (docs/audio/masters_pn/), and its two presets

The folders inside are the groups of workshop/sounds/ (tools/make_sound_pages.py). A WAV holds the sound and nothing else: whatever is neither format nor samples is
taken out. Each generated file has to be the one the catalogue names, each remastered one has to come from the generated one as it is now. The same input gives the same
bytes: fixed times, fixed order.

The generated files can be made again at any time (python tools/make_sounds.py); the remastered ones cannot.
Needs numpy, scipy and soundfile.

made with ❤ by idlebg.com
"""
import argparse
import csv
import hashlib
import io
import json
import os
import re
import struct
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor

for _v in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ.setdefault(_v, '1')

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sound_dsp as D  # noqa: E402
import make_sound_pages as P  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO = os.path.join(ROOT, 'docs', 'audio')
OUT = os.path.join(ROOT, 'production', 'release')
REPO = 'https://github.com/idlebg/StarfighterWebGL'
SCRIPTS = ('sound_dsp.py', 'sound_recipes.py', 'make_sounds.py', 'sound_pn.py')
KINDS = ('generated', 'remastered')
# what must not be in a text that goes out: the author by a nickname, addresses, paths of a computer
PRIVATE = re.compile(r'\bIdle\b(?!/Shift)|[\w.+-]+@[\w-]+\.[a-z]{2,}|(?<![A-Za-z])[A-Z]:[\\/]\w|docs/a[i]/|exch[a]nge/|workspace onl[y]')


def read(*p):
    with open(os.path.join(ROOT, *p), 'rb') as f:
        return f.read()


def version():
    return read('VERSION').decode().strip()


def day():
    """the day of the version, for every file of the ZIP"""
    m = re.search(r"date: '(\d+)-(\d+)-(\d+)'", read('demo', 'js', 'sf_version.js').decode('utf-8'))
    return tuple(int(v) for v in m.groups()) + (12, 0, 0)


def name_of(kind):
    return 'StarfighterWebGL-%s-sounds-%s' % (version(), kind)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def clean_wav(b, what):
    """the WAV with its format and its samples and nothing else -> (bytes, names of what was taken out)"""
    if b[:4] != b'RIFF' or b[8:12] != b'WAVE':
        raise SystemExit(what + ' is not a WAV file')
    i, keep, gone = 12, {}, []
    while i + 8 <= len(b):
        tag, n = b[i:i + 4], struct.unpack('<I', b[i + 4:i + 8])[0]
        if tag in (b'fmt ', b'data'):
            keep[tag] = b[i + 8:i + 8 + n]
        else:
            gone.append(tag.decode('latin-1'))
        i += 8 + n + (n & 1)
    if len(keep) != 2:
        raise SystemExit(what + ' has no format or no samples')
    body = b''.join(t + struct.pack('<I', len(keep[t])) + keep[t] + (b'\0' if len(keep[t]) & 1 else b'') for t in (b'fmt ', b'data'))
    return (b'RIFF' + struct.pack('<I', 4 + len(body)) + b'WAVE' + body), gone


def one(job):
    """read, check and measure one WAV"""
    kind, sid, f, loop, mode, sub = job
    name = '%s__v%d.wav' % (sid, f['variant'])
    path = os.path.join(AUDIO, 'masters' if kind == 'generated' else 'masters_pn', name)
    if not os.path.exists(path):
        raise SystemExit('%s is not here: %s' % (os.path.relpath(path, ROOT), 'python tools/make_sounds.py makes it' if kind == 'generated' else 'only Platinum Notes can make it'))
    with open(path, 'rb') as h:
        raw = h.read()
    if kind == 'generated' and sha(raw) != f['master_sha256']:
        raise SystemExit('%s is not the file the catalogue names: run python tools/make_sounds.py' % name)
    b, gone = clean_wav(raw, name)
    import soundfile as sf
    x, sr = sf.read(io.BytesIO(b), dtype='float64', always_2d=True)
    info = sf.info(io.BytesIO(b))
    if sr != D.SR or info.subtype != 'PCM_24' or x.shape[0] != f['samples']:
        raise SystemExit('%s: %d Hz, %s, %d samples' % (name, sr, info.subtype, x.shape[0]))
    m = D.measure(x.T, loop)
    return '%s/%s' % (sub, name), b, gone, dict(m, lufs=m['lufs_i'] if mode == 'i' else m['lufs_m_max'])


def table(cat, rows):
    """sounds.csv: a line for every file, for a spreadsheet"""
    s = io.StringIO()
    w = csv.writer(s, lineterminator='\r\n')
    w.writerow(['file', 'sound', 'variant', 'when it plays', 'description', 'built from', 'seconds', 'channels', 'loop', 'loudness LUFS', 'loudness is', 'true peak dBTP', 'crest dB', 'centre of the spectrum Hz', 'seed',
                'the game plays this file', 'sha256'])
    for (path, b, _, m), (sid, f, kind) in rows:
        e = cat['sounds'][sid]
        w.writerow([path, sid, f['variant'], P.event(sid), P.nice(e['description']), P.built(sid), '%.3f' % m['duration_s'], e['channels'], 'yes' if e['loop'] else 'no', '%.1f' % m['lufs'],
                    'the average of the whole' if e['target']['mode'] == 'i' else 'the loudest 0.4 s', '%.1f' % m['true_peak_dbtp'], '%.1f' % m['crest_db'], '%.0f' % m['centroid_hz'], f['seed'],
                    'yes' if (f['source'] == 'platinum-notes') == (kind == 'remastered') else 'no, the remastered one', sha(b)])
    return b'\xef\xbb\xbf' + s.getvalue().encode('utf-8')          # (with the mark that tells a spreadsheet it is UTF-8)


def readme(cat, kind, rows, ver):
    S = cat['sounds']
    n, sounds = len(rows), len({r[1][0] for r in rows})
    every = sum(len(e['files']) for e in S.values())
    pn = sum(1 for e in S.values() for f in e['files'] if f['source'] == 'platinum-notes')
    total = sum(r[0][3]['duration_s'] for r in rows)
    other = name_of(KINDS[1 - KINDS.index(kind)]) + '.zip'
    first = {'generated': '%d sounds in %d WAV files, every one of them as the scripts make it. For %d of these files the game plays the remastered version, which is in `%s`; the other %d are what one hears in the game.' % (sounds, n, pn, other, every - pn),
             'remastered': '%d WAV files (%d sounds) that went through Platinum Notes 4, a mastering program, after the scripts had made them. This is what the game plays. The same files before that, and the other %d, are in `%s`.' % (n, sounds, every - n, other)}[kind]
    line = []
    for g, (_, _, _, ids) in zip(P.GROUPS, P.grouped(cat)):
        here = [r for r in rows if r[0][0].startswith(g[0] + '/')]
        have = [i for i in ids if any(r[1][0] == i for r in here)]
        line.append('| `%s/` | %s | %d |' % (g[0], g[3] if len(have) == len(ids) else '%d of %d sounds: %s' % (len(have), len(ids), ', '.join('`%s`' % i for i in have)), len(here)))
    groups = '\n'.join(line)
    again = ('''## Make one again

With Python 3 and `pip install numpy scipy soundfile`, in this folder:

```
python -c "import sys; sys.path.insert(0, 'scripts'); import make_sounds as M; M.write_wav('./laser.wav', M.render('wpn.laser.1', 1))"
```

That writes the first variant of the small laser. The recipes are in `scripts/sound_recipes.py`, one function for each sound.
''' if kind == 'generated' else '''## How they were remastered

`presets/` holds the two presets for Platinum Notes 4, one for single sounds and one for loops. `scripts/sound_pn.py` writes the files that go into the program (loops three times in a row, short sounds repeated with silence between)
and takes them back: it cuts out the clean copy, stitches the seam of a loop and sets the loudness again. Settings and reasons: %s/blob/main/workshop/sounds/remaster.md
''' % REPO)
    return ('''# The sounds of Starfighter WebGL, %s

%s

Together %d minutes and %d seconds. 48 kHz, 24 bit, mono or stereo. No recording is in them, no sample pack, and nothing of the game of 1995.

**Licence:** MIT. Use them in your own projects, for free, also in ones you sell. Pass the file LICENSE along when you pass the sounds on.

**The game:** https://idlebg.com/StarfighterWebGL/ \u00b7 **the code:** %s \u00b7 **how each sound is made, with pictures:** %s/tree/main/workshop/sounds \u00b7 **hear them all:** %s

## How the names work

`exp.m__v3.wav` is the third variant of the sound `exp.m`: a family (`exp`, explosions), the sound (`m`, a middle one), the variant. Variants come from the same recipe with other random numbers; the game takes one by chance, never the same twice in a row.
A loop has no seam: its end runs into its start.

| Folder | What is in it | Files |
|---|---|---|
%s

## What else is here

- `sounds.csv`: a table for a spreadsheet, one line for each file: when it plays, how it is built, length, loudness, peak
- `SOUND_CATALOG.json`: the full catalogue of the game, for programs
- `scripts/`: the scripts that made the sounds%s
- `SHA256SUMS.txt`: check a download with `sha256sum -c SHA256SUMS.txt`

%s
The loudness is set by kind, so that an explosion is always louder than a click in a menu: `docs/audio/README.md` in the repository says how. The sounds were judged by measurements and spectrograms; nobody has gone through all of them by ear yet.

made with \u2764 by idlebg.com
''' % (ver, first, total // 60, round(total % 60), REPO, REPO, P.LISTEN, groups, '' if kind == 'generated' else '\n- `presets/`: the two presets for Platinum Notes 4', again)).encode('utf-8')


def licence():
    """the LICENSE of the public repository; in the workspace it lies with the texts of the release"""
    for p in (('LICENSE',), ('tools', 'production', 'LICENSE')):
        if os.path.exists(os.path.join(ROOT, *p)):
            return read(*p)
    raise SystemExit('no LICENSE')


def build(kind, cat, ex):
    ver = version()
    jobs, what = [], []
    sources = json.loads(read('docs', 'audio', 'masters_pn', 'SOURCES.json')) if kind == 'remastered' else {}
    for sid, e in cat['sounds'].items():
        for f in e['files']:
            if kind == 'remastered' and f['source'] != 'platinum-notes':
                continue
            if kind == 'remastered' and sources.get('%s__v%d.wav' % (sid, f['variant'])) != f['master_sha256']:
                raise SystemExit('%s v%d: its remastered file was made from an older sound' % (sid, f['variant']))
            jobs.append((kind, sid, f, bool(e['loop']), e['target']['mode'], P.GROUPS[P.group_of(sid)][0]))
            what.append((sid, f, kind))
    rows = list(zip(ex.map(one, jobs, chunksize=4), what))
    gone = sorted({g for r in rows for g in r[0][2]})
    files = [(r[0][0], r[0][1]) for r in rows]
    files += [('README.md', readme(cat, kind, rows, ver)), ('LICENSE', licence()), ('SOUND_CATALOG.json', read('docs', 'audio', 'SOUND_CATALOG.json')), ('sounds.csv', table(cat, rows))]
    files += [('scripts/' + s, read('tools', s)) for s in SCRIPTS]
    if kind == 'remastered':
        d = os.path.join(AUDIO, 'platinum_notes')
        files += [('presets/' + s, read('docs', 'audio', 'platinum_notes', s)) for s in sorted(os.listdir(d)) if s.endswith('.pntemplate')]
    for n, b in files:
        if not n.endswith('.wav'):
            m = PRIVATE.search(b.decode('utf-8-sig'))
            if m:
                raise SystemExit('%s: "%s" must not go out' % (n, m.group(0)))
    files.sort()
    files.append(('SHA256SUMS.txt', ''.join('%s  %s\n' % (sha(b), n) for n, b in files).encode()))
    top, when = name_of(kind), day()
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, top + '.zip')
    with zipfile.ZipFile(path + '.part', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for n, b in files:
            i = zipfile.ZipInfo(top + '/' + n, when)
            i.compress_type, i.external_attr, i.create_system = zipfile.ZIP_DEFLATED, 0o100644 << 16, 3
            z.writestr(i, b)
    os.replace(path + '.part', path)
    print('%s: %d WAV, %.1f MB unpacked, %.1f MB as ZIP%s' % (os.path.basename(path), len(rows), sum(len(b) for _, b in files) / 1e6, os.path.getsize(path) / 1e6, '; taken out of the WAVs: ' + ', '.join(gone) if gone else ''))
    return path


def check(kind, cat):
    """open the ZIP again: every file is what the list of checksums says, every WAV has only sound in it, the generated ones are those of the catalogue"""
    path = os.path.join(OUT, name_of(kind) + '.zip')
    if not os.path.exists(path):
        return ['%s is not there' % os.path.basename(path)]
    bad, top = [], name_of(kind) + '/'
    want = {'%s__v%d.wav' % (s, f['variant']): (f['master_sha256'], P.GROUPS[P.group_of(s)][0]) for s, e in cat['sounds'].items() for f in e['files'] if kind == 'generated' or f['source'] == 'platinum-notes'}
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        if z.testzip():
            bad.append('damaged: ' + z.testzip())
        sums = dict(reversed(l.split('  ', 1)) for l in z.read(top + 'SHA256SUMS.txt').decode().splitlines())
        if {top + n for n in sums} | {top + 'SHA256SUMS.txt'} != set(names):
            bad.append('the checksums do not name the same files')
        for n, h in sums.items():
            b = z.read(top + n)
            if sha(b) != h:
                bad.append(n + ': another checksum')
            if n.endswith('.wav'):
                base, folder = os.path.basename(n), os.path.dirname(n)
                if clean_wav(b, n)[1]:
                    bad.append(n + ': more in it than sound')
                if base not in want or want[base][1] != folder:
                    bad.append(n + ': not in the catalogue, or in another folder')
                elif kind == 'generated' and want.pop(base)[0] != h:
                    bad.append(n + ': not the file the catalogue names')
                elif kind == 'remastered':
                    want.pop(base)
        bad += [w + ': missing' for w in want]
        need = {'README.md', 'LICENSE', 'SOUND_CATALOG.json', 'sounds.csv'} | {'scripts/' + s for s in SCRIPTS}
        bad += [n + ': missing' for n in need - set(sums)]
        lines = z.read(top + 'sounds.csv').decode('utf-8-sig').count('\r\n')
    print('%s: %d files, %d lines in the table, %s' % (os.path.basename(path), len(names), lines, 'all as they should be' if not bad else '%d faults' % len(bad)))
    return bad


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--jobs', type=int, default=min(12, os.cpu_count() or 4))
    o = ap.parse_args()
    cat = P.catalogue()
    if not o.check:
        with ProcessPoolExecutor(max_workers=o.jobs) as ex:
            for kind in KINDS:
                build(kind, cat, ex)
    bad = [b for kind in KINDS for b in check(kind, cat)]
    for b in bad:
        print('  !! ' + b)
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(errors='replace')          # (a pipe on Windows may not know every character)
    main()
