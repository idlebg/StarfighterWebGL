"""Headless screenshots of scripted demo scenes (browser verifier helper).

    python tools/screens.py m2-trench m2-burn          # -> docs/screens/M2_trench.png, M2_burn.png
    python tools/screens.py --list                     # scenes defined in demo/js/sf_main.js (SCENES)
    python tools/screens.py --gpu --to docs/screens/polish/01_ look-islands look-lava
                                               # the look bench on the real GPU (ANGLE D3D11), 1600x900, own prefix
    python tools/screens.py --gpu --look       # every look-* scene; --extra "&quality=ultra" adds to the URL
    python tools/screens.py --gpu --jobs 8 --look      # that many at the same time (default 4 with --gpu, 1 without): pictures only, never time a frame meanwhile
    python tools/screens.py --gpu --root .claude/worktrees/before --to docs/screens/x/00_ look-lava     # another copy of the game (before / after)
    python tools/screens.py --console                  # load the default map from file:// and print console lines

Opens demo/index.html from file:// (so it also checks the file:// path) in headless Chrome with
?scene=<name>, lets the scene run on virtual time, saves a PNG and prints the page's console lines
(errors fail the run). Software WebGL (SwiftShader): slow, but deterministic enough for screenshots.
fps is NOT measured here (no GPU): measure it in a real browser with F3.

made with \u2764 by idlebg.com
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CANDIDATES = [
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
    r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]


def chrome():
    for c in CANDIDATES:
        if os.path.exists(c):
            return c
    return shutil.which('chrome') or shutil.which('google-chrome') or shutil.which('chromium')


def alive(pid):
    if os.name != 'nt':
        try:
            os.kill(pid, 0)
        except OSError:
            return False
        return True
    import ctypes
    k = ctypes.windll.kernel32
    h = k.OpenProcess(0x1000, False, pid)
    if not h:
        return False
    code = ctypes.c_ulong()
    k.GetExitCodeProcess(h, ctypes.byref(code)); k.CloseHandle(h)
    return code.value == 259


def pages():
    """how many pages the card has room for (a page on ULTRA holds 2.7 GB): the number tools/gpu_turn.js found, or asked here"""
    try:
        return max(1, int(open(os.path.join(tempfile.gettempdir(), 'idlestarf_gpu', 'pages')).read()))
    except (OSError, ValueError):
        try:
            mb = int(subprocess.run(['nvidia-smi', '--query-gpu=memory.total', '--format=csv,noheader,nounits'], capture_output=True, text=True, timeout=8).stdout.split()[0])
            return max(1, min(7, (mb - 1500) // 2900))
        except (OSError, ValueError, IndexError, subprocess.SubprocessError):
            return 3


@contextmanager
def turn(name):
    """a shared turn on the graphics card: the rules of tools/gpu_turn.js (whoever times frames is alone)"""
    d = os.path.join(tempfile.gettempdir(), 'idlestarf_gpu')
    os.makedirs(d, exist_ok=True)
    me = 's_%d_%s' % (os.getpid(), re.sub(r'\W', '', name))
    room = pages()

    def others():
        out = []
        for f in os.listdir(d):
            m = re.match(r'[sx]_(\d+)_', f)
            if not m or f == me:
                continue
            if alive(int(m.group(1))):
                out.append(f)
            else:
                try:
                    os.remove(os.path.join(d, f))
                except OSError:
                    pass
        return out
    while True:
        l = others()
        if not any(f[0] == 'x' for f in l) and len(l) < room:
            open(os.path.join(d, me), 'w').close()
            if not any(f[0] == 'x' for f in others()):
                break
            os.remove(os.path.join(d, me))
        time.sleep(0.25)
    try:
        yield
    finally:
        try:
            os.remove(os.path.join(d, me))
        except OSError:
            pass


def scenes():
    src = open(os.path.join(ROOT, 'demo', 'js', 'sf_main.js'), encoding='utf-8').read()
    names = re.findall(r"^\s*'([a-z0-9-]+)': \{ map:", src, re.M)
    # the phase 1 planet bench is built from a table: ['chem', 'CHEM1_BLNKBLNK', x, y, up, h, p] -> look-planet-chem
    return names + ['look-planet-' + k for k in re.findall(r"\['([a-z0-9-]+)', '[A-Z0-9_]+', \d+, \d+, \d+, -?\d+, -?\d+\]", src)]


def scene_ms(name):
    """total scripted time of a scene (sum of step delays) + margin"""
    src = open(os.path.join(ROOT, 'demo', 'js', 'sf_main.js'), encoding='utf-8').read()
    m = re.search(r"'" + re.escape(name) + r"': \{ map: '[^']+',(?: live: true,)? steps: \[(.*?)\] \},", src, re.S)
    if not m:
        return 15000
    # steps fast-forward their ticks synchronously (sf_main.js runScene), ~50 ms of page time each
    return 6000 + 600 * max(len(re.findall(r"^\s*\[(\d+),", m.group(1), re.M)), 8)


def shoot(name, out, size=(1280, 720), extra='', gpu=False):
    exe = chrome()
    if not exe:
        sys.exit('no Chrome/Edge found')
    url = 'file:///' + os.path.join(ROOT, 'demo', 'index.html').replace('\\', '/') + ('?scene=' + name + ('&freeze=1' if name.startswith('look-') else '') if name else '') + extra
    budget = scene_ms(name) if name else 6000
    prof = tempfile.mkdtemp(prefix='sf_chrome_')
    gl = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] if gpu else ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    cmd = [exe, '--headless=new', *gl, '--hide-scrollbars',
           '--user-data-dir=' + prof, '--allow-file-access-from-files', '--window-size=%d,%d' % size,
           '--virtual-time-budget=%d' % budget, '--enable-logging=stderr', '--v=0', '--autoplay-policy=no-user-gesture-required']
    if out:
        cmd.append('--screenshot=' + out)
    cmd.append(url)
    if gpu:
        with turn(name or 'page'):
            p = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    else:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    shutil.rmtree(prof, ignore_errors=True)
    lines = [l for l in p.stderr.splitlines() if 'CONSOLE' in l]
    # expected: three's UMD notice; SwiftShader's 'GPU stall due to ReadPixels' comes from the screenshot readback
    errors = [l for l in lines if 'deprecated with r150+' not in l and 'GL Driver Message' not in l]
    return lines, errors


def main():
    global ROOT
    args = sys.argv[1:]
    if not args or args[0] == '--list':
        print('scenes:', ' '.join(scenes()))
        return
    if args[0] == '--console':
        lines, errors = shoot(None, None)
        print('\n'.join(lines) or '(no console output)')
        sys.exit(1 if errors else 0)
    gpu, prefix, extra, size = False, None, '', (1280, 720)
    if '--gpu' in args:
        args.remove('--gpu'); gpu = True; size = (1600, 900)
    jobs = 4 if gpu else 1
    for flag in ('--root', '--to', '--extra', '--size', '--jobs'):
        if flag in args:
            i = args.index(flag); v = args[i + 1]; del args[i:i + 2]
            if flag == '--to': prefix = os.path.abspath(v) + (os.sep if v[-1:] in '/\\' else '')
            elif flag == '--extra': extra = v
            elif flag == '--jobs': jobs = max(1, int(v))
            elif flag == '--root': ROOT = os.path.abspath(v)
            else: size = tuple(int(q) for q in v.split('x'))
    if '--look' in args:
        args.remove('--look'); args += [s for s in scenes() if s.startswith('look-')]
    os.makedirs(os.path.join(ROOT, 'docs', 'screens'), exist_ok=True)
    if prefix:
        os.makedirs(os.path.dirname(prefix), exist_ok=True)
    bad = 0

    def one(name):
        m, _, rest = name.partition('-')
        out = os.path.join(ROOT, 'docs', 'screens', m.upper() + '_' + rest.replace('-', '_') + '.png')
        if prefix:
            out = prefix + name + '.png'
        if os.path.exists(out):
            os.remove(out)
        return (name, out) + shoot(name, out, size, extra, gpu)

    with ThreadPoolExecutor(jobs) as pool:
        results = pool.map(one, args)
        shots = list(results) if jobs > 1 else results
    for name, out, lines, errors in shots:
        ok = os.path.exists(out)
        print('%-14s -> %s  %s  console: %d line(s), %d unexpected' % (name, out if prefix else os.path.relpath(out, ROOT),
                                                                      'OK' if ok else 'MISSING', len(lines), len(errors)))
        for e in errors:
            print('   ', e[:300])
        bad += (not ok) + len(errors)
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
